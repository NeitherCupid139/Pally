//! `pally approval` —— 审批查看与决定。
//!
//! 决定的业务流程（哈希复核 → 任务恢复 → 执行待决请求）在
//! `runtime::grant_approval` / `runtime::reject_approval`，与 IPC 的
//! `approval.decide` 共用同一份实现。

use clap::Subcommand;

use crate::config::Config;
use crate::error::{self, Result};
use crate::runtime::Runtime;
use crate::tools;
use crate::util::{fmt_time, short, truncate};

use super::{resolve_id, resolve_id_approval};

#[derive(Subcommand)]
pub enum ApprovalCmd {
    List {
        #[arg(long)]
        task: Option<String>,
    },
    Grant {
        id: String,
    },
    Deny {
        id: String,
        #[arg(long)]
        reason: Option<String>,
    },
}

pub async fn run(cfg: Config, cmd: ApprovalCmd) -> Result<()> {
    let rt = std::sync::Arc::new(Runtime::open(cfg)?);
    match cmd {
        ApprovalCmd::List { task } => {
            let list = match task {
                Some(t) => {
                    let id = resolve_id(&rt, &t)?;
                    rt.approvals.pending(&id)?
                }
                None => rt.approvals.pending("%")?,
            };
            if list.is_empty() {
                println!("（没有待审批）");
                return Ok(());
            }
            for a in list {
                println!(
                    "{} {} {} {}  过期={}",
                    short(&a.id),
                    a.risk.as_str(),
                    a.action,
                    a.resource,
                    fmt_time(a.expires_at)
                );
            }
            Ok(())
        }
        ApprovalCmd::Grant { id } => {
            let id = resolve_id_approval(&rt, &id)?;
            match rt.grant_approval(&id).await? {
                Some((tool, tools::ExecOutcome::Done { text, .. })) => {
                    println!("已批准 {}", short(&id));
                    println!("执行 {tool} 完成：{}", truncate(&text, 200));
                }
                Some((tool, other)) => {
                    println!("已批准 {}", short(&id));
                    println!("执行 {tool} 结果：{other:?}");
                }
                None => println!("已批准 {}（没有待执行的请求）", short(&id)),
            }
            Ok(())
        }
        ApprovalCmd::Deny { id, reason } => {
            let id = resolve_id_approval(&rt, &id)?;
            rt.approvals
                .get(&id)?
                .ok_or_else(|| error::Error::approval("审批请求不存在"))?;
            rt.reject_approval(&id, reason.as_deref())?;
            println!("已拒绝 {}", short(&id));
            Ok(())
        }
    }
}
