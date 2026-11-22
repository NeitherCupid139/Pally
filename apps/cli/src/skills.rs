//! 技能（Skill 指令包）——全局可启停的指令片段，启用后拼进系统提示词。
//!
//! 存储两种形态：
//! - `<data_dir>/skills.json`（`[{id,name,instructions,enabled}]`）：手工建档，可启停；
//! - SKILL.md 目录：`<data_dir>/skills/`（跨 agent 软链迁移落点，见 [`crate::ext_import`]）
//!   与共享目录 `~/.agents/skills` 自动识别，恒启用，id 为 `dir:<目录名>`。
//!
//! 这是纯本地、只影响「提示词内容」的能力：不授予新工具、不改变策略与审批
//! （风险仍由 Policy Engine 独断）。技能正文属于用户数据，不落日志正文。

use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};

use crate::error::{Error, Result};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Skill {
    pub id: String,
    pub name: String,
    #[serde(default)]
    pub instructions: String,
    #[serde(default)]
    pub enabled: bool,
}

fn path(data_dir: &Path) -> PathBuf {
    data_dir.join("skills.json")
}

/// 读取全部技能（文件不存在 / 坏数据 → 空列表，不报错）。
pub fn load(data_dir: &Path) -> Vec<Skill> {
    let Ok(raw) = std::fs::read_to_string(path(data_dir)) else {
        return Vec::new();
    };
    serde_json::from_str(&raw).unwrap_or_else(|e| {
        tracing::warn!(target: "pally::skills", error = %e, "skills.json 解析失败，按空处理");
        Vec::new()
    })
}

/// 写回全部技能（pretty JSON）。
pub fn save(data_dir: &Path, skills: &[Skill]) -> Result<()> {
    let text = serde_json::to_string_pretty(skills)
        .map_err(|e| Error::config(format!("序列化技能失败：{e}")))?;
    std::fs::create_dir_all(data_dir)
        .map_err(|e| Error::config(format!("创建数据目录失败：{e}")))?;
    crate::util::write_atomic(&path(data_dir), text.as_bytes())
        .map_err(|e| Error::config(format!("写入 skills.json 失败：{e}")))
}

/// `skills.json` 的读-改-写互斥。
///
/// `skill_save/remove/toggle` 是 axum handler 的直接调用点：并发「读全文 → 改 →
/// 整文件写回」会互相吞条目（后写覆盖先写）。connectors / im / mcp 已有同样的
/// 串行化；下面三个原子变换把锁收在一处，调用方不再各自拼 RMW。
static CONFIG_LOCK: std::sync::Mutex<()> = std::sync::Mutex::new(());

/// 新增或替换一条技能（按 id）。
pub fn upsert(data_dir: &Path, skill: Skill) -> Result<()> {
    let _guard = crate::util::lock(&CONFIG_LOCK);
    let mut list = load(data_dir);
    match list.iter_mut().find(|s| s.id == skill.id) {
        Some(slot) => *slot = skill,
        None => list.push(skill),
    }
    save(data_dir, &list)
}

/// 删除一条技能；返回是否真的删到。
pub fn remove(data_dir: &Path, id: &str) -> Result<bool> {
    let _guard = crate::util::lock(&CONFIG_LOCK);
    let list = load(data_dir);
    let removed = list.iter().any(|s| s.id == id);
    if removed {
        let next: Vec<Skill> = list.into_iter().filter(|s| s.id != id).collect();
        save(data_dir, &next)?;
    }
    Ok(removed)
}

/// 启停一条技能；返回是否命中。
pub fn set_enabled(data_dir: &Path, id: &str, enabled: bool) -> Result<bool> {
    let _guard = crate::util::lock(&CONFIG_LOCK);
    let mut list = load(data_dir);
    let Some(skill) = list.iter_mut().find(|s| s.id == id) else {
        return Ok(false);
    };
    skill.enabled = enabled;
    save(data_dir, &list)?;
    Ok(true)
}

/// Pally 自己的技能目录（跨 agent 软链迁移的落点）。
pub fn dir(data_dir: &Path) -> PathBuf {
    data_dir.join("skills")
}

/// 跨 agent 共享技能目录：其他 agent 装在这里的技能自动识别。
fn shared_dir() -> Option<PathBuf> {
    std::env::var_os("HOME").map(|h| PathBuf::from(h).join(".agents/skills"))
}

/// 全部技能：skills.json 优先（同名占先），再 Pally 技能目录，最后共享目录。
pub fn load_all(data_dir: &Path) -> Vec<Skill> {
    let mut out = load(data_dir);
    load_dir_skills(&dir(data_dir), &mut out);
    if let Some(shared) = shared_dir() {
        load_dir_skills(&shared, &mut out);
    }
    out
}

/// 已识别技能的名字集合（跨 agent 导入去重用）。
pub fn known_names(data_dir: &Path) -> std::collections::BTreeSet<String> {
    load_all(data_dir).into_iter().map(|s| s.name).collect()
}

/// SKILL.md 目录技能：一个含 SKILL.md 的子目录算一个，恒启用；同名已在则跳过。
fn load_dir_skills(dir: &Path, out: &mut Vec<Skill>) {
    let Ok(entries) = std::fs::read_dir(dir) else {
        return;
    };
    let mut entries: Vec<_> = entries.flatten().collect();
    entries.sort_by_key(|e| e.file_name());
    for entry in entries {
        let name = entry.file_name().to_string_lossy().to_string();
        if name.starts_with('.') || name.contains('/') {
            continue;
        }
        let Ok(raw) = std::fs::read_to_string(entry.path().join("SKILL.md")) else {
            continue;
        };
        if out.iter().any(|s| s.name == name) {
            continue;
        }
        out.push(Skill {
            id: format!("dir:{name}"),
            name,
            instructions: strip_frontmatter(&raw).to_string(),
            enabled: true,
        });
    }
}

/// 去掉 YAML frontmatter（首行 `---` 到下一条独立 `---` 行）；没有则原样返回。
fn strip_frontmatter(raw: &str) -> &str {
    let Some(rest) = raw.strip_prefix("---") else {
        return raw;
    };
    let rest = rest.trim_start_matches([' ', '\t']);
    let Some(rest) = rest
        .strip_prefix('\n')
        .or_else(|| rest.strip_prefix("\r\n"))
    else {
        return raw;
    };
    let mut offset = 0;
    for line in rest.split_inclusive('\n') {
        if line.trim_end() == "---" {
            return &rest[offset + line.len()..];
        }
        offset += line.len();
    }
    raw
}

/// 解除迁移软链：只删 `<data_dir>/skills/` 下的软链；真实目录与共享目录不归 Pally 管。
/// 返回是否真的删掉了。
pub fn unlink_dir_skill(data_dir: &Path, name: &str) -> Result<bool> {
    if name.is_empty() || name.starts_with('.') || name.contains('/') {
        return Err(Error::config("技能名不合法"));
    }
    let link = dir(data_dir).join(name);
    match std::fs::symlink_metadata(&link) {
        Ok(meta) if meta.file_type().is_symlink() => {
            std::fs::remove_file(&link).map_err(|e| Error::config(format!("移除软链失败：{e}")))?;
            Ok(true)
        }
        _ => Ok(false),
    }
}

/// 启用中的技能指令拼接成系统提示词片段。空 → 空串。
///
/// 设总量上限，避免技能堆太多把提示词撑爆。
pub fn enabled_prompt(data_dir: &Path) -> String {
    const MAX_TOTAL: usize = 16 * 1024;
    let mut out = String::new();
    for s in load_all(data_dir) {
        if !s.enabled || s.instructions.trim().is_empty() {
            continue;
        }
        let block = format!("\n## 技能：{}\n{}\n", s.name.trim(), s.instructions.trim());
        if out.len() + block.len() > MAX_TOTAL {
            break;
        }
        out.push_str(&block);
    }
    out
}

/// 「教它一个任务」录制（ADR-0029）：把演示期间的工具调用序列归纳成技能草稿。
/// 只取事件流里的工具名，不带参数明文、不带模型正文；草稿由用户确认后经
/// `/v1/skills/save` 落盘，录制本身不写任何文件。
pub mod teach {
    use std::sync::{Mutex, OnceLock};
    use std::time::Instant;

    use crate::error::{Error, Result};
    use crate::runtime::task::EventKind;
    use crate::store::Store;

    const MAX_STEPS: usize = 40;

    struct Session {
        started_at: i64,
        started: Instant,
    }

    static SESSION: OnceLock<Mutex<Option<Session>>> = OnceLock::new();

    fn slot() -> &'static Mutex<Option<Session>> {
        SESSION.get_or_init(|| Mutex::new(None))
    }

    pub fn start() -> Result<()> {
        let mut s = slot().lock().map_err(|_| Error::store("录制状态锁损坏"))?;
        *s = Some(Session {
            started_at: crate::util::now_ms(),
            started: Instant::now(),
        });
        Ok(())
    }

    pub fn stop(store: &Store) -> Result<(String, usize)> {
        let session = slot()
            .lock()
            .map_err(|_| Error::store("录制状态锁损坏"))?
            .take()
            .ok_or_else(|| Error::store("还没有开始录制"))?;
        // `events_since` 的 limit 是「按时间升序取前 N 条」，给固定值会把录制窗口
        // 里的新事件截掉；这里按时间过滤后再限量步骤数。
        let events = store.events_since(0, usize::MAX)?;
        let tools: Vec<String> = events
            .into_iter()
            .filter(|e| e.created_at >= session.started_at)
            .filter_map(|e| match e.kind {
                EventKind::ToolStarted { tool, .. } => Some(tool),
                _ => None,
            })
            .take(MAX_STEPS)
            .collect();
        if tools.is_empty() {
            return Ok((String::new(), 0));
        }
        let mut draft = format!(
            "这是一段演示录制（{} 步，{} 秒内完成）。以后遇到同类任务，按下面的工具顺序推进；参数以当前任务为准，不要照抄：\n",
            tools.len(),
            session.started.elapsed().as_secs()
        );
        for (i, tool) in tools.iter().enumerate() {
            draft.push_str(&format!("{}. 调用 {tool}\n", i + 1));
        }
        Ok((draft, tools.len()))
    }
}
