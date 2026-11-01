# ADR-0006：以 `rpi` 作 Agent Loop 底座，状态机与权限自持

| 字段 | 值 |
| --- | --- |
| 文档编号 | ADR-0006 |
| 版本 | v0.3.0-draft |
| 状态 | 草案（已采纳，待 P0 复核） |
| 日期 | 2026-10-22 |
| 关联 | `PRD.md` v0.10.0-draft §0-2、§4.2、§4.3；ADR-0002；`TECH_STACK.md` v0.2.0-draft §1；`ARCHITECTURE.md` v0.12.0-draft §3 |

## 背景

`agentd` 式从零写 agent loop 的成本主要在**不变量**上：工具结果顺序、消息结束事件恰好一次、
截断调用不留悬挂结果、崩溃后从最后提交帧恢复而不是重放整轮。
这些细节做错的代价是「重复副作用」，而这恰恰是我们在审批与幂等上最不能接受的事。

同时，安全边界（任务状态机、风险分级、审批绑定、密钥、外部连接器）**不能**交给任何第三方框架决定。

早期文档把 `rig-core` 列为候选，但它只解决「模型/工具抽象」，不提供会话持久化与崩溃恢复；
`rpi`（[pi-rust](https://github.com/bigfish1913/pi-rust)，九个 crate 单一版本发布）两者都提供，
且其 `ExecutionEnv` 接缝正好让我们插入受控执行。

## 决策

**混合策略：`rpi` 作底座，安全边界自研。**

### 交给 `rpi` 的部分

| crate | 承担 | 我们得到的保证 |
| --- | --- | --- |
| `rpi-agent` | Agent Loop、`AgentTool`、事件、hooks、队列、取消 | 工具结果按调用顺序 emit；`MessageEnd` 恰好一次；无悬挂调用 |
| `rpi-ai` | `StreamFn` 是唯一 LLM 边界；Anthropic + OpenAI 兼容 + `faux` | provider / 测试替身 / 录制 transcript 可互换；离线可测 |
| `rpi-tools` | `read`/`write`/`edit`/`bash`/`grep`/`find`/`ls` + `ExecutionEnv` 接缝 | 内建工具不必自写；执行环境可替换为受控实现 |
| `rpi-harness` | Session 树、JSONL per-frame 持久化、compaction、崩溃恢复 | 崩溃后从最后提交帧恢复，**不重放整轮** |
| `rpi-telemetry` | span/event 契约（默认 no-op） | 埋点可选 |
| `rpi-*` 官方扩展 | 规划模式（`rpi-plan-mode`）、目标（`rpi-goal`）、会话待办（`rpi-todo`）、提问（`rpi-ask-user`）、搜索抓取（`rpi-web*`）等标准插件 | **生态复用优先**：成熟能力直接引入，经 `wrap_builtin` 挂载策略，零自研负担 |
| `rpi-tui` | 终端 UI 原语 | **不采用**：CLI 只有子命令用法，无 TUI |

### 必须自研的部分

| 自有接口 | 职责 | 允许被 `rpi` 实现？ |
| --- | --- | --- |
| `TaskStore` | 任务表 / 事件表 / 审计表（SQLite）、`schema_version` | **不允许** |
| `PolicyEngine` | 风险分级 R0–R3、授权判定（确定性、可审计） | **不允许** |
| `ApprovalService` | 审批绑定、参数哈希、过期、二次认证 | **不允许** |
| `ToolExecutor` | 策略前置、幂等键、沙箱化执行 | **不允许**（可包在 `ExecutionEnv` 里） |
| `SecretStore` | OS Keychain 封装与轮换 | 不允许 |
| `ConnectorHost` | 最小权限、路径/Schema 校验 | 不允许 |
| `Federation` | 跨 Bot 信封、验签、防重放 | 不允许 |

### 关键区别：session 树 ≠ 任务状态机

- `rpi-harness` 的 session 是**对话与执行的连续记录**（崩溃恢复单位）。
- 我们的 `Task` 是**带审批闸门的业务状态机**（`queued → running → waiting_approval → …`）。
- 两者并存、互不替代：session 保「不丢」，Task 保「不越权」。

## 判定标准（可验证）

1. 把全部 `rpi-*` 从依赖树移除后，`Agent Loop` 与 `PolicyEngine` 无需改动即可编译运行（由 Adapter 层吸收）。
2. 更换模型供应商只改 `rpi-ai` 的 provider 配置或 `StreamFn` 实现，不改状态机代码。
3. 任何 `rpi` 能力若必须绕过 `PolicyEngine` 才能工作，即判定为不可接受。
4. `rpi-tools` 的内建工具**默认不直接放行**：必须经 `ToolExecutor` 包一层策略与幂等处理。

## 备选方案

| 方案 | 否决原因 |
| --- | --- |
| `rig-core` 作适配层（早期候选） | 只覆盖模型/工具抽象；会话持久化、崩溃恢复要自写，等于重做 `rpi-harness` |
| 全量采用框架（含其 memory/session 语义作为唯一状态） | 无法保证 `waiting_approval` 不被跳过；业务状态机会被框架语义绑架 |
| 完全自研 agent loop | 重复造轮子；不变量容易做漏（顺序、恰好一次、悬挂调用），风险高于收益 |
| 混合（选中） | 底座用 `rpi`，安全边界自研 |

## 后果

- **正面**：崩溃恢复与 loop 不变量不用自己担保；离线 `faux` provider 让整条链路可在无 API Key 下验证；`ExecutionEnv` 给了受控执行的插入点。
- **负面**：绑定 `rpi` 的版本节奏（九个 crate 单一版本，只能整体升级）。
- **缓解**：Adapter 层隔离；`Cargo.lock` 提交入库；升级前跑 `pally` 的静态检查与手工验收清单。
- **复核点**：P0 结束时按上述四条判定标准做一次正式复核，结论回写本文。

## 变更记录

| 版本 | 日期 | 变更 |
| --- | --- | --- |
| v0.1.0-draft | 2026-10-22 | 初稿（候选为 `rig-core`） |
| v0.2.0-draft | 2026-10-22 | 候选从 `rig-core` 改为 `rpi`；补 crate 映射、session ≠ Task 的区分、四条判定标准与备选方案 |
| v0.3.0-draft | 2026-10-22 | CLI 移除 TUI（人工指示）：`rpi-tui` 在 crate 表中改标「不采用」，删除「TUI 只服务终端」的表述 |
| v0.4.0-draft | 2026-11-01 | 明确「生态复用优先」：`rpi-*` 官方扩展生态（goal / todo / plan / ask / web 等）直接接入复用，由 `loop/` 模块适配并经 `ToolExecutor` 纳管，禁止自研重复轮子 |
