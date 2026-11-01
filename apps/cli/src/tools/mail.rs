//! Apple Mail 原生连接器与工具集（macOS AppleScript 方案）。
//!
//! 架构契约（`docs/ARCHITECTURE.md` §3.2）：
//! - 工具统一走 `ToolRunner` 特型，执行前由 Policy Engine 拦截；
//! - `mail_list` 与 `mail_read` 属于 R0 只读操作；
//! - `mail_send` 属于 R2（对外发送通信，默认停在审批闸门由用户确认）。

use std::sync::Arc;

use async_trait::async_trait;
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

/// 执行一段 AppleScript 并返回标准输出。
pub fn run_apple_script(script: &str) -> Result<String> {
    #[cfg(target_os = "macos")]
    {
        let output = std::process::Command::new("/usr/bin/osascript")
            .arg("-e")
            .arg(script)
            .output()?;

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

/// 把 AppleScript 子进程调用（可达秒级）挪出 tokio worker 线程。
async fn blocking_script<T, F>(f: F) -> Result<T>
where
    T: Send + 'static,
    F: FnOnce() -> Result<T> + Send + 'static,
{
    tokio::task::spawn_blocking(f)
        .await
        .map_err(|e| Error::tool("apple_mail", format!("后台线程失败：{e}")))?
}

/// 获取 Apple Mail 收件箱的未读数与邮件列表。
pub fn fetch_apple_mail_list(limit: usize, unread_only: bool) -> Result<MailListResult> {
    let limit = limit.clamp(1, 30);
    let filter = if unread_only {
        "whose read status is false"
    } else {
        ""
    };

    let script = format!(
        r#"
tell application "Mail"
    set totalUnread to count of (messages of inbox whose read status is false)
    set msgs to (messages of inbox {filter})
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

// ---------------------------------------------------------------------------
// Tool: mail_list
// ---------------------------------------------------------------------------

pub struct MailListTool;

#[async_trait]
impl ToolRunner for MailListTool {
    fn name(&self) -> &str {
        "mail_list"
    }

    fn description(&self) -> &str {
        "读取系统邮件（Apple Mail）收件箱的未读数与最新邮件列表（发件人、主题、时间、ID）。"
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

        let list = blocking_script(move || fetch_apple_mail_list(limit, unread_only)).await?;
        let mut text = format!("Apple Mail 当前未读邮件数：{} 封。\n", list.unread_count);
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
            terminate: false,
        })
    }
}

// ---------------------------------------------------------------------------
// Tool: mail_read
// ---------------------------------------------------------------------------

pub struct MailReadTool;

#[async_trait]
impl ToolRunner for MailReadTool {
    fn name(&self) -> &str {
        "mail_read"
    }

    fn description(&self) -> &str {
        "读取 Apple Mail 中指定邮件 ID 的详细正文与发件信息。"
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
        let details = blocking_script(move || read_apple_mail(&id)).await?;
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
            terminate: false,
        })
    }
}

// ---------------------------------------------------------------------------
// Tool: mail_send
// ---------------------------------------------------------------------------

pub struct MailSendTool;

#[async_trait]
impl ToolRunner for MailSendTool {
    fn name(&self) -> &str {
        "mail_send"
    }

    fn description(&self) -> &str {
        "通过 Apple Mail 发送邮件或创建草稿。发信是 R2 敏感操作，需经过审批闸门确认。"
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
                    "description": "若为 true，则仅保存为 Apple Mail 草稿，不直接发送（默认 false）"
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

        let res = blocking_script({
            let to = to.clone();
            let subject = subject.clone();
            let body = body.clone();
            move || send_apple_mail(&to, &subject, &body, draft_only)
        })
        .await?;
        let text = if draft_only {
            format!("已成功为收件人 <{}> 创建邮件草稿：《{}》", to, subject)
        } else {
            format!("已成功通过 Apple Mail 发送邮件给 <{}>：《{}》", to, subject)
        };

        Ok(ToolOutcome {
            text,
            details: serde_json::json!({
                "to": to,
                "subject": subject,
                "draft_only": draft_only,
                "result": res,
            }),
            is_error: false,
            terminate: false,
        })
    }
}

/// 导出 Mail 相关工具集合。
pub fn mail_toolset() -> Vec<Arc<dyn ToolRunner>> {
    vec![
        Arc::new(MailListTool),
        Arc::new(MailReadTool),
        Arc::new(MailSendTool),
    ]
}
