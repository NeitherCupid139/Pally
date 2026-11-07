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
    /// 云端 Relay 基址（P1.1，可选）：本机 CLI 不可达时回退
    /// `https://…workers.dev/c/<agent_device_id>/…` 访问远端 agent。
    /// 来自 `ipc.json` 的 `relay` 字段（真部署后由用户/引导写入）。
    pub relay: Option<RelayEndpoint>,
}

/// 云端端点：Relay 基址 + agent 设备 id + 访问凭据。
#[derive(Debug, Clone)]
pub struct RelayEndpoint {
    pub base: String,
    pub agent_device_id: String,
    pub token: String,
}

impl Endpoint {
    /// 读 `~/.pally/ipc.json`。CLI 没在跑时给出可操作的错误提示。
    /// 可选 `relay` 字段：`{ base, agent_device_id, token }`——真云部署后
    /// 本机 CLI 不可达时回退云端（P1.1 壳切云端端点）。
    pub fn discover() -> Result<Self, String> {
        let path = match std::env::var_os("HOME") {
            Some(h) => PathBuf::from(h).join(".pally").join("ipc.json"),
            None => return Err("找不到 HOME 目录".into()),
        };
        let raw = std::fs::read_to_string(&path)
            .map_err(|_| format!("读取 {} 失败 —— 先启动 `pally serve`", path.display()))?;
        let v: serde_json::Value =
            serde_json::from_str(&raw).map_err(|e| format!("ipc.json 不合法：{e}"))?;
        let relay = v["relay"].as_object().and_then(|r| {
            Some(RelayEndpoint {
                base: r["base"].as_str()?.trim_end_matches('/').to_string(),
                agent_device_id: r["agent_device_id"].as_str()?.to_string(),
                token: r["token"].as_str()?.to_string(),
            })
        });
        Ok(Self {
            addr: v["addr"].as_str().ok_or("ipc.json 缺 addr")?.to_string(),
            token: v["token"].as_str().ok_or("ipc.json 缺 token")?.to_string(),
            relay,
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
    request_with_timeout(ep, method, path, body, native_only, Duration::from_secs(10))
}

/// 同 [`request`]，但读写超时可调——语音转写 / 流式收尾要等上游，10s 不够。
pub fn request_with_timeout(
    ep: &Endpoint,
    method: &str,
    path: &str,
    body: Option<&serde_json::Value>,
    native_only: bool,
    timeout: Duration,
) -> Result<serde_json::Value, String> {
    // 本机优先（loopback 直连）；连不上且有云端 Relay 配置 → 走 HTTPS 回退
    // （P1.1 壳切云端端点：远端 agent 经 TunnelDO 暴露同一契约）。
    // 探测用的连接不复扔：直接拿它发请求（每请求少一次 TCP 握手——轮询一拍
    // 最多 12 个端点，翻倍的开销全在这；COMPAT C-60）。
    let mut stream = match TcpStream::connect(&ep.addr) {
        Ok(s) => s,
        Err(local_err) => {
            if let Some(relay) = &ep.relay {
                return request_relay(relay, method, path, body, native_only);
            }
            return Err(format!("连不上 {}：{local_err}", ep.addr));
        }
    };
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

    stream
        .set_read_timeout(Some(timeout))
        .and_then(|()| stream.set_write_timeout(Some(timeout)))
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

/// 云端回退：HTTPS 经 Relay 的 `/c/<agent_id><path>`（TunnelDO 透传同一契约）。
/// ureq（阻塞，带 rustls）——壳的轮询节奏 2s，阻塞线程不进主线程。
fn request_relay(
    relay: &RelayEndpoint,
    method: &str,
    path: &str,
    body: Option<&serde_json::Value>,
    native_only: bool,
) -> Result<serde_json::Value, String> {
    // Relay 的路由是 `/c/<device_id>/…`（`apps/server/src/index.ts` 的数据面
    // 正则 `^/c/(dev_[0-9a-f]{32})(/.*)$`）——只拼 `base + path` 会落到控制面
    // 的 404。`x-pally-device` 头不参与路由。
    let url = relay_url(&relay.base, &relay.agent_device_id, path);
    let req = ureq::request(method, &url)
        .set("x-pally-token", &relay.token)
        .set("x-pally-device", &relay.agent_device_id);
    let req = if native_only {
        req.set("x-pally-native", "1")
    } else {
        req
    };
    let resp = match body {
        Some(b) => req
            .set("content-type", "application/json")
            .send_string(&b.to_string()),
        None => req.call(),
    }
    .map_err(|e| format!("Relay 请求失败：{e}"))?;
    let text = resp
        .into_string()
        .map_err(|e| format!("Relay 响应读取失败：{e}"))?;
    serde_json::from_str(&text).map_err(|e| format!("Relay 响应不是 JSON：{e}"))
}

/// 拼 Relay 数据面 URL：`{base}/c/{agent}{path}`。
///
/// 抽出来单独可测：路由前缀漏了会静默落到控制面 404（实测回归点）。
pub fn relay_url(base: &str, agent: &str, path: &str) -> String {
    let base = base.trim_end_matches('/');
    let suffix = if path.starts_with('/') {
        path.to_string()
    } else {
        format!("/{path}")
    };
    format!("{base}/c/{agent}{suffix}")
}

#[cfg(test)]
mod url_tests {
    use super::{relay_url, request, Endpoint, RelayEndpoint};

    /// 端到端：本机不可达且配置了 Relay 时，请求必须走到
    /// `/c/<agent>/<path>`（数据面路由），而不是控制面的裸路径。
    #[test]
    fn request_falls_back_to_relay_with_device_prefix() {
        use std::io::{BufRead, BufReader, Write};
        use std::net::TcpListener;
        use std::sync::mpsc;

        let listener = TcpListener::bind("127.0.0.1:0").expect("bind");
        let relay_addr = listener.local_addr().expect("addr").to_string();
        let (tx, rx) = mpsc::channel::<String>();
        std::thread::spawn(move || {
            let Ok((mut stream, _)) = listener.accept() else {
                return;
            };
            let mut reader = BufReader::new(stream.try_clone().expect("clone"));
            let mut line = String::new();
            let _ = reader.read_line(&mut line);
            let path = line.split_whitespace().nth(1).unwrap_or("/").to_string();
            let mut headers = String::new();
            while reader.read_line(&mut headers).is_ok_and(|n| n > 2) {}
            let _ = tx.send(format!("{path}\n{headers}"));
            let body = r#"{"status":"ok","data":{"contract_version":1},"schema_version":1}"#;
            let resp = format!(
                "HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}",
                body.len(),
                body
            );
            let _ = stream.write_all(resp.as_bytes());
            let _ = stream.flush();
        });

        let ep = Endpoint {
            // 端口 1 必然连不上：强制走回退。
            addr: "127.0.0.1:1".into(),
            token: "device-ticket".into(),
            relay: Some(RelayEndpoint {
                base: format!("http://{relay_addr}"),
                agent_device_id: "dev_0123456789abcdef0123456789abcdef".into(),
                token: "relay-token".into(),
            }),
        };

        let v = request(&ep, "GET", "/v1/health", None, true).expect("relay fallback");
        assert_eq!(v["status"], "ok");
        let seen = rx
            .recv_timeout(std::time::Duration::from_secs(5))
            .expect("server saw request");
        assert!(
            seen.starts_with("/c/dev_0123456789abcdef0123456789abcdef/v1/health"),
            "回退请求必须带数据面前缀：{seen}"
        );
        assert!(
            seen.contains("x-pally-device: dev_0123"),
            "应带 agent 头：{seen}"
        );
        assert!(
            seen.contains("x-pally-token: relay-token"),
            "应带 relay 凭据：{seen}"
        );
        assert!(
            seen.contains("x-pally-native: 1"),
            "native 头要透传：{seen}"
        );
    }

    #[test]
    fn relay_url_carries_the_device_prefix() {
        // 与 apps/server 的数据面路由一致：/c/<dev_id>/<path>
        assert_eq!(
            relay_url(
                "https://r.example",
                "dev_0123456789abcdef0123456789abcdef",
                "/v1/health"
            ),
            "https://r.example/c/dev_0123456789abcdef0123456789abcdef/v1/health"
        );
        // 尾斜杠与缺前导斜杠都要规范化。
        assert_eq!(
            relay_url("https://r.example/", "dev_x", "v1/task/list?brief=1"),
            "https://r.example/c/dev_x/v1/task/list?brief=1"
        );
    }
}
