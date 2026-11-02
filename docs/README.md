# Pally 文档中心

| 字段 | 值 |
| --- | --- |
| 文档编号 | PALLY-DOCS |
| 版本 | v0.15.4-draft |
| 状态 | 草案 |
| 最近更新 | 2026-10-24 |

个人 Agent 的文档入口。**需求以 `PRD.md` 为唯一权威**，其余文档都是它的展开或溯源。

---

## 1. 读什么

| 我想知道 | 去读 | 版本 |
| --- | --- | --- |
| 产品要做什么、边界在哪 | [`PRD.md`](PRD.md) | v0.10.1-draft |
| 先做什么、做到什么算完成 | [`ROADMAP.md`](ROADMAP.md) | v0.24.0-draft |
| 系统怎么分层、代码放哪 | [`ARCHITECTURE.md`](ARCHITECTURE.md) | v0.13.0-draft |
| **每端用什么技术** | [`TECH_STACK.md`](TECH_STACK.md) | v0.3.1-draft |
| 运行时怎么实现、`rpi` 边界在哪 | [`AGENT_RUNTIME.md`](AGENT_RUNTIME.md) | v0.1.0-draft |
| **数据怎么存、表结构是什么** | [`DATA_MODEL.md`](DATA_MODEL.md) | v0.1.0-draft |
| **CLI 与宿主桥的接口契约** | [`API_SPEC.md`](API_SPEC.md) | v0.1.0-draft |
| 权限、风险分级与审批细则 | [`PERMISSIONS.md`](PERMISSIONS.md) | v0.1.0-draft |
| 多任务、跨 Bot 与多 Agent 编排 | [`MULTI_AGENT.md`](MULTI_AGENT.md) | v0.1.0-draft |
| 怎么测、门禁是什么 | [`TESTING.md`](TESTING.md) | v0.1.0-draft |
| 怎么构建、部署与升级 | [`DEPLOYMENT.md`](DEPLOYMENT.md) | v0.2.0-draft |
| 跨端验收结论（P1.6） | [`MATRIX.md`](MATRIX.md) | v0.1.0-draft |
| **哪个目录才是核心** | [`adr/ADR-0002`](adr/ADR-0002-rust-runtime-boundary.md) | v0.2.0-draft |
| UI 技术是什么 | [`adr/ADR-0003`](adr/ADR-0003-nsh-cross-platform-ui.md) | v0.2.0-draft |
| 为什么这样设计 | [`adr/README.md`](adr/README.md) | ADR-0001–0006 · 0012 |
| 文档改了什么 | 各文档文末「变更记录」+ git 提交历史 | — |

---

## 2. 文档清单

| 文件 | 职责 | 谁改 |
| --- | --- | --- |
| `README.md` | 文档中心索引 | — |
| `PRD.md` | 需求、权限、风险等级、NFR 编号 | 产品 |
| `ROADMAP.md` | 阶段、交付物编号、退出标准 | 产品 + 技术 |
| `ARCHITECTURE.md` | 结构、组件职责、边界、契约 | 技术 |
| `TECH_STACK.md` | 逐端技术选型（语言/框架/库/产物/版本锁定） | 技术 |
| `AGENT_RUNTIME.md` | 运行时实现地图、组件落地、`rpi` 隔离边界、恢复与幂等 | 技术 |
| `DATA_MODEL.md` | 核心实体、本地 SQLite 表结构、事件 schema、迁移规则 | 技术 |
| `API_SPEC.md` | Typed Client API 逐端点契约、鉴权、错误码、宿主桥 | 技术 |
| `PERMISSIONS.md` | 授权字段、R0–R3 判定与上调、审批绑定、撤销语义 | 技术 + 产品 |
| `MULTI_AGENT.md` | 单机多任务 / Federation / 多 Agent 编排的范围与边界 | 产品 + 技术 |
| `TESTING.md` | 测试分层、关键用例、静态门禁、跨端验收 | 技术 |
| `DEPLOYMENT.md` | 运行模式、构建打包、server 部署、升级与迁移、签名下发 | 技术 |
| `MATRIX.md` | 跨端验收矩阵：七端 × 交付面的逐项结论与已知差异 | 技术 |
| `PUBLIC-COPY.md` | 对外文案口径、禁语清单与发布前核对表 | 产品 |
| `ACCEPTANCE-RUNBOOK.md` | 剩余人工验收的执行手册（macOS 观感/原生面板、真机、真云、成本、NAT） | 技术 + 产品 |
| `PROTOCOL.md` | 数据面线路协议：帧参考、close 语义、限额、错误码（ADR-0013） | 技术 |
| `COST-MODEL.md` | 单用户成本口径：成本构成、模型成本算式、中转层实测、缺口清单 | 产品 + 技术 |
| `adr/ADR-000N-*.md` | 单个决策的背景与后果 | 提出者 |
| `CHANGELOG.md` | 暂停维护（0.x 草案期不记录，正式版起恢复） | — |

各目录另有自己的 README（`apps/cli`、`apps/desktop`、`apps/mobile`、`apps/server`、`apps/gallery`、`shared/ui`、`shared/components`），
记该目录的用法与边界；`shared/ui/COMPAT.md` 记其平台差异、已知取舍与 NSH 写法约定。

---

## 3. 版本与状态规则

### 3.1 版本号

- 文档版本 `v0.x.y-draft`，当前全部处于 **0.x 草案期**。
- `MAJOR`：不兼容的结构重排（如章节体系重建）。
- `MINOR`：新增章节、新增交付物、新增 NFR。
- `PATCH`：措辞修正、错别字、链接修复。
- 升 `1.0.0` 的冻结条件：`PRD.md` §10 问题全部有结论 **且** NFR-SEC / NFR-REL / NFR-COST 关键项完成验收。

### 3.2 状态取值

`草案` → `评审中` → `已采纳/已冻结` → `已废弃`

### 3.3 每篇文档必备

1. 头部元数据表：文档编号、版本、状态、首次成文、最近更新、上游依据、下游文档。
2. 文末变更记录表：版本、日期、变更、作者。
3. 明确「本文负责什么、不负责什么」。

### 3.4 与产品版本的关系

文档版本与产品发布版本**不必同步**，但阶段映射必须可查：见 `ROADMAP.md` §5。

---

## 4. 写作约定

- 中文为主，技术名词保留英文原文（如 `pally` CLI、`waiting_approval`、`BYOK`、`nshpkg`）。
- **NSH 固定指 [nsh.dev](https://nsh.dev/) 的 Native Shell**；提到它时首次出现必须给链接，不用作泛称。
- 需求项编号：`PRD-x.y`；非功能项编号：`NFR-<类别>-<序号>`；交付物编号：`P<阶段>.<序号>`。
- 决策不写进正文，写进 ADR，正文只放结论与链接。
- **一张图/一张表只在一处出现**，其余位置给链接（避免两处漂移）。
- 未实测的数值（性能、成本、并发、开通时间）**不得**写成承诺值。
- 涉及安全边界的表述必须与 `PRD.md` §5、§8 一致；发现不一致时先改文档再改实现。

---

## 5. 待补文档

| 计划文档 | 内容 | 触发阶段 |
| --- | --- | --- |
| （空） | 所有计划文档已交付；成本**数字**的缺口在 `COST-MODEL.md` §4，属 P1.7 实测而非缺文档 | — |

> 已交付：`PUBLIC-COPY.md`（原计划外，P2.7 对外文案复核）、`COST-MODEL.md`（P1.7，2026-11-02；§4 三项账单缺口仍开放）

> 已交付：`PROTOCOL.md`（原 `RELAY-PROTOCOL.md`，P1.2）、`MATRIX.md`（原 `ACCEPTANCE-MATRIX.md`，P1.6）、
> 签名下发与宿主嵌入流程并入 `DEPLOYMENT.md` §5/§9（原 `NSH-INTEGRATION.md`，P1.9）。

---

## 6. 变更记录

| 版本 | 日期 | 变更 | 作者 |
| --- | --- | --- | --- |
| v0.1.0-draft | 2026-10-22 | 建立文档中心索引 | — |
| v0.2.0-draft | 2026-10-22 | 补版本规则、状态取值、写作约定、待补文档清单 | — |
| v0.3.0-draft | 2026-10-22 | 校正 NSH = Native Shell (nsh.dev)；新增 ADR-0011 与 `NSH-INTEGRATION.md` 待补 | — |
| v0.4.0-draft | 2026-10-22 | 校正仓库重心：`apps/cli` 是唯一业务层；索引加「哪个目录才是核心」 | — |
| v0.5.0-draft | 2026-10-22 | 新增 `TECH_STACK.md`；索引加「每端用什么技术」 | — |
| v0.6.0-draft | 2026-10-22 | CHANGELOG 暂停维护；索引「文档改了什么」改指各文档「变更记录」+ git 历史 | — |
| v0.7.0-draft | 2026-10-22 | 删除 `docs/archive/`：索引与文档清单移除对应行 | — |
| v0.8.0-draft | 2026-10-22 | 同步索引：PRD / ROADMAP / ARCHITECTURE 版本号 | — |
| v0.9.0-draft | 2026-10-22 | 同步索引：ROADMAP v0.11.0 / ARCHITECTURE v0.10.0 | — |
| v0.10.0-draft | 2026-10-22 | 同步索引：ROADMAP v0.12.0 | — |
| v0.11.0-draft | 2026-10-22 | 同步索引：ROADMAP v0.13.0 | — |
| v0.12.0-draft | 2026-10-22 | 同步索引：ROADMAP v0.14.0 / ARCHITECTURE v0.11.0 | — |
| v0.13.0-draft | 2026-10-22 | **全文精简**：写作约定加「一张图/一张表只在一处出现」；§2 补各目录 README 与 `COMPAT.md` 的职责；同步索引 PRD v0.10.0 / ROADMAP v0.15.0 / ARCHITECTURE v0.12.0 / TECH_STACK v0.2.0 | — |
| v0.14.0-draft | 2026-10-22 | CLI 移除 TUI（人工指示）：同步索引 TECH_STACK v0.3.0 与 ADR-0006 v0.3.0 | — |
| v0.15.0-draft | 2026-10-24 | **文档体系补全**：`RPD.md`→`PRD.md`、`SPEC-TECH-STACK.md`→`TECH_STACK.md`（全仓引用同步）；新增 `AGENT_RUNTIME.md` / `DATA_MODEL.md` / `API_SPEC.md` / `PERMISSIONS.md` / `MULTI_AGENT.md` / `TESTING.md` / `DEPLOYMENT.md`；§5 待补清单移除已交付项；§1 索引同步各文档版本 | — |
| v0.15.1-draft | 2026-10-24 | 移除 `apps/uikit`：§2 目录 README 说明不再提 uikit | — |
| v0.15.2-draft | 2026-10-24 | 新增 `shared/components`（Layer 3 组件库）与 `apps/components`（画廊）：§2 目录 README 清单补两项 | — |
| v0.15.3-draft | 2026-10-24 | Layer 3 定位校正为液态玻璃外壳（基础控件撤出） | — |
| v0.15.4-draft | 2026-11-02 | 索引补 `PROTOCOL.md` 与 `COST-MODEL.md`（均已交付但未入索引）；§5 待补清单清空（`COST-MODEL.md` 移入已交付，缺的是账单数字不是文档）。含此前就地同步：`MATRIX.md` / `PUBLIC-COPY.md` / `ACCEPTANCE-RUNBOOK.md` 入索引 | — |
