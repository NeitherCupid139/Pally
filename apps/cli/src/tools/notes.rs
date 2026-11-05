//! Apple Notes 原生连接器（macOS AppleScript 方案，P1.12 按需取）。
//!
//! 契约：
//! - 只在用户让助理查时读一次最近备忘录（标题 / 摘要前 160 字 / 文件夹 / 修改时间），
//!   **不做后台轮询、不做首页卡数据源**；
//! - Notes 没有公开同步 API（ROADMAP P1.12 余项口径），本连接器只走本机
//!   AppleScript，超时多半是未授予自动化权限，如实报错。

use async_trait::async_trait;

use crate::engine::{ToolOutcome, ToolRunner};
use crate::error::{Error, Result};
use serde_json::Value;
use std::sync::Arc;
use tokio_util::sync::CancellationToken;

#[derive(Debug, Clone, serde::Serialize, serde::Deserialize)]
pub struct NoteItem {
    pub title: String,
    pub snippet: String,
    pub folder: String,
    pub modified: String,
}

#[derive(Debug, Clone, serde::Serialize, serde::Deserialize)]
pub struct NoteListResult {
    pub count: usize,
    pub notes: Vec<NoteItem>,
}

/// 近 `days` 天修改过的备忘录。
pub async fn fetch_recent_notes(days: usize, limit: usize) -> Result<NoteListResult> {
    let days = days.clamp(1, 30);
    let limit = limit.clamp(1, 20);
    let script = format!(
        r#"
on jsonEscape(t)
    set AppleScript's text item delimiters to "\\"
    set parts to text items of t
    set AppleScript's text item delimiters to "\\\\"
    set t to parts as string
    set AppleScript's text item delimiters to "\""
    set parts to text items of t
    set AppleScript's text item delimiters to "\\\""
    set t to parts as string
    set AppleScript's text item delimiters to linefeed
    set parts to text items of t
    set AppleScript's text item delimiters to "\\n"
    set t to parts as string
    set AppleScript's text item delimiters to return
    set parts to text items of t
    set AppleScript's text item delimiters to "\\n"
    set t to parts as string
    set AppleScript's text item delimiters to ""
    return t
end jsonEscape

tell application "Notes"
    set cutoff to (current date) - {days} * 86400
    set matches to notes whose modification date > cutoff
    set mcount to count of matches
    set cap to {limit}
    if mcount < cap then set cap to mcount
    set outList to {{}}
    repeat with i from 1 to cap
        set n to item i of matches
        set nTitle to my jsonEscape(name of n)
        -- 锁定的备忘录取不到 plaintext、无文件夹的条目取不到 container：都兜底。
        set nBody to ""
        try
            set nBody to plaintext of n
        end try
        if (length of nBody) > 160 then set nBody to text 1 thru 160 of nBody
        set nBody to my jsonEscape(nBody)
        set nFolder to "?"
        try
            set nFolder to my jsonEscape(name of container of n)
        end try
        set nMod to (modification date of n) as «class isot» as string
        copy "{{\"title\":\"" & nTitle & "\",\"snippet\":\"" & nBody & "\",\"folder\":\"" & nFolder & "\",\"modified\":\"" & nMod & "\"}}" to end of outList
    end repeat
    set AppleScript's text item delimiters to ","
    set outText to outList as string
    set AppleScript's text item delimiters to ""
    return "{{\"count\":" & mcount & ",\"notes\":[" & outText & "]}}"
end tell
"#
    );

    let raw = crate::tools::calendar::run_script_with_timeout(&script, 12).await?;
    let parsed: NoteListResult = serde_json::from_str(&raw).map_err(|e| {
        Error::tool(
            "notes_list",
            format!("备忘录数据反序列化失败：{e}，原文：{raw}"),
        )
    })?;
    Ok(parsed)
}

/// `notes_list`：按需查最近修改的备忘录。
#[derive(Clone, Default)]
pub struct NotesListTool;

#[async_trait]
impl ToolRunner for NotesListTool {
    fn name(&self) -> &str {
        "notes_list"
    }

    fn description(&self) -> &str {
        "查询 Apple 备忘录最近修改的条目：标题、正文摘要（前 160 字）、所在文件夹与修改时间。"
    }

    fn schema(&self) -> Value {
        serde_json::json!({
            "type": "object",
            "properties": {
                "days": {
                    "type": "integer",
                    "description": "回看天数 1-30，默认 7"
                },
                "limit": {
                    "type": "integer",
                    "description": "最多列出多少条，默认 10，范围 1-20"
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
        let days = params["days"].as_u64().unwrap_or(7) as usize;
        let limit = params["limit"].as_u64().unwrap_or(10) as usize;
        let r = fetch_recent_notes(days, limit).await?;
        let text = if r.notes.is_empty() {
            format!("备忘录最近 {days} 天没有修改过的条目。")
        } else {
            let lines: Vec<String> = r
                .notes
                .iter()
                .map(|n| {
                    let mut l = format!("「{}」（{}，{}）", n.title, n.folder, n.modified);
                    if !n.snippet.is_empty() {
                        l.push_str(&format!("\n  {}", n.snippet.replace("\\n", " ")));
                    }
                    l
                })
                .collect();
            format!(
                "备忘录最近 {} 天修改过 {} 条：\n{}",
                days,
                r.count,
                lines.join("\n")
            )
        };
        Ok(ToolOutcome {
            text,
            details: serde_json::to_value(&r).unwrap_or(Value::Null),
            is_error: false,
            terminate: false,
        })
    }
}
