//! 宿主原生高风险界面（P0.11）—— 审批确认、密钥设置与设备配对。
//!
//! 硬约束（`ARCHITECTURE.md` §2.6 / PRD §3.4）：审批、密钥和配对邀请等敏感界面
//! 用**宿主原生组件**渲染，不经 TSX 沙箱；R3 的二次认证也在这里采集。
//! 壳只展示 CLI 给出的事实、收集用户的决定；风险等级、哈希校验、
//! 状态转移全部在 `pally` CLI，壳里没有任何一处业务判定。
//!
//! 线程纪律：IPC（discover / request）一律在后台线程跑，主线程只画
//! `NSAlert`（与 `bridge.rs` 的 `decideApproval` 同一模式）——同步 IPC 的
//! 超时上限是 10s，留在主线程会把整个 AppKit 事件循环（含动画）冻住。

use nsh_platform_macos::objc2::rc::Retained;
use nsh_platform_macos::objc2::{MainThreadMarker, MainThreadOnly};
use nsh_platform_macos::objc2_app_kit::{
    NSAlert, NSAlertFirstButtonReturn, NSAlertSecondButtonReturn, NSAlertStyle, NSSecureTextField,
};
use nsh_platform_macos::objc2_foundation::{NSPoint, NSRect, NSSize, NSString};

use crate::ipc::{self};
use std::io::Write;
use std::process::{Command, Stdio};

/// 审批入口（菜单「审批…」）：逐条原生强确认。
///
/// 每条待审批一个 `NSAlert`：显示 action / resource / 风险等级 /
/// 参数哈希（CLI 给什么展示什么，壳不算哈希）/ 剩余有效期；
/// R3 追加原生安全输入采集二次认证。决定发回 `/v1/approval/decide`。
pub(crate) fn run_approval_flow(_mtm: MainThreadMarker) {
    // 取列表在后台；弹窗回主线程。
    std::thread::spawn(|| {
        let ep = match ipc::Endpoint::discover() {
            Ok(ep) => ep,
            Err(msg) => {
                info_alert_async("pally 未在运行", msg);
                return;
            }
        };
        let resp = match ipc::request(&ep, "GET", "/v1/approval/list?id=%25", None, false) {
            Ok(v) => v,
            Err(e) => {
                info_alert_async("取待审批失败", e);
                return;
            }
        };
        let Some(items) = resp["data"].as_array() else {
            info_alert_async("取待审批失败", "响应缺少 data 字段".into());
            return;
        };
        let empty = items.is_empty();
        let items = items.clone();
        dispatch2::DispatchQueue::main().exec_async(move || {
            if let Some(mtm) = MainThreadMarker::new() {
                if empty {
                    info_alert(mtm, "审批", "没有待审批。");
                    return;
                }
                for item in items {
                    decide_one(mtm, &item);
                }
            }
        });
    });
}

fn decide_one(mtm: MainThreadMarker, item: &serde_json::Value) {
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

    // 决定已采集：POST 挪后台线程，主线程不再等网络。
    if clicked == NSAlertFirstButtonReturn {
        let second_factor = field
            .as_ref()
            .map(|f| f.stringValue().to_string())
            .filter(|v| !v.is_empty());
        let body = serde_json::json!({
            "schema_version": 2,
            "idempotency_key": format!("decide-{id}-approve"),
            "client": "desktop-native",
            "approval_id": id,
            "approved": true,
            "second_factor": second_factor,
        });
        std::thread::spawn(move || match decide_request(&body) {
            Ok(()) => {}
            Err(e) => info_alert_async("批准失败", e),
        });
    } else if clicked == NSAlertSecondButtonReturn {
        let body = serde_json::json!({
            "schema_version": 2,
            "idempotency_key": format!("decide-{id}-deny"),
            "client": "desktop-native",
            "approval_id": id,
            "approved": false,
            "reason": "用户在原生审批界面拒绝",
        });
        std::thread::spawn(move || match decide_request(&body) {
            Ok(()) => {}
            Err(e) => info_alert_async("拒绝失败", e),
        });
    }
}

/// `/v1/approval/decide` 的后台执行（每次自己 discover，端点可能中途更新）。
fn decide_request(body: &serde_json::Value) -> Result<(), String> {
    let ep = ipc::Endpoint::discover().map_err(|e| format!("pally 未在运行：{e}"))?;
    ipc::request(&ep, "POST", "/v1/approval/decide", Some(body), true)?;
    Ok(())
}

/// 密钥设置入口（菜单「密钥设置…」）：原生安全输入，永不回显明文。
pub(crate) fn run_secret_flow(_mtm: MainThreadMarker) {
    // 状态读取在后台；弹窗回主线程。
    std::thread::spawn(|| {
        let ep = match ipc::Endpoint::discover() {
            Ok(ep) => ep,
            Err(msg) => {
                info_alert_async("pally 未在运行", msg);
                return;
            }
        };
        let status = match ipc::request(&ep, "GET", "/v1/secret/status", None, false) {
            Ok(v) => v,
            Err(e) => {
                info_alert_async("读取密钥状态失败", e);
                return;
            }
        };
        dispatch2::DispatchQueue::main().exec_async(move || {
            if let Some(mtm) = MainThreadMarker::new() {
                secret_alert(mtm, &status);
            }
        });
    });
}

fn secret_alert(mtm: MainThreadMarker, status: &serde_json::Value) {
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
            "schema_version": 2,
            "idempotency_key": format!("secret-set-{}", now_ms()),
            "client": "desktop-native",
            "value": value,
        });
        std::thread::spawn(move || match secret_request("/v1/secret/set", &body) {
            Ok(()) => info_alert_async("已保存", "API Key 已写入 OS Keychain。".into()),
            Err(e) => info_alert_async("保存失败", e),
        });
    } else if clicked == NSAlertSecondButtonReturn {
        confirm_clear(mtm, configured);
    }
}

fn confirm_clear(mtm: MainThreadMarker, configured: bool) {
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
        "schema_version": 2,
        "idempotency_key": format!("secret-clear-{}", now_ms()),
        "client": "desktop-native",
    });
    std::thread::spawn(move || match secret_request("/v1/secret/clear", &body) {
        Ok(()) => info_alert_async("已删除", "API Key 已从 Keychain 移除。".into()),
        Err(e) => info_alert_async("删除失败", e),
    });
}

/// secret 写接口的后台执行（每次自己 discover）。
fn secret_request(path: &str, body: &serde_json::Value) -> Result<(), String> {
    let ep = ipc::Endpoint::discover().map_err(|e| format!("pally 未在运行：{e}"))?;
    ipc::request(&ep, "POST", path, Some(body), true)?;
    Ok(())
}

/// 原生设备配对：CLI 生成云端绑定和加密邀请；macOS 壳只负责用户确认与复制。
pub(crate) fn run_device_pair_flow(mtm: MainThreadMarker) {
    let alert = NSAlert::new(mtm);
    alert.setMessageText(&NSString::from_str("配对 iPhone"));
    alert.setInformativeText(&NSString::from_str(
        "将为 iPhone 创建一条 5 分钟有效、只能领取一次的加密邀请链接，并复制到剪贴板。\n\n请在 iPhone 的 Pally「连接」页粘贴邀请；不要把链接转发给其他人。",
    ));
    alert.addButtonWithTitle(&NSString::from_str("创建并复制"));
    alert.addButtonWithTitle(&NSString::from_str("取消"));
    if alert.runModal() != NSAlertFirstButtonReturn {
        return;
    }

    std::thread::spawn(|| {
        let ep = match ipc::Endpoint::discover() {
            Ok(ep) => ep,
            Err(error) => {
                info_alert_async("配对失败", format!("pally 未在运行：{error}"));
                return;
            }
        };
        let body = serde_json::json!({
            "schema_version": 2,
            "idempotency_key": format!("device-pair-{}", now_ms()),
            "client": "desktop-native",
            "name": "iPhone",
        });
        let response = match ipc::request(&ep, "POST", "/v1/device/pair/start", Some(&body), true) {
            Ok(response) => response,
            Err(error) => {
                info_alert_async("配对失败", error);
                return;
            }
        };
        let Some(link) = response["data"]["pairing_url"].as_str() else {
            info_alert_async("配对失败", "CLI 响应缺少一次性邀请链接。".into());
            return;
        };
        match copy_to_clipboard(link) {
            Ok(()) => info_alert_async(
                "邀请已复制",
                "一次性配对链接已复制。请在 iPhone 的 Pally「连接」页点“粘贴并配对”；链接 5 分钟后失效。".into(),
            ),
            Err(error) => info_alert_async(
                "复制失败",
                format!("邀请已创建，但无法写入剪贴板：{error}。请重新发起配对。"),
            ),
        }
    });
}

fn copy_to_clipboard(text: &str) -> Result<(), String> {
    let mut child = Command::new("pbcopy")
        .stdin(Stdio::piped())
        .spawn()
        .map_err(|error| format!("启动 pbcopy 失败：{error}"))?;
    let Some(mut stdin) = child.stdin.take() else {
        return Err("pbcopy 未提供标准输入".into());
    };
    stdin
        .write_all(text.as_bytes())
        .map_err(|error| format!("写入剪贴板失败：{error}"))?;
    drop(stdin);
    let status = child
        .wait()
        .map_err(|error| format!("等待 pbcopy 失败：{error}"))?;
    if !status.success() {
        return Err("pbcopy 返回失败状态".into());
    }
    Ok(())
}

// ---------- 小工具 ----------

/// 后台线程完成后的提示回主线程（NSAlert 必须主线程）。
/// `title` 收 `&'static str`：要跨进 dispatch 闭包，调用点全是字面量。
fn info_alert_async(title: &'static str, message: String) {
    dispatch2::DispatchQueue::main().exec_async(move || {
        if let Some(mtm) = MainThreadMarker::new() {
            info_alert(mtm, title, &message);
        }
    });
}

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
