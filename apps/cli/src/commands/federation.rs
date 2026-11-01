//! `pally fed` —— Federation 身份、对端与信封（P2.1/P2.2/P2.3）。
//!
//! 本命令只做**本地可验证**的部分：身份（可轮换）、对端公钥（可撤销）、
//! 信封签名/验签/防重放/白名单校验、收件箱。**传输不在本命令内**：
//! 出站共享必须由 P2.4 的预览卡 + 一次性许可流程发起（`ADR-0005`），
//! 本命令的 `send` 只把签好的信封写到文件（dry-run），便于终端核对与
//! 将来接入 Relay。

use clap::Subcommand;

use pally::config::Config;
use pally::error::{Error, Result};
use pally::federation;
use pally::runtime::Runtime;
use pally::util::fmt_time;

#[derive(Subcommand)]
pub enum FedCmd {
    /// 显示本机身份（device_id / key_id / 公钥）
    Identity,
    /// 轮换身份密钥（旧 key_id 退役，其签名不再被接受）
    Rotate,
    /// 对端公钥管理
    Peer {
        #[command(subcommand)]
        cmd: PeerCmd,
    },
    /// 签一个信封到文件（dry-run；不做任何出站传输）
    Send {
        /// 收件方 device_id
        #[arg(long)]
        to: String,
        /// 白名单字段，形如 `--field title=电影票`（可重复）
        #[arg(long = "field")]
        fields: Vec<String>,
        /// 有效期（秒，上限 24h）
        #[arg(long, default_value_t = 600)]
        ttl: i64,
        /// 输出文件（默认 `<data_dir>/fed-outbox/<message_id>.json`）
        #[arg(long)]
        out: Option<String>,
    },
    /// 收一个信封（验签 + 时效 + 白名单 + 防重放 → 落收件箱）
    Receive {
        #[arg(long)]
        r#in: String,
    },
    /// 收件箱
    Inbox {
        #[arg(long, default_value_t = 20)]
        limit: usize,
    },
}

#[derive(Subcommand)]
pub enum PeerCmd {
    /// 登记/更新对端公钥（base64）
    Add {
        device_id: String,
        public_key_b64: String,
    },
    /// 撤销对端（旧密钥立即不可验签）
    Revoke {
        device_id: String,
    },
    List,
}

pub fn run(cfg: Config, cmd: FedCmd) -> Result<()> {
    let data_dir = cfg.data_dir.clone();
    let rt = Runtime::open(cfg)?;
    let now = pally::util::now_ms();
    let device_id = local_device_id(&data_dir);
    let mut identity = federation::Identity::load_or_create(&data_dir, &device_id, now)?;

    match cmd {
        FedCmd::Identity => {
            println!("device_id : {}", identity.device_id);
            println!("key_id    : {}", identity.key_id);
            println!("public    : {}", identity.public_b64()?);
            println!("created   : {}", fmt_time(identity.created_at));
            if !identity.retired_key_ids.is_empty() {
                println!("退役 key  : {}", identity.retired_key_ids.join(", "));
            }
            Ok(())
        }
        FedCmd::Rotate => {
            let old = identity.rotate(now)?;
            save_identity(&data_dir, &identity)?;
            println!(
                "已轮换：新 key_id {}（旧 {} 退役，其签名不再被接受）",
                identity.key_id, old
            );
            Ok(())
        }
        FedCmd::Peer { cmd } => match cmd {
            PeerCmd::Add {
                device_id,
                public_key_b64,
            } => {
                rt.store
                    .upsert_federation_peer(&device_id, &public_key_b64, now)?;
                println!("已登记对端 {device_id}");
                Ok(())
            }
            PeerCmd::Revoke { device_id } => {
                let ok = rt.store.revoke_federation_peer(&device_id, now)?;
                if ok {
                    println!("已撤销 {device_id}（旧密钥立即不可验签）");
                } else {
                    println!("{device_id} 不存在或已撤销");
                }
                Ok(())
            }
            PeerCmd::List => {
                let peers = rt.store.list_federation_peers()?;
                if peers.is_empty() {
                    println!("（没有登记的对端）");
                }
                for (id, _key, revoked) in peers {
                    println!(
                        "{:<28} {:<10} {}",
                        id,
                        if revoked.is_some() {
                            "revoked"
                        } else {
                            "active"
                        },
                        revoked.map(fmt_time).unwrap_or_default()
                    );
                }
                Ok(())
            }
        },
        FedCmd::Send {
            to,
            fields,
            ttl,
            out,
        } => {
            let mut map = serde_json::Map::new();
            for pair in &fields {
                let (k, v) = pair
                    .split_once('=')
                    .ok_or_else(|| Error::config(format!("字段格式应为 k=v：{pair}")))?;
                map.insert(k.to_string(), serde_json::Value::String(v.to_string()));
            }
            federation::validate_fields(&map)?;
            let message_id = format!("fed_{}", uuid::Uuid::now_v7().simple());
            let env =
                federation::Envelope::sign_new(&identity, &to, map, now, ttl, message_id.clone())?;
            let path = match out {
                Some(p) => std::path::PathBuf::from(p),
                None => {
                    let dir = data_dir.join("fed-outbox");
                    std::fs::create_dir_all(&dir)?;
                    dir.join(format!("{message_id}.json"))
                }
            };
            std::fs::write(&path, serde_json::to_vec_pretty(&env)?)?;
            println!("已签名信封（未发送，仅落盘）→ {}", path.display());
            println!(
                "收件人 {}，过期 {}",
                env.recipient,
                fmt_time(env.expires_at)
            );
            Ok(())
        }
        FedCmd::Receive { r#in } => {
            let raw = std::fs::read_to_string(&r#in)
                .map_err(|e| Error::config(format!("读取 {in} 失败：{e}")))?;
            let env: federation::Envelope = serde_json::from_str(&raw)
                .map_err(|e| Error::config(format!("信封格式非法：{e}")))?;
            let got = federation::receive(&rt.store, &identity.device_id, &env, now)?;
            println!("已接收 {} ← {}", got.message_id, got.sender);
            for (k, v) in &got.fields {
                println!("  {k}: {v}");
            }
            Ok(())
        }
        FedCmd::Inbox { limit } => {
            let items = rt.store.list_federation_inbox(limit)?;
            if items.is_empty() {
                println!("（收件箱为空）");
                return Ok(());
            }
            for it in items {
                println!(
                    "{:<40} {:<24} {}",
                    it.message_id,
                    it.sender,
                    fmt_time(it.received_at)
                );
            }
            Ok(())
        }
    }
}

/// 本机 Federation device_id：优先复用出站 agent 身份（同一个「本机」概念），
/// 否则新生成一个并写入 `federation.json`。
fn local_device_id(data_dir: &std::path::Path) -> String {
    let agent = data_dir.join("relay_agent.json");
    if let Ok(raw) = std::fs::read_to_string(&agent) {
        if let Ok(v) = serde_json::from_str::<serde_json::Value>(&raw) {
            if let Some(id) = v["device_id"].as_str() {
                return id.to_string();
            }
        }
    }
    format!("dev_{}", uuid::Uuid::now_v7().simple())
}

fn save_identity(data_dir: &std::path::Path, id: &federation::Identity) -> Result<()> {
    let path = data_dir.join("federation.json");
    std::fs::write(&path, serde_json::to_vec_pretty(id)?)?;
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let _ = std::fs::set_permissions(&path, std::fs::Permissions::from_mode(0o600));
    }
    Ok(())
}
