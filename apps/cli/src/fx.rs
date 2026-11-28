//! 汇率围栏补全（Frankfurter，欧洲央行参考汇率，免 Key）。
//!
//! 模型在回答末尾只写**请求形状**的 ```fx 围栏（货币对 + 可选金额），不自己
//! 编造汇率；CLI 在任务结果落库前确定性地抓取当日参考汇率，把围栏体替换成
//! 完整 `FxCardView` JSON，UI 的严格解析（`shared/ui/src/card-directive.ts`）
//! 把它渲染成首方 `FxCard`。
//!
//! 边界：
//! - 只是任务结果的后处理，只读、无副作用；
//! - 货币对只发给 `api.frankfurter.dev`，不带 Key、身份或正文；
//! - 取数失败就如实替换成一句说明，**不补假汇率**；
//! - 模型若已产出完整视图（含 `converted` 与 `rate`），原样保留。

use std::time::Duration;

use serde_json::{json, Value};

const LATEST_URL: &str = "https://api.frankfurter.dev/v1/latest";

/// 金额上限：再大的值多半是模型把分 / 厘当成了元，直接拒绝请求。
const MAX_AMOUNT: f64 = 1_000_000_000.0;

fn http_client() -> Option<reqwest::Client> {
    reqwest::Client::builder()
        .user_agent("Mozilla/5.0 Pally/0.1 (local personal agent)")
        .timeout(Duration::from_secs(10))
        .build()
        .ok()
}

struct FxRequest {
    from: String,
    to: String,
    amount: f64,
}

/// ISO 4217 代码就是 3 个字母；其余形状（中文币名、数字、带空格）不收。
fn valid_code(s: &str) -> bool {
    s.len() == 3 && s.chars().all(|c| c.is_ascii_alphabetic())
}

fn request_of(v: &Value) -> Option<FxRequest> {
    let o = v.as_object()?;
    let from = o.get("from")?.as_str()?.trim().to_ascii_uppercase();
    let to = o.get("to")?.as_str()?.trim().to_ascii_uppercase();
    if !valid_code(&from) || !valid_code(&to) || from == to {
        return None;
    }
    let amount = match o.get("amount") {
        None | Some(Value::Null) => 1.0,
        Some(a) => {
            let n = a.as_f64()?;
            if !n.is_finite() || n < 0.0 || n > MAX_AMOUNT {
                return None;
            }
            n
        }
    };
    Some(FxRequest { from, to, amount })
}

/// 完整视图：converted 与 rate 齐全且合法（负金额 / 零汇率都是编造的）。
/// 原样直通，不再联网。
fn is_full_view(v: &Value) -> bool {
    let converted = v.get("converted").and_then(Value::as_f64);
    let rate = v.get("rate").and_then(Value::as_f64);
    matches!(
        (converted, rate),
        (Some(c), Some(r)) if c.is_finite() && c >= 0.0 && r.is_finite() && r > 0.0
    )
}

async fn build_view(client: &reqwest::Client, req: &FxRequest) -> Option<Value> {
    let resp = client
        .get(LATEST_URL)
        .query(&[("base", req.from.as_str()), ("symbols", req.to.as_str())])
        .send()
        .await
        .ok()?;
    if !resp.status().is_success() {
        return None;
    }
    let value = resp.json::<Value>().await.ok()?;
    let rate = value
        .get("rates")?
        .get(&req.to)?
        .as_f64()
        .filter(|r| r.is_finite() && *r > 0.0)?;
    let date = value.get("date").and_then(Value::as_str).unwrap_or("");
    Some(json!({
        "from": req.from,
        "to": req.to,
        "amount": req.amount,
        "converted": req.amount * rate,
        "rate": rate,
        "date": date,
    }))
}

fn fence_body(v: &Value) -> String {
    format!(
        "```fx\n{}\n```",
        serde_json::to_string(v).unwrap_or_else(|_| "{}".to_string())
    )
}

/// 按货币对与金额拉取实时参考汇率（供 `fx_rate` 工具给 A2UI 渲染）。
pub async fn fetch_rate(from: &str, to: &str, amount: f64) -> crate::error::Result<Value> {
    let client = http_client()
        .ok_or_else(|| crate::error::Error::tool("fx_rate", "HTTP 客户端初始化失败"))?;
    let req = request_of(&json!({ "from": from, "to": to, "amount": amount }))
        .ok_or_else(|| crate::error::Error::tool("fx_rate", "货币代码或金额不合法（需 3 位 ISO 代码）"))?;
    build_view(&client, &req)
        .await
        .ok_or_else(|| crate::error::Error::tool("fx_rate", format!("暂时取不到 {from}/{to} 汇率")))
}

pub async fn fill_fences(text: &str) -> String {
    const MARKER: &str = "```fx";
    let mut out = String::with_capacity(text.len());
    let mut rest = text;
    let mut cache: std::collections::HashMap<String, Option<Value>> =
        std::collections::HashMap::new();
    let Some(client) = http_client() else {
        return text.to_string();
    };

    while let Some(pos) = rest.find(MARKER) {
        let (before, tail) = rest.split_at(pos);
        out.push_str(before);
        let after_marker = &tail[MARKER.len()..];
        let trimmed = after_marker.trim_start_matches([' ', '\t']);
        let Some(after_nl) = trimmed
            .strip_prefix("\r\n")
            .or_else(|| trimmed.strip_prefix('\n'))
        else {
            out.push_str(MARKER);
            rest = after_marker;
            continue;
        };
        let Some(end) = after_nl.find("```") else {
            out.push_str(tail);
            return out;
        };
        let body = &after_nl[..end];
        let remaining = &after_nl[end + 3..];

        let parsed = serde_json::from_str::<Value>(body.trim()).ok();
        let replacement = match parsed {
            Some(v) if is_full_view(&v) => format!("{MARKER}\n{body}```"),
            Some(v) => match request_of(&v) {
                Some(req) => {
                    let key = serde_json::to_string(&v).unwrap_or_default();
                    if !cache.contains_key(&key) {
                        cache.insert(key.clone(), build_view(&client, &req).await);
                    }
                    match cache.get(&key).cloned().flatten() {
                        Some(view) => fence_body(&view),
                        None => "（暂时取不到该货币对的汇率，请稍后再试。）".to_string(),
                    }
                }
                None => format!("{MARKER}\n{body}```"),
            },
            None => format!("{MARKER}\n{body}```"),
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

    #[test]
    fn request_shape_is_validated() {
        let req = request_of(&json!({"from": "usd", "to": "CNY", "amount": 100}))
            .expect("lowercase code is normalized");
        assert_eq!(req.from, "USD");
        assert_eq!(req.to, "CNY");
        assert_eq!(req.amount, 100.0);

        // 缺省金额按 1 兑。
        let unit = request_of(&json!({"from": "USD", "to": "CNY"})).expect("unit request");
        assert_eq!(unit.amount, 1.0);

        // 非法形状：同币对、中文币名、负金额、超大金额。
        assert!(request_of(&json!({"from": "USD", "to": "USD"})).is_none());
        assert!(request_of(&json!({"from": "美元", "to": "CNY"})).is_none());
        assert!(request_of(&json!({"from": "USD", "to": "CNY", "amount": -1})).is_none());
        assert!(request_of(&json!({"from": "USD", "to": "CNY", "amount": 2e12})).is_none());
        assert!(request_of(&json!({"from": "USD"})).is_none());
    }

    #[test]
    fn full_view_is_passed_through() {
        let full = json!({
            "from": "USD", "to": "CNY", "amount": 100.0,
            "converted": 723.1, "rate": 7.231, "date": "2026-11-13"
        });
        assert!(is_full_view(&full));
        // 只有 rate 没有 converted 不算完整视图（补全会重取）。
        assert!(!is_full_view(
            &json!({"from": "USD", "to": "CNY", "rate": 7.2})
        ));
        // 负汇率或零汇率不算完整视图。
        assert!(!is_full_view(
            &json!({"from": "USD", "to": "CNY", "converted": -1.0, "rate": 7.2})
        ));
    }

    #[tokio::test]
    async fn non_json_body_is_left_as_is() {
        let bad = "```fx\n{not json}\n```";
        assert_eq!(fill_fences(bad).await, bad);
    }
}
