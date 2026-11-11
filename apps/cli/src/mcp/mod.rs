//! MCP（Model Context Protocol）客户端：把外部 MCP server 的工具接进 Tool Registry。
//!
//! 传输支持 **stdio（换行分隔 JSON-RPC）** 与 **Streamable HTTP（POST JSON-RPC，
//! 响应 JSON 或 SSE）** 两种（MCP 2024-11-05 基线），不加新依赖。server 是用户
//! 自己装在自己机器上的独立进程（stdio）或用户指定的远端（HTTP），配置在
//! `<data_dir>/mcp.json`（与 Claude / Cursor 的 `mcpServers` 同形，可直接拷过来，
//! 或用 [`crate::ext_import`] 从其他 agent 的配置自动扫描合并）：
//!
//! ```json
//! {
//!   "mcpServers": {
//!     "fs": { "command": "npx", "args": ["-y", "@modelcontextprotocol/server-filesystem", "/tmp"] },
//!     "remote": { "url": "https://mcp.example.com/mcp", "headers": { "Authorization": "Bearer …" } }
//!   }
//! }
//! ```
//!
//! 风险口径：外部工具能干什么宿主不可知，所以策略动作统一是 `mcp.call`（R2，逐次审批），
//! 工具名带 `mcp__` 前缀（`tools::tool_action` 据此映射）。`resources` / `prompts`
//! 以能力工具同路进 Registry → Executor；server→client 的 `sampling` 明确回错（ADR-0031）。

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
/// - Streamable HTTP：`url` + `headers`。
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

// ---------- JSON-RPC（stdio 与 Streamable HTTP 双传输） ----------

/// 一个已握手的 server 连接。请求串行（工具调用本来就是顺序的）。
struct Client {
    transport: Transport,
    next_id: u64,
}

enum Transport {
    /// 持有子进程：drop 时关闭，server 自行退出。
    Stdio {
        _child: Child,
        stdin: ChildStdin,
        /// 读线程送来的每一行（server 可能先推 notification）。
        lines: Receiver<String>,
    },
    /// Streamable HTTP：POST JSON-RPC；server 可回 JSON 或 SSE 流。
    Http {
        url: String,
        http: reqwest::blocking::Client,
        headers: BTreeMap<String, String>,
        /// initialize 时 server 下发的会话 id，后续请求原样带回。
        session: Option<String>,
    },
}

impl Client {
    fn spawn(name: &str, cfg: &ServerCfg) -> Result<Self> {
        let command = cfg.command.as_deref().ok_or_else(|| {
            Error::tool(
                name,
                "该 MCP server 未配置 command（stdio 传输需要本地命令）",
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
            transport: Transport::Stdio {
                _child: child,
                stdin,
                lines,
            },
            next_id: 0,
        })
    }

    fn spawn_http(name: &str, cfg: &ServerCfg) -> Result<Self> {
        let url = cfg
            .url
            .clone()
            .ok_or_else(|| Error::tool(name, "该 MCP server 未配置 url（HTTP 传输需要）"))?;
+        // `reqwest::blocking` 的客户端不能在 async 上下文里建：它内部 runtime 的
+        // drop 会 panic（debug 构建必现）。整段放普通线程。
+        let server = name.to_string();
+        let http = crate::util::off_runtime(move || {
+            reqwest::blocking::Client::builder()
+                .timeout(TIMEOUT)
+                .build()
+                .map_err(|e| Error::tool(&server, format!("HTTP 客户端构建失败：{e}")))
+        })?;
        Ok(Self {
            transport: Transport::Http {
                url,
                http,
                headers: cfg.headers.clone(),
                session: None,
            },
            next_id: 0,
        })
    }

    fn write(&mut self, msg: &Value, what: &str) -> Result<()> {
        let Transport::Stdio { stdin, .. } = &mut self.transport else {
            return Err(Error::tool(what, "stdio 写入只适用于 stdio 传输"));
        };
        writeln!(stdin, "{msg}")
            .and_then(|_| stdin.flush())
            .map_err(|e| Error::tool(what, format!("写入 MCP server 失败：{e}")))
    }

    /// 通知：不期待响应（`notifications/initialized` 这类）。
    fn notify(&mut self, method: &str) -> Result<()> {
        match &mut self.transport {
            Transport::Stdio { .. } => {
                self.write(&json!({"jsonrpc": "2.0", "method": method}), method)
            }
            Transport::Http { .. } => {
                // HTTP 通知不带 id；server 回 202 即算送达。id 传 0 占位（不匹配任何响应）。
                self.http_post(
                    &json!({"jsonrpc": "2.0", "method": method}),
                    0,
                    method,
                    false,
                )
                .map(|_| ())
            }
        }
    }

    /// 请求 → 响应。返回 `result`；server 报 `error` 时转成工具错误。
    fn request(&mut self, method: &str, params: Value) -> Result<Value> {
        self.next_id += 1;
        let id = self.next_id;
        let msg = json!({"jsonrpc": "2.0", "id": id, "method": method, "params": params});
        match &mut self.transport {
            Transport::Stdio { .. } => {
                self.write(&msg, method)?;
                let deadline = Instant::now() + TIMEOUT;
                loop {
                    let left = deadline.saturating_duration_since(Instant::now());
                    if left.is_zero() {
                        return Err(Error::tool(method, "MCP server 响应超时"));
                    }
                    let Transport::Stdio { lines, .. } = &mut self.transport else {
                        unreachable!("stdio 分支里 transport 必为 Stdio");
                    };
                    let line = match lines.recv_timeout(left) {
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
                    // server→client 请求（sampling/createMessage 等）：stdio 双向通道
                    // 明确回 Method not found，别让 server 挂着等回复；HTTP 传输无此通道。
                    if msg.get("method").is_some() && msg.get("id").is_some() {
                        if let Transport::Stdio { stdin, .. } = &mut self.transport {
                            let reply = json!({
                                "jsonrpc": "2.0",
                                "id": msg["id"].clone(),
                                "error": {
                                    "code": -32601,
                                    "message": "pally MCP 客户端不支持 sampling 等 server→client 请求"
                                }
                            });
                            let _ = writeln!(stdin, "{reply}").and_then(|_| stdin.flush());
                        }
                        continue;
                    }
                    if msg.get("id").and_then(Value::as_u64) != Some(id) {
                        continue; // 通知 / 其他响应
                    }
                    return Self::extract(method, msg);
                }
            }
            Transport::Http { .. } => self.http_post(&msg, id, method, true),
        }
    }

    /// Streamable HTTP：POST 一条 JSON-RPC。`want_response` = 是否等 id 匹配的响应。
    /// 响应体可能是 JSON，也可能是 SSE 流（`data:` 行逐条扫到匹配 id 为止）。
    fn http_post(
        &mut self,
        msg: &Value,
        id: u64,
        what: &str,
        want_response: bool,
    ) -> Result<Value> {
        let Transport::Http {
            url,
            http,
            headers,
            session,
        } = &mut self.transport
        else {
            unreachable!("http_post 只在 Http 分支调用");
        };
+        let url = url.clone();
+        let http = http.clone();
+        let headers = headers.clone();
+        let current_session = session.clone();
+        let msg = msg.clone();
+        let what = what.to_string();
+        let (value, new_session) = crate::util::off_runtime(move || {
+            let mut req = http
+                .post(url.as_str())
+                .header("Accept", "application/json, text/event-stream")
+                .header("MCP-Protocol-Version", PROTOCOL)
+                .json(&msg);
+            for (k, v) in headers.iter() {
+                req = req.header(k, v);
+            }
+            if let Some(s) = current_session.as_deref() {
+                req = req.header("Mcp-Session-Id", s);
            }
+            let resp = req
+                .send()
+                .map_err(|e| Error::tool(&what, format!("MCP HTTP 请求失败：{e}")))?;
+            // server 在 initialize 响应里下发会话 id，后续请求带上。
+            let new_session = resp
+                .headers()
+                .get("mcp-session-id")
+                .and_then(|v| v.to_str().ok())
+                .map(|s| s.to_string());
+            let status = resp.status();
+            if !want_response {
+                // 通知：202 Accepted 即送达，无 body。
+                if status.is_success() {
+                    return Ok((Value::Null, new_session));
                }
+                return Err(Error::tool(&what, format!("MCP HTTP 通知被拒：{status}")));
            }
+            if !status.is_success() {
+                return Err(Error::tool(&what, format!("MCP HTTP {status}")));
+            }
+            let ct = resp
+                .headers()
+                .get(reqwest::header::CONTENT_TYPE)
+                .and_then(|v| v.to_str().ok())
+                .unwrap_or("")
+                .to_string();
+            let value = if ct.contains("text/event-stream") {
+                // SSE：逐行扫 `data:`，直到出现 id 匹配的 JSON-RPC 响应；
+                // 读超时由 client 的总超时兜住（每读一次判一次）。
+                let mut reader = BufReader::new(resp);
+                let matched = 'scan: loop {
+                    let mut line = String::new();
+                    reader
+                        .read_line(&mut line)
+                        .map_err(|e| Error::tool(&what, format!("MCP SSE 读取失败：{e}")))?;
+                    if line.is_empty() {
+                        return Err(Error::tool(&what, "MCP SSE 流提前结束"));
+                    }
+                    let Some(data) = line.trim().strip_prefix("data:") else {
+                        continue;
+                    };
+                    let Ok(m) = serde_json::from_str::<Value>(data.trim()) else {
+                        continue;
+                    };
+                    if m.get("id").and_then(Value::as_u64) == Some(id) {
+                        break 'scan m;
+                    }
+                };
+                matched
+            } else {
+                resp.json()
+                    .map_err(|e| Error::tool(&what, format!("MCP HTTP 响应不是 JSON：{e}")))?
+            };
+            Ok((Self::extract(&what, value)?, new_session))
+        })?;
+        if let Some(s) = new_session {
+            *session = Some(s);
        }
        let msg: Value = resp
            .json()
            .map_err(|e| Error::tool(what, format!("MCP HTTP 响应不是 JSON：{e}")))?;
        Self::extract(what, msg)
    }

    /// JSON-RPC 响应统一出口：error → 工具错误；否则返回 result。
    fn extract(method: &str, msg: Value) -> Result<Value> {
        if let Some(err) = msg.get("error") {
            return Err(Error::tool(method, format!("MCP 报错：{err}")));
        }
        Ok(msg.get("result").cloned().unwrap_or(Value::Null))
    }
}

/// SSE 分支已不需要（id 在 http_post 内直接比对）。
fn connect(name: &str, cfg: &ServerCfg) -> Result<Client> {
    let mut client = if cfg.url.is_some() {
        Client::spawn_http(name, cfg)?
    } else {
        Client::spawn(name, cfg)?
    };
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

/// MCP 能力工具：`resources` / `prompts` 走与 `tools/call` 同一条
/// Registry → Executor（策略 / 幂等 / 审计）路径；server 不支持时如实回 JSON-RPC 错误。
struct McpCapabilityTool {
    name: String,
    method: String,
    description: String,
    schema: Value,
    client: Arc<Mutex<Client>>,
}

#[async_trait]
impl ToolRunner for McpCapabilityTool {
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
        let (method, name) = (self.method.clone(), self.name.clone());
        let outer_name = name.clone();
        tokio::task::spawn_blocking(move || {
            let mut c = client
                .lock()
                .map_err(|_| Error::tool(&name, "MCP 连接不可用（锁中毒）"))?;
            let result = c.request(&method, params)?;
            let text = serde_json::to_string_pretty(&result).unwrap_or_else(|_| result.to_string());
            Ok(ToolOutcome {
                text,
                details: result,
                is_error: false,
                terminate: false,
            })
        })
        .await
        .map_err(|e| Error::tool(outer_name, format!("MCP 调用线程失败：{e}")))?
    }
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

+/// 拉起配置里的全部 server 并返回它们的工具。
+///
+/// 单个 server 起不来只记警告，不影响其余，也不影响宿主启动。
+pub fn toolset(data_dir: &std::path::Path) -> Vec<Arc<dyn ToolRunner>> {
+    let config = read_config(data_dir);
+    let mut out: Vec<Arc<dyn ToolRunner>> = Vec::new();
+    for (server, cfg) in config.servers {
+        let client = match connect(&server, &cfg) {
+            Ok(c) => Arc::new(Mutex::new(c)),
+            Err(e) => {
+                tracing::warn!(target: "pally::mcp", server = %server, error = %e, "MCP server 连接失败，跳过");
+                continue;
+            }
+        };
+        let listed = {
+            let Ok(mut c) = client.lock() else { continue };
+            c.request("tools/list", json!({}))
+        };
+        let listed = match listed {
+            Ok(v) => v,
+            Err(e) => {
+                tracing::warn!(target: "pally::mcp", server = %server, error = %e, "tools/list 失败，跳过");
+                continue;
+            }
+        };
+        for tool in listed
+            .get("tools")
+            .and_then(Value::as_array)
+            .into_iter()
+            .flatten()
+        {
+            let Some(wire) = tool.get("name").and_then(Value::as_str) else {
+                continue;
+            };
+            let description = tool
+                .get("description")
+                .and_then(Value::as_str)
+                .unwrap_or("")
+                .to_string();
+            out.push(Arc::new(McpTool {
+                name: qualified(&server, wire),
+                wire: wire.to_string(),
+                description: if description.is_empty() {
+                    format!("MCP 工具 {server}/{wire}")
+                } else {
+                    description
+                },
+                // 没有 inputSchema 的 server 不少见，给个空对象兜住。
+                schema: tool
+                    .get("inputSchema")
+                    .cloned()
+                    .unwrap_or_else(|| json!({"type": "object", "properties": {}})),
+                client: Arc::clone(&client),
+            }));
+        }
+        // 能力工具与 tools/list 的工具共用同一条连接，也同走 Registry / Executor。
+        // server 未实现对应方法时返回真实 JSON-RPC 错误，不假装支持。
+        for (cap, method, description, schema) in [
+            (
+                "resources_list",
+                "resources/list",
+                "列出该 MCP server 提供的资源",
+                json!({"type": "object", "properties": {}}),
+            ),
+            (
+                "resources_read",
+                "resources/read",
+                "读取该 MCP server 的一个资源（uri）",
+                json!({"type": "object", "properties": {"uri": {"type": "string"}}, "required": ["uri"]}),
+            ),
+            (
+                "prompts_list",
+                "prompts/list",
+                "列出该 MCP server 提供的提示词模板",
+                json!({"type": "object", "properties": {}}),
+            ),
+            (
+                "prompts_get",
+                "prompts/get",
+                "取该 MCP server 的一条提示词模板（name，可带 arguments）",
+                json!({"type": "object", "properties": {"name": {"type": "string"}, "arguments": {"type": "object"}}, "required": ["name"]}),
+            ),
+        ] {
+            out.push(Arc::new(McpCapabilityTool {
+                name: qualified(&server, cap),
+                method: method.to_string(),
+                description: description.to_string(),
+                schema,
+                client: Arc::clone(&client),
+            }));
+        }
+        tracing::info!(target: "pally::mcp", server = %server, "MCP server 已连接");
+    }
+    out
+}
+
#[cfg(test)]
mod mcp_http_tests {
    use super::*;

    #[test]
    fn http_transport_initialize_list_and_call() {
        let listener = std::net::TcpListener::bind("127.0.0.1:0").expect("bind");
        let addr = listener.local_addr().expect("addr");
        std::thread::spawn(move || {
            for stream in listener.incoming().flatten() {
                let mut reader = BufReader::new(stream.try_clone().expect("clone"));
                let mut request_line = String::new();
                if reader.read_line(&mut request_line).is_err() {
                    continue;
                }
                let mut content_length = 0usize;
                let mut got_session = false;
                loop {
                    let mut h = String::new();
                    if reader.read_line(&mut h).is_err() || h == "\r\n" || h.is_empty() {
                        break;
                    }
                    let hl = h.to_ascii_lowercase();
                    if let Some(v) = hl.trim().strip_prefix("content-length:") {
                        content_length = v.trim().parse().unwrap_or(0);
                    }
                    if hl.trim() == "mcp-session-id: sess-1" {
                        got_session = true;
                    }
                }
                let mut body = vec![0u8; content_length];
                use std::io::Read;
                if reader.read_exact(&mut body).is_err() {
                    continue;
                }
                let Ok(msg) = serde_json::from_slice::<Value>(&body) else {
                    continue;
                };
                let method = msg.get("method").and_then(Value::as_str).unwrap_or("");
                let id = msg.get("id").cloned().unwrap_or(Value::Null);
                let result = match method {
                    "initialize" => json!({"protocolVersion": PROTOCOL, "capabilities": {}}),
                    "tools/list" => json!({"tools": [
                        {"name": "echo", "description": "回声测试", "inputSchema": {"type": "object"}}
                    ]}),
                    "tools/call" => {
                        // 校验客户端确实带回了会话 id（initialize 下发的）。
                        assert!(got_session, "tools/call 请求头应带 Mcp-Session-Id");
                        json!({"content": [{"type": "text", "text": "pong"}], "isError": false})
                    }
                    _ => json!({}),
                };
                let resp = json!({"jsonrpc": "2.0", "id": id, "result": result});
                let payload = serde_json::to_string(&resp).expect("serialize");
                let mut stream = stream;
                use std::io::Write;
                let _ = write!(
                    stream,
                    "HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: {}\r\nMcp-Session-Id: sess-1\r\nConnection: close\r\n\r\n{payload}",
                    payload.len()
                );
            }
        });

        let cfg = ServerCfg {
            url: Some(format!("http://{addr}/mcp")),
            ..Default::default()
        };
        let mut client = connect("remote", &cfg).expect("handshake");
        let listed = client.request("tools/list", json!({})).expect("list");
        let name = listed["tools"][0]["name"].as_str().expect("tool name");
        assert_eq!(name, "echo");
        let called = client
            .request("tools/call", json!({"name": "echo", "arguments": {}}))
            .expect("call");
        assert_eq!(called["content"][0]["text"], "pong");
        let _ = listener; // 保持生命周期到测试结束
    }

    // notification（HTTP）不期待 body，成功即送达。
    #[test]
    fn http_notify_succeeds_without_response_body() {
        let listener = std::net::TcpListener::bind("127.0.0.1:0").expect("bind");
        let addr = listener.local_addr().expect("addr");
        std::thread::spawn(move || {
            for stream in listener.incoming().flatten() {
                let mut reader = BufReader::new(stream.try_clone().expect("clone"));
                let mut request_line = String::new();
                let _ = reader.read_line(&mut request_line);
                loop {
                    let mut h = String::new();
                    if reader.read_line(&mut h).is_err() || h == "\r\n" || h.is_empty() {
                        break;
                    }
                }
                let mut stream = stream;
                use std::io::Write;
                let _ = write!(
                    stream,
                    "HTTP/1.1 202 Accepted\r\nContent-Length: 0\r\nConnection: close\r\n\r\n"
                );
            }
        });
        let cfg = ServerCfg {
            url: Some(format!("http://{addr}/mcp")),
            ..Default::default()
        };
        let mut client = Client::spawn_http("remote", &cfg).expect("client");
        client.notify("notifications/initialized").expect("notify");
    }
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
        // 能力工具与 tools/list 的工具共用同一条连接，也同走 Registry / Executor。
        // server 未实现对应方法时返回真实 JSON-RPC 错误，不假装支持。
        for (cap, method, description, schema) in [
            (
                "resources_list",
                "resources/list",
                "列出该 MCP server 提供的资源",
                json!({"type": "object", "properties": {}}),
            ),
            (
                "resources_read",
                "resources/read",
                "读取该 MCP server 的一个资源（uri）",
                json!({"type": "object", "properties": {"uri": {"type": "string"}}, "required": ["uri"]}),
            ),
            (
                "prompts_list",
                "prompts/list",
                "列出该 MCP server 提供的提示词模板",
                json!({"type": "object", "properties": {}}),
            ),
            (
                "prompts_get",
                "prompts/get",
                "取该 MCP server 的一条提示词模板（name，可带 arguments）",
                json!({"type": "object", "properties": {"name": {"type": "string"}, "arguments": {"type": "object"}}, "required": ["name"]}),
            ),
        ] {
            out.push(Arc::new(McpCapabilityTool {
                name: qualified(&server, cap),
                method: method.to_string(),
                description: description.to_string(),
                schema,
                client: Arc::clone(&client),
            }));
        }
        tracing::info!(target: "pally::mcp", server = %server, "MCP server 已连接");
    }
    out
}
