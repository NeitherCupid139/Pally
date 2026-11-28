//! 股市围栏补全（Yahoo Finance chart，免 Key）。
//!
//! 模型在回答末尾只写**请求形状**的 ```stock 围栏（标的代码或公司名），不自己
//! 编造行情；CLI 在任务结果落库前确定性地抓取 1H / 1D / 1W / 1M 四个周期的
//! 蜡烛，把围栏体替换成完整 `StockCardView` JSON，UI 的严格解析
//! （`shared/ui/src/card-directive.ts`）把它渲染成首方 `StockCard`。见 ADR-0022。
//!
//! 边界：
//! - 只是任务结果的后处理，只读、无副作用；
//! - 标的只发给 `query1.finance.yahoo.com`，不带 Key、身份或正文；
//! - 取数失败就如实替换成一句说明，**不补假行情**；
//! - 模型若已产出完整 `periods`（例如经搜索 MCP），原样保留。

use std::time::Duration;

use serde_json::{json, Value};

const CHART_URL: &str = "https://query1.finance.yahoo.com/v8/finance/chart/";
const SEARCH_URL: &str = "https://query1.finance.yahoo.com/v1/finance/search";
/// 腾讯行情搜索：中文公司名 → 代码（Yahoo 搜索不认中文名）。
const SUGGEST_URL: &str = "https://smartbox.gtimg.cn/s3/";

fn http_client() -> Option<reqwest::Client> {
    reqwest::Client::builder()
        .user_agent("Mozilla/5.0 Pally/0.1 (local personal agent)")
        .timeout(Duration::from_secs(10))
        .build()
        .ok()
}

struct PeriodSpec {
    key: &'static str,
    label: &'static str,
    caption: &'static str,
    range: &'static str,
    interval: &'static str,
    take: Option<usize>,
}

const PERIODS: [PeriodSpec; 4] = [
    PeriodSpec {
        key: "1H",
        label: "1时",
        caption: "过去一小时",
        range: "1d",
        interval: "5m",
        take: Some(12),
    },
    PeriodSpec {
        key: "1D",
        label: "1日",
        caption: "过去一天",
        range: "1d",
        interval: "30m",
        take: None,
    },
    PeriodSpec {
        key: "1W",
        label: "1周",
        caption: "过去一周",
        range: "5d",
        interval: "60m",
        take: Some(24),
    },
    PeriodSpec {
        key: "1M",
        label: "1月",
        caption: "过去一个月",
        range: "1mo",
        interval: "1d",
        take: None,
    },
];

struct StockRequest {
    symbol: Option<String>,
    query: Option<String>,
    name: Option<String>,
    initial: Option<String>,
}

fn is_ticker(s: &str) -> bool {
    !s.is_empty()
        && s.chars()
            .all(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | '-' | '=' | '^'))
}

/// 常见代码写法 → Yahoo 代码：
/// `600519` / `sh600519` → `600519.SS`；`000001` / `sz000001` → `000001.SZ`；
/// `00700` / `hk00700` → `0700.HK`；其余按原样大写。
fn normalize_symbol(raw: &str) -> String {
    let s = raw.trim();
    let lower = s.to_ascii_lowercase();
    for (prefix, suffix) in [("sh", ".SS"), ("sz", ".SZ"), ("hk", ".HK")] {
        if let Some(code) = lower.strip_prefix(prefix) {
            if code.chars().all(|c| c.is_ascii_digit()) && !code.is_empty() {
                return format!("{code}{suffix}");
            }
        }
    }
    if let Some(code) = lower.strip_prefix("us") {
        if code.chars().all(|c| c.is_ascii_alphanumeric()) && !code.is_empty() {
            return code.to_ascii_uppercase();
        }
    }
    if s.chars().all(|c| c.is_ascii_digit()) {
        if s.len() == 6 {
            if s.starts_with('6') || s.starts_with('9') {
                return format!("{s}.SS");
            }
            if s.starts_with('0') || s.starts_with('3') {
                return format!("{s}.SZ");
            }
        }
        if s.len() == 5 {
            // Yahoo 的港股代码是 4 位：00700 → 0700。
            let trimmed = s.trim_start_matches('0');
            let code = format!("{:0>4}", trimmed);
            return format!("{code}.HK");
        }
    }
    s.to_ascii_uppercase()
}

fn request_of(v: &Value) -> Option<StockRequest> {
    let o = v.as_object()?;
    let raw_symbol = o.get("symbol").and_then(Value::as_str).map(str::trim);
    let raw_query = o.get("query").and_then(Value::as_str).map(str::trim);
    let mut symbol = None;
    let mut query = None;
    match raw_symbol {
        Some(s) if !s.is_empty() && is_ticker(s) => symbol = Some(normalize_symbol(s)),
        Some(s) if !s.is_empty() => query = Some(s.to_string()),
        _ => {}
    }
    if query.is_none() {
        if let Some(q) = raw_query {
            if !q.is_empty() {
                query = Some(q.to_string());
            }
        }
    }
    if symbol.is_none() && query.is_none() {
        return None;
    }
    Some(StockRequest {
        symbol,
        query,
        name: o.get("name").and_then(Value::as_str).map(str::to_string),
        initial: o.get("initial").and_then(Value::as_str).map(str::to_string),
    })
}

/// 完整视图：periods 里每项都有 key 与 candles。原样直通，不再联网。
fn is_full_view(v: &Value) -> bool {
    v.get("periods")
        .and_then(Value::as_array)
        .map(|list| {
            !list.is_empty()
                && list.iter().all(|p| {
                    p.get("key").and_then(Value::as_str).is_some()
                        && p.get("candles").and_then(Value::as_array).is_some()
                })
        })
        .unwrap_or(false)
}

async fn yahoo_search(client: &reqwest::Client, query: &str) -> Option<(String, Option<String>)> {
    let resp = client
        .get(SEARCH_URL)
        .query(&[("q", query), ("quotesCount", "5"), ("newsCount", "0")])
        .send()
        .await
        .ok()?;
    if !resp.status().is_success() {
        return None;
    }
    let value = resp.json::<Value>().await.ok()?;
    let first = value.get("quotes")?.as_array()?.first()?;
    let symbol = first.get("symbol")?.as_str()?.to_string();
    let name = first
        .get("shortname")
        .and_then(Value::as_str)
        .or_else(|| first.get("longname").and_then(Value::as_str))
        .map(str::to_string);
    Some((symbol, name))
}

/// 腾讯 `v_hint` 的代码 → Yahoo 代码；带市场前缀的（sh / sz / hk / us）。
fn symbol_of_hint(market: &str, code: &str) -> Option<String> {
    match market {
        "sh" => Some(format!("{code}.SS")),
        "sz" => Some(format!("{code}.SZ")),
        "hk" => {
            let trimmed = code.trim_start_matches('0');
            Some(format!("{:0>4}.HK", trimmed))
        }
        "us" => {
            let base = code.split('.').next()?;
            if base.is_empty() {
                None
            } else {
                Some(base.to_ascii_uppercase())
            }
        }
        _ => None,
    }
}

/// 腾讯搜索：`v_hint="sh~600519~贵州茅台~gzmt~GP-A"`（`^` 分隔多条）。
async fn tencent_suggest(
    client: &reqwest::Client,
    query: &str,
) -> Option<(String, Option<String>)> {
    let resp = client
        .get(SUGGEST_URL)
        .query(&[("q", query), ("t", "all")])
        .send()
        .await
        .ok()?;
    if !resp.status().is_success() {
        return None;
    }
    let text = resp.text().await.ok()?;
    let body = text.strip_prefix("v_hint=\"")?.split('"').next()?;
    let first = body.split('^').next()?;
    let parts: Vec<&str> = first.split('~').collect();
    let market = *parts.first()?;
    let code = *parts.get(1)?;
    let symbol = symbol_of_hint(market, code)?;
    let name = parts.get(2).and_then(|raw| {
        // 腾讯把中文名输出成 `\uXXXX`，用 JSON 字符串解码一次。
        serde_json::from_str::<String>(&format!("\"{raw}\"")).ok()
    });
    Some((symbol, name))
}

/// 标的解析：显式代码直用；中文名先走腾讯搜索，英文名先走 Yahoo 搜索。
async fn resolve_symbol(
    client: &reqwest::Client,
    req: &StockRequest,
) -> Option<(String, Option<String>)> {
    if let Some(symbol) = &req.symbol {
        return Some((symbol.clone(), None));
    }
    let query = req.query.as_ref()?;
    let chinese = !query.is_ascii();
    if chinese {
        if let Some(found) = tencent_suggest(client, query).await {
            return Some(found);
        }
    }
    if let Some(found) = yahoo_search(client, query).await {
        return Some(found);
    }
    tencent_suggest(client, query).await
}

fn label_of(timestamp: i64, offset: i32, key: &str) -> String {
    let Some(dt) = chrono::DateTime::from_timestamp(timestamp, 0) else {
        return String::new();
    };
    let Some(off) = chrono::FixedOffset::east_opt(offset) else {
        return dt.format("%H:%M").to_string();
    };
    let local = dt.with_timezone(&off);
    match key {
        "1M" => local.format("%m/%d").to_string(),
        "1W" => local.format("%m/%d %H:%M").to_string(),
        _ => local.format("%H:%M").to_string(),
    }
}

fn period_of(result: &Value, spec: &PeriodSpec) -> Option<Value> {
    let timestamps = result.get("timestamp")?.as_array()?;
    let quote = result
        .get("indicators")?
        .get("quote")?
        .as_array()?
        .first()?;
    let opens = quote.get("open")?.as_array()?;
    let closes = quote.get("close")?.as_array()?;
    let highs = quote.get("high")?.as_array()?;
    let lows = quote.get("low")?.as_array()?;
    let offset = result
        .get("meta")
        .and_then(|m| m.get("gmtoffset"))
        .and_then(Value::as_i64)
        .unwrap_or(0) as i32;

    let mut rows: Vec<(i64, f64, f64, f64, f64)> = Vec::new();
    for i in 0..timestamps.len() {
        let Some(ts) = timestamps.get(i).and_then(Value::as_i64) else {
            continue;
        };
        let vals = [
            opens.get(i).and_then(Value::as_f64),
            closes.get(i).and_then(Value::as_f64),
            highs.get(i).and_then(Value::as_f64),
            lows.get(i).and_then(Value::as_f64),
        ];
        if let [Some(o), Some(c), Some(h), Some(l)] = vals {
            rows.push((ts, o, c, h, l));
        }
    }
    if rows.len() < 2 {
        return None;
    }
    let take = spec.take.unwrap_or(rows.len()).min(rows.len());
    let rows = &rows[rows.len() - take..];
    let first_open = rows.first()?.1;
    let last_close = rows.last()?.2;
    let change = if first_open != 0.0 {
        (last_close - first_open) / first_open
    } else {
        0.0
    };

    let candles: Vec<Value> = rows
        .iter()
        .map(|(_, o, c, h, l)| json!({ "o": o, "c": c, "h": h, "l": l }))
        .collect();
    let labels: Vec<String> = rows
        .iter()
        .map(|(ts, _, _, _, _)| label_of(*ts, offset, spec.key))
        .collect();

    Some(json!({
        "key": spec.key,
        "label": spec.label,
        "caption": spec.caption,
        "change": change,
        "candles": candles,
        "labels": labels,
    }))
}

async fn fetch_period(
    client: &reqwest::Client,
    symbol: &str,
    spec: &PeriodSpec,
) -> Option<(Value, Value)> {
    let resp = client
        .get(format!("{CHART_URL}{symbol}"))
        .query(&[("range", spec.range), ("interval", spec.interval)])
        .send()
        .await
        .ok()?;
    if !resp.status().is_success() {
        return None;
    }
    let value = resp.json::<Value>().await.ok()?;
    let result = value
        .get("chart")?
        .get("result")?
        .as_array()?
        .first()?
        .clone();
    let period = period_of(&result, spec)?;
    let meta = result.get("meta")?.clone();
    Some((period, meta))
}

async fn build_view(client: &reqwest::Client, req: &StockRequest) -> Option<Value> {
    let (symbol, search_name) = resolve_symbol(client, req).await?;

    let mut periods: Vec<Value> = Vec::new();
    let mut meta = Value::Null;
    for spec in &PERIODS {
        if let Some((period, m)) = fetch_period(client, &symbol, spec).await {
            periods.push(period);
            if meta.is_null() {
                meta = m;
            }
        }
    }
    if periods.is_empty() {
        return None;
    }

    let currency = meta
        .get("currency")
        .and_then(Value::as_str)
        .unwrap_or("")
        .to_string();
    let price = meta
        .get("regularMarketPrice")
        .and_then(Value::as_f64)
        .or_else(|| {
            periods
                .first()
                .and_then(|p| p.get("candles"))
                .and_then(Value::as_array)
                .and_then(|a| a.last())
                .and_then(|c| c.get("c"))
                .and_then(Value::as_f64)
        })
        .unwrap_or(0.0);
    let market_name = meta
        .get("shortName")
        .and_then(Value::as_str)
        .or_else(|| meta.get("longName").and_then(Value::as_str))
        .map(str::to_string);
    let name = req
        .name
        .clone()
        .or(search_name)
        .or(market_name)
        .unwrap_or_else(|| symbol.clone());
    let initial = req
        .initial
        .clone()
        .filter(|k| {
            periods
                .iter()
                .any(|p| p.get("key").and_then(Value::as_str) == Some(k.as_str()))
        })
        .unwrap_or_else(|| {
            if periods
                .iter()
                .any(|p| p.get("key").and_then(Value::as_str) == Some("1D"))
            {
                "1D".to_string()
            } else {
                periods
                    .first()
                    .and_then(|p| p.get("key"))
                    .and_then(Value::as_str)
                    .unwrap_or("1D")
                    .to_string()
            }
        });

    Some(json!({
        "name": name,
        "pair": if currency.is_empty() { symbol } else { format!("{symbol} / {currency}") },
        "price": price,
        "periods": periods,
        "initial": initial,
    }))
}

fn fence_body(v: &Value) -> String {
    format!(
        "```stock\n{}\n```",
        serde_json::to_string(v).unwrap_or_else(|_| "{}".to_string())
    )
}

/// 按股票代码或公司名拉取真实行情数据（供 `stock_quote` 工具给 A2UI 渲染）。
pub async fn fetch_quote(query: &str) -> crate::error::Result<Value> {
    let q = query.trim();
    if q.is_empty() {
        return Err(crate::error::Error::tool("stock_quote", "缺少股票代码或公司名"));
    }
    let client = http_client()
        .ok_or_else(|| crate::error::Error::tool("stock_quote", "HTTP 客户端初始化失败"))?;
    let req = request_of(&json!({ "symbol": q }))
        .ok_or_else(|| crate::error::Error::tool("stock_quote", "无法解析股票代码或公司名"))?;
    build_view(&client, &req)
        .await
        .ok_or_else(|| crate::error::Error::tool("stock_quote", format!("暂时取不到「{q}」的行情")))
}

pub async fn fill_fences(text: &str) -> String {
    const MARKER: &str = "```stock";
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
                        None => "（暂时取不到该标的的行情，请稍后再试。）".to_string(),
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
