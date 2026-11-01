//! Apple Calendar 原生连接器（macOS AppleScript 方案）。
//!
//! 契约：
//! - 读取当天 00:00 至 23:59:59 期间由系统 Calendar.app 记录的日程；
//! - 使用异步子进程并配置严格超时（默认 3 秒），避免未授权或弹窗导致服务挂死；
//! - 返回结构化的 `CalendarEventSummary` 列表。

use crate::error::{Error, Result};
use serde::{Deserialize, Serialize};
use std::time::Duration;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CalendarEventSummary {
    pub id: String,
    pub title: String,
    pub start: String,
    pub end: String,
    pub location: Option<String>,
    pub calendar: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CalendarListResult {
    pub count: usize,
    pub events: Vec<CalendarEventSummary>,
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
            .map_err(|e| Error::tool("apple_calendar", format!("启动 osascript 失败：{e}")))?;

        match tokio::time::timeout(Duration::from_secs(timeout_secs), child.wait_with_output())
            .await
        {
            Ok(Ok(output)) => {
                if !output.status.success() {
                    let stderr = String::from_utf8_lossy(&output.stderr);
                    return Err(Error::tool(
                        "apple_calendar",
                        format!("AppleScript 执行失败：{}", stderr.trim()),
                    ));
                }
                Ok(String::from_utf8_lossy(&output.stdout).trim().to_string())
            }
            Ok(Err(e)) => Err(Error::tool(
                "apple_calendar",
                format!("等待子进程失败：{e}"),
            )),
            Err(_) => Err(Error::tool(
                "apple_calendar",
                "读取系统日历超时（可能需要授予终端或宿主权限）",
            )),
        }
    }

    #[cfg(not(target_os = "macos"))]
    {
        let _ = (script, timeout_secs);
        Err(Error::tool("apple_calendar", "系统日历连接器仅支持 macOS"))
    }
}

/// 获取系统日历中今日的事件列表。
pub async fn fetch_today_calendar_events(limit: usize) -> Result<CalendarListResult> {
    let limit = limit.clamp(1, 30);
    let script = format!(
        r#"
tell application "Calendar"
    set todayStart to current date
    set hours of todayStart to 0
    set minutes of todayStart to 0
    set seconds of todayStart to 0
    set todayEnd to todayStart + (24 * 60 * 60)
    set outList to {{}}
    set totalCount to 0
    
    repeat with aCal in calendars
        set calName to name of aCal
        set evs to (events of aCal whose start date >= todayStart and start date < todayEnd)
        repeat with e in evs
            set totalCount to totalCount + 1
            if (count of outList) < {limit} then
                set eId to id of e as string
                set eTitle to summary of e
                set eStart to start date of e as «class isot» as string
                set eEnd to end date of e as «class isot» as string
                set eLoc to ""
                try
                    if location of e is not missing value then
                        set eLoc to location of e as string
                    end if
                end try
                
                -- 转义双引号
                set AppleScript's text item delimiters to "\""
                set tParts to text items of eTitle
                set AppleScript's text item delimiters to "\\\""
                set eTitle to tParts as string
                set lParts to text items of eLoc
                set eLoc to lParts as string
                set cParts to text items of calName
                set calName to cParts as string
                set AppleScript's text item delimiters to ""
                
                set itemStr to "{{\"id\":\"" & eId & "\",\"title\":\"" & eTitle & "\",\"start\":\"" & eStart & "\",\"end\":\"" & eEnd & "\",\"location\":\"" & eLoc & "\",\"calendar\":\"" & calName & "\"}}"
                copy itemStr to end of outList
            end if
        end repeat
    end repeat
    
    set AppleScript's text item delimiters to ","
    set outText to outList as string
    set AppleScript's text item delimiters to ""
    return "{{\"count\":" & totalCount & ",\"events\":[" & outText & "]}}"
end tell
"#
    );

    let raw = run_script_with_timeout(&script, 3).await?;
    let parsed: CalendarListResult = serde_json::from_str(&raw).map_err(|e| {
        Error::tool(
            "apple_calendar",
            format!("日历数据反序列化失败：{e}，原文：{raw}"),
        )
    })?;
    Ok(parsed)
}
