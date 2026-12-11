# ACCEPTANCE-RUNBOOK — 已下线

> 本文对应旧结构（Rust `apps/cli` / 中转 `apps/server` / NSH 壳），随 ADR-0048 下线。当前结构见 [`ARCHITECTURE.md`](ARCHITECTURE.md) 与 [`AGENT_RUNTIME.md`](AGENT_RUNTIME.md)。

# ACCEPTANCE-RUNBOOK — 人工验收执行清单

| 字段 | 值 |
| --- | --- |
| 文档编号 | PALLY-ACCEPTANCE-RUNBOOK |
| 状态 | 生效 |
| 负责 | 无法自动化的验收项的执行步骤、命令、判据与结果回填规则 |
| 不负责 | 需求定义（[`PRD.md`](PRD.md)）、逐端结论（[`MATRIX.md`](MATRIX.md)）、测试分层与静态检查（[`TESTING.md`](TESTING.md)）、部署步骤（[`DEPLOYMENT.md`](DEPLOYMENT.md) §5、§9） |
| 上游 | [`ROADMAP.md`](ROADMAP.md) P1.7 / P1.8 / P1.9 / P3.3、[`MATRIX.md`](MATRIX.md) §1、[`TESTING.md`](TESTING.md) §7 |
| 下游 | — |

> **本文职责**：把「留人工」的项写成**可执行、可判定**的步骤。每项给出：前置、命令、**看什么**、判过/判不过的标准、证据放哪。
> 不是需求文档，不定义新能力；与 `MATRIX.md` 冲突时以 `MATRIX.md` 为准。

## 未验项一览

| 项 | 章节 | 缺什么才能验 |
| --- | --- | --- |
| 真机装包与吊销（P1.9） | §3 | 一台真机 + 已发布的 `.nshpkg` + 设备侧信任根 |
| 成本账单（P1.7 / NFR-COST-1） | §4.2 | 真实 provider Key 与真云账号，跑满一个计费周期 |
| 第二网络 NAT 分类与打洞（P3.3） | §5 | 第二个真实网络环境 |
| IM 钉钉 / 微信扫码一键创建与真实收发（P1.33） | §6 | 手机钉钉（可创建应用的企业 / 个人）+ 手机微信（能在「设置 → 插件」看到「微信 ClawBot」）+ 桌面壳重建 |
| Managed 灰度（P1.8 余项） | — | 产品决策（托管形态 + 计费）；形态定案后按 `DEPLOYMENT.md` §5 部署并复用 §4.2 的账单口径 |

§1 与 §2 是 macOS 窗口观感与原生高风险面板的**复验清单**（界面改动、[NSH](https://nsh.dev/) 升级、换机器时按表重跑）。
§4.1 是真云部署的照抄序列（换账号 / 重建时用）。

