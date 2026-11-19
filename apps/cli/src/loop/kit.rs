//! Pally Kit —— 任务级辅助工具（ADR-0047，octet 扩展机制的内建件）。
//!
//! `todo` / `goal` / `plan_mode_start` / `plan_mode_complete` / `ask_user`。
//! 实现为 [`ToolRunner`] 并经 [`ToolBridge`](super::ToolBridge) 注册——与内建
//! 工具同一条管线：octet 准入钩子判定（`agent.state`，R1 自动放行留审计），
//! Executor 记账（run/step、幂等、审计）。状态落在 `agent_todos` /
//! `agent_goals` 表（v36）；问答走 [`AskHub`](crate::runtime::ask::AskHub)。

use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;

use async_trait::async_trait;
use serde_json::Value;
use tokio_util::sync::CancellationToken;

use crate::error::Result;
use crate::runtime::ask::AskHub;
use crate::store::Store;

use super::{ToolOutcome, ToolRunner};

fn text_out(text: String) -> Result<ToolOutcome> {
    Ok(ToolOutcome {
        text,
        details: Value::Null,
        is_error: false,
    })
}

// ---------------------------------------------------------------------------
// todo：任务级待办清单
// ---------------------------------------------------------------------------

/// 任务级待办：`add` / `update`（状态推进）/ `list`。
pub struct TodoTool {
    store: Store,
    task_id: String,
}

impl TodoTool {
    pub fn new(store: &Store, task_id: &str) -> Self {
        Self {
            store: store.clone(),
            task_id: task_id.to_string(),
        }
    }
}

#[async_trait]
impl ToolRunner for TodoTool {
    fn name(&self) -> &str {
        "todo"
    }

    fn description(&self) -> &str {
        "维护本任务的待办清单（add / update / list）。多步任务先列出再动手：\
         一次只留一条 in_progress，做完并验证过才标 completed。"
    }

    fn schema(&self) -> Value {
        serde_json::json!({
            "type": "object",
            "properties": {
                "action": {
                    "type": "string",
                    "enum": ["add", "update", "list"],
                    "description": "add=新增；update=推进状态；list=查看（缺省）"
                },
                "content": { "type": "string", "description": "add：待办内容" },
                "id": { "type": "string", "description": "update：待办行 id（list 返回）" },
                "status": {
                    "type": "string",
                    "enum": ["pending", "in_progress", "completed"],
                    "description": "update：新状态"
                }
            },
            "additionalProperties": false
        })
    }

    async fn run(
        &self,
        _call_id: &str,
        params: Value,
        _signal: CancellationToken,
        _on_update: Arc<dyn Fn(String) + Send + Sync>,
    ) -> Result<ToolOutcome> {
        let action = params
            .get("action")
            .and_then(|v| v.as_str())
            .unwrap_or("list");
        match action {
            "add" => {
                let content = params
                    .get("content")
                    .and_then(|v| v.as_str())
                    .map(str::trim)
                    .filter(|s| !s.is_empty())
                    .ok_or_else(|| crate::error::Error::tool("todo", "add 需要 content"))?;
                let id = self.store.agent_todo_add(&self.task_id, content)?;
                text_out(format!("已添加待办 {id}：{content}"))
            }
            "update" => {
                let id = params
                    .get("id")
                    .and_then(|v| v.as_str())
                    .ok_or_else(|| crate::error::Error::tool("todo", "update 需要 id"))?;
                let status = params
                    .get("status")
                    .and_then(|v| v.as_str())
                    .ok_or_else(|| crate::error::Error::tool("todo", "update 需要 status"))?;
                if self
                    .store
                    .agent_todo_set_status(&self.task_id, id, status)?
                {
                    text_out(format!("待办 {id} → {status}"))
                } else {
                    text_out(format!("待办 {id} 不存在（先 list 查看当前清单）"))
                }
            }
            _ => {
                let rows = self.store.agent_todos(&self.task_id)?;
                if rows.is_empty() {
                    return text_out("（本任务还没有待办）".to_string());
                }
                let body = rows
                    .iter()
                    .map(|(id, content, status)| format!("- [{status}] {content}（{id}）"))
                    .collect::<Vec<_>>()
                    .join("\n");
                text_out(body)
            }
        }
    }
}

// ---------------------------------------------------------------------------
// goal：一句话任务目标
// ---------------------------------------------------------------------------

/// 任务目标：一个任务同时至多一条 active；start 覆盖旧目标（自动归档）。
pub struct GoalTool {
    store: Store,
    task_id: String,
}

impl GoalTool {
    pub fn new(store: &Store, task_id: &str) -> Self {
        Self {
            store: store.clone(),
            task_id: task_id.to_string(),
        }
    }
}

#[async_trait]
impl ToolRunner for GoalTool {
    fn name(&self) -> &str {
        "goal"
    }

    fn description(&self) -> &str {
        "记录本任务的一句话目标（start / update / finish / show）。\
         任务有贯穿始终的目标或预算时用它；一个任务同时只有一个目标。"
    }

    fn schema(&self) -> Value {
        serde_json::json!({
            "type": "object",
            "properties": {
                "action": {
                    "type": "string",
                    "enum": ["start", "update", "finish", "show"],
                    "description": "start=立目标（旧的自动归档）；update=记阶段进展；\
                                    finish=目标达成/放弃；show=查看（缺省）"
                },
                "statement": { "type": "string", "description": "start：一句话目标" },
                "notes": { "type": "string", "description": "update：阶段进展备注" }
            },
            "additionalProperties": false
        })
    }

    async fn run(
        &self,
        _call_id: &str,
        params: Value,
        _signal: CancellationToken,
        _on_update: Arc<dyn Fn(String) + Send + Sync>,
    ) -> Result<ToolOutcome> {
        let action = params
            .get("action")
            .and_then(|v| v.as_str())
            .unwrap_or("show");
        match action {
            "start" => {
                let statement = params
                    .get("statement")
                    .and_then(|v| v.as_str())
                    .map(str::trim)
                    .filter(|s| !s.is_empty())
                    .ok_or_else(|| crate::error::Error::tool("goal", "start 需要 statement"))?;
                self.store.agent_goal_start(&self.task_id, statement)?;
                text_out(format!("目标已立：{statement}（旧目标已归档）"))
            }
            "update" => {
                let notes = params
                    .get("notes")
                    .and_then(|v| v.as_str())
                    .unwrap_or_default();
                if self.store.agent_goal_update_notes(&self.task_id, notes)? {
                    text_out("目标进展已记录".to_string())
                } else {
                    text_out("（没有活动目标：先 start 立一个）".to_string())
                }
            }
            "finish" => {
                if self.store.agent_goal_archive(&self.task_id)? {
                    text_out("目标已归档".to_string())
                } else {
                    text_out("（没有活动目标）".to_string())
                }
            }
            _ => match self.store.agent_goal_active(&self.task_id)? {
                Some((_id, statement, notes)) if notes.is_empty() => {
                    text_out(format!("当前目标：{statement}"))
                }
                Some((_id, statement, notes)) => {
                    text_out(format!("当前目标：{statement}\n进展：{notes}"))
                }
                None => text_out("（没有活动目标）".to_string()),
            },
        }
    }
}

// ---------------------------------------------------------------------------
// plan_mode：只读规划闸门
// ---------------------------------------------------------------------------

/// 进入只读规划模式：激活期间非只读工具被准入钩子拒绝。
pub struct PlanModeStartTool {
    flag: Arc<AtomicBool>,
}

impl PlanModeStartTool {
    pub fn new(flag: Arc<AtomicBool>) -> Self {
        Self { flag }
    }
}

#[async_trait]
impl ToolRunner for PlanModeStartTool {
    fn name(&self) -> &str {
        "plan_mode_start"
    }

    fn description(&self) -> &str {
        "进入只读规划模式：此后只能读（read/grep/find/ls）与本组工具，\
         想清楚后用 plan_mode_complete 交方案。大改动（重构 / 设计）先用它。"
    }

    fn schema(&self) -> Value {
        serde_json::json!({
            "type": "object",
            "properties": {},
            "additionalProperties": false
        })
    }

    async fn run(
        &self,
        _call_id: &str,
        _params: Value,
        _signal: CancellationToken,
        _on_update: Arc<dyn Fn(String) + Send + Sync>,
    ) -> Result<ToolOutcome> {
        self.flag.store(true, Ordering::SeqCst);
        text_out(
            "已进入规划模式（只读）。先摸清现状，再用 plan_mode_complete 提交 \
             Markdown 方案（范围 / 步骤 / 风险 / 验收标准）等用户拍板；\
             提交方案不等于获准动手。"
                .to_string(),
        )
    }
}

/// 退出规划模式并提交方案（Markdown 正文进工具结果，模型据此向用户汇报）。
pub struct PlanModeCompleteTool {
    flag: Arc<AtomicBool>,
}

impl PlanModeCompleteTool {
    pub fn new(flag: Arc<AtomicBool>) -> Self {
        Self { flag }
    }
}

#[async_trait]
impl ToolRunner for PlanModeCompleteTool {
    fn name(&self) -> &str {
        "plan_mode_complete"
    }

    fn description(&self) -> &str {
        "退出规划模式并提交 Markdown 方案（范围 / 步骤 / 风险 / 验收标准）。\
         提交方案不等于获准动手，执行仍要过审批闸门。"
    }

    fn schema(&self) -> Value {
        serde_json::json!({
            "type": "object",
            "properties": {
                "plan": { "type": "string", "description": "Markdown 方案全文" }
            },
            "required": ["plan"],
            "additionalProperties": false
        })
    }

    async fn run(
        &self,
        _call_id: &str,
        params: Value,
        _signal: CancellationToken,
        _on_update: Arc<dyn Fn(String) + Send + Sync>,
    ) -> Result<ToolOutcome> {
        let plan = params
            .get("plan")
            .and_then(|v| v.as_str())
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .ok_or_else(|| crate::error::Error::tool("plan_mode_complete", "plan 不能为空"))?;
        self.flag.store(false, Ordering::SeqCst);
        Ok(ToolOutcome {
            text: format!("已退出规划模式。方案如下，等用户拍板；未经批准不要动手。\n\n{plan}"),
            details: serde_json::json!({ "plan": plan }),
            is_error: false,
        })
    }
}

// ---------------------------------------------------------------------------
// ask_user：向用户提问并等回答
// ---------------------------------------------------------------------------

/// 任务中向用户提问：selector（给 choices）或自由输入。
/// 问题进 [`AskHub`]，宿主桥快照 `asks` 段展示，`/v1/ask/answer` 回答。
pub struct AskUserTool {
    hub: Arc<AskHub>,
    task_id: String,
}

impl AskUserTool {
    pub fn new(hub: Arc<AskHub>, task_id: &str) -> Self {
        Self {
            hub,
            task_id: task_id.to_string(),
        }
    }
}

#[async_trait]
impl ToolRunner for AskUserTool {
    fn name(&self) -> &str {
        "ask_user"
    }

    fn description(&self) -> &str {
        "任务推进中缺一个只有用户才能拍板的信息（二选一、确认继续、要个口令）\
         时直接问，别自己猜；问题会弹到用户的界面上等回答。"
    }

    fn schema(&self) -> Value {
        serde_json::json!({
            "type": "object",
            "properties": {
                "question": { "type": "string", "description": "问题本身" },
                "choices": {
                    "type": "array",
                    "items": { "type": "string" },
                    "description": "给选项即成选择题；不给则为自由输入"
                },
                "allow_multiple": { "type": "boolean", "description": "选择题是否可多选" }
            },
            "required": ["question"],
            "additionalProperties": false
        })
    }

    async fn run(
        &self,
        _call_id: &str,
        params: Value,
        signal: CancellationToken,
        _on_update: Arc<dyn Fn(String) + Send + Sync>,
    ) -> Result<ToolOutcome> {
        let question = params
            .get("question")
            .and_then(|v| v.as_str())
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .ok_or_else(|| crate::error::Error::tool("ask_user", "question 不能为空"))?
            .to_string();
        let mut payload = serde_json::json!({
            "kind": if params.get("choices").is_some() { "selector" } else { "input" },
            "question": question,
        });
        if let Some(choices) = params.get("choices").and_then(|v| v.as_array()) {
            payload["choices"] = Value::Array(choices.clone());
        }
        if let Some(multi) = params.get("allow_multiple").and_then(|v| v.as_bool()) {
            payload["allow_multiple"] = Value::Bool(multi);
        }
        let (_request_id, mut rx) = self.hub.open(&self.task_id, payload)?;
        let answer = tokio::select! {
            r = &mut rx => r,
            _ = signal.cancelled() => {
                // 用户取消任务：问题随任务收尾清理，工具如实报失败。
                return Err(crate::error::Error::tool("ask_user", "任务已取消，问题作废"));
            }
        };
        match answer {
            Ok(ans) => {
                let mut parts = Vec::new();
                if !ans.values.is_empty() {
                    parts.push(format!("用户选择：{}", ans.values.join("、")));
                }
                if let Some(text) = ans.text.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
                    parts.push(format!("用户回答：{text}"));
                }
                if parts.is_empty() {
                    text_out("用户未给出有效回答。".to_string())
                } else {
                    text_out(parts.join("；"))
                }
            }
            Err(_) => text_out("问题已被关闭（用户离开或超时），没有得到回答。".to_string()),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn store() -> Store {
        Store::in_memory().expect("memory store")
    }

    #[tokio::test]
    async fn todo_add_update_list_roundtrip() {
        let s = store();
        let tool = TodoTool::new(&s, "t1");
        let noop: Arc<dyn Fn(String) + Send + Sync> = Arc::new(|_| {});
        let out = tool
            .run(
                "c1",
                serde_json::json!({"action": "add", "content": "读文件"}),
                Default::default(),
                noop.clone(),
            )
            .await
            .expect("add");
        assert!(out.text.contains("已添加"), "{}", out.text);
        let id = s.agent_todos("t1").expect("rows")[0].0.clone();

        let out = tool
            .run(
                "c2",
                serde_json::json!({"action": "update", "id": id, "status": "completed"}),
                Default::default(),
                noop.clone(),
            )
            .await
            .expect("update");
        assert!(out.text.contains("completed"), "{}", out.text);

        let out = tool
            .run(
                "c3",
                serde_json::json!({"action": "list"}),
                Default::default(),
                noop,
            )
            .await
            .expect("list");
        assert!(out.text.contains("[completed] 读文件"), "{}", out.text);
    }

    #[tokio::test]
    async fn todo_add_requires_content() {
        let s = store();
        let tool = TodoTool::new(&s, "t1");
        let noop: Arc<dyn Fn(String) + Send + Sync> = Arc::new(|_| {});
        let err = tool
            .run(
                "c1",
                serde_json::json!({"action": "add"}),
                Default::default(),
                noop,
            )
            .await
            .expect_err("add 无 content 应报错");
        assert!(err.to_string().contains("content"), "{err}");
    }

    #[tokio::test]
    async fn goal_start_overwrites_and_update_notes() {
        let s = store();
        let tool = GoalTool::new(&s, "t1");
        let noop: Arc<dyn Fn(String) + Send + Sync> = Arc::new(|_| {});
        tool.run(
            "c1",
            serde_json::json!({"action": "start", "statement": "整理目录"}),
            Default::default(),
            noop.clone(),
        )
        .await
        .expect("start1");
        tool.run(
            "c2",
            serde_json::json!({"action": "start", "statement": "写报告"}),
            Default::default(),
            noop.clone(),
        )
        .await
        .expect("start2");
        let active = s.agent_goal_active("t1").expect("active");
        assert_eq!(active.unwrap().1, "写报告", "旧目标应被归档");

        tool.run(
            "c3",
            serde_json::json!({"action": "update", "notes": "完成一半"}),
            Default::default(),
            noop.clone(),
        )
        .await
        .expect("update");
        let out = tool
            .run(
                "c4",
                serde_json::json!({"action": "show"}),
                Default::default(),
                noop,
            )
            .await
            .expect("show");
        assert!(
            out.text.contains("写报告") && out.text.contains("完成一半"),
            "{}",
            out.text
        );
    }

    #[tokio::test]
    async fn plan_mode_tools_flip_the_flag_and_complete_requires_plan() {
        let flag = Arc::new(AtomicBool::new(false));
        let start = PlanModeStartTool::new(Arc::clone(&flag));
        let complete = PlanModeCompleteTool::new(Arc::clone(&flag));
        let noop: Arc<dyn Fn(String) + Send + Sync> = Arc::new(|_| {});

        start
            .run(
                "c1",
                serde_json::json!({}),
                Default::default(),
                noop.clone(),
            )
            .await
            .expect("start");
        assert!(flag.load(Ordering::SeqCst), "start 应置位");

        let err = complete
            .run(
                "c2",
                serde_json::json!({"plan": "  "}),
                Default::default(),
                noop.clone(),
            )
            .await
            .expect_err("空 plan 应报错");
        assert!(err.to_string().contains("plan"), "{err}");

        let out = complete
            .run(
                "c3",
                serde_json::json!({"plan": "# 方案"}),
                Default::default(),
                noop,
            )
            .await
            .expect("complete");
        assert!(!flag.load(Ordering::SeqCst), "complete 应复位");
        assert!(out.text.contains("# 方案"), "{}", out.text);
    }

    #[tokio::test]
    async fn ask_user_delivers_answer_via_hub() {
        let hub = Arc::new(AskHub::new());
        let noop: Arc<dyn Fn(String) + Send + Sync> = Arc::new(|_| {});

        // 问题先进枢纽，再从「宿主侧」回答；工具等到的文本应带上选择。
        let pending = hub.pending();
        assert!(pending.is_empty(), "初始无待答");
        let tool2 = Arc::new(AskUserTool::new(Arc::clone(&hub), "t1"));
        let run = tokio::spawn(async move {
            tool2
                .run(
                    "c1",
                    serde_json::json!({"question": "用哪个方案？", "choices": ["A", "B"]}),
                    Default::default(),
                    noop,
                )
                .await
        });
        // 等 hub 出现问题再回答（run 已在后台 open）。
        let mut request_id = String::new();
        for _ in 0..100 {
            tokio::time::sleep(std::time::Duration::from_millis(10)).await;
            if let Some(row) = hub.pending().first() {
                request_id = row["request_id"].as_str().unwrap_or_default().to_string();
                break;
            }
        }
        assert!(!request_id.is_empty(), "问题应进枢纽");
        assert!(
            hub.answer(&request_id, Some(vec!["B".into()]), None),
            "应答成功"
        );
        let out = run.await.expect("join").expect("run");
        assert!(out.text.contains("用户选择：B"), "{}", out.text);
    }

    #[tokio::test]
    async fn ask_user_cancel_returns_error() {
        let hub = Arc::new(AskHub::new());
        let tool = AskUserTool::new(hub, "t1");
        let noop: Arc<dyn Fn(String) + Send + Sync> = Arc::new(|_| {});
        let signal = CancellationToken::new();
        let sig2 = signal.clone();
        tokio::spawn(async move {
            tokio::time::sleep(std::time::Duration::from_millis(50)).await;
            sig2.cancel();
        });
        let err = tool
            .run("c1", serde_json::json!({"question": "在吗"}), signal, noop)
            .await
            .expect_err("取消应报错");
        assert!(err.to_string().contains("取消"), "{err}");
    }
}
