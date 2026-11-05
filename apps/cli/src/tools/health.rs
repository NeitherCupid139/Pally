//! 心情参考工具（P1.12「心情 ← HRV」）。
//!
//! 契约：
//! - 数据源：`health_samples` 表（iOS 壳经 HealthKit 授权读取后经原生专用端点
//!   `/v1/connector/health/sync` 推送）。macOS 没有 HealthKit，**CLI 自己采不到
//!   HRV**——没数据时如实说，不编造；
//! - 分析口径：HRV（SDNN）对照**个人基线**（此前 24h–30 天的均值）的偏离幅度，
//!   三档启发式提示。HRV 受运动、饮酒、睡眠、疾病影响大，**不是情绪测量**，
//!   输出一律带「参考、不构成健康判断」的诚实边界，不做医疗结论。

use std::sync::Arc;

use async_trait::async_trait;
use serde_json::Value;
use tokio_util::sync::CancellationToken;

use crate::engine::{ToolOutcome, ToolRunner};
use crate::error::{Error, Result};
use chrono::TimeZone;

use crate::store::Store;

const DAY_MS: i64 = 86_400_000;
/// 单次导入上限（行数），防手滑喂一个超大文件。
const IMPORT_MAX_LINES: usize = 10_000;
const HOUR_MS: i64 = 3_600_000;
/// 回看窗口。
const WINDOW_DAYS: i64 = 30;
/// 基线至少要这么多条才可比。
const BASELINE_MIN: usize = 3;

/// `mood_check`：对照个人基线的 HRV 参考提示。
#[derive(Clone)]
pub struct MoodTool {
    store: Store,
}

/// `health_import`：从文件导入 HRV 样本（佳明/华米等厂商导出的 CSV）。
/// 路径必须在 work_dir 内（与 fs 工具同一道边界——不能让模型借导入之名读任意文件）。
#[derive(Clone)]
pub struct HealthImportTool {
    store: Store,
    work_dir: std::path::PathBuf,
}

impl HealthImportTool {
    pub fn new(store: &Store, work_dir: std::path::PathBuf) -> Self {
        Self {
            store: store.clone(),
            work_dir,
        }
    }
}

/// 解析一行「时间戳,值」。时间戳支持 epoch 毫秒 / 秒 / `YYYY-MM-DD[ HH:MM[:SS]]`
/// （纯日期按本地午间落点，与 spend_log 同口径）；两列顺序自动识别。
fn parse_sample_line(line: &str, now: i64) -> Option<(i64, f64)> {
    let parts: Vec<&str> = line.split(',').map(str::trim).collect();
    if parts.len() < 2 {
        return None;
    }
    let a = parts[0];
    let b = parts[1];
    let as_ts = |s: &str| -> Option<i64> {
        if let Ok(v) = s.parse::<i64>() {
            // 量级判别：>1e12 当毫秒，>1e9 当秒；日期字符串走解析。
            if v > 1_000_000_000_000 {
                return Some(v);
            }
            if v > 1_000_000_000 {
                return Some(v * 1000);
            }
            return None;
        }
        if let Ok(d) = chrono::NaiveDate::parse_from_str(s, "%Y-%m-%d") {
            let dt = d.and_hms_opt(12, 0, 0)?;
            return Some(
                chrono::Local
                    .from_local_datetime(&dt)
                    .single()?
                    .timestamp_millis(),
            );
        }
        if let Ok(dt) = chrono::NaiveDateTime::parse_from_str(s, "%Y-%m-%d %H:%M:%S") {
            return Some(
                chrono::Local
                    .from_local_datetime(&dt)
                    .single()?
                    .timestamp_millis(),
            );
        }
        None
    };
    let as_val = |s: &str| -> Option<f64> {
        let v = s.parse::<f64>().ok()?;
        (5.0..=350.0).contains(&v).then_some(v)
    };
    // 时间戳别来自未来太远（>1 天视为解析错位）。
    let sane = |ts: i64, v: f64| -> Option<(i64, f64)> { (ts <= now + DAY_MS).then_some((ts, v)) };
    if let (Some(ts), Some(v)) = (as_ts(a), as_val(b)) {
        return sane(ts, v);
    }
    if let (Some(ts), Some(v)) = (as_ts(b), as_val(a)) {
        return sane(ts, v);
    }
    None
}

#[async_trait]
impl ToolRunner for HealthImportTool {
    fn name(&self) -> &str {
        "health_import"
    }

    fn description(&self) -> &str {
        "从 CSV 文件导入 HRV（SDNN）样本到健康账本——用于佳明/华米等厂商的导出文件。\
         每行两列「时间戳,毫秒值」（时间戳支持 epoch 毫秒/秒或 YYYY-MM-DD[ HH:MM[:SS]]，\
         两列顺序可互换）；无法识别的行跳过并计数。文件必须放在工作目录内。"
    }

    fn schema(&self) -> Value {
        serde_json::json!({
            "type": "object",
            "properties": {
                "path": {
                    "type": "string",
                    "description": "CSV 文件路径（工作目录内的相对路径或绝对路径）"
                }
            },
            "required": ["path"]
        })
    }

    async fn run(
        &self,
        _call_id: &str,
        params: Value,
        _signal: CancellationToken,
        _on_update: Arc<dyn Fn(String) + Send + Sync>,
    ) -> Result<ToolOutcome> {
        use tokio::io::AsyncReadExt;
        let raw = params["path"]
            .as_str()
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .ok_or_else(|| Error::tool("health_import", "缺少 path 参数"))?;
        let path = std::path::Path::new(raw);
        let path = if path.is_absolute() {
            path.to_path_buf()
        } else {
            self.work_dir.join(path)
        };
        // 信任边界：与 fs 工具同一道越界检查，防止借导入之名读任意路径。
        crate::tools::ensure_inside(&self.work_dir, &path)
            .map_err(|e| Error::tool("health_import", format!("路径必须在工作目录内：{e}")))?;
        let mut f = tokio::fs::File::open(&path).await.map_err(|e| {
            Error::tool(
                "health_import",
                format!("打不开文件 {}：{e}", path.display()),
            )
        })?;
        let mut buf = Vec::new();
        f.read_to_end(&mut buf)
            .await
            .map_err(|e| Error::tool("health_import", format!("读取失败：{e}")))?;
        let text = String::from_utf8_lossy(&buf);
        let now = crate::util::now_ms();
        let mut samples: Vec<(i64, f64)> = Vec::new();
        let mut skipped = 0usize;
        for line in text.lines().take(IMPORT_MAX_LINES) {
            let line = line.trim();
            if line.is_empty() {
                continue;
            }
            match parse_sample_line(line, now) {
                Some(sv) => samples.push(sv),
                None => skipped += 1,
            }
        }
        if samples.is_empty() {
            return Err(Error::tool(
                "health_import",
                format!(
                    "文件里没有可识别的 HRV 样本（跳过 {skipped} 行）。每行应为「时间戳,毫秒值」两列，值需在 5–350 毫秒内。"
                ),
            ));
        }
        let inserted = self.store.upsert_health_samples(&samples, now)?;
        Ok(ToolOutcome {
            text: format!("导入 {} 条 HRV 样本（{} 行跳过）。", inserted, skipped),
            details: serde_json::json!({ "inserted": inserted, "skipped": skipped }),
            is_error: false,
            terminate: false,
        })
    }
}

impl MoodTool {
    pub fn new(store: &Store) -> Self {
        Self {
            store: store.clone(),
        }
    }
}

fn mean(xs: &[f64]) -> Option<f64> {
    if xs.is_empty() {
        return None;
    }
    Some(xs.iter().sum::<f64>() / xs.len() as f64)
}

#[async_trait]
impl ToolRunner for MoodTool {
    fn name(&self) -> &str {
        "mood_check"
    }

    fn description(&self) -> &str {
        "根据苹果健康里的 HRV（心率变异性）样本——Apple Watch 直接记录，或佳明/Polar/\
         Zepp 等手表经各自官方 App 的「同步到苹果健康」进来——对照用户自己的近期基线，\
         给出状态参考（放松/平稳/偏低）。只在用户问状态或心情时调用；样本不足时如实说明。"
    }

    fn schema(&self) -> Value {
        serde_json::json!({ "type": "object", "properties": {} })
    }

    async fn run(
        &self,
        _call_id: &str,
        _params: Value,
        _signal: CancellationToken,
        _on_update: Arc<dyn Fn(String) + Send + Sync>,
    ) -> Result<ToolOutcome> {
        let now = crate::util::now_ms();
        let samples = self
            .store
            .list_health_samples_since(now - WINDOW_DAYS * DAY_MS)?;
        let recent: Vec<f64> = samples
            .iter()
            .filter(|(ts, _)| *ts >= now - DAY_MS)
            .map(|(_, v)| *v)
            .collect();
        let baseline: Vec<f64> = samples
            .iter()
            .filter(|(ts, _)| *ts < now - DAY_MS)
            .map(|(_, v)| *v)
            .collect();

        let text = if samples.is_empty() {
            "还没有 HRV 样本。在 iPhone 上打开 Pally、于设置里开启「Apple 健康」连接并授权后，\
             Apple Watch 记录的 HRV 会自动同步过来；佳明/Polar/Zepp 等手表先在它们的 App 里\
             打开「同步到苹果健康」，数据同样会进这条管线。"
                .to_string()
        } else if baseline.len() < BASELINE_MIN {
            let last_ts = samples.last().map(|(t, _)| *t).unwrap_or(now);
            let age_h = (now - last_ts).max(0) / HOUR_MS;
            format!(
                "HRV 样本还太少（{} 条，基线至少要 {} 条）——戴上 Apple Watch 再同步几天就有参考了。（最新一条约 {} 小时前）",
                samples.len(),
                BASELINE_MIN,
                age_h
            )
        } else {
            let base = mean(&baseline).unwrap_or(0.0);
            match mean(&recent) {
                Some(r) => {
                    let delta = (r - base) / base;
                    let band = if delta >= 0.15 {
                        "高于你的基线——多半是恢复充分、状态比较放松"
                    } else if delta <= -0.15 {
                        "低于你的基线——常见于压力偏大、疲劳或恢复不足，今天对自己好一点"
                    } else {
                        "与你的基线接近——状态平稳"
                    };
                    format!(
                        "最近 24 小时 HRV 均值 {:.0} ms（{} 条），你的基线约 {:.0} ms：{}。",
                        r,
                        recent.len(),
                        base,
                        band
                    )
                }
                None => {
                    let (last_ts, last_v) = samples.last().copied().unwrap_or((now, 0.0));
                    let age_h = (now - last_ts).max(0) / HOUR_MS;
                    format!(
                        "最近 24 小时没有新 HRV 样本（手表戴了吗？）；最新一条 {:.0} ms（约 {} 小时前），你的基线约 {:.0} ms。",
                        last_v, age_h, base
                    )
                }
            }
        };
        let details = serde_json::json!({
            "samples_30d": samples.len(),
            "recent_count": recent.len(),
            "baseline_mean_ms": mean(&baseline),
            "recent_mean_ms": mean(&recent),
        });
        Ok(ToolOutcome {
            text: format!(
                "{text}\nHRV 受运动、饮酒、睡眠和身体状况影响很大，这只是参考信号，不构成健康或情绪判断。"
            ),
            details,
            is_error: false,
            terminate: false,
        })
    }
}
