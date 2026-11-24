//! browser.rs —— agent-browser 观察面：会话发现 + 截屏流落盘。
//!
//! **只观察，不参与**：浏览器操作全部由 agent-browser 自己的 MCP server 承担
//! （`<data_dir>/mcp.json` 配 `agent-browser mcp`，工具以 `mcp__agent_browser__*`
//! 进 Registry，走 tools 的策略 / 审批 / 审计，R2 逐次闸门——零自研自动化）。
//! 本模块只做三件事，供面板「本机」页屏幕卡与宿主画中画消费：
//!
//! 1. 枚举本机活跃会话（`agent-browser session list`）；
//! 2. 对每个会话连它自带的 WS 截屏流（`--session X stream status --json`
//!    拿端口，连接参数 `?maxFps=2`），收到的 base64 JPEG 帧**原子写**
//!    `<data_dir>/browser-frames/<session>-<seq>.jpg`（每会话只留最新 3 张，
//!    换名即破消费方缓存）；
//! 3. 内存注册表 → `GET /v1/browser/sessions`。
//!
//! 未安装 agent-browser：一切静默为空（`session list` 起不来就清空注册表），
//! 不打扰日志。帧是网页画面，可能含敏感页面——只落本机 data_dir，
//! 不进日志与审计正文（NFR-PRIV-1）。

use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::{Mutex, OnceLock};
use std::time::Duration;

use futures::{SinkExt, StreamExt};
use tokio_tungstenite::{connect_async, tungstenite::Message};

/// agent-browser 的可执行名（PATH 上解析；未装即观察面为空）。
const BIN: &str = "agent-browser";
/// Pally 模板里给 MCP server 钉的会话名（`AGENT_BROWSER_SESSION`）。
/// 只用于消费方优先展示；会话发现不限于这个名字。
pub const PREFERRED_SESSION: &str = "pally";
const POLL_SECS: u64 = 2;
/// PATH 上找不到 agent-browser 时的复检间隔。没装就先不起进程（见
/// [`crate::util::which`]），隔这么久再查一次路径——运行中装上也能被发现。
const ABSENT_RECHECK_SECS: u64 = 30;
const FRAME_MAX_FPS: u32 = 2;
/// 面板预览只需缩略图：落盘前按最长边压到 960、JPEG 质量 75。
const FRAME_MAX_DIM: u32 = 960;
const FRAME_QUALITY: u8 = 75;
/// 每个会话在磁盘上保留的最新帧数（旧帧即删，消费方早已换新名）。
const KEEP_FRAMES: usize = 3;

/// 一个活跃会话的观察快照（`GET /v1/browser/sessions` 的行）。
#[derive(Debug, Clone, serde::Serialize)]
pub struct BrowserSessionView {
    /// agent-browser 会话名。
    pub name: String,
    /// 会话当前页面 URL（WS `url` 消息给的；拿不到为空串）。
    pub url: String,
    /// 最新帧的绝对路径（每帧新文件名，消费方换名即破缓存）。
    pub frame_path: String,
    /// 最新帧序号（文件名与它同源）。
    pub frame_rev: u64,
    /// 最近一次帧落盘时刻（ms epoch）。
    pub updated_at: i64,
}

fn registry() -> &'static Mutex<Vec<BrowserSessionView>> {
    static REG: OnceLock<Mutex<Vec<BrowserSessionView>>> = OnceLock::new();
    REG.get_or_init(|| Mutex::new(Vec::new()))
}

/// 注册表快照（按 updated_at 降序，最近活跃的在前）。
pub fn snapshot() -> Vec<BrowserSessionView> {
    let mut rows = registry().lock().map(|g| g.clone()).unwrap_or_default();
    rows.sort_by_key(|r| std::cmp::Reverse(r.updated_at));
    rows
}

fn upsert(view: BrowserSessionView) {
    if let Ok(mut g) = registry().lock() {
        if let Some(slot) = g.iter_mut().find(|s| s.name == view.name) {
            // url 只在有值时覆盖（WS 不一定每条都带）。
            if !view.url.is_empty() || slot.url.is_empty() {
                slot.url = view.url.clone();
            }
            slot.frame_path = view.frame_path.clone();
            slot.frame_rev = view.frame_rev;
            slot.updated_at = view.updated_at;
        } else {
            g.push(view);
        }
    }
}

fn set_url(name: &str, url: &str) {
    if let Ok(mut g) = registry().lock() {
        if let Some(slot) = g.iter_mut().find(|s| s.name == name) {
            slot.url = url.to_string();
        }
    }
}

fn remove_session(name: &str) {
    if let Ok(mut g) = registry().lock() {
        g.retain(|s| s.name != name);
    }
}

/// serve 启动时挂观察任务；`agent-browser` 不在 PATH 上时循环空转（静默）。
pub fn spawn_watch(data_dir: PathBuf) {
    tokio::spawn(async move {
        watch(data_dir).await;
    });
}

/// 已装状态 + 版本号（`agent-browser --version`，3s 超时）。设置页启用块吃这份。
pub async fn installed_status() -> (bool, Option<String>) {
    let version = run(BIN, &["--version"], 3).await;
    match version {
        Some(out) if !out.trim().is_empty() => (true, Some(out.trim().to_string())),
        _ => (false, None),
    }
}

/// 观察主循环：枚举会话 → 对齐 WS 连接 → 会话消失即清注册表。
async fn watch(data_dir: PathBuf) {
    let frames_dir = data_dir.join("browser-frames");
    // 会话名 → 我们已为它建连的 WS 端口；连接任务退出时自摘。
    let conns: std::sync::Arc<Mutex<HashMap<String, u16>>> =
        std::sync::Arc::new(Mutex::new(HashMap::new()));
    loop {
        // 没装：观察面置空，等一个复检间隔。此前每 2s 都真去 spawn 一次
        // `agent-browser session list` 再失败——没装这个工具的机器上，
        // 这一拍是 `pally serve` 空闲时最贵的单项开销。
        if crate::util::which(BIN).is_none() {
            let _ = crate::util::fenced("browser::watch", async {
                crate::util::lock(&conns).clear();
                if let Ok(mut g) = registry().lock() {
                    g.clear();
                }
            })
            .await;
            tokio::time::sleep(Duration::from_secs(ABSENT_RECHECK_SECS)).await;
            continue;
        }
        // 一轮 = 枚举会话 + 对齐连接；单轮 panic 只落日志，观察面下一轮自愈。
        let _ = crate::util::fenced("browser::watch", async {
            match session_list().await {
                Some(names) => {
                    for name in &names {
                        if let Some(port) = stream_port(name).await {
                            let fresh = {
                                let mut g = crate::util::lock(&conns);
                                // 同端口已有连接（或刚才还在）就不重连；端口变了才换。
                                match g.get(name) {
                                    Some(p) if *p == port => false,
                                    _ => {
                                        g.insert(name.clone(), port);
                                        true
                                    }
                                }
                            };
                            if fresh {
                                let task = stream_conn(
                                    frames_dir.clone(),
                                    name.clone(),
                                    port,
                                    std::sync::Arc::clone(&conns),
                                );
                                tokio::spawn(task);
                            }
                        }
                    }
                    // 消失的会话：清注册表 + 让连接任务自摘。
                    let gone: Vec<String> = {
                        let g = crate::util::lock(&conns);
                        g.keys().filter(|n| !names.contains(n)).cloned().collect()
                    };
                    for name in gone {
                        crate::util::lock(&conns).remove(&name);
                        remove_session(&name);
                    }
                    // 会话消失后没人再覆盖它的帧：按现存名单清一遍（含上次运行时留下的孤儿）。
                    let _ = crate::util::prune_frames(&frames_dir, &names).await;
                }
                // 未安装 / 起不来：观察面整体置空，不打日志。
                None => {
                    crate::util::lock(&conns).clear();
                    if let Ok(mut g) = registry().lock() {
                        g.clear();
                    }
                }
            }
        })
        .await;
        // 睡在闸门外：一轮 panic 也照常等到下一拍，不空转刷日志。
        tokio::time::sleep(Duration::from_secs(POLL_SECS)).await;
    }
}

/// 跑一条 agent-browser 命令，`timeout_secs` 内拿 stdout；失败 / 超时 = None。
async fn run(bin: &str, args: &[&str], timeout_secs: u64) -> Option<String> {
    let child = tokio::process::Command::new(bin)
        .args(args)
        .stdout(std::process::Stdio::piped())
        .stderr(std::process::Stdio::null())
        .kill_on_drop(true)
        .spawn()
        .ok()?;
    let out = tokio::time::timeout(Duration::from_secs(timeout_secs), child.wait_with_output())
        .await
        .ok()?
        .ok()?;
    if !out.status.success() {
        return None;
    }
    Some(String::from_utf8_lossy(&out.stdout).to_string())
}

/// `session list` 的文本输出 → 会话名列表。格式：
/// `Active sessions:` / `-> default` / `   agent1`（箭头标当前）。
async fn session_list() -> Option<Vec<String>> {
    let out = run(BIN, &["session", "list"], 5).await?;
    let mut names = Vec::new();
    for line in out.lines() {
        let name = line
            .trim()
            .strip_prefix("->")
            .map(str::trim)
            .unwrap_or(line.trim());
        let name = name.split_whitespace().next().unwrap_or("");
        // 跳过表头与空行；agent-browser 不装时这条命令直接起不来（None）。
        if !name.is_empty() && name != "sessions:" && !name.starts_with("Active") {
            names.push(name.to_string());
        }
    }
    (!names.is_empty()).then_some(names)
}

/// `--session X stream status --json` → 截屏流 WS 端口（未开 / 不给 = None）。
async fn stream_port(session: &str) -> Option<u16> {
    let out = run(
        BIN,
        &["--session", session, "stream", "status", "--json"],
        5,
    )
    .await?;
    let v: serde_json::Value = serde_json::from_str(out.trim()).ok()?;
    let port = v["port"].as_u64()?;
    (v["enabled"].as_bool().unwrap_or(false) && port > 0).then_some(port as u16)
}

/// 单会话的 WS 截屏流消费：帧落盘 + 注册表更新；断线退出并自摘连接表。
async fn stream_conn(
    frames_dir: PathBuf,
    name: String,
    port: u16,
    conns: std::sync::Arc<Mutex<HashMap<String, u16>>>,
) {
    let url = format!("ws://127.0.0.1:{port}/?maxFps={FRAME_MAX_FPS}");
    let Ok((ws, _)) = connect_async(url).await else {
        crate::util::lock(&conns).remove(&name);
        return;
    };
    let (mut write, mut read) = ws.split();
    // 序号起点取当日毫秒低位：serve 重启后不与旧文件重名（重名 = 消费方不换图）。
    let mut seq = (crate::util::now_ms() % 1_000_000) as u64;
    while let Some(msg) = read.next().await {
        match msg {
            Ok(Message::Text(t)) => {
                let Ok(v) = serde_json::from_str::<serde_json::Value>(t.as_str()) else {
                    continue;
                };
                match v["type"].as_str().unwrap_or("") {
                    "frame" => {
                        // 服务端给的 seq 优先；没有就本地递增。
                        let n = v["seq"].as_u64().unwrap_or_else(|| {
                            seq += 1;
                            seq
                        });
                        seq = n;
                        let Some(data) = v["data"].as_str() else {
                            continue;
                        };
                        if write_frame(&frames_dir, &name, n, data).await {
                            let path = frames_dir
                                .join(format!("{name}-{n}.jpg"))
                                .to_string_lossy()
                                .to_string();
                            upsert(BrowserSessionView {
                                name: name.clone(),
                                url: String::new(),
                                frame_path: path,
                                frame_rev: n,
                                updated_at: crate::util::now_ms(),
                            });
                        }
                    }
                    "url" => {
                        if let Some(u) = v["url"].as_str() {
                            set_url(&name, u);
                        }
                    }
                    _ => {}
                }
            }
            // 截屏流是单向消费：pong 之外不需要说话，但保活响应还是要给。
            Ok(Message::Ping(p)) => {
                let _ = write.send(Message::Pong(p)).await;
            }
            Ok(Message::Close(_)) | Err(_) => break,
            _ => {}
        }
    }
    // 只摘掉自己这个端口的占位：期间端口若已变，新连接任务的占位不能误删。
    let mut g = crate::util::lock(&conns);
    if g.get(&name) == Some(&port) {
        g.remove(&name);
    }
}

/// 解码一帧并原子落盘；顺带把同会话的旧帧裁到 `KEEP_FRAMES` 张。
async fn write_frame(
    frames_dir: &std::path::Path,
    session: &str,
    seq: u64,
    data_b64: &str,
) -> bool {
    use base64::Engine as _;
    let Ok(bytes) = base64::engine::general_purpose::STANDARD.decode(data_b64.trim()) else {
        return false;
    };
    if bytes.is_empty() {
        return false;
    }
    if tokio::fs::create_dir_all(frames_dir).await.is_err() {
        return false;
    }
    let final_path = frames_dir.join(format!("{session}-{seq}.jpg"));
    let tmp = frames_dir.join(format!(".{session}-{seq}.tmp"));
    // rename 原子替换：消费方永远看不到半张帧。
    if tokio::fs::write(&tmp, &bytes).await.is_err() {
        return false;
    }
    // 缩略失败就保留原帧，观察面仍可用；成功则写回 tmp 后再原子换名。
    let _ = crate::util::downscale_frame(&tmp, FRAME_MAX_DIM, FRAME_QUALITY).await;
    if tokio::fs::rename(&tmp, &final_path).await.is_err() {
        let _ = tokio::fs::remove_file(&tmp).await;
        return false;
    }
    // 裁旧：同前缀按文件名数字降序，留最新 KEEP_FRAMES 张（含刚写的这张）。
    let mut siblings = Vec::new();
    let prefix = format!("{session}-");
    if let Ok(mut rd) = tokio::fs::read_dir(frames_dir).await {
        while let Ok(Some(e)) = rd.next_entry().await {
            let fname = e.file_name().to_string_lossy().to_string();
            if let Some(rest) = fname.strip_prefix(&prefix) {
                if let Ok(n) = rest.strip_suffix(".jpg").unwrap_or("").parse::<u64>() {
                    siblings.push((n, fname));
                }
            }
        }
    }
    siblings.sort_unstable_by_key(|(n, _)| std::cmp::Reverse(*n));
    for (_, fname) in siblings.iter().skip(KEEP_FRAMES) {
        let _ = tokio::fs::remove_file(frames_dir.join(fname)).await;
    }
    true
}
