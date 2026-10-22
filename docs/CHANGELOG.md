# CHANGELOG

| 字段 | 值 |
| --- | --- |
| 文档编号 | PALLY-CHANGELOG |
| 版本 | v0.8.0-draft |
| 状态 | 草案 |
| 最近更新 | 2026-10-22 |

格式参考 [Keep a Changelog](https://keepachangelog.com/)，版本遵循 `0.x` 草案序列。
记录范围：文档体系变更（`docs/`）与产品版本节点的对应关系。代码级变更见各仓库提交历史。

> **编号体系重置说明**：2026-10-22 起文档体系重置为 0.x 草案序列。
> 历史上的「PRD 1.0」不参与本编号，已封存于 `docs/archive/PRD-1.0-2026-10-21.md`。
> 升 `1.0.0` 的冻结条件见 `RPD.md` §12。

---

## [0.8.0-draft] — 2026-10-22

### Added

- **`apps/desktop` 桌面宿主壳**（P0.10，macOS）：Rust + `nsh-platform-macos`，
  `run_app` 开窗嵌入 `AppView`；`build.rs` 构建期调 `nsh build --release` 把
  `shared/ui` 产物经 `include_str!` **嵌进二进制（首方模块随包内置，不走签名下载）**；
  宿主以 `Policy.granted` 授予最小能力集（仅放行 `images.unsplash.com`，
  clipboard / webview / statusBar 全拒，ADR-0003 默认最小集）；
  `make-app.sh` 包最小 `Pally.app`；`apps/desktop/README.md` 写边界纪律。
- **`apps/mobile` iOS 宿主壳**（P0.10）：Swift + UIKit，`NshAppView` 全屏嵌入 +
  转发状态栏三件套；`grantCapabilities` 与桌面同一份最小授权；从 mainBundle
  `nsh/` 目录加载 `bundle.js`（暂不加载 `bundle.nshc`：字节码只认构建它的
  `BYTECODE_VERSION`，待壳与 `nsh` CLI 锁同一发行包后切换）。
  `scripts/sync.sh` 从 brew nsh（锁 0.1.1）拷 `NativeShell.xcframework` 并构建
  模块资源；`project.yml`（xcodegen）入库，`.xcodeproj` 生成不入库。

### Changed

- `ROADMAP.md` P0.10 状态回填为**待验收**（版本升 `v0.9.0-draft`）；
  `ARCHITECTURE.md` 目录树：desktop / mobile 标「已建：最小壳」，`shared/ui` 标进行中；
  `SPEC-TECH-STACK.md` §8 补 `xcodegen` 行、`nsh` 行注明自带 iOS embed 框架。

### Notes

- 未做单元测试与端到端测试（项目约定）；验证方式为 `cargo build`（desktop）、
  `xcodebuild build`（iOS 模拟器目标）+ `.app` 产物内核对 `nsh/` 资源存在；
  窗口与模拟器**实跑验收留给人工**（视觉）。
- 两端壳与 `pally serve` 的 IPC 接线未做，属 P0.9 联调 / P0.11 范围。

---

## [0.7.0-draft] — 2026-10-22

### Added

- **`apps/cli` 落地实现**（P0.1–P0.8）：`pally` Rust Agent Runtime，含
  `src/loop/`（`rpi-*` 唯一隔离层，模块名 `engine`）、Policy Engine（R0–R3）、
  Approval Service（参数哈希 + 过期 + 幂等）、Tool Registry + ToolExecutor（策略前置 +
  幂等键 + `pending_exec` 跨进程恢复执行）、SQLite Store（版本化迁移）、
  `rpi-harness` session JSONL、Secret Store（OS Keychain）+ 日志脱敏 writer、
  本地 IPC（loopback + token）+ Typed Client API v1、`apps/cli/README.md`。
- **`shared/ui` 起 NSH TSX 模块**（P0.9）：`nsh init` 起 app；`src/theme.ts`
  复刻 `index.css`；`Icon.tsx`（Canvas + Path2D，26 个图标）、`Avatar.tsx`、
  `ui.tsx`、`Messages.tsx`、`Chat.tsx`、`Sidebar.tsx`、`Tasks.tsx` 逐文件 1:1 移植；
  `shared/ui/COMPAT.md` 记录逐文件状态与已知差异；`shared/ui/README.md` 写边界纪律。
- **`shared/ui` 设计稿全部界面移植完成**（P0.9）：`Home.tsx`（9 widget + 编辑模式）、
  `Settings.tsx`（移动 Page / 桌面 Dialog 双形态）、`Onboarding.tsx`（四步引导）、
  `NewBotDialog.tsx`、`ComputerScreen.tsx` + `ComputerModal.tsx`、`GenUI.tsx`
  （hotels / ride / pr / deploy 四卡，Canvas 复刻 SVG 地图）；`App.tsx` 全量接线
  （`create` / `finishOnboarding` / `settingsProps` / computer 弹层），
  `Placeholders.tsx` 删除。COMPAT 差异清单扩至 C-1–C-22。

### Changed

- **术语收敛：不设 BYOS**——自托管部署并入 BYOM（ADR-0001 升 v0.2.0-draft，
  文件更名 `ADR-0001-byom-byok.md`）；`RPD.md` §0-1、§2.1 与 `ROADMAP.md`
  P1.8 / 退出标准相应改写，`RPD.md` 升 `v0.7.0-draft`、`ROADMAP.md` 升 `v0.8.0-draft`。
- `ROADMAP.md` 按实现回填状态：P0.1–P0.8 已完成，P0.9 进行中；版本升 `v0.6.0-draft`。
- `nsh trace` 清零运行时告警：AppTile 渐变底色改走 `backgroundImage`；
  `transitionProperty: "width"`（运行时白名单外）改 `"all"`。

### Notes

- 未做单元测试与端到端测试（项目约定）；验证方式为 `cargo clippy` / `nsh check` /
  手册化的 CLI 冒烟（政策闸门、跨进程审批、幂等命中、越界先中断、IPC 401）。

---

## [0.6.0-draft] — 2026-10-22

### Changed

- **图示统一为 Mermaid**（原 ASCII 图就地替换，内容语义不变）：
  - `RPD.md` §3.1 NSH 分层、§4.4 任务状态机（`stateDiagram-v2`）、§5.3 电影票共享流程（`sequenceDiagram`）、
    §7.2 主动服务流水线（`flowchart`，含「外部事件不得直接触发 R2/R3 工具」标注）、§11 技术栈三层图。
  - `ARCHITECTURE.md` §0 系统全景、§3.2 调用关系（含禁止路径标注）、§3.3 任务状态机、§6 Federation 共享序列图。
- 任务状态机补齐 `interrupted` 的进入/退出分支（崩溃/断电恢复态，非终态，不自动重放副作用）。
- `RPD.md` / `ARCHITECTURE.md` 版本升为 `v0.6.0-draft`。

### Fixed

- `ARCHITECTURE.md` 头部「上游依据」误写为 `RPD.md` v0.2.0-draft，改为当前版本。

---

## [0.5.0-draft] — 2026-10-22

### Added

- **`SPEC-TECH-STACK.md`**：逐端技术选型，回答「每一端用什么技术写的」。
  - CLI：Rust + `rpi-agent` / `rpi-ai` / `rpi-tools` / `rpi-harness` / `rpi-tui` / `rpi-telemetry`，
    加 Tokio / Axum / SQLite / serde+schemars / tracing / keyring / ed25519-dalek / clap / sha2。
  - 桌面：**Rust** + `nsh-platform-{macos,windows,linux}` crate，`AppView` 即 `NSView`/子窗口/GTK widget。
  - iOS：**Swift** + `NativeShell.xcframework`，`NshAppView`（`UIView`），iOS 15+。
  - Android：**Kotlin/Java** + `nsh.aar`，`NshView`（`FrameLayout`），API 28+ + Gradle。
  - Web：TS + HTML + NSH wasm（`createPlayer`/iframe），静态站。
  - 共享 UI：TSX + Tailwind v4（NSH 原生解析）+ NSH signals + `.nsh/types`。
  - 中转：Cloudflare Workers + HonoJS + Durable Objects + D1/R2/KV。
  - 原型：React 19 + Vite 8 + Tailwind v4（非交付）。
  - 新增 §8 工具链与版本锁定表（`nsh` 版本、`rust-toolchain.toml`、`Cargo.lock`、pnpm lockfile、`wrangler.toml`）。
- `RPD.md` §4.2 新增 `rpi-*` crate 映射表（crate → 承担什么 → 对应我们的组件）。
- `ARCHITECTURE.md` §1.1 内部目录新增 `loop/`（`rpi-*` 隔离层）与 `session/`（`rpi-harness` 接入）。
- `ARCHITECTURE.md` §3.1 组件职责表新增「实现来源」列（`rpi` 提供 vs 自研）。
- `ROADMAP.md` P0.1b：`rpi-harness` session 层接入（JSONL + 崩溃恢复）。

### Changed

- **ADR-0006 重写**：候选从 `rig-core` 改为 **`rpi`**。理由：`rig-core` 只覆盖模型/工具抽象，
  不提供会话持久化与崩溃恢复；`rpi-harness` 的 per-frame JSONL 恢复正好满足「重启不盲目重放未知副作用」。
  新增「session 树 ≠ 任务状态机」的明确区分与四条可验证判定标准。
- `RPD.md` §4.3：`rig-core` 退出候选；明确 `rpi` 提供 loop 不变量（工具结果按调用顺序、`MessageEnd` 恰好一次、无悬挂调用）。
- 术语：`agentd` 残留改为 `main.rs` 入口描述；`apps/cli` 内部结构按实际模块重画。
- `ARCHITECTURE.md` ARCH-Q2 从「`rig-core` 是否进生产依赖」改为「`rpi-*` 版本升级策略（九 crate 单一版本，只能整体升）」。

### Fixed

- 补齐此前缺失的「桌面/移动/CLI 分别用什么技术」章节（此前只有一句「NSH + Rust」）。
- 修正 `apps/cli` 内部结构里的 `daemon 启动` 表述（CLI 不是 daemon，`serve` 只是子命令之一）。

---

## [0.4.0-draft] — 2026-10-22

### Fixed

- **仓库重心校正**：`apps/cli` 不是「运维/调试 CLI」，而是 **Rust 实现的 Agent 运行时本体**，
  也是全仓**唯一拥有业务逻辑**的地方。其余目录：`desktop`/`mobile`/`web` 为 NSH 展示壳（零业务逻辑），
  `server` 仅为中转（控制面 + Relay，不做业务决策）。
- 术语校正：废弃假想的后台 daemon 名 `agentd`，统一改为 `pally` CLI（`apps/cli`）。
- 删除「关闭 UI 后任务继续生效」这类弱表述，改为可验收的硬指标。

### Changed

- `ARCHITECTURE.md` §0 全景图重画：三层标注权重，CLI 标 ★；硬边界从三条扩为四条（新增“业务逻辑边界”）。
- `ARCHITECTURE.md` §1 重写：目录本质表（本质/权重/说明）+ `apps/cli` 内部目录结构（runtime/policy/approval/model/tools/connectors/store/secret/api/federation）+ 分层铁律。
- `ARCHITECTURE.md` §3 改标题为「`pally` CLI（Rust Agent Runtime，`apps/cli`）」，明确它是仓库主体、无 UI 无网络也要能独立跑完任务。
- `RPD.md` §4 加验收基线：纯终端 / 无 UI / 无网络 / 无 Relay 可独立跑完任务。
- `RPD.md` §9 里程碑摘要新增「主战场目录」列。
- `RPD.md` §11 技术栈图改为三层结构（★CLI / 展示层 / 中转层）。
- `ROADMAP.md` §0 总览新增「主战场」列与**排序铁律**：先 CLI，后 UI，最后 server。
- `ROADMAP.md` P0 目标改为「纯终端无 UI 无网络跑通闭环」；交付物按 **A. CLI 本体 / B. 展示层 / C. 中转层** 分组（原 P0.8 拆为 A/B，新增 P0.12 最小控制面）。
- `ROADMAP.md` P0 退出标准拆为两层：CLI 层全过 + 「卸载 UI 后能力不降级」「断开 server 后本地闭环不降级」。
- `ADR-0002` 升级为 v0.2.0-draft，重心从「Rust 承担安全边界」扩为「`apps/cli` 是唯一业务层」。
- 修正错字：高风险（原文误为「风陨」）。

---

## [0.3.0-draft] — 2026-10-22

### Fixed

- **NSH 含义校正**：NSH 指 [nsh.dev](https://nsh.dev/) 的 **Native Shell**（TSX 模块 + Rust runtime，各平台原生控件绘制），
  不是「共享 UI 层」的泛称。此前误将二者等同，并在架构图里写了 Tauri。
- 删除全部 Tauri 引用；明确不采用 Tauri / Electron / React Native（ADR-0003 备选方案表）。
- 跨端范围从「六端」改正为「七端」（iOS / Android / macOS / Windows / Linux / **GPUI** / Web）。

### Changed

- `RPD.md` §3 重写：运行时分层（TSX → NSH Runtime → 原生 View → Host Adapter → `pally` CLI）、原生绘制、平台差异表达、七端系统下限。
- `RPD.md` §3.4 改为**直接映射 NSH 现有机制**（Ed25519 `.nshpkg`、`grantCapabilities`、QuickJS 沙箱 + `NshLimits`、吊销与回滚保护、`nsh check`/`nsh test`），不再写「需自研」。
- `RPD.md` §11 技术栈图重画；补「不允许第二个 JS 运行时」约束。
- `ARCHITECTURE.md` §2 重写为四块：运行时分层、宿主嵌入入口（`NshAppView`/`NshView`/`AppView`/`createPlayer`）、能力分工线、签名下发。
- `ARCHITECTURE.md` 新增关键分工表：通知/推送/后台/安全存储/生物识别 **NSH 不提供**，必须宿主实现（否则 R3 审批失去可信路径）。
- `ARCHITECTURE.md` §1：`apps/design/` 标注为 React 原型、**非 NSH**，交付前需重写为 NSH 元素；`shared/ui/` 禁止导入 `react`/`react-dom`。
- `ROADMAP.md` P0 新增 P0.10（宿主壳嵌入 + 能力授予接口）、P0.11（原生高风险界面）；P1 新增 P1.9（签名下发发布链）、P1.10（沙箱限额分级）。
- `ADR-0003` 升级为 v0.2.0-draft，补运行时分层、分工线、安全约束与备选方案。
- `docs/README.md` 写作约定新增：「NSH 固定指 Native Shell，首次出现必须给链接」。

### Added

- `adr/README.md` 待补 ADR-0011（NSH 上游版本升级策略与锁定方式）。
- 待补文档清单新增 `NSH-INTEGRATION.md`（嵌入入口 / 能力授予矩阵 / `.nshpkg` 发布流程与密钥分级）。

---

## [0.2.0-draft] — 2026-10-22

### Added

- `ROADMAP.md`：P0–P3 阶段结构，交付物编号（P0.1–P3.6）、版本映射、退出标准、P3 准入门槛。
- `ARCHITECTURE.md`：系统全景、仓库结构、组件职责表、禁止调用路径、契约层、云侧分层、安全边界清单、待决结构问题（ARCH-Q1–Q5）。
- `adr/`：ADR-0001 – ADR-0006 + ADR 索引与待补清单（ADR-0007–0010）。
- 各文档头部元数据表（文档编号 / 版本 / 状态 / 日期 / 上下游）与文末变更记录表。
- `docs/archive/`：保存 PRD 1.0 原始存档作为需求溯源。

### Changed

- `RPD.md`：章节重排为 §0–§12，补 `RPD-x.y` 章节编号与 `NFR-*` 验收编号体系。
- `RPD.md` §5：补风险等级表（R0–R3）与电影票共享流程的状态化描述。
- `RPD.md` §7：主动流水线明确「外部事件不得直接触发高风险工具」。
- `RPD.md` §11：从里程碑细节改为摘要，权威来源移交 `ROADMAP.md`。

### Fixed

- 术语混用：BYOM 不再泛指 BYOK/BYOS（ADR-0001）。
- 风险等级判定归属：明确由 Policy Engine 判定，不由模型判定。
- NFR 从散落描述收敛为可验收编号（PERF/REL/SEC/PRIV/COST/UX/PORT）。

### Docs

- 文档间交叉引用建立：RPD → ROADMAP / ARCHITECTURE / ADR；ADR → RPD；ROADMAP → ARCHITECTURE。

---

## [0.1.0-draft] — 2026-10-22

### Added

- 将 `docs/archive/PRD-1.0-2026-10-21.md`（用户对话要点存档）重排为 `docs/RPD.md`。
- 补 NFR 编号表与「上线前必须回答的问题」表。

---

## 未发布（计划）

| 版本 | 计划内容 | 关联 |
| --- | --- | --- |
| 0.3.0-draft | 补 PERMISSIONS / DATA-MODEL 独立文档；冻结 Typed Client API v1 契约描述 | P0.9 |
| 0.4.0-draft | 补 Relay 协议版本与连接恢复文档 | P1.3 |
| 0.5.0-draft | 补成本模型与配额口径文档（实测后） | P1.7、NFR-COST-1 |
| 0.6.0-draft | 图示改为 Mermaid（已完成）；继续补 PERMISSIONS / DATA-MODEL | P0.3、P0.1 |
| 0.7.0-draft | ~~UI 剩余界面移植（Home / Settings / Onboarding / NewBotDialog / Computer* / GenUI）~~ 已完成；剩余契约类型生成脚本 | P0.9、P0.8 |
