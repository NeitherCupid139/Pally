//! 本机网络梗库：读 `<data_dir>/memes.db`（梗百科 SQLite 词库），外加一小份内置种子。
//!
//! 用途只有两个：`scan` 按当前消息自动检索、拼进系统提示词让模型认得梗；
//! `lookup` 给 `meme_lookup` 工具按需查词条。纯本地只读，不联网、不落日志正文
//! （词条是用户数据，正文只进提示词与工具结果）。
//!
//! 词库格式兼容 `thawline/dsh-memewiki` 的 `memes` 表：
//! `title, slug, tags, usage, origin, other, summary, aliases`（后四者可为 NULL）。
//! 用户把第三方 `memes.db` 放进 data_dir 即可整库替换/扩充，同名以库内为准。
//!
//! 匹配口径（对齐上游 `查词库`，但更严）：
//! - 键统一小写 + 去空白，中文再剥掉标题尾部的括号注释（`空城计（许家印梗）` → `空城计`）；
//! - 命中分「精确 / 别名 / 前缀 / 反向 / 包含」五档，越靠前越可信；
//! - 日常常用词（`房间` / `nice` / `token` 这类）只在消息本身像在查这个词时才认，
//!   避免「我刚去洗头回来」这种日常话被判成梗。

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

/// 别名分隔符：逗号系 + 竖线 + 分号。别名本身也可能含空格
///（`Rage comic`、`沙漠的海贼 厨师长`），那种含 CJK 的别名再按空格切一刀。
fn split_list(raw: &str) -> Vec<String> {
    let mut out = Vec::new();
    for part in raw.split([',', '，', '、', '|', '；', ';', '\n', '\t']) {
        let part = part.trim();
        if part.is_empty() {
            continue;
        }
        out.push(part.to_string());
        if part.chars().any(is_cjk) {
            for piece in part.split_whitespace() {
                let piece = piece.trim();
                if !piece.is_empty() && piece != part {
                    out.push(piece.to_string());
                }
            }
        }
    }
    out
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

// ---------------------------------------------------------------- 匹配层

fn is_cjk(c: char) -> bool {
    ('\u{4e00}'..='\u{9fff}').contains(&c)
}

/// 剥掉标题尾部的括号注释：`空城计（许家印梗）` → `空城计`。
/// 用户嘴里说的是括号前那半截，括号是词条标注。
fn strip_paren_suffix(s: &str) -> &str {
    let t = s.trim();
    for (open, close) in [('（', '）'), ('(', ')')] {
        if t.ends_with(close) {
            if let Some(i) = t.rfind(open) {
                if i > 0 {
                    let core = t[..i].trim();
                    if !core.is_empty() {
                        return core;
                    }
                }
            }
        }
    }
    t
}

/// 匹配键的规范形：小写 + 去空白与中文标点。英文单词内部空格保留
/// （`Mamba Out` 是一个词，不能拆开）。
fn canon(s: &str) -> String {
    let s = s.trim().to_lowercase();
    if s.chars().any(is_cjk) {
        s.chars()
            .filter(|c| !c.is_whitespace() && !is_cjk_punct(*c))
            .collect()
    } else {
        s.chars().filter(|c| !c.is_whitespace()).collect()
    }
}

fn is_cjk_punct(c: char) -> bool {
    matches!(
        c,
        '，' | '。'
            | '！'
            | '？'
            | '：'
            | '；'
            | '、'
            | '「'
            | '」'
            | '『'
            | '』'
            | '（'
            | '）'
            | '【'
            | '】'
            | '《'
            | '》'
            | '〈'
            | '〉'
            | '“'
            | '”'
            | '‘'
            | '’'
            | '…'
            | '—'
            | '～'
            | '·'
    )
}

/// 键的可匹配性：太短的别名不参与匹配，否则「乐」「man」这类会把半屏闲聊都判成梗。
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

/// 一条词条的所有匹配键：标题 + 剥括号的标题 + 别名（含剥括号变体）。
fn keys_of(m: &Meme) -> Vec<String> {
    let mut out: Vec<String> = Vec::new();
    let mut push = |raw: &str| {
        let raw = raw.trim();
        if raw.is_empty() {
            return;
        }
        let core = strip_paren_suffix(raw);
        let mut variants: Vec<String> = Vec::new();
        variants.push(canon(raw));
        if core != raw {
            variants.push(canon(core));
        }
        for v in variants {
            if !v.is_empty() && !out.contains(&v) {
                out.push(v);
            }
        }
    };
    push(&m.title);
    for a in &m.aliases {
        push(a);
    }
    out
}

/// 日常常用词：命中这些键时，自动注入更保守（要求消息在问梗，或消息很短）。
///
/// 来源：jieba 词频表里、同时出现在本机梗库中的中文词（按长度分档：
/// 2 字 tf≥50、3 字 tf≥100、4 字 tf≥200——短词更容易撞日常词，阈值更低）；
/// google-10k 英文词表里、同时出现在本机梗库中的英文词。
/// 换词库后按同一口径重算即可。
const COMMON_WORDS: &[&str] = &[
    "举办",
    "义父",
    "乌拉",
    "二极管",
    "五十万",
    "仙人",
    "企鹅",
    "伪军",
    "假药",
    "军师",
    "凌驾",
    "刘邦",
    "加纳",
    "北伐",
    "千克",
    "升天",
    "南下",
    "卡拉",
    "同学",
    "向日葵",
    "吟诗",
    "圣水",
    "地道",
    "外星人",
    "夹子",
    "孙大圣",
    "尸体",
    "已婚",
    "忠诚",
    "恰恰相反",
    "成熟",
    "房间",
    "拷打",
    "摄政王",
    "斑竹",
    "星空",
    "普通人",
    "机器人",
    "机长",
    "权威",
    "李宁",
    "村里人",
    "格调",
    "框框",
    "横冲直撞",
    "死亡",
    "毕业",
    "沙发",
    "洗头",
    "海角",
    "海马",
    "清楚",
    "潜水",
    "灌水",
    "火车头",
    "爷们",
    "秀才",
    "穿山甲",
    "答辩",
    "管理学",
    "绅士",
    "罕见",
    "老三",
    "老头",
    "聆听",
    "肚兜",
    "芜湖",
    "蠕动",
    "袈裟",
    "通透",
    "野人",
    "野史",
    "量子力学",
    "金花",
    "金钱豹",
    "钓鱼",
    "铸币",
    "难说",
    "雷霆",
    "颐和园",
    "马头",
    "马甲",
    "马超",
    "鸭子",
];

const COMMON_WORDS_ASCII: &[&str] = &[
    "anti",
    "apt",
    "dinner",
    "family",
    "hide",
    "karen",
    "nice",
    "passion",
    "token",
    "wonderful",
];

/// 这个键是不是日常常用词（容易在闲聊里误伤）。
fn is_common_word(key: &str) -> bool {
    if key.chars().any(is_cjk) {
        COMMON_WORDS.contains(&key)
    } else {
        COMMON_WORDS_ASCII.contains(&key)
    }
}

/// 消息是不是「在问这个梗」——覆盖上游 `问梗模式`：
/// 什么梗 / 啥梗 / 什么来头 / 什么意思 / 怎么用 / 怎么接 ……
fn asks_about_meme(text: &str) -> bool {
    const ASK_PATTERNS: &[&str] = &[
        "什么梗",
        "啥梗",
        "什么来头",
        "什么来历",
        "什么出处",
        "什么意思",
        "啥意思",
        "怎么用",
        "怎么接",
        "怎么玩",
        "如何用",
        "是啥",
        "啥玩意",
        "什么意思儿",
    ];
    ASK_PATTERNS.iter().any(|p| text.contains(p))
}

/// 消息短到「只可能是查这个词」——`洗头` / `nice` 这种裸词，
/// 不该因为它是日常词就被当成闲聊拒掉。
fn is_bare_word(text: &str) -> bool {
    let t = text.trim();
    t.chars().count() <= 12 && !t.chars().any(|c| c.is_whitespace())
}

/// 命中档位：越靠前越可信。
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord)]
enum MatchTier {
    /// 消息整条就是这个键（或「键 + 问句」）。
    Exact = 0,
    /// 键是消息的前缀（`48` → `48上单`）。
    Prefix = 1,
    /// 键包含消息（`码头` → `去码头整点薯条`）。
    Reverse = 2,
    /// 消息包含键（`整点薯条` → `去码头整点薯条`）。
    Contains = 3,
}

/// 命中记录：档位 + 命中的键（键越长越具体）+ 词条下标。
#[derive(Debug, Clone)]
struct Hit {
    tier: MatchTier,
    key_len: usize,
    index: usize,
}

/// 按命中档位排序：档位优先，其次键更长（更具体），再次库内顺序稳定。
fn rank_hits(hits: &mut [Hit]) {
    hits.sort_by(|a, b| {
        a.tier
            .cmp(&b.tier)
            .then(b.key_len.cmp(&a.key_len))
            .then(a.index.cmp(&b.index))
    });
}

/// 对单条消息做检索：返回按可信度排序的词条下标。
///
/// 匹配口径对齐上游 `查词库`（精确 → 别名 → 前缀 → 反向 → 包含），差别是：
/// - 大小写不敏感（上游靠 SQL `lower()`，这里靠 `canon`）；
/// - 剥标题括号注释（上游没有，`空城计（许家印梗）` 查不到）；
/// - 日常常用词（`房间` / `nice`）只有在消息本身在问梗时才认，
///   否则「我刚去洗头回来」这类日常话会被误判成梗。
fn scan_indices(text: &str, memes: &[Meme]) -> Vec<usize> {
    let raw = text.trim();
    if raw.is_empty() {
        return Vec::new();
    }
    let query = canon(raw);
    if query.is_empty() {
        return Vec::new();
    }
    let asks = asks_about_meme(raw);
    // 短消息（无空格、≤12 字）本身就像在查词，常用词也放行。
    let bare = is_bare_word(raw);

    let mut hits: Vec<Hit> = Vec::new();
    for (index, m) in memes.iter().enumerate() {
        let mut best: Option<Hit> = None;
        for key in keys_of(m) {
            if !matchable(&key) {
                continue;
            }
            let tier = if query == key {
                MatchTier::Exact
            } else if key.len() >= 2 && query.starts_with(&key) {
                MatchTier::Prefix
            } else if key.chars().count() >= 2 && key.contains(&query) {
                MatchTier::Reverse
            } else if key.chars().count() >= 2 && query.contains(&key) {
                MatchTier::Contains
            } else {
                continue;
            };
            // 常用词：非精确命中时要求消息在问梗（或整条就是这个词），
            // 否则「我刚去洗头回来」这类日常话会被误判成梗。
            if is_common_word(&key) && tier != MatchTier::Exact && !asks && !bare {
                continue;
            }
            let candidate = Hit {
                tier,
                key_len: key.chars().count(),
                index,
            };
            best = match best {
                Some(prev) if prev.tier < candidate.tier => Some(prev),
                Some(prev) if prev.tier == candidate.tier && prev.key_len >= candidate.key_len => {
                    Some(prev)
                }
                _ => Some(candidate),
            };
        }
        if let Some(h) = best {
            hits.push(h);
        }
    }
    rank_hits(&mut hits);

    // 同一条词条只保留最优的那次命中。
    let mut seen = std::collections::BTreeSet::new();
    let mut out = Vec::new();
    for h in hits {
        if seen.insert(memes[h.index].title.to_lowercase()) {
            out.push(h.index);
        }
    }
    out
}

/// 按当前消息自动检索梗条（前台注入用）。返回按可信度排序的词条。
pub fn scan(text: &str, memes: &[Meme], limit: usize) -> Vec<Meme> {
    scan_indices(text, memes)
        .into_iter()
        .take(limit)
        .map(|i| memes[i].clone())
        .collect()
}

// ---------------------------------------------------------------- 展示层

fn truncate(text: &str, max: usize) -> String {
    let mut out: String = text.chars().take(max).collect();
    if text.chars().count() > max {
        out.push('…');
    }
    out
}

/// 词条的「含义」段：库里的 `summary` 与 `origin` 大量重复
///（6792 条里 6567 条的 summary 就是 origin 的前缀，还带一个「来源 」前缀），
/// 直接并排打印等于把同一段话印两遍。这里只留一份。
fn meaning_of(m: &Meme) -> String {
    let s = m.summary.trim();
    let o = m.origin.trim();
    if s.is_empty() {
        return o.to_string();
    }
    if o.is_empty() {
        return s.to_string();
    }
    // summary 去掉「来源 」前缀、去掉截断的省略号后，是 origin 的前缀 →
    // 两者等价，取更长的 origin。
    let s_body = s.strip_prefix("来源").map(str::trim_start).unwrap_or(s);
    let s_body = s_body.trim_end_matches(['…', '.', '。']).trim_end();
    if !s_body.is_empty() && o.starts_with(s_body) {
        return o.to_string();
    }
    if !o.is_empty() && s_body.starts_with(o) {
        return s_body.to_string();
    }
    // 归一化空白后再比一次（库里中英文之间常有空格差异）。
    let norm = |s: &str| -> String { s.chars().filter(|c| !c.is_whitespace()).collect() };
    let (ns, no) = (norm(s_body), norm(o));
    if !ns.is_empty() && no.starts_with(&ns) {
        return o.to_string();
    }
    if !no.is_empty() && ns.starts_with(&no) {
        return s_body.to_string();
    }
    // 实质不同：两段都留，标清楚出处。
    format!("{}\n\n出处：{}", s_body, o)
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
    let mut used = 0usize;
    for m in &hits {
        let mut line = format!("- 【{}】", m.title);
        let meaning = meaning_of(m);
        if !meaning.trim().is_empty() {
            line.push_str(&format!(" {}", truncate(meaning.trim(), PER_FIELD)));
        }
        if !m.usage.trim().is_empty() {
            line.push_str(&format!(
                "\n  接法：{}",
                truncate(m.usage.trim(), PER_FIELD)
            ));
        }
        line.push('\n');
        // 预算按**字符**算，不是字节——中文一条词条就有几百字节，
        // 按字节算的话 1600 的额度只够塞下两条半。
        let len = line.chars().count();
        if used + len > MAX_TOTAL {
            break;
        }
        used += len;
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
            let meaning = meaning_of(m);
            if !meaning.trim().is_empty() {
                s.push_str(&format!(" {}", meaning.trim()));
            }
            if !m.usage.trim().is_empty() {
                s.push_str(&format!("\n接法：{}", m.usage.trim()));
            }
            s
        })
        .collect();
    format!("找到 {} 条：\n{}", hits.len(), lines.join("\n\n"))
}
