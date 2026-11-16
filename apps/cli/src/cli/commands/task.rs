//! `pally task` —— 任务查看与人工干预。

use clap::Subcommand;

use crate::config::Config;
use crate::error::{self, Result};
use crate::runtime::run::{self, UncertainResolution};
use crate::runtime::Runtime;
use crate::util::{short, truncate};

use super::resolve_id;

#[derive(Subcommand)]
pub enum TaskCmd {
    List,
    Show {
        id: String,
    },
    /// 人工恢复 `interrupted` 任务（不自动重放）
    Resume {
        id: String,
    },
    /// 放弃 `interrupted` 任务
    Abandon {
        id: String,
    },
    /// 人工核对结果不明的 Run 步骤（task.inbox 的 `reconcile` 动作）。
    /// 带 `--applied` 表示已确认外部副作用生效；不带表示确认未生效。
    Reconcile {
        /// 步骤 ID（`task.inbox` 的短 ID 或完整 ID）
        step: String,
        #[arg(long)]
        applied: bool,
    },
    /// 清除某任务的对话 session（删 JSONL；任务行与审计不动）。
    /// 只允许终态任务；running / waiting_approval / interrupted 拒绝。
    ClearSession {
        id: String,
    },
    /// 建立 DAG 依赖边（父 → 子）。会拒绝自依赖与环（P3.2）。
    Dep {
        /// 父任务 id（或前缀）。
        parent: String,
        /// 子任务 id（或前缀）。
        child: String,
        /// 边类型：`fanout`（委派，默认）或 `join`（聚合）。
        #[arg(long, default_value = "fanout")]
        kind: String,
    },
    /// 跑一轮 DAG 调度：准入判定 + 失败传播（P3.2）。
    Schedule,
    /// 查看某任务的 DAG 视图：父任务、子任务、是否可准入。
    Graph {
        id: String,
    },
}

pub async fn run(cfg: Config, cmd: TaskCmd) -> Result<()> {
    let rt = Runtime::open(cfg)?;
    match cmd {
        TaskCmd::List => {
            let tasks = rt.store.list_tasks(None)?;
            if tasks.is_empty() {
                println!("（没有任务）");
                return Ok(());
            }
            println!("{:<10} {:<16} {:<6} 标题", "ID", "状态", "序号");
            for t in tasks {
                println!(
                    "{:<10} {:<16} {:<6} {}",
                    short(&t.id),
                    t.state.as_str(),
                    t.seq,
                    truncate(&t.title, 48)
                );
            }
            Ok(())
        }
        TaskCmd::Show { id } => {
            let id = resolve_id(&rt, &id)?;
            let t = rt
                .store
                .get_task(&id)?
                .ok_or_else(|| error::Error::store("任务不存在"))?;
            println!("id      : {}", t.id);
            println!("title   : {}", t.title);
            println!("state   : {}", t.state);
            println!("seq     : {}", t.seq);
            println!("session : {}", t.session_id.unwrap_or_default());
            println!(
                "project : {}",
                match &t.project_id {
                    Some(pid) => rt
                        .store
                        .project_get(pid)?
                        .map(|p| format!("{}（{}）", p.name, short(&p.id)))
                        .unwrap_or_else(|| pid.clone()),
                    None => "（不属于任何项目）".into(),
                }
            );
            println!("error   : {}", t.last_error.unwrap_or_default());
            println!("result  : {}", t.result.unwrap_or_default());
            Ok(())
        }
        TaskCmd::Resume { id } => {
            let id = resolve_id(&rt, &id)?;
            let t = rt.resume(&id)?;
            println!("任务 {} 已恢复为 {}", short(&t.id), t.state);
            Ok(())
        }
        TaskCmd::Abandon { id } => {
            let id = resolve_id(&rt, &id)?;
            let t = rt.abandon(&id)?;
            println!("任务 {} 已 {}", short(&t.id), t.state);
            Ok(())
        }
        TaskCmd::Reconcile { step, applied } => {
            let matches: Vec<_> = rt
                .store
                .list_uncertain_steps()?
                .into_iter()
                .filter(|s| s.id == step || run::short_id(&s.id) == step)
                .collect();
            if matches.len() != 1 {
                return Err(error::Error::store(format!(
                    "步骤 ID 不存在或不唯一：{step}"
                )));
            }
            let resolution = if applied {
                UncertainResolution::ConfirmedApplied
            } else {
                UncertainResolution::ConfirmedNotApplied
            };
            rt.store
                .resolve_uncertain_step(&matches[0].id, resolution)?;
            println!(
                "步骤 {} 已对账：{}",
                run::short_id(&matches[0].id),
                if applied {
                    "确认生效"
                } else {
                    "确认未生效"
                }
            );
            Ok(())
        }
        TaskCmd::ClearSession { id } => {
            let id = resolve_id(&rt, &id)?;
            let cleared = rt.clear_task_session(&id)?;
            if cleared {
                println!("任务 {} 的会话已清除", short(&id));
            } else {
                println!("任务 {} 没有会话文件（无需清除）", short(&id));
            }
            Ok(())
        }
        TaskCmd::Dep {
            parent,
            child,
            kind,
        } => {
            let parent = resolve_id(&rt, &parent)?;
            let child = resolve_id(&rt, &child)?;
            if kind != "fanout" && kind != "join" {
                return Err(error::Error::store(format!(
                    "未知的依赖类型：{kind}（可用：fanout / join）"
                )));
            }
            rt.store
                .add_task_dep(&parent, &child, &kind, crate::util::now_ms())?;
            println!(
                "依赖已建立：{} → {}（{kind}）",
                short(&parent),
                short(&child)
            );
            Ok(())
        }
        TaskCmd::Schedule => {
            let out = crate::runtime::scheduler::Scheduler::new(&rt.store).tick()?;
            if out.admitted.is_empty()
                && out.propagated.is_empty()
                && out.waiting.is_empty()
                && out.settled.is_empty()
            {
                println!("（没有参与 DAG 的任务）");
                return Ok(());
            }
            if !out.admitted.is_empty() {
                println!("已准入（依赖满足，可进入执行队列）：");
                for id in &out.admitted {
                    println!("  {}", short(id));
                }
            }
            if !out.propagated.is_empty() {
                println!("已传播上游终态（任务被终结）：");
                for id in &out.propagated {
                    let reason = rt
                        .store
                        .get_task(id)?
                        .and_then(|t| t.last_error)
                        .unwrap_or_default();
                    println!("  {}（{reason}）", short(id));
                }
            }
            if !out.waiting.is_empty() {
                println!("仍在等待上游：");
                for id in &out.waiting {
                    println!("  {}", short(id));
                }
            }
            if !out.settled.is_empty() {
                println!("已在终态（本轮无动作）：{}", out.settled.len());
            }
            Ok(())
        }
        TaskCmd::Graph { id } => {
            let id = resolve_id(&rt, &id)?;
            let parents = rt.store.task_parents(&id)?;
            let children = rt.store.task_children(&id)?;
            let admissible =
                crate::runtime::scheduler::Scheduler::new(&rt.store).is_admissible(&id)?;
            println!(
                "任务 {}（可准入：{}）",
                short(&id),
                if admissible { "是" } else { "否" }
            );
            println!("父任务（{}）：", parents.len());
            for p in &parents {
                let state = rt
                    .store
                    .get_task(p)?
                    .map(|t| t.state.as_str().to_string())
                    .unwrap_or_else(|| "不存在".into());
                println!("  {} [{state}]", short(p));
            }
            println!("子任务（{}）：", children.len());
            for c in &children {
                let state = rt
                    .store
                    .get_task(c)?
                    .map(|t| t.state.as_str().to_string())
                    .unwrap_or_else(|| "不存在".into());
                println!("  {} [{state}]", short(c));
            }
            Ok(())
        }
    }
}
