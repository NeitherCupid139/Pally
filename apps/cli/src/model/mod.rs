//! Model Gateway —— Provider 适配、重试、超时、用量。
//!
//! 只认 `rpi-ai` 的 `StreamFn` 边界（经 `loop/` 隔离）；**不持有明文 Key**，
//! Key 每次从 `secret/` 取，用完即丢（`PRD §4.2`）。
//!
//! 硬约束：Model Gateway **不得**直接调用 Tool Registry（必须经过 Policy）。

use std::sync::Arc;

pub mod import;

use crate::engine::ModelProvider;
use crate::error::{Error, Result};
use crate::secret::{SecretKind, Store as SecretStore};

/// 一次运行所需的模型参数（我方口径）。
#[derive(Debug, Clone)]
pub struct ModelSpec {
    pub provider: String,
    pub id: String,
    /// 自定义端点（模型配置导入；None = provider 官方默认端点）。
    pub base_url: Option<String>,
    /// 用户给的自然语言输入。
    pub prompt: String,
    pub max_tokens: Option<u64>,
    pub temperature: Option<f64>,
    /// 模型真实上下文窗口（导入时从来源配置迁来；None = 交给 provider 目录 / 缺省）。
    pub context_window: Option<u64>,
}

impl ModelSpec {
    pub fn new(prompt: impl Into<String>) -> Self {
        Self {
            provider: "anthropic".into(),
            id: "claude-3-5-sonnet-latest".into(),
            base_url: None,
            prompt: prompt.into(),
            max_tokens: None,
            temperature: None,
            context_window: None,
        }
    }

    /// 把本规格应用到 provider 的模型描述上（不改 provider 的默认值）。
    pub fn apply(
        &self,
        mut model: crate::engine::ModelDescriptor,
    ) -> crate::engine::ModelDescriptor {
        if let Some(mt) = self.max_tokens {
            model.max_tokens = mt;
        }
        if let Some(w) = self.context_window.filter(|w| *w > 0) {
            model.context_window = w;
        }
        model
    }
}

/// 解析结果：provider 句柄 + 官方模型描述。
pub struct Resolved {
    pub provider: ModelProvider,
    pub model: crate::engine::ModelDescriptor,
    /// 是否为离线 faux（无需 Key）。
    pub offline: bool,
}

/// 从配置 + Secret Store 解析出一个可用的 provider。
///
/// 缺失 Key 时**显式失败**而不是静默降级到 faux（避免「假装在调模型」）。
pub fn resolve(spec: &ModelSpec, secrets: &SecretStore) -> Result<Resolved> {
    if spec.provider == "faux" || spec.provider == "offline" {
        let (p, m) = crate::engine::offline_provider(vec![
            "（离线模式）已收到请求，但没有可用模型；这是 faux provider 的占位回复。".into(),
        ]);
        return Ok(Resolved {
            provider: p,
            model: m,
            offline: true,
        });
    }

    let key = secrets.get(SecretKind::ModelApiKey)?.ok_or_else(|| {
        Error::config(
            "未配置模型 API Key。运行 `pally secret set` 或设置 PALLY_OFFLINE=1 使用离线 provider",
        )
    })?;

    // Provider 实现按需构造；这里统一走 engine 的 `provider_from_spec`。
    let provider = crate::engine::provider_from_spec(&spec.provider, &spec.id, key, spec)?;
    let model = provider
        .models()
        .iter()
        .find(|m| m.id == spec.id)
        .cloned()
        .ok_or_else(|| {
            Error::config(format!("provider {} 不提供模型 {}", spec.provider, spec.id))
        })?;

    Ok(Resolved {
        provider,
        model,
        offline: false,
    })
}

/// 运行期模型选择（模型配置导入的免重启覆盖；缺省回落到 `config.toml`）。
#[derive(Debug, Clone)]
pub struct ModelSelection {
    /// `anthropic` | `openai-compatible`（网关据此选 wire 协议）。
    pub provider: String,
    pub id: String,
    pub base_url: Option<String>,
    /// 该模型的真实上下文窗口（导入时随模型数据迁来；None = 未知）。
    pub context_window: Option<u64>,
}

/// 模型 Profile：可指派给单个助理的命名模型（v19 `model_profiles` 表）。
/// **不含密钥**——Key 在 Keychain 命名条目 `model-api-key:<profile_id>`，
/// 永不进内存快照 / 日志 / API 响应。id 复用导入候选 id（如 `pi:openai`），
/// upsert 天然去重。
#[derive(Debug, Clone, serde::Serialize)]
pub struct ModelProfile {
    pub id: String,
    pub provider: String,
    pub model: String,
    pub base_url: Option<String>,
    pub label: Option<String>,
    /// 导入时从来源配置迁来的上下文窗口；NULL = 来源没给（展示侧再回落）。
    pub context_window: Option<i64>,
    pub created_at: i64,
}

/// 用量统计（写 `usage` 事件；成本口径见 NFR-COST-1，未实测前不对外承诺）。
#[derive(Debug, Clone, Default, serde::Serialize)]
pub struct Usage {
    pub input_tokens: u64,
    pub output_tokens: u64,
    pub cost_usd: f64,
}

impl Usage {
    pub fn add(&mut self, other: &Usage) {
        self.input_tokens += other.input_tokens;
        self.output_tokens += other.output_tokens;
        self.cost_usd += other.cost_usd;
    }
}

/// 共享句柄（运行期只读）。
pub type SharedResolved = Arc<Resolved>;
