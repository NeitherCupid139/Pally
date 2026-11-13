//! 集成层：CLI 端到端（一条任务从创建到终态，含审批闸门与恢复）。
//!
//! 覆盖 `docs/TESTING.md` §2.2 的「集成」层定位：**跨模块的真实路径**
//! （store → policy → executor → approval → 事件流），不是单个函数的单测。
//!
//! 口径：全部离线（faux provider），不联网、不需要 Key、不触 macOS 专属连接器。

use std::sync::Arc;

use pally::config::Config;
use pally::engine::LoopEvent;
use pally::runtime::task::TaskState;
use pally::runtime::Runtime;

/// 毫秒时间戳（断言用）。
fn now_ms() -> i64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_millis() as i64)
        .unwrap_or_default()
}

/// 隔离的运行时（独立 data_dir/work_dir）。
fn runtime() -> (Arc<Runtime>, tempfile::TempDir) {
    // 测试一律不碰 Keychain（SecurityAgent 授权弹窗会挂死无头环境，同 contract_api）。
    std::env::set_var("PALLY_SECRET_BACKEND", "memory");
    let tmp = tempfile::tempdir().expect("tempdir");
    let cfg = Config {
        data_dir: tmp.path().join("data"),
        work_dir: tmp.path().join("work"),
        model_provider: "faux".into(),
        ..Config::default()
    };
    std::fs::create_dir_all(&cfg.work_dir).expect("work dir");
    // 幂等用例要读一个真实文件（第一次执行成功才有缓存可比）。
    std::fs::write(cfg.work_dir.join("a.txt"), "hello\n").expect("seed file");
    let rt = Runtime::open(cfg).expect("runtime");
    (Arc::new(rt), tmp)
}

#[tokio::test(flavor = "multi_thread")]
async fn task_runs_to_success_offline() {
    let (rt, _tmp) = runtime();
    let task = rt.create_task("离线任务", None).expect("create");
    let seen = Arc::new(std::sync::Mutex::new(Vec::<String>::new()));
    let sink = Arc::clone(&seen);
    let observer = Arc::new(move |ev: LoopEvent| {
        if let LoopEvent::Message { role, .. } = &ev {
            sink.lock().expect("lock").push(role.clone());
        }
    });
    let done = rt
        .run_task(&task.id, true, observer, None)
        .await
        .expect("run");
    assert_eq!(done.state, TaskState::Succeeded, "离线任务应成功");
    assert!(
        done.result
            .as_deref()
            .unwrap_or_default()
            .contains("离线模式"),
        "产出应是 faux 的离线回复：{:?}",
        done.result
    );

    // 事件流完整：创建 → 运行 → 完成（可回溯）。
    let events = rt.store.events(&task.id, None, None).expect("events");
    let kinds: Vec<String> = events
        .iter()
        .map(|e| e.kind.kind_name().to_string())
        .collect();
    assert!(kinds.contains(&"task_created".to_string()), "{kinds:?}");
    assert!(kinds.contains(&"state_changed".to_string()), "{kinds:?}");
    assert!(
        kinds.iter().filter(|k| *k == "state_changed").count() >= 2,
        "至少两次状态转移（queued→running→succeeded）：{kinds:?}"
    );
}

#[tokio::test(flavor = "multi_thread")]
async fn r2_tool_call_stops_at_approval_gate_and_runs_after_grant() {
    let (rt, _tmp) = runtime();
    // 让 faux 先发一次 R2 工具调用（bash）——会停在审批闸门。
    // 注：faux 脚本在进程内固定，这里直接构造动作走 Executor，
    // 以便断言「闸门 → 批准 → 真正执行」这条完整路径。
    let task = rt.create_task("需要审批", None).expect("create");
    let req = pally::tools::ExecRequest {
        tool: "bash".into(),
        params: serde_json::json!({"command": "echo approved"}),
        resource: "echo approved".into(),
        action: None,
    };
    let outcome = rt.exec_tool(&task.id, req).await.expect("exec");
    let approval_id = match outcome {
        pally::tools::ExecOutcome::WaitingApproval { approval_id, risk } => {
            assert_eq!(risk.as_str(), "R2");
            approval_id
        }
        other => panic!("应停在审批闸门，得到 {other:?}"),
    };
    // 任务必须停在 waiting_approval（不可跳过，NFR-REL-2）。
    let after_gate = rt.store.get_task(&task.id).expect("get").expect("exists");
    assert_eq!(after_gate.state, TaskState::WaitingApproval);

    // 闸门期间不得执行工具。
    let hash = pally::policy::Action::new(
        "shell.exec",
        "echo approved",
        serde_json::json!({"command": "echo approved"}),
    )
    .parameters_hash();
    assert!(
        rt.store
            .find_pending_approval(&task.id, "shell.exec", "echo approved", &hash, now_ms())
            .expect("pending")
            .is_some(),
        "闸门期间应存在待批准的请求"
    );

    // 批准 → 真正执行 → 终态。
    let (tool, outcome) = rt
        .grant_approval(&approval_id)
        .await
        .expect("grant")
        .expect("有执行结果");
    assert_eq!(tool, "bash");
    assert!(
        matches!(outcome, pally::tools::ExecOutcome::Done { .. }),
        "批准后应执行完成：{outcome:?}"
    );
    let after = rt.store.get_task(&task.id).expect("get").expect("exists");
    assert_eq!(after.state, TaskState::Succeeded, "批准后任务成功");
}

#[tokio::test(flavor = "multi_thread")]
async fn unauthorized_tool_is_denied_not_executed() {
    let (rt, _tmp) = runtime();
    let task = rt.create_task("越界读", None).expect("create");
    // 读取工作目录之外的文件 → 策略边界直接拒绝（不可审批放行）。
    let req = pally::tools::ExecRequest {
        tool: "read".into(),
        params: serde_json::json!({"path": "/etc/hosts"}),
        resource: "/etc/hosts".into(),
        action: None,
    };
    let outcome = rt.exec_tool(&task.id, req).await.expect("exec");
    match outcome {
        pally::tools::ExecOutcome::Denied { reason } => {
            assert!(reason.contains("越界"), "应说明越界原因：{reason}");
        }
        other => panic!("应被拒绝，得到 {other:?}"),
    }
    // 被拒的工具不得留下 tool_started 事件（未执行）。
    let events = rt.store.events(&task.id, None, None).expect("events");
    assert!(
        !events.iter().any(|e| e.kind.kind_name() == "tool_started"),
        "被拒的工具不应被执行"
    );
}

#[tokio::test(flavor = "multi_thread")]
async fn idempotent_retry_returns_cached_result() {
    let (rt, _tmp) = runtime();
    let task = rt.create_task("幂等", None).expect("create");
    let req = pally::tools::ExecRequest {
        tool: "read".into(),
        params: serde_json::json!({"path": "a.txt"}),
        resource: "a.txt".into(),
        action: None,
    };
    let first = rt.exec_tool(&task.id, req.clone()).await.expect("exec1");
    let second = rt.exec_tool(&task.id, req).await.expect("exec2");
    match (first, second) {
        (
            pally::tools::ExecOutcome::Done { text: t1, .. },
            pally::tools::ExecOutcome::Done { text: t2, .. },
        ) => assert_eq!(t1, t2, "同幂等键应返回上次结果"),
        (a, b) => panic!("两次执行结果异常：{a:?} / {b:?}"),
    }
}

#[tokio::test(flavor = "multi_thread")]
async fn dag_admission_gates_execution_and_propagates_failure() {
    let (rt, _tmp) = runtime();
    let parent = rt.create_task("父", None).expect("create parent");
    let child = rt.create_task("子", None).expect("create child");
    rt.store
        .add_task_dep(&parent.id, &child.id, "fanout", 1_000)
        .expect("dep");

    // 依赖未满足 → 准入闸门拒绝执行（不进 Loop）。
    let denied = rt
        .run_task(&child.id, true, Arc::new(|_| {}), None)
        .await
        .expect_err("依赖未满足时不应放行");
    assert!(
        denied.to_string().contains("依赖未满足"),
        "应说明依赖未满足：{denied}"
    );
    let child_after = rt.store.get_task(&child.id).expect("get").expect("exists");
    assert_eq!(child_after.state, TaskState::Queued, "被拒后不得推进状态");

    // 父成功 → 子可准入。
    rt.store
        .transition(&parent.id, TaskState::Running)
        .expect("run");
    rt.store
        .transition(&parent.id, TaskState::Succeeded)
        .expect("ok");
    let sch = pally::runtime::scheduler::Scheduler::new(&rt.store);
    assert!(sch.is_admissible(&child.id).expect("adm"));

    // 父失败 → 子被传播为 failed（不自动重试）。
    let parent2 = rt.create_task("父2", None).expect("create parent2");
    let child2 = rt.create_task("子2", None).expect("create child2");
    rt.store
        .add_task_dep(&parent2.id, &child2.id, "fanout", 1_000)
        .expect("dep2");
    rt.store
        .transition(&parent2.id, TaskState::Running)
        .expect("run2");
    rt.store
        .transition(&parent2.id, TaskState::Failed)
        .expect("fail2");
    sch.tick().expect("tick");
    let child2_after = rt.store.get_task(&child2.id).expect("get").expect("exists");
    assert_eq!(child2_after.state, TaskState::Failed);
    assert_eq!(child2_after.last_error.as_deref(), Some("upstream_failed"));
    // 传播可回溯：事件流里有 dependency_propagated。
    let events = rt.store.events(&child2.id, None, None).expect("events");
    assert!(
        events
            .iter()
            .any(|e| e.kind.kind_name() == "dependency_propagated"),
        "传播须留事件"
    );
}
