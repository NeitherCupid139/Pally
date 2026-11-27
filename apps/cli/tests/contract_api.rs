//! 契约层：Typed Client API v1 的请求/响应形状与错误码。
//!
//! 覆盖 `docs/TESTING.md` §2.2 的「契约」层定位——**接口形状**是跨端契约
//! （`shared/ui` 与壳都按它写），一旦漂移就是静默破窗。这里对**信封结构**、
//! **错误码**、**必填字段**做断言（`pally contract` 输出的 TS 骨架同步核对）。

use std::sync::Arc;

use pally::config::Config;
use pally::runtime::Runtime;

/// 隔离运行时 + 它的 IPC 服务（绑 127.0.0.1:0）。
async fn serve() -> (Arc<Runtime>, String, tempfile::TempDir) {
    serve_with(false).await
}

/// 同 [`serve`]，但可开启离线模式（`pally serve --offline` 的等价物）。
async fn serve_with(offline: bool) -> (Arc<Runtime>, String, tempfile::TempDir) {
    // 测试一律不碰 Keychain：create_task 的权益判定会读账户会话，真 Keychain
    // 对新签名的 dev 二进制会弹 SecurityAgent 授权框，无头 / 无人值守时整条
    // 测试挂死（securityd 让后续访问排队等弹窗）。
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
    let rt = Arc::new(Runtime::open(cfg.clone()).expect("runtime"));
    let server = pally::api::server::Server::new(Arc::clone(&rt)).with_offline(offline);
    // serve 阻塞到进程结束——放到后台任务，另起一个探针绑固定端口拿地址。
    // 做法：先绑 127.0.0.1:0 拿到端口，再让 server 绑它（避免端口竞态）。
    let probe = tokio::net::TcpListener::bind("127.0.0.1:0")
        .await
        .expect("probe");
    let addr = probe.local_addr().expect("addr");
    drop(probe);
    tokio::spawn(async move {
        let _ = server.serve(&addr.to_string()).await;
    });
    // 等监听就绪（最多 50 次 × 20ms）。
    for _ in 0..50 {
        if tokio::net::TcpStream::connect(addr).await.is_ok() {
            break;
        }
        tokio::time::sleep(std::time::Duration::from_millis(20)).await;
    }
    (rt, addr.to_string(), tmp)
}

/// 极简 HTTP 客户端（只发 POST/GET，够契约断言用）。
async fn http(
    addr: &str,
    method: &str,
    path: &str,
    token: &str,
    body: Option<&serde_json::Value>,
    native: bool,
) -> (u16, serde_json::Value) {
    let url = format!("http://{addr}{path}");
    let client = reqwest::Client::new();
    let m = reqwest::Method::from_bytes(method.as_bytes()).expect("method");
    let mut req = client
        .request(m, &url)
        .header("x-pally-token", token)
        .header("content-type", "application/json");
    if native {
        req = req.header("x-pally-native", "1");
    }
    let resp = match body {
        Some(b) => req.json(b).send().await.expect("send"),
        None => req.send().await.expect("send"),
    };
    let status = resp.status().as_u16();
    let text = resp.text().await.expect("text");
    // 提取器级失败（缺必填字段）返回纯文本；handler 级失败返回 JSON 信封。
    let v: serde_json::Value = serde_json::from_str(&text).unwrap_or(serde_json::Value::Null);
    (status, v)
}

#[tokio::test(flavor = "multi_thread")]
async fn policy_mode_is_native_only_and_persists() {
    let (rt, addr, _tmp) = serve().await;
    let token = rt.instance_token.clone();

    // 原生头是纵深防御：模块拿不到它。
    let (status, v) = http(&addr, "GET", "/v1/policy/mode", &token, None, false).await;
    assert_eq!(status, 403);
    assert_eq!(v["error"]["code"], "native_only");

    let (status, v) = http(&addr, "GET", "/v1/policy/mode", &token, None, true).await;
    assert_eq!(status, 200);
    assert_eq!(v["data"]["mode"], "allow_all");

    let (status, v) = http(
        &addr,
        "POST",
        "/v1/policy/mode",
        &token,
        Some(&serde_json::json!({ "mode": "ask" })),
        true,
    )
    .await;
    assert_eq!(status, 200);
    assert_eq!(v["data"]["mode"], "ask");
    assert_eq!(rt.approval_mode().as_str(), "ask");
    let saved =
        std::fs::read_to_string(rt.config.data_dir.join("config.toml")).expect("config saved");
    assert!(saved.contains("approval_mode = \"ask\""), "{saved}");

    let (status, v) = http(
        &addr,
        "POST",
        "/v1/policy/mode",
        &token,
        Some(&serde_json::json!({ "mode": "everything" })),
        true,
    )
    .await;
    assert_eq!(status, 400);
    assert!(v["error"]["message"]
        .as_str()
        .unwrap_or("")
        .contains("审批模式"));
}

#[tokio::test(flavor = "multi_thread")]
async fn response_envelope_shape_is_stable() {
    let (rt, addr, _tmp) = serve().await;
    let token = rt.instance_token.clone();
    let (status, v) = http(&addr, "GET", "/v1/health", &token, None, false).await;
    assert_eq!(status, 200);
    // 信封：{ status, data, schema_version }。
    assert_eq!(v["status"], "ok");
    // 信封版本＝契约主版本（v4：删除语音识别族后升版）。
    assert_eq!(v["schema_version"], 4);
    assert!(v["data"]["contract_version"].is_number());
    assert!(v["data"]["tasks"].is_number());
    // **不得**有多余顶层字段（加法契约：客户端按固定形状读）。
    let obj = v.as_object().expect("object");
    let mut keys: Vec<&str> = obj.keys().map(String::as_str).collect();
    keys.sort();
    assert_eq!(
        keys,
        vec!["data", "schema_version", "status"],
        "信封字段固定"
    );
}

#[tokio::test(flavor = "multi_thread")]
async fn error_envelope_shape_and_code_are_stable() {
    let (rt, addr, _tmp) = serve().await;
    let token = rt.instance_token.clone();

    // 缺 token → 401 unauthorized。
    let (status, v) = http(&addr, "GET", "/v1/health", "", None, false).await;
    assert_eq!(status, 401);
    assert_eq!(v["status"], "err");
    assert_eq!(v["error"]["code"], "unauthorized");
    assert_eq!(v["error"]["retryable"], false);
    assert!(v["error"]["message"].is_string());
    let obj = v.as_object().expect("object");
    let mut keys: Vec<&str> = obj.keys().map(String::as_str).collect();
    keys.sort();
    assert_eq!(
        keys,
        vec!["error", "schema_version", "status"],
        "错误信封字段固定"
    );

    // 原生专用端点缺头 → 403 native_only。
    let body = serde_json::json!({"schema_version": 3, "id": "x", "decision": "accept"});
    let (status, v) = http(
        &addr,
        "POST",
        "/v1/suggest/decide",
        &token,
        Some(&body),
        false,
    )
    .await;
    assert_eq!(status, 403);
    assert_eq!(v["error"]["code"], "native_only");

    // 字段缺失 → 422（axum 提取器失败；响应体是纯文本，不是 JSON 信封——
    // 这是框架级行为，handler 无法介入；客户端按状态码处理）。
    let bad = serde_json::json!({"schema_version": 3});
    let (status, _) = http(&addr, "POST", "/v1/task/create", &token, Some(&bad), false).await;
    assert_eq!(status, 422, "缺必填字段应 422");
}

#[tokio::test(flavor = "multi_thread")]
async fn task_view_shape_matches_contract() {
    let (rt, addr, _tmp) = serve().await;
    let token = rt.instance_token.clone();
    let body = serde_json::json!({"schema_version": 3, "prompt": "契约测试", "title": "契约"});
    let (status, v) = http(&addr, "POST", "/v1/task/create", &token, Some(&body), false).await;
    assert_eq!(status, 200);
    let t = &v["data"]["task"];
    for field in ["id", "title", "state", "seq", "created_at", "updated_at"] {
        assert!(
            t[field].is_string() || t[field].is_number(),
            "task 缺字段 {field}: {t}"
        );
    }
    assert_eq!(t["title"], "契约");
    assert_eq!(t["state"], "queued");
    // 状态取值必须是契约枚举内的一个。
    let state = t["state"].as_str().expect("state");
    assert!(
        [
            "queued",
            "running",
            "waiting_approval",
            "succeeded",
            "failed",
            "cancelled",
            "timed_out",
            "rejected",
            "interrupted"
        ]
        .contains(&state),
        "未知状态值：{state}"
    );
}

#[tokio::test(flavor = "multi_thread")]
async fn contract_skeleton_lists_current_endpoints() {
    // `pally contract` 输出的 TS 骨架必须与实际路由一致（防止文档漂移）。
    let skeleton = pally::api::server::contract_skeleton();
    for path in [
        "/v1/health",
        "/v1/task/create",
        "/v1/task/run",
        "/v1/task/list",
        "/v1/task/cancel",
        "/v1/task/resume",
        "/v1/task/abandon",
        "/v1/audit/list",
        "/v1/sync/events",
        "/v1/sync/ack",
        "/v1/suggest/list",
        "/v1/suggest/decide",
        "/v1/usage",
        "/v1/approval/list",
        "/v1/approval/decide",
        "/v1/ask/pending",
        "/v1/ask/answer",
        "/v1/secret/status",
        "/v1/device/register",
        "/v1/device/heartbeat",
        "/v1/device/pubkey",
        "/v1/federation/send",
        "/v1/federation/inbox",
        "/v1/resources",
        "/v1/deliverables",
        "/v1/craft",
        "/v1/craft/bundle",
        "/v1/connectors",
        "/v1/model/profiles",
        "/v1/mcp/servers",
        "/v1/mcp/server/save",
        "/v1/mcp/server/remove",
        "/v1/mcp/test",
        "/v1/skills",
        "/v1/skills/save",
        "/v1/skills/remove",
        "/v1/skills/toggle",
        "/v1/agents/register",
        "/v1/memory/list",
        "/v1/memory/migrate",
        "/v1/import/scan",
        "/v1/import/apply",
    ] {
        assert!(skeleton.contains(path), "契约骨架缺端点 {path}");
    }
}

#[tokio::test(flavor = "multi_thread")]
async fn memory_create_writes_to_current_agent() {
    // 记忆页「写一条」：归属服务端当前会话的助理（请求体的 agent_id 不授权跨助理），
    // 同内容幂等，疑似敏感内容拒。
    let (rt, addr, _tmp) = serve().await;
    let token = rt.instance_token.clone();
    let (status, v) = http(
        &addr,
        "POST",
        "/v1/agents/register",
        &token,
        Some(
            &serde_json::json!({ "schema_version": 3, "agent_id": "assistantA", "name": "助手 A" }),
        ),
        true,
    )
    .await;
    assert_eq!(status, 200, "{v}");

    let (status, v) = http(
        &addr,
        "POST",
        "/v1/memory/create",
        &token,
        Some(&serde_json::json!({
            "schema_version": 3,
            "agent_id": "assistantB",
            "content": "周三晚上固定去游泳"
        })),
        true,
    )
    .await;
    assert_eq!(status, 200, "{v}");
    assert_eq!(v["data"]["created"], true);
    assert_eq!(v["data"]["agent_id"], "assistantA");
    let id = v["data"]["id"].as_str().expect("id").to_string();

    // 同内容重写：不重复建行，返回同一条。
    let (status, v) = http(
        &addr,
        "POST",
        "/v1/memory/create",
        &token,
        Some(&serde_json::json!({
            "schema_version": 3,
            "agent_id": "assistantA",
            "content": "周三晚上固定去游泳"
        })),
        true,
    )
    .await;
    assert_eq!(status, 200, "{v}");
    assert_eq!(v["data"]["created"], false);
    assert_eq!(v["data"]["id"], id);

    // 归属当前助理（不是 legacy_shared），管理列表里可见。
    let (status, v) = http(&addr, "GET", "/v1/memory/list?limit=10", &token, None, true).await;
    assert_eq!(status, 200, "{v}");
    let rows = v["data"]["memories"].as_array().expect("memories 数组");
    assert_eq!(rows.len(), 1);
    assert_eq!(rows[0]["id"], id);
    assert_eq!(rows[0]["agent_id"], "assistantA");
    assert_eq!(rows[0]["content"], "周三晚上固定去游泳");

    // 疑似敏感内容拒。
    let (status, _) = http(
        &addr,
        "POST",
        "/v1/memory/create",
        &token,
        Some(&serde_json::json!({
            "schema_version": 3,
            "agent_id": "assistantA",
            "content": "我的 password 是 hunter2"
        })),
        true,
    )
    .await;
    assert_eq!(status, 400);

    // 无鉴权必须拒。
    let (status, _) = http(&addr, "POST", "/v1/memory/create", "wrong", None, false).await;
    assert_eq!(status, 401);
}

#[tokio::test(flavor = "multi_thread")]
async fn memory_list_returns_saved_rows() {
    // 右侧面板「记忆」页的数据源：只读、按更新时间倒序；形状固定。
    let (rt, addr, _tmp) = serve().await;
    let token = rt.instance_token.clone();
    let (id, created) = rt
        .store
        .memory_save("用户偏好花生口味")
        .expect("save memory");
    assert!(created);

    let (status, v) = http(
        &addr,
        "POST",
        "/v1/agents/register",
        &token,
        Some(
            &serde_json::json!({ "schema_version": 3, "agent_id": "assistantA", "name": "助手 A" }),
        ),
        true,
    )
    .await;
    assert_eq!(status, 200, "{v}");

    let (status, v) = http(
        &addr,
        "GET",
        "/v1/memory/list?limit=10&agent_id=assistantB",
        &token,
        None,
        true,
    )
    .await;
    assert_eq!(status, 200, "{v}");
    let rows = v["data"]["memories"].as_array().expect("memories 数组");
    assert_eq!(v["data"]["agent_id"], "assistantA");
    assert_eq!(rows.len(), 1);
    assert_eq!(rows[0]["id"], id);
    assert_eq!(rows[0]["agent_id"], "legacy_shared");
    assert_eq!(rows[0]["content"], "用户偏好花生口味");
    assert!(rows[0]["created_at"].is_number());
    assert!(rows[0]["updated_at"].is_number());

    // 无鉴权必须拒。
    let (status, _) = http(&addr, "GET", "/v1/memory/list", "wrong", None, false).await;
    assert_eq!(status, 401);
}

#[tokio::test(flavor = "multi_thread")]
async fn memory_management_uses_selected_agent_and_requires_explicit_legacy_migration() {
    let (rt, addr, _tmp) = serve().await;
    let token = rt.instance_token.clone();
    rt.store.agent_register("assistantA", "助手 A").unwrap();
    rt.store.agent_register("assistantB", "助手 B").unwrap();

    let (a_id, _) = rt.store.memory_save("用户偏好助手 A 的简洁风格").unwrap();
    let (b_id, _) = rt.store.memory_save("用户偏好助手 B 的详细风格").unwrap();
    let (legacy_id, _) = rt.store.memory_save("用户常用无糖茶").unwrap();
    assert!(rt.store.memory_migrate_legacy(&a_id, "assistantA").unwrap());
    assert!(rt.store.memory_migrate_legacy(&b_id, "assistantB").unwrap());

    let (status, v) = http(
        &addr,
        "POST",
        "/v1/agents/register",
        &token,
        Some(
            &serde_json::json!({ "schema_version": 3, "agent_id": "assistantA", "name": "助手 A" }),
        ),
        true,
    )
    .await;
    assert_eq!(status, 200, "{v}");

    // 当前会话是 A；查询串即使声称 B，也只返回 A 和未迁移的 legacy_shared。
    let (status, v) = http(
        &addr,
        "GET",
        "/v1/memory/list?agent_id=assistantB&limit=20",
        &token,
        None,
        true,
    )
    .await;
    assert_eq!(status, 200, "{v}");
    assert_eq!(v["data"]["agent_id"], "assistantA");
    let rows = v["data"]["memories"].as_array().unwrap();
    assert!(rows.iter().any(|row| row["id"] == a_id));
    assert!(rows
        .iter()
        .any(|row| row["id"] == legacy_id && row["agent_id"] == "legacy_shared"));
    assert!(!rows.iter().any(|row| row["id"] == b_id));

    // body.agent_id 被伪造成 B，仍然只修改 A；尝试改 B 的记录会被拒绝。
    let (status, v) = http(
        &addr,
        "POST",
        "/v1/memory/update",
        &token,
        Some(&serde_json::json!({
            "agent_id": "assistantB",
            "id": a_id,
            "content": "用户偏好助手 A 的清晰简洁风格",
            "schema_version": 3,
            "expires_at": null
        })),
        true,
    )
    .await;
    assert_eq!(status, 200, "{v}");
    let (status, v) = http(
        &addr,
        "POST",
        "/v1/memory/update",
        &token,
        Some(&serde_json::json!({
            "agent_id": "assistantA",
            "id": b_id,
            "content": "不应修改 B",
            "schema_version": 3,
            "expires_at": null
        })),
        true,
    )
    .await;
    assert_eq!(status, 404, "{v}");

    // delete 同样忽略自报 owner：不能删除 B 的行，但能删除当前 A 的行。
    let (status, v) = http(
        &addr,
        "POST",
        "/v1/memory/delete",
        &token,
        Some(&serde_json::json!({ "schema_version": 3, "agent_id": "assistantA", "id": b_id })),
        true,
    )
    .await;
    assert_eq!(status, 200, "{v}");
    assert_eq!(v["data"]["deleted"], false);
    let (status, v) = http(
        &addr,
        "POST",
        "/v1/memory/delete",
        &token,
        Some(&serde_json::json!({ "schema_version": 3, "agent_id": "assistantB", "id": a_id })),
        true,
    )
    .await;
    assert_eq!(status, 200, "{v}");
    assert_eq!(v["data"]["deleted"], true);

    // legacy_shared 不会因列表或编辑而自动迁移；显式迁移也以当前 A 为目标，忽略 body 的 B。
    let (status, v) = http(
        &addr,
        "POST",
        "/v1/memory/migrate",
        &token,
        Some(
            &serde_json::json!({ "schema_version": 3, "agent_id": "assistantB", "id": legacy_id }),
        ),
        true,
    )
    .await;
    assert_eq!(status, 200, "{v}");
    assert_eq!(v["data"]["agent_id"], "assistantA");
    let a_rows = rt.store.memory_manager_list("assistantA", 20).unwrap();
    assert!(a_rows
        .iter()
        .any(|row| row.id == legacy_id && row.agent_id == "assistantA"));
    let b_rows = rt.store.memory_manager_list("assistantB", 20).unwrap();
    assert!(b_rows
        .iter()
        .any(|row| row.id == b_id && row.content == "用户偏好助手 B 的详细风格"));
    assert!(!b_rows.iter().any(|row| row.id == legacy_id));
}

#[tokio::test(flavor = "multi_thread")]
async fn accepted_reflection_memory_is_scoped_to_its_source_assistant() {
    let (rt, addr, _tmp) = serve().await;
    let token = rt.instance_token.clone();
    rt.store.agent_register("assistantB", "助手 B").unwrap();
    let task = rt
        .create_task("反思来源任务", Some("bot:assistantA:反思来源任务"))
        .expect("task");
    let suggestion = pally::proactive::Suggestion {
        id: "reflection-memory-scope".into(),
        source: "reflection:memory".into(),
        ext_id: task.id.clone(),
        title: "记住用户偏好".into(),
        detail: "用户偏好蓝莓茶".into(),
        risk: "R1".into(),
        reason: "用户确认保存".into(),
        status: "pending".into(),
        created_at: 1_761_000_000_000,
    };
    rt.store
        .insert_suggestion_dedup(
            &suggestion,
            "reflection:memory:scope-test",
            suggestion.created_at,
        )
        .expect("insert suggestion");

    let (status, body) = http(
        &addr,
        "POST",
        "/v1/suggest/decide",
        &token,
        Some(&serde_json::json!({
            "schema_version": 3,
            "id": suggestion.id,
            "decision": "accept"
        })),
        true,
    )
    .await;
    assert_eq!(status, 200, "{body}");
    let a_rows = rt.store.memory_manager_list("assistantA", 50).unwrap();
    let saved = a_rows
        .iter()
        .find(|row| row.content == "用户偏好蓝莓茶")
        .expect("accepted memory should belong to assistant A");
    assert_eq!(saved.agent_id, "assistantA");
    assert_eq!(saved.source_task_id.as_deref(), Some(task.id.as_str()));
    assert!(rt
        .store
        .memory_search_for_agent("assistantB", "蓝莓茶", 10)
        .unwrap()
        .is_empty());
}

#[tokio::test(flavor = "multi_thread")]
async fn resources_view_reports_machine_facts_without_secrets() {
    // 右侧工作面板「资源」页的数据源：模型 / 插件 / 工具 / 存储都是本机事实，

    // 形状固定；**不得**出现任何密钥字段（有没有 Key 走 secret/status）。
    let (rt, addr, _tmp) = serve().await;
    let token = rt.instance_token.clone();
    let (status, v) = http(&addr, "GET", "/v1/resources", &token, None, false).await;
    assert_eq!(status, 200, "{v}");
    let d = &v["data"];
    assert!(d["model"]["provider"].is_string());
    assert!(d["model"]["model"].is_string());
    assert!(d["model"]["offline"].is_boolean());
    assert!(d["plugins"].is_array(), "开源发行版插件数组为空但必须存在");
    let tools = d["tools"].as_array().expect("tools 数组");
    assert!(!tools.is_empty(), "内建工具集不应为空");
    for t in tools {
        assert!(t["name"].is_string());
        assert!(
            t["declared_risk"].is_string(),
            "声明风险按 R0–R3 字符串序列化"
        );
        assert!(t["retryable"].is_boolean());
    }
    assert!(d["storage"]["data_dir"].is_string());
    // 宿主 previewArtifact 用绝对 work_dir 校验「预览文件必须落在工作区内」。
    let work_dir = d["storage"]["work_dir"].as_str().expect("work_dir 字符串");
    assert!(
        std::path::Path::new(work_dir).is_absolute(),
        "work_dir 必须是绝对路径：{work_dir}"
    );
    assert!(d["storage"]["retention_days"].is_number());
    let text = v.to_string();
    for forbidden in ["api_key", "secret", "token"] {
        assert!(
            !text.contains(forbidden),
            "资源视图不得带 {forbidden} 字样：{text}"
        );
    }
    // 无鉴权必须拒。
    let (status, _) = http(&addr, "GET", "/v1/resources", "wrong", None, false).await;
    assert_eq!(status, 401);
}

#[tokio::test(flavor = "multi_thread")]
async fn deliverables_list_only_files_the_final_reply_delivers() {
    use pally::runtime::task::{Task, TaskState};

    let (rt, addr, _tmp) = serve().await;
    let token = rt.instance_token.clone();
    let work = rt.config.work_dir.clone();
    // 交付物与生成它的脚本都写在任务期间；只有最终回复引用的那个算交付。
    std::fs::write(work.join("report.pdf"), b"pdf").expect("report");
    std::fs::write(work.join("gen.py"), b"print()").expect("script");

    let created_at = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .expect("clock")
        .as_millis() as i64
        - 60_000;
    let mut task = Task::new("bot:test:季度报表", "生成季度报表");
    task.state = TaskState::Succeeded;
    task.created_at = created_at;
    // 最终回复同时给出回环 dev server 地址与应被排除的变体。
    task.result = Some(
        "已生成 `report.pdf`，本地预览：[打开](http://127.0.0.1:5173/)\
         （http://localhost:5173/ 与 https://127.0.0.1:8443/ 不算）"
            .into(),
    );
    rt.store.insert_task(&task).expect("insert task");

    let (status, v) = http(&addr, "GET", "/v1/deliverables", &token, None, false).await;
    assert_eq!(status, 200, "{v}");
    let files = v["data"]["files"].as_array().expect("files");
    assert_eq!(files.len(), 1, "{v}");
    assert_eq!(files[0]["name"], "report.pdf");
    assert_eq!(files[0]["dir"], "");
    assert_eq!(files[0]["bytes"], 3);
    assert_eq!(files[0]["task_id"], task.id);
    assert!(
        !v.to_string().contains("gen.py"),
        "过程脚本不应出现在交付文件里：{v}"
    );

    // dev_servers：只留回环字面地址 + 显式端口的那一条。
    let servers = v["data"]["dev_servers"].as_array().expect("dev_servers");
    assert_eq!(servers.len(), 1, "{v}");
    assert_eq!(servers[0]["url"], "http://127.0.0.1:5173/");
    assert_eq!(servers[0]["task_id"], task.id);
    assert_eq!(servers[0]["task_title"], task.title);
    assert_eq!(servers[0]["created_at"], created_at);
    let text = v.to_string();
    assert!(!text.contains("localhost"), "localhost 不应列：{v}");
    assert!(!text.contains("https://"), "https 地址不应列：{v}");

    // 无鉴权必须拒。
    let (status, _) = http(&addr, "GET", "/v1/deliverables", "wrong", None, false).await;
    assert_eq!(status, 401);
}

#[tokio::test(flavor = "multi_thread")]
async fn connectors_require_a_real_grant_before_reading() {
    let (rt, addr, _tmp) = serve().await;
    let token = rt.instance_token.clone();

    // 全新数据目录：五项都未连接（macOS 三项 + Gmail / Outlook），不返回假「已连接」。
    let (status, v) = http(&addr, "GET", "/v1/connectors", &token, None, false).await;
    assert_eq!(status, 200, "{v}");
    let list = v["data"]["connectors"].as_array().expect("connectors");
    assert_eq!(list.len(), 5);
    for c in list {
        assert_eq!(c["connected"], false, "默认必须未连接：{c}");
    }

    // 未连接时真实数据端点必须拒绝，而不是回空数组冒充「没有邮件」。
    let (status, v) = http(&addr, "GET", "/v1/connector/mail/list", &token, None, false).await;
    assert_eq!(status, 403, "{v}");
    assert_eq!(v["error"]["code"], "connector_not_connected");

    // 断开是纯本地授权操作，不需要系统权限；再读状态仍为 false。
    let (status, v) = http(
        &addr,
        "POST",
        "/v1/connector/disconnect",
        &token,
        Some(&serde_json::json!({ "id": "mail" })),
        false,
    )
    .await;
    assert_eq!(status, 200, "{v}");
    assert_eq!(v["data"]["connected"], false);
}

#[tokio::test(flavor = "multi_thread")]
async fn r3_approval_requires_second_factor_over_ipc() {
    // AP-4（NFR-SEC-2）：R3 动作缺二次认证时，IPC 必须拒绝并给出
    // `second_factor_required`——这是「宿主原生界面采集二次认证」的契约面。
    let (rt, addr, _tmp) = serve().await;
    let token = rt.instance_token.clone();

    let task = rt.create_task("R3 动作", None).expect("create");
    // R3 走 action 覆盖（`key.*` 属 R3，见 policy 的风险表）。
    let req = pally::tools::ExecRequest {
        tool: "read".into(),
        params: serde_json::json!({"path": "x"}),
        resource: "x".into(),
        action: Some("key.rotate".into()),
    };
    let outcome = rt.exec_tool(&task.id, req).await.expect("exec");
    let approval_id = match outcome {
        pally::tools::ExecOutcome::WaitingApproval { approval_id, risk } => {
            assert_eq!(risk.as_str(), "R3", "应判为 R3");
            approval_id
        }
        other => panic!("R3 应停在审批闸门：{other:?}"),
    };

    // 缺 second_factor → 400 second_factor_required。
    let body = serde_json::json!({
        "schema_version": 3,
        "approval_id": approval_id,
        "approved": true,
    });
    let (status, v) = http(
        &addr,
        "POST",
        "/v1/approval/decide",
        &token,
        Some(&body),
        true,
    )
    .await;
    assert_eq!(status, 400, "缺二次认证不应放行：{v}");
    assert_eq!(v["error"]["code"], "second_factor_required");
    assert_eq!(v["error"]["retryable"], false);
}

#[tokio::test(flavor = "multi_thread")]
async fn sync_latest_advances_when_new_events_arrive() {
    // P1.3 的轻量探测：`sync/latest` 必须返回**最新**事件 id。
    // 用 `sync/events?limit=1` 会拿到最旧一条（升序偏移分页），游标永不前进，
    // 客户端首次快照后就冻结——这条用例就是那个回归的护栏。
    let (rt, addr, _tmp) = serve().await;
    let token = rt.instance_token.clone();

    let (status, v) = http(&addr, "GET", "/v1/sync/latest", &token, None, false).await;
    assert_eq!(status, 200);
    assert!(
        v["data"]["event_id"].is_null(),
        "空库应为 null：{}",
        v["data"]
    );

    let body = serde_json::json!({"schema_version": 3, "prompt": "探测任务"});
    let (status, _) = http(&addr, "POST", "/v1/task/create", &token, Some(&body), false).await;
    assert_eq!(status, 200);
    let (_, v1) = http(&addr, "GET", "/v1/sync/latest", &token, None, false).await;
    let first = v1["data"]["event_id"]
        .as_str()
        .expect("task_created 的 id")
        .to_string();

    // 再追加一条事件：`task/run` 会写状态转移事件。
    let run = serde_json::json!({"schema_version": 3, "prompt": "探测任务2"});
    let (status, _) = http(&addr, "POST", "/v1/task/run", &token, Some(&run), false).await;
    assert_eq!(status, 200);
    tokio::time::sleep(std::time::Duration::from_millis(150)).await;

    let (_, v2) = http(&addr, "GET", "/v1/sync/latest", &token, None, false).await;
    let second = v2["data"]["event_id"]
        .as_str()
        .expect("最新 id")
        .to_string();
    assert_ne!(first, second, "新事件后探测值必须前进，否则界面会冻结");
}

#[tokio::test(flavor = "multi_thread")]
async fn sync_resume_uses_global_position_not_task_seq() {
    // P1.3 续传：游标是**全局位置**。早期实现把任务内 `seq` 当偏移，
    // 跨任务时会跳事件——这条用例锁住语义。
    let (rt, addr, _tmp) = serve().await;
    let token = rt.instance_token.clone();

    for title in ["A", "B", "C"] {
        let body = serde_json::json!({"schema_version": 3, "prompt": title});
        let (status, _) = http(&addr, "POST", "/v1/task/create", &token, Some(&body), false).await;
        assert_eq!(status, 200);
    }

    let (_, v) = http(
        &addr,
        "GET",
        "/v1/sync/events?after=0&limit=2",
        &token,
        None,
        false,
    )
    .await;
    let evs = v["data"]["events"].as_array().expect("events");
    assert_eq!(evs.len(), 2);
    assert_eq!(evs[0]["position"], 1, "position 从 1 开始：{v}");
    assert_eq!(evs[1]["position"], 2);
    assert_eq!(v["data"]["next_position"], 2);

    // 按位置 ack → 不带 after 的请求从游标续传。
    let ack = serde_json::json!({
        "schema_version": 3, "idempotency_key": "ack-1", "client": "t", "position": 2
    });
    let (status, v) = http(&addr, "POST", "/v1/sync/ack", &token, Some(&ack), true).await;
    assert_eq!(status, 200, "{v}");

    let (_, v) = http(&addr, "GET", "/v1/sync/events?limit=1", &token, None, false).await;
    assert_eq!(v["data"]["after"], 2, "无 after 时读游标：{v}");
    assert_eq!(v["data"]["events"][0]["position"], 3, "续传从下一条开始");

    // 严格回退 → 409。
    let bad = serde_json::json!({
        "schema_version": 3, "idempotency_key": "ack-2", "client": "t", "position": 1
    });
    let (status, v) = http(&addr, "POST", "/v1/sync/ack", &token, Some(&bad), true).await;
    assert_eq!(status, 409, "{v}");
    assert_eq!(v["error"]["code"], "cursor_regressed");

    // 越界：确认的位置不可能超过事件总数 → 409 cursor_ahead（与「回退」区分）。
    let ahead = serde_json::json!({
        "schema_version": 3, "idempotency_key": "ack-4", "client": "t", "position": 9_999
    });
    let (status, v) = http(&addr, "POST", "/v1/sync/ack", &token, Some(&ahead), true).await;
    assert_eq!(status, 409, "{v}");
    assert_eq!(v["error"]["code"], "cursor_ahead");
    assert!(
        v["error"]["message"]
            .as_str()
            .unwrap_or_default()
            .contains("越界"),
        "{v}"
    );

    // 旧字段名 `seq` 仍被接受（serde alias）。
    let legacy = serde_json::json!({
        "schema_version": 3, "idempotency_key": "ack-3", "client": "t", "seq": 2
    });
    let (status, _) = http(&addr, "POST", "/v1/sync/ack", &token, Some(&legacy), true).await;
    assert_eq!(status, 200, "同值重放幂等放行");
}

#[tokio::test(flavor = "multi_thread")]
async fn serve_offline_makes_ipc_tasks_use_faux_provider() {
    // `pally serve --offline` 必须对 **IPC 触发的任务**生效：否则标志写着
    // 「使用 faux provider」，实际仍走真实 provider（无 Key 直接失败）。
    let (rt, addr, _tmp) = serve_with(true).await;
    let token = rt.instance_token.clone();

    let body = serde_json::json!({"schema_version": 3, "prompt": "离线跑一个"});
    let (status, v) = http(&addr, "POST", "/v1/task/run", &token, Some(&body), false).await;
    assert_eq!(status, 200, "{v}");
    let id = v["data"]["task"]["id"]
        .as_str()
        .expect("task id")
        .to_string();

    // 等它跑到终态（faux 很快）。
    let mut state = String::new();
    for _ in 0..40 {
        tokio::time::sleep(std::time::Duration::from_millis(100)).await;
        let (_, v) = http(
            &addr,
            "GET",
            &format!("/v1/task/show?id={id}"),
            &token,
            None,
            false,
        )
        .await;
        state = v["data"]["state"].as_str().unwrap_or_default().to_string();
        if ["succeeded", "failed", "rejected", "timed_out", "cancelled"].contains(&state.as_str()) {
            break;
        }
    }
    assert_eq!(state, "succeeded", "离线模式下任务应成功完成：{state}");
    let (_, v) = http(
        &addr,
        "GET",
        &format!("/v1/task/show?id={id}"),
        &token,
        None,
        false,
    )
    .await;
    let result = v["data"]["result"].as_str().unwrap_or_default();
    assert!(!result.is_empty(), "离线模式应产出 faux 文本：{v}");
}

#[tokio::test(flavor = "multi_thread")]
async fn schedule_reports_settled_tasks() {
    // 已终态的 DAG 任务要区分出来：否则「都跑完了」会被误报成「没有 DAG 任务」。
    let (rt, addr, _tmp) = serve_with(true).await;
    let token = rt.instance_token.clone();

    let parent = rt.create_task("父", None).expect("create");
    let child = rt.create_task("子", None).expect("create");
    rt.store
        .add_task_dep(&parent.id, &child.id, "fanout", 1_000)
        .expect("dep");
    for t in [&parent, &child] {
        rt.store
            .transition(&t.id, pally::runtime::task::TaskState::Running)
            .expect("run");
        rt.store
            .transition(&t.id, pally::runtime::task::TaskState::Succeeded)
            .expect("ok");
    }

    let (status, v) = http(&addr, "POST", "/v1/task/schedule", &token, None, false).await;
    assert_eq!(status, 200, "{v}");
    assert_eq!(
        v["data"]["settled"].as_array().map(|a| a.len()),
        Some(1),
        "终态子任务应出现在 settled：{v}"
    );
    assert_eq!(v["data"]["admitted"].as_array().map(|a| a.len()), Some(0));
}

#[tokio::test(flavor = "multi_thread")]
async fn notifications_pending_is_native_only_and_ack_is_idempotent() {
    let (rt, addr, _tmp) = serve().await;
    let token = rt.instance_token.clone();
    rt.store
        .insert_notification(
            "suggestion:s1",
            "suggestion",
            Some("s1"),
            "新建议",
            "来自 mail",
            1_700_000_000_000,
        )
        .expect("insert notification");

    // 模块直连（无 native 头）→ 403；桌面宿主带原生头可读。
    let (status, v) = http(
        &addr,
        "GET",
        "/v1/notifications/pending",
        &token,
        None,
        false,
    )
    .await;
    assert_eq!(status, 403, "{v}");
    assert_eq!(v["error"]["code"], "native_only", "{v}");

    let (status, v) = http(
        &addr,
        "GET",
        "/v1/notifications/pending",
        &token,
        None,
        true,
    )
    .await;
    assert_eq!(status, 200, "{v}");
    let list = v["data"]["notifications"].as_array().expect("array");
    assert_eq!(list.len(), 1, "{v}");
    let id = list[0]["id"].as_str().expect("id").to_string();

    let body = serde_json::json!({ "ids": [id.clone()] });
    let (status, v) = http(
        &addr,
        "POST",
        "/v1/notifications/ack",
        &token,
        Some(&body),
        true,
    )
    .await;
    assert_eq!(status, 200, "{v}");
    assert_eq!(v["data"]["acked"], 1, "{v}");

    // 重复 ack 幂等，pending 为空。
    let (status, v) = http(
        &addr,
        "POST",
        "/v1/notifications/ack",
        &token,
        Some(&body),
        true,
    )
    .await;
    assert_eq!(status, 200, "{v}");
    assert_eq!(v["data"]["acked"], 0, "{v}");
    let (_, v) = http(
        &addr,
        "GET",
        "/v1/notifications/pending",
        &token,
        None,
        true,
    )
    .await;
    assert!(
        v["data"]["notifications"].as_array().unwrap().is_empty(),
        "{v}"
    );
}

#[tokio::test(flavor = "multi_thread")]
async fn collaboration_stale_preview_is_a_non_retryable_409() {
    let (rt, addr, _tmp) = serve().await;
    let token = rt.instance_token.clone();
    let owner = pally::collaboration::LOCAL_OWNER_ID;
    rt.store
        .agent_register("assistantA", "助手 A")
        .expect("register assistant");
    let group = rt
        .collaboration
        .create_group(
            owner,
            "协作契约测试",
            &["assistantA".to_string()],
            "contract-group-key",
        )
        .expect("create group");
    let group_id = group["id"].as_str().expect("group id");

    let request = serde_json::json!({
        "schema_version": 3,
        "groupId": group_id,
        "title": "过期预览测试",
        "recipientAgentId": "assistantA",
        "previewId": "stale-preview-id",
        "idempotencyKey": "stale-assignment-key"
    });
    let (status, response) = http(
        &addr,
        "POST",
        "/v1/collaboration/assignments",
        &token,
        Some(&request),
        true,
    )
    .await;

    assert_eq!(status, 409, "stale preview must be a conflict: {response}");
    assert_eq!(response["status"], "err");
    let (retry_status, retry_response) = http(
        &addr,
        "POST",
        "/v1/collaboration/assignments",
        &token,
        Some(&request),
        true,
    )
    .await;
    assert_eq!(
        retry_status, 409,
        "stale preview must not become replayable: {retry_response}"
    );
    assert_eq!(retry_response["error"]["code"], "preview_stale");
    assert_eq!(retry_response["error"]["retryable"], false);
    assert!(
        retry_response.get("data").is_none(),
        "stale errors must not include private result data"
    );

    let (group_status, group_view) = http(
        &addr,
        "GET",
        &format!("/v1/collaboration/groups/{group_id}"),
        &token,
        None,
        true,
    )
    .await;
    assert_eq!(group_status, 200, "{group_view}");
    assert!(
        group_view["data"]["tasks"].as_array().unwrap().is_empty(),
        "stale preview must not create an assignment"
    );
    assert_eq!(response["error"]["code"], "preview_stale");
    assert_eq!(response["error"]["retryable"], false);
    assert_eq!(response["schema_version"], 4);
}

/// A2UI 聊天流 SSE 契约：帧事件名固定为 `chat.stream.frame`，`id:` 必须是
/// `{streamId}:{seq}` 且与帧自己的 `streamId` / `seq` 一致 —— 消费方（桌面桥）
/// 靠它把帧绑定到 start receipt（apps/desktop/src/bridge.rs 的上下文校验）。
#[tokio::test(flavor = "multi_thread")]
async fn chat_stream_sse_ids_bind_frames_to_their_stream() {
    let (rt, addr, _tmp) = serve_with(true).await;
    let token = rt.instance_token.clone();

    let request = serde_json::json!({
        "requestId": "contract-sse-1",
        "chat": {
            "schema_version": 2,
            "client": "contract-test",
            "prompt": "给我一句问候"
        }
    });
    let (status, v) = http(
        &addr,
        "POST",
        "/v1/chat/send/stream",
        &token,
        Some(&request),
        false,
    )
    .await;
    assert_eq!(status, 200, "{v}");
    let stream_id = v["data"]["streamId"]
        .as_str()
        .expect("回执带 streamId")
        .to_string();

    // 流在 terminal 帧后由服务端收尾；离线 faux 回合很快，text() 会等到收尾。
    let url = format!("http://{addr}/v1/chat/streams/{stream_id}?after_seq=0");
    let resp = reqwest::Client::new()
        .get(&url)
        .header("x-pally-token", &token)
        .send()
        .await
        .expect("sse 响应");
    assert_eq!(resp.status().as_u16(), 200);
    let text = resp.text().await.expect("sse 文本");

    let mut frame_count = 0;
    let mut seen_terminal = false;
    for block in text.split("\n\n") {
        let lines: Vec<&str> = block.lines().collect();
        let (id, event, data) = match (
            lines.iter().find_map(|l| l.strip_prefix("id: ")),
            lines.iter().find_map(|l| l.strip_prefix("event: ")),
            lines.iter().find_map(|l| l.strip_prefix("data: ")),
        ) {
            (Some(id), Some(event), Some(data)) => (id, event, data),
            _ => continue,
        };
        assert_eq!(event, "chat.stream.frame", "事件名固定：{block}");
        let frame: serde_json::Value = serde_json::from_str(data).expect("帧是 JSON");
        let frame_seq = frame["seq"].as_u64().expect("帧带 seq");
        assert_eq!(
            id,
            &format!(
                "{}:{frame_seq}",
                frame["streamId"].as_str().expect("帧带 streamId")
            ),
            "SSE id 必须绑定到流与序号：{block}"
        );
        assert_eq!(
            frame["streamId"],
            stream_id.as_str(),
            "帧的 streamId 必须与回执一致"
        );
        if frame["type"] == "complete" || frame["type"] == "error" {
            seen_terminal = true;
        }
        frame_count += 1;
    }
    assert!(frame_count > 0, "流里至少应有一帧：{text}");
    assert!(seen_terminal, "流应以 complete/error 终结：{text}");
}

#[tokio::test(flavor = "multi_thread")]
async fn ask_endpoints_roundtrip_via_hub() {
    // Pally Kit ask_user（ADR-0047）：pending 列出枢纽里的问题；answer 送回
    // 决定；未知 id / 已答问题回 answered:false 而不报错（重启后问题不落盘）。
    let (rt, addr, _tmp) = serve().await;
    let token = rt.instance_token.clone();

    let (status, empty) = http(&addr, "GET", "/v1/ask/pending", &token, None, false).await;
    assert_eq!(status, 200);
    assert_eq!(empty["data"].as_array().map(Vec::len), Some(0));

    let payload =
        serde_json::json!({"kind": "selector", "question": "选 A 还是 B", "choices": ["A", "B"]});
    let (_id, mut rx) = rt.ask_hub.open("t-ask", payload).expect("open");

    let (status, list) = http(&addr, "GET", "/v1/ask/pending", &token, None, false).await;
    assert_eq!(status, 200);
    let rows = list["data"].as_array().cloned().unwrap_or_default();
    assert_eq!(rows.len(), 1, "{list}");
    assert_eq!(rows[0]["task_id"], "t-ask");
    assert_eq!(rows[0]["ui"]["question"], "选 A 还是 B");
    let request_id = rows[0]["request_id"]
        .as_str()
        .expect("request_id")
        .to_string();

    let body = serde_json::json!({"request_id": request_id, "values": ["B"]});
    let (status, answered) = http(&addr, "POST", "/v1/ask/answer", &token, Some(&body), true).await;
    assert_eq!(status, 200);
    assert_eq!(answered["data"]["answered"], true, "{answered}");
    let got = rx.try_recv().expect("回答应送达回执");
    assert_eq!(got.values, vec!["B".to_string()]);

    // 已答问题再答 / 未知 id：answered:false，不报错。
    let (status, again) = http(&addr, "POST", "/v1/ask/answer", &token, Some(&body), true).await;
    assert_eq!(status, 200);
    assert_eq!(again["data"]["answered"], false);
    let (status, missing) = http(
        &addr,
        "POST",
        "/v1/ask/answer",
        &token,
        Some(&serde_json::json!({"request_id": "nope", "text": "迟到的回答"})),
        true,
    )
    .await;
    assert_eq!(status, 200);
    assert_eq!(missing["data"]["answered"], false);

    // 应答后枢纽清空。
    let (_status, list) = http(&addr, "GET", "/v1/ask/pending", &token, None, false).await;
    assert_eq!(list["data"].as_array().map(Vec::len), Some(0));
}

#[tokio::test(flavor = "multi_thread")]
async fn billing_status_returns_schema_fields() {
    let (rt, addr, _tmp) = serve().await;
    let token = rt.instance_token.clone();

    let (status, v) = http(&addr, "GET", "/v1/billing/status", &token, None, false).await;
    assert_eq!(status, 200, "{v}");
    assert_eq!(v["status"], "ok");
    let data = &v["data"];
    assert!(data["authenticated"].is_boolean(), "{data}");
    assert!(data["plan"].is_string(), "{data}");
    assert!(data["status"].is_string(), "{data}");
    assert!(
        data["weekly_remaining_percent"].is_null() || data["weekly_remaining_percent"].is_u64(),
        "{data}"
    );
    assert!(
        data["weekly_resets_at"].is_null() || data["weekly_resets_at"].is_i64(),
        "{data}"
    );
    // 隐藏 token pool 不得暴露在响应体中。
    assert!(data.get("weekly_token_pool").is_none(), "{data}");
    assert!(data.get("weekly_tokens_used").is_none(), "{data}");
    assert!(data["daily_tasks_used"].is_u64(), "{data}");
    assert!(
        data["daily_tasks_limit"].is_null() || data["daily_tasks_limit"].is_u64(),
        "{data}"
    );
}

#[tokio::test(flavor = "multi_thread")]
async fn schedules_crud_and_validation() {
    let (rt, addr, _tmp) = serve().await;
    let token = rt.instance_token.clone();

    let (status, empty) = http(&addr, "GET", "/v1/schedules", &token, None, false).await;
    assert_eq!(status, 200, "{empty}");
    assert_eq!(empty["data"]["schedules"].as_array().map(Vec::len), Some(0));

    // 非法 Cron 表达式必须拒收（400）。
    let (status, bad) = http(
        &addr,
        "POST",
        "/v1/schedules/save",
        &token,
        Some(&serde_json::json!({
            "title": "坏任务",
            "prompt": "跑一次",
            "cron_expr": "99 * * * *"
        })),
        false,
    )
    .await;
    assert_eq!(status, 400, "{bad}");

    // 创建。
    let (status, created) = http(
        &addr,
        "POST",
        "/v1/schedules/save",
        &token,
        Some(&serde_json::json!({
            "title": "每日晨报",
            "prompt": "汇总昨日未读邮件与今日日程",
            "bot_id": "b1",
            "cron_expr": "0 9 * * 1-5",
            "enabled": true
        })),
        false,
    )
    .await;
    assert_eq!(status, 200, "{created}");
    let sch = &created["data"]["schedule"];
    let id = sch["id"].as_str().expect("id").to_string();
    assert_eq!(sch["title"], "每日晨报");
    assert_eq!(sch["enabled"], true);
    assert!(sch["next_run_at"].is_i64(), "{sch}");

    // 列表。
    let (status, listed) = http(&addr, "GET", "/v1/schedules", &token, None, false).await;
    assert_eq!(status, 200);
    assert_eq!(
        listed["data"]["schedules"].as_array().map(Vec::len),
        Some(1)
    );

    // 编辑更新。
    let (status, updated) = http(
        &addr,
        "POST",
        "/v1/schedules/save",
        &token,
        Some(&serde_json::json!({
            "id": id,
            "title": "每日晨报（已更新）",
            "prompt": "只看重点邮件",
            "cron_expr": "30 8 * * *",
            "enabled": true
        })),
        false,
    )
    .await;
    assert_eq!(status, 200, "{updated}");
    assert_eq!(updated["data"]["schedule"]["title"], "每日晨报（已更新）");
    assert_eq!(updated["data"]["schedule"]["cron_expr"], "30 8 * * *");

    // 停用与重新启用。
    let (status, paused) = http(
        &addr,
        "POST",
        "/v1/schedules/toggle",
        &token,
        Some(&serde_json::json!({ "id": id, "enabled": false })),
        false,
    )
    .await;
    assert_eq!(status, 200, "{paused}");
    assert_eq!(paused["data"]["schedule"]["enabled"], false);
    assert!(paused["data"]["schedule"]["next_run_at"].is_null());

    let (status, resumed) = http(
        &addr,
        "POST",
        "/v1/schedules/toggle",
        &token,
        Some(&serde_json::json!({ "id": id, "enabled": true })),
        false,
    )
    .await;
    assert_eq!(status, 200, "{resumed}");
    assert_eq!(resumed["data"]["schedule"]["enabled"], true);
    assert!(resumed["data"]["schedule"]["next_run_at"].is_i64());

    // 删除。
    let (status, del) = http(
        &addr,
        "POST",
        "/v1/schedules/delete",
        &token,
        Some(&serde_json::json!({ "id": id })),
        false,
    )
    .await;
    assert_eq!(status, 200, "{del}");
    assert_eq!(del["data"]["deleted"], true);

    let (_status, after) = http(&addr, "GET", "/v1/schedules", &token, None, false).await;
    assert_eq!(after["data"]["schedules"].as_array().map(Vec::len), Some(0));
}
