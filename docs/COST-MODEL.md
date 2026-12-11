# COST-MODEL — 已下线

> 本文对应旧结构（Rust `apps/cli` / 中转 `apps/server` / NSH 壳），随 ADR-0048 下线。当前结构见 [`ARCHITECTURE.md`](ARCHITECTURE.md) 与 [`AGENT_RUNTIME.md`](AGENT_RUNTIME.md)。

# COST-MODEL — 单用户成本口径与实测

| 字段 | 值 |
| --- | --- |
| 文档编号 | PALLY-COST-MODEL |
| 状态 | 生效 |
| 负责 | 成本构成归类、模型成本算式（用量 × 用户配置单价）、中转层实测口径、单用户月成本的缺口 |
| 不负责 | 定价决策与商业假设（[`PRD.md`](PRD.md) §2.2）、Relay 实现与部署步骤（[`DEPLOYMENT.md`](DEPLOYMENT.md) §5）、对外文案禁语（[`PUBLIC-COPY.md`](PUBLIC-COPY.md) §3） |
| 上游 | [`PRD.md`](PRD.md) §2.2、§8（NFR-COST-1）；[`ROADMAP.md`](ROADMAP.md) P1.7；[`DEPLOYMENT.md`](DEPLOYMENT.md) §2、§5 |
| 下游 | [`PUBLIC-COPY.md`](PUBLIC-COPY.md) §3（不得出现未实测的成本数字）、[`ROADMAP.md`](ROADMAP.md) §5.1（NFR-COST-1 验收） |

> **口径纪律**（`PRD.md` §2.2、`ROADMAP.md` 贯穿原则 4）：未实测的成本**不得**写成承诺值。
> 本文只出现三类数字：**实测**（
