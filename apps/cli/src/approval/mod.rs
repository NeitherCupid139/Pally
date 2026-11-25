//! Approval Service —— 审批绑定、参数哈希、过期与幂等。
//!
//! **本模块不做动作执行**，只负责「这次动作有没有被人工批准过」。
//！
//! 绑定四元组（`PRD §4.5` / `ARCHITECTURE §3.2`）：
//! `action` + `resource` + `normalized_parameters_hash` + `expiry`
//!
//! 硬约束（NFR-SEC-2）：
//! - 参数变化即失效（哈希不匹配则不批准）。
//! - 过期即失效，不允许「永久信任」。
//! - 同一条审批请求决定一次即封存，重复决定返回首次结果（幂等）。

use std::sync::Arc;

use serde::{Deserialize, Serialize};
use tokio::sync::Notify;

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
    /// 决定唤醒器：loop 路径的 in-flight 审批等待（`engine::PolicyHook`）挂在
    /// 这上面；`decide` 落库后 `notify_waiters`，等待方醒来复检存储。
    notify: Arc<Notify>,
}

impl Service {
    pub fn new(store: Store) -> Self {
        Self {
            store,
            default_ttl_secs: 900,
            notify: Arc::new(Notify::new()),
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
        if let Some(existing) = self.find_pending(task_id, action, &params_hash, now)? {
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
        now: i64,
    ) -> Result<Option<ApprovalRequest>> {
        // 单条 SQL 精确匹配（过去把全部 pending 行读进内存逐条过滤）；
        // 已过期的 pending 不复用（G-4）。
        self.store.find_pending_approval(
            task_id,
            &action.action,
            &action.resource,
            params_hash,
            now,
        )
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
            return self.mark_expired(req, now);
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
        // 唤醒 in-flight 等待者（loop 路径的 PolicyHook）。
        self.notify.notify_waiters();
        Ok(req)
    }

    /// 把一条未决审批标记为过期（决定侧与等待侧共用）。
    fn mark_expired(&self, mut req: ApprovalRequest, now: i64) -> Result<ApprovalRequest> {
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
        self.notify.notify_waiters();
        Ok(req)
    }

    /// 等待一条审批被决定（loop 路径 in-flight 等待的接缝）。
    ///
    /// 唤醒来源：本进程 `decide` 的 Notify；每 500ms 兜底复检一次存储
    /// （跨进程决定也能看见）。到达 `expires_at` 仍未决定时标记过期并返回。
    pub async fn wait_decided(&self, approval_id: &str) -> Result<ApprovalRequest> {
        let notify = self.notify.clone();
        loop {
            let req = self
                .get(approval_id)?
                .ok_or_else(|| Error::approval(format!("审批请求不存在：{approval_id}")))?;
            if req.status != ApprovalStatus::Pending {
                return Ok(req);
            }
            let now = crate::util::now_ms();
            if req.is_expired(now) {
                return self.mark_expired(req, now);
            }
            if req.expires_at > 0 {
                let remain = (req.expires_at - now).min(500) as u64;
                let _ = tokio::time::timeout(
                    std::time::Duration::from_millis(remain.max(1)),
                    notify.notified(),
                )
                .await;
            } else {
                let _ =
                    tokio::time::timeout(std::time::Duration::from_millis(500), notify.notified())
                        .await;
            }
        }
    }

    /// 把已过期但未决定的请求标记为过期（启动时调用）。
    /// 单条 SQL，不再把全部 pending 行读进内存逐条判断。
    pub fn sweep_expired(&self, now: i64) -> Result<usize> {
        self.store
            .expire_stale_approvals(now, "已过期（未在窗口内决定）")
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::policy::Action;

    // 专项用例：NFR-SEC-2（审批完整性）——参数哈希 + 过期 + 防重放。

    fn service() -> Service {
        Service::new(Store::in_memory().expect("memory store"))
    }

    fn action(params: serde_json::Value) -> Action {
        Action::new("mail.send", "mail:outbox", params)
    }

    #[test]
    fn parameter_change_invalidates_approval() {
        // 参数哈希变化即失效：必须先请求、后按同一参数批准。
        let svc = service();
        let now = 1_000_000;
        let original = action(serde_json::json!({"to":"a@example.com","body":"hi"}));
        let req = svc
            .request("t1", &original, Risk::R2, now)
            .expect("request");

        let changed = action(serde_json::json!({"to":"b@example.com","body":"hi"}));
        let err = svc
            .approve(&req.id, &changed, now + 10)
            .expect_err("参数已变必须拒绝");
        assert!(err.to_string().contains("参数已变化"), "{err}");

        // 原参数仍可批准（拒绝不消耗审批）。
        let ok = svc
            .approve(&req.id, &original, now + 20)
            .expect("原参数批准");
        assert_eq!(ok.status, ApprovalStatus::Approved);
    }

    #[test]
    fn expiry_blocks_approval_and_marks_expired() {
        let svc = service();
        let now = 2_000_000;
        let a = action(serde_json::json!({"to":"a@example.com"}));
        let req = svc.request("t2", &a, Risk::R2, now).expect("request");
        let ttl_ms = Service::ttl_for(Risk::R2) * 1000;

        let expired = svc.approve(&req.id, &a, now + ttl_ms + 1).expect("decide");
        assert_eq!(expired.status, ApprovalStatus::Expired, "过期后不得批准");
        assert_eq!(expired.reason.as_deref(), Some("已过期"));
    }

    #[test]
    fn decided_approval_cannot_be_replayed_into_a_different_result() {
        // 防重放：已批准的审批再次「批准/拒绝」都返回首次结果，decided_at 不变。
        let svc = service();
        let now = 3_000_000;
        let a = action(serde_json::json!({"to":"a@example.com"}));
        let req = svc.request("t3", &a, Risk::R2, now).expect("request");
        let first = svc.approve(&req.id, &a, now + 5).expect("approve");
        let again = svc
            .deny(&req.id, Some("late deny"), now + 60)
            .expect("replay");
        assert_eq!(again.status, ApprovalStatus::Approved, "首结果不可被改写");
        assert_eq!(again.decided_at, first.decided_at, "决定时间不可被重放改写");
    }

    #[test]
    fn same_binding_reuses_pending_request() {
        // 同一绑定（action+resource+params）未决时复用，不刷屏。
        let svc = service();
        let now = 4_000_000;
        let a = action(serde_json::json!({"to":"a@example.com"}));
        let r1 = svc.request("t4", &a, Risk::R2, now).expect("r1");
        let r2 = svc.request("t4", &a, Risk::R2, now + 1).expect("r2");
        assert_eq!(r1.id, r2.id);
        // 参数不同则是另一条。
        let b = action(serde_json::json!({"to":"b@example.com"}));
        let r3 = svc.request("t4", &b, Risk::R2, now + 2).expect("r3");
        assert_ne!(r1.id, r3.id);
    }

    #[test]
    fn risk_ttl_ordering_and_r3_second_factor() {
        // 高风险窗口更短；R3 必须二次认证（策略层面的标记由 policy 测试覆盖，
        // 这里锁住审批侧的 TTL 口径）。
        assert_eq!(Service::ttl_for(Risk::R0), 0);
        assert!(Service::ttl_for(Risk::R2) < Service::ttl_for(Risk::R1));
        assert!(Service::ttl_for(Risk::R3) < Service::ttl_for(Risk::R2));
        assert!(Risk::R3.requires_second_factor());
    }
}
