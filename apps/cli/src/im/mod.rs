//! IM 连接器：多 provider 收发（当前 飞书 / 钉钉 / 微信）。
//!
//! 这一层只做真实协议，不做演示态：
//! - secret 只进 OS Keychain（`im-<provider>:<标识>` 命名条目）；`im.json`
//!   只存非敏感元数据（app_id / domain / base_url / 连接时间）。
//! - 连接成功由**真取一次凭证**判定（飞书 tenant_access_token、钉钉
//!   accessToken、微信扫码 confirmed 返回 bot_token），不是改布尔值。
//! - 收发按 provider 分子模块：飞书走 REST 拉取（[`feishu`]），钉钉走
//!   Stream Mode 长连接接收 + REST 发送（[`dingtalk`]，机器人没有 REST
//!   拉消息 API），微信走官方 ClawBot 插件通道 iLink 协议（[`wechat`]，
//!   getupdates 长轮询 + 扫码登录）。会话状态机 / 扫码 / 持久化在本文件
//!   统一管理。
//!
//! 契约形状（`Chat` / `Message` / `ScanPhase`）provider 中立：UI 只认
//! phase 字符串与归一化字段，不感知平台差异。

pub(crate) mod autoreply;
pub mod dingtalk;
pub mod feishu;
pub mod slack;
pub mod telegram;
pub mod wechat;

use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};

use serde::{Deserialize, Serialize};
use serde_json::{json, Value};

use crate::error::{Error, Result};

pub use feishu::Domain;

/// 消息文本上限（飞书 / 钉钉对单条正文都远宽于这个值；统一收紧到同一口径）。
pub(crate) const MAX_TEXT_CHARS: usize = 8_000;
pub(crate) const HTTP_TIMEOUT_SECS: u64 = 20;

/// 已接入的通讯 provider。扩张在这里加臂（WhatsApp 暂未接入：官方 API 是
/// webhook 推送、需要公网 HTTPS 入口，本地 CLI 不监听公网——ADR-0042）。
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Provider {
    Feishu,
    Lark,
    DingTalk,
    WeChat,
    Telegram,
    Slack,
}

impl Provider {
    pub fn parse(raw: &str) -> Option<Self> {
        match raw.trim().to_ascii_lowercase().as_str() {
            "" | "feishu" => Some(Self::Feishu),
            "lark" => Some(Self::Lark),
            "dingtalk" => Some(Self::DingTalk),
            "wechat" | "weixin" => Some(Self::WeChat),
            "telegram" => Some(Self::Telegram),
            "slack" => Some(Self::Slack),
            _ => None,
        }
    }

    pub fn as_str(self) -> &'static str {
        match self {
            Self::Feishu => "feishu",
            Self::Lark => "lark",
            Self::DingTalk => "dingtalk",
            Self::WeChat => "wechat",
            Self::Telegram => "telegram",
            Self::Slack => "slack",
        }
    }

    /// 界面/审计里的人读名。
    pub fn label(self) -> &'static str {
        match self {
            Self::Feishu => "飞书",
            Self::Lark => "Lark",
            Self::DingTalk => "钉钉",
            Self::WeChat => "微信",
            Self::Telegram => "Telegram",
            Self::Slack => "Slack",
        }
    }

    /// 该 provider 是否支持「扫码一键创建」。Telegram / Slack 都是手填 token，
    /// 没有设备码流程。
    pub fn supports_scan(self) -> bool {
        matches!(
            self,
            Self::Feishu | Self::Lark | Self::DingTalk | Self::WeChat
        )
    }
}

/// 连接的非敏感元数据；**没有 secret**。`app_id` 按 provider 语义化：
/// 飞书 = App ID，钉钉 = AppKey（robotCode 同值），微信 = ilink_bot_id。
/// `domain` 仅飞书有义；`base_url` 仅微信有义（登录 confirmed 返回的
/// 服务域，缺省用官方默认域）。
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Account {
    pub app_id: String,
    #[serde(default)]
    pub domain: Option<Domain>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub base_url: Option<String>,
    pub added_at: i64,
}

/// `im.json` v1：按 provider 分槽。读取时接受 v0 旧格式
///（`{account}` 单飞书账户）并迁移，只增不改、不隐式降级。
/// `bindings` 是「provider → 助理（bot id）」绑定表（2026-11-15 人工指示：
/// 绑定跟当前助理走，IM 来的消息由绑定的助理自动回复）。
#[derive(Debug, Clone, Default)]
struct ImFile {
    providers: std::collections::BTreeMap<String, Account>,
    bindings: std::collections::BTreeMap<String, String>,
}

impl<'de> Deserialize<'de> for ImFile {
    fn deserialize<D: serde::Deserializer<'de>>(
        deserializer: D,
    ) -> std::result::Result<Self, D::Error> {
        #[derive(Deserialize, Default)]
        #[serde(default)]
        struct Raw {
            schema_version: u32,
            account: Option<Account>,
            providers: std::collections::BTreeMap<String, Account>,
            bindings: std::collections::BTreeMap<String, String>,
        }
        let raw = Raw::deserialize(deserializer)?;
        let mut providers = raw.providers;
        // v0 迁移：旧文件只有飞书单账户；有 schema_version 的按新格式读。
        if raw.schema_version == 0 {
            if let Some(account) = raw.account {
                providers.entry("feishu".to_string()).or_insert(account);
            }
        }
        Ok(Self {
            providers,
            bindings: raw.bindings,
        })
    }
}

impl Serialize for ImFile {
    fn serialize<S: serde::Serializer>(
        &self,
        serializer: S,
    ) -> std::result::Result<S::Ok, S::Error> {
        #[derive(Serialize)]
        struct Out<'a> {
            schema_version: u32,
            providers: &'a std::collections::BTreeMap<String, Account>,
            bindings: &'a std::collections::BTreeMap<String, String>,
        }
        Out {
            schema_version: 1,
            providers: &self.providers,
            bindings: &self.bindings,
        }
        .serialize(serializer)
    }
}

/// 一个会话（群 / 单聊）；字段是各 provider 归一化后的并集。
#[derive(Debug, Clone, Serialize)]
pub struct Chat {
    pub chat_id: String,
    pub name: String,
    pub description: String,
    pub chat_mode: String,
    pub chat_type: String,
    pub external: bool,
    /// 钉钉 = 会话只来自收到的消息（无列表 API），重启清空；飞书恒 false。
    pub cached: bool,
}

/// 一条归一化后的消息；只保留界面需要、且各平台真给得出的字段。
#[derive(Debug, Clone, Serialize)]
pub struct Message {
    pub message_id: String,
    pub chat_id: String,
    pub sender: String,
    pub sender_type: String,
    pub outgoing: bool,
    pub msg_type: String,
    pub text: String,
    pub created_at: i64,
}

/// 扫码注册会话的共享快照：后台注册任务写，轮询端点读。
///
/// 飞书 / 钉钉的设备码协议没有「已扫码」事件，二维码就绪后停在
/// `QrReady` 直到授权完成或终态失败；微信 iLink 有 `need_verifycode`
/// 中间态（手机上显示数字，用户在 UI 里回填后继续轮询）。
#[derive(Debug, Clone)]
pub enum ScanPhase {
    /// 已发起，二维码还没到（begin 在途）。
    Starting,
    /// 二维码就绪，等用户扫码并确认。
    QrReady { qr_url: String, expire_in_secs: u64 },
    /// 微信：已扫码，需把手机微信上显示的数字回填进来继续。
    NeedVerifyCode { qr_url: String },
    /// 凭据已回填并落库。
    Connected,
    /// 终态失败：拒绝 / 过期 / 落库失败。
    Failed { message: String },
}

/// 一个进行中的扫码注册会话；`task` 用于重发起 / 取消时停掉后台任务。
/// `verify` 是 UI → 任务的验证码回填槽（仅微信用，其余 provider 忽略）。
struct ScanSession {
    phase: Arc<Mutex<ScanPhase>>,
    verify: Arc<Mutex<Option<String>>>,
    task: tokio::task::AbortHandle,
}

/// 监听任务句柄 + 它独占的缓存（任务写、端点读）。钉钉 = Stream 长连接、
/// 微信 = getupdates 长轮询；`context` 是微信发送回执（context_token）
/// 的按用户缓存，其他 provider 空置不用。
pub(crate) struct StreamSlot {
    pub(crate) task: tokio::task::AbortHandle,
    pub(crate) conversations: Arc<Mutex<Vec<Chat>>>,
    pub(crate) messages: Arc<Mutex<HashMap<String, Vec<Message>>>>,
    pub(crate) context: Arc<Mutex<HashMap<String, String>>>,
}

/// 监听任务缓存的一组句柄（会话表 + 按会话分桶的消息 + 微信回执缓存）。
pub(crate) type StreamCaches = (
    Arc<Mutex<Vec<Chat>>>,
    Arc<Mutex<HashMap<String, Vec<Message>>>>,
    Arc<Mutex<HashMap<String, String>>>,
);

/// 每 provider 的运行槽：token 缓存、扫码会话、（钉钉）长连接。
#[derive(Default)]
struct ProviderSlot {
    token: Option<CachedToken>,
    scan: Option<ScanSession>,
    stream: Option<StreamSlot>,
}

#[derive(Clone)]
struct CachedToken {
    app_id: String,
    token: String,
    expires_at: i64,
}

/// 凭据 / 状态读写。进程内共享；Keychain 是唯一放 secret 的地方。
/// `rt` 是 Runtime 句柄（弱引用，`Runtime::open` 末尾回填，plugin_sink 同款）：
/// 监听任务据此把入站消息交给聊天管线做自动回复。
pub struct ImManager {
    path: PathBuf,
    file: Mutex<ImFile>,
    slots: Mutex<HashMap<&'static str, ProviderSlot>>,
    http: reqwest::Client,
    rt: std::sync::OnceLock<std::sync::Weak<crate::runtime::Runtime>>,
}

impl ImManager {
    pub fn load(data_dir: &Path) -> Result<Self> {
        let path = data_dir.join("im.json");
        let file = match std::fs::read_to_string(&path) {
            Ok(raw) => serde_json::from_str(&raw)
                .map_err(|e| Error::config(format!("im.json 不合法：{e}")))?,
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => ImFile::default(),
            Err(e) => return Err(e.into()),
        };
        let http = reqwest::Client::builder()
            .timeout(std::time::Duration::from_secs(HTTP_TIMEOUT_SECS))
            .build()
            .map_err(|e| Error::config(format!("IM HTTP 客户端初始化失败：{e}")))?;
        Ok(Self {
            path,
            file: Mutex::new(file),
            slots: Mutex::new(HashMap::new()),
            http,
            rt: std::sync::OnceLock::new(),
        })
    }

    /// Runtime 构造完成后回填句柄（弱引用，避免 Runtime → im → Runtime 环）。
    pub fn bind_runtime(&self, rt: std::sync::Weak<crate::runtime::Runtime>) {
        let _ = self.rt.set(rt);
    }

    pub(crate) fn runtime(&self) -> Option<Arc<crate::runtime::Runtime>> {
        self.rt.get().and_then(|w| w.upgrade())
    }

    /// 该 provider 绑定的助理 id；None = 未绑定（面板手动模式，不自动回复）。
    pub(crate) fn binding(&self, provider: Provider) -> Option<String> {
        self.file
            .lock()
            .ok()?
            .bindings
            .get(provider.as_str())
            .cloned()
    }

    /// 绑定 / 解绑（`bot_id = None`）。bot_id 与任务标题 `bot:<id>:` 同一套
    /// 字符集（不允许 `:`），否则归属解析会歧义。落盘后返回全量状态。
    pub fn bind_bot(&self, provider: Provider, bot_id: Option<&str>) -> Result<Value> {
        let bot_id = bot_id.map(str::trim).filter(|s| !s.is_empty());
        if let Some(id) = bot_id {
            if id.len() > 128
                || !id
                    .bytes()
                    .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'-' | b'_' | b'.'))
            {
                return Err(Error::config(
                    "助理 ID 不合法：只允许字母数字与 - _ .，最长 128",
                ));
            }
        }
        let mut guard = self
            .file
            .lock()
            .map_err(|_| Error::store("IM 状态锁已损坏"))?;
        let mut next = guard.clone();
        match bot_id {
            Some(id) => {
                next.bindings
                    .insert(provider.as_str().to_string(), id.to_string());
            }
            None => {
                next.bindings.remove(provider.as_str());
            }
        }
        self.persist(&next)?;
        *guard = next;
        Ok(self.status())
    }

    pub fn account(&self, provider: Provider) -> Option<Account> {
        self.file
            .lock()
            .ok()
            .and_then(|f| f.providers.get(provider.as_str()).cloned())
    }

    /// 数据目录（im.json 所在处）；微信的 getupdates 游标落在这里。
    pub(crate) fn data_dir(&self) -> &Path {
        self.path.parent().unwrap_or_else(|| Path::new("."))
    }

    fn slot(&self, provider: Provider) -> Result<ProviderSlot> {
        Ok(self
            .slots
            .lock()
            .map_err(|_| Error::store("IM 状态锁已损坏"))?
            .entry(provider.as_str())
            .or_default()
            .clone_value())
    }

    fn with_slot<R>(
        &self,
        provider: Provider,
        f: impl FnOnce(&mut ProviderSlot) -> R,
    ) -> Result<R> {
        let mut slots = self
            .slots
            .lock()
            .map_err(|_| Error::store("IM 状态锁已损坏"))?;
        Ok(f(slots.entry(provider.as_str()).or_default()))
    }

    fn secret_name(provider: Provider, app_id: &str) -> String {
        format!("im-{}:{app_id}", provider.as_str())
    }

    fn secret_store(provider: Provider, app_id: &str) -> Result<crate::secret::Store> {
        crate::secret::Store::open_named(&Self::secret_name(provider, app_id))
    }

    fn read_secret(&self, provider: Provider, account: &Account) -> Result<Option<String>> {
        Self::secret_store(provider, &account.app_id)?.get_named()
    }

    /// 每个 provider 一条连接状态（`im.status` 的 `providers` 数组元素）。
    fn provider_status(&self, provider: Provider) -> Value {
        let account = self.account(provider);
        let connected = account
            .as_ref()
            .map(|a| self.read_secret(provider, a).ok().flatten().is_some())
            .unwrap_or(false);
        json!({
            "provider": provider.as_str(),
            "connected": connected,
            "account": account,
            // 绑定的助理 id（契约加法，2026-11-15）；null = 未绑定（手动模式）。
            "bot_id": self.binding(provider),
        })
    }

    /// 连接状态：legacy 飞书形状 + `providers` 全量数组（契约加法）。
    pub fn status(&self) -> Value {
        let feishu = self.provider_status(Provider::Feishu);
        let providers = [
            Provider::Feishu,
            Provider::Lark,
            Provider::DingTalk,
            Provider::WeChat,
            Provider::Telegram,
            Provider::Slack,
        ]
        .into_iter()
        .map(|p| self.provider_status(p))
        .collect::<Vec<_>>();
        json!({
            "provider": feishu["provider"].clone(),
            "connected": feishu["connected"].clone(),
            "account": feishu["account"].clone(),
            "providers": providers,
        })
    }

    /// 用凭据真取一次凭证；失败不落任何状态。字段语义按 provider：
    /// 飞书 / Lark = App ID / App Secret / domain，钉钉 = AppKey / App Secret。
    /// 钉钉连接成功即拉起 Stream 长连接（收消息唯一入口），需要 `Arc`。
    pub async fn connect(
        self: &Arc<Self>,
        provider: Provider,
        app_id: &str,
        app_secret: &str,
        app_secret2: Option<&str>,
        domain: Option<Domain>,
    ) -> Result<Value> {
        let app_id = app_id.trim();
        let app_secret = app_secret.trim();
        // Telegram / Slack 的 app_id 留空由 getMe / auth.test 解析回填；其余必填。
        if app_id.is_empty() && !matches!(provider, Provider::Telegram | Provider::Slack) {
            return Err(Error::config(format!(
                "请填写{}的 {}",
                provider.label(),
                match provider {
                    Provider::Feishu | Provider::Lark => "App ID",
                    Provider::DingTalk => "AppKey",
                    Provider::WeChat => "机器人 ID",
                    Provider::Telegram => "Bot Token",
                    Provider::Slack => "Bot Token (xoxb-)",
                }
            )));
        }
        if app_secret.is_empty() {
            return Err(Error::config(format!(
                "请填写{}的 {}",
                provider.label(),
                match provider {
                    Provider::Telegram => "Bot Token",
                    Provider::Slack => "Bot Token (xoxb-)",
                    _ => "App Secret",
                }
            )));
        }
        // 第二凭据只有 Slack 用（Socket Mode 的 app-level token）；其余忽略。
        let app_secret2 = app_secret2.map(str::trim).filter(|s| !s.is_empty());
        match provider {
            Provider::Feishu | Provider::Lark => {
                let domain = domain.unwrap_or(match provider {
                    Provider::Lark => Domain::Lark,
                    _ => Domain::Feishu,
                });
                let (token, expire_secs) =
                    feishu::fetch_token(&self.http, domain.base_url(), app_id, app_secret).await?;
                self.persist_connection(
                    provider,
                    Account {
                        app_id: app_id.to_string(),
                        domain: Some(domain),
                        base_url: None,
                        added_at: crate::util::now_ms(),
                    },
                    app_secret,
                )?;
                self.cache_token(provider, app_id, token, expire_secs);
                // 轮询监听：自动回复的收消息入口（未绑定助理时只进面板缓存）。
                feishu::ensure_listener(Arc::clone(self), provider)?;
                self.connected_value(provider)
            }
            Provider::DingTalk => {
                let (token, expire_secs) =
                    dingtalk::fetch_access_token(&self.http, app_id, app_secret).await?;
                self.persist_connection(
                    provider,
                    Account {
                        app_id: app_id.to_string(),
                        domain: None,
                        base_url: None,
                        added_at: crate::util::now_ms(),
                    },
                    app_secret,
                )?;
                self.cache_token(provider, app_id, token, expire_secs);
                dingtalk::ensure_listener(
                    Arc::clone(self),
                    app_id.to_string(),
                    app_secret.to_string(),
                )?;
                self.connected_value(provider)
            }
            // 微信没有手填凭据的路径：bot_token 只能由扫码登录换取。
            Provider::WeChat => Err(Error::config("微信不支持手动填写凭据，请用扫码连接")),
            // Telegram：app_secret = Bot Token；@username 由 getMe 解析回填。
            Provider::Telegram => {
                let me = telegram::get_me(&self.http, app_secret).await?;
                let username = me.username.clone().ok_or_else(|| {
                    Error::config("Telegram bot 未设置 username，请先在 BotFather 设置")
                })?;
                self.persist_connection(
                    provider,
                    Account {
                        app_id: format!("@{username}"),
                        domain: None,
                        base_url: None,
                        added_at: crate::util::now_ms(),
                    },
                    app_secret,
                )?;
                telegram::ensure_listener(Arc::clone(self))?;
                self.connected_value(provider)
            }
            // Slack：app_secret = xoxb bot token，app_secret2 = xapp app-level
            // token（Socket Mode）；两个 token 打包存单一 Keychain 条目。
            Provider::Slack => {
                let app_token = app_secret2.ok_or_else(|| {
                    Error::config("请填写 Slack 的 App-Level Token (xapp-)，Socket Mode 必需")
                })?;
                let team = slack::auth_test(&self.http, app_secret).await?;
                self.persist_connection(
                    provider,
                    Account {
                        app_id: team,
                        domain: None,
                        base_url: None,
                        added_at: crate::util::now_ms(),
                    },
                    &slack::bundle_tokens(app_secret, app_token),
                )?;
                slack::ensure_listener(Arc::clone(self))?;
                self.connected_value(provider)
            }
        }
    }

    /// 校验后的真实落库：Keychain → im.json（文件写失败回滚 Keychain）。
    /// 手填路径（`connect`）与扫码注册回填共用；调用方保证已真取过凭证。
    pub(crate) fn persist_connection(
        &self,
        provider: Provider,
        account: Account,
        secret: &str,
    ) -> Result<()> {
        let secret_store = Self::secret_store(provider, &account.app_id)?;
        secret_store.set_named(secret)?;
        let mut guard = self
            .file
            .lock()
            .map_err(|_| Error::store("IM 状态锁已损坏"))?;
        let mut next = guard.clone();
        next.providers
            .insert(provider.as_str().to_string(), account.clone());
        if let Err(e) = self.persist(&next) {
            let _ = secret_store.delete_named();
            return Err(e);
        }
        *guard = next;
        Ok(())
    }

    fn cache_token(&self, provider: Provider, app_id: &str, token: String, expire_secs: i64) {
        let _ = self.with_slot(provider, |slot| {
            slot.token = Some(CachedToken {
                app_id: app_id.to_string(),
                token,
                expires_at: crate::util::now_ms() + expire_secs * 1000,
            });
        });
    }

    fn connected_value(&self, provider: Provider) -> Result<Value> {
        let account = self
            .account(provider)
            .ok_or_else(|| Error::store("IM 连接状态缺失"))?;
        Ok(json!({
            "provider": provider.as_str(),
            "connected": true,
            "account": account,
        }))
    }

    /// 断开：先移除元数据并停掉该 provider 的后台任务，再删 Keychain
    ///（删失败不回滚连接状态，避免卡死）。
    pub fn disconnect(&self, provider: Provider) -> Result<Value> {
        let mut guard = self
            .file
            .lock()
            .map_err(|_| Error::store("IM 状态锁已损坏"))?;
        let previous = guard.providers.remove(provider.as_str());
        guard.bindings.remove(provider.as_str());
        self.persist(&guard.clone())?;
        if let Some(account) = previous {
            if let Err(e) = Self::secret_store(provider, &account.app_id)?.delete_named() {
                tracing::warn!(target: "pally::im", error = %e, "删除 IM Keychain 条目失败");
            }
        }
        let _ = self.with_slot(provider, |slot| {
            slot.token = None;
            if let Some(scan) = slot.scan.take() {
                scan.task.abort();
            }
            if let Some(stream) = slot.stream.take() {
                stream.task.abort();
            }
        });
        Ok(json!({
            "provider": provider.as_str(),
            "connected": false,
        }))
    }

    /// 读缓存 token（未过期且 app_id 匹配才命中）。
    pub(crate) fn cached_token(&self, provider: Provider, app_id: &str) -> Option<(String, i64)> {
        let slot = self.slot(provider).ok()?;
        let cached = slot.token?;
        (cached.app_id == app_id && cached.expires_at > crate::util::now_ms() + 60_000)
            .then_some((cached.token, cached.expires_at))
    }

    pub(crate) fn http(&self) -> &reqwest::Client {
        &self.http
    }

    fn persist(&self, file: &ImFile) -> Result<()> {
        if let Some(parent) = self.path.parent() {
            std::fs::create_dir_all(parent)?;
        }
        crate::util::write_atomic(&self.path, &serde_json::to_vec_pretty(file)?)?;
        Ok(())
    }

    // ---------- 收发（按 provider 分派） ----------

    pub async fn chats(&self, provider: Provider, page_token: Option<&str>) -> Result<Value> {
        match provider {
            Provider::Feishu | Provider::Lark => feishu::chats(self, provider, page_token).await,
            Provider::DingTalk => dingtalk::chats(self),
            Provider::WeChat => wechat::chats(self),
            Provider::Telegram => telegram::chats(self),
            Provider::Slack => slack::chats(self),
        }
    }

    pub async fn messages(
        &self,
        provider: Provider,
        chat_id: &str,
        page_token: Option<&str>,
    ) -> Result<Value> {
        match provider {
            Provider::Feishu | Provider::Lark => {
                feishu::messages(self, provider, chat_id, page_token).await
            }
            Provider::DingTalk => dingtalk::messages(self, chat_id),
            Provider::WeChat => wechat::messages(self, chat_id),
            Provider::Telegram => telegram::messages(self, chat_id),
            Provider::Slack => slack::messages(self, chat_id),
        }
    }

    pub async fn send(&self, provider: Provider, chat_id: &str, text: &str) -> Result<Value> {
        let chat_id = chat_id.trim();
        let text = text.trim();
        if chat_id.is_empty() {
            return Err(Error::config("缺少会话 ID"));
        }
        if text.is_empty() {
            return Err(Error::config("消息不能为空"));
        }
        if text.chars().count() > MAX_TEXT_CHARS {
            return Err(Error::config(format!(
                "消息太长：最多 {MAX_TEXT_CHARS} 个字符"
            )));
        }
        match provider {
            Provider::Feishu | Provider::Lark => feishu::send(self, provider, chat_id, text).await,
            Provider::DingTalk => dingtalk::send(self, chat_id, text).await,
            Provider::WeChat => wechat::send(self, chat_id, text).await,
            Provider::Telegram => telegram::send(self, chat_id, text).await,
            Provider::Slack => slack::send(self, chat_id, text).await,
        }
    }

    // ---------- 扫码一键创建（provider 路由到各自协议） ----------

    /// 发起「扫码一键创建应用」。注册轮询跑在后台任务里；本方法立刻返回，
    /// 快照经 [`Self::scan_phase`] 读。重新发起 = abort 上一次任务。
    pub fn scan_start(self: Arc<Self>, provider: Provider) -> Result<()> {
        if !provider.supports_scan() {
            return Err(Error::config(format!(
                "{}不支持扫码一键创建，请手动填写凭据",
                provider.label()
            )));
        }
        {
            let _ = self.with_slot(provider, |slot| {
                if let Some(prev) = slot.scan.take() {
                    prev.task.abort();
                }
            });
        }
        let phase = Arc::new(Mutex::new(ScanPhase::Starting));
        let verify: Arc<Mutex<Option<String>>> = Arc::new(Mutex::new(None));
        let handle = match provider {
            Provider::Feishu | Provider::Lark => {
                feishu::spawn_scan(Arc::clone(&self), provider, Arc::clone(&phase))
            }
            Provider::DingTalk => dingtalk::spawn_scan(Arc::clone(&self), Arc::clone(&phase)),
            Provider::WeChat => {
                wechat::spawn_scan(Arc::clone(&self), Arc::clone(&phase), Arc::clone(&verify))
            }
            // Telegram / Slack 没有设备码流程：入口已被 supports_scan 拦下。
            Provider::Telegram | Provider::Slack => {
                return Err(Error::config(format!(
                    "{}不支持扫码一键创建，请手动填写凭据",
                    provider.label()
                )));
            }
        };
        let _ = self.with_slot(provider, |slot| {
            slot.scan = Some(ScanSession {
                phase,
                verify,
                task: handle,
            });
        });
        Ok(())
    }

    /// 提交扫码验证码（微信 `need_verifycode` 阶段；其他 provider 忽略）。
    pub fn scan_verify(&self, provider: Provider, code: &str) -> Result<()> {
        let code = code.trim();
        if code.is_empty() {
            return Err(Error::config("验证码不能为空"));
        }
        let slot = self.slot(provider)?;
        match slot.scan {
            Some(session) => {
                session
                    .verify
                    .lock()
                    .map_err(|_| Error::store("扫码会话锁已损坏"))?
                    .replace(code.to_string());
                Ok(())
            }
            None => Err(Error::config("扫码会话不存在，请重新发起")),
        }
    }

    /// 读扫码会话快照（本地内存读，无外呼）。
    pub fn scan_phase(&self, provider: Provider) -> Result<ScanPhase> {
        let slot = self.slot(provider)?;
        match slot.scan {
            Some(session) => session
                .phase
                .lock()
                .map(|p| p.clone())
                .map_err(|_| Error::store("扫码会话锁已损坏")),
            None => Ok(ScanPhase::Failed {
                message: "扫码会话不存在，请重新发起".into(),
            }),
        }
    }

    /// 取消扫码会话：停掉后台注册任务（弹窗关闭 / 断开时调用）。
    pub fn scan_cancel(&self, provider: Provider) -> Result<()> {
        let _ = self.with_slot(provider, |slot| {
            if let Some(session) = slot.scan.take() {
                session.task.abort();
            }
        });
        Ok(())
    }

    /// 钉钉长连接的会话缓存读写入口（dingtalk.rs 专用）。
    pub(crate) fn stream_slot(&self, provider: Provider) -> Result<Option<StreamCaches>> {
        let slot = self.slot(provider)?;
        Ok(slot
            .stream
            .map(|s| (s.conversations, s.messages, s.context)))
    }

    pub(crate) fn set_stream_slot(
        &self,
        provider: Provider,
        stream: Option<StreamSlot>,
    ) -> Result<()> {
        self.with_slot(provider, |slot| {
            if let Some(prev) = slot.stream.as_ref() {
                prev.task.abort();
            }
            slot.stream = stream;
        })
    }
}

/// `ProviderSlot` 里锁保护的是 Option 字段本身；这里给出浅拷贝快照的工具。
/// token / scan / stream 都是「取走再换」的用法，快照足够。
impl ProviderSlot {
    fn clone_value(&self) -> ProviderSlot {
        ProviderSlot {
            token: self.token.clone(),
            scan: self.scan.as_ref().map(|s| ScanSession {
                phase: Arc::clone(&s.phase),
                verify: Arc::clone(&s.verify),
                task: s.task.clone(),
            }),
            stream: self.stream.as_ref().map(|s| StreamSlot {
                task: s.task.clone(),
                conversations: Arc::clone(&s.conversations),
                messages: Arc::clone(&s.messages),
                context: Arc::clone(&s.context),
            }),
        }
    }
}
