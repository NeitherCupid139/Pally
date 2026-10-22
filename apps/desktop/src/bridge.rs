//! 宿主桥组件（P0.9 联调）—— TSX 模块与 `pally` CLI 之间唯一的通道。
//!
//! - **宿主 → 模块**：后台线程每 2s 轮询 IPC（`task.list` + `approval.list`），
//!   快照变化时 `emit("snapshot", JSON 字符串)`，模块的 `onSnapshot` 收到。
//! - **模块 → 宿主**：`ref.command(...)`（主线程到达）：
//!   - `createTask {prompt}` → 后台 `POST /v1/task/run`；
//!   - `decideApproval {id}` → 后台取该审批详情，回主线程弹**原生**确认
//!     （P0.11：审批决定不经模块，见 `panels.rs`）。
//!
//! 桥只转发数据与意图；风险判定、参数哈希、状态转移都在 CLI。
//! CLI 未运行时轮询静默失败，模块保持 mock 演示。

use std::rc::Rc;
use std::sync::Arc;
use std::sync::atomic::{AtomicBool, Ordering};

use nsh_platform_macos::{ComponentContext, NativeComponent};
use nsh_platform_macos::objc2::rc::Retained;
use nsh_platform_macos::objc2::{MainThreadMarker, MainThreadOnly};
use nsh_platform_macos::objc2_app_kit::NSView;
use nsh_platform_macos::objc2_foundation::{NSPoint, NSRect, NSSize};
use serde_json::json;

use crate::{ipc, panels};

const COMPONENT_NAME: &str = "PallyBridge";
const POLL_INTERVAL: std::time::Duration = std::time::Duration::from_secs(2);

/// 把桥组件注册到 AppView（必须在 `load` 之前：只对之后创建的元素生效）。
pub fn register(app_view: &nsh_platform_macos::AppView) {
    app_view.register_component(
        COMPONENT_NAME,
        Rc::new(move |ctx: ComponentContext| {
            // 组件挂载在主线程执行（nsh 把 mount 批次派发到 main queue）。
            let mtm = MainThreadMarker::new().expect("组件工厂必须在主线程");
            let view = NSView::initWithFrame(
                NSView::alloc(mtm),
                NSRect::new(NSPoint::new(0.0, 0.0), NSSize::new(0.0, 0.0)),
            );
            let stop = Arc::new(AtomicBool::new(false));
            spawn_poll(ctx.clone(), Arc::clone(&stop));
            Box::new(PallyBridge {
                ctx,
                view,
                stop,
            })
        }),
    );
}

pub struct PallyBridge {
    ctx: ComponentContext,
    view: Retained<NSView>,
    /// 组件卸载（Drop）时让轮询线程退出。
    stop: Arc<AtomicBool>,
}

impl Drop for PallyBridge {
    fn drop(&mut self) {
        self.stop.store(true, Ordering::Relaxed);
    }
}

impl NativeComponent for PallyBridge {
    fn view(&self) -> Retained<NSView> {
        self.view.clone()
    }

    fn set_prop(&mut self, _name: &str, _value: Option<&serde_json::Value>) {
        // 模块不往桥发 props（数据走 emit 快照、意图走 command）。
    }

    fn command(&mut self, name: &str, args: &serde_json::Value) {
        match name {
            "createTask" => {
                let Some(prompt) = args["prompt"].as_str().map(str::to_string) else {
                    return;
                };
                if prompt.trim().is_empty() {
                    return;
                }
                // 阻塞 IPC 不进主线程。
                std::thread::spawn(move || {
                    let Ok(ep) = ipc::Endpoint::discover() else {
                        eprintln!("pally: CLI 未运行（先 `pally serve`），任务未创建");
                        return;
                    };
                    let body = json!({
                        "schema_version": 1,
                        "idempotency_key": format!("bridge-create-{}", now_ms()),
                        "client": "desktop-bridge",
                        "prompt": prompt,
                    });
                    if let Err(e) = ipc::request(&ep, "POST", "/v1/task/run", Some(&body), false) {
                        eprintln!("pally: 建任务失败：{e}");
                    }
                });
            }
            "modelImportScan" => {
                let ctx = self.ctx.clone();
                std::thread::spawn(move || {
                    let Ok(ep) = ipc::Endpoint::discover() else {
                        eprintln!("pally: CLI 未运行，无法扫描模型导入");
                        return;
                    };
                    match ipc::request(&ep, "GET", "/v1/model/import/scan", None, true) {
                        Ok(resp) => {
                            let items = resp["data"].clone();
                            ctx.emit(
                                "modelImports",
                                serde_json::Value::String(items.to_string()),
                            );
                        }
                        Err(e) => eprintln!("pally: 扫描模型导入失败：{e}"),
                    }
                });
            }
            "modelImportApply" => {
                let Some(id) = args["id"].as_str().map(str::to_string) else {
                    return;
                };
                let ctx = self.ctx.clone();
                std::thread::spawn(move || {
                    let done = |ok: bool, error: Option<String>| {
                        let payload = json!({ "ok": ok, "id": id, "error": error });
                        ctx.emit(
                            "modelImportDone",
                            serde_json::Value::String(payload.to_string()),
                        );
                    };
                    let Ok(ep) = ipc::Endpoint::discover() else {
                        done(false, Some("pally CLI 未运行".into()));
                        return;
                    };
                    let body = json!({
                        "schema_version": 1,
                        "idempotency_key": format!("model-import-{id}-{}", now_ms()),
                        "client": "desktop-bridge",
                        "id": id,
                    });
                    match ipc::request(&ep, "POST", "/v1/model/import/apply", Some(&body), true) {
                        Ok(_) => done(true, None),
                        Err(e) => done(false, Some(e)),
                    }
                });
            }
            "decideApproval" => {
                let Some(id) = args["id"].as_str().map(str::to_string) else {
                    return;
                };
                std::thread::spawn(move || match fetch_approval(&id) {
                    Some(item) => {
                        // NSAlert 必须在主线程；取详情已在后台完成。
                        dispatch2::DispatchQueue::main().exec_async(move || {
                            if let Some(mtm) = MainThreadMarker::new() {
                                panels::decide_item(mtm, &item);
                            }
                        });
                    }
                    None => eprintln!("pally: 找不到待审批 {id}（可能已过期或已决定）"),
                });
            }
            _ => {}
        }
    }
}

// ---------- 轮询 ----------

fn spawn_poll(ctx: ComponentContext, stop: Arc<AtomicBool>) {
    std::thread::spawn(move || {
        let mut last = String::new();
        loop {
            if stop.load(Ordering::Relaxed) {
                break;
            }
            std::thread::sleep(POLL_INTERVAL);
            let Ok(snap) = snapshot() else {
                continue; // CLI 未运行：保持静默，模块用 mock
            };
            if snap != last {
                last = snap.clone();
                ctx.emit("snapshot", serde_json::Value::String(snap));
            }
        }
    });
}

/// 拉一次快照（任务 + 待审批）。
fn snapshot() -> Result<String, String> {
    let ep = ipc::Endpoint::discover()?;
    let tasks = ipc::request(&ep, "GET", "/v1/task/list", None, false)?;
    let approvals = ipc::request(&ep, "GET", "/v1/approval/list?id=%25", None, false)?;
    Ok(json!({
        "tasks": tasks["data"],
        "approvals": approvals["data"],
    })
    .to_string())
}

fn fetch_approval(id: &str) -> Option<serde_json::Value> {
    let ep = ipc::Endpoint::discover().ok()?;
    let resp = ipc::request(&ep, "GET", "/v1/approval/list?id=%25", None, false).ok()?;
    resp["data"]
        .as_array()?
        .iter()
        .find(|a| a["id"].as_str() == Some(id))
        .cloned()
}

fn now_ms() -> u128 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_millis())
        .unwrap_or(0)
}
