# TESTING — 测试策略、分层与验收门禁

| 字段 | 值 |
| --- | --- |
| 文档编号 | PALLY-TESTING |
| 版本 | v0.1.4-draft |
| 状态 | 草案 |
| 首次成文 | 2026-10-24 |
| 最近更新 | 2026-11-02 |
| 上游依据 | `ROADMAP.md` v0.23.0-draft §1.2 / §2.2 / §3.2；`PRD.md` v0.10.0-draft §8；`ARCHITECTURE.md` v0.12.0-draft §3.4、§7；`TECH_STACK.md` v0.3.0-draft §7；`shared/ui/COMPAT.md`；`apps/cli/README.md`、`apps/desktop/README.md`、`apps/mobile/README.md`、`apps/server/README.md` |
| 下游文档 | `MATRIX.md`（P1.6，七端验收矩阵，已交付）；`ACCEPTANCE-RUNBOOK.md`（人工验收手册）；拟议门禁清单（见 §4.3） |

> **状态声明（全文适用）**：本文记录的是**测试策略与门禁设计**；自动化用例的**当前实际范围**见 §2.1 事实核对（单测 + 集成 + 契约 + 跨端 UI 逻辑/宿主 + 签名演练）。凡标注「待建」的用例与工具链都是**拟议**，不是已有能力；凡未实测的数值一律**不得**写成承诺（`PRD.md` §8 末尾、`docs/README.md` §4）。

---

## 1. 本文职责与不负责

### 1.1 本文负责

- 定义**测试分层**与每层的职责边界、投放位置与运行方式（§2）。
- 固化**离线可测**的机制与确定性要求（`faux` provider、固定 fixture）（§3）。
- 列出**必须覆盖的关键用例**（状态机、审批完整性、幂等、崩溃恢复、权限隔离、原生专用接口、loopback 监听）（§5）。
- 给出**静态检查与门禁**清单，以及（因仓库当前无 CI 而）**拟议的 CI 顺序**（§4）。
- 给出**跨端验收矩阵**的填写口径与当前事实（§6）。
- 列出**人工验收项**（视觉、窗口实跑、真机 Keychain / Face ID、跨网可达性）（§7）。
- 规定**测试数据与密钥**的使用与脱敏校验（§8）。

### 1.2 本文不负责

- **不重复规范**：产品需求以 `PRD.md` 为唯一权威；阶段与退出标准以 `ROADMAP.md` 为准；系统结构与安全边界以 `ARCHITECTURE.md` 为准；逐端选型与工具链锁定以 `TECH_STACK.md` 为准。本文只做**测试视角的收敛**，不另立定义。
- **不复制图与表**：任务状态机规范定义在 `PRD.md` §4.4；安全边界清单在 `ARCHITECTURE.md` §7；本文需要时只给链接。
- **不承诺数值**：性能 P50/P95（NFR-PERF-1）、成本（NFR-COST-1）等待实测项，本文只写**测法**与**口径**，不给结论值。
- **不代替 `MATRIX.md`**：七端矩阵的**唯一权威**是 P1.6 的 `MATRIX.md`（已交付），本文 §6 只给**当前事实**与填写口径。

---

## 2. 测试分层

### 2.1 事实核对（以仓库为准，不假设）

| 事实 | 结论 | 依据 |
| --- | --- | --- |
| `apps/cli` 的 `#[cfg(test)]` 用例 | **84 项**（实测 `cargo test --lib`） | `policy`（12）、`runtime::task`（6）、`approval`（5）、`store`（4+2+2+1）、`tools::idempotency`（2）、`reconnect`（4）、`proactive`（5）、`secret`（7）、`logging`（1，写出路径脱敏）、`session`（1，撕裂尾帧恢复）、`store::permission`（1）、`e2e`（2）、`federation`（9：身份轮换/信封时效/篡改/白名单与大小/TTL 夹取/重放与撤销/未知对端/默认不分享与规则 scope/一次性许可单次可用/**端到端加密往返与篡改拒绝**/回执签发者与签名校验/**默认不分享/只传白名单/许可不可重放/不传执行权限/Persona 不参与判定**）、`config`（1）、`runtime::approval_resume`（1） |
| `apps/cli/tests/` 集成 + 契约用例 | **8 项** | `e2e_task.rs`（4）、`contract_api.rs`（4） |
| `apps/desktop` 的 `#[cfg(test)]` 用例 | **8 项**（实测 `cargo test`） | `limits.rs`（分档护栏）、`packages.rs`（离线吊销策略、缺失资源回退）、`grant_tests`（模块 grant 无 loopback/高危能力）、`bridge_tests`（快照映射八段键齐 + 值来自对应端点 + `task/list` 用 `brief=1`；连接器失败退化为 null 而整份快照仍产出）、`url_tests`（Relay URL 必须带 `/c/<agent>` 前缀；**端到端**：本机不可达 → 回退请求真的走到数据面路径且带 `x-pally-device`/`x-pally-token`/`x-pally-native`） |
| NFR 专项用例 | **SEC-2 / REL-2 已落地** | 审批完整性 5 项（哈希/过期/重放/复用/TTL）+ 任务一致性 6 项（状态机）+ store 4 项（序号/非法转移/seq/缺失任务） |
| `apps/cli/tests/` 集成测试目录 | **存在**（2 个文件、8 项用例） | `tests/e2e_task.rs`（4：离线任务到成功 / R2 闸门→批准→执行 / 越界拒绝不执行 / 幂等重试返回缓存）、`tests/contract_api.rs`（4：信封形状 / 错误信封与错误码 / TaskView 字段与状态枚举 / 契约骨架端点清单） |
| Swift / Kotlin / TS 测试 | **不存在** | 全仓无 `*Test*` / `*spec*` 源文件 |
| `apps/web` | **不存在**（未建） | `apps/` 下只有 `cli` / `desktop` / `gallery` / `mobile` / `server` |
| CI 配置 | **不存在** | 无 `.github/workflows` / `.gitlab-ci.yml` 等 |

> 结论：自动化测试覆盖了**业务核心**（策略分级、审批完整性、任务状态机与事件序号、幂等键、路径边界、主动服务流水线、E2E 帧加密、退避重连、沙箱限额分档、签名包离线吊销），
> 但**跨端 UI 的宿主层只有 iOS 自动化**（`apps/mobile/PallyUITests`，5 项 XCUITest；逻辑层 `nsh test` 2 项），macOS 窗口与美感判断仍需人工；CI（`.github/workflows/ci.yml`，4 个 job 含 `ios-ui`）已建，待 GitHub 账号推送才真正运行。集成层与契约层已落地（`apps/cli/tests/`，8 项用例）。离线能力（`faux` provider + `PALLY_FAUX_TOOL`）
> 已可支撑将来在 CI 里跑端到端用例（见 `apps/cli/README.md`）。

### 2.2 分层总表

| 层 | 职责 | 投放位置 | 运行方式 | 当前状态 |
| --- | --- | --- | --- | --- |
| 单元 | 纯逻辑：policy 分级/哈希、approval 绑定、store 迁移与幂等、runtime 状态机 | `apps/cli/src/**/mod.rs` 的 `#[cfg(test)]`（就近） | `cargo test -p pally` | **部分已实现**（policy / secret） |
| 集成 | CLI 端到端：一条任务从创建到终态，含审批闸门与恢复 | `apps/cli/tests/e2e_task.rs` | `cargo test -p pally --test e2e_task` | **已实现**（4 项） |
| 契约（形状/错误码） | Typed Client API v1 的请求/响应形状与错误码 | `apps/cli/tests/contract_api.rs` | `cargo test -p pally --test contract_api` | **已实现**（4 项：信封字段固定、错误信封与错误码、TaskView 字段/状态枚举、契约骨架端点清单） |
| 契约（快照） | `pally contract` 骨架的**逐字**比对，防止 v1 静默漂移 | `apps/cli/tests/contract_snapshot.rs` + `tests/fixtures/contract-v1.ts` | 同上（`cargo test --workspace` 自动带上） | **已实现**：骨架 == 快照；有意新增时 `PALLY_UPDATE_CONTRACT=1` 重生成，评审 diff 只允许增加行。实测：改一个字符即报「第 4 行」不一致 |
| 跨端 UI（逻辑） | `shared/ui` 的界面逻辑与可达性（与宿主无关） | `shared/ui/tests/ui.test.tsx`（`nsh test`，headless 引擎） | `nsh test tests/ui.test.tsx`（CI `tsx` job） | **已实现**：2 项——引导页渲染 + 跳过进入主界面；首页三行要点布局契约（待办/邮件/日程；含「示例数据不得回流」反向断言，2026-11-02 随 C-70 更新） |
| 跨端 UI（宿主） | `shared/ui` 在真实宿主壳上的行为一致 | `apps/mobile/PallyUITests/`（XCUITest）+ `nsh check`（静态） | `xcodebuild test`（CI `ios-ui` job） | **已实现（iOS）**：11 项——启动后渲染出可读文本、四个原生入口可达且可关闭、审批面板渲染出标题与内容、密钥面板渲染出标题与 Keychain 说明、首屏截图存档、**实时审批**（`LiveApprovalTests`：条目或空态均可，出现错误文本才失败）、**实时闭环**（`LiveChatTests`：聊天发送 → 桥建任务）、**任务页可达**（入口 → 页面 → 返回）、**任务详情**（抽屉打开且审计事件来自 CLI）。前两项需运行中的 `pally serve`，缺失时 `XCTSkip`；**仍是补充而非替代**——配色/间距/玻璃质感需人眼 |
| 人工验收 | 视觉、窗口实跑、真机安全能力、跨网可达性 | 见 §7 | 人工 | **当前唯一实际手段** |

### 2.3 各层要点

**单元（`apps/cli/src`）**

- 就近放在被测模块的 `#[cfg(test)] mod tests` 中，`use super::*`，只测该模块的纯函数与确定性逻辑。
- **已落地**：
  - `policy/mod.rs`：`read_is_r0_and_auto`、`secrets_escalate_to_r3`、`share_is_r2_and_needs_confirm_without_rule`、`rule_grant_auto_allows_narrow_scope`、`params_hash_is_order_insensitive`、`expired_grant_does_not_allow`。
  - `secret/mod.rs`：`redacts_api_keys`、`keeps_normal_text`。
- **已补齐（2026-11-02 核对）**：上述曾列「待建」的 `runtime` 状态机转移矩阵、`approval` 绑定失效（哈希/过期/重放）、`store` 幂等键与事件序号、`api` 的 `native_only` 判定均已有用例，逐项见 §5 各表的「已实现」列（用例名可直接 grep）。

**集成（CLI 端到端，拟建 `apps/cli/tests/`）**

- 用 `--offline`（`faux` provider）在**不联网**条件下跑通完整任务（§3）。
- 每条用例用**独立 `--data-dir`**（`tempfile` 已在 `[dev-dependencies]`）隔离 SQLite 与 session JSONL，避免互相污染。
- **实时 UI 用例要自带前置**：`LiveChatTests` 先新建一个助理再在其会话发消息，不依赖
  「时间线里第一条会话」这类前序用例留下的状态（早先版本全量跑会偶发失败）。
- **无头环境**（CI / 容器）跑任何会碰密钥的命令时设 `PALLY_SECRET_BACKEND=memory`：否则 Keychain 读取可能阻塞等待系统授权（实测 `pally secret check` 挂住）。
- 断言以 **CLI 可观察输出 + SQLite 表**为准（`tasks` / `task_events` / `approvals` / `idempotency` / `pending_exec`），不依赖内部函数调用。

**契约（API v1，拟建）**

- 契约版本常量：`apps/cli/src/api/mod.rs` 的 `CONTRACT_VERSION = 1`；形状真源是 `pally contract` 打印的 TS 声明（`contract_skeleton`，`shared/ui/COMPAT.md` §4 铁律 4）。
- 用例应覆盖：正常响应 `data + schema_version`、错误响应 `error.code/message/retryable`、`approval.*` / `secret.*` / `device.*` / `model.import.apply` 缺 `x-pally-native` 头返回 `native_only`、版本不匹配经 `assert_compatible` 拒绝。
- **加法追加不升版本**，不兼容变更才升主版本（`ARCHITECTURE.md` §4.2）：契约快照发生**不兼容**变更时必须显式失败。

**跨端 UI**

- `shared/ui` 只做**展示与意图收集**，不含业务判定（`shared/ui/COMPAT.md` §4 铁律 1）。因此跨端测试的重点是**渲染与平台分流**，而非业务正确性。
- **静态**：`nsh check`（类型与类名校验，0.2.0 起会跑 TS 7，见 `COMPAT.md` §4）。
- **人工**：视觉过关 + 差异逐条确认（`COMPAT.md` §2 的 C-1…C-33）。按约定**不做自动视觉验证**（`COMPAT.md` §3）。

---

## 3. 离线可测与确定性

### 3.1 离线机制

- CLI 全局参数 `--offline`：使用 `faux` provider，**不调用任何模型 API**（`apps/cli/src/main.rs` 的 `Cli::offline`；`apps/cli/src/loop/mod.rs` 的 `offline_provider`）。
- 环境变量 `PALLY_OFFLINE=1` 等价（`apps/cli/src/model/mod.rs` 的 `resolve` 提示文案）。
- `faux` 是 `rpi-ai` 内建 provider（`FauxProvider` + `FauxScript`），无需 Key。
- `pally run --offline` 与（将来的）CI 共用同一条离线路径。

> 设计要点：**缺 Key 时显式失败，不静默降级到 faux**（`model/mod.rs` 注释「避免假装在调模型」）。因此离线必须由 `--offline` / `PALLY_OFFLINE=1` **显式触发**，而不是 Key 缺失的副作用——测试应分别断言这两种路径。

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

---

## 4. 静态检查与门禁

### 4.1 工具链锁定

- `rust-toolchain.toml`：`channel = "stable"`，`components = ["rustfmt", "clippy"]`。
- `nsh` CLI 锁 `0.3.0`（`TECH_STACK.md` §7；`apps/desktop/build.rs` 有版本闸门，非 `0.3.0` 直接构建失败）。
- Node / 包管理：pnpm + lockfile（`apps/server`）；`Cargo.lock` 提交入库。

### 4.2 静态检查清单

| 命令 | 作用 | 适用范围 | 当前状态 |
| --- | --- | --- | --- |
| `cargo fmt --check` | Rust 格式 | `apps/cli`、`apps/desktop` | 可运行（rustfmt 已随 toolchain 锁定） |
| `cargo clippy` | Rust lint | `apps/cli`、`apps/desktop` | 可运行（clippy 已随 toolchain 锁定） |
| `cargo check` | Rust 类型检查 | 同上 | 可运行 |
| `nsh check` | TSX 类型与类名校验（含 TS 7） | `shared/ui`（单入口 App.tsx；原弹窗入口已随 C-12 删除） | 可运行（需 `nsh 0.3.0`） |
| `tsc --noEmit` | TS 类型检查 | `apps/server`（`pnpm check`） | 可运行 |
| `cargo test -p pally` | Rust 单元测试 | `apps/cli` | **已可运行**（8 个用例） |

> `TECH_STACK.md` §7 明确：`nsh check` / `cargo clippy` / `cargo check` / `tsc --noEmit` 是**编译期/静态检查，不进运行时**。

### 4.3 拟议 CI 顺序（**当前无 CI，以下为拟议门禁**）

> 仓库当前**不存在任何 CI 配置**（见 §2.1）。以下为**拟议**的流水线顺序，落地需另行新增 CI 配置（如 `.github/workflows/`），并**不在本文范围内**。

拟议阶段顺序（先静态、后单元、再集成，失败即止）：

1. `cargo fmt --check`（最快，先挡格式）
2. `cargo clippy -- -D warnings`（lint 视为门禁）
3. `cargo check`
4. `cargo test -p pally`（单元）
5. `cargo test -p pally --test <集成用例>`（集成，`--offline`）
6. `nsh check`（`shared/ui` 单入口）
7. `pnpm -C apps/server check`（`tsc --noEmit`）

拟议平台说明：

- 桌面壳（`apps/desktop`）与 iOS 壳（`apps/mobile`）**各自在本机构建**（`TECH_STACK.md` §2），无交叉编译路径；`cargo check` 在非 macOS 上对 `nsh-platform-macos` 为空实现，**不能**替代实机构建。
- 涉及 Keychain / Face ID / 系统玻璃的用例**不进 CI**，一律留人工（§7）。

---

## 5. 必须覆盖的关键用例

> 以下为**专项验收清单**。每项标注对应的 NFR 或退出标准与**当前状态**（已实现 / 部分 / 待建）；「已实现」均可在 §2.1 找到对应用例。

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

审批绑定 `action + resource + normalized_parameters_hash + expiry`（`ROADMAP.md` §1.2；`apps/cli/README.md` 结构表）。

| # | 用例 | 断言要点 | 状态 |
| --- | --- | --- | --- |
| AP-1 | 参数哈希变化即失效 | 审批通过前若参数变化，哈希不匹配 → 该审批**不再有效** | **已实现**（`approval::tests::parameter_change_invalidates_approval`：哈希不同即拒「参数已变化」，且不消耗该审批） |
| AP-2 | 过期即失效 | 超出 `expiry` 的审批不可用于放行 | **已实现**（`approval::tests::expiry_blocks_approval_and_marks_expired`：过期后不得批准并标记 `Expired`；policy 侧另有 `expired_grant_does_not_allow`） |
| AP-3 | 防重放 | 同一审批**不可重复使用**以执行第二次副作用 | **已实现**（`approval::tests::decided_approval_cannot_be_replayed_into_a_different_result`：重放不改写首结果与 `decided_at`；`same_binding_reuses_pending_request`：同绑定复用未决、参数不同另开） |
| AP-4 | R3 二次认证 | R3 缺二次认证时拒绝（IPC 返回 `second_factor_required`） | **已实现（逻辑+契约）**：`contract_api::r3_approval_requires_second_factor_over_ipc`（R3 审批缺 `second_factor` → 400 `second_factor_required`、`retryable=false`）+ 风险层断言 `risk_ttl_ordering_and_r3_second_factor`；宿主原生界面的二次认证交互仍需人工点验 |

### 5.3 幂等（`ARCHITECTURE.md` §3.4）

| # | 用例 | 断言要点 | 状态 |
| --- | --- | --- | --- |
| ID-1 | 重试不产生重复副作用 | 相同幂等键重试返回**上次结果**（`store::idempotent_lookup`），不重复执行 | **已实现**（`tools::idempotency_tests::same_step_key_returns_cached_without_executing`：命中缓存返回上次结果且工具调用计数为 0；`different_params_execute_fresh` 断言参数不同不被过度去重） |
| ID-2 | 幂等键稳定 | 键来源为 `task_id` + `step_seq`（`ARCHITECTURE.md` §3.4）；重试时键不变 | **已实现**（`store::gap_tests::step_seq_increments`；步号每次调用递增，同参数跨步骤不再过度去重） |
| ID-3 | 未知结果不当作失败 | 结果「未知」需查询或人工确认，而非直接重试（`ARCHITECTURE.md` §3.4） | **行为已实现**（2026-11-02，PERMISSIONS G-3）：runner 返回 `Err` 视为结果未知——不记幂等结果、审计落 `tool_finished ok=false` + Note；工具 `retryable=false` 时落 `unknown:` 标记，下一次同参调用在 `Executor::execute` 升级为人工确认（审批闸门 ≥ R2）；已知结果清标记。**纯终端实测**：`pally tool mail_read '{}'` → 批准 → runner `Err` → 审计 `tool_started/tool_finished error/note 结果未知…需人工确认` + `idempotency` 表出现 `unknown:` 行。自动化用例未建 |

### 5.4 崩溃恢复（NFR-REL-1）

| # | 用例 | 断言要点 | 状态 |
| --- | --- | --- | --- |
| CR-1 | 从最后提交帧恢复 | 冷启动后未完成的任务可恢复，**不重放整轮**（`rpi-harness` session 树 + JSONL；`ROADMAP.md` P0.1b） | **已实现**（`session::tests::torn_tail_is_repaired_and_committed_entries_survive`：撕裂尾帧被修复、已提交条目保留、恢复后仍可追加） |
| CR-2 | 断线按序号续传 | 按 `seq` 续传，**不丢不重**（NFR-REL-1） | **已实现**（`store::consistency_tests::event_seq_is_monotonic_and_resumable`、`sync_cursors` 冒烟、Relay 在途重放实测） |
| CR-3 | `pending_exec` 跨进程续执行 | 审批通过后待执行的请求被持久化，重启后仍能真正执行（`store` 的 `pending_exec` 表） | **已实现**（IPC 批准→执行实测；执行前先摘除，至多一次；G-8 关闭） |

### 5.5 权限隔离（NFR-SEC-1）

| # | 用例 | 断言要点 | 状态 |
| --- | --- | --- | --- |
| PI-1 | 跨用户无越权 | 一个用户的授权/票据不得被另一用户用于放行或访问 | 部分（票据与 owner token 分离、票据按设备校验哈希；多用户体系未建） |
| PI-2 | 跨 Agent 无越权 | 某一任务的授权不得被另一任务复用；Persona 不参与安全判定（`MULTI_AGENT.md` §5） | **任务绑定已实现**（`runtime::cross_task_tests::approval_is_bound_to_its_task_only`：待执行请求的 task_id 取自库行、审批只影响绑定任务）；Persona 不在判定输入（`Engine::evaluate` 只吃 action+now+grants） |
| PI-3 | 撤销即时生效 | `device revoke` 后该设备旧票据**立刻失效**（`apps/cli/README.md` P0.12） | **已实现**（`store::device_tests::revoked_device_ticket_is_rejected_immediately` + 换票 401 冒烟） |

### 5.6 原生专用接口（P0.11 / P0.13）

边界见 `ARCHITECTURE.md` §4.2 与 `shared/ui/COMPAT.md` §4 铁律 3，三重不可达：① 宿主 `grantCapabilities` 无 loopback 网络；② CLI 要求 `x-pally-native: 1`；③ 契约标注原生专用。

| # | 用例 | 断言要点 | 状态 |
| --- | --- | --- | --- |
| NA-1 | 缺头返回 `native_only` | `approval.decide` / `secret.set` / `secret.clear` / `device.*` / `model.import.apply` 缺 `x-pally-native` → `error.code = "native_only"`、`retryable = false` | **已实现**（IPC 冒烟实测：`suggest/decide` 等缺头返回 `native_only`） |
| NA-2 | TSX 模块不可达 | `shared/ui` 无 loopback 网络能力、不得携带该头；`approval.*` / `grant.*` / `device.*` **永不授予**模块 | **已实现**（`apps/desktop` 的 `grant_tests` 断言共用 grant 无 loopback/高危能力；两端同一份 `shared/host-capabilities.json`） |
| NA-3 | 秘密永不回明文 | `secret.status` 只回「已配置 + 长度 + 后端」，永不回明文（`apps/cli/README.md` P0.11） | **已实现**（`secret::status_tests`：状态视图无 value/key/secret 字段；另补 `redact` 矩阵用例——Bearer/Basic/`NAME=value`/`x-api-key:` 全脱敏） |

### 5.7 本地 API 暴露面（P0 退出标准）

| # | 用例 | 断言要点 | 状态 |
| --- | --- | --- | --- |
| LO-1 | 只监听 loopback / UDS | `Config::validate()` 禁止 `0.0.0.0` / `[::]`（`apps/cli/src/config.rs`，PRD §6.3） | **已实现**（`config::tests::public_binds_are_rejected`） |
| LO-2 | 安全扫描确认 | 卸载所有 UI 后扫描确认无公网端口（`ROADMAP.md` §1.2） | 待建（人工） |
| LO-3 | 数据目录与文件权限 | `~/.pally/ipc.json` / `ipc.key` / `pally.db` 均 `0600`，数据目录 `0700`（会话 JSONL 在目录内；`NFR-PRIV-1`） | **已实现**（实测 `stat`：0600/0600/0600 + 目录 0700；`store::permission_tests` 与 `session::tests` 锁定权限；修复了 pally.db 原先 0644 的问题） |

---

## 6. 跨端验收矩阵（NFR-UX-1）

> **唯一权威**是 P1.6 的 `MATRIX.md`（已交付）。本表只给**当前事实**与填写口径，不替代它。七端＝iOS / Android / macOS / Windows / Linux / GPUI / Web（`ROADMAP.md` P1.6；`PRD.md` §3.5）。

### 6.1 当前事实（以仓库为准）

| 端 | 目录 | 宿主语言 / 框架 | 当前状态 | 依据 |
| --- | --- | --- | --- | --- |
| macOS | `apps/desktop` | Rust（`nsh-platform-macos`） | **已有壳**（P0.10/P0.11 已人工验收通过 2026-11-02；P0.15/P0.16 已被覆盖，见 `COMPAT.md` C-12/C-33） | `apps/desktop/README.md` |
| iOS | `apps/mobile`（iOS） | Swift（`NativeShell.xcframework`） | **已有壳**（P0.10/P0.11 已人工验收通过 2026-11-02，模拟器实跑记录见 `MATRIX.md` 附录） | `apps/mobile/README.md` |
| Android | — | Kotlin/Java（`nsh.aar`） | **后置**（`TECH_STACK.md` §3.2） | `apps/mobile/README.md` |
| Windows | — | Rust（`nsh-platform-windows`） | **未建**，须在 Windows 本机构建 | `TECH_STACK.md` §2 |
| Linux | — | Rust + GTK4（`nsh-platform-linux`） | **未建**，须在 Linux 本机构建 | `TECH_STACK.md` §2 |
| GPUI | — | Rust（`nsh-platform-gpui`） | **可选，未建** | `TECH_STACK.md` §2 |
| Web | `apps/web` | TS + HTML（NSH web runtime） | **空目录**（占位） | 目录实况 |

> 一句话：**当前只有 macOS + iOS 两个壳**；`apps/web` 是**空目录**；Android/Windows/Linux/GPUI 未建。

### 6.2 填写口径（每端每个交互）

每格取值限定为：**通过 / 已知差异 / 不支持**（`ROADMAP.md` §2.2），并指向 `shared/ui/COMPAT.md` 中的差异编号（C-1…C-33）或本文 §7 的人工项。

| 交互维度 | 检查点 | 差异记录位置 |
| --- | --- | --- |
| 布局与响应式 | 断点、`windowSize()`、桌面/移动形态差异 | `COMPAT.md` C-9 / C-14 / C-24 |
| 平台控件分流 | 顶栏按钮、开关、发送键（苹果平台原生 / 其它平台自绘） | `COMPAT.md` C-29 / C-32 / C-33 |
| 弹窗形态 | 桌面原生 `NSWindow` vs 移动端底部弹层 | `COMPAT.md` C-12 / P0.15 |
| 动画 | 入场/波形/打字动画（内置近似） | `COMPAT.md` C-1 / C-3 / C-7 / C-13 |
| 文案 | 全量中文；产品名与协议值保持原文 | `COMPAT.md` C-31 |
| 附加能力差异 | Web 无系统通知/后台/安全存储/生物识别；R3 不得以 Web 为唯一确认路径 | `TECH_STACK.md` §4 |

> **响应式铁律**（NSH 语义，非 React）：组件体只运行一次，props **不得解构**，动态值走 accessor，条件用 `<If when={…}>`、列表用 `<Each of={…}>`（`COMPAT.md` C-28）。跨端行为不一致时**先查此条**。

---

## 7. 人工验收项

以下项**无自动化**（或自动化不可靠），一律留人工，并在验收时逐条勾选。

| # | 项 | 内容 | 依据 / 备注 |
| --- | --- | --- | --- |
| M-1 | 视觉 | 全部界面的视觉过关；C-1…C-33 差异逐条确认接受 | **已过关（2026-10-22）**；按约定不做自动视觉验证（`COMPAT.md` §2） |
| M-2 | 窗口实跑 | macOS 主窗 + 原生弹窗（设置/新建 bot）实跑；红绿灯位置与双击缩放不抖动 | `COMPAT.md` C-24；`apps/desktop/README.md`；**已通过（2026-11-02，`ACCEPTANCE-RUNBOOK.md` §1；设置/新建 bot 现为画廊 Modal，C-12）** |
| M-3 | 模拟器实跑 | iOS 模拟器上跑通与 CLI 相同的闭环 | `ROADMAP.md` P0.9；**已通过（2026-11-02，见 `MATRIX.md` 附录）** |
| M-4 | 真机 Keychain | `pally secret set` / 启动时首次 Keychain 授权弹窗；密钥只显示「已配置 + 长度 + 后端」 | `apps/mobile/README.md`；P0.13；**已通过（2026-11-02，随 P0.13 验收）** |
| M-5 | 真机 Face ID | R3 二次认证走 LocalAuthentication（Face ID / Touch ID / 锁屏密码） | `apps/mobile/README.md` P0.11；**已通过（2026-11-02，随 P0.11 验收）** |
| M-6 | 原生审批面板 | desktop 菜单「审批…」（⇧⌘A）+ iOS 原生 `ApprovalsViewController` 逐条强确认 | `apps/desktop/README.md`、`apps/mobile/README.md`；**已通过（2026-11-02，`ACCEPTANCE-RUNBOOK.md` §2）** |
| M-7 | 跨网可达性 | **P0 受 loopback 限制**：真机跨设备/跨网不可达，跨设备中继是 **P1 Relay**（P1.2）；Relay 不可用时 CLI 本地闭环不降级 | `apps/mobile/README.md`「已知取舍」；`ROADMAP.md` P1.2 |
| M-8 | 能力授予一致性 | desktop `GRANTED` 与 mobile `grantCapabilities` 两份最小集保持一致（仅放行 `images.unsplash.com`；loopback 永不授） | `apps/desktop/README.md`、`apps/mobile/README.md` |
| M-9 | 系统玻璃（macOS 26+） | 顶栏按钮为系统液态玻璃、发送键为强调色 prominent 玻璃 | `COMPAT.md` C-29 / C-33（P0.14 / P0.16 **已被 Kit 覆盖**，原生玻璃已删除）；**已通过（2026-11-02，按现行 Kit 顶栏 / 发送键视觉判定）** |

---

## 8. 测试数据与密钥

| 规则 | 说明 | 依据 |
| --- | --- | --- |
| **不得使用真实 Key** | 测试一律走 `--offline`（`faux`）；需要「有 Key 路径」时使用**合成/一次性**凭据，绝不使用真实生产 Key | `PRD.md` §8；离线机制 §3.1 |
| 密钥不入库 | `.gitignore` 已排除 `.env*`、`*.pem`、`*.key`、`*.p12`、`*.mobileprovision`、`*.jks`、`*.keystore` | 仓库根 `.gitignore` |
| 日志脱敏校验 | `redact()` 必须抹除形如 API Key 的串（已有用例 `redacts_api_keys`）；**日志与审计表不落密钥、不落正文** | `apps/cli/src/secret/mod.rs`；`ARCHITECTURE.md` §7「日志」行；NFR-PRIV-1 |
| 正文默认不落 | `Config::log_body` 默认 `false`；审计表不含正文 | `apps/cli/src/config.rs`；`store/mod.rs` 头注 |
| 记录不含密钥 | `pally model scan` 结果**不含密钥**；apply 时密钥直写 Keychain | `apps/cli/README.md` P0.13 |
| 测试数据不含真实个人数据 | fixture 用中性假数据；不得使用真实姓名/邮箱/路径 | NFR-PRIV-1 数据最小化 |
| 清理 | 用例结束删除临时 `--data-dir` 与 `ipc.json` | §3.2 隔离存储 |

> 待建（拟议）：一条**端到端脱敏校验**用例——跑一条任务后，扫描 stdout/stderr 与日志文件，断言不含任何 Key 片段与正文原文。

---

## 变更记录

| 版本 | 日期 | 变更 | 作者 |
| --- | --- | --- | --- |
| v0.1.0-draft | 2026-10-24 | 初稿 | — |
| v0.1.1-draft | 2026-10-26 | NSH 锁版本 0.2.0 → 0.3.0（版本闸门随之）；静态检查内容不变 | — |
| v0.1.2-draft | 2026-11-02 | ID-3 由「待建」改为「行为已实现（纯终端实测）」（结果未知语义，PERMISSIONS G-3）；§2.1 过期的「待建（拟议）」单测清单更正为已补齐并指向 §5 | — |
| v0.1.3-draft | 2026-11-02 | 人工验收回填（`ROADMAP.md` v1.40）：§7 M-2 / M-3 / M-4 / M-5 / M-6 / M-9 标「已通过（2026-11-02）」，M-9 注明 P0.14 / P0.16 已被 Kit 覆盖、按现行视觉判定；§6.1 两壳状态由「留人工」改为已通过（P0.15 / P0.16 标已被覆盖） | — |
| v0.1.4-draft | 2026-11-02 | 过期引用更正：`ACCEPTANCE-MATRIX.md`（待补）→ `MATRIX.md`（已交付）三处；下游文档补 `ACCEPTANCE-RUNBOOK.md` | — |

## 附：设备端签名演练（P1.9）

`apps/mobile/scripts/drill-signing.sh` 在 iOS 模拟器上跑完整闭环并对每一步**断言**
（签名下发 → 验签加载 → 吊销拒绝），失败即非零退出；CI 的 `ios-ui` job 会执行它。
这是「验收级」检查，不是单测：它覆盖 `TrustedPackages` → `NshTrust` → 运行时的真实路径。
步骤与实测输出见 `DEPLOYMENT.md` §9.1。

## 附：macOS 壳的运行时验收（无 GUI 会话）

```bash
apps/desktop/scripts/observe-bridge.sh [秒数]
apps/desktop/scripts/observe-bridge.sh --assert [秒数]   # 门禁模式（CI 用）
```

起日志代理 + 本地 CLI + `pally-desktop`，把壳的每个 IPC 请求打印出来。判据：
首轮出现 `sync/events?limit=1` 与八段列表；**静止时只剩** 2s 一拍的 sync 探测
（P1.3 的设计）。`--assert` 额外要求「首轮八段齐全」且「最后一次全量请求之后
至少 3 次探测」，不满足即非零退出（CI job `desktop-bridge` 跑的就是它）。
这能在没有可见窗口的环境里证明「壳真的在驱动桥」——
只看窗口会把「无 GUI 会话」误判成「没跑」。
