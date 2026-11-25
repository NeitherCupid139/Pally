//! 本机连接器：授权状态与真实数据源。
//!
//! 两类连接器，**都是真的**：
//!
//! - **系统原生**（`mail` / `calendar` / `reminders`）：macOS 的 Mail / Calendar /
//!   Reminders，走 AppleScript。授权 = macOS 给的自动化权限。
//! - **第三方邮箱**（`gmail` / `outlook`）：OAuth 2.0（设备码）或 IMAP 账号密码，
//!   见 [`oauth`]。
//!
//! 硬约束：
//! - 连接成功与否由**真读一次数据**判定（[`probe`]），不是改个布尔值。
//! - 凭据 / 令牌只进 OS Keychain，不落 `connectors.json`。
//! - 未接入的 provider 不出现在可连接名单里。

pub mod oauth;
pub mod tls;

use std::collections::HashSet;
use std::path::{Path, PathBuf};
use std::sync::Mutex;

use serde::{Deserialize, Serialize};

use crate::error::{Error, Result};

/// 系统原生连接器（macOS）。
pub const APPLE: [&str; 3] = ["mail", "calendar", "reminders"];
/// 第三方邮箱连接器（OAuth / IMAP）。
pub const REMOTE: [&str; 2] = ["gmail", "outlook"];

/// 全部可连接的 id。
pub fn supported() -> Vec<&'static str> {
    let mut v: Vec<&'static str> = APPLE.to_vec();
    v.extend_from_slice(&REMOTE);
    v
}

pub fn is_supported(id: &str) -> bool {
    supported().contains(&id)
}

/// 系统原生连接器？
pub fn is_apple(id: &str) -> bool {
    APPLE.contains(&id)
}

pub fn label(id: &str) -> &'static str {
    match id {
        "mail" => "Apple Mail",
        "calendar" => "Apple Calendar",
        "reminders" => "Apple Reminders",
        "gmail" => "Gmail",
        "outlook" => "Outlook",
        _ => "未知连接器",
    }
}

/// `data_dir/connectors.json` 的形状。
///
/// 只存**非敏感**信息：哪些连了、用什么方式连、连的是哪个账号。
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(default)]
pub struct ConnectorFile {
    /// 系统原生连接器（旧版文件里叫 `enabled`，兼容读）。
    #[serde(default, alias = "enabled")]
    pub apple: Vec<String>,
    /// 第三方邮箱连接器 → 账号列表。
    #[serde(default)]
    pub remote: std::collections::HashMap<String, Vec<oauth::RemoteAccount>>,
}

pub struct Connectors {
    path: PathBuf,
    file: Mutex<ConnectorFile>,
}

impl Connectors {
    pub fn load(data_dir: &Path) -> Result<Self> {
        let path = data_dir.join("connectors.json");
        let file = match std::fs::read_to_string(&path) {
            Ok(raw) => {
                let parsed: ConnectorFile = serde_json::from_str(&raw)
                    .map_err(|e| Error::config(format!("connectors.json 不合法：{e}")))?;
                ConnectorFile {
                    apple: parsed.apple.into_iter().filter(|id| is_apple(id)).collect(),
                    remote: parsed
                        .remote
                        .into_iter()
                        .filter(|(id, _)| REMOTE.contains(&id.as_str()))
                        .collect(),
                }
            }
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => ConnectorFile::default(),
            Err(e) => return Err(e.into()),
        };
        Ok(Self {
            path,
            file: Mutex::new(file),
        })
    }

    /// 系统原生连接器是否已连接。
    pub fn enabled(&self, id: &str) -> bool {
        self.file
            .lock()
            .map(|f| f.apple.iter().any(|x| x == id))
            .unwrap_or(false)
    }

    /// 已连接的全部 id（系统原生 + 第三方）。
    pub fn enabled_ids(&self) -> Vec<&'static str> {
        let Ok(f) = self.file.lock() else {
            return Vec::new();
        };
        supported()
            .into_iter()
            .filter(|id| {
                if is_apple(id) {
                    f.apple.iter().any(|x| x == id)
                } else {
                    f.remote.get(*id).map(|v| !v.is_empty()).unwrap_or(false)
                }
            })
            .collect()
    }

    /// 第三方连接器已登记的账号。
    pub fn remote_accounts(&self, id: &str) -> Vec<oauth::RemoteAccount> {
        self.file
            .lock()
            .ok()
            .and_then(|f| f.remote.get(id).cloned())
            .unwrap_or_default()
    }

    /// 已连接且**可读**的第三方账号（凭据还在 Keychain 里才算数）。
    pub fn usable_remote_account(&self, id: &str) -> Option<oauth::RemoteAccount> {
        self.remote_accounts(id).into_iter().find(|acc| {
            oauth::load_credentials(id, &acc.email)
                .ok()
                .flatten()
                .is_some()
        })
    }

    /// 写入系统原生连接器的授权；先落盘再替换内存，失败时内存保持原状。
    pub fn set_apple(&self, id: &str, on: bool) -> Result<()> {
        if !is_apple(id) {
            return Err(Error::config(format!("不是系统原生连接器：{id}")));
        }
        let mut guard = self
            .file
            .lock()
            .map_err(|_| Error::store("连接器状态锁已损坏"))?;
        let mut next = guard.clone();
        next.apple.retain(|x| x != id);
        if on {
            next.apple.push(id.to_string());
        }
        self.persist(&next)?;
        *guard = next;
        Ok(())
    }

    /// 登记 / 注销第三方账号。
    pub fn set_remote(&self, id: &str, account: &oauth::RemoteAccount, on: bool) -> Result<()> {
        if !REMOTE.contains(&id) {
            return Err(Error::config(format!("不支持的第三方连接器：{id}")));
        }
        let mut guard = self
            .file
            .lock()
            .map_err(|_| Error::store("连接器状态锁已损坏"))?;
        let mut next = guard.clone();
        let list = next.remote.entry(id.to_string()).or_default();
        list.retain(|a| !a.email.eq_ignore_ascii_case(&account.email));
        if on {
            list.push(account.clone());
        }
        if list.is_empty() {
            next.remote.remove(id);
        }
        self.persist(&next)?;
        *guard = next;
        Ok(())
    }

    /// 注销某 provider 的**全部**账号（UI 的「断开」按钮：一次断干净）。
    pub fn clear_remote(&self, id: &str) -> Result<()> {
        if !REMOTE.contains(&id) {
            return Err(Error::config(format!("不支持的第三方连接器：{id}")));
        }
        let mut guard = self
            .file
            .lock()
            .map_err(|_| Error::store("连接器状态锁已损坏"))?;
        let mut next = guard.clone();
        next.remote.remove(id);
        self.persist(&next)?;
        *guard = next;
        Ok(())
    }

    /// 当前可用的邮件来源（原生 Apple Mail 或任一第三方邮箱）。
    /// 多个都连时按「原生优先、然后 Gmail、Outlook」取第一个真能读的。
    pub fn mail_source(&self) -> Option<&'static str> {
        if self.enabled("mail") {
            return Some("mail");
        }
        REMOTE
            .into_iter()
            .find(|id| self.usable_remote_account(id).is_some())
    }

    /// 当前可用的日历来源（只有原生 Apple Calendar）。
    pub fn calendar_source(&self) -> Option<&'static str> {
        if self.enabled("calendar") {
            Some("calendar")
        } else {
            None
        }
    }

    /// 当前可用的提醒来源（只有原生 Apple Reminders）。
    pub fn reminders_source(&self) -> Option<&'static str> {
        if self.enabled("reminders") {
            Some("reminders")
        } else {
            None
        }
    }

    fn persist(&self, file: &ConnectorFile) -> Result<()> {
        let raw = serde_json::to_vec_pretty(file)?;
        if let Some(parent) = self.path.parent() {
            std::fs::create_dir_all(parent)?;
        }
        crate::util::write_atomic(&self.path, &raw)?;
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            let _ = std::fs::set_permissions(&self.path, std::fs::Permissions::from_mode(0o600));
        }
        Ok(())
    }
}

/// 真正跑一次读取：成功才算权限与账户都可用。
pub async fn probe(id: &str, connectors: &Connectors) -> Result<()> {
    match id {
        "mail" => {
            let task = tokio::task::spawn_blocking(|| {
                crate::tools::mail::fetch_apple_mail_list(
                    1,
                    true,
                    &crate::tools::mail::MailDateFilter::default(),
                )
                .map(|_| ())
            });
            match tokio::time::timeout(std::time::Duration::from_secs(10), task).await {
                Ok(Ok(Ok(()))) => Ok(()),
                Ok(Ok(Err(e))) => Err(e),
                Ok(Err(e)) => Err(Error::tool("connector", format!("后台任务失败：{e}"))),
                Err(_) => Err(Error::tool(
                    "connector",
                    "读取 Apple Mail 超时（可能还在等系统权限弹窗）",
                )),
            }
        }
        "calendar" => crate::tools::calendar::fetch_today_calendar_events(1)
            .await
            .map(|_| ()),
        "reminders" => crate::tools::reminders::fetch_apple_reminders(1)
            .await
            .map(|_| ()),
        _ => {
            let account = connectors
                .usable_remote_account(id)
                .ok_or_else(|| Error::config(format!("{} 还没有可用账号", label(id))))?;
            let creds = oauth::load_credentials(id, &account.email)?
                .ok_or_else(|| Error::config(format!("{} 的凭据不在本机", label(id))))?;
            let (host, port) = oauth::imap_host_for(id, &account);
            let task = tokio::task::spawn_blocking(move || oauth::imap_probe(&creds, &host, port));
            match tokio::time::timeout(std::time::Duration::from_secs(20), task).await {
                Ok(Ok(Ok(()))) => Ok(()),
                Ok(Ok(Err(e))) => Err(e),
                Ok(Err(e)) => Err(Error::tool("connector", format!("后台任务失败：{e}"))),
                Err(_) => Err(Error::tool("connector", format!("{} 连接超时", label(id)))),
            }
        }
    }
}

/// 已启用的连接器 id 集合（内存快照，给工具闸门用）。
pub fn enabled_set(connectors: &Connectors) -> HashSet<String> {
    connectors
        .enabled_ids()
        .into_iter()
        .map(|s| s.to_string())
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn apple_and_remote_connections_roundtrip() {
        let dir = tempfile::tempdir().expect("tempdir");
        let c = Connectors::load(dir.path()).expect("load");
        assert!(!c.enabled("mail"));
        assert!(c.enabled_ids().is_empty());

        c.set_apple("mail", true).expect("grant");
        assert!(c.enabled("mail"));

        let acc = oauth::RemoteAccount {
            id: oauth::GMAIL.into(),
            email: "user@example.com".into(),
            auth: "oauth".into(),
            imap_host: String::new(),
            imap_port: 0,
        };
        c.set_remote(oauth::GMAIL, &acc, true).expect("remote");
        assert_eq!(c.remote_accounts(oauth::GMAIL).len(), 1);
        assert!(c.enabled_ids().contains(&oauth::GMAIL));

        let again = Connectors::load(dir.path()).expect("reload");
        assert!(again.enabled("mail"), "授权必须跨进程保留");
        assert_eq!(again.remote_accounts(oauth::GMAIL).len(), 1);

        c.set_remote(oauth::GMAIL, &acc, false).expect("revoke");
        let after = Connectors::load(dir.path()).expect("reload2");
        assert!(after.remote_accounts(oauth::GMAIL).is_empty());
        assert!(!after.enabled_ids().contains(&oauth::GMAIL));
    }

    #[test]
    fn unknown_provider_is_rejected() {
        let dir = tempfile::tempdir().expect("tempdir");
        let c = Connectors::load(dir.path()).expect("load");
        assert!(c.set_apple("gmail", true).is_err());
        assert!(c
            .set_remote("mail", &oauth::RemoteAccount::default(), true)
            .is_err());
    }

    #[test]
    fn legacy_enabled_key_is_still_read() {
        let dir = tempfile::tempdir().expect("tempdir");
        std::fs::write(
            dir.path().join("connectors.json"),
            r#"{"enabled":["mail","calendar"]}"#,
        )
        .expect("legacy file");
        let c = Connectors::load(dir.path()).expect("load");
        assert!(c.enabled("mail"));
        assert!(c.enabled("calendar"));
    }
}
