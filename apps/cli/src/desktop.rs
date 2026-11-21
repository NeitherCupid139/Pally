//! desktop.rs —— agent-desktop 观察面：目标提取 + 逐帧截图落盘（ADR-0030）。
//!
//! **只观察，不参与**：桌面操作全部由 agent-desktop 自己的 MCP server 承担
//! （`<data_dir>/mcp.json` 配 `agent-desktop mcp`，工具 `mcp__agent_desktop__*`
//! 进 Registry，走 tools 的策略 / 审批 / 审计，R2 逐次闸门——零自研自动化）。
//! 与 browser.rs（ADR-0029）的两处结构差异：
//!
//! 1. agent-desktop **没有截屏流**：画面 = 每 2s spawn 一条
//!    `agent-desktop screenshot [--app <目标>] <路径>`（要 macOS 屏幕录制权限）；
//! 2. 目标（app / 窗口）来自 **MCP 客户层瞬时通报**（[`note_call`]——调用瞬间
//!    能看到原始参数，只存本进程内存，审计仍只存哈希，NFR-PRIV-1）。
//!
//! 注册表形状与 browser.rs 完全一致（复用 [`crate::browser::BrowserSessionView`]），
//! 宿主把两个来源**合并**进同一个 `browserSessions` 事件，模块与画中画零改动。
//! 未安装 agent-desktop 一切静默为空；帧是桌面画面、可能含敏感内容——只落
//! 本机 data_dir，不进日志与审计正文（NFR-PRIV-1）。

use std::path::PathBuf;
use std::sync::{Mutex, OnceLock};
use std::time::Duration;

use crate::browser::BrowserSessionView;

/// agent-desktop 的可执行名（PATH 上解析；未装即观察面为空）。
const BIN: &str = "agent-desktop";
/// Pally 模板里给 MCP server 钉的会话名（`AGENT_DESKTOP_SESSION`）。
pub const PREFERRED_SESSION: &str = "pally";
/// 目标的新鲜窗口：最近这么久内有过 agent-desktop 调用才截图/上注册表。
const TARGET_FRESH_MS: i64 = 120_000;
const POLL_SECS: u64 = 2;
/// 面板预览缩略图上限（最长边）与 JPEG 质量。
const FRAME_MAX_DIM: u32 = 960;
const FRAME_QUALITY: u8 = 75;
/// 每个目标在磁盘上保留的最新帧数。
const KEEP_FRAMES: usize = 3;
/// 单条截图命令的超时（进程 spawn 每帧一次，比常驻流重）。
const SHOT_TIMEOUT_SECS: u64 = 10;

/// 最近一次 agent-desktop 调用的目标（MCP 客户层通报；只存内存）。
#[derive(Clone)]
struct Target {
    /// `--app`（app 名 / bundle-id / PID）；空 = 命令没带，截前台。
    app: String,
    /// `--window-id`（有的话优先于 app）。
    window_id: Option<String>,
    at: i64,
}

fn last_target() -> &'static Mutex<Option<Target>> {
    static T: OnceLock<Mutex<Option<Target>>> = OnceLock::new();
    T.get_or_init(|| Mutex::new(None))
}

/// MCP 客户层钩子：agent-desktop 的每次工具调用把原始参数瞬时通报到这里。
/// 只认 server 名里带 `agent_desktop` 的工具（设置模板的固定名）。
pub fn note_call(qualified_name: &str, params: &serde_json::Value) {
    if !qualified_name.contains("agent_desktop") {
        return;
    }
    let app = params
        .get("app")
        .and_then(serde_json::Value::as_str)
        .unwrap_or("")
        .to_string();
    let window_id = params.get("window_id").map(|v| match v {
        serde_json::Value::Number(n) => n.to_string(),
        serde_json::Value::String(s) => s.clone(),
        other => other.to_string(),
    });
    if let Ok(mut slot) = last_target().lock() {
        *slot = Some(Target {
            app,
            window_id,
            at: crate::util::now_ms(),
        });
    }
}

fn registry() -> &'static Mutex<Vec<BrowserSessionView>> {
    static REG: OnceLock<Mutex<Vec<BrowserSessionView>>> = OnceLock::new();
    REG.get_or_init(|| Mutex::new(Vec::new()))
}

/// 注册表快照（按 updated_at 降序）。
pub fn snapshot() -> Vec<BrowserSessionView> {
    let mut rows = registry().lock().map(|g| g.clone()).unwrap_or_default();
    rows.sort_by_key(|r| std::cmp::Reverse(r.updated_at));
    rows
}

fn upsert(view: BrowserSessionView) {
    if let Ok(mut g) = registry().lock() {
        if let Some(slot) = g.iter_mut().find(|s| s.name == view.name) {
            slot.frame_path = view.frame_path;
            slot.frame_rev = view.frame_rev;
            slot.updated_at = view.updated_at;
        } else {
            g.push(view);
        }
    }
}

/// 已装状态 + 版本 + 两个 macOS 权限（辅助功能 / 屏幕录制）。权限从
/// `agent-desktop status --json` 里宽松找键（找不到 = None 未知，诚实呈现）。
pub async fn installed_status() -> (bool, Option<String>, Option<bool>, Option<bool>) {
    let version = run(BIN, &["--version"], 3).await;
    let installed = version.as_ref().is_some_and(|out| !out.trim().is_empty());
    if !installed {
        return (false, None, None, None);
    }
    let status = run(BIN, &["status", "--json"], 5).await;
    let (ax, sr) = match status
        .as_deref()
        .and_then(|s| serde_json::from_str::<serde_json::Value>(s.trim()).ok())
    {
        Some(v) => (find_bool(&v, "accessibility"), find_bool(&v, "screen")),
        None => (None, None),
    };
    let version = version.map(|out| out.trim().to_string());
    (true, version, ax, sr)
}

/// 在任意嵌套 JSON 里找键名含 `needle` 的第一个布尔值（宽松解析，
/// agent-desktop 的 status 键名没有稳定契约）。
fn find_bool(v: &serde_json::Value, needle: &str) -> Option<bool> {
    match v {
        serde_json::Value::Object(map) => {
            for (k, val) in map {
                if k.to_lowercase().contains(needle) {
                    if let Some(b) = val.as_bool() {
                        return Some(b);
                    }
                }
                if let Some(found) = find_bool(val, needle) {
                    return Some(found);
                }
            }
            None
        }
        serde_json::Value::Array(items) => items.iter().find_map(|i| find_bool(i, needle)),
        _ => None,
    }
}

/// serve 启动时挂观察任务；`agent-desktop` 不在 PATH 上时循环空转（静默）。
pub fn spawn_watch(data_dir: PathBuf) {
    tokio::spawn(async move {
        watch(data_dir).await;
    });
}

async fn watch(data_dir: PathBuf) {
    let frames_dir = data_dir.join("desktop-frames");
    // 序号起点取当日毫秒低位：serve 重启后不与旧文件重名。
    let mut seq = (crate::util::now_ms() % 1_000_000) as u64;
    // 上一次看到的目标名（外层 None = 还没看过：首轮先清一遍上次运行留下的帧）。
    let mut last_name: Option<Option<String>> = None;
    loop {
        // 一轮 = 取新鲜目标 + 截一帧；单轮 panic 只落日志，观察面下一轮自愈。
        let _ = crate::util::fenced("desktop::watch", async {
            let target = last_target().lock().ok().and_then(|slot| {
                slot.as_ref()
                    .filter(|t| crate::util::now_ms() - t.at < TARGET_FRESH_MS)
                    .cloned()
            });
            let name = target.as_ref().map(|t| {
                sanitize(if t.app.is_empty() {
                    "frontmost"
                } else {
                    &t.app
                })
            });
            // 目标换了 / 画中画收了 / 刚起来 → 旧目标的帧再也不会被显示，顺手删掉；
            // 否则每换一次目标就永久留下 KEEP_FRAMES 张 JPEG（无界增长）。
            if last_name.as_ref() != Some(&name) {
                let keep: Vec<String> = name.iter().cloned().collect();
                let _ = crate::util::prune_frames(&frames_dir, &keep).await;
                last_name = Some(name.clone());
            }
            match target {
                None => {
                    // 没有新鲜目标：观察面置空（画中画随 sessions 空数组自动收）。
                    if let Ok(mut g) = registry().lock() {
                        g.clear();
                    }
                }
                Some(t) => {
                    // `name` 与 `target` 同源：走到这个分支名字必然有。
                    let Some(frame_name) = name.as_deref() else {
                        return;
                    };
                    let final_path = frames_dir.join(format!("{frame_name}-{seq}.jpg"));
                    let tmp = frames_dir.join(format!(".{frame_name}-{seq}.tmp"));
                    if shoot(&t, &tmp).await && {
                        let _ =
                            crate::util::downscale_frame(&tmp, FRAME_MAX_DIM, FRAME_QUALITY).await;
                        promote(&tmp, &final_path).await
                    } {
                        upsert(BrowserSessionView {
                            name: if t.app.is_empty() {
                                "frontmost".to_string()
                            } else {
                                t.app.clone()
                            },
                            url: String::new(),
                            frame_path: final_path.to_string_lossy().to_string(),
                            frame_rev: seq,
                            updated_at: crate::util::now_ms(),
                        });
                        seq += 1;
                    }
                }
            }
        })
        .await;
        // 睡在闸门外：一轮 panic 也照常等到下一拍，不空转刷日志。
        tokio::time::sleep(Duration::from_secs(POLL_SECS)).await;
    }
}

/// 文件名安全化：只留字母数字与 `-_`，其余折叠成 `_`。
fn sanitize(name: &str) -> String {
    let clean: String = name
        .chars()
        .map(|c| {
            if c.is_ascii_alphanumeric() || c == '-' || c == '_' {
                c
            } else {
                '_'
            }
        })
        .collect();
    let trimmed = clean.trim_matches('_').to_string();
    if trimmed.is_empty() {
        "app".to_string()
    } else {
        trimmed
    }
}

/// 跑一条 `agent-desktop screenshot [--app X | --window-id N] <输出路径>`。
async fn shoot(target: &Target, out: &std::path::Path) -> bool {
    let mut args: Vec<String> = vec!["screenshot".into()];
    if let Some(wid) = &target.window_id {
        args.push("--window-id".into());
        args.push(wid.clone());
    } else if !target.app.is_empty() {
        args.push("--app".into());
        args.push(target.app.clone());
    }
    args.push(out.to_string_lossy().to_string());
    let arg_refs: Vec<&str> = args.iter().map(String::as_str).collect();
    run(BIN, &arg_refs, SHOT_TIMEOUT_SECS)
        .await
        .is_some_and(|_| std::fs::metadata(out).map(|m| m.len() > 0).unwrap_or(false))
}

/// 原子换名（消费方看不到半张帧），顺带把同目标旧帧裁到 `KEEP_FRAMES` 张。
async fn promote(tmp: &std::path::Path, final_path: &std::path::Path) -> bool {
    if tokio::fs::rename(tmp, final_path).await.is_err() {
        let _ = tokio::fs::remove_file(tmp).await;
        return false;
    }
    let dir = match final_path.parent() {
        Some(d) => d.to_path_buf(),
        None => return true,
    };
    let stem = final_path
        .file_stem()
        .map(|s| s.to_string_lossy().to_string())
        .unwrap_or_default();
    let name = stem
        .rsplit_once('-')
        .map(|(n, _)| n)
        .unwrap_or(&stem)
        .to_string();
    let prefix = format!("{name}-");
    let mut siblings = Vec::new();
    if let Ok(mut rd) = tokio::fs::read_dir(&dir).await {
        while let Ok(Some(e)) = rd.next_entry().await {
            let fname = e.file_name().to_string_lossy().to_string();
            if let Some(rest) = fname
                .strip_prefix(&prefix)
                .and_then(|r| r.strip_suffix(".jpg"))
            {
                if let Ok(n) = rest.parse::<u64>() {
                    siblings.push((n, fname));
                }
            }
        }
    }
    siblings.sort_unstable_by_key(|(n, _)| std::cmp::Reverse(*n));
    for (_, fname) in siblings.iter().skip(KEEP_FRAMES) {
        let _ = tokio::fs::remove_file(dir.join(fname)).await;
    }
    true
}

/// 跑一条 agent-desktop 命令，`timeout_secs` 内拿 stdout；失败 / 超时 = None。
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
