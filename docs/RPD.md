# RPD — 个人 Agent 产品需求文档（完整需求 + 架构 + 权限）

| 字段 | 值 |
| --- | --- |
| 文档编号 | PALLY-RPD |
| 文档版本 | v0.9.0-draft |
| 状态 | 草案（评审中，非交付承诺） |
| 首次成文 | 2026-10-21 |
| 最近更新 | 2026-10-22 |
| 上游依据 | 用户对话要点（原存档 `docs/archive/PRD-1.0-2026-10-21.md` 已删除，溯源见 git 历史） |
| 下游文档 | `ROADMAP.md`、`ARCHITECTURE.md`、`SPEC-TECH-STACK.md`、`adr/` |

> **阅读顺序**：先读 §0 关键决策，再读 §1–2 定位与商业模式，§3–4 为 UI 与运行时，
> §5–6 为权限与连接（风险最高），§7–8 为数据、主动服务与 NFR，§9–11 为里程碑、待决问题与技术栈。
>
> **编号约定**：本文档中 `RPD-x.y` 指章节，`NFR-*` 指非功能验收编号，`ADR-000N` 指 `docs/adr/` 下的架构决策记录。
>
> **版本说明**：文档体系自 2026-10-22 起重置为 0.x 草案编号；历史上的「PRD 1.0」不参与本编号体系，
> 其原存档已删除，需要溯源时查 git 历史（`archive/PRD-1.0-2026-10-21.md`）。

---

## 0. 关键决策

1. **BYOM = Bring Your Own Machine**（用户自己的机器：本地设备或自托管服务器）；BYOK（自带模型 API Key）分别定义，不混用，二者可组合。**不设 BYOS**——自托管部署只是 BYOM 换一台主机。→ ADR-0001
2. **Rust 是运行时与安全边界的核心**；LLM 框架只作为模型/工具抽象，不把任务状态机、权限系统和持久化完全交给框架。→ ADR-0002、ADR-0006
3. **NSH = [Native Shell](https://nsh.dev/)** 作为唯一跨端 UI 运行时：TSX 模块 + Rust runtime，在各平台用原生控件绘制（UIKit / Android View / AppKit / Win32+Direct2D / GTK4 / GPUI / HTML）。UI 只在宿主壳里渲染，**不自带浏览器内核、不引 WebView 壳栈**。→ ADR-0003
   - 由此直接用上 NSH 自带的三件事，不需要自研：**Ed25519 签名包（`.nshpkg`）**、**QuickJS per-view 沙箱 + `grantCapabilities`**、**能力白名单与吊销检查**（见 §3.3）。
   - **不采用** Tauri / Electron / React Native 类壳：它们与 NSH 的定位重叠，同时会引入第二个 Web 运行时。
4. **中继分层可替换**：控制面管理身份、设备、授权和连接协商；数据面负责加密连接转发。→ ADR-0004
5. **跨 Bot 默认不分享**；每次共享只传必要字段；持续自动共享必须由用户显式建立范围有限、可撤销、有期限的规则。→ ADR-0005
6. **先做可信的个人 Agent，再做社交网络**；好友 Bot、关系 Persona、多人协同放后续阶段。
7. **性能、价格、并发、开通时间和成本均为待测试指标**，不在缺少实测时写成保证值。→ §10 NFR、`ROADMAP.md` 的验证关卡

---

## 1. 产品定位与设计原则

**定位**：以用户自有或专属托管的 Agent Runtime 为核心，跨端访问、主动服务，并在用户授权下与其他 Agent 协作的个人 AI 助手。

**核心原则**：用户掌控数据与机器；Agent 可以主动发现和建议，但不得默认披露私人信息或执行高风险操作。

**设计原则**：

| 原则 | 含义 | 落地体现 |
| --- | --- | --- |
| 用户拥有控制权 | 数据与算力归用户，可导出、可迁移、可断开 | §6 本地优先、§10 可迁移性 NFR |
| 普通人可用 | 默认配置即可用，无需理解 Agent 原理 | §3 引导与默认策略 |
| 主动但不越权 | 主动发现可建议，但不默认披露或执行 | §7 主动流水线、§5 风险等级 |
| 本地优先、云端可选 | 本地能完成的不上楼 | §2 运行模式 |
| 可解释、可审计 | 每次动作可回溯到授权与参数 | §5 审计、§9 Audit Log |
| 渐进式复杂度 | 入门简单，高级能力按需暴露 | §3 分层 UI |

---

## 2. 运行模式与商业模式（商业假设）

### 2.1 运行模式

| 模式 | 说明 | 主机 | 成本归属 |
| --- | --- | --- | --- |
| Local / BYOM | 用户自己的设备跑 `pally` CLI | 用户设备 | 用户自担 |
| Self-hosted / BYOM | 用户自托管部署（云主机/家用服务器），术语上仍属 BYOM | 用户服务器 | 用户自担 |
| Managed Pro | 我方托管专属运行实例 | 托管环境 | 订阅 |
| Managed Max | 托管 + 更高并发/配额 | 托管环境 | 订阅 |

### 2.2 商业假设（未验证，不得作为对外承诺）

- **Free / Pro / Max** 三档，`$20 / $40` 定价**保留为商业假设**，成本验证前不得视为最终承诺。
- **不宣传**「无限中继」「无限任务」；以公平使用策略（FUP）、并发上限、流量额度和透明超额价格控制成本。
- 成本口径见 NFR-COST-1。

### 2.3 运行模式约束

- 本地模式下，电脑休眠/关机时任务**暂停**（不是失败），恢复后按序号续传。
- **移动端不作 7×24 Agent 主机**，只负责交互、通知与审批。

---

## 3. 多端 UI：Native Shell (NSH)

> NSH 指 [nsh.dev](https://nsh.dev/) 的 **Native Shell**。它不是「共享 UI 层的代称」，而是一个具体技术：
> TSX 模块跑在 Rust runtime 上，由各平台**原生控件**绘制，模块可签名下发。

### 3.1 分层

```mermaid
flowchart TD
    A["TSX 模块（NSH）<br/>页面 · 组件 · signals<br/>可热更新、可运行时下发"]
    B["nsh/* 模块 API<br/>nsh · nsh/device · nsh/storage · nsh/keymap · nsh/desktop · nsh/native"]
    C["NSH Rust Runtime<br/>Taffy 布局 · 渲染 · reactive graph · QuickJS per view"]
    D["原生 View 树<br/>UIView / android.view.View / NSView / Direct2D / GtkWidget / GPUI / HTML"]
    E["Platform Host Adapter<br/>通知 · 后台 · 推送 · 文件 · 生物识别 · Keychain"]
    F["pally CLI（Rust）<br/>不依赖 UI 生命周期"]

    A --> B --> C --> D --> E
    E <-->|"IPC / HTTPS / WSS"| F
```

- **TSX 模块**：一套代码跑 iOS / Android / macOS / Windows / Linux / GPUI / Web；
  平台差异用 `ios={{}} / android={{}} / desktop={{}} / web={{}}` 与 `Platform.select` 表达，不分支重写。
- **原生绘制**：不是 WebView、不是自绘引擎；滚动与动画可保持 120 FPS，系统文本/输入/无障碍直接可用。
- **Typed Client API**：`pally` CLI 与 UI 的契约，类型由 Rust 侧生成，变更需升版本。→ `ARCHITECTURE.md` §4
- **Platform Host Adapter**：NSH 负责「画」，宿主负责平台副作用（通知、后台、推送、文件权限、生物识别）。
- **`pally` CLI**：**不依赖 UI 生命周期**，UI 关闭不影响任务与策略执行。

### 3.2 为什么用 NSH（而不引壳方案）

| 方案 | 不选的原因 |
| --- | --- |
| Tauri | 桌面侧用系统 WebView 渲染，与 NSH 的原生控件路线重叠，会引入第二个运行时 |
| Electron | 自带 Chromium，体积与常驻内存不适合作为客户端 |
| React Native | 自带另一套渲染映射，与 NSH 的模块化/沙箱/签名机制不兼容，也盖不到 GPUI |

选择 NSH 的主要收益是：它直接提供了本项目本来要自研的签名下发、沙箱与能力授权（§3.4）。

### 3.3 高风险界面的宿主化

权限审批、支付、密钥管理等高风险界面**由宿主壳用原生组件直接渲染**，不以可下发 TSX 模块的形式交付。
理由：可下发模块必定跑在沙箱里，而审批本身就是沙箱的边界，不能与被管对象同层。

### 3.4 动态下发 UI 的安全要求（直接用 NSH 机制，不自研）

| 要求 | NSH 对应能力 | 我方必做的落地约束 |
| --- | --- | --- |
| 签名校验 | Ed25519 签名的 `.nshpkg`；release key 由 offline root 签证 | 自建 root / release key 分级，私钥不进 CI |
| 紧急撤销 | 设备端检查吊销列表 | 必须定「离线时吊销状态过期即拒」策略 |
| 回滚保护 | signed package rollback protection | 版本单调递增，不允许降级 |
| 能力白名单 | `grantCapabilities`，模块只看到宿主授予的能力 | 默认最小集，按屏授予，可随时回收 |
| 沙箱隔离 | 每 view 一个 QuickJS VM + `NshLimits`（内存/调用时长/节点数） | 限额按屏类型分级，超限优雅降级而非崩溃 |
| 发布前校验 | `nsh check` / `nsh test` 无头运行 / `--trace` 看原生操作 | CI 强制：未通过不签名 |

**额外硬约束**：可下发模块**一律不得**获得 `pally` CLI 高危写接口（`approval.*`、`grant.*`、`device.*`）；
这些只能由宿主原生界面发起。

### 3.5 跨端验收矩阵

发布前必须建立并跑通验收矩阵：**iOS / Android / macOS / Windows / Linux / GPUI / Web**。
最低系统版本按 NSH 支持矩阵：iOS 15+、Android API 28+、macOS 14+、Windows 10 1809+、Linux GTK 4.14+。
矩阵项与判定标准见 `ROADMAP.md` P1.6。

---

## 4. Rust Agent Runtime（`pally` CLI，`apps/cli`）

> **本仓库的核心就是这一块。** `desktop` / `mobile` / `web` 只是它的展示壳，`server` 只是中转。
> 验收基线：`pally` CLI 在**纯终端、无 UI、无网络、无 Relay** 的条件下能独立跑完一个完整任务。

### 4.1 组件

Runtime API、Agent Loop、Model Gateway、Tool Registry、Policy Engine、Approval Service、Task Scheduler、
Event Store、Connector Host、Audit Log、Secret Store。

### 4.2 技术栈（定稿）

| 层 | 选型 |
| --- | --- |
| 语言/运行时 | Rust + Tokio |
| HTTP/WS | Axum |
| 存储 | SQLite（本地）/ PostgreSQL（托管按需） |
| 序列化 | Serde + 版本化 JSON Schema |
| 可观测 | tracing |
| 密钥 | OS Keychain |
| 策略 | 自研显式 Policy Engine（非 LLM 判定） |
| 任务 | 持久化任务状态机 |
| 工具 | 进程内受控工具接口 |

**核心依赖：`rpi` 系列**（library-first 的 Rust agent runtime，九个 crate 单一版本发布）：

| crate | 承担 | 对应我们的组件 |
| --- | --- | --- |
| `rpi-agent` | Agent Loop、`AgentTool`、事件、hooks、队列、取消 | Agent Loop |
| `rpi-ai` | `StreamFn` 唯一 LLM 边界；Anthropic + OpenAI 兼容 + `faux` | Model Gateway |
| `rpi-tools` | 内建 `read`/`write`/`edit`/`bash`/`grep`/`find`/`ls` + `ExecutionEnv` | 内建工具 |
| `rpi-harness` | Session tree、JSONL 持久化、compaction、崩溃恢复 | 会话层 + 启动恢复 |
| `rpi-telemetry` | span / event 契约（默认 no-op） | 可观测埋点 |
| `rpi-tui` | 终端 UI 原语（组件、布局、编辑器、transcript） | CLI 交互界面 |

> 完整选型与自研边界见 [`SPEC-TECH-STACK.md`](SPEC-TECH-STACK.md) §1。

### 4.3 框架策略（混合）

- **`rpi` 系列**：只用作 Agent Loop / Provider / 内建工具 / 会话持久化的底座；
  `ToolExecutor`、`TaskStore`、`PolicyEngine`、`ApprovalService` **必须自研**。→ ADR-0006
- `rig-core` 不再作为候选（已由 `rpi-ai` 的 `StreamFn` 满足可替换性）。
- 判定标准：把全部 `rpi-*` 从依赖树移除后，Agent Loop 与 Policy Engine 无需改动即可编译运行。
- **不自研重建的**：agent loop 的硬不变量（工具结果按调用顺序 emit、`MessageEnd` 恰好一次、
  截断的 tool call 不留悬挂结果）与 crash-resumable session 由 `rpi` 保证。

### 4.4 任务状态机

```mermaid
stateDiagram-v2
    [*] --> queued
    queued --> running
    queued --> cancelled
    queued --> timed_out

    running --> waiting_approval: 命中 R2/R3 闸门
    running --> succeeded
    running --> failed
    running --> cancelled

    waiting_approval --> running: 批准且参数哈希匹配
    waiting_approval --> rejected: 拒绝 / 过期 / 哈希不匹配
    waiting_approval --> cancelled

    running --> interrupted: 崩溃 / 断电
    waiting_approval --> interrupted: 崩溃 / 断电
    interrupted --> running: 人工或策略决定继续
    interrupted --> cancelled: 人工放弃

    succeeded --> [*]
    failed --> [*]
    rejected --> [*]
    cancelled --> [*]
    timed_out --> [*]

    note right of waiting_approval
        不可跳过、不可超时自动通过
        NFR-REL-2
    end note
    note right of interrupted
        重启恢复态，不是终态
        不自动重放副作用
    end note
```

- 终态/分支：`rejected`、`cancelled`、`timed_out`、`failed`、`interrupted`。
- 重启后**不盲目重放**未知副作用的任务。

### 4.5 审批绑定与幂等

- 审批绑定：`action` + `resource` + `normalized_parameters_hash` + `expiry`。
- **参数变化即失效**（哈希不匹配则不批准）。
- 有副作用的工具有**幂等键**，避免重试导致重复副作用。

---

## 5. 权限、审批与跨 Bot 协作

### 5.1 授权字段

`subject`、`action`、`resource`、`scope`、`recipient`、`expires_at`、`mode`、`revocable`、`policy_version`。

### 5.2 风险等级

| 等级 | 定义 | 默认处理 |
| --- | --- | --- |
| R0 | 只读低风险 | 已有权限内自动执行 |
| R1 | 可逆本地操作 | 按配置自动执行，留审计 |
| R2 | 对外披露/通信 | 默认逐次确认，仅窄范围规则可自动 |
| R3 | 高影响副作用 | 逐次强确认，部分要求二次认证 |

- 风险等级按**敏感性 / 对象 / 可逆性**动态上调。
- **风险等级不由模型决定**。

### 5.3 电影票共享流程（端到端样例）

```mermaid
sequenceDiagram
    autonumber
    participant U as 用户（宿主原生 UI）
    participant S as 发送方 pally CLI
    participant N as 控制面（身份 / 票据）
    participant R as 接收方 pally CLI

    U->>S: 把这张电影票共享给对方 Bot
    S->>S: 本地检测 + 解析（原文不出本机）
    S->>S: Policy Check（判定 R2/R3）

    alt 无持续授权
        S-->>U: 预览卡（接收方 + 字段白名单）
        U->>S: 用户确认
        S->>N: 申请一次性短时许可
        N-->>S: 许可（scope + expires_at）
    else 已有持续授权规则
        S->>S: 按 scope / expires_at 范围内放行
    end

    S->>R: E2E 加密信封（白名单字段 + 防重放）
    R->>R: 验身份 / 签名 / 范围 / 防重放
    R->>R: 字段白名单校验 + 写本地（再查接收方权限）
    R-->>S: 接收方回执
    S-->>U: 双边回执 + 审计可查

    opt 后续自动化
        U->>S: 建立持续规则（scope / expires_at / revocable）
    end
```

- **已合法接收的数据无法保证远程「物理删除」**，须如实说明。
- **Persona 只影响表达风格**，不是安全主体，也不是授权凭证。

### 5.4 Federation（跨 Bot）

- 可验证身份与设备密钥（可轮换/可撤销）。
- 端到端加密。
- 消息字段：`message_id`、`sender`、`recipient`、`created_at`、`expires_at`、`schema_version`、防重放字段。
- 字段白名单与大小校验。
- 对方内容**一律视为不可信输入**。
- **不传远程执行权限**。

> 风险等级表与共享流程的详细状态机见 `ROADMAP.md` P2 与 `ARCHITECTURE.md` §6。

---

## 6. Relay 与连接

### 6.1 控制面

账户/设备注册、设备公钥、心跳、临时连接票据、发现/协商、配额与风控。

- **不存模型 Key**。
- **不默认存会话内容**。

### 6.2 数据面

- Agent 主动**出站**长连接。
- 优先直连/打洞，失败回退 Relay。
- Relay 只转发**加密帧**，只做限额。
- 短期凭证 + 可撤销。

### 6.3 本地 API 暴露面

- 默认**只监听 loopback / UDS**，不暴露公网。

### 6.4 连接状态与恢复

- 连接上下文：`device_id`、`instance_id`、协议版本、`connection_id`、`last_acked_seq`。
- 断线退避重连，按序号续传。
- **任务状态不以 Relay 为唯一存储**（Relay 不可用时任务状态仍可恢复）。

---

## 7. 数据模型、主动服务与连接器

### 7.1 核心实体

`User`、`Device`、`AgentInstance`、`Conversation/Message`、`Task/TaskEvent`、`Tool/Connector`、
`ApprovalRequest`、`Policy/Grant`、`SharedEvent`、`AuditRecord`、`UsageRecord`。

- 事件字段：`event_id`、`seq`、`type`、`created_at`、`schema_version`。
- 默认**不含正文/密钥**。

### 7.2 主动服务流水线

```mermaid
flowchart LR
    A["Source<br/>外部事件来源"] --> B[Normalize]
    B --> C[Deduplicate]
    C --> D[Classify]
    D --> E{"Policy Check"}
    E -->|"R0 / R1"| H[Analysis]
    E -->|"R2 / R3"| G["Suggestion / Approval<br/>只产出建议"]
    G -->|"用户确认"| H
    G -->|"拒绝 / 超时"| X["终止并记审计"]
    H --> I["Execute<br/>工具自带幂等键"]
    I --> J[Audit]
    J --> K[Notify]

    A -.->|"禁止直接触发 R2/R3 工具"| I
```

- **外部事件不得直接触发高风险工具**。
- 支持免打扰、分级、摘要合并与频率上限。

### 7.3 连接器最小权限

- 按资源范围授权。
- 默认只读；写操作单独授权。
- Schema 与路径校验，防穿越/注入。
- 日志**不落密钥与正文**。

---

## 8. 非功能需求（NFR）与验收编号

| 编号 | 类别 | 要求要点 |
| --- | --- | --- |
| NFR-PERF-1 | 性能 | RSS 与延迟须在**定义环境**下测 P50/P95，给出环境描述与样本量 |
| NFR-REL-1 | 可靠性 | 断线恢复：按序号续传，不丢不重 |
| NFR-REL-2 | 可靠性 | 任务一致性：状态机不可跳过 `waiting_approval` |
| NFR-SEC-1 | 安全 | 权限隔离：跨用户/跨 Agent 无越权路径 |
| NFR-SEC-2 | 安全 | 审批完整性：参数哈希 + 过期 + 防重放 |
| NFR-PRIV-1 | 隐私 | 数据最小化：默认不采集正文，共享只传白名单字段 |
| NFR-COST-1 | 成本 | 单用户月成本须实测，作为定价前提 |
| NFR-UX-1 | 体验 | 跨端一致性：同一交互在七端行为一致或明确标注差异 |
| NFR-PORT-1 | 可迁移性 | 数据与配置可完整导出并恢复至另一实例 |

- 以上均为**待专项验收**项，未验收前不得对外给出数值承诺。

---

## 9. 里程碑摘要

详见 `ROADMAP.md`（唯一权威）。摘要：

| 阶段 | 目标 | 主战场目录 | 状态 |
| --- | --- | --- | --- |
| P0 | 核心个人 Agent：**纯 CLI 跑通闭环** | `apps/cli` | 未开始 |
| P1 | 展示层接入 + 托管与主动服务 | `apps/cli` + 壳 + `apps/server` | 未开始 |
| P2 | 跨 Bot 事件共享（Federation） | `apps/cli` + `apps/server` | 未开始 |
| P3 | 高级协作与优化（持续规则、多 Bot DAG、直连实验、Rust Relay 迁移评估） | 待定 | 未开始 |

---

## 10. 上线前必须回答的问题

| 边界 | 待回答 |
| --- | --- |
| 数据边界 | 哪些数据留在本机、哪些可上云、保留多久、如何删除 |
| 授权边界 | 哪些动作可长期授权、哪些必须逐次确认、撤销如何即时生效 |
| 身份边界 | 设备/实例/Persona 的关系，密钥轮换与撤销流程 |
| 失败边界 | 未知结果如何防重复副作用（幂等键 + 不盲目重放） |
| 成本边界 | Relay 成本、托管单用户成本与定价关系 |
| 适配边界 | NSH 七端真机适配与能力差异清单（含 NSH 版本升级影响） |
| 责任边界 | 企业/跨境/日志保留/删除/第三方条款下的安全责任划分 |

---

## 11. 定稿技术栈

> 逐端选型（语言、框架、库、产物）见 **[`SPEC-TECH-STACK.md`](SPEC-TECH-STACK.md)**。本节只给结构与硬边界。

```mermaid
flowchart TB
    subgraph CLI["★ apps/cli —— Rust Agent Runtime（pally CLI）★ 唯一业务层"]
        direction TB
        R1["底座（rpi）：rpi-agent · rpi-ai · rpi-tools · rpi-harness · rpi-tui · rpi-telemetry"]
        R2["自研：Task 状态机 · Policy R0–R3 · Approval · Task Store · Audit · Connector Host · Secret Store · Federation"]
        R3["依赖：Tokio · Axum · SQLite · serde/schemars · tracing · keyring"]
        R1 --> R2 --> R3
    end

    subgraph UI["展示层（无业务逻辑）"]
        direction TB
        U1["NSH Runtime（Rust）：Taffy 布局 · 原生 View 绘制 · reactive graph · QuickJS per view"]
        U2["宿主壳：桌面 = Rust crate · iOS = Swift + xcframework · Android = Kotlin + aar · Web = JS/HTML wasm"]
        U3["共享 UI：TSX + Tailwind v4"]
        U1 --> U2
        U3 --> U1
    end

    subgraph SRV["中转层（无业务决策）：apps/server"]
        direction TB
        S1["Cloudflare Workers + Hono：Auth/Account · Device · Billing"]
        S2["Durable Objects：Relay（仅转发加密帧）"]
        S3["数据服务：D1 · R2 · KV"]
        S1 --> S2 --> S3
    end

    CLI <-->|"本地 IPC（loopback / UDS）"| UI
    CLI <-->|"出站连接（直连优先，失败回退 Relay）"| SRV
```

已明确的**技术选型边界**：

- 不引入 Tauri / Electron / React Native（理由见 §3.2）。
- 不允许第二个 JavaScript 运行时（NSH 的 QuickJS 是唯一 JS 环境，CLI 侧无 JS）。
- **业务逻辑不得下沉到 server**；server 只做身份、设备、票据、转发与限额。
- **`rpi-*` 不得接管状态机与权限**：`ToolExecutor`/`TaskStore`/`PolicyEngine`/`ApprovalService` 必须自研（ADR-0006）。

---

## 12. 变更记录

| 版本 | 日期 | 变更 | 作者 |
| --- | --- | --- | --- |
| v0.1.0-draft | 2026-10-22 | 由 `archive/PRD-1.0-2026-10-21.md` 重排章节，补 NFR 编号表与上线问题表 | — |
| v0.2.0-draft | 2026-10-22 | 拆分 ROADMAP/ARCHITECTURE/ADR；新增头部元数据与变更记录；补 §3.2/§3.3 宿主化与动态 UI 安全；补 §4.5 幂等；NFR 正式编号 | — |
| v0.3.0-draft | 2026-10-22 | **校正 NSH 定义**：NSH = [Native Shell](https://nsh.dev/)，重写 §3（原生控件绘制、TSX 模块、七端含 GPUI、下限系统版本）；§3.4 改为直接映射 NSH 的签名/沙箱/能力机制；明确不采用 Tauri/Electron/RN；§11 技术栈图重画 | — |
| v0.4.0-draft | 2026-10-22 | **校正仓库重心**：`apps/cli` = Rust Agent 运行时本体（唯一业务逻辑），其余为展示壳与中转；`agentd` 术语改为 `pally` CLI；§4 加「纯终端可独立跑完任务」验收基线；§11 重画为三层（CLI / 展示 / 中转） | — |
| v0.5.0-draft | 2026-10-22 | **补逐端技术选型**：新增 `SPEC-TECH-STACK.md`；§4.2 补 `rpi-*` crate 映射表；§4.3 改为「rpi 作底座、状态机与权限自研」，`rig-core` 退出候选；§11 技术栈图按端标注宿主语言 | — |
| v0.6.0-draft | 2026-10-22 | 图示统一为 Mermaid：§3.1 NSH 分层、§4.4 任务状态机（`stateDiagram-v2`，含 `interrupted` 恢复分支）、§5.3 电影票共享（`sequenceDiagram`）、§7.2 主动流水线（含禁止直连标注）、§11 技术栈三层图；内容语义不变 | — |
| v0.7.0-draft | 2026-10-22 | **术语收敛：不设 BYOS**——自托管部署并入 BYOM（ADR-0001 v0.2.0-draft，更名 `ADR-0001-byom-byok.md`）；§0-1 与 §2.1 相应改写 | — |
| v0.8.0-draft | 2026-10-22 | CHANGELOG 暂停维护（正式版起记录）：下游文档列表移除 `CHANGELOG.md`，§12 改指各文档「变更记录」与 git 历史 | — |
| v0.9.0-draft | 2026-10-22 | 删除 `docs/archive/`（PRD 1.0 原始存档，内容已全部并入本文，溯源走 git 历史）；头部「上游依据」与版本说明相应改写 | — |

### 编号体系说明

- 文档体系于 2026-10-22 重置为 **0.x 草案序列**，冻结条件：§10 全部问题有结论 + NFR 关键项完成验收 → 升 `1.0.0`。
- 历次变更见各文档文末「变更记录」与 git 提交历史；架构层面的取舍见 `docs/adr/`。
