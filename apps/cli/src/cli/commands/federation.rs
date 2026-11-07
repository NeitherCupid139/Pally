//! `pally fed` —— Federation 身份、对端与信封（P2.1/P2.2/P2.3）。
//!
//! 本命令只做**本地可验证**的部分：身份（可轮换）、对端公钥（可撤销）、
//! 信封签名/验签/防重放/白名单校验、收件箱。**传输不在本命令内**：
//! 出站共享必须由 P2.4 的预览卡 + 一次性许可流程发起（`ADR-0005`），
//! 本命令的 `send` 只把签好的信封写到文件（dry-run），便于终端核对与
//! 将来接入 Relay。

use base64::Engine as _;
use clap::Subcommand;

use crate::config::Config;
use crate::error::{Error, Result};
use crate::federation;
use crate::runtime::Runtime;
use crate::util::fmt_time;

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
    /// 一次性短时许可（P2.4：预览卡 + 用户确认后的产物）
    Permit {
        #[command(subcommand)]
        cmd: PermitCmd,
    },
    /// 持续共享规则（P2.5：范围有限 ∩ 可撤销 ∩ 有期限）
    Rule {
        #[command(subcommand)]
        cmd: RuleCmd,
    },
    /// 签一个信封到文件（dry-run；不做任何出站传输）
    Send {
        /// 收件方 device_id
        #[arg(long)]
        to: String,
        /// 用这张一次性许可授权本次发送（用后即废）
        #[arg(long)]
        permit: Option<String>,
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
    /// 编排视图：多接收方 × 想共享字段的授权矩阵（P3.1）
    Orchestrate {
        /// 想共享的字段（白名单内，可重复）
        #[arg(long = "field")]
        fields: Vec<String>,
        /// 接收方 device_id（可重复）
        #[arg(long = "to")]
        peers: Vec<String>,
    },
    /// 收件箱
    Inbox {
        #[arg(long, default_value_t = 20)]
        limit: usize,
    },
    /// 处理对方回传的投递回执（验签后记录投递确认）
    Receipt {
        #[arg(long)]
        r#in: String,
    },
    /// 出站清单：已发送的信封与投递状态（出站目录）
    Outbox {
        #[arg(long, default_value_t = 20)]
        limit: usize,
    },
    /// **批量共享**：一次发给多个接收方（逐接收方判定授权，只发被授权的字段）
    SendMany {
        /// 接收方 device_id（可重复）
        #[arg(long = "to")]
        peers: Vec<String>,
        /// 字段，形如 `--field title=电影票`（可重复）
        #[arg(long = "field")]
        fields: Vec<String>,
        /// 用这张一次性许可授权（可重复，按接收方各自消费）
        #[arg(long)]
        permit: Option<String>,
        /// 有效期（秒，上限 24h）
        #[arg(long, default_value_t = 600)]
        ttl: i64,
        /// 只签不投（默认落盘到 fed-outbox）
        #[arg(long)]
        dry_run: bool,
    },
    /// ACK 聚合：一条消息在多个接收方上的投递确认状态
    Acks {
        /// message_id
        #[arg(long)]
        message_id: String,
        /// 接收方 device_id（可重复）
        #[arg(long = "to")]
        peers: Vec<String>,
    },
    /// **传输**：把信封投给对端 agent（经 Relay 隧道；成功即送达）
    Transmit {
        /// 信封文件（`fed send` 产出的 JSON）
        #[arg(long)]
        r#in: String,
        /// 目标对端 device_id
        #[arg(long)]
        to: String,
    },
}

#[derive(Subcommand)]
pub enum PermitCmd {
    /// 签发一张一次性许可（限定对端与字段，默认 10 分钟）
    Issue {
        #[arg(long)]
        to: String,
        #[arg(long = "field")]
        fields: Vec<String>,
        #[arg(long, default_value_t = 600)]
        ttl: i64,
    },
    /// 列出可用许可
    List,
}

#[derive(Subcommand)]
pub enum RuleCmd {
    /// 新建持续规则（必须带期限；字段即 scope）
    Add {
        #[arg(long)]
        to: String,
        #[arg(long = "field")]
        fields: Vec<String>,
        /// 有效期（秒，上限 24h×7 = 7 天）
        #[arg(long)]
        ttl: i64,
    },
    /// 撤销规则（即时生效）
    Revoke {
        id: String,
    },
    List,
}

#[derive(Subcommand)]
pub enum PeerCmd {
    /// 登记/更新对端公钥（Ed25519 base64；`--enc-key` 为 X25519 公钥）
    Add {
        device_id: String,
        public_key_b64: String,
        /// 对端 X25519 加密公钥（base64）——登记后出站默认端到端加密
        #[arg(long)]
        enc_key: Option<String>,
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
    let now = crate::util::now_ms();
    let device_id = local_device_id(&data_dir);
    let mut identity = federation::Identity::load_or_create(&data_dir, &device_id, now)?;

    match cmd {
        FedCmd::Identity => {
            println!("device_id : {}", identity.device_id);
            println!("key_id    : {}", identity.key_id);
            // 值单独成 token（便于脚本取用）：算法说明放在行尾注释行。
            println!("public    : {}", identity.public_b64()?);
            println!("enc_pub   : {}", identity.enc_public_b64()?);
            println!("# public = Ed25519 签名公钥；enc_pub = X25519 加密公钥（base64）");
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
        FedCmd::Orchestrate { fields, peers } => {
            for f in &fields {
                if !federation::FIELD_WHITELIST.contains(&f.as_str()) {
                    return Err(Error::config(format!("字段不在白名单：{f}")));
                }
            }
            let view = federation::orchestrate(&rt.store, &peers, &fields, now)?;
            if view.is_empty() {
                println!("（没有接收方）");
                return Ok(());
            }
            for v in view {
                println!("对端 {}", v.peer);
                for (id, scope) in &v.rules {
                    println!("  规则 {}：{}", id, scope.join(", "));
                }
                for (id, scope) in &v.permits {
                    println!("  许可 {}：{}", id, scope.join(", "));
                }
                if v.authorized_fields.is_empty() {
                    println!("  → 无授权字段");
                } else {
                    println!("  → 可出站：{}", v.authorized_fields.join(", "));
                }
                if !v.unauthorized_fields.is_empty() {
                    println!(
                        "  → 未授权：{}（补许可或扩规则）",
                        v.unauthorized_fields.join(", ")
                    );
                }
            }
            Ok(())
        }
        FedCmd::Peer { cmd } => match cmd {
            PeerCmd::Add {
                device_id,
                public_key_b64,
                enc_key,
            } => {
                // 早校验：device_id 形态 + 签名公钥（否则能存进去、永远匹配不上，
                // 首次收信才报「未知或已撤销的对端」）。
                crate::federation::validate_device_id(&device_id)?;
                crate::federation::validate_public_b64(&public_key_b64)?;
                if let Some(k) = &enc_key {
                    // 早校验：畸形公钥现在拒绝，而不是等到首次发送。
                    base64::engine::general_purpose::STANDARD
                        .decode(k)
                        .ok()
                        .filter(|b| b.len() == 32)
                        .ok_or_else(|| {
                            Error::config("--enc-key 必须是 32 字节 base64 的 X25519 公钥")
                        })?;
                }
                rt.store.upsert_federation_peer(
                    &device_id,
                    &public_key_b64,
                    enc_key.as_deref(),
                    now,
                )?;
                println!(
                    "已登记对端 {device_id}{}",
                    if enc_key.is_some() {
                        "（含加密公钥：出站默认端到端加密）"
                    } else {
                        ""
                    }
                );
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
                for p in &peers {
                    let (id, _key, revoked) = (&p.device_id, &p.public_key_b64, p.revoked_at);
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
        FedCmd::Permit { cmd } => match cmd {
            PermitCmd::Issue { to, fields, ttl } => {
                if fields.is_empty() {
                    return Err(Error::config("至少要有一个 --field"));
                }
                for f in &fields {
                    if !federation::FIELD_WHITELIST.contains(&f.as_str()) {
                        return Err(Error::config(format!("字段不在白名单：{f}")));
                    }
                }
                let id = format!("permit_{}", uuid::Uuid::now_v7().simple());
                let expires = now + ttl.clamp(1, 3600) * 1000;
                rt.store.insert_federation_permit(
                    &id,
                    &to,
                    &serde_json::to_string(&fields)?,
                    now,
                    expires,
                )?;
                println!("已签发一次性许可 {id}");
                println!("对端 {to}，字段 {fields:?}，过期 {}", fmt_time(expires));
                println!("（用后即废：本次授权只对一次发送有效）");
                Ok(())
            }
            PermitCmd::List => {
                let items = rt.store.list_federation_permits(now)?;
                if items.is_empty() {
                    println!("（没有可用的一次性许可）");
                    return Ok(());
                }
                for (id, peer, exp) in items {
                    println!("{:<44} {:<28} {}", id, peer, fmt_time(exp));
                }
                Ok(())
            }
        },
        FedCmd::Rule { cmd } => match cmd {
            RuleCmd::Add { to, fields, ttl } => {
                if fields.is_empty() {
                    return Err(Error::config("至少要有一个 --field"));
                }
                for f in &fields {
                    if !federation::FIELD_WHITELIST.contains(&f.as_str()) {
                        return Err(Error::config(format!("字段不在白名单：{f}")));
                    }
                }
                let expires = now + ttl.clamp(1, 7 * 24 * 3600) * 1000;
                let id = format!("rule_{}", uuid::Uuid::now_v7().simple());
                rt.store.insert_federation_rule(
                    &id,
                    &to,
                    &serde_json::to_string(&fields)?,
                    "recurring",
                    now,
                    expires,
                )?;
                println!(
                    "已建立持续规则 {id}（对端 {to}，字段 {fields:?}，到期 {}）",
                    fmt_time(expires)
                );
                println!("可随时 `pally fed rule revoke {id}` 立即撤销");
                Ok(())
            }
            RuleCmd::Revoke { id } => {
                let ok = rt.store.revoke_federation_rule(&id, now)?;
                println!(
                    "{}",
                    if ok {
                        format!("已撤销 {id}（即时生效）")
                    } else {
                        format!("{id} 不存在或已撤销")
                    }
                );
                Ok(())
            }
            RuleCmd::List => {
                let rules = rt.store.list_federation_rules()?;
                if rules.is_empty() {
                    println!("（没有持续规则）");
                }
                for r in rules {
                    println!(
                        "{:<44} {:<28} {:<10} 到期 {} {}",
                        r.id,
                        r.peer,
                        r.mode,
                        fmt_time(r.expires_at),
                        if r.revoked_at.is_some() {
                            "【已撤销】"
                        } else {
                            ""
                        }
                    );
                }
                Ok(())
            }
        },
        FedCmd::Send {
            to,
            permit,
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
            // 默认不分享（ADR-0005）：逐字段取得授权——一次性许可（用后即废）
            // 或覆盖该字段的持续规则；两者都没有就拒绝。
            let mut authorization = String::from("permit");
            for field in map.keys() {
                match &permit {
                    Some(id) => {
                        federation::authorize_with_permit(&rt.store, &to, field, id, now)?;
                    }
                    None => {
                        let auth = federation::authorize_share(&rt.store, &to, field, now)?;
                        authorization = match auth {
                            federation::ShareAuthorization::Recurring { rule_id } => rule_id,
                            federation::ShareAuthorization::OneTime { .. } => "permit".into(),
                        };
                    }
                }
            }
            let field_count = map.len();
            let message_id = format!("fed_{}", uuid::Uuid::now_v7().simple());
            let peer_enc = rt.store.federation_peer_enc_key(&to)?;
            let env = match &peer_enc {
                // 有对端加密公钥 → **默认端到端加密**（P2.2）。
                Some(enc_pub) => federation::Envelope::sign_new_encrypted(
                    &identity,
                    &to,
                    enc_pub,
                    map.clone(),
                    now,
                    ttl,
                    message_id.clone(),
                )?,
                None => federation::Envelope::sign_new(
                    &identity,
                    &to,
                    map.clone(),
                    now,
                    ttl,
                    message_id.clone(),
                )?,
            };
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
            println!(
                "授权来源：{authorization}{}",
                if env.is_encrypted() {
                    "，载荷：端到端加密（X25519+AES-256-GCM）"
                } else {
                    "，载荷：明文（对端未登记加密公钥）"
                }
            );
            // P2.6 原料：出站共享记审计便签（**不含字段值**）。
            let _ = rt.store.append_system_note(&format!(
                "federation: 出站共享 {} → {}（{} 字段，授权 {}）",
                message_id, to, field_count, authorization
            ));
            Ok(())
        }
        FedCmd::Receive { r#in } => {
            let raw = std::fs::read_to_string(&r#in)
                .map_err(|e| Error::config(format!("读取 {in} 失败：{e}")))?;
            let env: federation::Envelope = serde_json::from_str(&raw)
                .map_err(|e| Error::config(format!("信封格式非法：{e}")))?;
            let got = federation::receive(&rt.store, &mut identity, &env, now)?;
            println!("已接收 {} ← {}", got.message_id, got.sender);
            for (k, v) in &got.fields {
                println!("  {k}: {v}");
            }
            // P2.4 双边回执：自动签一张回执（只声明「收到」，不回传字段）。
            let receipt =
                federation::Receipt::for_message(&identity, &got.message_id, &got.sender, now)?;
            let dir = data_dir.join("fed-outbox");
            std::fs::create_dir_all(&dir)?;
            let path = dir.join(format!("receipt-{}.json", got.message_id));
            std::fs::write(&path, serde_json::to_vec_pretty(&receipt)?)?;
            println!("回执已生成（请回传发送方）→ {}", path.display());
            Ok(())
        }
        FedCmd::Receipt { r#in } => {
            let raw = std::fs::read_to_string(&r#in)
                .map_err(|e| Error::config(format!("读取 {in} 失败：{e}")))?;
            let receipt: federation::Receipt = serde_json::from_str(&raw)
                .map_err(|e| Error::config(format!("回执格式非法：{e}")))?;
            // 校验：签发者必须是本机发送过的对端，且签名有效。
            let Some(peer_key) = rt.store.federation_peer_key(&receipt.from)? else {
                return Err(Error::config(format!(
                    "未知或已撤销的对端：{}",
                    receipt.from
                )));
            };
            receipt.verify(&receipt.from, &peer_key)?;
            if receipt.to != identity.device_id {
                return Err(Error::config("回执收件人不是本机"));
            }
            let fresh = rt.store.insert_federation_receipt(
                &receipt.message_id,
                &receipt.from,
                receipt.received_at,
                now,
            )?;
            println!(
                "{}：{} ← {} 已在 {} 确认收到",
                if fresh {
                    "已记录投递回执"
                } else {
                    "重复回执（已记录）"
                },
                receipt.message_id,
                receipt.from,
                fmt_time(receipt.received_at)
            );
            let _ = rt.store.append_system_note(&format!(
                "federation: 投递确认 {}（对端 {}）",
                receipt.message_id, receipt.from
            ));
            Ok(())
        }
        FedCmd::SendMany {
            peers,
            fields,
            permit,
            ttl,
            dry_run,
        } => {
            if fields.is_empty() {
                return Err(Error::config("至少要有一个 --field"));
            }
            let mut map = serde_json::Map::new();
            for pair in &fields {
                let (k, v) = pair
                    .split_once('=')
                    .ok_or_else(|| Error::config(format!("字段格式应为 k=v：{pair}")))?;
                map.insert(k.to_string(), serde_json::Value::String(v.to_string()));
            }
            federation::validate_fields(&map)?;
            let results = federation::share_to_many(
                &rt.store,
                &identity,
                &peers,
                &map,
                now,
                ttl,
                permit.as_deref(),
            )?;
            let out_dir = data_dir.join("fed-outbox");
            std::fs::create_dir_all(&out_dir)?;
            for r in &results {
                let sent = if r.sent_fields.is_empty() {
                    "（无授权字段，未发送）".to_string()
                } else {
                    r.sent_fields.join(", ")
                };
                println!("→ {}：已发 [{}]", r.peer, sent);
                for (f, why) in &r.skipped_fields {
                    println!("   跳过 {f}：{why}");
                }
                if let Some(env) = &r.envelope {
                    let path = out_dir.join(format!("{}.json", env.message_id));
                    std::fs::write(&path, serde_json::to_vec_pretty(env)?)?;
                    println!("   信封 → {}", path.display());
                    if !dry_run {
                        // 立即尝试投递（经 Relay 隧道；无 Relay 时留在待发队列）。
                        let ep = crate::ipc_client::discover()
                            .map_err(|e| Error::config(format!("找不到本机 CLI：{e}")))?;
                        let body = serde_json::json!({
                            "schema_version": 2,
                            "peer": r.peer,
                            "envelope": serde_json::to_string(env)?,
                        });
                        match crate::ipc_client::post_native(&ep, "/v1/federation/send", &body) {
                            Ok(resp) => {
                                let delivered =
                                    resp["data"]["delivered"].as_bool().unwrap_or(false);
                                println!(
                                    "   投递：{}",
                                    if delivered {
                                        "已送达"
                                    } else {
                                        "待发队列（对端离线）"
                                    }
                                );
                            }
                            Err(e) => println!("   投递失败（已留在待发队列）：{e}"),
                        }
                    }
                }
            }
            Ok(())
        }
        FedCmd::Acks { message_id, peers } => {
            let sum = federation::aggregate_acks(&rt.store, &message_id, &peers, now)?;
            println!("消息 {}", sum.message_id);
            println!(
                "  已确认（{}）：{}",
                sum.acknowledged.len(),
                sum.acknowledged.join(", ")
            );
            println!(
                "  待确认（{}）：{}",
                sum.pending.len(),
                sum.pending.join(", ")
            );
            Ok(())
        }
        FedCmd::Transmit { r#in, to } => {
            let raw = std::fs::read_to_string(&r#in)
                .map_err(|e| Error::config(format!("读取 {in} 失败：{e}")))?;
            let env: federation::Envelope = serde_json::from_str(&raw)
                .map_err(|e| Error::config(format!("信封格式非法：{e}")))?;
            if env.recipient != to {
                return Err(Error::config("信封收件人与目标对端不一致"));
            }
            // 授权在签发时已完成（一次性许可被消费 / 持续规则覆盖）；传输阶段
            // 只做一致性检查，不重复消费许可。
            // 走本机 IPC 的 federation/send（原生专用）——壳与终端同一路径。
            let ep = crate::ipc_client::discover()
                .map_err(|e| Error::config(format!("找不到本机 CLI（先跑 pally serve）：{e}")))?;
            let body = serde_json::json!({
                "schema_version": 2,
                "peer": to,
                "envelope": raw,
            });
            let resp = crate::ipc_client::post_native(&ep, "/v1/federation/send", &body)
                .map_err(|e| Error::config(format!("投递失败：{e}")))?;
            let delivered = resp["data"]["delivered"].as_bool().unwrap_or(false);
            println!(
                "信封 {} → {}：{}",
                env.message_id,
                to,
                if delivered {
                    "已送达"
                } else {
                    "已进入待发队列（对端离线）"
                }
            );
            Ok(())
        }
        FedCmd::Outbox { limit } => {
            let dir = data_dir.join("fed-outbox");
            let mut entries: Vec<_> = std::fs::read_dir(&dir)
                .into_iter()
                .flatten()
                .flatten()
                .filter(|e| {
                    let n = e.file_name().to_string_lossy().into_owned();
                    n.starts_with("fed_") && n.ends_with(".json")
                })
                .filter_map(|e| e.path().to_str().map(str::to_string))
                .collect();
            entries.sort();
            entries.reverse();
            if entries.is_empty() {
                println!("（出站目录为空）");
                return Ok(());
            }
            println!(
                "{:<44} {:<28} {:<10} 落盘时间",
                "message_id", "收件人", "投递"
            );
            for (i, path) in entries.iter().enumerate() {
                if i >= limit {
                    break;
                }
                let Ok(raw) = std::fs::read_to_string(path) else {
                    continue;
                };
                let Ok(env) = serde_json::from_str::<federation::Envelope>(&raw) else {
                    continue;
                };
                let delivered = rt
                    .store
                    .federation_receipt(&env.message_id)?
                    .map(|(_, at)| fmt_time(at))
                    .unwrap_or_else(|| "待回执".into());
                let mtime = std::fs::metadata(path)
                    .and_then(|m| m.modified())
                    .ok()
                    .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
                    .map(|d| fmt_time(d.as_millis() as i64))
                    .unwrap_or_default();
                println!(
                    "{:<44} {:<28} {:<10} {}",
                    env.message_id, env.recipient, delivered, mtime
                );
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
