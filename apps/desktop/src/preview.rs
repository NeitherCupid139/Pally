//! 宿主原生预览窗口（macOS WKWebView）—— 任务产物的 HTML 与本机 dev server
//! 由**宿主**打开。
//!
//! 为什么不把 `webview` 能力授予 TSX 模块：模块是沙箱里的界面代码，`webview`
//! 一旦下发，任何一段模块代码都能加载任意页面（含远程页），能力边界就没了。
//! 这里改成「模块只发意图、宿主判定并开窗」：模块经 `PallyBridge` 发
//! `previewArtifact {path}` 或 `previewArtifact {url}`，开不开、开什么全由本
//! 文件判定——`shared/host-capabilities.json` 因此仍然没有 `webview`
//! （`main.rs` 的 `grant_tests` 仍断言它缺席）。
//!
//! 两条路，闸门分开：
//!
//! **文件模式**（`{path}`）—— 四道闸（全部在宿主侧）：
//! 1. 绝对路径，canonicalize 后必须落在 CLI 的 `work_dir` 内
//!    （`GET /v1/resources` → `data.storage.work_dir`，短 TTL 缓存）；
//! 2. 必须是**普通文件**（不是目录 / 设备 / 指向目录的软链）；
//! 3. 扩展名 `.html` / `.htm`；
//! 4. ≤ 20 MiB。
//!
//! **URL 模式**（`{url}`，agent 起的 dev server）—— 纯 Rust 的四道闸：
//! 1. scheme 恰好 `http`（dev server 没有 TLS，`https` 一并拒绝）；
//! 2. host 恰好 `127.0.0.1` 或 `[::1]`（拒 `localhost` / `0.0.0.0` /
//!    局域网 IP / DNS 域名）；
//! 3. 显式端口，1..=65535（0 / 缺省都不认）；
//! 4. 不带 userinfo（authority 里出现 `@` 即拒）。
//!
//! 通过后起一个独立的 `NSWindow` + `WKWebView`：
//! - 文件模式：`loadFileURL:allowingReadAccessToURL:` 只把**文件所在目录**
//!   的读权限交给 WebKit（不给 `work_dir` 根，同目录之外的产物一概读不到）；
//! - URL 模式：`loadRequest:`，不授予任何本地读权限；导航 delegate 只放行
//!   scheme + host + port 与目标 **origin 完全一致** 的 `http` 请求；
//! - 两种模式都只放行「本窗口该看的东西」：文件模式仅 `file:`，URL 模式仅
//!   那个 dev server 的 origin。其余导航（跨 host / 跨端口 / `https:` /
//!   `about:` / `data:` / 页面脚本跳转）一律 cancel；
//! - 预览页的 JS 是开着的（页面本身要跑），但它跑在独立的 WKWebView 里，
//!   拿不到 `x-pally-token`、摸不到 loopback IPC、读不到 `~/.pally/ipc.json`，
//!   与 NSH/CLI 沙箱完全隔离。
//!
//! 线程纪律：文件模式的校验要读 CLI（`/v1/resources`，IPC 读超时 10s），
//! **不能占主线程**；`bridge.rs` 在后台线程调用 [`open`] / [`open_url`]，
//! 窗口创建由本模块派发回主线程（AppKit / WebKit 都是主线程对象）。

use std::cell::RefCell;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::Mutex;
use std::time::{Duration, Instant};

use nsh_platform_macos::objc2::rc::Retained;
use nsh_platform_macos::objc2::runtime::ProtocolObject;
use nsh_platform_macos::objc2::{
    define_class, msg_send, DefinedClass, MainThreadMarker, MainThreadOnly,
};
use nsh_platform_macos::objc2_app_kit::{
    NSBackingStoreType, NSWindow, NSWindowDelegate, NSWindowStyleMask,
};
use nsh_platform_macos::objc2_foundation::{
    NSNotification, NSObject, NSObjectProtocol, NSPoint, NSRect, NSSize, NSString, NSURLRequest,
    NSURL,
};
use objc2_web_kit::{
    WKNavigationAction, WKNavigationActionPolicy, WKNavigationDelegate, WKWebView,
    WKWebViewConfiguration,
};

use crate::ipc;

/// 预览文件的大小上限。再大就不是「看一眼产物」了：解析、排版都把主线程
/// 拖住，收益全无。
const MAX_PREVIEW_BYTES: u64 = 20 * 1024 * 1024;

/// `work_dir` 的缓存时长。预览是低频动作：10s 够连续点开几个产物，
/// CLI 换工作区（重启）后也能很快跟上。
const WORK_DIR_TTL: Duration = Duration::from_secs(10);

/// `GET /v1/resources` 里允许预览的工作区列表短 TTL 缓存（进程内单份）。
static WORK_DIRS: Mutex<Option<(Instant, Vec<PathBuf>)>> = Mutex::new(None);

/// 预览窗口序号：`windowWillClose:` 里按它对位 `PREVIEWS` 条目——文件模式的
/// origin 全是 `None`，按 origin 找会摘错窗口。
static PREVIEW_SEQ: AtomicU64 = AtomicU64::new(0);

/// 校验通过的目标：canonicalize 过的文件 + 只授予读权限的目录。
#[derive(Debug)]
struct Target {
    file: PathBuf,
    dir: PathBuf,
}

/// URL 模式校验通过的目标：规范化后的地址 + 允许的 origin。
///
/// `host` 存的是**规范化的 URL host**（IPv6 不带方括号，与 `NSURL.host`
/// 一致），导航闸门拿它和 `(host, port)` 逐字比对。
#[derive(Debug, PartialEq, Eq)]
pub struct UrlTarget {
    /// 重建后的完整地址（三段式，尾段没有时补 `/`）。
    pub url: String,
    /// 规范化 host：`127.0.0.1` 或 `::1`。
    pub host: String,
    /// 显式端口（1..=65535）。
    pub port: u16,
}

/// 宿主预览入口：先校验，再开窗。
///
/// 可在**任意线程**调用：校验（含一次 `/v1/resources` 请求）在当前线程完成，
/// 窗口创建派发回主线程。`bridge.rs` 因此在后台线程调它，主线程不被 IPC 卡住。
pub fn open(path: &str) -> Result<(), String> {
    let dirs = work_dirs()?;
    let target = validate_in(&dirs, path)?;
    present_on_main(target)
}

/// URL 模式的宿主入口：先校验，再开窗。
///
/// 可在**任意线程**调用：校验是纯函数（不碰 CLI / 文件系统），窗口创建派发回
/// 主线程。`bridge.rs` 在后台线程调它，与文件模式保持同一姿势。
pub fn open_url(url: &str) -> Result<(), String> {
    let target = validate_url(url)?;
    present_url_on_main(target)
}

/// 允许预览的工作区列表：`GET /v1/resources` 的 `storage.work_dir` 与
/// `storage.work_dirs`（含各助理绑定的工作区），短 TTL 缓存。
///
/// CLI 未运行时如实报错（预览不能猜一个目录出来——猜错就等于把闸门拆了）。
fn work_dirs() -> Result<Vec<PathBuf>, String> {
    let now = Instant::now();
    if let Ok(guard) = WORK_DIRS.lock() {
        if let Some((at, dirs)) = guard.as_ref() {
            if now.duration_since(*at) < WORK_DIR_TTL {
                return Ok(dirs.clone());
            }
        }
    }
    let ep = ipc::Endpoint::discover()?;
    let res = ipc::request(&ep, "GET", "/v1/resources", None, false)?;
    let raw = res["data"]["storage"]["work_dir"]
        .as_str()
        .ok_or("`/v1/resources` 未给出 storage.work_dir（CLI 版本过旧？）")?;
    let default_dir = PathBuf::from(raw);
    if !default_dir.is_absolute() {
        return Err(format!("storage.work_dir 不是绝对路径：{raw}"));
    }
    let mut dirs = vec![default_dir];
    if let Some(arr) = res["data"]["storage"]["work_dirs"].as_array() {
        for item in arr {
            if let Some(s) = item.as_str() {
                let p = PathBuf::from(s);
                if p.is_absolute() && !dirs.contains(&p) {
                    dirs.push(p);
                }
            }
        }
    }
    if let Ok(mut guard) = WORK_DIRS.lock() {
        *guard = Some((now, dirs.clone()));
    }
    Ok(dirs)
}

/// 纯 Rust 的路径闸门（单目录兼容入口，单测用）。
#[cfg(test)]
fn validate(work_dir: &Path, path: &str) -> Result<Target, String> {
    validate_in(&[work_dir.to_path_buf()], path)
}

/// 纯 Rust 的路径闸门（支持默认工作区 + 各助理绑定工作区）。
fn validate_in(work_dirs: &[PathBuf], path: &str) -> Result<Target, String> {
    // ① 绝对路径 → canonicalize → 必须落在任一允许的工作区内。
    //    先挡相对路径（`a/../../..` 这类伪装），再 canonicalize：
    //    canonicalize 解掉全部软链，越界软链在这一步就露出真实位置。
    let raw = Path::new(path);
    if !raw.is_absolute() {
        return Err(format!("预览路径必须是绝对路径：{path}"));
    }
    let roots: Vec<PathBuf> = work_dirs
        .iter()
        .filter_map(|d| d.canonicalize().ok())
        .collect();
    if roots.is_empty() {
        return Err("没有可用的工作目录".to_string());
    }
    let file = raw
        .canonicalize()
        .map_err(|e| format!("预览文件不存在：{path}（{e}）"))?;
    if !roots.iter().any(|root| file.starts_with(root)) {
        return Err(format!("预览文件不在工作目录内：{}", file.display()));
    }

    // ② 普通文件：canonicalize 已解掉软链，这里的 is_file 就是真实文件。
    let meta = std::fs::metadata(&file).map_err(|e| format!("读取文件信息失败：{e}"))?;
    if !meta.is_file() {
        return Err(format!("预览目标不是普通文件：{}", file.display()));
    }

    // ③ 扩展名白名单（大小写都收，`.HTML` 在 macOS 上很常见）。
    let ext = file
        .extension()
        .and_then(|e| e.to_str())
        .map(str::to_ascii_lowercase)
        .unwrap_or_default();
    if ext != "html" && ext != "htm" {
        return Err(format!("只支持预览 .html / .htm：{}", file.display()));
    }

    // ④ 体积闸。
    if meta.len() > MAX_PREVIEW_BYTES {
        return Err(format!(
            "预览文件超过 20 MiB：{}（{} 字节）",
            file.display(),
            meta.len()
        ));
    }

    let dir = file
        .parent()
        .ok_or_else(|| format!("预览文件没有所在目录：{}", file.display()))?
        .to_path_buf();
    Ok(Target { file, dir })
}

/// 纯 Rust 的 URL 闸门（单测只测这一层，不碰 AppKit）。
///
/// 与 CLI 侧 `deliverables` 的同名闸门同构。手写解析而不是引 `url` crate：
/// 规则只有四条，手工解析能把「哪里算 host、哪里算端口」摆在明处，也不为
/// 一个闸门多引依赖。
fn validate_url(url: &str) -> Result<UrlTarget, String> {
    // ① scheme 恰好 `http`（dev server 没有 TLS；`https` / `file` / `data`
    //    前缀不匹配，全部在这一步拒绝）。
    let rest = url
        .strip_prefix("http://")
        .ok_or_else(|| format!("预览地址必须以 http:// 开头：{url}"))?;

    // ② authority 到第一个 `/` `?` `#` 为止；之后（path / query / fragment）
    //    原样带到目标地址里——页面路由由 dev server 自己决定。
    let end = rest.find(['/', '?', '#']).unwrap_or(rest.len());
    let (authority, tail) = rest.split_at(end);
    if authority.is_empty() {
        return Err(format!("预览地址缺少 host：{url}"));
    }
    // ③ 用户信息：`user:pass@` 会让「看起来是回环」的地址指向别处，一律拒绝。
    if authority.contains('@') {
        return Err(format!("预览地址不允许携带用户信息：{url}"));
    }

    // ④ 拆 host:port。IPv6 必须带方括号（与浏览器里手输的姿势一致），
    //    方括号里只接受 `::1`。
    let (raw_host, raw_port, ipv6) = if let Some(bracketed) = authority.strip_prefix('[') {
        let close = bracketed
            .find(']')
            .ok_or_else(|| format!("预览地址的 IPv6 host 缺少 `]`：{url}"))?;
        let port = bracketed[close + 1..]
            .strip_prefix(':')
            .ok_or_else(|| format!("预览地址必须显式给出端口：{url}"))?;
        (&bracketed[..close], port, true)
    } else {
        let (host, port) = authority
            .rsplit_once(':')
            .ok_or_else(|| format!("预览地址必须显式给出端口：{url}"))?;
        (host, port, false)
    };

    // ⑤ 只认字面回环地址：`localhost` 是别名（hosts 可改写）、`0.0.0.0`
    //    监听所有网卡、局域网 IP 与域名更不用说。
    let host = match (ipv6, raw_host) {
        (false, "127.0.0.1") => "127.0.0.1".to_string(),
        (true, "::1") => "::1".to_string(),
        _ => return Err(format!("预览地址只支持 127.0.0.1 或 [::1]：{url}")),
    };

    // ⑥ 端口：显式、纯数字、1..=65535（0 是「让系统挑一个」，连不上）。
    if raw_port.is_empty() || raw_port.len() > 5 || !raw_port.bytes().all(|b| b.is_ascii_digit()) {
        return Err(format!("预览地址的端口必须是 1..=65535：{url}"));
    }
    let port = raw_port
        .parse::<u16>()
        .ok()
        .filter(|p| *p != 0)
        .ok_or_else(|| format!("预览地址的端口必须是 1..=65535：{url}"))?;

    // ⑦ 用解析出的分量重建地址：NSURL 只看到 `http://host:port` + 尾段，
    //    与上面的判定逐字一致。
    let authority = if ipv6 {
        format!("[{host}]:{port}")
    } else {
        format!("{host}:{port}")
    };
    let tail = if tail.is_empty() { "/" } else { tail };
    Ok(UrlTarget {
        url: format!("http://{authority}{tail}"),
        host,
        port,
    })
}

/// 开窗：已在主线程就直接开，否则派发到主队列。
fn present_on_main(target: Target) -> Result<(), String> {
    if MainThreadMarker::new().is_some() {
        return present(target);
    }
    dispatch2::DispatchQueue::main().exec_async(move || {
        if MainThreadMarker::new().is_some() {
            if let Err(e) = present(target) {
                eprintln!("[preview] {e}");
            }
        }
    });
    Ok(())
}

/// URL 模式的开窗入口（线程纪律同 [`present_on_main`]）。
fn present_url_on_main(target: UrlTarget) -> Result<(), String> {
    if MainThreadMarker::new().is_some() {
        return present_url(target);
    }
    dispatch2::DispatchQueue::main().exec_async(move || {
        if MainThreadMarker::new().is_some() {
            if let Err(e) = present_url(target) {
                eprintln!("[preview] {e}");
            }
        }
    });
    Ok(())
}

/// 主线程：独立窗口 + WKWebView + 导航 delegate（文件 / URL 两种模式共用）。
///
/// `origin` 交给 delegate：文件模式是 `None`（只放行 `file:`），URL 模式是目标
/// dev server 的 `(host, port)`。窗口**先不显示**：调用方载入内容后再
/// `center` + `makeKeyAndOrderFront`，免得先闪一个白框。
fn make_window(
    mtm: MainThreadMarker,
    title: &str,
    origin: Option<(String, u16)>,
) -> (
    Retained<NSWindow>,
    Retained<WKWebView>,
    Retained<PreviewNavigationDelegate>,
    u64,
) {
    let frame = NSRect::new(NSPoint::new(0.0, 0.0), NSSize::new(1024.0, 720.0));
    // SAFETY: 主线程 + 两个类的指定初始化器（`WKWebViewConfiguration` 的
    // `init` 只建默认配置，不做任何外部输入解析）。
    let config = unsafe { WKWebViewConfiguration::init(WKWebViewConfiguration::alloc(mtm)) };
    let webview =
        unsafe { WKWebView::initWithFrame_configuration(WKWebView::alloc(mtm), frame, &config) };

    let style = NSWindowStyleMask::Titled
        | NSWindowStyleMask::Closable
        | NSWindowStyleMask::Miniaturizable
        | NSWindowStyleMask::Resizable;
    // SAFETY: NSWindow 的指定初始化器（与 `main.rs` 主窗口同一姿势）。
    let window = unsafe {
        NSWindow::initWithContentRect_styleMask_backing_defer(
            NSWindow::alloc(mtm),
            frame,
            style,
            NSBackingStoreType::Buffered,
            false,
        )
    };
    // SAFETY: `releasedWhenClosed` 对非 panel 窗口总是安全；窗口引用由
    // `PREVIEWS` 持有（见下），关掉窗口也不会提前释放对象。
    unsafe { window.setReleasedWhenClosed(false) };
    window.setTitle(&NSString::from_str(title));
    window.setContentView(Some(&webview));

    // 导航闸门按窗口存放：ivars 在 `init` 之前填好，selector 由 `define_class!`
    // 生成；delegate 是 weak 属性，它的 `Retained` 由 `PREVIEWS` 持有——条目在
    // `windowWillClose:` 里摘除（窗口 / WKWebView / WebContent 随之释放）。
    let token = PREVIEW_SEQ.fetch_add(1, Ordering::Relaxed) + 1;
    let this = PreviewNavigationDelegate::alloc(mtm).set_ivars(PreviewNavigationDelegateIvars {
        origin,
        token,
        window: window.clone(),
    });
    // SAFETY: 主线程 + ivars 已初始化；`init` 只是 NSObject 的指定初始化器。
    let delegate: Retained<PreviewNavigationDelegate> = unsafe { msg_send![super(this), init] };
    // SAFETY: `navigationDelegate` 是 weak 属性——delegate 由 `PREVIEWS` 持有。
    unsafe { webview.setNavigationDelegate(Some(ProtocolObject::from_ref(&*delegate))) };
    // 关窗回收的入口（pip.rs 同款）：窗口 delegate 是 weak，`PREVIEWS` 里的
    // 强引用负责让它活到关窗那一刻。
    window.setDelegate(Some(ProtocolObject::from_ref(&*delegate)));

    (window, webview, delegate, token)
}

/// 主线程：载入已校验的文件（读权限只到文件所在目录）。
fn present(target: Target) -> Result<(), String> {
    let mtm = MainThreadMarker::new().ok_or("预览窗口只能在主线程创建")?;
    let file = target.file.to_str().ok_or("预览路径不是有效 UTF-8")?;
    let dir = target.dir.to_str().ok_or("预览目录不是有效 UTF-8")?;
    let name = target
        .file
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("预览");

    let (window, webview, delegate, token) = make_window(mtm, &format!("预览 · {name}"), None);

    let file_url = NSURL::fileURLWithPath(&NSString::from_str(file));
    let dir_url = NSURL::fileURLWithPath(&NSString::from_str(dir));
    // SAFETY: 两个 URL 都指向刚校验过的本机路径；读权限只到文件所在目录。
    unsafe { webview.loadFileURL_allowingReadAccessToURL(&file_url, &dir_url) };

    window.center();
    window.makeKeyAndOrderFront(None);
    PREVIEWS.with(|p| {
        p.borrow_mut().push(OpenPreview {
            token,
            _window: window,
            _delegate: delegate,
        });
    });
    Ok(())
}

/// 主线程：载入已校验的 dev server 地址（`loadRequest:`，不授予任何本地读权限
/// ——页面只能通过 HTTP 拿自己的资源）。
fn present_url(target: UrlTarget) -> Result<(), String> {
    let mtm = MainThreadMarker::new().ok_or("预览窗口只能在主线程创建")?;
    let ns_url = NSURL::URLWithString(&NSString::from_str(&target.url))
        .ok_or_else(|| format!("预览地址无法解析：{}", target.url))?;
    let display_host = if target.host.contains(':') {
        format!("[{}]", target.host)
    } else {
        target.host.clone()
    };

    let (window, webview, delegate, token) = make_window(
        mtm,
        &format!("预览 · {display_host}:{}", target.port),
        Some((target.host, target.port)),
    );

    let request = NSURLRequest::requestWithURL(&ns_url);
    // SAFETY: 主线程；请求只指向刚校验过的地址。
    unsafe { webview.loadRequest(&request) };

    window.center();
    window.makeKeyAndOrderFront(None);
    PREVIEWS.with(|p| {
        p.borrow_mut().push(OpenPreview {
            token,
            _window: window,
            _delegate: delegate,
        });
    });
    Ok(())
}

/// 已打开的预览窗口（主线程局内）。**引用必须留着**：`navigationDelegate`
/// 是 weak，WKWebView 不持有它在 Rust 侧的 `Retained`，扔了就悬垂。
/// 条目由 `windowWillClose:` 按 token 自摘——摘除即整条释放窗口与
/// WebContent 进程（此前只增不减，关掉的预览常驻内存）。
struct OpenPreview {
    token: u64,
    _window: Retained<NSWindow>,
    _delegate: Retained<PreviewNavigationDelegate>,
}

thread_local! {
    /// 预览窗口表：开窗登记、`windowWillClose:` 按 token 摘除。窗口与
    /// delegate 的强引用都在这里，条目一摘，整条 WebKit 对象链随之释放。
    static PREVIEWS: RefCell<Vec<OpenPreview>> = const { RefCell::new(Vec::new()) };
}

/// 导航 delegate 的 ivars：本窗口允许的 origin + 关窗回收所需的窗口与序号。
///
/// `origin`：文件模式是 `None`（只放行 `file:`）；URL 模式是目标 dev server 的
/// `(host, port)`（host 已规范化：IPv6 不带方括号）。
struct PreviewNavigationDelegateIvars {
    origin: Option<(String, u16)>,
    /// 本窗口的强引用（随 delegate 走）：关窗时先摘 WebKit 回调再释放窗口。
    window: Retained<NSWindow>,
    /// `PREVIEWS` 对位序号（文件模式的 origin 全是 `None`，不能按 origin 摘）。
    token: u64,
}

define_class!(
    /// 预览窗口的导航策略：文件模式只放行 `file:`，URL 模式只放行**同 origin**
    /// 的 `http`。
    ///
    /// 产物 HTML 与 dev server 页面都是不可信内容：页面里的 `<a href>`、
    /// `location.href`、`window.open`、服务端 3xx 重定向都会走到这里。文件模式
    /// 不给它联网能力；URL 模式只给「这一个 dev server」的 origin——跨 host、
    /// 跨端口（含 `localhost` 别名）、`https:`、`file:`、`about:blank` 一律
    /// cancel。
    #[unsafe(super(NSObject))]
    #[thread_kind = MainThreadOnly]
    #[name = "PallyPreviewNavigationDelegate"]
    #[ivars = PreviewNavigationDelegateIvars]
    struct PreviewNavigationDelegate;

    unsafe impl NSObjectProtocol for PreviewNavigationDelegate {}

    unsafe impl NSWindowDelegate for PreviewNavigationDelegate {
        /// 关窗：切断 WebKit 异步回调（停加载 + 摘导航 delegate），再从
        /// `PREVIEWS` 摘掉本条目——窗口 / WKWebView / WebContent 进程内存随之
        /// 释放。此前条目只增不减，每个关掉的预览窗都常驻一份 WebContent
        /// （50–150 MB 量级，长时间用预览会持续吃内存）。
        #[unsafe(method(windowWillClose:))]
        fn window_will_close(&self, _notification: Option<&NSNotification>) {
            // 先取本地副本：摘条目会释放本 delegate（最后一个强引用就在
            // `PREVIEWS` 里），之后不再碰 self——与 pip.rs 的关窗清理同款。
            let window = self.ivars().window.clone();
            let token = self.ivars().token;
            if let Some(view) = window.contentView() {
                let none: Option<&ProtocolObject<dyn WKNavigationDelegate>> = None;
                // SAFETY: contentView 就是建窗时塞进去的 WKWebView；主线程
                // 回调，两个 selector 都是 WebKit 文档明示的回收动作。
                unsafe {
                    let _: () = msg_send![&view, stopLoading];
                    let _: () = msg_send![&view, setNavigationDelegate: none];
                }
            }
            PREVIEWS.with_borrow_mut(|slots| slots.retain(|p| p.token != token));
        }
    }

    unsafe impl WKNavigationDelegate for PreviewNavigationDelegate {
        #[unsafe(method(webView:decidePolicyForNavigationAction:decisionHandler:))]
        fn decide_policy(
            &self,
            _web_view: &WKWebView,
            navigation_action: &WKNavigationAction,
            decision_handler: &block2::DynBlock<dyn Fn(WKNavigationActionPolicy)>,
        ) {
            // SAFETY: 主线程回调；`request` 是无副作用读取。
            let request = unsafe { navigation_action.request() };
            let policy = if self.allows(request.URL().as_deref()) {
                WKNavigationActionPolicy::Allow
            } else {
                WKNavigationActionPolicy::Cancel
            };
            decision_handler.call((policy,));
        }
    }
);

impl PreviewNavigationDelegate {
    /// 本窗口的放行判定：scheme / host / port 必须与窗口的 origin **完全一致**
    /// （文件模式则是必须为 `file:`）。
    fn allows(&self, url: Option<&NSURL>) -> bool {
        let Some(url) = url else {
            return false;
        };
        let scheme = url.scheme().map(|s| s.to_string()).unwrap_or_default();
        let host = url.host().map(|h| h.to_string()).unwrap_or_default();
        let port = url.port().map(|p| p.as_u16());
        match self.ivars().origin.as_ref() {
            None => scheme == "file",
            Some((allowed_host, allowed_port)) => {
                scheme == "http" && host == *allowed_host && port == Some(*allowed_port)
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// 独立临时目录（测试结束即删）。
    ///
    /// macOS 上 `std::env::temp_dir()` 是 `/var/...`，而真实路径是
    /// `/private/var/...`：校验两侧都 canonicalize，测试也刻意不做特殊处理——
    /// 这正是生产环境要能过的路径。
    struct TempDir(PathBuf);

    impl TempDir {
        fn new(tag: &str) -> Self {
            let nanos = std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .map(|d| d.as_nanos())
                .unwrap_or(0);
            let dir = std::env::temp_dir().join(format!(
                "pally-preview-{tag}-{}-{nanos}",
                std::process::id()
            ));
            std::fs::create_dir_all(&dir).expect("建临时目录");
            Self(dir)
        }

        fn path(&self) -> &Path {
            &self.0
        }

        /// 写一个文件；`len > 0` 时把它截到该长度（稀疏文件，不落盘）。
        fn write(&self, name: &str, len: u64) -> PathBuf {
            let path = self.0.join(name);
            std::fs::write(&path, b"<!doctype html><title>pally</title>").expect("写临时文件");
            if len > 0 {
                let f = std::fs::OpenOptions::new()
                    .write(true)
                    .open(&path)
                    .expect("打开临时文件");
                f.set_len(len).expect("截断到指定长度");
            }
            path
        }
    }

    impl Drop for TempDir {
        fn drop(&mut self) {
            let _ = std::fs::remove_dir_all(&self.0);
        }
    }

    fn as_str(path: &Path) -> &str {
        path.to_str().expect("临时路径是 UTF-8")
    }

    #[test]
    fn accepts_html_inside_work_dir() {
        let work = TempDir::new("ok");
        let file = work.write("report.html", 0);
        let target = validate(work.path(), as_str(&file)).expect("工作目录内的 HTML 应通过");
        assert_eq!(
            target.dir,
            work.path().canonicalize().unwrap(),
            "读权限只给文件所在目录"
        );
        assert!(target.file.ends_with("report.html"));
    }

    #[test]
    fn accepts_html_inside_any_configured_work_dir() {
        let default_work = TempDir::new("default");
        let agent_work = TempDir::new("agent");
        let file = agent_work.write("card.html", 0);
        let target = validate_in(
            &[
                default_work.path().to_path_buf(),
                agent_work.path().to_path_buf(),
            ],
            as_str(&file),
        )
        .expect("助理绑定工作区内的 HTML 应通过");
        assert_eq!(target.dir, agent_work.path().canonicalize().unwrap());
    }

    #[test]
    fn rejects_path_outside_work_dir() {
        let work = TempDir::new("in");
        let outside = TempDir::new("out");
        let file = outside.write("page.html", 0);
        let err = validate(work.path(), as_str(&file)).expect_err("工作目录外必须拒绝");
        assert!(err.contains("不在工作目录内"), "{err}");
    }

    #[test]
    fn rejects_relative_path() {
        let work = TempDir::new("rel");
        work.write("page.html", 0);
        let err = validate(work.path(), "page.html").expect_err("相对路径必须拒绝");
        assert!(err.contains("绝对路径"), "{err}");
    }

    #[test]
    fn rejects_non_html_extension() {
        let work = TempDir::new("ext");
        let file = work.write("notes.txt", 0);
        let err = validate(work.path(), as_str(&file)).expect_err("非 HTML 扩展名必须拒绝");
        assert!(err.contains("只支持预览"), "{err}");
    }

    #[test]
    fn rejects_missing_file() {
        let work = TempDir::new("gone");
        let missing = work.path().join("not-here.html");
        let err = validate(work.path(), as_str(&missing)).expect_err("不存在的文件必须拒绝");
        assert!(err.contains("不存在"), "{err}");
    }

    #[test]
    fn rejects_oversize_file() {
        let work = TempDir::new("big");
        let file = work.write("huge.html", MAX_PREVIEW_BYTES + 1);
        let err = validate(work.path(), as_str(&file)).expect_err("超过 20 MiB 必须拒绝");
        assert!(err.contains("20 MiB"), "{err}");
    }

    #[test]
    fn rejects_directory_named_like_html() {
        let work = TempDir::new("dir");
        let dir = work.path().join("fake.html");
        std::fs::create_dir(&dir).expect("建同名目录");
        let err = validate(work.path(), as_str(&dir)).expect_err("目录必须拒绝");
        assert!(err.contains("不是普通文件"), "{err}");
    }

    // ---------- URL 闸门 ----------

    #[test]
    fn accepts_loopback_dev_server_urls() {
        let v4 = validate_url("http://127.0.0.1:5173").expect("回环 v4 地址应通过");
        assert_eq!(v4.host, "127.0.0.1");
        assert_eq!(v4.port, 5173);
        assert_eq!(v4.url, "http://127.0.0.1:5173/", "没有尾段时补 `/`");

        // path / query / fragment 原样带过去（页面路由由 dev server 决定）。
        let deep = validate_url("http://127.0.0.1:3000/app/index.html?x=1#top")
            .expect("带路径的地址应通过");
        assert_eq!(deep.url, "http://127.0.0.1:3000/app/index.html?x=1#top");
        assert_eq!(deep.port, 3000);

        // IPv6 回环必须带方括号；规范化后 host 不带方括号（与 `NSURL.host` 一致）。
        let v6 = validate_url("http://[::1]:8080/").expect("回环 v6 地址应通过");
        assert_eq!(v6.host, "::1");
        assert_eq!(v6.port, 8080);
        assert_eq!(v6.url, "http://[::1]:8080/");
    }

    #[test]
    fn rejects_non_http_scheme() {
        for url in [
            "https://127.0.0.1:5173/",
            "file:///tmp/report.html",
            "data:text/html,<h1>x</h1>",
        ] {
            let err = validate_url(url).expect_err("非 http scheme 必须拒绝");
            assert!(err.contains("http://"), "{url} → {err}");
        }
    }

    #[test]
    fn rejects_non_loopback_hosts() {
        for url in [
            "http://localhost:5173/",
            "http://0.0.0.0:5173/",
            "http://192.168.1.5:5173/",
            "http://example.com:5173/",
            "http://[::]:5173/",
            "http://127.0.0.2:5173/",
        ] {
            let err = validate_url(url).expect_err("非回环 host 必须拒绝");
            assert!(err.contains("127.0.0.1 或 [::1]"), "{url} → {err}");
        }
    }

    #[test]
    fn rejects_missing_or_bad_port() {
        for url in [
            "http://127.0.0.1",
            "http://127.0.0.1:",
            "http://127.0.0.1:0/",
            "http://127.0.0.1:65536/",
            "http://127.0.0.1:abc/",
            "http://[::1]/",
        ] {
            let err = validate_url(url).expect_err("端口必须显式且合法");
            assert!(err.contains("端口"), "{url} → {err}");
        }
    }

    #[test]
    fn rejects_userinfo_and_garbage() {
        for url in [
            "http://user:{{PASSWORD_k3xq9m2p}}@127.0.0.1:5173/",
            "http://127.0.0.1:{{PASSWORD_8kfa2l6q}}@evil.example/",
        ] {
            let err = validate_url(url).expect_err("带用户信息的地址必须拒绝");
            assert!(err.contains("用户信息"), "{url} → {err}");
        }
        // `@` 只在 authority 里算数：path 里的 `@` 不影响 host。
        let path_at =
            validate_url("http://127.0.0.1:5173/../@evil").expect("path 里的 @ 不影响 host");
        assert_eq!(path_at.host, "127.0.0.1");

        for url in ["", "127.0.0.1:5173", "http//127.0.0.1:5173", "http://"] {
            let err = validate_url(url).expect_err("非 URL 必须拒绝");
            assert!(
                err.contains("http://") || err.contains("缺少 host"),
                "{url} → {err}"
            );
        }
        let err = validate_url("http:///x").expect_err("空 authority 必须拒绝");
        assert!(err.contains("缺少 host"), "{err}");
    }
}
