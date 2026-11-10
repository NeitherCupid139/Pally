//! 跨 agent 扩展导入 —— 扫描本机其他 agent 装的 skill 与 MCP 配置，迁进 Pally。
//!
//! 与 [`crate::model::import`] 同纪律：scan 只读、绝不改对方的文件，结果
//! **不含密钥值**（MCP 只有 `has_secret`）；apply 才从来源重读并写本地配置。
//! 迁移方式的区别：
//! - **skill**：把源目录软链进 `<data_dir>/skills/`（源留在原 agent，更新自动跟随）；
//!   跨 agent 共享目录 `~/.agents/skills` 由 [`crate::skills`] 直接自动识别，无需迁移。
//! - **MCP**：配置条目没法软链，合并进 `<data_dir>/mcp.json`（与 Claude / Cursor 同形）。
//!
//! 两者都**只增不覆盖**：同名已存在回 `exists` 跳过。
//!
//! 扫描来源（用户级；项目级 `.mcp.json` / `.claude/skills` 不在范围）：
//! - skill 目录：`~/.claude/skills`、`~/.codex/skills`、`~/.gemini/skills`、
//!   `~/.config/opencode/skills`、`~/.cursor/skills`、`~/.agents/skills`；
//! - MCP 配置：`~/.claude.json`、`~/.cursor/mcp.json`、`~/.gemini/settings.json`
//!   （以上 `mcpServers`）、`~/.config/opencode/opencode.json`（JSONC 的 `mcp`）、
//!   `~/.codex/config.toml`（`[mcp_servers.<name>]`）。

use std::collections::BTreeMap;
use std::path::{Path, PathBuf};

use serde::Serialize;

use crate::error::{Error, Result};
use crate::mcp::ServerCfg;

/// 一条可迁移的扩展（skill 或 MCP server）。**不含密钥值**。
#[derive(Debug, Clone, Serialize)]
pub struct Candidate {
    /// `"skill:<name>"` / `"mcp:<name>"`，apply 时用它回查。
    pub id: String,
    /// `skill` / `mcp`。
    pub kind: String,
    pub name: String,
    /// 来源 agent（同名条目可能多处都有）；第一个是迁移源。
    pub sources: Vec<String>,
    /// skill：SKILL.md 的 description；MCP：`stdio` / `http`。
    pub description: String,
    /// Pally 是否已生效（skill 已识别 / MCP 已配置）。
    pub installed: bool,
    /// 仅 MCP：env / header 是否带值（apply 才重读，值不回传）。
    pub has_secret: bool,
}

/// 应用一条导入的结果。
#[derive(Debug, Clone, Serialize)]
pub struct Applied {
    pub id: String,
    pub kind: String,
    pub name: String,
    /// `linked`（软链已建）/ `merged`（已写 mcp.json）/ `exists`（同名已在，跳过）。
    pub action: String,
}

fn home() -> Option<PathBuf> {
    std::env::var_os("HOME").map(PathBuf::from)
}

/// skill 扫描目录：(来源标签, 路径)。
fn skill_dirs() -> Vec<(&'static str, PathBuf)> {
    let Some(h) = home() else {
        return Vec::new();
    };
    vec![
        ("claude", h.join(".claude/skills")),
        ("codex", h.join(".codex/skills")),
        ("gemini", h.join(".gemini/skills")),
        ("opencode", h.join(".config/opencode/skills")),
        ("cursor", h.join(".cursor/skills")),
        ("agents", h.join(".agents/skills")),
    ]
}

/// 目录名 / 配置键名会直接做文件名与 mcp.json 键：拒路径分隔符与隐藏项。
fn valid_name(name: &str) -> bool {
    !name.is_empty()
        && !name.starts_with('.')
        && !name.contains('/')
        && !name.contains('\\')
        && !name.contains('\0')
}

/// 行注释剥离（OpenCode 的配置是 JSONC；只删整行 `//`，不碰字符串里的 `://`）。
fn strip_jsonc(text: &str) -> String {
    let mut out = String::with_capacity(text.len());
    for line in text.lines() {
        if line.trim_start().starts_with("//") {
            continue;
        }
        out.push_str(line);
        out.push('\n');
    }
    out
}

fn read_json(path: &Path) -> Option<serde_json::Value> {
    let raw = std::fs::read_to_string(path).ok()?;
    serde_json::from_str(&strip_jsonc(&raw)).ok()
}

fn string_map(v: Option<&serde_json::Value>) -> BTreeMap<String, String> {
    v.and_then(|x| x.as_object())
        .map(|o| {
            o.iter()
                .filter_map(|(k, v)| v.as_str().map(|s| (k.clone(), s.to_string())))
                .collect()
        })
        .unwrap_or_default()
}

// ---------------------------------------------------------------------------
// scan
// ---------------------------------------------------------------------------

/// 扫描全部来源，按名字去重（第一个来源为迁移源），标注 Pally 是否已生效。
pub fn scan(data_dir: &Path) -> Vec<Candidate> {
    let mut skills = BTreeMap::new();
    for (source, dir) in skill_dirs() {
        scan_skill_dir(source, &dir, &mut skills);
    }
    let known = crate::skills::known_names(data_dir);
    for c in skills.values_mut() {
        c.installed = known.contains(&c.name);
    }

    let mut mcps = scan_mcps();
    let configured = crate::mcp::configured_names(data_dir);
    for c in mcps.values_mut() {
        c.0.installed = configured.contains(&c.0.name);
    }

    skills
        .into_values()
        .chain(mcps.into_values().map(|(c, _)| c))
        .collect()
}

/// skill 目录下每个含 SKILL.md 的子目录算一个技能；软链目录跟随，坏链忽略。
fn scan_skill_dir(source: &str, dir: &Path, out: &mut BTreeMap<String, Candidate>) {
    let Ok(entries) = std::fs::read_dir(dir) else {
        return;
    };
    for entry in entries.flatten() {
        let name = entry.file_name().to_string_lossy().to_string();
        if !valid_name(&name) {
            continue;
        }
        let skill_md = entry.path().join("SKILL.md");
        if !skill_md.is_file() {
            continue;
        }
        match out.get_mut(&name) {
            Some(c) => push_source(&mut c.sources, source),
            None => {
                out.insert(
                    name.clone(),
                    Candidate {
                        id: format!("skill:{name}"),
                        kind: "skill".into(),
                        name,
                        sources: vec![source.into()],
                        description: skill_description(&skill_md),
                        installed: false,
                        has_secret: false,
                    },
                );
            }
        }
    }
}

fn push_source(sources: &mut Vec<String>, source: &str) {
    if !sources.iter().any(|s| s == source) {
        sources.push(source.into());
    }
}

/// 取 SKILL.md frontmatter 的 description（行级解析即可，不引 YAML 依赖；
/// 支持 `>` / `|` 块标量：续行按缩进识别，拼成一行展示）。
fn skill_description(path: &Path) -> String {
    let Ok(raw) = std::fs::read_to_string(path) else {
        return String::new();
    };
    let mut lines = raw.lines().peekable();
    if lines.next().map(str::trim_end) != Some("---") {
        return String::new();
    }
    while let Some(line) = lines.next() {
        let t = line.trim();
        if t == "---" {
            break;
        }
        let Some(v) = t.strip_prefix("description:") else {
            continue;
        };
        let v = v.trim();
        if matches!(v, ">" | "|" | ">-" | "|-" | ">+" | "|+") {
            let mut parts = Vec::new();
            while let Some(cont) = lines.peek() {
                if cont.trim().is_empty() {
                    lines.next();
                    continue;
                }
                if !cont.starts_with([' ', '\t']) {
                    break;
                }
                parts.push(cont.trim());
                lines.next();
            }
            return parts.join(" ");
        }
        return v.trim_matches('"').trim_matches('\'').to_string();
    }
    String::new()
}

/// MCP 全来源扫描：保留 ServerCfg 供 apply 重读（与 scan 视图分离，密钥不外泄）。
fn scan_mcps() -> BTreeMap<String, (Candidate, ServerCfg)> {
    let mut out = BTreeMap::new();
    if let Some(h) = home() {
        scan_mcp_json("claude", &h.join(".claude.json"), &mut out);
        scan_mcp_json("cursor", &h.join(".cursor/mcp.json"), &mut out);
        scan_mcp_json("gemini", &h.join(".gemini/settings.json"), &mut out);
    }
    scan_mcp_opencode(&mut out);
    scan_mcp_codex(&mut out);
    out
}

/// Claude / Cursor / Gemini 同形的 `mcpServers`：command(stdio) 或 url(http) 二选一。
fn scan_mcp_json(source: &str, path: &Path, out: &mut BTreeMap<String, (Candidate, ServerCfg)>) {
    let Some(cfg) = read_json(path) else {
        return;
    };
    let Some(servers) = cfg.get("mcpServers").and_then(|v| v.as_object()) else {
        return;
    };
    for (name, v) in servers {
        if !valid_name(name) {
            continue;
        }
        let command = v
            .get("command")
            .and_then(|x| x.as_str())
            .map(str::to_string);
        // Gemini 的 HTTP 条目写作 httpUrl。
        let url = v
            .get("url")
            .and_then(|x| x.as_str())
            .or_else(|| v.get("httpUrl").and_then(|x| x.as_str()))
            .map(str::to_string);
        if command.is_none() == url.is_none() {
            continue;
        }
        let args = v
            .get("args")
            .and_then(|x| x.as_array())
            .map(|a| {
                a.iter()
                    .filter_map(|x| x.as_str().map(str::to_string))
                    .collect()
            })
            .unwrap_or_default();
        let env = string_map(v.get("env"));
        let headers = string_map(v.get("headers"));
        let has_secret = env
            .values()
            .chain(headers.values())
            .any(|s| !s.trim().is_empty());
        insert_mcp(
            out,
            source,
            name,
            ServerCfg {
                command,
                args,
                env,
                url,
                headers,
            },
            has_secret,
        );
    }
}

/// OpenCode 的 `mcp` 段：`local` 的 command 是数组、env 叫 environment；`remote` 走 url。
fn scan_mcp_opencode(out: &mut BTreeMap<String, (Candidate, ServerCfg)>) {
    let Some(h) = home() else {
        return;
    };
    let Some(cfg) = read_json(&h.join(".config/opencode/opencode.json")) else {
        return;
    };
    let Some(servers) = cfg.get("mcp").and_then(|v| v.as_object()) else {
        return;
    };
    for (name, v) in servers {
        if !valid_name(name) {
            continue;
        }
        if v.get("enabled").and_then(|x| x.as_bool()) == Some(false) {
            continue;
        }
        let parsed = match v.get("type").and_then(|x| x.as_str()) {
            Some("local") => {
                let mut parts: Vec<String> = match v.get("command") {
                    Some(serde_json::Value::Array(a)) => a
                        .iter()
                        .filter_map(|x| x.as_str().map(str::to_string))
                        .collect(),
                    Some(serde_json::Value::String(s)) => vec![s.clone()],
                    _ => continue,
                };
                if parts.is_empty() {
                    continue;
                }
                let command = parts.remove(0);
                let env = string_map(v.get("environment"));
                let has_secret = env.values().any(|s| !s.trim().is_empty());
                Some((
                    ServerCfg {
                        command: Some(command),
                        args: parts,
                        env,
                        ..Default::default()
                    },
                    has_secret,
                ))
            }
            Some("remote") => {
                let Some(url) = v.get("url").and_then(|x| x.as_str()) else {
                    continue;
                };
                let headers = string_map(v.get("headers"));
                let has_secret = headers.values().any(|s| !s.trim().is_empty());
                Some((
                    ServerCfg {
                        url: Some(url.to_string()),
                        headers,
                        ..Default::default()
                    },
                    has_secret,
                ))
            }
            _ => None,
        };
        if let Some((cfg, has_secret)) = parsed {
            insert_mcp(out, "opencode", name, cfg, has_secret);
        }
    }
}

/// Codex 的 config.toml `[mcp_servers.<name>]`：command/args/env 或 url/http_headers。
fn scan_mcp_codex(out: &mut BTreeMap<String, (Candidate, ServerCfg)>) {
    let Some(h) = home() else {
        return;
    };
    let Ok(raw) = std::fs::read_to_string(h.join(".codex/config.toml")) else {
        return;
    };
    let Ok(cfg) = raw.parse::<toml::Value>() else {
        return;
    };
    let Some(servers) = cfg.get("mcp_servers").and_then(|v| v.as_table()) else {
        return;
    };
    for (name, v) in servers {
        if !valid_name(name) {
            continue;
        }
        let command = v
            .get("command")
            .and_then(|x| x.as_str())
            .map(str::to_string);
        let url = v.get("url").and_then(|x| x.as_str()).map(str::to_string);
        if command.is_none() == url.is_none() {
            continue;
        }
        let args = v
            .get("args")
            .and_then(|x| x.as_array())
            .map(|a| {
                a.iter()
                    .filter_map(|x| x.as_str().map(str::to_string))
                    .collect()
            })
            .unwrap_or_default();
        let env = toml_string_map(v.get("env"));
        let headers = toml_string_map(v.get("http_headers"));
        let has_secret = env
            .values()
            .chain(headers.values())
            .any(|s| !s.trim().is_empty());
        insert_mcp(
            out,
            "codex",
            name,
            ServerCfg {
                command,
                args,
                env,
                url,
                headers,
            },
            has_secret,
        );
    }
}

fn toml_string_map(v: Option<&toml::Value>) -> BTreeMap<String, String> {
    v.and_then(|x| x.as_table())
        .map(|t| {
            t.iter()
                .filter_map(|(k, v)| v.as_str().map(|s| (k.clone(), s.to_string())))
                .collect()
        })
        .unwrap_or_default()
}

fn insert_mcp(
    out: &mut BTreeMap<String, (Candidate, ServerCfg)>,
    source: &str,
    name: &str,
    cfg: ServerCfg,
    has_secret: bool,
) {
    match out.get_mut(name) {
        Some((c, _)) => push_source(&mut c.sources, source),
        None => {
            out.insert(
                name.to_string(),
                (
                    Candidate {
                        id: format!("mcp:{name}"),
                        kind: "mcp".into(),
                        name: name.to_string(),
                        sources: vec![source.into()],
                        description: if cfg.url.is_some() { "http" } else { "stdio" }.into(),
                        installed: false,
                        has_secret,
                    },
                    cfg,
                ),
            );
        }
    }
}

// ---------------------------------------------------------------------------
// apply
// ---------------------------------------------------------------------------

/// 应用一条导入：重扫来源定位条目，skill 软链 / MCP 合并；已生效的同名条目跳过。
pub fn apply(data_dir: &Path, id: &str) -> Result<Applied> {
    let cand = scan(data_dir)
        .into_iter()
        .find(|c| c.id == id)
        .ok_or_else(|| Error::config(format!("找不到可导入的扩展：{id}")))?;
    let action = if cand.installed {
        "exists".to_string()
    } else if cand.kind == "skill" {
        link_skill(data_dir, &cand)?
    } else {
        merge_mcp(data_dir, &cand)?
    };
    tracing::info!(target: "pally::ext_import", id = %cand.id, action = %action, "已应用扩展导入");
    Ok(Applied {
        id: cand.id,
        kind: cand.kind,
        name: cand.name,
        action,
    })
}

/// 软链迁移：源目录留在原 agent；绝不覆盖已有同名项。
fn link_skill(data_dir: &Path, cand: &Candidate) -> Result<String> {
    let source = skill_dirs()
        .into_iter()
        .find(|(label, _)| *label == cand.sources[0])
        .map(|(_, dir)| dir.join(&cand.name))
        .ok_or_else(|| Error::config("找不到 skill 来源目录"))?;
    // 源本身可能是软链（magpie 等就这么部署）：解析到真实路径，避免链中链。
    let target = std::fs::canonicalize(&source)
        .map_err(|e| Error::config(format!("skill 源不可用：{e}")))?;
    let dir = crate::skills::dir(data_dir);
    std::fs::create_dir_all(&dir).map_err(|e| Error::config(format!("创建技能目录失败：{e}")))?;
    let link = dir.join(&cand.name);
    if link.symlink_metadata().is_ok() {
        return Ok("exists".into());
    }
    #[cfg(unix)]
    std::os::unix::fs::symlink(&target, &link)
        .map_err(|e| Error::config(format!("创建软链失败：{e}")))?;
    #[cfg(not(unix))]
    return Err(Error::config("软链迁移目前只支持 Unix"));
    Ok("linked".into())
}

/// MCP 配置合并：从来源重读条目（含 env / header 值）直写 mcp.json，不经过界面与日志。
fn merge_mcp(data_dir: &Path, cand: &Candidate) -> Result<String> {
    let (_, cfg) = scan_mcps()
        .remove(&cand.name)
        .ok_or_else(|| Error::config(format!("MCP 来源配置已变化：{}", cand.name)))?;
    if crate::mcp::merge_server(data_dir, &cand.name, cfg)? {
        Ok("merged".into())
    } else {
        Ok("exists".into())
    }
}
