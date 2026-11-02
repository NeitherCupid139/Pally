//! `pally tool` —— 直接执行一个工具（仍走策略 + 幂等 + 审计）。

use crate::config::Config;
use crate::error::{self, Result};
use crate::runtime::task::TaskState;
use crate::runtime::Runtime;
use crate::tools;
use crate::util::short;

pub async fn run(
    cfg: Config,
    name: String,
    params: String,
    resource: String,
    task: Option<String>,
) -> Result<()> {
    let rt = Runtime::open(cfg)?;
    // 一次性任务（未指定 --task）由本命令自建，也由本命令负责送到终态。
    let one_shot = task.is_none();
    let task_id = match task {
        Some(t) => super::resolve_id(&rt, &t)?,
        None => rt.create_task(&format!("tool:{name}"), None)?.id,
    };
    let params: serde_json::Value = serde_json::from_str(&params)
        .map_err(|e| error::Error::config(format!("参数不是合法 JSON：{e}")))?;
    let fail_one_shot = |reason: &str| {
        if one_shot {
            let _ = rt.store.set_error(&task_id, Some(reason));
            let _ = rt.store.transition(&task_id, TaskState::Failed);
        }
    };
    let out = match rt
        .exec_tool(
            &task_id,
            tools::ExecRequest {
                tool: name.clone(),
                params,
                resource,
                action: None,
            },
        )
        .await
    {
        Ok(out) => out,
        Err(e) => {
            // 失败（参数不合 schema / 工具未注册 / runner 报错）也要落终态，
            // 否则残留 `running`，下次启动被当成「上次运行中断」。
            fail_one_shot(&e.to_string());
            return Err(e);
        }
    };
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
            fail_one_shot(&format!("策略拒绝：{reason}"));
        }
    }
    Ok(())
}
