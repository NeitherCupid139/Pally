//! Approval Service —— 审批绑定、参数哈希、过期与幂等。
//!
//! **本模块不做动作执行**，只负责「这次动作有没有被人工批准过」。
//！
//! 绑定四元组（`RPD §4.5` / `ARCHITECTURE §3.2`）：
//! `action` + `resource` + `normalized_parameters_hash` + `expiry`
//!
//! 硬约束（NFR-SEC-2）：
//! - 参数变化即失效（哈希不匹配则不批准）。
//! - 过期即失效，不允许「永久信任」。
//! - 同一条审批请求决定一次即封存，重复决定返回首次结果（幂等）。

use serde::{Deserialize, Serialize};

use crate::error::{Error, Result};
use crate::policy::{Action, Risk};
use crate::store::Store;

/// 审批状态。
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ApprovalStatus {
    Pending,
    Approved,
    Denied,
    Expired,
}

impl ApprovalStatus {
    pub fn as_str(&self) -> &'static str {
        match self {
            ApprovalStatus::Pending => "pending",
            ApprovalStatus::Approved => "approved",
            ApprovalStatus::Denied => "denied",
            ApprovalStatus::Expired => "expired",
        }
    }

    pub fn parse(s: &str) -> Self {
        match s {
            "approved" => ApprovalStatus::Approved,
            "denied" => ApprovalStatus::Denied,
            "expired" => ApprovalStatus::Expired,
            _ => ApprovalStatus::Pending,
        }
    }
}

/// 一条审批请求。
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ApprovalRequest {
    pub id: String,
    pub task_id: String,
    pub action: String,
    pub resource: String,
    /// 规范化参数哈希：客户端**不得**自行计算或改写。
    pub params_hash: String,
    pub risk: Risk,
    pub expires_at: i64,
    pub status: ApprovalStatus,
    pub reason: Option<String>,
    pub created_at: i64,
    pub decided_at: Option<i64>,
}

impl ApprovalRequest {
    /// 供 UI 预览的规范化字段（不含正文与密钥）。
    pub fn preview(&self) -> serde_json::Value {
        serde_json::json!({
            "id": self.id,
            "task_id": self.task_id,
            "action": self.action,
            "resource": self.resource,
            "params_hash": self.params_hash,
            "risk": self.risk.as_str(),
            "expires_at": self.expires_at,
            "status": self.status.as_str(),
        })
    }

    pub fn is_expired(&self, now: i64) -> bool {
        self.expires_at > 0 && now >= self.expires_at
    }
}

/// 审批服务。
#[derive(Clone)]
pub struct Service {
    store: Store,
    /// 默认有效期（秒）。R3 更短，见 `ttl_for`。
    pub default_ttl_secs: i64,
}

impl Service {
    pub fn new(store: Store) -> Self {
        Self {
            store,
            default_ttl_secs: 900,
        }
    }

    /// 同一个 store 的另一个句柄（Executor 需要独立所有权）。
    pub fn handle(&self) -> Store {
        self.store.clone()
    }

    /// 不同风险等级的有效期：高风险窗口更短（减少「挂着没人看」的窗口）。
    pub fn ttl_for(risk: Risk) -> i64 {
        match risk {
            Risk::R0 => 0,
            Risk::R1 => 1800,
            Risk::R2 => 900,
            Risk::R3 => 300,
        }
    }

    /// 创建审批请求（同一绑定 + 未决时复用，避免刷屏）。
    pub fn request(
        &self,
        task_id: &str,
        action: &Action,
        risk: Risk,
        now: i64,
    ) -> Result<ApprovalRequest> {
        let params_hash = action.parameters_hash();
        if let Some(existing) = self.find_pending(task_id, action, &params_hash)? {
            return Ok(existing);
        }
        let ttl = Self::ttl_for(risk);
        let req = ApprovalRequest {
            id: uuid::Uuid::now_v7().to_string(),
            task_id: task_id.to_string(),
            action: action.action.clone(),
            resource: action.resource.clone(),
            params_hash,
            risk,
            expires_at: if ttl > 0 { now + ttl * 1000 } else { 0 },
            status: ApprovalStatus::Pending,
            reason: None,
            created_at: now,
            decided_at: None,
        };
        self.insert(&req)?;
        self.store.append_event(
            task_id,
            crate::runtime::task::EventKind::ApprovalRequested {
                approval_id: req.id.clone(),
            },
        )?;
        Ok(req)
    }

    fn insert(&self, req: &ApprovalRequest) -> Result<()> {
        self.store.insert_approval(req)
    }

    fn find_pending(
        &self,
        task_id: &str,
        action: &Action,
        params_hash: &str,
    ) -> Result<Option<ApprovalRequest>> {
        let all = self
            .store
            .list_approvals(task_id, Some(ApprovalStatus::Pending))?;
        Ok(all.into_iter().find(|a| {
            a.action == action.action
                && a.resource == action.resource
                && a.params_hash == params_hash
        }))
    }

    pub fn get(&self, id: &str) -> Result<Option<ApprovalRequest>> {
        self.store.get_approval(id)
    }

    pub fn pending(&self, task_id: &str) -> Result<Vec<ApprovalRequest>> {
        self.store
            .list_approvals(task_id, Some(ApprovalStatus::Pending))
    }

    /// 批准。**必须**带当前动作，用于校验参数哈希未变。
    pub fn approve(&self, approval_id: &str, action: &Action, now: i64) -> Result<ApprovalRequest> {
        self.decide(
            approval_id,
            Some(&action.parameters_hash()),
            true,
            None,
            now,
        )
    }

    /// 批准（由 IPC 调用方持有哈希时使用）。哈希必须与请求时一致。
    pub fn approve_with_hash(
        &self,
        approval_id: &str,
        params_hash: &str,
        now: i64,
    ) -> Result<ApprovalRequest> {
        self.decide(approval_id, Some(params_hash), true, None, now)
    }

    pub fn deny(
        &self,
        approval_id: &str,
        reason: Option<&str>,
        now: i64,
    ) -> Result<ApprovalRequest> {
        self.decide(approval_id, None, false, reason, now)
    }

    fn decide(
        &self,
        approval_id: &str,
        expected_hash: Option<&str>,
        approved: bool,
        reason: Option<&str>,
        now: i64,
    ) -> Result<ApprovalRequest> {
        let mut req = self
            .get(approval_id)?
            .ok_or_else(|| Error::approval(format!("审批请求不存在：{approval_id}")))?;

        // 幂等：已决定过就直接返回首次结果，不改写。
        if req.status != ApprovalStatus::Pending {
            return Ok(req);
        }
        if req.is_expired(now) {
            req.status = ApprovalStatus::Expired;
            req.decided_at = Some(now);
            req.reason = Some("已过期".into());
            self.store.decide_approval(&req)?;
            self.store.append_event(
                &req.task_id,
                crate::runtime::task::EventKind::ApprovalDecided {
                    approval_id: req.id.clone(),
                    approved: false,
                    reason: Some("expired".into()),
                },
            )?;
            return Ok(req);
        }

        if approved {
            // 参数绑定校验：哈希不匹配则不批准（NFR-SEC-2）。
            if let Some(h) = expected_hash {
                if h != req.params_hash {
                    return Err(Error::approval(format!(
                        "参数已变化（{} != {}），该审批失效，必须重新请求",
                        &h[..12],
                        &req.params_hash[..12]
                    )));
                }
            }
            req.status = ApprovalStatus::Approved;
        } else {
            req.status = ApprovalStatus::Denied;
        }
        req.decided_at = Some(now);
        req.reason = reason.map(|s| s.to_string());
        self.store.decide_approval(&req)?;
        self.store.append_event(
            &req.task_id,
            crate::runtime::task::EventKind::ApprovalDecided {
                approval_id: req.id.clone(),
                approved,
                reason: reason.map(|s| s.to_string()),
            },
        )?;
        Ok(req)
    }

    /// 把已过期但未决定的请求标记为过期（启动时与每次查询前调用）。
    pub fn sweep_expired(&self, now: i64) -> Result<usize> {
        let mut n = 0;
        for req in self
            .store
            .list_approvals("%", Some(ApprovalStatus::Pending))?
        {
            if req.is_expired(now) {
                let mut r = req;
                r.status = ApprovalStatus::Expired;
                r.decided_at = Some(now);
                r.reason = Some("已过期（未在窗口内决定）".into());
                self.store.decide_approval(&r)?;
                n += 1;
            }
        }
        Ok(n)
    }
}
