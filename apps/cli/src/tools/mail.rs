//! Apple Mail 原生连接器与工具集（macOS AppleScript 方案）。
//!
//! 架构契约（`docs/ARCHITECTURE.md` §3.2）：
//! - 工具统一走 `ToolRunner` 特型，执行前由 Policy Engine 拦截；
//! - `mail_list` 与 `mail_read` 属于 R0 只读操作；
//! - `mail_send` 属于 R2（对外发送通信，默认停在审批闸门由用户确认）。

use std::sync::Arc;

use async_trait::async_trait;
use chrono::{Datelike, NaiveDate};
use serde_json::Value;
use tokio_util::sync::CancellationToken;

use crate::engine::{ToolOutcome, ToolRunner};
use crate::error::{Error, Result};

#[derive(Debug, Clone, serde::Serialize, serde::Deserialize)]
pub struct MailSummary {
    pub id: String,
    pub sender: String,
    pub subject: String,
    pub date: String,
    pub unread: bool,
}

#[derive(Debug, Clone, serde::Serialize, serde::Deserialize)]
pub struct MailListResult {
    pub unread_count: usize,
    pub messages: Vec<MailSummary>,
}

/// 邮件列表的收件日期过滤（按本机本地日期，两端均含当日）。
/// `since`/`until` 缺省即不限；查某一天用 `since == until`。
#[derive(Debug, Clone, Default)]
pub struct MailDateFilter {
    pub since: Option<NaiveDate>,
    pub until: Option<NaiveDate>,
}

/// 把工具入参里的 `YYYY-MM-DD` 解析成日期；缺省或空串视为不限。
fn parse_mail_date(v: Option<&Value>) -> Result<Option<NaiveDate>> {
    let Some(s) = v.and_then(|v| v.as_str()) else {
        return Ok(None);
    };
    let s = s.trim();
    if s.is_empty() {
        return Ok(None);
    }
    NaiveDate::parse_from_str(s, "%Y-%m-%d")
        .map(Some)
        .map_err(|_| Error::tool("mail_list", format!("日期格式应为 YYYY-MM-DD：{s}")))
}

/// 生成 AppleScript 日期变量（本地零点）。先置 day=1 再设年月日，避免月末溢出。
fn applescript_date_bound(var: &str, date: NaiveDate) -> String {
    format!(
        "set {var} to current date\nset day of {var} to 1\nset year of {var} to {y}\nset month of {var} to {m}\nset day of {var} to {d}\nset time of {var} to 0\n",
        var = var,
        y = date.year(),
        m = date.month(),
        d = date.day(),
    )
}

/// 执行一段 AppleScript 并返回标准输出。
///
/// 带超时：Mail 弹 TCC 授权框或目标 app 无响应时 osascript 会一直挂着，而
/// 这个函数跑在 `spawn_blocking` 里——不设上限就永久泄漏一个阻塞线程，工具
/// 调用也永不返回。超时后 kill 子进程（与 reminders/calendar 的 kill_on_drop
/// 同口径，但这里是同步版本，用轮询 + `kill` 实现）。
pub fn run_apple_script(script: &str) -> Result<String> {
    #[cfg(target_os = "macos")]
    {
        const TIMEOUT: std::time::Duration = std::time::Duration::from_secs(30);
        let mut child = std::process::Command::new("/usr/bin/osascript")
            .arg("-e")
            .arg(script)
            .stdout(std::process::Stdio::piped())
            .stderr(std::process::Stdio::piped())
            .spawn()
            .map_err(|e| Error::tool("apple_mail", format!("启动 osascript 失败：{e}")))?;
        let deadline = std::time::Instant::now() + TIMEOUT;
        loop {
            match child.try_wait() {
                Ok(Some(_)) => break,
                Ok(None) => {
                    if std::time::Instant::now() >= deadline {
                        let _ = child.kill();
                        let _ = child.wait();
                        return Err(Error::tool(
                            "apple_mail",
                            "读取 Apple Mail 超时（可能需要授予终端或宿主权限）",
                        ));
                    }
                    std::thread::sleep(std::time::Duration::from_millis(100));
                }
                Err(e) => {
                    let _ = child.kill();
                    return Err(Error::tool("apple_mail", format!("等待子进程失败：{e}")));
                }
            }
        }
        let output = child
            .wait_with_output()
            .map_err(|e| Error::tool("apple_mail", format!("读取 AppleScript 输出失败：{e}")))?;

        if !output.status.success() {
            let stderr = String::from_utf8_lossy(&output.stderr);
            return Err(Error::tool(
                "apple_mail",
                format!("AppleScript 执行失败：{}", stderr.trim()),
            ));
        }

        let stdout = String::from_utf8_lossy(&output.stdout).trim().to_string();
        Ok(stdout)
    }

    #[cfg(not(target_os = "macos"))]
    {
        let _ = script;
        Err(Error::tool(
            "apple_mail",
            "Apple Mail 仅支持在 macOS 系统上运行",
        ))
    }
}

/// 获取 Apple Mail 收件箱的未读数与邮件列表。
pub fn fetch_apple_mail_list(
    limit: usize,
    unread_only: bool,
    filter: &MailDateFilter,
) -> Result<MailListResult> {
    let limit = limit.clamp(1, 30);

    let mut date_setup = String::new();
    let mut conditions: Vec<&str> = Vec::new();
    if unread_only {
        conditions.push("read status is false");
    }
    if let Some(since) = filter.since {
        date_setup.push_str(&applescript_date_bound("sinceDate", since));
        conditions.push("date received >= sinceDate");
    }
    if let Some(until) = filter.until {
        let next = until
            .succ_opt()
            .ok_or_else(|| Error::tool("apple_mail", "until 日期越界"))?;
        date_setup.push_str(&applescript_date_bound("untilDate", next));
        conditions.push("date received < untilDate");
    }
    let whose_clause = if conditions.is_empty() {
        String::new()
    } else {
        format!("whose {}", conditions.join(" and "))
    };

    let script = format!(
        r#"
{date_setup}tell application "Mail"
    set totalUnread to count of (messages of inbox whose read status is false)
    set msgs to (messages of inbox {whose_clause})
    set outText to "["
    set maxN to {limit}
    if (count of msgs) < maxN then
        set maxN to (count of msgs)
    end if
    repeat with i from 1 to maxN
        set m to item i of msgs
        set mId to id of m as string
        set mSender to sender of m
        set mSubj to subject of m
        set mDate to date received of m as «class isot» as string
        set mRead to read status of m
        
        -- 转义双引号
        set AppleScript's text item delimiters to "\""
        set sParts to text items of mSender
        set AppleScript's text item delimiters to "\\\""
        set mSender to sParts as string
        set subParts to text items of mSubj
        set mSubj to subParts as string
        set AppleScript's text item delimiters to ""

        if i > 1 then
            set outText to outText & ","
        end if
        set isUnread to "true"
        if mRead is true then
            set isUnread to "false"
        end if
        set outText to outText & "{{\"id\":\"" & mId & "\",\"sender\":\"" & mSender & "\",\"subject\":\"" & mSubj & "\",\"date\":\"" & mDate & "\",\"unread\":" & isUnread & "}}"
    end repeat
    set outText to outText & "]"
    return "{{\"unread_count\":" & totalUnread & ",\"messages\":" & outText & "}}"
end tell
"#
    );

    let raw = run_apple_script(&script)?;
    let parsed: MailListResult = serde_json::from_str(&raw).map_err(|e| {
        Error::tool(
            "apple_mail",
            format!("解析 Apple Mail 响应失败：{}（原始输出：{}）", e, raw),
        )
    })?;

    Ok(parsed)
}

/// 读取指定 ID 邮件的正文与元信息。
pub fn read_apple_mail(id: &str) -> Result<Value> {
    let script = format!(
        r#"
tell application "Mail"
    set matchedMsgs to (messages of inbox whose id is {id})
    if (count of matchedMsgs) is 0 then
        return "not_found"
    end if
    set msg to item 1 of matchedMsgs
    set mSender to sender of msg
    set mSubj to subject of msg
    set mDate to date received of msg as «class isot» as string
    set mContent to content of msg
    return mSender & "---SPLIT---" & mSubj & "---SPLIT---" & mDate & "---SPLIT---" & mContent
end tell
"#
    );

    let raw = run_apple_script(&script)?;
    if raw == "not_found" {
        return Err(Error::tool(
            "apple_mail",
            format!("收件箱中未找到 ID 为 {} 的邮件", id),
        ));
    }

    let parts: Vec<&str> = raw.split("---SPLIT---").collect();
    if parts.len() < 4 {
        return Err(Error::tool(
            "apple_mail",
            format!("读取邮件返回格式异常：{}", raw),
        ));
    }

    Ok(serde_json::json!({
        "id": id,
        "sender": parts[0],
        "subject": parts[1],
        "date": parts[2],
        "content": parts[3].trim(),
    }))
}

/// 通过 Apple Mail 发送邮件或保存为草稿。
pub fn send_apple_mail(to: &str, subject: &str, body: &str, draft_only: bool) -> Result<String> {
    // 字符串防注入转义（替换单斜杠与双引号）
    let safe_to = to.replace('\\', "\\\\").replace('"', "\\\"");
    let safe_subj = subject.replace('\\', "\\\\").replace('"', "\\\"");
    let safe_body = body.replace('\\', "\\\\").replace('"', "\\\"");

    let action_line = if draft_only {
        "save newMsg\n    return \"draft_saved\""
    } else {
        "send newMsg\n    return \"sent\""
    };

    let script = format!(
        r#"
tell application "Mail"
    set newMsg to make new outgoing message with properties {{subject:"{safe_subj}", content:"{safe_body}", visible:false}}
    tell newMsg to make new to recipient at end of to recipients with properties {{address:"{safe_to}"}}
    {action_line}
end tell
"#
    );

    let res = run_apple_script(&script)?;
    Ok(res)
}

#[derive(Clone)]
pub struct MailListTool {
    pub connectors: Arc<crate::connectors::Connectors>,
}

#[async_trait]
impl ToolRunner for MailListTool {
    fn name(&self) -> &str {
        "mail_list"
    }

    fn description(&self) -> &str {
        "读取已连接邮箱收件箱的未读数与最新邮件列表（发件人、主题、时间、ID）；可用 since/until 按收件日期过滤。"
    }

    fn schema(&self) -> Value {
        serde_json::json!({
            "type": "object",
            "properties": {
                "unread_only": {
                    "type": "boolean",
                    "description": "是否只查询未读邮件，默认 true"
                },
                "limit": {
                    "type": "integer",
                    "description": "最多返回多少条邮件，默认 5，范围 1-30"
                },
                "since": {
                    "type": "string",
                    "description": "只返回该日期（含当日）之后收到的邮件，格式 YYYY-MM-DD，按本机本地日期"
                },
                "until": {
                    "type": "string",
                    "description": "只返回该日期（含当日）之前收到的邮件，格式 YYYY-MM-DD。查某一天用 since=until=同一天"
                }
            }
        })
    }

    async fn run(
        &self,
        _call_id: &str,
        params: Value,
        _signal: CancellationToken,
        _on_update: Arc<dyn Fn(String) + Send + Sync>,
    ) -> Result<ToolOutcome> {
        let unread_only = params
            .get("unread_only")
            .and_then(|v| v.as_bool())
            .unwrap_or(true);
        let limit = params
            .get("limit")
            .and_then(|v| v.as_u64())
            .map(|n| n as usize)
            .unwrap_or(5);
        let filter = MailDateFilter {
            since: parse_mail_date(params.get("since"))?,
            until: parse_mail_date(params.get("until"))?,
        };

        let connectors = Arc::clone(&self.connectors);
        let list = tokio::task::spawn_blocking(move || {
            list_connected_mail(&connectors, limit, unread_only, &filter)
        })
        .await
        .map_err(|e| Error::tool("mail_list", format!("后台任务失败：{e}")))??;

        let mut text = format!("当前未读邮件数：{} 封。\n", list.unread_count);
        if list.messages.is_empty() {
            text.push_str("收件箱中没有匹配的邮件。");
        } else {
            text.push_str("最新邮件列表：\n");
            for (i, m) in list.messages.iter().enumerate() {
                let status = if m.unread {
                    "【未读】"
                } else {
                    "【已读】"
                };
                text.push_str(&format!(
                    "{}. {} {} | 发件人: {} | 时间: {} (ID: {})\n",
                    i + 1,
                    status,
                    m.subject,
                    m.sender,
                    m.date,
                    m.id
                ));
            }
        }

        Ok(ToolOutcome {
            text,
            details: serde_json::to_value(&list)?,
            is_error: false,
        })
    }
}

/// 按当前已连接邮箱读列表；`mail_list` 工具与邮件卡补全共用这一入口，
/// 避免两处来源选择 / 认证 / 日期过滤漂移。调用方负责把它挪出 async 线程。
pub fn list_connected_mail(
    connectors: &crate::connectors::Connectors,
    limit: usize,
    unread_only: bool,
    filter: &MailDateFilter,
) -> Result<MailListResult> {
    let limit = limit.clamp(1, 30);
    match connectors.mail_source() {
        Some("mail") => fetch_apple_mail_list(limit, unread_only, filter),
        Some(source) => {
            let account = connectors
                .usable_remote_account(source)
                .ok_or_else(|| Error::tool("mail_list", "邮箱账号不在本机"))?;
            let creds = crate::connectors::oauth::load_credentials(source, &account.email)?
                .ok_or_else(|| Error::tool("mail_list", "邮箱凭据不在本机"))?;
            let (host, port) = crate::connectors::oauth::imap_host_for(source, &account);
            crate::connectors::oauth::imap_list(&creds, &host, port, limit, unread_only, filter)
        }
        None => Err(Error::tool("mail_list", "没有已连接的邮箱")),
    }
}

// ---------------------------------------------------------------------------
// Tool: mail_read
// ---------------------------------------------------------------------------

#[derive(Clone)]
pub struct MailReadTool {
    pub connectors: Arc<crate::connectors::Connectors>,
}

#[async_trait]
impl ToolRunner for MailReadTool {
    fn name(&self) -> &str {
        "mail_read"
    }

    fn description(&self) -> &str {
        "读取已连接邮箱中指定邮件 ID 的详细正文与发件信息。"
    }

    fn schema(&self) -> Value {
        serde_json::json!({
            "type": "object",
            "properties": {
                "id": {
                    "type": "string",
                    "description": "邮件唯一标识 ID"
                }
            },
            "required": ["id"]
        })
    }

    async fn run(
        &self,
        _call_id: &str,
        params: Value,
        _signal: CancellationToken,
        _on_update: Arc<dyn Fn(String) + Send + Sync>,
    ) -> Result<ToolOutcome> {
        let Some(id) = params.get("id").and_then(|v| v.as_str()) else {
            return Err(Error::tool("mail_read", "缺少必须参数 id"));
        };
        let id = id.to_string();
        let connectors = Arc::clone(&self.connectors);
        let details = tokio::task::spawn_blocking(move || {
            if id.starts_with("imap-") {
                let source = connectors
                    .mail_source()
                    .filter(|s| *s != "mail")
                    .ok_or_else(|| Error::tool("mail_read", "没有已连接的第三方邮箱"))?;
                let account = connectors
                    .usable_remote_account(source)
                    .ok_or_else(|| Error::tool("mail_read", "邮箱账号不在本机"))?;
                let creds = crate::connectors::oauth::load_credentials(source, &account.email)?
                    .ok_or_else(|| Error::tool("mail_read", "邮箱凭据不在本机"))?;
                let (host, port) = crate::connectors::oauth::imap_host_for(source, &account);
                crate::connectors::oauth::imap_read(&creds, &host, port, &id)
            } else {
                read_apple_mail(&id)
            }
        })
        .await
        .map_err(|e| Error::tool("mail_read", format!("后台任务失败：{e}")))??;
        let text = format!(
            "主题: {}\n发件人: {}\n时间: {}\n\n正文:\n{}",
            details["subject"].as_str().unwrap_or(""),
            details["sender"].as_str().unwrap_or(""),
            details["date"].as_str().unwrap_or(""),
            details["content"].as_str().unwrap_or("")
        );

        Ok(ToolOutcome {
            text,
            details,
            is_error: false,
        })
    }
}

// ---------------------------------------------------------------------------
// Tool: mail_send
// ---------------------------------------------------------------------------

#[derive(Clone)]
pub struct MailSendTool {
    pub connectors: Arc<crate::connectors::Connectors>,
}

#[async_trait]
impl ToolRunner for MailSendTool {
    fn name(&self) -> &str {
        "mail_send"
    }

    fn description(&self) -> &str {
        "通过已连接邮箱发送邮件或创建草稿。发信是 R2 敏感操作，需经过审批闸门确认。"
    }

    fn schema(&self) -> Value {
        serde_json::json!({
            "type": "object",
            "properties": {
                "to": {
                    "type": "string",
                    "description": "收件人邮箱地址"
                },
                "subject": {
                    "type": "string",
                    "description": "邮件主题"
                },
                "body": {
                    "type": "string",
                    "description": "邮件正文"
                },
                "draft_only": {
                    "type": "boolean",
                    "description": "若为 true，则仅保存为草稿，不直接发送（默认 false；第三方邮箱暂不支持草稿）"
                }
            },
            "required": ["to", "subject", "body"]
        })
    }

    async fn run(
        &self,
        _call_id: &str,
        params: Value,
        _signal: CancellationToken,
        _on_update: Arc<dyn Fn(String) + Send + Sync>,
    ) -> Result<ToolOutcome> {
        let to = params
            .get("to")
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .to_string();
        let subject = params
            .get("subject")
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .to_string();
        let body = params
            .get("body")
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .to_string();
        let draft_only = params
            .get("draft_only")
            .and_then(|v| v.as_bool())
            .unwrap_or(false);

        if to.trim().is_empty() {
            return Err(Error::tool("mail_send", "收件人地址不能为空"));
        }

        let connectors = Arc::clone(&self.connectors);
        let (res, via) = tokio::task::spawn_blocking({
            let to = to.clone();
            let subject = subject.clone();
            let body = body.clone();
            move || {
                let source = connectors
                    .mail_source()
                    .ok_or_else(|| Error::tool("mail_send", "没有已连接的邮箱"))?;
                if source == "mail" {
                    let res = send_apple_mail(&to, &subject, &body, draft_only)?;
                    return Ok::<_, Error>((res, "Apple Mail".to_string()));
                }
                if draft_only {
                    return Err(Error::tool(
                        "mail_send",
                        "第三方邮箱暂不支持草稿；请设 draft_only=false 直接发送",
                    ));
                }
                let account = connectors
                    .usable_remote_account(source)
                    .ok_or_else(|| Error::tool("mail_send", "邮箱账号不在本机"))?;
                let creds = crate::connectors::oauth::load_credentials(source, &account.email)?
                    .ok_or_else(|| Error::tool("mail_send", "邮箱凭据不在本机"))?;
                let (host, _port) = crate::connectors::oauth::imap_host_for(source, &account);
                let smtp_host = host.replacen("imap.", "smtp.", 1);
                let smtp_port = if source == "outlook" { 587 } else { 465 };
                let res = crate::connectors::oauth::smtp_send(
                    &creds, &smtp_host, smtp_port, &to, &subject, &body,
                )?;
                Ok((res, smtp_host))
            }
        })
        .await
        .map_err(|e| Error::tool("mail_send", format!("后台任务失败：{e}")))??;
        let text = if draft_only {
            format!("已成功为收件人 <{}> 创建邮件草稿：《{}》", to, subject)
        } else {
            format!("已成功通过 {} 发送邮件给 <{}>：《{}》", via, to, subject)
        };

        Ok(ToolOutcome {
            text,
            details: serde_json::json!({
                "to": to,
                "subject": subject,
                "draft_only": draft_only,
                "result": res,
                "via": via,
            }),
            is_error: false,
        })
    }
}

/// 导出 Mail 相关工具集合。
pub fn mail_toolset(connectors: Arc<crate::connectors::Connectors>) -> Vec<Arc<dyn ToolRunner>> {
    vec![
        Arc::new(MailListTool {
            connectors: Arc::clone(&connectors),
        }),
        Arc::new(MailReadTool {
            connectors: Arc::clone(&connectors),
        }),
        Arc::new(MailSendTool { connectors }),
    ]
}
