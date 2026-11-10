//! MCP（Model Context Protocol）客户端：把外部 MCP server 的工具接进 Tool Registry。
//!
//! 传输只做 **stdio + 换行分隔 JSON-RPC**（MCP 2024-11-05 基线），不加 HTTP/SSE，
//! 也不加新依赖。server 是用户自己装在自己机器上的独立进程，配置在
//! `<data_dir>/mcp.json`（与 Claude / Cursor 的 `mcpServers` 同形，可直接拷过来，
//! 或用 [`crate::ext_import`] 从其他 agent 的配置自动扫描合并）：
//!
//! ```json
//! {
//!   "mcpServers": {
//!     "fs": { "command": "npx", "args": ["-y", "@modelcontextprotocol/server-filesystem", "/tmp"] }
//!   }
//! }
//! ```
//!
//! 风险口径：外部工具能干什么宿主不可知，所以策略动作统一是 `mcp.call`（R2，逐次审批），
//! 工具名带 `mcp__` 前缀（`tools::tool_action` 据此映射）。

use std::collections::BTreeMap;
use std::io::{BufRead, BufReader, Write};
use std::process::{Child, ChildStdin, Command, Stdio};
use std::sync::mpsc::{self, Receiver};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use async_trait::async_trait;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use tokio_util::sync::CancellationToken;

use crate::engine::{ToolOutcome, ToolRunner};
use crate::error::{Error, Result};

/// 协商的协议版本（与 server 不同版本时由 server 决定回哪个）。
const PROTOCOL: &str = "2024-11-05";
/// 单次请求的等待上限：server 卡住要报错，不能挂住整个任务。
const TIMEOUT: Duration = Duration::from_secs(60);

// ---------- 配置 ----------

#[derive(Deserialize, Serialize, Default)]
struct ConfigFile {
    #[serde(rename = "mcpServers", default)]
    servers: BTreeMap<String, ServerCfg>,
}

/// 一个外部 MCP server 的配置。传输二选一：
/// - stdio：`command` + `args` + `env`；
/// - HTTP/SSE：`url` + `headers`（暂仅做配置存储与展示）。
#[derive(Deserialize, Serialize, Clone, Default)]
pub struct ServerCfg {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub command: Option<String>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub args: Vec<String>,
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    pub env: BTreeMap<String, String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub url: Option<String>,
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    pub headers: BTreeMap<String, String>,
}

/// 读 `<data_dir>/mcp.json`。文件不存在 = 不启用 MCP（默认零行为变化）。
fn read_config(data_dir: &std::path::Path) -> ConfigFile {
    let path = data_dir.join("mcp.json");
    let Ok(raw) = std::fs::read_to_string(&path) else {
        return ConfigFile::default();
    };
    serde_json::from_str(&raw).unwrap_or_else(|e| {
        tracing::warn!(target: "pally::mcp", path = %path.display(), error = %e, "mcp.json 解析失败，按未配置处理");
        ConfigFile::default()
    })
}

fn write_config(data_dir: &std::path::Path, config: &ConfigFile) -> Result<()> {
    let path = data_dir.join("mcp.json");
    let text = serde_json::to_string_pretty(config)
        .map_err(|e| Error::config(format!("序列化 mcp.json 失败：{e}")))?;
    std::fs::create_dir_all(data_dir)
        .map_err(|e| Error::config(format!("创建数据目录失败：{e}")))?;
    std::fs::write(&path, text).map_err(|e| Error::config(format!("写入 mcp.json 失败：{e}")))
}

/// 设置页展示用的 server 概览（env / header 的**值不外泄**，只给键名）。
#[derive(Serialize)]
pub struct ServerInfo {
    pub name: String,
    /// `stdio` 或 `http`。
    pub transport: &'static str,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub command: Option<String>,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub args: Vec<String>,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub env_keys: Vec<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub url: Option<String>,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub header_keys: Vec<String>,
}

/// 列出全部 MCP server（按名字排序）。
pub fn list_servers(data_dir: &std::path::Path) -> Vec<ServerInfo> {
    read_config(data_dir)
        .servers
        .into_iter()
        .map(|(name, cfg)| ServerInfo {
            name,
            transport: if cfg.url.is_some() { "http" } else { "stdio" },
            command: cfg.command,
            args: cfg.args,
            env_keys: cfg.env.keys().cloned().collect(),
            url: cfg.url,
            header_keys: cfg.headers.keys().cloned().collect(),
        })
        .collect()
}

/// 新增/更新一个 server。`command` 与 `url` 必须二选一。
pub fn save_server(data_dir: &std::path::Path, name: &str, cfg: ServerCfg) -> Result<()> {
    let name = name.trim();
    if name.is_empty() {
        return Err(Error::config("server 名称不能为空"));
    }
    if cfg.command.is_some() == cfg.url.is_some() {
        return Err(Error::config(
            "server 必须且只能配置 command(stdio) 或 url(http) 之一",
        ));
    }
    let mut config = read_config(data_dir);
    config.servers.insert(name.to_string(), cfg);
    write_config(data_dir, &config)
}

/// 删除一个 server；返回是否真的删掉了。
pub fn remove_server(data_dir: &std::path::Path, name: &str) -> Result<bool> {
    let mut config = read_config(data_dir);
    let removed = config.servers.remove(name).is_some();
    if removed {
        write_config(data_dir, &config)?;
    }
    Ok(removed)
}

/// 合并一个 server（跨 agent 导入用）：同名已存在则不动，返回是否写入。
pub fn merge_server(data_dir: &std::path::Path, name: &str, cfg: ServerCfg) -> Result<bool> {
    let name = name.trim();
    if name.is_empty() {
        return Err(Error::config("server 名称不能为空"));
    }
    if cfg.command.is_some() == cfg.url.is_some() {
        return Err(Error::config(
            "server 必须且只能配置 command(stdio) 或 url(http) 之一",
        ));
    }
    let mut config = read_config(data_dir);
    if config.servers.contains_key(name) {
        return Ok(false);
    }
    config.servers.insert(name.to_string(), cfg);
    write_config(data_dir, &config)?;
    Ok(true)
}

/// 已配置的 server 名字（跨 agent 导入去重用）。
pub fn configured_names(data_dir: &std::path::Path) -> Vec<String> {
    read_config(data_dir).servers.into_keys().collect()
}

/// 测试连通：真的连上该 server 并拉 `tools/list`，返回 `(工具名, 说明)`。
pub fn test_server(data_dir: &std::path::Path, name: &str) -> Result<Vec<(String, String)>> {
    let config = read_config(data_dir);
    let cfg = config
        .servers
        .get(name)
        .ok_or_else(|| Error::config(format!("找不到 MCP server：{name}")))?;
    let client = connect(name, cfg)?;
    let listed = {
        let mut c = client;
        c.request("tools/list", json!({}))?
    };
    let mut out = Vec::new();
    for tool in listed
        .get("tools")
        .and_then(Value::as_array)
        .into_iter()
        .flatten()
    {
        let wire = tool.get("name").and_then(Value::as_str).unwrap_or("");
        let desc = tool
            .get("description")
            .and_then(Value::as_str)
            .unwrap_or("");
        if !wire.is_empty() {
            out.push((wire.to_string(), desc.to_string()));
        }
    }
    Ok(out)
}

// ---------- JSON-RPC over stdio ----------

/// 一个已握手的 server 连接。请求串行（工具调用本来就是顺序的）。
struct Client {
    /// 持有子进程：drop 时关闭，server 自行退出。
    _child: Child,
    stdin: ChildStdin,
    /// 读线程送来的每一行（server 可能先推 notification）。
    lines: Receiver<String>,
    next_id: u64,
}

impl Client {
    fn spawn(name: &str, cfg: &ServerCfg) -> Result<Self> {
        let command = cfg.command.as_deref().ok_or_else(|| {
            Error::tool(
                name,
                "该 MCP server 未配置 command（HTTP/url 传输暂未接入）",
            )
        })?;
        let mut child = Command::new(command)
            .args(&cfg.args)
            .envs(&cfg.env)
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            // stderr 丢掉：server 往 stderr 写日志是常态，不能污染协议流。
            .stderr(Stdio::null())
            .spawn()
            .map_err(|e| Error::tool(name, format!("启动 MCP server `{command}` 失败：{e}")))?;
        let stdin = child
            .stdin
            .take()
            .ok_or_else(|| Error::tool(name, "MCP server 没有 stdin"))?;
        let stdout = child
            .stdout
            .take()
            .ok_or_else(|| Error::tool(name, "MCP server 没有 stdout"))?;
        let (tx, lines) = mpsc::channel();
        std::thread::spawn(move || {
            for line in BufReader::new(stdout).lines() {
                match line {
                    Ok(l) => {
                        if tx.send(l).is_err() {
                            break;
                        }
                    }
                    Err(_) => break,
                }
            }
        });
        Ok(Self {
            _child: child,
            stdin,
            lines,
            next_id: 0,
        })
    }

    fn write(&mut self, msg: &Value, what: &str) -> Result<()> {
        writeln!(self.stdin, "{msg}")
            .and_then(|_| self.stdin.flush())
            .map_err(|e| Error::tool(what, format!("写入 MCP server 失败：{e}")))
    }

    /// 通知：不期待响应（`notifications/initialized` 这类）。
    fn notify(&mut self, method: &str) -> Result<()> {
        self.write(&json!({"jsonrpc": "2.0", "method": method}), method)
    }

    /// 请求 → 响应。返回 `result`；server 报 `error` 时转成工具错误。
    fn request(&mut self, method: &str, params: Value) -> Result<Value> {
        self.next_id += 1;
        let id = self.next_id;
        self.write(
            &json!({"jsonrpc": "2.0", "id": id, "method": method, "params": params}),
            method,
        )?;
        let deadline = Instant::now() + TIMEOUT;
        loop {
            let left = deadline.saturating_duration_since(Instant::now());
            if left.is_zero() {
                return Err(Error::tool(method, "MCP server 响应超时"));
            }
            let line = match self.lines.recv_timeout(left) {
                Ok(l) => l,
                Err(mpsc::RecvTimeoutError::Timeout) => {
                    return Err(Error::tool(method, "MCP server 响应超时"))
                }
                Err(mpsc::RecvTimeoutError::Disconnected) => {
                    return Err(Error::tool(method, "MCP server 已断开"))
                }
            };
            let Ok(msg) = serde_json::from_str::<Value>(line.trim()) else {
                continue; // 非 JSON 行（server 的杂音）直接跳过
            };
            if msg.get("id").and_then(Value::as_u64) != Some(id) {
                continue; // 通知 / 其他响应
            }
            if let Some(err) = msg.get("error") {
                return Err(Error::tool(method, format!("MCP 报错：{err}")));
            }
            return Ok(msg.get("result").cloned().unwrap_or(Value::Null));
        }
    }
}

fn connect(name: &str, cfg: &ServerCfg) -> Result<Client> {
    let mut client = Client::spawn(name, cfg)?;
    client.request(
        "initialize",
        json!({
            "protocolVersion": PROTOCOL,
            "capabilities": {},
            "clientInfo": { "name": "pally", "version": crate::VERSION }
        }),
    )?;
    client.notify("notifications/initialized")?;
    Ok(client)
}

// ---------- 工具 ----------

/// 一个远端工具，包成我方的 `ToolRunner`：仍然穿过 Executor 的策略 / 幂等 / 审计。
pub struct McpTool {
    /// 给模型看的名字：`mcp__<server>__<tool>`（各家 provider 只接受 `[A-Za-z0-9_-]`）。
    name: String,
    /// server 那边的原始名字（`tools/call` 用它）。
    wire: String,
    description: String,
    schema: Value,
    client: Arc<Mutex<Client>>,
}

#[async_trait]
impl ToolRunner for McpTool {
    fn name(&self) -> &str {
        &self.name
    }

    fn description(&self) -> &str {
        &self.description
    }

    fn schema(&self) -> Value {
        self.schema.clone()
    }

    async fn run(
        &self,
        _call_id: &str,
        params: Value,
        _signal: CancellationToken,
        _on_update: Arc<dyn Fn(String) + Send + Sync>,
    ) -> Result<ToolOutcome> {
        let client = Arc::clone(&self.client);
        let (wire, name) = (self.wire.clone(), self.name.clone());
        // 桌面观察面（ADR-0030）：agent-desktop 的调用把原始参数瞬时通报给
        // 观察面（目标 app / 窗口，只存本进程内存——审计仍只存哈希，NFR-PRIV-1）。
        crate::desktop::note_call(&name, &params);
        // 客户端是阻塞 stdio IO：丢到阻塞线程，别占住 async worker。
        tokio::task::spawn_blocking(move || call_tool(&client, &wire, params))
            .await
            .map_err(|e| Error::tool(name, format!("MCP 调用线程失败：{e}")))?
    }
}

fn call_tool(client: &Arc<Mutex<Client>>, wire: &str, params: Value) -> Result<ToolOutcome> {
    let mut c = client
        .lock()
        .map_err(|_| Error::tool(wire, "MCP 连接不可用（锁中毒）"))?;
    let result = c.request("tools/call", json!({"name": wire, "arguments": params}))?;
    let is_error = result
        .get("isError")
        .and_then(Value::as_bool)
        .unwrap_or(false);
    // 只把文本块拼进正文；图片等非文本块留在 details 里（当前 UI 不消费）。
    let mut parts: Vec<String> = Vec::new();
    for block in result
        .get("content")
        .and_then(Value::as_array)
        .into_iter()
        .flatten()
    {
        if block.get("type").and_then(Value::as_str) == Some("text") {
            if let Some(t) = block.get("text").and_then(Value::as_str) {
                parts.push(t.to_string());
            }
        }
    }
    let text = if parts.is_empty() {
        result.to_string()
    } else {
        parts.join("\n")
    };
    Ok(ToolOutcome {
        text,
        details: result,
        is_error,
        terminate: false,
    })
}

fn qualified(server: &str, tool: &str) -> String {
    let clean = |s: &str| -> String {
        s.chars()
            .map(|c| if c.is_ascii_alphanumeric() { c } else { '_' })
            .collect()
    };
    // provider 侧工具名上限 64 字符，超了截断（原始名仍在 `wire` 里）。
    clean(&format!("mcp__{}__{}", clean(server), clean(tool)))
}

/// 拉起配置里的全部 server 并返回它们的工具。
///
/// 单个 server 起不来只记警告，不影响其余，也不影响宿主启动。
pub fn toolset(data_dir: &std::path::Path) -> Vec<Arc<dyn ToolRunner>> {
    let config = read_config(data_dir);
    let mut out: Vec<Arc<dyn ToolRunner>> = Vec::new();
    for (server, cfg) in config.servers {
        let client = match connect(&server, &cfg) {
            Ok(c) => Arc::new(Mutex::new(c)),
            Err(e) => {
                tracing::warn!(target: "pally::mcp", server = %server, error = %e, "MCP server 连接失败，跳过");
                continue;
            }
        };
        let listed = {
            let Ok(mut c) = client.lock() else { continue };
            c.request("tools/list", json!({}))
        };
        let listed = match listed {
            Ok(v) => v,
            Err(e) => {
                tracing::warn!(target: "pally::mcp", server = %server, error = %e, "tools/list 失败，跳过");
                continue;
            }
        };
        for tool in listed
            .get("tools")
            .and_then(Value::as_array)
            .into_iter()
            .flatten()
        {
            let Some(wire) = tool.get("name").and_then(Value::as_str) else {
                continue;
            };
            let description = tool
                .get("description")
                .and_then(Value::as_str)
                .unwrap_or("")
                .to_string();
            out.push(Arc::new(McpTool {
                name: qualified(&server, wire),
                wire: wire.to_string(),
                description: if description.is_empty() {
                    format!("MCP 工具 {server}/{wire}")
                } else {
                    description
                },
                // 没有 inputSchema 的 server 不少见，给个空对象兜住。
                schema: tool
                    .get("inputSchema")
                    .cloned()
                    .unwrap_or_else(|| json!({"type": "object", "properties": {}})),
                client: Arc::clone(&client),
            }));
        }
        tracing::info!(target: "pally::mcp", server = %server, "MCP server 已连接");
    }
    out
}
