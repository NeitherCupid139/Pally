//! Tool Registry + ToolExecutor（自研）。
//!
//! 铁律（`ARCHITECTURE.md` §3.2 / ADR-0006）：
//! - **ToolExecutor 必须自研**：策略前置 + 幂等键 + 审计，一个都不能少。
//! - 内建工具（read/write/edit/bash/grep/find/ls）由 `rpi-tools` 实现，
//!   但必须**穿过**本模块的管线才允许执行。
//! - 执行环境受控：路径必须落在 `work_dir` 内（`ExecutionEnv` 的接缝在 `loop/`）。
//!
//! 不允许的路径：
//! - Model Gateway 直接调工具（必须过 Policy）。
//! - 外部事件直接调工具（必须先 Policy Check）。

use std::collections::HashMap;
use std::sync::{Arc, OnceLock};

use async_trait::async_trait;
use serde_json::Value;
use tokio_util::sync::CancellationToken;

use crate::approval::Service as ApprovalService;
use crate::engine::{ToolOutcome, ToolRunner};
use crate::error::{Error, Result};
use crate::policy::{Action, Decision, Engine, Risk};
use crate::runtime::run::StepState;
use crate::runtime::task::{EventKind, Task};
use crate::store::Store;
use crate::util::now_ms;

pub mod calendar;
pub mod chat_control;
pub mod craft;
pub mod health;
pub mod host_actions;
pub mod location;
pub mod mail;
pub mod memory;
pub mod music;
pub mod notes;
pub mod photos;
pub mod project;
pub mod reminders;
pub mod soul;
pub mod spend;

/// 工具的元信息（注册表里存的东西）。
pub struct ToolSpec {
    pub name: String,
    pub description: String,
    pub schema: Value,
    /// 一次调用最多能造成的风险：作为策略判定的**下限**喂给
    /// `Engine::evaluate_with_floor`（策略可再上调，不可下调）。
    pub declared_risk: Risk,
    /// 是否声明可重试：决定**结果未知**（runner 返回 `Err`）后，同参调用能否
    /// 自动重放——`false` 时下一次同参调用升级为人工确认（G-3）。
    pub retryable: bool,
}

/// 执行请求。
#[derive(Debug, Clone, serde::Serialize, serde::Deserialize)]
pub struct ExecRequest {
    pub tool: String,
    pub params: Value,
    /// 资源标识（路径 / 接收方 / URL），用于策略判定。
    pub resource: String,
    /// 动作类别覆盖（默认用工具名）。
    pub action: Option<String>,
}

/// 执行结果。
#[derive(Debug, Clone)]
pub enum ExecOutcome {
    /// 已执行。
    Done {
        text: String,
        details: Value,
        from_cache: bool,
    },
    /// 停在审批闸门（任务应转 `waiting_approval`）。
    WaitingApproval { approval_id: String, risk: Risk },
    /// 策略直接拒绝（不是审批，是根本不允许）。
    Denied { reason: String },
}

/// 工具调用活跃表：`call_id → task_id`（插件宿主反查 ask_user /
/// delegate_task 的归属任务用；GuardedRunner 在每次工具执行期间登记）。
pub type ActiveCalls = std::sync::Mutex<std::collections::HashMap<String, String>>;

/// 外挂工具来源（MCP）：只在真要工具时才拉起来。
type ExternSource = Box<dyn Fn() -> Vec<Arc<dyn ToolRunner>> + Send + Sync>;

/// 注册表：名字 → runner。
#[derive(Default)]
pub struct Registry {
    runners: HashMap<String, Arc<dyn ToolRunner>>,
    specs: HashMap<String, ToolSpec>,
    /// 外挂工具（MCP server）的来源。
    extern_source: Option<ExternSource>,
    /// 懒加载结果：`pally task list` 这类命令不该替用户起子进程。
    extern_tools: OnceLock<Vec<Arc<dyn ToolRunner>>>,
}

impl Registry {
    pub fn new() -> Self {
        Self::default()
    }

    /// 声明外挂工具来源；**首次访问工具时**才调用（可能 spawn 子进程）。
    pub fn set_extern_source(&mut self, source: ExternSource) {
        self.extern_source = Some(source);
    }

    fn extern_tools(&self) -> &[Arc<dyn ToolRunner>] {
        self.extern_tools.get_or_init(|| match &self.extern_source {
            Some(f) => f(),
            None => Vec::new(),
        })
    }

    /// 内置工具的声明风险按工具名推导。这是策略判定的**下限**（`Engine::
    /// evaluate_with_floor`：只能上调，不能下调），所以必须与 `policy::BASE_RULES`
    /// 的基础分级一致或更低——写高了等于绕过 BASE_RULES 单方面抬级。
    /// `bash` 的基础分级是 R2（`shell.exec`），敏感 / 不可逆命令由动态上调规则
    /// 抬到 R3，不在这里一刀切。
    pub fn register(&mut self, runner: Arc<dyn ToolRunner>, retryable: bool) {
        self.register_with_floor(runner, retryable, Risk::R0);
    }

    /// 带**额外**风险下限注册（插件工具用，ADR-0014）：与按工具名推导的下限取
    /// `max`——插件只能抬高自己工具的风险下限，不能把内建分级压下来。
    pub fn register_with_floor(
        &mut self,
        runner: Arc<dyn ToolRunner>,
        retryable: bool,
        floor: Risk,
    ) {
        let name = runner.name().to_string();
        let declared_risk = Self::declared_risk_for_name(&name).max(floor);
        self.specs.insert(
            name.clone(),
            ToolSpec {
                name: name.clone(),
                description: runner.description().to_string(),
                schema: runner.schema(),
                declared_risk,
                retryable,
            },
        );
        self.runners.insert(name, runner);
    }

    /// 只登记 spec、不挂 runner（插件宿主路径用）：runner 由 per-task 适配器
    /// 提供（`engine::plugin_runners_for`），但风险下限与工具列表口径必须与
    /// 全局注册一致。
    pub fn register_spec_only(
        &mut self,
        name: &str,
        description: &str,
        schema: Value,
        retryable: bool,
    ) {
        let declared_risk = Self::declared_risk_for_name(name);
        self.specs.insert(
            name.to_string(),
            ToolSpec {
                name: name.to_string(),
                description: description.to_string(),
                schema,
                declared_risk,
                retryable,
            },
        );
    }
    /// 按工具名推导的声明风险下限。这是策略判定的**下限**（`Engine::
    /// evaluate_with_floor`：只能上调，不能下调），必须与 `policy::BASE_RULES`
    /// 的基础分级一致或更低——写高了等于绕过 BASE_RULES 单方面抬级。
    pub fn declared_risk_for_name(name: &str) -> Risk {
        match name {
            "read" | "ls" | "grep" | "find" | "mail_list" | "mail_read" | "echo" => Risk::R0,
            // 可逆本地写也对齐 rpi-permission-gate 的逐次确认语义（R2，
            // 与 BASE_RULES fs.write / fs.edit 同级）；allow_all 下自动。
            "write" | "edit" => Risk::R2,
            "mood_check" | "heart_rate_check" | "sleep_check" => Risk::R1, // 本库健康样本只读：与 connector.read 同级
            // 当前定位（ADR-0043）：坐标由宿主原生取、经原生专用端点回传，
            // 本机只读事实——与 connector.read 同级（对外披露面见 PERMISSIONS.md）。
            "location_current" => Risk::R1,
            "spend_log" | "spend_summary" => Risk::R1, // 本库账本读写：R1，与 BASE_RULES spend.* 同级
            "memory_save" | "memory_search" | "memory_delete" => Risk::R1, // 本库长期记忆读写：与 BASE_RULES memory.* 同级
            "project_note" => Risk::R1, // 本库项目共享上下文写：与 BASE_RULES project.write 同级
            // Chat Agent 的后台控制（ADR-0033）：对本机任务的控制面操作，R1 自动放行留审计。
            "agent_steer" | "agent_cancel" => Risk::R1,
            "health_import" => Risk::R1, // 本库健康样本写：与 BASE_RULES `health.write` 同级
            // Apple 本机连接器读（照片 / 音乐 / 备忘录 / 提醒 / 日历）：映射
            // `connector.read`（R1 自动放行留审计）。只读元数据，不取图像 /
            // 音频内容。
            "photos_recent" | "music_now_playing" | "notes_list" | "reminders_list"
            | "calendar_today" => Risk::R1,
            // Apple 本机连接器写（新建提醒 / 日程）：R2，与 BASE_RULES
            // `connector.write` / `calendar.write` 同级；不可自动重试（G-3）。
            "reminder_add" | "calendar_add" => Risk::R2,
            "mail_send" => Risk::R2, // 对外通信：与 BASE_RULES `mail.send` 同级
            "bash" => Risk::R2,      // 任意命令：与 BASE_RULES `shell.exec` 同级
            // rpi 生态扩展（cdylib）：外部网络与子 agent R2。
            "webfetch" | "delegate_task" => Risk::R2,
            _ => Risk::R1,
        }
    }

    /// 工具声明的风险下限（喂给 `Engine::evaluate_with_floor`）。
    /// 未登记元信息的工具（MCP 外挂）不设下限——其分级由 `mcp.call` 规则决定。
    pub fn declared_risk(&self, name: &str) -> Risk {
        self.specs
            .get(name)
            .map(|s| s.declared_risk)
            .unwrap_or(Risk::R0)
    }

    pub fn names(&self) -> Vec<String> {
        let mut v: Vec<_> = self
            .specs
            .keys()
            .cloned()
            .chain(self.extern_tools().iter().map(|r| r.name().to_string()))
            .collect();
        v.sort();
        v.dedup();
        v
    }

    pub fn specs(&self) -> Vec<&ToolSpec> {
        self.specs.values().collect()
    }

    /// 工具是否声明「可重试」（结果未知时能否自动重放，G-3）。
    ///
    /// 未登记元信息的工具（MCP 外挂）一律按**不可重试**处理——宿主不知道
    /// 它的副作用语义，宁可多问一次人。
    pub fn is_retryable(&self, name: &str) -> bool {
        self.specs.get(name).map(|s| s.retryable).unwrap_or(false)
    }

    pub fn get(&self, name: &str) -> Option<&Arc<dyn ToolRunner>> {
        self.runners
            .get(name)
            .or_else(|| self.extern_tools().iter().find(|r| r.name() == name))
    }

    pub fn all(&self) -> Vec<Arc<dyn ToolRunner>> {
        self.runners
            .values()
            .cloned()
            .chain(self.extern_tools().iter().cloned())
            .collect()
    }
}

/// ToolExecutor：策略 → 幂等 → 执行 → 审计。**唯一**允许调用工具的地方。
pub struct Executor {
    pub registry: Arc<Registry>,
    pub policy: Engine,
    pub approvals: ApprovalService,
    pub store: Store,
    /// 运行中任务的取消令牌表（与 Runtime 共享；工具执行可被任务取消中止）。
    pub signals: Arc<crate::runtime::SignalMap>,
    /// 工具调用活跃表（call_id → task_id）：插件宿主把 ask_user 弹卡 /
    /// delegate_task 子任务关联回发起任务的依据。
    pub active_calls: ActiveCalls,
    /// `log_body`：显式开启才把工具输出全文落 debug 日志（默认关）。
    pub log_body: bool,
}

impl Executor {
    #[allow(clippy::too_many_arguments)]
    pub fn new(
        registry: Arc<Registry>,
        policy: Engine,
        approvals: ApprovalService,
        store: Store,
        signals: Arc<crate::runtime::SignalMap>,
        log_body: bool,
    ) -> Self {
        Self {
            registry,
            policy,
            approvals,
            store,
            signals,
            active_calls: std::sync::Mutex::new(std::collections::HashMap::new()),
            log_body,
        }
    }

    /// 登记一次工具调用（GuardedRunner 在执行期间调用；出口注销）。
    pub fn register_call(&self, call_id: &str, task_id: &str) {
        if call_id.is_empty() {
            return;
        }
        if let Ok(mut map) = self.active_calls.lock() {
            map.insert(call_id.to_string(), task_id.to_string());
        }
    }

    /// 注销（执行结束，无论成败）。
    pub fn unregister_call(&self, call_id: &str) {
        if let Ok(mut map) = self.active_calls.lock() {
            map.remove(call_id);
        }
    }

    /// 反查调用归属任务（插件宿主动作到达时用）。
    pub fn active_call_task(&self, call_id: &str) -> Option<String> {
        self.active_calls.lock().ok()?.get(call_id).cloned()
    }

    fn action_of(&self, req: &ExecRequest) -> Action {
        let resource = if req.resource.is_empty() {
            extract_resource(&req.tool, &req.params)
        } else {
            req.resource.clone()
        };
        Action::new(
            req.action.clone().unwrap_or_else(|| tool_action(&req.tool)),
            resource,
            req.params.clone(),
        )
    }

    /// 先求值策略（不执行），供 UI 预览「这个动作属于哪一级」。
    /// 与 `execute` 同一口径：带工具声明的风险下限。
    pub fn evaluate(&self, req: &ExecRequest) -> Decision {
        self.policy.evaluate_with_floor(
            &self.action_of(req),
            self.registry.declared_risk(&req.tool),
            now_ms(),
        )
    }

    /// 执行一次工具调用。
    ///
    /// 顺序固定：**参数校验 → 策略 → 审批闸门 → 幂等查重 → 执行 → 幂等记账 → 审计**。
    /// runner 从全局注册表按工具名取；任务级工具（`soul_note` / `project_note`）
    /// 不在注册表里，由持有它的调用方走 [`Self::execute_with`]（见 `GuardedRunner`）。
    pub async fn execute(&self, task: &Task, req: ExecRequest) -> Result<ExecOutcome> {
        let runner = self
            .registry
            .get(&req.tool)
            .ok_or_else(|| Error::tool(&req.tool, "工具未注册"))?
            .clone();
        self.execute_with(task, req, runner).await
    }

    /// 同 [`Self::execute`]，但 runner 由调用方给定——**任务级工具的唯一入口**。
    ///
    /// 管线一字不改：稳定的是「校验 → 策略 → 审批 → 幂等 → 审计」，变的只是
    /// 从哪儿拿到 runner。名不对即报错（防止把 A 工具的策略判定记到 B 头上）。
    pub async fn execute_with(
        &self,
        task: &Task,
        req: ExecRequest,
        runner: Arc<dyn ToolRunner>,
    ) -> Result<ExecOutcome> {
        let logical_step_id = uuid::Uuid::now_v7().to_string();
        self.execute_with_logical_id(task, req, runner, &logical_step_id)
            .await
    }

    /// Executes a provider tool-call as a stable logical operation within its Run.
    pub async fn execute_with_logical_id(
        &self,
        task: &Task,
        req: ExecRequest,
        runner: Arc<dyn ToolRunner>,
        logical_step_id: &str,
    ) -> Result<ExecOutcome> {
        if runner.name() != req.tool {
            return Err(Error::tool(
                &req.tool,
                format!("runner 名不符（{}）", runner.name()),
            ));
        }
        validate_params(&req.tool, &runner.schema(), &req.params)?;
        let action = self.action_of(&req);
        // 工具声明的风险是下限：策略只能上调，不能下调（ToolSpec::declared_risk）。
        let decision = self.policy.evaluate_with_floor(
            &action,
            self.registry.declared_risk(&req.tool),
            now_ms(),
        );
        let policy_event = EventKind::PolicyEvaluated {
            risk: decision.risk.as_str().to_string(),
            allowed: decision.allowed,
            reason: decision.reason.clone(),
            // 写进审计，回放时能对上「当时是哪一版策略」与「哪条授权放行」。
            policy_version: decision.policy_version,
            grant_id: decision.grant.as_ref().map(|g| g.id()),
        };

        if !decision.allowed {
            // 未放行：判定事件单独落库（审批 / 拒绝路径在此返回）。
            self.store.append_event(&task.id, policy_event)?;
            if decision.needs_approval {
                let ap = self
                    .approvals
                    .request(&task.id, &action, decision.risk, now_ms())?;
                // 落「待执行」，这样跨进程批准后仍能真正执行（否则闸门只是装饰）。
                self.store.save_pending_exec(
                    &ap.id,
                    &task.id,
                    &req.tool,
                    &action.resource,
                    &req.params,
                )?;
                let run = self.store.begin_run(&task.id)?;
                if run.state != crate::runtime::run::RunState::Running {
                    return Err(Error::store("Run 正在等待用户处理，不能创建新的待执行操作"));
                }
                self.store.set_run_waiting_user(&run.id, &req.tool)?;
                return Ok(ExecOutcome::WaitingApproval {
                    approval_id: ap.id,
                    risk: decision.risk,
                });
            }
            return Ok(ExecOutcome::Denied {
                reason: decision.reason,
            });
        }

        let params_hash = action.parameters_hash();
        let run = self.store.begin_run(&task.id)?;
        if run.state != crate::runtime::run::RunState::Running {
            return Err(Error::store(
                "Run 正在等待用户处理；结果不明的写操作不会自动重发",
            ));
        }
        let action_type = action_type_for(&req.tool);
        let step = self.store.prepare_run_step(
            &run.id,
            logical_step_id,
            &req.tool,
            action_type,
            &params_hash,
        )?;
        self.run_audited(
            &task.id,
            &run.id,
            &step.id,
            &req,
            &step.idempotency_key,
            &params_hash,
            action_type,
            runner,
            vec![policy_event],
        )
        .await
    }

    /// Chat 级工具的执行入口（单前台 Agent，ADR-0040）。
    ///
    /// 与任务路径同纪律：**校验 → 策略 → 审计 → 执行**；但 chat 级动作只接受
    /// R1 一档（派发 / 取消任务都是可逆的本机控制面），不建 run/step——审计落
    /// 在 `chat:<bot>` 伪 id 下（先例：用量记账），幂等键同样按伪 id 派生。
    /// 没有审批分叉：前台回合没有可暂停的任务体，策略不放行就如实拒给模型。
    pub async fn execute_chat_tool(
        &self,
        audit_task_id: &str,
        req: ExecRequest,
        runner: Arc<dyn ToolRunner>,
        logical_step_id: &str,
    ) -> Result<ExecOutcome> {
        if runner.name() != req.tool {
            return Err(Error::tool(
                &req.tool,
                format!("runner 名不符（{}）", runner.name()),
            ));
        }
        validate_params(&req.tool, &runner.schema(), &req.params)?;
        let action = self.action_of(&req);
        let decision = self.policy.evaluate_with_floor(&action, Risk::R1, now_ms());
        let policy_event = EventKind::PolicyEvaluated {
            risk: decision.risk.as_str().to_string(),
            allowed: decision.allowed,
            reason: decision.reason.clone(),
            policy_version: decision.policy_version,
            grant_id: decision.grant.as_ref().map(|g| g.id()),
        };
        if !decision.allowed {
            self.store.append_event(audit_task_id, policy_event)?;
            let reason = if decision.needs_approval {
                format!(
                    "{}（chat 级动作只接受 R1 自动放行；更高级别的操作请直接操作任务）",
                    decision.reason
                )
            } else {
                decision.reason
            };
            return Ok(ExecOutcome::Denied { reason });
        }

        let params_hash = action.parameters_hash();
        let key = format!("{audit_task_id}:{logical_step_id}:{params_hash}");
        if let Some(cached) = self.store.idempotent_lookup(&key)? {
            tracing::info!(target: "pally::tools", tool = %req.tool, "幂等命中，跳过重复副作用");
            self.store.append_event(audit_task_id, policy_event)?;
            self.store.append_event(
                audit_task_id,
                EventKind::ToolFinished {
                    tool: req.tool.clone(),
                    ok: true,
                    idempotency_key: key.clone(),
                },
            )?;
            return Ok(ExecOutcome::Done {
                text: cached,
                details: Value::Null,
                from_cache: true,
            });
        }

        self.store.append_events(
            audit_task_id,
            vec![
                policy_event,
                EventKind::ToolStarted {
                    tool: req.tool.clone(),
                    idempotency_key: key.clone(),
                    params_hash: params_hash.clone(),
                },
            ],
        )?;

        let observer: Arc<dyn Fn(String) + Send + Sync> = Arc::new(|_line: String| {});
        let outcome = runner
            .run(&key, req.params.clone(), Default::default(), observer)
            .await;
        match outcome {
            Ok(o) if o.is_error => {
                self.store.append_event(
                    audit_task_id,
                    EventKind::ToolFinished {
                        tool: req.tool.clone(),
                        ok: false,
                        idempotency_key: key,
                    },
                )?;
                Err(Error::tool(&req.tool, &o.text))
            }
            Ok(o) => {
                self.store.idempotent_record(&key, &req.tool, &o.text)?;
                self.store.append_event(
                    audit_task_id,
                    EventKind::ToolFinished {
                        tool: req.tool.clone(),
                        ok: true,
                        idempotency_key: key,
                    },
                )?;
                Ok(ExecOutcome::Done {
                    text: o.text,
                    details: o.details,
                    from_cache: false,
                })
            }
            Err(e) => {
                self.store.append_event(
                    audit_task_id,
                    EventKind::ToolFinished {
                        tool: req.tool.clone(),
                        ok: false,
                        idempotency_key: key,
                    },
                )?;
                Err(e)
            }
        }
    }

    /// 审批被批准后继续执行（跳过策略闸门，但仍走幂等 + 审计）。
    ///
    /// 人工批准本身就是「确认」：这里**不**再套 G-3 的未知结果守卫。
    pub async fn execute_approved(
        &self,
        task: &Task,
        req: ExecRequest,
        approval_id: &str,
    ) -> Result<ExecOutcome> {
        let runner = self
            .registry
            .get(&req.tool)
            .ok_or_else(|| Error::tool(&req.tool, "工具未注册"))?
            .clone();
        self.execute_approved_with(task, req, approval_id, runner)
            .await
    }

    /// 同 [`Self::execute_approved`]，runner 由调用方给定（任务级工具获批后
    /// 不能因为「不在注册表」而卡死——待执行请求里有工具名，但 runner 得靠
    /// 该任务的工具集重建）。
    pub async fn execute_approved_with(
        &self,
        task: &Task,
        req: ExecRequest,
        approval_id: &str,
        runner: Arc<dyn ToolRunner>,
    ) -> Result<ExecOutcome> {
        if runner.name() != req.tool {
            return Err(Error::tool(
                &req.tool,
                format!("runner 名不符（{}）", runner.name()),
            ));
        }
        let action = self.action_of(&req);
        // 校验：审批必须存在、已批准、且参数哈希一致（NFR-SEC-2）。
        let ap = self
            .approvals
            .get(approval_id)?
            .ok_or_else(|| Error::approval("审批请求不存在"))?;
        if ap.status != crate::approval::ApprovalStatus::Approved {
            return Err(Error::approval(format!(
                "审批 {} 未批准（当前 {}）",
                approval_id,
                ap.status.as_str()
            )));
        }
        if ap.params_hash != action.parameters_hash() {
            return Err(Error::approval("参数已变化：审批失效，必须重新请求"));
        }
        // G-2：执行侧复核有效期——「先批准、后延迟执行」跨过 `expires_at`
        // 就不再执行（过期即失效，不只在决定那一刻生效）。审批行同步置
        // `expired`，审计留一条 Note 说明未执行的原因。
        let now = now_ms();
        if ap.is_expired(now) {
            let mut expired = ap.clone();
            expired.status = crate::approval::ApprovalStatus::Expired;
            expired.decided_at = Some(now);
            expired.reason = Some("批准后未在有效期内执行".into());
            self.store.decide_approval(&expired)?;
            self.store.append_event(
                &task.id,
                EventKind::Note {
                    text: format!(
                        "审批 {} 已过期（批准后未在有效期内执行），未执行 {}",
                        approval_id, req.tool
                    ),
                },
            )?;
            return Err(Error::approval(format!(
                "审批 {approval_id} 已过期：批准后未在有效期内执行，必须重新请求"
            )));
        }

        // 批准的参数在 `execute` 入口已校验过（哈希绑定保证是同一份），这里再过
        // 一遍是纵深防御：`execute_approved` 也是对外入口，不依赖调用方守纪律。
        validate_params(&req.tool, &runner.schema(), &req.params)?;
        let mut run = self.store.begin_run(&task.id)?;
        if run.state == crate::runtime::run::RunState::WaitingUser {
            if self.store.has_uncertain_steps(&run.id)? {
                return Err(Error::store("Run 有结果不明的步骤，审批不能代替对账"));
            }
            self.store
                .set_run_state(&run.id, crate::runtime::run::RunState::Running, None)?;
            run.state = crate::runtime::run::RunState::Running;
        }
        if run.state != crate::runtime::run::RunState::Running {
            return Err(Error::store("Run 未处于可执行状态"));
        }
        let params_hash = action.parameters_hash();
        let action_type = action_type_for(&req.tool);
        let step = self.store.prepare_run_step(
            &run.id,
            approval_id,
            &req.tool,
            action_type,
            &params_hash,
        )?;
        self.run_audited(
            &task.id,
            &run.id,
            &step.id,
            &req,
            &step.idempotency_key,
            &params_hash,
            action_type,
            runner,
            Vec::new(),
        )
        .await
    }

    /// `execute` 与 `execute_approved` 的共享骨架：幂等查重 → 事件批量落库 →
    /// 执行 → 幂等记账 → ToolFinished → 结果映射。
    ///
    /// `pre_events`（如策略判定）与 ToolStarted 同事务写入。
    /// 错误结果一律返回 `Err`（与 `execute` 语义一致；过去 `execute_approved`
    /// 把错误结果当成功返回、任务被误标 Succeeded，这里统一修正）。
    #[allow(clippy::too_many_arguments)]
    async fn run_audited(
        &self,
        task_id: &str,
        run_id: &str,
        step_id: &str,
        req: &ExecRequest,
        key: &str,
        params_hash: &str,
        action_type: crate::runtime::run::ActionType,
        runner: Arc<dyn ToolRunner>,
        pre_events: Vec<EventKind>,
    ) -> Result<ExecOutcome> {
        let cached = self.store.idempotent_lookup(key)?;
        let step = self.store.get_run_step(step_id)?;
        if let Some(step) = step.as_ref() {
            // 已确认完成的步骤绝不再派发：有幂等结果就复用，只有人工
            // `confirmed_applied` 留痕时回一条固定说明，不伪造工具输出。
            if step.state == StepState::Completed {
                if !pre_events.is_empty() {
                    self.store.append_events(task_id, pre_events)?;
                }
                let text = cached.unwrap_or_else(|| {
                    "该步骤已确认完成，未重放副作用；如需结果请人工核对".to_string()
                });
                self.store.append_event(
                    task_id,
                    EventKind::ToolFinished {
                        tool: req.tool.clone(),
                        ok: true,
                        idempotency_key: key.to_string(),
                    },
                )?;
                return Ok(ExecOutcome::Done {
                    text,
                    details: Value::Null,
                    from_cache: true,
                });
            }
            if matches!(step.state, StepState::Dispatched | StepState::Uncertain)
                && cached.is_none()
            {
                return Err(Error::store("步骤已派发或结果待对账，不能重放"));
            }
        }
        if let Some(cached) = cached {
            tracing::info!(target: "pally::tools", tool = %req.tool, "幂等命中，跳过重复副作用");
            // A cached success is explicit completion evidence after a crash.
            self.store.complete_run_step(step_id)?;
            if !pre_events.is_empty() {
                self.store.append_events(task_id, pre_events)?;
            }
            self.store.append_event(
                task_id,
                EventKind::ToolFinished {
                    tool: req.tool.clone(),
                    ok: true,
                    idempotency_key: key.to_string(),
                },
            )?;
            return Ok(ExecOutcome::Done {
                text: cached,
                details: Value::Null,
                from_cache: true,
            });
        }

        let mut batch = pre_events;
        batch.push(EventKind::ToolStarted {
            tool: req.tool.clone(),
            idempotency_key: key.to_string(),
            params_hash: params_hash.to_string(),
        });
        self.store.append_events(task_id, batch)?;
        self.store.mark_step_dispatched(step_id)?;

        // 取消信号：运行中的任务取消时同步中止在跑的工具。
        let signal = self
            .signals
            .lock()
            .ok()
            .and_then(|m| m.get(task_id).cloned())
            .unwrap_or_default();

        let observer: Arc<dyn Fn(String) + Send + Sync> = Arc::new(|_line: String| {});
        tracing::debug!(target: "pally::tools", run_id, step_id, "dispatching durable run step");
        let outcome = match runner.run(key, req.params.clone(), signal, observer).await {
            Ok(o) => o,
            Err(e) => {
                // Do not persist the raw error in a user-facing event. A dispatched
                // non-idempotent write is uncertain, never an implicit retry prompt.
                self.store.append_event(
                    task_id,
                    EventKind::ToolFinished {
                        tool: req.tool.clone(),
                        ok: false,
                        idempotency_key: key.to_string(),
                    },
                )?;
                if action_type.may_auto_retry() {
                    self.store.fail_run_step(step_id)?;
                } else {
                    self.store.mark_step_uncertain(step_id)?;
                }
                return Err(e);
            }
        };

        // 正文默认不进日志；`log_body` 显式开启才落 debug（NFR-PRIV-1）。
        if self.log_body {
            tracing::debug!(target: "pally::tools", tool = %req.tool, text = %outcome.text, "工具输出全文（log_body 开启）");
        }

        if outcome.is_error {
            self.store.append_event(
                task_id,
                EventKind::ToolFinished {
                    tool: req.tool.clone(),
                    ok: false,
                    idempotency_key: key.to_string(),
                },
            )?;
            if action_type.may_auto_retry() {
                self.store.fail_run_step(step_id)?;
            } else {
                self.store.mark_step_uncertain(step_id)?;
            }
            return Err(Error::tool(&req.tool, &outcome.text));
        }

        self.store
            .idempotent_record(key, &req.tool, &outcome.text)?;
        self.store.complete_run_step(step_id)?;
        self.store.append_event(
            task_id,
            EventKind::ToolFinished {
                tool: req.tool.clone(),
                ok: true,
                idempotency_key: key.to_string(),
            },
        )?;
        Ok(ExecOutcome::Done {
            text: outcome.text,
            details: outcome.details,
            from_cache: false,
        })
    }
}

/// 参数形状校验（G4）：参数不合工具 schema 就不交给 runner。
///
/// Agent Loop 路径由 `rpi-agent` 在调用前按工具 schema 校验，但 `pally tool`
/// 直调与 `execute_approved` 不经过它——这两条都是对外入口，Executor 自己补一道。
/// 只校验形状，不改写参数（哈希绑定不受影响）。
///
/// schema 本身编译不过（工具给的不是合法 JSON Schema）按「无法校验」放行并告警：
/// MCP 外挂的 schema 质量不受本仓库控制，不能因为它写坏了就把整个工具关死。
pub fn validate_params(tool: &str, schema: &Value, params: &Value) -> Result<()> {
    let compiled = match jsonschema::JSONSchema::compile(schema) {
        Ok(c) => c,
        Err(e) => {
            tracing::warn!(
                target: "pally::tools",
                tool,
                error = %e,
                "工具 schema 无法编译，跳过参数校验"
            );
            return Ok(());
        }
    };
    let Err(errors) = compiled.validate(params) else {
        return Ok(());
    };
    // 只带前 5 条：错误信息进终端与审计，不该被几十条枚举淹没。
    let reasons: Vec<String> = errors
        .take(5)
        .map(|e| {
            let path = e.instance_path.to_string();
            if path.is_empty() {
                e.to_string()
            } else {
                format!("{path}：{e}")
            }
        })
        .collect();
    Err(Error::tool(
        tool,
        format!("参数不符合工具 schema：{}", reasons.join("；")),
    ))
}

/// 「结果未知」标记键（G-3）。
///
/// 存在 `idempotency` 表里，但**不含 `step_seq`**：幂等键按步骤区分（G-5），
/// 而这里要识别的是「同一任务里同一工具同一参数**跨步骤**的重放」。
/// 前缀 `unknown:` 与真实幂等键（`{task_id}:{step}:{hash}`，task_id 是 UUID）
/// 不可能冲突；随 `prune_idempotency_before` 一起按保留期清理。
pub fn unknown_key(task_id: &str, tool: &str, params_hash: &str) -> String {
    format!("unknown:{task_id}:{tool}:{params_hash}")
}

fn action_type_for(tool: &str) -> crate::runtime::run::ActionType {
    use crate::runtime::run::ActionType;
    match tool {
        "read" | "ls" | "grep" | "find" | "echo" | "mail_list" | "mail_read" | "mood_check"
        | "heart_rate_check" | "sleep_check" | "spend_summary" | "memory_search"
        | "photos_recent" | "music_now_playing" | "notes_list" | "reminders_list"
        | "calendar_today" | "location_current" | "webfetch" => ActionType::ReadOnly,
        // memory_save installs a guarded local compensation before returning success.
        "memory_save" => ActionType::ReversibleWrite,
        "mail_send" | "calendar_add" | "reminder_add" => ActionType::ExternalWrite,
        // Unknown/MCP tools and other mutations are never assumed idempotent.
        _ => ActionType::Irreversible,
    }
}

/// 工具名 → 策略动作名（与 `policy::BASE_RULES` 的前缀对齐）。
pub fn tool_action(tool: &str) -> String {
    match tool {
        "read" => "fs.read",
        "ls" => "fs.list",
        "grep" => "fs.grep",
        "find" => "fs.find",
        "write" => "fs.write",
        "edit" => "fs.edit",
        "bash" => "shell.exec",
        // Apple 本机连接器读（邮件 / 照片 / 音乐 / 备忘录 / 提醒 / 日历）：与
        // mail/calendar/reminders 同族，统一按「连接器读」判级（R1，在自动
        // 放行白名单内）。此前 mail_list / mail_read 漏映射，落 `other` 用裸
        // 工具名判级，BASE_RULES 不认识 → 兜底 R1 且不在白名单 → 每次读信都
        // 弹审批（2026-11-12 Nova 批准风暴实证）。
        "mail_list" | "mail_read" | "photos_recent" | "music_now_playing" | "notes_list"
        | "reminders_list" | "calendar_today" => "connector.read",
        // 邮件发信：对外通信，R2 逐次确认（BASE_RULES `mail.send` 槽位）。
        "mail_send" => "mail.send",
        "mood_check" | "heart_rate_check" | "sleep_check" => "connector.read",
        // 当前定位（ADR-0043）：`location.read` → R1（在自动放行白名单内，
        // 同 `connector.read` 口径）。
        "location_current" => "location.read",
        // Apple 本机连接器写（新建提醒 / 日程）：R2 逐次确认。BASE_RULES 的
        // `connector.write` / `calendar.write` 槽位首次有工具使用。
        "reminder_add" => "connector.write",
        "calendar_add" => "calendar.write",
        "spend_log" => "spend.log",
        "spend_summary" => "spend.read",
        // 长期记忆（P1.23）：本库读写，R1 自动放行留审计。
        "memory_save" | "memory_delete" => "memory.write",
        "memory_search" => "memory.read",
        // Soul 自我追加（P1.26）：本库人格底稿，R1 自动放行留审计。
        "soul_note" => "soul.write",
        // 项目共享上下文（P1.29）：本库项目文档，R1 自动放行留审计。
        "project_note" => "project.write",
        // Chat Agent 的后台任务控制（双 Agent，ADR-0033/0045）：steer 注入 /
        // 取消，全本机控制面。必须有映射：漏了会落 `other` 裸名兜底 R1 且不在
        // 自动放行白名单，每次控制都停审批（2026-11-12 mail_list 漏映射风暴同款）。
        "agent_steer" => "task.steer",
        "agent_cancel" => "task.cancel",
        // Craft（ADR-0037）：编译工作区里的 craft 应用，只写 work_dir 内的产物，R1。
        "craft_build" => "craft.build",
        "health_import" => "health.write",
        // rpi 生态插件（cdylib 动态加载）：本地会话状态类；外部网络与子 agent 单独抬级。
        "todo" | "goal" | "plan_mode_start" | "plan_mode_complete" | "ask_user" => "agent.state",
        "webfetch" => "web.fetch",
        "delegate_task" => "agent.delegate",
        // 外部 MCP 工具统一按一类判风险（宿主不知道它到底能干什么）。
        other if other.starts_with("mcp__") => "mcp.call",
        other => other,
    }
    .to_string()
}

/// 路径必须在 `work_dir` 内（防穿越）。
pub fn ensure_inside(root: &std::path::Path, target: &std::path::Path) -> Result<()> {
    let root = root.canonicalize().unwrap_or_else(|_| root.to_path_buf());
    let target = target
        .canonicalize()
        .unwrap_or_else(|_| target.to_path_buf());
    if target.starts_with(&root) {
        Ok(())
    } else {
        Err(Error::PolicyDenied {
            reason: format!(
                "路径越界：{} 不在允许的工作目录 {} 内",
                target.display(),
                root.display()
            ),
        })
    }
}

/// 一个「回声」工具：离线 / 冒烟用，不做任何副作用。
pub struct EchoTool;

#[async_trait]
impl ToolRunner for EchoTool {
    fn name(&self) -> &str {
        "echo"
    }
    fn description(&self) -> &str {
        "原样回显输入（离线冒烟用，无副作用）"
    }
    fn schema(&self) -> Value {
        serde_json::json!({
            "type": "object",
            "properties": { "text": { "type": "string" } },
            "required": ["text"]
        })
    }
    async fn run(
        &self,
        _call_id: &str,
        params: Value,
        _signal: CancellationToken,
        _on_update: Arc<dyn Fn(String) + Send + Sync>,
    ) -> Result<ToolOutcome> {
        let text = params
            .get("text")
            .and_then(|v| v.as_str())
            .unwrap_or_default()
            .to_string();
        Ok(ToolOutcome {
            details: serde_json::json!({ "preview": text }),
            text,
            is_error: false,
            terminate: false,
        })
    }
}

/// 从工具参数中提取代表资源（路径 / 接收方 / 目标 / 命令）的字符串。
pub fn extract_resource(tool: &str, params: &Value) -> String {
    match tool {
        "read" | "write" | "edit" | "ls" | "grep" | "find" => params
            .get("path")
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .to_string(),
        "bash" => params
            .get("command")
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .to_string(),
        "mail_send" => params
            .get("to")
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .to_string(),
        "reminder_add" | "calendar_add" => params
            .get("title")
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .to_string(),
        _ => params
            .get("resource")
            .or_else(|| params.get("path"))
            .or_else(|| params.get("url"))
            .or_else(|| params.get("uri"))
            .or_else(|| params.get("to"))
            .or_else(|| params.get("command"))
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .to_string(),
    }
}

/// 把底层 `ToolRunner` 包装为强制走 `Executor` 管线的守卫 Runner。
///
/// 铁律（ARCHITECTURE §3.2 / ADR-0006）：
/// Agent Loop 不得直连原始工具，必须穿透策略前置、审批闸门、幂等查重与审计。
pub struct GuardedRunner {
    pub inner: Arc<dyn ToolRunner>,
    pub executor: Arc<Executor>,
    pub task_id: String,
}

#[async_trait]
impl ToolRunner for GuardedRunner {
    fn name(&self) -> &str {
        self.inner.name()
    }

    fn description(&self) -> &str {
        self.inner.description()
    }

    fn schema(&self) -> Value {
        self.inner.schema()
    }

    async fn run(
        &self,
        call_id: &str,
        params: Value,
        _signal: CancellationToken,
        _on_update: Arc<dyn Fn(String) + Send + Sync>,
    ) -> Result<ToolOutcome> {
        let task = self
            .executor
            .store
            .get_task(&self.task_id)?
            .ok_or_else(|| Error::store(format!("任务不存在：{}", self.task_id)))?;

        // 若前序工具已将任务推入审批闸门，后序工具不再并发产生副作用
        if task.state == crate::runtime::task::TaskState::WaitingApproval {
            return Ok(ToolOutcome {
                text: "前序操作已停在审批闸门，任务已暂停等待用户批准。".to_string(),
                details: Value::Null,
                is_error: false,
                terminate: true,
            });
        }

        let resource = extract_resource(self.inner.name(), &params);
        let req = ExecRequest {
            tool: self.inner.name().to_string(),
            params,
            resource,
            action: None,
        };

        // 登记调用活跃表：插件宿主（ask_user 弹卡 / delegate_task 子任务）
        // 到达时按 toolCallId 反查归属任务；出口注销（含提前返回路径）。
        self.executor.register_call(call_id, &self.task_id);
        let outcome = self
            .executor
            .execute_with_logical_id(&task, req, Arc::clone(&self.inner), call_id)
            .await;
        self.executor.unregister_call(call_id);

        match outcome? {
            ExecOutcome::Done { text, details, .. } => Ok(ToolOutcome {
                text,
                details,
                is_error: false,
                terminate: false,
            }),
            ExecOutcome::Denied { reason } => Ok(ToolOutcome {
                text: format!("策略拒绝执行：{reason}"),
                details: serde_json::json!({ "denied": true, "reason": reason }),
                is_error: true,
                terminate: false,
            }),
            ExecOutcome::WaitingApproval { approval_id, risk } => {
                let _ = self.executor.store.transition(
                    &self.task_id,
                    crate::runtime::task::TaskState::WaitingApproval,
                );
                Ok(ToolOutcome {
                    text: format!(
                        "操作触发审批闸门（{}）。审批 ID：{}。任务已暂停，等待用户批准后方可执行。",
                        risk.as_str(),
                        approval_id
                    ),
                    details: serde_json::json!({
                        "approval_id": approval_id,
                        "risk": risk.as_str()
                    }),
                    is_error: false,
                    terminate: true,
                })
            }
        }
    }
}

/// Chat 级工具的守门包装（单前台 Agent，ADR-0040）：与 [`GuardedRunner`] 同型的
/// ToolRunner 适配，但不要求真实任务行——策略前置 + 幂等 + 审计走
/// [`Executor::execute_chat_tool`]，审计落在 `chat:<bot>` 伪 id 下。
pub struct ChatToolRunner {
    pub inner: Arc<dyn ToolRunner>,
    pub executor: Arc<Executor>,
    /// 审计挂点：`chat:<bot>` 伪 id（先例：用量记账）。
    pub audit_task_id: String,
}

#[async_trait]
impl ToolRunner for ChatToolRunner {
    fn name(&self) -> &str {
        self.inner.name()
    }

    fn description(&self) -> &str {
        self.inner.description()
    }

    fn schema(&self) -> Value {
        self.inner.schema()
    }

    async fn run(
        &self,
        call_id: &str,
        params: Value,
        _signal: CancellationToken,
        _on_update: Arc<dyn Fn(String) + Send + Sync>,
    ) -> Result<ToolOutcome> {
        let resource = extract_resource(self.inner.name(), &params);
        let req = ExecRequest {
            tool: self.inner.name().to_string(),
            params,
            resource,
            action: None,
        };
        match self
            .executor
            .execute_chat_tool(&self.audit_task_id, req, Arc::clone(&self.inner), call_id)
            .await?
        {
            ExecOutcome::Done { text, details, .. } => Ok(ToolOutcome {
                text,
                details,
                is_error: false,
                terminate: false,
            }),
            ExecOutcome::Denied { reason } => Ok(ToolOutcome {
                text: format!("策略拒绝执行：{reason}"),
                details: serde_json::json!({ "denied": true, "reason": reason }),
                is_error: true,
                terminate: false,
            }),
            ExecOutcome::WaitingApproval { .. } => Ok(ToolOutcome {
                // 不可达：execute_chat_tool 不产生审批分叉。兜底一句防静默。
                text: "chat 级动作不接受审批闸门，已拒绝。".to_string(),
                details: Value::Null,
                is_error: true,
                terminate: false,
            }),
        }
    }
}

/// 连接器授权闸门：用户没在 UI 里连上 Apple Mail 时，Agent 也拿不到邮件工具。
/// 读取授权是实时的（用户可随时断开），所以包在 Runner 上而不是注册时决定。
pub struct ConnectorGate {
    pub inner: Arc<dyn ToolRunner>,
    pub connectors: Arc<crate::connectors::Connectors>,
    pub connector: &'static str,
}

#[async_trait]
impl ToolRunner for ConnectorGate {
    fn name(&self) -> &str {
        self.inner.name()
    }

    fn description(&self) -> &str {
        self.inner.description()
    }

    fn schema(&self) -> Value {
        self.inner.schema()
    }

    async fn run(
        &self,
        call_id: &str,
        params: Value,
        signal: CancellationToken,
        on_update: Arc<dyn Fn(String) + Send + Sync>,
    ) -> Result<ToolOutcome> {
        let connected = if self.connector == "mail" {
            self.connectors.mail_source().is_some()
        } else {
            self.connectors.enabled(self.connector)
        };
        if !connected {
            return Err(Error::tool(
                self.inner.name(),
                format!(
                    "{} 未连接：先在桌面「设置 → 连接器」里完成真实授权",
                    crate::connectors::label(self.connector)
                ),
            ));
        }
        self.inner.run(call_id, params, signal, on_update).await
    }
}

#[cfg(test)]
mod audit_tests {
    use super::*;
    use crate::policy::{Action, Engine, Grant};
    use crate::runtime::task::Task;

    struct OkRunner;

    #[async_trait]
    impl crate::engine::ToolRunner for OkRunner {
        fn name(&self) -> &str {
            "read"
        }
        fn description(&self) -> &str {
            "测试工具"
        }
        fn schema(&self) -> Value {
            serde_json::json!({"type":"object"})
        }
        async fn run(
            &self,
            _call_id: &str,
            _params: Value,
            _signal: CancellationToken,
            _on_update: Arc<dyn Fn(String) + Send + Sync>,
        ) -> Result<ToolOutcome> {
            Ok(ToolOutcome {
                text: "ok".into(),
                details: Value::Null,
                is_error: false,
                terminate: false,
            })
        }
    }

    /// G-7b：审计事件要能定位到「哪条授权放行」，而不是只有一句 reason。
    #[tokio::test]
    async fn policy_event_carries_the_authorizing_grant_id() {
        let store = Store::in_memory().expect("store");
        let mut registry = Registry::new();
        registry.register(Arc::new(OkRunner), false);

        let g = Grant {
            subject: "local-user".into(),
            action: "fs.read".into(),
            resource: "a.txt".into(),
            scope: "a.txt".into(),
            recipient: None,
            expires_at: i64::MAX / 2,
            mode: "always".into(),
            revocable: true,
            policy_version: 1,
        };
        let expected = g.id();
        // 命中授权即放行（`evaluate` 在 grant 匹配时 allowed=true）。
        let engine = Engine::new(vec![g]);

        let executor = Executor::new(
            Arc::new(registry),
            engine,
            crate::approval::Service::new(store.clone()),
            store.clone(),
            Arc::new(std::sync::Mutex::new(std::collections::HashMap::new())),
            false,
        );

        let task = Task::new("t", "p");
        store.insert_task(&task).expect("insert");
        let req = ExecRequest {
            tool: "read".into(),
            params: serde_json::json!({"path": "a.txt"}),
            resource: "a.txt".into(),
            action: None,
        };
        let _ = executor.execute(&task, req).await.expect("execute");

        let evs = store.events(&task.id, None, None).expect("events");
        let payload = evs
            .iter()
            .find(|e| e.kind.kind_name() == "policy_evaluated")
            .map(|e| serde_json::to_value(&e.kind).expect("json"))
            .expect("应有 policy_evaluated");
        assert_eq!(
            payload["grant_id"].as_str(),
            Some(expected.as_str()),
            "审计应记录授权 id：{payload}"
        );
        assert_eq!(payload["policy_version"], 1);
        // `Action` 只用于编译期确认（hash 未参与断言）。
        let _ = Action::new("fs.read", "a.txt", serde_json::json!({}));
    }
}

#[cfg(test)]
mod idempotency_tests {
    use super::*;
    use crate::policy::{Action, Engine};
    use crate::runtime::task::Task;

    /// ID-1（TESTS §5.3）：相同幂等键重试返回上次结果，**不重复执行**。
    struct CountingRunner {
        calls: Arc<std::sync::atomic::AtomicUsize>,
    }

    #[async_trait]
    impl crate::engine::ToolRunner for CountingRunner {
        fn name(&self) -> &str {
            "read"
        }
        fn description(&self) -> &str {
            "测试用计数器工具"
        }
        fn schema(&self) -> Value {
            serde_json::json!({"type":"object"})
        }
        async fn run(
            &self,
            _call_id: &str,
            _params: Value,
            _signal: CancellationToken,
            _on_update: Arc<dyn Fn(String) + Send + Sync>,
        ) -> Result<ToolOutcome> {
            self.calls.fetch_add(1, std::sync::atomic::Ordering::SeqCst);
            Ok(ToolOutcome {
                text: "fresh-run".into(),
                details: Value::Null,
                is_error: false,
                terminate: false,
            })
        }
    }

    #[tokio::test]
    async fn same_step_key_returns_cached_without_executing() {
        let store = Store::in_memory().expect("store");
        let calls = Arc::new(std::sync::atomic::AtomicUsize::new(0));
        let mut registry = Registry::new();
        registry.register(
            Arc::new(CountingRunner {
                calls: Arc::clone(&calls),
            }),
            true,
        );
        let approvals = crate::approval::Service::new(store.clone());
        let executor = Executor::new(
            Arc::new(registry),
            Engine::permissive_local(),
            approvals,
            store.clone(),
            Arc::new(std::sync::Mutex::new(std::collections::HashMap::new())),
            false,
        );

        let task = Task::new("t", "p");
        store.insert_task(&task).expect("insert");
        let req = ExecRequest {
            tool: "read".into(),
            params: serde_json::json!({"path":"a.txt"}),
            resource: "a.txt".into(),
            action: None,
        };
        // 幂等键 = run:<run_id>:step:<sha(logical_step_id)>（run 复用活跃 Run，
        // 键由逻辑步骤 ID 派生）：同一 Run 内同一逻辑步骤重试必须命中缓存。
        let runner: Arc<dyn ToolRunner> = Arc::new(CountingRunner {
            calls: Arc::clone(&calls),
        });
        let logical = "retry-of-the-same-provider-call";
        let first = executor
            .execute_with_logical_id(&task, req.clone(), Arc::clone(&runner), logical)
            .await
            .expect("first execute");
        match first {
            ExecOutcome::Done {
                text, from_cache, ..
            } => {
                assert_eq!(text, "fresh-run", "首次执行产出新结果");
                assert!(!from_cache, "首次不是缓存命中");
            }
            other => panic!("期望 Done，得到 {other:?}"),
        }

        let out = executor
            .execute_with_logical_id(&task, req, runner, logical)
            .await
            .expect("retried execute");
        match out {
            ExecOutcome::Done {
                text, from_cache, ..
            } => {
                assert_eq!(text, "fresh-run", "命中缓存返回上次结果");
                assert!(from_cache, "标记为缓存命中");
            }
            other => panic!("期望 Done，得到 {other:?}"),
        }
        assert_eq!(
            calls.load(std::sync::atomic::Ordering::SeqCst),
            1,
            "命中幂等键时不得再次执行工具"
        );
    }

    /// 参数不同 → 键不同 → 正常执行（不被过度去重）。
    #[tokio::test]
    async fn different_params_execute_fresh() {
        let store = Store::in_memory().expect("store");
        let calls = Arc::new(std::sync::atomic::AtomicUsize::new(0));
        let mut registry = Registry::new();
        registry.register(
            Arc::new(CountingRunner {
                calls: Arc::clone(&calls),
            }),
            true,
        );
        let executor = Executor::new(
            Arc::new(registry),
            Engine::permissive_local(),
            crate::approval::Service::new(store.clone()),
            store.clone(),
            Arc::new(std::sync::Mutex::new(std::collections::HashMap::new())),
            false,
        );
        let task = Task::new("t2", "p");
        store.insert_task(&task).expect("insert");
        for path in ["a.txt", "b.txt"] {
            let req = ExecRequest {
                tool: "read".into(),
                params: serde_json::json!({ "path": path }),
                resource: path.into(),
                action: None,
            };
            let out = executor.execute(&task, req).await.expect("execute");
            assert!(matches!(
                out,
                ExecOutcome::Done {
                    from_cache: false,
                    ..
                }
            ));
        }
        assert_eq!(calls.load(std::sync::atomic::Ordering::SeqCst), 2);
        let _ = Action::new("fs.read", "a.txt", serde_json::json!({})); // 保持 import 使用
    }
}
