#![cfg(unix)]

//! REST → Runtime collaboration cancellation path. The faux provider asks the
//! built-in shell tool to sleep so the test can cancel a real active Run.

use std::{sync::Arc, time::Duration};

use pally::{
    collaboration::LOCAL_OWNER_ID,
    config::Config,
    runtime::{run::RunState, task::TaskState, Runtime},
};
use serde_json::Value;

async fn serve() -> (Arc<Runtime>, String, tempfile::TempDir) {
    std::env::set_var("PALLY_SECRET_BACKEND", "memory");
    let tmp = tempfile::tempdir().expect("tempdir");
    let cfg = Config {
        data_dir: tmp.path().join("data"),
        work_dir: tmp.path().join("work"),
        bind: "127.0.0.1:0".into(),
        model_provider: "faux".into(),
        ..Config::default()
    };
    std::fs::create_dir_all(&cfg.work_dir).expect("work dir");
    let runtime = Arc::new(Runtime::open(cfg).expect("runtime"));
    let server = pally::api::server::Server::new(Arc::clone(&runtime)).with_offline(true);
    let probe = tokio::net::TcpListener::bind("127.0.0.1:0")
        .await
        .expect("probe");
    let addr = probe.local_addr().expect("addr");
    drop(probe);
    tokio::spawn(async move {
        let _ = server.serve(&addr.to_string()).await;
    });
    for _ in 0..50 {
        if tokio::net::TcpStream::connect(addr).await.is_ok() {
            break;
        }
        tokio::time::sleep(Duration::from_millis(20)).await;
    }
    (runtime, addr.to_string(), tmp)
}

async fn http(
    addr: &str,
    method: &str,
    path: &str,
    token: &str,
    body: Option<&Value>,
    native: bool,
) -> (u16, Value) {
    let client = reqwest::Client::new();
    let method = reqwest::Method::from_bytes(method.as_bytes()).expect("method");
    let mut request = client
        .request(method, format!("http://{addr}{path}"))
        .header("x-pally-token", token)
        .header("content-type", "application/json");
    if native {
        request = request.header("x-pally-native", "1");
    }
    let response = match body {
        Some(body) => request.json(body).send().await.expect("send"),
        None => request.send().await.expect("send"),
    };
    let status = response.status().as_u16();
    let text = response.text().await.expect("read response");
    let body = serde_json::from_str(&text).unwrap_or_else(|_| Value::String(text));
    (status, body)
}

#[tokio::test(flavor = "multi_thread")]
async fn collaboration_cancel_stops_active_run_through_rest() {
    // This is a standalone test binary so the faux script cannot affect the
    // parallel contract_api tests. The command is harmless and runs only locally.
    std::env::set_var("PALLY_FAUX_TOOL", "bash");
    std::env::set_var("PALLY_FAUX_TOOL_ARGS", r#"{"command":"sleep 3"}"#);
    std::env::set_var("PALLY_FAUX_STEPS", "1");
    std::env::set_var("PALLY_FAUX_TEXT", "finished");

    let (runtime, addr, tmp) = serve().await;
    let token = runtime.instance_token.clone();

    // R2 is explicitly opened only for this local test so the fixed faux bash
    // call can run without an approval pause.
    let (status, mode) = http(
        &addr,
        "POST",
        "/v1/policy/mode",
        &token,
        Some(&serde_json::json!({"mode": "allow_all"})),
        true,
    )
    .await;
    assert_eq!(status, 200, "{mode}");

    runtime
        .store
        .agent_register("cancel-e2e-agent", "Cancel E2E")
        .expect("register assistant");
    let group = runtime
        .collaboration
        .create_group(
            LOCAL_OWNER_ID,
            "cancel-e2e",
            &["cancel-e2e-agent".into()],
            "cancel-e2e-group-key",
        )
        .expect("create group");
    let group_id = group["id"].as_str().expect("group id");
    let message = runtime
        .collaboration
        .send_message(
            LOCAL_OWNER_ID,
            group_id,
            "Run the harmless local delay for cancellation coverage.",
            &[],
            "cancel-e2e-message-key",
        )
        .expect("send message");
    let message_id = message["messageId"].as_str().expect("message id");

    // Smoke each dynamic Axum route and require handler-shaped JSON, not the fallback 404.
    let (status, group_view) = http(
        &addr,
        "GET",
        &format!("/v1/collaboration/groups/{group_id}"),
        &token,
        None,
        false,
    )
    .await;
    assert_eq!(status, 200, "group route: {group_view}");
    let (status, messages) = http(
        &addr,
        "GET",
        &format!("/v1/collaboration/groups/{group_id}/messages"),
        &token,
        None,
        false,
    )
    .await;
    assert_eq!(status, 200, "messages GET route: {messages}");
    let (status, sent) = http(
        &addr,
        "POST",
        &format!("/v1/collaboration/groups/{group_id}/messages"),
        &token,
        Some(&serde_json::json!({
            "schema_version": 3,
            "body": "dynamic route smoke",
            "attachmentIds": [],
            "idempotencyKey": "cancel-e2e-route-message-key"
        })),
        false,
    )
    .await;
    assert_eq!(status, 200, "messages POST route: {sent}");
    let (status, tasks) = http(
        &addr,
        "GET",
        &format!("/v1/collaboration/groups/{group_id}/tasks"),
        &token,
        None,
        false,
    )
    .await;
    assert_eq!(status, 200, "tasks route: {tasks}");

    let (status, preview) = http(
        &addr,
        "POST",
        "/v1/collaboration/context/preview",
        &token,
        Some(&serde_json::json!({
            "schema_version": 3,
            "groupId": group_id,
            "recipientAgentId": "cancel-e2e-agent",
            "messageIds": [message_id],
            "attachmentIds": [],
            "requestedActions": ["read_context"]
        })),
        false,
    )
    .await;
    assert_eq!(status, 200, "{preview}");
    let preview_id = preview["data"]["previewId"].as_str().expect("preview id");

    let (status, assignment) = http(
        &addr,
        "POST",
        "/v1/collaboration/assignments",
        &token,
        Some(&serde_json::json!({
            "schema_version": 3,
            "groupId": group_id,
            "title": "cancel-e2e",
            "recipientAgentId": "cancel-e2e-agent",
            "previewId": preview_id,
            "idempotencyKey": "cancel-e2e-assignment-key"
        })),
        false,
    )
    .await;
    assert_eq!(status, 200, "{assignment}");
    let assignment_id = assignment["data"]["assignmentId"]
        .as_str()
        .expect("assignment id");
    let context_bundle_id = assignment["data"]["contextBundleId"]
        .as_str()
        .expect("context bundle id");
    let db = rusqlite::Connection::open(tmp.path().join("data/pally.db"))
        .expect("open runtime database for assertions");
    db.busy_timeout(Duration::from_secs(5))
        .expect("set test database busy timeout");

    let (status, declined) = http(
        &addr,
        "POST",
        "/v1/collaboration/assignments/missing-assignment/decline",
        &token,
        Some(&serde_json::json!({
            "schema_version": 3,
            "idempotencyKey": "cancel-e2e-route-decline-key"
        })),
        false,
    )
    .await;
    assert_eq!(status, 200, "decline route: {declined}");
    let (status, delegated) = http(
        &addr,
        "POST",
        &format!("/v1/collaboration/assignments/{assignment_id}/delegate"),
        &token,
        Some(&serde_json::json!({
            "schema_version": 3,
            "groupId": group_id,
            "title": "route smoke",
            "recipientAgentId": "cancel-e2e-agent",
            "previewId": "missing-preview",
            "idempotencyKey": "cancel-e2e-route-delegate-key"
        })),
        false,
    )
    .await;
    assert_eq!(
        status, 409,
        "delegate route must reach stale-preview handler: {delegated}"
    );
    assert_eq!(delegated["error"]["code"], "preview_stale");
    let (status, cancel_route) = http(
        &addr,
        "POST",
        "/v1/collaboration/assignments/missing-assignment/cancel",
        &token,
        Some(&serde_json::json!({
            "schema_version": 3,
            "groupId": group_id,
            "idempotencyKey": "cancel-e2e-route-cancel-key"
        })),
        false,
    )
    .await;
    assert_eq!(status, 200, "cancel route: {cancel_route}");

    db.execute_batch(
        "CREATE TRIGGER fail_assignment_run_link
         BEFORE UPDATE OF run_id ON collab_assignments
         WHEN NEW.run_id IS NOT NULL
         BEGIN SELECT RAISE(ABORT, 'simulated assignment.run_id write failure'); END;",
    )
    .expect("inject assignment.run_id write failure");
    let (status, link_failure) = http(
        &addr,
        "POST",
        &format!("/v1/collaboration/assignments/{assignment_id}/accept"),
        &token,
        Some(&serde_json::json!({
            "schema_version": 3,
            "idempotencyKey": "cancel-e2e-accept-key"
        })),
        false,
    )
    .await;
    assert_ne!(
        status, 200,
        "accept must not succeed without assignment.run_id: {link_failure}"
    );
    assert_eq!(
        link_failure["status"], "err",
        "link write failure: {link_failure}"
    );
    let task_id_before_retry: String = db
        .query_row(
            "SELECT task_id FROM collab_assignments WHERE id=?1",
            [assignment_id],
            |row| row.get(0),
        )
        .expect("reserved task id after link failure");
    let source_run_id: String = db
        .query_row(
            "SELECT run_id FROM collab_assignment_runs WHERE assignment_id=?1",
            [assignment_id],
            |row| row.get(0),
        )
        .expect("durable Run source after link failure");
    let unlinked_run_id: Option<String> = db
        .query_row(
            "SELECT run_id FROM collab_assignments WHERE id=?1",
            [assignment_id],
            |row| row.get(0),
        )
        .expect("assignment run_id after injected failure");
    assert_eq!(unlinked_run_id, None);
    let run_count_before_retry: i64 = db
        .query_row(
            "SELECT COUNT(*) FROM runs WHERE task_id=?1",
            [&task_id_before_retry],
            |row| row.get(0),
        )
        .expect("Run count before retry");
    assert_eq!(
        run_count_before_retry, 1,
        "failed link must leave one recoverable Run"
    );

    let (status, recoverable_view) = http(
        &addr,
        "GET",
        &format!("/v1/collaboration/groups/{group_id}/tasks"),
        &token,
        None,
        false,
    )
    .await;
    assert_eq!(
        status, 200,
        "recoverable assignment view: {recoverable_view}"
    );
    let recoverable_assignment = recoverable_view["data"]["items"]
        .as_array()
        .expect("recoverable assignment list")
        .iter()
        .find(|item| item["id"].as_str() == Some(assignment_id))
        .expect("recoverable assignment");
    assert_eq!(
        recoverable_assignment["runId"].as_str(),
        Some(source_run_id.as_str())
    );
    assert_eq!(recoverable_assignment["runStatus"], "queued");
    db.execute_batch("DROP TRIGGER fail_assignment_run_link;")
        .expect("remove injected assignment.run_id failure");

    let (status, accepted) = http(
        &addr,
        "POST",
        &format!("/v1/collaboration/assignments/{assignment_id}/accept"),
        &token,
        Some(&serde_json::json!({
            "schema_version": 3,
            "idempotencyKey": "cancel-e2e-accept-key"
        })),
        false,
    )
    .await;
    assert_eq!(
        status, 200,
        "POST /v1/collaboration/assignments/{assignment_id}/accept: {accepted}"
    );
    let task_id = accepted["data"]["taskId"]
        .as_str()
        .expect("task id")
        .to_string();
    assert_eq!(task_id, task_id_before_retry);
    assert_eq!(
        accepted["data"]["runId"].as_str(),
        Some(source_run_id.as_str())
    );
    assert_eq!(accepted["data"]["runStatus"], "queued");
    let run_count_after_retry: i64 = db
        .query_row(
            "SELECT COUNT(*) FROM runs WHERE task_id=?1",
            [&task_id],
            |row| row.get(0),
        )
        .expect("Run count after retry");
    assert_eq!(
        run_count_after_retry, 1,
        "accept retry must reuse the source Run"
    );
    let linked_run_id: Option<String> = db
        .query_row(
            "SELECT run_id FROM collab_assignments WHERE id=?1",
            [assignment_id],
            |row| row.get(0),
        )
        .expect("assignment.run_id after retry");
    assert_eq!(linked_run_id.as_deref(), Some(source_run_id.as_str()));
    let source_mapping_count: i64 = db
        .query_row(
            "SELECT COUNT(*) FROM collab_assignment_runs WHERE assignment_id=?1",
            [assignment_id],
            |row| row.get(0),
        )
        .expect("assignment Run source count");
    assert_eq!(source_mapping_count, 1);
    assert!(
        runtime
            .store
            .get_task(&task_id)
            .expect("task read immediately after accept")
            .is_some(),
        "accept response must refer to a persisted task: {accepted}"
    );
    let (status, assignments) = http(
        &addr,
        "GET",
        &format!("/v1/collaboration/groups/{group_id}/tasks"),
        &token,
        None,
        false,
    )
    .await;
    assert_eq!(status, 200, "assignment lookup: {assignments}");
    let linked = assignments["data"]["items"]
        .as_array()
        .expect("assignment list")
        .iter()
        .find(|item| item["id"].as_str() == Some(assignment_id))
        .expect("assignment view");
    let run_id = linked["runId"].as_str().expect("linked run id").to_string();
    assert_eq!(run_id, source_run_id);
    assert_eq!(
        accepted["data"]["assignmentId"].as_str(),
        Some(assignment_id)
    );
    assert_eq!(accepted["data"]["runId"].as_str(), Some(run_id.as_str()));
    assert_eq!(accepted["data"]["runStatus"], "queued");
    assert!(
        matches!(linked["runStatus"].as_str(), Some("queued" | "running")),
        "assignment view must reflect queued or active Run: {linked}"
    );
    assert_ne!(assignment_id, run_id);
    assert_ne!(task_id, run_id);

    let (status, replayed) = http(
        &addr,
        "POST",
        &format!("/v1/collaboration/assignments/{assignment_id}/accept"),
        &token,
        Some(&serde_json::json!({
            "schema_version": 3,
            "idempotencyKey": "cancel-e2e-accept-key"
        })),
        false,
    )
    .await;
    assert_eq!(status, 200, "idempotent accept replay: {replayed}");
    assert_eq!(replayed["data"]["taskId"].as_str(), Some(task_id.as_str()));
    assert_eq!(replayed["data"]["runId"].as_str(), Some(run_id.as_str()));
    assert!(
        matches!(
            replayed["data"]["runStatus"].as_str(),
            Some("queued" | "running")
        ),
        "accept replay must return the persisted Run state: {replayed}"
    );
    assert_eq!(
        runtime
            .store
            .latest_run(&task_id)
            .expect("latest Run after replay")
            .expect("Run after replay")
            .id,
        run_id
    );

    // Wait until the active Run has selected a step, then let the runner enter
    // the tool briefly before issuing REST cancellation.
    tokio::time::timeout(Duration::from_secs(5), async {
        loop {
            if runtime.task_has_active_run(&task_id) {
                if let Some(run) = runtime.store.get_run(&run_id).expect("linked Run") {
                    if run.state == RunState::Running && run.current_step_id.is_some() {
                        break;
                    }
                }
            }
            tokio::time::sleep(Duration::from_millis(10)).await;
        }
    })
    .await
    .unwrap_or_else(|_| {
        let task_state = runtime
            .store
            .get_task(&task_id)
            .expect("task read after run timeout")
            .map(|task| task.state);
        let linked_run = runtime
            .store
            .get_run(&run_id)
            .expect("linked Run read after timeout")
            .map(|run| (run.state, run.current_step_id));
        panic!("faux bash step did not become active; assignment_id={assignment_id}, run_id={run_id}, accept_response={accepted}, task_state={task_state:?}, linked_run={linked_run:?}");
    });
    tokio::time::sleep(Duration::from_millis(50)).await;

    let started = std::time::Instant::now();
    let (status, cancelled) = http(
        &addr,
        "POST",
        &format!("/v1/collaboration/assignments/{assignment_id}/cancel"),
        &token,
        Some(&serde_json::json!({
            "schema_version": 3,
            "groupId": group_id,
            "idempotencyKey": "cancel-e2e-cancel-key"
        })),
        false,
    )
    .await;
    assert_eq!(status, 200, "{cancelled}");
    assert_eq!(
        cancelled["data"]["status"], "cancel_requested",
        "active Run cancellation must await runner confirmation"
    );
    assert_eq!(
        cancelled["data"]["assignmentId"].as_str(),
        Some(assignment_id)
    );
    assert_eq!(cancelled["data"]["runId"].as_str(), Some(run_id.as_str()));
    assert_eq!(cancelled["data"]["runStatus"], "running");

    tokio::time::timeout(Duration::from_secs(6), async {
        loop {
            let run = runtime
                .store
                .get_run(&run_id)
                .expect("linked Run read")
                .expect("linked Run");
            let task = runtime
                .store
                .get_task(&task_id)
                .expect("task read")
                .expect("task");
            let bundle_status: String = db
                .query_row(
                    "SELECT status FROM collab_context_bundles WHERE id=?1",
                    [context_bundle_id],
                    |row| row.get(0),
                )
                .expect("context bundle status");
            let assignment_status: String = db
                .query_row(
                    "SELECT status FROM collab_assignments WHERE id=?1",
                    [assignment_id],
                    |row| row.get(0),
                )
                .expect("assignment status");
            if run.id == run_id
                && run.state == RunState::Cancelled
                && task.state == TaskState::Cancelled
                && bundle_status == "revoked"
                && assignment_status == "cancelled"
            {
                break;
            }
            tokio::time::sleep(Duration::from_millis(20)).await;
        }
    })
    .await
    .expect("REST cancel must stop the active Runtime Run");
    assert!(
        started.elapsed() < Duration::from_secs(3),
        "cancel should interrupt the sleeping tool promptly"
    );

    let group = runtime
        .collaboration
        .get_group(LOCAL_OWNER_ID, group_id)
        .expect("read group");
    assert_eq!(group["tasks"][0]["id"].as_str(), Some(assignment_id));
    assert_eq!(group["tasks"][0]["runId"].as_str(), Some(run_id.as_str()));
    assert_eq!(group["tasks"][0]["runStatus"], "cancelled");
    assert_eq!(group["tasks"][0]["status"], "cancelled");
    assert_eq!(group["tasks"][0]["contextAccess"], "revoked");
    let assignment_status: String = db
        .query_row(
            "SELECT status FROM collab_assignments WHERE id=?1",
            [assignment_id],
            |row| row.get(0),
        )
        .expect("final assignment status");
    assert_eq!(assignment_status, "cancelled");
    let bundle_status: String = db
        .query_row(
            "SELECT status FROM collab_context_bundles WHERE id=?1",
            [context_bundle_id],
            |row| row.get(0),
        )
        .expect("context bundle status");
    assert_eq!(bundle_status, "revoked");

    let (status, final_assignments) = http(
        &addr,
        "GET",
        &format!("/v1/collaboration/groups/{group_id}/tasks"),
        &token,
        None,
        false,
    )
    .await;
    assert_eq!(status, 200, "final assignment lookup: {final_assignments}");
    let final_assignment = final_assignments["data"]["items"]
        .as_array()
        .expect("final assignment list")
        .iter()
        .find(|item| item["id"].as_str() == Some(assignment_id))
        .expect("final assignment view");
    assert_eq!(final_assignment["runId"].as_str(), Some(run_id.as_str()));
    assert_eq!(final_assignment["runStatus"], "cancelled");

    let (status, event_page) = http(
        &addr,
        "GET",
        &format!("/v1/collaboration/events?after=0&group_id={group_id}"),
        &token,
        None,
        false,
    )
    .await;
    assert_eq!(status, 200, "event backfill: {event_page}");
    let event_types: Vec<_> = event_page["data"]
        .as_array()
        .expect("event list")
        .iter()
        .filter_map(|event| event["type"].as_str())
        .collect();
    assert!(event_types.contains(&"assignment.cancel_requested"));
    assert!(event_types.contains(&"context.revoked"));
    assert!(event_types.contains(&"assignment.status_changed"));
    let run = runtime
        .store
        .get_run(&run_id)
        .expect("linked Run read")
        .expect("linked Run");
    assert_eq!(run.state, RunState::Cancelled);
    let task = runtime
        .store
        .get_task(&task_id)
        .expect("task read")
        .expect("task");
    assert_eq!(task.state, TaskState::Cancelled);
}
