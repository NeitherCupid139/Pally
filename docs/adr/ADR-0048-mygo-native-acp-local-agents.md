# ADR-0048：迁移到 Mygo 原生桌面应用，Agent 走本机 ACP

| 字段 | 值 |
| --- | --- |
| 文档编号 | ADR-0048 |
| 状态 | 已采纳 |
| 负责 | 桌面应用载体、Agent 运行时归属、策略与状态权威的归属 |
| 不负责 | 具体的窗口布局与控件、ACP 协议字段、构建命令 |
| 上游 | `PRD.md`；ADR-0002、ADR-0046、ADR-0047 |
| 下游 | `ARCHITECTURE.md`；`AGENT_RUNTIME.md`；`TECH_STACK.md`；`ROADMAP.md` |

## 背景

Pally 此前是三层结构：Rust `apps/cli` 持有全部业务逻辑、NSH 宿主壳只做展示、Cloudflare `apps/server` 只做中转。Agent 运行时、策略引擎、任务状态机、审批与存储都压在 `apps/cli` 一仓，替换运行时要改适配层并重建回归。

人工决定改走另一条路：用 [MyGo](https://mygo.run/zh/docs/cli) 写原生桌面应用（Go 编写、零 cgo），Agent 直接用电脑里已装的 pi 与 opencode，界面与 Agent 之间用 [ACP（Agent Client Protocol）](https://agentclientprotocol.com/) 在 stdio 上直连。策略、审批、任务状态与工具执行全部交给外部 Agent，Pally 不再持有第二套权威。

## 决策

1. **桌面载体**：MyGo 原生 Go UI 桌面应用是唯一界面；NSH TSX、桌面与移动宿主壳、组件库与画廊下线。
2. **Agent 归属**：pi（经其 ACP 适配器）与 opencode（自带 ACP 子命令）是本机 Agent；Pally 经 ACP 拉起子进程对话，不自研 Agent Loop、不内置模型网关。
3. **策略让位**：风险判定、准入、审批、审计与任务状态全部归外部 Agent；Pally 的 Go 层只做进程发现、连接转发与界面呈现，不做二次裁决。
4. **中转下线**：云端中转、设备票据、跨端同步与计费闸门随之移除；本机直连即全部。

## 备选方案

| 方案 | 不采用的原因 |
| --- | --- |
| 保留 `apps/cli`，仅换 UI 载体 | 业务层与界面绑定不变，运行时替换诉求没有落地 |
| MyGo Web 前端（WebView + TS 绑定） | 引入第二套前端构建链；原生 Go UI 已能覆盖对话界面 |
| 自研 ACP 之外的私有 RPC | 与 pi/opencode 的接入面不通用，重复实现适配层 |
| 策略留在 Pally、只转发模型调用 | 双权威并存，审计与放行语义不唯一 |

## 后果

- 这是一次大版本迁移：`apps/cli` 的 Policy Engine、Approval、任务状态机、存储与 `octet` 隔离层，以及 `apps/server` 的中转与计费，全部下线；既有回归测试成批失效，按新语义重建。
- 工具风险与放行的唯一权威在本机 Agent；`PERMISSIONS.md`、`API_SPEC.md`、`DATA_MODEL.md` 中与自有策略、状态机、契约相关的口径随之失效，需按 ATTACH 的 ACP 边界重写或下线。
- 离线可测性取决于本机是否装有 pi-acp 与 opencode；未装时应用只能呈现发现失败状态，不能假装已连接。
- 会话记录归各 Agent 自有存储；Pally 不持久化会话正文、不做隐式迁移。
