//! 本机网络梗库：读 `<data_dir>/memes.db`（梗百科 SQLite 词库），外加一小份内置种子。
//!
//! 用途只有两个：`scan` 按当前消息自动检索、拼进系统提示词让模型认得梗；
//! `lookup` 给 `meme_lookup` 工具按需查词条。纯本地只读，不联网、不落日志正文
//! （词条是用户数据，正文只进提示词与工具结果）。
//!
//! 词库格式兼容 `thawline/dsh-memewiki` 的 `memes` 表：
//! `title, slug, tags, usage, origin, other, summary, aliases`（后四者可为 NULL）。
//! 用户把第三方 `memes.db` 放进 data_dir 即可整库替换/扩充，同名以库内为准。

use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex, OnceLock};
use std::time::SystemTime;

use rusqlite::{Connection, OpenFlags};
use serde::Deserialize;

#[derive(Debug, Clone)]
pub struct Meme {
    pub title: String,
    pub summary: String,
    pub usage: String,
    pub origin: String,
    pub aliases: Vec<String>,
}

#[derive(Debug, Deserialize)]
struct SeedMeme {
    title: String,
    #[serde(default)]
    summary: String,
    #[serde(default)]
    usage: String,
    #[serde(default)]
    origin: String,
    #[serde(default)]
    aliases: Vec<String>,
}

/// 内置最小种子：保证开箱就能接住最常见的那几个梗；完整词库走 memes.db。
fn seed() -> Vec<Meme> {
    let raw = include_str!("meme/seed.json");
    let parsed: Vec<SeedMeme> = serde_json::from_str(raw).unwrap_or_else(|e| {
        tracing::warn!(target: "pally::meme", error = %e, "内置梗库种子解析失败，按空处理");
        Vec::new()
    });
    parsed
        .into_iter()
        .map(|s| Meme {
            title: s.title,
            summary: s.summary,
            usage: s.usage,
            origin: s.origin,
            aliases: s.aliases,
        })
        .collect()
}

fn column(row: &rusqlite::Row<'_>, idx: usize) -> String {
    row.get::<_, Option<String>>(idx)
        .ok()
        .flatten()
        .unwrap_or_default()
}

fn split_list(raw: &str) -> Vec<String> {
    raw.split([',', '，', '、', '|', '；', ';'])
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(str::to_string)
        .collect()
}

/// 读第三方词库。文件不存在 / 表结构不符 → 空，不影响启动。
fn from_db(path: &Path) -> Vec<Meme> {
    let Ok(conn) = Connection::open_with_flags(path, OpenFlags::SQLITE_OPEN_READ_ONLY) else {
        return Vec::new();
    };
    let Ok(mut stmt) = conn.prepare(
        "SELECT title, summary, usage, origin, aliases FROM memes WHERE title IS NOT NULL",
    ) else {
        tracing::warn!(target: "pally::meme", "memes.db 缺少 memes 表，按空处理");
        return Vec::new();
    };
    let rows = stmt.query_map([], |row| {
        Ok(Meme {
            title: column(row, 0),
            summary: column(row, 1),
            usage: column(row, 2),
            origin: column(row, 3),
            aliases: split_list(&column(row, 4)),
        })
    });
    let Ok(rows) = rows else {
        return Vec::new();
    };
    rows.filter_map(|r| r.ok())
        .filter(|m| !m.title.is_empty())
        .collect()
}

/// 载入全部词条：外部库优先，内置种子补缺（同名不重复）。
pub fn load(data_dir: &Path) -> Vec<Meme> {
    let mut out = from_db(&data_dir.join("memes.db"));
    let mut seen: std::collections::BTreeSet<String> =
        out.iter().map(|m| m.title.to_lowercase()).collect();
    for m in seed() {
        if seen.insert(m.title.to_lowercase()) {
            out.push(m);
        }
    }
    out
}

/// 整库缓存：每回合都读 6792 行会是几万次分配 + 约 10MB 分配抖动，
/// 改成按 data_dir + memes.db 的 mtime/大小缓存一份 Arc；用户换库即时生效。
struct Cache {
    key: Option<(PathBuf, Option<SystemTime>, u64)>,
    lib: Arc<Vec<Meme>>,
}

static CACHE: OnceLock<Mutex<Cache>> = OnceLock::new();

pub fn library(data_dir: &Path) -> Arc<Vec<Meme>> {
    let db = data_dir.join("memes.db");
    let meta = std::fs::metadata(&db).ok();
    let key = (
        db,
        meta.as_ref().and_then(|m| m.modified().ok()),
        meta.as_ref().map(|m| m.len()).unwrap_or(0),
    );
    let slot = CACHE.get_or_init(|| {
        Mutex::new(Cache {
            key: None,
            lib: Arc::new(Vec::new()),
        })
    });
    let mut cache = slot.lock().unwrap_or_else(|e| e.into_inner());
    if cache.key.as_ref() != Some(&key) {
        cache.lib = Arc::new(load(data_dir));
        cache.key = Some(key);
    }
    Arc::clone(&cache.lib)
}

/// 太短的别名不参与匹配，否则「乐」「man」这类会把半屏闲聊都判成梗。
fn matchable(key: &str) -> bool {
    let key = key.trim();
    if key.chars().count() < 2 {
        return false;
    }
    if key.is_ascii() && key.chars().count() < 3 {
        return false;
    }
    key.chars().any(char::is_alphanumeric)
}

/// 按标题与别名的命中数排序，命中词越长越具体，越靠前。
pub fn scan(text: &str, memes: &[Meme], limit: usize) -> Vec<Meme> {
    let mut hits: Vec<(usize, usize, &Meme)> = Vec::new();
    for m in memes {
        let mut score = 0usize;
        let mut longest = 0usize;
        for key in std::iter::once(&m.title).chain(m.aliases.iter()) {
            if matchable(key) && text.contains(key) {
                score += 1;
                longest = longest.max(key.chars().count());
            }
        }
        if score > 0 {
            hits.push((score, longest, m));
        }
    }
    hits.sort_by(|a, b| b.0.cmp(&a.0).then(b.1.cmp(&a.1)));
    let mut seen = std::collections::BTreeSet::new();
    hits.into_iter()
        .filter(|(_, _, m)| seen.insert(m.title.to_lowercase()))
        .take(limit)
        .map(|(_, _, m)| m.clone())
        .collect()
}

fn truncate(text: &str, max: usize) -> String {
    let mut out: String = text.chars().take(max).collect();
    if text.chars().count() > max {
        out.push('…');
    }
    out
}

/// 拼进系统提示词的「相关网络梗」段。零命中返回空串，不留空标题。
pub fn inject_prompt(data_dir: &Path, text: &str) -> String {
    const MAX_TOTAL: usize = 1600;
    const PER_FIELD: usize = 400;
    let lib = library(data_dir);
    let hits = scan(text, lib.as_slice(), 3);
    if hits.is_empty() {
        return String::new();
    }
    let mut out = String::from(
        "\n\n## 相关网络梗（本机梗库自动检索；认得就按「接法」自然接住，\
         别解释梗、别反问「然后呢」，库里没有就直说没查到）\n\n",
    );
    for m in hits {
        let mut line = format!("- 【{}】", m.title);
        if !m.summary.trim().is_empty() {
            line.push_str(&format!(" {}", truncate(m.summary.trim(), PER_FIELD)));
        }
        if !m.usage.trim().is_empty() {
            line.push_str(&format!(
                "\n  接法：{}",
                truncate(m.usage.trim(), PER_FIELD)
            ));
        }
        line.push('\n');
        if out.len() + line.len() > MAX_TOTAL {
            break;
        }
        out.push_str(&line);
    }
    out
}

/// 工具结果用的完整词条文本。
pub fn format_lookup(hits: &[Meme]) -> String {
    if hits.is_empty() {
        return "梗库里没查到这个词条。".to_string();
    }
    let lines: Vec<String> = hits
        .iter()
        .map(|m| {
            let mut s = format!("【{}】", m.title);
            if !m.summary.trim().is_empty() {
                s.push_str(&format!(" {}", m.summary.trim()));
            }
            if !m.usage.trim().is_empty() {
                s.push_str(&format!("\n接法：{}", m.usage.trim()));
            }
            if !m.origin.trim().is_empty() {
                s.push_str(&format!("\n出处：{}", m.origin.trim()));
            }
            s
        })
        .collect();
    format!("找到 {} 条：\n{}", hits.len(), lines.join("\n\n"))
}
