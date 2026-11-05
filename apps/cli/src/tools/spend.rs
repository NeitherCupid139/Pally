//! 消费记账工具（P1.12「消费」）。
//!
//! 契约：
//! - 账本内容全部来自**用户主动发来的账单**（会话里说一句或粘贴账单文本），
//!   模型提取字段后调 `spend_log`——没有系统数据源，不碰任何支付通道
//!   （记账 ≠ 付款，`payment.*` 的 R3 不适用于这里，但描述里必须说清）；
//! - 字段可信边界：金额/分类/备注是模型从用户文本里提取的，系统不做二次
//!   猜测——金额必须 > 0 且有 sane 上限，日期解析失败如实报错。

use std::sync::Arc;

use async_trait::async_trait;
use serde_json::Value;
use tokio_util::sync::CancellationToken;

use crate::engine::{ToolOutcome, ToolRunner};
use crate::error::{Error, Result};
use crate::store::Store;
use chrono::TimeZone;

const DAY_MS: i64 = 86_400_000;
/// 金额 sane 上限：拦手滑多打一个 0 造成的百万级错账。
const AMOUNT_MAX: f64 = 1_000_000.0;

/// `spend_log`：记一笔支出。
#[derive(Clone)]
pub struct SpendLogTool {
    store: Store,
}

impl SpendLogTool {
    pub fn new(store: &Store) -> Self {
        Self {
            store: store.clone(),
        }
    }
}

#[async_trait]
impl ToolRunner for SpendLogTool {
    fn name(&self) -> &str {
        "spend_log"
    }

    fn description(&self) -> &str {
        "记一笔支出到用户的消费账本（只记账，不付款、不调用任何支付）。\
         从用户发来的账单内容里提取金额与说明后调用。"
    }

    fn schema(&self) -> Value {
        serde_json::json!({
            "type": "object",
            "properties": {
                "amount": {
                    "type": "number",
                    "description": "支出金额（正数）"
                },
                "category": {
                    "type": "string",
                    "description": "分类，如：餐饮 / 交通 / 购物；没有就省略"
                },
                "note": {
                    "type": "string",
                    "description": "备注原文（商户、内容等），没有就省略"
                },
                "date": {
                    "type": "string",
                    "description": "消费日期 YYYY-MM-DD；缺省=今天"
                }
            },
            "required": ["amount"]
        })
    }

    async fn run(
        &self,
        _call_id: &str,
        params: Value,
        _signal: CancellationToken,
        _on_update: Arc<dyn Fn(String) + Send + Sync>,
    ) -> Result<ToolOutcome> {
        let amount = params["amount"]
            .as_f64()
            .ok_or_else(|| Error::tool("spend_log", "缺少 amount（数字金额）"))?;
        if !(amount > 0.0 && amount <= AMOUNT_MAX) {
            return Err(Error::tool(
                "spend_log",
                format!("金额必须在 (0, {AMOUNT_MAX}] 内：{amount}"),
            ));
        }
        let now = crate::util::now_ms();
        let spent_at = match params["date"].as_str() {
            Some(d) if !d.trim().is_empty() => {
                let d = chrono::NaiveDate::parse_from_str(d.trim(), "%Y-%m-%d").map_err(|e| {
                    Error::tool("spend_log", format!("日期格式应为 YYYY-MM-DD：{e}"))
                })?;
                // 当地零点不可得（无时区配置），按本地日期的午间记账，避免跨日漂移。
                let dt = d
                    .and_hms_opt(12, 0, 0)
                    .ok_or_else(|| Error::tool("spend_log", "日期超出可表示范围"))?;
                chrono::Local
                    .from_local_datetime(&dt)
                    .single()
                    .map(|t| t.timestamp_millis())
                    .ok_or_else(|| Error::tool("spend_log", "本地时间转换失败"))?
            }
            _ => now,
        };
        let category = params["category"]
            .as_str()
            .map(str::trim)
            .filter(|s| !s.is_empty());
        let note = params["note"]
            .as_str()
            .map(str::trim)
            .filter(|s| !s.is_empty());
        let id = self
            .store
            .insert_spend_record(amount, category, note, spent_at, now)?;
        Ok(ToolOutcome {
            text: format!(
                "已记账：{} {}（{}）",
                amount,
                category.unwrap_or("未分类"),
                note.unwrap_or("")
            )
            .trim_end()
            .to_string(),
            details: serde_json::json!({ "id": id, "amount": amount, "spent_at": spent_at }),
            is_error: false,
            terminate: false,
        })
    }
}

/// `spend_summary`：查询一段时间内的消费汇总。
#[derive(Clone)]
pub struct SpendSummaryTool {
    store: Store,
}

impl SpendSummaryTool {
    pub fn new(store: &Store) -> Self {
        Self {
            store: store.clone(),
        }
    }
}

#[async_trait]
impl ToolRunner for SpendSummaryTool {
    fn name(&self) -> &str {
        "spend_summary"
    }

    fn description(&self) -> &str {
        "查询用户消费账本的汇总：时间段内总额、笔数、按分类的小计与最大单笔。\
         只统计用户主动记账的内容，不代表全部消费。"
    }

    fn schema(&self) -> Value {
        serde_json::json!({
            "type": "object",
            "properties": {
                "days": {
                    "type": "integer",
                    "description": "回看天数 1-90，默认 30"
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
        let days = params["days"].as_u64().unwrap_or(30).clamp(1, 90) as i64;
        let now = crate::util::now_ms();
        let rows = self.store.list_spend_records_since(now - days * DAY_MS)?;
        if rows.is_empty() {
            return Ok(ToolOutcome {
                text: format!(
                    "最近 {days} 天账本里没有记录。发我账单内容（如「午餐 30 元」），我帮你记。"
                ),
                details: serde_json::json!({ "days": days, "count": 0 }),
                is_error: false,
                terminate: false,
            });
        }
        let total: f64 = rows.iter().map(|(_, a, _, _)| *a).sum();
        let mut by_cat: Vec<(String, f64)> = Vec::new();
        for (_, a, c, _) in &rows {
            let key = c.clone().unwrap_or_else(|| "未分类".into());
            match by_cat.iter_mut().find(|(k, _)| *k == key) {
                Some((_, v)) => *v += *a,
                None => by_cat.push((key, *a)),
            }
        }
        by_cat.sort_by(|x, y| y.1.total_cmp(&x.1));
        let (max_ts, max_a, max_note) = match rows.iter().max_by(|x, y| x.1.total_cmp(&y.1)) {
            Some((ts, a, _, n)) => (*ts, *a, n.clone()),
            None => (0, 0.0, None),
        };
        let cats: Vec<String> = by_cat
            .iter()
            .take(6)
            .map(|(k, v)| format!("{k} {:.0}", v))
            .collect();
        Ok(ToolOutcome {
            text: format!(
                "最近 {} 天共 {} 笔、合计 {:.2}（{}）；最大单笔 {:.2}（{}）。",
                days,
                rows.len(),
                total,
                cats.join("、"),
                max_a,
                max_note.as_deref().unwrap_or("")
            ),
            details: serde_json::json!({
                "days": days,
                "count": rows.len(),
                "total": total,
                "by_category": by_cat,
                "max_single": { "amount": max_a, "spent_at": max_ts },
            }),
            is_error: false,
            terminate: false,
        })
    }
}
