# ADR-0050 — Agent 运行时换成 PiG，后端改写为 Go

| 字段 | 值 |
| --- | --- |
| 文档编号 | ADR-0050 |
| 状态 | 已采纳 |
| 负责 | Agent 运行时选型、后端语言与 UI 运行时的迁移方向 |
| 不负责 | 逐端点契约（`API_SPEC.md`）、业务判定规则（`PERMISSIONS.md`）、平台清单（ADR-0038） |
| 上游 | ADR-0002（业务运行时的唯一性）、ADR-0006（复用上游 Loop）、ADR-0046（`octet` 取代 `rpi`）、ADR-0049（NSGo 复刻） |
| 下游 | `ARCHITECTURE.md`；`TECH_STACK.md`；`AGENT_RUNTIME.md`；`API_SPEC.md` |

## 背景

`apps/cli` 用 Rust 承载唯一的业务层，Agent Loop 依赖 `octet-*`（ADR-0046）。`octet` 是自研的 Rust runtime，未发布到 crates.io，只能以 git tag 锁定；工具、策略、审批、存储都长在 Rust 一侧。

PiG（[pi-in-go.dev](https://pi-in-go.dev/)，`github.com/MichaelKinsy/PiG`）是 Pi 的 Go 实现，公开 `coding` 包供宿主内嵌：同进程跑 Agent Loop、自带会话与事件流、可挂自定义工具与扩展宿主、模块化 provider 抽象。它是**成熟开源实现**，符合仓库「复用优先」的铁律，不必再自研一套 runtime。

## 决策

1. **Agent 运行时用 PiG，取代 `octet-*`**。新后端 `apps/backend` 以 Go 编写，内嵌 `github.com/MichaelKinsy/PiG/coding`，精确锁定版本。
2. **后端语言从 Rust 改成 Go**。`apps/cli` 的 Rust 实现逐步退役，最终删除；迁移期两者并存，Rust 版仍是生产后端。
3. **契约换新，不兼容旧 `/v1`**。新后端用 `/api/*` 前缀与自己的字段形状；旧 `/v1/*` 不再由新后端提供。宿主与 UI 在切换那一步一起改。
4. **工具策略闸门照旧**。Pally 自己的 Policy Engine 与审批仍是放行执行点，通过 PiG 的 `BeforeToolCall` 钩子接入；工具本体复用 PiG 的内建实现，bash 为 Pally 薄壳（策略闸门的必需例外）。在策略层移植完成前，新后端不开放任何工具。
5. **UI 走 NSGo**。生产 UI 从 NSH 迁到 NSGo（ADR-0049），与 `apps/gallery` 的复刻合流。

## 备选方案

- **继续用 `octet` 并把 UI 迁到 NSGo**：只换 UI 不换后端，Rust 与 NSH 两摊事仍在，与「逐步移除 Rust 和 NSH」的目标相悖。
- **PiG RPC 子进程**：进程隔离强，但多一层协议适配与生命周期管理，且同进程内嵌已能满足本地单用户场景。
- **PiG 自带工具直接暴露**：绕过 Pally 的策略与审批闸门，违反安全边界，不采纳。

## 后果

- Agent Loop 的会话、事件流、工具循环、provider 抽象由 PiG 承担；Pally 只保留业务层：策略、审批、存储、任务状态机、审计与桥。
- 迁移期仓库里同时存在 Rust 后端、Go 后端与 NSH / NSGo 两套 UI；每一处都有明确标记，迁完即删，不允许长期并存。
- 新契约不兼容旧契约：切换时宿主与 UI 必须同步改，不能靠兼容层糊过去。
- 未实测的性能、并发与成本不作承诺；能力与代价随迁移进展如实记录。
