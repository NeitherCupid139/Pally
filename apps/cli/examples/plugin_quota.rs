//! 示例插件（ADR-0014）：这就是**私有仓库里商业发行版 `main.rs` 的形状**——
//! 只是把插件本体也放在同一个文件里当参考。它演示了接缝的每一种挂点：
//!
//! - `Admission`：每日任务配额（`PALLY_QUOTA_PER_DAY`，缺省 100）——只能拒，不能放；
//! - `UsageSink`：收到用量事件就打一行（计费插件在这里做持久化 + 游标上报）；
//! - `CliExtension`：`pally x quota-demo status`；
//! - `ApiExtension`：`GET /v1/x/quota-demo/status`（鉴权与核心端点同一套）；
//! - `Feature`：告诉壳有「配额」这个入口。
//!
//! 跑法（开源仓库里就能跑，证明接缝完整；真正的收费插件不会出现在这里）：
//!
//! ```text
//! cargo run --example plugin_quota -- --offline plugins
//! PALLY_QUOTA_PER_DAY=1 cargo run --example plugin_quota -- --offline task create "第一个"
//! PALLY_QUOTA_PER_DAY=1 cargo run --example plugin_quota -- --offline task create "第二个"   # 被拒
//! cargo run --example plugin_quota -- --offline x quota-demo status
//! ```

use std::sync::Arc;

use async_trait::async_trait;
use axum::extract::State;
use axum::http::StatusCode;
use axum::routing::get;
use axum::Router;

use pally::plugin::api::{api_ok, err_json, ApiResult, ApiState, Authed};
use pally::plugin::{
    Admission, AdmissionDecision, AdmissionKind, AdmissionRequest, ApiExtension, CliExtension,
    Config, Feature, Hooks, Manifest, Plugin, PluginCtx, Requirement, Runtime, UsageEvent,
    UsageSink,
};

const DAY_MS: i64 = 86_400_000;

fn quota_per_day() -> u64 {
    std::env::var("PALLY_QUOTA_PER_DAY")
        .ok()
        .and_then(|v| v.parse().ok())
        .unwrap_or(100)
}

struct QuotaPlugin;

impl Plugin for QuotaPlugin {
    fn id(&self) -> &str {
        "quota-demo"
    }
    fn version(&self) -> &str {
        "0.1.0"
    }
    fn manifest(&self) -> Manifest {
        Manifest {
            // 读任务计数要 StoreRead；开 IPC 端点要 Runtime。装载时就能审阅。
            requires: vec![Requirement::StoreRead, Requirement::Runtime],
            // 单一来源：再装一个也声明 provides "quota" 的插件会在启动时被拒。
            provides: vec!["quota".into()],
        }
    }
    fn register(&self, hooks: &mut Hooks) {
        hooks.admission(Arc::new(DailyQuota));
        hooks.usage_sink(Arc::new(UsageLog));
        hooks.cli_extension(Arc::new(QuotaCli));
        hooks.api_extension(Arc::new(QuotaApi));
        hooks.feature(Feature {
            id: "quota".into(),
            label: "每日任务配额".into(),
            enabled: true,
        });
    }
}

/// 准入：24 小时内创建的任务数达到配额就拒绝创建。只在 TaskCreate 判，
/// TaskRun 放行（已建的任务不应因为配额在跑之前被打回）。
struct DailyQuota;

impl Admission for DailyQuota {
    fn check(&self, req: &AdmissionRequest, ctx: &PluginCtx) -> AdmissionDecision {
        if req.kind != AdmissionKind::TaskCreate {
            return AdmissionDecision::Admit;
        }
        let limit = quota_per_day();
        let since = pally::util::now_ms() - DAY_MS;
        let used = ctx
            .store()
            .and_then(|s| s.count_tasks_since(since))
            .unwrap_or(0);
        if used >= limit {
            AdmissionDecision::Deny {
                code: "quota_exceeded".into(),
                reason: format!("24 小时内已创建 {used} 个任务，达到配额 {limit}；升级档位后再试"),
            }
        } else {
            AdmissionDecision::Admit
        }
    }
}

/// 用量汇：只拿数字。真实计费插件在这里**先落本地、再按游标幂等上报**（系统边界）。
struct UsageLog;

impl UsageSink for UsageLog {
    fn on_usage(&self, ev: &UsageEvent, _ctx: &PluginCtx) {
        eprintln!(
            "[quota-demo] 用量 task={} {}/{} tokens={} cost=${:.4}",
            &ev.task_id[..8.min(ev.task_id.len())],
            ev.provider,
            ev.model,
            ev.total_tokens,
            ev.cost_usd
        );
    }
}

/// `pally x quota-demo status [--days N]`
struct QuotaCli;

#[async_trait]
impl CliExtension for QuotaCli {
    fn command(&self) -> clap::Command {
        clap::Command::new("quota-demo")
            .about("示例插件：每日任务配额")
            .subcommand_required(true)
            .subcommand(
                clap::Command::new("status")
                    .about("查看窗口内已用 / 配额")
                    .arg(
                        clap::Arg::new("days")
                            .long("days")
                            .default_value("1")
                            .value_parser(clap::value_parser!(u32)),
                    ),
            )
    }

    async fn run(&self, cfg: Config, matches: clap::ArgMatches) -> pally::error::Result<()> {
        let Some(("status", m)) = matches.subcommand() else {
            return Ok(());
        };
        let days = *m.get_one::<u32>("days").unwrap_or(&1) as i64;
        let rt = Runtime::open(cfg)?;
        let used = rt
            .store
            .count_tasks_since(pally::util::now_ms() - days * DAY_MS)?;
        println!(
            "最近 {days} 天创建任务 {used} 个；每日配额 {}（PALLY_QUOTA_PER_DAY）",
            quota_per_day()
        );
        Ok(())
    }
}

/// `GET /v1/x/quota-demo/status`：与核心端点同一套鉴权（`Authed`）与响应包裹。
struct QuotaApi;

impl ApiExtension for QuotaApi {
    fn routes(&self) -> Router<Arc<ApiState>> {
        Router::new().route("/status", get(status))
    }
}

async fn status(_auth: Authed, State(st): State<Arc<ApiState>>) -> ApiResult {
    let used = st
        .runtime
        .store
        .count_tasks_since(pally::util::now_ms() - DAY_MS)
        .map_err(|e| {
            err_json(
                StatusCode::INTERNAL_SERVER_ERROR,
                "internal",
                &e.to_string(),
            )
        })?;
    api_ok(serde_json::json!({
        "plugin": "quota-demo",
        "window_hours": 24,
        "used": used,
        "limit": quota_per_day(),
    }))
}

fn main() -> anyhow::Result<()> {
    // 商业版 main.rs 就长这样：把自己的插件塞进去，其余全复用开源核心。
    pally::cli::main(vec![Box::new(QuotaPlugin)])?;
    Ok(())
}
