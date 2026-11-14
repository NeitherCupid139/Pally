//! Craft（ADR-0037）：把 CLI 编好的 NSH 小应用在**同一个 `AppView`** 里原地加载。
//!
//! 三条事实决定了这里只有这么点代码：
//!
//! 1. **原地换应用**是 NSH 的既有能力：`AppView::load` 的语义是
//!    "Runs `app`, replacing what ran."（引擎按屏替换，进程与窗口都不重启）。
//! 2. **产物就是一整段 ES module 文本**：`GET /v1/craft/bundle?id=`（原生专用）
//!    给回 `Bundle::source` 直接能跑的那份代码——编译在 CLI 侧（`nsh-bundler`），
//!    宿主不做转译。
//! 3. **授予面是空集**：craft 应用声明的能力 ∩ 宿主授予 = 空——它没有网络、没有
//!    文件系统、没有 webview，只能画界面。取数与副作用仍走 CLI 的策略与审批。
//!
//! 受限数据桥 [`CRAFT_COMPONENT`]（名字 `PallyCraft`）只放三件事：开外链、预览产物、
//! 退回主界面。`PallyBridge` 在 craft 期间**不投递任何 CLI 快照**（`bridge.rs` 的
//! 工厂看到 [`is_open`] 就返回空组件）。

use std::sync::atomic::{AtomicBool, Ordering};
use std::time::Duration;

use nsh_engine::{parse_capabilities, App, Bundle, Policy};
use nsh_platform_macos::objc2::rc::Retained;
use nsh_platform_macos::objc2::runtime::Sel;
use nsh_platform_macos::objc2::{sel, MainThreadMarker, MainThreadOnly};
use nsh_platform_macos::objc2_app_kit::{NSMenu, NSMenuItem, NSView};
use nsh_platform_macos::objc2_foundation::{NSPoint, NSRect, NSSize, NSString};
use nsh_platform_macos::{AppView, AssetBase, ComponentContext, Components, NativeComponent};

use crate::ipc;

/// craft 应用期间为真：桥据此停止向应用投递 CLI 快照（受限子集，ADR-0037 D4）。
static CRAFT_OPEN: AtomicBool = AtomicBool::new(false);

/// 当前显示的是 craft 应用。
pub fn is_open() -> bool {
    CRAFT_OPEN.load(Ordering::Relaxed)
}

/// 受限数据桥的组件名（模型在 TSX 里 `nativeComponent("PallyCraft")`）。
pub const CRAFT_COMPONENT: &str = "PallyCraft";

thread_local! {
    /// 菜单项 tag → app id（`fill_menu` 重建菜单时同步刷新）。
    static MENU_IDS: std::cell::RefCell<Vec<String>> = const { std::cell::RefCell::new(Vec::new()) };
    /// 主 `AppView` 与它原本在跑的那份产物（随包内置模块，或验签下载包）。
    /// 两者都只在主线程碰（`AppView` 不是 `Send`）。
    static HOST: std::cell::RefCell<Option<Host>> = const { std::cell::RefCell::new(None) };
}

struct Host {
    view: std::rc::Rc<AppView>,
    /// 「退回主界面」要重新加载的那一份。
    main: Bundle,
}

/// 装好主 view 与主产物（`main.rs` 启动时调一次）。
pub fn install(view: std::rc::Rc<AppView>, main: Bundle) {
    HOST.with(|slot| *slot.borrow_mut() = Some(Host { view, main }));
}

/// 清单里的一行（`GET /v1/craft`）。
#[derive(Debug, Clone)]
pub struct Row {
    pub id: String,
    pub built: bool,
    pub bytes: u64,
}

/// 拉应用清单。CLI 没在跑 / 没应用时返回空表（菜单里显一行提示，不弹错）。
pub fn list() -> Vec<Row> {
    let Ok(ep) = ipc::Endpoint::discover() else {
        return Vec::new();
    };
    // 菜单打开是交互路径：超时给短一点，别让 CLI 卡住菜单。
    let resp = match ipc::request_with_timeout(
        &ep,
        "GET",
        "/v1/craft",
        None,
        false,
        Duration::from_secs(2),
    ) {
        Ok(v) => v,
        Err(e) => {
            eprintln!("[craft] 拉清单失败：{e}");
            return Vec::new();
        }
    };
    resp["data"]["apps"]
        .as_array()
        .map(|apps| {
            apps.iter()
                .filter_map(|a| {
                    Some(Row {
                        id: a["id"].as_str()?.to_owned(),
                        built: a["built"].is_object(),
                        bytes: a["built"]["bytes"].as_u64().unwrap_or(0),
                    })
                })
                .collect()
        })
        .unwrap_or_default()
}

/// 在同一个 view 里**原地加载** craft 应用（空授予面）。
///
/// 取产物是网络动作（IPC），放后台线程；`AppView::load` 必须回主线程。
/// 菜单动作因此立即返回，CLI 卡住也不会冻结界面。
pub fn open(id: &str) {
    let id = id.to_owned();
    std::thread::spawn(move || {
        let fetched = match fetch_bundle(&id) {
            Ok(v) => v,
            Err(e) => {
                eprintln!("[craft] 打开 {id} 失败：{e}");
                return;
            }
        };
        dispatch2::DispatchQueue::main().exec_async(move || {
            let (code, app_id, asset_root) = fetched;
            // 空授予面：craft 应用只画界面（`granted` 空集 = 什么都不放行）。
            let granted = match parse_capabilities("{}") {
                Ok(g) => g,
                Err(e) => {
                    eprintln!("[craft] 空授予面解析失败：{e}");
                    return;
                }
            };
            let bundle = Bundle::source(code)
                .with_policy(Policy {
                    granted: Some(granted),
                    ..Policy::default()
                })
                .with_app_id(app_id.as_deref());
            HOST.with(|slot| {
                let slot = slot.borrow();
                let Some(host) = slot.as_ref() else {
                    eprintln!("[craft] 宿主 view 未装好");
                    return;
                };
                // craft 应用的资源从它自己的目录解析（`asset:/…`）。
                host.view
                    .set_asset_base(asset_root.map(|dir| AssetBase::Directory(dir.into())));
                // 先置标记再 load：craft 应用里挂的 `PallyBridge` 拿到的是空组件。
                CRAFT_OPEN.store(true, Ordering::Relaxed);
                host.view.load(App::Js(bundle));
            });
        });
    });
}

/// 取产物（ES module 文本 + 身份 + 资源根）：`GET /v1/craft/bundle`（原生专用）。
/// 纯后台动作，不碰主线程状态。
fn fetch_bundle(id: &str) -> Result<(String, Option<String>, Option<String>), String> {
    let ep = ipc::Endpoint::discover()?;
    let path = format!("/v1/craft/bundle?id={}", urlencode(id));
    let resp = ipc::request(&ep, "GET", &path, None, true)?;
    if resp["status"].as_str() != Some("ok") {
        return Err(format!(
            "CLI 拒绝：{}",
            resp["error"]["message"].as_str().unwrap_or("未知原因")
        ));
    }
    let code = resp["data"]["code"]
        .as_str()
        .ok_or("响应里没有 code")?
        .to_owned();
    Ok((
        code,
        resp["data"]["app_id"].as_str().map(str::to_owned),
        resp["data"]["asset_root"].as_str().map(str::to_owned),
    ))
}

/// 退回主界面（重新加载随包内置模块 / 验签下载包）。
pub fn restore() {
    HOST.with(|slot| {
        let slot = slot.borrow();
        let Some(host) = slot.as_ref() else {
            return;
        };
        CRAFT_OPEN.store(false, Ordering::Relaxed);
        host.view
            .set_asset_base(Some(AssetBase::Directory(crate::asset_dir())));
        host.view.load(App::Js(host.main.clone()));
    });
}

/// 注册受限数据桥 `PallyCraft`：craft 应用唯一能用的宿主通道。
///
/// 与 `PallyBridge` 不同，这里**没有轮询、没有快照**：craft 应用拿不到 CLI 的
/// 任何数据；它能做的三件事都是宿主自己校验后执行的动作。
pub fn register(components: &Components) {
    components.register(
        CRAFT_COMPONENT,
        std::rc::Rc::new(move |ctx: ComponentContext| {
            // 组件挂载在主线程执行（nsh 把 mount 批次派发到 main queue）。
            let mtm = MainThreadMarker::new().expect("组件工厂必须在主线程");
            let view = NSView::initWithFrame(
                NSView::alloc(mtm),
                NSRect::new(NSPoint::new(0.0, 0.0), NSSize::new(0.0, 0.0)),
            );
            Box::new(CraftBridge { view, _ctx: ctx })
        }),
    );
}

struct CraftBridge {
    view: Retained<NSView>,
    /// 与 `PallyBridge` 同一姿势：留着上下文（本组件不 emit，只为将来扩展）。
    _ctx: ComponentContext,
}

impl NativeComponent for CraftBridge {
    fn view(&self) -> Retained<NSView> {
        self.view.clone()
    }

    fn set_prop(&mut self, _name: &str, _value: Option<&serde_json::Value>) {}

    fn command(&mut self, name: &str, args: &serde_json::Value) {
        match name {
            // 外链：scheme 白名单与打开动作都在宿主（`external.rs`）。
            "openExternal" => {
                let Some(url) = args["url"].as_str().map(str::to_string) else {
                    return;
                };
                std::thread::spawn(move || {
                    if let Err(e) = crate::external::open(&url) {
                        eprintln!("[craft] 拒绝打开 {url}：{e}");
                    }
                });
            }
            // 产物预览：校验（work_dir 内 / 回环 URL）与开窗都在宿主。
            "previewArtifact" => match (args["path"].as_str(), args["url"].as_str()) {
                (Some(path), None) => {
                    let path = path.to_string();
                    std::thread::spawn(move || {
                        if let Err(e) = crate::preview::open(&path) {
                            eprintln!("[craft] 拒绝预览 {path}：{e}");
                        }
                    });
                }
                (None, Some(url)) => {
                    let url = url.to_string();
                    std::thread::spawn(move || {
                        if let Err(e) = crate::preview::open_url(&url) {
                            eprintln!("[craft] 拒绝预览 {url}：{e}");
                        }
                    });
                }
                _ => eprintln!("[craft] previewArtifact 必须且只能给出 path 或 url"),
            },
            // 退回主界面：应用自己给一个出口，用户不必翻菜单。
            "craftExit" => restore(),
            other => eprintln!("[craft] 忽略 craft 应用发来的命令：{other}"),
        }
    }
}

/// 打开菜单时重建 Craft 子菜单：列应用 + 「退回主界面」。
///
/// 为什么每次打开时重建：清单是 CLI 侧的事实（模型随时可能新建 / 重编一个应用），
/// 壳不在启动时缓存它。应用 id 用菜单项的 **tag** 当索引带回来（`open_by_tag`），
/// 不往 `representedObject` 里塞对象。
pub fn fill_menu(mtm: MainThreadMarker, menu: &NSMenu, delegate: &crate::HostDelegate) {
    menu.removeAllItems();
    let rows = list();
    if rows.is_empty() {
        MENU_IDS.with(|ids| ids.borrow_mut().clear());
        let hint = menu_item(mtm, "（CLI 没在跑，或还没有 craft 应用）", None);
        hint.setEnabled(false);
        menu.addItem(&hint);
        return;
    }
    MENU_IDS.with(|ids| {
        let mut ids = ids.borrow_mut();
        ids.clear();
        for row in rows {
            let title = if row.built {
                format!("{}（{}）", row.id, human_bytes(row.bytes))
            } else {
                format!("{}（未构建）", row.id)
            };
            let item = menu_item(mtm, &title, Some(sel!(openCraft:)));
            // SAFETY: 目标只指向本壳的 HostDelegate（app.run 期间存活）。
            unsafe { item.setTarget(Some(delegate)) };
            item.setEnabled(row.built);
            item.setTag(ids.len() as isize);
            ids.push(row.id);
            menu.addItem(&item);
        }
    });
    if is_open() {
        menu.addItem(&NSMenuItem::separatorItem(mtm));
        let back = menu_item(mtm, "退回主界面", Some(sel!(closeCraft:)));
        // SAFETY: 同上。
        unsafe { back.setTarget(Some(delegate)) };
        menu.addItem(&back);
    }
}

/// 菜单动作：按 tag 取回 app id 并原地加载它。
pub fn open_by_tag(tag: isize) {
    let id = MENU_IDS.with(|ids| ids.borrow().get(tag.max(0) as usize).cloned());
    match id {
        Some(id) => open(&id),
        None => eprintln!("[craft] 菜单项对应的应用已经不在了（重新打开菜单）"),
    }
}

/// 菜单项构造（与 `main.rs` 的 `unsafe_item` 同姿势）。
fn menu_item(mtm: MainThreadMarker, title: &str, action: Option<Sel>) -> Retained<NSMenuItem> {
    unsafe {
        NSMenuItem::initWithTitle_action_keyEquivalent(
            NSMenuItem::alloc(mtm),
            &NSString::from_str(title),
            action,
            &NSString::from_str(""),
        )
    }
}

/// 菜单里显示的体积（只给人看，不参与任何判定）。
fn human_bytes(bytes: u64) -> String {
    if bytes >= 1024 * 1024 {
        format!("{:.1} MB", bytes as f64 / (1024.0 * 1024.0))
    } else if bytes >= 1024 {
        format!("{} KB", bytes / 1024)
    } else {
        format!("{bytes} B")
    }
}

/// app id 只允许 `[a-z0-9._-]`（与 CLI 同口径）；这里再过滤一次，防止拼出别的查询串。
fn urlencode(id: &str) -> String {
    id.chars()
        .filter(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | '_' | '-'))
        .collect()
}
