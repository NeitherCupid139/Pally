# PRD — Slack 客户端与 Agent 协作台需求文档（需求、边界与权限的唯一权威）

| 字段 | 值 |
| --- | --- |
| 文档编号 | PALLY-PRD |
| 状态 | 生效 |
| 负责 | 要什么：产品定位与原则、运行模式与商业假设、桌面 UI 要求、Runtime 行为约束、权限与助理间共享、Relay 边界、数据与主动服务、NFR 编号、上线前问题的结论 |
| 不负责 | 结构与契约（`ARCHITECTURE.md`）、逐端选型（`TECH_STACK.md`）、交付顺序与状态（`ROADMAP.md`）、取舍理由（`docs/adr/`） |
| 上游 | 用户需求与产品决策；本仓无上游文档，取舍理由见 `docs/adr/` |
| 下游 | `ROADMAP.md`、`ARCHITECTURE.md`、`TECH_STACK.md`、`MATRIX.md`、`PERMISSIONS.md`、`DATA_MODEL.md`、`adr/` |

> **阅读顺序**：先读 §0 关键决策，再读 §1–2 定位与商业模式，§3–4 为 UI 与运行时，
> §5–6 为权限与连接（风险最高），§7–8 为数据、主动服务与 NFR，§9–11 为里程碑指向、上线前问题的结论与技术栈。
>
> **编号约定**：`PRD-x.y` 指章节，`NFR-*` 指非功能验收编号，`ADR-000N` 指 `docs/adr/` 下的架构决策记录。
>
> **本文职责**：写「要什么」。结构与契约见 `ARCHITECTURE.md`，逐端选型见 `TECH_STACK.md`，
> 取舍理由见 `docs/adr/`。同一张图或同一张表只在一处出现，其余位置给链接。

---

## 0. 关键决策

1. **BYOM = Bring Your Own Machine**（用户自己的机器：本地设备或自托管服务器）；BYOK（自带模型 API Key）分别定义，不混用，二者可组合。**不设 BYOS**——自托管部署只是 BYOM 换一台主机。→ ADR-0001
2. **Go 是运行时与安全边界的核心**；LLM 框架只作为模型/工具抽象，不把任务状态机、权限系统和持久化完全交给框架。→ ADR-0002、ADR-0006
3. **MyGo（[mygo.run](https://mygo.run/)）原生 `ui` 包是生产桌面 UI**；单二进制、无 webview、无前端构建链。业务由 `apps/cli/app` 门面在同进程提供（ADR-0051）。
   - 不采用 Tauri / Electron / React Native 类壳：与单二进制原生控件方案重叠，且引入第二个 Web 运行时。
4. **中继分层可替换**：控制面管理身份、设备、授权和连接协商；数据面负责加密连接转发。→ ADR-0004
5. **助理之间只在同一用户内共享**；不设逐字段授权，但两条硬线不放开：不共享密钥与凭据、共享不构成委派。不做跨用户共享。→ ADR-0005
6. **产品是 Slack 客户端与 Agent 协作台**；以用户身份读写会话，把消息交给本地 Agent；好友 Bot、关系 Persona、多人协同放后续阶段。→ ADR-0051
7. **性能、价格、并发、开通时间和成本均为待测试指标**，不在缺少实测时写成保证值。→ §8 NFR、`ROADMAP.md` §5 冻结门槛

---

## 1. 产品定位与设计原则

**定位**：在一个桌面窗口里以用户身份读写 Slack 会话，并把会话与指令交给本机 Agent 执行；任务状态、审批与密钥都留在本机。

**核心原则**：用户掌控数据与机器；Agent 可以主动发现和建议，但不得默认披露私人信息或执行高风险操作。

| 原则 | 含义 | 落地体现 |
| --- | --- | --- |
| 用户拥有控制权 | 数据与算力归用户，可断开、可删除 | §6 本机优先 |
| 普通人可用 | 默认配置即可用，无需理解 Agent 原理 | §3 引导与默认策略 |
| 主动但不越权 | 主动发现可建议，但不默认披露或执行 | §7 主动流水线、§5 风险等级 |
| 本地优先、云端可选 | 本地能完成的不上楼 | §2 运行模式 |
| 可解释、可审计 | 每次动作可回溯到授权与参数 | §5 审计、§8 NFR-SEC-2 |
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

- **订阅档位为未验证商业假设**：成本验证前不得对外承诺，也不得宣传为已定价。
- 订阅档位与 §2.1 的运行模式是两件事：`Managed Pro` / `Managed Max` 描述托管形态，不构成价格承诺。
- **不宣传**「无限中继」「无限任务」；以公平使用策略（FUP）、并发上限、流量额度和透明超额价格控制成本。
- 成本口径见 NFR-COST-1。

### 2.3 运行模式约束

- 本地模式下，电脑休眠/关机时任务**暂停**（不是失败），恢复后按序号续传。
- **移动端不作 7×24 Agent 主机**，只负责交互、通知与审批。

---

## 3. 桌面 UI：MyGo

[MyGo](https://mygo.run/) 的原生 `ui` 包绘制全部桌面控件。单窗口三栏：会话侧栏、
消息与线程、Agent 协作面板。业务由 `apps/cli/app` 门面在同进程提供（ADR-0051）。

- 视图函数只运行一次；状态由信号承载，后台调用经窗口上下文回投主线程。
- UI 只调用门面的 DTO 与动作，不判定风险，不导入业务内部包。
- 用户 token 与 Bot 凭据分别存 OS Keychain；Slack 内容按不可信输入处理。
- 视觉验收由人完成；未实测的性能与成本不写成承诺。

## 4. Go Agent Runtime（`pally` CLI，`apps/cli`）

> **本仓库的核心就是这一块。** `desktop` / `mobile` / `web` 只是它的展示壳，`server` 只是中转。
> 验收基线：`pally` CLI 在**纯终端、无 UI、无网络、无 Relay** 的条件下能独立跑完一个完整任务。

### 4.1 组件

Runtime API、Agent Loop、Model Gateway、Tool Registry、Policy Engine、Approval Service、Task Scheduler、
Event Store、Connector Host、Audit Log、Secret Store。逐组件职责与实现来源见 `ARCHITECTURE.md` §3.1。

### 4.2 技术栈（定稿）

| 层 | 选型 |
| --- | --- |
| 语言/运行时 | Go + Tokio |
| HTTP/WS | Axum |
| 存储 | SQLite（本地）/ D1（Cloudflare 托管，SQLite 方言，ADR-0039） |
| 序列化 | Serde + 版本化 JSON Schema |
| 可观测 | tracing |
| 密钥 | OS Keychain |
| 策略 | 自研显式 Policy Engine（非 LLM 判定） |
| 任务 | 持久化任务状态机 |
| 工具 | 进程内受控工具接口 |

**核心依赖是 `octet`**（library-first 的 Go agent runtime，`octet-agent` / `octet-ai` 两个 crate）：
它承担底座 Agent Loop、LLM 边界与会话持久化；内建工具由 Pally 自研（`apps/cli/internal/tools/`），
以便全部经策略闸门。依赖映射、版本锁定与「我们自研 / 交给 octet」的边界见
`TECH_STACK.md` §1 与 ADR-0046。

### 4.3 框架策略（混合）

- **`octet`**：只用作 Agent Loop / Provider / 会话持久化的底座；
  `ToolExecutor`、`TaskStore`、`PolicyEngine`、`ApprovalService`、内建工具 **必须自研**。→ ADR-0046
- **唯一 LLM 边界是 `octet-ai` 的 `AiClient`**：provider、测试替身（`FauxProvider`）与录制 transcript 可互换；不引入第二套模型抽象。
- 判定标准：`octet-*` 只出现在 `apps/cli/internal/tasks/`，换运行时只重写这一层（ADR-0046）。
- **不自研重建的**：agent loop 的硬不变量（工具结果按调用顺序 emit、每轮恰好一次 `TurnFinished`、
  截断的 tool call 不留悬挂结果）与 crash-resumable session 由 `octet` 保证。

### 4.4 任务状态机

```mermaid
stateDiagram-v2
    [*] --> queued
    queued --> running
    queued --> cancelled
    queued --> timed_out: 排队超时
    queued --> failed: 上游依赖失败（DAG 传播，ADR-0009）

    running --> waiting_approval: 命中 R2/R3 闸门
    running --> succeeded
    running --> failed
    running --> cancelled
    running --> timed_out: 墙钟上限（task_timeout_secs）

    waiting_approval --> running: 批准且参数哈希匹配
    waiting_approval --> rejected: 拒绝 / 过期 / 哈希不匹配
    waiting_approval --> cancelled
    waiting_approval --> interrupted: 崩溃 / 断电

    running --> interrupted: 崩溃 / 断电
    interrupted --> running: 人工或策略决定继续
    interrupted --> cancelled: 人工放弃
    interrupted --> failed: 无法恢复，终态化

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

- 终态：`succeeded`、`failed`、`rejected`、`cancelled`、`timed_out`；`interrupted` 是可恢复态，不是终态。
- 执行期墙钟上限由 `task_timeout_secs` 控制（`0` = 不限），超限转 `timed_out`。
- 无法恢复的 `interrupted` 任务终态化为 `failed`（实现不变量见 `AGENT_RUNTIME.md` §4.2）。
- 重启后**不盲目重放**未知副作用的任务。

### 4.5 审批绑定与幂等

- 审批绑定：`action` + `resource` + `normalized_parameters_hash` + `expiry`。
- **参数变化即失效**（哈希不匹配则不批准）。
- 有副作用的工具有**幂等键**（`task:step:params_hash`），避免重试导致重复副作用。

---

## 5. 权限、审批与助理间共享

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
- 审批模式默认 `allow_all`：R1/R2 自动放行并留审计，R3 仍强确认、越界路径仍拒绝；界面不提供模式切换（`ask` 仅保留给手动改 `config.toml`）。

### 5.3 助理之间共享的流程（样例）

```mermaid
sequenceDiagram
    autonumber
    participant U as 用户（应用内卡片）
    participant A as 助理 A（发起）
    participant S as 本地运行时（同一用户数据面）
    participant B as 助理 B（使用）

    U->>A: 把这张电影票交给「出行助理」
    A->>S: 写入共享上下文（票面字段，不含任何凭据）
    S-->>U: 共享结果 + 审计可查
    B->>S: 下一次任务构造上下文时读取
    S-->>B: 电影票字段（只读；不携带 A 的密钥或凭据）
```

- 共享发生在同一个用户的助理之间，数据不出这个用户。
- 没有逐字段授权、一次性许可、持续规则与对端公钥，也没有跨端加密信封。
- **Persona 只影响表达风格**，不是安全主体，也不是授权凭证。

### 5.4 助理之间共享的结论

- **只在同一用户的助理之间共享**：通过同一实例的数据面读取，不引入对外发送通道。
- **不做逐字段授权**：没有字段白名单、一次性许可、持续规则、对端公钥与信封加密。前提是数据不出这个用户。
- **不做跨用户共享**：不与其他用户的助理或第三方实例交换数据，也不为此保留任何机制。
- **硬线一：不共享密钥与凭据。** 模型 Key、会话 token、设备私钥与连接器凭据不属于共享内容。
- **硬线二：共享不构成委派。** 助理之间不能凭共享内容向对方下达并自动执行指令；执行一律经各自的策略与审批闸门。
- 助理读到的对方产出按**数据**对待，不当作指令执行；风险等级与审批规则不因共享而改变。

> 结构与调用路径见 `ARCHITECTURE.md` §3.2、§6。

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

- 默认**只监听 loopback**（UDS 是允许的另一形态：以 `/` 开头的路径起 0600 socket 并转发到 loopback TCP，见 `API_SPEC.md` §2），不暴露公网。

### 6.4 连接状态与恢复

- 连接上下文：`device_id`、`instance_id`、协议版本、`connection_id`、`last_acked_seq`。
- 断线退避重连，按序号续传。
- **任务状态不以 Relay 为唯一存储**（Relay 不可用时任务状态仍可恢复）。

---

## 7. 数据模型、主动服务与连接器

### 7.1 核心实体

`User`、`Device`、`AgentInstance`、`Conversation/Message`、`Task/TaskEvent`、`Project/ProjectDoc`（个人工作区与共享上下文，ADR-0034）、`Tool/Connector`、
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
| NFR-PRIV-1 | 隐私 | 数据最小化：默认不采集正文；助理间共享不携带密钥与凭据 |
| NFR-COST-1 | 成本 | 单用户月成本须实测，作为定价前提 |
| NFR-UX-1 | 体验 | 跨端一致性：同一交互在六端行为一致或明确标注差异 |

- 各编号的验收状态与证据由 `ROADMAP.md` §5.1 跟踪；未验收项（`NFR-COST-1`、`NFR-PERF-1` 的 RSS 口径）在补齐实测前不得对外给出数值承诺。

---

## 9. 里程碑

阶段划分、交付物编号、退出标准与状态的**唯一权威**是 [`ROADMAP.md`](ROADMAP.md)；本文不重复。

P1 内的两项交付物（见 `ROADMAP.md` §2.1）：

| 交付物 | 需求落点 | 结论 |
| --- | --- | --- |
| 天气走结构化消息 | §3.2 | 模型经搜索工具拿到真实数据后按 `WeatherView` 结构产出一个 `weather` 围栏块；UI 解析后渲染首方 `WeatherCard`。**无专用天气工具/端点**，模型不输出任何 UI 程序（ADR-0018 / ADR-0022） |
| 产物预览 | §3.2 | 宿主原生 WKWebView 打开 `work_dir` 内的 `.html` / `.htm` 产物，或 agent 起的本地 dev server URL（`previewArtifact { url }`，ADR-0018）；模块不授予 `webview` 能力（ADR-0018） |

---

## 10. 上线前必须回答的问题

| 边界 | 问题 | 当前结论 |
| --- | --- | --- |
| 数据边界 | 哪些数据留在本机、哪些可上云、保留多久、如何删除 | **有结论**：本机优先并分级（`DATA_MODEL.md` §7）；业务表默认不落正文与密钥；`retention_days` 默认 30（`0` = 永久保留），`pally serve` 启动时与每日清理 `task_events`、`idempotency`；Relay 不落盘、只见密文（`ADR-0013`）；本机数据默认不外传。删除的诚实边界：无按任务删除 / 整库擦除的 API，已合法接收的数据无法保证远程物理删除（`PUBLIC-COPY.md`） |
| 授权边界 | 哪些动作可长期授权、哪些必须逐次确认、撤销如何即时生效 | **有结论**：R0–R3 分级与逐次/持续授权（§5.2、§5.4）；审批绑定 `action + resource + normalized_parameters_hash + expiry`，参数变化即失效（§4.5）；设备撤销即时生效、后续每次鉴权查表（`PERMISSIONS.md`）；助理间共享限同一用户、不设逐字段授权，但密钥与执行权不外溢（`ADR-0005`） |
| 身份边界 | 设备/实例/Persona 的关系，密钥轮换与撤销流程 | **有结论**：设备密钥可轮换、可撤销，撤销后旧密钥不可再验签（`MULTI_AGENT.md` §4）；Persona 只影响表达风格，不是安全主体、不是授权凭证（§5.3） |
| 失败边界 | 未知结果如何防重复副作用（幂等键 + 不盲目重放） | **有结论**：有副作用工具带幂等键（`task:step:params_hash`）；重启不盲目重放未知副作用任务；`interrupted` 需人工或策略显式决断（§4.4、§4.5） |
| 成本边界 | Relay 成本、托管单用户成本与定价关系 | **无结论**：`COST-MODEL.md` 给出成本构成、可复算的模型成本算式与中转层本地实测；真实 provider 账单、真云 Relay 账单与托管形态开销三项缺口未补，NFR-COST-1 未验收 |
| 适配边界 | MyGo 桌面端适配与能力差异清单 | **有结论**：当前交付 macOS 桌面壳；其他平台未接（`ADR-0038`）；版本锁定见 `TECH_STACK.md` |
| 责任边界 | 企业/跨境/日志保留/删除/第三方条款下的安全责任划分 | **无结论**：尚无成文结论，也未排期 |

> **冻结门槛**：§10 七个边界全部有结论 + NFR 关键项（SEC / REL / COST）完成验收 → 升 `1.0.0`。
> 逐条对照与证据见 `ROADMAP.md` §5.1。

---

## 11. 定稿技术栈

> 逐端选型（语言、框架、库、产物）见 **[`TECH_STACK.md`](TECH_STACK.md)**；
> 系统全景与三层结构见 [`ARCHITECTURE.md`](ARCHITECTURE.md) §0。本节只给硬边界。

已明确的**技术选型边界**：

- 不引入 Tauri / Electron / React Native（理由见 §3）。
- **桌面 UI 无 JS 环境**：MyGo 原生 `ui` 包绘制控件，业务在同进程门面执行；CLI 侧无 JS。
- **业务逻辑不得下沉到 server**；server 只做身份、设备、票据、转发与限额。
- **运行时不得接管状态机与权限**：`ToolExecutor`/`TaskStore`/`PolicyEngine`/`ApprovalService` 必须自研（ADR-0046）。
