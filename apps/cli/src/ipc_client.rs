//! 本机 IPC 客户端（终端 → 正在运行的 `pally serve`）。
//!
//! 用途：终端命令需要触发**只在服务进程内**的能力（联邦投递、审批执行等）。
//! 走 `~/.pally/ipc.json`（发现文件，0600）+ loopback HTTP；与壳用的是
//! **同一份契约**，不新增第二套协议。
//!
//! 边界：只读发现文件 + 发请求；不做业务判定（判定全在服务端）。

use std::io::{Read, Write};
use std::net::TcpStream;
use std::path::PathBuf;
use std::time::Duration;

use serde_json::Value;

use crate::error::{Error, Result};

/// 本机服务发现信息。
pub struct Endpoint {
    pub addr: String,
    pub token: String,
}

/// 读发现文件（`$PALLY_DATA_DIR/ipc.json` 或 `~/.pally/ipc.json`）。
pub fn discover() -> Result<Endpoint> {
    let path = discovery_path();
    let raw = std::fs::read_to_string(&path).map_err(|e| {
        Error::config(format!(
            "读取 {} 失败（先跑 `pally serve`）：{e}",
            path.display()
        ))
    })?;
    let v: Value =
        serde_json::from_str(&raw).map_err(|e| Error::config(format!("发现文件不合法：{e}")))?;
    Ok(Endpoint {
        addr: v["addr"]
            .as_str()
            .ok_or_else(|| Error::config("发现文件缺 addr"))?
            .to_string(),
        token: v["token"]
            .as_str()
            .ok_or_else(|| Error::config("发现文件缺 token"))?
            .to_string(),
    })
}

fn discovery_path() -> PathBuf {
    if let Some(dir) = std::env::var_os("PALLY_DATA_DIR") {
        return PathBuf::from(dir).join("ipc.json");
    }
    let home = std::env::var_os("HOME")
        .map(PathBuf::from)
        .unwrap_or_else(|| PathBuf::from("."));
    home.join(".pally").join("ipc.json")
}

/// POST 一个 JSON 到本机 IPC（原生专用头：宿主/终端同纪律）。
pub fn post_native(ep: &Endpoint, path: &str, body: &Value) -> Result<Value> {
    post(ep, path, body, true)
}

/// POST 一个 JSON 到本机 IPC。
pub fn post(ep: &Endpoint, path: &str, body: &Value, native: bool) -> Result<Value> {
    let payload = body.to_string();
    let mut req = format!(
        "POST {path} HTTP/1.1\r\nHost: {host}\r\nContent-Type: application/json\r\nx-pally-token: {token}\r\nContent-Length: {len}\r\nConnection: close\r\n",
        host = ep.addr,
        token = ep.token,
        len = payload.len(),
    );
    if native {
        req.push_str("x-pally-native: 1\r\n");
    }
    req.push_str("\r\n");
    req.push_str(&payload);

    let mut stream = TcpStream::connect(&ep.addr)
        .map_err(|e| Error::config(format!("连不上 {}：{e}", ep.addr)))?;
    stream
        .set_read_timeout(Some(Duration::from_secs(30)))
        .and_then(|()| stream.set_write_timeout(Some(Duration::from_secs(30))))
        .map_err(|e| Error::config(e.to_string()))?;
    stream
        .write_all(req.as_bytes())
        .map_err(|e| Error::config(format!("请求写入失败：{e}")))?;

    let mut raw = Vec::new();
    stream
        .read_to_end(&mut raw)
        .map_err(|e| Error::config(format!("响应读取失败：{e}")))?;
    let text = String::from_utf8_lossy(&raw);
    let body = text
        .split_once("\r\n\r\n")
        .map(|(_, b)| b)
        .ok_or_else(|| Error::config("响应缺少分隔符"))?;
    let v: Value = serde_json::from_str(body.trim())
        .map_err(|e| Error::config(format!("响应不是 JSON：{e}")))?;
    if v["status"] == "err" {
        let msg = v["error"]["message"].as_str().unwrap_or("未知错误");
        return Err(Error::config(msg.to_string()));
    }
    Ok(v)
}
