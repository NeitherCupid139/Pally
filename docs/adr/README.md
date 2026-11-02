# ADR 索引

| 编号 | 标题 | 版本 | 状态 | 关联章节 |
| --- | --- | --- | --- | --- |
| [ADR-0001](ADR-0001-byom-byok.md) | BYOM / BYOK 分别定义，不设 BYOS（自托管即 BYOM） | v0.3.0-draft | 草案（已采纳） | `PRD.md` §0-1、§2 |
| [ADR-0002](ADR-0002-rust-runtime-boundary.md) | `apps/cli` 是唯一的业务层，UI 与 server 只是外围 | v0.2.0-draft | 草案（已采纳） | `PRD.md` §0-2、§4 |
| [ADR-0003](ADR-0003-nsh-cross-platform-ui.md) | UI 层采用 Native Shell (NSH)，不自建跨端 UI 框架 | v0.2.0-draft | 草案（已采纳） | `PRD.md` §0-3、§3 |
| [ADR-0004](ADR-0004-relay-control-data-plane.md) | 中继控制面与数据面分层，数据面可替换 | v0.1.0-draft | 草案（已采纳） | `PRD.md` §0-4、§6 |
| [ADR-0005](ADR-0005-cross-bot-sharing-defaults.md) | 跨 Bot 默认不分享，风险等级由策略引擎判定 | v0.1.0-draft | 草案（已采纳） | `PRD.md` §0-5、§5、§7 |
| [ADR-0006](ADR-0006-llm-framework-as-adapter.md) | 以 `rpi` 作 Agent Loop 底座，状态机与权限自持 | v0.3.0-draft | 草案（待 P0 复核） | `PRD.md` §4.2、§4.3 |
| [ADR-0012](ADR-0012-mcp-external-tools.md) | 以 MCP 作外部工具接入协议（仅 stdio 客户端，风险按 R2 兜底） | v0.1.0-draft | 草案 | `AGENT_RUNTIME.md` §7.6 |
| [ADR-0007](ADR-0007-first-party-module-packaging.md) | 首方模块走 `nsh build` 内嵌，第三方走 `nsh publish` 签名包 | v0.1.0-draft | 草案（已采纳） | `ARCHITECTURE.md` ARCH-Q1；`ROADMAP.md` P0.10、P1.9 |
| [ADR-0009](ADR-0009-dag-scheduling-ownership.md) | 多 Agent DAG 的调度归属——Scheduler 拥有「何时可跑」，Loop 拥有「跑什么」 | v0.1.0-draft | 草案（已采纳） | `ARCHITECTURE.md` ARCH-Q5；`ROADMAP.md` P3.2 |
| [ADR-0011](ADR-0011-nsh-version-locking.md) | NSH 上游版本锁定策略（严格相等、不静默降级、整体升级） | v0.1.0-draft | 草案（已采纳） | ADR-0003 风险项；`ROADMAP.md` P0.10 |
| [ADR-0010](ADR-0010-rust-relay-migration-criteria.md) | Relay 从 Workers 迁往 Rust 的判定标准 | v0.1.0-draft | 草案（已采纳） | `ARCHITECTURE.md` ARCH-Q3；`ROADMAP.md` P3.4 |
| [ADR-0013](ADR-0013-relay-wire-protocol.md) | 数据面线路协议采用反向隧道帧 + 每设备一个 Durable Object | v0.1.0-draft | 草案（已采纳） | `PRD.md` §6.2、§6.4；`ROADMAP.md` P1.2 |
| [ADR-0014](ADR-0014-plugin-boundary-open-core.md) | 开源核心 + 闭源插件：边界在 Rust crate 层，插件声明式挂点、只能收紧不能放行（参考 arXiv 2608.25512） | v0.1.0-draft | 草案（已采纳，核心侧已实现） | `ROADMAP.md` P1.11；`PERMISSIONS.md` §13；`PRD.md` §2 |

## 约定

- **命名**：`ADR-000N-短横线小写标题.md`
- **必备字段**：文档编号、版本、状态、日期、关联、背景、决策、后果、变更记录。
- **状态取值**：`草案` / `已采纳` / `已废弃` / `被 ADR-000N 取代`
- **不改历史**：已采纳 ADR 的内容不修改；变更走新 ADR 并标注「取代」关系。
- **与 PRD 的关系**：PRD 写「要什么」，ADR 写「为什么这样做」。冲突时以 PRD 需求为准，架构需改。

## 待补 ADR

| 计划编号 | 主题 | 触发时机 |
| --- | --- | --- |
| ADR-0008 | 会话正文是否允许上云 | `ARCHITECTURE.md` ARCH-Q4 |
