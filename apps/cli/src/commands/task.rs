//! `pally task` —— 任务查看与人工干预。

use clap::Subcommand;

use pally::config::Config;
use pally::error::{self, Result};
use pally::runtime::Runtime;
use pally::util::{short, truncate};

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
    }
}
