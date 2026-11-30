# PERMISSIONS — 授权、风险分级与审批

| 字段 | 值 |
| --- | --- |
| 文档编号 | PALLY-PERMISSIONS |
| 状态 | 生效 |
| 负责 | 授权字段与匹配、R0–R3 分级与上调、审批绑定完整性、撤销语义、原生专用边界、助理间共享的范围与两条硬线、审计口径 |
| 上游 | `PRD.md` §5、§8；`ARCHITECTURE.md` §4.2、§7；ADR-0005 |
| 下游 | `AGENT_RUNTIME.md`（执行路径）、`API_SPEC.md`（接口形状与头矩阵）、`DATA_MODEL.md`（落库与事件）、`TESTING.md`（用例族） |

> 本文回答四个问题：**谁能做什么、要不要人批、批的是哪一次、撤销后什么时候生效**。
> 需求口径以 `PRD.md` §5 与 §8 为准；实现口径以 `apps/backend/src/` 为准。两者不一致时以代码为准，并在正文标注。
>
> **迁移期有两套实现**（ADR-0050）：Go 版在 `apps/backend/src/{policy,approval,tools}`；
> Go 版在 `apps/backend/internal/{policy,approval,gate,tools}`，语义与本文一致（分级表、上调规则、
> 边界直拒、绑定四元组、幂等决定、过期清扫、工具准入与幂等记账），判定**均不由模型或 UI 决定**。
> Go 版的工具集默认开启，每个调用都经闸门与记账。
>
> 本文**不复制** `PRD.md` §5.3 的共享时序，也**不复制**接口头矩阵（见 [`API_SPEC.md` §5](API_SPEC.md)）。

---

## 1. 本文职责与不负责

| 本文负责 | 本文不负责（去哪看） |
| --- | --- |
| 授权字段（`Grant`）的语义、取值与匹配规则 | 产品需求与优先级（[`PRD.md`](PRD.md)） |
| 风险等级 R0–R3 的定义、默认处理与动态上调规则 | 组件结构与调用关系（[`ARCHITECTURE.md`](ARCHITECTURE.md)） |
| 审批绑定、参数哈希、过期与二次认证的完整性要求 | 接口字段、错误码、`x-pally-native` 头矩阵（[`API_SPEC.md`](API_SPEC.md)） |
| 幂等键与重试的**权限含义**（防重复副作用） | 表结构、事件 schema（[`DATA_MODEL.md`](DATA_MODEL.md)） |
| 撤销语义：授权、设备、票据、密钥、模块 | 执行器内部顺序（[`AGENT_RUNTIME.md` §7](AGENT_RUNTIME.md)） |
| 原生专用接口的**权限边界**（谁可以决定） | 测试用例族与门禁（[`TESTING.md` §5](TESTING.md)） |
| 助理间共享的范围与两条硬线 | UI 交互细节（`shared/ui/`、`shared/ui/COMPAT.md`） |
| 审计可回溯口径（`NFR-SEC-2`） | 交付排期（[`ROADMAP.md`](ROADMAP.md)） |

---

## 2. 权限模型总览

一次有副作用的动作要过四道关，顺序固定：

| 阶段 | 回答的问题 | 组件 | 代码落点 | 不通过时 |
| --- | --- | --- | --- | --- |
| ① 判定 | 这属于哪一级风险、缺不缺授权？ | Policy Engine | `policy::Engine::evaluate_with_floor` | 需要审批 → ②；`Denied`（不可审批的拒绝，如 `fs.*` 路径越界） |
| ② 审批 | 人批准的是哪一次动作？ | Approval Service | `approval::Service::request/decide` | 停在 `waiting_approval` 或转 `rejected` |
| ③ 执行 | 现在要跑的还是被批准的那一次吗？ | ToolExecutor | `tools::Executor::execute` / `execute_approved` | 哈希不符或已过期 → 报错，必须重新请求 |
| ④ 审计 | 事后能否还原判定与决定？ | Event Store | `task_events`（`policy_evaluated` 等） | — |

两条硬约束贯穿全文：

- 判定是**确定性**的：只读动作、授权集合、当前时间；不调用模型、无随机分支。
- 判定与批准是**两件事**：Policy 说「属于 R3、需要人批」，Approval 才记录「人批了这一次」。

**所有工具调用入口都受控**：Agent Loop 的放行在 octet 准入钩子（`engine::PolicyHook`，ADR-0047——判定仍是本文件的确定性规则，需审批时 in-flight 等待人工决定），记账经 `Executor::execute_admitted`；`pally tool` 走 `Runtime::exec_tool`（Executor 完整前置：策略 → 审批闸门 → 幂等 → 审计）。MCP 工具与 Pally Kit 工具同路。不存在绕过策略判定、审批闸门、幂等查重与审计的第二条执行路径。

---

## 3. 授权字段（`Grant`）

`PRD.md` §5.1 定义 9 个字段；`policy::Grant` 逐字段落地，结构如下（字段名与 PRD 一致）：

| 字段 | 类型 | 语义 | 取值 / 约定 | 代码行为（可验证） |
| --- | --- | --- | --- | --- |
| `subject` | `String` | 授权主体 | 本机为 owner（单用户） | **只记录**：`matches` / `evaluate` 都不读它 |
| `action` | `String` | 动作类别 | 如 `fs.read`、`net.share`、`key.rotate`；`*` = 任意 | 精确相等或 `*`；**不做前缀匹配** |
| `resource` | `String` | 资源标识 | 路径、URL、接收方、日历 id；`*` = 任意 | 精确相等、`*`，或目标以 `{grant.resource}:` 开头（冒号分段前缀） |
| `scope` | `String` | 授权范围 | 如字段白名单 `ticket:title,time`；`*` = 不限制 | R2 自动放行只要求 `scope != "*"`；**scope 内容不参与校验** |
| `recipient` | `Option<String>` | 接收方（助理间共享不使用） | 保留未用 | **只记录**：不参与 `matches` |
| `expires_at` | `i64` | 到期时间 | UNIX epoch **毫秒**；`<= 0` 表示无到期 | `now >= expires_at` 即过期；过期授权在查找阶段被过滤 |
| `mode` | `String` | 授权形态 | `once` / `always` / `rule` | 只有 `rule` 能让 R2 自动放行；`once` **没有用后即焚逻辑** |
| `revocable` | `bool` | 是否可撤销 | `true` 表示可撤销 | **只记录**：不参与判定，策略层无撤销接口 |
| `policy_version` | `u32` | 授权所属策略版本 | 随授权记录 | **只记录**：不校验与 `Engine::policy_version` 一致 |

`Grant::id()` 由「主体 + 动作 + 资源 + scope + recipient + mode」派生（SHA-256 前 8 字节 hex），
**不含 `expires_at`**——续期不改变授权身份，审计里同一条授权不会分裂成多个 id。

### 3.1 匹配规则（`Grant::matches`）

`action` 与 `resource` 是**两套不同的匹配语义**：

- **动作**：`g.action == action.action` 或 `g.action == "*"`。写 `fs` 不能覆盖 `fs.write`。
- **资源**：`g.resource == "*"`、精确相等，或 `action.resource` 以 `"{g.resource}:"` 开头。

资源匹配的实际效果（按代码逐条列出）：

| 授权里的 `resource` | 动作的 `resource` | 是否命中 | 原因 |
| --- | --- | --- | --- |
| `bot:peer` | `bot:peer` | 是 | 精确相等 |
| `bot` | `bot:peer` | 是 | 目标以 `bot:` 开头 |
| `bot` | `bot2:peer` | 否 | 前缀必须带冒号边界 |
| `/tmp` | `/tmp/a.txt` | **否** | 路径没有冒号边界，只能精确匹配 |
| `*` | 任意 | 是 | 通配 |

> 结论：**路径级授权只能精确到单个路径**（或用 `*` 全放），不存在目录级授权。工作目录边界由策略引擎
> 前置强制（§4.3），不靠 `resource` 前缀实现最小权限。

### 3.2 有效期与「过期即无授权」

```rust
pub fn is_expired(&self, now: i64) -> bool {
    self.expires_at > 0 && now >= self.expires_at
}
```

- `expires_at <= 0` 表示**无到期时间**，`is_expired` 永远返回 `false`。正常链路不应产生这种授权：长期授权按
  ADR-0005 必须有期限，`expires_at` 由创建方显式填写。
- `evaluate_with_floor` 选授权时条件是 `g.matches(action) && !g.is_expired(now)`，因此**过期授权等价于不存在**：
  不会参与 R1 自动放行，也不会参与 R2 的 `rule` 放行。
- 代码在选完之后还有一段「命中的授权已过期 → 视为无授权」的 `reason` 分支；由于选取阶段已过滤，
  该分支当前**不可达**（冗余代码，不影响行为）。

### 3.3 落地状态

- `Grant` 的**结构与匹配逻辑**已实现并有单元测试（`rule_grant_auto_allows_narrow_scope`、
  `expired_grant_does_not_allow`、`params_hash_is_order_insensitive`）。
- **没有** `grants` 表、没有持久化、没有 `grant.*` 端点、没有 CLI 授权命令；`Runtime` 使用
  `Engine::permissive_local()`，其 `grants` 为空。因此**策略层无法创建一条真实授权**。
- 结果：**经 `Executor` 的** R1 靠 `auto_r1` 白名单自动执行并留审计；R2 默认在 `allow_all` 下自动执行，仅手填 `ask` 时逐次确认；R3 恒为强确认（不受模式影响）。
- 助理间共享不产生授权对象，因此 `Grant` 不承载共享授权（§9）。
- 表结构层面的同一事实见 [`DATA_MODEL.md` §2](DATA_MODEL.md)（`Policy` / `Grant` 行为「无表」）。

---

## 4. 风险等级 R0–R3

### 4.1 定义与默认处理

定义列沿用 `PRD.md` §5.2 的措辞；「判定后行为」列是 `Engine::evaluate_with_floor` 的实际分支。

| 等级 | 定义（PRD §5.2） | 判定后行为（代码） | 需要审批 | 二次认证 |
| --- | --- | --- | --- | --- |
| R0 | 只读低风险 | 直接放行，不看授权 | 否 | 否 |
| R1 | 可逆本地操作 | 命中授权 **或** 动作在 `auto_r1` 白名单 → 自动执行；否则需确认 | 视配置 | 否 |
| R2 | 对外披露 / 通信 | 仅当命中 `mode == "rule"` 且 `scope != "*"` 的未过期授权才自动；默认 `allow_all` 模式下自动；手填 `ask` 时逐次确认 | 默认是 | 否 |
| R3 | 高影响副作用 | 一律进入强确认；**忽略任何授权**（有 `rule` 也不能自动） | 是 | 是 |

补充事实：

- `needs_approval` 与 `requires_second_factor` 是 `Decision` 的独立字段；
  `requires_second_factor = (risk == R3) && needs_approval`，对 R3 恒为 `true`。
- `Engine::permissive_local()`（`Runtime::open` 使用）把 `BASE_RULES` 里所有 R1 前缀放进
  `auto_r1`，所以 **R1 默认自动执行并留审计**；`Engine::new(grants)` 的 `auto_r1` 为空，
  同样动作会变成「需确认」。这是「按配置自动执行」的两种形态。
- R0 不看授权：只要没被上调，只读就是放行。
- **审批模式**（`GET/POST /v1/policy/mode`，config `approval_mode`）：默认 `allow_all`，R2 自动执行并留审计；手填 `ask` 才回到上面的逐次确认。R3 不受模式影响，仍逐次强确认；`fs.*` 越界路径仍直接拒绝（不可审批）。模式由 CLI 持久化并注入 Policy Engine 的共享句柄；界面不提供切换入口。

### 4.2 基础分级表（`BASE_RULES`）

按代码顺序列出；匹配方式是 `action.starts_with(prefix)`，**先命中者胜**，未命中任何前缀 → `R1`。

| 动作前缀 | 基础风险 | 说明 |
| --- | --- | --- |
| `fs.read` / `fs.list` / `fs.grep` / `fs.find` | R0 | 只读 |
| `audit.` | R0 | 审计查询（按命名假定只读） |
| `echo` | R0 | 原样回显（离线冒烟用，无副作用） |
| `skill.read` | R0 | 本机技能说明只读查询（`skill_read`）：按名称读 `<data_dir>/skills/` 或 `~/.agents/skills/` 下的 `SKILL.md` 正文，校验技能名并限制目录穿越；不联网、无副作用 |
| `meme.read` | R0 | 本机网络梗库只读查询（`meme_lookup`）：读 `<data_dir>/memes.db` 与内置种子，不联网、无副作用。匹配大小写不敏感，支持标题括号剥离与前缀 / 反向 / 包含四档；日常常用词（如 `房间` / `nice`）要求消息在问梗或本身就是裸词。注意：查询文本会进入策略求值的 `resource`，含「token / secret / password」等敏感词时会按通用规则上调 R3，属预期行为 |
| `fs.write` / `fs.edit` | R2 | 可逆本地写，逐次确认（审批卡；`allow_all` 模式下自动）——沿用 bash/write/edit 逐次确认语义 |
| `shell.exec` | **R2** | 任意命令，默认逐次确认 |
| `connector.read` | R1 | 连接器读（含邮件读：`mail_list` / `mail_read`） |
| `location.read` | R1 | 当前位置（`location_current`，ADR-0043 + ADR-0044）：坐标由**宿主原生**取位（CoreLocation / CLLocationManager）经原生专用端点回传，CLI 自己不读系统定位也不从 IP / 时区推断；自动放行留审计。**披露面**：坐标会进模型上下文，随后续提示词发往模型供应商（BYOK 下是用户自己配的那家）——边界由「工具请求时按需弹系统授权框 + 用户显式关闭总开关」与「模型是否调用」承担；工具描述要求只在必要时调用 |
| `memory.read` / `memory.write` | R1 | 长期记忆读 / 写删（本库 `memories` 表，模型主动存取，自动放行留审计） |
| `soul.write` | R1 | Soul 自我追加（本库人格底稿，模型经 `soul_note` 自我调整，append-only） |
| `project.read` / `project.write` | R1 | 项目共享上下文读 / 写（本库 `project_docs` 表，模型经 `project_note` 记录结论，同标题覆盖；ADR-0034） |
| `craft.build` | R1 | Craft 应用落盘（模型现写的网页写进 `craft/<id>/`；ADR-0037）。**编译链路已取消**：该动作随 TSX 链路一起待清理移除 |
| `task.steer` / `task.cancel` | R1 | 前台 Chat Agent 对后台任务的控制（双 Agent，ADR-0033/0045）：`agent_steer` 把排队消息捞成 steering 注入（失败原样回队首，绝不丢消息），`agent_cancel` 取消任务；可对 `waiting_approval` 任务调用，取消时同步拒绝其名下未决审批以关闭界面审批卡（绝不代替用户批准）。都是**任务级工具**（构造时钉住默认任务，可传 `task_id` 指定，经准入钩子 + 记账管线，ADR-0047），审计落在目标任务的事件流；R1 自动放行留审计。后台任务侧的真实审批闸门照常生效 |
| `agent.state` | R1 | Pally Kit（ADR-0047）：`todo` / `goal` / `plan_mode_*` / `ask_user` 与 octet 协作工具的 `wait_agent` / `list_agents`——本地会话状态与观察面，自动放行留审计 |
| `connector.write` | R2 | 连接器写 |
| `mcp.call` | R2 | 外部 MCP 工具，宿主不可知其副作用 |
| `web.fetch` | R2 | 外部网络动作（`webfetch`）：插件宿主下线后暂无内建工具产出该动作，MCP 侧走 `mcp.call`；逐次确认 |
| `agent.delegate` | R2 | 子代理委派（ADR-0047，octet 原生 V2 协作运行时）：`spawn_agent` / `followup_task` / `send_message` / `interrupt_agent`——子代理可继续执行任意工具，逐次确认 |
| `net.share` | R2 | 对外共享 |
| `federation.send` | R2 | **已下线**（跨用户共享移除，ADR-0005） |
| `calendar.write` | R2 | 写日历 |
| `mail.send` | R2 | 发信 |
| `key.` / `device.` / `approval.` / `grant.` | R3 | 密钥、设备、审批、授权本身 |
| `payment.` | R3 | 支付 |
| `federation.grant` | R3 | **已下线**（同上） |

工具名到动作类别的映射（`tools::tool_action`）：`read`→`fs.read`、`ls`→`fs.list`、`grep`→`fs.grep`、
`find`→`fs.find`、`write`→`fs.write`、`edit`→`fs.edit`、`bash`→`shell.exec`、
`photos_recent`/`music_now_playing`/`notes_list`/`reminders_list`/`calendar_today`/`mood_check`/`heart_rate_check`/`sleep_check`/`mail_list`/`mail_read`→`connector.read`、`location_current`→`location.read`、`mail_send`→`mail.send`、`reminder_add`→`connector.write`、`calendar_add`→`calendar.write`、`spend_log`→`spend.log`、`spend_summary`→`spend.read`、`health_import`→`health.write`、`memory_save`/`memory_delete`→`memory.write`、`memory_search`→`memory.read`、`soul_note`→`soul.write`、`project_note`→`project.write`、`craft_build`→`craft.build`、`agent_steer`→`task.steer`、`agent_cancel`→`task.cancel`、`skill_read`→`skill.read`、`todo`/`goal`/`plan_mode_start`/`plan_mode_complete`/`ask_user`/`wait_agent`/`list_agents`→`agent.state`、`spawn_agent`/`followup_task`/`send_message`/`interrupt_agent`→`agent.delegate`、`mcp__*`→`mcp.call`，其余工具名即动作类别（`web.fetch` 槽位仍留在 `BASE_RULES`，暂无工具产出）。`soul_note` / `project_note` 是**任务级**工具（构造时钉住当前助理 / 项目，不在全局 `Registry`），与内建工具同管线（准入钩子判定 + `Executor::execute_admitted` 记账）。`agent_steer` / `agent_cancel` 是**任务级工具**（ADR-0033/0045）：`agent_steer` 钉住焦点任务，`agent_cancel` 钉住默认任务且接受 `task_id` 指定（不在全局 `Registry`），同管线过校验 → 策略 R1 下限 → 幂等 → 审计，审计落目标任务。

三个必须知道的口径问题：

1. **`shell.exec` 是 R2。** 任意命令不是「可逆本地操作」，也不属于「高影响副作用」；命中敏感 /
   不可逆标记时才上调 R3。`pally policy show` 的文案与此一致，判定永远以 `BASE_RULES` + 上调为准。
2. `Registry` 按工具名推导 `declared_risk`（`read`/`ls`/`grep`/`find`/`mail_list`/`mail_read`/`meme_lookup`/`skill_read` = R0，
   `photos_recent`/`music_now_playing`/`notes_list`/`reminders_list`/`calendar_today`/`mood_check`/`heart_rate_check`/`sleep_check`/`location_current`/`spend_log`/`spend_summary`/`health_import`/`memory_save`/`memory_search`/`memory_delete`/`soul_note`/`project_note`/`agent_steer`/`agent_cancel` = R1，`write`/`edit`/`bash`/`mail_send`/`reminder_add`/`calendar_add` = R2，其余 = R1），它是判定的**下限**，只能抬不能压，详见 §4.4。
3. 前缀匹配意味着**新增动作必须显式分级**：任何以 `fs.read` 开头的新动作都会被当成 R0，
   任何以 `audit.` 开头的新动作同理。新增工具或动作类别时，先补 `BASE_RULES` 再加工具。
4. **外部权限插件的边界**（历史结论；插件宿主已随 ADR-0046 下线）：`rpi-permissions`（读写 `.pi/permissions.json` 的 `permissions`
   工具）已移除——职责由自家 Policy Engine + grants 承担，不双轨。官方
   [`rpi-permission-gate`](https://github.com/pi-rust/rpi-package/tree/main/packages/rpi-permission-gate)
   0.1.2（`before_tool_call` veto + UiDialog 确认 bash/write/edit）**不装**：它与自家闸门
   重叠（会造成 bash 双重确认、headless 无 UI 时 fail-closed 退化）；其语义已由
   `fs.write`/`fs.edit` 抬 R2 对齐——单闸门、落审计、可配置。生态复用的边界是**对齐语义**，
   不叠并行闸门。

### 4.3 边界与动态上调（以代码为准）

`evaluate_with_floor` 的顺序固定：**路径边界 → 基础分级（含工具声明下限）→ 敏感性/不可逆 → 系统目录**。
上调只会持平或提高，**没有下调路径**。

**路径边界（先于分级）**：`fs.*` 动作的 `resource` 经**纯词法归一**（绝对路径原样、相对路径按
`work_dir` 拼接、`..` 逐段消解，不访问文件系统）；归一后不在 `work_dir` 内即直接拒绝——
`risk = R3`、`allowed = false`、`needs_approval = false`，**不可通过审批放行**，`Executor` 返回 `Denied`。
`work_dir` 由 `Runtime::open` 从配置（`--work-dir` / `PALLY_WORK_DIR`）注入；未注入时不做该检查。

判定用的「干草堆」是：

```
format!("{} {} {}", action.action, action.resource, canonical_json(&parameters).to_lowercase())
```

注意：**只有参数部分被转小写**；`action` 与 `resource` 保持原样，因此关键词匹配对它们区分大小写。

| 规则 | 精确触发条件 | 结果 | 依据 |
| --- | --- | --- | --- |
| 敏感对象 | 上述字符串**子串**命中任一：`secret`、`credential`、`password`、`.env`、`id_rsa`、`.ssh`、`keychain`、`token` | R3 | `SENSITIVE_MARKERS`；匹配前先抹平 shell 拼接层（引号 / 反斜杠 / 反引号与 `$VAR` / `${VAR}` 变量名），`cat ~/.s"s""h/id_rsa`、`cat $HOME/.ssh/id_rsa` 同样命中 |
| 不可逆操作 | 子串命中任一：`rm -rf`、`mkfs`、`shutdown`、`reboot`、`drop table`、`> /dev/` | R3 | `IRREVERSIBLE_MARKERS` |
| 系统目录 | `resource` 以 `/` 开头，且（包含 `/etc/` 或包含 `/System/` 或以 `/usr/` 开头） | 至少 R2（`risk.max(R2)`） | `escalate` |

行为要点：

- 上调发生在**授权查找之前**，所以「有授权」不能把 R3 降回去；`fs.read` 读 `/home/u/.ssh/id_rsa`
  也会变成 R3 + 二次认证（单测 `secrets_escalate_to_r3`）。
- 子串匹配天然会**误报**：例如路径里出现 `token`、或 `/Users/me/etc/foo` 包含 `/etc/`。误报只会更严，
  不会更松；但会让正常操作多一次确认，属于可接受代价。
- 系统目录规则是子串/前缀混合：`"/etc"`（无尾斜杠）不会命中，`/usr/local/x` 会命中。
- 大小写敏感是**安全相关的边界**：`/home/u/.SSH/id_rsa` 仍会因 `id_rsa` 命中 R3，但仅大小写不同的
  `.SSH` 路径不会被 `.ssh` 规则命中。不要依赖大小写变体来「绕过」或「依赖」该规则。

`Decision.reason` 按序拼接命中原因：基础分级在第一段，中间是上调原因，R1 / R2 / R3 再追加放行或
拦截原因（R0 只有基础分级一段）。可用 `pally policy test <action> --resource <r> --params <json>`
或 `POST /v1/policy/evaluate` 预览。

`pally tool --resource <r>` 是**申报**而不是定义：边界判定、审批卡与审计都按它走，所以执行入口与
`POST /v1/policy/evaluate` 预览都要求它与工具参数推导出的资源（`read`/`write` 的 `path`、`bash` 的
`command` …）一致，不一致直接拒绝、不进审批（预览按 `action` 反查工具后套同一判定）；只有参数里
没有可推导资源的工具（MCP 等）才仅按申报值判定。

### 4.4 风险不由模型决定

这是本文最重要的安全属性，逐条给出可验证依据：

1. **模型只产出意图与参数。** model 侧输出的是工具名 + JSON 参数；判定的输入是
   `Action { action, resource, parameters }`，不读模型自然语言，也不接受模型给的「风险等级」。
2. **判定是确定性纯函数。** 同样的 `(action, resource, parameters, now, grants, auto_r1, floor)`
   必然得到同样的 `risk / allowed / needs_approval / reason`；没有随机、没有模型调用、没有网络。
3. **判定可解释、可审计。** 每次判定都返回 `reason`，`Executor::execute` 先把它写成
   `policy_evaluated` 事件（含 `risk`、`allowed`、`reason`、`policy_version`、`grant_id`）再决定是否继续。
4. **模型与策略是平行的两条外发路径。** `ARCHITECTURE.md` §3.2 的约束在代码里成立：`model/` 不依赖
   `tools/`，工具调用点只在 `Runtime` / `Executor` 侧。
5. **工具只能抬高下限，不能压级。** `ToolSpec.declared_risk` 作为风险下限喂给
   `Engine::evaluate_with_floor`：基础分级取 `max(base_risk, floor)`，动态上调照常生效。
   声明 R3 的工具会把判定抬到 R3，声明 R0 的工具不会把策略压到 R0。

> 因此：**「模型说这个很安全」在系统里没有任何效力**；唯一能降低确认次数的是用户显式建立的授权
> （§3）或 R1 自动白名单配置。

---

## 5. 审批绑定与完整性

### 5.1 绑定四元组

审批绑定 `action` + `resource` + `normalized_parameters_hash` + `expiry`（`PRD.md` §4.5、§5；
`ARCHITECTURE.md` §3.2；`NFR-SEC-2`）。落地位置：

| 组成 | 来源 | 落库列 | 校验点 |
| --- | --- | --- | --- |
| `action` | `ExecRequest.action` 或 `tool_action(tool)` | `approvals.action` | 创建（复用匹配）、执行前（哈希输入包含） |
| `resource` | `ExecRequest.resource`（空则 `extract_resource(tool, params)`） | `approvals.resource` | 创建（复用匹配）、执行前（哈希输入包含） |
| `normalized_parameters_hash` | `Action::parameters_hash()` | `approvals.params_hash` | 决定时、执行前 |
| `expiry` | `ApprovalService::ttl_for(risk)` | `approvals.expires_at` | 决定时、执行前、启动清理 |

审批记录另有 `id`（UUIDv7）、`task_id`、`risk`、`status`、`reason`、`created_at`、`decided_at`；
表结构见 [`DATA_MODEL.md` §3.3](DATA_MODEL.md)。`action` 与 `resource` 的绑定通过哈希间接校验——
哈希输入包含两者，改动任一即导致审批失效。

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
  （`API_SPEC.md` §6.3），决定入口只用存库值复核。

### 5.3 生命周期：创建、决定、过期

| 阶段 | 行为 | 代码 |
| --- | --- | --- |
| 创建 | 仅当 `decision.needs_approval`；同一 `task + action + resource + hash` 且未过期、未决时**复用**，避免刷屏 | `Service::request` |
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
  跨越过期点时**不执行**，审批行同步置 `expired`（原因「批准后未在有效期内执行」）并落 Note。
- **不可跳过、不可超时自动通过。** 代码里没有「等待超时 → 自动批准」的分支；过期只会产生
  `expired`，不会自动放行（`ARCHITECTURE.md` §3.3；`NFR-REL-2`）。
  批准入口只在审批**真正**变为 `approved` 时才把任务从 `waiting_approval` / `interrupted` 转回 `running`；
  过期 / 已拒绝分支不恢复任务，并作废待执行请求。
- **决定只封存一次。** 审批状态是 `pending → approved | denied | expired`，不回退。

已知实现细节（以代码为准）：

- 创建时的「复用未决审批」只匹配未过期（或 `expires_at = 0`）的 `pending`；过期后重提请新建一条。
- 过期清理只在 `Runtime::open` 触发，`approval.list` 不触发（见 §12）。
- `Service::default_ttl_secs` 字段存在，但 `request` 实际用 `ttl_for(risk)`，该字段不参与计时。

### 5.4 IPC 与终端的两条批准路径

| 路径 | 校验 | 批准后是否执行 | 结论 |
| --- | --- | --- | --- |
| `POST /v1/approval/decide`（应用内 Kit 审批弹窗 → 宿主转发） | 存库哈希复核 + R3 二次认证存在性 | **是**：`approve_and_resume` 后后台 `execute_pending_approval` 真正执行，并把结果回灌给模型续跑 | 壳路径与终端共用同一份实现 |
| `pally approval grant <id>`（终端） | 存库哈希复核 | **是**：`approve_and_resume` + `execute_pending_approval`，同步执行、打印结果并续跑 | 终端闭环成立 |

两条路径的差别只在同步性：终端同步执行并等待续跑，IPC 后台执行、handler 只返回审批状态。
执行前先摘除 `pending_exec`（`take_pending_exec` + `delete_pending_exec`），因此同一次批准**至多执行一次**。

「参数未变」的**真正比较**发生在执行前：`execute_pending_approval` 从 `pending_exec` 取出持久化参数，
`execute_approved` 用它重算哈希，与审批记录的 `params_hash` 比对。两个决定入口都传入存库哈希
（自比较），完整性依赖「审批行与待执行行都不可被本地篡改」这一前提；**决定入口不接受客户端提交或改写的
哈希**，若将来改为按客户端动作重算，必须与存库哈希比对后再执行。执行器细节见
[`AGENT_RUNTIME.md` §7.4](AGENT_RUNTIME.md)。

### 5.5 二次认证（R3）

- **触发**：`risk == R3` 且 `needs_approval`。R2 与 R1 不要求。
- **传输**：批准 R3 时携带 `ApprovalDecide.second_factor`；缺失 → `400 second_factor_required`
  （错误码 `native_only` / `unauthorized` 同属契约错误族，见 `API_SPEC.md` §6）。拒绝不要求二次认证。
- **采集**：应用内 Kit 审批弹窗（ADR-0035）的 masked 输入；模块只把凭据作为
  `decideApproval` 意图经宿主转发，风险与放行仍由 CLI 判定。桌面菜单 / 通知入口
  仍由宿主原生面板采集。
- **边界（重要）**：服务端只判断「是否提供」，**不校验内容**，也不落库、不比较。
  因此「二次认证已通过」的可信度来自宿主原生路径，而不是服务端验证。本文不把它表述为
  「服务端已完成因子校验」。

---

## 6. 幂等与重试

目标：**重试不产生重复副作用**，并且「结果未知」不被当作「失败」盲目重放
（`ARCHITECTURE.md` §3.4）。

| 概念 | 规则 | 代码 |
| --- | --- | --- |
| 执行顺序 | 参数校验 → 策略 → 审批闸门 → 幂等查重 → 执行 → 幂等记账 → 审计 | `Executor::execute` |
| 幂等键 | `{task_id}:{step_seq}:{params_hash}`；`step_seq` 每次工具调用由 `bump_step_seq` 递增 | `Executor` / `Store` |
| 命中 | 直接返回上次结果文本，`from_cache = true`，**不再执行**；策略判定事件照常补写以保持审计连续 | `idempotent_lookup` |
| 记账时机 | `runner.run` 返回 `Ok` 后写入结果文本（即使 `is_error = true` 也先记账再报错） | `idempotent_record` |
| 审批后执行 | 仍走幂等查重与 `tool_started` / `tool_finished` 审计，但**跳过策略闸门**，也不套「结果未知」守卫 | `execute_approved` |
| 结果未知 | `runner.run` 返回 `Err`（传输失败 / 取消 / 崩溃）：**不记幂等结果**，审计闭合（`tool_finished ok=false` + Note） | `run_audited` |
| 未知标记 | 工具声明不可重试（`ToolSpec.retryable = false`）时落 `unknown:{task}:{tool}:{hash}`（不含 step） | `unknown_key` |
| 未知后续 | 不可重试工具的下一次同参调用在 `execute` 的放行路径上升级为人工确认（审批闸门，风险 ≥ R2）；拿到已知结果即清标记 | `Registry::is_retryable` |
| 重启 | 不自动重放：`Runtime::open` 只把 `running` 转 `interrupted`，恢复需人工 `pally task resume` / `abandon` | `NFR-REL-2` |

关键性质与边界：

- **幂等键按步骤区分。** 每次工具调用递增 `step_seq`，同一步同参数的重试命中缓存，跨步骤的合法同参调用
  不会被折叠成一次（单测 `step_seq_increments`、`same_step_key_returns_cached_without_executing`）。
- **不可重试的未知结果升级为人工确认。** 结果未知时不写幂等结果、审计闭合；声明不可重试的工具
  （`mail_*`、全部 MCP 外挂）留下 `unknown:` 标记，下一次同参调用必须经审批闸门，批准后才执行；
  `execute_approved` 不再套该守卫（人工批准即确认）。声明可重试的工具（内建 fs / bash / echo）照常放行。
- **`ApiError.retryable` 只是契约标注。** 没有重试循环读取它；「仅在幂等键相同且工具声明可重试时允许」
  （`ARCHITECTURE.md` §3.4）目前靠调用方自觉。`ToolSpec.retryable` 只参与上面的「结果未知」守卫。
- **不可幂等的外部动作**（发信、支付、对外披露）按风险分级（`mail.send` / `payment.` /
  `net.share`）一律停在审批闸门，不依赖工具声明自动分流。
- **审批重放**：重复批准本身是幂等的（返回首次结果）；待执行请求在执行前先摘除，重复
  `approval grant` 没有可取的行，不会产生第二次副作用。

---

## 7. 撤销语义

| 对象 | 撤销方式 | 生效时点 | 现状与落点 |
| --- | --- | --- | --- |
| 持续授权（策略层 `Grant`） | 无接口；`Engine.grants` 仅内存且默认空 | — | **无持久化、无可撤销对象**（§3.3） |
| 跨 Bot 持续规则 | **已下线**（ADR-0005） | — | 随跨用户共享移除 |
| 跨 Bot 一次性许可 | **已下线**（ADR-0005） | — | 随跨用户共享移除 |
| 对端公钥 | **已下线**（ADR-0005） | — | 随跨用户共享移除 |
| 设备 | `POST /v1/device/revoke`、权限中心设备列表或 `pally device revoke` → `devices.revoked_at` | **即时**：后续每次鉴权都查表，`active()` 为假即拒 | 已实现；重复撤销幂等，不改时间戳；`device_secret` 明文无法恢复 |
| 连接票据 | 无独立撤销；靠撤销设备 | 该设备后续请求立即失败 | 票据是无状态 HMAC（`tk1.`，TTL 900 秒）；校验时查 `devices` |
| 审批 | 到期（`expires_at`）；无「撤回已批准」接口 | `decide` 过期即置 `expired`；`execute_approved` 执行前再复核，过期不执行并把审批行置 `expired` | 已实现（决定侧 + 执行侧） |
| 模型密钥 | `POST /v1/secret/clear`（原生专用） | 立即删除 Keychain 条目（或内存降级槽位） | 已实现；不经 Policy/Approval，原生界面人工操作即确认 |
| 已下发 TSX 模块 | 签名吊销列表（`revocations.nshrevoke`）+ 序列回退保护 | 设备端下次校验 | 设备端验签与离线吊销已实现：吊销清单随包内置、已接受序列号与各 app 最高 build 持久化，序列回退即拒；信任根默认空数组（不信任任何下发包）；验签失败或无包回退随包内置模块。发布链（`nsh keygen` → `certify` → `publish` → `verify` → `revoke`）可用，设备端演练在模拟器跑通；真机演练仍为人工步骤 |

权限中心仅展示真实持久化的连接器与已配对设备，操作仍委托现有撤销端点。策略层 `Grant` 没有持久化存储或撤销入口，因此不伪装成可管理授权；连接器凭据也不在界面或报告中显示。

撤销的竞态语义（必须按此理解「即时生效」）：

- 鉴权在**每个请求入口**做一次（`api::server` 的鉴权提取器）。设备被撤销后，**后续请求**立刻失败；
  已经通过鉴权、正在执行中的那一次动作**不会被打断**。
- 已签发的票据不需要逐个拉黑：校验时查设备表，撤销设备等价于让该设备所有票据失效。
- 票据是 bearer 凭据：在 900 秒有效期内被复制即可重放，系统**没有 nonce 去重表**（无状态设计）。
  收敛手段是短 TTL + 可撤销，而不是「一票一用」。

---

## 8. 原生专用接口

### 8.1 为什么必须原生

`PRD.md` §3.3 / §3.4 与 `ARCHITECTURE.md` §2.3 的硬约束：**密钥、支付等高风险界面由宿主原生组件
渲染，不以可下发模块的形式交付**。可下发模块即运行在 NSGo（[Native Shell](https://nsgo.dev/)）沙箱里的 TSX 模块。
审批的**确认交互**是 2026-11-11 的例外（ADR-0035）：由应用内 Kit 弹窗采集决定，但风险分级、放行、
哈希复核与状态转移仍只在 CLI——模块提交的是意图，不是裁决。

权限含义（不是接口字段说明；头矩阵的唯一出处是 [`API_SPEC.md` §5](API_SPEC.md)）：

| 接口族 | 为什么高危 | 与 Policy / Approval 的关系 | 强制点 |
| --- | --- | --- | --- |
| `approval.decide` | 「批准」本身是边界，伪造即越权 | **不经过** Policy（它消费 Policy 的结论）；R3 还要求二次认证存在 | `NativeOnly` |
| `secret.set` / `secret.clear` | 写入/删除模型 Key | 不生成审批请求；原生界面的人工操作即确认 | `NativeOnly` |
| `device.register` / `list` / `revoke` / `pubkey` | 设备身份与票据；撤销即时生效 | 不经过 Policy | `NativeOnly` |
| `model.import.scan` / `apply` | 读取他工具配置中的密钥并写入 Keychain | 不经过 Policy | `NativeOnly`（`scan` 同样强制） |
| `import.scan` / `apply` | 读取他 agent 的技能与 MCP 配置（含密钥），写本机技能软连接 / `mcp.json` | 不经过 Policy | `NativeOnly`（`scan` 同样强制；扫描结果不含密钥值） |
| `model.profiles` | 读自己实例的模型建档（全局默认 + 各助理可指派的清单） | 不经过 Policy | 仅会话鉴权，**不要求**原生头（均不含密钥） |
| `notifications.settings` | 读写审批 / 任务通知开关与免打扰窗口（改的是本机通知行为） | 不经过 Policy：只写 `config.toml [proactive]` 的四个通知键，不涉及审批、密钥或执行 | `NativeOnly`（读与写都强制） |
| `browser.status` / `browser.sessions` | agent-browser 观察面只读事实（ADR-0029：装没装、活跃会话、最新帧路径） | 不经过 Policy（浏览器**操作**走 agent-browser MCP server，`mcp.call` R2 逐次审批）；帧只落本机 `data_dir`，不进日志与审计正文 | 仅会话鉴权，**不要求**原生头 |
| `desktop.status` / `desktop.sessions` | agent-desktop 观察面只读事实（ADR-0029：装没装、macOS 辅助功能/屏幕录制权限、活跃目标与最新帧路径） | 不经过 Policy（桌面**操作**走 agent-desktop MCP server，`mcp.call` R2 逐次审批）；目标来自 MCP 客户层瞬时通报不落盘；帧只落本机 `data_dir` | 仅会话鉴权，**不要求**原生头 |
| `federation.*` | 跨用户共享与投递 | **已下线**（ADR-0005）：不再对外共享，端点随代码清理移除 | — |
| `craft.bundle` | 回的是**要交给宿主 WebView 打开的页面产物**（模型现写的网页）；给了模块等于给了它一段可执行的第二身份 | 不经过 Policy：打开与否、能力边界全在宿主（ADR-0037） | `NativeOnly` |
| `connector.location.pending` / `connector.location.fix` | 位置只可能由**宿主原生**取（ADR-0043 + ADR-0044）：`pending` 暴露「有工具在等定位」，`fix` 收宿主的坐标或失败码——模块拿到它等于拿到取位通道，且能伪造坐标 | 不经过 Policy：是否取位由工具请求 + 系统授权决定，用户可在设置里显式关闭总开关（`location_current` 工具本身走 `location.read` R1 审计） | `NativeOnly` |
| `approval.list` / `secret.status` / `device.heartbeat` | 只读：审批元数据、密钥「是否配置 + 长度 + 后端」 | 不改变任何状态 | 仅会话鉴权，**不要求**原生头 |
| `federation.deliver` | **已下线**（ADR-0005） | — | — |

`grant.*` 在契约里同属高危（`ARCHITECTURE.md` §4.1、§2.3），但**不新增该端点族**：
助理间共享不产生授权对象（§9），授权仍只有审批与策略层 `Grant` 两条入口。

注意 `secret.*` **不是整族强制**：只有 `set` / `clear`（写）要求原生头；`status` 是只读例外，仅会话鉴权。
`model.import.*` 与 `import.*` 的 `scan` 与 `apply` 都要求原生头（读其他工具配置属敏感读）；
`model.profiles` 是只读例外——读的是自己实例的建档而非他人配置，仅会话鉴权，响应均不含密钥。

### 8.2 三层边界（由强到弱）

1. **宿主能力授予（真正的边界）**：`grantCapabilities` 不给 TSX 模块 loopback 网络能力，模块
   **根本连不到**本端口（`shared/host-capabilities.json` 的网络仅 `images.unsplash.com` 与
   `tile.openstreetmap.org`（地图底图，ADR-0022）；
   `ARCHITECTURE.md` §2.4.1 的桥只转发数据与意图）。
2. **进程与文件边界**：IPC 只监听 loopback；每个请求要 `x-pally-token`（owner token 或有效设备票据）；
   发现文件 `ipc.json` 权限 0600；模块在 QuickJS 沙箱里没有文件系统能力。
3. **`x-pally-native: 1`（纵深防御）**：缺失或值不是字符串 `"1"` → `403 native_only`。

**为什么头不是唯一边界**：它没有签名、没有绑定设备或进程，任何能发本地 HTTP 的进程都可以伪造。
它只能防「误调用/误放开」，不能防「模块已经拿到网络能力」。因此：

- 不能把 `x-pally-native` 当作授权凭证，也不能用它替代能力授予。
- 鉴权先于头校验（`Authed` → `NativeOnly`），未鉴权请求得到的是 `401`，不会因缺头泄露接口存在性。
- 凭据类型只决定「能否调用 IPC」，不决定「能否做决定」：宿主原生代码（含已配对设备上的原生壳）
  可以带原生头；沙箱模块两者都拿不到。

### 8.3 产物预览的权限边界（ADR-0018 / ADR-0018）

预览是**宿主原生行为**，不是模块能力：模块只发宿主桥命令 `previewArtifact`（参数 `{ path }` 或
`{ url }`，互斥），不读文件、不做路径校验、也不获得 `webview`。文件模式的权限结论由四道宿主侧
校验决定（顺序即实现顺序）：

| # | 校验 | 拒绝后的效果 |
| --- | --- | --- |
| 1 | 路径必须是绝对路径，canonicalize 后**严格落在** `work_dir` 内（`work_dir` 取自 `GET /v1/resources` 的 `data.storage.work_dir`） | 只记宿主日志，模块无 UI 反馈 |
| 2 | 必须是**普通文件**（不是目录 / 管道 / 符号链接绕过） | 同上 |
| 3 | 扩展名只允许 `.html` / `.htm`（大小写不敏感） | 同上 |
| 4 | 文件大小 ≤ 20 MiB（20 × 1024 × 1024 字节） | 同上 |

URL 模式（`{ url }`，本地 dev server；ADR-0018）：

| # | 校验 | 拒绝后的效果 |
| --- | --- | --- |
| 1 | 可解析的 URL，scheme 恰为 `http`（不收 `https` / `file:` / 自定义 scheme） | 只记宿主日志，模块无 UI 反馈 |
| 2 | host 恰为字面回环地址 `127.0.0.1` 或 `[::1]`（拒 `localhost` / `0.0.0.0` / 局域网地址 / 域名） | 同上 |
| 3 | 显式端口 1–65535、无 userinfo（`user:pass@`） | 同上 |

URL 模式载入用 `load(NSURLRequest)`，不放宽目录读权限；导航只放行与目标 origin 完全一致的请求。

渲染侧边界：

- 文件模式载入用 `loadFileURL:allowingReadAccessToURL:`，读权限**只授予该文件所在目录**（不是 `work_dir` 根）。
- 文件模式：`WKNavigationDelegate` 拒绝一切非 `file:` 导航（`http` / `https` / `about` / `data` /
  自定义 scheme 一律取消）；URL 模式只放行与目标 origin 完全一致的 `http` 导航；
  不给新窗口（`createWebViewWith` 返回 `nil`）。
- 预览页 JS 启用，但跑在 WKWebView 自己的进程与数据存储里：**没有** `x-pally-token`，读不到
  `<data_dir>/ipc.json`；文件模式预览页不访问 loopback；dev server 模式页面由回环服务提供，但仍不
  持有任何 CLI 凭据、不以已鉴权身份访问 loopback API（ADR-0018）。
- `shared/host-capabilities.json` 与 `shared/ui/nsh.json` 均不含 `webview`；`grant_tests` 仍断言它缺席。
  预览能力只存在于宿主原生路径，不进入 NSGo 能力授予面。

**这与「高风险界面不进 TSX 沙箱」同源**：预览展示的是任务产物（不可信 HTML），由宿主在沙箱外
用系统 WebView 打开，路径与导航都由宿主把关；模块无法借它发起任何 IPC 或读到密钥。

---

## 9. 助理之间共享的权限口径

范围与结论来自 [`ADR-0005`](adr/ADR-0005-cross-bot-sharing-defaults.md)；本文件只写权限侧的落地口径。

- **范围**：同一用户的多个助理之间，通过同一实例的数据面读取；不跨用户，不对外发送。
- **不设授权闸门**：没有字段白名单、一次性许可、持续规则、对端公钥与信封加密。数据不出这个用户，因此不在这一层另设授权。
- **两条硬线**（缺任一条即视为实现缺陷）：
  1. 不共享密钥与凭据：模型 Key、会话 token、设备私钥、连接器凭据不进入共享面。
  2. 共享不构成委派：助理不能凭共享内容向对方下达并自动执行指令；执行一律经各自任务的风险分级与审批闸门。
- **风险分级不受影响**：R0–R3 仍由 `Policy Engine` 判定（§4），共享不改变任何风险规则，也不构成绕过审批的理由。
- **审计**：共享读写按调用方对应的工具动作留审计（动作名与参数指纹），不落被共享的正文。
- 若将来要恢复跨用户共享，必须新开 ADR 并重新引入身份、加密、授权与撤销机制；不得沿用本文的「无需授权」结论。

---

## 10. 审计与可回溯（`NFR-SEC-2`）

审计的落地形态是 `task_events`（而非独立 `AuditRecord` 表），事件带 `event_id`、单调 `seq`、
`schema_version = 1`，载荷默认不含正文与密钥；结构见 [`DATA_MODEL.md` §4](DATA_MODEL.md)。

| 事件 | 关键字段 | 能回答 | 不能回答 |
| --- | --- | --- | --- |
| `policy_evaluated` | `risk`、`allowed`、`reason`、`policy_version`、`grant_id` | 为什么放行/拦截、命中了哪条上调、当时是哪一版策略、哪条授权放行 | 具体 `action` / `resource` 明文、参数 |
| `approval_requested` | `approval_id` | 何时请求了审批 | 请求内容（在 `approvals` 行） |
| `approval_decided` | `approval_id`、`approved`、`reason` | 何时决定、批准还是拒绝、原因 | 决定者身份（事件不含身份字段） |
| `tool_started` | `tool`、`idempotency_key`、`params_hash` | 执行了哪个工具、参数指纹、幂等键 | 明文参数（设计上不记） |
| `tool_finished` | `tool`、`ok`、`idempotency_key` | 成败 | 输出正文（默认不记） |
| `plugin_denied` | `plugin`、`code`、`reason` | **已随插件挂点下线**（ADR-0014）：不再新增，历史行仅供回溯 | — |

`policy_version` / `grant_id` 缺省时按 0 / `None` 读回（兼容没有这两个字段的旧事件）。

可回溯链（审批路径闭合）：

```
tool_started.params_hash
  == approvals.params_hash
  == SHA-256(action ‖ 0x00 ‖ resource ‖ 0x00 ‖ canonical_json(params))
```

配合 `approvals` 行里的 `action / resource / risk / expires_at / status / decided_at`，
可以证明「执行的就是被批准的那一次，参数没有变」。这正是 `NFR-SEC-2` 要求的审批完整性。

授权（自动放行）侧：`policy_evaluated` 带 `grant_id`（由 `Grant::id()` 派生，不含 `expires_at`），
有授权时审计可直接指到那一条授权。边界：`Grant` 未持久化（§3.3），因此审计能定位到授权身份，
但授权本身只存在于内存与事件文本中；事件不含 `action` / `resource` 明文，这两项只能通过同一任务的
`tool_started.params_hash` 间接对应。

事件与审批记录都依赖本地 SQLite 的完整性；本地库被篡改不在本文威胁模型内（单用户本机场景）。

日志侧：`secret::redact` 抹掉 `NAME=<value>` 形式的密钥值、`Bearer` / `Basic` / `Token` 方案后的凭据、
以及形状像密钥的独立 token（`sk-` / `sk_` / `ghp_` / `xai-` 前缀或 ≥24 位高熵串）；Keychain 明文不进日志、
不进事件、不进 `config.toml`（只写 provider / model / base_url）。

---

## 11. 威胁与失败用例清单

「期望」列是安全目标；「现状」列是代码事实；编号沿用 [`TESTING.md` §5](TESTING.md) 的用例族
（`SM-*` / `AP-*` / `ID-*` / `PI-*`），未覆盖的另标 T 编号。

| # | 场景 | 期望 | 现状 | 依据 |
| --- | --- | --- | --- | --- |
| T-01 | 模型或被诱导的外部事件直接调用工具，绕过审批 | 一切副作用必须过 Policy | **成立**：loop 路径的放行在 octet 准入钩子 `engine::PolicyHook`（判定 → in-flight 审批等待，ADR-0047），记账经 `Executor::execute_admitted`；`pally tool` 走 `exec_tool`（Executor 完整前置）；主动流水线只产出建议、`accept` 才建任务再过同一管线 | `engine::PolicyHook` |
| T-02 | 批准后篡改参数再执行 | 哈希不匹配即失效，必须重新请求 | 执行前校验成立：`execute_approved` 用 `pending_exec` 的持久化参数重算哈希；决定入口传的是存库哈希（自比较），见 §5.4 | `AP-1` |
| T-03 | 重放同一审批执行第二次副作用 | 同一次批准只能用一次 | 状态幂等 + 幂等缓存 + `pending_exec` **执行前先摘除**（至多一次；重复 `grant` 没有待执行请求可取） | `AP-3` / `ID-1` |
| T-04 | 审批过期后仍执行 | 过期即拒绝 | **成立**：决定时置 `expired`；`execute_approved` 执行前再复核 `is_expired`，跨越过期点的延迟执行被拒并把审批行置 `expired`（批准后过期 → 任务 `failed`、未执行、Note 落审计） | `AP-2` |
| T-05 | 过期后重新发起同一动作 | 应创建新审批 | **成立**：`find_pending_approval` 只复用未过期（或 `expires_at = 0`）的 pending，过期后重提请新建一条 | `AP-3` |
| T-06 | 沙箱模块伪造 `x-pally-native` | 模块不可达、不可决定 | 真正边界是能力授予（无 loopback 网络）；头只是兜底。若误授网络，伪造头即可绕过 | `PRD.md` §3.4 |
| T-07 | 设备撤销与在途请求竞态 | 撤销后后续请求立即失败 | 成立：每次鉴权查表；已在执行的动作不中断 | `PI-3` |
| T-08 | 连接票据被复制重放 | 泄露窗口有限、可撤销 | 900 秒内可重放（bearer），无 nonce 去重；靠短 TTL + `device revoke` 收敛 | `API_SPEC.md` §3.3 |
| T-09 | 「结果未知」时自动重试 | 不盲目重放，转查询/人工 | **成立**：工具 runner 返回 `Err`（传输失败 / 取消 / 崩溃）视为**结果未知**——不记幂等结果，但审计闭合（`tool_finished ok=false` + Note）；工具声明**不可重试**（`ToolSpec.retryable = false`：`mail_*`、全部 MCP 外挂）时落 `unknown:` 标记，**下一次同参调用**在 `Executor::execute` 被升级为人工确认（审批闸门，风险 ≥ R2），批准后才执行；拿到已知结果即清标记。声明可重试的工具（内建 fs / bash / echo）照常放行。重启仍不自动重放、人工 `resume` 不变 | `ID-3` |
| T-10 | 同任务跨步骤相同参数 | 不应把两次合法调用折叠成一次 | **成立**：每次工具调用 `bump_step_seq`，幂等键 `task:step:params_hash` 按步骤区分 | `ID-2` |
| T-11 | 密钥明文外泄（接口/日志/落盘） | 永不回明文 | 成立：`secret.status` 只回 `configured/length/backend`；Keychain（或显式内存降级）；日志脱敏 | `NFR-PRIV-1` |
| T-12 | 未授权跨用户外发 | **已消除**：跨用户共享不在产品范围内（ADR-0005） | 不再有对端与外发通道；助理间共享的两条硬线见 §9 | — |
| T-13 | 本机 IPC 被局域网访问 | 仅 loopback | **成立（绑定面）**：`Config::validate_bind` 白名单只允许 `127.0.0.0/8`、`::1`、`localhost`（`/` 开头的 UDS 路径起 0600 socket 转发到 loopback TCP）；`--bind` 覆盖后 `serve` 再校验一次。`api::server::rate_limit` 给每个 token 1s/120 次固定窗口 | `apps/backend/src/config.rs`、`cli/commands/serve.rs`、`api/server.rs` |
| T-14 | 借产物预览读越界文件 / 发起网络请求 / 窃取 token | 预览只读 `work_dir` 内的 HTML 或打开 agent 起的回环 dev server，且与 CLI / 沙箱隔离 | **成立**（宿主侧）：文件模式路径 canonicalize 后必须严格落在 `work_dir` 内 + 普通文件 + 只收 `.html`/`.htm` + ≤ 20 MiB；只授予该文件所在目录读权限；拒绝一切非 `file:` 导航。URL 模式只收 `http` + 字面回环地址 + 显式端口，导航限于同 origin——页面可向本机其它端口发起无凭据请求（响应受 CORS 限制），但拿不到 token / `ipc.json`（ADR-0018）。模块无 `webview` 能力（§8.3） | `apps/host/src/preview.rs`、`apps/host/Pally/PreviewViewController.swift` |
| T-15 | 桌面通知泄露正文 / 密钥 | 通知只含状态、动作名与任务标题；不落 prompt、模型回复、邮件正文、参数 | **成立**：`notify.rs` 只从快照取 title/state/action；`notifications` 表只存短句与 ref_id（NFR-PRIV-1） | `apps/host/src/notify.rs`、`apps/backend/src/proactive.rs` |

补充说明：

- T-01 覆盖全部工具调用入口：Agent Loop、`pally tool`、运行时扩展工具、MCP 工具都进 `Executor`。
  任何「R2/R3 必须停在 `waiting_approval`」的结论在全部入口成立；`waiting_approval` 是持久状态，
  重启原样保留（不当作崩溃残留）。
- T-02 / T-04 / T-05 / T-09 / T-10 是完整性边界，不是绕过身份认证。
- T-13 属于暴露面问题：默认值安全，但校验方式是拒绝已知危险地址，而不是只允许 loopback。

---

## 12. 当前开放缺口

只列**会改变权限结论**的未收口项；已收口的行为写进上文规则与表格，不在此重复。执行器侧的完整清单见
[`AGENT_RUNTIME.md` §13](AGENT_RUNTIME.md)。

| # | 缺口 | 对权限结论的影响 | 代码落点 |
| --- | --- | --- | --- |
| 1 | 策略层 `Grant` 无表、无创建入口、无撤销命令；`Engine::permissive_local()` 的 `grants` 恒空 | 经 `Executor` 的「授权自动放行」在默认运行时不生效：R1 靠 `auto_r1` 自动、R2 一律逐次确认、R3 恒强确认；目录级最小权限不靠 `resource` 前缀，而由 `work_dir` 边界前置拒绝（§4.3） | `policy::Engine::permissive_local`；`Runtime::open` |
| 2 | 两个决定入口都传存库哈希（自比较），不按客户端提交的动作重算 | 审批完整性依赖审批行与待执行行不可被本地篡改；执行前用 `pending_exec` 的持久化参数重算哈希是唯一防线 | `Runtime::approve_and_resume`；`tools::Executor::execute_approved` |
| 3 | 二次认证只判「是否提供」，不校验内容、不落库 | 因子可信度完全落在宿主原生路径；服务端不能声称已完成因子校验 | `api::server::approval_decide` |
| 4 | `policy_evaluated` 不含 `action` / `resource` 明文 | 审计靠 `grant_id` 定位授权身份、靠 `reason` 看命中原因；要对应到具体动作/资源只能靠同一任务的 `tool_started.params_hash` | `runtime::task::EventKind::PolicyEvaluated` |
| 5 | 过期审批清理只在 `Runtime::open` 触发，`approval.list` 不触发 | 列表可能短暂显示「已过期但仍是 pending」；对它做决定会立刻转 `expired`，不会放行 | `approval::Service::sweep_expired`；`api::server::approval_list` |
| 6 | **已下线**：批量共享路径随跨用户共享移除（ADR-0005） | — | — |
| 7 | 本机 API 限流只按 `x-pally-token` 分桶 | 绑定已是 loopback 白名单（`127.0.0.0/8` / `::1` / `localhost`），非 loopback 地址与域名直接拒绝；`api::server::rate_limit` 给每个 token 1 秒 120 次的固定窗口（缺省 token 的探测共用一个桶，429 `rate_limited`），只约束本机进程的请求频率，不改鉴权与策略结论 | `config::Config::validate_bind`；`api::server::rate_limit` |
| 8 | **已下线**：跨用户信封加密随跨用户共享移除（ADR-0005） | — | — |
| 9 | **已下线**：出站共享已移除（ADR-0005）；助理间共享不产生对外动作 | — | — |

排期与验收以 [`ROADMAP.md`](ROADMAP.md) 与 [`TESTING.md`](TESTING.md) 为准，本文不承诺完成时间。

---

## 13. 插件挂点已下线（ADR-0014）

产品级插件挂点已从产品范围下线：不再提供用量汇、准入、工具、Source、扩展端点、子命令、生命周期与功能开关等挂点，也不再维护「插件只能收紧」那套不变量。

能力扩展只有两条路：运行时扩展（ADR-0046）与 MCP（ADR-0012）。两者仍受本文 §4 的风险分级与 §5 的审批闸门约束，工具一律经 `Registry` → `Executor`。

若将来恢复插件机制，必须新开 ADR 并重新定义信任域与不变量；不得直接引用已下线的旧约定。

## 14. 延伸阅读

| 想知道 | 去读 |
| --- | --- |
| 权限与风险的产品口径、助理间共享的范围、NFR 编号 | [`PRD.md` §5](PRD.md)、[`PRD.md` §8](PRD.md) |
| 为什么「默认不共享、风险不由模型定」 | [`adr/ADR-0005`](adr/ADR-0005-cross-bot-sharing-defaults.md) |
| 助理间共享的时序（唯一出处） | [`PRD.md` §5.3](PRD.md) |
| 契约约束、原生专用清单、安全边界 | [`ARCHITECTURE.md` §4.2](ARCHITECTURE.md)、[`ARCHITECTURE.md` §7](ARCHITECTURE.md) |
| 接口字段、错误码、`x-pally-native` 头矩阵 | [`API_SPEC.md` §5](API_SPEC.md)、[`API_SPEC.md` §6](API_SPEC.md) |
| 执行器顺序、审批后执行、结果未知语义 | [`AGENT_RUNTIME.md` §7](AGENT_RUNTIME.md)、[`AGENT_RUNTIME.md` §8](AGENT_RUNTIME.md) |
| 产物预览为什么由宿主承担、边界在哪 | [`ADR-0018`](adr/ADR-0018-host-side-artifact-preview.md)、[`PERMISSIONS.md` §8.3](PERMISSIONS.md) |
| 数据库表、事件 schema、待执行请求的生命周期 | [`DATA_MODEL.md` §3](DATA_MODEL.md)、[`DATA_MODEL.md` §4](DATA_MODEL.md) |
| 必须覆盖的用例族（AP / ID / PI / SM） | [`TESTING.md` §5](TESTING.md) |
