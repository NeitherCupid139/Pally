//! NAT 映射行为探测（P3.3 直连/打洞实验的前置数据点）。
//!
//! 用 STUN Binding（RFC 5389，编解码走 `stun_codec`）从**同一个本地端口**向多台
//! 公网 STUN 服务器发请求，比较各自回报的 XOR-MAPPED-ADDRESS：
//! - 对不同目的地映射到**同一个**公网 `ip:port` → 端点无关映射（EIM，俗称
//!   「锥形」），两端互相打洞有戏；
//! - 对不同目的地映射到**不同**端口（或不同公网 IP）→ 地址 / 端口相关映射
//!   （ADM / APDM，俗称「对称型」），直连打洞基本只能靠端口预测，多半要走 Relay。
//!
//! **只测映射行为，不测过滤行为**：过滤行为要服务器配合 CHANGE-REQUEST
//! （RFC 5780），公共 STUN 服务器普遍不支持，这里不假装测了。
//! 结论只描述**当前出口**；P3.3 要的「打洞成功率」仍需两端在不同网络各跑一次、
//! 再做真实互连实验——本工具给的是那之前的分类，不是成功率。
//!
//! **代理 TUN 是最大的测量陷阱**（2026-11-02 实测踩到）：机器上开着代理软件的
//! TUN / fake-IP 模式时，默认路由经 `utun`、系统解析器返回 198.18.0.0/15 的假地址，
//! 于是测出来的是**代理隧道**的 NAT（典型表现：多个出口 IP、对称型、高延迟），
//! 不是物理网络的。本模块做两件事把这个坑摆到明处：出口落在 198.18.0.0/15 时在
//! 报告里打标；解析结果落在该段时按错误报出（直发会进黑洞）。要测物理网络用
//! `interface` 把 socket 绑到物理网卡（`IP_BOUND_IF` / `SO_BINDTODEVICE` 语义），
//! 并以真实 IP 指定服务器（系统解析器此时不可信）。

use std::net::{IpAddr, Ipv4Addr, SocketAddr};
use std::time::{Duration, Instant};

use bytecodec::{DecodeExt, EncodeExt};
use stun_codec::rfc5389::attributes::{MappedAddress, XorMappedAddress};
use stun_codec::rfc5389::{methods::BINDING, Attribute};
use stun_codec::{Message, MessageClass, MessageDecoder, MessageEncoder, TransactionId};
use tokio::net::{lookup_host, UdpSocket};

use crate::error::{Error, Result};

/// 默认探测的公网 STUN 服务器：境外三台 + 境内两台，不同目的地址足够比较映射行为；
/// 境内两台保证没有代理的国内物理网络也能拿到 ≥2 个应答（Google 在那种网络不可达）。
pub const DEFAULT_SERVERS: &[&str] = &[
    "stun.l.google.com:19302",
    "stun1.l.google.com:19302",
    "stun.cloudflare.com:3478",
    "stun.miwifi.com:3478",
    "stun.chat.bilibili.com:3478",
];

/// 单台服务器的探测结果。
#[derive(Debug, Clone, serde::Serialize)]
pub struct ServerResult {
    pub server: String,
    /// 解析到的目的地址（只取 IPv4：NAT 分类是 v4 的事，v6 没有这层）。
    pub resolved: Option<SocketAddr>,
    /// 服务器看到的公网映射地址。
    pub mapped: Option<SocketAddr>,
    pub rtt_ms: Option<f64>,
    pub error: Option<String>,
}

/// 映射行为判定。
#[derive(Debug, Clone, Copy, PartialEq, Eq, serde::Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Mapping {
    /// 本机出口地址即公网地址，没有 NAT。
    NoNat,
    /// 端点无关映射（EIM）：对不同目的地给同一个公网 ip:port。
    EndpointIndependent,
    /// 地址 / 端口相关映射（ADM / APDM）：对不同目的地给不同端口或不同公网 IP。
    AddressDependent,
    /// 应答的服务器不足两个不同目的地，无法比较。
    Inconclusive,
}

impl Mapping {
    pub fn label(self) -> &'static str {
        match self {
            Mapping::NoNat => "无 NAT（出口地址即公网地址）",
            Mapping::EndpointIndependent => "端点无关映射（EIM，锥形）",
            Mapping::AddressDependent => "地址 / 端口相关映射（ADM / APDM，对称型）",
            Mapping::Inconclusive => "无法判定（应答的目的地址不足两个）",
        }
    }

    /// 对 P3.3「直连可行性」的含义。
    pub fn implication(self) -> &'static str {
        match self {
            Mapping::NoNat => "直连无障碍；若对端也是 EIM 或无 NAT，不需要 Relay 转发数据",
            Mapping::EndpointIndependent => {
                "两端互相打洞有戏（对端也是 EIM 时成功率最高）；仍需真实互连实验给出成功率"
            }
            Mapping::AddressDependent => {
                "直连打洞基本只能靠端口预测，预期成功率低；这类网络应按「走 Relay」规划"
            }
            Mapping::Inconclusive => "换一组可达的 STUN 服务器重跑，或检查 UDP 出站是否被拦",
        }
    }
}

/// 一次探测的完整结果。
#[derive(Debug, Clone, serde::Serialize)]
pub struct NatReport {
    /// 绑定的网卡（`None` = 跟默认路由走）。
    pub interface: Option<String>,
    /// 本机出口地址（接口 IP + 探测用的本地端口）。
    pub local_addr: SocketAddr,
    /// 出口 IP 落在 198.18.0.0/15：几乎可以肯定在走代理 TUN，结果描述的是代理隧道。
    pub egress_looks_like_proxy_tun: bool,
    pub servers: Vec<ServerResult>,
    pub mapping: Mapping,
    /// 服务器看到的公网 IP（多台不一致时取第一台，并在 `mapping` 里体现）。
    pub public_ip: Option<IpAddr>,
    /// 公网映射端口是否与本地端口相同（端口保持；对端口预测有参考价值）。
    pub port_preserved: Option<bool>,
}

/// 198.18.0.0/15（RFC 2544 基准测试段）：现实里只会以代理软件 fake-IP / TUN 网关的
/// 身份出现在终端机器上。
pub fn is_benchmark_range(ip: IpAddr) -> bool {
    match ip {
        IpAddr::V4(v4) => {
            let [a, b, _, _] = v4.octets();
            a == 198 && (b == 18 || b == 19)
        }
        IpAddr::V6(_) => false,
    }
}

/// 向每台服务器发一次 Binding，汇总成映射行为报告。
///
/// 全部从同一个 UDP 端口发出——映射行为比较的前提就是「同一内网端点」。
/// `interface` 给了就把 socket 绑到该网卡（绕过 TUN 默认路由）。
pub async fn probe(
    servers: &[String],
    timeout: Duration,
    interface: Option<&str>,
) -> Result<NatReport> {
    if servers.is_empty() {
        return Err(Error::config("至少要给一台 STUN 服务器"));
    }
    let socket = bind_udp(interface)?;
    let local_port = socket
        .local_addr()
        .map_err(|e| Error::config(format!("读本地地址失败：{e}")))?
        .port();

    let mut results = Vec::with_capacity(servers.len());
    let mut egress_ip: Option<IpAddr> = None;
    for server in servers {
        let resolved = match resolve_v4(server).await {
            Ok(addr) if interface.is_some() && is_benchmark_range(addr.ip()) => {
                // 绑了物理网卡却解析到 fake-IP：这个地址只在 TUN 里有意义，从物理网卡
                // 直发进黑洞。不绑网卡时照常发——TUN 会接住，报告里以出口 IP 打标。
                results.push(ServerResult {
                    server: server.clone(),
                    resolved: Some(addr),
                    mapped: None,
                    rtt_ms: None,
                    error: Some(format!(
                        "解析到 {}（198.18.0.0/15 代理 fake-IP 段）：系统解析器被代理接管，\
                         改用真实 IP 指定（如 `dig @223.5.5.5 <host>` 取得后 --server <ip>:<port>）",
                        addr.ip()
                    )),
                });
                continue;
            }
            Ok(addr) => addr,
            Err(e) => {
                results.push(ServerResult {
                    server: server.clone(),
                    resolved: None,
                    mapped: None,
                    rtt_ms: None,
                    error: Some(e.to_string()),
                });
                continue;
            }
        };
        if egress_ip.is_none() {
            egress_ip = egress_ip_for(resolved, interface);
        }
        let (mapped, rtt_ms, error) = match binding(&socket, resolved, timeout).await {
            Ok((addr, rtt)) => (Some(addr), Some(rtt), None),
            Err(e) => (None, None, Some(e.to_string())),
        };
        results.push(ServerResult {
            server: server.clone(),
            resolved: Some(resolved),
            mapped,
            rtt_ms,
            error,
        });
    }

    let local_ip = egress_ip.unwrap_or(IpAddr::V4(Ipv4Addr::UNSPECIFIED));
    let local_addr = SocketAddr::new(local_ip, local_port);
    let mapping = classify(&results, local_ip);
    let first_mapped = results.iter().find_map(|r| r.mapped);
    Ok(NatReport {
        interface: interface.map(str::to_string),
        local_addr,
        egress_looks_like_proxy_tun: is_benchmark_range(local_ip),
        public_ip: first_mapped.map(|m| m.ip()),
        port_preserved: first_mapped.map(|m| m.port() == local_port),
        mapping,
        servers: results,
    })
}

/// 判定规则（确定性，便于复算）：
/// - 公网 IP 与出口 IP 相同 → `NoNat`；
/// - 应答且目的地址**不同**的服务器不足两台 → `Inconclusive`；
/// - 这些应答的映射地址（ip:port）两两相同 → `EndpointIndependent`，否则 `AddressDependent`。
pub fn classify(results: &[ServerResult], local_ip: IpAddr) -> Mapping {
    let mut answered: Vec<(SocketAddr, SocketAddr)> = results
        .iter()
        .filter_map(|r| Some((r.resolved?, r.mapped?)))
        .collect();
    if answered.iter().any(|(_, m)| m.ip() == local_ip) && !local_ip.is_unspecified() {
        return Mapping::NoNat;
    }
    // 同一目的地址只算一次：对同一个地方发两次量不出映射行为。
    answered.sort_by_key(|(dst, _)| dst.ip());
    answered.dedup_by_key(|(dst, _)| dst.ip());
    if answered.len() < 2 {
        return Mapping::Inconclusive;
    }
    let first = answered[0].1;
    if answered.iter().all(|(_, m)| *m == first) {
        Mapping::EndpointIndependent
    } else {
        Mapping::AddressDependent
    }
}

/// 建一个非阻塞 UDP socket；`interface` 给了就先绑网卡再绑地址。
///
/// 绑网卡走 `socket2::bind_device_by_index_v4`（macOS/iOS 的 `IP_BOUND_IF`、
/// Linux 的 `IP_UNICAST_IF`）：路由查找按该网卡的 scoped 路由表走，TUN 的默认路由
/// 管不到它——这正是绕开代理隧道测物理网络的办法。
fn bind_udp(interface: Option<&str>) -> Result<UdpSocket> {
    use socket2::{Domain, Protocol, Socket, Type};
    let raw = Socket::new(Domain::IPV4, Type::DGRAM, Some(Protocol::UDP))
        .map_err(|e| Error::config(format!("建 UDP socket 失败：{e}")))?;
    raw.set_nonblocking(true)
        .map_err(|e| Error::config(format!("设非阻塞失败：{e}")))?;
    if let Some(name) = interface {
        bind_interface(&raw, name)?;
    }
    let any: SocketAddr = (Ipv4Addr::UNSPECIFIED, 0).into();
    raw.bind(&any.into())
        .map_err(|e| Error::config(format!("绑定 UDP 端口失败：{e}")))?;
    UdpSocket::from_std(raw.into()).map_err(|e| Error::config(format!("注册到 tokio 失败：{e}")))
}

#[cfg(any(
    target_os = "macos",
    target_os = "ios",
    target_os = "linux",
    target_os = "android"
))]
fn bind_interface(raw: &socket2::Socket, name: &str) -> Result<()> {
    let cname = std::ffi::CString::new(name)
        .map_err(|_| Error::config(format!("网卡名含非法字符：{name:?}")))?;
    // SAFETY：传入的是有效的 NUL 结尾 C 字符串；返回 0 表示没有这个网卡。
    let index = unsafe { libc::if_nametoindex(cname.as_ptr()) };
    let index = std::num::NonZeroU32::new(index)
        .ok_or_else(|| Error::config(format!("没有名为 {name} 的网卡（ifconfig 看一眼）")))?;
    raw.bind_device_by_index_v4(Some(index))
        .map_err(|e| Error::config(format!("绑定网卡 {name} 失败：{e}")))
}

#[cfg(not(any(
    target_os = "macos",
    target_os = "ios",
    target_os = "linux",
    target_os = "android"
)))]
fn bind_interface(_raw: &socket2::Socket, name: &str) -> Result<()> {
    Err(Error::config(format!(
        "本平台不支持按网卡绑定（--interface {name}）"
    )))
}

/// 解析主机名，只取 IPv4。
async fn resolve_v4(server: &str) -> Result<SocketAddr> {
    let mut addrs = lookup_host(server)
        .await
        .map_err(|e| Error::config(format!("解析 {server} 失败：{e}")))?;
    addrs
        .find(|a| a.is_ipv4())
        .ok_or_else(|| Error::config(format!("{server} 没有 IPv4 地址")))
}

/// 借一个临时 UDP socket `connect` 到目的地，读回系统选的出口接口 IP。
/// 不发包；失败就不填（报告里出口显示 0.0.0.0，判定时视为未知）。
/// 绑了网卡时临时 socket 同样绑，否则读到的是 TUN 的地址。
fn egress_ip_for(dst: SocketAddr, interface: Option<&str>) -> Option<IpAddr> {
    use socket2::{Domain, Protocol, Socket, Type};
    let s = Socket::new(Domain::IPV4, Type::DGRAM, Some(Protocol::UDP)).ok()?;
    if let Some(name) = interface {
        bind_interface(&s, name).ok()?;
    }
    s.connect(&dst.into()).ok()?;
    s.local_addr().ok()?.as_socket().map(|a| a.ip())
}

/// 发一次 Binding 请求，等到**事务 id 匹配**的应答为止（其它包丢弃）。
async fn binding(
    socket: &UdpSocket,
    dst: SocketAddr,
    timeout: Duration,
) -> Result<(SocketAddr, f64)> {
    let mut tid = [0u8; 12];
    tid.copy_from_slice(&uuid::Uuid::new_v4().as_bytes()[..12]);
    let request =
        Message::<Attribute>::new(MessageClass::Request, BINDING, TransactionId::new(tid));
    let bytes = MessageEncoder::new()
        .encode_into_bytes(request)
        .map_err(|e| Error::config(format!("编码 STUN 请求失败：{e}")))?;

    let t0 = Instant::now();
    socket
        .send_to(&bytes, dst)
        .await
        .map_err(|e| Error::config(format!("发往 {dst} 失败：{e}")))?;

    let mut buf = [0u8; 1500];
    let deadline = t0 + timeout;
    loop {
        let remaining = deadline.saturating_duration_since(Instant::now());
        if remaining.is_zero() {
            return Err(Error::config(format!("{dst} 在 {timeout:?} 内无应答")));
        }
        let (n, from) = tokio::time::timeout(remaining, socket.recv_from(&mut buf))
            .await
            .map_err(|_| Error::config(format!("{dst} 在 {timeout:?} 内无应答")))?
            .map_err(|e| Error::config(format!("收包失败：{e}")))?;
        if from != dst {
            continue;
        }
        let mut decoder = MessageDecoder::<Attribute>::new();
        let decoded = match decoder.decode_from_bytes(&buf[..n]) {
            Ok(Ok(m)) => m,
            _ => continue, // 不是合法 STUN 包：丢弃，继续等
        };
        if decoded.transaction_id() != TransactionId::new(tid) {
            continue;
        }
        let mapped = decoded
            .get_attribute::<XorMappedAddress>()
            .map(|a| a.address())
            .or_else(|| {
                decoded
                    .get_attribute::<MappedAddress>()
                    .map(|a| a.address())
            })
            .ok_or_else(|| Error::config(format!("{dst} 的应答不含映射地址")))?;
        return Ok((mapped, t0.elapsed().as_secs_f64() * 1000.0));
    }
}
