# ADR-0006：以 `rpi` 作 Agent Loop 底座，状态机与权限自持

| 字段 | 值 |
| --- | --- |
| 编号 | ADR-0006 |
+| 状态 | 被 ADR-0032 取代（生态扩展接入方式） |
| 关联 | `PRD.md` §0-2、§4.2、§4.3；ADR-0002；`TECH_STACK.md` §1；`ARCHITECTURE.md` §1.1、§3；ADR-0014（产品级插件边界） |

## 背景

从零写 agent loop 的成本主要在**不变量**上：工具结果顺序、消息结束事件恰好一次、
截断调用不留悬挂结果、崩溃后从最后提交帧恢复而不是重放整轮。
这些细节做错的代价是「重复副作用」，而这恰恰是我们在审批与幂等上最不能接受的事。

同时，安全边界（任务状态机、风险分级、审批绑定、密钥、外部连接器）**不能**交给任何第三方框架决定。

`rig-core` 只解决「模型/工具抽象」，不提供会话持久化与崩溃恢复；
`rpi`（[pi-rust](https://github.com/bigfish1913/pi-rust)）两者都提供，
且其 `ExecutionEnv` 接缝正好让我们插入受控执行。

## 决策

**混合策略：`rpi` 作底座，安全边界自研；`rpi` 官方扩展生态复用优先。**

### 交给 `rpi` 的部分

| crate | 承担 | 我们得到的保证 |
| --- | --- | --- |
| `rpi-agent` | Agent Loop、`AgentTool`、事件、hooks、队列、取消 | 工具结果按调用顺序 emit；`MessageEnd` 恰好一次；无悬挂调用 |
| `rpi-ai` | `StreamFn` 是唯一 LLM 边界；Anthropic + OpenAI 兼容 + `faux` | provider / 测试替身 / 录制 transcript 可互换；离线可测（`pally run --offline`、本地端到端用例） |
| `rpi-tools` | `read`/`write`/`edit`/`bash`/`grep`/`find`/`ls` + `ExecutionEnv` 接缝 | 内建工具不必自写；执行环境可替换为受控实现 |
| `rpi-harness` | Session 树、JSONL per-frame 持久化、compaction、崩溃恢复 | 崩溃后从最后提交帧恢复，**不重放整轮** |
| `rpi-telemetry` | span/event 契约（默认 no-op，经 `rpi-ai` 传递依赖） | 埋点可选 |
| `rpi-extensions` | 宿主侧插件加载器 + 异步跨 ABI 桥（`<data_dir>/plugins` 动态工具插件） | 动态工具插件与 agent 行为的统一接入点 |
+| `rpi-*` 官方扩展 | 规划模式（`rpi-plan-mode`）、目标（`rpi-goal`）、会话待办（`rpi-todo`）、提问（`rpi-ask-user`）、子 agent（`rpi-subagents`）、搜索抓取（`rpi-websearch` / `rpi-webfetch`）、MCP 适配（`rpi-mcp-adapter`） | **生态复用优先**：七个工具扩展以 cdylib 安装到 `<data_dir>/plugins`、经 `rpi-extensions` 加载（ADR-0032）；MCP 适配仍以库形态接入；流式服务 `rpi-server` 不接入 |
| `rpi-tui` / `rpi-cli` | 终端 UI 原语与上游 CLI 脚手架 | **不采用**：CLI 只有子命令用法，无 TUI，子命令自建 |

`rpi-*` 的 API 只允许出现在 `src/loop/`（模块名 `engine`），由该模块统一适配；产品级/商业插件不走 `rpi-extensions`
（走 ADR-0014 的编译期 crate 边界）。

+版本：基础 crate（`rpi-agent` / `rpi-ai` / `rpi-tools` / `rpi-harness` / `rpi-extensions` / `rpi-telemetry`）统一为 `0.7.1`，只能整体升级；`rpi-extensions` 经 `rpi-plugin-sdk 0.7.1` 加载 cdylib，生态扩展产物由 `rpi-plugin-sdk 0.3.20` 构建，两侧 `RPI_PLUGIN_ABI_VERSION_UNIFIED` 同为 4。生态扩展 crate 不进 `apps/cli` 依赖树，版本为 `rpi-todo` 0.3.1、`rpi-goal` 0.2.1、`rpi-plan-mode` 0.2.1、`rpi-ask-user` 0.1.8、`rpi-subagents` 0.1.11、`rpi-websearch` / `rpi-webfetch` 0.1.7；`rpi-mcp-adapter` 0.2.6 仍以库形态接入，`rpi-server` 不接入（ADR-0032）。

### 必须自研的部分

| 自有接口 | 职责 | 允许被 `rpi` 实现？ |
| --- | --- | --- |
| `TaskStore`（`store::Store`） | 任务表 / 事件表 / 审计表（SQLite）、`PRAGMA user_version` 迁移 | **不允许** |
| `PolicyEngine`（`policy::Engine`） | 风险分级 R0–R3、授权判定（确定性、可审计） | **不允许** |
| `ApprovalService`（`approval::Service`） | 审批绑定、参数哈希、过期、二次认证 | **不允许** |
| `ToolExecutor`（`tools::Executor`） | 策略前置、幂等键、沙箱化执行 | **不允许**（`rpi` 工具包在 `ExecutionEnv` / `wrap_builtin` 里） |
| `SecretStore`（`secret::Store`） | OS Keychain 封装与轮换 | 不允许 |
| Connector 最小权限 | 路径 / Schema 校验、按来源隔离 | 不允许 |
| `Federation`（`federation`） | 跨 Bot 信封、验签、防重放 | 不允许 |

### 关键区别：session 树 ≠ 任务状态机

- `rpi-harness` 的 session 是**对话与执行的连续记录**（崩溃恢复单位）。
- 我们的 `Task` 是**带审批闸门的业务状态机**（`queued → running → waiting_approval → …`，
  另有 `succeeded` / `failed` / `cancelled` / `timed_out` / `rejected` / `interrupted`）。
- 两者并存、互不替代：session 保「不丢」，Task 保「不越权」。

### 判定标准（可验证）

1. 把全部 `rpi-*` 从依赖树移除后，`Agent Loop` 与 `PolicyEngine` 无需改动即可编译运行（由 `loop/` 适配层吸收）。
2. 更换模型供应商只改 `rpi-ai` 的 provider 配置或 `StreamFn` 实现，不改状态机代码。
3. 任何 `rpi` 能力若必须绕过 `PolicyEngine` 才能工作，即判定为不可接受。
4. `rpi-tools` 的内建工具**默认不直接放行**：必须经 `ToolExecutor` 包一层策略与幂等处理。

## 备选与否决理由

| 方案 | 否决原因 |
| --- | --- |
| `rig-core` 作适配层 | 只覆盖模型/工具抽象；会话持久化、崩溃恢复要自写，等于重做 `rpi-harness` |
| 全量采用框架（含其 memory/session 语义作为唯一状态） | 无法保证 `waiting_approval` 不被跳过；业务状态机会被框架语义绑架 |
| 完全自研 agent loop | 重复造轮子；不变量容易做漏（顺序、恰好一次、悬挂调用），风险高于收益 |
| 自研重建 `rpi` 官方扩展已覆盖的能力（规划 / 目标 / 待办 / 提问 / 搜索抓取） | 重复实现且质量不及上游；复用优先，经 `wrap_builtin` 与 `ToolExecutor` 纳管即可 |

## 后果

- **正面**：崩溃恢复与 loop 不变量不用自己担保；离线 `faux` provider 让整条链路可在无 API Key 下验证；`ExecutionEnv` 给了受控执行的插入点。
- **负面**：绑定 `rpi` 基础 crate 的版本节奏（单一版本，只能整体升级）；生态扩展 crate 版本各自独立，需逐个跟进。
- **缓解**：`loop/` 隔离层；`Cargo.lock` 提交入库；升级前跑 `pally` 的静态检查与手工验收清单。
- **约束**：`rpi-*` 只能出现在 `src/loop/`；上述四条判定标准是依赖升级与新增能力的准入条件。
