# Pally 文档中心

| 字段 | 值 |
| --- | --- |
| 文档编号 | PALLY-DOCS |
| 版本 | v0.5.0-draft |
| 状态 | 草案 |
| 最近更新 | 2026-10-22 |

个人 Agent 的文档入口。**需求以 `RPD.md` 为唯一权威**，其余文档都是它的展开或溯源。

---

## 1. 读什么

| 我想知道 | 去读 | 版本 |
| --- | --- | --- |
| 产品要做什么、边界在哪 | [`RPD.md`](RPD.md) | v0.5.0-draft |
| 先做什么、做到什么算完成 | [`ROADMAP.md`](ROADMAP.md) | v0.5.0-draft |
| 系统怎么分层、代码放哪 | [`ARCHITECTURE.md`](ARCHITECTURE.md) | v0.5.0-draft |
| **每端用什么技术** | [`SPEC-TECH-STACK.md`](SPEC-TECH-STACK.md) | v0.1.0-draft |
| **哪个目录才是核心** | [`adr/ADR-0002`](adr/ADR-0002-rust-runtime-boundary.md) | v0.2.0-draft |
| UI 技术是什么 | [`adr/ADR-0003`](adr/ADR-0003-nsh-cross-platform-ui.md) | v0.2.0-draft |
| 为什么这样设计 | [`adr/README.md`](adr/README.md) | ADR-0001–0006 |
| 文档改了什么 | [`CHANGELOG.md`](CHANGELOG.md) | v0.3.0-draft |
| 历史需求原文 | [`archive/PRD-1.0-2026-10-21.md`](archive/PRD-1.0-2026-10-21.md) | 存档（不参与编号） |

---

## 2. 文档清单

| 文件 | 职责 | 谁改 |
| --- | --- | --- |
| `README.md` | 文档中心索引 | — |
| `RPD.md` | 需求、权限、风险等级、NFR 编号 | 产品 |
| `ROADMAP.md` | 阶段、交付物编号、退出标准 | 产品 + 技术 |
| `ARCHITECTURE.md` | 结构、组件职责、边界、契约 | 技术 |
| `SPEC-TECH-STACK.md` | 逐端技术选型（语言/框架/库/产物/版本锁定） | 技术 |
| `adr/ADR-000N-*.md` | 单个决策的背景与后果 | 提出者 |
| `CHANGELOG.md` | 文档版本变更记录 | 每次改动都补 |
| `archive/*` | 历史存档，只读 | 不改 |

---

## 3. 版本与状态规则

### 3.1 版本号

- 文档版本 `v0.x.y-draft`，当前全部处于 **0.x 草案期**。
- `MAJOR`：不兼容的结构重排（如章节体系重建）。
- `MINOR`：新增章节、新增交付物、新增 NFR。
- `PATCH`：措辞修正、错别字、链接修复。
- 升 `1.0.0` 的冻结条件：`RPD.md` §10 问题全部有结论 **且** NFR-SEC / NFR-REL / NFR-COST 关键项完成验收。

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
- 需求项编号：`RPD-x.y`；非功能项编号：`NFR-<类别>-<序号>`；交付物编号：`P<阶段>.<序号>`。
- 决策不写进正文，写进 ADR，正文只放结论与链接。
- 未实测的数值（性能、成本、并发、开通时间）**不得**写成承诺值。
- 涉及安全边界的表述必须与 `RPD.md` §5、§8 一致；发现不一致时先改文档再改实现。

---

## 5. 待补文档

| 计划文档 | 内容 | 触发阶段 |
| --- | --- | --- |
| `PERMISSIONS.md` | 授权字段、R0–R3 判定细则、撤销语义 | P0.3 |
| `DATA-MODEL.md` | 核心实体、事件 schema、迁移规则 | P0.1 |
| `RELAY-PROTOCOL.md` | 连接票据、帧格式、续传、协议版本 | P1.2 |
| `COST-MODEL.md` | 单用户成本口径与配额计算 | P1.7 |
| `ACCEPTANCE-MATRIX.md` | 七端验收矩阵（iOS/Android/macOS/Windows/Linux/GPUI/Web） | P1.6 |
| `NSH-INTEGRATION.md` | 宿主嵌入入口、能力授予矩阵、`.nshpkg` 发布流程与密钥分级 | P1.9 |

---

## 6. 变更记录

| 版本 | 日期 | 变更 | 作者 |
| --- | --- | --- | --- |
| v0.1.0-draft | 2026-10-22 | 建立文档中心索引 | — |
| v0.2.0-draft | 2026-10-22 | 补版本规则、状态取值、写作约定、待补文档清单 | — |
| v0.3.0-draft | 2026-10-22 | 校正 NSH = Native Shell (nsh.dev)；新增 ADR-0011 与 `NSH-INTEGRATION.md` 待补；写作约定加 NSH 固定含义 | — |
| v0.4.0-draft | 2026-10-22 | 校正仓库重心：`apps/cli` 是唯一业务层；ADR-0002 重写；索引加「哪个目录才是核心」 | — |
| v0.5.0-draft | 2026-10-22 | 新增 `SPEC-TECH-STACK.md`（逐端选型）；索引加「每端用什么技术」 | — |
