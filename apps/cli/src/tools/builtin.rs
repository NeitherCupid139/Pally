//! 内建工具（read / write / edit / bash / grep / find / ls）。
//!
//! 这里是**实现**，不是准入：所有工具都经 `GuardedRunner` → `Executor` 的
//! 策略前置、审批闸门、幂等与审计之后才会被调用（SPEC §3.2）。工具本身
//! 只做与文件系统 / 进程的最小交互，并把失败表达成 `ToolOutcome::is_error`
//! （不抛 `Err`），这样「读不到文件」这类结果也能被幂等缓存与审计如实记录。

use std::path::{Component, Path, PathBuf};
use std::sync::Arc;

use async_trait::async_trait;
use serde_json::Value;
use tokio_util::sync::CancellationToken;

use crate::engine::{ToolOutcome, ToolRunner};
use crate::error::Result;

const MAX_READ_BYTES: usize = 512 * 1024;
const MAX_OUTPUT_BYTES: usize = 64 * 1024;
const MAX_MATCHES: usize = 200;
const SKIP_DIRS: &[&str] = &[".git", "target", "node_modules", ".venv", "dist", "build"];

fn outcome(text: impl Into<String>, is_error: bool) -> ToolOutcome {
    let text = text.into();
    ToolOutcome {
        details: serde_json::json!({ "preview": crate::util::truncate(&text, 200) }),
        text,
        is_error,
        terminate: false,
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

/// 把用户给的路径解析到工作区（相对路径以工作区为基准，不做越界判定——
/// 越界由 `Executor` 的 Policy Engine 拒绝）。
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

fn s(v: &Value, key: &str) -> Option<String> {
    v.get(key).and_then(|x| x.as_str()).map(str::to_string)
}

fn n(v: &Value, key: &str) -> Option<usize> {
    v.get(key).and_then(|x| x.as_u64()).map(|x| x as usize)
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
        let path = resolve(&self.root, &raw);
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
        let path = resolve(&self.root, &raw);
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
        let path = resolve(&self.root, &raw);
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

/// grep：按正则递归搜索文本行。
struct GrepTool {
    root: PathBuf,
}

#[async_trait]
impl ToolRunner for GrepTool {
    fn name(&self) -> &str {
        "grep"
    }
    fn description(&self) -> &str {
        "按正则递归搜索文本行，输出 path:line: 文本。"
    }
    fn schema(&self) -> Value {
        serde_json::json!({
            "type": "object",
            "properties": {
                "pattern": { "type": "string" },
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
            return Ok(err_out("grep 缺少 pattern 参数"));
        };
        let re = match regex::Regex::new(&pattern) {
            Ok(re) => re,
            Err(e) => return Ok(err_out(format!("非法正则：{e}"))),
        };
        let start = resolve(&self.root, &s(&params, "path").unwrap_or_default());
        let mut hits = Vec::new();
        let mut files: Vec<PathBuf> = Vec::new();
        if start.is_file() {
            files.push(start.clone());
        } else {
            walk(
                &start,
                &mut |p: &Path| {
                    if p.is_file() {
                        files.push(p.to_path_buf());
                    }
                    true
                },
                0,
            );
        }
        for file in files {
            if hits.len() >= MAX_MATCHES {
                break;
            }
            let Ok(bytes) = std::fs::read(&file) else {
                continue;
            };
            if bytes.iter().take(1024).any(|b| *b == 0) {
                continue; // 二进制
            }
            let content = String::from_utf8_lossy(&bytes);
            for (i, line) in content.lines().enumerate() {
                if re.is_match(line) {
                    hits.push(format!(
                        "{}:{}: {}",
                        relative(&self.root, &file),
                        i + 1,
                        line.trim_end()
                    ));
                    if hits.len() >= MAX_MATCHES {
                        break;
                    }
                }
            }
        }
        if hits.is_empty() {
            return Ok(outcome(format!("没有匹配：{pattern}"), false));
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
        let start = resolve(&self.root, &s(&params, "path").unwrap_or_default());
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
        let path = resolve(&self.root, &s(&params, "path").unwrap_or_default());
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
