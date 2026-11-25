# Pally — 以自带 Agent Runtime 为核心的个人 Agent

个人 Agent —— 以**你自己（或专属托管）的 Agent Runtime** 为核心，跨端访问、主动服务，并在授权下与其他 Agent 协作。

需求以 [`docs/PRD.md`](docs/PRD.md) 为唯一权威，进度与交付阶段见 [`docs/ROADMAP.md`](docs/ROADMAP.md)；
未实测的性能 / 成本 / 并发一律不作承诺。

---

## 是什么

一句话：**`apps/cli` 是唯一的后端与业务层；其他目录都是「展示」（UI 壳 / 组件库）或「中转」（relay）。**

四条硬边界（详见 [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) §0）：

1. **业务逻辑边界**：只存在于 `apps/cli`。UI 与 server 里出现业务判定即为越界。
2. **UI 与 Runtime 边界**：UI 关闭不影响任务与策略；TSX 模块只在 NSH runtime 里跑。
3. **本地与云边界**：模型 Key 与正文默认不出本机；上云的只有必要元数据与加密帧。
4. **可信与不可信边界**：对方 Bot 内容、下发模块一律按不可信输入处理。

其它关键口径：

- **BYOM**（Bring Your Own Machine，自带机器）与 **BYOK**（自带模型 API Key）分别定义、可组合；**不设 BYOS**（自托管部署并入 BYOM，ADR-0001）。
- UI 用 **NSH（[Native Shell](https://nsh.dev/)）**：TSX 模块跑在 Rust runtime 上，由各平台**原生控件**绘制，一套代码覆盖 iOS / Android / macOS / Windows / Linux / Web（ADR-0038；GPUI 不在范围）。
- **不引入** Tauri / Electron / React Native；**业务 UI 不允许第二个 JavaScript 运行时**（NSH 的 QuickJS 是唯一业务 JS 环境，CLI 侧无 JS）。产物预览由宿主原生 WKWebView 承担，不给模块 `webview` 能力；天气由 CLI 在任务结果落库前确定性补全，首方组件渲染（ADR-0022）。

---

## 目录

```
Pally/
├── Cargo.toml      # 顶层 workspace（members: apps/cli + apps/desktop）
├── .nsh-version    # nsh 版本锁单一真源（`build.rs` 与 iOS `sync.sh` 同读）
├── nsh             # 工作区命令路由脚本（`./nsh setup` 后接管仓库内 nsh 命令）
├── apps/
│   ├── cli/        # ★ 后端本体：Rust Agent Runtime（`pally` CLI，lib + bin）—— 唯一业务逻辑
│   ├── desktop/    # NSH 宿主壳（macOS / AppKit，`pally-desktop`）
│   ├── mobile/     # NSH 宿主壳（iOS / UIKit，Swift + xcodegen 工程）
│   ├── gallery/    # 组件画廊（NSH TSX 独立 app，开发用，不进生产路径）
│   └── server/     # 仅中转：控制面 + Relay（TypeScript / Cloudflare Workers）
├── shared/
│   ├── ui/         # NSH TSX 模块（主 app；禁 react/react-dom）
│   ├── components/ # Layer 3 组件库：外壳组件 + Kit 套件 + 图标
│   └── host-capabilities.json  # 宿主能力授予清单（模块 grant 的唯一真源）
├── vendor/         # 需要本地补丁的第三方 crate（目前只有 imap-proto）
└── docs/           # 文档中心（入口：docs/README.md）
```

各目录另有自己的 README，记该目录的用法与边界。生产路径说明见 [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) §1。

**未实现**：Android 壳（`apps/mobile` 目前只有 iOS）与 `apps/web`。

---

## 快速开始

### 前置

| 用途 | 依赖 | 版本 / 说明 |
| --- | --- | --- |
| CLI 与桌面壳 | Rust | `stable`（`rust-toolchain.toml` 锁 `rustfmt` + `clippy`），MSRV ≥ 1.78 |
| UI、桌面壳与画廊构建 | `nsh` CLI | 版本以仓库根 `.nsh-version` 为准；`curl -fsSL https://nsh.dev/install.sh \| NSH_VERSION=v$(cat .nsh-version) sh` |
| iOS 壳 | Xcode + iOS Simulator + `xcodegen` | 最低 iOS 15.0 |
| 中转层（可选） | Bun + Cloudflare `wrangler` | `wrangler dev` 可本地跑通 |

> **工作区命令路由**：仓库提供 `./nsh` 路由器。执行一次 `./nsh setup`（写入 `~/.zshrc` 拦截函数）后，在仓库内可直接执行：
> - `nsh run cli [subcommand]`（启动本地 Agent CLI 运行时 / IPC 服务，无参等价 `pally serve`）
> - `nsh run dev [target]`（开发模式：默认启动桌面壳，账户 / Relay 指向本地 `http://localhost:8787`）
> - `nsh run server`（启动云端中转层 Hono / Cloudflare Workers，`wrangler dev`）
> - `nsh run desktop`（运行桌面宿主壳）
> - `nsh run ui` / `nsh run gallery`（运行 TSX 界面 / 组件画廊）
> - `nsh check all` / `nsh test all`（一键检查与测试）

### 1) 先跑 CLI（推荐起点）

CLI 在**纯终端、无 UI、无网络、无 Relay**下即可完成「说一句话 → 规划 → 请求审批 → 执行 → 审计可查」的完整闭环。

```bash
cd apps/cli
cargo build
cargo run -- run "帮我把这周的日程整理一下"
cargo run -- task list          # 任务列表
cargo run -- approval list      # 待到 R2/R3 的审批
cargo run -- audit              # 审计回溯
```

全局参数：`--data-dir`、`--work-dir`、`--offline`（`faux` provider，不联网）。完整子命令见 [`apps/cli/README.md`](apps/cli/README.md)。

### 2) 桌面壳（macOS）

```bash
# 终端 A：启动本地 IPC（仅 loopback）
cd apps/cli && cargo run -- serve

# 终端 B：构建并运行（build.rs 会把 shared/ui 与 apps/gallery 编成 bundle 内嵌进二进制）
cd apps/desktop && cargo build && cargo run
```

打包成 `.app`：`cd apps/desktop && ./make-app.sh release`。详见 [`apps/desktop/README.md`](apps/desktop/README.md)。

### 3) iOS 壳

```bash
cd apps/mobile
./scripts/sync.sh          # 拷 NativeShell.xcframework + nsh build shared/ui 与 apps/gallery
xcodegen generate          # 由 project.yml 生成 Xcode 工程
xcodebuild -project Pally.xcodeproj -scheme Pally \
  -destination 'platform=iOS Simulator,name=iPhone 17' build
```

详见 [`apps/mobile/README.md`](apps/mobile/README.md)。

### 4) 共享 UI（TSX 模块）

```bash
cd shared/ui
nsh check                  # 类型检查（无需 Node）
nsh run                    # 在开发宿主里跑
```

详见 [`shared/ui/README.md`](shared/ui/README.md)。

### 5) 中转层（可选）

```bash
# 方式 1：走仓库 nsh 路由器
nsh run server

# 方式 2：进入目录手动启动
cd apps/server
bun install && bun run check # wrangler types + tsc --noEmit
cp .env.example .env        # 登录 / 密钥配置，见 apps/server/.env.example
bun run dev                 # wrangler dev，http://localhost:8787
```

详见 [`apps/server/README.md`](apps/server/README.md)。

---

## 构建

| 目标 | 命令 | 产物 |
| --- | --- | --- |
| CLI | `cd apps/cli && cargo build`（或仓库根 `cargo build --workspace`） | `target/debug/pally` |
| 桌面壳 | `cd apps/desktop && cargo build` | 需 PATH 上有版本匹配的 `nsh`（`build.rs` 编译 `shared/ui` 与 `apps/gallery` 并内嵌） |
| 桌面 `.app` | `cd apps/desktop && ./make-app.sh release` | `apps/desktop/build/Pally.app` |
| TSX 模块 | `nsh build shared/ui` / `nsh build apps/gallery` | `bundle.nshc` |
| iOS 壳 | `cd apps/mobile && ./scripts/sync.sh && xcodegen generate`，再 `xcodebuild build` | 模拟器 / 真机 app |
| 中转层 | `cd apps/server && bun install && bun run deploy`（`wrangler deploy`） | Workers + D1 + Durable Object |

打包、部署与升级细节见 [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md)。

---

## 测试

| 范围 | 数量 | 命令 |
| --- | --- | --- |
| `apps/cli` lib 单测 | 132 | `cargo test -p pally --lib` |
| `apps/cli` 集成与契约 | 20（`e2e_task` 5 / `contract_api` 14 / `contract_snapshot` 1） | `cargo test -p pally`（契约快照有意变更时 `PALLY_UPDATE_CONTRACT=1` 重生成） |
| `apps/desktop` | 26 | `cd apps/desktop && cargo test` |
| `shared/ui` | 8（headless） | `cd shared/ui && nsh test tests/ui.test.tsx` |
| iOS 壳 | 13（XCUITest；3 项实时用例需运行中的 `pally serve`，缺失即跳过） | `cd apps/mobile && xcodebuild -project Pally.xcodeproj -scheme Pally -sdk iphonesimulator -destination 'platform=iOS Simulator,name=iPhone 17' test` |
| server | 本机端到端冒烟 | `cd apps/server && ./scripts/smoke-local.sh` |

静态门禁命令见 [`docs/TESTING.md`](docs/TESTING.md) §4；全量门禁由 **CircleCI** 自动执行（macOS 执行环境，仅 `main` 与 PR 触发），本地只需 `cargo test --workspace`。
视觉验收与真机 / 真云项也不在自动化能力内，执行手册见 [`docs/ACCEPTANCE-RUNBOOK.md`](docs/ACCEPTANCE-RUNBOOK.md)。

---

## 文档

文档中心入口：[`docs/README.md`](docs/README.md)。

| 我想知道 | 去读 |
| --- | --- |
| 产品要做什么、边界在哪 | [`docs/PRD.md`](docs/PRD.md) |
| 先做什么、做到什么算完成 | [`docs/ROADMAP.md`](docs/ROADMAP.md) |
| 系统怎么分层、代码放哪 | [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) |
| 每端用什么技术 | [`docs/TECH_STACK.md`](docs/TECH_STACK.md) |
| 运行时怎么实现、`octet` 边界在哪 | [`docs/AGENT_RUNTIME.md`](docs/AGENT_RUNTIME.md) |
| 数据怎么存、表结构是什么 | [`docs/DATA_MODEL.md`](docs/DATA_MODEL.md) |
| CLI / 宿主桥的接口契约 | [`docs/API_SPEC.md`](docs/API_SPEC.md) |
| 数据面线路协议 | [`docs/PROTOCOL.md`](docs/PROTOCOL.md) |
| 权限、风险分级与审批 | [`docs/PERMISSIONS.md`](docs/PERMISSIONS.md) |
| 多任务、跨 Bot 与多 Agent | [`docs/MULTI_AGENT.md`](docs/MULTI_AGENT.md) |
| 怎么测 | [`docs/TESTING.md`](docs/TESTING.md) |
| 怎么构建、部署与升级 | [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md) |
| 为什么这样设计 | [`docs/adr/`](docs/adr/README.md) |

---

## 贡献

- 开发流程、代码规范与提交约定见 [`CONTRIBUTING.md`](CONTRIBUTING.md)。
- 给 AI 编码 agent 的仓库规则见 [`AGENTS.md`](AGENTS.md)。
