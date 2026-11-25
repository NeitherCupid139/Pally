//! IMAP over TLS 的最小连接器（rustls + 系统证书）。
//!
//! 为什么自己写而不引 `native-tls`：`native-tls` 在 macOS 上走 Security
//! Framework、在 Linux 上走 OpenSSL（需要系统装 libssl-dev）；`rustls` +
//! `rustls-native-certs` 只读系统证书库，不引入 C 依赖，跨端一致。
//!
//! 这里只做 IMAP 需要的那点东西：连一个 TCP、完成握手、拿到可读写的流。

use std::io;
use std::sync::Arc;

use rustls::{ClientConfig, ClientConnection, RootCertStore, StreamOwned};

/// 带系统根证书的 TLS 流。
pub type TlsStream<S> = StreamOwned<ClientConnection, S>;

/// 用系统根证书建一个 rustls 客户端配置。
pub fn client_config() -> io::Result<ClientConfig> {
    let mut roots = RootCertStore::empty();
    let mut added = 0usize;
    for cert in rustls_native_certs::load_native_certs().certs {
        if roots.add(cert).is_ok() {
            added += 1;
        }
    }
    if added == 0 {
        return Err(io::Error::new(
            io::ErrorKind::NotFound,
            "系统证书库里没有可用的根证书",
        ));
    }
    Ok(ClientConfig::builder()
        .with_root_certificates(roots)
        .with_no_client_auth())
}

/// 连到 `host:port` 并完成 TLS 握手（握手错误在这里就报出来，不留到首次读）。
pub fn connect(host: &str, port: u16) -> io::Result<TlsStream<std::net::TcpStream>> {
    let config = Arc::new(client_config()?);
    let name = rustls_pki_types::ServerName::try_from(host)
        .map_err(|e| io::Error::new(io::ErrorKind::InvalidInput, format!("主机名无效：{e}")))?
        .to_owned();
    let mut conn = ClientConnection::new(config, name)
        .map_err(|e| io::Error::new(io::ErrorKind::InvalidInput, e.to_string()))?;
    let mut tcp = std::net::TcpStream::connect((host, port))?;
    let _ = tcp.set_nodelay(true);
    // rustls 的握手是惰性的：驱动一次 complete_io 让握手立刻发生，
    // 否则错误会推迟到第一封 IMAP 命令才暴露。
    while conn.is_handshaking() {
        conn.complete_io(&mut tcp)
            .map_err(|e| io::Error::new(io::ErrorKind::InvalidData, e.to_string()))?;
    }
    Ok(TlsStream::new(conn, tcp))
}

/// 在已有 TCP 连接上补做 TLS 握手（SMTP `STARTTLS` 用）。
pub fn wrap(host: &str, tcp: std::net::TcpStream) -> io::Result<TlsStream<std::net::TcpStream>> {
    let config = Arc::new(client_config()?);
    let name = rustls_pki_types::ServerName::try_from(host)
        .map_err(|e| io::Error::new(io::ErrorKind::InvalidInput, format!("主机名无效：{e}")))?
        .to_owned();
    let mut conn = ClientConnection::new(config, name)
        .map_err(|e| io::Error::new(io::ErrorKind::InvalidInput, e.to_string()))?;
    let mut tcp = tcp;
    while conn.is_handshaking() {
        conn.complete_io(&mut tcp)
            .map_err(|e| io::Error::new(io::ErrorKind::InvalidData, e.to_string()))?;
    }
    Ok(TlsStream::new(conn, tcp))
}
