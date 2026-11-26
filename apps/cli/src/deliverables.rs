//! 交付文件（右侧「资源」页）：任务最终回复里引用、且确实在工作区里产出的文件。
//!
//! 为什么从**最终回复**取路径，而不是记录所有 `write` / `edit`：
//! 过程文件（生成报表用的临时脚本、中间 JSON）也是写出来的，但用户只把
//! 最终交付物当结果。模型通常会在最终回复里给出交付文件路径，而不会给
//! 它用完即弃的脚本——用这个信号做过滤，不引入另一套「重要文件」标注。
//!
//! 约束（宁缺勿滥）：路径必须落在 `work_dir` 内、是普通文件、修改时间不早于
//! 任务创建时间，且不落在数据目录（`~/.pally`）里。都不满足就不列。

use std::collections::HashSet;
use std::path::{Path, PathBuf};

use serde::Serialize;

use crate::runtime::task::{Task, TaskState};

/// 一条交付文件事实（只读；不含正文与密钥）。
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Deliverable {
    /// 绝对路径（已 `canonicalize`）。
    pub path: String,
    /// 文件名。
    pub name: String,
    /// 相对 `work_dir` 的父目录；工作区根下为空串。
    pub dir: String,
    /// 字节数。
    pub bytes: u64,
    /// 产出该文件的任务。
    pub task_id: String,
    pub task_title: String,
    /// 文件修改时间（毫秒时间戳）——即交付时刻。
    pub created_at: i64,
}

/// 一条本地 dev server 地址（只读；来自任务最终回复里的回环 URL）。
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct DevServer {
    /// 归一化后的地址（`reqwest::Url` 序列化，末尾带 `/`）。
    pub url: String,
    /// 产出该地址的任务。
    pub task_id: String,
    pub task_title: String,
    /// 任务创建时间（毫秒时间戳）。
    pub created_at: i64,
}

/// 从最近的任务里收集交付文件（新任务优先，同一路径只保留一次）。
///
/// `tasks` 必须已按 `created_at` 降序排列（`Store::list_tasks` 就是这样）。
/// `limit` 是返回条数上限（调用方负责钳制）。
pub fn list(tasks: &[Task], work_dir: &Path, data_dir: &Path, limit: usize) -> Vec<Deliverable> {
    let default_work = work_dir
        .canonicalize()
        .unwrap_or_else(|_| work_dir.to_path_buf());
    let data = data_dir
        .canonicalize()
        .unwrap_or_else(|_| data_dir.to_path_buf());
    let home = std::env::var_os("HOME").map(PathBuf::from);

    let mut seen: HashSet<PathBuf> = HashSet::new();
    let mut out = Vec::new();
    for task in tasks {
        if task.state != TaskState::Succeeded {
            continue;
        }
        let Some(text) = task.result.as_deref() else {
            continue;
        };
        let task_work = task
            .work_dir
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .map(|p| {
                let pb = PathBuf::from(p);
                pb.canonicalize().unwrap_or(pb)
            })
            .unwrap_or_else(|| default_work.clone());
        for raw in referenced_paths(text) {
            let Some(path) = resolve(&raw, &task_work, home.as_deref()) else {
                continue;
            };
            // 允许默认托管工作区（`<data_dir>/workspace`）内的交付物，但仍拒绝
            // 任何落在 `task_work` 之外的 `data_dir` 内部文件（如 `pally.db`）。
            if !path.starts_with(&task_work)
                || (path.starts_with(&data) && !task_work.starts_with(&data))
            {
                continue;
            }
            let Ok(meta) = std::fs::metadata(&path) else {
                continue;
            };
            if !meta.is_file() {
                continue;
            }
            let Ok(modified) = meta.modified() else {
                continue;
            };
            let Ok(modified) = modified.duration_since(std::time::UNIX_EPOCH) else {
                continue;
            };
            let created_at = modified.as_millis() as i64;
            // 只收任务期间（含同一毫秒）产出的文件；之前就存在的同名文件不是交付物。
            if created_at + 1_000 < task.created_at {
                continue;
            }
            if !seen.insert(path.clone()) {
                continue;
            }
            out.push(Deliverable {
                name: path
                    .file_name()
                    .map(|n| n.to_string_lossy().into_owned())
                    .unwrap_or_default(),
                dir: path
                    .parent()
                    .and_then(|p| p.strip_prefix(&task_work).ok())
                    .map(|p| p.to_string_lossy().into_owned())
                    .unwrap_or_default(),
                path: path.to_string_lossy().into_owned(),
                bytes: meta.len(),
                task_id: task.id.clone(),
                task_title: task.title.clone(),
                created_at,
            });
            if out.len() >= limit {
                return out;
            }
        }
    }
    out
}

/// 从最近的任务里收集本地 dev server 地址（新任务优先，同一 URL 只保留一次）。
///
/// 只认回环**字面**地址 + 显式端口：`http://127.0.0.1:<port>/` 或
/// `http://[::1]:<port>/`。`localhost` / `0.0.0.0` / 局域网地址 / `https`
/// 一律不列——宿主预览只放行回环 dev server。
pub fn list_dev_servers(tasks: &[Task], limit: usize) -> Vec<DevServer> {
    let mut seen: HashSet<String> = HashSet::new();
    let mut out = Vec::new();
    for task in tasks {
        if task.state != TaskState::Succeeded {
            continue;
        }
        let Some(text) = task.result.as_deref() else {
            continue;
        };
        for raw in dev_server_candidates(text) {
            let Some(url) = loopback_url(&raw) else {
                continue;
            };
            if !seen.insert(url.clone()) {
                continue;
            }
            out.push(DevServer {
                url,
                task_id: task.id.clone(),
                task_title: task.title.clone(),
                created_at: task.created_at,
            });
            if out.len() >= limit {
                return out;
            }
        }
    }
    out
}

/// 从一段回复文本里抽取可能指向文件的路径：Markdown 链接、行内代码、裸路径。
fn referenced_paths(text: &str) -> Vec<String> {
    let mut raw = Vec::new();

    // Markdown 链接目标：`](target)`。
    let mut rest = text;
    while let Some(i) = rest.find("](") {
        let after = &rest[i + 2..];
        let end = after.find(')').unwrap_or(after.len());
        raw.push(&after[..end]);
        if end >= after.len() {
            break;
        }
        rest = &after[end + 1..];
    }

    // 行内代码：`...`（跨行的围栏代码块不是路径声明，跳过）。
    let mut span_start: Option<usize> = None;
    for (idx, ch) in text.char_indices() {
        if ch != '`' {
            continue;
        }
        match span_start.take() {
            Some(start) => {
                let span = &text[start..idx];
                if !span.contains('\n') {
                    raw.push(span);
                }
            }
            None => span_start = Some(idx + 1),
        }
    }

    // 裸路径：以 `/` 或 `~/` 开头、前面是空白 / 开括号 / 冒号的 token。
    // 流式扫描：此前先把全文物化成 `Vec<(usize, char)>`（每字 16 字节），长回复
    // 一次就是上 MB 的临时分配——快照每轮都要对最近 80 条结果各扫一遍。
    let mut chars = text.char_indices().peekable();
    let mut prev: Option<char> = None;
    while let Some((offset, ch)) = chars.next() {
        let starts = ch == '/' || (ch == '~' && chars.peek().is_some_and(|(_, next)| *next == '/'));
        let boundary = match prev {
            None => true,
            Some(p) => {
                p.is_whitespace()
                    || matches!(
                        p,
                        '(' | '[' | '<' | '"' | '\'' | '`' | '（' | '【' | '「' | '：' | ':'
                    )
            }
        };
        if !starts || !boundary {
            prev = Some(ch);
            continue;
        }
        prev = Some(ch);
        // token 起点字符不是分隔符（`/` 与 `~` 都不在 `is_delimiter` 里）：
        // 从它的下一个字符扫到第一个分隔符（或文末）。
        let mut end = chars.peek().map_or(text.len(), |(idx, _)| *idx);
        while let Some(&(idx, c)) = chars.peek() {
            if is_delimiter(c) {
                end = idx;
                break;
            }
            chars.next();
            prev = Some(c);
            end = chars.peek().map_or(text.len(), |(next_idx, _)| *next_idx);
        }
        raw.push(&text[offset..end]);
    }

    raw.into_iter().filter_map(normalize).collect()
}

/// 句末标点（含全角 / CJK）——URL 常被它粘在句子里。
const TRAILING_PUNCT: [char; 14] = [
    '.', ',', ';', ':', '!', '?', '。', '，', '；', '：', '、', '）', '】', '」',
];

/// 从一段回复文本里抽取 `http://` 开头的候选地址：Markdown 链接、行内代码、
/// 裸地址都收；扫描 token 直到分隔符，再去掉句末标点。
fn dev_server_candidates(text: &str) -> Vec<String> {
    let mut out = Vec::new();
    let mut start = 0usize;
    while let Some(i) = text[start..].find("http://") {
        let begin = start + i;
        // `]` 是通用分隔符，但 `[::1]` 的右括号属于地址本身——按括号深度放行。
        let mut depth = 0usize;
        let mut end = text.len();
        for (off, ch) in text[begin..].char_indices() {
            match ch {
                '[' => depth += 1,
                ']' if depth > 0 => depth -= 1,
                _ if depth == 0 && is_delimiter(ch) => {
                    end = begin + off;
                    break;
                }
                _ => {}
            }
        }
        let token = text[begin..end].trim_end_matches(TRAILING_PUNCT);
        if token.len() > "http://".len() {
            out.push(token.to_string());
        }
        start = end;
    }
    out
}

/// 归一化回环 dev server 地址：限 `http` 方案、回环字面 host、显式端口（1–65535）、
/// 无 userinfo；其余（`localhost` / `0.0.0.0` / 局域网 / `https` / 缺端口）返回 `None`。
fn loopback_url(raw: &str) -> Option<String> {
    let url = reqwest::Url::parse(raw).ok()?;
    if url.scheme() != "http" {
        return None;
    }
    if !matches!(url.host_str(), Some("127.0.0.1" | "[::1]")) {
        return None;
    }
    if !url.username().is_empty() || url.password().is_some() {
        return None;
    }
    // `Url::port` 只在显式且非默认端口时返回 Some；0 不是可连的端口。
    if !matches!(url.port(), Some(port) if port != 0) {
        return None;
    }
    Some(url.as_str().to_string())
}

fn is_delimiter(ch: char) -> bool {
    ch.is_whitespace()
        || matches!(
            ch,
            ')' | ']'
                | '}'
                | '>'
                | '"'
                | '\''
                | '`'
                | '，'
                | '。'
                | '；'
                | '：'
                | '、'
                | '（'
                | '）'
                | '【'
                | '】'
                | '「'
                | '」'
                | '|'
                | ','
                | ';'
        )
}

/// 去掉包裹字符与句末标点，挡掉 URL；编码过的空格还原。
fn normalize(raw: &str) -> Option<String> {
    let raw = raw.trim();
    // Markdown 链接可能带标题：`path "title"`，只取第一个 token。
    let raw = raw.split_whitespace().next().unwrap_or("");
    let raw = raw.trim_matches(|c: char| {
        matches!(
            c,
            '"' | '\'' | '`' | '<' | '>' | '(' | ')' | '[' | ']' | '{' | '}'
        )
    });
    let raw = raw.trim_end_matches(TRAILING_PUNCT);
    if raw.is_empty() {
        return None;
    }
    let lower = raw.to_ascii_lowercase();
    if lower.starts_with("http://") || lower.starts_with("https://") || lower.starts_with("mailto:")
    {
        return None;
    }
    let raw = raw.strip_prefix("file://").unwrap_or(raw);
    Some(percent_decode(raw))
}

fn percent_decode(s: &str) -> String {
    let bytes = s.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'%' && i + 2 < bytes.len() {
            if let (Some(hi), Some(lo)) = (hex(bytes[i + 1]), hex(bytes[i + 2])) {
                out.push(hi * 16 + lo);
                i += 3;
                continue;
            }
        }
        out.push(bytes[i]);
        i += 1;
    }
    String::from_utf8_lossy(&out).into_owned()
}

fn hex(b: u8) -> Option<u8> {
    match b {
        b'0'..=b'9' => Some(b - b'0'),
        b'a'..=b'f' => Some(b - b'a' + 10),
        b'A'..=b'F' => Some(b - b'A' + 10),
        _ => None,
    }
}

/// 把候选解析成工作区里真实存在的绝对路径。
fn resolve(raw: &str, work: &Path, home: Option<&Path>) -> Option<PathBuf> {
    let path = if let Some(rest) = raw.strip_prefix("~/") {
        home?.join(rest)
    } else if raw.starts_with('/') {
        PathBuf::from(raw)
    } else {
        work.join(raw)
    };
    path.canonicalize().ok()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn task(id: &str, created_at: i64, result: &str) -> Task {
        Task {
            id: id.into(),
            title: format!("bot:test:{id}"),
            prompt: String::new(),
            state: TaskState::Succeeded,
            seq: 1,
            created_at,
            updated_at: created_at,
            session_id: None,
            last_error: None,
            step_seq: 0,
            result: Some(result.into()),
            model_profile: None,
            project_id: None,
            work_dir: None,
        }
    }

    fn now_ms() -> i64 {
        std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .expect("clock")
            .as_millis() as i64
    }

    #[test]
    fn extracts_links_inline_code_and_bare_paths() {
        let text = "报告已生成：[季度报告](/tmp/work/q3.pdf)\n\
                    过程文件 `scripts/gen.py`，日志 /tmp/work/run.log。";
        let got = referenced_paths(text);
        assert!(got.contains(&"/tmp/work/q3.pdf".to_string()), "{got:?}");
        assert!(got.contains(&"scripts/gen.py".to_string()), "{got:?}");
        assert!(got.contains(&"/tmp/work/run.log".to_string()), "{got:?}");
    }

    #[test]
    fn lists_only_files_the_final_reply_delivers() {
        let dir = tempfile::tempdir().expect("tempdir");
        let work = dir.path().join("work");
        let data = dir.path().join("data");
        std::fs::create_dir_all(&work).expect("work");
        std::fs::create_dir_all(&data).expect("data");
        // 交付物与生成它的脚本都在任务期间写出——只有被最终回复引用的才算交付。
        std::fs::write(work.join("report.pdf"), b"pdf").expect("report");
        std::fs::write(work.join("gen.py"), b"print()").expect("script");

        let tasks = vec![task("t1", now_ms() - 60_000, "已生成 `report.pdf`")];
        let files = list(&tasks, &work, &data, 10);
        assert_eq!(files.len(), 1, "{files:?}");
        assert_eq!(files[0].name, "report.pdf");
        assert_eq!(files[0].dir, "");
        assert_eq!(files[0].bytes, 3);
    }

    #[test]
    fn ignores_old_files_outside_the_task_or_workspace() {
        let dir = tempfile::tempdir().expect("tempdir");
        let work = dir.path().join("work");
        let data = dir.path().join("data");
        std::fs::create_dir_all(&work).expect("work");
        std::fs::create_dir_all(&data).expect("data");
        std::fs::write(work.join("old.txt"), b"old").expect("old");
        let outside = dir.path().join("outside.txt");
        std::fs::write(&outside, b"out").expect("outside");

        // 文件早于任务创建 → 不是本任务的交付物。
        let tasks = vec![task("t1", now_ms() + 60_000, "`old.txt`")];
        assert!(list(&tasks, &work, &data, 10).is_empty());

        // 工作区之外的路径一律不列。
        let tasks = vec![task(
            "t2",
            now_ms() - 60_000,
            &format!("`{}`", outside.display()),
        )];
        assert!(list(&tasks, &work, &data, 10).is_empty());
    }

    #[test]
    fn dedupes_same_path_across_tasks() {
        let dir = tempfile::tempdir().expect("tempdir");
        let work = dir.path().join("work");
        let data = dir.path().join("data");
        std::fs::create_dir_all(&work).expect("work");
        std::fs::create_dir_all(&data).expect("data");
        std::fs::write(work.join("report.pdf"), b"pdf").expect("report");

        let tasks = vec![
            task("new", now_ms() - 10_000, "`report.pdf`"),
            task("old", now_ms() - 60_000, "`report.pdf`"),
        ];
        let files = list(&tasks, &work, &data, 10);
        assert_eq!(files.len(), 1, "{files:?}");
        assert_eq!(files[0].task_id, "new");
    }

    #[test]
    fn supports_default_managed_workspace_and_per_task_work_dir() {
        let dir = tempfile::tempdir().expect("tempdir");
        let data = dir.path().join(".pally");
        let managed = data.join("workspace");
        let custom = dir.path().join("custom-proj");
        std::fs::create_dir_all(&managed).expect("managed");
        std::fs::create_dir_all(&custom).expect("custom");
        std::fs::write(managed.join("out.html"), b"<h1>ok</h1>").expect("managed file");
        std::fs::write(data.join("pally.db"), b"secret").expect("db");
        std::fs::write(custom.join("app.html"), b"<h1>custom</h1>").expect("custom file");

        let t_default = task(
            "t_default",
            now_ms() - 60_000,
            &format!("`out.html` `{}`", data.join("pally.db").display()),
        );
        let mut t_custom = task("t_custom", now_ms() - 60_000, "`app.html`");
        t_custom.work_dir = Some(custom.to_string_lossy().into_owned());

        let files = list(&[t_custom, t_default], &managed, &data, 10);
        let names: Vec<&str> = files.iter().map(|f| f.name.as_str()).collect();
        assert_eq!(names, vec!["app.html", "out.html"], "{files:?}");
    }

    #[test]
    fn extracts_only_loopback_dev_server_urls() {
        let text = "预览：\n\
            - [本地预览](http://127.0.0.1:5173/)\n\
            - 行内 `http://[::1]:8080/`\n\
            - 裸地址 http://127.0.0.1:3000/app，直接打开。\n\
            不算：https://127.0.0.1:5173/、http://localhost:5173/、http://0.0.0.0:5173/、\
            http://10.0.0.5:5173/、http://example.com:5173/、http://127.0.0.1/、\
            http://127.0.0.1:0/、http://u:p@127.0.0.1:5173/、http://127.0.0.1:70000/";
        let got = list_dev_servers(&[task("t1", 1_700_000_000_000, text)], 10);
        let urls: Vec<&str> = got.iter().map(|s| s.url.as_str()).collect();
        assert_eq!(
            urls,
            vec![
                "http://127.0.0.1:5173/",
                "http://[::1]:8080/",
                "http://127.0.0.1:3000/app"
            ],
            "{got:?}"
        );
        assert_eq!(got[0].task_id, "t1");
        assert_eq!(got[0].task_title, "bot:test:t1");
        assert_eq!(got[0].created_at, 1_700_000_000_000);

        // 方案 / 端口 / userinfo 的直接判定（扫描器本身只起步于 `http://`）。
        assert_eq!(loopback_url("https://127.0.0.1:5173/"), None);
        assert_eq!(
            loopback_url("http://127.0.0.1:5173"),
            Some("http://127.0.0.1:5173/".into())
        );
        assert_eq!(loopback_url("http://127.0.0.1:80/"), None);
        assert_eq!(loopback_url("http://u:p@127.0.0.1:5173/"), None);
        // 句末标点由扫描器去掉，URL 本体不受污染。
        assert_eq!(
            dev_server_candidates("见 http://127.0.0.1:5173/。"),
            vec!["http://127.0.0.1:5173/".to_string()]
        );
    }

    #[test]
    fn dedupes_and_caps_dev_servers() {
        let mut failed = task("failed", 9_000, "http://127.0.0.1:9999/");
        failed.state = TaskState::Failed;
        let tasks = vec![
            task("newer", 3_000, "https://127.0.0.1:8080/"),
            task("new", 2_000, "http://127.0.0.1:5173/"),
            task(
                "old",
                1_000,
                "http://127.0.0.1:5173/ 和 http://127.0.0.1:3000/",
            ),
            failed,
        ];
        let got = list_dev_servers(&tasks, 10);
        assert_eq!(got.len(), 2, "{got:?}");
        assert_eq!(got[0].task_id, "new");
        assert_eq!(got[0].url, "http://127.0.0.1:5173/");
        assert_eq!(got[1].task_id, "old");
        assert_eq!(got[1].url, "http://127.0.0.1:3000/");
        assert_eq!(list_dev_servers(&tasks, 1).len(), 1);
    }
}
