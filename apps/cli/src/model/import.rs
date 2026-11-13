//! 模型配置一键导入（P0.13）—— 从本机其他 AI CLI 工具的配置里导入模型。
//!
//! 扫描对象（只读，绝不改对方的文件）：
//! - **pi**：`~/.pi/agent/settings.json`（默认模型）+ `~/.pi/agent/models.json`
//!   （`providers.<id>` = `{api, apiKey, baseUrl}`）。
//! - **OpenCode**：`~/.config/opencode/opencode.json`（JSONC；`model` +
//!   `provider.<id>.options.{baseURL, apiKey}`），密钥兜底
//!   `~/.local/share/opencode/auth.json`。
//! - **Codex**：`~/.codex/config.toml`（`model` + `model_provider` +
//!   `[model_providers.<id>]` 的 `base_url` / `experimental_bearer_token` /
//!   `env_key`），OpenAI 默认档兜底 `~/.codex/auth.json`。
//!
//! 隐私纪律：`scan` 的结果**不含密钥**（只有 `has_key`），可以安全推给 UI；
//! 密钥在 `apply` 时才重读一次，直写 OS Keychain，不经过任何界面与日志。
//! 导入 = 写 Keychain + 更新 `config.toml` 三行 + 设置运行时覆盖（免重启）。

use std::collections::BTreeMap;

use serde::Serialize;

use crate::config::Config;
use crate::error::{Error, Result};
use crate::model::ModelSelection;
use crate::secret::SecretKind;

/// 一条可导入的模型配置（**不含密钥**）。
#[derive(Debug, Clone, Serialize)]
pub struct ImportCandidate {
    /// `"{source}:{provider_id}"`，apply 时用它回查。
    pub id: String,
    /// 来源工具：`pi` / `opencode` / `codex`。
    pub source: String,
    /// 对方配置里的 provider id（如 `magpie`、`anthropic`）。
    pub provider: String,
    /// 协议口径：`anthropic` / `openai-compatible`。
    pub api: String,
    pub base_url: String,
    /// 该来源的默认模型 id。
    pub model: String,
    pub model_label: Option<String>,
    /// 来源配置里的真实上下文窗口（pi `contextWindow` / OpenCode `limit.context` /
    /// Codex `model_context_window`）；None = 来源没给，不猜。
    pub context_window: Option<u64>,
    /// 密钥是否可取（apply 时才会真正读）。
    pub has_key: bool,
}

fn home() -> Result<std::path::PathBuf> {
    std::env::var_os("HOME")
        .map(std::path::PathBuf::from)
        .ok_or_else(|| Error::config("找不到 HOME"))
}

/// 行注释剥离（OpenCode 的配置是 JSONC；只删整行 `//`，不碰字符串里的 `://`）。
fn strip_jsonc(text: &str) -> String {
    let mut out = String::with_capacity(text.len());
    for line in text.lines() {
        let trimmed = line.trim_start();
        if trimmed.starts_with("//") {
            continue;
        }
        out.push_str(line);
        out.push('\n');
    }
    out
}

fn read_json(path: &std::path::Path) -> Option<serde_json::Value> {
    let raw = std::fs::read_to_string(path).ok()?;
    serde_json::from_str(&strip_jsonc(&raw)).ok()
}

fn is_secretish(s: &str) -> bool {
    !s.trim().is_empty()
}

/// pi `models.json`：模型数组里按 id 找 `contextWindow`；`modelOverrides` 优先于
/// 默认值。只有一个模型时允许按「这个 provider 的唯一模型」取（导入候选的
/// `model` 在非默认 provider 上是展示名，不一定是模型 id）。
fn pi_context_window(p: &serde_json::Value, model_id: &str) -> Option<u64> {
    let models = p.get("models").and_then(|v| v.as_array());
    let direct = models
        .and_then(|ms| {
            ms.iter()
                .find(|m| m.get("id").and_then(|v| v.as_str()) == Some(model_id))
        })
        .and_then(|m| m.get("contextWindow"))
        .and_then(|v| v.as_u64());
    if direct.is_some() {
        return direct;
    }
    let overridden = p
        .get("modelOverrides")
        .and_then(|o| o.get(model_id))
        .and_then(|m| m.get("contextWindow"))
        .and_then(|v| v.as_u64());
    if overridden.is_some() {
        return overridden;
    }
    match models.map(Vec::as_slice) {
        Some([only]) => only.get("contextWindow").and_then(|v| v.as_u64()),
        _ => None,
    }
}

/// OpenCode 配置：`provider.<id>.models.<model>.limit.context`。
fn opencode_context_window(p: &serde_json::Value, model_id: &str) -> Option<u64> {
    if model_id.is_empty() {
        return None;
    }
    p.get("models")
        .and_then(|m| m.get(model_id))
        .and_then(|m| m.get("limit"))
        .and_then(|l| l.get("context"))
        .and_then(|v| v.as_u64())
}

/// OpenCode 的 models.dev 本地缓存（配置里通常只有自定义 limit，内置模型窗口
/// 在缓存里）。不同平台缓存目录不同，按常见路径依次找。
fn opencode_models_cache(home: &std::path::Path) -> serde_json::Value {
    [
        ".cache/opencode/models.json",
        "Library/Caches/opencode/models.json",
        ".local/share/opencode/models.json",
    ]
    .iter()
    .find_map(|rel| read_json(&home.join(rel)))
    .unwrap_or(serde_json::Value::Null)
}

/// 缓存口径：顶层 `{ provider: { models: { model: { limit: { context } } } } }`。
fn opencode_cached_context_window(
    cache: &serde_json::Value,
    provider: &str,
    model_id: &str,
) -> Option<u64> {
    if model_id.is_empty() {
        return None;
    }
    cache
        .get(provider)
        .and_then(|p| p.get("models"))
        .and_then(|m| m.get(model_id))
        .and_then(|m| m.get("limit"))
        .and_then(|l| l.get("context"))
        .and_then(|v| v.as_u64())
}

// ---------------------------------------------------------------------------
// scan
// ---------------------------------------------------------------------------

pub fn scan() -> Vec<ImportCandidate> {
    let mut out = Vec::new();
    out.extend(scan_pi());
    out.extend(scan_opencode());
    out.extend(scan_codex());
    out
}

/// 按 profile id 回查来源配置里的窗口。给 v28 之前导入、库里还是 NULL 的老档
/// 补真实数据（只读，不写库）；来源后来没给窗口就返回 None，不猜。
pub fn context_window_for_profile(id: &str) -> Option<u64> {
    scan()
        .into_iter()
        .find(|c| c.id == id)
        .and_then(|c| c.context_window)
}

/// pi：settings.json 的默认 provider/model + models.json 的 provider 表。
fn scan_pi() -> Vec<ImportCandidate> {
    let dir = match home() {
        Ok(h) => h.join(".pi/agent"),
        Err(_) => return Vec::new(),
    };
    let settings = read_json(&dir.join("settings.json")).unwrap_or(serde_json::Value::Null);
    let models = read_json(&dir.join("models.json")).unwrap_or(serde_json::Value::Null);
    let default_provider = settings["defaultProvider"].as_str().unwrap_or("");
    let default_model = settings["defaultModel"].as_str().unwrap_or("");

    let Some(providers) = models["providers"].as_object() else {
        return Vec::new();
    };
    let mut out = Vec::new();
    for (pid, p) in providers {
        let api_field = p["api"].as_str().unwrap_or("");
        let api = if api_field.contains("anthropic") {
            "anthropic"
        } else if api_field.contains("openai") {
            "openai-compatible"
        } else {
            continue;
        };
        let Some(base_url) = p["baseUrl"].as_str().map(str::to_string) else {
            continue;
        };
        // 官方默认端点也允许（走 provider 自带 base）；这里没有 baseUrl 的跳过。
        let has_key = p["apiKey"].as_str().map(is_secretish).unwrap_or(false);
        let model = if !default_model.is_empty() && default_provider == pid {
            default_model.to_string()
        } else {
            p["name"].as_str().unwrap_or(pid).to_string()
        };
        let context_window = pi_context_window(p, &model);
        out.push(ImportCandidate {
            id: format!("pi:{pid}"),
            source: "pi".into(),
            provider: pid.clone(),
            api: api.into(),
            base_url,
            model,
            model_label: p.get("name").and_then(|v| v.as_str()).map(str::to_string),
            context_window,
            has_key,
        });
    }
    // 默认 provider 排前面（BTreeMap 已按 id 排，这里按默认优先稳定排序）。
    out.sort_by_key(|c| (c.provider != default_provider, c.source.clone()));
    out
}

/// OpenCode：opencode.json 的 `model` + `provider.<id>`。
fn scan_opencode() -> Vec<ImportCandidate> {
    let path = match home() {
        Ok(h) => h.join(".config/opencode/opencode.json"),
        Err(_) => return Vec::new(),
    };
    let Some(cfg) = read_json(&path) else {
        return Vec::new();
    };
    // 默认模型 "provider/model"
    let default_model = cfg["model"].as_str().unwrap_or("").to_string();
    let (def_prov, def_model) = match default_model.split_once('/') {
        Some((p, m)) => (p.to_string(), m.to_string()),
        None => (String::new(), String::new()),
    };
    // 密钥兜底：~/.local/share/opencode/auth.json = { provider: { key } }
    let home_dir = home().ok();
    let auth = home_dir
        .as_ref()
        .and_then(|h| read_json(&h.join(".local/share/opencode/auth.json")))
        .unwrap_or(serde_json::Value::Null);
    let cache = home_dir
        .as_deref()
        .map(opencode_models_cache)
        .unwrap_or(serde_json::Value::Null);

    let Some(providers) = cfg["provider"].as_object() else {
        return Vec::new();
    };
    let mut out = Vec::new();
    for (pid, p) in providers {
        let npm = p["npm"].as_str().unwrap_or("");
        let api = if npm.contains("anthropic") {
            "anthropic"
        } else if npm.contains("openai") {
            "openai-compatible"
        } else {
            continue;
        };
        let base_url = p["options"]["baseURL"].as_str().unwrap_or("");
        if base_url.is_empty() {
            continue; // 官方 SDK 档没有显式 baseURL：留给默认端点，不猜
        }
        let has_key = p["options"]["apiKey"]
            .as_str()
            .map(is_secretish)
            .unwrap_or(false)
            || auth[pid]
                .get("key")
                .and_then(|k| k.as_str())
                .map(is_secretish)
                .unwrap_or(false);
        let model = if def_prov == pid.as_str() {
            def_model.clone()
        } else {
            String::new()
        };
        let context_window = opencode_context_window(p, &model)
            .or_else(|| opencode_cached_context_window(&cache, pid, &model));
        out.push(ImportCandidate {
            id: format!("opencode:{pid}"),
            source: "opencode".into(),
            provider: pid.clone(),
            api: api.into(),
            base_url: base_url.to_string(),
            model,
            model_label: None,
            context_window,
            has_key,
        });
    }
    out.sort_by_key(|c| c.provider != def_prov);
    out
}

/// Codex：config.toml（TOML）的 model_provider / model_providers.*。
fn scan_codex() -> Vec<ImportCandidate> {
    let dir = match home() {
        Ok(h) => h.join(".codex"),
        Err(_) => return Vec::new(),
    };
    let Ok(raw) = std::fs::read_to_string(dir.join("config.toml")) else {
        return Vec::new();
    };
    // OpenAI 官方档的密钥兜底：auth.json 的 OPENAI_API_KEY / 环境变量
    let openai_key = read_json(&dir.join("auth.json"))
        .and_then(|a| a["OPENAI_API_KEY"].as_str().map(is_secretish))
        .unwrap_or(false)
        || std::env::var_os("OPENAI_API_KEY").is_some_and(|v| is_secretish(&v.to_string_lossy()));
    parse_codex(&raw, openai_key)
}

/// 解析 Codex `config.toml`。`toml::Value` 的 Index 在缺键时会 panic，一律用 `get`。
fn parse_codex(raw: &str, openai_key: bool) -> Vec<ImportCandidate> {
    let Ok(cfg) = raw.parse::<toml::Value>() else {
        return Vec::new();
    };
    let model = cfg
        .get("model")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .to_string();
    let active = cfg
        .get("model_provider")
        .and_then(|v| v.as_str())
        .unwrap_or("openai")
        .to_string();
    // Codex 用它告诉模型「还剩多少上下文」；导入时一并迁走（未知则不猜）。
    let context_window = cfg
        .get("model_context_window")
        .and_then(|v| v.as_integer())
        .and_then(|n| u64::try_from(n).ok())
        .filter(|n| *n > 0);

    let mut out = Vec::new();
    let providers: BTreeMap<String, toml::Value> = cfg
        .get("model_providers")
        .and_then(|v| v.as_table())
        .map(|t| t.iter().map(|(k, v)| (k.clone(), v.clone())).collect())
        .unwrap_or_default();
    for (pid, p) in &providers {
        // toml::Value 索引缺键会 panic，一律 get。
        let Some(base_url) = p
            .get("base_url")
            .and_then(|v| v.as_str())
            .map(str::to_string)
        else {
            continue;
        };
        let token = p
            .get("experimental_bearer_token")
            .and_then(|v| v.as_str())
            .map(is_secretish)
            .unwrap_or(false);
        let env_key = p
            .get("env_key")
            .and_then(|v| v.as_str())
            .map(|e| std::env::var_os(e).is_some_and(|v| is_secretish(&v.to_string_lossy())))
            .unwrap_or(false);
        // 没有 model 的配置导入后不可用，不列出来。
        if model.is_empty() {
            continue;
        }
        out.push(ImportCandidate {
            id: format!("codex:{pid}"),
            source: "codex".into(),
            provider: pid.clone(),
            // wire_api=responses 的网关一般同时挂 chat/completions；按
            // openai-compatible 处理，跑不通用户可换来源（P0 不做探测）。
            api: "openai-compatible".into(),
            base_url,
            model: model.clone(),
            model_label: p.get("name").and_then(|v| v.as_str()).map(str::to_string),
            context_window,
            has_key: token || env_key,
        });
    }
    // OpenAI 官方档（无 [model_providers] 条目时才列）
    if active == "openai" && !providers.contains_key("openai") && !model.is_empty() {
        let base = cfg
            .get("openai_base_url")
            .and_then(|v| v.as_str())
            .unwrap_or("https://api.openai.com/v1");
        out.push(ImportCandidate {
            id: "codex:openai".into(),
            source: "codex".into(),
            provider: "openai".into(),
            api: "openai-compatible".into(),
            base_url: base.to_string(),
            model,
            model_label: Some("OpenAI（官方档）".into()),
            context_window,
            has_key: openai_key,
        });
    }
    out.sort_by_key(|c| c.provider != active);
    out
}

// ---------------------------------------------------------------------------
// apply
// ---------------------------------------------------------------------------

/// wire 协议口径：anthropic 走官方协议，其余一律 openai-compatible。
/// 导入建档（runtime）与全局切换共用，避免两处口径漂移。
pub(crate) fn wire_provider(api: &str) -> &'static str {
    match api {
        "anthropic" => "anthropic",
        _ => "openai-compatible",
    }
}

/// apply 时从来源配置重读密钥（scan 结果不带 key）。
pub(crate) fn resolve_key(cand: &ImportCandidate) -> Result<String> {
    let (source, pid) = cand
        .id
        .split_once(':')
        .ok_or_else(|| Error::config("导入 id 非法"))?;
    let h = home()?;
    let key = match source {
        "pi" => read_json(&h.join(".pi/agent/models.json"))
            .and_then(|m| m["providers"][pid]["apiKey"].as_str().map(str::to_string)),
        "opencode" => {
            let from_cfg = read_json(&h.join(".config/opencode/opencode.json"))
                .and_then(|c| {
                    c["provider"][pid]["options"]["apiKey"]
                        .as_str()
                        .map(str::to_string)
                })
                .filter(|s| is_secretish(s));
            from_cfg.or_else(|| {
                read_json(&h.join(".local/share/opencode/auth.json"))
                    .and_then(|a| a[pid]["key"].as_str().map(str::to_string))
            })
        }
        "codex" => {
            let cfg = std::fs::read_to_string(h.join(".codex/config.toml"))
                .ok()
                .and_then(|r| r.parse::<toml::Value>().ok());
            let mut key: Option<String> = None;
            if let Some(c) = &cfg {
                let prov = c.get("model_providers").and_then(|m| m.get(pid));
                let token = prov
                    .and_then(|p| p.get("experimental_bearer_token"))
                    .and_then(|v| v.as_str())
                    .map(str::to_string);
                let env_key = prov
                    .and_then(|p| p.get("env_key"))
                    .and_then(|v| v.as_str())
                    .and_then(|e| std::env::var(e).ok());
                key = token.or(env_key);
            }
            if key.as_deref().map(is_secretish) != Some(true) {
                if let Some(a) = read_json(&h.join(".codex/auth.json")) {
                    if let Some(k) = a["OPENAI_API_KEY"].as_str() {
                        key = Some(k.to_string());
                    }
                }
            }
            if key.as_deref().map(is_secretish) != Some(true) {
                key = std::env::var("OPENAI_API_KEY").ok();
            }
            key
        }
        _ => None,
    };
    key.filter(|s| is_secretish(s))
        .ok_or_else(|| Error::config("来源配置里没有可用的 API Key"))
}

/// 导入一条配置：写 Keychain + 持久化 config.toml + 返回运行时覆盖。
///
/// 返回值即「当前模型选择」，调用方（runtime）设置免重启覆盖。
pub fn apply(cand: &ImportCandidate, data_dir: &std::path::Path) -> Result<ModelSelection> {
    let key = resolve_key(cand)?;
    let store = crate::secret::Store::open(SecretKind::ModelApiKey)?;
    store.set(SecretKind::ModelApiKey, &key)?;

    let provider_label = wire_provider(&cand.api);
    Config::save_model_selection(data_dir, provider_label, &cand.model, &cand.base_url)?;

    Ok(ModelSelection {
        provider: provider_label.to_string(),
        id: cand.model.clone(),
        base_url: Some(cand.base_url.clone()),
        context_window: cand.context_window,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    // 回归：Codex 配置缺 `model` / `model_providers` 时，旧实现用 `toml::Value` 的
    // Index 直接 panic（首启「接入你的模型」整页扫不到任何东西）。
    #[test]
    fn codex_config_without_model_keys_does_not_panic() {
        let out = parse_codex(
            "[mcp_servers.exa]\nurl = \"https://mcp.exa.ai/mcp\"\n",
            false,
        );
        assert!(out.is_empty(), "没有 model 的配置不应产生候选");
    }

    #[test]
    fn codex_config_reads_provider_and_model() {
        let raw = "model = \"gpt-4o\"\n\
                   model_provider = \"mygw\"\n\
                   [model_providers.mygw]\n\
                   base_url = \"https://gw.example/v1\"\n\
                   name = \"My GW\"\n";
        let out = parse_codex(raw, false);
        assert_eq!(out.len(), 1);
        assert_eq!(out[0].id, "codex:mygw");
        assert_eq!(out[0].model, "gpt-4o");
        assert_eq!(out[0].base_url, "https://gw.example/v1");
        assert!(!out[0].has_key);
    }

    #[test]
    fn codex_config_migrates_context_window() {
        let raw = "model = \"gpt-4.1\"\n\
                   model_provider = \"mygw\"\n\
                   model_context_window = 1000000\n\
                   [model_providers.mygw]\n\
                   base_url = \"https://gw.example/v1\"\n";
        let out = parse_codex(raw, false);
        assert_eq!(out.len(), 1);
        assert_eq!(out[0].context_window, Some(1_000_000));
    }

    #[test]
    fn pi_model_entry_migrates_context_window() {
        let provider: serde_json::Value = serde_json::from_str(
            r#"{
                "baseUrl": "https://gw.example/v1",
                "models": [
                    {"id": "other", "contextWindow": 128000},
                    {"id": "big", "contextWindow": 1000000}
                ]
            }"#,
        )
        .unwrap();
        assert_eq!(pi_context_window(&provider, "big"), Some(1_000_000));
        assert_eq!(pi_context_window(&provider, "missing"), None);
    }

    #[test]
    fn pi_model_override_wins_and_single_model_falls_back() {
        let provider: serde_json::Value = serde_json::from_str(
            r#"{
                "modelOverrides": {"big": {"contextWindow": 2000000}}
            }"#,
        )
        .unwrap();
        assert_eq!(pi_context_window(&provider, "big"), Some(2_000_000));

        let single: serde_json::Value =
            serde_json::from_str(r#"{"models": [{"id": "only", "contextWindow": 262144}]}"#)
                .unwrap();
        assert_eq!(pi_context_window(&single, "display-name"), Some(262_144));
    }

    #[test]
    fn opencode_reads_limit_context_from_config_and_cache() {
        let provider: serde_json::Value = serde_json::from_str(
            r#"{"models": {"big": {"limit": {"context": 1000000, "output": 32000}}}}"#,
        )
        .unwrap();
        assert_eq!(opencode_context_window(&provider, "big"), Some(1_000_000));
        assert_eq!(opencode_context_window(&provider, "missing"), None);

        let cache: serde_json::Value =
            serde_json::from_str(r#"{"gw": {"models": {"big": {"limit": {"context": 1000000}}}}}"#)
                .unwrap();
        assert_eq!(
            opencode_cached_context_window(&cache, "gw", "big"),
            Some(1_000_000)
        );
    }
}
