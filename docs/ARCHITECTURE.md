# ARCHITECTURE — Slack 客户端与 Agent 协作台结构

| 字段 | 值 |
| --- | --- |
| 文档编号 | PALLY-ARCH |
| 状态 | 生效 |
| 负责 | 系统结构：有哪些部件、边界在哪、谁调谁 |
| 不负责 | 行为约束与验收标准（`PRD.md`）；逐端选型（`TECH_STACK.md`）；逐端点契约（`API_SPEC.md`） |
| 上游 | `PRD.md` §3、§4、§6、§7、§11；ADR-0002、ADR-0003、ADR-0004、ADR-0005、ADR-0006 |
| 下游 | `AGENT_RUNTIME.md`、`API_SPEC.md`、`DATA_MODEL.md`、`ROADMAP.md`、`docs/adr/` |

> 本文只写**结构**（部件、边界、调用关系）；行为约束与验收标准见 `PRD.md`，
> 为什么这样取舍见 `docs/adr/`。三者冲突时，以 `PRD.md` 的需求为准，架构需改。
>
> 状态机定义在 `PRD.md` §4.4，跨 Bot 时序在 `PRD.md` §5.3，本文只引用不复制。

---

## 0. 系统全景

> 一句话：**`apps/ui` 是 MyGo 单二进制桌面壳；`apps/cli` 是同进程业务层；`apps/server` 只做中转。**

```mermaid
flowchart TB
    subgraph DESKTOP["apps/ui —— MyGo 单二进制"]
        UI["原生 ui 控件：会话 / 消息 / Agent 面板"]
        FACADE["pally/cli/app 门面（同进程）"]
        UI --> FACADE
    end

    subgraph CORE["apps/cli —— 业务层（PiG）"]
        C1["Task Scheduler · Event Store · Approval Svc"]
        C2["Agent Loop（PiG）· Model Gateway · Tool Registry"]
        C3["Policy Engine · Audit Log · Secret Store"]
        C4["Slack 用户态 Web API · Bot Socket Mode"]
        STORE["SQLite（本地）· 密钥 OS Keychain"]
        C1 & C2 & C3 & C4 --> STORE
    end

    subgraph RELAY["中转层（apps/server，无业务决策）"]
        CP["控制面：Auth/Account · Device · Billing · 票据"]
        DP["数据面：Durable Objects（WebSocket Relay，仅转发加密帧）"]
    end

    FACADE --- CORE
    CORE <-->|"出站加密长连接"| RELAY
```

Rust 后端与 NSH 宿主已按 ADR-0050 删除；ADR 保留决策历史，本文只描述当前结构。

**四条硬边界**：

1. **业务逻辑边界**：只存在 `apps/cli`。
2. **UI 与业务边界**：UI 只经公开门面调用业务；不导入业务内部包，不判定风险。
3. **本地与云边界**：模型 Key 与正文默认不出本机。
4. **可信与不可信边界**：对方 Bot 内容与下发模块一律按不可信输入处理。

**核心实现原则：复用优先**。MCP、cron、IMAP、CLI 框架等均优先接入成熟开源实现，自身只保留薄粘合层；内建文件 / 进程工具是策略闸门的必需例外。

---

## 1. 仓库结构

| 目录 | 本质 | 说明 |
| --- | --- | --- |
| `apps/cli` | Go Agent Runtime（PiG） | 唯一业务层：`/api/*`、任务状态机、策略、审批、工具闸门、幂等、存储、设备、Relay/E2E、联邦、MCP、A2UI、定时、终端 CLI |
| `apps/ui` | 桌面 UI 壳 | MyGo 原生 `ui` 控件，同进程调用 `pally/cli/app`；零业务逻辑；旧 TSX 源待清理 |
| `apps/gallery` | 组件画廊 | 开发用，不进生产包 |
| `shared/ui` / `shared/components` | TSX 源码 | 迁移期保留；不再进入生产桌面包 |
| `apps/server` | 中转 | 控制面 + Relay；不做业务决策 |

```
Pally/
├── apps/
│   ├── cli/       业务层 + app 门面 + /api/* + cmd/pally
│   ├── ui/        MyGo 桌面壳（单二进制）
│   ├── gallery/   组件画廊（开发用）
│   └── server/    中转层
├── shared/
│   ├── ui/        TSX 真源
│   └── components/ 组件库
└── docs/
    ├── README.md 文档中心
    ├── PRD.md 需求
    ├── ARCHITECTURE.md 本文
    ├── API_SPEC.md / DATA_MODEL.md / PERMISSIONS.md 等专题文档
    └── adr/ 决策历史
```

---

## 2. 桌面壳（MyGo）

[MyGo](https://mygo.run/) 是 Go 桌面框架。生产桌面壳用它的原生 `ui` 包绘制
控件：无 webview、无前端构建链。业务由 `apps/cli/app` 门面在同进程提供。

### 2.1 窗口与状态

- 单窗口三栏：会话侧栏、消息与线程、Agent 协作面板。
- 视图函数只运行一次；状态由信号承载，后台调用经窗口上下文回投主线程。
- 视觉验收由人完成；仓库不做自动截图门禁。

### 2.2 同进程业务边界

- UI 只调用 `pally/cli/app` 的公开 DTO 与动作，不导入业务内部包。
- 任务状态机、策略与审批留在 `apps/cli`；UI 只呈现与采集意图。
- 终端 CLI 与桌面壳共用同一套业务服务；`/api/*` 与回环只服务终端路径。

### 2.3 Slack 双身份

- 用户 token（`xoxp`）：列会话、读历史与线程、以用户身份发消息。
- Bot Socket Mode：实时事件与入站文本；Bot 绑定本地助理后送到界面。
- 两条凭据分别存 OS Keychain、分别撤销；Slack 内容按不可信输入处理。

### 2.4 平台能力

- 窗口、剪贴板、通知、文件对话框与打包由 MyGo 提供。
- 高危动作的裁决仍在本地策略与审批服务；MyGo 只呈现与采集意图。

## 3. `pally` CLI（Go Agent Runtime，`apps/cli`）

> 这是**仓库的主体**。其他目录都是它的前端或中转。
> 它必须能在无 UI、无网络、无 Relay 的情况下独立跑完一个任务。

### 3.1 组件职责

| 组件 | 职责 | 实现来源 | 明确不做 |
| --- | --- | --- | --- |
| 公开门面（`app/`） | 桌面壳同进程调用的任务、审批与通讯入口 | 自研 Go 包 | 不做业务决策 |
| Runtime API | 终端路径的 IPC/HTTP 入口，鉴权与原生专用头 | 自研（仅 loopback） | 不做业务决策 |
| Agent Loop | 规划、调模型、调度工具 | **`octet-agent`**（经 `loop/` 隔离） | 不推进业务状态机、不判定风险 |
| Model Gateway | Provider 适配、超时、用量 | **`octet-ai`**（`AiClient`） | 不持有明文 Key（走 Secret Store） |
| Tool Registry | 工具注册、Schema、内建工具 | 自研注册表 + **`tools::builtin`** 内建工具 | 不直接对外暴露网络入口 |
| MCP 客户端 | 接入用户自装的外部 MCP server（stdio / Streamable HTTP，工具 + `resources` / `prompts`） | 自研（`mcp/`） | 不越过 `tools` 的策略 / 幂等 / 审计 |
| Task Scheduler | 任务编排与 DAG 准入（依赖准入 / 失败传播） | 自研（`apps/cli/internal/tasks/`） | 不做审批；无持久队列与并发限流 |
| 任务状态机 | `queued → … → succeeded` 与审批闸门 | **自研**（`runtime/`） | 不能由 session 替代 |
| Session | 对话与执行记录、崩溃恢复 | **`octet` `Session`** + Pally transcript 侧车 | 不是业务状态 |
| Policy Engine | 风险分级 R0–R3、授权判定 | **自研** | **不由模型驱动** |
| Approval Service | 审批绑定、参数哈希、过期 | **自研** | 不做动作执行 |
| Event Store | 事件持久化、`seq` 单调、schema 版本 | 自研 | 默认不存正文 |
| Connector Host | 外部连接器最小权限访问 | 自研（能力由 `tools/` 承担，无独立目录） | 不越出资源范围 |
| Audit Log | 动作与授权的可回溯记录 | 自研 | 不落密钥与正文 |
| Secret Store | OS Keychain 封装、轮换 | 自研（`keyring`） | 不缓存明文到磁盘 |
| Federation | 跨 Bot 身份、信封、验签、防重放 | 自研（`federation/`） | 不把信封变成工具调用 |

### 3.2 关键调用路径

跨 Bot 共享的端到端时序（本地检测 → 策略判定 → 许可 → E2E 投递 → 双边回执）见
[`PRD.md` §5.3](PRD.md)。本节只记**调用约束**：

- Model Gateway 不得直接调 Tool Registry（必须经过 Policy）。
- 外部事件（主动流水线）不得直接调 Tool Registry（必须先 Policy Check）。
- UI 不得直接改 Task 状态（必须走 Runtime API 与状态机）。
- Model Gateway 与 Policy Engine 是**平行的两条外发路径**：模型只产出意图与参数，
  风险判定由 Policy Engine 独立完成。

### 3.3 任务状态机

状态与转移的**规范定义在 `PRD.md` §4.4**（含 `waiting_approval` 闸门与 `interrupted` 恢复分支），
本文不复制该图。实现侧的三条不变量：

- 非法转移一律拒绝（`TaskState::transition` 报 `IllegalTransition`）；合法转移与 `state_changed` 事件同事务落库。
- `waiting_approval` 不可被跳过或超时自动通过（NFR-REL-2）。
- 重启后处于 `interrupted` 的任务**不自动重放副作用**。

### 3.4 幂等与副作用

| 概念 | 规则 |
| --- | --- |
| 幂等键 | 每个有副作用的工具调用携带稳定幂等键（`task_id` + `step_seq` + `params_hash`，`step_seq` 每次执行前递增） |
| 未知结果 | 不建模为独立状态：调用失败时不记幂等结果，落 `unknown:` 标记；下次同参调用升级为人工确认 |
| 重试 | 无自动重试循环；仅当工具声明可重试时，同参调用照常放行 |
| 外部不可幂等 | 用 `retryable = false` 表达（`mail_*` 与 MCP 外挂工具）；触发人工确认闸门 |

### 3.5 存储

| 数据 | 本地 | 托管（未实现，ADR-0039） |
| --- | --- | --- |
| 任务/事件/审计 | SQLite | D1（Cloudflare，SQLite 方言） |
| 会话正文 | 本地 JSONL（`<data_dir>/sessions/<task_id>.jsonl`，默认不上云） | 可选，按用户开关（未实现） |
| 密钥 | OS Keychain（无 Keychain 时降级为进程内内存） | 托管 Secret 后端（未实现） |
| Schema | 手写 SQL 迁移 + `PRAGMA user_version`（当前 15） | 同（方向，未实现） |

- 库级迁移版本记在 `PRAGMA user_version`，事件表另有 `schema_version` 列；迁移只向前追加，不支持隐式降级。

---

## 4. 契约层（Typed Client API）

> 逐端点契约（传输、鉴权、请求/响应、错误码、版本规则）见 [`API_SPEC.md`](API_SPEC.md)；
> 本节只记结构侧约束。

### 4.1 面向客户端

| 方法族 | 用途 | 风险 |
| --- | --- | --- |
| `conversation.*` | 会话与消息：无端点（会话正文默认只在本地，`API_SPEC.md` §4） | 低 |
| `task.*` | 创建/查询/取消/恢复/放弃任务，DAG 依赖与调度 | 中（写操作） |
| `approval.*` | 列出、批准、拒绝 | **高** |
| `policy.*` | 风险试算（纯预览，不执行、不落审计） | 低（只读判定） |
| `grant.*` | 不新增方法族：授权由 `federation.rule` / `federation.permit` 与审批承担 | —（不新增） |
| `connector.*` | 连接器授权（connect / disconnect）与只读列表；写操作走工具 | 中 |
| `device.*` | 设备注册、列表、撤销、心跳、公钥 | **高** |
| `diagnostics` | 汇总本机服务、Relay、设备配对、连接器与系统权限状态 | 低（只读）；恢复动作由用户主动触发 |
| `auth.ticket` | 换取短期连接票据（凭据即鉴权）；`federation.deliver` 另走对端投递证明 | **高** |
| `secret.*` | 密钥状态/设置/清除（原生专用，永不回明文） | **高** |
| `model.import.*` | 扫描/导入本机模型配置（原生专用，不回传密钥） | **高** |
| `sync.*` | 事件续传：游标查询、ack、最新位置 | 低 |
| `suggest.*` | 主动服务建议的列出与处置（accept 只建任务，不执行） | 中 |
| `federation.*` | 跨 Bot 投递、收件箱、对端与规则 | **高** |
| `usage` / `resources` / `deliverables` | 用量汇总、本机资源只读事实、任务交付文件 | 低（只读） |
| `audit.*` | 审计查询 | 低（只读） |

### 4.2 契约约束

- 所有请求带公共 `RequestMeta`（`schema_version` + 可选 `idempotency_key` + 调用方标识）；同一次用户意图的重试必须复用同一幂等键。
- 审批类接口返回的内容必须包含 `normalized_parameters_hash`，客户端不得自行计算或改写。
- **原生专用接口**：`approval.decide` / `secret.set` / `secret.clear` /
  `device.register|list|revoke|pubkey` / `model.import.scan|apply` / `suggest.decide` /
  `federation.send|share|mark-read|rules|rule/revoke` / `diagnostics.run`
  只接受带 `x-pally-native: 1` 头的请求（缺头返回 `native_only`）；`secret.status` 与
  `device.heartbeat` 只要求普通鉴权。TSX 模块的可达性由宿主
  `grantCapabilities` 保证（无 loopback 网络），这道头是纵深防御。
- 权限中心是 UI 分节（宿主设置桥的 `permissions.*` 操作别名，不是独立 HTTP API），只从 CLI 的设备列表、最小 Federation 规则视图与现存连接器快照读取状态；撤销仍调用原生专用 API。诊断由 CLI 查询持久化 / 运行态事实并把底层异常映射成固定状态文案，宿主只转发请求、UI 只展示结果与用户主动选择的恢复动作；复制报告不得包含凭据或消息内容。未持久化的策略 `Grant` 不得在 UI 伪装成可撤销授权。
- 任何契约变更：升版本或加法追加 → 同步两端类型 → 更新契约快照（由 `apps/cli/internal/` 的类型与契约测试锁定）与 `API_SPEC.md`。

---

## 5. 云侧

### 5.1 控制面（Workers / HonoJS）

| 能力 | 说明 | 不存 |
| --- | --- | --- |
| Auth/Account | 账户与登录态 | 模型 Key |
| Device | 设备注册、公钥、心跳、轮换/撤销 | 会话正文 |
| Permission/Billing | 授权元数据、订阅与配额 | 正文 |
| 连接票据 | 短期票据，用于建立数据面连接 | 长期凭证 |

> **两条路径并存**：`apps/server` 的控制面（D1：`devices` / `kv` 表，设备注册 + `POST /api/auth/ticket`
> 票据签发）已实现并部署到 Cloudflare（Worker `pally-server` + D1 `pally-control`，见 `DEPLOYMENT.md` §5）；`apps/cli` 的 `device/` 模块承载**本地**最小控制面（`pally device …` +
> `POST /api/auth/ticket`），与 server 契约同形。本地路径不经过 server：
> Relay / server 完全不可用时 CLI 本地闭环不降级。

### 5.2 数据面（Durable Objects）

- 每设备一个 `TunnelDO`（反向隧道）；只转发**加密帧**，做限额与背压。
- 连接上下文：`device_id`、`instance_id`、协议版本、`connection_id`、`last_acked_seq`。
- **不是**任务状态存储；Relay 全挂时本地仍可恢复。

### 5.3 数据服务

| 服务 | 用途 | 一致性要求 | 绑定现状 |
| --- | --- | --- | --- |
| D1 | 账户、设备、业务元数据（`devices` / `kv` 两张表） | 强一致（关系型） | `wrangler.toml` 已绑 `DB` |
| R2 | 文件对象 | 最终一致 | 未绑定 |
| KV | 缓存、非强一致配置 | 最终一致 | 未绑定 |

---

## 6. 跨 Bot 共享（Federation 结构）

`PRD.md` §5.3 是跨 Bot 共享的规范时序；本节只画**组件调用关系**（谁向谁发指令）。

```mermaid
flowchart TB
    U(["User"])
    subgraph CLI["apps/cli —— Go Agent Runtime"]
        API["Runtime API"]
        LOOP["Agent Loop"]
        MG["Model Gateway"]
        PE["Policy Engine"]
        GP["Grant / Policy"]
        AP["Approval Service"]
        TR["Tool Registry"]
        TE["ToolExecutor（tools::Executor）"]
        CH["Connector Host"]
        EV["Event Store + Audit Log"]
    end
    MP["ModelProvider（可替换）"]
    WA["waiting_approval"]

    U --> API --> LOOP
    LOOP --> MG --> MP
    LOOP --> PE --> GP
    PE -->|"R2 / R3"| AP
    AP --> WA
    WA -->|"批准：参数哈希匹配"| TE
    AP -->|"拒绝 / 过期"| EV
    LOOP -->|"已授权（R0 / R1）"| TR --> TE --> CH
    MG -.->|"禁止：绕过 Policy 直调工具"| TR
    TE --> EV
```

- 信封只携带**白名单字段**，无整包转发。
- **不传远程执行权限**。
- 撤销通过控制面广播 + 本地规则失效双保险。
- 已合法接收的数据**无法保证远程物理删除**，产品文案必须如实说明。

---

## 7. 安全边界清单

| 边界 | 输入 | 处理方式 |
| --- | --- | --- |
| 本地 API | 客户端请求 | 仅 loopback（UDS 路径起 0600 socket 转发到 loopback TCP，公网地址被配置层拒绝）+ 会话鉴权 + 固定窗口限流 |
| Tool 调用 | 模型产出参数 | Schema 校验 + Policy 判定 + 幂等键 |
| Connector | 外部数据 | 最小权限、路径/Schema 校验、防穿越注入 |
| Federation | 对方 Bot 消息 | 全量不可信输入、白名单、大小限制、防重放 |
| Slack 输入 | 用户 token 读到的消息与 Bot 实时事件 | 一律不可信；只作为任务输入，不自动触发工具；风险由本地策略判定 |
| 产物预览 | `work_dir` 内的 HTML 文件 / agent 起的回环 dev server URL | 宿主原生 WKWebView。文件模式：绝对路径 canonicalize 后必须在 `work_dir` 内 + 普通文件 + 只收 `.html`/`.htm` + ≤ 20 MiB；只授予该文件所在目录读权限；拒绝一切非 `file:` 导航。URL 模式（ADR-0018）：只收 `http` + 字面回环地址 + 显式端口，导航限于目标 origin。预览页无 token / 无 CLI 凭据（ADR-0018 / ADR-0018） |
| 日志 | 全链路 | 不落密钥与正文 |

---

## 8. 待决结构问题

| 编号 | 问题 | 影响 | 归属 |
| --- | --- | --- | --- |
| ARCH-Q2 | `octet` 版本升级策略（`octet-agent` / `octet-ai` 同 tag `v0.10.4`，未发布 crates.io、只能 git 锁；升级只动 `loop/`） | Agent Loop / 会话层 | ADR-0046 复核 |
| ARCH-Q4 | 会话正文是否允许上云（默认不允许） | 隐私/体验 | 待产品决策 |

结构问题的归属（决定写进对应 ADR，本文只留索引）：ARCH-Q1 → ADR-0007（首方模块 `nsh build` 内嵌，第三方签名包）；ARCH-Q3 → ADR-0010（Relay 迁 Go 的 C1–C4 判据）；ARCH-Q5 → ADR-0009（DAG 准入归 Scheduler，Loop 只在准入后被调用）。
