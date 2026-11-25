//! `pally project` —— 项目（个人工作区，ADR-0034）。
//!
//! 项目 = 一个工作目录 + 一组任务（看板）+ 一份共享上下文文档。任务是业务主体，
//! 项目只是**作用域**：它不改状态机、不改策略，只决定「哪些任务共享同一份上下文」
//! 与「看板上看哪些任务」。省略 `--project` 时按当前工作目录归属。
//!
//! 这里只有参数解析与终端输出；解析与渲染的规则在 `crate::project`，数据在
//! `Store` 的 `projects` / `project_docs`（v26）。

use clap::Subcommand;

use crate::config::Config;
use crate::error::{self, Result};
use crate::runtime::Runtime;
use crate::store::Project;
use crate::util::{short, truncate};

use super::resolve_id;

#[derive(Subcommand)]
pub enum ProjectCmd {
    /// 新建项目：把某个工作目录登记为项目根（默认当前目录）
    New {
        /// 项目名（唯一，可用它代替 id）
        name: String,
        /// 工作目录（默认当前目录）；该目录下的任务自动归属本项目
        #[arg(long)]
        root: Option<String>,
    },
    /// 项目列表
    List {
        /// 连已归档的一起列出
        #[arg(long)]
        all: bool,
    },
    /// 项目详情（省略 id 用当前目录所属项目）
    Show {
        /// 项目 id / 名字（可写唯一片段）
        id: Option<String>,
        /// 打印该项目注入给任务的共享上下文原文（看模型实际读到什么）
        #[arg(long)]
        prompt: bool,
    },
    /// 归档项目（任务与文档保留；归档后不再参与按目录归属）
    Archive {
        /// 项目 id / 名字（可写唯一片段）
        id: String,
    },
    /// 看板：该项目下的任务与状态
    Board {
        /// 项目 id / 名字；省略用当前目录所属项目
        #[arg(long)]
        project: Option<String>,
        /// 最多列出多少个任务
        #[arg(long, default_value_t = 20)]
        limit: usize,
    },
    /// 共享上下文文档（项目内所有任务的提示词都会带上）
    Doc {
        #[command(subcommand)]
        cmd: DocCmd,
    },
    /// 把已有任务挂到项目（或 --none 移出项目）
    Assign {
        /// 任务 id（可写唯一片段）
        task: String,
        /// 项目 id / 名字；省略用当前目录所属项目
        #[arg(long)]
        project: Option<String>,
        /// 移出项目（不指定项目归属）
        #[arg(long)]
        none: bool,
    },
}

#[derive(Subcommand)]
pub enum DocCmd {
    /// 写入或覆盖一条文档（同标题即覆盖）
    Set {
        /// 文档标题（同时也是覆盖的键）
        title: String,
        /// 正文文本
        #[arg(long)]
        body: Option<String>,
        /// 从文件读正文（与 --body 二选一，文件优先）
        #[arg(long)]
        file: Option<String>,
        /// 项目 id / 名字；省略用当前目录所属项目
        #[arg(long)]
        project: Option<String>,
    },
    /// 列出文档（标题 / 字数 / 更新时间）
    List {
        /// 项目 id / 名字；省略用当前目录所属项目
        #[arg(long)]
        project: Option<String>,
    },
    /// 删除一条文档
    Rm {
        /// 文档标题
        title: String,
        /// 项目 id / 名字；省略用当前目录所属项目
        #[arg(long)]
        project: Option<String>,
    },
}

pub async fn run(cfg: Config, cmd: ProjectCmd) -> Result<()> {
    let rt = Runtime::open(cfg)?;
    match cmd {
        ProjectCmd::New { name, root } => {
            let root = crate::project::normalize_root(root.as_deref().unwrap_or(""));
            let p = rt.store.project_create(&name, &root)?;
            println!("项目 {} 已创建（{}）", short(&p.id), p.root_dir);
            println!("该目录下的任务自动归属本项目；共享上下文用 `pally project doc set <标题>`。");
            Ok(())
        }
        ProjectCmd::List { all } => {
            let projects = rt.store.project_list(all)?;
            if projects.is_empty() {
                println!("（没有项目；`pally project new <名字>` 建一个）");
                return Ok(());
            }
            println!(
                "{:<10} {:<20} {:<8} {:<6} 根目录",
                "ID", "名字", "任务", "文档"
            );
            for p in projects {
                let tasks = rt.store.project_task_count(&p.id)?;
                let docs = rt.store.project_doc_list(&p.id)?.len();
                let name = if p.archived_at.is_some() {
                    format!("{}（已归档）", truncate(&p.name, 16))
                } else {
                    truncate(&p.name, 20)
                };
                println!(
                    "{:<10} {:<20} {:<8} {:<6} {}",
                    short(&p.id),
                    name,
                    tasks,
                    docs,
                    p.root_dir
                );
            }
            Ok(())
        }
        ProjectCmd::Show { id, prompt } => {
            let p = pick(&rt, id.as_deref())?;
            let docs = rt.store.project_doc_list(&p.id)?;
            println!("id      : {}", p.id);
            println!("name    : {}", p.name);
            println!("root    : {}", p.root_dir);
            println!("任务    : {}", rt.store.project_task_count(&p.id)?);
            println!("文档    : {}", docs.len());
            if p.archived_at.is_some() {
                println!("状态    : 已归档");
            }
            for d in &docs {
                println!("  - {}（{} 字）", d.title, d.body.chars().count());
            }
            if prompt {
                let block = crate::project::context_block(&p, &docs);
                println!("\n——以下为注入任务的共享上下文原文——");
                println!("{block}");
            }
            Ok(())
        }
        ProjectCmd::Archive { id } => {
            let p = rt.store.project_resolve(&id)?;
            let p = rt.store.project_archive(&p.id)?;
            println!("项目 {}（{}）已归档；任务与文档保留", short(&p.id), p.name);
            Ok(())
        }
        ProjectCmd::Board { project, limit } => {
            let p = pick(&rt, project.as_deref())?;
            let tasks = rt.store.project_tasks(&p.id, Some(limit))?;
            println!(
                "项目 {}（{}）· {} 个任务",
                p.name,
                short(&p.id),
                rt.store.project_task_count(&p.id)?
            );
            if tasks.is_empty() {
                println!("（还没有任务；在本目录下 `pally run \"…\"` 会自动归到本项目）");
                return Ok(());
            }
            println!(
                "{:<10} {:<16} {:<6} {:<6} 标题",
                "ID", "状态", "要人", "上/下"
            );
            for t in tasks {
                let parents = rt.store.task_parents(&t.id)?.len();
                let children = rt.store.task_children(&t.id)?.len();
                let deps = if parents + children == 0 {
                    "-".to_string()
                } else {
                    format!("{parents}/{children}")
                };
                println!(
                    "{:<10} {:<16} {:<6} {:<6} {}",
                    short(&t.id),
                    t.state.as_str(),
                    if t.state.needs_human() { "是" } else { "否" },
                    deps,
                    truncate(&t.title, 44)
                );
            }
            Ok(())
        }
        ProjectCmd::Doc { cmd } => match cmd {
            DocCmd::Set {
                title,
                body,
                file,
                project,
            } => {
                let p = pick(&rt, project.as_deref())?;
                let body = read_body(body, file)?;
                let d = rt.store.project_doc_set(&p.id, &title, &body)?;
                println!(
                    "文档「{}」已写入项目 {}（{} 字，同项目任务下次运行即可读到）",
                    d.title,
                    short(&p.id),
                    d.body.chars().count()
                );
                Ok(())
            }
            DocCmd::List { project } => {
                let p = pick(&rt, project.as_deref())?;
                let docs = rt.store.project_doc_list(&p.id)?;
                if docs.is_empty() {
                    println!("（项目 {} 还没有共享上下文文档）", p.name);
                    return Ok(());
                }
                println!("{:<24} {:<8} 更新时间", "标题", "字数");
                for d in docs {
                    println!(
                        "{:<24} {:<8} {}",
                        truncate(&d.title, 22),
                        d.body.chars().count(),
                        crate::util::fmt_time(d.updated_at)
                    );
                }
                Ok(())
            }
            DocCmd::Rm { title, project } => {
                let p = pick(&rt, project.as_deref())?;
                if rt.store.project_doc_remove(&p.id, &title)? {
                    println!("文档「{title}」已从项目 {} 删除", short(&p.id));
                } else {
                    println!("项目 {} 里没有标题为「{title}」的文档", short(&p.id));
                }
                Ok(())
            }
        },
        ProjectCmd::Assign {
            task,
            project,
            none,
        } => {
            let tid = resolve_id(&rt, &task)?;
            if none {
                rt.store.set_task_project(&tid, None)?;
                println!("任务 {} 已移出项目", short(&tid));
                return Ok(());
            }
            let p = pick(&rt, project.as_deref())?;
            rt.store.set_task_project(&tid, Some(&p.id))?;
            println!(
                "任务 {} 已挂到项目 {}（{}）",
                short(&tid),
                p.name,
                short(&p.id)
            );
            Ok(())
        }
    }
}

/// 选项目：显式给出 → 解析；省略 → 当前工作目录所属项目；都没有即报错并指路。
fn pick(rt: &Runtime, given: Option<&str>) -> Result<Project> {
    if let Some(g) = given.map(str::trim).filter(|g| !g.is_empty()) {
        return rt.store.project_resolve(g);
    }
    if let Some(p) = rt.store.project_by_dir(&rt.config.work_dir)? {
        return Ok(p);
    }
    Err(error::Error::store(format!(
        "当前目录 {} 不属于任何项目：先 `pally project new <名字>`（在本目录执行），或用 --project 指定",
        rt.config.work_dir.display()
    )))
}

/// 正文来源：`--file` 优先（读完即用），否则 `--body`；都没有则从 stdin 读
/// （长文档不必挤在命令行里）。空正文允许——先占标题、后补内容是有用的用法。
fn read_body(body: Option<String>, file: Option<String>) -> Result<String> {
    if let Some(f) = file {
        let path = std::path::PathBuf::from(&f);
        let raw = std::fs::read_to_string(&path)
            .map_err(|e| error::Error::config(format!("读不了 {f}：{e}")))?;
        return Ok(raw);
    }
    if let Some(b) = body {
        return Ok(b);
    }
    use std::io::Read;
    let mut buf = String::new();
    std::io::stdin()
        .read_to_string(&mut buf)
        .map_err(|e| error::Error::config(format!("读不了标准输入：{e}")))?;
    Ok(buf)
}
