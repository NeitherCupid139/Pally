# MULTI_AGENT — 多任务、跨 Bot 协作与多 Agent 编排

| 字段 | 值 |
| --- | --- |
| 文档编号 | PALLY-MULTI-AGENT |
| 状态 | 生效 |
| 负责 | 单机多任务 / Federation / 多 Agent DAG 的范围澄清、Federation 约束、Persona 定位、准入门槛与风险清单 |
| 上游 | `PRD.md` §0（决策 5/6）、§5.3–§5.4、§7.2、§8；`ARCHITECTURE.md` §6、§8（ARCH-Q5）；`ROADMAP.md` §3（P2）、§4（P3）；`adr/ADR-0005`、`adr/ADR-0009`、`adr/ADR-0034` |
| 下游 | `PROTOCOL.md`（数据面线路协议）、`PERMISSIONS.md`（授权与撤销语义）、`PUBLIC-COPY.md`（对外文案口径） |

> **数值纪律（全文适用）**：涉及成本、并发、延迟的数值一律以实测为限，未实测不得写成承诺（`PRD.md` §0 决策 7、§8）。

---

## 1. 本文职责与不负责

### 1.1 本文负责

- 把**容易混淆的三件事**拆开讲清：单机多任务、跨 Bot 事件共享、多 Agent DAG 协同（§2）。
- 记录**项目（个人工作区）**这层作用域的定位与边界（§3.4，决策见 [ADR-0034](adr/ADR-0034-project-personal-workspace.md)）：它给单机多任务加作用域与共享上下文，不引入任何协作或委派能力。
- 记录三类能力的**当前边界**——能力形态与明确不做的部分（§3、§6）。
- 沉淀 Federation 的**硬约束**（身份、加密、信封、白名单、不可信输入、撤销、数据删除的诚实边界）（§4）。
- 明确 **Persona 不是安全主体**（§5）。
- 说明多 Agent 编排的调度归属、准入与失败传播（§6）。
- 给出**准入门槛**与**风险清单**（§7、§8）。

### 1.2 本文不负责

- **不重复规范**：产品需求以 `PRD.md` 为唯一权威；任务状态机以 `PRD.md` §4.4 为准；组件结构与调用路径以 `ARCHITECTURE.md` §3、§6 为准；阶段与退出标准以 `ROADMAP.md` 为准。本文只做**收敛与澄清**，不另立一套定义。
- **不做决议**：跨 Bot 默认不分享、DAG 调度归属等决策写进 ADR（`adr/ADR-0005`、`adr/ADR-0009`），本文只引用结论。
- **不画重复图**：跨 Bot 共享的端到端规范时序图**只在 `PRD.md` §5.3**；主动服务流水线图**只在 `PRD.md` §7.2**；组件调用关系图**只在 `ARCHITECTURE.md` §6**。本文需要时只给链接（`docs/README.md` §4「一张图/一张表只在一处出现」）。
- **不承诺数值**：成本、并发、延迟等待实测项（NFR-COST-1、NFR-PERF-1）本文不给数值结论。
- **不重复表结构**：`task_deps`、`federation_*` 的字段与约束见 [`DATA_MODEL.md` §3.9、§3.13](DATA_MODEL.md)。

---

## 2. 范围澄清：三件事不要混为一谈

「多 Agent」在不同语境下指三件互不相同的能力。它们的依赖、安全含义与成熟路径完全不同。

| # | 能力 | 一句话定义 | 对应阶段 |
| --- | --- | --- | --- |
| (a) | **单机多任务 / 多会话** | 同一台机器上、**同一个 `pally` 实例**内部，多个任务与会话并存、各自推进 | P0 |
| (b) | **跨 Bot 事件共享**（Federation） | 两个**不同用户的 Bot** 之间，安全共享**单个事件的部分字段** | P2（`ROADMAP.md` §3） |
| (c) | **多 Agent DAG 协同** | 多个 Agent / 任务按**依赖有向无环图**编排，有委派与结果汇聚 | P3.2（`ROADMAP.md` §4） |

关键区分：

- (a) 是**进程内**问题：状态机、存储、幂等键都在同一份 SQLite 与同一进程里，**不涉及网络、不涉及他人数据**。
- (b) 是**跨信任边界**问题：对端不是自己，所有输入**一律不可信**，安全重心是身份、加密、最小字段与撤销。
- (c) 是**复杂度**问题：把已有能力组合成图，安全重心变成**权限传递、递归委派与成本放大**。

> 三者不能相互推导：(a) 做完了不代表 (b) 能做；(b) 的通道建好了不代表 (c) 可以随便编排。任何「既然有 X 就能顺手做 Y」的说法，必须先过 §7 的准入门槛。

---

## 3. 能力边界

### 3.1 单实例任务调度

`apps/cli` 是**全仓唯一拥有业务逻辑的地方**（`ADR-0002`、`apps/cli/README.md`）。就本主题而言，它提供**单实例、单进程内的任务调度**：

- `src/runtime/`：任务状态机与编排。状态机不可跳过 `waiting_approval`（`PRD.md` §4.4、NFR-REL-2）；`interrupted` 任务不自动重放副作用。
- `src/store/`：SQLite 持久化 `tasks` / `task_events` / `approvals` / `pending_exec` / `idempotency`，带 `user_version` 版本化迁移。
- `src/policy/`：确定性风险分级与授权求值（见 §3.2）。
- `src/approval/`：审批绑定与幂等键。

即：**「多任务」在架构上表现为一个调度器管理多个任务记录**，不存在「多个 Agent 实例互相委派」。跨实例委派与消息总线不在实现范围内（§6.4）。

### 3.2 授权数据结构的现状

`apps/cli/src/policy/mod.rs` 定义了 `Grant`（与 `PRD.md` §5.1 对齐），字段为：

`subject`、`action`、`resource`、`scope`、`recipient`、`expires_at`、`mode`（`once` / `always` / `rule`）、`revocable`、`policy_version`。

求值要点（`Engine::evaluate` / `evaluate_with_floor`）：

- 基础分级由 `BASE_RULES` 前缀表**确定性**给出（先命中者胜，未命中 → R1），再由敏感性 / 不可逆 / 系统目录**上调**；工具声明下限只能**抬高**不能压低；**风险等级不由模型决定**（`ADR-0005`、`PRD.md` §5.2）。
- 资源匹配支持精确与前缀（`resource == "*"`、精确相等、或 `resource:` 前缀）。
- **已过期授权不放行**：`expires_at > 0 && now >= expires_at` 即视为无授权。
- R2 仅当命中 `mode == "rule"` 且 `scope != "*"` 的窄范围未过期规则时才自动执行，否则逐次确认（`allow_all` 模式下自动；经 `Executor` 的路径）；跨 Bot 共享路径的闸门是 `federation::authorize_share`（§4.4），不经 Policy Engine。
- 与跨 Bot 相关的动作前缀已列入分级表：`net.share` / `federation.send` 为 **R2**，`federation.grant` 为 **R3**（共享路径的闸门见 §4.4）。
- 设定了工具执行根（`--work-dir`）时，`fs.*` 动作的路径越界**直接拒绝**且不可通过审批放行（边界优先于分级）。

> 注意：这些是**分级与求值**能力。`Grant` **不持久化**（无表，`Engine::permissive_local()` 内存态、`grants` 默认空）；
> 跨 Bot 的实际授权由 `federation_rules` / `federation_permits` 承担（§4.4），**不新增 `grant.*` 方法族**
> （[`PERMISSIONS.md` §8.1、§9](PERMISSIONS.md)）。

### 3.3 明确不做的

- **独立 Connector Host 目录**：`src/connectors/` 未建；连接器能力由 `src/tools/`（mail / reminders / calendar）承担，并经 `connector/*/list` 端点上浮（`AGENT_RUNTIME.md` §13）。
- **MCP 是 stdio / Streamable HTTP 双传输客户端**：`resources` / `prompts` 以工具形式同路进 Executor，`sampling`（server→client 反向调用）明确不做（ADR-0031）。
- **跨实例委派、联合推理、DAG 级配额**：见 §6.4。

### 3.4 项目（个人工作区，ADR-0034）

§2(a) 的「单机多任务」在实现上一直是一列**平坦的任务**：跨任务的共享信息只有全局的长期记忆与技能。**项目**补上的是**作用域**这一层，判定与数据全在 `apps/cli`（`projects` / `project_docs` 表，v26）：

- **归属**：任务创建时钉扎 `tasks.project_id`——显式 `project`（id / 名字 / 唯一片段，写错即失败）→ 工作目录所属项目（`root_dir` 前缀匹配，最具体者胜出，两侧同一种路径规范化）→ 无归属。**确定性**，不看模型、不看任务内容。
- **共享上下文**：`project_docs`（同标题覆盖）注入项目内每个**执行任务**的提示词（与 `skills::enabled_prompt` 同路：只拼提示词，不授予工具、不改策略）。人经 `pally project doc`，模型经任务级工具 `project_note`（动作 `project.write`，R1，普通走 `Executor` 全管线）。前台 Chat Agent（ADR-0033）不注入它。
- **看板**：`pally project board` / `GET /v1/project/board` 列项目内任务的状态、是否需要人、DAG 依赖计数——状态与调度仍只有一处真源（状态机 + `Scheduler`）。
- **不做**：不改状态机、不加项目级并发 / 预算、**不新增任何委派能力**（Agent 不能建任务、不能派子任务；递归委派仍未开放，见 §6.4）。项目内的「一批 Agent」用现成的 DAG（§6）表达，项目只把它们收进一个作用域。
- **不含多人协作**：无成员 / 无邀请 / 无权限 / 无远程同步（§2(b) 与 P3.6 不受影响）；共享上下文不出本机。

---

## 4. Federation 约束
> 对应 `ROADMAP.md` §3（P2.1–P2.7），目标是「在两个可信 Bot 之间安全共享**单个事件的部分字段**，全程可撤销、可审计」。端到端流程时序见 [`PRD.md` §5.3](PRD.md)（本文不复制该图）；组件调用关系见 [`ARCHITECTURE.md` §6](ARCHITECTURE.md)；表结构见 [`DATA_MODEL.md` §3.13](DATA_MODEL.md)。

### 4.1 身份与密钥

- **可验证身份**：发送方与接收方都必须是可被对方验证的身份。
- **设备密钥可轮换、可撤销**：撤销后旧密钥不可再验签。
- 落地：`federation::Identity`（Ed25519 签名 + X25519 加密，落 `data_dir/federation.json` 0600；
  `rotate` 把旧 `key_id` 记入 `retired_key_ids`，旧签名一律不验）+ `federation_peers` 表
  （`pally fed peer add|revoke|list`）；撤销后 `federation_peer_key` 返回 `None`，新信封一律拒绝。
- 对端登记时即校验形状：`device_id` 必须是 `dev_<32 hex>`，Ed25519 公钥必须是合法 base64 的 32 字节
  （否则「登记成功但永远验签失败」）。

### 4.2 通道与信封

- **端到端加密**：中继（Relay）转发的是加密帧，不掌握明文（`ARCHITECTURE.md` §6）。对端登记 X25519
  公钥后出站默认加密（临时 X25519 ECDH → HKDF-SHA256（info `pally-fed-v1`）→ AES-256-GCM；
  AAD = 规范化信封头，改头部即解密失败，与签名互为双保险）。加密信封的明文字段必须为空；明文信封
  只在**对端未登记加密公钥**时出现，且 CLI 明确提示。客户端↔agent 的帧体 E2E 是两段不同链路，
  各用各的密钥根。
- **信封字段**（`PRD.md` §5.4）：`message_id`、`sender`、`recipient`、`created_at`、`expires_at`、
  `schema_version`，以及**防重放字段**；`schema_version` 当前为 `1`，不匹配即拒。
- 信封只携带**白名单字段**，**无整包转发**（`ARCHITECTURE.md` §6）。
- 落地：`federation::Envelope` 的签名覆盖除 `sig` 外的全部字段（规范化 JSON，键序稳定；密文亦在签名覆盖内）；
  时效校验（`expires_at > now`）+ TTL 上限（`MAX_TTL_SECS = 24h`，`expires_at - created_at` 超限即拒）；
  `federation_seen` 的 `message_id` 主键约束防重放。
- **验签顺序固定**：`receive()` 先查对端公钥 → 验签与时效 → 解密并**再过一遍**白名单 → 最后才登记去重；
  顺序颠倒会让伪造 `message_id` 提前占位，把真消息判成重放（拒绝服务）。

### 4.3 输入校验

- **字段白名单 + 大小校验**：只允许白名单字段进入，并对大小设限（`PRD.md` §5.4）。
- **对方内容一律视为不可信输入**：恶意载荷不得影响本地状态机。
- 落地：白名单 8 字段（`title` / `start` / `end` / `location` / `notes` / `attendees` / `ticket_code` / `url`）；
  单字段 4 KiB、字段区 16 KiB、数组元素 ≤64；值只接受字符串 / 数字 / 布尔 / 字符串数组，**拒 null 与嵌套结构**；
  字段只存 `serde_json::Value`，**不存在**把载荷转成工具调用/路径的代码路径（`pally fed` 只读展示）。
- 安全边界口径与 `ARCHITECTURE.md` §7「Federation」行一致：全量不可信输入、白名单、大小限制、防重放。

### 4.4 权限与撤销

- **不传远程执行权限**：接收方**不能**借此触发发送方的工具（`PRD.md` §5.4、`ADR-0005`）。
- **默认不分享**：未显式授权时零出站共享。出站共享必须逐字段取得授权——`federation_permits`
  （一次性短时许可，`pally fed permit issue`，默认 10 分钟、上限 1 小时，用后即废）或 `federation_rules`
  （`scope` 有限 ∩ 可撤销 ∩ 有期限，`pally fed rule add`，期限上限 7 天）；两者都没有即拒绝。
  `pally fed send` 出站时写审计便签（`system` 事件流，含 message_id / 对端 / 字段数 / 授权来源 id，**不含字段值**）；
  `send-many` 与 `/v1/federation/share` 不写便签（缺口见 [`PERMISSIONS.md` §12](PERMISSIONS.md)）。
- **一次性许可的消费是原子的**：单条 `UPDATE … WHERE consumed_at IS NULL AND expires_at > now AND 字段在 scope 内`，
  受影响行数为 0 即视为未授权；过期 / 撤销后**不可重放**。
- **撤销双保险**：撤销须同时经**控制面广播 + 本地规则失效**两条路生效（`ARCHITECTURE.md` §6）。
  当前实现的撤销效力由本地一侧保证：`revoke_federation_rule` 只写 `revoked_at`（即时生效、重复撤销幂等），
  `peer revoke` 使旧公钥立即不可验签；控制面广播通道未实现。
- **持续自动共享必须是用户显式建立**、范围有限（`scope`）、可撤销、有期限（`expires_at`）的规则（`ADR-0005`）。
- **双边回执**：接收方自动签回执（只声明收到，不回传字段），发送方验签后记录投递确认
  （`federation_receipts`，`message_id` 唯一 = 幂等）；`pally fed outbox` 按出站目录列出已签信封
  并附回执状态（信封文件来自 `fed-outbox/`，回执来自 `federation_receipts`）；
  `pally fed acks` 聚合一条消息在多个接收方上的确认状态。
- **多接收方批量共享**逐接收方逐字段判定：某接收方对某字段无授权 → **该字段不发给他**（不是整包拒发）；
  全部字段都无授权 → 该接收方不产生信封（`federation::share_to_many`、`pally fed orchestrate|send-many`）。

### 4.5 数据删除的诚实边界

- **已合法接收的数据无法保证远程「物理删除」**：产品文案与文档必须如实说明，不得暗示「撤回即删除」。
- 撤销的效力只覆盖**后续**共享：撤销规则/对端后不再有新出站，但对方已收到的数据仍在其机器上。
- 口径一致：本节与 `ADR-0005` 后果段、`docs/PUBLIC-COPY.md` §2.5 表述一致；收件箱「已读」只标记不删数据
  （`POST /v1/federation/mark-read`）。
  **对外的发布材料必须引用 `PUBLIC-COPY.md` §2.5 原文**，不得改写为「撤回即删除」。

---

## 5. Persona 不是安全主体

- **Persona 只影响表达风格**（语气、措辞），**不是安全主体，也不是授权凭证**（`PRD.md` §5.3、`ADR-0005`）。
- 推论：
  - 任何「因为对方是好友 Persona，所以放行」的判定**都不成立**；放行只能来自 `Grant` 与 Policy Engine。
  - 风险等级仍由 Policy Engine 按敏感性 / 对象 / 可逆性判定，**不由模型或 Persona 决定**。
- 好友 Bot / 关系 Persona 属于 `ROADMAP.md` §4 的 **P3.5**，状态为**已冻结（暂缓）**（决策 6：**先做可信的个人 Agent，再做社交网络**；`PRD.md` §0 决策 6）。

---

## 6. 多 Agent 编排（DAG）

> 对应 `ROADMAP.md` §4 **P3.2「多 Bot DAG 协同」**。依赖数据层（`task_deps` + 环检测）与**调度器**（准入判定 + 失败传播）已实现；调度归属由 [ADR-0009](adr/ADR-0009-dag-scheduling-ownership.md) 定案。

### 6.1 能力

- **依赖 DAG**：`store::add_task_dep`（`fanout` 委派 / `join` 聚合）在**写入侧**检测环并拒绝（含自依赖、跨层环、下游环），子任务必须已存在；主键 `(parent_id, child_id)` 使重复建边幂等。
- **调度准入**：`runtime::scheduler::Scheduler`——`deps_satisfied` 为真才准入；`run_task` 开头设**准入闸门**，依赖未满足不进入 Agent Loop（且**不推进任务状态**）。
- **失败传播**（确定性规则，非模型判断）：父 `failed` → 子 `failed`（`upstream_failed`）；父 `timed_out` → 子 `failed`（`upstream_timed_out`）；父 `cancelled` → 子 `cancelled`（`upstream_cancelled`）；父 `interrupted`（崩溃遗留）**不传播**（中断≠失败）；**不自动重试**（重试含成本与副作用，属业务决策）。
- **幂等**：`tick()` 重复调用不产生额外副作用（准入是状态判定，传播只在首次发生，已终态不覆盖）。
- **调度结果区分**：`ScheduleOutcome` 分 `admitted` / `propagated` / `waiting` / `settled`（已终态、本轮无动作）——否则「都跑完了」会被误报成「没有参与 DAG 的任务」。
- **可回溯**：每次传播落 `dependency_propagated` 事件（`pally audit` 可查）。
- **对外接口**：CLI `pally task dep|schedule|graph`；契约 v1 加法 `POST /v1/task/dep`、`POST /v1/task/schedule`、`GET /v1/task/graph`。

### 6.2 调度归属（ARCH-Q5）

[ADR-0009](adr/ADR-0009-dag-scheduling-ownership.md) 定案：

- **Scheduler 拥有「何时可跑」**：`apps/cli/src/runtime/` 是**唯一**读取 `task_deps` 做准入判定的地方。
- **Loop 拥有「跑什么」**：`loop/` 模块**不得**引用依赖表、不得查询父任务状态（ADR-0006 边界不被污染）。
- 不采用「模型决定下一个跑哪个子任务」——编排是确定性依赖闭包，必须可复现、可审计。

### 6.3 与既有约束的关系

- 编排不得绕过既有铁律：模型产出**意图与参数**，风险判定仍由 Policy Engine 独立完成（`ARCHITECTURE.md` §3.2）。
- 编排引入的每一次工具调用仍受 §3.2 的分级与审批约束；`waiting_approval` 闸门不可被编排逻辑跳过（NFR-REL-2）。
  DAG 依赖满足只解除「等上游」的排队阻塞，**不解除审批闸门**；批量完成也不降低风险等级。
- 风险等级与任务状态由 `apps/cli` 决定，不由模型决定。

### 6.4 明确不做

- **跨实例委派**（消息总线 / 跨 Bot 任务帧）：不实现。当前 DAG 表达的是**同一实例内的准入依赖**，与 §4 Federation 的数据共享正交。
- **联合推理**（父任务产出作为子任务隐式上下文）：不做。父子之间要传数据，走**显式字段参数**，不靠隐式上下文。
- **DAG 级预算与并发上限**：未实现。当前只有全局 `max_steps`（工具调用数上限）与 `task_timeout_secs`（墙钟上限）；递归委派尚未开放，故 DAG 级配额暂不需要。

---

## 7. 准入门槛

多 Agent 编排的**进一步扩展**（跨实例委派、递归委派、DAG 级配额）不是「想做就做」，须先满足
`ROADMAP.md` §4 的 **P3 准入门槛**（当前 NFR 验收状态见 `ROADMAP.md` §5.1）：

> **P3 的准入门槛**：P0–P2 的 NFR 关键项（**SEC / REL / COST**）已验收；未达标不立项。

对应的 NFR 关键项（`PRD.md` §8）：

| 编号 | 类别 | 与多 Agent 的关系 |
| --- | --- | --- |
| NFR-SEC-1 | 安全 | 权限隔离：跨用户 / 跨 Agent **无越权路径**——委派与共享的前置条件 |
| NFR-SEC-2 | 安全 | 审批完整性：参数哈希 + 过期 + 防重放——委派同样要绑定与防重放 |
| NFR-REL-1 | 可靠性 | 断线恢复按序号续传，**不丢不重**——跨实例协作的前提 |
| NFR-REL-2 | 可靠性 | 状态机不可跳过 `waiting_approval`——编排不得绕过审批闸门 |
| NFR-COST-1 | 成本 | 单用户月成本须**实测**——递归委派与并发上限的定价前提 |

- 阶段排序铁律同样适用：**先 CLI，后 UI，最后 server**；UI 与 server 永不成为某能力的唯一实现处（`ROADMAP.md` §0）。
- 未达门槛前，任何扩展（跨实例委派、递归委派、DAG 级配额）都不得立项。

---

## 8. 风险清单

| # | 风险 | 说明 | 缓解方向（指向既有约束） |
| --- | --- | --- | --- |
| R1 | **权限传递** | 委派/共享把一端的能力带到另一端，形成越权路径 | 不传远程执行权限（§4.4）；NFR-SEC-1 无越权路径 |
| R2 | **放大攻击面** | 每多一个交互端点，就多一处不可信输入面 | 字段白名单 + 大小校验 + 全量不可信输入（§4.3） |
| R3 | **递归委派** | A 委派 B、B 委派 C……不设边界则无终止 | 依赖 DAG **检测环**（§6.1）；递归委派未开放（§6.4） |
| R4 | **跨 Bot 重放** | 同一信封被重复投递，造成重复副作用 | 信封防重放字段 + `federation_seen` 唯一约束；一次性许可**过期/撤销后不可重放**（§4.2、§4.4） |
| R5 | **成本失控** | 委派并发乘算，成本随图扩散 | 全局 `max_steps` / `task_timeout_secs`（§6.4）；NFR-COST-1 实测 |
| R6 | **审计断链** | 跨实例动作难以定位到授权记录，追溯失败 | 出站共享审计便签（含授权来源 id）+ 双边回执 + `dependency_propagated` 事件（§4.4、§6.1） |
| R7 | **数据不可召回** | 已合法接收的数据无法保证远程物理删除 | 产品文案如实说明（§4.5、`PUBLIC-COPY.md` §2.5）；默认不分享（§4.4） |

> 以上风险以**约束**的形式存在；其中 R1–R4、R7 在 Federation（P2）就存在，R3、R5、R6 在编排（P3.2）被放大。
