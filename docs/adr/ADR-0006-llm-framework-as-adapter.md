# ADR-0006：复用 `rpi` Agent Loop，业务状态与权限由 Pally 持有

| 字段 | 值 |
| --- | --- |
| 文档编号 | ADR-0006 |
| 状态 | 部分取代：生态扩展的构建、安装与加载方式由 ADR-0032 更新；其余边界仍有效 |
| 负责 | Agent Loop 与 `rpi` 生态的接入范围，以及不能交给上游框架的安全职责 |
| 不负责 | `rpi` 扩展的实际产物和 ABI 加载细节（见 ADR-0032）、产品级插件机制（见 ADR-0014） |
| 上游 | `PRD.md` §0、§4；`TECH_STACK.md` §1 |
| 下游 | `ARCHITECTURE.md` §1、§3；`AGENT_RUNTIME.md`；ADR-0002、ADR-0014、ADR-0032 |

## 背景

从零实现 Agent Loop 会让 Pally 自行承担工具事件顺序、消息结束恰好一次、取消、会话持久化和崩溃恢复等不变量。任何遗漏都可能导致副作用重复或任务状态不可恢复。另一方面，策略、审批、任务状态和密钥权限属于产品安全边界，不能由通用 Agent 框架替代。

`rpi`（[pi-rust](https://github.com/bigfish1913/pi-rust)）提供 Loop、模型适配、工具执行环境与会话恢复能力，适合作为可替换的执行底座。

## 决策

采用“复用 `rpi` 执行能力，Pally 自持业务与安全状态”的分工。`rpi` 的 API 由 `apps/cli/src/loop/` 统一隔离和适配；其他模块不得直接依赖其 API。

### 交由 `rpi` 的能力

- `rpi-agent`：Agent Loop、工具调用事件、hooks、队列和取消。
- `rpi-ai`：模型 Provider 抽象与 `StreamFn`；包括 OpenAI/Anthropic 兼容路径及 `faux` 离线测试 Provider。
- `rpi-tools`：常用文件与命令工具，以及可替换的 `ExecutionEnv` 接口。
- `rpi-harness`：会话树、逐帧 JSONL、压缩和崩溃恢复；恢复从最后提交帧继续，不重放整轮。
- `rpi-extensions` 及官方扩展：复用规划、目标、待办、提问、子 Agent 和检索等生态能力；扩展的动态构建与加载遵循 ADR-0032。MCP 适配器按当前集成方式接入；不接入 `rpi-server`。
- `rpi-telemetry`：沿用上游的 span/event 接口，默认可不启用。

`rpi-tui` 与上游 CLI 脚手架不作为 Pally 的终端 UI 或命令入口；Pally CLI 命令由自身维护。产品级插件不走 `rpi-extensions`，按 ADR-0014 的边界接入。

### 由 Pally 自己持有的能力

| Pally 接口 | 职责 | 约束 |
| --- | --- | --- |
| Task Store | 任务、事件、审计记录和 SQLite 迁移 | 业务状态权威来源 |
| Policy Engine | R0–R3 风险判定与授权 | 确定性、可审计，不受模型控制 |
| Approval Service | 审批绑定、参数哈希、过期与二次认证 | 不允许 Loop 越过审批闸门 |
| Tool Executor | 策略前置、幂等、审计与受控执行 | 上游内建工具也必须经此路径 |
| Secret Store | OS Keychain 封装及密钥轮换 | 不向模块或插件提供明文读取口 |
| Connector 与 Federation | 最小权限连接器、信封、验签、防重放 | 不交由通用框架决定 |

`rpi-harness` 的 Session 是对话及执行连续记录，面向崩溃恢复；Pally 的 Task 是带审批闸门的业务状态机。前者保证记录可续，后者保证执行不越权，两者不可互相替代。

依赖升级和新增能力必须满足：移除 `rpi-*` 后，Pally 的 Agent Loop 适配层和 Policy Engine 不需改写；换模型 Provider 不改业务状态机；若某项 `rpi` 能力必须绕过策略引擎才能工作，则不得接入。

## 备选方案

| 方案 | 不采用的原因 |
| --- | --- |
| 只用 `rig-core` | 仅解决模型/工具抽象，持久化和恢复仍须从头建设 |
| 以框架 Session 取代产品 Task 状态 | 无法保证 `waiting_approval` 等业务状态不被跳过 |
| 完全自研 Agent Loop | 重复实现已有能力，增加顺序、取消、恢复和重复副作用风险 |
| 自研 `rpi` 已覆盖的生态工具 | 重复劳动；复用后仍可由 `ToolExecutor` 统一纳管 |

## 后果

- Loop、工具事件和崩溃恢复复用成熟实现；`faux` Provider 可在无模型 Key 时做离线验证。
- Pally 仍负责完整的业务状态机、策略、审批、密钥和执行授权。
- 上游基础 crate 需整体锁定与升级；适配层应持续防止 `rpi` API 泄漏到 `loop/` 外部。
- 官方生态扩展采用 cdylib 的具体构建、版本与加载约束以 ADR-0032 为准。
