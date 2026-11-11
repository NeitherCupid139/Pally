# ADR-0034：项目 = 个人多智能体工作区（作用域 + 共享上下文 + 看板）

| 字段 | 值 |
| --- | --- |
| 文档编号 | ADR-0034 |
| 状态 | 生效 |
| 负责 | 「项目」这一层的作用域语义：任务按工作目录归属、共享上下文文档与提示词注入、看板视图、`projects` / `project_docs` 表（v26）、`pally project` 与 `/v1/project/*`、`project_note` 工具，以及 `Executor` 取 runner 的方式（任务级工具的入口） |
| 不负责 | 任务状态机与审批（`PRD.md` §4.4 / `PERMISSIONS.md`）；DAG 准入与失败传播（`MULTI_AGENT.md` §6 / ADR-0009）；Soul 与长期记忆（ADR 外的 `souls` / `memories` 表与各自工具）；跨 Bot 与多人协作（`MULTI_AGENT.md` §4、`ROADMAP.md` P3.6） |
| 上游 | `PRD.md` §0（决策 5/6）、§7.1；`ARCHITECTURE.md` §1.1、§3.2；`MULTI_AGENT.md` §2(a)、§6、§7；`ROADMAP.md` §2（P1）、§4（P3）；ADR-0002、ADR-0005、ADR-0006、ADR-0009 |
| 下游 | `DATA_MODEL.md` §3.1、§3.21；`API_SPEC.md` §4、§6.3；`MULTI_AGENT.md` §3.4；`PERMISSIONS.md` §5；`ROADMAP.md` P1.29；`apps/cli/src/project.rs`、`apps/cli/src/tools/project.rs` |

## 背景

`apps/cli` 的任务是**平坦的一列**：`pally task list` 按创建时间倒序列出所有任务，任务之间唯一的显式关系是 DAG 依赖边。跨任务共享的信息只有两层，都是**全局**的：

- 长期记忆（`memories`，用户级、跨助理，检索式命中后注入）；
- 技能（`skills.json`，全局开关，只拼提示词）。

于是「同一件事下的一批任务」没有落脚点：既没有「哪些任务属于同一件事」的判定，也没有「这件事的结论放在哪、下一批任务怎么读到」的机制。人只能用标题前缀（`bot:<id>:`）手动关联，模型只能靠检索碰运气。

对标 Cursor Projects 的个人形态：一个工作区统管一批 Agent，共享上下文一次构建、随工作不断丰富，外加一个统一看板。其多人协作部分（邀请成员、成员间 Agent 通信）在本仓库的对应物是 `ROADMAP.md` P3.6「多人协同」，状态**已冻结**；本项目是本地单用户工作区，不涉及任何跨信任边界的能力（`MULTI_AGENT.md` §2 的 (b) 不变）。

## 决策

- **项目 = 本地作用域实体**，不是第二个任务系统：`projects` 表只存 `name`（唯一）+ `root_dir` + 时间戳 + 归档时间（v26）。它**不改状态机、不改策略、不新增调度**。
- **任务归属按工作目录自动判定**：创建任务时（`pally run` / `task.create` / `task.run` / `task.chat` / `chat.send` / `pally tool` / 建议采纳）先看显式 `project`（id / 名字 / 唯一片段，写错即失败），否则取**覆盖当前工作目录的最具体项目**（`root_dir` 前缀匹配，两端口径一致地 canonicalize，避免 `/var` 与 `/private/var` 被判成两个目录），都没有就是「不属于任何项目」。归属在创建时钉扎到 `tasks.project_id`，之后不随 cwd 变化。手工调整走 `pally project assign` / `POST /v1/project/assign`。
- **共享上下文 = `project_docs`**（`project_id + title` 唯一，同标题即覆盖）。项目内每个任务的系统提示词都带一段「## 项目：<名字>（共享上下文）」（`project.rs::context_block`，总量上限 12 000 字，无文档也照样给一段以说明工作目录与写入方式）。这条路径与 `skills::enabled_prompt` 同性质：**只拼提示词，不授予工具、不改策略**（风险仍由 Policy Engine 独断）。
- **人与模型同写这份上下文**：
  - 人：`pally project doc set|list|rm`（支持 `--body` / `--file` / stdin）；
  - 模型：任务级工具 `project_note`（构造时钉住当前项目），动作 `project.write`、R1 自动放行并留审计——与 `memory.write` / `soul.write` 同级：写的是本机本库的项目文档，副作用不出设备。
  - 覆盖式写入是有意的：文档是「当前生效的结论」，不是日记；矛盾的两条不允许并存（与 `soul_note` 的 supersede 语义同族）。
- **看板复用既有事实**，不新增状态：`pally project board` 与 `GET /v1/project/board` 列项目内任务的状态、是否需要人、DAG 依赖计数与标题；任务详情与审计照旧。
- **编排留给既有 DAG**（ADR-0009）：项目内的「一批 Agent 协作」用现成的 `pally task dep` + `Scheduler` 表达，项目只是把它们收进一个作用域。**不新增任何委派能力**——不让 Agent 自己建任务、不让子任务再派子任务（递归委派未开放，`MULTI_AGENT.md` §6.4），因此不触碰 P3 准入门槛（`ROADMAP.md` §4，COST 未验收）。协调者可以是人，也可以是项目里一个普通任务。
- **不含多人协作**：无成员、无邀请、无权限模型、无远程同步；共享上下文**不出本机**（NFR-PRIV-1），跨机迁移只随 `pally port export` 的快照走（`projects` / `project_docs` 进导出表清单）。
- **`Executor` 改为可接收显式 runner**：任务级工具（`soul_note` / `project_note`）不在全局 `Registry` 里，而 `Executor::execute` 过去只按工具名回注册表取 runner——模型看得见 `soul_note`，真调时却报「工具未注册」。现在 `GuardedRunner` 把自持的 runner 交给 `Executor::execute_with`（审批后路径同理：`execute_approved_with`，由 `Runtime::runner_for` 按该任务的工具集重建），**管线一字不改**（校验 → 策略 → 审批 → 幂等 → 审计），只把「从哪儿拿 runner」显式化；工具名与 runner 名不一致即报错。`Runtime::task_scoped_tools` 是这份清单的唯一真源（模型工具列表、`pally tool`、审批后执行三处共用）。

## 备选与否决理由

- **用长期记忆当共享上下文**：零新增存储。但记忆是用户级全局、检索式命中（注入与否取决于任务文本像不像），无法表达「这批任务共读、别的一批不读」，也无法稳定复现。否决。
- **用 `skills.json` / SKILL.md 当共享上下文**：已有注入通道。但技能是**全局开关 + 手工维护的指令**，不是随工作变化的数据；把项目结论塞进技能会让全局提示词被无关内容污染。否决。
- **项目级并发 / 配额 / 预算**：看板上看得见 N 个任务就想顺手限流。但 DAG 级配额属 P3 扩展，P3 门槛要求 NFR-COST 已验收（当前未验收）。否决——项目不引入任何新的并发或成本放大机制。
- **给协调 Agent「建子任务」的工具**：最接近 Cursor 的协调智能体。但这就是递归委派，并会把「谁能创建任务」从人扩到模型（风险 R3/R5 直接放大）。否决：子任务由人（或既有 DAG 边）创建，Agent 只在自己那个任务的边界内干活。
- **项目绑定助理（Bot）**：把「谁在做」和「在做什么」合并。但人格（Soul，按 bot）与工作（上下文，按项目）是正交的两根轴：同一个项目会被不同助理接手，同一个助理也会跨多个项目。否决。
- **项目改任务状态机（如加 `blocked_by_project`）**：状态集合是 NFR-REL-2 的硬约束面，为展示语义引入新状态得不偿失。否决：项目只是过滤与注入的依据。

## 后果

- `pally run` 在项目目录里跑，模型读到的上下文从「全局记忆 + 全局技能」变成「＋ 本项目结论」；改 `project_docs` 只影响之后的任务（钉扎语义与 `model_profile` 同族）。
- 提示词体积随项目文档增长；单条 8 000 字、注入总量 12 000 字两道闸门保证有界，超出部分不注入并在提示词里说明（不静默丢数据）。
- 人机同写一份上下文需要「同标题覆盖」的纪律：模型被引导先读后写、合并仍然有效的内容；人写错标题会产生同义双份，`pally project doc list` 是发现手段。
- `pally port` 快照从 17 张表变成 19 张（`projects` / `project_docs`）；旧版本 pally 导入新快照会被版本护栏拦下，这是既有规则。
- 契约 v2 **加法**变更：`TaskView.project`、`task.create` / `task.run` / `task.chat` / `chat.send` 的 `project` 字段，以及 `project.*` 端点族；快照 fixture 只增行。
- 归属判定是确定性的（路径前缀 + 项目表），但**依赖工作目录**：同一份数据在两个不同 cwd 下创建任务会落进不同项目——这是自动归属的代价，显式 `--project` 永远优先，`pally run` 与 `task show` 都会回显实际归属。
- UI 侧尚未接入（桌面 / iOS 仍只看任务列表）：契约与端点已就位，壳按 §6.3 接即可；`project.*` 不是原生专用接口，也不需要 `x-pally-native`。
- 前端 Chat Agent（ADR-0033）不注入项目上下文：它带的是 Soul 与后台状态摘要，不看项目文档——项目上下文进的是**执行任务**的提示词。
