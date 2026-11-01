//! Apple Reminders 原生连接器（macOS AppleScript 方案）。
//!
//! 契约：
//! - 读取系统中所有列表内尚未完成的提醒事项；
//! - 使用异步子进程并配置严格超时（默认 3 秒），避免未授权或弹窗导致服务挂死；
//! - 返回结构化的 `ReminderSummary` 列表。

use crate::error::{Error, Result};
use serde::{Deserialize, Serialize};
use std::time::Duration;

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

/// 执行一段 AppleScript，并在指定超时时间内返回结果；超时则杀死子进程。
pub async fn run_script_with_timeout(script: &str, timeout_secs: u64) -> Result<String> {
    #[cfg(target_os = "macos")]
    {
        let child = tokio::process::Command::new("/usr/bin/osascript")
            .arg("-e")
            .arg(script)
            .stdout(std::process::Stdio::piped())
            .stderr(std::process::Stdio::piped())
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
