//! `pally tool` —— 直接执行一个工具（仍走策略 + 幂等 + 审计）。

use pally::config::Config;
use pally::error::{self, Result};
use pally::runtime::task::TaskState;
use pally::runtime::Runtime;
use pally::tools;
use pally::util::short;

pub async fn run(
    cfg: Config,
    name: String,
    params: String,
    resource: String,
    task: Option<String>,
) -> Result<()> {
    let rt = Runtime::open(cfg)?;
    let task_id = match task {
        Some(t) => super::resolve_id(&rt, &t)?,
        None => rt.create_task(&format!("tool:{name}"), None)?.id,
    };
    let params: serde_json::Value = serde_json::from_str(&params)
        .map_err(|e| error::Error::config(format!("参数不是合法 JSON：{e}")))?;
    let out = rt
        .exec_tool(
            &task_id,
            tools::ExecRequest {
                tool: name.clone(),
                params,
                resource,
                action: None,
            },
        )
        .await?;
    match out {
        tools::ExecOutcome::Done {
            text, from_cache, ..
        } => {
            println!("{text}");
            if from_cache {
                eprintln!("（幂等命中：这次没有重复产生副作用）");
            }
            // 一次性工具调用 = 一次完整任务，落到终态。
            let _ = rt.store.transition(&task_id, TaskState::Succeeded);
        }
        tools::ExecOutcome::WaitingApproval { approval_id, risk } => {
            println!(
                "停在审批闸门（{}）。审批 id = {}。用 `pally approval grant {}` 批准。",
                risk.as_str(),
                short(&approval_id),
                short(&approval_id)
            );
        }
        tools::ExecOutcome::Denied { reason } => {
            println!("策略拒绝：{reason}");
        }
    }
    Ok(())
}
