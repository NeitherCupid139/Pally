# ADR-0046：采用 `octet` 作为唯一 Agent 运行时，移除 `rpi`

| 字段 | 值 |
| --- | --- |
| 文档编号 | ADR-0046 |
| 状态 | 已采纳（决策 2 的表述被 [ADR-0047](ADR-0047-octet-admission-and-native-collaboration.md) 修正：放行的执行点与等待语义随 octet 准入管线，判定内容仍由 Pally 确定性规则给出；其余决策仍有效） |
| 负责 | Agent 运行时的选型与归属：Agent Loop、Provider、工具执行、会话持久化、扩展宿主，以及随之让位的策略与审批边界 |
| 不负责 | 任务状态机与业务数据模型、审批弹窗的交互形态、UI 与宿主桥、连接器与密钥权限 |
| 上游 | `PRD.md` §4；ADR-0002、ADR-0006 |
| 下游 | `ARCHITECTURE.md`；`AGENT_RUNTIME.md`；`PERMISSIONS.md`；`TECH_STACK.md`；`ROADMAP.md` |

## 背景

ADR-0006 把 [`rpi`](https://github.com/bigfish1913/pi-rust) 定位为可替换的执行底座：Loop、Provider、工具环境、会话恢复与扩展生态由它提供，Pally 只保留业务状态与安全边界。这条路线把 Pally 长期绑定在 `rpi` 的 API、会话格式与 cdylib 扩展宿主上，升级与替换成本都落在适配层。

人工决定改用 [`octet`](https://github.com/skaft-software/octet) 全量接管运行时，并接受随之而来的产品边界变化。`octet` 是完整的 Rust Agent 实现：自带 Agent Loop、模型路由、工具执行与 effect 策略、会话持久化、子进程扩展。它与 `rpi` 并非同一抽象层次的替代品，因此这不是依赖替换，而是运行时归属的转移。

## 决策

1. **唯一运行时**：`octet` 承担 Agent Loop、模型 Provider、工具执行、会话持久化与扩展宿主；`rpi` 及其全部基础 crate 从依赖树移除。
2. **策略与审批让位**：工具的风险判定、准入与放行改由 `octet` 的 effect 策略承担；Pally 不再保留第二套策略权威，也不再要求所有工具经自有 Executor 二次裁决。审批决定的**采集**仍由应用内 Kit 弹窗完成并经宿主桥转发，交互形态不变，但裁决语义随运行时。
3. **扩展与 MCP**：`rpi` 扩展生态（待办、目标、规划模式等）与 `rpi` 的 MCP 适配器下线；能力扩展改由 `octet` 的扩展机制承担。是否恢复 MCP 接入另行决策。
4. **职责保留**：任务状态机、业务存储、审计落点、审批采集、UI 与宿主桥仍由 Pally 持有；`octet` 的会话记录不取代 Pally 的业务状态。
5. **不保留双运行时**：不提供 `rpi` 与 `octet` 并存的长期开关。迁移期间允许短暂并存以便验证，但终态只有一个运行时。

## 备选方案

| 方案 | 不采用的原因 |
| --- | --- |
| 保留 `rpi`，只在 `loop/` 内新增 `octet` 适配层（ADR-0006 的延续） | 继续绑定 `rpi` 生态与扩展宿主，替换诉求没有落地 |
| 双运行时长期并存，按配置选择 | 两套会话格式、两套策略与审批语义，状态权威不唯一，无法审计 |
| 自研 Agent Loop | 重复实现顺序、取消、会话恢复与工具事件等不变量 |
| 只换 Provider，保留 `rpi` 的 Loop | 不满足「移除 rpi」的目标 |

## 后果

- 这是一次大版本运行时迁移：适配层、会话读写、离线测试 Provider、扩展与 MCP 接入都需要重写或下线，既有回归测试会成批失效，需要按新语义重建。
- 工具风险的判定与放行权威从 Pally 迁到 `octet`；`PERMISSIONS.md` 与相关验收口径必须重写，Pally 只保留审批交互与审计落点。这与 ADR-0006「业务状态与权限由 Pally 持有」的结论直接冲突，因此 ADR-0006 由本文取代。
- 离线可测性需要在 `octet` 之上补齐确定性测试 Provider；补齐前，无 Key 的端到端任务链与部分门禁测试会缺失。
- 会话格式变更，不提供隐式降级；旧会话需要迁移或明确不兼容。
- ADR-0006 中「移除 `rpi-*` 后 Agent Loop 与 Policy Engine 无需改写」的前提不再成立。
