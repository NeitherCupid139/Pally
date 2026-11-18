# Pally 文档中心

| 字段 | 值 |
| --- | --- |
| 文档编号 | PALLY-DOCS |
| 状态 | 生效 |
| 负责 | 文档索引、写作约定、维护规则 |
| 不负责 | 任何需求、结构或契约内容——这些在各专题文档里 |
| 上游 | 仓库根 [`README.md`](../README.md)、[`PRD.md`](PRD.md) |
| 下游 | `docs/` 全部专题文档与 [`adr/`](adr/README.md) 索引 |

个人 Agent 的文档入口。**需求以 [`PRD.md`](PRD.md) 为唯一权威**，其余文档是它的展开或溯源。

---

## 1. 读什么

| 我想知道 | 去读 |
| --- | --- |
| 产品要做什么、边界在哪 | [`PRD.md`](PRD.md) |
| 先做什么、做到什么算完成 | [`ROADMAP.md`](ROADMAP.md) |
| 系统怎么分层、代码放哪 | [`ARCHITECTURE.md`](ARCHITECTURE.md) |
| 每端用什么技术 | [`TECH_STACK.md`](TECH_STACK.md) |
| 运行时怎么实现、`octet` 边界在哪 | [`AGENT_RUNTIME.md`](AGENT_RUNTIME.md) |
| 旧 `rpi` 运行时 durable 能力评估（历史，已被 ADR-0046 取代） | [`RPI_DURABLE_EVALUATION.md`](RPI_DURABLE_EVALUATION.md) |
| 数据怎么存、表结构是什么 | [`DATA_MODEL.md`](DATA_MODEL.md) |
| CLI 与宿主桥的接口契约 | [`API_SPEC.md`](API_SPEC.md) |
| 数据面线路协议 | [`PROTOCOL.md`](PROTOCOL.md) |
| 权限、风险分级与审批细则 | [`PERMISSIONS.md`](PERMISSIONS.md) |
| 多任务、助理间共享与多 Agent 编排 | [`MULTI_AGENT.md`](MULTI_AGENT.md) |
| 怎么测、门禁是什么 | [`TESTING.md`](TESTING.md) |
| 怎么构建、部署与升级 | [`DEPLOYMENT.md`](DEPLOYMENT.md) |
| 跨端验收结论 | [`MATRIX.md`](MATRIX.md) |
| 单用户成本口径 | [`COST-MODEL.md`](COST-MODEL.md) |
| 对外文案口径与禁语 | [`PUBLIC-COPY.md`](PUBLIC-COPY.md) |
| 剩余人工验收怎么执行 | [`ACCEPTANCE-RUNBOOK.md`](ACCEPTANCE-RUNBOOK.md) |
| 为什么这样设计 | [`adr/README.md`](adr/README.md) |
| 哪个目录才是核心 | [`adr/ADR-0002`](adr/ADR-0002-rust-runtime-boundary.md) |
| UI 技术是什么 | [`adr/ADR-0003`](adr/ADR-0003-nsh-cross-platform-ui.md)（「唯一 UI 运行时」结论部分被 ADR-0018 取代） |
| 产物预览 / 富数据围栏为什么这么做 | [`adr/ADR-0018`](adr/ADR-0018-host-side-artifact-preview.md)、[`adr/ADR-0022`](adr/ADR-0022-rich-card-fences.md) |
| 模型现写的小应用（Craft）怎么加载、能碰到什么 | [`adr/ADR-0037`](adr/ADR-0037-craft-in-place-nsh-apps.md)；[`ARCHITECTURE.md` §2.3.1](ARCHITECTURE.md) |
| 登录 / 账户为什么这样接 | [`adr/ADR-0015`](adr/ADR-0015-account-login-better-auth.md) |

---

## 2. 文档清单

| 文件 | 负责什么 | 谁改 |
| --- | --- | --- |
| `README.md` | 文档中心索引、写作与维护规则 | — |
| `PRD.md` | 需求、权限、风险等级、NFR 编号 | 产品 |
| `ROADMAP.md` | 阶段、交付物编号、退出标准、冻结门槛 | 产品 + 技术 |
| `ARCHITECTURE.md` | 结构、组件职责、边界、契约层 | 技术 |
| `TECH_STACK.md` | 逐端技术选型（语言/框架/库/产物/版本锁定） | 技术 |
| `AGENT_RUNTIME.md` | 运行时实现地图、`octet` 隔离边界、恢复与幂等 | 技术 |
| `RPI_DURABLE_EVALUATION.md` | 历史：`rpi-harness` durable 接入评估（ADR-0046 已取代该运行时）；不承载架构决策 | 技术 |
| `DATA_MODEL.md` | 核心实体、本地 SQLite 表结构、事件 schema、迁移规则 | 技术 |
| `API_SPEC.md` | Typed Client API 逐端点契约、鉴权、错误码、宿主桥 | 技术 |
| `PROTOCOL.md` | 数据面线路协议：帧参考、close 语义、限额、错误码 | 技术 |
| `PERMISSIONS.md` | 授权字段、R0–R3 判定与上调、审批绑定、撤销语义 | 技术 + 产品 |
| `MULTI_AGENT.md` | 单机多任务 / 助理间共享 / 多 Agent 编排的范围与边界 | 产品 + 技术 |
| `TESTING.md` | 测试分层、关键用例、静态门禁、跨端验收 | 技术 |
| `DEPLOYMENT.md` | 运行模式、构建打包、server 部署、升级与迁移、签名下发 | 技术 |
| `MATRIX.md` | 跨端验收矩阵：六端 × 交付面的逐项结论 | 技术 |
| `PUBLIC-COPY.md` | 对外文案口径、禁语清单与发布前核对表 | 产品 |
| `ACCEPTANCE-RUNBOOK.md` | 剩余人工验收的执行手册 | 技术 + 产品 |
| `COST-MODEL.md` | 单用户成本口径：成本构成、模型成本算式、中转层实测、缺口 | 产品 + 技术 |
| `adr/README.md` | ADR 索引、编号规则与写作约定 | — |
| `adr/ADR-000N-*.md` | 单个决策的背景、决策与后果 | 提出者 |

各目录另有自己的 README（`apps/cli`、`apps/desktop`、`apps/mobile`、`apps/server`、`apps/gallery`、`shared/ui`、`shared/components`），
记该目录的用法与边界；`shared/ui/COMPAT.md` 记其平台差异、已知取舍与 NSH（[Native Shell](https://nsh.dev/)）写法约定。

---

## 3. 写作约定

- 中文为主，技术名词保留英文原文（如 `pally` CLI、`waiting_approval`、`BYOK`、`nshpkg`）。
- **NSH 固定指 [nsh.dev](https://nsh.dev/) 的 Native Shell**；首次出现必须给链接，不用作泛称。
- 需求项编号 `PRD-x.y`；非功能项编号 `NFR-<类别>-<序号>`；交付物编号 `P<阶段>.<序号>`；决策 `ADR-000N`。
- **决策不写进正文**：取舍理由写 ADR，正文只放结论与链接。
- **一张图 / 一张表只在一处出现**，其余位置给链接，避免两处漂移。
- 未实测的数值（性能、成本、并发、开通时间）**不得**写成承诺值。
- 安全边界表述必须与 `PRD.md` §5、§8 一致；发现不一致时先改文档再改实现。
- 代码可查的事实（路径、端点、表、常量、错误码）以代码为准；本文与代码冲突时先修文档。
- 每篇文档开头写「负责什么 / 不负责什么」，正文不重复别处的定义，只引用。

---

## 4. 维护规则

- **文档只描述当前状态与当前要求。** 不写版本号、修订日期、修订流水或「曾经如何」；
  变更轨迹由 git 提交承载。**ADR 例外**：ADR 保留自身的决策历史，见下条。
- **改了行为就同步文档**：结构改动看 `ARCHITECTURE.md`，接口改动看 `API_SPEC.md`，权限改动看
  `PERMISSIONS.md`，表改动看 `DATA_MODEL.md`，交付状态看 `ROADMAP.md`，并与代码同一提交。
- **实现与文档冲突时以代码为准**，当场回改文档，不做「后续再补」。
- 文档不承载验收流水账：验收结论写「通过 / 已知差异 / 不支持」或「未验」，不复述执行过程。
- **ADR 保留全部决策历史**：ADR 只写决策与理由，不写实现落点、路径、常量与版本号；事实变化
  改的是专题文档，不动 ADR 的决策正文。**结论改变**必须新开 ADR：旧 ADR 的原决策正文保持原样，
  只在「状态」标注「被 ADR-000N 取代」（部分取代要写清仍然有效的部分），旧编号保留、不复用。

---

## 5. 校验

提交前跑（本地门禁）：

```bash
# Rust（CLI / 桌面壳）
cargo fmt --all --check && cargo clippy --workspace --all-targets -- -D warnings && cargo test --workspace
cd apps/desktop && cargo check
# NSH TSX 模块
cd shared/ui && nsh check App.tsx && nsh test tests/ui.test.tsx
# 中转骨架（TypeScript）
cd apps/server && bun install && bun run check && ./scripts/smoke-local.sh
```

文档本身无自动校验；链接与代码事实靠提交前人工核对。
