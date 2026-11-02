# PERMISSIONS — 授权、风险分级与审批

| 字段 | 值 |
| --- | --- |
| 文档编号 | PALLY-PERMISSIONS |
| 版本 | v0.2.1-draft |
| 状态 | 草案 |
| 首次成文 | 2026-10-24 |
| 最近更新 | 2026-11-02 |
| 上游依据 | `PRD.md` v0.10.0-draft §5、§8；`ARCHITECTURE.md` v0.12.0-draft §4.2、§7；`adr/ADR-0005-cross-bot-sharing-defaults.md`；`ROADMAP.md` v0.23.0-draft P0.3 / P0.4 / P0.11 / P0.12 / P2.5；代码 `apps/cli/src/{policy,approval,tools,api,secret,device}/` |
| 下游文档 | `AGENT_RUNTIME.md`（执行路径与差距）、`API_SPEC.md`（接口形状与头矩阵）、`DATA_MODEL.md`（落库与事件）、`TESTING.md`（用例编号与门禁） |

> 本文回答四个问题：**谁能做什么、要不要人批、批的是哪一次、撤销后什么时候生效**。
> 需求口径以 `PRD.md` §5 与 §8 为准；实现口径以 `apps/cli/src/` 为准。两者不一致时，
> 本文**显式标注「代码现状」**，不把设计意图写成已实现的保证。
>
> 本文**不复制** `PRD.md` §5.3 的电影票端到端时序图；跨 Bot 流程看
> [`PRD.md` §5.3](PRD.md)。本文也**不复制**接口头矩阵（见 [`API_SPEC.md` §5](API_SPEC.md)）。

---

## 1. 本文职责与不负责

| 本文负责 | 本文不负责（去哪看） |
| --- | --- |
| 授权字段（`Grant`）的语义、取值与匹配规则 | 产品需求与优先级（[`PRD.md`](PRD.md)） |
| 风险等级 R0–R3 的定义、默认处理与动态上调规则 | 组件结构与调用关系（[`ARCHITECTURE.md`](ARCHITECTURE.md)） |
| 审批绑定、参数哈希、过期与二次认证的完整性要求 | 接口字段、错误码、`x-pally-native` 头矩阵（[`API_SPEC.md`](API_SPEC.md)） |
| 幂等键与重试的**权限含义**（防重复副作用） | 表结构、事件 schema（[`DATA_MODEL.md`](DATA_MODEL.md)） |
| 撤销语义：授权、设备、票据、密钥、模块 | 执行器的实现顺序与已知差距详表（[`AGENT_RUNTIME.md`](AGENT_RUNTIME.md) §7.5、§13.2） |
| 原生专用接口的**权限边界**（谁可以决定） | 测试用例编号、门禁与人工验收项（[`TESTING.md`](TESTING.md) §5） |
| 跨 Bot 共享的默认值与不可承诺项 | UI 交互细节（`shared/ui/`、`shared/ui/COMPAT.md`） |
| 审计可回溯口径（`NFR-SEC-2`） | 具体实现差距的修复排期（[`ROADMAP.md`](ROADMAP.md)） |

---

## 2. 权限模型总览

一次有副作用的动作要过四道关，顺序固定：

| 阶段 | 回答的问题 | 组件 | 代码落点 | 不通过时 |
| --- | --- | --- | --- | --- |
| ① 判定 | 这属于哪一级风险、缺不缺授权？ | Policy Engine | `policy::Engine::evaluate` | 需要审批 → ②；`Denied`（当前求值不会产出「不允许且不需审批」的组合，分支保留） |
| ② 审批 | 人批准的是哪一次动作？ | Approval Service | `approval::Service::request/decide` | 停在 `waiting_approval` 或转 `rejected` |
| ③ 执行 | 现在要跑的还是被批准的那一次吗？ | ToolExecutor | `tools::Executor::execute` / `execute_approved` | 哈希不符 → 报错，必须重新请求 |
| ④ 审计 | 事后能否还原判定与决定？ | Event Store | `task_events`（`policy_evaluated` 等） | — |

两条硬约束贯穿全文：

- 判定是**确定性**的：只读动作、授权集合、当前时间；不调用模型、无随机分支。
- 判定与批准是**两件事**：Policy 说「属于 R3、需要人批」，Approval 才记录「人批了这一次」。

> 执行器当前**有两条路径**：`pally tool` / `pally approval grant` 走 `Executor`（本文描述的受控路径）；
> `pally run` / `POST /v1/task/run` 的 Agent Loop 路径目前直连 `ToolRunner`，未串 `Executor`。
> 这是已记录的高危差距（[`AGENT_RUNTIME.md` §2.4、§7.5](AGENT_RUNTIME.md)），本文在 §11 与 §12 重复强调，不假装已统一。

---

## 3. 授权字段（`Grant`）

`PRD.md` §5.1 定义 9 个字段；`policy::Grant` 逐字段落地，结构如下（字段名与 PRD 一致）：

| 字段 | 类型 | 语义 | 取值 / 约定 | 代码行为（可验证） |
| --- | --- | --- | --- | --- |
| `subject` | `String` | 授权主体 | 本机为 owner（单用户）；跨用户/多主体留给 P1.1 | **只记录**：`matches` / `evaluate` 都不读它 |
| `action` | `String` | 动作类别 | 如 `fs.read`、`net.share`、`key.rotate`；`*` = 任意 | 精确相等或 `*`；**不做前缀匹配** |
| `resource` | `String` | 资源标识 | 路径、URL、接收方、日历 id；`*` = 任意 | 精确相等、`*`，或目标以 `{grant.resource}:` 开头（冒号分段前缀） |
| `scope` | `String` | 授权范围 | 如字段白名单 `ticket:title,time`；`*` = 不限制 | R2 自动放行只要求 `scope != "*"`；**scope 内容不参与校验** |
| `recipient` | `Option<String>` | 接收方（跨 Bot） | 如 `bot:peer` | **只记录**：不参与 `matches` |
| `expires_at` | `i64` | 到期时间 | UNIX epoch **毫秒**；`<= 0` 表示无到期 | `now >= expires_at` 即过期；过期授权在查找阶段被过滤 |
| `mode` | `String` | 授权形态 | `once` / `always` / `rule` | 只有 `rule` 能让 R2 自动放行；`once` **没有用后即焚逻辑** |
| `revocable` | `bool` | 是否可撤销 | 持续规则应为 `true` | **只记录**：不参与判定，也无撤销接口 |
| `policy_version` | `u32` | 授权所属策略版本 | 随授权记录 | **只记录**：不校验与 `Engine::policy_version` 一致 |

### 3.1 匹配规则（`Grant::matches`）

`action` 与 `resource` 是**两套不同的匹配语义**：

- **动作**：`g.action == action.action` 或 `g.action == "*"`。写 `fs` 不能覆盖 `fs.write`。
- **资源**：`g.resource == "*"`、精确相等，或 `action.resource` 以 `"{g.resource}:"` 开头。

资源匹配的实际效果（容易踩坑，按代码逐条列出）：

| 授权里的 `resource` | 动作的 `resource` | 是否命中 | 原因 |
| --- | --- | --- | --- |
| `bot:peer` | `bot:peer` | 是 | 精确相等 |
| `bot` | `bot:peer` | 是 | 目标以 `bot:` 开头 |
| `bot` | `bot2:peer` | 否 | 前缀必须带冒号边界 |
| `/tmp` | `/tmp/a.txt` | **否** | 路径没有冒号边界，只能精确匹配 |
| `*` | 任意 | 是 | 通配 |

> 结论：**路径级授权目前只能精确到单个路径**（或用 `*` 全放）。目录级最小权限要等 `scope` 真正参与判定（P2.5），
> 在此之前「给目录开权限」不能靠 `resource` 前缀实现。

### 3.2 有效期与「过期即无授权」

```rust
pub fn is_expired(&self, now: i64) -> bool {
    self.expires_at > 0 && now >= self.expires_at
}
```

- `expires_at <= 0` 表示**无到期时间**，`is_expired` 永远返回 `false`。正常链路不应产生这种授权：持续规则按
  ADR-0005 必须有期限，`expires_at` 由创建方显式填写。
- `evaluate` 选授权时条件是 `g.matches(action) && !g.is_expired(now)`，因此**过期授权等价于不存在**：
  不会参与 R1 自动放行，也不会参与 R2 的 `rule` 放行。
- 代码在选完之后还有一段「命中的授权已过期 → 视为无授权」的 `reason` 分支；由于选取阶段已过滤，
  该分支当前**不可达**（冗余代码，不影响行为）。

### 3.3 当前落地状态

- `Grant` 的**结构与匹配逻辑**已实现并有单元测试（`rule_grant_auto_allows_narrow_scope`、
  `expired_grant_does_not_allow`）。
- **没有** `grants` 表、没有持久化、没有 `grant.*` 端点、没有 CLI 撤销命令；`Runtime` 使用
  `Engine::permissive_local()`，其 `grants` 为空。也就是说：**今天无法创建一条真实授权**。
- 因此 R2 动作在当前运行时一律逐次确认（安全默认），但「持续规则」能力尚不存在（P2.5）。
- 表结构层面的同一事实见 [`DATA_MODEL.md` §2](DATA_MODEL.md)（`Policy` / `Grant` 行为「无表」）。

---

## 4. 风险等级 R0–R3

### 4.1 定义与默认处理

定义列沿用 `PRD.md` §5.2 的措辞；「判定后行为」列是 `Engine::evaluate` 的实际分支。

| 等级 | 定义（PRD §5.2） | 判定后行为（代码） | 需要审批 | 二次认证 |
| --- | --- | --- | --- | --- |
| R0 | 只读低风险 | 直接放行，不看授权 | 否 | 否 |
| R1 | 可逆本地操作 | 命中授权 **或** 动作在 `auto_r1` 白名单 → 自动执行；否则需确认 | 视配置 | 否 |
| R2 | 对外披露 / 通信 | 仅当命中 `mode == "rule"` 且 `scope != "*"` 的未过期授权才自动；否则逐次确认 | 默认是 | 否 |
| R3 | 高影响副作用 | 一律进入强确认；**忽略任何授权**（有 `rule` 也不能自动） | 是 | 是 |

补充事实：

- `needs_approval` 与 `requires_second_factor` 是 `Decision` 的独立字段；
  `requires_second_factor = (risk == R3) && needs_approval`，对 R3 恒为 `true`。
- `Engine::permissive_local()`（`Runtime::open` 使用）把 `BASE_RULES` 里所有 R1 前缀放进
  `auto_r1`，所以 **R1 默认自动执行并留审计**；`Engine::new(grants)` 的 `auto_r1` 为空，
  同样动作会变成「需确认」。这是「按配置自动执行」的两种配置形态。
- R0 不看授权：只要没被上调，只读就是放行。

### 4.2 基础分级表（`BASE_RULES`）

按代码顺序列出；匹配方式是 `action.starts_with(prefix)`，**先命中者胜**，未命中任何前缀 → `R1`。

| 动作前缀 | 基础风险 | 说明 |
| --- | --- | --- |
| `fs.read` / `fs.list` / `fs.grep` / `fs.find` | R0 | 只读 |
| `audit.` | R0 | 审计查询（按命名假定只读） |
| `fs.write` / `fs.edit` | R1 | 可逆本地写 |
| `shell.exec` | **R2** | 任意命令，默认逐次确认 |
| `connector.read` | R1 | 连接器读 |
| `connector.write` | R2 | 连接器写 |
| `net.share` | R2 | 对外共享 |
| `federation.send` | R2 | 跨 Bot 发送 |
| `calendar.write` | R2 | 写日历 |
| `mail.send` | R2 | 发信 |
| `key.` / `device.` / `approval.` / `grant.` | R3 | 密钥、设备、审批、授权本身 |
| `payment.` | R3 | 支付 |
| `federation.grant` | R3 | 跨 Bot 授权 |

三个必须知道的口径问题：

1. **`shell.exec` 是 R2，不是 R1 也不是 R3。** `apps/cli/src/main.rs::policy_table()` 的
   `pally policy show` 文案在两处分别写了 R1 与「默认为 R3」，与 `BASE_RULES` 不一致；实际判定以
   `BASE_RULES` 为准（R2，命中敏感/不可逆词再上调 R3）。这是文案缺陷，不是策略差异。
2. `Registry` 里 `bash` 的 `declared_risk` 是 R3，但 `declared_risk` **不参与判定**，详见 §4.4。
3. 前缀匹配意味着**新增动作必须显式分级**：任何以 `fs.read` 开头的新动作都会被当成 R0，
   任何以 `audit.` 开头的新动作同理。新增工具或动作类别时，先补 `BASE_RULES` 再加工具。

### 4.3 动态上调规则（以代码为准）

`evaluate` 的顺序固定：**基础分级 → 敏感性/不可逆 → 系统目录**。上调只会持平或提高，**没有下调路径**。

判定用的「干草堆」是：

```
format!("{} {} {}", action.action, action.resource, canonical_json(&parameters).to_lowercase())
```

注意：**只有参数部分被转小写**；`action` 与 `resource` 保持原样，因此关键词匹配对它们区分大小写。

| 规则 | 精确触发条件 | 结果 | 依据 |
| --- | --- | --- | --- |
| 敏感对象 | 上述字符串**子串**命中任一：`secret`、`credential`、`password`、`.env`、`id_rsa`、`.ssh`、`keychain`、`token` | R3 | `SENSITIVE_MARKERS` |
| 不可逆操作 | 子串命中任一：`rm -rf`、`mkfs`、`shutdown`、`reboot`、`drop table`、`> /dev/` | R3 | `IRREVERSIBLE_MARKERS` |
| 系统目录 | `resource` 以 `/` 开头，且（包含 `/etc/` 或包含 `/System/` 或以 `/usr/` 开头） | 至少 R2（`risk.max(R2)`） | `escalate` |

行为要点：

- 上调发生在**授权查找之前**，所以「有授权」不能把 R3 降回去；`fs.read` 读 `/home/u/.ssh/id_rsa`
  也会变成 R3 + 二次认证（单测 `secrets_escalate_to_r3`）。
- 子串匹配天然会**误报**：例如路径里出现 `token`、或 `/Users/me/etc/foo` 包含 `/etc/`。误报只会更严，
  不会更松；但会让正常操作多一次确认，属于可接受代价。
- 系统目录规则是子串/前缀混合：`"/etc"`（无尾斜杠）不会命中，`"/usr/local/x"` 会命中。
- 大小写敏感是**安全相关的边界**：`/home/u/.SSH/id_rsa` 仍会因 `id_rsa` 命中 R3，但仅大小写不同的
  `.SSH` 路径不会被 `.ssh` 规则命中。不要依赖大小写变体来「绕过」或「依赖」该规则。

`Decision.reason` 按序拼接命中原因：基础分级在第一段，中间是上调原因，R1 / R2 / R3 再追加放行或
拦截原因（R0 只有基础分级一段）。可用 `pally policy test <action> --resource <r> --params <json>`
或 `policy.evaluate` 预览，并写入审计事件。

### 4.4 风险不由模型决定

这是本文最重要的安全属性，逐条给出可验证依据：

1. **模型只产出意图与参数。** model 侧输出的是工具名 + JSON 参数；`Engine::evaluate` 的输入是
   `Action { action, resource, parameters }`，不读模型自然语言，也不接受模型给的「风险等级」。
2. **判定是确定性纯函数。** 同样的 `(action, resource, parameters, now, grants, auto_r1)` 必然得到同样的
   `risk / allowed / needs_approval / reason`；没有随机、没有模型调用、没有网络。
3. **判定可解释、可审计。** 每次 `evaluate` 都返回 `reason`，`Executor::execute` 先把它写成
   `policy_evaluated` 事件（含 `risk`、`allowed`、`reason`）再决定是否继续。
4. **模型与策略是平行的两条外发路径。** `ARCHITECTURE.md` §3.2 的约束在代码里成立：`model/` 不依赖
   `tools/`，工具调用点只在 `Runtime` / `engine` 侧。
5. **工具不能自降风险。** `ToolSpec.declared_risk` 只是元数据，`Executor` 不使用；实际分级始终是
   `BASE_RULES` + 上调。工具声明的 R3 不会把策略抬到 R3，声明的 R0 也不会把策略压到 R0。

> 因此：**「模型说这个很安全」在系统里没有任何效力**；唯一能降低确认次数的是用户显式建立的授权
> （§3）或 R1 自动白名单配置。

---

## 5. 审批绑定与完整性

### 5.1 绑定四元组

审批绑定 `action` + `resource` + `normalized_parameters_hash` + `expiry`（`PRD.md` §4.5、§5；
`ARCHITECTURE.md` §3.2；`NFR-SEC-2`）。落地位置：

| 组成 | 来源 | 落库列 | 校验点 |
| --- | --- | --- | --- |
| `action` | `ExecRequest.action` 或 `tool_action(tool)` | `approvals.action` | 创建、执行前 |
| `resource` | `ExecRequest.resource` | `approvals.resource` | 创建、执行前 |
| `normalized_parameters_hash` | `Action::parameters_hash()` | `approvals.params_hash` | 决定时、执行前 |
| `expiry` | `ApprovalService::ttl_for(risk)` | `approvals.expires_at` | 决定时、启动清理 |

审批记录另有 `id`（UUIDv7）、`task_id`、`risk`、`status`、`reason`、`created_at`、`decided_at`；
表结构见 [`DATA_MODEL.md` §3.3](DATA_MODEL.md)。

### 5.2 规范化参数哈希（算法与性质）

```
normalized = canonical_json(parameters)          // 对象键递归排序 + 紧凑序列化
hash       = SHA-256( action ‖ 0x00 ‖ resource ‖ 0x00 ‖ normalized )  // 小写 hex
```

- `canonical_json`：对象键递归排序，**数组保持原序**，`serde_json::to_string` 紧凑输出；
  序列化失败回退字符串 `"null"`（正常 JSON 参数不会失败）。
- 哈希把 `action` 与 `resource` 也串进去，因此改动作类别或改资源同样导致审批失效。
- 性质：**键序无关**（单测 `params_hash_is_order_insensitive`）；数组顺序有关；同一语义必得同一哈希。
- **客户端不得自行计算或改写**：`ApprovalView.normalized_parameters_hash` 只作回显
  （`API_SPEC.md` §6.3.3），IPC 侧拿存库值复核。

### 5.3 生命周期：创建、决定、过期

| 阶段 | 行为 | 代码 |
| --- | --- | --- |
| 创建 | 仅当 `decision.needs_approval`；同一 `task + action + resource + hash` 且未决时**复用**，避免刷屏 | `Service::request` |
| 计时 | TTL（秒）：R1 = 1800、R2 = 900、R3 = 300；落库为 `now + ttl * 1000`（毫秒）。R0 的 TTL 为 0 且不会产生审批 | `Service::ttl_for` |
| 决定（批准） | 必须提供与请求时一致的哈希，否则报「参数已变化」并保持 `pending` | `Service::decide` |
| 决定（拒绝） | 置 `denied`，记原因；任务由调用方转 `rejected` | `Service::deny` |
| 幂等 | 已决定过的请求再决定 → **原样返回首次结果**，不改写、不重复执行 | `decide` 首段 |
| 过期 | `now >= expires_at` → 置 `expired`；**即使请求是「批准」也只会变成 `expired`** | `decide` |
| 清理 | 启动时 `sweep_expired` 把全部过期 `pending` 置 `expired` | `Runtime::open` |

完整性硬约束：

- **参数变化即失效。** 哈希不匹配 → 不批准；执行前 `execute_approved` 再校验一次。
- **过期即失效。** 不存在「永久信任」；不允许把过期审批当成有效授权。决定侧与**执行侧**都复核：
  `decide` 过期即置 `expired`；`execute_approved` 执行前再查 `is_expired`，「先批准、后延迟执行」
  跨越过期点时**不执行**，审批行同步置 `expired`（原因「批准后未在有效期内执行」）并落 Note
  （§12 G-2，2026-11-02 关闭）。
- **不可跳过、不可超时自动通过。** 代码里没有「等待超时 → 自动批准」的分支；过期只会产生
  `expired`，不会自动放行（`ARCHITECTURE.md` §3.3；`NFR-REL-2`）。
  IPC 批准入口只在审批**真正**变为 `approved` 时才把任务从 `waiting_approval` 转回 `running`；
  过期 / 已拒绝分支不恢复任务并作废待执行请求（§12 G-13，已关闭）。
- **决定只封存一次。** 审批状态是 `pending → approved | denied | expired`，不回退。

已知实现细节（以代码为准，见 §12）：

- `sweep_expired` 只在 `Runtime::open` 调用；`approval.list` 不触发清理，因此列表可能短暂显示
  「已过期但仍是 pending」的条目（对它做决定时会立刻转 `expired`）。
- 创建时的「复用未决审批」不检查该条是否已过期；过期后重新发起同一动作会拿回同一个已过期
  审批 id，导致无法批准，直到下次启动清理。
- `Service::default_ttl_secs = 900` 字段存在，但 `request` 实际用 `ttl_for(risk)`，该字段不参与计时。

### 5.4 IPC 与终端的两条批准路径

| 路径 | 校验 | 批准后是否执行 | 结论 |
| --- | --- | --- | --- |
| `POST /v1/approval/decide`（宿主原生界面） | 存库哈希复核 + R3 二次认证存在性 | **否**：只把任务 `waiting_approval → running`，不消费 `pending_exec` | 壳路径「批准即执行」尚未闭环（P0.11） |
| `pally approval grant <id>`（终端） | 存库哈希复核 | **是**：`take_pending_exec` + `execute_approved` | 终端闭环成立 |

「参数未变」的**真正比较**发生在执行前：`execute_approved` 用 `pending_exec` 里持久化的参数
重新计算哈希，与审批记录的 `params_hash` 比对。当前两个决定入口都传入存库哈希（自比较），
所以完整性依赖「审批行与待执行行都不可被本地篡改」这一前提；若将来允许客户端提交动作参数，
必须改为用客户端动作重算后再比对。执行器细节见 [`AGENT_RUNTIME.md` §7.4](AGENT_RUNTIME.md)。

### 5.5 二次认证（R3）

- **触发**：`risk == R3` 且 `needs_approval`。R2 与 R1 不要求。
- **传输**：批准 R3 时携带 `ApprovalDecide.second_factor`；缺失 → `400 second_factor_required`
  （错误码 `native_only` / `unauthorized` 同属契约错误族，见 `API_SPEC.md` §6）。拒绝不要求二次认证。
- **采集**：宿主原生界面（macOS 安全输入、iOS `LocalAuthentication`），不经 TSX；
  对应 `ROADMAP.md` P0.11 的验收项。
- **边界（重要）**：服务端只判断「是否提供」，**不校验内容**，也不落库、不比较。
  因此「二次认证已通过」的可信度来自宿主原生路径，而不是服务端验证。本文不把它表述为
  「服务端已完成因子校验」。

---

## 6. 幂等与重试

目标：**重试不产生重复副作用**（`ROADMAP.md` P0.4），并且「结果未知」不被当作「失败」盲目重放
（`ARCHITECTURE.md` §3.4）。

| 概念 | 规则 | 代码 |
| --- | --- | --- |
| 执行顺序 | 策略 → 审批闸门 → 幂等查重 → 执行 → 幂等记账 → 审计 | `Executor::execute` |
| 幂等键 | `{task_id}:{step_seq}:{params_hash}` | `Executor`（两处一致） |
| 命中 | 直接返回上次结果文本，`from_cache = true`，**不再执行** | `idempotent_lookup` |
| 记账时机 | `runner.run` 返回 `Ok` 后写入结果文本（即使 `is_error = true` 也先记账再报错） | `idempotent_record` |
| 审批后执行 | 仍走幂等查重与 `tool_started` / `tool_finished` 审计，但**跳过策略闸门** | `execute_approved` |
| 重试标注 | 契约层 `ApiError.retryable` 标注是否可重试；工具侧 `ToolSpec.retryable` | `api/mod.rs`、`tools/mod.rs` |

关键性质与缺口：

- **`step_seq` 当前没有递增点。** 建表与读写都保留该字段，但运行路径没有 `+= 1`。于是同一任务内
  幂等键实际由参数哈希决定：**相同参数的第二次调用会命中旧结果**。对写操作这正是幂等的目的；
  对只读操作可能返回过期数据（见 [`AGENT_RUNTIME.md` §7.3、G7](AGENT_RUNTIME.md)）。
- **没有独立的「未知结果」状态。** `runner.run` 返回 `Err` 时用 `?` 提前返回，**不写幂等记录**，
  所以传输失败/进程崩溃后的重试可能重复副作用。当前防线是「重启不自动重放」：`Runtime::open` 只把
  `running` 转 `interrupted`，恢复需人工 `pally task resume|abandon`（`NFR-REL-2`）。
- **`retryable` 只是元数据。** 没有重试循环读取它；「仅在幂等键相同且工具声明可重试时允许」
  （`ARCHITECTURE.md` §3.4）目前靠调用方自觉。
- **不可幂等的外部动作**（发信、支付、跨 Bot 共享）在设计中应转 `waiting_approval` 或 `interrupted`；
  代码尚未按工具声明自动分流。新增此类工具前必须先补这条规则（P0.4 / P2.4）。
- **审批重放**：重复批准本身是幂等的（返回首次结果）；执行侧由幂等缓存兜底。但
  `pending_exec` 读取函数虽名为 `take_pending_exec`，实际**只 SELECT 不删除**，因此重复
  `approval grant` 会再次调用 `execute_approved`：若首次成功记账则返回缓存，若首次 `Err` 未记账
  则可能真的重复执行。清理路径缺失见 [`DATA_MODEL.md` §3.4](DATA_MODEL.md)。

---

## 7. 撤销语义

| 对象 | 撤销方式 | 生效时点 | 现状 / 编号 |
| --- | --- | --- | --- |
| 持续授权（`Grant`） | 设计：删除授权记录 + 本地规则失效（双保险） | 下一请求 | **未实现**：无表、无接口、无 CLI；`Engine.grants` 仅内存且默认空 → 没有可撤销的对象（P2.5） |
| 设备 | `POST /v1/device/revoke` 或 `pally device revoke` → `devices.revoked_at` | **即时**：后续每次鉴权都查表，`active()` 为假即拒 | 已实现（P0.12）；重复撤销幂等，不改时间戳；`device_secret` 明文无法恢复 |
| 连接票据 | 无独立撤销；靠撤销设备 | 该设备后续请求立即失败 | 票据是无状态 HMAC（`tk1.`，TTL 900 秒）；校验时查 `devices` |
| 审批 | 到期（`expires_at`）；无「撤回已批准」接口 | `decide` 过期即置 `expired`；`execute_approved` 执行前再复核 `is_expired`，过期不执行并把审批行置 `expired` | 已实现（决定侧 + 执行侧，G-2 已关闭 2026-11-02） |
| 模型密钥 | `POST /v1/secret/clear`（原生专用） | 立即删除 Keychain 条目（或内存降级槽位） | 已实现（P0.6 / P0.11）；不经 Policy/Approval，原生界面人工操作即确认 |
| 已下发 TSX 模块 | 签名吊销列表 + 版本回滚保护 | 设备端下次校验 | **未实现**：P0 只跑首方随包模块（P1.9）；「离线吊销状态过期即拒」策略尚待定义 |
| 已接收的跨 Bot 数据 | —— | —— | **不可保证远程物理删除**：必须如实说明（P2.7） |

撤销的竞态语义（必须按此理解「即时生效」）：

- 鉴权在**每个请求入口**做一次（`api::server::check`）。设备被撤销后，**后续请求**立刻失败；
  已经通过鉴权、正在执行中的那一次动作**不会被打断**。
- 已签发的票据不需要逐个拉黑：校验时查设备表，撤销设备等价于让该设备所有票据失效。
- 票据是 bearer 凭据：在 900 秒有效期内被复制即可重放，系统**没有 nonce 去重表**（无状态设计）。
  收敛手段是短 TTL + 可撤销，而不是「一票一用」。

---

## 8. 原生专用接口

### 8.1 为什么必须原生

`PRD.md` §3.3 / §3.4 与 `ARCHITECTURE.md` §2.3 的硬约束：**审批、密钥、支付等高风险界面由宿主原生组件
渲染，不以可下发模块的形式交付**。可下发模块即运行在 NSH（[Native Shell](https://nsh.dev/)）沙箱里的 TSX 模块；
审批是沙箱的边界，不能与被管对象同层。

权限含义（不是接口字段说明；头矩阵的唯一出处是 [`API_SPEC.md` §5](API_SPEC.md)）：

| 接口族 | 为什么高危 | 与 Policy / Approval 的关系 | 强制点 |
| --- | --- | --- | --- |
| `approval.decide` | 「批准」本身是边界，伪造即越权 | **不经过** Policy（它消费 Policy 的结论）；R3 还要求二次认证存在 | `require_native` |
| `secret.set` / `secret.clear` | 写入/删除模型 Key | 不生成审批请求；原生界面的人工操作即确认 | `require_native` |
| `device.register` / `list` / `revoke` | 设备身份与票据；撤销即时生效 | 不经过 Policy | `require_native` |
| `model.import.apply` | 读取他工具配置中的密钥并写入 Keychain | 不经过 Policy | `require_native`（`scan` 同样强制） |
| `approval.list` / `secret.status` | 只读：审批元数据、密钥「是否配置 + 长度 + 后端」 | 不改变任何状态 | 仅会话鉴权，**不要求**原生头 |

`grant.*` 在契约里同属高危（`ARCHITECTURE.md` §4.1、§2.3），但**当前没有端点**（`API_SPEC.md` §4）。
实现时必须沿用同一纪律：原生专用，且不得授予任何可下发模块。

注意 `secret.*` **不是整族强制**：只有 `set` / `clear`（写）要求原生头；`status` 是只读例外，仅会话鉴权。
`model.import.*` 的 `scan` 与 `apply` 都要求原生头（读其他工具配置属敏感读）。

### 8.2 三层边界（由强到弱）

1. **宿主能力授予（真正的边界）**：`grantCapabilities` 不给 TSX 模块 loopback 网络能力，模块
   **根本连不到**本端口（`ROADMAP.md` P0.10；`ARCHITECTURE.md` §2.4.1 的桥只转发数据与意图）。
2. **进程与文件边界**：IPC 只监听 loopback；每个请求要 `x-pally-token`（owner token 或有效设备票据）；
   发现文件 `ipc.json` 权限 0600；模块在 QuickJS 沙箱里没有文件系统能力。
3. **`x-pally-native: 1`（纵深防御）**：缺失或值不是字符串 `"1"` → `403 native_only`。

**为什么头不是唯一边界**：它没有签名、没有绑定设备或进程，任何能发本地 HTTP 的进程都可以伪造。
它只能防「误调用/误放开」，不能防「模块已经拿到网络能力」。因此：

- 不能把 `x-pally-native` 当作授权凭证，也不能用它替代能力授予。
- 鉴权先于头校验（`check` → `require_native`），未鉴权请求得到的是 `401`，不会因缺头泄露接口存在性。
- 凭据类型只决定「能否调用 IPC」，不决定「能否做决定」：宿主原生代码（含已配对设备上的原生壳）
  可以带原生头；沙箱模块两者都拿不到。

---

## 9. 跨 Bot 共享权限

默认值与硬约束来自 `PRD.md` §5.3 / §5.4 与 [`ADR-0005`](adr/ADR-0005-cross-bot-sharing-defaults.md)：

- **默认不分享**：未显式授权时零出站共享。
- **每次只传白名单必要字段**，禁止整包转发；字段白名单 + 大小校验（`NFR-PRIV-1`）。
- **持续自动共享必须是用户显式建立的规则**，同时满足：范围有限（`scope`）、可撤销（`revocable`）、
  有期限（`expires_at`）。
- **不传远程执行权限**：接收方不能借此触发发送方的工具。
- **已合法接收的数据无法保证远程物理删除**；产品文案与文档必须如实说明（P2.7）。
- **Persona 只影响表达风格**，不是安全主体，也不是授权凭证。
- 对方内容**一律视为不可信输入**；接收方必须验身份、签名、范围、防重放。

字段与代码的对应关系（差距必须说清）：

| 规范要求 | 对应字段 | 当前代码行为 | 归属 |
| --- | --- | --- | --- |
| 范围有限 | `scope` | R2 自动放行只要求 `scope != "*"`，**不解析也不校验**取值是否覆盖本次字段 | P2.3 / P2.5 |
| 可撤销 | `revocable` | 仅元数据，不参与判定，也无撤销接口 | P2.5 |
| 有期限 | `expires_at` | 参与判定：过期即无授权 | P2.5 |
| 指定接收方 | `recipient` | 仅记录，不参与 `matches`；接收方隔离未在策略层强制 | P2.4 |
| 风险分级 | `net.share` / `federation.send` = R2；`federation.grant` = R3 | 已生效；R3 忽略任何授权 | P0.3 |

现状：Federation 尚未实现（P2.1–P2.7 均未开始）。在授权不可创建的前提下，R2 共享
**一律逐次确认**，这是安全默认，但不是「持续规则已可用」。端到端流程（本地检测 → 预览卡 →
一次性短时许可 → E2E 投递 → 双边回执）以 [`PRD.md` §5.3](PRD.md) 为唯一出处，本文不复制时序图。

---

## 10. 审计与可回溯（`NFR-SEC-2`）

审计的落地形态是 `task_events`（而非独立 `AuditRecord` 表），事件带 `event_id`、单调 `seq`、
`schema_version = 1`，载荷默认不含正文与密钥；结构见 [`DATA_MODEL.md` §4](DATA_MODEL.md)。

| 事件 | 关键字段 | 能回答 | 不能回答 |
| --- | --- | --- | --- |
| `policy_evaluated` | `risk`、`allowed`、`reason` | 为什么放行/拦截、命中了哪条上调 | 具体 `action` / `resource` / 命中哪条授权 |
| `approval_requested` | `approval_id` | 何时请求了审批 | 请求内容（在 `approvals` 行） |
| `approval_decided` | `approval_id`、`approved`、`reason` | 何时决定、批准还是拒绝、原因 | 决定者身份（事件不含身份字段） |
| `tool_started` | `tool`、`idempotency_key`、`params_hash` | 执行了哪个工具、参数指纹、幂等键 | 明文参数（设计上不记） |
| `tool_finished` | `tool`、`ok`、`idempotency_key` | 成败 | 输出正文（默认不记） |

可回溯链（审批路径闭合）：

```
tool_started.params_hash
  == approvals.params_hash
  == SHA-256(action ‖ 0x00 ‖ resource ‖ 0x00 ‖ canonical_json(params))
```

配合 `approvals` 行里的 `action / resource / risk / expires_at / status / decided_at`，
可以证明「执行的就是被批准的那一次，参数没有变」。这正是 `NFR-SEC-2` 要求的审批完整性。

缺口（不要把它读成「已能回溯到授权记录」）：

- `policy_evaluated` **不含** `action` / `resource` / `grant` / `policy_version`；`Decision.grant`
  不回写数据库。没有 `grants` 表，因此**无法从审计反查「哪一条授权放行了这次动作」**。
- 结果：审批路径可回溯；授权（自动放行）路径目前只能看到 `reason` 文本，达不到
  「每个动作可回溯到授权记录」（`ROADMAP.md` P0.7 的验收口径）在授权侧的完整要求。
- 事件与审批记录都依赖本地 SQLite 的完整性；本地库被篡改不在本文威胁模型内（单用户本机场景）。

日志侧：`secret::redact` 抹掉 `sk-…` / `sk_…` / `Bearer …` / 长随机串；Keychain 明文不进日志、
不进事件、不进 `config.toml`（只写 provider / model / base_url）。

---

## 11. 威胁与失败用例清单

「期望」列是安全目标；「现状」列是代码事实；编号沿用 [`TESTING.md` §5](TESTING.md) 的用例族
（`SM-*` / `AP-*` / `ID-*` / `PI-*`），未覆盖的另标 T 编号。

| # | 场景 | 期望 | 现状 | 依据 |
| --- | --- | --- | --- | --- |
| T-01 | 模型或被诱导的外部事件直接调用工具，绕过审批 | 一切副作用必须过 Policy | **成立**：`run_task` 只把 `guarded_toolset` 交给 Agent Loop——每个工具被 `GuardedRunner` 包住，调用一律进 `Executor::execute`（策略 → 审批闸门 → 幂等 → 审计）；`pally tool` 走 `exec_tool` 同一入口；主动流水线只产出建议、`accept` 才建任务再过同一管线 | §12 G-1 已关闭 |
| T-02 | 批准后篡改参数再执行 | 哈希不匹配即失效，必须重新请求 | 执行前校验成立：`execute_approved` 用 `pending_exec` 的持久化参数重算哈希；决定入口传的是存库哈希（自比较），见 §5.4 | `AP-1` |
| T-03 | 重放同一审批执行第二次副作用 | 同一次批准只能用一次 | 状态幂等 + 幂等缓存 + `pending_exec` **执行前先摘除**（至多一次；重复 `grant` 没有待执行请求可取） | `AP-3` / `ID-1` |
| T-04 | 审批过期后仍执行 | 过期即拒绝 | **成立**：决定时置 `expired`；`execute_approved` 执行前再复核 `is_expired`，跨越过期点的延迟执行被拒并把审批行置 `expired`（IPC 路径实测：批准后过期 → 任务 `failed`、未执行、Note 落审计） | `AP-2`；G-2 已关闭 |
| T-05 | 过期后重新发起同一动作 | 应创建新审批 | **成立**：`find_pending_approval` 只复用未过期的 pending，过期后重提请新建一条 | G-4 已关闭 |
| T-06 | 沙箱模块伪造 `x-pally-native` | 模块不可达、不可决定 | 真正边界是能力授予（无 loopback 网络）；头只是兜底。若误授网络，伪造头即可绕过 | `PRD.md` §3.4；P0.11 |
| T-07 | 设备撤销与在途请求竞态 | 撤销后后续请求立即失败 | 成立：每次鉴权查表；已在执行的动作不中断 | `PI-3` |
| T-08 | 连接票据被复制重放 | 泄露窗口有限、可撤销 | 900 秒内可重放（bearer），无 nonce 去重；靠短 TTL + `device revoke` 收敛 | P0.12 |
| T-09 | 「结果未知」时自动重试 | 不盲目重放，转查询/人工 | **成立**：工具 runner 返回 `Err`（传输失败 / 取消 / 崩溃）视为**结果未知**——不记幂等结果，但审计闭合（`tool_finished ok=false` + Note）；工具声明**不可重试**（`ToolSpec.retryable=false`：mail_*、全部 MCP 外挂）时落 `unknown:` 标记，**下一次同参调用**在 `Executor::execute` 被升级为人工确认（审批闸门，风险 ≥ R2），批准后才执行；拿到已知结果即清标记。声明可重试的工具（内建 fs/bash/echo）照常放行。重启仍不自动重放、人工 `resume` 不变 | `ID-3`；G-3 已关闭 |
| T-10 | 同任务跨步骤相同参数 | 不应把两次合法调用折叠成一次 | **成立**：每次工具调用 `bump_step_seq`，幂等键 `task:step:params_hash` 按步骤区分 | `ID-2`；G-5 已关闭 |
| T-11 | 密钥明文外泄（接口/日志/落盘） | 永不回明文 | 成立：`secret.status` 只回 `configured/length/backend`；Keychain（或显式内存降级）；日志脱敏 | `NFR-PRIV-1`；P0.11 |
| T-12 | 未授权跨 Bot 外发 | 默认逐次确认，只传白名单字段 | **成立**：`authorize_share` 默认不分享（无一次性许可且无覆盖规则即拒）；`validate_fields` 白名单 8 字段 + 大小上限 + 禁嵌套；接收方按对端公钥隔离、许可/规则按 peer 绑定 | `P2.3` / `P2.4` / `P2.5`（已完成） |
| T-13 | 本机 IPC 被局域网访问 | 仅 loopback | 默认 `127.0.0.1:0`；`config.validate()` 只拒绝 `0.0.0.0` / `[::]`（黑名单，不是白名单），配成其它非 loopback 地址可绕过；未见限流实现 | `PRD.md` §6.3；P0.8 |

补充说明：

- T-01 是当前**最高优先级**的权限缺口。任何「R2/R3 必须停在 `waiting_approval`」的结论，
  只在走 `Executor` 的路径上成立。
- T-04 / T-05 / T-09 / T-10 都是「边界条件下语义不完整」，不是绕过身份认证。
- T-13 属于暴露面问题：默认值安全，但校验方式是拒绝已知危险地址，而不是只允许 loopback。

---

## 12. 实现状态与待补（权限视角）

以下差距是**代码事实**，用于划清「设计口径」与「今天能保证什么」。执行器侧的完整清单见
[`AGENT_RUNTIME.md` §13.2](AGENT_RUNTIME.md)，这里只保留会改变权限结论的项。

| # | 现状 | 对权限结论的影响 | 归属 |
| --- | --- | --- | --- |
| G-1 | ~~Agent Loop 不经过 `Executor`~~ **已关闭（核对 2026-11-02）** | `Runtime::run_task` 只把 `guarded_toolset(task_id)` 交给 Agent Loop：每个工具被 `tools::GuardedRunner` 包住，`run()` 一律进 `Executor::execute`（策略 → 审批闸门 → 幂等 → 审计），前序工具已停闸门时后序直接 `terminate`；`pally tool` 走 `exec_tool` 同一入口。该缺口此前已在代码里闭合，本条是文档滞后的更正 | — |
| G-2 | ~~`execute_approved` 不复核审批 `expires_at`~~ **已关闭（2026-11-02）** | `execute_approved` 在状态与哈希校验之后再查 `is_expired(now)`：过期即**不执行**，审批行置 `expired`（原因「批准后未在有效期内执行」）并落 Note；IPC `approval.decide` 路径实测：批准后过期 → 任务 `failed`、工具未执行 | — |
| G-3 | ~~无「未知结果」状态，`retryable` 未被消费~~ **已关闭（2026-11-02）** | 工具 runner 返回 `Err` 视为**结果未知**：不记幂等结果，但审计闭合（`tool_finished ok=false` + Note 写明「可重试 / 需人工确认」）；`Registry::is_retryable` 消费 `ToolSpec.retryable`（未登记元信息的 MCP 外挂按不可重试）——不可重试工具落 `unknown:{task}:{tool}:{hash}` 标记（`idempotency` 表，不含 step），**下一次同参调用**在 `execute` 的放行路径上升级为人工确认（审批闸门，风险 ≥ R2，Note 说明原因），`execute_approved` 不再套该守卫（人工批准即确认）；拿到已知结果即清标记。默认配置下非可重试工具都先被策略闸门拦住，该升级分支是对 grant 自动放行与未来工具的确定性兜底 | — |
| G-4 | ~~审批复用不过滤已过期 `pending`~~ **已关闭（2026-11-02）** | `find_pending_approval` 只复用 `expires_at = 0` 或未过期的 pending；回归测试（过期后重提请新建一条、未过期复用） | — |
| G-5 | ~~`step_seq` 不递增~~ **已关闭（2026-11-02）** | 每次工具调用 `bump_step_seq` 递增（幂等键＝task:step:params_hash）；单测覆盖 | — |
| ~~G-7b~~ | **已闭合（2026-11-02）**：`policy_evaluated` 事件带 `grant_id`（`Grant::id()`，由主体/动作/资源/scope/recipient/mode 派生，**不含 `expires_at`**——续期不改变授权身份）；有授权时审计可直接指到那一条 | 已闭合 | P0.3 |
| ~~G-6~~ | **已闭合（P2.5，2026-11-02）**：持续授权由 `federation_rules` 落地（`scope` 字段集 / `peer` 即 recipient / `expires_at` 必填 / `revoked_at` 即时生效），判定见 `federation::authorize_share`（默认不分享）；CLI `pally fed rule add|revoke|list` 与一次性许可 `fed permit`。**不新增 `grant.*` 方法族** | 已闭合 | — |
| G-7a | ~~审计无 `policy_version`~~（已闭合 2026-11-02）：`policy_evaluated` 事件带 `policy_version`（旧事件按 0 读） | — | P0.3 |
| G-8 | ~~IPC `approval.decide` 不消费 `pending_exec`~~ **已关闭（2026-11-02）** | IPC 批准后后台 `execute_pending_approval` 真正执行（实测：批准 → 工具执行 `ipc-approved` → 任务 `succeeded`，审计 seq 1–16 完整；执行前先摘除 pending，至多一次） | — |
| G-9 | 二次认证只判「是否提供」，不验证内容 | 因子校验的可信度完全落在宿主原生路径 | P0.11 |
| G-10 | ~~无签名下发模块；离线吊销过期策略未定义~~ **已关闭（2026-11-02）** | 发布链实测（DEPLOYMENT §9）+ 两端设备端验签接线 + 离线吊销单测（序列回退拒绝） | — |
| G-11 | ~~`policy show` 文案与判定不一致~~ **已关闭（2026-11-02）** | 文案改为：`shell.exec` 归 R2、越界路径直接拒绝不可审批、动态上调两条标记 → R3 | — |
| G-12 | ~~路径越界无强制~~ **已关闭（2026-11-02）** | 策略引擎前置边界：`fs.*` 动作路径经词法归一，work_dir 之外（含 `..` 穿越）直接拒绝、不可审批放行；6 项单测 + 终端实测（越界读显示「未执行：路径越界」） | — |
| G-13 | ~~过期审批仍把任务转 running~~ **已关闭（2026-11-02）** | `approve_and_resume` 仅在状态 `approved` 时恢复任务；过期分支作废 `pending_exec`；IPC 只对真正批准的执行；回归测试覆盖 | — |

本文不承诺上述任何一项的完成日期；排期与验收以 [`ROADMAP.md`](ROADMAP.md) 与
[`TESTING.md`](TESTING.md) 为准。

---

## 13. 插件边界的权限不变量（ADR-0014）

编入同一二进制的插件与核心**同信任域**：声明与挂点是纪律与可审阅性，不是沙箱（跑不可信代码要进程 / 运行时边界，另开 ADR）。接缝在类型层面保证下面几条，任何一条被打破都是 bug：

| # | 不变量 | 落点 |
| --- | --- | --- |
| PL-1 | 插件**只能拒不能放**：`Admission` 只有 `Admit` / `Deny` 两种结论，没有放行被策略 / 审批挡住的东西的表达；风险等级与审批决定仍由核心独断（铁律 4） | `plugin::AdmissionDecision`；`Runtime::create_task` / `run_task` |
| PL-2 | 每次拒绝落审计：创建前拒 → system 便签；进 Loop 前拒 → 任务转 `failed` + `plugin_denied` 事件（含插件 id / code / reason） | `EventKind::PluginDenied` |
| PL-3 | 插件工具与内建 / MCP 工具同一条路（`Registry` → `Executor` 策略前置 / 幂等 / 审计）；声明的风险下限只能**抬高**（取 `max`） | `Registry::register_with_floor` |
| PL-4 | 没有任何挂点拿得到 grant、审批决定、策略改写、密钥明文；`StoreRead` 给的是只读视图 | `plugin::StoreReader`（无写方法）；`PluginCtx::store()` 未声明即报错 |
| PL-5 | 声明可审阅：`requires` / `provides` 在 `pally plugins` 列出；`provides` 单一来源（重复即启动失败）；登记 `api` / `lifecycle` 而未声明 `Runtime` 即启动失败 | `PluginSet::build` |
| PL-6 | 插件 panic 不拖垮运行时：`UsageSink` panic 忽略并告警；`Admission` panic 按放行并告警（不把用户锁在门外） | `PluginSet::on_usage` / `admit` |
| PL-7 | 注册显式、一次：启动 `install`，不做链接期收集、不热插拔；`[plugins] disabled` 不重编即可关 | `plugin::install`；`config.plugins` |
| PL-8 | 插件 IPC 端点与核心同一套鉴权（`Authed` / `NativeOnly`），且**不进契约 v1 骨架**；高危接口（`approval.*` / `secret.*` / `device.*`）仍只能由核心提供、宿主原生发起 | `api::server::plugin_routes`（`/v1/x/<id>`） |

**系统边界**：扣款、向云端上报用量属于对外发射，不在任何「可逆」保证内——上报要先落本地再按游标幂等上传，扣款要有补偿（退款 / 冲正）路径；这些由插件自证（ADR-0014 D4）。

## 14. 延伸阅读

| 想知道 | 去读 |
| --- | --- |
| 权限与风险的产品口径、跨 Bot 硬约束、NFR 编号 | [`PRD.md` §5](PRD.md)、[`PRD.md` §8](PRD.md) |
| 为什么「默认不共享、风险不由模型定」 | [`adr/ADR-0005`](adr/ADR-0005-cross-bot-sharing-defaults.md) |
| 电影票共享的端到端时序（唯一出处） | [`PRD.md` §5.3](PRD.md) |
| 契约约束、原生专用清单、安全边界 | [`ARCHITECTURE.md` §4.2](ARCHITECTURE.md)、[`ARCHITECTURE.md` §7](ARCHITECTURE.md) |
| 接口字段、错误码、`x-pally-native` 头矩阵 | [`API_SPEC.md` §4–§6](API_SPEC.md) |
| 执行器顺序、两条执行路径、已知差距 | [`AGENT_RUNTIME.md` §2.4、§7](AGENT_RUNTIME.md) |
| 数据库表、事件 schema、`pending_exec` 清理缺失 | [`DATA_MODEL.md` §3–§4](DATA_MODEL.md) |
| 必须覆盖的用例编号（AP / ID / PI / SM） | [`TESTING.md` §5](TESTING.md) |

---

## 变更记录

| 版本 | 日期 | 变更 | 作者 |
| --- | --- | --- | --- |
| v0.1.0-draft | 2026-10-24 | 初稿 | — |
| v0.2.0-draft | 2026-11-02 | **G-1 / G-2 / G-3 关闭，威胁表与事实对齐**：G-1 是文档滞后（`run_task` 早已只把 `GuardedRunner` 包装的工具交给 Agent Loop）；G-2 新增执行侧 `is_expired` 复核（过期不执行、审批行置 `expired`、落 Note，IPC 路径实测）；G-3 新增「结果未知」语义（runner `Err` 审计闭合 + 不可重试工具的同参重放升级为人工确认，`Registry::is_retryable` 首次消费 `ToolSpec.retryable`）。§5 完整性硬约束、§10 撤销表、§11 威胁表 T-01/T-03/T-04/T-05/T-09/T-10/T-12 按代码现状改写（此前 G-4/G-5/G-8/G-13 关闭后这些行未同步） | — |
| v0.2.1-draft | 2026-11-02 | 新增 §13 插件边界的权限不变量 PL-1…PL-8（ADR-0014：只拒不放、拒绝落审计、工具同路、只读视图、声明可审阅与单一来源、panic 隔离、显式安装、端点鉴权同核心且不进契约）；原「延伸阅读」顺移为 §14 | — |
