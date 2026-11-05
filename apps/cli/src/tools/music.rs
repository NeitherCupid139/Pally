//! Apple Music 原生连接器（macOS AppleScript 方案，P1.12 按需取）。
//!
//! 契约：
//! - 只在用户让助理查时读一次「正在播放」状态，**不做后台轮询、不控制播放**；
//! - 没在播放就如实说，不编造曲目（mock 时代的假播放器已删，见 COMPAT C-26）。

use async_trait::async_trait;

use crate::engine::{ToolOutcome, ToolRunner};
use crate::error::{Error, Result};
use serde_json::Value;
use std::sync::Arc;
use tokio_util::sync::CancellationToken;

#[derive(Debug, Clone, serde::Serialize, serde::Deserialize)]
pub struct NowPlayingResult {
    pub playing: bool,
    pub state: Option<String>,
    pub name: Option<String>,
    pub artist: Option<String>,
    pub album: Option<String>,
    /// 曲目总时长（秒）。
    pub duration_secs: Option<f64>,
    /// 已播放位置（秒）。
    pub position_secs: Option<f64>,
}

/// 读 Music.app 当前播放状态。
pub async fn fetch_now_playing() -> Result<NowPlayingResult> {
    let script = r#"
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

tell application "Music"
    set ps to (player state as string)
    if ps is "stopped" or ps is not in {"playing", "paused"} then
        return "{\"playing\":false,\"state\":\"" & ps & "\"}"
    end if
    set t to current track
    set tName to my jsonEscape(name of t)
    set tArtist to my jsonEscape(artist of t)
    set tAlbum to my jsonEscape(album of t)
    set tDur to (duration of t) as string
    set tPos to (player position) as string
    return "{\"playing\":true,\"state\":\"" & ps & "\",\"name\":\"" & tName & "\",\"artist\":\"" & tArtist & "\",\"album\":\"" & tAlbum & "\",\"duration_secs\":" & tDur & ",\"position_secs\":" & tPos & "}"
end tell
"#;

    let raw = crate::tools::calendar::run_script_with_timeout(script, 10).await?;
    let parsed: NowPlayingResult = serde_json::from_str(&raw).map_err(|e| {
        Error::tool(
            "music_now_playing",
            format!("播放状态反序列化失败：{e}，原文：{raw}"),
        )
    })?;
    Ok(parsed)
}

/// `music_now_playing`：按需读 Music.app 正在播放的曲目。
#[derive(Clone, Default)]
pub struct MusicNowPlayingTool;

#[async_trait]
impl ToolRunner for MusicNowPlayingTool {
    fn name(&self) -> &str {
        "music_now_playing"
    }

    fn description(&self) -> &str {
        "查询 Apple Music 当前播放状态：曲目名、艺人、专辑、进度（只读；没在播放就如实说）。"
    }

    fn schema(&self) -> Value {
        serde_json::json!({ "type": "object", "properties": {} })
    }

    async fn run(
        &self,
        _call_id: &str,
        _params: Value,
        _signal: CancellationToken,
        _on_update: Arc<dyn Fn(String) + Send + Sync>,
    ) -> Result<ToolOutcome> {
        let r = fetch_now_playing().await?;
        let text = if !r.playing {
            "Apple Music 现在没有在播放。".to_string()
        } else {
            let mut l = format!(
                "正在播放：{} — {}（《{}》）",
                r.name.as_deref().unwrap_or("未知曲目"),
                r.artist.as_deref().unwrap_or("未知艺人"),
                r.album.as_deref().unwrap_or("未知专辑"),
            );
            if let (Some(pos), Some(dur)) = (r.position_secs, r.duration_secs) {
                let mm = |s: f64| format!("{}:{:02}", (s / 60.0) as i64, (s % 60.0) as i64);
                l.push_str(&format!("，进度 {}/{}", mm(pos), mm(dur)));
            }
            if r.state.as_deref() == Some("paused") {
                l.push_str("（已暂停）");
            }
            l
        };
        Ok(ToolOutcome {
            text,
            details: serde_json::to_value(&r).unwrap_or(Value::Null),
            is_error: false,
            terminate: false,
        })
    }
}
