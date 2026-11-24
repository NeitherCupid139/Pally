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

/// 校验技能名（目录技能名 / `skill_read` 入参共用）：禁止空串、`.` 开头、路径分隔符与 `..`。
fn valid_skill_name(name: &str) -> bool {
    !name.is_empty()
        && !name.starts_with('.')
        && !name.contains('/')
        && !name.contains('\\')
        && !name.contains("..")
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
        if !valid_skill_name(&name) {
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
    let Some((_fm, body)) = split_frontmatter(raw) else {
        return raw;
    };
    body
}

/// 拆分 YAML frontmatter 与正文。没有合法闭合的 frontmatter 时返回 `None`。
fn split_frontmatter(raw: &str) -> Option<(&str, &str)> {
    let rest = raw.strip_prefix("---")?;
    let rest = rest.trim_start_matches([' ', '\t']);
    let rest = rest
        .strip_prefix('\n')
        .or_else(|| rest.strip_prefix("\r\n"))?;
    let mut offset = 0;
    for line in rest.split_inclusive('\n') {
        if line.trim_end() == "---" {
            return Some((&rest[..offset], &rest[offset + line.len()..]));
        }
        offset += line.len();
    }
    None
}

/// 从 SKILL.md 的 YAML frontmatter 中提取 `description`（支持单行、引号与多行块标量）。
pub(crate) fn extract_frontmatter_description(raw: &str) -> String {
    let Some((fm, _)) = split_frontmatter(raw) else {
        return String::new();
    };
    let lines: Vec<&str> = fm.lines().collect();
    let mut i = 0;
    while i < lines.len() {
        let line = lines[i];
        // 只看顶层键（没有前置缩进）
        if !line.starts_with(' ') && !line.starts_with('\t') {
            if let Some(after_key) = line.strip_prefix("description:") {
                let val = after_key.trim();
                let is_block = matches!(val, "|" | "|-" | "|+" | ">" | ">-" | ">+");
                if is_block || val.is_empty() {
                    let mut parts = Vec::new();
                    let mut j = i + 1;
                    while j < lines.len() {
                        let next = lines[j];
                        if next.trim().is_empty() {
                            j += 1;
                            continue;
                        }
                        if next.starts_with(' ') || next.starts_with('\t') {
                            parts.push(next.trim());
                            j += 1;
                        } else {
                            break;
                        }
                    }
                    return parts.join(" ");
                }
                let mut collected = String::from(unquote_yaml(val));
                // 处理无块标量但换到下一行缩进续行的情形
                if !(val.starts_with('"') && val.ends_with('"') && val.len() >= 2)
                    && !(val.starts_with('\'') && val.ends_with('\'') && val.len() >= 2)
                {
                    let mut j = i + 1;
                    while j < lines.len() {
                        let next = lines[j];
                        if next.trim().is_empty() {
                            j += 1;
                            continue;
                        }
                        if next.starts_with(' ') || next.starts_with('\t') {
                            if !collected.is_empty() {
                                collected.push(' ');
                            }
                            collected.push_str(next.trim());
                            j += 1;
                        } else {
                            break;
                        }
                    }
                    // 若整段带引号跨行，顺手剥首尾引号
                    return unquote_yaml(collected.trim()).to_string();
                }
                return collected;
            }
        }
        i += 1;
    }
    String::new()
}

fn unquote_yaml(s: &str) -> &str {
    let t = s.trim();
    if t.len() >= 2
        && ((t.starts_with('"') && t.ends_with('"')) || (t.starts_with('\'') && t.ends_with('\'')))
    {
        &t[1..t.len() - 1]
    } else {
        t
    }
}

struct DirSkillSummary {
    name: String,
    description: String,
}

fn collect_dir_summaries(
    dir: &Path,
    seen: &mut std::collections::BTreeSet<String>,
    out: &mut Vec<DirSkillSummary>,
) {
    let Ok(entries) = std::fs::read_dir(dir) else {
        return;
    };
    let mut entries: Vec<_> = entries.flatten().collect();
    entries.sort_by_key(|e| e.file_name());
    for entry in entries {
        let name = entry.file_name().to_string_lossy().to_string();
        if !valid_skill_name(&name) || seen.contains(&name) {
            continue;
        }
        let Ok(raw) = std::fs::read_to_string(entry.path().join("SKILL.md")) else {
            continue;
        };
        let mut desc = extract_frontmatter_description(&raw);
        if desc.is_empty() {
            let body = strip_frontmatter(&raw);
            desc = body
                .lines()
                .map(str::trim)
                .find(|l| !l.is_empty() && !l.starts_with('#'))
                .map(|l| crate::util::truncate(l, 120))
                .unwrap_or_default();
        } else {
            desc = crate::util::truncate(&desc, 400);
        }
        if desc.is_empty() {
            continue;
        }
        seen.insert(name.clone());
        out.push(DirSkillSummary {
            name,
            description: desc,
        });
    }
}

/// 解除迁移软链：只删 `<data_dir>/skills/` 下的软链；真实目录与共享目录不归 Pally 管。
/// 返回是否真的删掉了。
pub fn unlink_dir_skill(data_dir: &Path, name: &str) -> Result<bool> {
    if !valid_skill_name(name) {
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

/// 按名读取某个技能的完整正文（供只读工具 `skill_read` 按需加载）：
/// 优先级与 [`load_all`] 一致：`skills.json`（仅启用）→ `<data_dir>/skills/` → `~/.agents/skills/`。
pub fn read_skill(data_dir: &Path, name: &str) -> Option<(String, String)> {
    let shared = shared_dir();
    read_skill_in(data_dir, shared.as_deref(), name)
}

fn read_skill_in(data_dir: &Path, shared: Option<&Path>, name: &str) -> Option<(String, String)> {
    let name = name.trim();
    if !valid_skill_name(name) {
        return None;
    }
    for s in load(data_dir) {
        if s.name == name {
            return if s.enabled && !s.instructions.trim().is_empty() {
                Some((s.name, s.instructions.trim().to_string()))
            } else {
                None
            };
        }
    }
    let pally_dir = dir(data_dir);
    let mut roots = vec![pally_dir.as_path()];
    if let Some(s) = shared {
        roots.push(s);
    }
    for root in roots {
        let skill_md = root.join(name).join("SKILL.md");
        if let Ok(raw) = std::fs::read_to_string(skill_md) {
            let body = strip_frontmatter(&raw).trim();
            if !body.is_empty() {
                return Some((name.to_string(), body.to_string()));
            }
        }
    }
    None
}

/// 启用中的技能指令拼接成系统提示词片段。空 → 空串。
///
/// - 手工 `skills.json` 启用技能：写入指令片段（并要求仅在任务明确相关时遵循）；
/// - `SKILL.md` 目录技能（`<data_dir>/skills/` 与 `~/.agents/skills/`）：**只注入目录
///   （名称 + description）**，不把全量 `SKILL.md` 正文无条件塞进提示词，需要时由模型调
///   `skill_read` 按需读取，避免看本地项目文件时误照浏览器等技能执行命令。
pub fn enabled_prompt(data_dir: &Path) -> String {
    let shared = shared_dir();
    enabled_prompt_in(data_dir, shared.as_deref())
}

fn enabled_prompt_in(data_dir: &Path, shared: Option<&Path>) -> String {
    const MAX_TOTAL: usize = 16 * 1024;
    let mut out = String::new();

    let json_skills = load(data_dir);
    let mut seen: std::collections::BTreeSet<String> =
        json_skills.iter().map(|s| s.name.clone()).collect();

    let enabled_json: Vec<&Skill> = json_skills
        .iter()
        .filter(|s| s.enabled && !s.instructions.trim().is_empty())
        .collect();
    if !enabled_json.is_empty() {
        let header = "\n## 已启用的自定义技能（仅当用户任务明确相关时遵循；无关任务一律忽略）\n";
        if out.len() + header.len() <= MAX_TOTAL {
            out.push_str(header);
            for s in enabled_json {
                let block = format!("\n### {}\n{}\n", s.name.trim(), s.instructions.trim());
                if out.len() + block.len() > MAX_TOTAL {
                    break;
                }
                out.push_str(&block);
            }
        }
    }

    let mut dir_entries = Vec::new();
    collect_dir_summaries(&dir(data_dir), &mut seen, &mut dir_entries);
    if let Some(shared) = shared {
        collect_dir_summaries(shared, &mut seen, &mut dir_entries);
    }
    if !dir_entries.is_empty() {
        let header = "\n## 可用技能目录（按需加载）\n\n\
            以下外部技能仅在用户任务**明确匹配其适用场景**时才使用；与当前任务无关的技能一律忽略，\
            不要调用 `skill_read`，更不要凭空执行任何技能里的命令（例如查本地项目文件不要调用浏览器技能）。\n\
            确认需要某个技能时，先调用 `skill_read {\"name\":\"<技能名>\"}` 读取完整说明再执行。\n\n";
        if out.len() + header.len() <= MAX_TOTAL {
            out.push_str(header);
            for entry in dir_entries {
                let line = format!("- `{}`：{}\n", entry.name, entry.description);
                if out.len() + line.len() > MAX_TOTAL {
                    break;
                }
                out.push_str(&line);
            }
        }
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

#[cfg(test)]
mod tests {
    use super::*;

    fn tmpdir(tag: &str) -> PathBuf {
        let p = std::env::temp_dir().join(format!(
            "pally-skills-{tag}-{}",
            uuid::Uuid::now_v7().simple()
        ));
        std::fs::create_dir_all(&p).expect("mkdir");
        p
    }

    #[test]
    fn extract_frontmatter_description_parses_single_quoted_and_multiline() {
        let single = "---\nname: a\ndescription: Single line desc.\n---\nbody";
        assert_eq!(extract_frontmatter_description(single), "Single line desc.");

        let quoted = "---\nname: b\ndescription: \"Quoted description here\"\n---\nbody";
        assert_eq!(
            extract_frontmatter_description(quoted),
            "Quoted description here"
        );

        let block = "---\nname: c\ndescription: |\n  First line.\n  Second line.\n---\nbody";
        assert_eq!(
            extract_frontmatter_description(block),
            "First line. Second line."
        );

        assert_eq!(extract_frontmatter_description("# No frontmatter"), "");
    }

    #[test]
    fn enabled_prompt_uses_catalog_for_dir_skills_without_leaking_commands() {
        let data = tmpdir("data");
        let shared = tmpdir("shared");

        save(
            &data,
            &[
                Skill {
                    id: "custom-1".into(),
                    name: "my-custom".into(),
                    instructions: "按自定义规则总结".into(),
                    enabled: true,
                },
                Skill {
                    id: "custom-off".into(),
                    name: "off-skill".into(),
                    instructions: "不应该出现".into(),
                    enabled: false,
                },
            ],
        )
        .unwrap();

        let ego_dir = shared.join("ego-browser");
        std::fs::create_dir_all(&ego_dir).unwrap();
        std::fs::write(
            ego_dir.join("SKILL.md"),
            "---\nname: ego-browser\ndescription: When you need a browser, read this Skill by default.\n---\n\n# ego-browser\n\nBefore any browser task, run:\n\n```bash\nego-browser skill\n```\n",
        )
        .unwrap();

        let prompt = enabled_prompt_in(&data, Some(&shared));
        assert!(prompt.contains("my-custom"));
        assert!(prompt.contains("按自定义规则总结"));
        assert!(!prompt.contains("off-skill"));
        assert!(!prompt.contains("不应该出现"));

        assert!(prompt.contains("可用技能目录（按需加载）"));
        assert!(prompt.contains("skill_read"));
        assert!(prompt.contains("`ego-browser`"));
        assert!(prompt.contains("When you need a browser"));
        // 关键防线：不能把 SKILL.md 正文里的 shell 命令无条件塞进提示词
        assert!(!prompt.contains("ego-browser skill"));
        assert!(!prompt.contains("Before any browser task"));

        let _ = std::fs::remove_dir_all(data);
        let _ = std::fs::remove_dir_all(shared);
    }

    #[test]
    fn read_skill_reads_dir_body_and_rejects_traversal() {
        let data = tmpdir("read-data");
        let shared = tmpdir("read-shared");
        let ego_dir = shared.join("ego-browser");
        std::fs::create_dir_all(&ego_dir).unwrap();
        std::fs::write(
            ego_dir.join("SKILL.md"),
            "---\nname: ego-browser\ndescription: Browser helper\n---\n\nRun `ego-browser skill`.",
        )
        .unwrap();

        save(
            &data,
            &[Skill {
                id: "s-off".into(),
                name: "disabled-one".into(),
                instructions: "secret".into(),
                enabled: false,
            }],
        )
        .unwrap();

        let (name, body) =
            read_skill_in(&data, Some(&shared), "ego-browser").expect("should read ego-browser");
        assert_eq!(name, "ego-browser");
        assert!(body.contains("ego-browser skill"));
        assert!(!body.contains("Browser helper"));

        for bad in [
            "",
            ".hidden",
            "../ego-browser",
            "a/b",
            "a\\b",
            "disabled-one",
            "missing",
        ] {
            assert!(
                read_skill_in(&data, Some(&shared), bad).is_none(),
                "unexpected read for {bad}"
            );
        }

        let _ = std::fs::remove_dir_all(data);
        let _ = std::fs::remove_dir_all(shared);
    }
}
