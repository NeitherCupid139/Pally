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

// ---------- 定时任务（5 段本地时区 Cron 解析与后台 Ticker）----------

#[derive(Debug, Clone)]
struct CronField {
    restricted: bool,
    allowed: Vec<bool>,
}

impl CronField {
    fn parse(raw: &str, min: usize, max: usize, wrap_sunday: bool) -> Result<Self> {
        let trimmed = raw.trim();
        if trimmed.is_empty() {
            return Err(Error::config("Cron 字段不能为空"));
        }
        let mut allowed = vec![false; max + 1];
        for part in trimmed.split(',') {
            let part = part.trim();
            if part.is_empty() {
                return Err(Error::config(format!("Cron 字段格式非法：{raw}")));
            }
            let (range_str, step) = match part.split_once('/') {
                Some((r, s)) => {
                    if s.contains('/') {
                        return Err(Error::config(format!("Cron 步长格式非法：{part}")));
                    }
                    let step: usize = s
                        .parse()
                        .map_err(|_| Error::config(format!("Cron 步长不是有效整数：{part}")))?;
                    if step == 0 {
                        return Err(Error::config("Cron 步长必须大于 0"));
                    }
                    (r.trim(), step)
                }
                None => (part, 1),
            };
            let (start, end) = if range_str == "*" {
                (min, max)
            } else if let Some((a, b)) = range_str.split_once('-') {
                let start: usize = a
                    .trim()
                    .parse()
                    .map_err(|_| Error::config(format!("Cron 范围起点非法：{part}")))?;
                let end: usize = b
                    .trim()
                    .parse()
                    .map_err(|_| Error::config(format!("Cron 范围终点非法：{part}")))?;
                if start < min || end > max || start > end {
                    return Err(Error::config(format!("Cron 范围越界：{part}")));
                }
                (start, end)
            } else {
                let val: usize = range_str
                    .parse()
                    .map_err(|_| Error::config(format!("Cron 数值非法：{part}")))?;
                if val < min || val > max {
                    return Err(Error::config(format!("Cron 数值越界：{part}")));
                }
                (val, val)
            };
            let mut v = start;
            while v <= end {
                let idx = if wrap_sunday && v == 7 { 0 } else { v };
                allowed[idx] = true;
                v += step;
            }
        }
        Ok(Self {
            restricted: trimmed != "*",
            allowed,
        })
    }

    fn contains(&self, value: usize) -> bool {
        self.allowed.get(value).copied().unwrap_or(false)
    }
}

#[derive(Debug, Clone)]
struct CronSchedule {
    minute: CronField,
    hour: CronField,
    dom: CronField,
    month: CronField,
    dow: CronField,
}

impl CronSchedule {
    fn parse(expr: &str) -> Result<Self> {
        let parts: Vec<&str> = expr.split_whitespace().collect();
        if parts.len() != 5 {
            return Err(Error::config(
                "Cron 表达式必须包含 5 段：分 时 日 月 周（例如 0 9 * * 1-5）",
            ));
        }
        let minute = CronField::parse(parts[0], 0, 59, false)?;
        let hour = CronField::parse(parts[1], 0, 23, false)?;
        let dom = CronField::parse(parts[2], 1, 31, false)?;
        let month = CronField::parse(parts[3], 1, 12, false)?;
        let dow = CronField::parse(parts[4], 0, 7, true)?;

        // 防止配置了当月永远不存在的日期（例如 2 月 31 日）。
        if dom.restricted && !dow.restricted {
            let max_days = |m: usize| match m {
                2 => 29,
                4 | 6 | 9 | 11 => 30,
                _ => 31,
            };
            let any_valid =
                (1..=12).any(|m| month.contains(m) && (1..=max_days(m)).any(|d| dom.contains(d)));
            if !any_valid {
                return Err(Error::config("Cron 指定的月份与日期组合在日历上不存在"));
            }
        }

        Ok(Self {
            minute,
            hour,
            dom,
            month,
            dow,
        })
    }

    fn matches(&self, dt: &chrono::DateTime<chrono::Local>) -> bool {
        use chrono::{Datelike, Timelike};
        if !self.minute.contains(dt.minute() as usize)
            || !self.hour.contains(dt.hour() as usize)
            || !self.month.contains(dt.month() as usize)
        {
            return false;
        }
        let dom_ok = self.dom.contains(dt.day() as usize);
        let dow_ok = self
            .dow
            .contains(dt.weekday().num_days_from_sunday() as usize);
        if self.dom.restricted && self.dow.restricted {
            dom_ok || dow_ok
        } else {
            dom_ok && dow_ok
        }
    }
}

/// 校验 5 段式 Cron 表达式（分 时 日 月 周）。
pub fn validate_cron(expr: &str) -> Result<()> {
    CronSchedule::parse(expr).map(|_| ())
}

/// 计算 `after_ms` 之后下一次命中的本地整分钟时间戳（毫秒）。
pub fn next_fire_ms(expr: &str, after_ms: i64) -> Result<i64> {
    let schedule = CronSchedule::parse(expr)?;
    let start_min = after_ms.div_euclid(60_000) + 1;
    // 最多扫描 366 天，足够覆盖绝大多数定期任务；如闰日 2/29 再多给 4 年兜底。
    let max_mins = 4 * 366 * 24 * 60;
    for offset in 0..max_mins {
        let ts_secs = (start_min + offset) * 60;
        let Some(utc) = chrono::DateTime::from_timestamp(ts_secs, 0) else {
            continue;
        };
        let local = utc.with_timezone(&chrono::Local);
        if schedule.matches(&local) {
            return Ok(ts_secs * 1000);
        }
    }
    Err(Error::config("Cron 表达式在可预见周期内没有可触发时间"))
}

/// 启动定时任务后台轮询器（每 30 秒检查一次到期任务并投递进运行时）。
pub fn spawn_cron_ticker(rt: std::sync::Arc<crate::runtime::Runtime>) {
    tokio::spawn(async move {
        let mut ticker = tokio::time::interval(std::time::Duration::from_secs(30));
        ticker.set_missed_tick_behavior(tokio::time::MissedTickBehavior::Skip);
        loop {
            ticker.tick().await;
            let now_ms = crate::util::now_ms();
            let store = rt.store.clone();
            let due =
                match tokio::task::spawn_blocking(move || store.list_due_scheduled_tasks(now_ms))
                    .await
                {
                    Ok(Ok(rows)) => rows,
                    Ok(Err(e)) => {
                        tracing::warn!(target: "pally::cron", "读取到期定时任务失败：{e}");
                        continue;
                    }
                    Err(e) => {
                        tracing::warn!(target: "pally::cron", "定时任务后台读取异常：{e}");
                        continue;
                    }
                };
            for job in due {
                let next_run = next_fire_ms(&job.cron_expr, now_ms).ok();
                let title = match job.bot_id.as_deref().filter(|b| !b.is_empty()) {
                    Some(bot_id) => format!("bot:{bot_id}:[定时] {}", job.title),
                    None => format!("[定时] {}", job.title),
                };
                match rt.create_task(&job.prompt, Some(&title)) {
                    Ok(task) => {
                        let store = rt.store.clone();
                        let job_id = job.id.clone();
                        let fired_task_id = task.id.clone();
                        match tokio::task::spawn_blocking(move || {
                            store.mark_scheduled_task_fired(
                                &job_id,
                                now_ms,
                                next_run,
                                &fired_task_id,
                            )
                        })
                        .await
                        {
                            Ok(Ok(())) => {}
                            Ok(Err(e)) => {
                                tracing::warn!(target: "pally::cron", schedule = %job.id, "记录定时触发失败：{e}");
                            }
                            Err(e) => {
                                tracing::warn!(target: "pally::cron", schedule = %job.id, "记录定时触发线程异常：{e}");
                            }
                        }
                        let rt2 = std::sync::Arc::clone(&rt);
                        let task_id = task.id.clone();
                        let offline = rt2.is_offline();
                        let observer = rt2.loop_observer(&task_id);
                        tokio::spawn(async move {
                            if let Err(e) = rt2.run_task(&task_id, offline, observer, None).await {
                                tracing::warn!(target: "pally::cron", task = %task_id, "定时任务执行失败：{e}");
                            }
                        });
                    }
                    Err(e) => {
                        tracing::warn!(target: "pally::cron", schedule = %job.id, "创建定时任务实例失败：{e}");
                        // 推进下一次触发时间，避免因配额或配置问题每 30s 重复告警。
                        let _ = rt
                            .store
                            .mark_scheduled_task_fired(&job.id, now_ms, next_run, "");
                    }
                }
            }
        }
    });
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

    #[test]
    fn cron_validates_expressions_and_computes_next_fire() {
        use chrono::Datelike;
        use chrono::Timelike;

        assert!(validate_cron("* * * * *").is_ok());
        assert!(validate_cron("0 9 * * 1-5").is_ok());
        assert!(validate_cron("*/15 * * * *").is_ok());
        assert!(validate_cron("0 18 * * 5").is_ok());
        assert!(validate_cron("0 8 * * 7").is_ok());

        assert!(validate_cron("* * *").is_err());
        assert!(validate_cron("60 * * * *").is_err());
        assert!(validate_cron("*/0 * * * *").is_err());
        assert!(validate_cron("0 0 31 2 *").is_err());

        let now_ms = crate::util::now_ms();

        let next_min = next_fire_ms("* * * * *", now_ms).expect("every minute");
        assert!(next_min > now_ms && next_min <= now_ms + 60_000);
        assert_eq!(next_min % 60_000, 0);

        let next_quarter = next_fire_ms("*/15 * * * *", now_ms).expect("every 15 mins");
        let dt_q = chrono::DateTime::from_timestamp(next_quarter / 1000, 0)
            .unwrap()
            .with_timezone(&chrono::Local);
        assert_eq!(dt_q.minute() % 15, 0);

        let next_weekday = next_fire_ms("0 9 * * 1-5", now_ms).expect("weekdays 9am");
        let dt_w = chrono::DateTime::from_timestamp(next_weekday / 1000, 0)
            .unwrap()
            .with_timezone(&chrono::Local);
        assert_eq!(dt_w.hour(), 9);
        assert_eq!(dt_w.minute(), 0);
        assert!(matches!(dt_w.weekday().num_days_from_monday(), 0..=4));

        let next_fri = next_fire_ms("0 18 * * 5", now_ms).expect("friday 6pm");
        let dt_f = chrono::DateTime::from_timestamp(next_fri / 1000, 0)
            .unwrap()
            .with_timezone(&chrono::Local);
        assert_eq!(dt_f.hour(), 18);
        assert_eq!(dt_f.minute(), 0);
        assert_eq!(dt_f.weekday(), chrono::Weekday::Fri);
    }
}
