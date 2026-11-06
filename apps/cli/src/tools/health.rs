//! 健康参考工具（P1.12「心情 ← HRV」+ 余项「心率 / 睡眠同一管线」）。
//!
//! 契约：
//! - 数据源：`health_samples` 表（iOS 壳经 HealthKit 授权读取后经原生专用端点
//!   `/v1/connector/health/sync` 按指标推送；macOS 没有 HealthKit，**CLI 自己采不到**
//!   ——没数据时如实说，不编造；佳明/华米等厂商 CSV 可走 `health_import` 导入）；
//! - 分析口径：一律对照**个人基线**（此前 24h–30 天的均值）的偏离幅度给参考提示。
//!   这些指标受运动、饮酒、睡眠、疾病影响大，**不是医学测量**，输出一律带
//!   「参考、不构成健康判断」的诚实边界，不做医疗结论。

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

// ---------- 指标定义（端点与导入工具共用同一张表，别在两处各写一份） ----------

/// HRV（SDNN），毫秒。Apple Watch / 第三方手表。
pub const METRIC_HRV_SDNN: &str = "hrv_sdnn";
/// 静息心率，bpm。Apple Watch 佩戴时按天记录。
pub const METRIC_RESTING_HR: &str = "resting_hr";
/// 单次睡眠会话的睡着时长，分钟（短暂夜醒已并入同一次会话）。
pub const METRIC_SLEEP_MINUTES: &str = "sleep_minutes";

/// 指标的生理合理范围（坏数据不如没数据）与展示名。未知指标返回 None。
pub fn metric_range(metric: &str) -> Option<(f64, f64, &'static str)> {
    match metric {
        METRIC_HRV_SDNN => Some((5.0, 350.0, "毫秒")),
        METRIC_RESTING_HR => Some((20.0, 250.0, "bpm")),
        METRIC_SLEEP_MINUTES => Some((1.0, 1440.0, "分钟")),
        _ => None,
    }
}

/// `mood_check`：对照个人基线的 HRV 参考提示。
#[derive(Clone)]
pub struct MoodTool {
    store: Store,
}

/// `heart_rate_check`：对照个人基线的静息心率参考。
#[derive(Clone)]
pub struct RestingHrTool {
    store: Store,
}

/// `sleep_check`：对照个人基线的睡眠时长参考。
#[derive(Clone)]
pub struct SleepTool {
    store: Store,
}

/// `health_import`：从文件导入健康样本（佳明/华米等厂商导出的 CSV）。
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
/// 数值范围按指标校验，范围外整行不算样本。
fn parse_sample_line(line: &str, now: i64, range: (f64, f64)) -> Option<(i64, f64)> {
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
        (range.0..=range.1).contains(&v).then_some(v)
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
        "从 CSV 文件导入健康样本到健康账本——用于佳明/华米等厂商的导出文件。\
         每行两列「时间戳,数值」（时间戳支持 epoch 毫秒/秒或 YYYY-MM-DD[ HH:MM[:SS]]，\
         两列顺序可互换）；无法识别的行跳过并计数。文件必须放在工作目录内。\
         指标由 metric 参数指定：HRV（默认）、静息心率或睡眠时长。"
    }

    fn schema(&self) -> Value {
        serde_json::json!({
            "type": "object",
            "properties": {
                "path": {
                    "type": "string",
                    "description": "CSV 文件路径（工作目录内的相对路径或绝对路径）"
                },
                "metric": {
                    "type": "string",
                    "enum": [METRIC_HRV_SDNN, METRIC_RESTING_HR, METRIC_SLEEP_MINUTES],
                    "description": "样本指标：hrv_sdnn=HRV 毫秒（默认）、resting_hr=静息心率 bpm、sleep_minutes=睡眠分钟"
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
        let metric = params["metric"]
            .as_str()
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .unwrap_or(METRIC_HRV_SDNN);
        let range = metric_range(metric).ok_or_else(|| {
            Error::tool(
                "health_import",
                format!(
                    "未知指标 {metric}，支持：{METRIC_HRV_SDNN} / {METRIC_RESTING_HR} / {METRIC_SLEEP_MINUTES}"
                ),
            )
        })?;
        let unit = range.2;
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
            match parse_sample_line(line, now, (range.0, range.1)) {
                Some(sv) => samples.push(sv),
                None => skipped += 1,
            }
        }
        if samples.is_empty() {
            return Err(Error::tool(
                "health_import",
                format!(
                    "文件里没有可识别的样本（跳过 {skipped} 行）。每行应为「时间戳,数值」两列，值需在 {}–{} {unit} 内。",
                    range.0, range.1
                ),
            ));
        }
        let inserted = self.store.upsert_health_samples(metric, &samples, now)?;
        Ok(ToolOutcome {
            text: format!(
                "导入 {} 条样本到「{metric}」（{} 行跳过）。",
                inserted, skipped
            ),
            details: serde_json::json!({ "inserted": inserted, "skipped": skipped, "metric": metric }),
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

impl RestingHrTool {
    pub fn new(store: &Store) -> Self {
        Self {
            store: store.clone(),
        }
    }
}

impl SleepTool {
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

/// 取一个指标的样本并切出「最近 24h」与「24h–30 天基线」两段（均按时间升序）。
fn baseline_windows(store: &Store, metric: &str, now: i64) -> Result<Vec<(i64, f64)>> {
    store.list_health_samples_since(metric, now - WINDOW_DAYS * DAY_MS)
}

/// 没有数据时的统一指路话术（哪个 App 打开哪个开关，说得具体）。
const SYNC_HINT: &str = "在 iPhone 上打开 Pally、于设置里开启「Apple 健康」连接并授权后，\
     Apple Watch 记录的数据会自动同步过来；佳明/Polar/Zepp 等手表先在它们的 App 里\
     打开「同步到苹果健康」，数据同样会进这条管线。";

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
        let samples = baseline_windows(&self.store, METRIC_HRV_SDNN, now)?;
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
            format!("还没有 HRV 样本。{SYNC_HINT}")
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
            "metric": METRIC_HRV_SDNN,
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

#[async_trait]
impl ToolRunner for RestingHrTool {
    fn name(&self) -> &str {
        "heart_rate_check"
    }

    fn description(&self) -> &str {
        "根据苹果健康里的静息心率样本——Apple Watch 佩戴时记录，或佳明/Polar/Zepp 等\
         手表经各自官方 App 的「同步到苹果健康」进来——对照用户自己的近期基线，\
         给出身体负荷的参考（偏高/平稳/偏低）。只在用户问心率或身体状态时调用；\
         样本不足时如实说明。"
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
        let samples = baseline_windows(&self.store, METRIC_RESTING_HR, now)?;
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
            format!("还没有静息心率样本。{SYNC_HINT}")
        } else if baseline.len() < BASELINE_MIN {
            let last_ts = samples.last().map(|(t, _)| *t).unwrap_or(now);
            let age_h = (now - last_ts).max(0) / HOUR_MS;
            format!(
                "静息心率样本还太少（{} 条，基线至少要 {} 条）——戴上 Apple Watch 再同步几天就有参考了。（最新一条约 {} 小时前）",
                samples.len(),
                BASELINE_MIN,
                age_h
            )
        } else {
            let base = mean(&baseline).unwrap_or(0.0);
            match mean(&recent) {
                Some(r) => {
                    let delta = r - base;
                    let band = if delta >= 5.0 {
                        "高于你的基线——常见于疲劳、压力、饮酒或身体正在对抗什么，今天悠着点"
                    } else if delta <= -5.0 {
                        "低于你的基线——多半是恢复充分或有氧基础在变好"
                    } else {
                        "与你的基线接近——身体平稳"
                    };
                    format!(
                        "最近 24 小时静息心率均值 {:.0} bpm（{} 条），你的基线约 {:.0} bpm：{}。",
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
                        "最近 24 小时没有新静息心率样本（手表戴了吗？）；最新一条 {:.0} bpm（约 {} 小时前），你的基线约 {:.0} bpm。",
                        last_v, age_h, base
                    )
                }
            }
        };
        let details = serde_json::json!({
            "metric": METRIC_RESTING_HR,
            "samples_30d": samples.len(),
            "recent_count": recent.len(),
            "baseline_mean_bpm": mean(&baseline),
            "recent_mean_bpm": mean(&recent),
        });
        Ok(ToolOutcome {
            text: format!(
                "{text}\n静息心率受睡眠、压力、饮酒和身体状况影响，这只是参考信号，不构成健康判断。"
            ),
            details,
            is_error: false,
            terminate: false,
        })
    }
}

#[async_trait]
impl ToolRunner for SleepTool {
    fn name(&self) -> &str {
        "sleep_check"
    }

    fn description(&self) -> &str {
        "根据苹果健康里的睡眠记录（Apple Watch / iPhone 记录，或佳明/Polar/Zepp 等\
         手表同步进来）看最近一次睡眠的时长，对照用户自己的平时水平给参考\
         （偏短/接近/偏长）。只在用户问睡眠时调用；没有记录时如实说明。"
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
        let samples = baseline_windows(&self.store, METRIC_SLEEP_MINUTES, now)?;
        let baseline: Vec<f64> = samples
            .iter()
            .filter(|(ts, _)| *ts < now - DAY_MS)
            .map(|(_, v)| *v)
            .collect();

        let text = if samples.is_empty() {
            format!("还没有睡眠记录。{SYNC_HINT}")
        } else if baseline.len() < BASELINE_MIN {
            let (last_ts, last_v) = samples.last().copied().unwrap_or((now, 0.0));
            let age_h = (now - last_ts).max(0) / HOUR_MS;
            format!(
                "睡眠记录还太少（{} 次，基线至少要 {} 次）——睡几天就有参考了。（最近一次 {} 分钟，约 {} 小时前）",
                samples.len(),
                BASELINE_MIN,
                last_v as i64,
                age_h
            )
        } else {
            let base = mean(&baseline).unwrap_or(0.0);
            let (last_ts, last_v) = samples.last().copied().unwrap_or((now, 0.0));
            let age_h = (now - last_ts).max(0) / HOUR_MS;
            let delta = last_v - base;
            let band = if delta <= -45.0 {
                "明显短于你的平时——今晚早点睡"
            } else if delta >= 45.0 {
                "比平时长——补觉或周末效应，身体在还债也说不定"
            } else {
                "与你的平时接近"
            };
            format!(
                "最近一次睡眠 {} 分钟（约 {:.1} 小时，{} 小时前结束），你的平时约 {:.0} 分钟：{}。",
                last_v as i64,
                last_v / 60.0,
                age_h,
                base,
                band
            )
        };
        let details = serde_json::json!({
            "metric": METRIC_SLEEP_MINUTES,
            "sessions_30d": samples.len(),
            "baseline_mean_minutes": mean(&baseline),
            "last_minutes": samples.last().map(|(_, v)| *v),
        });
        Ok(ToolOutcome {
            text: format!(
                "{text}\n时长不等于质量——深睡/REM 占比、入睡时间这里没看；这只是参考，不构成健康判断。"
            ),
            details,
            is_error: false,
            terminate: false,
        })
    }
}
