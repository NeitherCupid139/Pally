//! 定位工具（`location_current`）。
//!
//! 契约（ADR-0043）：
//! - 坐标**只能来自宿主原生取位**（macOS CoreLocation / iOS CLLocationManager）：
//!   工具落一条请求，宿主在快照轮询里看到就取一次位回传（`crate::location`）。
//!   CLI 不猜位置（不从 IP 反查、不读时区城市充数）。
//! - 拿不到就如实说：未开启 / 被拒绝 / 取不到，分别对应宿主回的失败码；
//!   等不到宿主回话（超时）也说清楚，不编一个坐标。
//! - 风险 R1（`location.read`，与 `connector.read` 同级）：本机只读事实，自动
//!   放行留审计。**坐标会进模型上下文**（随之发给模型供应商），这条边界写在
//!   `PERMISSIONS.md` 里，开关由用户在设置里自己把。

use std::sync::Arc;
use std::time::Duration;

use async_trait::async_trait;
use serde_json::Value;
use tokio_util::sync::CancellationToken;

use crate::engine::{ToolOutcome, ToolRunner};
use crate::error::Result;
use crate::location::{error_text, Fix, LocationBridge};

/// 等宿主回话时的轮询间隔（宿主自己 2s 一拍，这里只决定「回话后多久被看见」）。
const POLL: Duration = Duration::from_millis(200);

/// `location_current`：问宿主要一次当前位置。
#[derive(Clone)]
pub struct LocationCurrentTool {
    bridge: Arc<LocationBridge>,
}

impl LocationCurrentTool {
    pub fn new(bridge: Arc<LocationBridge>) -> Self {
        Self { bridge }
    }
}

/// 坐标给模型看的形态：小数点后 6 位足够（约 0.1 米），不丢精度也不刷屏。
fn round6(v: f64) -> f64 {
    (v * 1_000_000.0).round() / 1_000_000.0
}

/// 取位时刻的本地时间（说「刚取的」还是「几秒前取的」）。
fn stamp(at: i64) -> String {
    chrono::TimeZone::timestamp_millis_opt(&chrono::Local, at)
        .single()
        .map(|t| t.format("%H:%M:%S").to_string())
        .unwrap_or_else(|| "刚刚".into())
}

#[async_trait]
impl ToolRunner for LocationCurrentTool {
    fn name(&self) -> &str {
        "location_current"
    }

    fn description(&self) -> &str {
        "取一次用户**当前**的位置（纬度 / 经度 / 精度）。\
         只在用户问位置、天气、附近、路线这类问题时调用；坐标是敏感信息，\
         用不上的时候不要调。没开启定位或授权被拒时如实返回原因，不要编坐标；\
         也**不要**用 IP 或城市名凑合。"
    }

    fn schema(&self) -> Value {
        serde_json::json!({
            "type": "object",
            "properties": {},
            "additionalProperties": false
        })
    }

    async fn run(
        &self,
        _call_id: &str,
        _params: Value,
        signal: CancellationToken,
        _on_update: Arc<dyn Fn(String) + Send + Sync>,
    ) -> Result<ToolOutcome> {
        let now = crate::util::now_ms();
        // 刚拿到不到半分钟就用它：同一个任务里连问两次不必各甩一次系统取位。
        if let Some(fix) = self.bridge.reusable_fix(now) {
            return Ok(ok_outcome(&fix, now));
        }
        let request = self.bridge.ensure_request(now);
        let deadline = now + crate::location::WAIT_MS;
        loop {
            if let Some(fix) = self.bridge.fix_for(&request.id) {
                return Ok(match fix.error.as_deref() {
                    Some(code) => ToolOutcome {
                        text: error_text(code).to_string(),
                        details: serde_json::json!({ "ok": false, "reason": code }),
                        is_error: false,
                        terminate: false,
                    },
                    None => ok_outcome(&fix, now),
                });
            }
            if signal.is_cancelled() {
                return Ok(ToolOutcome {
                    text: "任务已取消，没等到定位。".into(),
                    details: serde_json::json!({ "ok": false, "reason": "cancelled" }),
                    is_error: false,
                    terminate: false,
                });
            }
            if crate::util::now_ms() >= deadline {
                // 宿主没回话：可能没装壳、壳没在跑、或者壳没接这条请求。
                // 说清楚「谁没回话」，不要让模型以为用户拒绝了授权。
                return Ok(ToolOutcome {
                    text: format!(
                        "等了 {} 秒没等到宿主（桌面 / iPhone 上的 Pally 壳）回话，这次拿不到定位。\
                         确认 App 在运行、且设置里已开启「位置」。",
                        crate::location::WAIT_MS / 1000
                    ),
                    details: serde_json::json!({ "ok": false, "reason": "host_timeout" }),
                    is_error: false,
                    terminate: false,
                });
            }
            tokio::time::sleep(POLL).await;
        }
    }
}

fn ok_outcome(fix: &Fix, now: i64) -> ToolOutcome {
    let (lat, lon) = (
        round6(fix.lat.unwrap_or(0.0)),
        round6(fix.lon.unwrap_or(0.0)),
    );
    let accuracy = fix.accuracy_m.map(|a| a.round() as i64);
    let age_s = ((now - fix.at).max(0) as f64 / 1000.0).round() as i64;
    let text = match accuracy {
        Some(a) => format!(
            "当前定位：纬度 {lat}，经度 {lon}（精度约 {a} 米，{} 取的）。",
            stamp(fix.at)
        ),
        None => format!(
            "当前定位：纬度 {lat}，经度 {lon}（{} 取的）。",
            stamp(fix.at)
        ),
    };
    ToolOutcome {
        text,
        details: serde_json::json!({
            "ok": true,
            "lat": lat,
            "lon": lon,
            "accuracy_m": accuracy,
            "at": fix.at,
            "age_s": age_s,
        }),
        is_error: false,
        terminate: false,
    }
}
