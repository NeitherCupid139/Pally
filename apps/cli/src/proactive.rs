//! 主动服务流水线（P1.4/P1.5）—— Source → Normalize → Deduplicate →
//! Classify → Policy → Suggest → Audit → Notify。
//!
//! 硬约束（PRD §7.2）：
//! - **外部事件不得直接触发 R2/R3 工具**。流水线只产出「建议」
//!   （`suggestions` 表，status=pending）；执行永远由用户 accept 触发——
//!   accept 走 `runtime::create_task`，R2+ 动作照常停在审批闸门。
//! - 免打扰窗口内只累积不通知；退出窗口后按 source 合并投递（P1.5）。
//! - 频率上限：每小时通知条数封顶。
//! - 去重：`source:ext_id` 落 `seen_sources`，同一条外部事件只建议一次。
//! - 审计：建议产出 / 用户决定都落任务事件流（`EventKind::Note`），
//!   可回溯（NFR-SEC-2 同纪律）。
//!
//! 调度：`serve` 起一个常驻 tokio 任务按 `poll_interval_secs` 轮询；
//! `config.proactive.enabled`（config.toml `[proactive]`）默认关。

use std::sync::Arc;

use serde::{Deserialize, Serialize};

use crate::config::ProactiveConfig;
use crate::error::Result;
use crate::runtime::Runtime;

/// 归一化后的外部事件（Normalize 产出）。
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct NormalizedEvent {
    /// 来源标识：`mail` / `reminders` / `calendar`。
    pub source: &'static str,
    /// 来源内唯一 id（去重键的一半）。
    pub ext_id: String,
    /// 建议标题（一句话）。
    pub title: String,
    /// 建议正文（给用户看的 detail；不含正文全文，NFR-PRIV-1）。
    pub detail: String,
    /// 分类标签（Classify 产出）：`deadline` / `meeting_soon` / `unread` / `other`。
    pub kind: &'static str,
    /// 触发时间线索（ISO/epoch 字符串，原样透传给建议卡）。
    pub when: Option<String>,
}

/// 一条建议（Suggest 产出，落 `suggestions` 表）。
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Suggestion {
    pub id: String,
    pub source: String,
    pub ext_id: String,
    pub title: String,
    pub detail: String,
    /// 策略引擎对该建议对应动作的分级（`R0`-`R3` 字符串）。
    pub risk: String,
    /// 可解释原因（Policy 产出）。
    pub reason: String,
    pub status: String,
    pub created_at: i64,
}

/// Source 抽象：connector 轮询的统一出口（测试可注入，不依赖 macOS）。
#[async_trait::async_trait]
pub trait Source: Send + Sync {
    fn name(&self) -> &'static str;
    /// 拉一批外部事件并归一化。返回空 = 无新事件。
    async fn poll(&self) -> Result<Vec<NormalizedEvent>>;
}

// ---------------------------------------------------------------------------
// Classify：从归一化事件提炼「值得建议」的规则（确定性，不调模型）。
// ---------------------------------------------------------------------------

/// 分类产出：是否值得建议 + 建议文案要素。
struct Classified {
    worth_suggesting: bool,
    title: String,
    detail: String,
    /// 建议对应的动作（Policy 用它分级——外部事件的动作都是「建任务」，
    /// 由用户 accept 触发，所以分级对象是任务将做的事）。
    action: String,
}

fn classify(ev: &NormalizedEvent) -> Classified {
    match ev.kind {
        // 逾期提醒：时间敏感，值得建议
        "deadline" => Classified {
            worth_suggesting: true,
            title: ev.title.clone(),
            detail: format!("提醒事项已到期：{}", ev.detail),
            action: "task.create".into(),
        },
        // 即将开始的会议
        "meeting_soon" => Classified {
            worth_suggesting: true,
            title: ev.title.clone(),
            detail: format!("即将开始：{}", ev.detail),
            action: "task.create".into(),
        },
        // 白名单发件人的未读邮件（MailSource 只产出这类）
        "unread_whitelisted" => Classified {
            worth_suggesting: true,
            title: ev.title.clone(),
            detail: ev.detail.clone(),
            action: "task.create".into(),
        },
        _ => Classified {
            worth_suggesting: false,
            title: ev.title.clone(),
            detail: ev.detail.clone(),
            action: "task.create".into(),
        },
    }
}

// ---------------------------------------------------------------------------
// Policy：对建议对应的动作做分级（复用 Policy Engine，不由模型判定）。
// ---------------------------------------------------------------------------

fn risk_for(rt: &Runtime, action: &str) -> (String, String) {
    let a = crate::policy::Action::new(action, "proactive", serde_json::json!({}));
    let d = rt.policy().evaluate(&a, crate::util::now_ms());
    (d.risk.as_str().to_string(), d.reason)
}

// ---------------------------------------------------------------------------
// 免打扰与频率上限（P1.5）
// ---------------------------------------------------------------------------

/// 当前本地小时是否在免打扰窗口（支持跨午夜，如 22..7）。
fn in_quiet_hours(cfg: &ProactiveConfig, now_secs: i64) -> bool {
    let Some((start, end)) = cfg.quiet_hours else {
        return false;
    };
    let hour = local_hour(now_secs);
    if start == end {
        return false;
    }
    if start < end {
        hour >= start && hour < end
    } else {
        hour >= start || hour < end
    }
}

/// 本地时区小时（0-23）。chrono 未引入；用 libc `localtime` 的语义等价物：
/// UNIX 秒 + 进程时区偏移。这里用 `i64` 除法按 UTC 算——免打扰窗口按
/// 本地时区更合常理，但引入 chrono 只为一处小时数不值（ponytail）；
/// 文档注明「按 UTC」，用户配置时按 UTC 折算。
fn local_hour(now_secs: i64) -> u8 {
    ((now_secs / 3600).rem_euclid(24)) as u8
}

// ---------------------------------------------------------------------------
// 内建 Source（macOS connector 适配）
// ---------------------------------------------------------------------------

/// Apple Reminders：逾期/今天到期的提醒事项。
pub struct RemindersSource;

#[async_trait::async_trait]
impl Source for RemindersSource {
    fn name(&self) -> &'static str {
        "reminders"
    }

    async fn poll(&self) -> Result<Vec<NormalizedEvent>> {
        if !connector_enabled("reminders") {
            return Ok(vec![]);
        }
        let r = crate::tools::reminders::fetch_apple_reminders(20).await?;
        Ok(r.items
            .into_iter()
            .filter(|i| !i.completed)
            .filter_map(|i| {
                // 有 due 的才算 deadline；无到期日的提醒不主动打扰
                let due = i.due?;
                Some(NormalizedEvent {
                    source: "reminders",
                    ext_id: i.id,
                    title: i.title.clone(),
                    detail: format!("「{}」到期于 {}", i.title, due),
                    kind: "deadline",
                    when: Some(due),
                })
            })
            .collect())
    }
}

/// Apple Calendar：即将开始（30 分钟内）的日程。
pub struct CalendarSource;

#[async_trait::async_trait]
impl Source for CalendarSource {
    fn name(&self) -> &'static str {
        "calendar"
    }

    async fn poll(&self) -> Result<Vec<NormalizedEvent>> {
        if !connector_enabled("calendar") {
            return Ok(vec![]);
        }
        let r = crate::tools::calendar::fetch_today_calendar_events(20).await?;
        let now = crate::util::now_ms();
        Ok(r.events
            .into_iter()
            .filter_map(|e| {
                // start 是 ISO/本地字符串；宽松解析失败就跳过（宁缺勿扰）。
                let start_ms = crate::util::parse_time_ms(&e.start)?;
                let delta = start_ms - now;
                if !(0..=30 * 60_000).contains(&delta) {
                    return None;
                }
                Some(NormalizedEvent {
                    source: "calendar",
                    ext_id: e.id,
                    title: e.title.clone(),
                    detail: format!("「{e}」将于 30 分钟内开始", e = e.title),
                    kind: "meeting_soon",
                    when: Some(e.start),
                })
            })
            .collect())
    }
}

/// Apple Mail：白名单发件人的未读邮件（P1.4）。
/// 白名单为空 = 整个 Source 不产出（防噪——PRD §7.2 分级精神）。
pub struct MailSource;

#[async_trait::async_trait]
impl Source for MailSource {
    fn name(&self) -> &'static str {
        "mail"
    }

    async fn poll(&self) -> Result<Vec<NormalizedEvent>> {
        let watch = &rt_config_mail_watch();
        if watch.is_empty() {
            return Ok(vec![]);
        }
        let list = match CONNECTORS.get().and_then(|c| c.mail_source()) {
            Some("mail") => crate::tools::mail::fetch_apple_mail_list(
                30,
                true,
                &crate::tools::mail::MailDateFilter::default(),
            )?,
            Some(source) => {
                let Some(connectors) = CONNECTORS.get() else {
                    return Ok(vec![]);
                };
                let Some(account) = connectors.usable_remote_account(source) else {
                    return Ok(vec![]);
                };
                let creds = crate::connectors::oauth::load_credentials(source, &account.email)?
                    .ok_or_else(|| crate::error::Error::config("邮箱凭据不在本机"))?;
                let (host, port) = crate::connectors::oauth::imap_host_for(source, &account);
                crate::connectors::oauth::imap_list(
                    &creds,
                    &host,
                    port,
                    30,
                    true,
                    &crate::tools::mail::MailDateFilter::default(),
                )?
            }
            None => return Ok(vec![]),
        };
        Ok(list
            .messages
            .into_iter()
            .filter(|m| {
                let sender = m.sender.to_lowercase();
                watch.iter().any(|w| sender.contains(&w.to_lowercase()))
            })
            .map(|m| NormalizedEvent {
                source: "mail",
                ext_id: m.id,
                title: m.subject.clone(),
                detail: format!("来自 {}：{}", m.sender, m.subject),
                kind: "unread_whitelisted",
                when: Some(m.date),
            })
            .collect())
    }
}

// mail_watch 从 config 读——Source trait 无 &self 之外的通道，用全局
// OnceLock（serve 启动时设置一次；测试注入不走这里）。
static MAIL_WATCH: std::sync::OnceLock<Vec<String>> = std::sync::OnceLock::new();

static CONNECTORS: std::sync::OnceLock<Arc<crate::connectors::Connectors>> =
    std::sync::OnceLock::new();

pub fn set_connectors(connectors: Arc<crate::connectors::Connectors>) {
    let _ = CONNECTORS.set(connectors);
}

fn connector_enabled(id: &str) -> bool {
    CONNECTORS
        .get()
        .map(|c| {
            if id == "mail" {
                c.mail_source().is_some()
            } else {
                c.enabled(id)
            }
        })
        .unwrap_or(false)
}

pub fn set_mail_watch(list: Vec<String>) {
    let _ = MAIL_WATCH.set(list);
}

fn rt_config_mail_watch() -> Vec<String> {
    MAIL_WATCH.get().cloned().unwrap_or_default()
}

/// serve 的默认 source 集（macOS）。
pub fn default_sources() -> Vec<Box<dyn Source>> {
    vec![
        Box::new(RemindersSource),
        Box::new(CalendarSource),
        Box::new(MailSource),
    ]
}

// ---------------------------------------------------------------------------
// 流水线主流程
// ---------------------------------------------------------------------------

/// 跑一轮流水线。返回本轮新产出的建议（已落库；免打扰/限额内）。
pub async fn run_cycle(rt: &Arc<Runtime>, sources: &[Box<dyn Source>]) -> Result<Vec<Suggestion>> {
    let cfg = &rt.config.proactive;
    if !cfg.enabled {
        return Ok(vec![]);
    }
    let now = crate::util::now_ms();
    let mut out = Vec::new();

    for src in sources {
        let events = match src.poll().await {
            Ok(e) => e,
            Err(e) => {
                // 单个来源失败不影响其他来源（connector 权限缺失是常态）。
                tracing::debug!(target: "pally::proactive", source = src.name(), "poll 失败：{e}");
                continue;
            }
        };
        for ev in events {
            let c = classify(&ev);
            if !c.worth_suggesting {
                continue;
            }
            let (risk, reason) = risk_for(rt, &c.action);
            let s = Suggestion {
                id: format!("sug_{}", uuid::Uuid::now_v7().simple()),
                source: src.name().to_string(),
                ext_id: ev.ext_id.clone(),
                title: c.title,
                detail: c.detail,
                risk,
                reason,
                status: "pending".into(),
                created_at: now,
            };
            let dedupe_key = format!("{}:{}", ev.source, ev.ext_id);
            if let Some(s) = rt.store.insert_suggestion_dedup(&s, &dedupe_key, now)? {
                // 审计：建议产出落事件流（正文不落——detail 可能含标题外的内容）。
                let _ = rt.store.append_system_note(&format!(
                    "proactive: 建议 {}（{}，{}）",
                    s.id, s.source, s.risk
                ));
                out.push(s);
            }
        }
    }

    // 通知投递：免打扰窗口内只累积；窗口外按频率上限补发未投递的建议。
    publish_pending_notifications(rt, now)?;
    Ok(out)
}

/// 把尚未投递的 pending 建议写进通知 feed。
///
/// 这是 P1.5「Notify」阶段的业务判定点：什么时候可以打扰由 CLI 决定，
/// 桌面只负责取 `GET /v1/notifications/pending` 并弹系统通知。
fn publish_pending_notifications(rt: &Runtime, now_ms: i64) -> Result<()> {
    let cfg = &rt.config.proactive;
    // 免打扰窗口可在设置页改（运行时覆盖），其余频率配置仍来自 config.toml。
    let prefs = rt.notification_settings();
    if in_quiet_hours(
        &ProactiveConfig {
            quiet_hours: prefs.quiet_hours,
            ..cfg.clone()
        },
        now_ms / 1000,
    ) {
        return Ok(());
    }
    let recent = rt.store.recent_notification_count(now_ms - 3_600_000)?;
    // `max_notifications_per_hour = 0` = 不限；单轮仍只取有限条，避免一次性灌爆。
    let budget = if cfg.max_notifications_per_hour == 0 {
        20
    } else {
        cfg.max_notifications_per_hour.saturating_sub(recent) as usize
    };
    if budget == 0 {
        tracing::debug!(target: "pally::proactive", "频率上限：本轮不投递通知");
        return Ok(());
    }
    for s in rt.store.unnotified_pending_suggestions(budget)? {
        let _ = rt.store.insert_notification(
            &format!("suggestion:{}", s.id),
            "suggestion",
            Some(&s.id),
            "新建议",
            &format!("来自 {}", s.source),
            now_ms,
        )?;
    }
    Ok(())
}

// ---------------------------------------------------------------------------
// 常驻调度器（serve 接线）
// ---------------------------------------------------------------------------

/// 启动常驻轮询任务。macOS 连接器 + 测试注入的 sources。
pub fn spawn(rt: Arc<Runtime>, sources: Vec<Box<dyn Source>>) {
    let interval = rt.config.proactive.poll_interval_secs.max(30);
    tokio::spawn(async move {
        let mut tick = tokio::time::interval(std::time::Duration::from_secs(interval));
        loop {
            tick.tick().await;
            if !rt.config.proactive.enabled {
                continue;
            }
            // 一轮流水线：单轮 panic 只落日志，下一 tick 照常跑（任务不静默死掉）。
            let _ = crate::util::fenced("proactive::spawn", async {
                if let Err(e) = run_cycle(&rt, &sources).await {
                    tracing::warn!(target: "pally::proactive", "流水线一轮失败：{e}");
                }
            })
            .await;
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::config::ProactiveConfig;

    #[test]
    fn quiet_hours_basic_and_overnight() {
        let cfg = ProactiveConfig {
            enabled: true,
            poll_interval_secs: 300,
            quiet_hours: Some((22, 7)),
            max_notifications_per_hour: 5,
            merge_digest: true,
            mail_watch: vec![],
            ..ProactiveConfig::default()
        };
        // 直接测判定函数的窗口逻辑（hour 由调用方给）。这里换算成秒。
        // 22..7 跨午夜：23 点在窗内，12 点不在。
        let secs_of = |h: i64| h * 3600 + 60;
        assert!(in_quiet_hours(&cfg, secs_of(23)));
        assert!(in_quiet_hours(&cfg, secs_of(3)));
        assert!(!in_quiet_hours(&cfg, secs_of(12)));
        // start == end 视为无效窗口（不静音）。
        let cfg_eq = ProactiveConfig {
            quiet_hours: Some((9, 9)),
            ..cfg.clone()
        };
        assert!(!in_quiet_hours(&cfg_eq, secs_of(9)));
    }

    #[test]
    fn classify_filters_noise() {
        let deadline = NormalizedEvent {
            source: "reminders",
            ext_id: "r1".into(),
            title: "交房租".into(),
            detail: "今天到期".into(),
            kind: "deadline",
            when: None,
        };
        assert!(classify(&deadline).worth_suggesting);

        let unread = NormalizedEvent {
            source: "mail",
            ext_id: "m1".into(),
            title: "某邮件".into(),
            detail: "未读".into(),
            kind: "unread",
            when: None,
        };
        assert!(!classify(&unread).worth_suggesting);
    }

    fn runtime_with(cfg_proactive: ProactiveConfig) -> crate::runtime::Runtime {
        // 测试一律不碰 Keychain：SecurityAgent 授权弹窗会把无头 / 并行环境
        // 的整套测试挂死（securityd 让后续访问排队等弹窗）。
        std::env::set_var("PALLY_SECRET_BACKEND", "memory");
        let cfg = crate::config::Config {
            data_dir: std::env::temp_dir()
                .join(format!("pally-notif-{}", uuid::Uuid::now_v7().simple())),
            model_provider: "faux".into(),
            proactive: cfg_proactive,
            ..crate::config::Config::default()
        };
        crate::runtime::Runtime::open(cfg).expect("runtime")
    }

    fn seed_suggestion(rt: &crate::runtime::Runtime, id: &str) {
        let now = crate::util::now_ms();
        let s = Suggestion {
            id: id.to_string(),
            source: "reminders".into(),
            ext_id: format!("ext-{id}"),
            title: "提醒".into(),
            detail: "到期".into(),
            risk: "R1".into(),
            reason: "到期提醒".into(),
            status: "pending".into(),
            created_at: now,
        };
        rt.store
            .insert_suggestion_dedup(&s, &format!("reminders:ext-{id}"), now)
            .expect("seed");
    }

    #[test]
    fn notifications_are_published_only_outside_quiet_hours() {
        let base = ProactiveConfig {
            enabled: true,
            poll_interval_secs: 300,
            quiet_hours: None,
            max_notifications_per_hour: 5,
            merge_digest: true,
            mail_watch: vec![],
            ..ProactiveConfig::default()
        };
        let rt = runtime_with(base.clone());
        seed_suggestion(&rt, "s1");
        publish_pending_notifications(&rt, crate::util::now_ms()).expect("publish");
        assert_eq!(
            rt.store.pending_notifications(10).expect("pending").len(),
            1
        );

        // 免打扰窗口内：只累积建议，不写通知。
        let quiet = ProactiveConfig {
            quiet_hours: Some((0, 24)),
            ..base
        };
        let rt_quiet = runtime_with(quiet);
        seed_suggestion(&rt_quiet, "s2");
        publish_pending_notifications(&rt_quiet, crate::util::now_ms()).expect("quiet");
        assert!(
            rt_quiet
                .store
                .pending_notifications(10)
                .expect("pending")
                .is_empty(),
            "免打扰窗口内不得投递通知"
        );
        // 建议本身仍然落库（界面照常可见）。
        assert_eq!(
            rt_quiet
                .store
                .list_suggestions("pending", 10)
                .expect("suggestions")
                .len(),
            1
        );
    }

    #[test]
    fn hourly_cap_limits_published_notifications() {
        let rt = runtime_with(ProactiveConfig {
            enabled: true,
            poll_interval_secs: 300,
            quiet_hours: None,
            max_notifications_per_hour: 1,
            merge_digest: true,
            mail_watch: vec![],
            ..ProactiveConfig::default()
        });
        seed_suggestion(&rt, "a");
        seed_suggestion(&rt, "b");
        publish_pending_notifications(&rt, crate::util::now_ms()).expect("publish");
        assert_eq!(
            rt.store.pending_notifications(10).expect("pending").len(),
            1,
            "每小时上限只放行一条通知"
        );
        // 重复发布不产生新通知（dedupe_key 唯一）。
        publish_pending_notifications(&rt, crate::util::now_ms()).expect("again");
        assert_eq!(
            rt.store.pending_notifications(10).expect("pending").len(),
            1
        );
    }
}

#[cfg(test)]
mod pipeline_tests {
    use super::*;
    use crate::config::Config;
    use std::sync::Arc;

    /// 注入式 Source：固定事件序列。
    struct FakeSource {
        name: &'static str,
        events: Vec<NormalizedEvent>,
    }

    #[async_trait::async_trait]
    impl Source for FakeSource {
        fn name(&self) -> &'static str {
            self.name
        }
        async fn poll(&self) -> Result<Vec<NormalizedEvent>> {
            Ok(self.events.clone())
        }
    }

    fn deadline_event(ext_id: &str) -> NormalizedEvent {
        NormalizedEvent {
            source: "reminders",
            ext_id: ext_id.into(),
            title: format!("事件{ext_id}"),
            detail: "今天到期".into(),
            kind: "deadline",
            when: None,
        }
    }

    fn runtime() -> Arc<Runtime> {
        std::env::set_var("PALLY_SECRET_BACKEND", "memory"); // 测试隔离：不碰 Keychain
        let cfg = Config {
            data_dir: std::env::temp_dir()
                .join(format!("pally-pro-test-{}", uuid::Uuid::now_v7().simple())),
            proactive: ProactiveConfig {
                enabled: true,
                ..ProactiveConfig::default()
            },
            model_provider: "faux".into(),
            ..Config::default()
        };
        Arc::new(Runtime::open(cfg).expect("runtime"))
    }

    #[tokio::test]
    async fn pipeline_dedupes_and_suggests() {
        let rt = runtime();
        let src: Vec<Box<dyn Source>> = vec![Box::new(FakeSource {
            name: "reminders",
            events: vec![deadline_event("a"), deadline_event("b")],
        })];

        let out1 = run_cycle(&rt, &src).await.expect("cycle1");
        assert_eq!(out1.len(), 2, "两个新事件 → 两条建议");
        assert_eq!(
            out1[0].risk, "R1",
            "task.create 默认链 R1；R2+ 才停审批闸门"
        );

        let out2 = run_cycle(&rt, &src).await.expect("cycle2");
        assert!(out2.is_empty(), "同一事件重复轮询 → 去重，不再产出");

        let pending = rt.store.list_suggestions("pending", 100).expect("list");
        assert_eq!(pending.len(), 2, "库里仍是两条 pending");
    }

    #[tokio::test]
    async fn accept_creates_task_and_dismiss_does_not() {
        let rt = runtime();
        let src: Vec<Box<dyn Source>> = vec![Box::new(FakeSource {
            name: "reminders",
            events: vec![deadline_event("c"), deadline_event("d")],
        })];
        let out = run_cycle(&rt, &src).await.expect("cycle");

        // accept：建任务（PRD §7.2：只建 queued 任务，R2+ 停审批闸门——
        // 分级对象 task.create 是 R0，不触发闸门；闸门行为归 run_task 测）。
        rt.store
            .decide_suggestion(&out[0].id, "accepted", crate::util::now_ms())
            .expect("decide")
            .expect("pending");
        let task = rt
            .create_task(
                &format!("{}（来自主动建议 {}）", out[0].detail, out[0].id),
                Some(&out[0].title),
            )
            .expect("task");
        assert_eq!(task.title, "事件c");

        // dismiss：不建任务，状态变化。
        rt.store
            .decide_suggestion(&out[1].id, "dismissed", crate::util::now_ms())
            .expect("dismiss")
            .expect("pending");
        assert!(rt
            .store
            .list_suggestions("pending", 100)
            .expect("list")
            .is_empty());

        // 决定后的建议不可再决定（幂等防重放）。
        assert!(
            rt.store
                .decide_suggestion(&out[0].id, "accepted", crate::util::now_ms())
                .expect("re-decide")
                .is_none(),
            "已决定的建议再次 decide → None"
        );

        // 审计可回溯：system 伪任务下有 note。
        let notes = rt.store.events("system", None, None).expect("audit");
        assert!(notes
            .iter()
            .any(|e| e.kind.to_string().contains("proactive")));
    }

    #[tokio::test]
    async fn disabled_pipeline_is_noop() {
        std::env::set_var("PALLY_SECRET_BACKEND", "memory"); // 测试隔离：不碰 Keychain
        let cfg = Config {
            data_dir: std::env::temp_dir()
                .join(format!("pally-pro-test-{}", uuid::Uuid::now_v7().simple())),
            proactive: ProactiveConfig {
                enabled: false,
                ..ProactiveConfig::default()
            },
            model_provider: "faux".into(),
            ..Config::default()
        };
        let rt = Arc::new(Runtime::open(cfg).expect("runtime"));
        let src: Vec<Box<dyn Source>> = vec![Box::new(FakeSource {
            name: "reminders",
            events: vec![deadline_event("x")],
        })];
        let out = run_cycle(&rt, &src).await.expect("cycle");
        assert!(out.is_empty(), "关闭时零产出");
    }
}
