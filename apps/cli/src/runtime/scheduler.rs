//! 多 Agent DAG 调度器（ROADMAP P3.2，归属见 ADR-0009）。
//!
//! **铁律**：这里是**唯一**读取 `task_deps` 依赖关系并据此准入任务的地方。
//! `loop/` 模块不得引用依赖表、不得查询父任务状态（ADR-0006 边界不被污染）。
//!
//! 职责边界（ADR-0009）：
//! - **Scheduler** 决定「何时可跑」：依赖是否满足、上游终态如何传播。
//! - **Agent Loop** 决定「跑什么」：准入通过后由 Loop 正常规划与执行。
//! - **审批不被编排跳过**：依赖满足只解除「等上游」的排队阻塞，R2/R3 仍照常
//!   停 `waiting_approval`——与单任务同一条路径，不产生第二套安全模型。
//!
//! 失败传播是确定性规则（不是模型判断）：
//!
//! | 父任务终态 | 子任务 |
//! | --- | --- |
//! | `succeeded` | 依赖满足 → 可准入 |
//! | `failed` | → `failed`（原因 `upstream_failed`），**不自动重试** |
//! | `timed_out` | → `failed`（原因 `upstream_timed_out`） |
//! | `cancelled` / `abandoned` | → `cancelled`（原因 `upstream_cancelled`） |
//! | `interrupted`（崩溃遗留） | **不传播**——中断不等于失败，子任务继续等待人工恢复 |

use crate::error::{Error, Result};
use crate::runtime::task::{EventKind, TaskState};
use crate::store::Store;

/// 一次调度的结果摘要（供 CLI / API 回显）。
#[derive(Debug, Clone, PartialEq, Eq, Default)]
pub struct ScheduleOutcome {
    /// 本次被准入（从等待依赖转为可执行）的任务 id。
    pub admitted: Vec<String>,
    /// 因上游失败/取消被终结的任务 id。
    pub propagated: Vec<String>,
    /// 仍等待上游的任务 id（依赖未满足）。
    pub waiting: Vec<String>,
    /// 已在终态、本轮无需动作的 DAG 任务 id。
    /// 与 `waiting` 区分开：否则 CLI 会把「都跑完了」误报成「没有参与 DAG 的任务」。
    pub settled: Vec<String>,
}

/// DAG 调度器。持有 store，只做准入判定与失败传播，**不执行任务**。
pub struct Scheduler<'a> {
    store: &'a Store,
}

impl<'a> Scheduler<'a> {
    pub fn new(store: &'a Store) -> Self {
        Self { store }
    }

    /// 跑一轮调度：对所有「有父依赖」的任务做准入判定与失败传播。
    ///
    /// 幂等：重复调用不产生额外副作用（准入是状态判定，传播只在首次发生）。
    /// 不自动执行任务——执行由调用方在准入后按既有并发闸门排队。
    pub fn tick(&self) -> Result<ScheduleOutcome> {
        let mut outcome = ScheduleOutcome::default();
        // 所有参与 DAG 的子任务（有父依赖）。
        let children = self.store.list_dep_children()?;
        for child in children {
            let Some(task) = self.store.get_task(&child)? else {
                continue;
            };
            // 已是终态：不再判定（传播只发生一次），但**记一笔**——否则
            // 调用方无法区分「没有 DAG 任务」与「DAG 任务都跑完了」。
            if task.state.is_terminal() {
                outcome.settled.push(child);
                continue;
            }
            let parents = self.store.task_parents(&child)?;
            if parents.is_empty() {
                continue;
            }
            // 1) 失败传播优先——上游已终态但不是成功时，先终结本任务。
            if let Some(reason) = self.upstream_failure(&parents)? {
                self.propagate(&child, reason)?;
                outcome.propagated.push(child);
                continue;
            }
            // 2) 依赖全部满足 → 准入。
            if self.store.deps_satisfied(&child)? {
                outcome.admitted.push(child);
            } else {
                outcome.waiting.push(child);
            }
        }
        Ok(outcome)
    }

    /// 判定某任务当前是否**可准入**（依赖满足）。
    ///
    /// 与 `tick` 的区别：不产生状态变更，纯判定（供 API 查询与准入前检查）。
    pub fn is_admissible(&self, child_id: &str) -> Result<bool> {
        let parents = self.store.task_parents(child_id)?;
        if parents.is_empty() {
            return Ok(true);
        }
        if self.upstream_failure(&parents)?.is_some() {
            return Ok(false);
        }
        self.store.deps_satisfied(child_id)
    }

    /// 上游是否存在「非成功的终态」——返回可传播的原因。
    ///
    /// `interrupted` 不算失败（崩溃遗留 ≠ 失败），不传播。
    fn upstream_failure(&self, parents: &[String]) -> Result<Option<&'static str>> {
        for p in parents {
            let Some(t) = self.store.get_task(p)? else {
                // 父任务不存在：无法作为下游依据（保守：不传播，等人工）。
                continue;
            };
            match t.state {
                TaskState::Failed => return Ok(Some("upstream_failed")),
                TaskState::TimedOut => return Ok(Some("upstream_timed_out")),
                TaskState::Cancelled => return Ok(Some("upstream_cancelled")),
                // 中断不传播；其他非终态不算失败。
                _ => {}
            }
        }
        Ok(None)
    }

    /// 把失败/取消传播到子任务：写终态 + 事件 + 原因。
    fn propagate(&self, child_id: &str, reason: &'static str) -> Result<()> {
        let target = match reason {
            "upstream_cancelled" => TaskState::Cancelled,
            _ => TaskState::Failed,
        };
        let task = self.store.get_task(child_id)?;
        let Some(task) = task else { return Ok(()) };
        // 已是终态：不覆盖（保留原始终态信息）。
        if task.state.is_terminal() {
            return Ok(());
        }
        // 合法转移校验在 store.transition 内；`waiting_approval` 不能直接跳到
        // 终态（那是状态机的铁律），需先经审批决定路径。
        self.store
            .transition(child_id, target)
            .map_err(|e| Error::store(format!("依赖传播失败（{child_id}）：{e}")))?;
        self.store.set_error(child_id, Some(reason))?;
        self.store.append_event(
            child_id,
            EventKind::DependencyPropagated {
                reason: reason.to_string(),
            },
        )?;
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::runtime::task::Task;

    fn store() -> (Store, tempfile::TempDir) {
        let dir = tempfile::tempdir().expect("tmp");
        let store = Store::open(dir.path().join("pally.db")).expect("store");
        (store, dir)
    }

    fn task(store: &Store, title: &str) -> Task {
        let t = Task::new(title, title);
        store.insert_task(&t).expect("insert");
        t
    }

    #[test]
    fn child_waits_until_parent_succeeds() {
        let (store, _d) = store();
        let p = task(&store, "父");
        let c = task(&store, "子");
        store
            .add_task_dep(&p.id, &c.id, "fanout", 1_000)
            .expect("dep");
        let sch = Scheduler::new(&store);
        let out = sch.tick().expect("tick");
        assert!(out.waiting.contains(&c.id), "上游未完成时应等待");
        assert!(out.admitted.is_empty());
        assert!(!sch.is_admissible(&c.id).expect("adm"));

        store.transition(&p.id, TaskState::Running).expect("run");
        store.transition(&p.id, TaskState::Succeeded).expect("ok");
        let out = sch.tick().expect("tick2");
        assert!(out.admitted.contains(&c.id), "上游成功后应准入");
        assert!(sch.is_admissible(&c.id).expect("adm2"));
    }

    #[test]
    fn upstream_failure_propagates_and_blocks_execution() {
        let (store, _d) = store();
        let p = task(&store, "父");
        let c = task(&store, "子");
        store
            .add_task_dep(&p.id, &c.id, "fanout", 1_000)
            .expect("dep");
        store.transition(&p.id, TaskState::Running).expect("run");
        store.transition(&p.id, TaskState::Failed).expect("fail");
        let sch = Scheduler::new(&store);
        let out = sch.tick().expect("tick");
        assert!(out.propagated.contains(&c.id));
        assert!(!out.admitted.contains(&c.id), "失败上游不得准入下游");
        let child = store.get_task(&c.id).expect("get").expect("exists");
        assert_eq!(child.state, TaskState::Failed);
        assert_eq!(child.last_error.as_deref(), Some("upstream_failed"));
        assert!(!sch.is_admissible(&c.id).expect("adm"));
    }

    #[test]
    fn upstream_cancelled_propagates_as_cancelled() {
        let (store, _d) = store();
        let p = task(&store, "父");
        let c = task(&store, "子");
        store
            .add_task_dep(&p.id, &c.id, "fanout", 1_000)
            .expect("dep");
        store.transition(&p.id, TaskState::Running).expect("run");
        store
            .transition(&p.id, TaskState::Cancelled)
            .expect("cancel");
        Scheduler::new(&store).tick().expect("tick");
        let child = store.get_task(&c.id).expect("get").expect("exists");
        assert_eq!(child.state, TaskState::Cancelled);
        assert_eq!(child.last_error.as_deref(), Some("upstream_cancelled"));
    }

    #[test]
    fn interrupted_upstream_does_not_propagate() {
        let (store, _d) = store();
        let p = task(&store, "父");
        let c = task(&store, "子");
        store
            .add_task_dep(&p.id, &c.id, "fanout", 1_000)
            .expect("dep");
        store.transition(&p.id, TaskState::Running).expect("run");
        store
            .transition(&p.id, TaskState::Interrupted)
            .expect("interrupt");
        let out = Scheduler::new(&store).tick().expect("tick");
        assert!(!out.propagated.contains(&c.id), "中断不是失败，不传播");
        let child = store.get_task(&c.id).expect("get").expect("exists");
        assert_eq!(child.state, TaskState::Queued, "子任务保持等待");
    }

    #[test]
    fn settled_lists_terminal_dag_children() {
        let (store, _d) = store();
        let p = task(&store, "父");
        let c = task(&store, "子");
        store
            .add_task_dep(&p.id, &c.id, "fanout", 1_000)
            .expect("dep");
        store.transition(&p.id, TaskState::Running).expect("run");
        store.transition(&p.id, TaskState::Succeeded).expect("ok");
        store.transition(&c.id, TaskState::Running).expect("run c");
        store.transition(&c.id, TaskState::Succeeded).expect("ok c");
        let out = Scheduler::new(&store).tick().expect("tick");
        assert_eq!(out.settled, vec![c.id.clone()], "终态任务应计入 settled");
        assert!(out.admitted.is_empty() && out.waiting.is_empty());
    }

    #[test]
    fn tick_is_idempotent() {
        let (store, _d) = store();
        let p = task(&store, "父");
        let c = task(&store, "子");
        store
            .add_task_dep(&p.id, &c.id, "fanout", 1_000)
            .expect("dep");
        store.transition(&p.id, TaskState::Running).expect("run");
        store.transition(&p.id, TaskState::Failed).expect("fail");
        let sch = Scheduler::new(&store);
        sch.tick().expect("tick1");
        let out2 = sch.tick().expect("tick2");
        assert!(out2.propagated.is_empty(), "传播只发生一次");
        let child = store.get_task(&c.id).expect("get").expect("exists");
        assert_eq!(child.state, TaskState::Failed);
    }

    #[test]
    fn join_needs_all_parents() {
        let (store, _d) = store();
        let a = task(&store, "A");
        let b = task(&store, "B");
        let c = task(&store, "C");
        store
            .add_task_dep(&a.id, &c.id, "join", 1_000)
            .expect("dep1");
        store
            .add_task_dep(&b.id, &c.id, "join", 1_000)
            .expect("dep2");
        store.transition(&a.id, TaskState::Running).expect("run");
        store.transition(&a.id, TaskState::Succeeded).expect("ok");
        let sch = Scheduler::new(&store);
        let out = sch.tick().expect("tick");
        assert!(out.waiting.contains(&c.id), "join 需全部父任务完成");
        store.transition(&b.id, TaskState::Running).expect("run");
        store.transition(&b.id, TaskState::Succeeded).expect("ok");
        let out = sch.tick().expect("tick2");
        assert!(out.admitted.contains(&c.id));
    }
}
