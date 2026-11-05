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
use crate::error::Result;
use crate::store::Store;

const DAY_MS: i64 = 86_400_000;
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
