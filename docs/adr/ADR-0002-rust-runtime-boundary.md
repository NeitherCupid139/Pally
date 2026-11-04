# ADR-0002：`apps/cli` 是唯一的业务层，UI 与 server 只是外围

| 字段 | 值 |
| --- | --- |
| 编号 | ADR-0002 |
| 状态 | 已采纳 |
| 关联 | `PRD.md` §0-2、§4；`ARCHITECTURE.md` §0、§1、§3 |

## 背景

仓库里有多个 `apps/*` 目录（`cli` / `desktop` / `mobile` / `gallery` / `server`，`web` 尚未建立），
容易被误读成等权重的多个应用。实际上能力分布极度不均：只有一个地方真正「做事」。

约束来自安全边界：任务状态机、策略、审批、密钥、跨端连接必须由单进程、内存安全的实现持有，
不能交给上层框架或前端；同时本地优先要求这些逻辑在没有 UI、没有网络时也能完整跑通。

## 决策

### 1. 术语与定位

| 名字 | 指什么 |
| --- | --- |
| `pally` CLI | `apps/cli` 里的 Rust 二进制（`pally`，lib + bin）：Agent 运行时本体，同时提供子命令 |
| `apps/cli` | 唯一拥有业务逻辑、状态、策略、审批、持久化的目录 |
| `apps/desktop` / `mobile` / `web` | NSH 宿主壳，零业务逻辑 |
| `shared/ui` | NSH TSX 模块，零业务逻辑 |
| `apps/server` | 中转：控制面 + Relay，零业务决策 |

Cargo workspace 的成员只有 `apps/cli` 与 `apps/desktop`（见根 `Cargo.toml`）；
`shared/ui`、`apps/gallery` 是 NSH TSX，`apps/server` 是 TS，`apps/mobile` 是 Swift，都不归 Cargo 管。

### 2. 三层权重

```
apps/cli        后端 + 业务层（Rust）——唯一持有状态与策略
展示层          壳 + TSX（NSH）
apps/server     中转（Workers，仅转发）
```

### 3. 验收铁律

- `pally` CLI 必须能在**纯终端、无 UI、无网络**条件下跑完一个完整任务（`pally run --offline` 走 `rpi-ai` 的 `faux` provider，`apps/cli/tests/e2e_task.rs` 的 `task_runs_to_success_offline` 断言这条）。
- 卸载所有 UI 后 CLI 能力不降级；断开 server 后本地闭环不降级。
- UI 或 server 成为某能力的唯一实现处 = 架构违规。

### 4. 为什么选择 Rust 承担

任务状态机、策略、审批、密钥、跨端连接是安全边界，
必须由单进程、内存安全的实现持有，不能交给上层框架或前端。

## 备选与否决理由

| 方案 | 否决原因 |
| --- | --- |
| 运行时放在 `apps/server`（云侧） | 与「本地优先、数据不出本机」直接冲突 |
| 运行时嵌在各 UI 壳里 | 每个平台一套实现，状态与策略无法一致 |
| 运行时做纯库（lib），由各端自己写入口 | 业务逻辑会被各端复制，最终不一致 |
| CLI 只做调试工具、另建后台 daemon | 多一个进程边界，但业务逻辑仍在同一处；直接以 CLI 为载体更简单 |

## 后果

- **正面**：业务逻辑单一实现处；终端可直接用；跨端行为一致；测试只需针对 CLI。
- **负面**：CLI 承担两种角色（人用子命令 + 程序用 IPC 服务），需要清晰区分交互与 API。
- **约束**：CLI 的 IPC 服务与子命令**共享同一套 runtime 代码**，不得复制逻辑——`pally serve` 与各子命令都调同一组 `runtime::*`（`apps/cli/src/cli/mod.rs`）。
