//! 定位取用（宿主原生取位 ↔ CLI 按需请求）。
//!
//! 契约（ADR-0043）：
//! - **CLI 是请求方，宿主是取位方**：CLI 拿不到系统定位（QuickJS 模块更没有），
//!   所以 `location_current` 工具落一条待满足的请求；macOS 壳（CoreLocation）/
//!   iOS 壳（CLLocationManager）在各自的快照轮询里看到请求 → 取一次位 →
//!   经**原生专用**端点 `/v1/connector/location/fix` 回传。
//! - **只在本机内存里停几秒**：请求与坐标不落库、不落日志正文——定位是瞬时事实，
//!   没有历史价值，留下只会多一处泄露面。进程重启即清空。
//! - **同一时刻只挂一条请求**：并发工具调用共用同一条（取位是用户级动作 + 系统
//!   弹窗，不值得为并发连甩几次）；请求过期（`REQUEST_TTL_MS`）后重新落一条，
//!   免得用户几分钟后再问、拿到的却是几分钟前的坐标。
//! - **失败照样回传**：未开启 / 用户拒绝 / 系统取不到，宿主回 `error` 码，工具
//!   据此如实说——不编造坐标，也不把「没授权」说成「定位不可用」。

use std::sync::Mutex;

use serde::{Deserialize, Serialize};

/// 工具最多等宿主多久（宿主轮询最慢 2s 一拍，正常一两拍就回来；剩下的是冷启动
/// 与系统授权弹窗的时间，宁可等不到也不给假坐标）。
pub const WAIT_MS: i64 = 15_000;
/// 一条请求的存活期：超过就作废、下次调用重新落一条。
pub const REQUEST_TTL_MS: i64 = 60_000;
/// 已拿到的坐标可复用的时长：同一个任务里连问两次（先查天气再画地图）不必各
/// 甩一次系统取位。失败**不**复用——用户可能刚把开关打开，下次该重新问。
pub const REUSE_MS: i64 = 30_000;
/// 宿主回传的失败码白名单（不认识的码一律 400，免得下游把拼写错误当新语义）。
pub const ERROR_CODES: &[&str] = &["not_enabled", "denied", "unavailable"];
/// 坐标的几何范围与精度上限（宿主是本机进程，格式仍要校验一次）。
const LAT_MAX: f64 = 90.0;
const LON_MAX: f64 = 180.0;
const ACCURACY_MAX: f64 = 100_000.0;
/// 回传时间戳的可接受窗口（设备间时钟不会差到分钟级）。
const AT_SKEW_MS: i64 = 5 * 60_000;
/// 请求 id 长度上限（UUID 足够）。
const ID_MAX: usize = 64;

/// 一条待满足的取位请求（下发给宿主的形态）。
#[derive(Debug, Clone, Serialize)]
pub struct Request {
    pub id: String,
    pub created_at: i64,
}

/// 宿主回传的取位结果：要么是坐标，要么是**如实**的失败码。
#[derive(Debug, Clone, Default, Deserialize, Serialize)]
pub struct Fix {
    pub request_id: String,
    #[serde(default)]
    pub lat: Option<f64>,
    #[serde(default)]
    pub lon: Option<f64>,
    #[serde(default)]
    pub accuracy_m: Option<f64>,
    /// 取位时刻（宿主时钟，毫秒）。
    #[serde(default)]
    pub at: i64,
    /// `ERROR_CODES` 之一；有它就是失败，坐标字段一律忽略。
    #[serde(default)]
    pub error: Option<String>,
}

impl Fix {
    /// 只做**格式**校验（值域 / 时间窗 / 码白名单），不判断用户意愿。
    pub fn validate(&self, now: i64) -> Result<(), String> {
        if self.request_id.trim().is_empty() || self.request_id.len() > ID_MAX {
            return Err("request_id 缺失或过长".into());
        }
        if self.at <= 0 || (self.at - now).abs() > AT_SKEW_MS {
            return Err("取位时间戳超出可接受窗口（设备时钟差过大？）".into());
        }
        if let Some(code) = self.error.as_deref() {
            if !ERROR_CODES.contains(&code) {
                return Err(format!(
                    "未知的失败码 {code}，只接受 {}",
                    ERROR_CODES.join(" / ")
                ));
            }
            return Ok(());
        }
        let (Some(lat), Some(lon)) = (self.lat, self.lon) else {
            return Err("缺少 lat / lon（失败时请给 error）".into());
        };
        if !(-LAT_MAX..=LAT_MAX).contains(&lat) || !(-LON_MAX..=LON_MAX).contains(&lon) {
            return Err(format!("坐标超出几何范围：lat {lat} / lon {lon}"));
        }
        match self.accuracy_m {
            Some(acc) if !(0.0..=ACCURACY_MAX).contains(&acc) => {
                Err(format!("精度 {acc} 米不合常理"))
            }
            _ => Ok(()),
        }
    }
}

#[derive(Default)]
struct State {
    pending: Option<Request>,
    /// 最近一次回传（成功的坐标或失败码）；只有当前请求能取走。
    fix: Option<Fix>,
}

/// 请求/回传的中转站：`Runtime` 持有，工具与 REST 端点共用一个实例。
#[derive(Default)]
pub struct LocationBridge {
    state: Mutex<State>,
}

impl LocationBridge {
    pub fn new() -> Self {
        Self::default()
    }

    /// 取一条待满足的请求：有未过期的就复用，否则新建一条（并丢掉上一次回传，
    /// 免得新调用捡到旧坐标）。
    pub fn ensure_request(&self, now: i64) -> Request {
        let mut state = self.lock();
        if let Some(pending) = state.pending.as_ref() {
            if now - pending.created_at <= REQUEST_TTL_MS {
                return pending.clone();
            }
        }
        if state.fix.as_ref().is_some_and(|f| now - f.at > REUSE_MS) {
            state.fix = None;
        }
        let request = Request {
            id: uuid::Uuid::now_v7().to_string(),
            created_at: now,
        };
        state.pending = Some(request.clone());
        request
    }

    /// 还没失效的请求（宿主轮询用）；过期即当没有——宿主不必去满足一条没人等的请求。
    pub fn reusable_fix(&self, now: i64) -> Option<Fix> {
        let state = self.lock();
        let fix = state.fix.as_ref()?;
        if fix.error.is_some() || now - fix.at > REUSE_MS {
            return None;
        }
        Some(fix.clone())
    }

    /// 还没被满足的请求（宿主轮询用）。
    pub fn pending(&self, now: i64) -> Option<Request> {
        let state = self.lock();
        let request = state.pending.as_ref()?;
        if now - request.created_at > REQUEST_TTL_MS {
            return None;
        }
        if state
            .fix
            .as_ref()
            .is_some_and(|f| f.request_id == request.id)
        {
            return None;
        }
        Some(request.clone())
    }

    /// 记录宿主回传。**先到先得**：同一条请求的第二个回传（桌面壳与 iPhone 都
    /// 接了同一个 CLI）只当重复，不覆盖第一个。
    pub fn fulfill(&self, fix: Fix) -> Result<bool, String> {
        fix.validate(crate::util::now_ms())?;
        let mut state = self.lock();
        if state
            .fix
            .as_ref()
            .is_some_and(|f| f.request_id == fix.request_id)
        {
            return Ok(false);
        }
        let matched = state
            .pending
            .as_ref()
            .is_some_and(|p| p.id == fix.request_id);
        if matched {
            state.pending = None;
        }
        state.fix = Some(fix);
        Ok(true)
    }

    /// 取走当前这条请求的回传（不消费，多个并发调用都拿同一份）。
    pub fn fix_for(&self, request_id: &str) -> Option<Fix> {
        let state = self.lock();
        state
            .fix
            .as_ref()
            .filter(|f| f.request_id == request_id)
            .cloned()
    }

    /// 本地已有的一次定位（诊断 / 测试用）：`(是否有待满足请求, 是否已有回传)`。
    pub fn debug_counts(&self) -> (bool, bool) {
        let state = self.lock();
        (state.pending.is_some(), state.fix.is_some())
    }

    fn lock(&self) -> std::sync::MutexGuard<'_, State> {
        // 中毒也接着用：这里护的是两个 Option，中毒者不会留下半更新结构
        // （与 `sync::lock` 同口径）。
        self.state.lock().unwrap_or_else(|e| e.into_inner())
    }
}

/// 失败码 → 给模型看的话（哪个开关、为什么，说得具体）。
pub fn error_text(code: &str) -> &'static str {
    match code {
        "not_enabled" => {
            "用户还没开启定位（设置 → 连接器 → 位置），拿不到坐标。\
             可以问一句愿不愿意开启，不要替用户打开。"
        }
        "denied" => {
            "定位权限被系统拒绝（用户没同意授权）。让用户去系统设置里允许 Pally 使用定位后再试。"
        }
        _ => "宿主这次取不到位置（可能没有定位信号或系统暂时不可用）。过一会儿再试。",
    }
}
