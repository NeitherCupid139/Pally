//! 宿主原生高风险界面（P0.11）—— 审批确认与密钥设置。
//!
//! 硬约束（`ARCHITECTURE.md` §2.6 / PRD §3.4）：审批、密钥这类高风险界面
//! 用**宿主原生组件**渲染，不经 TSX 沙箱；R3 的二次认证也在这里采集。
//! 壳只展示 CLI 给出的事实、收集用户的决定；风险等级、哈希校验、
//! 状态转移全部在 `pally` CLI，壳里没有任何一处业务判定。

use nsh_platform_macos::objc2::rc::Retained;
use nsh_platform_macos::objc2::{MainThreadMarker, MainThreadOnly};
use nsh_platform_macos::objc2_app_kit::{
    NSAlert, NSAlertFirstButtonReturn, NSAlertSecondButtonReturn, NSAlertStyle, NSSecureTextField,
};
use nsh_platform_macos::objc2_foundation::{NSPoint, NSRect, NSSize, NSString};

use crate::ipc::{self, Endpoint};

/// 审批入口（菜单「审批…」）：逐条原生强确认。
///
/// 每条待审批一个 `NSAlert`：显示 action / resource / 风险等级 /
/// 参数哈希（CLI 给什么展示什么，壳不算哈希）/ 剩余有效期；
/// R3 追加原生安全输入采集二次认证。决定发回 `/v1/approval/decide`。
pub(crate) fn run_approval_flow(mtm: MainThreadMarker) {
    let ep = match Endpoint::discover() {
        Ok(ep) => ep,
        Err(msg) => return info_alert(mtm, "pally 未在运行", &msg),
    };
    let resp = match ipc::request(&ep, "GET", "/v1/approval/list?id=%25", None, false) {
        Ok(v) => v,
        Err(e) => return info_alert(mtm, "取待审批失败", &e),
    };
    let Some(items) = resp["data"].as_array() else {
        return info_alert(mtm, "取待审批失败", "响应缺少 data 字段");
    };
    if items.is_empty() {
        return info_alert(mtm, "审批", "没有待审批。");
    }
    for item in items {
        decide_one(mtm, &ep, item);
    }
}

/// 桥命令 `decideApproval {id}` 的落点：取该条的详情，走同一条原生确认流程。
///
/// 2026-10-27 随宿主桥一起被删，2026-10-28 随桥恢复（审批决定仍然只由原生
/// 界面做，模块只转发「我要审批这一条」的意图）。
pub(crate) fn decide_item(mtm: MainThreadMarker, item: &serde_json::Value) {
    let ep = match Endpoint::discover() {
        Ok(ep) => ep,
        Err(msg) => return info_alert(mtm, "pally 未在运行", &msg),
    };
    decide_one(mtm, &ep, item);
}

fn decide_one(mtm: MainThreadMarker, ep: &Endpoint, item: &serde_json::Value) {
    let id = item["id"].as_str().unwrap_or_default().to_string();
    let action = item["action"].as_str().unwrap_or("?").to_string();
    let resource = item["resource"].as_str().unwrap_or("(无资源)").to_string();
    let risk = item["risk"].as_str().unwrap_or("?").to_string();
    let hash = item["normalized_parameters_hash"]
        .as_str()
        .unwrap_or("?")
        .to_string();
    let expires_at = item["expires_at"].as_i64().unwrap_or(0);
    let needs_second = item["requires_second_factor"].as_bool().unwrap_or(false);

    let alert = NSAlert::new(mtm);
    let title = if needs_second {
        format!("批准 {risk} 动作「{action}」？（需二次认证）")
    } else {
        format!("批准 {risk} 动作「{action}」？")
    };
    alert.setMessageText(&NSString::from_str(&title));
    let detail = format!(
        "资源：{resource}\n参数哈希：{}\n有效期：{}",
        &hash[..hash.len().min(24)],
        remaining(expires_at),
    );
    alert.setInformativeText(&NSString::from_str(&detail));
    alert.setAlertStyle(if needs_second {
        NSAlertStyle::Critical
    } else {
        NSAlertStyle::Warning
    });

    // R3 二次认证：原生安全输入（不回显），采集后原样交 CLI 校验。
    // R2 及以下不设 accessory——要不要二次认证由 CLI 的 risk 决定，壳不判断。
    let mut field: Option<Retained<NSSecureTextField>> = None;
    if needs_second {
        let f = NSSecureTextField::initWithFrame(
            NSSecureTextField::alloc(mtm),
            NSRect::new(NSPoint::new(0.0, 0.0), NSSize::new(280.0, 24.0)),
        );
        f.setPlaceholderString(Some(&NSString::from_str("本机登录密码")));
        alert.setAccessoryView(Some(&f));
        field = Some(f);
    }

    alert.addButtonWithTitle(&NSString::from_str("批准"));
    alert.addButtonWithTitle(&NSString::from_str("拒绝"));
    let clicked = alert.runModal();

    if clicked == NSAlertFirstButtonReturn {
        let second_factor = field
            .as_ref()
            .map(|f| f.stringValue().to_string())
            .filter(|v| !v.is_empty());
        let body = serde_json::json!({
            "schema_version": 1,
            "idempotency_key": format!("decide-{id}-approve"),
            "client": "desktop-native",
            "approval_id": id,
            "approved": true,
            "second_factor": second_factor,
        });
        let result = ipc::request(ep, "POST", "/v1/approval/decide", Some(&body), true);
        match result {
            Ok(_) => {}
            Err(e) => info_alert(mtm, "批准失败", &e),
        }
    } else if clicked == NSAlertSecondButtonReturn {
        let body = serde_json::json!({
            "schema_version": 1,
            "idempotency_key": format!("decide-{id}-deny"),
            "client": "desktop-native",
            "approval_id": id,
            "approved": false,
            "reason": "用户在原生审批界面拒绝",
        });
        if let Err(e) = ipc::request(ep, "POST", "/v1/approval/decide", Some(&body), true) {
            info_alert(mtm, "拒绝失败", &e);
        }
    }
}

/// 密钥设置入口（菜单「密钥设置…」）：原生安全输入，永不回显明文。
pub(crate) fn run_secret_flow(mtm: MainThreadMarker) {
    let ep = match Endpoint::discover() {
        Ok(ep) => ep,
        Err(msg) => return info_alert(mtm, "pally 未在运行", &msg),
    };
    let status = match ipc::request(&ep, "GET", "/v1/secret/status", None, false) {
        Ok(v) => v,
        Err(e) => return info_alert(mtm, "读取密钥状态失败", &e),
    };
    let configured = status["data"]["configured"].as_bool().unwrap_or(false);
    let backend = status["data"]["backend"]
        .as_str()
        .unwrap_or("?")
        .to_string();
    let length = status["data"]["length"].as_u64();
    let now = "当前状态：".to_string()
        + &if configured {
            format!(
                "已配置（{} 字符，{}）",
                length.map(|l| l.to_string()).unwrap_or_else(|| "?".into()),
                if backend == "keychain" {
                    "OS Keychain"
                } else {
                    "进程内存（本机无 Keychain）"
                }
            )
        } else {
            "未配置".into()
        };

    let alert = NSAlert::new(mtm);
    alert.setMessageText(&NSString::from_str("模型 API Key（BYOK）"));
    let detail = format!("{now}\nKey 只进 OS Keychain，不入库、不落盘、不进日志。");
    alert.setInformativeText(&NSString::from_str(&detail));
    let field = NSSecureTextField::initWithFrame(
        NSSecureTextField::alloc(mtm),
        NSRect::new(NSPoint::new(0.0, 0.0), NSSize::new(300.0, 24.0)),
    );
    field.setPlaceholderString(Some(&NSString::from_str("sk-…")));
    alert.setAccessoryView(Some(&field));
    alert.addButtonWithTitle(&NSString::from_str("保存"));
    alert.addButtonWithTitle(&NSString::from_str("清除…"));
    alert.addButtonWithTitle(&NSString::from_str("取消"));

    let clicked = alert.runModal();
    if clicked == NSAlertFirstButtonReturn {
        let value = field.stringValue().to_string();
        if value.trim().is_empty() {
            return info_alert(mtm, "保存失败", "Key 为空。");
        }
        let body = serde_json::json!({
            "schema_version": 1,
            "idempotency_key": format!("secret-set-{}", now_ms()),
            "client": "desktop-native",
            "value": value,
        });
        match ipc::request(&ep, "POST", "/v1/secret/set", Some(&body), true) {
            Ok(_) => info_alert(mtm, "已保存", "API Key 已写入 OS Keychain。"),
            Err(e) => info_alert(mtm, "保存失败", &e),
        }
    } else if clicked == NSAlertSecondButtonReturn {
        confirm_clear(mtm, &ep, configured);
    }
}

fn confirm_clear(mtm: MainThreadMarker, ep: &Endpoint, configured: bool) {
    if !configured {
        return info_alert(mtm, "清除", "本来就没有配置。");
    }
    let alert = NSAlert::new(mtm);
    alert.setMessageText(&NSString::from_str("删除已保存的 API Key？"));
    alert.setInformativeText(&NSString::from_str(
        "删除后需要模型 API 的任务会停在「未配置密钥」。",
    ));
    alert.setAlertStyle(NSAlertStyle::Critical);
    alert.addButtonWithTitle(&NSString::from_str("删除"));
    alert.addButtonWithTitle(&NSString::from_str("取消"));
    if alert.runModal() != NSAlertFirstButtonReturn {
        return;
    }
    let body = serde_json::json!({
        "schema_version": 1,
        "idempotency_key": format!("secret-clear-{}", now_ms()),
        "client": "desktop-native",
    });
    match ipc::request(ep, "POST", "/v1/secret/clear", Some(&body), true) {
        Ok(_) => info_alert(mtm, "已删除", "API Key 已从 Keychain 移除。"),
        Err(e) => info_alert(mtm, "删除失败", &e),
    }
}

// ---------- 小工具 ----------

fn info_alert(mtm: MainThreadMarker, title: &str, message: &str) {
    let alert = NSAlert::new(mtm);
    alert.setMessageText(&NSString::from_str(title));
    alert.setInformativeText(&NSString::from_str(message));
    alert.runModal();
}

/// 剩余有效期的可读文案（壳不算绝对时间，只算差值展示）。
fn remaining(expires_at_ms: i64) -> String {
    let now = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_millis() as i64)
        .unwrap_or(0);
    let secs = (expires_at_ms - now) / 1000;
    if secs <= 0 {
        "已过期（过期审批会被 CLI 拒绝）".into()
    } else if secs < 3600 {
        format!("还剩 {} 分钟", secs / 60 + 1)
    } else {
        format!("还剩 {} 小时", secs / 3600 + 1)
    }
}

fn now_ms() -> u128 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_millis())
        .unwrap_or(0)
}
