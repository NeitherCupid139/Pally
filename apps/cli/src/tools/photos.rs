//! Apple Photos 原生连接器（macOS AppleScript 方案，P1.12 按需取）。
//!
//! 契约：
//! - 只在用户让助理查时发起一次只读 AppleScript，**不做后台轮询、不做首页卡数据源**；
//! - 只取元数据（文件名 / 库总量），**不读取、不导出图像内容**；
//! - 已知取舍：Photos AppleScript 的逐项属性访问实测 ~0.6–0.9 秒/项（macOS 26、
//!   本机 4920 项库采样），`whose date` 比较直接报 -1700，Spotlight 不索引库内
//!   文件——所以本工具只给「最近导入的 N 张文件名 + 库总数」，不承诺逐张日期；
//! - 失败如实报错（超时多半是未授予自动化权限），不编造数据。

use async_trait::async_trait;

use crate::engine::{ToolOutcome, ToolRunner};
use crate::error::{Error, Result};
use serde_json::Value;
use std::sync::Arc;
use tokio_util::sync::CancellationToken;

#[derive(Debug, Clone, serde::Serialize, serde::Deserialize)]
pub struct PhotoRecentResult {
    /// 资料库照片总数。
    pub total: usize,
    /// 最近导入的照片文件名（按导入时间旧→新，本表是末尾 N 张）。
    pub filenames: Vec<String>,
}

/// 最近导入的照片文件名（复用日历连接器的带超时 AppleScript 执行器）。
pub async fn fetch_recent_photos(limit: usize) -> Result<PhotoRecentResult> {
    let limit = limit.clamp(1, 10);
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
    set AppleScript's text item delimiters to ""
    return t
end jsonEscape

tell application "Photos"
    set total to count of media items
    set n to {limit}
    if total < n then set n to total
    set outList to {{}}
    -- 负区间一次批量取（media items 按导入时间旧→新排列，末尾即最新）。
    if n > 0 then
        set names to filename of media items (-1 * n) thru -1
        repeat with fname in names
            copy "\"" & my jsonEscape((contents of fname) as string) & "\"" to end of outList
        end repeat
    end if
    set AppleScript's text item delimiters to ","
    set outText to outList as string
    set AppleScript's text item delimiters to ""
    return "{{\"total\":" & total & ",\"filenames\":[" & outText & "]}}"
end tell
"#
    );

    // 5 张温态实测 ~5s；给 15s 覆盖冷启动（首次会拉起 Photos.app）。
    let raw = crate::tools::calendar::run_script_with_timeout(&script, 15).await?;
    let parsed: PhotoRecentResult = serde_json::from_str(&raw).map_err(|e| {
        Error::tool(
            "photos_recent",
            format!("照片数据反序列化失败：{e}，原文：{raw}"),
        )
    })?;
    Ok(parsed)
}

/// `photos_recent`：按需查照片库近况（元数据，不含图像内容）。
#[derive(Clone, Default)]
pub struct PhotosRecentTool;

#[async_trait]
impl ToolRunner for PhotosRecentTool {
    fn name(&self) -> &str {
        "photos_recent"
    }

    fn description(&self) -> &str {
        "查询 Apple 照片库：资料库总数与最近导入的照片文件名（按导入时间从旧到新）。\
         只读元数据，不读取图像内容；因 Photos 接口限制不提供逐张拍摄日期。"
    }

    fn schema(&self) -> Value {
        serde_json::json!({
            "type": "object",
            "properties": {
                "limit": {
                    "type": "integer",
                    "description": "列出最近导入的多少张，默认 5，范围 1-10"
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
        let limit = params["limit"].as_u64().unwrap_or(5) as usize;
        let r = fetch_recent_photos(limit).await?;
        let text = if r.filenames.is_empty() {
            format!("照片库是空的（共 {} 张）。", r.total)
        } else {
            format!(
                "照片库共 {} 张，最近导入的 {} 张（旧→新）：{}",
                r.total,
                r.filenames.len(),
                r.filenames.join("、")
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
