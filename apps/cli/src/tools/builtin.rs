//! 内建工具（read / write / edit / bash / grep / find / ls）。
//!
//! 这里是**实现**，不是准入：所有工具都经 `GuardedRunner` → `Executor` 的
//! 策略前置、审批闸门、幂等与审计之后才会被调用（SPEC §3.2）。工具本身
//! 只做与文件系统 / 进程的最小交互，并把失败表达成 `ToolOutcome::is_error`
//! （不抛 `Err`），这样「读不到文件」这类结果也能被幂等缓存与审计如实记录。

use std::path::{Component, Path, PathBuf};
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::{Arc, Mutex};

use async_trait::async_trait;
use serde_json::Value;
use tokio_util::sync::CancellationToken;

use crate::engine::{ToolOutcome, ToolRunner};
use crate::error::Result;

const MAX_READ_BYTES: usize = 512 * 1024;
const MAX_GREP_FILE_BYTES: usize = 4 * 1024 * 1024;
const MAX_OUTPUT_BYTES: usize = 64 * 1024;
const MAX_MATCHES: usize = 200;
const SKIP_DIRS: &[&str] = &[".git", "target", "node_modules", ".venv", "dist", "build"];

fn outcome(text: impl Into<String>, is_error: bool) -> ToolOutcome {
    let text = text.into();
    ToolOutcome {
        details: serde_json::json!({ "preview": crate::util::truncate(&text, 200) }),
        text,
        is_error,
    }
}

fn err_out(text: impl Into<String>) -> ToolOutcome {
    outcome(text, true)
}

fn truncate_bytes(text: &str, max: usize) -> String {
    if text.len() <= max {
        return text.to_string();
    }
    let mut end = max;
    while end > 0 && !text.is_char_boundary(end) {
        end -= 1;
    }
    format!("{}\n…（已截断，共 {} 字节）", &text[..end], text.len())
}

/// 把用户给的路径解析到工作区（相对路径以工作区为基准）。
///
/// 这里只做词法归一；越界判定由 `Executor` 的 Policy Engine 负责，但那是纯词法
/// 的（不访问文件系统），拦不住外指 symlink——因此工具在用路径前必须再走一次
/// [`resolve_checked`]。
fn resolve(root: &Path, raw: &str) -> PathBuf {
    let raw = raw.trim();
    if raw.is_empty() {
        return root.to_path_buf();
    }
    let p = Path::new(raw);
    let joined = if p.is_absolute() {
        p.to_path_buf()
    } else {
        root.join(p)
    };
    normalize(&joined)
}

fn normalize(path: &Path) -> PathBuf {
    let mut out = PathBuf::new();
    for comp in path.components() {
        match comp {
            Component::ParentDir => {
                out.pop();
            }
            Component::CurDir => {}
            other => out.push(other.as_os_str()),
        }
    }
    out
}

/// 词法解析 + 真实路径复核：`canonicalize` 后的目标必须在工作区内。
///
/// 策略层只做词法归一，而 `std::fs` 的操作、`is_dir()` 递归都跟随 symlink：
/// work_dir 内任何外指 symlink 都让策略放行的 `link/x` 实际读写工作区外。
fn resolve_checked(root: &Path, raw: &str) -> std::result::Result<PathBuf, String> {
    let path = resolve(root, raw);
    let root_real = root.canonicalize().unwrap_or_else(|_| normalize(root));
    let target_real = canonicalize_existing(&path);
    if target_real.starts_with(&root_real) {
        Ok(path)
    } else {
        Err(format!(
            "路径越界（{raw} 解析到工作区 {} 之外），已拒绝",
            root_real.display()
        ))
    }
}

/// 目标的真实路径：目标不存在（write 新文件）时取最近的已存在祖先做
/// `canonicalize`，再拼上剩余分量——父目录是外指 symlink 同样能拦。
fn canonicalize_existing(path: &Path) -> PathBuf {
    if let Ok(real) = path.canonicalize() {
        return real;
    }
    let mut cur = path.to_path_buf();
    let mut rest: Vec<std::ffi::OsString> = Vec::new();
    while let Some(parent) = cur.parent() {
        if let Some(name) = cur.file_name() {
            rest.push(name.to_os_string());
        }
        if let Ok(real) = parent.canonicalize() {
            let mut out = real;
            for name in rest.iter().rev() {
                out.push(name);
            }
            return out;
        }
        cur = parent.to_path_buf();
    }
    path.to_path_buf()
}

fn s(v: &Value, key: &str) -> Option<String> {
    v.get(key).and_then(|x| x.as_str()).map(str::to_string)
}

fn n(v: &Value, key: &str) -> Option<usize> {
    v.get(key).and_then(|x| x.as_u64()).map(|x| x as usize)
}

fn b(v: &Value, key: &str) -> Option<bool> {
    v.get(key).and_then(|x| x.as_bool())
}

/// read：按行读取文件（offset 1-based、limit 行数）。
struct ReadTool {
    root: PathBuf,
}

#[async_trait]
impl ToolRunner for ReadTool {
    fn name(&self) -> &str {
        "read"
    }
    fn description(&self) -> &str {
        "读取文本文件（可按行分页）；路径相对工作区。"
    }
    fn schema(&self) -> Value {
        serde_json::json!({
            "type": "object",
            "properties": {
                "path": { "type": "string", "description": "文件路径" },
                "offset": { "type": "integer", "description": "起始行（1-based）" },
                "limit": { "type": "integer", "description": "最多读取行数" }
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
        let Some(raw) = s(&params, "path") else {
            return Ok(err_out("read 缺少 path 参数"));
        };
        let path = match resolve_checked(&self.root, &raw) {
            Ok(p) => p,
            Err(e) => return Ok(err_out(e)),
        };
        let bytes = match std::fs::read(&path) {
            Ok(b) => b,
            Err(e) => return Ok(err_out(format!("读取失败：{raw}：{e}"))),
        };
        if bytes.len() > MAX_READ_BYTES {
            return Ok(err_out(format!(
                "文件过大（{} 字节，上限 {MAX_READ_BYTES}）：{raw}",
                bytes.len()
            )));
        }
        let content = String::from_utf8_lossy(&bytes).into_owned();
        let offset = n(&params, "offset").unwrap_or(1).max(1);
        let limit = n(&params, "limit").unwrap_or(2_000).clamp(1, 5_000);
        let lines = content.lines().skip(offset - 1).take(limit);
        let mut out = String::new();
        for (i, line) in lines.enumerate() {
            out.push_str(&format!("{}| {line}\n", offset + i));
        }
        if out.is_empty() {
            out = format!("（空文件或无该行区间）：{raw}");
        }
        Ok(outcome(truncate_bytes(&out, MAX_OUTPUT_BYTES), false))
    }
}

/// write：整文件写入（自动建父目录）。
struct WriteTool {
    root: PathBuf,
}

#[async_trait]
impl ToolRunner for WriteTool {
    fn name(&self) -> &str {
        "write"
    }
    fn description(&self) -> &str {
        "写入文本文件（覆盖同名文件）；路径相对工作区。"
    }
    fn schema(&self) -> Value {
        serde_json::json!({
            "type": "object",
            "properties": {
                "path": { "type": "string" },
                "content": { "type": "string" }
            },
            "required": ["path", "content"]
        })
    }
    async fn run(
        &self,
        _call_id: &str,
        params: Value,
        _signal: CancellationToken,
        _on_update: Arc<dyn Fn(String) + Send + Sync>,
    ) -> Result<ToolOutcome> {
        let Some(raw) = s(&params, "path") else {
            return Ok(err_out("write 缺少 path 参数"));
        };
        let content = s(&params, "content").unwrap_or_default();
        let path = match resolve_checked(&self.root, &raw) {
            Ok(p) => p,
            Err(e) => return Ok(err_out(e)),
        };
        if let Some(parent) = path.parent() {
            if let Err(e) = std::fs::create_dir_all(parent) {
                return Ok(err_out(format!("创建目录失败：{e}")));
            }
        }
        match std::fs::write(&path, content.as_bytes()) {
            Ok(()) => Ok(outcome(
                format!("已写入 {} 字节到 {raw}", content.len()),
                false,
            )),
            Err(e) => Ok(err_out(format!("写入失败：{raw}：{e}"))),
        }
    }
}

/// edit：把 oldText 的首次出现替换为 newText。
struct EditTool {
    root: PathBuf,
}

#[async_trait]
impl ToolRunner for EditTool {
    fn name(&self) -> &str {
        "edit"
    }
    fn description(&self) -> &str {
        "把文件里 oldText 的首次出现替换为 newText。"
    }
    fn schema(&self) -> Value {
        serde_json::json!({
            "type": "object",
            "properties": {
                "path": { "type": "string" },
                "oldText": { "type": "string" },
                "newText": { "type": "string" }
            },
            "required": ["path", "oldText", "newText"]
        })
    }
    async fn run(
        &self,
        _call_id: &str,
        params: Value,
        _signal: CancellationToken,
        _on_update: Arc<dyn Fn(String) + Send + Sync>,
    ) -> Result<ToolOutcome> {
        let Some(raw) = s(&params, "path") else {
            return Ok(err_out("edit 缺少 path 参数"));
        };
        let old = s(&params, "oldText")
            .or_else(|| s(&params, "old_string"))
            .unwrap_or_default();
        let new = s(&params, "newText")
            .or_else(|| s(&params, "new_string"))
            .unwrap_or_default();
        if old.is_empty() {
            return Ok(err_out("edit 缺少 oldText（不允许空匹配）"));
        }
        let path = match resolve_checked(&self.root, &raw) {
            Ok(p) => p,
            Err(e) => return Ok(err_out(e)),
        };
        let content = match std::fs::read_to_string(&path) {
            Ok(c) => c,
            Err(e) => return Ok(err_out(format!("读取失败：{raw}：{e}"))),
        };
        let Some(pos) = content.find(&old) else {
            return Ok(err_out(format!("未找到要替换的文本：{raw}")));
        };
        let updated = format!("{}{}{}", &content[..pos], new, &content[pos + old.len()..]);
        match std::fs::write(&path, updated.as_bytes()) {
            Ok(()) => Ok(outcome(format!("已编辑 {raw}（替换 1 处）"), false)),
            Err(e) => Ok(err_out(format!("写入失败：{raw}：{e}"))),
        }
    }
}

/// bash：在工作区执行一条 shell 命令。
struct BashTool {
    root: PathBuf,
}

#[async_trait]
impl ToolRunner for BashTool {
    fn name(&self) -> &str {
        "bash"
    }
    fn description(&self) -> &str {
        "在工作区执行一条 shell 命令（非交互）；返回合并后的 stdout/stderr 与退出码。"
    }
    fn schema(&self) -> Value {
        serde_json::json!({
            "type": "object",
            "properties": {
                "command": { "type": "string", "description": "要执行的命令" },
                "timeout": { "type": "integer", "description": "超时秒数（默认 120，上限 600）" }
            },
            "required": ["command"]
        })
    }
    async fn run(
        &self,
        _call_id: &str,
        params: Value,
        signal: CancellationToken,
        _on_update: Arc<dyn Fn(String) + Send + Sync>,
    ) -> Result<ToolOutcome> {
        let Some(command) = s(&params, "command") else {
            return Ok(err_out("bash 缺少 command 参数"));
        };
        let timeout = n(&params, "timeout").unwrap_or(120).clamp(1, 600);
        let mut cmd = tokio::process::Command::new("sh");
        cmd.arg("-c").arg(&command).current_dir(&self.root);
        cmd.stdout(std::process::Stdio::piped());
        cmd.stderr(std::process::Stdio::piped());
        cmd.kill_on_drop(true);
        let out = tokio::select! {
            res = tokio::time::timeout(
                std::time::Duration::from_secs(timeout as u64),
                cmd.output(),
            ) => res,
            _ = signal.cancelled() => return Ok(err_out("命令已取消")),
        };
        let child = match out {
            Ok(Ok(out)) => out,
            Ok(Err(e)) => return Ok(err_out(format!("执行失败：{command}：{e}"))),
            Err(_) => return Ok(err_out(format!("命令超时（{timeout}s）：{command}"))),
        };
        let mut text = String::new();
        text.push_str(&String::from_utf8_lossy(&child.stdout));
        let stderr = String::from_utf8_lossy(&child.stderr);
        if !stderr.trim().is_empty() {
            if !text.is_empty() && !text.ends_with('\n') {
                text.push('\n');
            }
            text.push_str(&stderr);
        }
        let code = child.status.code().unwrap_or(-1);
        if text.trim().is_empty() {
            text = format!("（无输出，退出码 {code}）");
        } else if code != 0 {
            text.push_str(&format!("\n（退出码 {code}）"));
        }
        Ok(outcome(truncate_bytes(&text, MAX_OUTPUT_BYTES), code != 0))
    }
}

fn walk(dir: &Path, visit: &mut dyn FnMut(&Path) -> bool, depth: usize) {
    if depth > 16 {
        return;
    }
    let Ok(entries) = std::fs::read_dir(dir) else {
        return;
    };
    let mut items: Vec<_> = entries.flatten().map(|e| e.path()).collect();
    items.sort();
    for path in items {
        // 递归不跟随 symlink：词法上在工作区内、真实路径在外的软链不该被 grep /
        // find 读进来（`is_dir()` / `read` 都会跟随）。元数据取不到也跳过。
        if std::fs::symlink_metadata(&path)
            .map(|m| m.file_type().is_symlink())
            .unwrap_or(true)
        {
            continue;
        }
        if !visit(&path) {
            return;
        }
        if path.is_dir() {
            let name = path.file_name().and_then(|n| n.to_str()).unwrap_or("");
            if SKIP_DIRS.contains(&name) {
                continue;
            }
            walk(&path, visit, depth + 1);
        }
    }
}

fn relative(root: &Path, path: &Path) -> String {
    path.strip_prefix(root)
        .unwrap_or(path)
        .to_string_lossy()
        .into_owned()
}

/// 在单个文本文件内按正则检索匹配行（支持上下文行），返回格式化结果与匹配条数。
fn grep_file(
    root: &Path,
    file: &Path,
    re: &regex::Regex,
    context: usize,
    remaining: usize,
) -> (Vec<String>, usize) {
    if remaining == 0 {
        return (Vec::new(), 0);
    }
    let Ok(meta) = std::fs::metadata(file) else {
        return (Vec::new(), 0);
    };
    if meta.len() as usize > MAX_GREP_FILE_BYTES {
        return (Vec::new(), 0);
    }
    let Ok(bytes) = std::fs::read(file) else {
        return (Vec::new(), 0);
    };
    if bytes.iter().take(1024).any(|&b| b == 0) {
        return (Vec::new(), 0); // 二进制
    }
    let content = String::from_utf8_lossy(&bytes);
    let rel = relative(root, file);
    if context == 0 {
        let mut out = Vec::new();
        for (i, line) in content.lines().enumerate() {
            if re.is_match(line) {
                out.push(format!("{rel}:{}: {}", i + 1, line.trim_end()));
                if out.len() >= remaining {
                    break;
                }
            }
        }
        let count = out.len();
        return (out, count);
    }
    let lines: Vec<&str> = content.lines().collect();
    let mut matched_idx = Vec::new();
    for (i, line) in lines.iter().enumerate() {
        if re.is_match(line) {
            matched_idx.push(i);
            if matched_idx.len() >= remaining {
                break;
            }
        }
    }
    if matched_idx.is_empty() {
        return (Vec::new(), 0);
    }
    let mut out = Vec::new();
    let mut emitted_until: Option<usize> = None;
    let match_set: std::collections::HashSet<usize> = matched_idx.iter().copied().collect();
    for &idx in &matched_idx {
        let lo = idx.saturating_sub(context);
        let hi = (idx + context).min(lines.len().saturating_sub(1));
        let start = match emitted_until {
            Some(prev) if lo <= prev + 1 => prev + 1,
            Some(_) => {
                out.push("--".to_string());
                lo
            }
            None => lo,
        };
        for j in start..=hi {
            let sep = if match_set.contains(&j) { ':' } else { '-' };
            out.push(format!("{rel}{sep}{}{sep} {}", j + 1, lines[j].trim_end()));
        }
        emitted_until = Some(hi);
    }
    (out, matched_idx.len())
}

/// grep：内建 ripgrep 引擎（基于 `ignore` 并行遍历 + `regex` SIMD 匹配，遵循 `.gitignore`）。
struct GrepTool {
    root: PathBuf,
}

#[async_trait]
impl ToolRunner for GrepTool {
    fn name(&self) -> &str {
        "grep"
    }
    fn description(&self) -> &str {
        "内建 ripgrep 引擎：并行递归搜索文本行（自动遵循 .gitignore、跳过二进制），输出 path:line: 文本。"
    }
    fn schema(&self) -> Value {
        serde_json::json!({
            "type": "object",
            "properties": {
                "pattern": { "type": "string", "description": "正则表达式（fixed_strings=true 时按字面量匹配）" },
                "path": { "type": "string", "description": "搜索起点（文件或目录，默认工作区）" },
                "glob": { "type": "string", "description": "文件名 glob 过滤（如 *.rs、!*.lock）" },
                "ignore_case": { "type": "boolean", "description": "忽略大小写（类似 rg -i，默认 false）" },
                "fixed_strings": { "type": "boolean", "description": "按纯文本字面量搜索（类似 rg -F，默认 false）" },
                "context": { "type": "integer", "description": "匹配行前后附带的上下文行数（类似 rg -C，0–5，默认 0）" },
                "hidden": { "type": "boolean", "description": "是否包含隐藏文件/目录（类似 rg --hidden，默认 false）" },
                "max_matches": { "type": "integer", "description": "最多返回的匹配条数（默认 200，上限 500）" }
            },
            "required": ["pattern"]
        })
    }
    async fn run(
        &self,
        _call_id: &str,
        params: Value,
        signal: CancellationToken,
        _on_update: Arc<dyn Fn(String) + Send + Sync>,
    ) -> Result<ToolOutcome> {
        let Some(pattern) = s(&params, "pattern") else {
            return Ok(err_out("grep 缺少 pattern 参数"));
        };
        let ignore_case = b(&params, "ignore_case").unwrap_or(false);
        let fixed_strings = b(&params, "fixed_strings").unwrap_or(false);
        let hidden = b(&params, "hidden").unwrap_or(false);
        let context = n(&params, "context").unwrap_or(0).min(5);
        let max_matches = n(&params, "max_matches")
            .unwrap_or(MAX_MATCHES)
            .clamp(1, 500);
        let glob = s(&params, "glob").filter(|g| !g.trim().is_empty());

        let expr = if fixed_strings {
            regex::escape(&pattern)
        } else {
            pattern.clone()
        };
        let re = match regex::RegexBuilder::new(&expr)
            .case_insensitive(ignore_case)
            .build()
        {
            Ok(re) => Arc::new(re),
            Err(e) => return Ok(err_out(format!("非法正则：{e}"))),
        };
        let start = match resolve_checked(&self.root, &s(&params, "path").unwrap_or_default()) {
            Ok(p) => p,
            Err(e) => return Ok(err_out(e)),
        };
        let root = self.root.clone();
        let pattern_label = pattern.clone();

        let result =
            tokio::task::spawn_blocking(move || -> std::result::Result<Vec<String>, String> {
                if start.is_file() {
                    let (lines, _) = grep_file(&root, &start, &re, context, max_matches);
                    return Ok(lines);
                }

                let mut builder = ignore::WalkBuilder::new(&start);
                builder
                    .hidden(!hidden)
                    .follow_links(false)
                    .git_ignore(true)
                    .git_global(true)
                    .git_exclude(true)
                    .ignore(true)
                    .max_depth(Some(16));
                if let Some(glob_pat) = glob {
                    let mut ov = ignore::overrides::OverrideBuilder::new(&start);
                    ov.add(&glob_pat)
                        .map_err(|e| format!("非法 glob 规则（{glob_pat}）：{e}"))?;
                    let built = ov
                        .build()
                        .map_err(|e| format!("非法 glob 规则（{glob_pat}）：{e}"))?;
                    builder.overrides(built);
                }
                builder.filter_entry(|entry| {
                    if entry.depth() == 0 {
                        return true;
                    }
                    if entry.file_type().map(|ft| ft.is_dir()).unwrap_or(false) {
                        let name = entry.file_name().to_str().unwrap_or("");
                        if SKIP_DIRS.contains(&name) {
                            return false;
                        }
                    }
                    true
                });

                let grouped: Arc<Mutex<Vec<(String, Vec<String>, usize)>>> =
                    Arc::new(Mutex::new(Vec::new()));
                let total_matches = Arc::new(AtomicUsize::new(0));

                builder.build_parallel().run(|| {
                    let root = root.clone();
                    let re = Arc::clone(&re);
                    let grouped = Arc::clone(&grouped);
                    let total_matches = Arc::clone(&total_matches);
                    let signal = signal.clone();
                    Box::new(move |entry| {
                        if signal.is_cancelled()
                            || total_matches.load(Ordering::Relaxed) >= max_matches
                        {
                            return ignore::WalkState::Quit;
                        }
                        let Ok(entry) = entry else {
                            return ignore::WalkState::Continue;
                        };
                        let Some(ft) = entry.file_type() else {
                            return ignore::WalkState::Continue;
                        };
                        if ft.is_symlink() || !ft.is_file() {
                            return ignore::WalkState::Continue;
                        }
                        let used = total_matches.load(Ordering::Relaxed);
                        if used >= max_matches {
                            return ignore::WalkState::Quit;
                        }
                        let remaining = max_matches.saturating_sub(used);
                        let (lines, count) =
                            grep_file(&root, entry.path(), &re, context, remaining);
                        if count > 0 {
                            let prev = total_matches.fetch_add(count, Ordering::Relaxed);
                            if let Ok(mut guard) = grouped.lock() {
                                guard.push((relative(&root, entry.path()), lines, count));
                            }
                            if prev + count >= max_matches {
                                return ignore::WalkState::Quit;
                            }
                        }
                        ignore::WalkState::Continue
                    })
                });

                let mut buckets = grouped.lock().map(|g| g.clone()).unwrap_or_default();
                buckets.sort_by(|a, b| a.0.cmp(&b.0));
                let mut hits = Vec::new();
                let mut kept = 0usize;
                for (_, lines, count) in buckets {
                    if kept >= max_matches {
                        break;
                    }
                    if context == 0 && kept + lines.len() > max_matches {
                        let take = max_matches - kept;
                        hits.extend(lines.into_iter().take(take));
                        break;
                    }
                    hits.extend(lines);
                    kept += count;
                }
                Ok(hits)
            })
            .await;

        let hits = match result {
            Ok(Ok(hits)) => hits,
            Ok(Err(e)) => return Ok(err_out(e)),
            Err(e) => return Ok(err_out(format!("grep 执行异常：{e}"))),
        };
        if hits.is_empty() {
            return Ok(outcome(format!("没有匹配：{pattern_label}"), false));
        }
        Ok(outcome(
            truncate_bytes(&hits.join("\n"), MAX_OUTPUT_BYTES),
            false,
        ))
    }
}

fn glob_match(pattern: &str, name: &str) -> bool {
    fn go(p: &[u8], n: &[u8]) -> bool {
        match p.first() {
            None => n.is_empty(),
            Some(b'*') => go(&p[1..], n) || (!n.is_empty() && go(p, &n[1..])),
            Some(b'?') => !n.is_empty() && go(&p[1..], &n[1..]),
            Some(c) => n.first() == Some(c) && go(&p[1..], &n[1..]),
        }
    }
    go(pattern.as_bytes(), name.as_bytes())
}

/// find：按名称通配符递归查找文件。
struct FindTool {
    root: PathBuf,
}

#[async_trait]
impl ToolRunner for FindTool {
    fn name(&self) -> &str {
        "find"
    }
    fn description(&self) -> &str {
        "按文件名通配符（* / ?）递归查找文件。"
    }
    fn schema(&self) -> Value {
        serde_json::json!({
            "type": "object",
            "properties": {
                "pattern": { "type": "string", "description": "如 *.rs" },
                "path": { "type": "string", "description": "搜索起点（默认工作区）" }
            },
            "required": ["pattern"]
        })
    }
    async fn run(
        &self,
        _call_id: &str,
        params: Value,
        _signal: CancellationToken,
        _on_update: Arc<dyn Fn(String) + Send + Sync>,
    ) -> Result<ToolOutcome> {
        let Some(pattern) = s(&params, "pattern") else {
            return Ok(err_out("find 缺少 pattern 参数"));
        };
        let start = match resolve_checked(&self.root, &s(&params, "path").unwrap_or_default()) {
            Ok(p) => p,
            Err(e) => return Ok(err_out(e)),
        };
        let mut hits = Vec::new();
        walk(
            &start,
            &mut |p: &Path| {
                if p.is_file() {
                    let name = p.file_name().and_then(|n| n.to_str()).unwrap_or("");
                    if glob_match(&pattern, name) {
                        hits.push(relative(&self.root, p));
                    }
                }
                hits.len() < MAX_MATCHES
            },
            0,
        );
        if hits.is_empty() {
            return Ok(outcome(format!("没有匹配文件：{pattern}"), false));
        }
        Ok(outcome(
            truncate_bytes(&hits.join("\n"), MAX_OUTPUT_BYTES),
            false,
        ))
    }
}

/// ls：列出目录条目。
struct LsTool {
    root: PathBuf,
}

#[async_trait]
impl ToolRunner for LsTool {
    fn name(&self) -> &str {
        "ls"
    }
    fn description(&self) -> &str {
        "列出目录条目（目录带 / 后缀）。"
    }
    fn schema(&self) -> Value {
        serde_json::json!({
            "type": "object",
            "properties": {
                "path": { "type": "string", "description": "目录路径（默认工作区）" }
            }
        })
    }
    async fn run(
        &self,
        _call_id: &str,
        params: Value,
        _signal: CancellationToken,
        _on_update: Arc<dyn Fn(String) + Send + Sync>,
    ) -> Result<ToolOutcome> {
        let path = match resolve_checked(&self.root, &s(&params, "path").unwrap_or_default()) {
            Ok(p) => p,
            Err(e) => return Ok(err_out(e)),
        };
        let entries = match std::fs::read_dir(&path) {
            Ok(e) => e,
            Err(e) => return Ok(err_out(format!("读取目录失败：{e}"))),
        };
        let mut items: Vec<String> = entries
            .flatten()
            .map(|e| {
                let path = e.path();
                let name = e.file_name().to_string_lossy().into_owned();
                if path.is_dir() {
                    format!("{name}/")
                } else {
                    name
                }
            })
            .collect();
        items.sort();
        items.truncate(500);
        if items.is_empty() {
            return Ok(outcome("（空目录）", false));
        }
        Ok(outcome(items.join("\n"), false))
    }
}

/// 内建工具集（工作区根一致）。
pub fn toolset(work_dir: &Path) -> Vec<Arc<dyn ToolRunner>> {
    let root = work_dir.to_path_buf();
    vec![
        Arc::new(ReadTool { root: root.clone() }),
        Arc::new(WriteTool { root: root.clone() }),
        Arc::new(EditTool { root: root.clone() }),
        Arc::new(BashTool { root: root.clone() }),
        Arc::new(GrepTool { root: root.clone() }),
        Arc::new(FindTool { root: root.clone() }),
        Arc::new(LsTool { root }),
    ]
}

#[cfg(test)]
mod tests {
    use super::*;

    fn tmpdir() -> PathBuf {
        let dir = std::env::temp_dir().join(format!("pally-builtin-{}", uuid::Uuid::now_v7()));
        std::fs::create_dir_all(&dir).expect("tmpdir");
        dir
    }

    async fn run_tool(tool: &dyn ToolRunner, params: Value) -> ToolOutcome {
        tool.run("t", params, CancellationToken::new(), Arc::new(|_| {}))
            .await
            .expect("tool")
    }

    #[tokio::test]
    async fn write_read_edit_round_trip() {
        let dir = tmpdir();
        let tools = toolset(&dir);
        let write = &tools[1];
        let read = &tools[0];
        let edit = &tools[2];
        let out = run_tool(
            write.as_ref(),
            serde_json::json!({"path": "a/b.txt", "content": "hello\nworld"}),
        )
        .await;
        assert!(!out.is_error, "{}", out.text);
        let out = run_tool(read.as_ref(), serde_json::json!({"path": "a/b.txt"})).await;
        assert!(out.text.contains("1| hello"));
        assert!(out.text.contains("2| world"));
        let out = run_tool(
            edit.as_ref(),
            serde_json::json!({"path": "a/b.txt", "oldText": "world", "newText": "pally"}),
        )
        .await;
        assert!(!out.is_error, "{}", out.text);
        let out = run_tool(read.as_ref(), serde_json::json!({"path": "a/b.txt"})).await;
        assert!(out.text.contains("2| pally"));
        let _ = std::fs::remove_dir_all(&dir);
    }

    /// 外指 symlink 不得绕过边界：读、写都要在词法路径之外再拦一次。
    #[cfg(unix)]
    #[tokio::test]
    async fn symlink_escape_is_rejected() {
        use std::os::unix::fs::symlink;
        let dir = tmpdir();
        let outside = tmpdir();
        std::fs::write(outside.join("secret.txt"), "top secret").expect("write");
        symlink(&outside, dir.join("link")).expect("symlink");
        let tools = toolset(&dir);
        let out = run_tool(
            tools[0].as_ref(),
            serde_json::json!({"path": "link/secret.txt"}),
        )
        .await;
        assert!(out.is_error, "{}", out.text);
        assert!(out.text.contains("越界"), "{}", out.text);
        // 目录列举与递归搜索也不得穿过软链。
        let out = run_tool(tools[6].as_ref(), serde_json::json!({"path": "link"})).await;
        assert!(out.is_error, "{}", out.text);
        let out = run_tool(tools[4].as_ref(), serde_json::json!({"pattern": "secret"})).await;
        assert!(!out.text.contains("top secret"), "{}", out.text);
        // 写入：审批卡显示 link/new.txt，实际不得落到工作区外。
        let out = run_tool(
            tools[1].as_ref(),
            serde_json::json!({"path": "link/new.txt", "content": "x"}),
        )
        .await;
        assert!(out.is_error, "{}", out.text);
        assert!(!outside.join("new.txt").exists());
        let _ = std::fs::remove_dir_all(&dir);
        let _ = std::fs::remove_dir_all(&outside);
    }

    #[tokio::test]
    async fn missing_file_is_a_tool_error_not_a_panic() {
        let dir = tmpdir();
        let tools = toolset(&dir);
        let out = run_tool(tools[0].as_ref(), serde_json::json!({"path": "nope.txt"})).await;
        assert!(out.is_error);
        assert!(out.text.contains("读取失败"));
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[tokio::test]
    async fn grep_and_find_see_written_file() {
        let dir = tmpdir();
        let tools = toolset(&dir);
        run_tool(
            tools[1].as_ref(),
            serde_json::json!({"path": "src/lib.rs", "content": "fn main() {}\n"}),
        )
        .await;
        let hit = run_tool(tools[4].as_ref(), serde_json::json!({"pattern": "fn main"})).await;
        assert!(hit.text.contains("src/lib.rs:1"), "{}", hit.text);
        let found = run_tool(tools[5].as_ref(), serde_json::json!({"pattern": "*.rs"})).await;
        assert!(found.text.contains("src/lib.rs"), "{}", found.text);
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[tokio::test]
    async fn grep_supports_ripgrep_options_and_gitignore() {
        let dir = tmpdir();
        // 初始化最小 .git 目录以便 ignore 识别仓库内 .gitignore
        std::fs::create_dir_all(dir.join(".git")).expect("git dir");
        std::fs::write(dir.join(".gitignore"), "ignored.txt\n").expect("gitignore");
        std::fs::write(dir.join("ignored.txt"), "needle_secret\n").expect("ignored");
        std::fs::write(dir.join("a.rs"), "line1\nHello (needle)\nline3\n").expect("a.rs");
        std::fs::write(dir.join("b.txt"), "HELLO (needle)\n").expect("b.txt");
        let tools = toolset(&dir);
        let grep = tools[4].as_ref();

        // 遵循 .gitignore
        let out = run_tool(grep, serde_json::json!({"pattern": "needle_secret"})).await;
        assert!(!out.is_error);
        assert!(out.text.contains("没有匹配"), "{}", out.text);

        // glob + ignore_case + fixed_strings + context
        let out = run_tool(
            grep,
            serde_json::json!({
                "pattern": "hello (needle)",
                "glob": "*.rs",
                "ignore_case": true,
                "fixed_strings": true,
                "context": 1
            }),
        )
        .await;
        assert!(!out.is_error, "{}", out.text);
        assert!(out.text.contains("a.rs-1- line1"), "{}", out.text);
        assert!(out.text.contains("a.rs:2: Hello (needle)"), "{}", out.text);
        assert!(out.text.contains("a.rs-3- line3"), "{}", out.text);
        assert!(!out.text.contains("b.txt"), "{}", out.text);

        let _ = std::fs::remove_dir_all(&dir);
    }

    #[tokio::test]
    async fn bash_reports_exit_code() {
        let dir = tmpdir();
        let tools = toolset(&dir);
        let ok = run_tool(tools[3].as_ref(), serde_json::json!({"command": "echo hi"})).await;
        assert!(!ok.is_error);
        assert!(ok.text.contains("hi"));
        let bad = run_tool(tools[3].as_ref(), serde_json::json!({"command": "exit 3"})).await;
        assert!(bad.is_error);
        assert!(bad.text.contains("退出码 3"));
        let _ = std::fs::remove_dir_all(&dir);
    }
}
