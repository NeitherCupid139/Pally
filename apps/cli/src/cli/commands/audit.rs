//! `pally audit` —— 审计回溯。

use crate::api;
use crate::config::Config;
use crate::error::Result;
use crate::runtime::Runtime;
use crate::util::{fmt_time, truncate};

use super::resolve_id;

pub async fn run(cfg: Config, task_id: Option<String>, after: Option<u64>) -> Result<()> {
    let rt = Runtime::open(cfg)?;
    let id = match task_id {
        Some(t) => resolve_id(&rt, &t)?,
        None => match rt.store.list_tasks(None)?.into_iter().next() {
            Some(t) => t.id,
            None => {
                println!("（没有任务）");
                return Ok(());
            }
        },
    };
    for e in rt.store.events(&id, after, None)? {
        println!(
            "{:<6} {:<13} {:<20} {}",
            e.seq,
            fmt_time(e.created_at),
            api::EventView::from(&e).kind,
            truncate(&e.kind.to_string(), 90)
        );
    }
    Ok(())
}
