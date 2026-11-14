//! 子命令实现（bin 侧展示层）。
//!
//! 这里**只有**参数解析、终端输出与对 `runtime::*` 的编排调用；
//! 业务逻辑一律下沉到库内（`runtime` / `tools` / `approval` …）。
//! `serve` 与各子命令不得复制逻辑（`TECH_STACK.md` §1.5）。

pub mod account;
pub mod approval;
pub mod audit;
pub mod bot;
pub mod cost;
pub mod craft;
pub mod device;
pub mod federation;
pub mod import;
pub mod mcp;
pub mod model;
pub mod plugins;
pub mod policy;
pub mod port;
pub mod project;
pub mod relay;
pub mod run;
pub mod secret;
pub mod serve;
pub mod task;
pub mod tool;
pub mod usage;

use crate::error::{Error, Result};
use crate::runtime::Runtime;

/// 允许用短 id（尾部 8 位）或任意唯一片段指代任务。
///
/// 走 SQL 的 id 列查询（`instr` 包含匹配），不再把全表行（含 prompt /
/// result 全文）读进内存过滤。
pub(crate) fn resolve_id(rt: &Runtime, given: &str) -> Result<String> {
    let ids = rt.store.find_ids_containing(given)?;
    if ids.iter().any(|id| id == given) {
        return Ok(given.to_string());
    }
    match ids.len() {
        0 => Err(Error::store(format!("找不到任务：{given}"))),
        1 => Ok(ids[0].clone()),
        _ => Err(Error::store(format!(
            "id 片段 {given} 命中多个任务，请写长一点"
        ))),
    }
}

/// 审批 id 解析：接受完整 id，或**任意唯一片段**（终端里显示的是尾部 8 位）。
pub(crate) fn resolve_id_approval(rt: &Runtime, given: &str) -> Result<String> {
    let all = rt.approvals.pending("%")?;
    if let Some(a) = all.iter().find(|a| a.id == given) {
        return Ok(a.id.clone());
    }
    let matches: Vec<_> = all.iter().filter(|a| a.id.contains(given)).collect();
    match matches.len() {
        0 => Err(Error::approval(format!("找不到待审批：{given}"))),
        1 => Ok(matches[0].id.clone()),
        _ => Err(Error::approval("id 片段命中多个审批，请写长一点")),
    }
}
