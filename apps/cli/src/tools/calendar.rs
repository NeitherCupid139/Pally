//! Apple Calendar 原生连接器（macOS AppleScript 方案）。
//!
//! 契约：
//! - 读取当天 00:00 至 23:59:59 期间由系统 Calendar.app 记录的日程；
//! - 使用异步子进程并配置严格超时（默认 3 秒），避免未授权或弹窗导致服务挂死；
//! - 返回结构化的 `CalendarEventSummary` 列表；
//! - `calendar_add` 是本模块唯一的写入口：R2（`calendar.write`），逐次审批，
//!   不可自动重试（G-3）；目标日历缺省取第一个，结果回显实际写入目标。

use crate::engine::{ToolOutcome, ToolRunner};
use crate::error::{Error, Result};
use chrono::{Datelike, Timelike};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::sync::Arc;
use std::time::Duration;
use tokio_util::sync::CancellationToken;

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

/// `calendar_add` 的结果：只回显实际写入的目标与时间，不落正文。
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CalendarAddResult {
    pub added: bool,
    pub title: String,
    pub calendar: String,
    pub start: String,
    pub end: String,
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
            // 同 reminders：超时后必须真杀子进程，否则 osascript 变孤儿。
            .kill_on_drop(true)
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

/// `calendar_today`：按需查今天的日程（只读）。
#[derive(Clone, Default)]
pub struct CalendarTodayTool;

#[async_trait::async_trait]
impl ToolRunner for CalendarTodayTool {
    fn name(&self) -> &str {
        "calendar_today"
    }

    fn description(&self) -> &str {
        "查询 Apple 日历今天（本地时区 00:00–24:00）的日程：标题、起止时间、地点、所在日历。"
    }

    fn schema(&self) -> Value {
        serde_json::json!({
            "type": "object",
            "properties": {
                "limit": {
                    "type": "integer",
                    "description": "最多列出多少条，默认 20，范围 1-30"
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
        let r = fetch_today_calendar_events(limit).await?;
        let text = if r.events.is_empty() {
            "今天没有日程。".to_string()
        } else {
            let lines: Vec<String> = r
                .events
                .iter()
                .map(|e| {
                    let loc = e.location.as_deref().unwrap_or("无地点");
                    format!(
                        "「{}」{} – {}（{}，{}）",
                        e.title, e.start, e.end, loc, e.calendar
                    )
                })
                .collect();
            format!(
                "今天共 {} 个日程，列出 {} 个：\n{}",
                r.count,
                r.events.len(),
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

/// 在指定日历新建一个日程事件。
///
/// `start_ms` / `end_ms` 为 epoch 毫秒。AppleScript 侧用 `current date` +
/// 逐分量赋值构造日期，避免 locale 依赖的文本解析。目标日历不存在时报错。
pub async fn add_apple_calendar_event(
    title: &str,
    start_ms: i64,
    end_ms: i64,
    calendar: Option<&str>,
    location: Option<&str>,
) -> Result<CalendarAddResult> {
    if end_ms <= start_ms {
        return Err(Error::tool(
            "calendar_add",
            format!("结束时间（{end_ms}）必须晚于开始时间（{start_ms}）"),
        ));
    }
    let to_local = |ms: i64| -> Result<chrono::DateTime<chrono::Local>> {
        chrono::DateTime::from_timestamp_millis(ms)
            .map(|d| d.into())
            .ok_or_else(|| Error::tool("calendar_add", format!("时间不合法：{ms}")))
    };
    let s: chrono::DateTime<chrono::Local> = to_local(start_ms)?;
    let e: chrono::DateTime<chrono::Local> = to_local(end_ms)?;
    // AppleScript 逐分量赋值的顺序坑：先改 year/month/day 再改时分秒——
    // current date 带着今天的时分秒，若先改时分秒再改日期，跨月时会撞上
    // 不存在的日期（如 1 月 31 日改成 2 月时变成 3 月 3 日）。
    let date_block = |d: &chrono::DateTime<chrono::Local>| {
        format!(
            "set year of d to {}\n    set month of d to {}\n    set day of d to {}\n    set hours of d to {}\n    set minutes of d to {}\n    set seconds of d to {}",
            d.year(),
            d.month() as u8,
            d.day(),
            d.hour(),
            d.minute(),
            d.second()
        )
    };
    let safe_title = as_escape(title);
    let safe_loc = location.map(as_escape).unwrap_or_default();
    let loc_prop = if location.is_some() {
        format!(r#", location:"{safe_loc}""#)
    } else {
        String::new()
    };
    let (cal_line, cal_name) = match calendar {
        Some(c) => {
            let safe = as_escape(c);
            (
                format!("set targetCal to first calendar whose name is \"{safe}\""),
                c.to_string(),
            )
        }
        None => (
            "set targetCal to first calendar".to_string(),
            "（第一个日历）".to_string(),
        ),
    };
    let script = format!(
        r#"
tell application "Calendar"
    {cal_line}
    set d1 to current date
    {s_block}
    set d2 to current date
    {e_block}
    tell targetCal
        make new event at end with properties {{summary:"{safe_title}", start date:d1, end date:d2{loc_prop}}}
    end tell
    return "added"
end tell
"#,
        s_block = date_block(&s),
        e_block = date_block(&e),
    );
    run_script_with_timeout(&script, 10).await?;
    Ok(CalendarAddResult {
        added: true,
        title: title.to_string(),
        calendar: cal_name,
        start: s.format("%Y-%m-%d %H:%M").to_string(),
        end: e.format("%Y-%m-%d %H:%M").to_string(),
    })
}

/// `calendar_add`：新建日程（R2 写操作，走审批闸门）。
#[derive(Clone, Default)]
pub struct CalendarAddTool;

#[async_trait::async_trait]
impl ToolRunner for CalendarAddTool {
    fn name(&self) -> &str {
        "calendar_add"
    }

    fn description(&self) -> &str {
        "在 Apple 日历里新建一个日程：标题、开始与结束时间必填（ISO 8601），可选指定日历与地点。"
    }

    fn schema(&self) -> Value {
        serde_json::json!({
            "type": "object",
            "properties": {
                "title": { "type": "string", "description": "日程标题" },
                "start": { "type": "string", "description": "开始时间，ISO 8601（如 2026-11-11T10:00:00+08:00）" },
                "end": { "type": "string", "description": "结束时间，ISO 8601；缺省为开始后 30 分钟" },
                "calendar": { "type": "string", "description": "目标日历名；缺省取第一个日历" },
                "location": { "type": "string", "description": "地点（可选）" }
            },
            "required": ["title", "start"]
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
            .ok_or_else(|| Error::tool("calendar_add", "缺少 title（日程标题）"))?
            .trim();
        if title.is_empty() {
            return Err(Error::tool("calendar_add", "日程标题不能为空"));
        }
        let parse = |key: &str, raw: &str| -> Result<i64> {
            chrono::DateTime::parse_from_rfc3339(raw)
                .map(|d| d.timestamp_millis())
                .map_err(|e| {
                    Error::tool(
                        "calendar_add",
                        format!("{key}「{raw}」解析失败（要 ISO 8601，如 2026-11-11T10:00:00+08:00）：{e}"),
                    )
                })
        };
        let start_raw = params["start"]
            .as_str()
            .ok_or_else(|| Error::tool("calendar_add", "缺少 start（开始时间，ISO 8601）"))?
            .trim();
        let start_ms = parse("start", start_raw)?;
        let end_ms = match params["end"].as_str() {
            Some(s) if !s.trim().is_empty() => parse("end", s.trim())?,
            _ => start_ms + 30 * 60 * 1000,
        };
        let calendar = params["calendar"].as_str().map(str::to_string);
        let location = params["location"].as_str().map(str::to_string);
        let r = add_apple_calendar_event(
            title,
            start_ms,
            end_ms,
            calendar.as_deref(),
            location.as_deref(),
        )
        .await?;
        let text = format!(
            "已添加日程「{}」{} – {}（{}）。",
            r.title, r.start, r.end, r.calendar
        );
        Ok(ToolOutcome {
            text,
            details: serde_json::to_value(&r).unwrap_or(Value::Null),
            is_error: false,
        })
    }
}
