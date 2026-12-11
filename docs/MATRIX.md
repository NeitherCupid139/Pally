# MATRIX — 已下线

> 本文对应旧结构（Rust `apps/cli` / 中转 `apps/server` / NSH 壳），随 ADR-0048 下线。当前结构见 [`ARCHITECTURE.md`](ARCHITECTURE.md) 与 [`AGENT_RUNTIME.md`](AGENT_RUNTIME.md)。

# MATRIX — 跨端验收矩阵

| 字段 | 值 |
| --- | --- |
| 文档编号 | PALLY-MATRIX |
| 状态 | 生效 |
| 负责 | 端 × 交付面的验收结论、跨端已知差异、未接入端的接入前提、复现命令 |
| 不负责 | 需求本身（`PRD.md` §3.7）、逐端选型理由（`TECH_STACK.md`）、构建与发布步骤（`DEPLOYMENT.md` §4） |
| 上游 | `PRD.md` §3.7、`ROADMAP.md` §2.2（退出标准）、`TECH_STACK.md`（逐端选型） |
| 下游 | `PUBLIC-COPY.md` §3–§4（平台范围口径）、`DEPLOYMENT.md` §10（上线检查清单）、`ACCEPTANCE-RUNBOOK.md` §1–§2（人工验收步骤） |

> **结论口径**（`ROADMAP.md` §2.2 退出标准）：
> `通过` = 本仓库有代码，且有可复现的构建/自动检查证据或运行时证据；
> `已知差异` = 行为按设计不同且已记录；
> `不支持` = 本仓库无该端壳，不承诺；
> `未验` = 代码与构建就位，运行行为尚无证据。

## 1. 端 × 交付面

| 交付面 | macOS（`apps/desktop`） | iOS（`apps/mobile`） | 
