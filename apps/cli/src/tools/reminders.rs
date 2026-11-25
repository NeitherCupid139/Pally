//! Apple Reminders 原生连接器（macOS AppleScript 方案）。
//!
//! 契约：
//! - 读取系统中所有列表内尚未完成的提醒事项；
//! - 使用异步子进程并配置严格超时（默认 3 秒），避免未授权或弹窗导致服务挂死；
//! - 返回结构化的 `ReminderSummary` 列表；
//! - `reminder_add` 是本模块唯一的写入口：R2（`connector.write`），逐次审批，
//!   不可自动重试（G-3）；目标列表缺省取第一个，结果回显实际写入目标。

use crate::engine::{ToolOutcome, ToolRunner};
use crate::error::{Error, Result};
use chrono::{Datelike, Timelike};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::sync::Arc;
use std::time::Duration;
use tokio_util::sync::CancellationToken;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ReminderSummary {
    pub id: String,
    pub title: String,
    pub due: Option<String>,
    pub priority: u32,
    pub list: String,
    pub completed: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RemindersListResult {
    pub total_pending: usize,
    pub items: Vec<ReminderSummary>,
}

/// `reminder_add` 的结果：只回显实际写入的目标与时间，不落正文。
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ReminderAddResult {
    pub added: bool,
    pub title: String,
    pub list: String,
    /// 本地时区的到期时间字符串；未设置到期时间为 `None`。
    pub due: Option<String>,
}

/// 字符串防注入转义（替换单斜杠与双引号；与 mail 工具同一手法）。
pub fn as_escape(s: &str) -> String {
    s.replace('\\', "\\\\").replace('"', "\\\"")
}

/// 执行一段 AppleScript，并在指定超时时间内返回结果；超时则杀死子进程。
pub async fn run_script_with_timeout(script: &str, timeout_secs: u64) -> Result<String> {
    #[cfg(target_os = "macos")]
    {
        let child = tokio::process::Command::new("/usr/bin/osascript")
            .arg("-e")
            .arg(script)
            .stdout(std::process::Stdio::piped())
            .stderr(std::process::Stdio::piped())
            // 超时分支 drop 的是 `wait_with_output()` 的 future，`Child` 会跟着被
            // drop；没有 kill_on_drop 就只被 drop 不被杀，osascript 变孤儿进程
            // （TCC 弹窗 / 目标 app 无响应时正好会无限挂起）。
            .kill_on_drop(true)
            .spawn()
            .map_err(|e| Error::tool("apple_reminders", format!("启动 osascript 失败：{e}")))?;

        match tokio::time::timeout(Duration::from_secs(timeout_secs), child.wait_with_output())
            .await
        {
            Ok(Ok(output)) => {
                if !output.status.success() {
                    let stderr = String::from_utf8_lossy(&output.stderr);
                    return Err(Error::tool(
                        "apple_reminders",
                        format!("AppleScript 执行失败：{}", stderr.trim()),
                    ));
                }
                Ok(String::from_utf8_lossy(&output.stdout).trim().to_string())
            }
            Ok(Err(e)) => Err(Error::tool(
                "apple_reminders",
                format!("等待子进程失败：{e}"),
            )),
            Err(_) => Err(Error::tool(
                "apple_reminders",
                "读取系统提醒事项超时（可能需要授予终端或宿主权限）",
            )),
        }
    }

    #[cfg(not(target_os = "macos"))]
    {
        let _ = (script, timeout_secs);
        Err(Error::tool(
            "apple_reminders",
            "系统提醒事项连接器仅支持 macOS",
        ))
    }
}

/// `reminders_list`：按需查未完成的提醒事项（只读）。
#[derive(Clone, Default)]
pub struct RemindersListTool;

#[async_trait::async_trait]
impl ToolRunner for RemindersListTool {
    fn name(&self) -> &str {
        "reminders_list"
    }

    fn description(&self) -> &str {
        "查询 Apple 提醒事项中未完成的条目：标题、到期时间、优先级、所在列表。"
    }

    fn schema(&self) -> Value {
        serde_json::json!({
            "type": "object",
            "properties": {
                "limit": {
                    "type": "integer",
                    "description": "最多列出多少条，默认 20，范围 1-50"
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
        let limit = params["limit"].as_u64().unwrap_or(20) as usize;
        let r = fetch_apple_reminders(limit).await?;
        let text = if r.items.is_empty() {
            format!(
                "提醒事项没有未完成的条目（共 {} 个列表）。",
                r.total_pending
            )
        } else {
            let lines: Vec<String> = r
                .items
                .iter()
                .map(|i| match &i.due {
                    Some(d) => format!("「{}」（{}，{}）", i.title, i.list, d),
                    None => format!("「{}」（{}，无到期时间）", i.title, i.list),
                })
                .collect();
            format!(
                "未完成的提醒事项共 {} 条，列出 {} 条：\n{}",
                r.total_pending,
                r.items.len(),
                lines.join("\n")
            )
        };
        Ok(ToolOutcome {
            text,
            details: serde_json::to_value(&r).unwrap_or(Value::Null),
            is_error: false,
        })
    }
}

/// 在指定列表末尾新建一条提醒事项。
///
/// `due_ms` 为 epoch 毫秒（可空）。AppleScript 侧用 `current date` + 逐分量
/// 赋值构造日期，避免 locale 依赖的文本解析。目标列表不存在时报错，不静默
/// 落到别的列表。
pub async fn add_apple_reminder(
    title: &str,
    list: Option<&str>,
    due_ms: Option<i64>,
) -> Result<ReminderAddResult> {
    let safe_title = as_escape(title);
    let (list_line, list_name) = match list {
        Some(l) => {
            let safe = as_escape(l);
            (
                format!(
                    "set targetList to first list whose name is \"{safe}\"\n    if targetList is missing value then error \"列表 {safe} 不存在\""
                ),
                l.to_string(),
            )
        }
        None => (
            "set targetList to first list".to_string(),
            "（第一个列表）".to_string(),
        ),
    };
    let due_block = match due_ms {
        Some(ms) => {
            // chrono 把毫秒折成 UTC 分量；提醒事项按本地时区显示，所以先转
            // Local 再逐分量赋值（与用户在 App 里看到的时刻一致）。
            let d = chrono::DateTime::from_timestamp_millis(ms)
                .ok_or_else(|| Error::tool("apple_reminders", format!("到期时间不合法：{ms}")))?;
            let l: chrono::DateTime<chrono::Local> = d.into();
            format!(
                "set d to current date\n    set hours of d to {}\n    set minutes of d to {}\n    set seconds of d to {}\n    set day of d to {}\n    set month of d to {}\n    set year of d to {}\n    set due date of newRem to d",
                l.hour(),
                l.minute(),
                l.second(),
                l.day(),
                l.month() as u8,
                l.year()
            )
        }
        None => String::new(),
    };
    let script = format!(
        r#"
tell application "Reminders"
    {list_line}
    tell targetList
        set newRem to make new reminder at end with properties {{name:"{safe_title}"}}
    end tell
    {due_block}
    return "added"
end tell
"#
    );
    run_script_with_timeout(&script, 10).await?;
    Ok(ReminderAddResult {
        added: true,
        title: title.to_string(),
        list: list_name,
        due: due_ms
            .and_then(chrono::DateTime::from_timestamp_millis)
            .map(|d| {
                let l: chrono::DateTime<chrono::Local> = d.into();
                l.format("%Y-%m-%d %H:%M").to_string()
            }),
    })
}

/// `reminder_add`：新建一条提醒事项（R2 写操作，走审批闸门）。
#[derive(Clone, Default)]
pub struct ReminderAddTool;

#[async_trait::async_trait]
impl ToolRunner for ReminderAddTool {
    fn name(&self) -> &str {
        "reminder_add"
    }

    fn description(&self) -> &str {
        "在 Apple 提醒事项里新建一条提醒：标题必填，可选指定列表与到期时间（ISO 8601）。"
    }

    fn schema(&self) -> Value {
        serde_json::json!({
            "type": "object",
            "properties": {
                "title": { "type": "string", "description": "提醒标题" },
                "list": { "type": "string", "description": "目标列表名；缺省取第一个列表" },
                "due": { "type": "string", "description": "到期时间，ISO 8601（如 2026-11-11T10:00:00+08:00）" }
            },
            "required": ["title"]
        })
    }

    async fn run(
        &self,
        _call_id: &str,
        params: Value,
        _signal: CancellationToken,
        _on_update: Arc<dyn Fn(String) + Send + Sync>,
    ) -> Result<ToolOutcome> {
        let title = params["title"]
            .as_str()
            .ok_or_else(|| Error::tool("reminder_add", "缺少 title（提醒标题）"))?
            .trim();
        if title.is_empty() {
            return Err(Error::tool("reminder_add", "提醒标题不能为空"));
        }
        let list = params["list"].as_str().map(str::to_string);
        let due_ms = match params["due"].as_str() {
            Some(s) if !s.trim().is_empty() => {
                let d = chrono::DateTime::parse_from_rfc3339(s.trim()).map_err(|e| {
                    Error::tool(
                        "reminder_add",
                        format!("到期时间「{s}」解析失败（要 ISO 8601，如 2026-11-11T10:00:00+08:00）：{e}"),
                    )
                })?;
                Some(d.timestamp_millis())
            }
            _ => None,
        };
        let r = add_apple_reminder(title, list.as_deref(), due_ms).await?;
        let text = match &r.due {
            Some(d) => format!("已添加提醒「{}」（{}，{} 到期）。", r.title, r.list, d),
            None => format!("已添加提醒「{}」（{}）。", r.title, r.list),
        };
        Ok(ToolOutcome {
            text,
            details: serde_json::to_value(&r).unwrap_or(Value::Null),
            is_error: false,
        })
    }
}

/// 获取系统提醒事项中未完成的项目。
pub async fn fetch_apple_reminders(limit: usize) -> Result<RemindersListResult> {
    let limit = limit.clamp(1, 50);
    let script = format!(
        r#"
tell application "Reminders"
    set outList to {{}}
    set totalPending to 0
    
    repeat with aList in lists
        set listName to name of aList
        set rems to (reminders of aList whose completed is false)
        repeat with r in rems
            set totalPending to totalPending + 1
            if (count of outList) < {limit} then
                set rId to id of r as string
                set rName to name of r
                set rDue to ""
                try
                    if due date of r is not missing value then
                        set rDue to (due date of r as «class isot» as string)
                    end if
                end try
                set rPrio to priority of r as integer
                
                -- 转义双引号
                set AppleScript's text item delimiters to "\""
                set nParts to text items of rName
                set AppleScript's text item delimiters to "\\\""
                set rName to nParts as string
                set lParts to text items of listName
                set listName to lParts as string
                set AppleScript's text item delimiters to ""
                
                set itemStr to "{{\"id\":\"" & rId & "\",\"title\":\"" & rName & "\",\"due\":\"" & rDue & "\",\"priority\":" & rPrio & ",\"list\":\"" & listName & "\",\"completed\":false}}"
                copy itemStr to end of outList
            end if
        end repeat
    end repeat
    
    set AppleScript's text item delimiters to ","
    set outText to outList as string
    set AppleScript's text item delimiters to ""
    return "{{\"total_pending\":" & totalPending & ",\"items\":[" & outText & "]}}"
end tell
"#
    );

    let raw = run_script_with_timeout(&script, 3).await?;
    let parsed: RemindersListResult = serde_json::from_str(&raw).map_err(|e| {
        Error::tool(
            "apple_reminders",
            format!("提醒事项数据反序列化失败：{e}，原文：{raw}"),
        )
    })?;
    Ok(parsed)
}
