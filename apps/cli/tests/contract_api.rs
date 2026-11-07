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
    serve_full(offline, None).await
}

/// 同 [`serve_with`]，但可注入天气数据源（契约测试不联网）。
async fn serve_full(
    offline: bool,
    weather: Option<pally::tools::weather::WeatherFetcher>,
) -> (Arc<Runtime>, String, tempfile::TempDir) {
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
    let mut server = pally::api::server::Server::new(Arc::clone(&rt)).with_offline(offline);
    if let Some(fetcher) = weather {
        server = server.with_weather_fetcher(fetcher);
    }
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
async fn response_envelope_shape_is_stable() {
    let (rt, addr, _tmp) = serve().await;
    let token = rt.instance_token.clone();
    let (status, v) = http(&addr, "GET", "/v1/health", &token, None, false).await;
    assert_eq!(status, 200);
    // 信封：{ status, data, schema_version }。
    assert_eq!(v["status"], "ok");
    assert_eq!(v["schema_version"], 1);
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
    let body = serde_json::json!({"schema_version": 1, "id": "x", "decision": "accept"});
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
    let bad = serde_json::json!({"schema_version": 1});
    let (status, _) = http(&addr, "POST", "/v1/task/create", &token, Some(&bad), false).await;
    assert_eq!(status, 422, "缺必填字段应 422");
}

#[tokio::test(flavor = "multi_thread")]
async fn task_view_shape_matches_contract() {
    let (rt, addr, _tmp) = serve().await;
    let token = rt.instance_token.clone();
    let body = serde_json::json!({"schema_version": 1, "prompt": "契约测试", "title": "契约"});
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
        "/v1/secret/status",
        "/v1/device/register",
        "/v1/device/heartbeat",
        "/v1/device/pubkey",
        "/v1/federation/send",
        "/v1/federation/inbox",
        "/v1/resources",
        "/v1/deliverables",
        "/v1/connectors",
        "/v1/model/profiles",
        "/v1/weather",
    ] {
        assert!(skeleton.contains(path), "契约骨架缺端点 {path}");
    }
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
        "schema_version": 1,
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

    let body = serde_json::json!({"schema_version": 1, "prompt": "探测任务"});
    let (status, _) = http(&addr, "POST", "/v1/task/create", &token, Some(&body), false).await;
    assert_eq!(status, 200);
    let (_, v1) = http(&addr, "GET", "/v1/sync/latest", &token, None, false).await;
    let first = v1["data"]["event_id"]
        .as_str()
        .expect("task_created 的 id")
        .to_string();

    // 再追加一条事件：`task/run` 会写状态转移事件。
    let run = serde_json::json!({"schema_version": 1, "prompt": "探测任务2"});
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
        let body = serde_json::json!({"schema_version": 1, "prompt": title});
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
        "schema_version": 1, "idempotency_key": "ack-1", "client": "t", "position": 2
    });
    let (status, v) = http(&addr, "POST", "/v1/sync/ack", &token, Some(&ack), true).await;
    assert_eq!(status, 200, "{v}");

    let (_, v) = http(&addr, "GET", "/v1/sync/events?limit=1", &token, None, false).await;
    assert_eq!(v["data"]["after"], 2, "无 after 时读游标：{v}");
    assert_eq!(v["data"]["events"][0]["position"], 3, "续传从下一条开始");

    // 严格回退 → 409。
    let bad = serde_json::json!({
        "schema_version": 1, "idempotency_key": "ack-2", "client": "t", "position": 1
    });
    let (status, v) = http(&addr, "POST", "/v1/sync/ack", &token, Some(&bad), true).await;
    assert_eq!(status, 409, "{v}");
    assert_eq!(v["error"]["code"], "cursor_regressed");

    // 越界：确认的位置不可能超过事件总数 → 409 cursor_ahead（与「回退」区分）。
    let ahead = serde_json::json!({
        "schema_version": 1, "idempotency_key": "ack-4", "client": "t", "position": 9_999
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
        "schema_version": 1, "idempotency_key": "ack-3", "client": "t", "seq": 2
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

    let body = serde_json::json!({"schema_version": 1, "prompt": "离线跑一个"});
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

/// 假天气源调用记录：`(city, days)`。
type WeatherCalls = Arc<std::sync::Mutex<Vec<(String, i64)>>>;

/// 假天气源：不联网，记录每次被调用的 `(city, days)`，返回固定视图。
fn fake_weather() -> (pally::tools::weather::WeatherFetcher, WeatherCalls) {
    let seen: WeatherCalls = Arc::new(std::sync::Mutex::new(vec![]));
    let log = Arc::clone(&seen);
    let fetcher: pally::tools::weather::WeatherFetcher =
        Arc::new(move |city: String, days: i64| {
            let log = Arc::clone(&log);
            Box::pin(async move {
                log.lock().expect("log").push((city.clone(), days));
                Ok(pally::api::WeatherView {
                    place: city,
                    source: pally::api::WEATHER_SOURCE.to_string(),
                    current: pally::api::WeatherCurrent {
                        temp: Some(12.5),
                        feels_like: None,
                        humidity: Some(60.0),
                        wind_kph: Some(9.9),
                        code: Some(3),
                        text: "阴".to_string(),
                    },
                    days: vec![pally::api::WeatherDay {
                        day: "11 月 7 日".to_string(),
                        tab: "今天".to_string(),
                        icon: pally::api::WeatherIcon::Cloud,
                        sky: pally::api::WeatherSky::Cloudy,
                        cond: "阴".to_string(),
                        t: 12.5,
                        hi: 15.0,
                        lo: 8.0,
                    }],
                })
            })
        });
    (fetcher, seen)
}

#[tokio::test(flavor = "multi_thread")]
async fn weather_endpoint_returns_the_contract_shape() {
    // 天气卡片的数据源：形状是跨端契约，漂移即静默破窗。数据源注入假实现，
    // **不联网**——`/v1/weather` 的路由、鉴权、Query 解析、信封与字段名都真跑。
    let (fetcher, seen) = fake_weather();
    let (rt, addr, _tmp) = serve_full(false, Some(fetcher)).await;
    let token = rt.instance_token.clone();

    let (status, v) = http(
        &addr,
        "GET",
        "/v1/weather?city=%E4%B8%8A%E6%B5%B7&days=3",
        &token,
        None,
        false,
    )
    .await;
    assert_eq!(status, 200, "{v}");
    assert_eq!(v["status"], "ok");
    assert_eq!(v["schema_version"], 1);
    let d = &v["data"];
    // 字段集固定（客户端按固定形状读；多一个字段就是契约漂移）。
    let keys = |j: &serde_json::Value| {
        let mut k: Vec<String> = j.as_object().expect("object").keys().cloned().collect();
        k.sort();
        k
    };
    assert_eq!(keys(d), vec!["current", "days", "place", "source"]);
    assert_eq!(d["place"], "上海", "URL 编码的 city 要解码后原样透传");
    assert_eq!(d["source"], "open-meteo");
    assert_eq!(
        seen.lock().expect("seen").clone(),
        vec![("上海".to_string(), 3)]
    );

    let cur = &d["current"];
    assert_eq!(
        keys(cur),
        vec!["code", "feels_like", "humidity", "temp", "text", "wind_kph"]
    );
    assert!(cur["temp"].is_number());
    assert!(cur["feels_like"].is_null(), "缺项必须是 null，不是 0");
    assert!(cur["humidity"].is_number());
    assert!(cur["wind_kph"].is_number());
    assert!(cur["code"].is_number());
    assert!(cur["text"].is_string());

    let day = &d["days"][0];
    assert_eq!(
        keys(day),
        vec!["cond", "day", "hi", "icon", "lo", "sky", "t", "tab"]
    );
    assert!(day["day"].is_string());
    assert!(day["tab"].is_string());
    assert_eq!(day["icon"], "cloud");
    assert_eq!(day["sky"], "cloudy");
    assert!(day["cond"].is_string());
    assert!(day["t"].is_number());
    assert!(day["hi"].is_number());
    assert!(day["lo"].is_number());
}

#[tokio::test(flavor = "multi_thread")]
async fn weather_endpoint_clamps_days_and_requires_city() {
    let (fetcher, seen) = fake_weather();
    let (rt, addr, _tmp) = serve_full(false, Some(fetcher)).await;
    let token = rt.instance_token.clone();

    // days 钳到 1..=7（缺省 1）。
    for (query, want) in [
        ("?city=%E4%B8%8A%E6%B5%B7", 1),
        ("?city=%E4%B8%8A%E6%B5%B7&days=0", 1),
        ("?city=%E4%B8%8A%E6%B5%B7&days=99", 7),
    ] {
        let (status, v) = http(
            &addr,
            "GET",
            &format!("/v1/weather{query}"),
            &token,
            None,
            false,
        )
        .await;
        assert_eq!(status, 200, "{query}: {v}");
        let last = seen.lock().expect("seen").last().cloned().expect("called");
        assert_eq!(last.1, want, "{query} 应钳到 {want} 天");
    }

    // 缺 city / 空 city → 400（JSON 信封，不联网）。
    for query in ["", "?city=", "?city=%20&days=2"] {
        let (status, v) = http(
            &addr,
            "GET",
            &format!("/v1/weather{query}"),
            &token,
            None,
            false,
        )
        .await;
        assert_eq!(status, 400, "{query}: {v}");
        assert_eq!(v["status"], "err");
        assert_eq!(v["error"]["code"], "bad_request");
    }

    // 无鉴权必须拒（普通接口，非原生专用）。
    let (status, _) = http(&addr, "GET", "/v1/weather?city=x", "wrong", None, false).await;
    assert_eq!(status, 401);
}

#[tokio::test(flavor = "multi_thread")]
async fn weather_endpoint_reports_upstream_failure_honestly() {
    // 查不到城市 / 网络失败：错误信封如实带原因（不编造一条假天气）。
    let fetcher: pally::tools::weather::WeatherFetcher = Arc::new(|city: String, _days: i64| {
        Box::pin(async move {
            Err(pally::error::Error::tool(
                "weather_fetch",
                format!("查不到城市「{city}」"),
            ))
        })
    });
    let (rt, addr, _tmp) = serve_full(false, Some(fetcher)).await;
    let token = rt.instance_token.clone();

    let (status, v) = http(
        &addr,
        "GET",
        "/v1/weather?city=%E4%B8%8D%E5%AD%98%E5%9C%A8",
        &token,
        None,
        false,
    )
    .await;
    assert_eq!(status, 500, "{v}");
    assert_eq!(v["status"], "err");
    assert_eq!(v["error"]["code"], "internal");
    let msg = v["error"]["message"].as_str().unwrap_or_default();
    assert!(msg.contains("查不到城市"), "错误要如实带原因：{msg}");
}
