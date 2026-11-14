//! `pally craft` —— 模型现写的 NSH 小应用（ADR-0037）。
//!
//! 这一层只有参数解析与终端输出：目录、构建、清单都在 [`crate::craft`]。
//! 构建是**同步阻塞**的（nsh-bundler 自己起 tokio runtime），所以放
//! `spawn_blocking` 里跑，不阻塞本进程的异步运行时。

use clap::Subcommand;

use crate::config::Config;
use crate::craft;
use crate::error::{Error, Result};

#[derive(Subcommand)]
pub enum CraftCmd {
    /// 新建一个可编译的最小应用（目录 + nsh.json + App.tsx 模板）
    New {
        /// app-id（目录名；小写字母、数字、`.` `_` `-`）
        id: String,
        /// 展示名（默认等于 id）
        #[arg(long)]
        title: Option<String>,
    },
    /// 列出 craft 应用（含未构建的）
    List,
    /// 构建：TSX → 宿主可加载的 ES module（`build/bundle.js`）
    Build {
        /// app-id；省略则构建全部有入口的应用
        id: Option<String>,
    },
    /// 打印构建产物的路径与字节数（不打印正文）
    Show { id: String },
}

pub async fn run(cfg: Config, cmd: CraftCmd) -> Result<()> {
    match cmd {
        CraftCmd::New { id, title } => {
            let title = title.unwrap_or_else(|| id.clone());
            let dir = craft::scaffold(&cfg.work_dir, &id, &title)?;
            println!("已新建 craft 应用：{id}");
            println!("  目录：{}", dir.display());
            println!("  入口：App.tsx（写界面即可，只用 nsh 的原生元素）");
            println!("  构建：pally craft build {id}");
            Ok(())
        }
        CraftCmd::List => {
            list(&cfg);
            Ok(())
        }
        CraftCmd::Build { id } => {
            let ids: Vec<String> = match id {
                Some(id) => vec![id],
                None => craft::list(&cfg.work_dir)
                    .into_iter()
                    .filter(|a| a.entry.is_some())
                    .map(|a| a.id)
                    .collect(),
            };
            if ids.is_empty() {
                println!(
                    "没有可构建的应用（{} 下空，或没有 App.tsx）",
                    craft::root(&cfg.work_dir).display()
                );
                return Ok(());
            }
            let mut failed = 0usize;
            for id in &ids {
                // 阻塞式构建放到阻塞线程池：不进本进程的异步运行时。
                let dir = cfg.work_dir.clone();
                let app = id.clone();
                let built = tokio::task::spawn_blocking(move || craft::build(&dir, &app))
                    .await
                    .map_err(|e| Error::config(format!("craft 构建任务 panic：{e}")))?;
                match built {
                    Ok(built) => {
                        println!(
                            "已构建 {}（{}，{} 字节，{} ms 前）",
                            built.id,
                            built.entry,
                            built.bytes,
                            crate::util::now_ms().saturating_sub(built.built_at)
                        );
                        if !built.natives.is_empty() {
                            println!("  原生模块：{}", built.natives.join(", "));
                        }
                        println!("  产物：build/bundle.js");
                    }
                    Err(e) => {
                        failed += 1;
                        eprintln!("构建失败 {id}：{e}");
                    }
                }
            }
            if failed > 0 {
                return Err(Error::config(format!("{failed} 个应用构建失败")));
            }
            Ok(())
        }
        CraftCmd::Show { id } => {
            let app = craft::app_dir(&cfg.work_dir, &id)?;
            match app.join("build/meta.json").is_file() {
                false => println!("{} 还没构建过（pally craft build {id}）", app.display()),
                true => {
                    let meta = std::fs::read_to_string(app.join("build/meta.json"))?;
                    println!("{meta}");
                }
            }
            Ok(())
        }
    }
}

/// `pally craft list`：目录 / 入口 / 构建状态。
fn list(cfg: &Config) {
    let apps = craft::list(&cfg.work_dir);
    if apps.is_empty() {
        println!(
            "没有 craft 应用（`pally craft new <id>` 新建，或让模型把 App.tsx 写到 {}）",
            craft::root(&cfg.work_dir).display()
        );
        return;
    }
    println!("{:<20} {:<12} {:<10} 产物", "app-id", "入口", "状态");
    for app in apps {
        match app.built {
            Some(built) => println!(
                "{:<20} {:<12} {:<10} {}（{} 字节）",
                app.id, built.entry, "已构建", built.bundle, built.bytes
            ),
            None => println!(
                "{:<20} {:<12} {:<10} -",
                app.id,
                app.entry.as_deref().unwrap_or("（缺入口）"),
                "未构建"
            ),
        }
    }
    println!();
    println!("目录：{}", craft::root(&cfg.work_dir).display());
}
