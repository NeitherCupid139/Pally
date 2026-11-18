//! `pally run` —— 一次性任务。

use std::sync::Arc;

use crate::config::Config;
use crate::engine;
use crate::error::Result;
use crate::runtime;
use crate::runtime::Runtime;
use crate::util::short;

/// 跑一次任务并流式打印增量。
pub async fn run_once(
    cfg: Config,
    offline: bool,
    prompt: &str,
    project: Option<&str>,
) -> Result<()> {
    let rt = Runtime::open(cfg)?;
    // 委派子任务（delegate_task）与主任务同源离线标记。
    rt.set_plugin_offline(offline);
    let task = rt.create_task_in(prompt, None, None, project)?;
    println!("任务 {} 已创建（queued）", short(&task.id));
    if let Some(pid) = &task.project_id {
        if let Ok(Some(p)) = rt.store.project_get(pid) {
            println!("项目：{}（共享上下文随提示词注入）", p.name);
        }
    }
    let observer = Arc::new(|ev: engine::LoopEvent| match ev {
        engine::LoopEvent::Delta { text } => print!("{text}"),
        engine::LoopEvent::ToolStarted { tool, .. } => println!("\n[工具] {tool} …"),
        engine::LoopEvent::ToolFinished {
            tool, ok, preview, ..
        } => {
            if ok {
                println!("[工具] {tool} → ok");
            } else if preview.is_empty() {
                println!("[工具] {tool} → error");
            } else {
                println!("[工具] {tool} → 未执行：{preview}");
            }
        }
        engine::LoopEvent::Failed { error } => eprintln!("\n[失败] {error}"),
        engine::LoopEvent::Finished { .. } => println!(),
        _ => {}
    });
    let done = rt.run_task(&task.id, offline, observer, None).await?;
    println!("\n任务 {} → {}", short(&done.id), done.state.as_str());
    if done.state == runtime::task::TaskState::WaitingApproval {
        println!(
            "停在审批闸门（R2/R3）。可用 `pally approval list` 查看，`pally approval grant <id>` 批准。"
        );
    }
    if let Some(e) = done.last_error {
        eprintln!("错误：{e}");
    }
    Ok(())
}
