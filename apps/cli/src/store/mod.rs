//! SQLite 持久化：任务、事件、审批、审计。
//!
//! 与 `session/`（octet 的对话会话）**分开**：
//! session 是执行连续性（崩溃恢复单位），这里是**业务状态与审计**（授权判定依据）。
//! 见 `docs/ARCHITECTURE.md` §1.1 的说明，两者不可合并。
//!
//! 约定：
//! - 全部表带 `schema_version`；迁移只向前（`migrations` 数组），不支持隐式降级。
//! - 审计表**不落密钥、不落正文**（NFR-PRIV-1）。

use std::path::Path;
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::{Arc, Mutex};

use rusqlite::{params, Connection, OpenFlags, OptionalExtension};

use crate::error::{Error, Result};
use crate::runtime::run::{
    self, ActionType, PendingExec, Run, RunInboxRecord, RunState, RunStep, StepState,
    UncertainResolution,
};
use crate::runtime::task::{EventKind, Task, TaskEvent, TaskState};

/// `can_resume_run` 与 `run_inbox` 共用的安全续跑判定（别名固定为 `r`）。
///
/// 已确认完成的外部写不再永久 blocking：只要有幂等结果或人工 `confirmed_applied`
/// 留痕，就允许从后续中断继续；`uncertain` 与未决审批始终阻断。
const RUN_RESUME_SAFE_SQL: &str = "
    NOT EXISTS (SELECT 1 FROM run_steps u WHERE u.run_id=r.id AND u.status='uncertain')
    AND NOT EXISTS (SELECT 1 FROM approvals a WHERE a.task_id=r.task_id AND a.status='pending')
    AND NOT EXISTS (
        SELECT 1 FROM run_steps x
        WHERE x.run_id=r.id AND x.status='completed'
          AND x.action_type NOT IN ('read_only','idempotent_write')
          AND COALESCE(x.resolution,'') <> 'confirmed_applied'
          AND NOT EXISTS (SELECT 1 FROM idempotency i WHERE i.key=x.idempotency_key)
    )
    AND CASE WHEN r.current_step_id IS NULL THEN 1
         ELSE EXISTS(SELECT 1 FROM run_steps c WHERE c.id=r.current_step_id
             AND c.action_type IN ('read_only','idempotent_write')
             AND c.status IN ('prepared','dispatched','failed')) END
";

/// 迁移脚本：**版本号 = 数组位置（索引 + 1）**，不是注释里写的数字。
/// **只追加，不改历史**：新迁移只能 push 到数组**末尾**；插到中间会让已越过该
/// 位置的老库永远跳过它（v10 `task_deps` 曾因此在升级库上漏建，见 v15）。
/// 注释里的 `vN` 必须与位置一致，不要按功能开发顺序编号。
const MIGRATIONS: &[&str] = &[
    // v1：初始 schema
    r#"
    CREATE TABLE IF NOT EXISTS tasks (
        id            TEXT PRIMARY KEY,
        title         TEXT NOT NULL,
        prompt        TEXT NOT NULL,
        state         TEXT NOT NULL,
        seq           INTEGER NOT NULL DEFAULT 0,
        step_seq      INTEGER NOT NULL DEFAULT 0,
        session_id    TEXT,
        last_error    TEXT,
        created_at    INTEGER NOT NULL,
        updated_at    INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS task_events (
        event_id       TEXT PRIMARY KEY,
        task_id        TEXT NOT NULL,
        seq            INTEGER NOT NULL,
        kind           TEXT NOT NULL,
        payload        TEXT NOT NULL,
        schema_version INTEGER NOT NULL,
        created_at     INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_events_task_seq ON task_events(task_id, seq);
    CREATE TABLE IF NOT EXISTS approvals (
        id             TEXT PRIMARY KEY,
        task_id        TEXT NOT NULL,
        action         TEXT NOT NULL,
        resource       TEXT NOT NULL,
        params_hash    TEXT NOT NULL,
        risk           TEXT NOT NULL,
        expires_at     INTEGER NOT NULL,
        status         TEXT NOT NULL,
        reason         TEXT,
        created_at     INTEGER NOT NULL,
        decided_at     INTEGER
    );
    CREATE INDEX IF NOT EXISTS idx_approvals_task ON approvals(task_id, status);
    CREATE TABLE IF NOT EXISTS idempotency (
        key         TEXT PRIMARY KEY,
        tool        TEXT NOT NULL,
        result      TEXT NOT NULL,
        created_at  INTEGER NOT NULL
    );
    "#,
    // v2：待执行请求（审批通过后仍要能真正执行；否则闸门只是装饰）
    r#"
    CREATE TABLE IF NOT EXISTS pending_exec (
        approval_id  TEXT PRIMARY KEY,
        task_id      TEXT NOT NULL,
        tool         TEXT NOT NULL,
        resource     TEXT NOT NULL,
        params       TEXT NOT NULL,
        created_at   INTEGER NOT NULL
    );
    "#,
    // v3：设备注册表（P0.12 最小控制面）。只存 device_secret 的哈希，
    // 明文只在注册时下发一次（与密钥同一纪律）。
    r#"
    CREATE TABLE IF NOT EXISTS devices (
        id           TEXT PRIMARY KEY,
        name         TEXT NOT NULL,
        secret_hash  TEXT NOT NULL,
        created_at   INTEGER NOT NULL,
        revoked_at   INTEGER
    );
    "#,
    // v4：性能索引 —— tasks 列表排序、审批历史排序与状态快速查找
    r#"
    CREATE INDEX IF NOT EXISTS idx_tasks_created_at ON tasks(created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_approvals_created_at ON approvals(created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_approvals_status_created ON approvals(status, created_at DESC);
    "#,
    // v5：任务产出输出（记录助手回复或执行结果文本）
    r#"
    ALTER TABLE tasks ADD COLUMN result TEXT;
    "#,
    // v6：同步游标（P1.3 连接恢复）。每个客户端一条：客户端确认消费到
    // 哪个 seq（`last_acked_seq`），断线重连从这里续传，不丢不重
    // （NFR-REL-1）。`acked_at` 供排查；游标只前进（回退由 update 拒绝）。
    r#"
    CREATE TABLE IF NOT EXISTS sync_cursors (
        client_id       TEXT PRIMARY KEY,
        last_acked_seq  INTEGER NOT NULL,
        acked_at        INTEGER NOT NULL
    );
    "#,
    // v7：主动服务（P1.4/P1.5）。seen_sources 做 Source 级去重（同一条
    // 外部事件只产生一次建议）；suggestions 是流水线的产出——外部事件
    // **只产出建议**，执行永远由用户 accept 触发（PRD §7.2）。
    r#"
    CREATE TABLE IF NOT EXISTS seen_sources (
        dedupe_key   TEXT PRIMARY KEY,
        seen_at      INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS suggestions (
        id           TEXT PRIMARY KEY,
        source       TEXT NOT NULL,
        ext_id       TEXT NOT NULL,
        title        TEXT NOT NULL,
        detail       TEXT NOT NULL,
        risk         TEXT NOT NULL,
        reason       TEXT NOT NULL,
        dedupe_key   TEXT NOT NULL,
        status       TEXT NOT NULL DEFAULT 'pending',
        created_at   INTEGER NOT NULL,
        decided_at   INTEGER
    );
    CREATE INDEX IF NOT EXISTS idx_suggestions_status ON suggestions(status, created_at DESC);
    "#,
    // v8：心跳与设备公钥（P1.1 控制面补全）。`last_seen` = 该设备最近一次
    // 活跃（换票/用票成功/显式心跳）；`device_pubkey` = 设备 Ed25519 公钥
    // （hex，P2.1 Federation 验签地基；注册/轮换时设置）。
    r#"
    ALTER TABLE devices ADD COLUMN last_seen INTEGER;
    ALTER TABLE devices ADD COLUMN device_pubkey TEXT;
    "#,
    // v9：模型用量（PRD §7.1 `UsageRecord`，P1.7 成本基线原料）。
    // 只存数字与模型标识，不落提示词/回复正文（NFR-PRIV-1）。
    r#"
    CREATE TABLE IF NOT EXISTS usage_records (
        id            TEXT PRIMARY KEY,
        task_id       TEXT NOT NULL,
        created_at    INTEGER NOT NULL,
        provider      TEXT NOT NULL,
        model         TEXT NOT NULL,
        input_tokens  INTEGER NOT NULL,
        output_tokens INTEGER NOT NULL,
        cache_read    INTEGER NOT NULL,
        cache_write   INTEGER NOT NULL,
        total_tokens  INTEGER NOT NULL,
        cost_usd      REAL NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_usage_created ON usage_records(created_at DESC);
    "#,
    // v10：任务依赖 DAG（P3.2）——父任务 → 子任务的有向无环边。
    // kind: fanout（委派）/ join（聚合依赖）；依赖环在创建时拒绝。
    // 注意：这条当初被插在中间并误标 v14，位置上实为 v10——从 ≤v13 升上来的库
    // 因 user_version 已越过而跳过建表；全新库由这里建表，存量库由 v15 补建。
    r#"
    CREATE TABLE IF NOT EXISTS task_deps (
        parent_id   TEXT NOT NULL,
        child_id    TEXT NOT NULL,
        kind        TEXT NOT NULL,
        created_at  INTEGER NOT NULL,
        PRIMARY KEY (parent_id, child_id)
    );
    CREATE INDEX IF NOT EXISTS idx_deps_child ON task_deps(child_id);
    "#,
    // v11：Federation（P2.1/P2.2）——对端公钥（可撤销）、接收去重（防重放）、
    // 收件箱（白名单字段原样，按不可信输入处理）。
    // 注：inbox 的 `read_at` 是 74eeaf1 事后直接改进这条语句的（违反只追加）；
    // 新库由此建出，已越过 v11 的老库靠 `migrate()` 末尾的 `ensure_column` 补列。
    r#"
    CREATE TABLE IF NOT EXISTS federation_peers (
        device_id      TEXT PRIMARY KEY,
        public_key_b64 TEXT NOT NULL,
        added_at       INTEGER NOT NULL,
        revoked_at     INTEGER
    );
    CREATE TABLE IF NOT EXISTS federation_seen (
        message_id TEXT PRIMARY KEY,
        seen_at    INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS federation_inbox (
        message_id  TEXT PRIMARY KEY,
        sender      TEXT NOT NULL,
        received_at INTEGER NOT NULL,
        expires_at  INTEGER NOT NULL,
        fields      TEXT NOT NULL,
        read_at     INTEGER
    );
    "#,
    // v12：投递回执（P2.4 双边回执）——发送方记录「对端已确认收到」。
    // 注：`federation_outbox` 是 f8315d2 事后写进这条已发布语句的（违反只追加）；
    // 新库由此建出，已越过 v12 的老库由 v15 补建。
    r#"
    CREATE TABLE IF NOT EXISTS federation_outbox (
        message_id  TEXT PRIMARY KEY,
        peer        TEXT NOT NULL,
        envelope    TEXT NOT NULL,   -- 完整信封（含密文载荷）
        queued_at   INTEGER NOT NULL,
        sent_at     INTEGER
    );
    CREATE TABLE IF NOT EXISTS federation_receipts (
        message_id  TEXT PRIMARY KEY,
        peer        TEXT NOT NULL,
        received_at INTEGER NOT NULL,
        recorded_at INTEGER NOT NULL
    );
    "#,
    // v13：对端 X25519 公钥（Bot↔Bot 端到端加密，P2.2）。可空——
    // 老对端只登记了签名公钥时，出站按明文发送（并提示）。
    r#"
    ALTER TABLE federation_peers ADD COLUMN enc_key_b64 TEXT;
    "#,
    // v14：P2.4 一次性短时许可 + P2.5 持续规则（ADR-0005：默认不分享；
    // 出站共享必须有「一次性许可」或「范围有限、可撤销、有期限的规则」）。
    r#"
    CREATE TABLE IF NOT EXISTS federation_permits (
        id          TEXT PRIMARY KEY,
        peer        TEXT NOT NULL,
        fields      TEXT NOT NULL,      -- JSON 数组：允许的字段名
        created_at  INTEGER NOT NULL,
        expires_at  INTEGER NOT NULL,
        consumed_at INTEGER              -- 非空 = 已用（一次性）
    );
    CREATE TABLE IF NOT EXISTS federation_rules (
        id          TEXT PRIMARY KEY,
        peer        TEXT NOT NULL,
        fields      TEXT NOT NULL,      -- JSON 数组：scope（允许字段）
        mode        TEXT NOT NULL,      -- once | recurring
        created_at  INTEGER NOT NULL,
        expires_at  INTEGER NOT NULL,
        revoked_at  INTEGER
    );
    "#,
    // v15：修复三处「改了历史」造成的 schema 漂移（全部幂等，四种库状态收敛）。
    // ① `task_deps`：v10 那条被插到数组中间，从 ≤v13 升上来的库 user_version
    //    已越过 v10 直接跳过建表，随后把 v14（federation_permits 空跑）当成新
    //    迁移吃掉——落到「user_version=14 却没有 task_deps」。v14 已烧掉，只能追加。
    // ② `federation_outbox`：f8315d2 把它写进了已发布的 v12 块里（同块的
    //    receipts 存在、outbox 缺失即为铁证），老库从未建过。
    // ③ `federation_inbox.read_at`：74eeaf1 把列直接改进了已发布的 v11 建表语句。
    //    ADD COLUMN 没有 IF NOT EXISTS、新库会撞「duplicate column」，所以不在
    //    这里做，由 `migrate()` 末尾的 `ensure_column` 按 table_info 守卫补列。
    // 建表语句与 v10 / v12 逐字一致。
    r#"
    CREATE TABLE IF NOT EXISTS task_deps (
        parent_id   TEXT NOT NULL,
        child_id    TEXT NOT NULL,
        kind        TEXT NOT NULL,
        created_at  INTEGER NOT NULL,
        PRIMARY KEY (parent_id, child_id)
    );
    CREATE INDEX IF NOT EXISTS idx_deps_child ON task_deps(child_id);
    CREATE TABLE IF NOT EXISTS federation_outbox (
        message_id  TEXT PRIMARY KEY,
        peer        TEXT NOT NULL,
        envelope    TEXT NOT NULL,   -- 完整信封（含密文载荷）
        queued_at   INTEGER NOT NULL,
        sent_at     INTEGER
    );
    "#,
    // v16：健康样本（P1.12「心情 ← HRV」）。iOS 壳经 HealthKit 授权读取后经
    // 原生专用端点推送；只存数字（时间戳毫秒 + SDNN 毫秒），不落任何正文。
    // recorded_at 主键 → 重复推送幂等覆盖（同一样本同时间戳）。
    r#"
    CREATE TABLE IF NOT EXISTS health_samples (
        recorded_at  INTEGER PRIMARY KEY,   -- 样本结束时间（epoch 毫秒）
        value_ms     REAL NOT NULL,         -- HRV SDNN（毫秒）
        synced_at    INTEGER NOT NULL       -- 最近一次入库时间（epoch 毫秒）
    );
    "#,
    // v17：消费记录（P1.12「消费」）。用户在会话里发账单，模型提取后经
    // `spend_log` 工具记账——没有系统数据源，账本内容全部来自用户主动提供。
    // 只存数字与用户给的分类/备注文本，不碰任何支付通道。
    r#"
    CREATE TABLE IF NOT EXISTS spend_records (
        id          INTEGER PRIMARY KEY AUTOINCREMENT,
        amount      REAL NOT NULL,          -- 支出金额（正数，货币单位随用户语境）
        category    TEXT,                   -- 用户/模型给的分类，可空
        note        TEXT,                   -- 用户/模型给的备注，可空
        spent_at    INTEGER NOT NULL,       -- 消费发生时间（epoch 毫秒）
        created_at  INTEGER NOT NULL        -- 记账时间（epoch 毫秒）
    );
    CREATE INDEX IF NOT EXISTS idx_spend_spent_at ON spend_records(spent_at);
    "#,
    // v18：健康样本扩指标（P1.12 余项「心率 / 睡眠同一管线」）。原表主键只有
    // recorded_at，多指标会在同一刻度相撞，且 `value_ms` 列名绑死 HRV 单位——
    // 重建为主键 (metric, recorded_at) + 通用 `value` 列。存量行全部归属
    // `hrv_sdnn`（v16 时代只有 HRV 一种指标），数值原样搬移。
    r#"
    CREATE TABLE health_samples_v18 (
        recorded_at  INTEGER NOT NULL,   -- 样本结束时间（epoch 毫秒）
        metric       TEXT NOT NULL,      -- 指标：hrv_sdnn / resting_hr / sleep_minutes
        value        REAL NOT NULL,      -- 按 metric 的数值（毫秒 / bpm / 分钟）
        synced_at    INTEGER NOT NULL,   -- 最近一次入库时间（epoch 毫秒）
        PRIMARY KEY (metric, recorded_at)
    );
    INSERT INTO health_samples_v18 (recorded_at, metric, value, synced_at)
        SELECT recorded_at, 'hrv_sdnn', value_ms, synced_at FROM health_samples;
    DROP TABLE health_samples;
    ALTER TABLE health_samples_v18 RENAME TO health_samples;
    "#,
    // v19：模型 Profile（每个助理可用各自的模型）。`model_profiles` 存
    // provider/model/端点（不含密钥——Key 在 Keychain 命名条目
    // `model-api-key:<profile_id>`）；id 复用导入候选 id（如 `pi:openai`）。
    // 同时给任务行加 `model_profile` 列：创建任务时钉扎，续跑沿用同一
    // profile（改助理的模型只影响之后的对话）。
    r#"
    CREATE TABLE IF NOT EXISTS model_profiles (
        id          TEXT PRIMARY KEY,
        provider    TEXT NOT NULL,
        model       TEXT NOT NULL,
        base_url    TEXT,
        label       TEXT,
        created_at  INTEGER NOT NULL
    );
    ALTER TABLE tasks ADD COLUMN model_profile TEXT;
    "#,
    // v20：桌面通知 feed（P1.22）。CLI 决定「什么时候可以打扰」——
    // 主动建议在免打扰窗口内只累积，窗口外且未超频率上限才写一行；
    // 桌面按 `/v1/notifications/pending` 取、弹原生通知、再 ack。
    // 通知不是正文：只存标题/短句与引用 id；不落 prompt / 回复 / 邮件正文。
    r#"
    CREATE TABLE IF NOT EXISTS notifications (
        id          TEXT PRIMARY KEY,
        dedupe_key  TEXT NOT NULL UNIQUE,
        kind        TEXT NOT NULL,
        ref_id      TEXT,
        title       TEXT NOT NULL,
        body        TEXT NOT NULL,
        created_at  INTEGER NOT NULL,
        ack_at      INTEGER
    );
    CREATE INDEX IF NOT EXISTS idx_notifications_pending
        ON notifications(ack_at, created_at);
    "#,
    // v21：助理长期记忆（用户级，跨助理共享）。记忆是模型在对话里主动存下的
    // 事实 / 偏好（内容由 AGENT_RULES 引导，不是对话正文落库）；哪次任务存的
    // 由任务事件（工具调用带 args）溯源，表里不重复存。检索当时用 LIKE 子串
    // （unicode61 把连续中文当整句一个 token，中文查不回）；v23 已上 FTS5
    // trigram，LIKE 保留为短查询回落。
    r#"
    CREATE TABLE IF NOT EXISTS memories (
        id         TEXT PRIMARY KEY,
        content    TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
    );
    "#,
    // v22：助理 Soul（P1.26）——按助理的人格底稿（OpenClaw SOUL.md /
    // Letta core-memory 的本库化）。真源在 CLI：模型经 soul_note 自我追加
    // （自进化），用户经 /v1/soul/set 编辑；run 时按任务标题前缀归属注入提示词。
    r#"
    CREATE TABLE IF NOT EXISTS souls (
        bot_id     TEXT PRIMARY KEY,
        content    TEXT NOT NULL,
        updated_at INTEGER NOT NULL
    );
    "#,
    // v23：长期记忆全文索引。FTS5 trigram（SQLite 自带，零外部依赖）：unicode61
    // 把连续中文当整句一个 token、中文查不回，trigram 按 3 字滑窗切 token，
    // 中文 ≥3 字子串全命中；<3 字查询在 memory_search 内回落 LIKE。external
    // content 表 + 三条触发器与 memories 同步，迁移内回填存量。分词级匹配与
    // 拼音（libsimple）等记忆量或检索噪声成为实际问题再上。
    r#"
    CREATE VIRTUAL TABLE memories_fts USING fts5(
        content,
        content='memories',
        content_rowid='rowid',
        tokenize='trigram'
    );
    INSERT INTO memories_fts(rowid, content) SELECT rowid, content FROM memories;
    CREATE TRIGGER memories_ai AFTER INSERT ON memories BEGIN
        INSERT INTO memories_fts(rowid, content) VALUES (new.rowid, new.content);
    END;
    CREATE TRIGGER memories_ad AFTER DELETE ON memories BEGIN
        INSERT INTO memories_fts(memories_fts, rowid, content)
            VALUES ('delete', old.rowid, old.content);
    END;
    CREATE TRIGGER memories_au AFTER UPDATE ON memories BEGIN
        INSERT INTO memories_fts(memories_fts, rowid, content)
            VALUES ('delete', old.rowid, old.content);
        INSERT INTO memories_fts(rowid, content) VALUES (new.rowid, new.content);
    END;
    "#,
    // v24：记忆治理三列（双时态极简版——入库 / 刷新时刻已由 created_at /
    // updated_at 承担，这里只补事实有效期与消费侧元数据）。importance 暂只
    // 落库不参与排序；last_accessed 由注入消费时 touch；invalid_at 行保留供
    // 审计，检索与注入不再返回。
    r#"
    ALTER TABLE memories ADD COLUMN importance INTEGER NOT NULL DEFAULT 5;
    ALTER TABLE memories ADD COLUMN last_accessed INTEGER;
    ALTER TABLE memories ADD COLUMN invalid_at INTEGER;
    "#,
    // v25：对话 feed（双 Agent 主 Bot，ADR-0033）。Chat Agent 的会话行：
    // user 行是双写的用户消息（Chat Agent 的上下文）；assistant 行是对用户
    // 可见的回复（单调 seq，壳按游标增量拉取）；event 行是给 Chat Agent 的
    // 内部触发（后台汇报 / 终态），进上下文但不对外。正文只在会话语义下落库
    // （与 tasks.result / session JSONL 同口径），日志与事件流仍只有预览。
    r#"
    CREATE TABLE IF NOT EXISTS chat_messages (
        seq        INTEGER PRIMARY KEY AUTOINCREMENT,
        bot_id     TEXT NOT NULL,
        role       TEXT NOT NULL,
        text       TEXT NOT NULL,
        task_id    TEXT,
        created_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_chat_bot ON chat_messages(bot_id, seq);
    "#,
    // v26：项目（个人工作区，ADR-0034）。把「同一目标下的多个任务」收进一个
    // 作用域，并给它们一份共享上下文（project_docs 注入项目内每个任务的提示词）。
    // 任务行加 project_id（可空，历史任务不属于任何项目）；root_dir 用于按
    // 工作目录自动归属。不含任何多人协作字段（P3.6 冻结，本地单用户）。
    r#"
    CREATE TABLE IF NOT EXISTS projects (
        id          TEXT PRIMARY KEY,
        name        TEXT NOT NULL,
        root_dir    TEXT NOT NULL,
        created_at  INTEGER NOT NULL,
        updated_at  INTEGER NOT NULL,
        archived_at INTEGER
    );
    CREATE UNIQUE INDEX IF NOT EXISTS idx_projects_name ON projects(name);
    CREATE TABLE IF NOT EXISTS project_docs (
        id         TEXT PRIMARY KEY,
        project_id TEXT NOT NULL,
        title      TEXT NOT NULL,
        body       TEXT NOT NULL,
        updated_at INTEGER NOT NULL
    );
    CREATE UNIQUE INDEX IF NOT EXISTS idx_project_docs_title
        ON project_docs(project_id, title);
    ALTER TABLE tasks ADD COLUMN project_id TEXT;
    CREATE INDEX IF NOT EXISTS idx_tasks_project ON tasks(project_id, created_at DESC);
    "#,
    // v27：每次调用所用模型的真实上下文窗口。会话页的上下文点阵不能再把
    // 「一窗」写死成 128K——运行时的模型描述自带 context_window（200K / 1M…），
    // 记账时一并落库；v27 之前的老行没有这一列（NULL），展示侧回落缺省口径。
    r#"
    ALTER TABLE usage_records ADD COLUMN context_window INTEGER;
    "#,
    // v28：模型 Profile 的真实上下文窗口（导入时随模型数据迁来：pi
    // `contextWindow` / OpenCode `limit.context` / Codex `model_context_window`）。
    // NULL = 导入来源没给，别拿 128K 冒充用户模型；展示侧只在未知时回落。
    r#"
    ALTER TABLE model_profiles ADD COLUMN context_window INTEGER;
    "#,
    // v29：记忆管理器元数据。旧记忆来源无法可靠还原，明确标为 legacy/unknown；
    // expires_at 为空表示无自动过期，过期记忆不再检索或注入。
    r#"
    ALTER TABLE memories ADD COLUMN source TEXT NOT NULL DEFAULT 'legacy/unknown';
    ALTER TABLE memories ADD COLUMN expires_at INTEGER;
    CREATE INDEX IF NOT EXISTS idx_memories_expiry ON memories(expires_at);
    "#,
    // v30：Run/Step 持久化。步骤先 prepared，发出后 dispatched；未知写结果
    // 转 uncertain 并阻止重放。补偿 payload 仅由实现了可靠逆操作的工具写入。
    r#"
    CREATE TABLE IF NOT EXISTS runs (
        id                 TEXT PRIMARY KEY,
        task_id            TEXT NOT NULL,
        status             TEXT NOT NULL,
        current_step_id    TEXT,
        checkpoint_step_id TEXT,
        created_at         INTEGER NOT NULL,
        updated_at         INTEGER NOT NULL,
        last_error         TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_runs_task_created ON runs(task_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_runs_status ON runs(status, updated_at DESC);
    CREATE TABLE IF NOT EXISTS run_steps (
        id               TEXT PRIMARY KEY,
        run_id           TEXT NOT NULL,
        action           TEXT NOT NULL,
        action_type      TEXT NOT NULL,
        status           TEXT NOT NULL,
        attempts         INTEGER NOT NULL DEFAULT 1,
        idempotency_key  TEXT NOT NULL UNIQUE,
        params_hash      TEXT NOT NULL,
        undo_kind        TEXT,
        undo_payload     TEXT,
        undo_available   INTEGER NOT NULL DEFAULT 0,
        undo_expires_at  INTEGER,
        undo_status      TEXT NOT NULL DEFAULT 'unavailable',
        created_at       INTEGER NOT NULL,
        updated_at       INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_run_steps_run_created ON run_steps(run_id, created_at);
    CREATE INDEX IF NOT EXISTS idx_run_steps_undo ON run_steps(undo_available, undo_expires_at);
    "#,
    // v31：长期记忆按服务端登记的助理隔离。旧共享行固定归属 legacy_shared；
    // 只有显式 memory.migrate 才能改变其 agent_id。来源任务仅存任务 ID，不存正文。
    r#"
    ALTER TABLE memories ADD COLUMN agent_id TEXT NOT NULL DEFAULT 'legacy_shared';
    ALTER TABLE memories ADD COLUMN source_task_id TEXT;
    CREATE INDEX IF NOT EXISTS idx_memories_agent_updated ON memories(agent_id, updated_at DESC);
    CREATE INDEX IF NOT EXISTS idx_memories_agent_expiry ON memories(agent_id, expires_at);
    CREATE INDEX IF NOT EXISTS idx_memories_source_task ON memories(source_task_id);
    CREATE TABLE IF NOT EXISTS agents (
        agent_id    TEXT PRIMARY KEY,
        name        TEXT NOT NULL DEFAULT '',
        created_at  INTEGER NOT NULL,
        updated_at  INTEGER NOT NULL
    );
    "#,
    // v32：Group/Message/TaskAssignment、显式上下文 scope 与事件游标；不扩大工具授权。
    // 每个写请求使用服务端验证的 idempotency key；事件只存实体 ID 和状态，不复制正文。
    r#"
    ALTER TABLE run_steps ADD COLUMN resolution TEXT;
    ALTER TABLE run_steps ADD COLUMN resolved_at INTEGER;
    CREATE TABLE IF NOT EXISTS collab_groups (
        id TEXT PRIMARY KEY,
        owner_user_id TEXT NOT NULL,
        title TEXT NOT NULL,
        revision INTEGER NOT NULL DEFAULT 1,
        idempotency_key TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL,
        UNIQUE(owner_user_id,idempotency_key)
    );
    CREATE INDEX IF NOT EXISTS idx_collab_groups_owner ON collab_groups(owner_user_id,updated_at DESC);
    CREATE TABLE IF NOT EXISTS collab_group_members (
        group_id TEXT NOT NULL,
        actor_type TEXT NOT NULL CHECK(actor_type IN ('user','assistant')),
        actor_id TEXT NOT NULL,
        role TEXT NOT NULL CHECK(role IN ('owner','coordinator','member','observer')),
        status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','invited','removed')),
        created_at INTEGER NOT NULL,
        PRIMARY KEY(group_id,actor_type,actor_id)
    );
    CREATE INDEX IF NOT EXISTS idx_collab_members_actor ON collab_group_members(actor_type,actor_id,status);
    CREATE TABLE IF NOT EXISTS collab_messages (
        id TEXT PRIMARY KEY,
        group_id TEXT NOT NULL,
        sequence INTEGER NOT NULL,
        sender_type TEXT NOT NULL CHECK(sender_type IN ('user','assistant')),
        sender_id TEXT NOT NULL,
        body TEXT NOT NULL,
        attachment_ids_json TEXT NOT NULL DEFAULT '[]',
        idempotency_key TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        UNIQUE(group_id,sequence),
        UNIQUE(group_id,idempotency_key)
    );
    CREATE INDEX IF NOT EXISTS idx_collab_messages_group_seq ON collab_messages(group_id,sequence DESC);
    CREATE TABLE IF NOT EXISTS collab_attachments (
        id TEXT PRIMARY KEY,
        group_id TEXT NOT NULL,
        owner_user_id TEXT NOT NULL,
        name TEXT NOT NULL,
        media_type TEXT NOT NULL,
        content BLOB NOT NULL,
        sha256 TEXT NOT NULL,
        created_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS collab_previews (
        id TEXT PRIMARY KEY,
        group_id TEXT NOT NULL,
        owner_user_id TEXT NOT NULL,
        recipient_agent_id TEXT NOT NULL,
        requested_actions_json TEXT NOT NULL,
        effective_actions_json TEXT NOT NULL,
        denied_actions_json TEXT NOT NULL,
        access_mode TEXT NOT NULL CHECK(access_mode IN ('read_only','scoped')),
        state TEXT NOT NULL CHECK(state IN ('preview_only','consumed','revoked','expired')),
        expires_at INTEGER NOT NULL,
        created_at INTEGER NOT NULL,
        consumed_at INTEGER
    );
    CREATE TABLE IF NOT EXISTS collab_preview_items (
        preview_id TEXT NOT NULL,
        kind TEXT NOT NULL CHECK(kind IN ('message','attachment')),
        item_id TEXT NOT NULL,
        label TEXT NOT NULL,
        safe_excerpt TEXT,
        mime_type TEXT,
        source_hash TEXT NOT NULL,
        access TEXT NOT NULL DEFAULT 'read_only' CHECK(access='read_only'),
        ordinal INTEGER NOT NULL,
        PRIMARY KEY(preview_id,kind,item_id)
    );
    CREATE TABLE IF NOT EXISTS collab_assignments (
        id TEXT PRIMARY KEY,
        group_id TEXT NOT NULL,
        parent_assignment_id TEXT,
        created_by_user_id TEXT NOT NULL,
        assignee_agent_id TEXT NOT NULL,
        title TEXT NOT NULL,
        status TEXT NOT NULL CHECK(status IN ('pending','accepted','declined','running','waiting_user','completed','failed','cancel_requested','cancelled')),
        task_id TEXT,
        run_id TEXT,
        preview_id TEXT NOT NULL,
        context_bundle_id TEXT NOT NULL,
        delegation_chain_json TEXT NOT NULL DEFAULT '[]',
        idempotency_key TEXT NOT NULL,
        cancel_idempotency_key TEXT,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL,
        UNIQUE(group_id,idempotency_key)
    );
    CREATE INDEX IF NOT EXISTS idx_collab_assignments_group ON collab_assignments(group_id,created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_collab_assignments_task ON collab_assignments(task_id);
    CREATE TABLE IF NOT EXISTS collab_context_bundles (
        id TEXT PRIMARY KEY,
        group_id TEXT NOT NULL,
        assignment_id TEXT NOT NULL,
        owner_user_id TEXT NOT NULL,
        allowed_actions_json TEXT NOT NULL,
        status TEXT NOT NULL CHECK(status IN ('active','revoked')),
        expires_at INTEGER NOT NULL,
        created_at INTEGER NOT NULL,
        revoked_at INTEGER
    );
    CREATE TABLE IF NOT EXISTS collab_context_items (
        bundle_id TEXT NOT NULL,
        item_type TEXT NOT NULL CHECK(item_type IN ('message','attachment')),
        item_id TEXT NOT NULL,
        ordinal INTEGER NOT NULL,
        PRIMARY KEY(bundle_id,item_type,item_id)
    );
    CREATE TABLE IF NOT EXISTS collab_events (
        sequence INTEGER PRIMARY KEY AUTOINCREMENT,
        group_id TEXT NOT NULL,
        event_type TEXT NOT NULL,
        payload_json TEXT NOT NULL,
        created_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_collab_events_group_seq ON collab_events(group_id,sequence);
    CREATE TABLE IF NOT EXISTS collab_idempotency (
        idempotency_key TEXT PRIMARY KEY,
        owner_user_id TEXT NOT NULL,
        method TEXT NOT NULL,
        request_hash TEXT NOT NULL DEFAULT '',
        response_json TEXT NOT NULL,
        created_at INTEGER NOT NULL
    );
    "#,
    // v33：Run 由 assignment_id 稳定去重；assignment.run_id 写入失败后可按来源键恢复。
    r#"
    CREATE TABLE IF NOT EXISTS collab_assignment_runs (
        assignment_id TEXT PRIMARY KEY REFERENCES collab_assignments(id),
        run_id TEXT NOT NULL UNIQUE REFERENCES runs(id),
        task_id TEXT NOT NULL REFERENCES tasks(id),
        created_at INTEGER NOT NULL
    );
    INSERT OR IGNORE INTO collab_assignment_runs(assignment_id,run_id,task_id,created_at)
        SELECT a.id,a.run_id,a.task_id,a.updated_at
        FROM collab_assignments a
        JOIN runs r ON r.id=a.run_id AND r.task_id=a.task_id
        WHERE a.run_id IS NOT NULL AND a.task_id IS NOT NULL;
    "#,
    // v34：A2UI v1.0 的 task-scoped session、顺序帧、envelope、surface 与
    // renderer event 幂等记录。sessionId 严格等于服务端 Task.id。
    // （v35 起放宽：ADR-0040 单 Agent 后前台流 owner 用 bot 级伪任务 `chat:<bot>`。）
    r#"
    CREATE UNIQUE INDEX IF NOT EXISTS idx_chat_messages_a2ui_owner
        ON chat_messages(seq, task_id, bot_id);
    CREATE TABLE IF NOT EXISTS a2ui_sessions (
        session_id TEXT PRIMARY KEY,
        task_id TEXT NOT NULL UNIQUE REFERENCES tasks(id),
        bot_id TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        CHECK(session_id = task_id),
        UNIQUE(session_id, task_id, bot_id)
    );
    CREATE TABLE IF NOT EXISTS a2ui_streams (
        stream_id TEXT PRIMARY KEY,
        task_id TEXT NOT NULL,
        bot_id TEXT NOT NULL,
        session_id TEXT NOT NULL,
        source_message_id INTEGER NOT NULL UNIQUE,
        status TEXT NOT NULL DEFAULT 'open' CHECK(status IN ('open','complete','error')),
        last_seq INTEGER NOT NULL DEFAULT 0 CHECK(last_seq >= 0),
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL,
        UNIQUE(stream_id, task_id, bot_id, session_id, source_message_id),
        FOREIGN KEY(session_id, task_id, bot_id)
            REFERENCES a2ui_sessions(session_id, task_id, bot_id),
        FOREIGN KEY(source_message_id, task_id, bot_id)
            REFERENCES chat_messages(seq, task_id, bot_id)
    );
    CREATE INDEX IF NOT EXISTS idx_a2ui_streams_session_created
        ON a2ui_streams(session_id, created_at DESC);
    CREATE TABLE IF NOT EXISTS a2ui_start_requests (
        bot_id TEXT NOT NULL,
        request_id TEXT NOT NULL,
        request_hash TEXT NOT NULL,
        stream_id TEXT REFERENCES a2ui_streams(stream_id),
        status TEXT NOT NULL CHECK(status IN ('processing','complete','error')),
        receipt_json TEXT,
        error_code TEXT,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL,
        PRIMARY KEY(bot_id, request_id),
        CHECK((status='complete' AND receipt_json IS NOT NULL AND error_code IS NULL)
            OR (status='error' AND receipt_json IS NULL AND error_code IS NOT NULL)
            OR (status='processing' AND receipt_json IS NULL AND error_code IS NULL))
    );
    CREATE TABLE IF NOT EXISTS a2ui_stream_frames (
        stream_id TEXT NOT NULL REFERENCES a2ui_streams(stream_id),
        seq INTEGER NOT NULL CHECK(seq > 0),
        frame_json TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        PRIMARY KEY(stream_id, seq)
    );
    CREATE TABLE IF NOT EXISTS a2ui_session_envelopes (
        session_seq INTEGER PRIMARY KEY AUTOINCREMENT,
        session_id TEXT NOT NULL,
        task_id TEXT NOT NULL,
        bot_id TEXT NOT NULL,
        source_message_id INTEGER NOT NULL,
        stream_id TEXT NOT NULL,
        surface_id TEXT,
        envelope_json TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        FOREIGN KEY(session_id, task_id, bot_id)
            REFERENCES a2ui_sessions(session_id, task_id, bot_id),
        FOREIGN KEY(stream_id, task_id, bot_id, session_id, source_message_id)
            REFERENCES a2ui_streams(stream_id, task_id, bot_id, session_id, source_message_id),
        FOREIGN KEY(source_message_id, task_id, bot_id)
            REFERENCES chat_messages(seq, task_id, bot_id)
    );
    CREATE INDEX IF NOT EXISTS idx_a2ui_envelopes_session_seq
        ON a2ui_session_envelopes(session_id, session_seq);
    CREATE TABLE IF NOT EXISTS a2ui_surfaces (
        session_id TEXT NOT NULL,
        surface_id TEXT NOT NULL,
        task_id TEXT NOT NULL,
        bot_id TEXT NOT NULL,
        source_message_id INTEGER NOT NULL,
        stream_id TEXT NOT NULL,
        catalog_id TEXT,
        send_data_model INTEGER NOT NULL DEFAULT 0 CHECK(send_data_model IN (0,1)),
        components_json TEXT NOT NULL,
        data_model_json TEXT NOT NULL,
        updated_at INTEGER NOT NULL,
        PRIMARY KEY(session_id, surface_id),
        FOREIGN KEY(session_id, task_id, bot_id)
            REFERENCES a2ui_sessions(session_id, task_id, bot_id),
        FOREIGN KEY(stream_id, task_id, bot_id, session_id, source_message_id)
            REFERENCES a2ui_streams(stream_id, task_id, bot_id, session_id, source_message_id),
        FOREIGN KEY(source_message_id, task_id, bot_id)
            REFERENCES chat_messages(seq, task_id, bot_id)
    );
    CREATE INDEX IF NOT EXISTS idx_a2ui_surfaces_owner
        ON a2ui_surfaces(session_id, source_message_id);
    CREATE TABLE IF NOT EXISTS a2ui_pending_functions (
        session_id TEXT NOT NULL,
        function_call_id TEXT NOT NULL,
        task_id TEXT NOT NULL,
        bot_id TEXT NOT NULL,
        source_message_id INTEGER NOT NULL,
        stream_id TEXT NOT NULL,
        surface_id TEXT,
        function_name TEXT NOT NULL,
        catalog_id TEXT NOT NULL,
        call_json TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','resolved')),
        response_json TEXT,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL,
        PRIMARY KEY(session_id, function_call_id),
        FOREIGN KEY(session_id, task_id, bot_id)
            REFERENCES a2ui_sessions(session_id, task_id, bot_id),
        FOREIGN KEY(stream_id, task_id, bot_id, session_id, source_message_id)
            REFERENCES a2ui_streams(stream_id, task_id, bot_id, session_id, source_message_id),
        FOREIGN KEY(source_message_id, task_id, bot_id)
            REFERENCES chat_messages(seq, task_id, bot_id)
    );
    CREATE TABLE IF NOT EXISTS a2ui_renderer_events (
        session_id TEXT NOT NULL,
        event_id TEXT NOT NULL,
        task_id TEXT NOT NULL,
        bot_id TEXT NOT NULL,
        source_message_id INTEGER NOT NULL,
        stream_id TEXT NOT NULL,
        request_hash TEXT NOT NULL,
        status TEXT NOT NULL CHECK(status IN ('processing','complete','error')),
        response_json TEXT,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL,
        PRIMARY KEY(session_id, event_id),
        FOREIGN KEY(session_id, task_id, bot_id)
            REFERENCES a2ui_sessions(session_id, task_id, bot_id),
        FOREIGN KEY(stream_id, task_id, bot_id, session_id, source_message_id)
            REFERENCES a2ui_streams(stream_id, task_id, bot_id, session_id, source_message_id),
        FOREIGN KEY(source_message_id, task_id, bot_id)
            REFERENCES chat_messages(seq, task_id, bot_id)
    );
    CREATE INDEX IF NOT EXISTS idx_a2ui_events_session_created
        ON a2ui_renderer_events(session_id, created_at DESC);
    "#,
    // v35：ADR-0040 单 Agent 收敛后，生产前台对话流的 owner 是 bot 级伪任务
    // `chat:<bot>`（非真实任务行）。v34 给 a2ui_sessions.task_id 加的
    // `REFERENCES tasks(id)` 会在 `PRAGMA foreign_keys=ON` 下以
    // FOREIGN KEY constraint failed 拒掉它——`/v1/chat/send/stream` 首次
    // 建流即 500。按官方改约束的重建法去 FK：建临时表→搬数据→删旧表→改名，
    // 全程 FK OFF、包在一个事务里。其余 a2ui 表都以 (session_id, task_id,
    // bot_id) 三元组链到 a2ui_sessions，伪 owner 落会话行后全部自洽。
    r#"
    PRAGMA foreign_keys=OFF;
    BEGIN;
    CREATE TABLE a2ui_sessions_v35 (
        session_id TEXT PRIMARY KEY,
        task_id TEXT NOT NULL UNIQUE,
        bot_id TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        CHECK(session_id = task_id),
        UNIQUE(session_id, task_id, bot_id)
    );
    INSERT INTO a2ui_sessions_v35(session_id,task_id,bot_id,created_at)
        SELECT session_id,task_id,bot_id,created_at FROM a2ui_sessions;
    DROP TABLE a2ui_sessions;
    ALTER TABLE a2ui_sessions_v35 RENAME TO a2ui_sessions;
    COMMIT;
    PRAGMA foreign_keys=ON;
    PRAGMA foreign_key_check;
    "#,
    // v36：Pally Kit 的任务级待办与目标（ADR-0047，octet 扩展机制的内建件）。
    // todo / goal 工具的持久状态；同一任务多条待办、至多一条 active 目标。
    r#"
    CREATE TABLE IF NOT EXISTS agent_todos (
        id TEXT PRIMARY KEY,
        task_id TEXT NOT NULL,
        content TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'pending'
            CHECK(status IN ('pending','in_progress','completed')),
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_agent_todos_task ON agent_todos(task_id, status);
    CREATE TABLE IF NOT EXISTS agent_goals (
        id TEXT PRIMARY KEY,
        task_id TEXT NOT NULL,
        statement TEXT NOT NULL,
        notes TEXT NOT NULL DEFAULT '',
        status TEXT NOT NULL DEFAULT 'active'
            CHECK(status IN ('active','archived')),
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_agent_goals_task ON agent_goals(task_id, status);
    "#,
    // v37：全局事件流排序索引——支撑 `/v1/sync/latest`（每 1s 探测）与 `events_since`
    // 按 `(created_at, task_id, seq)` 走索引扫描，消除全表扫描 + 临时排序。
    r#"
    CREATE INDEX IF NOT EXISTS idx_events_global_order
        ON task_events(created_at, task_id, seq);
    "#,
    // v38：助理绑定工作区与任务级 work_dir 钉扎。
    // agents.work_dir 存每个助理当前选定的工作目录（NULL = 沿用全局默认工作区）；
    // tasks.work_dir 在任务创建时钉扎有效工作目录，切换助理工作区不影响历史/在跑任务。
    r#"
    ALTER TABLE agents ADD COLUMN work_dir TEXT;
    ALTER TABLE tasks ADD COLUMN work_dir TEXT;
    "#,
    // v39：定时任务持久化表（Cron 表达式 + 下次执行时间戳）。
    r#"
    CREATE TABLE IF NOT EXISTS scheduled_tasks (
        id           TEXT PRIMARY KEY,
        title        TEXT NOT NULL,
        prompt       TEXT NOT NULL,
        bot_id       TEXT,
        cron_expr    TEXT NOT NULL,
        enabled      INTEGER NOT NULL DEFAULT 1,
        next_run_at  INTEGER,
        last_run_at  INTEGER,
        last_task_id TEXT,
        created_at   INTEGER NOT NULL,
        updated_at   INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_scheduled_tasks_due
        ON scheduled_tasks(enabled, next_run_at);
    "#,
    // v40：查询性能索引与 tasks.bot_id 归属列。
    // - `tasks.bot_id`：回填自 `bot:<id>:` 标题前缀，配合复合索引加速按助理过滤与用量统计；
    // - `idx_usage_task_created`：加速 `usage_daily` / `usage_context_recent` 关联查询；
    // - `idx_tasks_delivered`：局部索引支撑 `delivered_tasks_fingerprint` 走纯索引扫描。
    r#"
    ALTER TABLE tasks ADD COLUMN bot_id TEXT;
    UPDATE tasks
       SET bot_id = substr(title, 5, instr(substr(title, 5), ':') - 1)
     WHERE substr(title, 1, 4) = 'bot:' AND instr(substr(title, 5), ':') > 1;
    CREATE INDEX IF NOT EXISTS idx_tasks_bot_created ON tasks(bot_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_usage_task_created ON usage_records(task_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_tasks_delivered
        ON tasks(state, updated_at DESC)
        WHERE state = 'succeeded' AND result IS NOT NULL;
    "#,
    // v41：清理历史协议表，建立独立的纯文本聊天流表（chat_streams / chat_stream_frames / chat_start_requests）。
    r#"
    DROP TABLE IF EXISTS a2ui_renderer_events;
    DROP TABLE IF EXISTS a2ui_pending_functions;
    DROP TABLE IF EXISTS a2ui_surfaces;
    DROP TABLE IF EXISTS a2ui_session_envelopes;
    DROP TABLE IF EXISTS a2ui_stream_frames;
    DROP TABLE IF EXISTS a2ui_start_requests;
    DROP TABLE IF EXISTS a2ui_streams;
    DROP TABLE IF EXISTS a2ui_sessions;
    DROP INDEX IF EXISTS idx_chat_messages_a2ui_owner;
    CREATE UNIQUE INDEX IF NOT EXISTS idx_chat_messages_stream_owner
        ON chat_messages(seq, task_id, bot_id);
    CREATE TABLE IF NOT EXISTS chat_streams (
        stream_id TEXT PRIMARY KEY,
        task_id TEXT NOT NULL,
        bot_id TEXT NOT NULL,
        session_id TEXT NOT NULL,
        source_message_id INTEGER NOT NULL UNIQUE,
        status TEXT NOT NULL DEFAULT 'open' CHECK(status IN ('open','complete','error')),
        last_seq INTEGER NOT NULL DEFAULT 0 CHECK(last_seq >= 0),
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL,
        CHECK(session_id = task_id),
        FOREIGN KEY(source_message_id, task_id, bot_id)
            REFERENCES chat_messages(seq, task_id, bot_id)
    );
    CREATE INDEX IF NOT EXISTS idx_chat_streams_session_created
        ON chat_streams(session_id, created_at DESC);
    CREATE TABLE IF NOT EXISTS chat_start_requests (
        bot_id TEXT NOT NULL,
        request_id TEXT NOT NULL,
        request_hash TEXT NOT NULL,
        stream_id TEXT REFERENCES chat_streams(stream_id),
        status TEXT NOT NULL CHECK(status IN ('processing','complete','error')),
        receipt_json TEXT,
        error_code TEXT,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL,
        PRIMARY KEY(bot_id, request_id),
        CHECK((status='complete' AND receipt_json IS NOT NULL AND error_code IS NULL)
            OR (status='error' AND receipt_json IS NULL AND error_code IS NOT NULL)
            OR (status='processing' AND receipt_json IS NULL AND error_code IS NULL))
    );
    CREATE TABLE IF NOT EXISTS chat_stream_frames (
        stream_id TEXT NOT NULL REFERENCES chat_streams(stream_id),
        seq INTEGER NOT NULL CHECK(seq > 0),
        frame_json TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        PRIMARY KEY(stream_id, seq)
    );
    "#,
];

/// `tasks` 行的 SELECT 列序。**唯一真源**：`task_from_row` 按位置取值，
/// 加列必须同时改这里（否则插入/读取列序错位）。
const TASK_COLUMNS: &str = "id,title,prompt,state,seq,step_seq,session_id,last_error,\
created_at,updated_at,result,model_profile,project_id,work_dir";

/// 全局事件流里最新一条的 `event_id`（`latest_event_id` 与 `sync_head` 共用；
/// 走语句缓存，所以提成常量）。
const LATEST_EVENT_ID_SQL: &str = "SELECT event_id FROM task_events
                 ORDER BY created_at DESC, task_id DESC, seq DESC
                 LIMIT 1";

/// 一条待投递通知（桌面 feed）。不含正文/密钥。
#[derive(Debug, Clone, serde::Serialize)]
pub struct Notification {
    pub id: String,
    pub kind: String,
    pub ref_id: Option<String>,
    pub title: String,
    pub body: String,
    pub created_at: i64,
}

/// 对话 feed 的一行（双 Agent 主 Bot，ADR-0033）。
/// `role`: `user`（双写的用户消息）/ `assistant`（对用户可见的回复）/
/// `event`（给 Chat Agent 的内部触发：后台汇报、终态）。
#[derive(Debug, Clone, serde::Serialize)]
pub struct ChatMessage {
    pub seq: i64,
    pub bot_id: String,
    pub role: String,
    pub text: String,
    pub task_id: Option<String>,
    pub created_at: i64,
}

fn chat_row(r: &rusqlite::Row<'_>) -> rusqlite::Result<ChatMessage> {
    Ok(ChatMessage {
        seq: r.get(0)?,
        bot_id: r.get(1)?,
        role: r.get(2)?,
        text: r.get(3)?,
        task_id: r.get(4)?,
        created_at: r.get(5)?,
    })
}

/// 定时任务（`scheduled_tasks`，v39）。
#[derive(Debug, Clone, serde::Serialize)]
pub struct ScheduledTask {
    pub id: String,
    pub title: String,
    pub prompt: String,
    pub bot_id: Option<String>,
    pub cron_expr: String,
    pub enabled: bool,
    pub next_run_at: Option<i64>,
    pub last_run_at: Option<i64>,
    pub last_task_id: Option<String>,
    pub created_at: i64,
    pub updated_at: i64,
}

fn scheduled_task_from_row(r: &rusqlite::Row<'_>) -> rusqlite::Result<ScheduledTask> {
    Ok(ScheduledTask {
        id: r.get(0)?,
        title: r.get(1)?,
        prompt: r.get(2)?,
        bot_id: r.get(3)?,
        cron_expr: r.get(4)?,
        enabled: r.get::<_, i64>(5)? != 0,
        next_run_at: r.get(6)?,
        last_run_at: r.get(7)?,
        last_task_id: r.get(8)?,
        created_at: r.get(9)?,
        updated_at: r.get(10)?,
    })
}

impl Store {
    /// 去重表登记 + 建议落库（单事务：要么都成要么都不成）。
    /// 已见过的 dedupe_key 静默跳过（返回 Ok(None)）——重复轮询同一事件
    /// 是常态，不算错误。
    pub fn insert_suggestion_dedup(
        &self,
        s: &crate::proactive::Suggestion,
        dedupe_key: &str,
        now_ms: i64,
    ) -> Result<Option<crate::proactive::Suggestion>> {
        self.with_mut(|conn| {
            let tx = conn.transaction()?;
            let seen = tx
                .query_row(
                    "SELECT 1 FROM seen_sources WHERE dedupe_key = ?1",
                    [dedupe_key],
                    |r| r.get::<_, i64>(0),
                )
                .is_ok();
            if seen {
                return Ok(None);
            }
            tx.execute(
                "INSERT INTO seen_sources (dedupe_key, seen_at) VALUES (?1, ?2)",
                rusqlite::params![dedupe_key, now_ms],
            )?;
            tx.execute(
                "INSERT INTO suggestions
                 (id, source, ext_id, title, detail, risk, reason, dedupe_key, status, created_at)
                 VALUES (?1,?2,?3,?4,?5,?6,?7,?8,'pending',?9)",
                rusqlite::params![
                    s.id,
                    s.source,
                    s.ext_id,
                    s.title,
                    s.detail,
                    s.risk,
                    s.reason,
                    dedupe_key,
                    s.created_at
                ],
            )?;
            tx.commit()?;
            Ok(Some(s.clone()))
        })
    }

    /// 待决定建议（新→旧）。
    pub fn list_suggestions(
        &self,
        status: &str,
        limit: usize,
    ) -> Result<Vec<crate::proactive::Suggestion>> {
        self.with(|conn| {
            let mut stmt = conn.prepare(
                "SELECT id, source, ext_id, title, detail, risk, reason, status, created_at
                 FROM suggestions WHERE status = ?1 ORDER BY created_at DESC LIMIT ?2",
            )?;
            let rows = stmt
                .query_map(rusqlite::params![status, limit], |r| {
                    Ok(crate::proactive::Suggestion {
                        id: r.get(0)?,
                        source: r.get(1)?,
                        ext_id: r.get(2)?,
                        title: r.get(3)?,
                        detail: r.get(4)?,
                        risk: r.get(5)?,
                        reason: r.get(6)?,
                        status: r.get(7)?,
                        created_at: r.get(8)?,
                    })
                })?
                .collect::<std::result::Result<Vec<_>, _>>()?;
            Ok(rows)
        })
    }

    /// 决定一条建议（accept → 建任务；dismiss → 忽略）。返回建议（决定前）。
    pub fn decide_suggestion(
        &self,
        id: &str,
        status: &str,
        now_ms: i64,
    ) -> Result<Option<crate::proactive::Suggestion>> {
        self.with_mut(|conn| {
            let s = conn
                .query_row(
                    "SELECT id, source, ext_id, title, detail, risk, reason, status, created_at
                     FROM suggestions WHERE id = ?1 AND status = 'pending'",
                    [id],
                    |r| {
                        Ok(crate::proactive::Suggestion {
                            id: r.get(0)?,
                            source: r.get(1)?,
                            ext_id: r.get(2)?,
                            title: r.get(3)?,
                            detail: r.get(4)?,
                            risk: r.get(5)?,
                            reason: r.get(6)?,
                            status: r.get(7)?,
                            created_at: r.get(8)?,
                        })
                    },
                )
                .optional()?;
            let Some(s) = s else { return Ok(None) };
            conn.execute(
                "UPDATE suggestions SET status = ?1, decided_at = ?2 WHERE id = ?3",
                rusqlite::params![status, now_ms, id],
            )?;
            Ok(Some(s))
        })
    }

    /// 过去一小时已通知（accept/dismiss 之外的投递不计——这里以
    /// pending 数量近似投递量；通知渠道是壳轮询建议列表）。
    pub fn recent_suggestion_count(&self, since_ms: i64) -> Result<u32> {
        self.with(|conn| {
            Ok(conn.query_row(
                "SELECT COUNT(*) FROM suggestions WHERE created_at >= ?1",
                [since_ms],
                |r| r.get::<_, i64>(0),
            )? as u32)
        })
    }

    /// 同上，但按来源前缀数（如 `reflection` 命中 `reflection:soul` / `reflection:memory`）。
    pub fn recent_suggestion_count_source(&self, source: &str, since_ms: i64) -> Result<u32> {
        self.with(|conn| {
            Ok(conn.query_row(
                "SELECT COUNT(*) FROM suggestions WHERE source LIKE ?1 || '%' AND created_at >= ?2",
                rusqlite::params![source, since_ms],
                |r| r.get::<_, i64>(0),
            )? as u32)
        })
    }
    // ---------- 桌面通知 feed（v20） ----------

    /// 写一条通知；`dedupe_key` 唯一（重复即静默跳过）。返回是否新插入。
    pub fn insert_notification(
        &self,
        dedupe_key: &str,
        kind: &str,
        ref_id: Option<&str>,
        title: &str,
        body: &str,
        now_ms: i64,
    ) -> Result<bool> {
        let id = format!("ntf_{}", uuid::Uuid::now_v7().simple());
        self.with(|conn| {
            let n = conn.execute(
                "INSERT OR IGNORE INTO notifications
                 (id, dedupe_key, kind, ref_id, title, body, created_at)
                 VALUES (?1,?2,?3,?4,?5,?6,?7)",
                rusqlite::params![id, dedupe_key, kind, ref_id, title, body, now_ms],
            )?;
            Ok(n > 0)
        })
    }

    /// 未 ack 的通知（旧→新；桌面按顺序弹）。
    pub fn pending_notifications(&self, limit: usize) -> Result<Vec<Notification>> {
        self.with_read(|conn| {
            let mut stmt = conn.prepare_cached(
                "SELECT id, kind, ref_id, title, body, created_at
                 FROM notifications WHERE ack_at IS NULL
                 ORDER BY created_at ASC LIMIT ?1",
            )?;
            let rows = stmt
                .query_map([limit as i64], |r| {
                    Ok(Notification {
                        id: r.get(0)?,
                        kind: r.get(1)?,
                        ref_id: r.get(2)?,
                        title: r.get(3)?,
                        body: r.get(4)?,
                        created_at: r.get(5)?,
                    })
                })?
                .collect::<std::result::Result<Vec<_>, _>>()?;
            Ok(rows)
        })
    }

    /// 标记通知已投递（桌面弹完才 ack）。重复 ack 幂等，返回本次影响行数。
    pub fn ack_notifications(&self, ids: &[String], now_ms: i64) -> Result<usize> {
        self.with_mut(|conn| {
            let tx = conn.transaction()?;
            let mut n = 0;
            for id in ids {
                n += tx.execute(
                    "UPDATE notifications SET ack_at = ?1 WHERE id = ?2 AND ack_at IS NULL",
                    rusqlite::params![now_ms, id],
                )?;
            }
            tx.commit()?;
            Ok(n)
        })
    }

    /// 过去一小时已创建的通知条数（频率上限预算）。
    pub fn recent_notification_count(&self, since_ms: i64) -> Result<u32> {
        self.with(|conn| {
            Ok(conn.query_row(
                "SELECT COUNT(*) FROM notifications WHERE created_at >= ?1",
                [since_ms],
                |r| r.get::<_, i64>(0),
            )? as u32)
        })
    }

    /// 尚未投递通知的 pending 建议（免打扰窗口结束后补发用）。
    pub fn unnotified_pending_suggestions(
        &self,
        limit: usize,
    ) -> Result<Vec<crate::proactive::Suggestion>> {
        self.with(|conn| {
            let mut stmt = conn.prepare(
                "SELECT s.id, s.source, s.ext_id, s.title, s.detail, s.risk, s.reason,
                        s.status, s.created_at
                 FROM suggestions s
                 LEFT JOIN notifications n ON n.dedupe_key = 'suggestion:' || s.id
                 WHERE s.status = 'pending' AND n.id IS NULL
                 ORDER BY s.created_at ASC LIMIT ?1",
            )?;
            let rows = stmt
                .query_map([limit as i64], |r| {
                    Ok(crate::proactive::Suggestion {
                        id: r.get(0)?,
                        source: r.get(1)?,
                        ext_id: r.get(2)?,
                        title: r.get(3)?,
                        detail: r.get(4)?,
                        risk: r.get(5)?,
                        reason: r.get(6)?,
                        status: r.get(7)?,
                        created_at: r.get(8)?,
                    })
                })?
                .collect::<std::result::Result<Vec<_>, _>>()?;
            Ok(rows)
        })
    }
}

impl Store {
    /// 系统级审计便签（主动流水线建议产出等无任务归属的事件）。
    /// 归属到固定的 `system` 伪任务行（不存在则建），复用事件表与查询路径，
    /// `pally audit system` / `GET /v1/audit/list?id=system` 可回溯。
    pub fn append_system_note(&self, text: &str) -> Result<()> {
        const SYSTEM: &str = "system";
        let now = crate::util::now_ms();
        self.with_mut(|conn| {
            let tx = conn.transaction()?;
            tx.execute(
                "INSERT OR IGNORE INTO tasks
                 (id, title, prompt, state, seq, step_seq, created_at, updated_at)
                 VALUES (?1, '系统事件', '', 'succeeded', 0, 0, ?2, ?2)",
                rusqlite::params![SYSTEM, now],
            )?;
            let seq: i64 = tx.query_row(
                "SELECT COALESCE(MAX(seq), 0) + 1 FROM task_events WHERE task_id = ?1",
                [SYSTEM],
                |r| r.get(0),
            )?;
            tx.execute(
                "INSERT INTO task_events
                 (event_id, task_id, seq, kind, payload, schema_version, created_at)
                 VALUES (?1, ?2, ?3, 'note', ?4, 1, ?5)",
                rusqlite::params![
                    uuid::Uuid::now_v7().to_string(),
                    SYSTEM,
                    seq,
                    serde_json::json!({"type": "note", "text": text}).to_string(),
                    now
                ],
            )?;
            tx.execute(
                "UPDATE tasks SET seq = ?1, updated_at = ?2 WHERE id = ?3",
                rusqlite::params![seq, now, SYSTEM],
            )?;
            tx.commit()?;
            Ok(())
        })
    }
}

/// 对端设备行（P2.1）。
#[derive(Debug, Clone, serde::Serialize)]
pub struct FederationPeer {
    pub device_id: String,
    pub public_key_b64: String,
    pub revoked_at: Option<i64>,
    pub enc_key_b64: Option<String>,
}

/// 持续共享规则行（P2.5）。
#[derive(Debug, Clone, serde::Serialize)]
pub struct FederationRule {
    pub id: String,
    pub peer: String,
    pub fields: Vec<String>,
    pub mode: String,
    pub expires_at: i64,
    pub revoked_at: Option<i64>,
}

/// 一个项目（个人工作区，ADR-0034）：任务与共享上下文的作用域。
#[derive(Debug, Clone, serde::Serialize)]
pub struct Project {
    pub id: String,
    pub name: String,
    /// 该项目的工作目录；任务创建时按它归属（前缀覆盖，最具体者胜出）。
    pub root_dir: String,
    pub created_at: i64,
    pub updated_at: i64,
    pub archived_at: Option<i64>,
}

/// 一条项目共享上下文文档（注入项目内每个任务的提示词）。
#[derive(Debug, Clone, serde::Serialize)]
pub struct ProjectDoc {
    pub id: String,
    pub project_id: String,
    pub title: String,
    pub body: String,
    pub updated_at: i64,
}

/// 用量按天行（`usage_daily`）：一个本地自然日的聚合（含今天在内的窗口里，
/// 没有调用的日子不出行）。
#[derive(Debug, Clone, serde::Serialize)]
pub struct UsageDaily {
    /// 本地日期 `YYYY-MM-DD`。
    pub date: String,
    pub calls: u64,
    pub tokens: i64,
    pub cost_usd: f64,
}

/// 单次调用的上下文快照（`usage_context_recent` 行）：prompt 侧 token 数
/// （input + cache_read + cache_write ≈ 该次调用时的对话上下文）。
pub struct UsageContextRow {
    pub context_tokens: i64,
    pub model: String,
    pub created_at: i64,
    /// 该次调用所用模型的真实上下文窗口（v27）；老行 = None。
    pub context_window: Option<i64>,
}

/// 一条长期记忆（`memories` 行）。内容不是对话正文；读取结果按 agent_id 过滤。
#[derive(Debug, Clone, serde::Serialize)]
pub struct MemoryRow {
    pub id: String,
    pub agent_id: String,
    pub content: String,
    pub created_at: i64,
    pub updated_at: i64,
    pub source: String,
    pub last_accessed: Option<i64>,
    pub expires_at: Option<i64>,
}

/// 记忆管家列表视图：包含明确所有者与来源任务，不在读取时刷新 last_accessed。
#[derive(Debug, Clone, serde::Serialize)]
pub struct MemoryManagerRow {
    pub id: String,
    pub content: String,
    pub created_at: i64,
    pub updated_at: i64,
    pub source: String,
    pub last_accessed: Option<i64>,
    pub expires_at: Option<i64>,
    pub agent_id: String,
    pub source_task_id: Option<String>,
    pub source_task_title: Option<String>,
}

pub const LEGACY_SHARED_AGENT_ID: &str = "legacy_shared";

/// 保守拦截明显的凭据、身份、财务和健康信息；此检查是防线，不替代助理规则。
fn memory_looks_sensitive(content: &str) -> bool {
    let s = content.to_lowercase();
    [
        "password",
        "passcode",
        "api key",
        "access token",
        "refresh token",
        "secret",
        "private key",
        "credit card",
        "card number",
        "cvv",
        "cvc",
        "ssn",
        "passport",
        "bank account",
        "bank details",
        "diagnosis",
        "medical record",
        "prescription",
        "medication",
        "allergy",
        "allergic",
        "email address",
        "phone number",
        "nric",
        "home address",
        "street address",
        "date of birth",
        "birthday",
        "密码",
        "口令",
        "验证码",
        "密钥",
        "令牌",
        "银行卡",
        "信用卡",
        "身份证",
        "护照",
        "病史",
        "诊断",
        "病情",
        "处方",
        "药物",
        "医疗",
        "心理健康",
        "过敏",
        "电话号码",
        "手机号",
        "电子邮箱",
        "邮箱地址",
        "家庭住址",
        "详细地址",
        "住址",
        "住在",
        "生日",
        "出生日期",
    ]
    .iter()
    .any(|needle| s.contains(needle))
        || s.contains('@')
        || has_long_numeric_sequence(content)
}

/// 拦截身份证号、电话和支付号等可能被空格/连字符分隔的长数字串；日期不触发。
fn has_long_numeric_sequence(content: &str) -> bool {
    let mut digits = 0;
    for ch in content.chars() {
        if ch.is_ascii_digit() {
            digits += 1;
        } else if !matches!(ch, ' ' | '-' | '+' | '(' | ')' | '.') {
            if digits >= 9 {
                return true;
            }
            digits = 0;
        }
    }
    digits >= 9
}

/// 扫描用内部行（`MemoryRow` + 排序用的 `importance`）。
struct ScanRow {
    row: MemoryRow,
    importance: i64,
}

/// 检索命中即刷新 `last_accessed`（消费痕迹；失败静默——属元数据非业务数据）。
fn touch_last_accessed(conn: &Connection, rows: &mut [MemoryRow]) {
    let ids: Vec<String> = rows.iter().map(|r| r.id.clone()).collect();
    touch_last_accessed_ids(conn, &ids);
    let now = crate::util::now_ms();
    for row in rows {
        row.last_accessed = Some(now);
    }
}

fn touch_last_accessed_ids(conn: &Connection, ids: &[String]) {
    if ids.is_empty() {
        return;
    }
    let now = crate::util::now_ms();
    let in_savepoint = conn.execute_batch("SAVEPOINT touch_last_accessed").is_ok();
    if let Ok(mut stmt) =
        conn.prepare_cached("UPDATE memories SET last_accessed = ?2 WHERE id = ?1")
    {
        for id in ids {
            let _ = stmt.execute(params![id, now]);
        }
    }
    if in_savepoint {
        let _ = conn.execute_batch("RELEASE SAVEPOINT touch_last_accessed");
    }
}

/// 用量汇总行（`usage_summary`）：按 provider+model 聚合。
#[derive(Debug, Clone, serde::Serialize)]
pub struct UsageSummary {
    pub provider: String,
    pub model: String,
    pub calls: u64,
    pub input: i64,
    pub output: i64,
    pub cache_read: i64,
    pub cache_write: i64,
    pub total: i64,
    pub cost_usd: f64,
}

/// 任务终态通知：与 `task_events` 的 `state_changed` 同一事务点发出，
/// 只给本地桥做即时 UI 收尾（不写库、不落正文）。
#[derive(Debug, Clone)]
pub struct TerminalNotice {
    pub task_id: String,
    pub state: &'static str,
}

/// WAL 模式只读连接池大小：4 条只读连接可与单写连接完全并发执行，
/// 消除轮询快照与 Agent 写库之间的 Mutex 争抢。
const READ_POOL_SIZE: usize = 4;

/// 从 `bot:<id>:<summary>` 格式的任务标题提取归属助理 ID。
fn bot_id_from_task_title(title: &str) -> Option<&str> {
    let rest = title.strip_prefix("bot:")?;
    let idx = rest.find(':')?;
    if idx == 0 {
        None
    } else {
        Some(&rest[..idx])
    }
}

/// 存储句柄。文件库采用「1 写 + N 读 WAL 连接池」，内存库退化为单连接。
#[derive(Clone)]
pub struct Store {
    conn: Arc<Mutex<Connection>>,
    readers: Arc<Vec<Mutex<Connection>>>,
    read_rr: Arc<AtomicUsize>,
    terminal_tx: tokio::sync::broadcast::Sender<TerminalNotice>,
}

fn enum_row_error(message: String) -> rusqlite::Error {
    rusqlite::Error::ToSqlConversionFailure(Box::new(std::io::Error::new(
        std::io::ErrorKind::InvalidData,
        message,
    )))
}

fn run_from_row(r: &rusqlite::Row<'_>) -> rusqlite::Result<Run> {
    let state: String = r.get(2)?;
    Ok(Run {
        id: r.get(0)?,
        task_id: r.get(1)?,
        state: RunState::parse(&state).map_err(|e| enum_row_error(e.to_string()))?,
        current_step_id: r.get(3)?,
        checkpoint_step_id: r.get(4)?,
        created_at: r.get(5)?,
        updated_at: r.get(6)?,
        last_error: r.get(7)?,
    })
}

fn run_step_from_row(r: &rusqlite::Row<'_>) -> rusqlite::Result<RunStep> {
    let action_type: String = r.get(3)?;
    let state: String = r.get(4)?;
    Ok(RunStep {
        id: r.get(0)?,
        run_id: r.get(1)?,
        action: r.get(2)?,
        action_type: ActionType::parse(&action_type).map_err(|e| enum_row_error(e.to_string()))?,
        state: StepState::parse(&state).map_err(|e| enum_row_error(e.to_string()))?,
        attempts: r.get::<_, i64>(5)? as u32,
        idempotency_key: r.get(6)?,
        params_hash: r.get(7)?,
        undo_available: r.get::<_, i64>(8)? != 0,
        undo_expires_at: r.get(9)?,
        created_at: r.get(10)?,
        updated_at: r.get(11)?,
    })
}

impl Store {
    /// 打开（或创建）数据库并跑迁移。
    pub fn open(path: impl AsRef<Path>) -> Result<Self> {
        let path = path.as_ref();
        if let Some(parent) = path.parent() {
            std::fs::create_dir_all(parent)?;
        }
        let conn = Connection::open(path)?;
        // 数据文件只给本用户（任务正文、设备凭据哈希都在库里；NFR-PRIV-1）。
        // SQLite 在 WAL 模式下还会生成 `-wal`/`-shm`，由**目录权限**兜底。
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            let _ = std::fs::set_permissions(path, std::fs::Permissions::from_mode(0o600));
        }
        conn.pragma_update(None, "journal_mode", "WAL")?;
        conn.pragma_update(None, "foreign_keys", "ON")?;
        conn.pragma_update(None, "synchronous", "NORMAL")?;
        conn.busy_timeout(std::time::Duration::from_millis(5000))?;
        conn.pragma_update(None, "cache_size", -64000)?;
        conn.pragma_update(None, "temp_store", "MEMORY")?;
        conn.pragma_update(None, "mmap_size", 268435456)?;
        let (terminal_tx, _) = tokio::sync::broadcast::channel(64);
        let mut store = Self {
            conn: Arc::new(Mutex::new(conn)),
            readers: Arc::new(Vec::new()),
            read_rr: Arc::new(AtomicUsize::new(0)),
            terminal_tx,
        };
        store.migrate()?;
        // 迁移完成后建立只读连接池：WAL 模式下只读查询与写事务完全并发无锁竞争。
        let mut readers = Vec::with_capacity(READ_POOL_SIZE);
        let ro_flags = OpenFlags::SQLITE_OPEN_READ_ONLY | OpenFlags::SQLITE_OPEN_NO_MUTEX;
        for _ in 0..READ_POOL_SIZE {
            if let Ok(rconn) = Connection::open_with_flags(path, ro_flags) {
                let _ = rconn.pragma_update(None, "query_only", "ON");
                let _ = rconn.busy_timeout(std::time::Duration::from_millis(5000));
                let _ = rconn.pragma_update(None, "cache_size", -16000);
                let _ = rconn.pragma_update(None, "temp_store", "MEMORY");
                let _ = rconn.pragma_update(None, "mmap_size", 268435456);
                readers.push(Mutex::new(rconn));
            }
        }
        store.readers = Arc::new(readers);
        Ok(store)
    }

    /// 内存库（`pally policy test` / 一次性运行用）。
    pub fn in_memory() -> Result<Self> {
        let conn = Connection::open_in_memory()?;
        let (terminal_tx, _) = tokio::sync::broadcast::channel(64);
        let store = Self {
            conn: Arc::new(Mutex::new(conn)),
            readers: Arc::new(Vec::new()),
            read_rr: Arc::new(AtomicUsize::new(0)),
            terminal_tx,
        };
        store.migrate()?;
        Ok(store)
    }

    pub(crate) fn with<T>(&self, f: impl FnOnce(&Connection) -> Result<T>) -> Result<T> {
        let conn = self
            .conn
            .lock()
            .map_err(|_| Error::store("SQLite 连接被毒化"))?;
        f(&conn)
    }

    /// 纯只读查询入口：优先使用 WAL 只读连接池（先 try_lock 找空闲连接，避免排队），
    /// 内存库或只读池为空时自动回退到主连接。
    pub(crate) fn with_read<T>(&self, f: impl FnOnce(&Connection) -> Result<T>) -> Result<T> {
        let n = self.readers.len();
        if n == 0 {
            return self.with(f);
        }
        let start = self.read_rr.fetch_add(1, Ordering::Relaxed) % n;
        for offset in 0..n {
            let idx = (start + offset) % n;
            if let Ok(conn) = self.readers[idx].try_lock() {
                return f(&conn);
            }
        }
        let conn = self.readers[start]
            .lock()
            .map_err(|_| Error::store("SQLite 只读连接被毒化"))?;
        f(&conn)
    }

    /// 同 `with`，但给到可变连接（显式事务用）。
    pub(crate) fn with_mut<T>(&self, f: impl FnOnce(&mut Connection) -> Result<T>) -> Result<T> {
        let mut conn = self
            .conn
            .lock()
            .map_err(|_| Error::store("SQLite 连接被毒化"))?;
        f(&mut conn)
    }

    /// 跑未应用的迁移；版本记录在 `PRAGMA user_version`。
    fn migrate(&self) -> Result<()> {
        for (i, sql) in MIGRATIONS.iter().enumerate() {
            let version = i as i64 + 1;
            self.with(|conn| {
                let current: i64 = conn.query_row("PRAGMA user_version", [], |r| r.get(0))?;
                if current >= version {
                    return Ok(());
                }
                conn.execute_batch(sql)?;
                conn.pragma_update(None, "user_version", version)?;
                Ok(())
            })?;
        }
        // 列级补齐：只服务于「列被直接改进已发布建表语句」这一种历史事故
        // （见 v15 ③）。按 table_info 守卫所以幂等，每次打开只多一条 PRAGMA。
        // 新加列的正道仍是追加一条 `ALTER TABLE … ADD COLUMN` 迁移，别往这里堆。
        self.with(|conn| Self::ensure_column(conn, "federation_inbox", "read_at", "INTEGER"))
    }

    /// 表缺该列时补 `ALTER TABLE … ADD COLUMN`，已有则不动。SQLite 的 ADD COLUMN
    /// 没有 IF NOT EXISTS，撞到已有列会让整批迁移报错，所以先查 `PRAGMA table_info`。
    fn ensure_column(conn: &Connection, table: &str, column: &str, decl: &str) -> Result<()> {
        let mut stmt = conn.prepare(&format!("PRAGMA table_info({table})"))?;
        let cols = stmt
            .query_map([], |r| r.get::<_, String>(1))?
            .collect::<std::result::Result<Vec<_>, _>>()?;
        if !cols.iter().any(|c| c == column) {
            conn.execute_batch(&format!("ALTER TABLE {table} ADD COLUMN {column} {decl}"))?;
        }
        Ok(())
    }

    pub fn schema_version(&self) -> Result<i64> {
        self.with(|c| Ok(c.query_row("PRAGMA user_version", [], |r| r.get(0))?))
    }

    // ---------- 导出 / 导入（P1.8，NFR-PORT-1）----------

    /// 全部业务表的导出快照（JSON）。**不含**实例密钥（`ipc.key`）、
    /// Keychain 里的模型 Key、`session/` 的会话 JSONL——前两者按设计不出
    /// 本机（NFR-PRIV-1），后者是执行连续性文件，随任务事件可重建语义。
    /// 设备表含 `secret_hash`（凭据哈希，恢复后设备无需重新配对）——
    /// 导出文件因此按敏感文件对待（调用方负责 0600）。
    pub fn export_data(&self) -> Result<serde_json::Value> {
        // 导出表清单必须覆盖 schema 的**全部**业务表——`export_covers_all_schema_tables`
        // 单测直接对照 sqlite_master 清点，新迁移建表漏补这里会红。换机导出漏表 =
        // 用户核心资产静默丢失（NFR-PORT-1；联邦表、记忆 / 会话 / 协作 / 聊天流
        // 先后漏过两次）。
        const TABLES: &[&str] = &[
            "tasks",
            "task_deps",
            "task_events",
            // 执行连续性：run / run_steps 随任务事件可重建语义，带上让续跑可查。
            "runs",
            "run_steps",
            "approvals",
            "chat_messages",
            "idempotency",
            "pending_exec",
            "devices",
            "sync_cursors",
            "seen_sources",
            "suggestions",
            "notifications",
            // P1.7：成本基线原料（迁移后用量曲线可续算）+ 记账卡。
            "usage_records",
            "spend_records",
            // 长期记忆 / 助理人格底稿 / 多模型档案（v21 / v19）——换机核心资产。
            "memories",
            "souls",
            "model_profiles",
            // 健康连接器样本（v16 / v18）。
            "health_samples",
            // 助理工作区绑定。
            "agents",
            // 任务面板待办与目标（v36）。
            "agent_todos",
            "agent_goals",
            // 定时任务（v39）。
            "scheduled_tasks",
            // P2：联邦身份的对端公钥 / 规则 / 许可 / 收件箱 / 出站 / 回执 / 防重放。
            // 漏掉这些表 = 换机后「对端、授权、收件箱」全丢（NFR-PORT-1）。
            "federation_peers",
            "federation_rules",
            "federation_permits",
            "federation_inbox",
            "federation_outbox",
            "federation_receipts",
            "federation_seen",
            // P1.29：项目与共享上下文（v26）。漏掉 = 换机后项目归属与
            // 共享上下文全丢，任务变成「不属于任何项目」（NFR-PORT-1）。
            "projects",
            "project_docs",
            // 协作群组：会话 / 事件 / 派工与续跑 / 附件 / 共享上下文 / 预览 / 幂等。
            "collab_groups",
            "collab_group_members",
            "collab_messages",
            "collab_events",
            "collab_assignments",
            "collab_assignment_runs",
            "collab_attachments",
            "collab_context_bundles",
            "collab_context_items",
            "collab_previews",
            "collab_preview_items",
            "collab_idempotency",
            // 流式聊天：流 / 流帧 / 起始请求幂等表（v41）。
            "chat_streams",
            "chat_stream_frames",
            "chat_start_requests",
        ];
        self.with(|conn| {
            let mut out = serde_json::Map::new();
            let mut tables = serde_json::Map::new();
            for table in TABLES {
                let mut stmt = conn.prepare(&format!("SELECT * FROM {table}"))?;
                let cols: Vec<String> = stmt
                    .column_names()
                    .into_iter()
                    .map(str::to_string)
                    .collect();
                let rows = stmt
                    .query_map([], |r| {
                        let mut row = serde_json::Map::new();
                        for (i, c) in cols.iter().enumerate() {
                            let v = match r.get_ref(i)? {
                                rusqlite::types::ValueRef::Null => serde_json::Value::Null,
                                rusqlite::types::ValueRef::Integer(n) => serde_json::Value::from(n),
                                rusqlite::types::ValueRef::Real(f) => serde_json::Value::from(f),
                                rusqlite::types::ValueRef::Text(t) => {
                                    serde_json::Value::from(String::from_utf8_lossy(t).to_string())
                                }
                                rusqlite::types::ValueRef::Blob(b) => {
                                    serde_json::Value::from(hex::encode(b))
                                }
                            };
                            row.insert(c.clone(), v);
                        }
                        Ok(serde_json::Value::Object(row))
                    })?
                    .collect::<std::result::Result<Vec<_>, _>>()?;
                tables.insert(table.to_string(), serde_json::Value::Array(rows));
            }
            // 直接读 PRAGMA（在已持锁的同一个连接上）——不能再调
            // `self.schema_version()`，那会二次加锁死锁。
            let version: i64 = conn.query_row("PRAGMA user_version", [], |r| r.get(0))?;
            out.insert("schema_version".into(), serde_json::Value::from(version));
            out.insert(
                "pally_version".into(),
                serde_json::Value::from(crate::VERSION),
            );
            out.insert("tables".into(), serde_json::Value::Object(tables));
            Ok(serde_json::Value::Object(out))
        })
    }

    /// 导入导出快照。`replace = true` 替换**快照覆盖的表**；否则
    /// `INSERT OR IGNORE` 合并（同主键保留本地）。返回导入行数。
    ///
    /// 旧版本导出的快照不认识后来新增的表（`projects` / `project_docs` 是 v26
    /// 才加的）：按旧的硬编码清单全量清空会让它们被删掉且快照里没有可回填的
    /// 行。因此 replace 只清快照里出现的表（外加两张技术表），其余本机数据
    /// 原样保留。
    pub fn import_data(&self, data: &serde_json::Value, replace: bool) -> Result<usize> {
        let tables = data["tables"]
            .as_object()
            .ok_or_else(|| Error::store("导出文件缺 tables"))?;
        // 版本护栏：来自**更新**版本 pally 的快照可能含本机不认识的列，
        // 直接 INSERT 会报一句 SQL 错误——不如在这里说清楚该怎么办。
        let file_version = data["schema_version"].as_i64().unwrap_or(0);
        let current = self.schema_version()?;
        if file_version > current {
            return Err(Error::config(format!(
                "快照版本 {file_version} 高于本机 {current}：请先升级 pally 再导入"
            )));
        }
        if file_version < current {
            tracing::warn!(
                target: "pally::port",
                file_version,
                current,
                "旧版本快照：replace 只替换快照覆盖的表，新增表的本机数据保持不动"
            );
        }
        self.with_mut(|conn| {
            let tx = conn.transaction()?;
            if replace {
                // 快照覆盖的表 + 两张编辑中的技术表（`idempotency` / `pending_exec`
                // 不导出，但恢复后残留会指向已不存在的任务）：只清这些。
                let mut targets: Vec<String> = tables.keys().cloned().collect();
                for table in ["idempotency", "pending_exec"] {
                    if !targets.iter().any(|t| t == table) {
                        targets.push(table.to_string());
                    }
                }
                targets.sort();
                for table in &targets {
                    // 表名来自快照文件（直接拼进 SQL）：先在本机 schema 里验一遍。
                    let exists: bool = tx.query_row(
                        "SELECT EXISTS(SELECT 1 FROM sqlite_master WHERE type='table' AND name=?1)",
                        params![table],
                        |row| row.get(0),
                    )?;
                    if !exists {
                        // 技术表可能来自更早的 schema；缺失就跳过，其余键必领是
                        // 本机真表（否则不再往下执行，也就不会拼出未知 SQL）。
                        if table == "idempotency" || table == "pending_exec" {
                            continue;
                        }
                        return Err(Error::store(format!("快照含本机不存在的表：{table}")));
                    }
                    tx.execute(&format!("DELETE FROM {table}"), [])?;
                }
            }
            let mut inserted = 0usize;
            for (table, rows) in tables {
                let rows = rows
                    .as_array()
                    .ok_or_else(|| Error::store(format!("表 {table} 不是数组")))?;
                for row in rows {
                    let obj = row
                        .as_object()
                        .ok_or_else(|| Error::store("导出行不是对象"))?;
                    let cols: Vec<&String> = obj.keys().collect();
                    let placeholders: Vec<String> =
                        (1..=cols.len()).map(|i| format!("?{i}")).collect();
                    let sql = format!(
                        "INSERT OR IGNORE INTO {table} ({}) VALUES ({})",
                        cols.iter()
                            .map(|c| c.as_str())
                            .collect::<Vec<_>>()
                            .join(","),
                        placeholders.join(",")
                    );
                    let params: Vec<Box<dyn rusqlite::ToSql>> = cols
                        .iter()
                        .map(|c| -> Box<dyn rusqlite::ToSql> {
                            let v = &obj[*c];
                            match v {
                                serde_json::Value::Null => Box::new(Option::<i64>::None),
                                serde_json::Value::Bool(b) => Box::new(*b as i64),
                                serde_json::Value::Number(n) => {
                                    if let Some(i) = n.as_i64() {
                                        Box::new(i)
                                    } else {
                                        Box::new(n.as_f64().unwrap_or_default())
                                    }
                                }
                                serde_json::Value::String(s) => Box::new(s.clone()),
                                other => Box::new(other.to_string()),
                            }
                        })
                        .collect();
                    let refs: Vec<&dyn rusqlite::ToSql> =
                        params.iter().map(|b| b.as_ref()).collect();
                    inserted += tx.execute(&sql, refs.as_slice())?;
                }
            }
            // 恢复后把 tasks.seq 与事件表对齐（导出已一致；合并模式下由用户负责冲突）。
            tx.commit()?;
            Ok(inserted)
        })
    }

    // ---------- tasks ----------

    /// 任务总数（`/v1/health` 用；避免为计数把整表读进内存）。
    pub fn count_tasks(&self) -> Result<u64> {
        self.with(|conn| {
            Ok(conn.query_row("SELECT COUNT(*) FROM tasks", [], |r| r.get::<_, i64>(0))? as u64)
        })
    }

    /// `since_ms` 之后创建的用户任务数（插件配额按窗口计数，ADR-0014）。
    /// 排除 `system` 伪任务：审计便签不该吃用户的配额。
    pub fn count_tasks_since(&self, since_ms: i64) -> Result<u64> {
        self.with(|conn| {
            Ok(conn.query_row(
                "SELECT COUNT(*) FROM tasks WHERE created_at >= ?1 AND id != 'system'",
                [since_ms],
                |r| r.get::<_, i64>(0),
            )? as u64)
        })
    }

    /// 插入任务并记 `task_created` 事件（同一事务，一次 WAL 提交）。
    pub fn insert_task(&self, task: &Task) -> Result<()> {
        let task = task.clone();
        let bot_id = bot_id_from_task_title(&task.title).map(str::to_string);
        self.with_mut(|conn| {
            let tx = conn.transaction()?;
            tx.execute(
                "INSERT INTO tasks (id,title,prompt,state,seq,step_seq,session_id,last_error,result,model_profile,project_id,work_dir,bot_id,created_at,updated_at)
                 VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13,?14,?15)",
                params![
                    task.id,
                    task.title,
                    task.prompt,
                    task.state.as_str(),
                    task.seq as i64,
                    task.step_seq as i64,
                    task.session_id,
                    task.last_error,
                    task.result,
                    task.model_profile,
                    task.project_id,
                    task.work_dir,
                    bot_id,
                    task.created_at,
                    task.updated_at,
                ],
            )?;
            insert_event_on_tx(&tx, &task.id, &EventKind::TaskCreated)?;
            tx.commit()?;
            Ok(())
        })
    }

    pub fn get_task(&self, id: &str) -> Result<Option<Task>> {
        self.with_read(|conn| {
            let row = conn
                .query_row(
                    &format!("SELECT {TASK_COLUMNS} FROM tasks WHERE id = ?1"),
                    params![id],
                    Self::task_from_row,
                )
                .optional()?;
            Ok(row)
        })
    }

    /// 行 → Task 的映射（与 `get_task` 的 SELECT 列序一致）。
    ///
    /// 单独提出来是因为 `list_tasks` 用**单条 SQL**（一次锁、一次遍历）
    /// 取全表；逐行映射不能每行再开一次锁。
    fn task_from_row(r: &rusqlite::Row<'_>) -> rusqlite::Result<Task> {
        let state_s: String = r.get(3)?;
        Ok(Task {
            id: r.get(0)?,
            title: r.get(1)?,
            prompt: r.get(2)?,
            state: TaskState::parse(&state_s).map_err(|e| {
                rusqlite::Error::ToSqlConversionFailure(Box::new(std::io::Error::new(
                    std::io::ErrorKind::InvalidData,
                    e.to_string(),
                )))
            })?,
            seq: r.get::<_, i64>(4)? as u64,
            step_seq: r.get::<_, i64>(5)? as u64,
            session_id: r.get(6)?,
            last_error: r.get(7)?,
            created_at: r.get(8)?,
            updated_at: r.get(9)?,
            result: r.get(10)?,
            model_profile: r.get(11)?,
            project_id: r.get(12)?,
            work_dir: r.get(13)?,
        })
    }

    pub fn list_tasks(&self, limit: Option<usize>) -> Result<Vec<Task>> {
        // 单条 SQL：一次锁、一次遍历；`limit` 供 IPC 轮询裁剪（列表行含
        // prompt / result 全文，无界返回会随历史线性放大轮询成本）。
        self.with_read(|conn| {
            let sql = match limit {
                Some(n) => {
                    format!("SELECT {TASK_COLUMNS} FROM tasks ORDER BY created_at DESC LIMIT {n}")
                }
                None => format!("SELECT {TASK_COLUMNS} FROM tasks ORDER BY created_at DESC"),
            };
            let mut stmt = conn.prepare(&sql)?;
            let rows = stmt
                .query_map([], Self::task_from_row)?
                .collect::<std::result::Result<Vec<_>, _>>()?;
            Ok(rows)
        })
    }

    /// 同 [`Self::list_tasks`]，但不把正文读出来：`prompt` 恒为空串，`result`
    /// 只取前 `result_preview` 个字符（`None` = 读全文）。给每轮快照都要跑的
    /// 端点用（`task/list?brief=1` / `deliverables`）——它们读一两百行只为截成
    /// 预览或根本不看正文，全文读出来是白付的。
    pub fn list_tasks_light(
        &self,
        limit: usize,
        result_preview: Option<usize>,
    ) -> Result<Vec<Task>> {
        // 列序仍以 `TASK_COLUMNS` 为准（`task_from_row` 按位置取值），只替换正文两列。
        let mut columns = TASK_COLUMNS.replace("prompt", "''");
        if let Some(n) = result_preview {
            // SQLite 的 `substr` 对 TEXT 按字符计数，与 `util::truncate` 同口径。
            columns = columns.replacen("result", &format!("substr(result,1,{n})"), 1);
        }
        let sql = format!("SELECT {columns} FROM tasks ORDER BY created_at DESC LIMIT ?1");
        self.with_read(|conn| {
            let mut stmt = conn.prepare_cached(&sql)?;
            let rows = stmt
                .query_map([limit as i64], Self::task_from_row)?
                .collect::<std::result::Result<Vec<_>, _>>()?;
            Ok(rows)
        })
    }

    /// 「已成功且有结果的任务」这一集合的指纹（行数 + 最近修改时间）。交付物
    /// 只从这些任务里取：指纹没变，列表就不必重算（`deliverables` 端点）。
    pub fn delivered_tasks_fingerprint(&self) -> Result<(i64, i64)> {
        self.with_read(|conn| {
            let mut stmt = conn.prepare_cached(
                "SELECT COUNT(*), COALESCE(MAX(updated_at), 0) FROM tasks
                 WHERE state = 'succeeded' AND result IS NOT NULL",
            )?;
            Ok(stmt.query_row([], |r| Ok((r.get::<_, i64>(0)?, r.get::<_, i64>(1)?)))?)
        })
    }

    /// id 含给定片段的任务 id（`resolve_id` 用，只扫 id 列，不拖全文行）。
    pub fn find_ids_containing(&self, fragment: &str) -> Result<Vec<String>> {
        self.with(|conn| {
            let mut stmt = conn
                .prepare("SELECT id FROM tasks WHERE instr(id, ?1) > 0 ORDER BY created_at DESC")?;
            let rows = stmt
                .query_map(params![fragment], |r| r.get::<_, String>(0))?
                .collect::<std::result::Result<Vec<_>, _>>()?;
            Ok(rows)
        })
    }

    /// 按合法转移更新状态；非法即报错（NFR-REL-2）。
    pub fn transition(&self, task_id: &str, next: TaskState) -> Result<Task> {
        let mut task = self
            .get_task(task_id)?
            .ok_or_else(|| Error::store(format!("任务不存在：{task_id}")))?;
        let from = task.state;
        let state = from.transition(next, task_id)?;
        let now = chrono::Utc::now().timestamp_millis();
        self.with_mut(|conn| {
            let tx = conn.transaction()?;
            tx.execute(
                "UPDATE tasks SET state = ?2, updated_at = ?3 WHERE id = ?1",
                params![task_id, state.as_str(), now],
            )?;
            // 合法转移与事件同事务落库。
            insert_event_on_tx(&tx, task_id, &EventKind::StateChanged { from, to: state })?;
            tx.commit()?;
            Ok(())
        })?;
        task.state = state;
        task.updated_at = now;
        // 终态一落库就通知本地桥：UI 不必等下一轮快照才知道「活干完了」。
        // 订阅者只有宿主桥；无订阅或落后太多都不影响任务本体。
        if state.is_terminal() {
            let _ = self.terminal_tx.send(TerminalNotice {
                task_id: task_id.to_string(),
                state: state.as_str(),
            });
        }
        Ok(task)
    }

    /// 本地桥订阅任务终态（SSE 推流用）。
    pub fn subscribe_terminal(&self) -> tokio::sync::broadcast::Receiver<TerminalNotice> {
        self.terminal_tx.subscribe()
    }

    pub fn set_error(&self, task_id: &str, err: Option<&str>) -> Result<()> {
        self.with(|conn| {
            conn.execute(
                "UPDATE tasks SET last_error = ?2, updated_at = ?3 WHERE id = ?1",
                params![task_id, err, chrono::Utc::now().timestamp_millis()],
            )?;
            Ok(())
        })
    }

    pub fn set_result(&self, task_id: &str, result: Option<&str>) -> Result<()> {
        self.with(|conn| {
            conn.execute(
                "UPDATE tasks SET result = ?2, updated_at = ?3 WHERE id = ?1",
                params![task_id, result, chrono::Utc::now().timestamp_millis()],
            )?;
            Ok(())
        })
    }

    pub fn update_title(&self, task_id: &str, title: &str) -> Result<Task> {
        let now = chrono::Utc::now().timestamp_millis();
        let bot_id = bot_id_from_task_title(title);
        self.with(|conn| {
            conn.execute(
                "UPDATE tasks SET title = ?2, bot_id = ?3, updated_at = ?4 WHERE id = ?1",
                params![task_id, title, bot_id, now],
            )?;
            Ok(())
        })?;
        self.get_task(task_id)?
            .ok_or_else(|| Error::store(format!("任务不存在：{task_id}")))
    }

    pub fn set_session(&self, task_id: &str, session_id: &str) -> Result<()> {
        self.with(|conn| {
            conn.execute(
                "UPDATE tasks SET session_id = ?2, updated_at = ?3 WHERE id = ?1",
                params![task_id, session_id, chrono::Utc::now().timestamp_millis()],
            )?;
            Ok(())
        })
    }

    // ---------- events ----------

    /// 追加事件（批量，单事务）。`seq` 由存储分配（单调递增）。
    ///
    /// 一次事务写入全部事件：一次锁、一次 WAL 提交——过去每条事件一个
    /// 隐式事务，一次工具调用的多条事件要多次 fsync。
    pub fn append_events(&self, task_id: &str, kinds: Vec<EventKind>) -> Result<Vec<TaskEvent>> {
        let mut out = Vec::with_capacity(kinds.len());
        self.with_mut(|conn| {
            let tx = conn.transaction()?;
            for kind in kinds {
                out.push(insert_event_on_tx(&tx, task_id, &kind)?);
            }
            tx.commit()?;
            Ok(())
        })?;
        Ok(out)
    }

    /// 追加单条事件。
    pub fn append_event(&self, task_id: &str, kind: EventKind) -> Result<TaskEvent> {
        Ok(self
            .append_events(task_id, vec![kind])?
            .pop()
            .expect("批量写入一条必有返回"))
    }

    /// 按 `seq` 升序读事件；`after` 用于续传，`limit` 裁剪（审计表无界增长）。
    pub fn events(
        &self,
        task_id: &str,
        after: Option<u64>,
        limit: Option<usize>,
    ) -> Result<Vec<TaskEvent>> {
        self.with_read(|conn| {
            let sql = match limit {
                Some(n) => format!(
                    "SELECT event_id,seq,kind,payload,schema_version,created_at
                     FROM task_events WHERE task_id = ?1 AND seq > ?2 ORDER BY seq ASC LIMIT {n}"
                ),
                None => "SELECT event_id,seq,kind,payload,schema_version,created_at
                     FROM task_events WHERE task_id = ?1 AND seq > ?2 ORDER BY seq ASC"
                    .to_string(),
            };
            let mut stmt = conn.prepare(&sql)?;
            let rows = stmt
                .query_map(params![task_id, after.unwrap_or(0) as i64], |r| {
                    let kind: String = r.get(2)?;
                    let payload: String = r.get(3)?;
                    let parsed = serde_json::from_str::<EventKind>(&payload)
                        .map_err(|e| rusqlite::Error::ToSqlConversionFailure(Box::new(e)))?;
                    let _ = kind; // kind 列用于索引查询，payload 才是契约
                    Ok(TaskEvent {
                        event_id: r.get(0)?,
                        task_id: task_id.to_string(),
                        seq: r.get::<_, i64>(1)? as u64,
                        kind: parsed,
                        schema_version: r.get::<_, i64>(4)? as u32,
                        created_at: r.get(5)?,
                    })
                })?
                .collect::<std::result::Result<Vec<_>, _>>()?;
            Ok(rows)
        })
    }

    /// 最近一条「活动」事件（工具开始 / 结束、审批请求）——任务列表的灵动岛活动行。
    ///
    /// 状态流转 / 策略判定这类审计细节不算「在做什么」，刻意跳过；走
    /// `idx_events_task_seq` 的反向扫描（`LIMIT 1`），只由活动态任务调用。
    pub fn last_activity(&self, task_id: &str) -> Result<Option<TaskEvent>> {
        self.with_read(|conn| {
            let mut stmt = conn.prepare_cached(
                "SELECT event_id,seq,kind,payload,schema_version,created_at
                 FROM task_events
                 WHERE task_id = ?1
                   AND kind IN ('tool_started','tool_finished','approval_requested')
                 ORDER BY seq DESC LIMIT 1",
            )?;
            let row = stmt
                .query_row(params![task_id], |r| {
                    let kind: String = r.get(2)?;
                    let payload: String = r.get(3)?;
                    let parsed = serde_json::from_str::<EventKind>(&payload)
                        .map_err(|e| rusqlite::Error::ToSqlConversionFailure(Box::new(e)))?;
                    let _ = kind; // kind 列用于索引查询，payload 才是契约
                    Ok(TaskEvent {
                        event_id: r.get(0)?,
                        task_id: task_id.to_string(),
                        seq: r.get::<_, i64>(1)? as u64,
                        kind: parsed,
                        schema_version: r.get::<_, i64>(4)? as u32,
                        created_at: r.get(5)?,
                    })
                })
                .optional()?;
            Ok(row)
        })
    }

    // ---------- sync cursors（P1.3 连接恢复）----------

    /// 读客户端的 `last_acked_seq`；从未 ack 过返回 0。
    pub fn sync_cursor(&self, client_id: &str) -> Result<u64> {
        self.with(|conn| {
            let v: Option<i64> = conn
                .query_row(
                    "SELECT last_acked_seq FROM sync_cursors WHERE client_id = ?1",
                    params![client_id],
                    |r| r.get(0),
                )
                .optional()?;
            Ok(v.map(|x| x as u64).unwrap_or(0))
        })
    }

    /// 全局事件条数（游标上界用）。
    pub fn events_count(&self) -> Result<u64> {
        self.with(|conn| {
            let n: i64 = conn.query_row("SELECT COUNT(*) FROM task_events", [], |r| r.get(0))?;
            Ok(n as u64)
        })
    }

    /// 推进游标。**只前进**：严格回退（旧连接的迟到重放 / 实现 bug）拒绝，
    /// 调用方回 409；同值重放幂等放行（NFR-REL-1）。
    ///
    /// `position` 是**全局位置**（`sync/events` 里每条事件的 `position`），
    /// 不是任务内 `seq`——早期实现把两者混用，跨任务续传会跳事件。
    /// 另设**上界**：`position` 超过当前事件总数即拒绝（`cursor_ahead`），
    /// 否则一个越界游标会让客户端永久停在流末尾。
    pub fn ack_sync(&self, client_id: &str, position: u64, now_ms: i64) -> Result<()> {
        // 上界先算好：`with_mut` 里不能再进 `self.with`（同一把锁会自死锁）。
        let total = self.events_count()?;
        self.with_mut(|conn| {
            let tx = conn.transaction()?;
            let cur: Option<i64> = tx
                .query_row(
                    "SELECT last_acked_seq FROM sync_cursors WHERE client_id = ?1",
                    params![client_id],
                    |r| r.get(0),
                )
                .optional()?;
            match cur {
                // seq == cur 是迟到重放（网络重试），幂等放行；
                // 只有严格回退才拒绝（NFR-REL-1）。
                // 上界：客户端只能确认「已经发给它的事件」；超出总数的位置
                // 只可能来自实现 bug 或伪造，直接拒绝，避免游标永久跑在流末尾。
                _ if position > total => {
                    return Err(Error::store(format!(
                        "同步游标越界：确认到 {position}，但事件总数只有 {total}"
                    )));
                }
                Some(cur) if position < cur as u64 => {
                    return Err(Error::store(format!(
                        "同步游标回退：已 ack 到 {cur}，拒绝 {position}"
                    )));
                }
                Some(_) => {
                    tx.execute(
                        "UPDATE sync_cursors SET last_acked_seq = ?1, acked_at = ?2 WHERE client_id = ?3",
                        params![position as i64, now_ms, client_id],
                    )?;
                }
                None => {
                    tx.execute(
                        "INSERT INTO sync_cursors (client_id, last_acked_seq, acked_at) VALUES (?1, ?2, ?3)",
                        params![client_id, position as i64, now_ms],
                    )?;
                }
            }
            tx.commit()?;
            Ok(())
        })
    }

    /// 全局事件流（续传推送）：按 (created_at, task_id, seq) 有序跨任务返回
    /// `after` 之后的事件，`limit` 裁剪。
    ///
    /// `after` 是**全局位置**（偏移，从 0 开始；`sync/events` 用 `position`
    /// 回显），**不是**任务内 `seq`。早期把 `seq` 当偏移会跳事件。
    ///
    /// 注意：清理旧事件会让偏移整体前移——这是位置型游标的固有限制，
    /// 客户端应同时按 `event_id` 去重（`event_id` 是主键、稳定）。
    /// 全局事件流里**最新**的一条 `event_id`（探测用；无事件返回 `None`）。
    ///
    /// 为什么要单独一个查询：`events_since` 是**偏移分页、按时间升序**，
    /// `limit=1` 拿到的是**最旧**一条——拿它当「有没有新事件」的游标，客户端会
    /// 永远认为「没有变化」，首次快照后就冻结（2026-11-02 实测）。
    pub fn latest_event_id(&self) -> Result<Option<String>> {
        self.with_read(|conn| {
            let mut stmt = conn.prepare_cached(LATEST_EVENT_ID_SQL)?;
            let mut rows = stmt.query_map([], |r| r.get::<_, String>(0))?;
            Ok(rows.next().transpose()?)
        })
    }

    /// 壳的探测游标（`GET /v1/sync/latest`）：最新 `event_id` 与最新对话 `seq`
    /// 在同一次只读连接里取齐，避免与写事务抢主连接锁。
    ///
    /// `event_id` 查询失败是错误；`chat_seq` 查询失败按 0（与此前端点口径一致）。
    pub fn sync_head(&self) -> Result<(Option<String>, i64)> {
        self.with_read(|conn| {
            let event_id = {
                let mut stmt = conn.prepare_cached(LATEST_EVENT_ID_SQL)?;
                let mut rows = stmt.query_map([], |r| r.get::<_, String>(0))?;
                rows.next().transpose()?
            };
            let chat_seq = conn
                .prepare_cached("SELECT COALESCE(MAX(seq), 0) FROM chat_messages")
                .and_then(|mut s| s.query_row([], |r| r.get::<_, i64>(0)))
                .unwrap_or(0);
            Ok((event_id, chat_seq))
        })
    }

    pub fn events_since(&self, after: u64, limit: usize) -> Result<Vec<TaskEvent>> {
        self.with_read(|conn| {
            let mut stmt = conn.prepare_cached(
                "SELECT e.event_id, e.task_id, e.seq, e.payload, e.schema_version, e.created_at
                 FROM task_events e
                 JOIN tasks t ON t.id = e.task_id
                 ORDER BY e.created_at ASC, e.task_id ASC, e.seq ASC
                 LIMIT ?2 OFFSET ?1",
            )?;
            let rows = stmt
                .query_map(params![after as i64, limit as i64], |r| {
                    let task_id: String = r.get(1)?;
                    let payload: String = r.get(3)?;
                    let parsed = serde_json::from_str::<EventKind>(&payload)
                        .map_err(|e| rusqlite::Error::ToSqlConversionFailure(Box::new(e)))?;
                    Ok(TaskEvent {
                        event_id: r.get(0)?,
                        task_id,
                        seq: r.get::<_, i64>(2)? as u64,
                        kind: parsed,
                        schema_version: r.get::<_, i64>(4)? as u32,
                        created_at: r.get(5)?,
                    })
                })?
                .collect::<std::result::Result<Vec<_>, _>>()?;
            Ok(rows)
        })
    }

    // ---------- approvals ----------

    pub fn insert_approval(&self, req: &crate::approval::ApprovalRequest) -> Result<()> {
        let r = req.clone();
        self.with(|conn| {
            conn.execute(
                "INSERT INTO approvals (id,task_id,action,resource,params_hash,risk,expires_at,status,reason,created_at,decided_at)
                 VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11)",
                params![
                    r.id, r.task_id, r.action, r.resource, r.params_hash,
                    r.risk.as_str(), r.expires_at, r.status.as_str(), r.reason,
                    r.created_at, r.decided_at
                ],
            )?;
            Ok(())
        })
    }

    pub fn get_approval(&self, id: &str) -> Result<Option<crate::approval::ApprovalRequest>> {
        self.with(|conn| {
            let row = conn
                .query_row(
                    "SELECT id,task_id,action,resource,params_hash,risk,expires_at,status,reason,created_at,decided_at
                     FROM approvals WHERE id = ?1",
                    params![id],
                    Self::approval_from_row,
                )
                .optional()?;
            Ok(row)
        })
    }

    /// 行 → ApprovalRequest 的映射（与 `get_approval` 的 SELECT 列序一致）。
    fn approval_from_row(
        r: &rusqlite::Row<'_>,
    ) -> rusqlite::Result<crate::approval::ApprovalRequest> {
        Ok(crate::approval::ApprovalRequest {
            id: r.get(0)?,
            task_id: r.get(1)?,
            action: r.get(2)?,
            resource: r.get(3)?,
            params_hash: r.get(4)?,
            risk: crate::policy::Risk::parse(&r.get::<_, String>(5)?),
            expires_at: r.get(6)?,
            status: crate::approval::ApprovalStatus::parse(&r.get::<_, String>(7)?),
            reason: r.get(8)?,
            created_at: r.get(9)?,
            decided_at: r.get(10)?,
        })
    }

    /// `task_id = "%"` 表示全部任务（用于启动时清理过期）。
    pub fn list_approvals(
        &self,
        task_id: &str,
        status: Option<crate::approval::ApprovalStatus>,
    ) -> Result<Vec<crate::approval::ApprovalRequest>> {
        // 单条 SQL，同 `list_tasks`：不再逐条 get_approval。
        self.with_read(|conn| {
            let sql = "SELECT id,task_id,action,resource,params_hash,risk,expires_at,status,reason,created_at,decided_at
                       FROM approvals
                       WHERE (?1 = '%' OR task_id = ?1)
                         AND (?2 = '' OR status = ?2)
                       ORDER BY created_at DESC";
            let mut stmt = conn.prepare_cached(sql)?;
            let rows = stmt
                .query_map(
                    params![
                        task_id,
                        status.map(|s| s.as_str().to_string()).unwrap_or_default()
                    ],
                    Self::approval_from_row,
                )?
                .collect::<std::result::Result<Vec<_>, _>>()?;
            Ok(rows)
        })
    }

    pub fn decide_approval(&self, req: &crate::approval::ApprovalRequest) -> Result<()> {
        let r = req.clone();
        self.with(|conn| {
            conn.execute(
                "UPDATE approvals SET status = ?2, reason = ?3, decided_at = ?4 WHERE id = ?1",
                params![r.id, r.status.as_str(), r.reason, r.decided_at],
            )?;
            Ok(())
        })
    }

    /// 把已过期未决的审批一次性标为 expired（启动清理用；单条 SQL，
    /// 不再把全部 pending 行读进内存逐条判断）。
    /// 返回被标记的条数。
    pub fn expire_stale_approvals(&self, now: i64, reason: &str) -> Result<usize> {
        self.with(|conn| {
            Ok(conn.execute(
                "UPDATE approvals
                 SET status = 'expired', decided_at = ?2, reason = ?3
                 WHERE status = 'pending' AND expires_at > 0 AND expires_at <= ?1",
                params![now, now, reason],
            )?)
        })
    }

    /// 精确匹配「同任务 + 同动作 + 同资源 + 同参数哈希」的未决审批
    /// （重复请求复用；单条 SQL，替代全量载入内存过滤）。
    pub fn find_pending_approval(
        &self,
        task_id: &str,
        action: &str,
        resource: &str,
        params_hash: &str,
        now: i64,
    ) -> Result<Option<crate::approval::ApprovalRequest>> {
        self.with(|conn| {
            conn.query_row(
                // G-4：已过期（expires_at != 0 且已过）的 pending 不参与复用——
                // 否则同一动作重试会卡在一条永远批不了的旧审批上。
                "SELECT id,task_id,action,resource,params_hash,risk,expires_at,status,reason,created_at,decided_at
                 FROM approvals
                 WHERE task_id = ?1 AND status = 'pending'
                   AND action = ?2 AND resource = ?3 AND params_hash = ?4
                   AND (expires_at = 0 OR expires_at > ?5)
                 ORDER BY created_at DESC LIMIT 1",
                params![task_id, action, resource, params_hash, now],
                Self::approval_from_row,
            )
            .optional()
            .map_err(Into::into)
        })
    }

    // ---------- durable runs / steps ----------

    /// Start or reuse the most recent non-terminal run for this task.
    pub fn begin_run(&self, task_id: &str) -> Result<Run> {
        self.with_mut(|conn| {
            let tx = conn.transaction()?;
            let active = tx
                .query_row(
                    "SELECT id,task_id,status,current_step_id,checkpoint_step_id,created_at,updated_at,last_error
                     FROM runs WHERE task_id = ?1 AND status IN ('queued','running','waiting_user')
                     ORDER BY created_at DESC LIMIT 1",
                    params![task_id],
                    run_from_row,
                )
                .optional()?;
            if let Some(run) = active {
                tx.commit()?;
                return Ok(run);
            }
            let now = crate::util::now_ms();
            let id = uuid::Uuid::now_v7().to_string();
            tx.execute(
                "INSERT INTO runs (id,task_id,status,created_at,updated_at) VALUES (?1,?2,'queued',?3,?3)",
                params![id, task_id, now],
            )?;
            tx.execute(
                "UPDATE runs SET status='running',updated_at=?2 WHERE id=?1",
                params![id, now],
            )?;
            tx.commit()?;
            Ok(Run {
                id,
                task_id: task_id.to_string(),
                state: RunState::Running,
                current_step_id: None,
                checkpoint_step_id: None,
                created_at: now,
                updated_at: now,
                last_error: None,
            })
        })
    }

    /// Start or recover the unique Runtime Run for a collaboration assignment.
    /// The source mapping commits with the Run so a later assignment.run_id write
    /// failure can be retried without creating a duplicate.
    pub fn begin_assignment_run(
        &self,
        assignment_id: &str,
        task_id: &str,
        existing_run_id: Option<&str>,
    ) -> Result<Run> {
        self.with_mut(|conn| {
            let tx = conn.transaction()?;
            let mapping = tx
                .query_row(
                    "SELECT run_id,task_id FROM collab_assignment_runs WHERE assignment_id=?1",
                    [assignment_id],
                    |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)),
                )
                .optional()?;
            if let Some((run_id, source_task_id)) = mapping {
                if source_task_id != task_id
                    || existing_run_id.is_some_and(|expected| expected != run_id)
                {
                    return Err(Error::store("assignment 的 Run 来源映射不一致"));
                }
                let run = tx
                    .query_row(
                        "SELECT id,task_id,status,current_step_id,checkpoint_step_id,created_at,updated_at,last_error
                         FROM runs WHERE id=?1",
                        [run_id],
                        run_from_row,
                    )
                    .optional()?
                    .ok_or_else(|| Error::store("assignment Run 来源映射指向不存在的 Run"))?;
                if run.task_id != task_id {
                    return Err(Error::store("assignment Run 指向其他 taskId"));
                }
                tx.commit()?;
                return Ok(run);
            }

            let run = if let Some(run_id) = existing_run_id {
                let run = tx
                    .query_row(
                        "SELECT id,task_id,status,current_step_id,checkpoint_step_id,created_at,updated_at,last_error
                         FROM runs WHERE id=?1",
                        [run_id],
                        run_from_row,
                    )
                    .optional()?
                    .ok_or_else(|| Error::store("assignment 已引用不存在的 Runtime Run"))?;
                if run.task_id != task_id {
                    return Err(Error::store("assignment runId 指向其他 taskId"));
                }
                run
            } else {
                let now = crate::util::now_ms();
                let id = uuid::Uuid::now_v7().to_string();
                tx.execute(
                    "INSERT INTO runs (id,task_id,status,created_at,updated_at) VALUES (?1,?2,'queued',?3,?3)",
                    params![id, task_id, now],
                )?;
                Run {
                    id,
                    task_id: task_id.to_string(),
                    state: RunState::Queued,
                    current_step_id: None,
                    checkpoint_step_id: None,
                    created_at: now,
                    updated_at: now,
                    last_error: None,
                }
            };
            tx.execute(
                "INSERT INTO collab_assignment_runs(assignment_id,run_id,task_id,created_at) VALUES(?1,?2,?3,?4)",
                params![assignment_id, run.id, task_id, run.created_at],
            )?;
            tx.commit()?;
            Ok(run)
        })
    }

    pub fn latest_run(&self, task_id: &str) -> Result<Option<Run>> {
        self.with(|conn| {
            Ok(conn
                .query_row(
                    "SELECT id,task_id,status,current_step_id,checkpoint_step_id,created_at,updated_at,last_error
                     FROM runs WHERE task_id=?1 ORDER BY created_at DESC LIMIT 1",
                    params![task_id],
                    run_from_row,
                )
                .optional()?)
        })
    }

    pub fn get_run(&self, run_id: &str) -> Result<Option<Run>> {
        self.with(|conn| {
            Ok(conn
                .query_row(
                    "SELECT id,task_id,status,current_step_id,checkpoint_step_id,created_at,updated_at,last_error
                     FROM runs WHERE id=?1",
                    params![run_id],
                    run_from_row,
                )
                .optional()?)
        })
    }

    pub fn resolve_task_id(&self, id_or_short: &str) -> Result<String> {
        self.with(|conn| {
            let exact = conn
                .query_row(
                    "SELECT id FROM tasks WHERE id=?1",
                    params![id_or_short],
                    |r| r.get::<_, String>(0),
                )
                .optional()?;
            if let Some(id) = exact {
                return Ok(id);
            }
            if id_or_short.chars().count() != 8 {
                return Err(Error::store("任务短 ID 必须为 8 位且唯一"));
            }
            let mut stmt = conn.prepare("SELECT id FROM tasks WHERE substr(id,1,8)=?1")?;
            let ids = stmt
                .query_map(params![id_or_short], |r| r.get::<_, String>(0))?
                .collect::<std::result::Result<Vec<_>, _>>()?;
            if ids.len() == 1 {
                Ok(ids[0].clone())
            } else {
                Err(Error::store("任务短 ID 不存在或不唯一"))
            }
        })
    }

    pub fn set_run_state(&self, run_id: &str, next: RunState, error: Option<&str>) -> Result<()> {
        self.with_mut(|conn| {
            let tx = conn.transaction()?;
            let current: String = tx.query_row(
                "SELECT status FROM runs WHERE id=?1",
                params![run_id],
                |r| r.get(0),
            )?;
            let current = RunState::parse(&current)?;
            if current != next && !current.can_transition_to(next) {
                return Err(Error::store(format!(
                    "非法 Run 状态转移：{} → {}",
                    current.as_str(),
                    next.as_str()
                )));
            }
            tx.execute(
                "UPDATE runs SET status=?2,last_error=?3,updated_at=?4 WHERE id=?1",
                params![run_id, next.as_str(), error, crate::util::now_ms()],
            )?;
            tx.commit()?;
            Ok(())
        })
    }

    pub fn set_run_waiting_user(&self, run_id: &str, action: &str) -> Result<()> {
        self.with_mut(|conn| {
            let tx = conn.transaction()?;
            let (task_id, current_step_id, status, stored_action, step_status, action_type): (
                String,
                Option<String>,
                String,
                Option<String>,
                Option<String>,
                Option<String>,
            ) = tx.query_row(
                "SELECT r.task_id,r.current_step_id,r.status,s.action,s.status,s.action_type
                 FROM runs r LEFT JOIN run_steps s ON s.id=r.current_step_id WHERE r.id=?1",
                params![run_id],
                |r| {
                    Ok((
                        r.get(0)?,
                        r.get(1)?,
                        r.get(2)?,
                        r.get(3)?,
                        r.get(4)?,
                        r.get(5)?,
                    ))
                },
            )?;
            let state = RunState::parse(&status)?;
            if state != RunState::WaitingUser && !state.can_transition_to(RunState::WaitingUser) {
                return Err(Error::store(format!(
                    "不能将 Run 从 {} 转为 waiting_user",
                    state.as_str()
                )));
            }
            let now = crate::util::now_ms();
            if let (Some(step_id), Some(step_state), Some(action_type)) = (
                current_step_id.as_deref(),
                step_status.as_deref(),
                action_type.as_deref(),
            ) {
                if step_state == "dispatched" && !ActionType::parse(action_type)?.may_auto_retry() {
                    tx.execute(
                        "UPDATE run_steps SET status='uncertain',updated_at=?2 WHERE id=?1",
                        params![step_id, now],
                    )?;
                }
            }
            tx.execute(
                "UPDATE runs SET status='waiting_user',updated_at=?2 WHERE id=?1",
                params![run_id, now],
            )?;
            let approval_pending: bool = tx.query_row(
                "SELECT EXISTS(SELECT 1 FROM approvals WHERE task_id=?1 AND status='pending')",
                params![task_id],
                |r| Ok(r.get::<_, i64>(0)? != 0),
            )?;
            let uncertain: bool = tx.query_row(
                "SELECT EXISTS(SELECT 1 FROM run_steps WHERE run_id=?1 AND status='uncertain')",
                params![run_id],
                |r| Ok(r.get::<_, i64>(0)? != 0),
            )?;
            let title = run::safe_action_title(stored_action.as_deref().unwrap_or(action));
            let event = EventKind::RunNeedsUser {
                run_id: run::short_id(run_id),
                task_id: run::short_id(&task_id),
                step_id: current_step_id.as_deref().map(run::short_id),
                title: title.to_string(),
                status: "waiting_user".into(),
                can_resume: false,
                required_action: if approval_pending {
                    "approval"
                } else if uncertain {
                    "reconcile"
                } else {
                    "review"
                }
                .into(),
                resolution_options: if uncertain {
                    vec!["confirmed_applied".into(), "confirmed_not_applied".into()]
                } else {
                    Vec::new()
                },
            };
            insert_event_on_tx(&tx, &task_id, &event)?;
            tx.commit()?;
            Ok(())
        })
    }

    pub fn prepare_run_step(
        &self,
        run_id: &str,
        logical_step_id: &str,
        action: &str,
        action_type: ActionType,
        params_hash: &str,
    ) -> Result<RunStep> {
        let key = run::idempotency_key(run_id, logical_step_id);
        let step_id = key.clone();
        self.with_mut(|conn| {
            let tx = conn.transaction()?;
            let run_state: String = tx.query_row(
                "SELECT status FROM runs WHERE id=?1",
                params![run_id],
                |r| r.get(0),
            )?;
            if RunState::parse(&run_state)? != RunState::Running {
                return Err(Error::store("Run 未处于 running，不能派发工具步骤"));
            }
            let existing = tx
                .query_row(
                    "SELECT id,run_id,action,action_type,status,attempts,idempotency_key,params_hash,
                            undo_available,undo_expires_at,created_at,updated_at
                     FROM run_steps WHERE id=?1",
                    params![step_id],
                    run_step_from_row,
                )
                .optional()?;
            if let Some(mut step) = existing {
                if step.run_id != run_id || step.action != action || step.action_type != action_type || step.params_hash != params_hash {
                    return Err(Error::store("逻辑步骤 ID 已绑定到不同动作或参数，拒绝复用幂等键"));
                }
                match step.state {
                    StepState::Completed => {
                        tx.commit()?;
                        return Ok(step);
                    }
                    StepState::Uncertain | StepState::Dispatched => {
                        return Err(Error::store("该步骤结果不明或仍在派发中；先对账/等待用户处理，不能重发"));
                    }
                    StepState::Failed if !action_type.may_auto_retry() => {
                        return Err(Error::store("该写操作已失败；需用户明确处理后才能重试"));
                    }
                    StepState::Prepared | StepState::Failed => {
                        step.attempts += 1;
                        step.state = StepState::Prepared;
                        step.updated_at = crate::util::now_ms();
                        tx.execute(
                            "UPDATE run_steps SET status='prepared',attempts=attempts+1,updated_at=?2 WHERE id=?1",
                            params![step_id, step.updated_at],
                        )?;
                    }
                }
                tx.execute(
                    "UPDATE runs SET current_step_id=?2,updated_at=?3 WHERE id=?1",
                    params![run_id, step_id, step.updated_at],
                )?;
                tx.commit()?;
                return Ok(step);
            }
            let current: Option<String> = tx.query_row(
                "SELECT current_step_id FROM runs WHERE id=?1",
                params![run_id],
                |r| r.get(0),
            )?;
            if let Some(current) = current {
                let current_state: String = tx.query_row(
                    "SELECT status FROM run_steps WHERE id=?1",
                    params![current],
                    |r| r.get(0),
                )?;
                if matches!(StepState::parse(&current_state)?, StepState::Prepared | StepState::Dispatched | StepState::Uncertain) {
                    return Err(Error::store("Run 中有未结清步骤，不能开始另一项操作"));
                }
            }
            let now = crate::util::now_ms();
            tx.execute(
                "INSERT INTO run_steps (id,run_id,action,action_type,status,attempts,idempotency_key,params_hash,created_at,updated_at)
                 VALUES (?1,?2,?3,?4,'prepared',1,?5,?6,?7,?7)",
                params![step_id, run_id, action, action_type.as_str(), key, params_hash, now],
            )?;
            tx.execute(
                "UPDATE runs SET current_step_id=?2,updated_at=?3 WHERE id=?1",
                params![run_id, step_id, now],
            )?;
            tx.commit()?;
            Ok(RunStep {
                id: step_id,
                run_id: run_id.to_string(),
                action: action.to_string(),
                action_type,
                state: StepState::Prepared,
                attempts: 1,
                idempotency_key: key,
                params_hash: params_hash.to_string(),
                undo_available: false,
                undo_expires_at: None,
                created_at: now,
                updated_at: now,
            })
        })
    }

    pub fn mark_step_dispatched(&self, step_id: &str) -> Result<()> {
        self.with_mut(|conn| {
            let now = crate::util::now_ms();
            let n = conn.execute(
                "UPDATE run_steps SET status='dispatched',updated_at=?2 WHERE id=?1 AND status='prepared'",
                params![step_id, now],
            )?;
            if n != 1 { return Err(Error::store("步骤不是 prepared 状态，不能派发")); }
            Ok(())
        })
    }

    pub fn complete_run_step(&self, step_id: &str) -> Result<()> {
        self.with_mut(|conn| {
            let tx = conn.transaction()?;
            let row: Option<(String, String, String)> = tx.query_row(
                "SELECT run_id,status,idempotency_key FROM run_steps WHERE id=?1",
                params![step_id],
                |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
            ).optional()?;
            let Some((run_id, status, key)) = row else { return Err(Error::store("运行步骤不存在")); };
            if status == "completed" { tx.commit()?; return Ok(()); }
            if status == "prepared" {
                let cached: bool = tx.query_row(
                    "SELECT EXISTS(SELECT 1 FROM idempotency WHERE key=?1)",
                    params![key], |r| Ok(r.get::<_, i64>(0)? != 0),
                )?;
                if !cached { return Err(Error::store("prepared 步骤没有已确认幂等结果，不能提交 checkpoint")); }
            } else if status != "dispatched" && status != "uncertain" {
                return Err(Error::store("只有已派发或已对账成功的步骤才能提交 checkpoint"));
            }
            let now = crate::util::now_ms();
            tx.execute(
                "UPDATE run_steps SET status='completed',undo_available=CASE WHEN undo_kind IS NOT NULL AND undo_expires_at>?2 THEN 1 ELSE 0 END,
                        undo_status=CASE WHEN undo_kind IS NOT NULL AND undo_expires_at>?2 THEN 'available' ELSE 'unavailable' END,
                        updated_at=?2 WHERE id=?1",
                params![step_id, now],
            )?;
            tx.execute(
                "UPDATE runs SET checkpoint_step_id=?2,current_step_id=NULL,updated_at=?3 WHERE id=?1",
                params![run_id, step_id, now],
            )?;
            tx.commit()?;
            Ok(())
        })
    }

    pub fn fail_run_step(&self, step_id: &str) -> Result<()> {
        self.with_mut(|conn| {
            let tx = conn.transaction()?;
            let run_id: String = tx.query_row("SELECT run_id FROM run_steps WHERE id=?1", params![step_id], |r| r.get(0))?;
            let now = crate::util::now_ms();
            tx.execute("UPDATE run_steps SET status='failed',updated_at=?2 WHERE id=?1 AND status='dispatched'", params![step_id, now])?;
            tx.execute("UPDATE runs SET current_step_id=NULL,updated_at=?2 WHERE id=?1 AND current_step_id=?3", params![run_id, now, step_id])?;
            tx.commit()?;
            Ok(())
        })
    }

    pub fn mark_step_uncertain(&self, step_id: &str) -> Result<()> {
        self.with_mut(|conn| {
            let tx = conn.transaction()?;
            let (run_id, task_id, action): (String, String, String) = tx.query_row(
                "SELECT s.run_id,r.task_id,s.action FROM run_steps s JOIN runs r ON r.id=s.run_id WHERE s.id=?1",
                params![step_id],
                |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
            )?;
            let now = crate::util::now_ms();
            tx.execute("UPDATE run_steps SET status='uncertain',updated_at=?2 WHERE id=?1 AND status='dispatched'", params![step_id, now])?;
            tx.execute("UPDATE runs SET status='waiting_user',updated_at=?2 WHERE id=?1", params![run_id, now])?;
            insert_event_on_tx(&tx, &task_id, &EventKind::RunNeedsUser {
                run_id: run::short_id(&run_id), task_id: run::short_id(&task_id),
                step_id: Some(run::short_id(step_id)), title: run::safe_action_title(&action).into(),
                status: "waiting_user".into(), can_resume: false,
                required_action: "reconcile".into(),
                resolution_options: vec!["confirmed_applied".into(), "confirmed_not_applied".into()],
            })?;
            tx.commit()?;
            Ok(())
        })
    }

    pub fn has_uncertain_steps(&self, run_id: &str) -> Result<bool> {
        self.with(|conn| {
            Ok(conn.query_row(
                "SELECT EXISTS(SELECT 1 FROM run_steps WHERE run_id=?1 AND status='uncertain')",
                params![run_id],
                |r| r.get::<_, i64>(0),
            )? != 0)
        })
    }

    pub fn can_resume_run(&self, run_id: &str) -> Result<bool> {
        let sql = format!("SELECT ({RUN_RESUME_SAFE_SQL}) FROM runs r WHERE r.id=?1");
        self.with(|conn| {
            Ok(conn.query_row(&sql, params![run_id], |r| Ok(r.get::<_, i64>(0)? != 0))?)
        })
    }

    pub fn resolve_uncertain_step(
        &self,
        step_id: &str,
        resolution: UncertainResolution,
    ) -> Result<()> {
        self.with_mut(|conn| {
            let tx = conn.transaction()?;
            let (run_id, task_id, state): (String, String, String) = tx.query_row(
                "SELECT s.run_id,r.task_id,s.status FROM run_steps s JOIN runs r ON r.id=s.run_id WHERE s.id=?1",
                params![step_id], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
            )?;
            if state != "uncertain" { return Err(Error::store("步骤当前不处于 uncertain 状态")); }
            let now = crate::util::now_ms();
            let (step_state, resolution_text) = match resolution {
                UncertainResolution::ConfirmedApplied => ("completed", "confirmed_applied"),
                UncertainResolution::ConfirmedNotApplied => ("failed", "confirmed_not_applied"),
            };
            tx.execute(
                "UPDATE run_steps SET status=?2,resolution=?3,resolved_at=?4,updated_at=?4 WHERE id=?1",
                params![step_id, step_state, resolution_text, now],
            )?;
            tx.execute(
                "UPDATE runs SET current_step_id=NULL,
                        checkpoint_step_id=CASE WHEN ?2='completed' THEN ?3 ELSE checkpoint_step_id END,
                        updated_at=?4 WHERE id=?1 AND current_step_id=?3",
                params![run_id, step_state, step_id, now],
            )?;
            // 对账完成后 Run 回到 failed（不是 waiting_user），让人工 resume
            // 成为唯一继续入口；can_resume_run / task.inbox 同读这组事实。
            let still_waiting: bool = tx.query_row(
                "SELECT EXISTS(SELECT 1 FROM run_steps WHERE run_id=?1 AND status='uncertain')
                    OR EXISTS(SELECT 1 FROM approvals WHERE task_id=?2 AND status='pending')",
                params![run_id, task_id], |r| Ok(r.get::<_, i64>(0)? != 0),
            )?;
            if !still_waiting {
                let status: String = tx.query_row(
                    "SELECT status FROM runs WHERE id=?1", params![run_id],
                    |r| r.get(0),
                )?;
                if RunState::parse(&status)?.can_transition_to(RunState::Failed) {
                    tx.execute(
                        "UPDATE runs SET status='failed',updated_at=?2 WHERE id=?1",
                        params![run_id, now],
                    )?;
                }
            }
            insert_event_on_tx(&tx, &task_id, &EventKind::RunStepResolved {
                run_id: run::short_id(&run_id), task_id: run::short_id(&task_id),
                step_id: run::short_id(step_id), resolution: resolution_text.into(),
            })?;
            tx.commit()?;
            Ok(())
        })
    }

    /// On process recovery, dispatched writes become uncertain; only reads and explicit server-idempotent writes are retryable.
    pub fn reconcile_interrupted_runs(&self) -> Result<usize> {
        self.with_mut(|conn| {
            let tx = conn.transaction()?;
            let now = crate::util::now_ms();
            let mut stmt = tx.prepare("SELECT id,run_id,action_type,idempotency_key FROM run_steps WHERE status='dispatched'")?;
            let rows = stmt.query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?,
                    r.get::<_, String>(2)?, r.get::<_, String>(3)?)))?
                .collect::<std::result::Result<Vec<_>, _>>()?;
            drop(stmt);
            for (step_id, run_id, action_type, key) in &rows {
                let cached: bool = tx.query_row(
                    "SELECT EXISTS(SELECT 1 FROM idempotency WHERE key=?1)", params![key],
                    |r| Ok(r.get::<_, i64>(0)? != 0),
                )?;
                if cached {
                    tx.execute("UPDATE run_steps SET status='completed',updated_at=?2 WHERE id=?1", params![step_id, now])?;
                    tx.execute("UPDATE runs SET checkpoint_step_id=?2,current_step_id=NULL,updated_at=?3 WHERE id=?1 AND current_step_id=?2",
                        params![run_id, step_id, now])?;
                    continue;
                }
                let kind = ActionType::parse(action_type)?;
                let state = if kind.may_auto_retry() { "prepared" } else { "uncertain" };
                tx.execute("UPDATE run_steps SET status=?2,updated_at=?3 WHERE id=?1", params![step_id, state, now])?;
            }
            tx.execute(
                "UPDATE runs SET status=CASE WHEN EXISTS(
                    SELECT 1 FROM run_steps s WHERE s.run_id=runs.id AND s.status='uncertain'
                 ) OR EXISTS(
                    SELECT 1 FROM approvals a WHERE a.task_id=runs.task_id AND a.status='pending'
                 ) THEN 'waiting_user' ELSE 'failed' END,updated_at=?1
                 WHERE status='running'",
                params![now],
            )?;
            tx.commit()?;
            Ok(rows.len())
        })
    }

    /// Narrow, safe todo projection for the UI; never returns task text, parameters, errors, or results.
    pub fn run_inbox(&self, limit: usize) -> Result<Vec<RunInboxRecord>> {
        self.with_read(|conn| {
            let sql = format!(
                    "SELECT r.id,r.task_id,r.current_step_id,COALESCE(s.action,
                        (SELECT p.tool FROM pending_exec p WHERE p.task_id=r.task_id ORDER BY p.created_at DESC LIMIT 1),''),
                        EXISTS(SELECT 1 FROM run_steps u WHERE u.run_id=r.id AND u.status='uncertain'),
                        EXISTS(SELECT 1 FROM approvals a WHERE a.task_id=r.task_id AND a.status='pending'),
                        EXISTS(SELECT 1 FROM pending_exec p2 WHERE p2.task_id=r.task_id),
                        ({RUN_RESUME_SAFE_SQL}),
                        r.status,t.state,COALESCE(s.status,''),COALESCE(s.action_type,''),
                        (SELECT COUNT(*) FROM runs r2 WHERE substr(r2.id,1,8)=substr(r.id,1,8)),
                        (SELECT COUNT(*) FROM tasks t2 WHERE substr(t2.id,1,8)=substr(r.task_id,1,8))
                     FROM runs r JOIN tasks t ON t.id=r.task_id LEFT JOIN run_steps s ON s.id=r.current_step_id
                     WHERE r.status='waiting_user' OR (r.status='failed' AND t.state='interrupted')
                     ORDER BY r.updated_at DESC LIMIT ?1"
            );
            let mut stmt = conn.prepare(&sql)?;
            let rows = stmt.query_map(params![limit.min(200)], |r| Ok((
                r.get::<_, String>(0)?, r.get::<_, String>(1)?, r.get::<_, Option<String>>(2)?,
                r.get::<_, String>(3)?, r.get::<_, i64>(4)? != 0, r.get::<_, i64>(5)? != 0,
                r.get::<_, i64>(6)? != 0, r.get::<_, i64>(7)? != 0,
                r.get::<_, String>(8)?, r.get::<_, String>(9)?,
                r.get::<_, String>(10)?, r.get::<_, String>(11)?,
                r.get::<_, i64>(12)? == 1, r.get::<_, i64>(13)? == 1,
            )))?.collect::<std::result::Result<Vec<_>, _>>()?;
            Ok(rows.into_iter().map(|(run_id, task_id, step_id, action, uncertain, approval_pending,
                execution_pending, safe_step, run_state, task_state, step_status, step_action_type,
                run_id_unique, task_id_unique)| {
                let can_resume = run_state == "failed" && task_state == "interrupted"
                    && safe_step && run_id_unique && task_id_unique;
                let required_action = if can_resume {
                    "resume"
                } else if uncertain || (step_status == "dispatched"
                    && !matches!(step_action_type.as_str(), "read_only" | "idempotent_write")) {
                    "reconcile"
                } else if approval_pending || execution_pending {
                    // 已批准但副作用尚未派发：再次批准/执行是明确的人工动作，不会自动重放。
                    "approval"
                } else {
                    "review"
                };
                RunInboxRecord {
                    run_id: run::short_id(&run_id), task_id: run::short_id(&task_id),
                    step_id: step_id.as_deref().map(run::short_id),
                    title: run::safe_action_title(&action).into(),
                    status: if can_resume { "interrupted" } else { "waiting_user" }.into(),
                    can_resume,
                    required_action: required_action.into(),
                    resolution_options: if required_action == "reconcile" {
                        vec!["confirmed_applied".into(), "confirmed_not_applied".into()]
                    } else { Vec::new() },
                }
            }).collect())
        })
    }

    /// 递增任务步号并返回新值（幂等键的步维度，G-5）。
    pub fn bump_step_seq(&self, task_id: &str) -> Result<u64> {
        self.with_mut(|conn| {
            let tx = conn.transaction()?;
            let cur: i64 = tx.query_row(
                "SELECT step_seq FROM tasks WHERE id = ?1",
                params![task_id],
                |r| r.get(0),
            )?;
            let next = cur + 1;
            tx.execute(
                "UPDATE tasks SET step_seq = ?1, updated_at = ?2 WHERE id = ?3",
                params![next, chrono::Utc::now().timestamp_millis(), task_id],
            )?;
            tx.commit()?;
            Ok(next as u64)
        })
    }

    // ---------- pending exec ----------

    /// 记录「审批通过后要执行的请求」，使跨进程恢复也能真正执行。
    pub fn save_pending_exec(
        &self,
        approval_id: &str,
        task_id: &str,
        tool: &str,
        resource: &str,
        params: &serde_json::Value,
    ) -> Result<()> {
        let params = serde_json::to_string(params)?;
        self.with(|conn| {
            conn.execute(
                "INSERT OR REPLACE INTO pending_exec (approval_id,task_id,tool,resource,params,created_at)
                 VALUES (?1,?2,?3,?4,?5,?6)",
                params![
                    approval_id,
                    task_id,
                    tool,
                    resource,
                    params,
                    chrono::Utc::now().timestamp_millis()
                ],
            )?;
            Ok(())
        })
    }

    pub fn take_pending_exec(
        &self,
        approval_id: &str,
    ) -> Result<Option<(String, String, String, serde_json::Value)>> {
        self.with(|conn| {
            let row = conn
                .query_row(
                    "SELECT task_id,tool,resource,params FROM pending_exec WHERE approval_id = ?1",
                    params![approval_id],
                    |r| {
                        Ok((
                            r.get::<_, String>(0)?,
                            r.get::<_, String>(1)?,
                            r.get::<_, String>(2)?,
                            r.get::<_, String>(3)?,
                        ))
                    },
                )
                .optional()?;
            match row {
                None => Ok(None),
                Some((task, tool, resource, params)) => {
                    let v: serde_json::Value = serde_json::from_str(&params)?;
                    Ok(Some((task, tool, resource, v)))
                }
            }
        })
    }

    /// 只读查看待执行请求，并带上它对应的 durable 步骤状态。
    ///
    /// 执行前**不删行**：步骤状态才是「副作用是否已派发」的权威证据。
    /// 崩溃后没有步骤 = 尚未派发，可以继续；已有 `dispatched` / `uncertain`
    /// 步骤 = 结果未知，绝不重放。
    pub fn pending_exec_for_approval(&self, approval_id: &str) -> Result<Option<PendingExec>> {
        let row: Option<(String, String, String, String)> = self.with(|conn| {
            Ok(conn
                .query_row(
                    "SELECT task_id,tool,resource,params FROM pending_exec WHERE approval_id = ?1",
                    params![approval_id],
                    |r| {
                        Ok((
                            r.get::<_, String>(0)?,
                            r.get::<_, String>(1)?,
                            r.get::<_, String>(2)?,
                            r.get::<_, String>(3)?,
                        ))
                    },
                )
                .optional()?)
        })?;
        let Some((task_id, tool, resource, params)) = row else {
            return Ok(None);
        };
        let params: serde_json::Value = serde_json::from_str(&params)?;
        let step_state = if let Some(run) = self.latest_run(&task_id)? {
            let step_id = run::idempotency_key(&run.id, approval_id);
            self.with(|conn| {
                Ok(conn
                    .query_row(
                        "SELECT status FROM run_steps WHERE id=?1",
                        params![step_id],
                        |r| r.get::<_, String>(0),
                    )
                    .optional()?)
            })?
            .map(|s| StepState::parse(&s))
            .transpose()?
        } else {
            None
        };
        Ok(Some(PendingExec {
            task_id,
            tool,
            resource,
            params,
            step_state,
        }))
    }

    pub fn get_run_step(&self, step_id: &str) -> Result<Option<RunStep>> {
        self.with(|conn| {
            Ok(conn
                .query_row(
                    "SELECT id,run_id,action,action_type,status,attempts,idempotency_key,params_hash,
                        undo_available,undo_expires_at,created_at,updated_at
                 FROM run_steps WHERE id=?1",
                    params![step_id],
                    run_step_from_row,
                )
                .optional()?)
        })
    }

    /// 结果不明的步骤清单（人工对账入口用；只回内部完整 ID）。
    pub fn list_uncertain_steps(&self) -> Result<Vec<RunStep>> {
        self.with(|conn| {
            let mut stmt = conn.prepare(
                "SELECT id,run_id,action,action_type,status,attempts,idempotency_key,params_hash,
                        undo_available,undo_expires_at,created_at,updated_at
                 FROM run_steps WHERE status='uncertain' ORDER BY updated_at DESC",
            )?;
            let rows = stmt
                .query_map([], run_step_from_row)?
                .collect::<std::result::Result<Vec<_>, _>>()?;
            Ok(rows)
        })
    }

    // ---------- idempotency ----------

    /// 若幂等键已存在则返回上次结果（避免重复副作用）。
    pub fn idempotent_lookup(&self, key: &str) -> Result<Option<String>> {
        self.with(|conn| {
            Ok(conn
                .query_row(
                    "SELECT result FROM idempotency WHERE key = ?1",
                    params![key],
                    |r| r.get::<_, String>(0),
                )
                .optional()?)
        })
    }

    pub fn idempotent_record(&self, key: &str, tool: &str, result: &str) -> Result<()> {
        self.with(|conn| {
            conn.execute(
                "INSERT OR REPLACE INTO idempotency (key,tool,result,created_at) VALUES (?1,?2,?3,?4)",
                params![key, tool, result, chrono::Utc::now().timestamp_millis()],
            )?;
            Ok(())
        })
    }

    /// 删除一条幂等记录（幂等：不存在也不报错）。
    ///
    /// 用于清掉「结果未知」标记（`tools::unknown_key`）：同一任务里同一工具
    /// 同一参数再次拿到**已知**结果后，标记即失去意义。
    pub fn idempotent_delete(&self, key: &str) -> Result<()> {
        self.with(|conn| {
            conn.execute("DELETE FROM idempotency WHERE key = ?1", params![key])?;
            Ok(())
        })
    }

    // ---------- 保留清理（retention）----------

    /// 清理 `created_at` 早于 cutoff 的事件，返回删除条数。
    pub fn prune_events_before(&self, cutoff_ms: i64) -> Result<usize> {
        self.with(|conn| {
            Ok(conn.execute(
                "DELETE FROM task_events WHERE created_at < ?1",
                params![cutoff_ms],
            )?)
        })
    }

    /// 清理 `created_at` 早于 cutoff 的幂等记录（存工具输出全文），返回条数。
    pub fn prune_idempotency_before(&self, cutoff_ms: i64) -> Result<usize> {
        self.with(|conn| {
            Ok(conn.execute(
                "DELETE FROM idempotency WHERE created_at < ?1",
                params![cutoff_ms],
            )?)
        })
    }

    // ---------- devices（P0.12 最小控制面）----------

    /// 注册一台设备。`secret_hash` 是 device_secret 的 SHA-256（明文不落库）。
    pub fn insert_device(
        &self,
        id: &str,
        name: &str,
        secret_hash: &str,
        created_at: i64,
    ) -> Result<()> {
        self.with(|conn| {
            conn.execute(
                "INSERT INTO devices (id,name,secret_hash,created_at,last_seen) VALUES (?1,?2,?3,?4,?4)",
                params![id, name, secret_hash, created_at],
            )?;
            Ok(())
        })
    }

    pub fn get_device(&self, id: &str) -> Result<Option<crate::device::DeviceRecord>> {
        self.with(|conn| {
            conn.query_row(
                "SELECT id,name,secret_hash,created_at,revoked_at,last_seen,device_pubkey
                 FROM devices WHERE id = ?1",
                params![id],
                |r| {
                    Ok(crate::device::DeviceRecord {
                        id: r.get(0)?,
                        name: r.get(1)?,
                        secret_hash: r.get(2)?,
                        created_at: r.get(3)?,
                        revoked_at: r.get(4)?,
                        last_seen: r.get(5)?,
                        device_pubkey: r.get(6)?,
                    })
                },
            )
            .optional()
            .map_err(Into::into)
        })
    }
    pub fn list_devices(&self) -> Result<Vec<crate::device::DeviceRecord>> {
        self.with(|conn| {
            let mut stmt = conn.prepare(
                "SELECT id,name,secret_hash,created_at,revoked_at,last_seen,device_pubkey
                 FROM devices ORDER BY created_at",
            )?;
            let rows = stmt
                .query_map([], |r| {
                    Ok(crate::device::DeviceRecord {
                        id: r.get(0)?,
                        name: r.get(1)?,
                        secret_hash: r.get(2)?,
                        created_at: r.get(3)?,
                        revoked_at: r.get(4)?,
                        last_seen: r.get(5)?,
                        device_pubkey: r.get(6)?,
                    })
                })?
                .collect::<std::result::Result<Vec<_>, _>>()?;
            Ok(rows)
        })
    }

    // ---------- Federation 授权（P2.4 / P2.5）----------

    /// 新建一次性短时许可（预览卡 + 用户确认后的产物）。
    pub fn insert_federation_permit(
        &self,
        id: &str,
        peer: &str,
        fields_json: &str,
        now_ms: i64,
        expires_at: i64,
    ) -> Result<()> {
        self.with(|conn| {
            conn.execute(
                "INSERT INTO federation_permits (id, peer, fields, created_at, expires_at, consumed_at)
                 VALUES (?1, ?2, ?3, ?4, ?5, NULL)",
                params![id, peer, fields_json, now_ms, expires_at],
            )?;
            Ok(())
        })
    }

    /// **原子消费**一条许可：只对「未用、未过期、字段被覆盖」的许可成功。
    /// 返回 true = 本次发送被这条许可授权（此后该许可不可复用）。
    pub fn consume_federation_permit(
        &self,
        id: &str,
        peer: &str,
        field: &str,
        now_ms: i64,
    ) -> Result<bool> {
        self.with(|conn| {
            let changed = conn.execute(
                "UPDATE federation_permits SET consumed_at = ?1
                 WHERE id = ?2 AND peer = ?3 AND consumed_at IS NULL AND expires_at > ?1
                   AND EXISTS (SELECT 1 FROM json_each(federation_permits.fields)
                               WHERE json_each.value = ?4)",
                params![now_ms, id, peer, field],
            )?;
            Ok(changed > 0)
        })
    }

    /// 可用的（未用过、未过期）许可，供 UI 展示「一次性许可」清单。
    pub fn list_federation_permits(&self, now_ms: i64) -> Result<Vec<(String, String, i64)>> {
        self.with(|conn| {
            let mut stmt = conn.prepare(
                "SELECT id, peer, expires_at FROM federation_permits
                 WHERE consumed_at IS NULL AND expires_at > ?1 ORDER BY created_at DESC",
            )?;
            let rows = stmt
                .query_map([now_ms], |r| {
                    Ok((
                        r.get::<_, String>(0)?,
                        r.get::<_, String>(1)?,
                        r.get::<_, i64>(2)?,
                    ))
                })?
                .collect::<std::result::Result<Vec<_>, _>>()?;
            Ok(rows)
        })
    }

    /// 新建持续规则（`scope` = 允许字段；`expires_at` 必填 —— 有期限）。
    #[allow(clippy::too_many_arguments)]
    pub fn insert_federation_rule(
        &self,
        id: &str,
        peer: &str,
        fields_json: &str,
        mode: &str,
        now_ms: i64,
        expires_at: i64,
    ) -> Result<()> {
        self.with(|conn| {
            conn.execute(
                "INSERT INTO federation_rules (id, peer, fields, mode, created_at, expires_at, revoked_at)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, NULL)",
                params![id, peer, fields_json, mode, now_ms, expires_at],
            )?;
            Ok(())
        })
    }

    /// 撤销规则（即时生效）。
    pub fn revoke_federation_rule(&self, id: &str, now_ms: i64) -> Result<bool> {
        self.with(|conn| {
            Ok(conn.execute(
                "UPDATE federation_rules SET revoked_at = ?1 WHERE id = ?2 AND revoked_at IS NULL",
                params![now_ms, id],
            )? > 0)
        })
    }

    /// 某对端当前**有效**的规则（未撤销、未过期），以及其 scope 字段集合。
    pub fn active_federation_rules(
        &self,
        peer: &str,
        now_ms: i64,
    ) -> Result<Vec<(String, Vec<String>)>> {
        self.with(|conn| {
            let mut stmt = conn.prepare(
                "SELECT id, fields FROM federation_rules
                 WHERE peer = ?1 AND revoked_at IS NULL AND expires_at > ?2",
            )?;
            let rows = stmt
                .query_map(params![peer, now_ms], |r| {
                    let raw: String = r.get(1)?;
                    let fields: Vec<String> = serde_json::from_str(&raw)
                        .map_err(|e| rusqlite::Error::ToSqlConversionFailure(Box::new(e)))?;
                    Ok((r.get::<_, String>(0)?, fields))
                })?
                .collect::<std::result::Result<Vec<_>, _>>()?;
            Ok(rows)
        })
    }

    pub fn list_federation_rules(&self) -> Result<Vec<FederationRule>> {
        self.with(|conn| {
            let mut stmt = conn.prepare(
                "SELECT id, peer, fields, mode, expires_at, revoked_at FROM federation_rules
                 ORDER BY created_at DESC",
            )?;
            let rows = stmt
                .query_map([], |r| {
                    let raw: String = r.get(2)?;
                    let fields: Vec<String> = serde_json::from_str(&raw)
                        .map_err(|e| rusqlite::Error::ToSqlConversionFailure(Box::new(e)))?;
                    Ok(FederationRule {
                        id: r.get(0)?,
                        peer: r.get(1)?,
                        fields,
                        mode: r.get(3)?,
                        expires_at: r.get(4)?,
                        revoked_at: r.get(5)?,
                    })
                })?
                .collect::<std::result::Result<Vec<_>, _>>()?;
            Ok(rows)
        })
    }

    // ---------- 健康样本（P1.12「心情 ← HRV」+ 余项「心率 / 睡眠」）----------

    /// 批量登记健康样本（同 metric + recorded_at 幂等覆盖，iOS 壳重复推送无害）。
    /// 指标取值与数值范围由调用方（端点 / 导入工具）校验，这里只管落库。
    /// 返回本次新写入（含更新）的条数。
    pub fn upsert_health_samples(
        &self,
        metric: &str,
        samples: &[(i64, f64)],
        now_ms: i64,
    ) -> Result<usize> {
        let mut n = 0;
        self.with_mut(|conn| {
            let tx = conn.transaction()?;
            {
                let mut stmt = tx.prepare(
                    "INSERT INTO health_samples (recorded_at, metric, value, synced_at)
                     VALUES (?1, ?2, ?3, ?4)
                     ON CONFLICT(metric, recorded_at) DO UPDATE SET value = ?3, synced_at = ?4",
                )?;
                for (ts, v) in samples {
                    n += stmt.execute(params![ts, metric, v, now_ms])?;
                }
            }
            tx.commit()?;
            Ok(())
        })?;
        Ok(n)
    }

    /// 某指标在某时间点之后的样本，按时间升序。
    pub fn list_health_samples_since(
        &self,
        metric: &str,
        since_ms: i64,
    ) -> Result<Vec<(i64, f64)>> {
        self.with(|conn| {
            let mut stmt = conn.prepare(
                "SELECT recorded_at, value FROM health_samples
                 WHERE metric = ?1 AND recorded_at >= ?2 ORDER BY recorded_at",
            )?;
            let rows = stmt
                .query_map(params![metric, since_ms], |r| Ok((r.get(0)?, r.get(1)?)))?
                .collect::<std::result::Result<Vec<_>, _>>()?;
            Ok(rows)
        })
    }

    // ---------- 消费记录（P1.12「消费」）----------

    /// 记一笔支出（正数金额；返回行 id）。
    pub fn insert_spend_record(
        &self,
        amount: f64,
        category: Option<&str>,
        note: Option<&str>,
        spent_at: i64,
        created_at: i64,
    ) -> Result<i64> {
        self.with(|conn| {
            conn.execute(
                "INSERT INTO spend_records (amount, category, note, spent_at, created_at)
                 VALUES (?1, ?2, ?3, ?4, ?5)",
                params![amount, category, note, spent_at, created_at],
            )?;
            Ok(conn.last_insert_rowid())
        })
    }

    /// 某时间点之后的支出，按时间升序。
    #[allow(clippy::type_complexity)]
    pub fn list_spend_records_since(
        &self,
        since_ms: i64,
    ) -> Result<Vec<(i64, f64, Option<String>, Option<String>)>> {
        self.with(|conn| {
            let mut stmt = conn.prepare(
                "SELECT spent_at, amount, category, note FROM spend_records
                 WHERE spent_at >= ?1 ORDER BY spent_at",
            )?;
            let rows = stmt
                .query_map(params![since_ms], |r| {
                    Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?))
                })?
                .collect::<std::result::Result<Vec<_>, _>>()?;
            Ok(rows)
        })
    }

    // ---------- Federation（P2.1 / P2.2）----------

    /// 记录/更新对端公钥（同一 device_id 再次写入 = 轮换，撤销状态清除）。
    pub fn upsert_federation_peer(
        &self,
        device_id: &str,
        public_key_b64: &str,
        enc_key_b64: Option<&str>,
        now_ms: i64,
    ) -> Result<()> {
        self.with(|conn| {
            conn.execute(
                "INSERT INTO federation_peers (device_id, public_key_b64, enc_key_b64, added_at, revoked_at)
                 VALUES (?1, ?2, ?3, ?4, NULL)
                 ON CONFLICT(device_id) DO UPDATE SET
                     public_key_b64 = ?2,
                     enc_key_b64 = COALESCE(?3, federation_peers.enc_key_b64),
                     revoked_at = NULL",
                params![device_id, public_key_b64, enc_key_b64, now_ms],
            )?;
            Ok(())
        })
    }

    /// 对端的 X25519 公钥（未登记返回 None → 出站只能明文或拒绝）。
    pub fn federation_peer_enc_key(&self, device_id: &str) -> Result<Option<String>> {
        self.with(|conn| {
            Ok(conn
                .query_row(
                    "SELECT enc_key_b64 FROM federation_peers
                     WHERE device_id = ?1 AND revoked_at IS NULL",
                    params![device_id],
                    |r| r.get::<_, Option<String>>(0),
                )
                .optional()?
                .flatten())
        })
    }

    /// 读取**未撤销**的对端公钥（撤销后返回 None —— P2.1 退出标准）。
    pub fn federation_peer_key(&self, device_id: &str) -> Result<Option<String>> {
        self.with(|conn| {
            Ok(conn
                .query_row(
                    "SELECT public_key_b64 FROM federation_peers
                     WHERE device_id = ?1 AND revoked_at IS NULL",
                    params![device_id],
                    |r| r.get::<_, String>(0),
                )
                .optional()?)
        })
    }

    /// 撤销对端（旧密钥立即不可用于验签）。
    pub fn revoke_federation_peer(&self, device_id: &str, now_ms: i64) -> Result<bool> {
        self.with(|conn| {
            Ok(conn.execute(
                "UPDATE federation_peers SET revoked_at = ?1
                     WHERE device_id = ?2 AND revoked_at IS NULL",
                params![now_ms, device_id],
            )? > 0)
        })
    }

    /// 对端列表（device_id, 公钥, 撤销时间, 加密公钥）。
    pub fn list_federation_peers(&self) -> Result<Vec<FederationPeer>> {
        self.with(|conn| {
            let mut stmt = conn.prepare(
                "SELECT device_id, public_key_b64, revoked_at, enc_key_b64
                 FROM federation_peers ORDER BY added_at",
            )?;
            let rows = stmt
                .query_map([], |r| {
                    Ok(FederationPeer {
                        device_id: r.get(0)?,
                        public_key_b64: r.get(1)?,
                        revoked_at: r.get(2)?,
                        enc_key_b64: r.get(3)?,
                    })
                })?
                .collect::<std::result::Result<Vec<_>, _>>()?;
            Ok(rows)
        })
    }

    /// 入待发队列（未送达的信封）。
    pub fn queue_federation_envelope(
        &self,
        message_id: &str,
        peer: &str,
        envelope_json: &str,
        now_ms: i64,
    ) -> Result<()> {
        self.with(|conn| {
            conn.execute(
                "INSERT OR REPLACE INTO federation_outbox (message_id, peer, envelope, queued_at, sent_at)
                 VALUES (?1, ?2, ?3, ?4, NULL)",
                params![message_id, peer, envelope_json, now_ms],
            )?;
            Ok(())
        })
    }

    /// 取出待发队列（按入队顺序）。
    pub fn pending_federation_envelopes(&self) -> Result<Vec<(String, String, String)>> {
        self.with(|conn| {
            let mut stmt = conn.prepare(
                "SELECT message_id, peer, envelope FROM federation_outbox
                 WHERE sent_at IS NULL ORDER BY queued_at",
            )?;
            let rows = stmt
                .query_map([], |r| {
                    Ok((
                        r.get::<_, String>(0)?,
                        r.get::<_, String>(1)?,
                        r.get::<_, String>(2)?,
                    ))
                })?
                .collect::<std::result::Result<Vec<_>, _>>()?;
            Ok(rows)
        })
    }

    /// 标记已送达。
    pub fn mark_federation_sent(&self, message_id: &str, now_ms: i64) -> Result<()> {
        self.with(|conn| {
            conn.execute(
                "UPDATE federation_outbox SET sent_at = ?1 WHERE message_id = ?2",
                params![now_ms, message_id],
            )?;
            Ok(())
        })
    }

    /// 读一条许可的 scope（字段名数组）。
    pub fn federation_permit_scope(&self, id: &str) -> Result<Option<Vec<String>>> {
        self.with(|conn| {
            Ok(conn
                .query_row(
                    "SELECT fields FROM federation_permits WHERE id = ?1",
                    params![id],
                    |r| {
                        let raw: String = r.get(0)?;
                        serde_json::from_str(&raw)
                            .map_err(|e| rusqlite::Error::ToSqlConversionFailure(Box::new(e)))
                    },
                )
                .optional()?)
        })
    }

    /// 记录一条投递回执（同一 message_id 只记一次）。
    pub fn insert_federation_receipt(
        &self,
        message_id: &str,
        peer: &str,
        received_at: i64,
        now_ms: i64,
    ) -> Result<bool> {
        self.with(|conn| {
            Ok(conn.execute(
                "INSERT OR IGNORE INTO federation_receipts (message_id, peer, received_at, recorded_at)
                 VALUES (?1, ?2, ?3, ?4)",
                params![message_id, peer, received_at, now_ms],
            )? > 0)
        })
    }

    /// 某条消息的回执（None = 尚未确认投递）。
    pub fn federation_receipt(&self, message_id: &str) -> Result<Option<(String, i64)>> {
        self.with(|conn| {
            Ok(conn
                .query_row(
                    "SELECT peer, received_at FROM federation_receipts WHERE message_id = ?1",
                    params![message_id],
                    |r| Ok((r.get::<_, String>(0)?, r.get::<_, i64>(1)?)),
                )
                .optional()?)
        })
    }

    /// 登记已见 `message_id`。**已存在返回 false**（= 重放，调用方必须拒绝）。
    pub fn mark_federation_seen(&self, message_id: &str, now_ms: i64) -> Result<bool> {
        self.with(|conn| {
            Ok(conn.execute(
                "INSERT OR IGNORE INTO federation_seen (message_id, seen_at) VALUES (?1, ?2)",
                params![message_id, now_ms],
            )? > 0)
        })
    }

    /// 落收件箱（字段原样 JSON；读取方按不可信输入处理）。
    pub fn insert_federation_inbox(
        &self,
        message_id: &str,
        sender: &str,
        received_at: i64,
        expires_at: i64,
        fields_json: &str,
    ) -> Result<()> {
        self.with(|conn| {
            conn.execute(
                "INSERT OR IGNORE INTO federation_inbox
                 (message_id, sender, received_at, expires_at, fields)
                 VALUES (?1, ?2, ?3, ?4, ?5)",
                params![message_id, sender, received_at, expires_at, fields_json],
            )?;
            Ok(())
        })
    }

    /// 标记收件箱条目已处置（UI 归档）。不删除数据。
    pub fn mark_federation_read(&self, message_id: &str) -> Result<bool> {
        self.with(|conn| {
            Ok(conn.execute(
                "UPDATE federation_inbox SET read_at = ?1
                     WHERE message_id = ?2 AND read_at IS NULL",
                params![chrono::Utc::now().timestamp_millis(), message_id],
            )? > 0)
        })
    }

    /// 收件箱（新→旧；未处置的在前）；`limit` 上限。
    pub fn list_federation_inbox(
        &self,
        limit: usize,
    ) -> Result<Vec<crate::federation::ReceivedEnvelope>> {
        self.with(|conn| {
            let mut stmt = conn.prepare(
                "SELECT message_id, sender, received_at, expires_at, fields
                 FROM federation_inbox ORDER BY read_at IS NOT NULL, received_at DESC LIMIT ?1",
            )?;
            let rows = stmt
                .query_map([limit as i64], |r| {
                    let raw: String = r.get(4)?;
                    let fields = serde_json::from_str(&raw)
                        .map_err(|e| rusqlite::Error::ToSqlConversionFailure(Box::new(e)))?;
                    Ok(crate::federation::ReceivedEnvelope {
                        message_id: r.get(0)?,
                        sender: r.get(1)?,
                        received_at: r.get(2)?,
                        expires_at: r.get(3)?,
                        fields,
                    })
                })?
                .collect::<std::result::Result<Vec<_>, _>>()?;
            Ok(rows)
        })
    }

    // ---------- 模型用量（P1.7 成本基线）----------

    /// 记一条用量（每次模型调用一条）。只记数字与模型标识。
    #[allow(clippy::too_many_arguments)]
    pub fn record_usage(
        &self,
        task_id: &str,
        provider: &str,
        model: &str,
        input: i64,
        output: i64,
        cache_read: i64,
        cache_write: i64,
        total: i64,
        cost_usd: f64,
        context_window: i64,
        now_ms: i64,
    ) -> Result<()> {
        self.with(|conn| {
            conn.execute(
                "INSERT INTO usage_records
                 (id,task_id,created_at,provider,model,input_tokens,output_tokens,
                  cache_read,cache_write,total_tokens,cost_usd,context_window)
                 VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12)",
                params![
                    uuid::Uuid::now_v7().to_string(),
                    task_id,
                    now_ms,
                    provider,
                    model,
                    input,
                    output,
                    cache_read,
                    cache_write,
                    total,
                    cost_usd,
                    if context_window > 0 {
                        Some(context_window)
                    } else {
                        None
                    }
                ],
            )?;
            Ok(())
        })
    }

    /// `since_ms` 之后累计消耗的 token 总量（隐藏周 token pool 配额判定用）。
    pub fn sum_usage_tokens_since(&self, since_ms: i64) -> Result<u64> {
        self.with_read(|conn| {
            let total: i64 = conn.query_row(
                "SELECT COALESCE(SUM(total_tokens), 0) FROM usage_records WHERE created_at >= ?1",
                [since_ms],
                |r| r.get(0),
            )?;
            Ok(total.max(0) as u64)
        })
    }

    /// 用量汇总（按 provider+model 分组），`since_ms` 之后。成本表可复算的
    /// 原料：条数 / tokens / 供应商自报成本。
    pub fn usage_summary(&self, since_ms: i64) -> Result<Vec<UsageSummary>> {
        self.with_read(|conn| {
            let mut stmt = conn.prepare_cached(
                "SELECT provider, model, COUNT(*), SUM(input_tokens), SUM(output_tokens),
                        SUM(cache_read), SUM(cache_write), SUM(total_tokens), SUM(cost_usd)
                 FROM usage_records WHERE created_at >= ?1
                 GROUP BY provider, model ORDER BY SUM(cost_usd) DESC",
            )?;
            let rows = stmt
                .query_map([since_ms], |r| {
                    Ok(UsageSummary {
                        provider: r.get(0)?,
                        model: r.get(1)?,
                        calls: r.get::<_, i64>(2)? as u64,
                        input: r.get(3)?,
                        output: r.get(4)?,
                        cache_read: r.get(5)?,
                        cache_write: r.get(6)?,
                        total: r.get(7)?,
                        cost_usd: r.get(8)?,
                    })
                })?
                .collect::<std::result::Result<Vec<_>, _>>()?;
            Ok(rows)
        })
    }

    /// 用量按本地自然日聚合，`since_ms` 之后，日期升序。`title_prefix` 给定时
    /// 只算标题以它开头的任务（助理归属 = `bot:<id>:` 前缀）；`chat_task`（如
    /// `chat:<bot>`）是该助理前台聊天回合的伪 task id，一并计入——正常对话
    /// 没有后台任务行，不带上它，助理的用量与上下文会只剩后台任务。优先命中
    /// v40 回填的 `t.bot_id` 列，并对非 `bot:<id>:` 前缀回退 `substr`。
    pub fn usage_daily(
        &self,
        since_ms: i64,
        title_prefix: Option<&str>,
        chat_task: Option<&str>,
    ) -> Result<Vec<UsageDaily>> {
        let bot_id = title_prefix.and_then(bot_id_from_task_title);
        self.with_read(|conn| {
            let mut stmt = conn.prepare_cached(
                "SELECT date(u.created_at / 1000, 'unixepoch', 'localtime') AS day,
                        COUNT(*), SUM(u.total_tokens), SUM(u.cost_usd)
                 FROM usage_records u
                 LEFT JOIN tasks t ON t.id = u.task_id
                 WHERE u.created_at >= ?1
                   AND (?2 IS NULL
                        OR (?4 IS NOT NULL AND t.bot_id = ?4)
                        OR (?4 IS NULL AND substr(t.title, 1, length(?2)) = ?2)
                        OR (?3 IS NOT NULL AND u.task_id = ?3))
                 GROUP BY day ORDER BY day ASC",
            )?;
            let rows = stmt
                .query_map(params![since_ms, title_prefix, chat_task, bot_id], |r| {
                    Ok(UsageDaily {
                        date: r.get(0)?,
                        calls: r.get::<_, i64>(1)? as u64,
                        tokens: r.get(2)?,
                        cost_usd: r.get(3)?,
                    })
                })?
                .collect::<std::result::Result<Vec<_>, _>>()?;
            Ok(rows)
        })
    }

    /// 某助理（或全部任务）最近 N 次调用的上下文 token（新 → 旧）。
    /// 上下文 = `input + cache_read + cache_write`（prompt 侧总量，即该次调用
    /// 时对话已占用的上下文）；只认数字，不落正文（NFR-PRIV-1）。
    pub fn usage_context_recent(
        &self,
        limit: u32,
        title_prefix: Option<&str>,
        chat_task: Option<&str>,
    ) -> Result<Vec<UsageContextRow>> {
        let bot_id = title_prefix.and_then(bot_id_from_task_title);
        self.with_read(|conn| {
            let mut stmt = conn.prepare_cached(
                "SELECT u.input_tokens + u.cache_read + u.cache_write, u.model, u.created_at,
                        u.context_window
                 FROM usage_records u
                 LEFT JOIN tasks t ON t.id = u.task_id
                 WHERE (?2 IS NULL
                        OR (?4 IS NOT NULL AND t.bot_id = ?4)
                        OR (?4 IS NULL AND substr(t.title, 1, length(?2)) = ?2)
                        OR (?3 IS NOT NULL AND u.task_id = ?3))
                 ORDER BY u.created_at DESC LIMIT ?1",
            )?;
            let rows = stmt
                .query_map(params![limit, title_prefix, chat_task, bot_id], |r| {
                    Ok(UsageContextRow {
                        context_tokens: r.get(0)?,
                        model: r.get(1)?,
                        created_at: r.get(2)?,
                        context_window: r.get(3)?,
                    })
                })?
                .collect::<std::result::Result<Vec<_>, _>>()?;
            Ok(rows)
        })
    }

    // ---------- 长期记忆（v21；v31 起按服务端登记的助理隔离）----------

    /// 登记本机 UI 已选中的助理。只接受可安全放入任务标题与查询参数的 ID。
    pub fn agent_register(&self, agent_id: &str, name: &str) -> Result<()> {
        if agent_id == LEGACY_SHARED_AGENT_ID
            || agent_id.is_empty()
            || agent_id.len() > 80
            || !agent_id
                .bytes()
                .all(|b| b.is_ascii_alphanumeric() || b == b'_' || b == b'-')
        {
            return Err(Error::store("无效或保留的 agent_id"));
        }
        let name = name.trim();
        if name.chars().count() > 200 {
            return Err(Error::store("助理名称过长"));
        }
        let now = crate::util::now_ms();
        self.with(|conn| {
            conn.execute(
                "INSERT INTO agents (agent_id, name, created_at, updated_at)
                 VALUES (?1, ?2, ?3, ?3)
                 ON CONFLICT(agent_id) DO UPDATE SET
                    name = CASE WHEN excluded.name = '' THEN agents.name ELSE excluded.name END,
                    updated_at = excluded.updated_at",
                params![agent_id, name, now],
            )?;
            Ok(())
        })
    }

    /// 设置或清空助理绑定的工作目录（`None` 或空串 = 恢复沿用全局默认工作区）。
    /// 助理尚未登记时自动建行，复用与 `agent_register` 一致的 ID 校验规则。
    pub fn agent_set_work_dir(&self, agent_id: &str, work_dir: Option<&str>) -> Result<()> {
        if agent_id == LEGACY_SHARED_AGENT_ID
            || agent_id.is_empty()
            || agent_id.len() > 80
            || !agent_id
                .bytes()
                .all(|b| b.is_ascii_alphanumeric() || b == b'_' || b == b'-')
        {
            return Err(Error::store("无效或保留的 agent_id"));
        }
        let work_dir = work_dir.map(str::trim).filter(|s| !s.is_empty());
        let now = crate::util::now_ms();
        self.with(|conn| {
            conn.execute(
                "INSERT INTO agents (agent_id, name, work_dir, created_at, updated_at)
                 VALUES (?1, '', ?2, ?3, ?3)
                 ON CONFLICT(agent_id) DO UPDATE SET
                    work_dir = excluded.work_dir,
                    updated_at = excluded.updated_at",
                params![agent_id, work_dir, now],
            )?;
            Ok(())
        })
    }

    /// 读取助理绑定的工作目录（None = 未自定义，沿用全局默认工作区）。
    pub fn agent_get_work_dir(&self, agent_id: &str) -> Result<Option<String>> {
        if agent_id.is_empty()
            || agent_id.len() > 80
            || !agent_id
                .bytes()
                .all(|b| b.is_ascii_alphanumeric() || b == b'_' || b == b'-')
        {
            return Ok(None);
        }
        self.with(|conn| {
            Ok(conn
                .query_row(
                    "SELECT work_dir FROM agents WHERE agent_id = ?1",
                    params![agent_id],
                    |r| r.get::<_, Option<String>>(0),
                )
                .optional()?
                .flatten()
                .filter(|s| !s.trim().is_empty()))
        })
    }

    /// 列出所有已绑定自定义工作区的助理 `(agent_id, work_dir)`。
    pub fn list_agent_work_dirs(&self) -> Result<Vec<(String, String)>> {
        self.with(|conn| {
            let mut stmt = conn.prepare(
                "SELECT agent_id, work_dir FROM agents
                 WHERE work_dir IS NOT NULL AND trim(work_dir) != ''
                 ORDER BY updated_at DESC",
            )?;
            let rows = stmt
                .query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)))?
                .collect::<std::result::Result<Vec<_>, _>>()?;
            Ok(rows)
        })
    }

    /// `legacy_shared` 是保留所有者；其他 ID 必须已由宿主或任务登记。
    pub fn agent_is_registered(&self, agent_id: &str) -> Result<bool> {
        if agent_id == LEGACY_SHARED_AGENT_ID {
            return Ok(true);
        }
        if agent_id.is_empty()
            || agent_id.len() > 80
            || !agent_id
                .bytes()
                .all(|b| b.is_ascii_alphanumeric() || b == b'_' || b == b'-')
        {
            return Ok(false);
        }
        self.with(|conn| {
            Ok(conn.query_row(
                "SELECT EXISTS(SELECT 1 FROM agents WHERE agent_id = ?1)",
                params![agent_id],
                |r| r.get(0),
            )?)
        })
    }

    fn require_memory_agent(&self, agent_id: &str) -> Result<()> {
        if self.agent_is_registered(agent_id)? {
            Ok(())
        } else {
            Err(Error::store("未知或未登记的 agent_id"))
        }
    }

    /// 管理页列表：当前助理自己的记录 + 不可隐式迁移的旧共享记录；过期行保留以供管理。
    pub fn memory_manager_list(&self, agent_id: &str, limit: u32) -> Result<Vec<MemoryManagerRow>> {
        self.require_memory_agent(agent_id)?;
        self.with(|conn| {
            let mut stmt = conn.prepare(
                "SELECT m.id, m.content, m.created_at, m.updated_at, m.source,
                        m.last_accessed, m.expires_at, m.agent_id, m.source_task_id, t.title
                 FROM memories m LEFT JOIN tasks t ON t.id = m.source_task_id
                 WHERE m.invalid_at IS NULL
                   AND (m.agent_id = ?1 OR m.agent_id = ?2)
                 ORDER BY m.updated_at DESC LIMIT ?3",
            )?;
            let rows = stmt
                .query_map(
                    params![agent_id, LEGACY_SHARED_AGENT_ID, limit.clamp(1, 100)],
                    |r| {
                        Ok(MemoryManagerRow {
                            id: r.get(0)?,
                            content: r.get(1)?,
                            created_at: r.get(2)?,
                            updated_at: r.get(3)?,
                            source: r.get(4)?,
                            last_accessed: r.get(5)?,
                            expires_at: r.get(6)?,
                            agent_id: r.get(7)?,
                            source_task_id: r.get(8)?,
                            source_task_title: r.get(9)?,
                        })
                    },
                )?
                .collect::<std::result::Result<Vec<_>, _>>()?;
            Ok(rows)
        })
    }

    /// 仅把 legacy_shared 的指定记忆显式迁移到已登记助理；不可迁移其他助理的记录。
    pub fn memory_migrate_legacy(&self, id: &str, target_agent_id: &str) -> Result<bool> {
        self.require_memory_agent(target_agent_id)?;
        if target_agent_id == LEGACY_SHARED_AGENT_ID {
            return Err(Error::store("目标助理不能是 legacy_shared"));
        }
        self.with(|conn| {
            let n = conn.execute(
                "UPDATE memories SET agent_id = ?2, updated_at = ?3, source = 'user'
                 WHERE id = ?1 AND agent_id = ?4",
                params![
                    id,
                    target_agent_id,
                    crate::util::now_ms(),
                    LEGACY_SHARED_AGENT_ID
                ],
            )?;
            Ok(n > 0)
        })
    }

    /// 用户在记忆页亲手写下一条：归属当前已登记助理、来源 `user`、不绑定任务。
    /// 同内容（未失效且未过期）幂等，返回已有行；不改 `created_at`——日记按
    /// 写下的那天归档，重写同一条不会把它挪到另一页。
    pub fn memory_create_for_agent(
        &self,
        agent_id: &str,
        content: &str,
        expires_at: Option<i64>,
    ) -> Result<(String, bool)> {
        self.require_memory_agent(agent_id)?;
        if agent_id == LEGACY_SHARED_AGENT_ID {
            return Err(Error::store("用户手写的记忆必须归属一个助理"));
        }
        let content = content.trim();
        if content.is_empty() || content.len() > 4_000 {
            return Err(Error::store("记忆内容须为 1–4000 字节"));
        }
        if memory_looks_sensitive(content) {
            return Err(Error::store("记忆包含疑似敏感信息，已拒绝保存"));
        }
        let now = crate::util::now_ms();
        if expires_at.is_some_and(|at| at <= now) {
            return Err(Error::store("过期时间必须晚于当前时间"));
        }
        self.with(|conn| {
            let existing: Option<String> = conn
                .query_row(
                    "SELECT id FROM memories WHERE agent_id = ?1 AND content = ?2
                     AND invalid_at IS NULL AND (expires_at IS NULL OR expires_at > ?3)
                     ORDER BY updated_at DESC LIMIT 1",
                    params![agent_id, content, now],
                    |r| r.get(0),
                )
                .ok();
            if let Some(id) = existing {
                // 已在日记里：只刷新时间戳与来源，到期设置保持原样。
                conn.execute(
                    "UPDATE memories SET updated_at = ?2, source = 'user' WHERE id = ?1",
                    params![id, now],
                )?;
                return Ok((id, false));
            }
            let id = uuid::Uuid::now_v7().to_string();
            conn.execute(
                "INSERT INTO memories (id, content, created_at, updated_at, source, agent_id, expires_at)
                 VALUES (?1, ?2, ?3, ?3, 'user', ?4, ?5)",
                params![id, content, now, agent_id, expires_at],
            )?;
            Ok((id, true))
        })
    }

    /// 兼容旧入口：只能写入共享区，不会把旧记忆归属到某个助理。
    pub fn memory_save(&self, content: &str) -> Result<(String, bool)> {
        self.memory_save_for_agent(content, LEGACY_SHARED_AGENT_ID, None)
    }

    // ---- Pally Kit：任务级待办与目标（ADR-0047，todo / goal 工具） ----

    /// 新增一条任务待办，返回行 id。
    pub fn agent_todo_add(&self, task_id: &str, content: &str) -> Result<String> {
        let id = uuid::Uuid::now_v7().to_string();
        let now = crate::util::now_ms();
        self.with(|conn| {
            conn.execute(
                "INSERT INTO agent_todos (id, task_id, content, status, created_at, updated_at)
                 VALUES (?1, ?2, ?3, 'pending', ?4, ?4)",
                params![id, task_id, content, now],
            )?;
            Ok(())
        })?;
        Ok(id)
    }

    /// 更新待办状态（pending / in_progress / completed）。返回是否命中。
    pub fn agent_todo_set_status(&self, task_id: &str, id: &str, status: &str) -> Result<bool> {
        self.with(|conn| {
            let n = conn.execute(
                "UPDATE agent_todos SET status = ?3, updated_at = ?4
                 WHERE id = ?1 AND task_id = ?2",
                params![id, task_id, status, crate::util::now_ms()],
            )?;
            Ok(n > 0)
        })
    }

    /// 任务的全部待办（创建序）。
    pub fn agent_todos(&self, task_id: &str) -> Result<Vec<(String, String, String)>> {
        self.with(|conn| {
            let mut stmt = conn.prepare(
                "SELECT id, content, status FROM agent_todos
                 WHERE task_id = ?1 ORDER BY created_at, id",
            )?;
            let rows = stmt
                .query_map(params![task_id], |r| {
                    Ok((
                        r.get::<_, String>(0)?,
                        r.get::<_, String>(1)?,
                        r.get::<_, String>(2)?,
                    ))
                })?
                .collect::<std::result::Result<Vec<_>, _>>()?;
            Ok(rows)
        })
    }

    /// 开一个新目标：同任务旧的 active 目标自动归档（单目标口径）。
    pub fn agent_goal_start(&self, task_id: &str, statement: &str) -> Result<String> {
        let id = uuid::Uuid::now_v7().to_string();
        let now = crate::util::now_ms();
        self.with(|conn| {
            conn.execute(
                "UPDATE agent_goals SET status = 'archived', updated_at = ?2
                 WHERE task_id = ?1 AND status = 'active'",
                params![task_id, now],
            )?;
            conn.execute(
                "INSERT INTO agent_goals (id, task_id, statement, notes, status, created_at, updated_at)
                 VALUES (?1, ?2, ?3, '', 'active', ?4, ?4)",
                params![id, task_id, statement, now],
            )?;
            Ok(())
        })?;
        Ok(id)
    }

    /// 给 active 目标追加阶段备注。返回是否命中。
    pub fn agent_goal_update_notes(&self, task_id: &str, notes: &str) -> Result<bool> {
        self.with(|conn| {
            let n = conn.execute(
                "UPDATE agent_goals SET notes = ?2, updated_at = ?3
                 WHERE task_id = ?1 AND status = 'active'",
                params![task_id, notes, crate::util::now_ms()],
            )?;
            Ok(n > 0)
        })
    }

    /// 归档 active 目标（目标完成 / 放弃）。返回是否命中。
    pub fn agent_goal_archive(&self, task_id: &str) -> Result<bool> {
        self.with(|conn| {
            let n = conn.execute(
                "UPDATE agent_goals SET status = 'archived', updated_at = ?2
                 WHERE task_id = ?1 AND status = 'active'",
                params![task_id, crate::util::now_ms()],
            )?;
            Ok(n > 0)
        })
    }

    /// 任务的 active 目标。
    pub fn agent_goal_active(&self, task_id: &str) -> Result<Option<(String, String, String)>> {
        self.with(|conn| {
            let mut stmt = conn.prepare(
                "SELECT id, statement, notes FROM agent_goals
                 WHERE task_id = ?1 AND status = 'active' ORDER BY created_at DESC LIMIT 1",
            )?;
            let mut rows = stmt
                .query_map(params![task_id], |r| {
                    Ok((
                        r.get::<_, String>(0)?,
                        r.get::<_, String>(1)?,
                        r.get::<_, String>(2)?,
                    ))
                })?
                .collect::<std::result::Result<Vec<_>, _>>()?;
            Ok(rows.pop())
        })
    }

    /// 存一条助理记忆。同一所有者内同内容幂等；非共享记忆必须来自该助理的任务。
    pub fn memory_save_for_agent(
        &self,
        content: &str,
        agent_id: &str,
        source_task_id: Option<&str>,
    ) -> Result<(String, bool)> {
        self.require_memory_agent(agent_id)?;
        let content = content.trim();
        if content.is_empty() {
            return Err(Error::store("记忆内容为空"));
        }
        if memory_looks_sensitive(content) {
            return Err(Error::store("记忆包含疑似敏感信息，已拒绝保存"));
        }
        let source_task_id = source_task_id.map(str::trim).filter(|id| !id.is_empty());
        if agent_id != LEGACY_SHARED_AGENT_ID {
            let task_id = source_task_id.ok_or_else(|| Error::store("助理记忆必须绑定来源任务"))?;
            let prefix = format!("bot:{agent_id}:");
            let title: Option<String> = self.with(|conn| {
                Ok(conn
                    .query_row(
                        "SELECT title FROM tasks WHERE id = ?1",
                        params![task_id],
                        |r| r.get(0),
                    )
                    .optional()?)
            })?;
            if !title.is_some_and(|title| title.starts_with(&prefix)) {
                return Err(Error::store("来源任务不属于该 agent_id"));
            }
        }
        self.with(|conn| {
            let now = crate::util::now_ms();
            let existing: Option<String> = conn
                .query_row(
                    "SELECT id FROM memories WHERE agent_id = ?1 AND content = ?2
                     AND invalid_at IS NULL AND (expires_at IS NULL OR expires_at > ?3)
                     ORDER BY updated_at DESC LIMIT 1",
                    params![agent_id, content, now],
                    |r| r.get(0),
                )
                .ok();
            if let Some(id) = existing {
                conn.execute(
                    "UPDATE memories SET updated_at = ?2, source = 'assistant',
                     source_task_id = ?3 WHERE id = ?1",
                    params![id, now, source_task_id],
                )?;
                return Ok((id, false));
            }
            let id = uuid::Uuid::now_v7().to_string();
            conn.execute(
                "INSERT INTO memories (id, content, created_at, updated_at, source, agent_id, source_task_id)
                 VALUES (?1, ?2, ?3, ?3, 'assistant', ?4, ?5)",
                params![id, content, now, agent_id, source_task_id],
            )?;
            Ok((id, true))
        })
    }

    /// 用户编辑记忆并设置可选到期时间。`None` 明确表示永不过期；到期时间须在未来。
    pub fn memory_update(&self, id: &str, content: &str, expires_at: Option<i64>) -> Result<bool> {
        self.memory_update_for_agent(id, LEGACY_SHARED_AGENT_ID, content, expires_at)
    }

    /// 编辑或设置过期时间只作用于精确所有者；改共享内容不会迁移其归属。
    pub fn memory_update_for_agent(
        &self,
        id: &str,
        agent_id: &str,
        content: &str,
        expires_at: Option<i64>,
    ) -> Result<bool> {
        self.require_memory_agent(agent_id)?;
        let content = content.trim();
        if content.is_empty() || content.len() > 4_000 {
            return Err(Error::store("记忆内容须为 1–4000 字节"));
        }
        if memory_looks_sensitive(content) {
            return Err(Error::store("记忆包含疑似敏感信息，已拒绝保存"));
        }
        let now = crate::util::now_ms();
        if expires_at.is_some_and(|at| at <= now) {
            return Err(Error::store("过期时间必须晚于当前时间"));
        }
        self.with(|conn| {
            let n = conn.execute(
                "UPDATE memories SET content = ?2, updated_at = ?3, source = 'user',
                 expires_at = ?4, invalid_at = NULL WHERE id = ?1 AND agent_id = ?5",
                params![id, content, now, expires_at, agent_id],
            )?;
            Ok(n > 0)
        })
    }

    /// 检索记忆：≥3 字查询走 FTS5 trigram（中文子串命中，bm25 相关度排序），
    /// 短查询与 FTS 零命中回落 LIKE 子串（`%`/`_`/`\` 已转义），空查询 = 取
    /// 最近的。该兼容入口仅读取 legacy_shared。
    pub fn memory_search(&self, query: &str, limit: u32) -> Result<Vec<MemoryRow>> {
        self.memory_search_for_agent(LEGACY_SHARED_AGENT_ID, query, limit)
    }

    /// 助理检索只返回自己的记录与 legacy_shared；不会读取其他助理的记忆。
    pub fn memory_search_for_agent(
        &self,
        agent_id: &str,
        query: &str,
        limit: u32,
    ) -> Result<Vec<MemoryRow>> {
        self.require_memory_agent(agent_id)?;
        let q = query.trim();
        self.with(|conn| {
            let limit = limit.clamp(1, 50);
            let now = crate::util::now_ms();
            // FTS 查询串整体按短语引起来（内部引号翻倍），无语法注入面；
            // trigram 对 ≥3 字查询是子串语义，零命中时回落 LIKE 兜住短词。
            if q.chars().count() >= 3 {
                let phrase = format!("\"{}\"", q.replace('"', "\"\""));
                if let Ok(mut stmt) = conn.prepare(
                    "SELECT m.id, m.content, m.created_at, m.updated_at,
                            m.source, m.last_accessed, m.expires_at, m.agent_id
                     FROM memories m JOIN memories_fts ON memories_fts.rowid = m.rowid
                     WHERE memories_fts MATCH ?1 AND m.invalid_at IS NULL
                       AND (m.expires_at IS NULL OR m.expires_at > ?3)
                       AND (m.agent_id = ?4 OR m.agent_id = ?5)
                     ORDER BY bm25(memories_fts)
                     LIMIT ?2",
                ) {
                    let rows = stmt
                        .query_map(params![phrase, limit, now, agent_id, LEGACY_SHARED_AGENT_ID], |r| {
                            Ok(MemoryRow {
                                id: r.get(0)?,
                                content: r.get(1)?,
                                created_at: r.get(2)?,
                                updated_at: r.get(3)?,
                                source: r.get(4)?,
                                last_accessed: r.get(5)?,
                                expires_at: r.get(6)?,
                                agent_id: r.get(7)?,
                            })
                        })
                        .and_then(|it| it.collect::<std::result::Result<Vec<_>, _>>());
                    if let Ok(mut rows) = rows {
                        if !rows.is_empty() {
                            touch_last_accessed(conn, &mut rows);
                            return Ok(rows);
                        }
                    }
                }
            }
            let pattern = format!(
                "%{}%",
                q.replace('\\', "\\\\")
                    .replace('%', "\\%")
                    .replace('_', "\\_")
            );
            let mut stmt = conn.prepare(
                "SELECT id, content, created_at, updated_at, source, last_accessed, expires_at, agent_id
                 FROM memories WHERE content LIKE ?1 ESCAPE '\\' AND invalid_at IS NULL
                   AND (expires_at IS NULL OR expires_at > ?3)
                   AND (agent_id = ?4 OR agent_id = ?5)
                 ORDER BY updated_at DESC LIMIT ?2",
            )?;
            let mut rows = stmt
                .query_map(params![pattern, limit, now, agent_id, LEGACY_SHARED_AGENT_ID], |r| {
                    Ok(MemoryRow {
                        id: r.get(0)?,
                        content: r.get(1)?,
                        created_at: r.get(2)?,
                        updated_at: r.get(3)?,
                        source: r.get(4)?,
                        last_accessed: r.get(5)?,
                        expires_at: r.get(6)?,
                        agent_id: r.get(7)?,
                    })
                })?
                .collect::<std::result::Result<Vec<_>, _>>()?;
            touch_last_accessed(conn, &mut rows);
            Ok(rows)
        })
    }

    /// 兼容旧入口：只删 legacy_shared 记录。
    pub fn memory_delete(&self, id: &str) -> Result<bool> {
        self.memory_delete_for_agent(id, LEGACY_SHARED_AGENT_ID)
    }

    /// 按精确所有者删除，助理工具不能通过 ID 删除其他助理或共享区记录。
    pub fn memory_delete_for_agent(&self, id: &str, agent_id: &str) -> Result<bool> {
        self.require_memory_agent(agent_id)?;
        self.with(|conn| {
            let n = conn.execute(
                "DELETE FROM memories WHERE id = ?1 AND agent_id = ?2",
                params![id, agent_id],
            )?;
            Ok(n > 0)
        })
    }

    /// 把一条记忆标记为失效（双时态 `invalid_at`）：行保留供审计，检索与
    /// 注入不再返回。提案采纳流的「这条过时了」动作走这里。
    pub fn memory_invalidate(&self, id: &str) -> Result<bool> {
        self.memory_invalidate_for_agent(id, LEGACY_SHARED_AGENT_ID)
    }

    pub fn memory_invalidate_for_agent(&self, id: &str, agent_id: &str) -> Result<bool> {
        self.require_memory_agent(agent_id)?;
        self.with(|conn| {
            let n = conn.execute(
                "UPDATE memories SET invalid_at = ?3 WHERE id = ?1 AND agent_id = ?2
                 AND invalid_at IS NULL",
                params![id, agent_id, crate::util::now_ms()],
            )?;
            Ok(n > 0)
        })
    }

    /// 自动注入用的多词扫描：任一词条命中即入选，按命中词数、`importance`、
    /// `updated_at` 排序；失效行不参与。不走 FTS——中文无分词、长句拆不出
    /// 可靠短语，千条内全量子串扫描无感；记忆上万再换 FTS OR。
    pub fn memory_scan_terms(&self, terms: &[String], limit: u32) -> Result<Vec<MemoryRow>> {
        self.memory_scan_terms_for_agent(LEGACY_SHARED_AGENT_ID, terms, limit)
    }

    /// 助理任务的自动注入：只扫描自己的记忆和 legacy_shared，不会检索其他助理。
    pub fn memory_scan_terms_for_agent(
        &self,
        agent_id: &str,
        terms: &[String],
        limit: u32,
    ) -> Result<Vec<MemoryRow>> {
        self.require_memory_agent(agent_id)?;
        let terms: Vec<String> = terms
            .iter()
            .map(|t| t.trim().to_lowercase())
            .filter(|t| !t.is_empty())
            .collect();
        if terms.is_empty() {
            return Ok(Vec::new());
        }
        let now = crate::util::now_ms();
        // 当全部检索词均 ≥3 字符时，FTS5 trigram 索引可做精确 OR 初筛，
        // 避免记忆规模增长后每轮任务启动全表扫描；含短词时回退全表子串扫。
        let all_trigram_eligible = terms.iter().all(|t| t.chars().count() >= 3);
        let rows = self.with_read(|conn| {
            if all_trigram_eligible {
                let fts_query = terms
                    .iter()
                    .map(|t| format!("\"{}\"", t.replace('"', "\"\"")))
                    .collect::<Vec<_>>()
                    .join(" OR ");
                if let Ok(mut stmt) = conn.prepare_cached(
                    "SELECT m.id, m.content, m.created_at, m.updated_at, m.source, m.last_accessed,
                            m.expires_at, m.importance, m.agent_id
                     FROM memories m
                     JOIN memories_fts ON memories_fts.rowid = m.rowid
                     WHERE memories_fts MATCH ?1
                       AND m.invalid_at IS NULL AND (m.expires_at IS NULL OR m.expires_at > ?2)
                       AND (m.agent_id = ?3 OR m.agent_id = ?4)",
                ) {
                    if let Ok(fts_rows) = stmt
                        .query_map(
                            params![fts_query, now, agent_id, LEGACY_SHARED_AGENT_ID],
                            |r| {
                                Ok(ScanRow {
                                    row: MemoryRow {
                                        id: r.get(0)?,
                                        content: r.get(1)?,
                                        created_at: r.get(2)?,
                                        updated_at: r.get(3)?,
                                        source: r.get(4)?,
                                        last_accessed: r.get(5)?,
                                        expires_at: r.get(6)?,
                                        agent_id: r.get(8)?,
                                    },
                                    importance: r.get(7)?,
                                })
                            },
                        )
                        .and_then(|it| it.collect::<std::result::Result<Vec<_>, _>>())
                    {
                        return Ok(fts_rows);
                    }
                }
            }
            let mut stmt = conn.prepare_cached(
                "SELECT id, content, created_at, updated_at, source, last_accessed,
                        expires_at, importance, agent_id FROM memories
                 WHERE invalid_at IS NULL AND (expires_at IS NULL OR expires_at > ?1)
                   AND (agent_id = ?2 OR agent_id = ?3)",
            )?;
            let rows = stmt
                .query_map(params![now, agent_id, LEGACY_SHARED_AGENT_ID], |r| {
                    Ok(ScanRow {
                        row: MemoryRow {
                            id: r.get(0)?,
                            content: r.get(1)?,
                            created_at: r.get(2)?,
                            updated_at: r.get(3)?,
                            source: r.get(4)?,
                            last_accessed: r.get(5)?,
                            expires_at: r.get(6)?,
                            agent_id: r.get(8)?,
                        },
                        importance: r.get(7)?,
                    })
                })?
                .collect::<std::result::Result<Vec<_>, _>>()?;
            Ok(rows)
        })?;
        let mut scored: Vec<(usize, ScanRow)> = rows
            .into_iter()
            .filter_map(|sr| {
                let hay = sr.row.content.to_lowercase();
                let hits = terms.iter().filter(|t| hay.contains(t.as_str())).count();
                (hits > 0).then_some((hits, sr))
            })
            .collect();
        scored.sort_by(|a, b| {
            b.0.cmp(&a.0)
                .then(b.1.importance.cmp(&a.1.importance))
                .then(b.1.row.updated_at.cmp(&a.1.row.updated_at))
        });
        scored.truncate(limit.clamp(1, 50) as usize);
        let mut picked: Vec<MemoryRow> = scored.into_iter().map(|(_, sr)| sr.row).collect();
        let ids: Vec<String> = picked.iter().map(|r| r.id.clone()).collect();
        let _ = self.with(|conn| {
            touch_last_accessed_ids(conn, &ids);
            Ok::<(), Error>(())
        });
        let now = crate::util::now_ms();
        for row in &mut picked {
            row.last_accessed = Some(now);
        }
        Ok(picked)
    }

    // ---------- 助理 Soul（v22：按助理人格底稿）----------

    /// 取一个助理的 Soul 底稿（没有 = None）。
    pub fn soul_get(&self, bot_id: &str) -> Result<Option<String>> {
        self.with(|conn| {
            let content: Option<String> = conn
                .query_row(
                    "SELECT content FROM souls WHERE bot_id = ?1",
                    params![bot_id],
                    |r| r.get(0),
                )
                .ok();
            Ok(content)
        })
    }

    // ---------- 对话 feed（双 Agent 主 Bot，ADR-0033）----------

    /// 插入一行对话消息，返回单调递增的 `seq`（壳的拉取游标）。
    pub fn insert_chat_message(
        &self,
        bot_id: &str,
        role: &str,
        text: &str,
        task_id: Option<&str>,
        now_ms: i64,
    ) -> Result<i64> {
        self.with(|conn| {
            conn.execute(
                "INSERT INTO chat_messages (bot_id, role, text, task_id, created_at)
                 VALUES (?1, ?2, ?3, ?4, ?5)",
                rusqlite::params![bot_id, role, text, task_id, now_ms],
            )?;
            Ok(conn.last_insert_rowid())
        })
    }

    /// 编辑重发：原地更新一条 user 行的正文并解除任务绑定（重跑回合时经
    /// 聊天流重新锚定）。bot 归属与 role 双重校验，返回是否命中。
    /// **feed 行不删**：聊天流表外键引用 assistant 行，截断会级联破坏数据；
    /// 编辑语义 = 以该行 seq 为锚重跑回合（`upto` 语义天然排除其后
    /// 内容），旧行保留作历史。
    pub fn update_chat_message_text(&self, bot_id: &str, seq: i64, text: &str) -> Result<bool> {
        self.with(|conn| {
            let n = conn.execute(
                "UPDATE chat_messages SET text = ?1, task_id = NULL
                 WHERE seq = ?2 AND bot_id = ?3 AND role = 'user'",
                rusqlite::params![text, seq, bot_id],
            )?;
            Ok(n > 0)
        })
    }

    /// 在事务内按外键依赖顺序删除指定 `bot_id` 的一组 `chat_messages` 行。
    fn delete_chat_seqs_on_tx(
        tx: &rusqlite::Transaction<'_>,
        bot_id: &str,
        seqs: &[i64],
    ) -> Result<usize> {
        let mut deleted = 0usize;
        for &seq in seqs {
            tx.execute(
                "DELETE FROM chat_stream_frames
                 WHERE stream_id IN (
                     SELECT stream_id FROM chat_streams
                     WHERE bot_id = ?1 AND source_message_id = ?2
                 )",
                rusqlite::params![bot_id, seq],
            )?;
            tx.execute(
                "DELETE FROM chat_start_requests
                 WHERE stream_id IN (
                     SELECT stream_id FROM chat_streams
                     WHERE bot_id = ?1 AND source_message_id = ?2
                 )",
                rusqlite::params![bot_id, seq],
            )?;
            tx.execute(
                "DELETE FROM chat_streams WHERE bot_id = ?1 AND source_message_id = ?2",
                rusqlite::params![bot_id, seq],
            )?;
            deleted += tx.execute(
                "DELETE FROM chat_messages WHERE bot_id = ?1 AND seq = ?2",
                rusqlite::params![bot_id, seq],
            )?;
        }
        Ok(deleted)
    }

    /// 删除指定助理的一条或多条对话消息（按 `seq` 批量删除，单事务）。
    ///
    /// 先按外键依赖顺序清理引用该 `chat_messages` 行的流式记录，再删除
    /// `chat_messages` 本身，避免 `PRAGMA foreign_keys = ON` 下触发 FK 报错。
    /// 仅删除归属 `bot_id` 的行；不存在或不属于该助理的 `seq` 静默跳过。
    /// 返回实际删除的 `chat_messages` 行数。
    pub fn delete_chat_messages(&self, bot_id: &str, seqs: &[i64]) -> Result<usize> {
        let bot_id = bot_id.trim();
        if bot_id.is_empty() {
            return Err(Error::store("bot_id 不能为空"));
        }
        let mut unique_seqs: Vec<i64> = seqs.iter().copied().filter(|&s| s > 0).collect();
        unique_seqs.sort_unstable();
        unique_seqs.dedup();
        if unique_seqs.is_empty() {
            return Ok(0);
        }
        self.with_mut(|conn| {
            let tx = conn.transaction()?;
            let deleted = Self::delete_chat_seqs_on_tx(&tx, bot_id, &unique_seqs)?;
            tx.commit()?;
            Ok(deleted)
        })
    }

    /// 原子压缩早期对话：在同一事务里按外键顺序删除 `seqs` 对应的旧消息行，
    /// 并在其中最大 `seq` 位置落入一条 `role = 'event'` 的摘要行，保证按 `seq`
    /// 升序回放时摘要严格位于保留的近期消息之前，且不向 UI 注入伪造的 assistant 气泡。
    pub fn compact_chat_messages_into_summary(
        &self,
        bot_id: &str,
        seqs: &[i64],
        summary_text: &str,
        now_ms: i64,
    ) -> Result<usize> {
        let bot_id = bot_id.trim();
        if bot_id.is_empty() {
            return Err(Error::store("bot_id 不能为空"));
        }
        let mut unique_seqs: Vec<i64> = seqs.iter().copied().filter(|&s| s > 0).collect();
        unique_seqs.sort_unstable();
        unique_seqs.dedup();
        let Some(&anchor_seq) = unique_seqs.last() else {
            return Ok(0);
        };
        self.with_mut(|conn| {
            let tx = conn.transaction()?;
            let deleted = Self::delete_chat_seqs_on_tx(&tx, bot_id, &unique_seqs)?;
            if deleted > 0 {
                tx.execute(
                    "INSERT INTO chat_messages (seq, bot_id, role, text, task_id, created_at)
                     VALUES (?1, ?2, 'event', ?3, NULL, ?4)",
                    rusqlite::params![anchor_seq, bot_id, summary_text, now_ms],
                )?;
            }
            tx.commit()?;
            Ok(deleted)
        })
    }

    /// 删除指定助理在 `after_seq` 之后（严格大于）的所有对话消息（编辑重发截断用）。
    /// 同样按外键依赖顺序清理关联聊天流表，避免旧回复回流或重启复活。
    pub fn delete_chat_messages_after(&self, bot_id: &str, after_seq: i64) -> Result<usize> {
        let bot_id = bot_id.trim();
        if bot_id.is_empty() {
            return Err(Error::store("bot_id 不能为空"));
        }
        self.with_mut(|conn| {
            let tx = conn.transaction()?;
            // 块尾表达式的临时值（MappedRows）会在 stmt 之后才析构，租借冲突
            // （E0597）：先落到局部变量，让临时值随语句结束立刻释放。
            let seqs: Vec<i64> = {
                let mut stmt = tx.prepare(
                    "SELECT seq FROM chat_messages WHERE bot_id = ?1 AND seq > ?2 ORDER BY seq ASC",
                )?;
                let rows = stmt
                    .query_map(rusqlite::params![bot_id, after_seq], |r| r.get(0))?
                    .collect::<std::result::Result<Vec<_>, _>>()?;
                rows
            };
            if seqs.is_empty() {
                return Ok(0);
            }
            let deleted = Self::delete_chat_seqs_on_tx(&tx, bot_id, &seqs)?;
            tx.commit()?;
            Ok(deleted)
        })
    }

    /// 某 bot 在某 seq 之后（不含）的 assistant 行——壳的增量拉取。
    /// `after ≤ 0`（快照拉取，桌面桥的 `?limit=50`）回**最近** limit 条（先倒序
    /// 取窗口再正序输出）：会话超过 limit 后正序截断会让壳永远看不到新回复
    /// （API_SPEC「最近 50 条」的本意）。`after > 0` 的增量分页语义不变。
    pub fn chat_assistant_since(
        &self,
        bot_id: Option<&str>,
        after: i64,
        limit: usize,
    ) -> Result<Vec<ChatMessage>> {
        self.with_read(|conn| {
            let inner = "SELECT seq, bot_id, role, text, task_id, created_at
                 FROM chat_messages
                 WHERE role = 'assistant' AND seq > ?1 AND (?2 IS NULL OR bot_id = ?2)";
            let sql = if after > 0 {
                format!("{inner} ORDER BY seq ASC LIMIT ?3")
            } else {
                format!(
                    "SELECT seq, bot_id, role, text, task_id, created_at
                     FROM ({inner} ORDER BY seq DESC LIMIT ?3)
                     ORDER BY seq ASC"
                )
            };
            let mut stmt = conn.prepare_cached(&sql)?;
            let rows = stmt
                .query_map(rusqlite::params![after, bot_id, limit as i64], chat_row)?
                .collect::<std::result::Result<Vec<_>, _>>()?;
            Ok(rows)
        })
    }

    /// 全局最新的对话 seq（无行 = 0）。壳的探测游标用。
    pub fn latest_chat_seq(&self) -> Result<i64> {
        self.with_read(|conn| {
            let v: i64 = conn
                .prepare_cached("SELECT COALESCE(MAX(seq), 0) FROM chat_messages")
                .and_then(|mut s| s.query_row([], |r| r.get(0)))
                .unwrap_or(0);
            Ok(v)
        })
    }

    /// 某 bot 最近的 N 条消息（升序返回），给 Chat Agent 回合拼上下文。
    /// 含全部 role：event 行也是它的历史。
    pub fn recent_chat_messages(&self, bot_id: &str, limit: usize) -> Result<Vec<ChatMessage>> {
        self.with_read(|conn| {
            let mut stmt = conn.prepare_cached(
                "SELECT seq, bot_id, role, text, task_id, created_at
                 FROM chat_messages WHERE bot_id = ?1
                 ORDER BY seq DESC LIMIT ?2",
            )?;
            let mut rows = stmt
                .query_map(rusqlite::params![bot_id, limit as i64], chat_row)?
                .collect::<std::result::Result<Vec<_>, _>>()?;
            rows.reverse();
            Ok(rows)
        })
    }

    /// 某任务的 `task_events` 行数（Tick 进度检查用它判断「有没有新动静」）。
    pub fn event_count(&self, task_id: &str) -> Result<i64> {
        self.with(|conn| {
            let v: i64 = conn.query_row(
                "SELECT COUNT(*) FROM task_events WHERE task_id = ?1",
                params![task_id],
                |r| r.get(0),
            )?;
            Ok(v)
        })
    }

    /// 某 bot 最新一条**未转达**的后台汇报 event 行（`{{report}}` 展开目标）。
    /// 「未转达」= 它之后还没有任何 assistant 行（assistant 行一落库，
    /// 汇报就算经前台转达过了）。
    pub fn chat_event_undelivered(&self, bot_id: &str) -> Result<Option<ChatMessage>> {
        self.with(|conn| {
            let mut stmt = conn.prepare(
                "SELECT seq, bot_id, role, text, task_id, created_at
                 FROM chat_messages
                 WHERE bot_id = ?1 AND role = 'event'
                   AND NOT EXISTS (
                       SELECT 1 FROM chat_messages a
                       WHERE a.bot_id = ?1 AND a.role = 'assistant' AND a.seq > chat_messages.seq
                   )
                 ORDER BY seq DESC LIMIT 1",
            )?;
            let mut rows = stmt
                .query_map(params![bot_id], chat_row)?
                .collect::<std::result::Result<Vec<_>, _>>()?;
            Ok(rows.pop())
        })
    }

    /// 写 / 覆盖一个助理的 Soul；`content` 清空即删行（回到无人格底稿）。
    pub fn soul_set(&self, bot_id: &str, content: &str) -> Result<()> {
        let content = content.trim();
        self.with(|conn| {
            if content.is_empty() {
                conn.execute("DELETE FROM souls WHERE bot_id = ?1", params![bot_id])?;
                return Ok(());
            }
            conn.execute(
                "INSERT INTO souls (bot_id, content, updated_at) VALUES (?1, ?2, ?3)
                 ON CONFLICT(bot_id) DO UPDATE SET content = ?2, updated_at = ?3",
                params![bot_id, content, crate::util::now_ms()],
            )?;
            Ok(())
        })
    }

    /// Soul 条目长度上限（字符）：blob 注入无裁剪，超限提示先用 replace 合并。
    pub const SOUL_MAX_CHARS: usize = 4000;

    /// 往 Soul 追加一条自我调整（自进化写入口，`soul_note` 工具）。
    /// 无底稿时直接以该条起头。返回追加后的全文。
    pub fn soul_append(&self, bot_id: &str, note: &str) -> Result<String> {
        let note = note.trim();
        if note.is_empty() {
            return Err(Error::store("Soul 调整内容为空"));
        }
        let current = self.soul_get(bot_id)?;
        let next = match current {
            Some(c) => format!("{c}\n- {note}"),
            None => format!("- {note}"),
        };
        self.guard_soul_size(&next)?;
        self.soul_set(bot_id, &next)?;
        Ok(next)
    }

    /// 原地替换一条自我调整（supersede 语义，OpenClaw USER.md 同款：偏好变化
    /// 作废旧条目，不留互相矛盾的两条）。`old` 精确匹配现有条目全文。
    pub fn soul_replace(&self, bot_id: &str, old: &str, new: &str) -> Result<String> {
        let old = old.trim();
        let new = new.trim();
        if new.is_empty() {
            return Err(Error::store("Soul 调整内容为空"));
        }
        let current = self
            .soul_get(bot_id)?
            .ok_or_else(|| Error::store("还没有 Soul 底稿，无可替换条目；直接追加即可"))?;
        let needle = format!("- {old}");
        let replaced = current
            .lines()
            .map(|line| {
                if line.trim() == needle {
                    format!("- {new}")
                } else {
                    line.to_string()
                }
            })
            .collect::<Vec<_>>()
            .join("\n");
        if replaced == current {
            return Err(Error::store(format!("没有找到要替换的条目：「{old}」")));
        }
        self.guard_soul_size(&replaced)?;
        self.soul_set(bot_id, &replaced)?;
        Ok(replaced)
    }

    /// 超长守门：注入无裁剪，超限拒绝写入并提示合并。
    fn guard_soul_size(&self, content: &str) -> Result<()> {
        if content.chars().count() > Self::SOUL_MAX_CHARS {
            return Err(Error::store(format!(
                "Soul 已超过 {} 字上限；请先用 replace 合并或精简旧条目",
                Self::SOUL_MAX_CHARS
            )));
        }
        Ok(())
    }

    // ---------- 模型 Profile（v19：每个助理可绑各自的模型）----------

    /// 新建或更新一条模型 Profile（id 冲突即覆盖；**密钥不进这张表**，
    /// 由调用方写 Keychain 命名条目）。
    pub fn upsert_model_profile(&self, p: &crate::model::ModelProfile) -> Result<()> {
        self.with(|conn| {
            conn.execute(
                "INSERT INTO model_profiles (id,provider,model,base_url,label,context_window,created_at)
                 VALUES (?1,?2,?3,?4,?5,?6,?7)
                 ON CONFLICT(id) DO UPDATE SET
                     provider=excluded.provider,
                     model=excluded.model,
                     base_url=excluded.base_url,
                     label=excluded.label,
                     context_window=COALESCE(excluded.context_window, model_profiles.context_window)",
                params![
                    p.id,
                    p.provider,
                    p.model,
                    p.base_url,
                    p.label,
                    p.context_window,
                    p.created_at
                ],
            )?;
            Ok(())
        })
    }

    /// 回填/更新一条 Profile 的真实上下文窗口（v28；导入时来源没给、后来从
    /// 来源配置回查到的场景）。只写这一列，不碰 provider/model/端点。
    pub fn set_model_profile_context_window(&self, id: &str, context_window: i64) -> Result<()> {
        self.with(|conn| {
            conn.execute(
                "UPDATE model_profiles SET context_window = ?1 WHERE id = ?2",
                params![context_window, id],
            )?;
            Ok(())
        })
    }

    /// 把已知窗口回填到同一模型的老用量行（v27 之前的行 / 导入前记录）。
    /// 只补 `NULL`，不覆盖已有值；模型 id 相同即同一窗口口径。
    pub fn backfill_usage_context_window(&self, model: &str, context_window: i64) -> Result<()> {
        self.with(|conn| {
            conn.execute(
                "UPDATE usage_records SET context_window = ?1
                 WHERE model = ?2 AND context_window IS NULL",
                params![context_window, model],
            )?;
            Ok(())
        })
    }

    /// 全部模型 Profile（按创建时间从新到旧；不含密钥）。
    pub fn list_model_profiles(&self) -> Result<Vec<crate::model::ModelProfile>> {
        self.with(|conn| {
            let mut stmt = conn.prepare(
                "SELECT id,provider,model,base_url,label,context_window,created_at
                 FROM model_profiles ORDER BY created_at DESC",
            )?;
            let rows = stmt
                .query_map([], |r| {
                    Ok(crate::model::ModelProfile {
                        id: r.get(0)?,
                        provider: r.get(1)?,
                        model: r.get(2)?,
                        base_url: r.get(3)?,
                        label: r.get(4)?,
                        context_window: r.get(5)?,
                        created_at: r.get(6)?,
                    })
                })?
                .collect::<std::result::Result<Vec<_>, _>>()?;
            Ok(rows)
        })
    }

    /// 按 id 取一条模型 Profile。
    pub fn get_model_profile(&self, id: &str) -> Result<Option<crate::model::ModelProfile>> {
        self.with(|conn| {
            conn.query_row(
                "SELECT id,provider,model,base_url,label,context_window,created_at
                 FROM model_profiles WHERE id = ?1",
                params![id],
                |r| {
                    Ok(crate::model::ModelProfile {
                        id: r.get(0)?,
                        provider: r.get(1)?,
                        model: r.get(2)?,
                        base_url: r.get(3)?,
                        label: r.get(4)?,
                        context_window: r.get(5)?,
                        created_at: r.get(6)?,
                    })
                },
            )
            .optional()
            .map_err(Into::into)
        })
    }

    /// 删除一条待执行请求（审批过期/执行已发起后作废，防重复执行）。
    pub fn delete_pending_exec(&self, approval_id: &str) -> Result<()> {
        self.with(|conn| {
            conn.execute(
                "DELETE FROM pending_exec WHERE approval_id = ?1",
                params![approval_id],
            )?;
            Ok(())
        })
    }

    // ---------- 项目（v26：个人工作区，ADR-0034）----------

    /// 项目名长度上限（终端列表与 `--project` 都用它指代，太长没意义）。
    pub const PROJECT_NAME_MAX_CHARS: usize = 60;
    /// 单条共享上下文文档的字符上限；**注入无裁剪**，超限写入即拒。
    pub const PROJECT_DOC_MAX_CHARS: usize = 8000;

    /// 新建项目。`root_dir` 是「这个项目的工作目录」——任务创建时按工作目录
    /// 前缀归属（`project_by_dir`），所以同一目录只能有一个项目。
    pub fn project_create(&self, name: &str, root_dir: &str) -> Result<Project> {
        let name = name.trim();
        if name.is_empty() {
            return Err(Error::store("项目名不能为空"));
        }
        if name.chars().count() > Self::PROJECT_NAME_MAX_CHARS {
            return Err(Error::store(format!(
                "项目名超过 {} 字上限",
                Self::PROJECT_NAME_MAX_CHARS
            )));
        }
        let root = crate::project::normalize_root(root_dir);
        let now = crate::util::now_ms();
        let project = Project {
            id: uuid::Uuid::now_v7().to_string(),
            name: name.to_string(),
            root_dir: root,
            created_at: now,
            updated_at: now,
            archived_at: None,
        };
        let p = project.clone();
        self.with(|conn| {
            // 名字唯一：CLI 允许用名字指代项目，重名会让 `--project` 有歧义。
            let taken: Option<String> = conn
                .query_row(
                    "SELECT name FROM projects WHERE name = ?1",
                    params![p.name],
                    |r| r.get(0),
                )
                .optional()?;
            if taken.is_some() {
                return Err(Error::store(format!("项目名已存在：{}", p.name)));
            }
            conn.execute(
                "INSERT INTO projects (id,name,root_dir,created_at,updated_at,archived_at)
                 VALUES (?1,?2,?3,?4,?5,NULL)",
                params![p.id, p.name, p.root_dir, p.created_at, p.updated_at],
            )?;
            Ok(())
        })?;
        Ok(project)
    }

    /// 项目列表（按创建时间从旧到新；默认不含已归档）。
    pub fn project_list(&self, include_archived: bool) -> Result<Vec<Project>> {
        self.with(|conn| {
            let sql = if include_archived {
                "SELECT id,name,root_dir,created_at,updated_at,archived_at
                 FROM projects ORDER BY created_at"
            } else {
                "SELECT id,name,root_dir,created_at,updated_at,archived_at
                 FROM projects WHERE archived_at IS NULL ORDER BY created_at"
            };
            let mut stmt = conn.prepare(sql)?;
            let rows = stmt
                .query_map([], Self::project_from_row)?
                .collect::<std::result::Result<Vec<_>, _>>()?;
            Ok(rows)
        })
    }

    pub fn project_get(&self, id: &str) -> Result<Option<Project>> {
        self.with(|conn| {
            conn.query_row(
                "SELECT id,name,root_dir,created_at,updated_at,archived_at
                 FROM projects WHERE id = ?1",
                params![id],
                Self::project_from_row,
            )
            .optional()
            .map_err(Into::into)
        })
    }

    /// 按 id / 名字 / 唯一片段解析项目（终端里不必打全 uuid）。
    pub fn project_resolve(&self, given: &str) -> Result<Project> {
        let given = given.trim();
        if let Some(p) = self.project_get(given)? {
            return Ok(p);
        }
        let all = self.project_list(true)?;
        if let Some(p) = all.iter().find(|p| p.name == given) {
            return Ok(p.clone());
        }
        let hits: Vec<&Project> = all
            .iter()
            .filter(|p| p.name.contains(given) || p.id.contains(given))
            .collect();
        match hits.len() {
            0 => Err(Error::store(format!("找不到项目：{given}"))),
            1 => Ok(hits[0].clone()),
            _ => Err(Error::store(format!("「{given}」命中多个项目，请写长一点"))),
        }
    }

    /// 工作目录所属项目：`root_dir` 覆盖该目录的项目里取**最长**那个
    /// （嵌套目录时最具体的胜出）。目录不属于任何项目 → None。
    pub fn project_by_dir(&self, dir: &std::path::Path) -> Result<Option<Project>> {
        // 两端都走同一个规范化（符号链接 / `/var`→`/private/var`），否则同一
        // 目录会被判成两个而归属失败。
        let dir = crate::project::canonical_dir(dir);
        let mut hit: Option<Project> = None;
        for p in self.project_list(false)? {
            if !crate::project::root_covers(std::path::Path::new(&p.root_dir), &dir) {
                continue;
            }
            let better = hit
                .as_ref()
                .map(|h| p.root_dir.len() > h.root_dir.len())
                .unwrap_or(true);
            if better {
                hit = Some(p);
            }
        }
        Ok(hit)
    }

    /// 归档（软删，保留任务与文档；归档后不再参与按目录归属）。
    pub fn project_archive(&self, id: &str) -> Result<Project> {
        let now = crate::util::now_ms();
        self.with(|conn| {
            let n = conn.execute(
                "UPDATE projects SET archived_at = ?2, updated_at = ?2
                 WHERE id = ?1 AND archived_at IS NULL",
                params![id, now],
            )?;
            if n == 0 {
                return Err(Error::store(format!("项目不存在或已归档：{id}")));
            }
            Ok(())
        })?;
        self.project_get(id)?
            .ok_or_else(|| Error::store(format!("项目不存在：{id}")))
    }

    /// 项目任务数（看板与列表用）。
    pub fn project_task_count(&self, project_id: &str) -> Result<u64> {
        self.with(|conn| {
            let n: i64 = conn.query_row(
                "SELECT COUNT(*) FROM tasks WHERE project_id = ?1",
                params![project_id],
                |r| r.get(0),
            )?;
            Ok(n as u64)
        })
    }

    /// 项目看板：该项目下的任务（按创建时间从新到旧）。
    pub fn project_tasks(&self, project_id: &str, limit: Option<usize>) -> Result<Vec<Task>> {
        self.with(|conn| {
            let sql = match limit {
                Some(n) => format!(
                    "SELECT {TASK_COLUMNS} FROM tasks WHERE project_id = ?1
                     ORDER BY created_at DESC LIMIT {n}"
                ),
                None => format!(
                    "SELECT {TASK_COLUMNS} FROM tasks WHERE project_id = ?1
                     ORDER BY created_at DESC"
                ),
            };
            let mut stmt = conn.prepare(&sql)?;
            let rows = stmt
                .query_map(params![project_id], Self::task_from_row)?
                .collect::<std::result::Result<Vec<_>, _>>()?;
            Ok(rows)
        })
    }

    /// 把任务挂到项目（`None` = 移出项目）。
    pub fn set_task_project(&self, task_id: &str, project_id: Option<&str>) -> Result<()> {
        if let Some(pid) = project_id {
            if self.project_get(pid)?.is_none() {
                return Err(Error::store(format!("项目不存在：{pid}")));
            }
        }
        self.with(|conn| {
            let n = conn.execute(
                "UPDATE tasks SET project_id = ?2, updated_at = ?3 WHERE id = ?1",
                params![task_id, project_id, crate::util::now_ms()],
            )?;
            if n == 0 {
                return Err(Error::store(format!("任务不存在：{task_id}")));
            }
            Ok(())
        })
    }

    /// 写一条共享上下文文档（同标题即覆盖，id 不变——是「同一份文档」）。
    /// 正文按 `PROJECT_DOC_MAX_CHARS` 守门：注入无裁剪，超限拒绝写入。
    pub fn project_doc_set(&self, project_id: &str, title: &str, body: &str) -> Result<ProjectDoc> {
        let title = title.trim();
        if title.is_empty() {
            return Err(Error::store("文档标题不能为空"));
        }
        if self.project_get(project_id)?.is_none() {
            return Err(Error::store(format!("项目不存在：{project_id}")));
        }
        let body = body.trim_end();
        if body.chars().count() > Self::PROJECT_DOC_MAX_CHARS {
            return Err(Error::store(format!(
                "文档「{title}」超过 {} 字上限；请拆分或精简",
                Self::PROJECT_DOC_MAX_CHARS
            )));
        }
        let now = crate::util::now_ms();
        let id = uuid::Uuid::now_v7().to_string();
        self.with(|conn| {
            conn.execute(
                "INSERT INTO project_docs (id,project_id,title,body,updated_at)
                 VALUES (?1,?2,?3,?4,?5)
                 ON CONFLICT(project_id,title) DO UPDATE SET
                     body = excluded.body,
                     updated_at = excluded.updated_at",
                params![id, project_id, title, body, now],
            )?;
            Ok(())
        })?;
        self.project_doc_get(project_id, title)?
            .ok_or_else(|| Error::store("文档写入后读不回"))
    }

    pub fn project_doc_get(&self, project_id: &str, title: &str) -> Result<Option<ProjectDoc>> {
        self.with(|conn| {
            conn.query_row(
                "SELECT id,project_id,title,body,updated_at
                 FROM project_docs WHERE project_id = ?1 AND title = ?2",
                params![project_id, title],
                |r| {
                    Ok(ProjectDoc {
                        id: r.get(0)?,
                        project_id: r.get(1)?,
                        title: r.get(2)?,
                        body: r.get(3)?,
                        updated_at: r.get(4)?,
                    })
                },
            )
            .optional()
            .map_err(Into::into)
        })
    }

    /// 项目全部文档（按更新时间从新到旧）。
    pub fn project_doc_list(&self, project_id: &str) -> Result<Vec<ProjectDoc>> {
        self.with(|conn| {
            let mut stmt = conn.prepare(
                "SELECT id,project_id,title,body,updated_at
                 FROM project_docs WHERE project_id = ?1 ORDER BY updated_at DESC",
            )?;
            let rows = stmt
                .query_map(params![project_id], |r| {
                    Ok(ProjectDoc {
                        id: r.get(0)?,
                        project_id: r.get(1)?,
                        title: r.get(2)?,
                        body: r.get(3)?,
                        updated_at: r.get(4)?,
                    })
                })?
                .collect::<std::result::Result<Vec<_>, _>>()?;
            Ok(rows)
        })
    }

    /// 删一条文档（硬删；返回是否真的删掉了）。
    pub fn project_doc_remove(&self, project_id: &str, title: &str) -> Result<bool> {
        self.with(|conn| {
            let n = conn.execute(
                "DELETE FROM project_docs WHERE project_id = ?1 AND title = ?2",
                params![project_id, title],
            )?;
            Ok(n > 0)
        })
    }

    fn project_from_row(r: &rusqlite::Row<'_>) -> rusqlite::Result<Project> {
        Ok(Project {
            id: r.get(0)?,
            name: r.get(1)?,
            root_dir: r.get(2)?,
            created_at: r.get(3)?,
            updated_at: r.get(4)?,
            archived_at: r.get(5)?,
        })
    }

    // ---------- 任务依赖 DAG（P3.2）----------

    /// 加一条依赖边。环检测：child 的祖先链（沿 parent 反向）若包含 parent
    /// 则成环，拒绝。子任务必须已存在。
    pub fn add_task_dep(
        &self,
        parent_id: &str,
        child_id: &str,
        kind: &str,
        now_ms: i64,
    ) -> Result<()> {
        if parent_id == child_id {
            return Err(Error::store("自依赖即环"));
        }
        self.with_mut(|conn| {
            let tx = conn.transaction()?;
            // 子任务必须存在。
            let child_exists: i64 = tx.query_row(
                "SELECT COUNT(*) FROM tasks WHERE id = ?1",
                params![child_id],
                |r| r.get(0),
            )?;
            if child_exists == 0 {
                return Err(Error::store(format!("子任务不存在：{child_id}")));
            }
            // 环检测：新边 (parent→child) 成环当且仅当从 child 沿依赖边
            // （child 作为其它边的 parent）可达 parent。BFS 从 child 出发，
            // 沿「id 是 parent_id」的边走 child 方向。
            let mut frontier = vec![child_id.to_string()];
            let mut seen = std::collections::HashSet::from([child_id.to_string()]);
            {
                let mut down =
                    tx.prepare("SELECT child_id FROM task_deps WHERE parent_id = ?1")?;
                while let Some(id) = frontier.pop() {
                    if id == parent_id {
                        return Err(Error::store(format!(
                            "依赖环：{child_id} 的下游已包含 {parent_id}"
                        )));
                    }
                    let deps: Vec<String> = down
                        .query_map(params![id], |r| r.get::<_, String>(0))?
                        .flatten()
                        .collect();
                    for d in deps {
                        if seen.insert(d.clone()) {
                            frontier.push(d);
                        }
                    }
                }
            }
            tx.execute(
                "INSERT INTO task_deps (parent_id, child_id, kind, created_at) VALUES (?1,?2,?3,?4)",
                params![parent_id, child_id, kind, now_ms],
            )?;
            tx.commit()?;
            Ok(())
        })
    }

    /// 某任务的全部子任务（fanout）。
    pub fn task_children(&self, parent_id: &str) -> Result<Vec<String>> {
        self.with(|conn| {
            let mut stmt = conn.prepare(
                "SELECT child_id FROM task_deps WHERE parent_id = ?1 ORDER BY created_at",
            )?;
            let rows = stmt
                .query_map(params![parent_id], |r| r.get::<_, String>(0))?
                .flatten()
                .collect();
            Ok(rows)
        })
    }

    /// 某任务依赖的全部父任务。
    pub fn task_parents(&self, child_id: &str) -> Result<Vec<String>> {
        self.with(|conn| {
            let mut stmt = conn.prepare("SELECT parent_id FROM task_deps WHERE child_id = ?1")?;
            let rows = stmt
                .query_map(params![child_id], |r| r.get::<_, String>(0))?
                .flatten()
                .collect();
            Ok(rows)
        })
    }

    /// 依赖是否全部满足（所有父任务均到达终态；单条 SQL，避免 N+1 查表）。
    pub fn deps_satisfied(&self, child_id: &str) -> Result<bool> {
        self.with(|conn| {
            let has_pending: bool = conn.query_row(
                "SELECT EXISTS(
                     SELECT 1 FROM task_deps d
                     JOIN tasks t ON t.id = d.parent_id
                     WHERE d.child_id = ?1
                       AND t.state NOT IN ('succeeded','failed','cancelled','timed_out','rejected')
                 )",
                params![child_id],
                |r| Ok(r.get::<_, i64>(0)? != 0),
            )?;
            Ok(!has_pending)
        })
    }
    /// 全部参与 DAG 的子任务（出现在 `task_deps.child_id` 的任务）。
    ///
    /// 调度器遍历用：只有「有父依赖」的任务受 DAG 准入约束。
    pub fn list_dep_children(&self) -> Result<Vec<String>> {
        self.with(|conn| {
            let mut stmt =
                conn.prepare("SELECT DISTINCT child_id FROM task_deps ORDER BY created_at")?;
            let rows = stmt
                .query_map([], |r| r.get::<_, String>(0))?
                .flatten()
                .collect();
            Ok(rows)
        })
    }

    /// 心跳：刷新设备活跃时间。设备不存在（已删除/已撤销）返回 false。
    /// 心跳是控制面的设备在线判定依据（PRD §6.1）；不鉴权设备身份之外的
    /// 任何东西。
    pub fn heartbeat_device(&self, id: &str, now_ms: i64) -> Result<bool> {
        self.with(|conn| {
            Ok(conn.execute(
                "UPDATE devices SET last_seen = ?1 WHERE id = ?2 AND revoked_at IS NULL",
                params![now_ms, id],
            )? > 0)
        })
    }

    /// 设置/轮换设备公钥（Ed25519 hex）。设备不存在返回 false。
    pub fn set_device_pubkey(&self, id: &str, pubkey_hex: &str) -> Result<bool> {
        self.with(|conn| {
            Ok(conn.execute(
                "UPDATE devices SET device_pubkey = ?1 WHERE id = ?2 AND revoked_at IS NULL",
                params![pubkey_hex, id],
            )? > 0)
        })
    }

    pub fn revoke_device(&self, id: &str, revoked_at: i64) -> Result<()> {
        self.with(|conn| {
            conn.execute(
                "UPDATE devices SET revoked_at = ?2 WHERE id = ?1 AND revoked_at IS NULL",
                params![id, revoked_at],
            )?;
            Ok(())
        })
    }

    // ---------- scheduled_tasks（v39）----------

    pub fn list_scheduled_tasks(&self) -> Result<Vec<ScheduledTask>> {
        self.with_read(|conn| {
            let mut stmt = conn.prepare_cached(
                "SELECT id,title,prompt,bot_id,cron_expr,enabled,next_run_at,last_run_at,\
                 last_task_id,created_at,updated_at \
                 FROM scheduled_tasks ORDER BY updated_at DESC",
            )?;
            let rows = stmt
                .query_map([], scheduled_task_from_row)?
                .collect::<rusqlite::Result<Vec<_>>>()?;
            Ok(rows)
        })
    }

    pub fn get_scheduled_task(&self, id: &str) -> Result<Option<ScheduledTask>> {
        self.with(|conn| {
            conn.query_row(
                "SELECT id,title,prompt,bot_id,cron_expr,enabled,next_run_at,last_run_at,\
                 last_task_id,created_at,updated_at \
                 FROM scheduled_tasks WHERE id = ?1",
                params![id],
                scheduled_task_from_row,
            )
            .optional()
            .map_err(Into::into)
        })
    }

    pub fn upsert_scheduled_task(&self, item: &ScheduledTask) -> Result<()> {
        self.with(|conn| {
            conn.execute(
                "INSERT INTO scheduled_tasks \
                 (id,title,prompt,bot_id,cron_expr,enabled,next_run_at,last_run_at,\
                  last_task_id,created_at,updated_at) \
                 VALUES(?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11) \
                 ON CONFLICT(id) DO UPDATE SET \
                 title=excluded.title, prompt=excluded.prompt, bot_id=excluded.bot_id, \
                 cron_expr=excluded.cron_expr, enabled=excluded.enabled, \
                 next_run_at=excluded.next_run_at, updated_at=excluded.updated_at",
                params![
                    item.id,
                    item.title,
                    item.prompt,
                    item.bot_id,
                    item.cron_expr,
                    item.enabled as i64,
                    item.next_run_at,
                    item.last_run_at,
                    item.last_task_id,
                    item.created_at,
                    item.updated_at,
                ],
            )?;
            Ok(())
        })
    }

    pub fn delete_scheduled_task(&self, id: &str) -> Result<bool> {
        self.with(|conn| {
            Ok(conn.execute("DELETE FROM scheduled_tasks WHERE id = ?1", params![id])? > 0)
        })
    }

    pub fn list_due_scheduled_tasks(&self, now_ms: i64) -> Result<Vec<ScheduledTask>> {
        self.with_read(|conn| {
            let mut stmt = conn.prepare_cached(
                "SELECT id,title,prompt,bot_id,cron_expr,enabled,next_run_at,last_run_at,\
                 last_task_id,created_at,updated_at \
                 FROM scheduled_tasks \
                 WHERE enabled = 1 AND next_run_at IS NOT NULL AND next_run_at <= ?1 \
                 ORDER BY next_run_at ASC",
            )?;
            let rows = stmt
                .query_map(params![now_ms], scheduled_task_from_row)?
                .collect::<rusqlite::Result<Vec<_>>>()?;
            Ok(rows)
        })
    }

    pub fn mark_scheduled_task_fired(
        &self,
        id: &str,
        fired_at: i64,
        next_run_at: Option<i64>,
        task_id: &str,
    ) -> Result<()> {
        self.with(|conn| {
            conn.execute(
                "UPDATE scheduled_tasks \
                 SET last_run_at = ?2, next_run_at = ?3, last_task_id = ?4, updated_at = ?2 \
                 WHERE id = ?1",
                params![id, fired_at, next_run_at, task_id],
            )?;
            Ok(())
        })
    }
}

/// 在给定事务里写入一条事件（`seq` 取该任务当前最大值 + 1）。
///
/// 单一写入点：`append_events` / `insert_task` / `transition` 都经由这里，
/// 保证事件表与 tasks.seq 的更新永远成对、且与业务写同事务。
fn insert_event_on_tx(
    tx: &rusqlite::Transaction<'_>,
    task_id: &str,
    kind: &EventKind,
) -> Result<TaskEvent> {
    let payload = serde_json::to_string(kind)?;
    let type_name = kind.kind_name();
    let seq: i64 = tx
        .query_row(
            "SELECT COALESCE(MAX(seq), 0) + 1 FROM task_events WHERE task_id = ?1",
            params![task_id],
            |r| r.get(0),
        )
        .unwrap_or(1);
    let event_id = uuid::Uuid::now_v7().to_string();
    let now = chrono::Utc::now().timestamp_millis();
    tx.execute(
        "INSERT INTO task_events (event_id,task_id,seq,kind,payload,schema_version,created_at)
         VALUES (?1,?2,?3,?4,?5,?6,?7)",
        params![
            event_id,
            task_id,
            seq,
            type_name,
            payload,
            TaskEvent::SCHEMA_VERSION as i64,
            now
        ],
    )?;
    tx.execute(
        "UPDATE tasks SET seq = ?2 WHERE id = ?1",
        params![task_id, seq],
    )?;
    Ok(TaskEvent {
        event_id,
        task_id: task_id.to_string(),
        seq: seq as u64,
        created_at: now,
        schema_version: TaskEvent::SCHEMA_VERSION,
        kind: kind.clone(),
    })
}

#[cfg(test)]
mod consistency_tests {
    use super::*;
    use crate::runtime::task::{EventKind, Task, TaskState};

    // 专项用例：NFR-REL-2（任务一致性）——事件序号单调、非法转移不落库、
    // 合法转移与事件同事务。

    #[test]
    fn event_seq_is_monotonic_and_resumable() {
        let store = Store::in_memory().expect("memory store");
        let task = Task::new("t", "p");
        store.insert_task(&task).expect("insert");
        for _ in 0..3 {
            store
                .append_event(&task.id, EventKind::Note { text: "x".into() })
                .expect("event");
        }
        let all = store.events(&task.id, None, None).expect("events");
        let seqs: Vec<u64> = all.iter().map(|e| e.seq).collect();
        // 建任务本身写 task_created（seq 1），之后三条 note 连续递增。
        assert_eq!(
            seqs,
            (1..=seqs.len() as u64).collect::<Vec<_>>(),
            "序号必须连续单调"
        );
        assert_eq!(seqs.len(), 4, "task_created + 3 条 note");
        // 续传语义：after=1 只给之后的事件（不丢不重）。
        let rest = store.events(&task.id, Some(1), None).expect("events");
        assert_eq!(
            rest.iter().map(|e| e.seq).collect::<Vec<_>>(),
            vec![2, 3, 4]
        );
    }

    #[test]
    fn illegal_transition_is_rejected_and_not_persisted() {
        let store = Store::in_memory().expect("memory store");
        let task = Task::new("t", "p");
        store.insert_task(&task).expect("insert");

        // queued → succeeded：非法，必须报错。
        assert!(store.transition(&task.id, TaskState::Succeeded).is_err());
        let after = store.get_task(&task.id).expect("get").expect("exists");
        assert_eq!(after.state, TaskState::Queued, "非法转移不得改状态");
        // 事件也只有建任务那一条（未写 StateChanged）。
        let events = store.events(&task.id, None, None).expect("events");
        assert!(
            events
                .iter()
                .all(|e| !matches!(e.kind, EventKind::StateChanged { .. })),
            "非法转移不得写审计事件"
        );

        // 合法链：queued → running → waiting_approval。
        store.transition(&task.id, TaskState::Running).expect("run");
        store
            .transition(&task.id, TaskState::WaitingApproval)
            .expect("gate");
        let after = store.get_task(&task.id).expect("get").expect("exists");
        assert_eq!(after.state, TaskState::WaitingApproval);
        let events = store.events(&task.id, None, None).expect("events");
        let changes = events
            .iter()
            .filter(|e| matches!(e.kind, EventKind::StateChanged { .. }))
            .count();
        assert_eq!(changes, 2, "每次合法转移一条 StateChanged");
    }

    #[test]
    fn task_seq_tracks_last_event() {
        let store = Store::in_memory().expect("memory store");
        let task = Task::new("t", "p");
        store.insert_task(&task).expect("insert");
        store
            .append_event(&task.id, EventKind::Note { text: "a".into() })
            .expect("e1");
        store
            .append_event(&task.id, EventKind::Note { text: "b".into() })
            .expect("e2");
        let after = store.get_task(&task.id).expect("get").expect("exists");
        let events = store.events(&task.id, None, None).expect("events");
        assert_eq!(
            after.seq,
            events.last().expect("event").seq,
            "tasks.seq 跟事件"
        );
    }

    #[test]
    fn last_activity_skips_state_changes() {
        let store = Store::in_memory().expect("memory store");
        let task = Task::new("t", "p");
        store.insert_task(&task).expect("insert");
        store
            .append_event(
                &task.id,
                EventKind::ToolStarted {
                    tool: "read".into(),
                    idempotency_key: "k".into(),
                    params_hash: "h".into(),
                },
            )
            .expect("started");
        store
            .append_event(
                &task.id,
                EventKind::ToolFinished {
                    tool: "read".into(),
                    ok: true,
                    idempotency_key: "k".into(),
                },
            )
            .expect("finished");
        // 更晚的状态事件不是「在做什么」，活动行仍是最后一个工具步骤。
        store
            .append_event(
                &task.id,
                EventKind::StateChanged {
                    from: TaskState::Queued,
                    to: TaskState::Running,
                },
            )
            .expect("state");
        let e = store.last_activity(&task.id).expect("query").expect("some");
        assert!(matches!(e.kind, EventKind::ToolFinished { .. }));
        // 没有工具 / 审批事件的任务 = 没有活动行。
        let other = Task::new("t2", "p2");
        store.insert_task(&other).expect("insert");
        assert!(store.last_activity(&other.id).expect("query").is_none());
    }

    #[test]
    fn transition_on_missing_task_is_error() {
        let store = Store::in_memory().expect("memory store");
        assert!(store.transition("no_such", TaskState::Running).is_err());
    }
}

#[cfg(test)]
mod device_tests {
    use super::*;

    // PI-3（NFR-SEC-1）：撤销即时生效——旧票据立刻失效（换票与验票都拒绝）。
    #[test]
    fn revoked_device_ticket_is_rejected_immediately() {
        let store = Store::in_memory().expect("store");
        let (record, secret) = crate::device::register("测试设备", 1_000);
        store
            .insert_device(
                &record.id,
                &record.name,
                &record.secret_hash,
                record.created_at,
            )
            .expect("insert");
        assert!(store
            .get_device(&record.id)
            .expect("get")
            .expect("exists")
            .active());
        store.revoke_device(&record.id, 2_000).expect("revoke");
        let after = store.get_device(&record.id).expect("get").expect("exists");
        assert!(!after.active(), "撤销后必须立即不活跃");
        assert_eq!(after.revoked_at, Some(2_000), "撤销时间戳落库");
        // 凭据校验链路（Runtime::ticket_for_device 会用 active() 拦截）。
        assert!(crate::device::verify_secret(&after, &secret));
        assert!(!after.active(), "撤销与凭据无关：凭据对也不放行");
    }
}

#[cfg(test)]
mod model_profile_tests {
    use super::*;

    #[test]
    fn model_profile_round_trips_imported_context_window() {
        let store = Store::in_memory().expect("memory store");
        store
            .upsert_model_profile(&crate::model::ModelProfile {
                id: "pi:big".into(),
                provider: "openai-compatible".into(),
                model: "big-model".into(),
                base_url: Some("https://gw.example/v1".into()),
                label: Some("Big".into()),
                context_window: Some(1_000_000),
                created_at: 1_700_000_000_000,
            })
            .expect("upsert");

        let listed = store.list_model_profiles().expect("list");
        assert_eq!(listed.len(), 1);
        assert_eq!(listed[0].context_window, Some(1_000_000));
        assert_eq!(
            store
                .get_model_profile("pi:big")
                .expect("get")
                .expect("row")
                .context_window,
            Some(1_000_000)
        );
    }

    #[test]
    fn reimport_without_window_keeps_known_window() {
        let store = Store::in_memory().expect("memory store");
        let mut p = crate::model::ModelProfile {
            id: "pi:big".into(),
            provider: "openai-compatible".into(),
            model: "big-model".into(),
            base_url: None,
            label: None,
            context_window: Some(1_000_000),
            created_at: 1,
        };
        store.upsert_model_profile(&p).expect("first");
        p.context_window = None;
        store.upsert_model_profile(&p).expect("second");
        assert_eq!(
            store
                .get_model_profile("pi:big")
                .expect("get")
                .expect("row")
                .context_window,
            Some(1_000_000)
        );
    }
}

#[cfg(test)]
mod usage_tests {
    use super::*;

    #[test]
    fn chat_pseudo_task_is_counted_for_its_bot() {
        let store = Store::in_memory().expect("memory store");
        store
            .record_usage(
                "chat:b1",
                "openai-compatible",
                "big-model",
                900_000,
                100,
                0,
                0,
                900_100,
                0.01,
                1_000_000,
                1_700_000_000_000,
            )
            .expect("usage");
        // 不带 chat 伪 id：只按任务标题前缀，聊天行不应混进来。
        assert!(store
            .usage_context_recent(12, Some("bot:b1:"), None)
            .expect("ctx")
            .is_empty());
        let ctx = store
            .usage_context_recent(12, Some("bot:b1:"), Some("chat:b1"))
            .expect("ctx");
        assert_eq!(ctx.len(), 1);
        assert_eq!(ctx[0].context_window, Some(1_000_000));
        let daily = store
            .usage_daily(0, Some("bot:b1:"), Some("chat:b1"))
            .expect("daily");
        assert_eq!(daily.iter().map(|d| d.calls).sum::<u64>(), 1);
    }

    #[test]
    fn backfill_fills_only_missing_windows_for_the_model() {
        let store = Store::in_memory().expect("memory store");
        for (model, window, at) in [
            ("big-model", 0, 1_700_000_000_000),
            ("other-model", 0, 1_700_000_001_000),
        ] {
            store
                .record_usage(
                    "chat:b1",
                    "openai-compatible",
                    model,
                    100,
                    10,
                    0,
                    0,
                    110,
                    0.0,
                    window,
                    at,
                )
                .expect("usage");
        }
        store
            .backfill_usage_context_window("big-model", 1_000_000)
            .expect("backfill");
        let rows = store.usage_context_recent(12, None, None).expect("ctx");
        assert_eq!(rows.len(), 2);
        assert!(rows
            .iter()
            .any(|r| r.model == "big-model" && r.context_window == Some(1_000_000)));
        assert!(rows
            .iter()
            .any(|r| r.model == "other-model" && r.context_window.is_none()));
    }

    #[test]
    fn usage_summary_aggregates_by_model_and_since() {
        let store = Store::in_memory().expect("memory store");
        let now = 1_700_000_000_000i64;
        store
            .record_usage(
                "t1",
                "anthropic",
                "claude",
                100,
                50,
                10,
                0,
                150,
                0.0015,
                200_000,
                now,
            )
            .expect("u1");
        store
            .record_usage(
                "t2",
                "anthropic",
                "claude",
                200,
                100,
                20,
                0,
                300,
                0.003,
                200_000,
                now - 1000,
            )
            .expect("u2");
        store
            .record_usage(
                "t3",
                "faux",
                "faux-1",
                5,
                5,
                0,
                0,
                10,
                0.0,
                0,
                now - 2_000_000_000,
            )
            .expect("u3");

        let rows = store.usage_summary(now - 3_600_000).expect("summary");
        // 旧记录（2023 年量级）被 since 过滤：只剩 anthropic 一组。
        assert_eq!(rows.len(), 1, "{rows:?}");
        let r = &rows[0];
        assert_eq!(
            (r.provider.as_str(), r.model.as_str()),
            ("anthropic", "claude")
        );
        assert_eq!(r.calls, 2);
        assert_eq!(r.input, 300);
        assert_eq!(r.output, 150);
        assert_eq!(r.total, 450);
        assert!((r.cost_usd - 0.0045).abs() < 1e-9, "成本按调用求和");

        // 全量窗口把 faux 也算进来（按成本降序）。
        let all = store.usage_summary(i64::MIN).expect("all");
        assert_eq!(all.len(), 2);
        assert_eq!(all[0].provider, "anthropic");
        assert_eq!(all[1].provider, "faux");

        // 上下文快照带该次模型的真实窗口；窗口未知（0）落 NULL，展示侧回落缺省。
        let ctx = store.usage_context_recent(12, None, None).expect("ctx");
        assert_eq!(ctx.len(), 3);
        assert_eq!(ctx[0].context_window, Some(200_000));
        assert_eq!(
            ctx.iter()
                .find(|r| r.model == "faux-1")
                .and_then(|r| r.context_window),
            None
        );
    }
}

#[cfg(test)]
mod gap_tests {
    use super::*;
    use crate::policy::{Action, Risk};

    // G-4：已过期的 pending 审批不再被复用。
    #[test]
    fn expired_pending_is_not_reused() {
        let store = Store::in_memory().expect("store");
        let svc = crate::approval::Service::new(store.clone());
        let a = Action::new(
            "shell.exec",
            "echo g4",
            serde_json::json!({"command":"echo g4"}),
        );
        let now = crate::util::now_ms();
        let old = svc
            .request("t-g4", &a, Risk::R2, now - 3_600_000)
            .expect("old");
        // 1 小时前创建（TTL 15 分钟）→ 过期：再请求必须新建一条。
        let fresh = svc.request("t-g4", &a, Risk::R2, now).expect("fresh");
        assert_ne!(old.id, fresh.id, "过期 pending 不得复用");
        // 未过期时复用之（同绑定）。
        let again = svc.request("t-g4", &a, Risk::R2, now + 1).expect("again");
        assert_eq!(fresh.id, again.id);
    }

    // G-5：步号随每次工具调用递增（幂等键的步维度）。
    #[test]
    fn step_seq_increments() {
        let store = Store::in_memory().expect("store");
        let task = crate::runtime::task::Task::new("t", "p");
        store.insert_task(&task).expect("insert");
        assert_eq!(store.bump_step_seq(&task.id).expect("b1"), 1);
        assert_eq!(store.bump_step_seq(&task.id).expect("b2"), 2);
        let after = store.get_task(&task.id).expect("get").expect("exists");
        assert_eq!(after.step_seq, 2, "步号持久化");
    }
}

#[cfg(test)]
mod chat_feed_tests {
    use super::*;

    // 对话 feed 拉取口径：快照（after ≤ 0）回**最近** limit 条且升序输出，
    // 增量（after > 0）只给之后的行——桌面桥的 `?limit=50` 靠前者，
    // 正序截断会让会话超过 limit 后壳永远看不到新回复（P1.40）。
    fn seed_assistant_rows(store: &Store, bot: &str, n: usize) -> Vec<i64> {
        (1..=n)
            .map(|i| {
                store
                    .insert_chat_message(
                        bot,
                        "assistant",
                        &format!("回复 {i}"),
                        None,
                        i as i64 * 1000,
                    )
                    .expect("insert")
            })
            .collect()
    }

    #[test]
    fn snapshot_returns_latest_window_in_ascending_order() {
        let store = Store::in_memory().expect("store");
        let seqs = seed_assistant_rows(&store, "bot-a", 8);

        // after=0 + limit=3：必须是**最新** 3 条（seq 6,7,8），且升序输出。
        let rows = store
            .chat_assistant_since(Some("bot-a"), 0, 3)
            .expect("rows");
        let got: Vec<i64> = rows.iter().map(|r| r.seq).collect();
        assert_eq!(
            got,
            vec![seqs[5], seqs[6], seqs[7]],
            "快照取最新窗口并正序输出"
        );
        assert_eq!(rows[0].text, "回复 6");
        assert_eq!(rows[2].text, "回复 8");

        // 无 after 传 None 同口径（API 的快照拉取形态）。
        let rows = store.chat_assistant_since(None, 0, 2).expect("rows");
        let got: Vec<i64> = rows.iter().map(|r| r.seq).collect();
        assert_eq!(got, vec![seqs[6], seqs[7]]);
    }

    #[test]
    fn incremental_after_returns_rows_strictly_after_cursor() {
        let store = Store::in_memory().expect("store");
        let seqs = seed_assistant_rows(&store, "bot-a", 5);

        // 增量语义：after = 第 3 条 → 只回第 4、5 条（正序），不回头。
        let rows = store
            .chat_assistant_since(Some("bot-a"), seqs[2], 50)
            .expect("rows");
        let got: Vec<i64> = rows.iter().map(|r| r.seq).collect();
        assert_eq!(got, vec![seqs[3], seqs[4]]);

        // limit 不改变增量起点，只截长度。
        let rows = store
            .chat_assistant_since(Some("bot-a"), seqs[0], 2)
            .expect("rows");
        assert_eq!(rows.len(), 2);
        assert_eq!(rows[0].seq, seqs[1]);
    }

    #[test]
    fn snapshot_and_incremental_are_scoped_per_bot() {
        let store = Store::in_memory().expect("store");
        let a = seed_assistant_rows(&store, "bot-a", 4);
        let b = seed_assistant_rows(&store, "bot-b", 2);

        // 快照按 bot 过滤：bot-b 只有自己的 2 条，不混入 bot-a 的 4 条。
        let rows = store
            .chat_assistant_since(Some("bot-b"), 0, 10)
            .expect("rows");
        assert_eq!(rows.len(), 2);
        assert!(rows.iter().all(|r| r.bot_id == "bot-b"));
        assert_eq!(rows.last().expect("last").seq, b[1]);

        // 增量游标是全局 seq：从 bot-a 第 2 行之后拉 bot-a，bot-b 的两行
        // （seq 更大）必须被 bot 过滤掉，不混入。
        let rows = store
            .chat_assistant_since(Some("bot-a"), a[1], 10)
            .expect("rows");
        let got: Vec<i64> = rows.iter().map(|r| r.seq).collect();
        assert_eq!(got, vec![a[2], a[3]], "增量按全局 seq 游标走且按 bot 过滤");
    }

    #[test]
    fn delete_chat_messages_supports_single_batch_and_bot_isolation() {
        let store = Store::in_memory().expect("store");
        let a = seed_assistant_rows(&store, "bot-a", 4);
        let b = seed_assistant_rows(&store, "bot-b", 2);

        // 单条删除
        assert_eq!(
            store
                .delete_chat_messages("bot-a", &[a[1]])
                .expect("single"),
            1
        );
        // 跨助理隔离 + 重复 seq 去重 + 批量删除
        assert_eq!(
            store
                .delete_chat_messages("bot-a", &[a[0], a[0], a[3], b[0], 9999])
                .expect("batch"),
            2
        );
        let rem_a: Vec<i64> = store
            .recent_chat_messages("bot-a", 20)
            .expect("rem_a")
            .into_iter()
            .map(|r| r.seq)
            .collect();
        assert_eq!(rem_a, vec![a[2]]);
        let rem_b: Vec<i64> = store
            .recent_chat_messages("bot-b", 20)
            .expect("rem_b")
            .into_iter()
            .map(|r| r.seq)
            .collect();
        assert_eq!(rem_b, b, "其他助理的消息不受影响");
    }

    #[test]
    fn delete_chat_messages_after_purges_subsequent_rows_only() {
        let store = Store::in_memory().expect("store");
        let a = seed_assistant_rows(&store, "bot-a", 4);
        let b = seed_assistant_rows(&store, "bot-b", 2);

        assert_eq!(
            store
                .delete_chat_messages_after("bot-a", a[1])
                .expect("after"),
            2
        );
        let rem_a: Vec<i64> = store
            .recent_chat_messages("bot-a", 20)
            .expect("rem_a")
            .into_iter()
            .map(|r| r.seq)
            .collect();
        assert_eq!(rem_a, vec![a[0], a[1]]);
        let rem_b: Vec<i64> = store
            .recent_chat_messages("bot-b", 20)
            .expect("rem_b")
            .into_iter()
            .map(|r| r.seq)
            .collect();
        assert_eq!(rem_b, b, "其他助理的消息不受影响");
    }
}

#[cfg(test)]
mod permission_tests {
    use super::*;

    // NFR-PRIV-1：数据文件只给本用户（任务正文/设备凭据哈希都在库里）。
    #[cfg(unix)]
    #[test]
    fn db_file_is_owner_only() {
        use std::os::unix::fs::PermissionsExt;
        let dir =
            std::env::temp_dir().join(format!("pally-perm-{}", uuid::Uuid::now_v7().simple()));
        std::fs::create_dir_all(&dir).expect("dir");
        let path = dir.join("pally.db");
        let _store = Store::open(&path).expect("open");
        let mode = std::fs::metadata(&path).expect("meta").permissions().mode() & 0o777;
        assert_eq!(mode, 0o600, "pally.db 必须是 0600，实际 {mode:o}");
        let _ = std::fs::remove_dir_all(&dir);
    }
}

#[cfg(test)]
mod dag_tests {
    use super::*;
    use crate::runtime::task::Task;

    // P3.2：依赖 DAG——环检测、依赖满足、查询。

    fn task(store: &Store, title: &str) -> String {
        let t = Task::new(title, "p");
        store.insert_task(&t).expect("insert");
        t.id
    }

    #[test]
    fn self_dep_and_cycle_are_rejected() {
        let store = Store::in_memory().expect("store");
        let a = task(&store, "A");
        let b = task(&store, "B");
        let c = task(&store, "C");
        let now = 1_000;
        store.add_task_dep(&a, &b, "fanout", now).expect("a→b");
        store.add_task_dep(&b, &c, "fanout", now).expect("b→c");
        // 自依赖。
        assert!(store.add_task_dep(&a, &a, "fanout", now).is_err());
        // c → a 成环（a 已是 c 的祖先）。
        assert!(store.add_task_dep(&c, &a, "fanout", now).is_err());
        // 不存在子任务。
        assert!(store.add_task_dep(&a, "no_such", "fanout", now).is_err());
    }

    #[test]
    fn deps_satisfied_tracks_terminal_parents() {
        let store = Store::in_memory().expect("store");
        let a = task(&store, "A");
        let b = task(&store, "B");
        let c = task(&store, "C");
        store.add_task_dep(&a, &c, "join", 1_000).expect("a→c");
        store.add_task_dep(&b, &c, "join", 1_000).expect("b→c");

        // A、B 初始 queued（非终态）→ 未满足。
        assert!(!store.deps_satisfied(&c).expect("check"));
        // A → succeeded（终态）。
        store
            .transition(&a, crate::runtime::task::TaskState::Running)
            .expect("a run");
        store
            .transition(&a, crate::runtime::task::TaskState::Succeeded)
            .expect("a done");
        assert!(!store.deps_satisfied(&c).expect("check"), "B 仍未完成");
        // B → succeeded → 满足。
        store
            .transition(&b, crate::runtime::task::TaskState::Running)
            .expect("b run");
        store
            .transition(&b, crate::runtime::task::TaskState::Succeeded)
            .expect("b done");
        assert!(store.deps_satisfied(&c).expect("check"));
    }

    #[test]
    fn children_and_parents_queries() {
        let store = Store::in_memory().expect("store");
        let a = task(&store, "A");
        let b = task(&store, "B");
        let c = task(&store, "C");
        store.add_task_dep(&a, &b, "fanout", 1_000).expect("a→b");
        store.add_task_dep(&a, &c, "fanout", 1_000).expect("a→c");
        let mut children = store.task_children(&a).expect("children");
        children.sort();
        assert_eq!(children, vec![b.clone(), c]);
        assert_eq!(store.task_parents(&b).expect("parents"), vec![a]);
    }
}

#[cfg(test)]
#[cfg(test)]
mod sync_latest_tests {
    use crate::runtime::task::Task;

    /// 探测必须拿**最新**一条：`events_since` 是升序偏移分页，`limit=1` 给的是最旧。
    #[test]
    fn latest_event_id_tracks_the_newest_event() {
        let dir = tempfile::tempdir().expect("tmp");
        let store = super::Store::open(dir.path().join("pally.db")).expect("store");
        assert!(
            store.latest_event_id().expect("empty").is_none(),
            "空库应为 None"
        );

        let t = Task::new("探测", "探测");
        store.insert_task(&t).expect("insert"); // 写入 task_created
        let first = store.latest_event_id().expect("first").expect("有事件");

        store
            .append_event(
                &t.id,
                crate::runtime::task::EventKind::Note { text: "x".into() },
            )
            .expect("append");
        let second = store.latest_event_id().expect("second").expect("有事件");
        assert_ne!(first, second, "追加事件后探测值必须前进");

        // 与真正的末条一致（`events_since` 全量取最后一条）。
        let all = store.events_since(0, 10_000).expect("all");
        assert_eq!(all.last().map(|e| e.event_id.clone()), Some(second));
    }
}

#[cfg(test)]
mod port_tests {
    use super::Store;

    #[test]
    fn import_rejects_newer_schema_snapshot() {
        let dir = tempfile::tempdir().expect("dir");
        let store = Store::open(dir.path().join("pally.db")).expect("store");
        let mut snap = store.export_data().expect("export");
        let v = snap["schema_version"].as_i64().unwrap_or(0);
        snap["schema_version"] = serde_json::json!(v + 1);
        let err = store.import_data(&snap, false).expect_err("应拒绝更新版本");
        assert!(err.to_string().contains("请先升级 pally"), "{err}");
    }

    /// 旧版本快照 + replace：只能替换快照覆盖的表。`projects` / `project_docs`
    /// 是后加的表，旧快照里没有它们，不能被清空（否则重建后「项目归属与共享
    /// 上下文全丢」且无法从快照回填）。
    #[test]
    fn old_snapshot_replace_keeps_newer_tables() {
        let dir = tempfile::tempdir().expect("dir");
        let store = Store::open(dir.path().join("pally.db")).expect("store");
        let project = store.project_create("demo", "/tmp/demo").expect("project");
        store
            .project_doc_set(&project.id, "README", "共享上下文")
            .expect("doc");
        let task = crate::runtime::task::Task::new("t", "p");
        store.insert_task(&task).expect("task");

        // 模拟旧版本快照：版本号更低，且只覆盖 tasks 表。
        let version = store.schema_version().expect("version") - 1;
        let snap = serde_json::json!({
            "schema_version": version,
            "tables": { "tasks": [] },
        });
        store.import_data(&snap, true).expect("import");

        assert_eq!(
            store.count_tasks().expect("count"),
            0,
            "快照覆盖的表仍要被替换"
        );
        assert_eq!(
            store.project_list(true).expect("projects").len(),
            1,
            "旧快照不得清空它不认识的表"
        );
        assert!(
            store
                .project_doc_get(&project.id, "README")
                .expect("doc get")
                .is_some(),
            "项目共享上下文也不能被旧快照清掉"
        );
    }

    /// 快照里的表名直接拼进 SQL：必须存在于本机 schema，否则拒绝（也顺便
    /// 堵住从快照文件注入任意 SQL 的路径）。
    #[test]
    fn import_rejects_unknown_table() {
        let dir = tempfile::tempdir().expect("dir");
        let store = Store::open(dir.path().join("pally.db")).expect("store");
        let snap = serde_json::json!({
            "schema_version": store.schema_version().expect("version"),
            "tables": { "tasks; DROP TABLE tasks": [] },
        });
        let err = store
            .import_data(&snap, true)
            .expect_err("必须拒绝未知表名");
        assert!(err.to_string().contains("不存在"), "{err}");
    }

    /// 导出/导入必须覆盖**联邦与用量**表：漏掉它们，换机后对端/授权/收件箱全丢
    /// （NFR-PORT-1）。这条用例是 2026-11-02 那次遗漏的护栏。
    #[test]
    fn export_import_round_trips_federation_and_usage_tables() {
        let src_dir = tempfile::tempdir().expect("src");
        let dst_dir = tempfile::tempdir().expect("dst");
        let src = Store::open(src_dir.path().join("pally.db")).expect("src store");

        src.upsert_federation_peer(
            "dev_0123456789abcdef0123456789abcdef",
            "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=",
            None,
            1_000,
        )
        .expect("peer");
        src.insert_federation_inbox(
            "fed_x",
            "dev_0123456789abcdef0123456789abcdef",
            1_000,
            9_000,
            "{}",
        )
        .expect("inbox");
        src.record_usage("t1", "faux", "faux", 10, 20, 0, 0, 30, 0.0, 0, 1_000)
            .expect("usage");

        let snap = src.export_data().expect("export");
        let tables = snap["tables"].as_object().expect("tables");
        for t in ["federation_peers", "federation_inbox", "usage_records"] {
            assert!(
                tables
                    .get(t)
                    .and_then(|v| v.as_array())
                    .is_some_and(|a| !a.is_empty()),
                "导出缺表或表为空：{t}"
            );
        }

        let dst = Store::open(dst_dir.path().join("pally.db")).expect("dst store");
        let n = dst.import_data(&snap, true).expect("import");
        assert!(n > 0);
        let snap2 = dst.export_data().expect("re-export");
        for t in ["federation_peers", "federation_inbox", "usage_records"] {
            assert_eq!(
                snap2["tables"][t].as_array().map(|a| a.len()),
                snap["tables"][t].as_array().map(|a| a.len()),
                "{t} 行数应在导入后保持一致"
            );
        }
    }

    /// 导出必须覆盖 schema 里的**全部**业务表：新迁移建表后忘记补 `export_data`
    /// 的 `TABLES` 清单，换机导出就会静默丢数据（联邦表、记忆 / 会话 / 协作 /
    /// 聊天流先后漏过多次）。这条护栏直接对照 sqlite_master 清点，只放行
    /// sqlite 内部表、FTS 虚表及其 shadow 表（索引由正文重建，不随快照走）。
    #[test]
    fn export_covers_all_schema_tables() {
        let store = Store::in_memory().expect("store");
        let snap = store.export_data().expect("export");
        let exported = snap["tables"]
            .as_object()
            .expect("tables")
            .keys()
            .cloned()
            .collect::<Vec<_>>();
        let rows = store
            .with(|conn| {
                let mut stmt = conn.prepare(
                    "SELECT name, sql FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'",
                )?;
                let rows = stmt
                    .query_map([], |r| {
                        Ok((r.get::<_, String>(0)?, r.get::<_, Option<String>>(1)?))
                    })?
                    .collect::<std::result::Result<Vec<_>, _>>()?;
                Ok(rows)
            })
            .expect("schema");
        let virtuals: Vec<&str> = rows
            .iter()
            .filter(|(_, sql)| sql.as_deref().is_some_and(|s| s.contains("VIRTUAL TABLE")))
            .map(|(name, _)| name.as_str())
            .collect();
        for (name, sql) in &rows {
            if sql.as_deref().is_some_and(|s| s.contains("VIRTUAL TABLE")) {
                continue;
            }
            if virtuals.iter().any(|v| name.starts_with(&format!("{v}_"))) {
                continue; // FTS shadow 表：索引由正文重建，不导出也不进清单。
            }
            assert!(
                exported.iter().any(|t| t == name),
                "导出缺表：{name}（新迁移建表要同步补 export_data 的 TABLES 清单）"
            );
        }
    }
}

#[cfg(test)]
mod dag_cycle_tests {
    use super::*;
    use crate::runtime::task::Task;

    fn task(store: &Store, title: &str) -> String {
        let t = Task::new(title, "p");
        store.insert_task(&t).expect("insert");
        t.id
    }

    // 更深的环：a→b, b→c, c→d, 再加 d→a（跨 4 层的环）。
    #[test]
    fn deep_cycle_rejected() {
        let store = Store::in_memory().expect("store");
        let ids: Vec<String> = ["A", "B", "C", "D"]
            .iter()
            .map(|t| task(&store, t))
            .collect();
        let now = 1_000;
        store
            .add_task_dep(&ids[0], &ids[1], "fanout", now)
            .expect("a→b");
        store
            .add_task_dep(&ids[1], &ids[2], "fanout", now)
            .expect("b→c");
        store
            .add_task_dep(&ids[2], &ids[3], "fanout", now)
            .expect("c→d");
        // d→a 成环。
        assert!(store.add_task_dep(&ids[3], &ids[0], "fanout", now).is_err());
        // d→c 也成环（c 已在 d 的下游）。
        assert!(store.add_task_dep(&ids[3], &ids[2], "fanout", now).is_err());
        // 无关新节点不拒。
        let e = task(&store, "E");
        store.add_task_dep(&ids[3], &e, "fanout", now).expect("d→e");
    }
}

#[cfg(test)]
mod notification_tests {
    use super::*;

    #[test]
    fn notifications_dedupe_pending_and_ack() {
        let store = Store::in_memory().expect("memory store");
        let now = 1_700_000_000_000i64;
        assert!(store
            .insert_notification(
                "suggestion:s1",
                "suggestion",
                Some("s1"),
                "新建议",
                "来自 mail",
                now,
            )
            .expect("insert"));
        // 同一 dedupe_key 静默跳过。
        assert!(!store
            .insert_notification(
                "suggestion:s1",
                "suggestion",
                Some("s1"),
                "新建议",
                "来自 mail",
                now + 1,
            )
            .expect("dedupe"));
        let pending = store.pending_notifications(10).expect("pending");
        assert_eq!(pending.len(), 1);
        assert_eq!(pending[0].ref_id.as_deref(), Some("s1"));
        assert_eq!(store.recent_notification_count(now - 1).expect("count"), 1);

        let id = pending[0].id.clone();
        assert_eq!(
            store
                .ack_notifications(std::slice::from_ref(&id), now + 2)
                .expect("ack"),
            1
        );
        assert_eq!(
            store
                .ack_notifications(std::slice::from_ref(&id), now + 3)
                .expect("idempotent"),
            0
        );
        assert!(store.pending_notifications(10).expect("empty").is_empty());
    }
}

#[cfg(test)]
mod collab_assignment_run_migration_tests {
    use super::*;

    fn insert_assignment(conn: &Connection, id: &str, task_id: &str, now: i64) {
        conn.execute(
            "INSERT INTO collab_assignments
             (id,group_id,created_by_user_id,assignee_agent_id,title,status,task_id,preview_id,context_bundle_id,idempotency_key,created_at,updated_at)
             VALUES(?1,'group-v32','owner','agent','title','accepted',?2,'preview','bundle',?3,?4,?4)",
            params![id, task_id, format!("key-{id}"), now],
        )
        .expect("insert v32 assignment");
    }

    #[test]
    fn v32_upgrade_backfills_and_assignment_source_is_unique_and_recoverable() {
        let dir = tempfile::tempdir().expect("tempdir");
        let path = dir.path().join("pally-v32.db");
        {
            let conn = Connection::open(&path).expect("open v32 database");
            conn.pragma_update(None, "foreign_keys", "ON")
                .expect("enable foreign keys");
            for (index, sql) in MIGRATIONS.iter().take(32).enumerate() {
                conn.execute_batch(sql).expect("apply old migration");
                conn.pragma_update(None, "user_version", index as i64 + 1)
                    .expect("advance old schema version");
            }
            conn.execute(
                "INSERT INTO tasks(id,title,prompt,state,created_at,updated_at)
                 VALUES('task-v32','legacy task','prompt','queued',1,1)",
                [],
            )
            .expect("insert v32 task");
            conn.execute(
                "INSERT INTO runs(id,task_id,status,created_at,updated_at)
                 VALUES('run-v32','task-v32','running',1,1)",
                [],
            )
            .expect("insert v32 Run");
            insert_assignment(&conn, "assignment-v32", "task-v32", 1);
            conn.execute(
                "UPDATE collab_assignments SET run_id='run-v32' WHERE id='assignment-v32'",
                [],
            )
            .expect("link legacy assignment");
            insert_assignment(&conn, "assignment-v32-second", "task-v32", 2);
            insert_assignment(&conn, "assignment-v32-third", "task-v32", 3);
        }

        let store = Store::open(&path).expect("upgrade v32 database");
        // 最新迁移版本（MIGRATIONS 长度）；v32 老库 open 后应一路迁到最新。
        assert_eq!(
            store.schema_version().expect("schema version"),
            MIGRATIONS.len() as i64
        );
        let migrated = store
            .with(|conn| {
                conn.query_row(
                    "SELECT run_id,task_id FROM collab_assignment_runs WHERE assignment_id='assignment-v32'",
                    [],
                    |row| Ok((row.get::<_, String>(0)?, row.get::<_, String>(1)?)),
                )
                .map_err(Into::into)
            })
            .expect("backfilled source mapping");
        assert_eq!(migrated, ("run-v32".into(), "task-v32".into()));

        let run = store
            .begin_assignment_run("assignment-v32-second", "task-v32", None)
            .expect("create assignment Run");
        assert_eq!(run.state, RunState::Queued);
        let retried = store
            .begin_assignment_run("assignment-v32-second", "task-v32", None)
            .expect("recover assignment Run");
        assert_eq!(retried.id, run.id);

        store
            .with(|conn| {
                conn.execute(
                    "INSERT INTO runs(id,task_id,status,created_at,updated_at)
                     VALUES('run-v32-other','task-v32','queued',4,4)",
                    [],
                )?;
                let duplicate_assignment = conn.execute(
                    "INSERT INTO collab_assignment_runs(assignment_id,run_id,task_id,created_at)
                     VALUES('assignment-v32','run-v32-other','task-v32',4)",
                    [],
                );
                assert!(duplicate_assignment.is_err(), "assignment_id must be unique");
                let duplicate_run = conn.execute(
                    "INSERT INTO collab_assignment_runs(assignment_id,run_id,task_id,created_at)
                     VALUES('assignment-v32-third','run-v32','task-v32',4)",
                    [],
                );
                assert!(duplicate_run.is_err(), "run_id must be unique");
                let count: i64 = conn.query_row(
                    "SELECT COUNT(*) FROM collab_assignment_runs WHERE assignment_id='assignment-v32-second'",
                    [],
                    |row| row.get(0),
                )?;
                assert_eq!(count, 1);
                Ok(())
            })
            .expect("unique source constraints");
    }
}

pub mod chat_stream;
