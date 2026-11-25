//! 宿主侧外链打开（模块 → 宿主 `openExternal` 命令）。
//!
//! 模块没有 `openUrl` 能力（`shared/host-capabilities.json` 不授予），
//! 也不应该直接拿到 `NSWorkspace`。外链只作为「意图」经桥发给本壳；scheme
//! 白名单、长度与 userinfo 校验都在这里做，`file:` / `javascript:` /
//! `data:` 等一律拒绝。

use nsh_platform_macos::objc2_app_kit::NSWorkspace;
use nsh_platform_macos::objc2_foundation::{NSString, NSURL};

/// 允许模块请求宿主打开的外链 scheme（与 `shared/ui/nsh.json` 的旧声明一致；
/// 现在声明已移除，白名单只留宿主这份）。
const ALLOWED_SCHEMES: &[&str] = &[
    "https",
    "message",
    "music",
    "ical",
    "x-apple-reminderkit",
    "notes",
    "photos-redirect",
];

const MAX_URL_BYTES: usize = 2048;

/// 纯 Rust 的 scheme / 长度校验（可单测，不碰 AppKit）。
fn validate_scheme(raw: &str) -> Result<String, String> {
    if raw.len() > MAX_URL_BYTES {
        return Err(format!("外链过长（> {MAX_URL_BYTES} 字节）"));
    }
    let Some((scheme, _)) = raw.split_once(':') else {
        return Err("外链缺少 scheme".into());
    };
    let scheme = scheme.to_ascii_lowercase();
    if !ALLOWED_SCHEMES.contains(&scheme.as_str()) {
        return Err(format!("外链 scheme 不在白名单：{scheme}"));
    }
    Ok(scheme)
}

/// 校验并打开外链。返回 `Err` 时调用方只记日志，不向模块伪造成功。
pub fn open(raw: &str) -> Result<(), String> {
    let scheme = validate_scheme(raw)?;
    let url = NSURL::URLWithString(&NSString::from_str(raw))
        .ok_or_else(|| format!("外链不是合法 URL：{raw}"))?;
    if url.user().is_some() || url.password().is_some() {
        return Err("外链不得携带 userinfo".into());
    }
    if scheme == "https" && url.host().is_none() {
        return Err("https 外链缺少 host".into());
    }
    if !NSWorkspace::sharedWorkspace().openURL(&url) {
        return Err(format!("系统没有可打开该外链的应用：{raw}"));
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn allowed_and_rejected_schemes() {
        assert!(validate_scheme("https://maps.apple.com/?q=x").is_ok());
        assert!(validate_scheme("message://").is_ok());
        assert!(validate_scheme("x-apple-reminderkit://").is_ok());
        for bad in [
            "file:///etc/passwd",
            "javascript:alert(1)",
            "data:text/html,x",
            "http://example.com",
            "no-scheme",
        ] {
            assert!(validate_scheme(bad).is_err(), "{bad}");
        }
    }

    #[test]
    fn overlength_is_rejected() {
        let raw = format!("https://example.com/{}", "a".repeat(MAX_URL_BYTES));
        assert!(validate_scheme(&raw).is_err());
    }
}
