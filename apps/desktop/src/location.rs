//! 位置（ADR-0043）：宿主原生取位，经 **原生专用端点** 回传给 CLI。
//!
//! 契约（ADR-0043 + ADR-0044）：
//! - **CLI 说要，壳才取**：每隔 2s 问一次 `GET /v1/connector/location/pending`
//!   （原生专用）。有请求 → 取一次位 → `POST /v1/connector/location/fix`；没有
//!   就什么都不做——壳不会自作主张地持续跟踪用户位置。
//! - **按需弹系统授权框**：工具请求到位而系统尚未授权（`NotDetermined`）时，
//!   直接 `requestWhenInUseAuthorization` 并等答复；用户同意即取位，拒绝回
//!   `denied`。不再要求先去设置里开开关（ADR-0044 取代 ADR-0043 的 consent-first）。
//! - **总开关默认开**：设置里的「位置」开关只作显式关闭用（关掉就完全不取位、
//!   不弹框）；从没碰过 = 开启。开关状态存 `NSUserDefaults`。
//! - **拿不到就如实回传失败码**（`not_enabled` / `denied` / `unavailable`），
//!   不编坐标。
//!
//! 线程纪律：`CLLocationManager` 的 delegate 回调走创建线程的 run loop，所以
//! 创建与取位一律经 `dispatch2` 跳**主线程**；结果用 channel 回轮询线程，由后者
//! 做 POST（主线程不做阻塞 IO）。

use std::cell::RefCell;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::mpsc::{self, Sender};
use std::sync::Mutex;
use std::time::Duration;

use nsh_platform_macos::objc2::rc::Retained;
use nsh_platform_macos::objc2::runtime::ProtocolObject;
use nsh_platform_macos::objc2::{
    define_class, msg_send, AllocAnyThread, MainThreadMarker, MainThreadOnly,
};
use nsh_platform_macos::objc2_foundation::{
    NSArray, NSError, NSObject, NSObjectProtocol, NSString, NSUserDefaults,
};
use objc2_core_location::{
    CLAuthorizationStatus, CLLocation, CLLocationManager, CLLocationManagerDelegate,
};
use serde_json::json;

use crate::ipc;

/// 「显式关闭位置」标记（默认不存在 = 开启；不再要求先手动打开开关）。
const KEY_OPTOUT: &str = "pally.location.optout";
/// 等一次取位的最长时间（`requestLocation` 正常 1–3s；冷启动 / 重新定位更久）。
const FIX_WAIT: Duration = Duration::from_secs(8);
/// 等系统授权答复的最长时间（CLI 工具最多等 15s，这里必须更短，弹框超时就如实回）。
const GRANT_WAIT: Duration = Duration::from_secs(10);
/// 定位服务关掉时给 CLI 的失败码（与 `apps/cli/src/location.rs` 的白名单一致）。
const ERR_NOT_ENABLED: &str = "not_enabled";
const ERR_DENIED: &str = "denied";
const ERR_UNAVAILABLE: &str = "unavailable";

/// 用户开关（授权通过才算开）。
static ENABLED: AtomicBool = AtomicBool::new(false);
/// 开关是否已从 `NSUserDefaults` 读过（懒读一次）。
static PRIMED: AtomicBool = AtomicBool::new(false);
/// 本次取位/授权的回话通道：谁在等谁拿；reply 只送第一条（CoreLocation 会回调多次）。
static REPLY: Mutex<Option<Sender<Outcome>>> = Mutex::new(None);

fn lock() -> std::sync::MutexGuard<'static, Option<Sender<Outcome>>> {
    REPLY.lock().unwrap_or_else(|e| e.into_inner())
}

/// 主线程 → 等待方的一次回话。
enum Outcome {
    Fix {
        lat: f64,
        lon: f64,
        accuracy: f64,
        at: i64,
    },
    Error(&'static str),
    Authorized(bool),
}

thread_local! {
    /// 主线程对象：manager 与 delegate 都必须活到结果回来（delegate 是弱引用）。
    static MANAGER: RefCell<Option<Retained<CLLocationManager>>> = const { RefCell::new(None) };
    static DELEGATE: RefCell<Option<Retained<LocationDelegate>>> = const { RefCell::new(None) };
}

fn authorized(status: CLAuthorizationStatus) -> bool {
    status == CLAuthorizationStatus::AuthorizedWhenInUse
        || status == CLAuthorizationStatus::AuthorizedAlways
}

fn denied(status: CLAuthorizationStatus) -> bool {
    status == CLAuthorizationStatus::Denied || status == CLAuthorizationStatus::Restricted
}

/// 把一次回话交给等待方（第一条为准，之后丢弃——CoreLocation 会对同一请求回调多次）。
fn reply(outcome: Outcome) {
    let mut slot = lock();
    if let Some(tx) = slot.take() {
        let _ = tx.send(outcome);
    }
}

define_class!(
    #[unsafe(super(NSObject))]
    #[thread_kind = MainThreadOnly]
    #[name = "PallyLocationDelegate"]
    struct LocationDelegate;

    unsafe impl NSObjectProtocol for LocationDelegate {}

    unsafe impl CLLocationManagerDelegate for LocationDelegate {
        #[unsafe(method(locationManager:didUpdateLocations:))]
        fn did_update(&self, _manager: &CLLocationManager, locations: &NSArray<CLLocation>) {
            let Some(last) = locations.lastObject() else {
                reply(Outcome::Error(ERR_UNAVAILABLE));
                return;
            };
            // SAFETY: 只在回调线程（主线程）读不可变的 CLLocation 属性。
            let coordinate = unsafe { last.coordinate() };
            let accuracy = unsafe { last.horizontalAccuracy() };
            let at = unsafe { last.timestamp() }.timeIntervalSince1970() * 1000.0;
            // 负精度 = 无效定位（CoreLocation 明确约定），当取不到。
            if accuracy < 0.0 {
                reply(Outcome::Error(ERR_UNAVAILABLE));
                return;
            }
            reply(Outcome::Fix {
                lat: coordinate.latitude,
                lon: coordinate.longitude,
                accuracy,
                at: at as i64,
            });
        }

        #[unsafe(method(locationManagerDidChangeAuthorization:))]
        fn did_change_authorization(&self, manager: &CLLocationManager) {
            // SAFETY: 主线程读授权态。
            reply(Outcome::Authorized(authorized(unsafe {
                manager.authorizationStatus()
            })));
        }

        #[unsafe(method(locationManager:didFailWithError:))]
        fn did_fail(&self, _manager: &CLLocationManager, error: &NSError) {
            let code = error.code();
            // `kCLErrorDenied` = 1：用户在这次取位中途拒了（或系统设置里关掉了）。
            let outcome = if code == 1 {
                Outcome::Error(ERR_DENIED)
            } else {
                Outcome::Error(ERR_UNAVAILABLE)
            };
            reply(outcome);
        }
    }
);

/// 主线程：建（或复用）manager，并挂上 delegate。
fn manager() -> Retained<CLLocationManager> {
    MANAGER.with(|slot| {
        if let Some(existing) = slot.borrow().as_ref() {
            return existing.clone();
        }
        let mtm = MainThreadMarker::new().expect("location 的 manager 只能在主线程建");
        // SAFETY: `alloc` + `init`（NSObject 的指定初始化器）；对象活到本线程结束
        // （thread_local 持住 delegate，delegate 是弱引用）。
        let delegate: Retained<LocationDelegate> =
            unsafe { msg_send![LocationDelegate::alloc(mtm), init] };
        // SAFETY: 同上。CoreLocation 要求在有 run loop 的线程用，这里是主线程。
        let manager: Retained<CLLocationManager> =
            unsafe { msg_send![CLLocationManager::alloc(), init] };
        unsafe {
            manager.setDelegate(Some(ProtocolObject::from_ref(&*delegate)));
            manager.setDesiredAccuracy(100.0); // kCLLocationAccuracyHundredMeters
        }
        DELEGATE.with(|d| *d.borrow_mut() = Some(delegate));
        *slot.borrow_mut() = Some(manager.clone());
        manager
    })
}

/// 主线程：请求一次定位（结果经 `REPLY` 回轮询线程）。
fn request_fix() {
    if MainThreadMarker::new().is_none() {
        reply(Outcome::Error(ERR_UNAVAILABLE));
        return;
    }
    let manager = manager();
    // SAFETY: 主线程、只读授权态（`authorizationStatus_class` 已废弃，用实例方法）。
    let status = unsafe { manager.authorizationStatus() };
    if !authorized(status) {
        if status == CLAuthorizationStatus::NotDetermined {
            // 还没问过：先把系统弹窗叫出来（用户答完，下一次轮询就会拿到授权态）。
            unsafe { manager.requestWhenInUseAuthorization() };
            reply(Outcome::Error(ERR_NOT_ENABLED));
        } else {
            reply(Outcome::Error(ERR_DENIED));
        }
        return;
    }
    // SAFETY: 主线程、已授权。
    unsafe { manager.requestLocation() };
}

/// 主线程：请求授权（`NotDetermined` 时弹系统框）；已授权直接回 true。
fn request_authorization() -> bool {
    if MainThreadMarker::new().is_none() {
        return false;
    }
    let manager = manager();
    // SAFETY: 主线程、只读授权态。
    let status = unsafe { manager.authorizationStatus() };
    if authorized(status) {
        return true;
    }
    if denied(status) {
        return false;
    }
    // SAFETY: 主线程。
    unsafe { manager.requestWhenInUseAuthorization() };
    // 不在这里等：主线程阻塞会把系统弹窗冻住。等待留给调用方（轮询 / 命令线程）。
    false
}

/// 读总开关（懒读一次 `NSUserDefaults`；没显式关过 = 开）。
pub fn enabled() -> bool {
    if !PRIMED.swap(true, Ordering::Relaxed) {
        let defaults = NSUserDefaults::standardUserDefaults();
        let opted_out = defaults.boolForKey(&NSString::from_str(KEY_OPTOUT));
        ENABLED.store(!opted_out, Ordering::Relaxed);
    }
    ENABLED.load(Ordering::Relaxed)
}

fn persist(on: bool) {
    let defaults = NSUserDefaults::standardUserDefaults();
    defaults.setBool_forKey(!on, &NSString::from_str(KEY_OPTOUT));
}

/// 主线程：确认系统授权状态。`NotDetermined` 直接弹系统框并等答复（ADR-0044）；
/// 已授权回 true，被拒 / 超时回 false。等待在轮询线程，主线程不阻塞。
fn ensure_authorization() -> bool {
    let (tx, rx) = mpsc::channel();
    *lock() = Some(tx);
    dispatch2::DispatchQueue::main().exec_async(|| {
        let manager = manager();
        // SAFETY: 主线程、只读授权态。
        let status = unsafe { manager.authorizationStatus() };
        if authorized(status) {
            reply(Outcome::Authorized(true));
        } else if denied(status) {
            reply(Outcome::Authorized(false));
        } else {
            // 还没问过：弹系统框，delegate 的 did_change_authorization 会给答复。
            unsafe { manager.requestWhenInUseAuthorization() };
        }
    });
    matches!(rx.recv_timeout(GRANT_WAIT), Ok(Outcome::Authorized(true)))
}

/// 设置里的总开关：打开时顺手把系统授权跑一遍（等答复），关掉只记 optout。
/// 即便没来设置点过，开关默认也是开——授权由工具请求时按需弹框（ADR-0044）。
/// 返回「开关现在是否真的可用」——授权被拒时保持关闭，命令层据此回诚实的错误。
pub fn set_enabled(on: bool) -> bool {
    if !on {
        ENABLED.store(false, Ordering::Relaxed);
        persist(false);
        return true;
    }
    let (tx, rx) = mpsc::channel();
    *lock() = Some(tx);
    dispatch2::DispatchQueue::main().exec_async(|| {
        let authorized_now = request_authorization();
        if authorized_now {
            reply(Outcome::Authorized(true));
        }
        // 未授权时不回话：等 `locationManagerDidChangeAuthorization` 的答复。
    });
    let granted = match rx.recv_timeout(GRANT_WAIT) {
        Ok(Outcome::Authorized(ok)) => ok,
        _ => false,
    };
    ENABLED.store(granted, Ordering::Relaxed);
    persist(granted);
    granted
}

/// 轮询线程的一拍：CLI 有请求就取一次位回传。
pub fn poll(ep: &ipc::Endpoint) {
    let Ok(response) = ipc::request(ep, "GET", "/v1/connector/location/pending", None, true) else {
        return;
    };
    let Some(request_id) = response["data"]["request"]["id"]
        .as_str()
        .map(str::to_string)
    else {
        return;
    };
    if !enabled() {
        // 用户显式关了总开关：不取位、不弹框。
        post(
            ep,
            json!({ "request_id": request_id, "at": now_ms(), "error": ERR_NOT_ENABLED }),
        );
        return;
    }
    // 系统没授权就弹框等答复（ADR-0044）；拒绝 / 超时如实回。
    if !ensure_authorization() {
        post(
            ep,
            json!({ "request_id": request_id, "at": now_ms(), "error": ERR_DENIED }),
        );
        return;
    }
    let (tx, rx) = mpsc::channel();
    *lock() = Some(tx);
    dispatch2::DispatchQueue::main().exec_async(request_fix);
    let outcome = rx
        .recv_timeout(FIX_WAIT)
        .unwrap_or(Outcome::Error(ERR_UNAVAILABLE));
    match outcome {
        Outcome::Fix {
            lat,
            lon,
            accuracy,
            at,
        } => post(
            ep,
            json!({ "request_id": request_id, "lat": lat, "lon": lon, "accuracy_m": accuracy, "at": at }),
        ),
        Outcome::Error(code) => post(
            ep,
            json!({ "request_id": request_id, "at": now_ms(), "error": code }),
        ),
        // 授权回话在 ensure_authorization / set_enabled 处已消费；这里兜底当取不到。
        Outcome::Authorized(_) => post(
            ep,
            json!({ "request_id": request_id, "at": now_ms(), "error": ERR_UNAVAILABLE }),
        ),
    }
}

/// 回传失败就放弃：CLI 侧请求有 TTL，工具会如实报「没等到宿主」；重试只会拖住轮询线程。
fn post(ep: &ipc::Endpoint, body: serde_json::Value) {
    let _ = ipc::request(ep, "POST", "/v1/connector/location/fix", Some(&body), true);
}

/// 快照 connectors 段注入 / 覆盖 `location` 项（真实开关态由本壳持有，CLI 不知道）。
pub fn inject_connector(connectors: &mut serde_json::Value) {
    let Some(list) = connectors["connectors"].as_array_mut() else {
        return;
    };
    let entry = json!({ "id": "location", "connected": enabled() });
    if let Some(slot) = list
        .iter_mut()
        .find(|item| item["id"].as_str() == Some("location"))
    {
        *slot = entry;
    } else {
        list.push(entry);
    }
}

fn now_ms() -> i64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_millis() as i64)
        .unwrap_or(0)
}
