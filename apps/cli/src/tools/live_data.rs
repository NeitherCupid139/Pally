//! 实时公共数据只读工具（天气 / 股票行情 / 汇率）：
//! 复用 `crate::weather`、`crate::stock`、`crate::fx` 的免 Key 公开数据源，
//! 返回结构化真实数据供模型生成 A2UI（```a2ui）动态界面。

use std::sync::Arc;

use async_trait::async_trait;
use serde_json::{json, Value};
use tokio_util::sync::CancellationToken;

use crate::engine::{ToolOutcome, ToolRunner};
use crate::error::Result;

/// 查实时天气与未来 7 天预报（Open-Meteo，免 Key）。
pub struct WeatherGetTool;

#[async_trait]
impl ToolRunner for WeatherGetTool {
    fn name(&self) -> &str {
        "weather_get"
    }

    fn description(&self) -> &str {
        "查询指定城市的实时天气与未来 7 天预报（温度、体感、湿度、风速、降水概率与降水量）。拿到真实数据后请用 ```a2ui 渲染天气卡片，不要编造数值。"
    }

    fn schema(&self) -> Value {
        json!({
            "type": "object",
            "properties": {
                "city": {
                    "type": "string",
                    "description": "城市名（中文或英文，如「上海」「北京」「新加坡」「Tokyo」）"
                },
                "days": {
                    "type": "integer",
                    "description": "用户关心的预报天数（1-7，缺省 7）",
                    "minimum": 1,
                    "maximum": 7
                }
            },
            "required": ["city"]
        })
    }

    async fn run(
        &self,
        _call_id: &str,
        params: Value,
        _signal: CancellationToken,
        _on_update: Arc<dyn Fn(String) + Send + Sync>,
    ) -> Result<ToolOutcome> {
        let city = params
            .get("city")
            .and_then(Value::as_str)
            .unwrap_or("")
            .trim();
        let days = params.get("days").and_then(Value::as_i64).unwrap_or(7);
        let view = crate::weather::fetch_view(city, days).await?;
        let text = serde_json::to_string(&view).unwrap_or_else(|_| "{}".to_string());
        Ok(ToolOutcome {
            text,
            details: view,
            is_error: false,
        })
    }
}

/// 查实时股票行情与多周期走势（Yahoo Finance / 腾讯搜索，免 Key）。
pub struct StockQuoteTool;

#[async_trait]
impl ToolRunner for StockQuoteTool {
    fn name(&self) -> &str {
        "stock_quote"
    }

    fn description(&self) -> &str {
        "查询指定股票/ETF/指数的实时价格与多周期（1H/1D/1W/1M）涨跌幅和收盘价序列。拿到真实数据后请用 ```a2ui 渲染行情卡片（可用 Tabs 切周期），不要编造行情。"
    }

    fn schema(&self) -> Value {
        json!({
            "type": "object",
            "properties": {
                "symbol": {
                    "type": "string",
                    "description": "股票代码或公司名（如 AAPL、NVDA、600519、00700、贵州茅台、腾讯）"
                }
            },
            "required": ["symbol"]
        })
    }

    async fn run(
        &self,
        _call_id: &str,
        params: Value,
        _signal: CancellationToken,
        _on_update: Arc<dyn Fn(String) + Send + Sync>,
    ) -> Result<ToolOutcome> {
        let symbol = params
            .get("symbol")
            .and_then(Value::as_str)
            .unwrap_or("")
            .trim();
        let raw = crate::stock::fetch_quote(symbol).await?;
        // 压缩每个周期的 candles 为收盘价数组 + 最高/最低，方便 A2UI 直接渲染各周期摘要与走势数据。
        let periods: Vec<Value> = raw
            .get("periods")
            .and_then(Value::as_array)
            .map(|list| {
                list.iter()
                    .map(|p| {
                        let candles = p
                            .get("candles")
                            .and_then(Value::as_array)
                            .map(Vec::as_slice)
                            .unwrap_or_default();
                        let points: Vec<f64> = candles
                            .iter()
                            .filter_map(|c| c.get("c").and_then(Value::as_f64))
                            .map(|v| (v * 100.0).round() / 100.0)
                            .collect();
                        let high = candles
                            .iter()
                            .filter_map(|c| c.get("h").and_then(Value::as_f64))
                            .fold(f64::NEG_INFINITY, f64::max);
                        let low = candles
                            .iter()
                            .filter_map(|c| c.get("l").and_then(Value::as_f64))
                            .fold(f64::INFINITY, f64::min);
                        let change_pct = p
                            .get("change")
                            .and_then(Value::as_f64)
                            .map(|c| (c * 10000.0).round() / 100.0)
                            .unwrap_or(0.0);
                        json!({
                            "key": p.get("key"),
                            "label": p.get("label"),
                            "caption": p.get("caption"),
                            "change_pct": change_pct,
                            "high": if high.is_finite() { json!((high * 100.0).round() / 100.0) } else { Value::Null },
                            "low": if low.is_finite() { json!((low * 100.0).round() / 100.0) } else { Value::Null },
                            "points": points,
                        })
                    })
                    .collect()
            })
            .unwrap_or_default();
        let summary = json!({
            "name": raw.get("name"),
            "pair": raw.get("pair"),
            "price": raw.get("price"),
            "initial": raw.get("initial"),
            "periods": periods,
        });
        let text = serde_json::to_string(&summary).unwrap_or_else(|_| "{}".to_string());
        Ok(ToolOutcome {
            text,
            details: summary,
            is_error: false,
        })
    }
}

/// 查实时外汇参考汇率（Frankfurter / ECB，免 Key）。
pub struct FxRateTool;

#[async_trait]
impl ToolRunner for FxRateTool {
    fn name(&self) -> &str {
        "fx_rate"
    }

    fn description(&self) -> &str {
        "查询两种货币之间的实时参考汇率并换算金额（如 USD 换 CNY）。拿到真实汇率后请用 ```a2ui 渲染换算卡片，不要编造汇率。"
    }

    fn schema(&self) -> Value {
        json!({
            "type": "object",
            "properties": {
                "from": {
                    "type": "string",
                    "description": "源货币 3 位 ISO 代码（如 USD、EUR、JPY、CNY）"
                },
                "to": {
                    "type": "string",
                    "description": "目标货币 3 位 ISO 代码（如 CNY、USD、HKD、SGD）"
                },
                "amount": {
                    "type": "number",
                    "description": "换算金额（缺省 1）"
                }
            },
            "required": ["from", "to"]
        })
    }

    async fn run(
        &self,
        _call_id: &str,
        params: Value,
        _signal: CancellationToken,
        _on_update: Arc<dyn Fn(String) + Send + Sync>,
    ) -> Result<ToolOutcome> {
        let from = params
            .get("from")
            .and_then(Value::as_str)
            .unwrap_or("")
            .trim();
        let to = params
            .get("to")
            .and_then(Value::as_str)
            .unwrap_or("")
            .trim();
        let amount = params.get("amount").and_then(Value::as_f64).unwrap_or(1.0);
        let view = crate::fx::fetch_rate(from, to, amount).await?;
        let text = serde_json::to_string(&view).unwrap_or_else(|_| "{}".to_string());
        Ok(ToolOutcome {
            text,
            details: view,
            is_error: false,
        })
    }
}
