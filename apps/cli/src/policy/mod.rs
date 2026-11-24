//! Policy Engine —— 风险分级 R0–R3 与授权判定。
//!
//! **硬约束（PRD §5.2 / ADR-0005）**：
//! - 风险等级由本模块按「敏感性 / 对象 / 可逆性」**确定性**判定，**不由模型决定**。
//! - 判定过程必须可解释、可审计：判定返回 `reason`；**每次工具调用**的判定由
//!   `tools::Executor` 写进事件表（`policy_evaluated`）。纯预览（`/v1/policy/evaluate`）
//!   只回结果、不落事件——它不是一次动作。
//! - 本模块不做审批（那是 `approval/`），只回答「这条动作属于哪一级、缺不缺授权」。

use serde::{Deserialize, Serialize};
use std::collections::HashSet;
use std::sync::atomic::{AtomicU8, Ordering};
use std::sync::Arc;

/// 风险等级。
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Serialize, Deserialize)]
pub enum Risk {
    /// 只读低风险：已有权限内自动执行。
    R0,
    /// 可逆本地操作：按配置自动执行，留审计。
    R1,
    /// 对外披露 / 通信：默认逐次确认，只有窄范围规则可自动。
    R2,
    /// 高影响副作用：逐次强确认，部分要求二次认证。
    R3,
}

impl Risk {
    pub fn as_str(&self) -> &'static str {
        match self {
            Risk::R0 => "R0",
            Risk::R1 => "R1",
            Risk::R2 => "R2",
            Risk::R3 => "R3",
        }
    }

    pub fn parse(s: &str) -> Self {
        match s {
            "R3" => Risk::R3,
            "R2" => Risk::R2,
            "R1" => Risk::R1,
            _ => Risk::R0,
        }
    }

    /// 是否需要人工审批（R2/R3）。
    pub fn needs_approval(&self) -> bool {
        matches!(self, Risk::R2 | Risk::R3)
    }

    /// 是否要求二次认证（R3 的一部分）。
    pub fn requires_second_factor(&self) -> bool {
        matches!(self, Risk::R3)
    }
}

/// 一条工具的动作声明：由工具自己声明「我干什么」，但**分级由引擎决定**。
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Action {
    /// 动作类别，如 `fs.read`、`fs.write`、`shell.exec`、`net.share`、`key.rotate`。
    pub action: String,
    /// 资源标识（路径、URL、接收方、日历 id…）。
    pub resource: String,
    /// 规范化参数（参与哈希，因此调用方必须在调用前稳定化）。
    pub parameters: serde_json::Value,
}

impl Action {
    pub fn new(
        action: impl Into<String>,
        resource: impl Into<String>,
        parameters: serde_json::Value,
    ) -> Self {
        Self {
            action: action.into(),
            resource: resource.into(),
            parameters,
        }
    }

    /// 参数规范化哈希：审批与幂等共用（NFR-SEC-2）。
    ///
    /// 规范化 = 对象键递归排序 + 紧凑序列化，保证「同一语义 → 同一哈希」。
    pub fn parameters_hash(&self) -> String {
        use sha2::{Digest, Sha256};
        let normalized = canonical_json(&self.parameters);
        let mut h = Sha256::new();
        h.update(self.action.as_bytes());
        h.update([0u8]);
        h.update(self.resource.as_bytes());
        h.update([0u8]);
        h.update(normalized.as_bytes());
        hex::encode(h.finalize())
    }

    /// 审批绑定键：`action + resource + params_hash`（ARCHITECTURE §3.2）。
    pub fn binding(&self) -> String {
        format!(
            "{}|{}|{}",
            self.action,
            self.resource,
            self.parameters_hash()
        )
    }
}

/// 递归排序对象键后的紧凑 JSON。
pub fn canonical_json(v: &serde_json::Value) -> String {
    fn sort(v: &serde_json::Value) -> serde_json::Value {
        match v {
            serde_json::Value::Object(map) => {
                let mut keys: Vec<&String> = map.keys().collect();
                keys.sort();
                let mut out = serde_json::Map::new();
                for k in keys {
                    out.insert(k.clone(), sort(&map[k]));
                }
                serde_json::Value::Object(out)
            }
            serde_json::Value::Array(arr) => {
                serde_json::Value::Array(arr.iter().map(sort).collect())
            }
            other => other.clone(),
        }
    }
    serde_json::to_string(&sort(v)).unwrap_or_else(|_| "null".to_string())
}

/// 一条授权（`Grant`）。字段与 PRD §5.1 对齐。
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Grant {
    pub subject: String,
    pub action: String,
    /// 资源范围（前缀匹配或精确匹配，见 `matches`）。
    pub resource: String,
    pub scope: String,
    pub recipient: Option<String>,
    pub expires_at: i64,
    /// `once` / `always` / `rule`
    pub mode: String,
    pub revocable: bool,
    pub policy_version: u32,
}

impl Grant {
    pub fn is_expired(&self, now: i64) -> bool {
        self.expires_at > 0 && now >= self.expires_at
    }

    /// 授权标识（审计用，短、稳定、不含密钥/路径明文之外的额外信息）。
    ///
    /// 由「主体 + 动作 + 资源 + scope + recipient + mode」派生，**不含
    /// `expires_at`**——续期不应改变授权的身份，否则审计里同一条授权会分裂成多个 id。
    pub fn id(&self) -> String {
        use sha2::{Digest, Sha256};
        let mut h = Sha256::new();
        for part in [
            self.subject.as_str(),
            self.action.as_str(),
            self.resource.as_str(),
            self.scope.as_str(),
            self.recipient.as_deref().unwrap_or(""),
            self.mode.as_str(),
        ] {
            h.update(part.as_bytes());
            h.update([0u8]);
        }
        hex::encode(&h.finalize()[..8])
    }

    pub fn matches(&self, action: &Action) -> bool {
        if self.action != action.action && self.action != "*" {
            return false;
        }
        let r = &action.resource;
        self.resource == "*" || self.resource == *r || r.starts_with(&format!("{}:", self.resource))
    }
}

/// 词法归一：消解 `.` / `..`，不访问文件系统（判定必须确定性、可测）。
fn lexical_normalize(path: &std::path::Path) -> std::path::PathBuf {
    use std::path::Component;
    let mut out = std::path::PathBuf::new();
    for c in path.components() {
        match c {
            Component::CurDir => {}
            Component::ParentDir => {
                out.pop();
            }
            other => out.push(other.as_os_str()),
        }
    }
    out
}

/// 判定结果。
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Decision {
    pub risk: Risk,
    /// 是否允许直接执行（无需审批）。
    pub allowed: bool,
    /// 是否需要人工审批。
    pub needs_approval: bool,
    /// 是否要求二次认证。
    pub requires_second_factor: bool,
    /// 可解释原因（落审计）。
    pub reason: String,
    /// 命中的授权（若有）。
    pub grant: Option<Grant>,
    /// 产出该判定的策略版本（落审计，便于回放时对上「当时是哪一版策略」）。
    pub policy_version: u32,
}

/// 分类规则：`action 前缀 → 基础风险`。可被配置覆盖，但**判定顺序固定**。
const BASE_RULES: &[(&str, Risk)] = &[
    ("fs.read", Risk::R0),
    ("fs.list", Risk::R0),
    ("fs.grep", Risk::R0),
    ("fs.find", Risk::R0),
    ("audit.", Risk::R0),
    ("echo", Risk::R0), // 原样回显（离线冒烟用，无副作用）；漏判会落 R1 兜底每调必确认
    ("meme.read", Risk::R0), // 本机只读梗库：查词不联网、无副作用
    ("skill.read", Risk::R0), // 按需读取可用技能正文：本机只读、无副作用
    // 可逆本地写：沿用逐次确认语义（write/edit 同
    // bash 一档）；审批卡确认、落审计，allow_all 模式下自动。
    ("fs.write", Risk::R2),
    ("fs.edit", Risk::R2),
    ("shell.exec", Risk::R2), // 任意命令：不是「可逆本地操作」，默认要确认
    ("connector.read", Risk::R1),
    ("location.read", Risk::R1), // 当前位置（ADR-0043）：坐标由宿主原生取位回传，本机只读事实
    ("spend.log", Risk::R1),     // 消费账本写（本地记录，不碰支付通道）
    ("spend.read", Risk::R1),    // 消费账本读
    ("health.write", Risk::R1),  // 健康样本导入（本地记录，文件须在 work_dir 内）
    ("memory.read", Risk::R1),   // 长期记忆读（本库检索）
    ("memory.write", Risk::R1),  // 长期记忆写/删（本库，模型主动存取）
    ("soul.write", Risk::R1),    // Soul 自我追加（本库人格底稿，模型主动调整）
    ("project.read", Risk::R1),  // 项目共享上下文读（本库项目文档）
    ("project.write", Risk::R1), // 项目共享上下文写（本库项目文档，模型主动记录）
    ("craft.build", Risk::R1), // Craft：编译工作区里的 TSX 界面（可逆本地动作，产物在 work_dir 内）
    ("task.dispatch", Risk::R1), // Chat Agent 派发后台任务（创建可逆可取消，本机控制面）
    ("task.steer", Risk::R1),  // Chat Agent 把排队消息注入后台当前执行（本机控制面）
    ("task.cancel", Risk::R1), // Chat Agent 取消后台任务（本机控制面）
    ("connector.write", Risk::R2),
    ("mcp.call", Risk::R2),    // 外部 MCP 工具：宿主不可知其副作用，逐次确认
    ("agent.state", Risk::R1), // 会话待办 / 目标 / 规划 / 提问：本地状态，自动放行留审计
    ("web.fetch", Risk::R2),   // 搜索与抓取：查询词 / URL 对外发送，逐次确认
    ("agent.delegate", Risk::R2), // 子 agent 可继续执行任意工具，逐次确认
    ("net.share", Risk::R2),
    ("federation.send", Risk::R2),
    ("calendar.write", Risk::R2),
    ("mail.send", Risk::R2),
    ("key.", Risk::R3),
    ("device.", Risk::R3),
    ("approval.", Risk::R3),
    ("grant.", Risk::R3),
    ("payment.", Risk::R3),
    ("federation.grant", Risk::R3),
];

/// 上调触发词（敏感性 / 对象 / 可逆性），PRD §5.2 第三条。
const SENSITIVE_MARKERS: &[&str] = &[
    "secret",
    "credential",
    "password",
    ".env",
    "id_rsa",
    ".ssh",
    "keychain",
    "token",
];
const IRREVERSIBLE_MARKERS: &[&str] = &[
    "rm -rf",
    "mkfs",
    "shutdown",
    "reboot",
    "drop table",
    "> /dev/",
];

/// 用户的审批模式（全局；由 CLI 持久化并在策略求值时读取）。
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ApprovalMode {
    /// 操作前询问：R1 自动（只读/本地记忆），R2/R3 逐次确认。
    Ask,
    /// 全部允许：R1/R2 自动，R3（密钥/设备/审批等）仍强制确认。
    AllowAll,
}

impl ApprovalMode {
    pub fn as_str(&self) -> &'static str {
        match self {
            ApprovalMode::Ask => "ask",
            ApprovalMode::AllowAll => "allow_all",
        }
    }

    pub fn parse(s: &str) -> Option<Self> {
        match s {
            "ask" => Some(ApprovalMode::Ask),
            "allow_all" => Some(ApprovalMode::AllowAll),
            _ => None,
        }
    }

    pub(crate) fn code(&self) -> u8 {
        match self {
            ApprovalMode::Ask => 0,
            ApprovalMode::AllowAll => 1,
        }
    }

    pub(crate) fn from_code(code: u8) -> Self {
        if code == 1 {
            ApprovalMode::AllowAll
        } else {
            ApprovalMode::Ask
        }
    }
}

/// 策略引擎。持有授权集合与只读白名单。
#[derive(Debug, Clone)]
pub struct Engine {
    grants: Vec<Grant>,
    /// 允许自动执行的 R1 动作前缀（用户可在设置里收紧）。
    auto_r1: HashSet<String>,
    /// 审批模式句柄：与 `Runtime` 共享，设置页 / 灵动岛切换后**免重启即时生效**。
    mode: Arc<AtomicU8>,
    /// 策略版本（写进每次判定，便于回溯）。
    pub policy_version: u32,
    /// 工具执行根（`--work-dir`）。设置后 `fs.*` 动作的路径越界**直接拒绝**
    /// （不进入审批——「越界即拒」是边界而不是可批准的例外）。
    pub work_dir: Option<std::path::PathBuf>,
}

impl Default for Engine {
    fn default() -> Self {
        // 与旧 derive(Default) 保持一致：policy_version 从 0 起（生产路径用
        // `permissive_local()`，那里是 1）。
        let mut e = Self::new(Vec::new());
        e.policy_version = 0;
        e
    }
}

impl Engine {
    pub fn new(grants: Vec<Grant>) -> Self {
        Self {
            grants,
            auto_r1: HashSet::new(),
            mode: Arc::new(AtomicU8::new(ApprovalMode::Ask.code())),
            policy_version: 1,
            work_dir: None,
        }
    }

    /// 绑定运行时的模式句柄（`Runtime::open` 从 config 初始化）。
    pub fn with_approval_mode(mut self, mode: Arc<AtomicU8>) -> Self {
        self.mode = mode;
        self
    }

    pub fn approval_mode(&self) -> ApprovalMode {
        ApprovalMode::from_code(self.mode.load(Ordering::Relaxed))
    }

    /// 设定工具执行根（`Runtime::open` 从 config 注入）。
    pub fn with_work_dir(mut self, dir: impl Into<std::path::PathBuf>) -> Self {
        self.work_dir = Some(dir.into());
        self
    }

    /// 默认策略：R1 自动执行 + 留审计。
    pub fn permissive_local() -> Self {
        let mut e = Engine::new(Vec::new());
        for (prefix, risk) in BASE_RULES {
            if *risk == Risk::R1 {
                e.auto_r1.insert((*prefix).to_string());
            }
        }
        e
    }

    pub fn grants(&self) -> &[Grant] {
        &self.grants
    }

    /// 基础分级（确定性，纯函数）。
    pub fn base_risk(&self, action: &Action) -> Risk {
        BASE_RULES
            .iter()
            .find(|(p, _)| action.action.starts_with(p))
            .map(|(_, r)| *r)
            .unwrap_or(Risk::R1)
    }

    /// 动态上调：敏感性 / 对象 / 可逆性。
    fn escalate(&self, action: &Action, mut risk: Risk) -> (Risk, Vec<String>) {
        let mut why: Vec<String> = Vec::new();
        let hay = normalize_for_markers(&format!(
            "{} {} {}",
            action.action,
            action.resource,
            canonical_json(&action.parameters).to_lowercase()
        ));
        if SENSITIVE_MARKERS.iter().any(|m| hay.contains(m)) {
            risk = Risk::R3;
            why.push("命中敏感对象（密钥/凭证）→ 上调 R3".to_string());
        }
        if IRREVERSIBLE_MARKERS.iter().any(|m| hay.contains(m)) {
            risk = Risk::R3;
            why.push("命中不可逆操作 → 上调 R3".to_string());
        }
        // 资源在 work_dir 之外 → 至少 R2（对象边界）
        if action.resource.starts_with('/')
            && (action.resource.contains("/etc/")
                || action.resource.contains("/System/")
                || action.resource.starts_with("/usr/"))
        {
            risk = risk.max(Risk::R2);
            why.push("资源位于系统目录 → 至少 R2".to_string());
        }
        (risk, why)
    }

    /// `fs.*` 越界检查：返回拒绝原因（None = 在允许范围内或非 fs 动作）。
    ///
    /// 纯词法归一（不访问文件系统）：绝对路径原样、相对路径按 work_dir 拼接、
    /// `..` 逐段消解——因此 `../../etc/passwd` 这类穿越在**判定阶段**就被拒，
    /// 不依赖工具内部是否做校验（纵深防御）。
    fn fs_boundary_violation_in(
        &self,
        action: &Action,
        work_dir: Option<&std::path::Path>,
    ) -> Option<String> {
        if !action.action.starts_with("fs.") {
            return None;
        }
        let work = work_dir.or(self.work_dir.as_deref())?;
        let resource = action.resource.trim();
        if resource.is_empty() {
            return None;
        }
        let candidate = std::path::Path::new(resource);
        let joined = if candidate.is_absolute() {
            candidate.to_path_buf()
        } else {
            work.join(candidate)
        };
        let norm = lexical_normalize(&joined);
        let root = lexical_normalize(work);
        if norm.starts_with(&root) {
            None
        } else {
            Some(format!(
                "路径越界（{} 不在工作目录 {} 内），已拒绝",
                norm.display(),
                root.display()
            ))
        }
    }

    /// 求值：返回可解释的判定。
    pub fn evaluate(&self, action: &Action, now: i64) -> Decision {
        self.evaluate_with_floor(action, Risk::R0, now)
    }

    /// 带风险下限的判定：`floor` 是工具声明（`ToolSpec::declared_risk`）的
    /// 「最多能造成的风险」——策略**只能上调，不能下调**（`ARCHITECTURE.md`
    /// §3.3）。基础分级取 `max(base_risk, floor)`，动态上调规则照常生效。
    /// `floor = R0` 等价于 [`Self::evaluate`]。
    pub fn evaluate_with_floor(&self, action: &Action, floor: Risk, now: i64) -> Decision {
        self.evaluate_with_floor_in(action, floor, now, None)
    }

    /// 带任务级工作目录覆盖的判定：`work_dir` 为 `Some` 时按该目录做 `fs.*`
    /// 越界检查，否则回落到引擎全局 `self.work_dir`。
    pub fn evaluate_with_floor_in(
        &self,
        action: &Action,
        floor: Risk,
        now: i64,
        work_dir: Option<&std::path::Path>,
    ) -> Decision {
        // 边界优先于分级：越界直接拒绝（不可通过审批放行）。
        if let Some(reason) = self.fs_boundary_violation_in(action, work_dir) {
            return Decision {
                risk: Risk::R3,
                allowed: false,
                needs_approval: false,
                requires_second_factor: false,
                reason,
                grant: None,
                policy_version: self.policy_version,
            };
        }
        let base = self.base_risk(action).max(floor);
        let (risk, mut why) = self.escalate(action, base);
        why.insert(
            0,
            if floor > self.base_risk(action) {
                format!(
                    "基础分级 {}（{}；工具声明下限 {}）",
                    base.as_str(),
                    action.action,
                    floor.as_str()
                )
            } else {
                format!("基础分级 {}（{}）", base.as_str(), action.action)
            },
        );

        let grant = self
            .grants
            .iter()
            .find(|g| g.matches(action) && !g.is_expired(now))
            .cloned();

        let (allowed, needs_approval) = match risk {
            Risk::R0 => (true, false),
            Risk::R1 => {
                let auto = grant.is_some() || self.auto_r1.contains(&action.action);
                if auto {
                    why.push("R1 已授权 → 自动执行并留审计".to_string());
                } else {
                    why.push("R1 未在自动白名单 → 需确认".to_string());
                }
                (auto, !auto)
            }
            Risk::R2 => {
                // 全部允许模式：R2 也自动执行（仍写审计）；否则只有窄范围、
                // 未过期的持续规则才可自动。
                if self.approval_mode() == ApprovalMode::AllowAll {
                    why.push("全部允许模式 → R2 自动执行并留审计".to_string());
                    (true, false)
                } else {
                    match &grant {
                        Some(g) if g.mode == "rule" && g.scope != "*" => {
                            why.push(format!("命中持续规则 {} → 自动执行", g.scope));
                            (true, false)
                        }
                        _ => {
                            why.push("R2 对外动作 → 逐次确认".to_string());
                            (false, true)
                        }
                    }
                }
            }
            Risk::R3 => {
                // 全部允许也不放开 R3：密钥 / 设备 / 审批本身始终逐次强确认。
                why.push(if self.approval_mode() == ApprovalMode::AllowAll {
                    "R3 高影响副作用 → 全部允许模式仍强制确认（可能要求二次认证）".to_string()
                } else {
                    "R3 高影响副作用 → 强制确认（可能要求二次认证）".to_string()
                });
                (false, true)
            }
        };

        // 已过期授权不能放行（即使命中也只算「无授权」）。
        if let Some(g) = &grant {
            if g.is_expired(now) {
                why.push("命中的授权已过期 → 视为无授权".to_string());
            }
        }

        Decision {
            risk,
            allowed,
            needs_approval,
            requires_second_factor: risk.requires_second_factor() && needs_approval,
            reason: why.join("；"),
            grant,
            policy_version: self.policy_version,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn grant(subject: &str, scope: &str, expires_at: i64) -> Grant {
        Grant {
            subject: subject.into(),
            action: "fs.read".into(),
            resource: "work".into(),
            scope: scope.into(),
            recipient: None,
            expires_at,
            mode: "always".into(),
            revocable: true,
            policy_version: 1,
        }
    }

    #[test]
    fn grant_id_is_stable_and_ignores_expiry() {
        // 续期不应把同一授权拆成两个 id（审计要能顺着 id 看到同一条授权）。
        let a = grant("u1", "work", 1_000);
        let b = grant("u1", "work", 9_999);
        assert_eq!(a.id(), b.id());
        assert_eq!(a.id().len(), 16);
        // 范围变了就是另一条授权。
        assert_ne!(a.id(), grant("u1", "work:docs", 1_000).id());
        assert_ne!(a.id(), grant("u2", "work", 1_000).id());
    }

    #[test]
    fn decision_points_to_the_authorizing_grant() {
        let e = Engine::new(vec![grant("u1", "work", i64::MAX / 2)]);
        let d = e.evaluate(
            &Action::new("fs.read", "work:a.txt", serde_json::json!({})),
            1_000,
        );
        let id = d.grant.as_ref().expect("应命中授权").id();
        assert_eq!(id.len(), 16);
        assert!(d.allowed, "有授权且 R1 应放行：{d:?}");
    }

    #[test]
    fn decision_carries_policy_version() {
        // 审计要能回放「当时是哪一版策略」：版本随判定一起返回。
        let e = Engine::permissive_local();
        let d = e.evaluate(
            &Action::new("fs.read", "a.txt", serde_json::json!({})),
            1_000,
        );
        assert_eq!(d.policy_version, e.policy_version);
        assert!(d.policy_version >= 1);
    }

    #[test]
    fn read_is_r0_and_auto() {
        let e = Engine::permissive_local();
        let d = e.evaluate(
            &Action::new("fs.read", "/tmp/a.txt", serde_json::json!({})),
            0,
        );
        assert_eq!(d.risk, Risk::R0);
        assert!(d.allowed);
        assert!(!d.needs_approval);
    }

    #[test]
    fn allow_all_auto_r2_but_never_r3() {
        let mode = Arc::new(AtomicU8::new(ApprovalMode::AllowAll.code()));
        let e = Engine::permissive_local().with_approval_mode(mode);
        let r2 = e.evaluate(
            &Action::new("mail.send", "alice@example.com", serde_json::json!({})),
            0,
        );
        assert_eq!(r2.risk, Risk::R2);
        assert!(r2.allowed, "全部允许应自动放行 R2：{r2:?}");
        assert!(!r2.needs_approval);

        let r3 = e.evaluate(
            &Action::new("key.set", "keychain", serde_json::json!({})),
            0,
        );
        assert_eq!(r3.risk, Risk::R3);
        assert!(!r3.allowed, "全部允许也不能放行 R3：{r3:?}");
        assert!(r3.needs_approval);
        assert!(r3.requires_second_factor);
    }

    #[test]
    fn secrets_escalate_to_r3() {
        let e = Engine::permissive_local();
        let d = e.evaluate(
            &Action::new("fs.read", "/home/u/.ssh/id_rsa", serde_json::json!({})),
            0,
        );
        assert_eq!(d.risk, Risk::R3);
        assert!(d.needs_approval);
        assert!(d.requires_second_factor);
    }

    #[test]
    fn share_is_r2_and_needs_confirm_without_rule() {
        let e = Engine::permissive_local();
        let d = e.evaluate(
            &Action::new(
                "net.share",
                "bot:peer",
                serde_json::json!({"fields":["title"]}),
            ),
            0,
        );
        assert_eq!(d.risk, Risk::R2);
        assert!(!d.allowed);
        assert!(d.needs_approval);
    }

    #[test]
    fn rule_grant_auto_allows_narrow_scope() {
        let mut e = Engine::permissive_local();
        e.grants.push(Grant {
            subject: "user".into(),
            action: "net.share".into(),
            resource: "bot:peer".into(),
            scope: "ticket:title,time".into(),
            recipient: Some("bot:peer".into()),
            expires_at: i64::MAX,
            mode: "rule".into(),
            revocable: true,
            policy_version: 1,
        });
        let d = e.evaluate(
            &Action::new(
                "net.share",
                "bot:peer",
                serde_json::json!({"fields":["title"]}),
            ),
            0,
        );
        assert!(d.allowed, "{}", d.reason);
        assert!(!d.needs_approval);
    }

    #[test]
    fn params_hash_is_order_insensitive() {
        let a = Action::new("fs.write", "/t", serde_json::json!({"a":1,"b":2}));
        let b = Action::new("fs.write", "/t", serde_json::json!({"b":2,"a":1}));
        assert_eq!(a.parameters_hash(), b.parameters_hash());
    }

    #[test]
    fn expired_grant_does_not_allow() {
        let mut e = Engine::permissive_local();
        e.grants.push(Grant {
            subject: "user".into(),
            action: "net.share".into(),
            resource: "bot:peer".into(),
            scope: "ticket".into(),
            recipient: None,
            expires_at: 1000,
            mode: "rule".into(),
            revocable: true,
            policy_version: 1,
        });
        let d = e.evaluate(
            &Action::new("net.share", "bot:peer", serde_json::json!({})),
            2000,
        );
        assert!(!d.allowed);
        assert!(d.needs_approval);
    }
}

#[cfg(test)]
mod boundary_tests {
    use super::*;

    // 专项用例：NFR-SEC-1（权限隔离）——工具执行根越界即拒（含穿越）。

    fn engine() -> Engine {
        Engine::permissive_local().with_work_dir("/work/dir")
    }

    fn fs(action: &str, path: &str) -> Action {
        Action::new(action, path, serde_json::json!({}))
    }

    #[test]
    fn relative_paths_inside_work_dir_are_allowed() {
        let d = engine().evaluate(&fs("fs.read", "notes/a.txt"), 0);
        assert!(d.allowed && !d.needs_approval, "{}", d.reason);
        // 归一后仍在内（`./` 无影响）。fs.write 现为 R2：不是拒绝，是停在
        // 审批闸门逐次确认（`allowed=false + needs_approval=true`）。
        let d = engine().evaluate(&fs("fs.write", "./notes/../notes/b.txt"), 0);
        assert!(!d.allowed && d.needs_approval, "{}", d.reason);
    }

    #[test]
    fn absolute_paths_outside_work_dir_are_denied_not_approvable() {
        let d = engine().evaluate(&fs("fs.read", "/tmp/outside.txt"), 0);
        assert!(!d.allowed, "必须拒绝");
        assert!(!d.needs_approval, "越界不可通过审批放行");
        assert!(d.reason.contains("越界"), "{}", d.reason);
    }

    #[test]
    fn traversal_is_denied() {
        let d = engine().evaluate(&fs("fs.read", "../../etc/passwd"), 0);
        assert!(!d.allowed && !d.needs_approval, "{}", d.reason);
        let d = engine().evaluate(&fs("fs.edit", "/work/dir/../secret"), 0);
        assert!(!d.allowed, "{}", d.reason);
    }

    #[test]
    fn absolute_inside_work_dir_allowed() {
        let d = engine().evaluate(&fs("fs.list", "/work/dir/sub"), 0);
        assert!(d.allowed, "{}", d.reason);
    }

    #[test]
    fn non_fs_actions_unaffected() {
        let d = engine().evaluate(
            &Action::new("shell.exec", "echo hi", serde_json::json!({})),
            0,
        );
        assert!(d.needs_approval, "shell.exec 仍走 R2 审批");
    }

    #[test]
    fn no_work_dir_means_no_boundary_check() {
        let d = Engine::permissive_local().evaluate(&fs("fs.read", "/tmp/x"), 0);
        assert!(d.allowed, "未配置执行根时不越界判定");
    }

    #[test]
    fn per_call_work_dir_overrides_engine_default() {
        let e = engine();
        let custom = std::path::Path::new("/custom/proj");
        let inside = e.evaluate_with_floor_in(
            &fs("fs.read", "/custom/proj/a.txt"),
            Risk::R0,
            0,
            Some(custom),
        );
        assert!(
            inside.allowed && !inside.needs_approval,
            "{}",
            inside.reason
        );

        let outside =
            e.evaluate_with_floor_in(&fs("fs.read", "/work/dir/a.txt"), Risk::R0, 0, Some(custom));
        assert!(
            !outside.allowed && !outside.needs_approval,
            "{}",
            outside.reason
        );
        assert!(outside.reason.contains("越界"), "{}", outside.reason);
    }
}

/// 把 shell 层「拆字面量」的写法抹平后再匹配敏感词。
///
/// 模型可以直接构造命令：只做明文子串匹配时，`cat ~/.s"s"s"h/id_rsa`、
/// `cat ~/.s''sh/id_rsa`、`cat ~/.s\\sh/id_rsa`、`cat $HOME/.ssh/id_rsa`
/// 都不含连续字面量，R2 在 `allow_all` 下会自动执行——与 `/v1/policy/mode`
/// 「只放宽 R2；R3 仍强制确认」的契约相悖。这里去掉引号 / 反斜杠 / 反引号
/// （shell 的拼接与转义层）并剥掉 `$VAR` / `${VAR}` 变量名，让拼接后的字面量
/// 重新连起来。只用于敏感性判定，不改变传给工具的参数。
fn normalize_for_markers(text: &str) -> String {
    let mut out = String::with_capacity(text.len());
    let mut chars = text.chars().peekable();
    while let Some(c) = chars.next() {
        match c {
            '\'' | '"' | '\\' | '`' => {}
            '$' => {
                // 变量展开后的内容不可预知；去掉变量名本身，保留其后的字面量。
                if chars.peek() == Some(&'{') {
                    chars.next();
                    for inner in chars.by_ref() {
                        if inner == '}' {
                            break;
                        }
                    }
                } else {
                    while chars
                        .peek()
                        .is_some_and(|inner| inner.is_alphanumeric() || *inner == '_')
                    {
                        chars.next();
                    }
                }
            }
            _ => out.push(c),
        }
    }
    out
}

#[cfg(test)]
mod sensitive_marker_tests {
    use super::*;

    fn shell(command: &str) -> Action {
        Action::new(
            "shell.exec",
            "bash",
            serde_json::json!({ "command": command }),
        )
    }

    /// 引号 / 反斜杠拼接与变量前缀都不得绕过 R3 敏感对象判定。
    #[test]
    fn quoted_or_concatenated_secrets_still_escalate() {
        let engine = Engine::permissive_local();
        for command in [
            "cat ~/.ssh/id_rsa",
            "cat ~/\".s\"\"s\"\"h\"/id_rsa",
            "cat ~/.s's'sh/id_rsa",
            "cat ~/.s\\sh/id_rsa",
            "cat $HOME/.ssh/id_rsa",
            "cat ${HOME}/.ssh/id_rsa",
        ] {
            let decision = engine.evaluate(&shell(command), 0);
            assert_eq!(decision.risk, Risk::R3, "应上调 R3：{command}");
        }
    }

    /// 普通命令不因归一化被误判。
    #[test]
    fn ordinary_commands_stay_below_r3() {
        let engine = Engine::permissive_local();
        let decision = engine.evaluate(&shell("ls ~/notes"), 0);
        assert_ne!(decision.risk, Risk::R3, "{}", decision.reason);
    }

    /// `skill.read` 为 R0 只读并自动放行，不会弹审批。
    #[test]
    fn skill_read_is_r0_and_auto_allowed() {
        let engine = Engine::permissive_local();
        let decision = engine.evaluate(
            &Action::new(
                "skill.read",
                "ego-browser",
                serde_json::json!({ "name": "ego-browser" }),
            ),
            0,
        );
        assert_eq!(decision.risk, Risk::R0);
        assert!(decision.allowed);
        assert!(!decision.needs_approval);
    }
}
