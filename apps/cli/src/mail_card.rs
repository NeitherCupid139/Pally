//! 邮件卡围栏补全（` ```mail `）。
//!
//! 模型只写**查询参数**（收件日期 / 条数 / 是否只看未读），不写邮件内容：
//!
//! ` ```mail `
//! `{"title":"收件箱","unread_only":true,"limit":5,"since":"2026-11-01"}`
//! ` ``` `
//!
//! 任务结果落库前，CLI 用与 `mail_list` 工具**同一个**连接器入口取真实列表，
//! 把围栏体替换成完整 `MailCardView`。这样列表行里的发件人 / 主题 / 时间 / 未读
//! 都来自连接器，模型没有机会改写或编造。
//!
//! 边界：
//! - 不新增工具 / 端点 / 桥命令；只读、无副作用（与 weather / map / stock 同一后处理层）；
//! - `mail_list` 只返回邮件元信息，没有正文；`preview` 固定写「（未读取正文）」，
//!   不从主题猜、也不编摘要。要看正文由模型先调 `mail_read`，正文放进回答文字；
//! - 完整 `items`（旧形态或模型自写）**不再原样保留**：只取其中的 title / 条数意图，
//!   数据一律重新取；非法查询参数直接换成一句如实说明，不出半张假卡；
//! - 取不到 / 没有匹配邮件也换成如实说明，不补空卡。

use std::collections::HashMap;
use std::sync::Arc;

use chrono::{DateTime, Datelike, Local, NaiveDate, NaiveDateTime, TimeZone};
use serde_json::{json, Value};

use crate::connectors::Connectors;
use crate::tools::mail::{list_connected_mail, MailDateFilter, MailListResult, MailSummary};

const MARKER: &str = "```mail";
const DEFAULT_LIMIT: usize = 5;
const MAX_LIMIT: usize = 30;
const MAX_TITLE_CHARS: usize = 40;
const PREVIEW_PLACEHOLDER: &str = "（未读取正文）";
const WEEKDAYS: [&str; 7] = ["周一", "周二", "周三", "周四", "周五", "周六", "周日"];

#[derive(Debug, Clone, PartialEq, Eq)]
struct MailCardRequest {
    title: String,
    unread_only: bool,
    limit: usize,
    since: Option<NaiveDate>,
    until: Option<NaiveDate>,
}

fn parse_limit(value: Option<&Value>, fallback: usize) -> Result<usize, &'static str> {
    let n = match value {
        None | Some(Value::Null) => fallback,
        Some(Value::Number(n)) => n.as_u64().ok_or("limit 必须是正整数")? as usize,
        Some(Value::String(s)) => s
            .trim()
            .parse::<usize>()
            .map_err(|_| "limit 必须是正整数")?,
        Some(_) => return Err("limit 必须是正整数"),
    };
    Ok(n.clamp(1, MAX_LIMIT))
}

fn parse_date_arg(obj: &serde_json::Map<String, Value>, key: &str) -> Result<Option<NaiveDate>, &'static str> {
    let Some(v) = obj.get(key) else {
        return Ok(None);
    };
    match v {
        Value::Null => Ok(None),
        Value::String(s) => {
            let s = s.trim();
            if s.is_empty() {
                return Ok(None);
            }
            NaiveDate::parse_from_str(s, "%Y-%m-%d")
                .map(Some)
                .map_err(|_| "日期格式应为 YYYY-MM-DD")
        }
        _ => Err("日期必须是 YYYY-MM-DD 字符串"),
    }
}

/// 解析围栏体。接受请求形状，也接受旧的完整 `items` 形状——但后者只保留
/// title / 条数 / 未读意图，邮件数据一律不用。
fn request_of(value: &Value) -> Result<MailCardRequest, &'static str> {
    let obj = value.as_object().ok_or("邮件卡必须是 JSON 对象")?;
    let known = ["title", "unread_only", "limit", "since", "until", "items"];
    if !obj.is_empty() && !known.iter().any(|k| obj.contains_key(*k)) {
        return Err("没有可识别的查询参数");
    }
    let items = match obj.get("items") {
        None => None,
        Some(Value::Array(items)) => Some(items),
        Some(_) => return Err("items 必须是数组"),
    };

    let title = match obj.get("title") {
        None | Some(Value::Null) => "收件箱".to_string(),
        Some(Value::String(s)) => {
            let s = s.trim();
            if s.is_empty() {
                "收件箱".to_string()
            } else {
                s.chars().take(MAX_TITLE_CHARS).collect()
            }
        }
        Some(_) => return Err("title 必须是字符串"),
    };

    // 旧卡片的 items 条数可以当 limit 意图；数据本身不采信。
    let fallback_limit = items
        .map(|items| items.len())
        .filter(|n| *n > 0)
        .unwrap_or(DEFAULT_LIMIT);
    let limit = parse_limit(obj.get("limit"), fallback_limit)?;

    let unread_only = match obj.get("unread_only") {
        None | Some(Value::Null) => items
            .map(|items| {
                items.iter().all(|item| {
                    item.get("unread")
                        .and_then(Value::as_bool)
                        .unwrap_or(true)
                })
            })
            .unwrap_or(true),
        Some(Value::Bool(v)) => *v,
        Some(_) => return Err("unread_only 必须是布尔值"),
    };

    let since = parse_date_arg(obj, "since")?;
    let until = parse_date_arg(obj, "until")?;
    if let (Some(since), Some(until)) = (since, until) {
        if since > until {
            return Err("since 不能晚于 until");
        }
    }

    Ok(MailCardRequest {
        title,
        unread_only,
        limit,
        since,
        until,
    })
}

fn parse_mail_datetime(raw: &str) -> Option<DateTime<Local>> {
    let raw = raw.trim();
    if raw.is_empty() {
        return None;
    }
    if let Ok(d) = DateTime::parse_from_rfc3339(raw) {
        return Some(d.with_timezone(&Local));
    }
    if let Ok(d) = DateTime::parse_from_rfc2822(raw) {
        return Some(d.with_timezone(&Local));
    }
    // Apple Mail 的 «class isot» 常是 `+0800`（无冒号），IMAP ENVELOPE 也
    // 可能给无时区 / 其他 ISO 变体；逐个显式试，解析不了就如实显示「—」。
    for fmt in [
        "%Y-%m-%dT%H:%M:%S%z",
        "%Y-%m-%dT%H:%M:%S%.f%z",
        "%Y-%m-%dT%H:%M:%S",
        "%Y-%m-%d %H:%M:%S",
        "%Y-%m-%d",
    ] {
        if let Ok(d) = DateTime::parse_from_str(raw, fmt) {
            return Some(d.with_timezone(&Local));
        }
        if let Ok(n) = NaiveDateTime::parse_from_str(raw, fmt) {
            if let Some(d) = Local.from_local_datetime(&n).single() {
                return Some(d);
            }
        }
        if fmt == "%Y-%m-%d" {
            if let Ok(d) = NaiveDate::parse_from_str(raw, fmt) {
                if let Some(n) = d.and_hms_opt(0, 0, 0) {
                    if let Some(dt) = Local.from_local_datetime(&n).single() {
                        return Some(dt);
                    }
                }
            }
        }
    }
    None
}

/// 列表行的时间 / 分组。相对日期按本机今天算；解析不了就不编时间。
fn time_and_group(
    date: Option<DateTime<Local>>,
    now: DateTime<Local>,
) -> (String, Option<String>) {
    let Some(date) = date else {
        return ("—".to_string(), None);
    };
    let days = now
        .date_naive()
        .signed_duration_since(date.date_naive())
        .num_days();
    if days <= 0 {
        return (date.format("%H:%M").to_string(), Some("今天".to_string()));
    }
    if days == 1 {
        return (date.format("%H:%M").to_string(), Some("昨天".to_string()));
    }
    if days <= 6 {
        let idx = date.weekday().num_days_from_monday() as usize;
        return (WEEKDAYS[idx].to_string(), Some("近 7 天".to_string()));
    }
    let group = if date.year() == now.year() {
        "更早".to_string()
    } else {
        format!("{} 年", date.year())
    };
    (date.format("%m-%d").to_string(), Some(group))
}

/// `张三 <a@b.com>` → 显示名 + 地址；纯地址 / 纯名字也照常保留。
fn split_sender(raw: &str) -> (String, Option<String>) {
    let raw = raw.trim();
    if raw.is_empty() {
        return ("未知发件人".to_string(), None);
    }
    if let (Some(lt), Some(gt)) = (raw.rfind('<'), raw.rfind('>')) {
        if lt < gt {
            let name = raw[..lt].trim().trim_matches('"').trim();
            let address = raw[lt + 1..gt].trim();
            if !address.is_empty() {
                return (
                    if name.is_empty() {
                        address.to_string()
                    } else {
                        name.to_string()
                    },
                    Some(address.to_string()),
                );
            }
        }
    }
    (raw.trim_matches('"').trim().to_string(), None)
}

fn build_item(message: &MailSummary, now: DateTime<Local>) -> Value {
    let (from, address) = split_sender(&message.sender);
    let subject = if message.subject.trim().is_empty() {
        "（无主题）".to_string()
    } else {
        message.subject.trim().to_string()
    };
    let (time, group) = time_and_group(parse_mail_datetime(&message.date), now);

    let mut item = json!({
        "from": if from.is_empty() { "未知发件人" } else { &from },
        "subject": subject,
        // `mail_list` 不返回正文；固定占位，绝不从主题猜内容。
        "preview": PREVIEW_PLACEHOLDER,
        "time": time,
        "unread": message.unread,
    });
    if !message.id.trim().is_empty() {
        item["id"] = json!(message.id);
    }
    if let Some(address) = address {
        item["address"] = json!(address);
    }
    if let Some(group) = group {
        item["group"] = json!(group);
    }
    item
}

fn build_card(list: &MailListResult, request: &MailCardRequest, now: DateTime<Local>) -> Value {
    let items: Vec<Value> = list
        .messages
        .iter()
        .take(request.limit)
        .map(|message| build_item(message, now))
        .collect();
    json!({ "title": request.title, "items": items })
}

fn request_key(request: &MailCardRequest) -> String {
    format!(
        "{}|{}|{}|{}",
        request.unread_only,
        request.limit,
        request
            .since
            .map(|d| d.to_string())
            .unwrap_or_default(),
        request
            .until
            .map(|d| d.to_string())
            .unwrap_or_default()
    )
}

fn fence_body(card: &Value) -> String {
    format!(
        "{MARKER}\n{}\n```",
        serde_json::to_string(card).unwrap_or_else(|_| "{}".to_string())
    )
}

/// 把结果里的 ` ```mail ` 围栏补全成真实邮件卡。
///
/// 每个围栏都只按查询参数取数；完整 items / 非法 JSON 不会被当成卡片数据。
/// 取不到、没有匹配邮件或参数非法时替换成一句如实说明，避免 UI 回落半截卡。
pub async fn fill_fences(text: &str, connectors: Arc<Connectors>) -> String {
    let mut out = String::with_capacity(text.len());
    let mut rest = text;
    let mut cache: HashMap<String, Option<MailListResult>> = HashMap::new();
    let now = Local::now();

    while let Some(pos) = rest.find(MARKER) {
        let (before, tail) = rest.split_at(pos);
        out.push_str(before);
        let after_marker = &tail[MARKER.len()..];
        let trimmed = after_marker.trim_start_matches([' ', '\t']);
        let Some(after_nl) = trimmed
            .strip_prefix("\r\n")
            .or_else(|| trimmed.strip_prefix('\n'))
        else {
            // ```mailto 这类不是围栏，原样吐出一个标记继续扫。
            out.push_str(MARKER);
            rest = after_marker;
            continue;
        };
        let Some(end) = after_nl.find("```") else {
            // 没有闭合围栏：整段原样保留。
            out.push_str(tail);
            return out;
        };
        let body = &after_nl[..end];
        let remaining = &after_nl[end + 3..];

        let replacement = match serde_json::from_str::<Value>(body.trim()) {
            Ok(value) => match request_of(&value) {
                Ok(request) => {
                    let key = request_key(&request);
                    if !cache.contains_key(&key) {
                        let connectors = Arc::clone(&connectors);
                        let filter = MailDateFilter {
                            since: request.since,
                            until: request.until,
                        };
                        let limit = request.limit;
                        let unread_only = request.unread_only;
                        let fetched = tokio::task::spawn_blocking(move || {
                            list_connected_mail(&connectors, limit, unread_only, &filter)
                        })
                        .await;
                        let list = match fetched {
                            Ok(Ok(list)) => Some(list),
                            _ => None,
                        };
                        cache.insert(key.clone(), list);
                    }
                    match cache.get(&key).and_then(Option::as_ref) {
                        Some(list) if !list.messages.is_empty() => {
                            fence_body(&build_card(list, &request, now))
                        }
                        Some(_) => "（没有符合条件的邮件。）".to_string(),
                        None => "（暂时取不到邮件，请稍后再试。）".to_string(),
                    }
                }
                Err(_) => "（邮件卡未生成：查询参数无效。）".to_string(),
            },
            Err(_) => "（邮件卡未生成：查询参数无效。）".to_string(),
        };
        out.push_str(&replacement);
        rest = remaining;
    }
    out.push_str(rest);
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    fn test_now() -> DateTime<Local> {
        Local
            .with_ymd_and_hms(2026, 11, 13, 12, 0, 0)
            .single()
            .expect("local now")
    }

    fn one_message() -> MailListResult {
        let now = test_now();
        MailListResult {
            unread_count: 1,
            messages: vec![MailSummary {
                id: "m-1".into(),
                sender: "张三 <zhang@example.com>".into(),
                subject: "周会改到周四".into(),
                date: format!(
                    "{}T09:41:00{}",
                    now.format("%Y-%m-%d"),
                    now.format("%z")
                ),
                unread: true,
            }],
        }
    }

    #[test]
    fn sender_name_and_address_are_split() {
        assert_eq!(
            split_sender("张三 <zhang@example.com>"),
            ("张三".into(), Some("zhang@example.com".into()))
        );
        assert_eq!(
            split_sender("zhang@example.com"),
            ("zhang@example.com".into(), None)
        );
        assert_eq!(split_sender("  "), ("未知发件人".into(), None));
    }

    #[test]
    fn query_shape_clamps_and_accepts_legacy_items_only_as_intent() {
        let req = request_of(&json!({
            "title": "未读邮件",
            "unread_only": false,
            "limit": 99,
            "since": "2026-11-01",
            "until": "2026-11-13"
        }))
        .expect("request");
        assert_eq!(req.title, "未读邮件");
        assert!(!req.unread_only);
        assert_eq!(req.limit, MAX_LIMIT);

        let legacy = request_of(&json!({
            "title": "收件箱",
            "items": [
                {"from":"假","subject":"假","preview":"假","time":"00:00","unread":false}
            ]
        }))
        .expect("legacy request");
        assert_eq!(legacy.limit, 1);
        assert!(!legacy.unread_only);
    }

    #[test]
    fn invalid_query_is_rejected() {
        assert!(request_of(&json!({"since": "2026/11/01"})).is_err());
        assert!(request_of(&json!({"since": "2026-11-13", "until": "2026-11-01"})).is_err());
        assert!(request_of(&json!({"items": "nope"})).is_err());
        assert!(request_of(&json!({"what": true})).is_err());
    }

    #[test]
    fn parses_apple_iso_and_imap_rfc2822_dates() {
        assert!(parse_mail_datetime("2026-11-13T09:41:23+0800").is_some());
        assert!(parse_mail_datetime("Fri, 13 Nov 2026 09:41:00 +0800").is_some());
        assert!(parse_mail_datetime("2026-11-13T09:41:23").is_some());
        assert!(parse_mail_datetime("not a date").is_none());
    }

    #[test]
    fn card_uses_real_mail_fields_and_never_model_preview() {
        let card = build_card(
            &one_message(),
            &MailCardRequest {
                title: "收件箱".into(),
                unread_only: true,
                limit: 5,
                since: None,
                until: None,
            },
            test_now(),
        );
        let item = &card["items"][0];
        assert_eq!(item["from"], "张三");
        assert_eq!(item["address"], "zhang@example.com");
        assert_eq!(item["subject"], "周会改到周四");
        assert_eq!(item["preview"], PREVIEW_PLACEHOLDER);
        assert_eq!(item["time"], "09:41");
        assert_eq!(item["group"], "今天");
        assert_eq!(item["unread"], true);
        assert_eq!(item["id"], "m-1");
    }

    #[tokio::test]
    async fn fabricated_items_are_never_passed_through() {
        let dir = tempfile::tempdir().expect("tempdir");
        let connectors = Arc::new(Connectors::load(dir.path()).expect("connectors"));
        let fake = r#"
前文
```mail
{"title":"收件箱","items":[{"from":"假发件人","subject":"假主题","preview":"假摘要","time":"00:00"}]}
```
"#;
        let out = fill_fences(fake, connectors).await;
        assert!(!out.contains("假发件人"), "{out}");
        assert!(!out.contains("假摘要"), "{out}");
        assert!(out.contains("暂时取不到邮件"), "{out}");
    }

    #[tokio::test]
    async fn invalid_body_is_replaced_with_a_truthful_note() {
        let dir = tempfile::tempdir().expect("tempdir");
        let connectors = Arc::new(Connectors::load(dir.path()).expect("connectors"));
        let bad = "```mail\n{not json}\n```";
        let out = fill_fences(bad, connectors).await;
        assert!(out.contains("查询参数无效"), "{out}");
        assert!(!out.contains("not json"), "{out}");
    }
}
