//! 项目（个人工作区）——作用域解析与共享上下文渲染（ADR-0034）。
//!
//! 项目的**数据**在 `store/`（`projects` / `project_docs` 表，v26），这里只放
//! 两块纯逻辑，别处不得再写一份：
//!
//! 1. **归属解析**：`normalize_root` / `root_covers` —— 任务按工作目录落到哪个项目
//!    （最具体的祖先目录胜出）。不碰数据库、不做 IO 之外的判断。
//! 2. **共享上下文渲染**：`context_block` —— 项目内每个任务的系统提示词里那一段
//!    （与 `skills::enabled_prompt` 同路：只拼提示词，不授予工具、不改策略）。
//!
//! 明确不做：多人协作 / 邀请 / 权限（P3.6 冻结，本项目是本地单用户工作区），
//! 也不新增任何委派能力（编排仍走既有 DAG，见 `docs/MULTI_AGENT.md` §7）。

use std::path::{Path, PathBuf};

use crate::store::{Project, ProjectDoc};

/// 注入提示词的共享上下文总上限（字符）。单条文档在写入侧已按
/// `Store::PROJECT_DOC_MAX_CHARS` 守门，这里防的是「文档太多」把提示词撑爆。
pub const CONTEXT_MAX_CHARS: usize = 12_000;

/// 把一个目录写成规范绝对路径：相对路径按当前工作目录展开，去掉多余的
/// `.` / `..` / 末尾分隔符，**存在的目录再 canonicalize**（吃掉 `/var` →
/// `/private/var` 与符号链接）。归属比较是字面前缀匹配，字面不一致就会把同一个
/// 目录判成两个，所以两端都过这个函数；目录不存在（刚建好 / 已移走）时回落词法结果。
pub fn normalize_root(dir: &str) -> String {
    let dir = dir.trim();
    let raw = if dir.is_empty() {
        std::env::current_dir().unwrap_or_else(|_| PathBuf::from("."))
    } else {
        PathBuf::from(dir)
    };
    canonical_dir(&raw).to_string_lossy().to_string()
}

/// 规范化为可与登记值字面比较的绝对路径（词法清理 + 存在则 canonicalize）。
pub fn canonical_dir(p: &Path) -> PathBuf {
    let abs = if p.is_absolute() {
        p.to_path_buf()
    } else {
        std::env::current_dir()
            .map(|cwd| cwd.join(p))
            .unwrap_or_else(|_| p.to_path_buf())
    };
    let cleaned = lexical_clean(&abs);
    std::fs::canonicalize(&cleaned).unwrap_or(cleaned)
}

/// 词法清理：吃掉 `.`，用 `..` 弹掉上一段（只按字面，不走文件系统）。
fn lexical_clean(p: &Path) -> PathBuf {
    let mut out = PathBuf::new();
    for c in p.components() {
        match c {
            std::path::Component::CurDir => {}
            std::path::Component::ParentDir => {
                out.pop();
            }
            other => out.push(other.as_os_str()),
        }
    }
    if out.as_os_str().is_empty() {
        out.push("/");
    }
    out
}

/// `root` 是否覆盖 `dir`（含相等）：按路径**分段**比较，避免 `/a/bc` 被
/// `/a/b` 误判为子孙。
pub fn root_covers(root: &Path, dir: &Path) -> bool {
    let root = lexical_clean(root);
    let dir = lexical_clean(dir);
    let mut r = root.components();
    let mut d = dir.components();
    loop {
        match (r.next(), d.next()) {
            (None, _) => return true,
            (Some(a), Some(b)) if a == b => continue,
            _ => return false,
        }
    }
}

/// 项目共享上下文段（写进系统提示词）。
///
/// 没有文档也照样给一段：模型需要知道「在哪个项目、工作目录在哪、上下文写在哪」。
/// 文档按 `updated_at` 从新到旧拼，总量超 `CONTEXT_MAX_CHARS` 即截断并说明。
pub fn context_block(project: &Project, docs: &[ProjectDoc]) -> String {
    let mut sp = format!(
        "\n\n## 项目：{}（共享上下文）\n\n工作目录：{}\n\n\
         该项目的历史任务与你共用这份上下文；新建的结论、约定与决定用 `project_note` 写进来，\
         写之前先看有没有同标题的旧条目。\n",
        project.name, project.root_dir
    );
    let mut used = sp.chars().count();
    let blocks = docs
        .iter()
        .map(|d| format!("\n### {}\n{}\n", d.title, d.body.trim()))
        .collect::<Vec<_>>();
    let total = blocks.iter().fold(used, |total, block| {
        total.saturating_add(block.chars().count())
    });
    let omission_notice = |dropped: usize| {
        format!(
            "\n（另有 {dropped} 条项目文档未注入：总量超过 {CONTEXT_MAX_CHARS} 字上限，用 `pally project doc list` 查看）\n"
        )
    };
    let notice_reserve = if total > CONTEXT_MAX_CHARS {
        omission_notice(docs.len()).chars().count()
    } else {
        0
    };
    let content_limit = CONTEXT_MAX_CHARS.saturating_sub(notice_reserve);
    let mut dropped = 0usize;
    for block in blocks {
        let n = block.chars().count();
        if used.saturating_add(n) > content_limit {
            dropped += 1;
            continue;
        }
        used += n;
        sp.push_str(&block);
    }
    if dropped > 0 {
        sp.push_str(&omission_notice(dropped));
    }
    sp
}

/// 任务的系统提示词该拿哪段项目上下文（按任务行钉扎的 `project_id`）。
///
/// 取不到项目（已归档 / 已删）就返回 None，**不报错**——任务能跑比提示词完整重要。
pub fn block_for_task(store: &crate::store::Store, project_id: Option<&str>) -> Option<String> {
    let pid = project_id?;
    let project = store.project_get(pid).ok().flatten()?;
    let docs = store.project_doc_list(pid).unwrap_or_default();
    Some(context_block(&project, &docs))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn project() -> Project {
        Project {
            id: "p1".into(),
            name: "项目".into(),
            root_dir: "/tmp/pally".into(),
            created_at: 0,
            updated_at: 0,
            archived_at: None,
        }
    }

    fn docs_near_limit(project: &Project, extra_chars: usize) -> Vec<ProjectDoc> {
        let empty = context_block(project, &[]);
        let first_body = "x".repeat(8_000);
        let first_block = format!("\n### first\n{first_body}\n");
        let second_body_chars = CONTEXT_MAX_CHARS
            - empty.chars().count()
            - first_block.chars().count()
            - "\n### second\n\n".chars().count()
            + extra_chars;
        assert!(second_body_chars <= 8_000);

        vec![
            ProjectDoc {
                id: "d1".into(),
                project_id: project.id.clone(),
                title: "first".into(),
                body: first_body,
                updated_at: 2,
            },
            ProjectDoc {
                id: "d2".into(),
                project_id: project.id.clone(),
                title: "second".into(),
                body: "y".repeat(second_body_chars),
                updated_at: 1,
            },
        ]
    }

    #[test]
    fn context_exactly_at_limit_keeps_all_docs_without_notice() {
        let project = project();
        let block = context_block(&project, &docs_near_limit(&project, 0));

        assert_eq!(block.chars().count(), CONTEXT_MAX_CHARS);
        assert!(block.contains("### first"));
        assert!(block.contains("### second"));
        assert!(!block.contains("另有"));
    }

    #[test]
    fn context_limit_includes_notice_when_docs_are_omitted() {
        let project = project();
        let block = context_block(&project, &docs_near_limit(&project, 1));

        assert!(block.chars().count() <= CONTEXT_MAX_CHARS);
        assert!(block.contains("### first"));
        assert!(!block.contains("### second"));
        assert!(block.contains("另有 1 条"));
    }
}
