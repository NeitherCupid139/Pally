# TESTING — 测试策略、分层与门禁

| 字段 | 值 |
| --- | --- |
| 文档编号 | PALLY-TESTING |
| 状态 | 生效 |
| 负责 | 测试分层与每层的职责/投放位置/运行方式；离线可测与确定性要求；必须覆盖的关键用例；静态检查与门禁分工（本地一条命令 + CI 全量）；跨端验收矩阵的填写口径；人工验收项；测试数据与密钥规则 |
| 上游 | `PRD.md` §8、`ROADMAP.md` §1.2 / §2.2 / §3.2、`ARCHITECTURE.md` §3.4 / §7、`TECH_STACK.md` §7、`shared/ui/COMPAT.md` |
| 下游 | `MATRIX.md`（六端验收矩阵）、`ACCEPTANCE-RUNBOOK.md`（剩余人工验收执行手册） |

> **口径（全文适用）**：本文写**测试策略与门禁**；自动化用例的实际范围见 §2.1 的事实核对。
> 未实测的数值一律不得写成承诺（`PRD.md` §8 末尾、`docs/README.md` §3）。

---

## 1. 本文职责与不负责

### 1.1 本文负责

- 定义**测试分层**与每层的职责边界、投放位置与运行方式（§2）。
- 固化**离线可测**的机制与确定性要求（`faux` provider、固定 fixture）（§3）。
- 列出**必须覆盖的关键用例**（状态机、审批完整性、幂等、崩溃恢复、权限隔离、原生专用接口、loopback 监听）（§5）。
- 给出**静态检查与门禁分工**清单（§4：本地一条 `cargo test`，全量在 CircleCI）。
- 给出**跨端验收矩阵**的填写口径，跨端结论与依据一律指向 `MATRIX.md`（§6）。
- 列出**仍未人工验收**的项（§7）。
- 规定**测试数据与密钥**的使用与脱敏校验（§8）。

### 1.2 本文不负责

- **不重复规范**：产品需求以 `PRD.md` 为唯一权威；阶段与退出标准以 `ROADMAP.md` 为准；系统结构与安全边界以 `ARCHITECTURE.md` 为准；逐端选型与工具链锁定以 `TECH_STACK.md` 为准。本文只做**测试视角的收敛**，不另立定义。
- **不复制图与表**：任务状态机规范定义在 `PRD.md` §4.4；安全边界清单在 `ARCHITECTURE.md` §7；本文需要时只给链接。
- **不承诺数值**：性能 P50/P95（NFR-PERF-1）、成本（NFR-COST-1）等待实测项，本文只写**测法**与**口径**，不给结论值。
- **不代替 `MATRIX.md`**：六端矩阵的**唯一权威**是 `MATRIX.md`，本文 §6 只给填写口径与指针，不复制其结论表。

---

## 2. 测试分层

### 2.1 事实核对（以仓库为准，不假设）

| 事实 | 结论 | 依据 |
| --- | --- | --- |
| `apps/cli` 的 `#[cfg(test)]` 用例 | **222 项**（`cargo test -p pally --lib`） | 覆盖 policy、approval、runtime、store、设备、E2E、federation、connectors、任务续跑与恢复等核心逻辑；以本地测试命令为准 |
| `apps/cli/tests/` 集成 + 契约用例 | **29 项**：`collaboration_cancel_e2e.rs` 1、`e2e_task.rs` 5、`contract_api.rs` 19、`contract_snapshot.rs` 2、`device_credentials.rs` 2 | `cargo test -p pally` 实测 |
| `apps/desktop` 的 `#[cfg(test)]` 用例 | **33 项**（`cargo test --workspace`） | 沙箱限额、签名包、桥快照、Relay 回退、外链 scheme、通知差分与 `preview.rs` 路径/URL 闸门 |
| NFR 专项用例 | **SEC-2 / REL-2 已落地** | 审批完整性 `approval`（5：哈希/过期/重放/绑定复用/R3 风险序）+ 状态机 `runtime::task`（7）+ 事件序号与非法转移 `store::consistency_tests`（4）+ DAG 准入与失败传播 `runtime::scheduler`（7） |
| `apps/cli/tests/` 集成测试目录 | **存在**（4 个文件；29 项） | `tests/e2e_task.rs`（5）、`tests/contract_api.rs`（19）、`tests/contract_snapshot.rs`（2）、`tests/device_credentials.rs`（2） |
| 其它语言的测试 | Swift：`apps/mobile/PallyUITests`（XCUITest）；TS：`shared/ui/tests/ui.test.tsx`；Kotlin：**不存在**（Android 壳未建） | 目录实况 |
| 画廊的界面逻辑测试 | `apps/gallery/App.test.tsx`（**11 项**，`nsh test apps/gallery`，headless；画廊是 Figma 式三标签工作台：组件=画布+底部浮动工具条+收敛后的检查器（选中/抓手、框选多选、单组件页聚焦；卡片三端档住右栏顶部，属性编辑/大小/外观已按人工指示撤出检查器，形态快选走图层行悬浮的变体浮层——headless 模拟不了 hover，不在此覆盖），页面=shared/ui 真组件活预览的三栏壳（可独立挂载的 3 页已接真组件，资源经 asset-registry 接缝注入 data: URL；任务页是手机档页面、其余待接页给如实待接说明），架构=同款三栏壳（Mermaid 总览+子系统详情）；左栏为一棵可折叠的完整组件树（无页面下拉、搜索全库，分类→组件两级到顶）；覆盖图层跨组直达、检查器分区（组件名/主题颜色/背景五色板/布局对齐组/复制，介绍与其余分区断言不出现）、卡片页三端档（右栏 Tabs：移动端/平板/电脑）、聚焦进出、缩放控件、标签切换、工具切换、页面标签真组件挂载（卡片一览 / 引导 / 设置）、顶栏搜索面板按标签各自搜索（组件进单组件页 / 页面切页 / 架构出详情）） | 目录实况；**未纳入提交前门禁** |
| `apps/web` | **不存在**（未建） | `apps/` 下只有 `cli` / `desktop` / `gallery` / `mobile` / `server` |
| CI 配置 | **已就绪**：`.circleci/config.yml`，macOS 执行环境单 job 全量门禁，仅 `main` 与 PR 触发（§4.3） | 目录实况 |

> 结论：自动化测试覆盖了**业务核心**（策略分级、审批完整性、任务状态机与事件序号、幂等键、路径边界、主动服务流水线、E2E 帧加密、退避重连、沙箱限额分档、签名包离线吊销）；
> **跨端 UI 的宿主层有 iOS 自动化**（`apps/mobile/PallyUITests`，见 §2.2）与 `shared/ui` 逻辑层（`nsh test`），macOS 窗口与美感判断仍需人工；全量门禁由 CircleCI 执行、本地只留 `cargo test`（§4.3）；集成层与契约层落在 `apps/cli/tests/`（29 项）。
> 离线能力（`faux` provider + `PALLY_FAUX_TOOL`）支撑本地跑端到端用例（见 `apps/cli/README.md`）。

### 2.2 分层总表

| 层 | 职责 | 投放位置 | 运行方式 | 当前状态 |
| --- | --- | --- | --- | --- |
| 单元 | 纯逻辑：policy 分级/哈希、approval 绑定、store 迁移与幂等、runtime 状态机、连接器授权与凭据、任务续跑 / 排队消息 / 分类回落 / session 清除、启动恢复扫描、交付过滤、设备凭据校验 | `apps/cli/src/**/mod.rs` 的 `#[cfg(test)]`（就近） | `cargo test -p pally --lib` | **已实现**（211 项，覆盖见 §2.1） |
| 集成 | CLI 端到端：一条任务从创建到终态，含审批闸门与恢复 | `apps/cli/tests/e2e_task.rs` | `cargo test -p pally --test e2e_task` | **已实现**（5 项） |
| 契约（形状/错误码） | Typed Client API v2 的请求/响应形状与错误码 | `apps/cli/tests/contract_api.rs` | `cargo test -p pally --test contract_api` | **已实现**（19 项：信封、错误码、TaskView、契约清单、resources、deliverables、connector、R3、sync、离线 provider、schedule、通知 feed 与设备权限） |
| 契约（快照） | `pally contract` 骨架的**逐字**比对，防止 v1 静默漂移 | `apps/cli/tests/contract_snapshot.rs` + `tests/fixtures/contract-v4.ts` | `cargo test --workspace` 自动带上 | **已实现**：骨架 == 快照；契约加法时 `PALLY_UPDATE_CONTRACT=1` 重生成，评审 diff 只允许增加行；任一字符差异都报出**首个**不一致行号 |
| 跨端 UI（逻辑） | `shared/ui` 的界面逻辑与可达性（与宿主无关） | `shared/ui/tests/ui.test.tsx` 与 `tests/a2ui.test.tsx`（`nsh test`，headless 引擎） | `nsh test tests/ui.test.tsx`（CI 门禁；a2ui 流回合行口径另见 `nsh test tests/a2ui.test.tsx`，9 项） | **已实现**（50 项；引导/助理创建、首页/工作台、连接器、当前 bot 任务状态、消息操作栏双向镜像/限宽/窄屏、天气/邮件/快递/购物车/待办/倒数日/翻译/食谱/音乐/汇率/单词/对比/行程/配色/时间线/打卡/代码/纪要/分账/统计图/记账/目标/换算/链接/房贷/健康指标/快捷键/代码对比/决策/时区/密码/Cron/语录/月历/预算/抽签/测验/训练计划/评分/二维码/复利储蓄/正则/文本统计/睡眠周期/日出日落/每日代谢/化学元素/时间戳/空气质量/Base64/比价/运动消耗/配速/日期间隔/油费/百分比/进制/咖啡因/年龄/税后工资/饮水/下载时长/加权成绩/配比缩放/算式/折扣满减/倍速播放/到达时刻/直线距离/中文数字/分期年化/孕周/身份证/周数/小费分摊/价税分离/目标分数/步数换算/购买力/电费/停车/瓷砖/体脂/订阅/颜色对比度/1RM/宏量/子网/回本/Mermaid 围栏与原生图元布局、分账结算与复制文本转写、引用头折行封顶与日期分隔线、YYYY-MM-DD 解析收敛、卡片一览页与分类筛选及搜索、会话草稿落盘、卡片索引、侧栏设置与设备连接、消息字号档乘数；消息流与目录改原生 `<List>` 虚拟化后仍按同一批用例断言可达性） |
| 跨端 UI（宿主） | `shared/ui` 在真实宿主壳上的行为一致 | `apps/mobile/PallyUITests/`（XCUITest）+ `nsh check`（静态） | `xcodebuild test`（本机人工按需，不进 CI） | **已实现（iOS）**：13 项——10 项结构性用例 + 3 项实时用例；实时用例需运行中的 `pally serve`，缺失时 `XCTSkip`。本轮 iPhone 17 / iOS 27 Simulator 运行结果为 10 项启动崩溃、3 项跳过：崩溃报告为 SIGBUS，栈落在 NativeShell 的 `NshAppView.onError` / `nsh_app_set_error_handlers` 路径，根因尚未确认；因此配对交互尚未验收。**仍是补充而非替代**——配色/间距/质感需人眼 |
| 人工验收 | 视觉、窗口实跑、真机安全能力、跨网可达性 | 见 §7、`ACCEPTANCE-RUNBOOK.md` | 人工 | **不可自动化部分的唯一手段** |

### 2.3 各层要点

**单元（`apps/cli/src`）**

- 就近放在被测模块的 `#[cfg(test)] mod tests` 中，`use super::*`，只测该模块的纯函数与确定性逻辑。
- **已落地**：
  - `policy/mod.rs`：`read_is_r0_and_auto`、`secrets_escalate_to_r3`、`share_is_r2_and_needs_confirm_without_rule`、`rule_grant_auto_allows_narrow_scope`、`params_hash_is_order_insensitive`、`expired_grant_does_not_allow`。
  - `secret/mod.rs`：`redacts_api_keys`、`keeps_normal_text`。
  - `runtime` 状态机转移矩阵、`approval` 绑定失效（哈希/过期/重放）、`store` 幂等键与事件序号均有用例，逐项见 §5 各表的「状态」列（用例名可直接 grep）；`native_only` 判定没有单测，由契约集成用例 `contract_api::error_envelope_shape_and_code_are_stable` 覆盖。

**集成（CLI 端到端，`apps/cli/tests/`）**

- 用 `--offline`（`faux` provider）在**不联网**条件下跑通完整任务（§3）。
- 每条用例用**独立 `--data-dir`**（`tempfile` 已在 `[dev-dependencies]`）隔离 SQLite 与 session JSONL，避免互相污染。
- **实时 UI 用例要自带前置**：`LiveChatTests` 先新建一个助理再在其会话发消息，不依赖前序用例留下的会话状态。
- **无头环境**（容器 / SSH）跑任何会碰密钥的命令时设 `PALLY_SECRET_BACKEND=memory`：否则 Keychain 读取可能阻塞等待系统授权（`pally secret check` 会挂住）。
- 断言以 **CLI 可观察输出 + SQLite 表**为准（`tasks` / `task_events` / `approvals` / `idempotency` / `pending_exec`），不依赖内部函数调用。

**契约（API v1）**

- 契约版本常量：`apps/cli/src/api/mod.rs` 的 `CONTRACT_VERSION = 4`；形状真源是 `pally contract` 打印的 TS 声明（`contract_skeleton`，`shared/ui/COMPAT.md` §3 铁律 4）。
- 用例覆盖：正常响应 `data + schema_version`、错误响应 `error.code/message/retryable`、`approval.*` / `secret.*` / `device.*` / `model.import.apply` 缺 `x-pally-native` 头返回 `native_only`、版本不匹配经 `assert_compatible` 拒绝。
- **加法追加不升版本**，不兼容变更才升主版本（`ARCHITECTURE.md` §4.2）：契约快照发生**不兼容**变更时必须显式失败。

**跨端 UI**

- `shared/ui` 只做**展示与意图收集**，不含业务判定（`shared/ui/COMPAT.md` §3 铁律 1）。因此跨端测试的重点是**渲染与平台分流**，而非业务正确性。
- **静态**：`nsh check`（类型与类名校验，见 `COMPAT.md` §1）。
- **人工**：视觉过关 + 差异逐条确认（`COMPAT.md` §2 的 C-1…C-80，编号不连续）。按约定**不做自动视觉验证**。

---

## 3. 离线可测与确定性

### 3.1 离线机制

- CLI 全局参数 `--offline`：使用 `faux` provider，**不调用任何模型 API**（`apps/cli/src/cli/mod.rs` 的 `Cli::offline` 与分发；`apps/cli/src/loop/mod.rs` 的 `offline_provider`）。
- **没有等价的 `PALLY_OFFLINE` 开关**：离线只能由 `--offline` 触发；`apps/cli/src/model/mod.rs` 的 `resolve` 只在缺 Key 的报错文案里提到 `PALLY_OFFLINE=1`，代码不读取该变量。
- `faux` 是 `octet-ai` 内建 provider（`FauxProvider` + `FauxMessage` 脚本），无需 Key；`PALLY_FAUX_STEPS` / `PALLY_FAUX_TEXT` / `PALLY_FAUX_TOOL` 控制脚本。
- `pally run --offline` 与本地端到端用例共用同一条离线路径。

> 设计要点：**缺 Key 时显式失败，不静默降级到 faux**（`model/mod.rs` 注释「避免假装在调模型」）。离线必须由 `--offline` **显式触发**，而不是 Key 缺失的副作用——测试应分别断言这两条路径。

### 3.2 确定性要求

| 要求 | 做法 |
| --- | --- |
| 不联网 | 全部任务用例走 `--offline`；断言过程中不得发生任何出站请求 |
| 时间可控 | 审批过期、授权过期等涉及时间戳的用例，应以**注入的「现在」**为参数（如 `Engine::evaluate(..., now)`），不读真实时钟 |
| 参数规范哈希稳定 | 哈希与键序无关（已有用例 `params_hash_is_order_insensitive` 佐证），fixture 中应同时给「乱序 keys」两种输入 |
| 固定 fixture | 提示词、工具参数、期望终态写成仓库内固定文件；不得依赖本机路径、用户名、时区 |
| 隔离存储 | 每条用例独立 `--data-dir`（`tempfile`），结束后清理 |
| 可复现 | 相同的 `(prompt, fixture, offline)` 应产生相同状态转移序列（`seq` 单调） |

> `faux` 的 `FauxScript` 只回放**单条**文本（多段会被拼接，见 `loop/mod.rs` 注释），所以 fixture 期望要按「单条回复」写，不要写成多轮。

### 3.3 进程 RSS 采样（NFR-PERF-1 的测法）

> 只写**测法与口径**；实测数值记在 `ROADMAP.md` §5.1 B 的对应行（本文不给结论值）。

- **环境入账**：机型 / 系统 / 构建档（debug|release）/ provider（faux|真实）/ 负载态（空闲 | 任务运行中），缺一不可复算。
- **构建档**：跑帧率 / 内存压测时用发布档（`nsh run cli --release`、`nsh run desktop --release`）；仓库路由把 `--release` / `-r` 透传给 Cargo，默认 dev 档带 debuginfo 且未完全内联，数字不可与发布档混用。
- **采样**：进程起来并探活通过后，`ps -o rss= -p <pid>` 每 2 秒一次，≥30 个样本；负载态在采样窗口内经 `POST /v1/task/run` 打入 faux 任务。
- **统计**：对样本排序取 P50 / P95 / max（KB→MB）；样本与脚本不入仓库（临时目录）。
- **口径**：`ps rss` 是物理驻留页（不含被换出页），macOS 与 iOS 的 XCUITest 侧同法；两条进程各报各的（`pally serve` 与壳），不合并。
- **不承诺**：debug/空闲/faux 的数字只证明量级与稳定性，不得当成对外承诺值（§1 不承诺数值）。

---

## 4. 静态检查与门禁

### 4.1 工具链锁定

- `rust-toolchain.toml`：`channel = "stable"`，`components = ["rustfmt", "clippy"]`。
- `nsh` 版本单一真源是仓库根 `.nsh-version`（`0.7.0`）：`apps/desktop/Cargo.toml` 的 `nsh-engine` / `nsh-platform-macos` / `nsh-base` / `nsh-extra` 与 `apps/cli/Cargo.toml` 的 `nsh-bundler` / `nsh-core` / `nsh-base` 以 `=0.7.0` 锁定，`apps/desktop/build.rs` 有版本闸门，版本不等直接构建失败；`apps/mobile/scripts/sync.sh` 读同一份（`TECH_STACK.md` §7、`adr/`TECH_STACK.md` §7-nsh-version-locking.md`）。
- Node / 包管理：Bun 1.4（`apps/server`）；`apps/server/bun.lock` 提交入库，依赖安装用 `bun install`（`--frozen-lockfile` 可用）；根 `Cargo.lock` 提交入库。

### 4.2 静态检查清单

| 命令 | 作用 | 适用范围 | 状态 |
| --- | --- | --- | --- |
| `cargo fmt --all --check` | Rust 格式 | 工作区（`apps/cli`、`apps/desktop`） | 可运行（rustfmt 已随 toolchain 锁定） |
| `cargo clippy --workspace --all-targets -- -D warnings` | Rust lint | 同上 | 可运行（clippy 已随 toolchain 锁定；警告即失败） |
| `cargo check` | Rust 类型检查 | 同上 | 可运行 |
| `cargo test -p pally` | Rust 单元 + 集成 + 契约 | `apps/cli` | 可运行（152 项 = 132 单元 + 20 集成/契约，见 §2.1） |
| `nsh check App.tsx` | TSX 类型与类名校验 | `shared/ui`（生产入口 App.tsx + 开发入口 DevApp.tsx） | 可运行（需 `nsh 0.7.0`） |
| `nsh test tests/ui.test.tsx` | 界面逻辑（headless 引擎） | `shared/ui` | 可运行 |
| `tsc --noEmit` | TS 类型检查（先 `wrangler types` 生成绑定类型） | `apps/server`（`bun run check`） | 可运行 |
| `apps/server/scripts/smoke-local.sh` | 本机端到端冒烟（wrangler 本地模拟 D1 + DO + 路由，无需云账号；含登录方式发现端点与 `/device` 无人工登录入口的断言） | `apps/server` | 可运行 |

> `TECH_STACK.md` §7 明确：`nsh check` / `cargo clippy` / `cargo check` / `tsc --noEmit` 是**编译期/静态检查，不进运行时**。

### 4.3 门禁分工：本地一条命令，全量在 CI

本地提交前只跑 `cargo test --workspace`（快速反馈）；全量门禁由 **CircleCI** 自动执行
（`.circleci/config.yml`）。CI 红绿是唯一权威；不要在本地重复跑这一整串。

**触发**：仅 `main` 与 PR。推 `main` 与 PR 事件由 GitHub App 触发器决定（Project Settings →
Triggers 选「PR opened or pushed to, default branch and tag pushes」），
config 里再用 workflow 级表达式挡一道：非 `main` 的 push 与 tag 都不跑。

**CI 执行环境**：macOS（`xcode: 16.4.0`，`m4pro.medium`——Free 计划只开放这一档 macOS 资源类），单 job 顺序执行。
不用 Linux 容器：本仓库只交付 macOS 桌面端，`apps/desktop` 依赖 `nsh-platform-macos`（AppKit），
`nsh` 的 Linux 运行时还要 GTK4 + webkitgtk-6.0——容器里都装不齐。

| 门禁 | 在哪跑 | 命令 |
| --- | --- | --- |
| Rust 格式 | CI | `cargo fmt --all --check` |
| Rust lint（警告即失败） | CI | `cargo clippy --workspace --all-targets -- -D warnings` |
| Rust 全部测试（单元 + 集成 + 契约 + 快照 + 桌面壳） | 本地 + CI | `cargo test --workspace` |
| TSX 类型与类名 | CI | `cd shared/ui && nsh check App.tsx && nsh check DevApp.tsx` |
| 界面逻辑（headless） | CI | `cd shared/ui && nsh test tests/ui.test.tsx` |
| server 类型 | CI | `cd apps/server && bun install --frozen-lockfile && bun run check` |
| server 本机冒烟（D1 + DO + 路由） | CI | `./scripts/smoke-local.sh` |
| iOS XCUITest / 签名演练 | 本机（人工按需） | `xcodegen generate` → `xcodebuild test` → `./scripts/drill-signing.sh` |
| 桥观察断言 | 本机（人工按需） | `cargo build --workspace` → `./apps/desktop/scripts/observe-bridge.sh --assert 16` |

平台说明：

- 桌面壳（`apps/desktop`）与 iOS 壳（`apps/mobile`）的**实机构建 / 真机验证**仍在本机（`TECH_STACK.md` §2），无交叉编译路径。
- 涉及真机 Keychain / Face ID / 系统玻璃的用例**不自动化**，一律留人工（§7）。
- 不自动化：桌面窗口视觉验收、五端真机矩阵、真云部署与成本账单、签名包**真机**装包演练。
- 构建速度：仓库根的 `.cargo/config.toml` 显式打开 `build.incremental`。cargo 在有 `CI=true` 的环境里会静默关掉增量编译（本机 shell 常被各种工具全局导出 `CI`），届时每改一个文件都是整 crate 重编：实测 `apps/cli` 同一处改动 `CI=true` 18.7s、未设 2.9s。改的是构建环境，不是产物语义。


---

## 5. 必须覆盖的关键用例

> 以下为**专项验收清单**。每项标注对应的 NFR 或退出标准与**当前状态**（已实现 / 部分 / 未验）；「已实现」均可在 §2.1 找到对应用例。

### 5.1 状态机（NFR-REL-2）

状态与转移的**规范定义在 `PRD.md` §4.4**（本文不复制）。实现侧三条不变量见 `ARCHITECTURE.md` §3.3。

| # | 用例 | 断言要点 | 状态 |
| --- | --- | --- | --- |
| SM-1 | 非法转移被拒 | 非法 `(from, to)` 一律拒绝并**记审计**（`task_events` 有对应记录） | **已实现**（`store::consistency_tests::illegal_transition_is_rejected_and_not_persisted`） |
| SM-2 | `waiting_approval` 不可跳过 | R2/R3 在无授权时必须停在 `waiting_approval`（`ROADMAP.md` §1.2） | **已实现**（`runtime::task::tests::waiting_approval_cannot_be_skipped` + 终端实测） |
| SM-3 | `waiting_approval` 不可超时自动通过 | 即使超出时限，也不得自动放行（`ARCHITECTURE.md` §3.3） | **已实现**（`approval::tests::expiry_blocks_approval_and_marks_expired`；过期审批不恢复任务，见 `runtime::approval_resume_tests`） |
| SM-4 | `interrupted` 不盲目重放 | 重启后 `interrupted` 任务**不自动重放副作用**；恢复需显式动作（`pally task resume`） | **已实现**（`runtime::task::tests::interrupted_requires_explicit_resolution` + `kill -9` 冷启动实测） |

状态枚举（契约 v1，`apps/cli/src/api/server.rs` 的 `contract_skeleton`）：
`queued | running | waiting_approval | succeeded | failed | cancelled | timed_out | rejected | interrupted`。

### 5.2 审批完整性（NFR-SEC-2）

审批绑定 `action + resource + normalized_parameters_hash + expiry`（`ROADMAP.md` §1.2；`PERMISSIONS.md` §5.1）。

| # | 用例 | 断言要点 | 状态 |
| --- | --- | --- | --- |
| AP-1 | 参数哈希变化即失效 | 审批通过前若参数变化，哈希不匹配 → 该审批**不再有效** | **已实现**（`approval::tests::parameter_change_invalidates_approval`：哈希不同即拒「参数已变化」，且不消耗该审批） |
| AP-2 | 过期即失效 | 超出 `expiry` 的审批不可用于放行 | **已实现**（`approval::tests::expiry_blocks_approval_and_marks_expired`：过期后不得批准并标记 `Expired`；policy 侧另有 `expired_grant_does_not_allow`） |
| AP-3 | 防重放 | 同一审批**不可重复使用**以执行第二次副作用 | **已实现**（`approval::tests::decided_approval_cannot_be_replayed_into_a_different_result`：重放不改写首结果与 `decided_at`；`same_binding_reuses_pending_request`：同绑定复用未决、参数不同另开） |
| AP-4 | R3 二次认证 | R3 缺二次认证时拒绝（IPC 返回 `second_factor_required`） | **已实现（逻辑+契约）**：`contract_api::r3_approval_requires_second_factor_over_ipc`（R3 审批缺 `second_factor` → 400 `second_factor_required`、`retryable=false`）+ 风险层断言 `risk_ttl_ordering_and_r3_second_factor`；宿主原生界面的二次认证交互留人工（§7） |

### 5.3 幂等（`ARCHITECTURE.md` §3.4）

| # | 用例 | 断言要点 | 状态 |
| --- | --- | --- | --- |
| ID-1 | 重试不产生重复副作用 | 相同幂等键重试返回**上次结果**（`store::idempotent_lookup`），不重复执行 | **已实现**（`tools::idempotency_tests::same_step_key_returns_cached_without_executing`：命中缓存返回上次结果且工具调用计数为 0；`different_params_execute_fresh` 断言参数不同不被过度去重） |
| ID-2 | 幂等键稳定 | 键来源为 `task_id` + `step_seq`（`ARCHITECTURE.md` §3.4）；重试时键不变 | **已实现**（`store::gap_tests::step_seq_increments`；步号每次调用递增，同参数跨步骤不再过度去重） |
| ID-3 | 未知结果不当作失败 | 结果「未知」需查询或人工确认，而非直接重试（`ARCHITECTURE.md` §3.4、`PERMISSIONS.md` §6） | **行为已实现**：runner 返回 `Err` 视为结果未知——不记幂等结果、审计落 `tool_finished ok=false` + Note；工具 `retryable=false` 时落 `unknown:` 标记，下一次同参调用在 `Executor::execute` 升级为人工确认（审批闸门 ≥ R2）；已知结果清标记。终端实测：`pally tool mail_read '{}'` → 批准 → runner `Err` → 审计 `tool_started/tool_finished error/note 结果未知…需人工确认` + `idempotency` 表出现 `unknown:` 行。自动化用例未建 |

### 5.4 崩溃恢复（NFR-REL-1）

| # | 用例 | 断言要点 | 状态 |
| --- | --- | --- | --- |
| CR-1 | 从最后提交帧恢复 | 冷启动后未完成的任务可恢复，**不重放整轮**（octet `Session` JSONL + transcript 侧车） | **已实现**（`session::tests::torn_tail_is_repaired_and_committed_entries_survive`：撕裂尾帧被修复、已提交条目保留、恢复后仍可追加） |
| CR-2 | 断线按序号续传 | 按 `seq` 续传，**不丢不重**（NFR-REL-1） | **已实现**（`store::consistency_tests::event_seq_is_monotonic_and_resumable`、`sync_cursors` 冒烟、Relay 在途重放实测） |
| CR-3 | `pending_exec` 跨进程续执行 | 审批通过后待执行的请求被持久化，重启后仍能真正执行（`store` 的 `pending_exec` 表） | **已实现**（IPC 批准→执行实测；执行前先摘除，至多一次） |

### 5.5 权限隔离（NFR-SEC-1）

| # | 用例 | 断言要点 | 状态 |
| --- | --- | --- | --- |
| PI-1 | 跨用户无越权 | 一个用户的授权/票据不得被另一用户用于放行或访问 | 部分（票据与 owner token 分离、票据按设备校验哈希；多用户体系未建） |
| PI-2 | 跨 Agent 无越权 | 某一任务的授权不得被另一任务复用；Persona 不参与安全判定（`MULTI_AGENT.md` §5） | **任务绑定已实现**（`runtime::cross_task_tests::approval_is_bound_to_its_task_only`：待执行请求的 task_id 取自库行、审批只影响绑定任务）；Persona 不在判定输入（`Engine::evaluate` 只吃 action+now+grants） |
| PI-3 | 撤销即时生效 | `device revoke` 后该设备旧票据**立刻失效**（`apps/cli/README.md`「能力要点」） | **已实现**（`store::device_tests::revoked_device_ticket_is_rejected_immediately` + 换票 401 冒烟） |

### 5.6 原生专用接口（`ARCHITECTURE.md` §4.2）

边界见 `ARCHITECTURE.md` §4.2 与 `shared/ui/COMPAT.md` §3 铁律 3，三重不可达：① 宿主 `grantCapabilities` 无 loopback 网络；② CLI 要求 `x-pally-native: 1`；③ 契约标注原生专用。

| # | 用例 | 断言要点 | 状态 |
| --- | --- | --- | --- |
| NA-1 | 缺头返回 `native_only` | `approval.*` / `secret.set` / `secret.clear` / `device.*` / `model.import.apply` 缺 `x-pally-native` → `error.code = "native_only"`、`retryable = false` | **已实现**（`contract_api::error_envelope_shape_and_code_are_stable` 断言 `/v1/suggest/decide` 缺头返回 403 `native_only`；这些路由共用 `NativeOnly` 提取器） |
| NA-2 | TSX 模块不可达 | `shared/ui` 无 loopback 网络能力、不得携带该头；`approval.*` / `grant.*` / `device.*` **永不授予**模块 | **已实现**（`apps/desktop` 的 `grant_tests` 断言共用 grant 无 loopback/高危能力；两端同一份 `shared/host-capabilities.json`） |
| NA-3 | 秘密永不回明文 | `secret.status` 只回「已配置 + 长度 + 后端」，永不回明文（`apps/cli/README.md`「能力要点」） | **已实现**（`secret::status_tests`：状态视图无 value/key/secret 字段；`secret::redact_matrix_tests`——Bearer/Basic/`NAME=value`/`x-api-key:` 全脱敏） |

### 5.7 本地 API 暴露面（`PRD.md` §6.3）

| # | 用例 | 断言要点 | 状态 |
| --- | --- | --- | --- |
| LO-1 | 只监听 loopback；UDS 路径走 0600 socket → loopback TCP 转发 | `Config::validate()` 禁止 `0.0.0.0` / `[::]`，放行 `/` 开头的 UDS 路径（`apps/cli/src/config.rs`、`api/server.rs`） | **已实现**（`config::tests::public_binds_are_rejected`） |
| LO-2 | 安全扫描确认 | 卸载所有 UI 后扫描确认无公网端口（`ROADMAP.md` §1.2） | 未验（人工，见 `ACCEPTANCE-RUNBOOK.md` §1） |
| LO-3 | 数据目录与文件权限 | `~/.pally/ipc.json` / `ipc.key` / `pally.db` 均 `0600`，数据目录 `0700`（会话 JSONL 在目录内；`NFR-PRIV-1`） | **已实现**（`stat` 实测 0600/0600/0600 + 目录 0700；`store::permission_tests` 与 `session::tests` 锁定权限） |

---

## 6. 跨端验收矩阵（NFR-UX-1）

> **唯一权威**是 `MATRIX.md`。本节只给填写口径，不替代它。六端＝iOS / Android / macOS / Windows / Linux / Web（`PRD.md` §3.5、ADR-0038）。

### 6.1 当前事实（以仓库为准）

当前只有 macOS（`apps/desktop`）与 iOS（`apps/mobile`）两个壳，均已通过模拟器 / 窗口实跑；Android / Windows / Linux / Web 无壳目录（`apps/` 下不存在），结论一律「不支持」。

> 逐端、逐交付面的结论与依据见 `MATRIX.md` §1，未接入端的接入前提见 `MATRIX.md` §3，逐端语言与产物见 `TECH_STACK.md` §0；本节不复述这三张表。

### 6.2 填写口径（每端每个交互）

每格取值限定为：**通过 / 已知差异 / 不支持 / 未验**（`ROADMAP.md` §2.2，与 `MATRIX.md` 的结论口径一致），并指向 `shared/ui/COMPAT.md` 中的差异编号（C-1…C-80，编号不连续）或 `ACCEPTANCE-RUNBOOK.md` 的人工项。

| 交互维度 | 检查点 | 差异记录位置 |
| --- | --- | --- |
| 布局与响应式 | 断点、`windowSize()`、桌面/移动形态差异 | `COMPAT.md` C-9 / C-14 / C-24 |
| 平台控件分流 | 顶栏按钮、开关、发送键（现行实现为 Kit 组件，见 C-29 / C-32 / C-33） | `COMPAT.md` C-29 / C-32 / C-33 |
| 弹窗形态 | 主模块内画廊 `Modal`（桌面与移动同一套） | `COMPAT.md` C-12 |
| 动画 | 入场 / 波形动画（内置近似） | `COMPAT.md` C-1 / C-3 / C-13 |
| 文案 | 全量中文；产品名与协议值保持原文 | `COMPAT.md` C-31 |
| 附加能力差异 | Web 无系统通知/后台/安全存储/生物识别；R3 不得以 Web 为唯一确认路径 | `TECH_STACK.md` §4 |
| 宿主外链 | 模块不再声明 `openUrl`；macOS 走宿主 `openExternal` scheme 白名单，iOS 走同款白名单 + `UIApplication.open` | `apps/desktop/src/external.rs`、`apps/mobile/Pally/PallyBridgeComponent.swift`、`COMPAT.md` C-49 |

> **响应式铁律**（NSH（[Native Shell](https://nsh.dev/)）语义，非 React）：组件体只运行一次，props **不得解构**，动态值走 accessor，条件用 `<If when={…}>`、列表用 `<Each of={…}>`（`COMPAT.md` §1、C-28）。跨端行为不一致时**先查此条**。

---

## 7. 人工验收项

以下项**无自动化**（或自动化不可靠），只能人工执行。步骤、命令与判据在 `ACCEPTANCE-RUNBOOK.md`，
结论回填到 `MATRIX.md` 与 `ROADMAP.md`；本表只记**当前状态**，不复述执行过程。

| # | 项 | 内容 | 状态 / 依据 |
| --- | --- | --- | --- |
| M-1 | 视觉 | 全部界面的视觉过关；`COMPAT.md` 的 C-1…C-80（编号不连续）差异逐条确认接受（按约定不做自动视觉验证，`COMPAT.md` §2） | 已通过；NSH 升级或界面改动后复验（`ACCEPTANCE-RUNBOOK.md` §1） |
| M-2 | 窗口实跑 | macOS 主窗 + 原生面板实跑；红绿灯位置与双击缩放不抖动 | 已通过（`COMPAT.md` C-24；复验清单见 `ACCEPTANCE-RUNBOOK.md` §1） |
| M-3 | 模拟器实跑 | iOS 模拟器上跑通与 CLI 相同的闭环 | 已通过（`MATRIX.md` §1；自动化部分见 §2.2） |
| M-4 | 真机 Keychain | `pally secret set` / 启动时首次 Keychain 授权弹窗；密钥只显示「已配置 + 长度 + 后端」 | 已通过（真机实跑） |
| M-5 | 真机 Face ID | R3 二次认证走 LocalAuthentication（Face ID / Touch ID / 锁屏密码） | 已通过（真机实跑） |
| M-6 | 原生审批面板 | desktop 菜单「审批…」（⇧⌘A）+ iOS 原生 `ApprovalsViewController` 逐条强确认 | 已通过（`ACCEPTANCE-RUNBOOK.md` §2） |
| M-7 | 跨网可达性 | 本地 API 受 loopback 限制，真机跨设备不可达；跨设备中继是 Relay（`PROTOCOL.md`）；Relay 不可用时 CLI 本地闭环不降级 | 本地闭环成立（Relay 不可用时 CLI 不降级）；跨网场景见 M-12 |
| M-8 | 能力授予一致性 | desktop `GRANTED` 与 mobile `grantCapabilities` 两份最小集保持一致（仅放行 `images.unsplash.com` / `tile.openstreetmap.org`；loopback 永不授） | 已通过（`grant_tests` 自动断言，`MATRIX.md` §1） |
| M-9 | 顶栏 / 发送键视觉 | 顶栏按钮与 composer 发送键按现行 Kit 视觉判定（`COMPAT.md` C-29 / C-33） | 已通过（`ACCEPTANCE-RUNBOOK.md` §1） |
| M-10 | 真机装包与吊销 | `.nshpkg` 装进真机下载目录 → 运行下发包；吊销后拒绝加载并回退内置模块；清单序列回滚被拒 | **未验**（模拟器已脚本化，真机留人工；`ACCEPTANCE-RUNBOOK.md` §3、`DEPLOYMENT.md` §9） |
| M-11 | 成本账单（NFR-COST-1） | 真实 provider 账单 + 真云 Relay 账单 + 托管开销，跑满一个计费周期 | **未验**（`ACCEPTANCE-RUNBOOK.md` §4.2、`COST-MODEL.md` §4） |
| M-12 | 第二网络 NAT 与打洞 | 第二个网络的 NAT 分类 + 两端互连成功率（本地数字不可外推） | **未验**（`ACCEPTANCE-RUNBOOK.md` §5） |
| M-13 | 产物预览 | 「资源」页点 `.html` 交付文件或 agent 起的本地 dev server 行 → 宿主原生 WKWebView 打开（macOS 独立窗口 / iOS 模态）；文件模式：外链与 http(s) 导航被取消，非 `work_dir` / 非 HTML / > 20 MiB 的文件不打开；URL 模式：只收 `http` + 字面回环地址 + 显式端口，跨 origin 导航被取消 | **未验**（ADR-0018 / ADR-0018；文件闸门单测见 `apps/desktop/src/preview.rs`，URL 抽取单测见 `apps/cli/src/deliverables.rs`） |

> 未验项只列 M-10 / M-11 / M-12 / M-13；其余为复验项（界面或 NSH 升级后按 `ACCEPTANCE-RUNBOOK.md` 重跑）。

---

## 8. 测试数据与密钥

| 规则 | 说明 | 依据 |
| --- | --- | --- |
| **不得使用真实 Key** | 测试一律走 `--offline`（`faux`）；需要「有 Key 路径」时使用**合成/一次性**凭据，绝不使用真实生产 Key | `PRD.md` §8；离线机制 §3.1 |
| 密钥不入库 | `.gitignore` 已排除 `.env*`、`*.pem`、`*.key`、`*.secret`、`keys/`、`*.p12`、`*.mobileprovision`、`*.jks`、`*.keystore` | 仓库根 `.gitignore` |
| 日志脱敏校验 | `redact()` 必须抹除形如 API Key 的串（已有用例 `redacts_api_keys`）；**日志与审计表不落密钥、不落正文** | `apps/cli/src/secret/mod.rs`；`ARCHITECTURE.md` §7「日志」行；NFR-PRIV-1 |
| 正文默认不落 | `Config::log_body` 默认 `false`；审计表不含正文 | `apps/cli/src/config.rs`；`store/mod.rs` 头注 |
| 记录不含密钥 | `pally model scan` 结果**不含密钥**；apply 时密钥直写 Keychain | `apps/cli/README.md`「能力要点」 |
| 测试数据不含真实个人数据 | fixture 用中性假数据；不得使用真实姓名/邮箱/路径 | NFR-PRIV-1 数据最小化 |
| 清理 | 用例结束删除临时 `--data-dir`（含 `ipc.json` / `ipc.lock`） | §3.2 隔离存储 |
