//! 本地 IPC 客户端（桌面壳侧）—— 只连 `pally serve` 的 loopback 端口。
//!
//! 壳里零业务逻辑：这里只有「发请求、拿结果」；风险判定、参数哈希、
//! 状态转移全部在 `pally` CLI。发现机制：`~/.pally/ipc.json`
//! （`pally serve` 启动时写入，权限 0600）。
//!
//! 原生专用接口（`approval.*` / `secret.set` / `secret.clear`）必须带
//! `x-pally-native: 1`（P0.11：这些接口不对 TSX 模块开放）。

use std::io::{Read, Write};
use std::net::TcpStream;
use std::path::PathBuf;
use std::time::Duration;

/// 运行中的 `pally serve` 的连接信息。
#[derive(Debug, Clone)]
pub struct Endpoint {
    pub addr: String,
    pub token: String,
}

impl Endpoint {
    /// 读 `~/.pally/ipc.json`。CLI 没在跑时给出可操作的错误提示。
    pub fn discover() -> Result<Self, String> {
        let path = match std::env::var_os("HOME") {
            Some(h) => PathBuf::from(h).join(".pally").join("ipc.json"),
            None => return Err("找不到 HOME 目录".into()),
        };
        let raw = std::fs::read_to_string(&path)
            .map_err(|_| format!("读取 {} 失败 —— 先启动 `pally serve`", path.display()))?;
        let v: serde_json::Value =
            serde_json::from_str(&raw).map_err(|e| format!("ipc.json 不合法：{e}"))?;
        Ok(Self {
            addr: v["addr"]
                .as_str()
                .ok_or("ipc.json 缺 addr")?
                .to_string(),
            token: v["token"]
                .as_str()
                .ok_or("ipc.json 缺 token")?
                .to_string(),
        })
    }
}

/// 发一次 IPC 请求，返回响应 JSON（`ApiResponse` 信封原样交回）。
///
/// `native_only = true` 的调用带 `x-pally-native: 1`——只有宿主原生界面
/// （本壳）会这么发；TSX 模块既没有 loopback 网络能力，也不得携带该头。
pub fn request(
    ep: &Endpoint,
    method: &str,
    path: &str,
    body: Option<&serde_json::Value>,
    native_only: bool,
) -> Result<serde_json::Value, String> {
    let body = body.map(|b| b.to_string()).unwrap_or_default();
    let mut req = format!(
        "{method} {path} HTTP/1.1\r\nHost: {addr}\r\nContent-Type: application/json\r\nx-pally-token: {token}\r\nContent-Length: {}\r\nConnection: close\r\n",
        body.len(),
        addr = ep.addr,
        token = ep.token,
    );
    if native_only {
        req.push_str("x-pally-native: 1\r\n");
    }
    req.push_str("\r\n");
    req.push_str(&body);

    let mut stream = TcpStream::connect(&ep.addr).map_err(|e| format!("连不上 {}：{e}", ep.addr))?;
    stream
        .set_read_timeout(Some(Duration::from_secs(10)))
        .and_then(|()| stream.set_write_timeout(Some(Duration::from_secs(10))))
        .map_err(|e| e.to_string())?;
    stream
        .write_all(req.as_bytes())
        .map_err(|e| format!("请求写入失败：{e}"))?;

    let mut raw = Vec::new();
    stream
        .read_to_end(&mut raw)
        .map_err(|e| format!("响应读取失败：{e}"))?;
    let text = String::from_utf8_lossy(&raw);
    let payload = text
        .split_once("\r\n\r\n")
        .map(|(_, b)| b)
        .ok_or("响应缺少分隔符")?;

    let v: serde_json::Value = serde_json::from_str(payload.trim())
        .map_err(|e| format!("响应不是 JSON：{e}（前 200 字节：{:.200}）", payload.trim()))?;
    if v["status"] == "err" {
        return Err(v["error"]["message"]
            .as_str()
            .unwrap_or("未知错误（native_only？）")
            .to_string());
    }
    Ok(v)
}
