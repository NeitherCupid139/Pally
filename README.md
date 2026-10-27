# Pally

个人 Agent —— 以**你自己（或专属托管）的 Agent Runtime** 为核心，跨端访问、主动服务，并在授权下与其他 Agent 协作。

> **状态：0.x 草案期（P0 进行中）。** CLI 已能独立跑通闭环；展示壳 macOS / iOS 最小可用。
> 文档与实现同步以 [`docs/`](docs/README.md) 为准；未实测的性能 / 成本 / 并发一律不作承诺。

---

## 核心设计

一句话：**`apps/cli` 是唯一的后端与业务层；其他目录都是「展示」（UI 壳）或「中转」（relay）。**

四条硬边界（详见 [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) §0）：

1. **业务逻辑边界**：只存在于 `apps/cli`。UI 与 server 里出现业务判定即为越界。
2. **UI 与 Runtime 边界**：UI 关闭不影响任务与策略；TSX 模块只在 NSH runtime 里跑。
3. **本地与云边界**：模型 Key 与正文默认不出本机；上云的只有必要元数据与加密帧。
4. **可信与不可信边界**：对方 Bot 内容、下发模块一律按不可信输入处理。

其它关键口径：

- **BYOM**（Bring Your Own Machine，自带机器）与 **BYOK**（自带模型 API Key）分别定义、可组合；**不设 BYOS**（自托管部署并入 BYOM）。
- UI 用 **NSH（[Native Shell](https://nsh.dev/)）**：TSX 模块跑在 Rust runtime 上，由各平台**原生控件**绘制，一套代码覆盖 iOS / Android / macOS / Windows / Linux / GPUI / Web。
- **不引入** Tauri / Electron / React Native，也**不允许第二个 JavaScript 运行时**。

---

## 仓库结构

```
Pally/
├── apps/
│   ├── cli/        # ★ 后端本体：Rust Agent Runtime（`pally` CLI）  —— 唯一业务逻辑
│   ├── desktop/    # NSH 宿主壳（macOS / AppKit）
│   ├── mobile/     # NSH 宿主壳（iOS / UIKit）
│   ├── web/        # NSH 宿主壳（HTML）                            [空目录，待建]
│   └── server/     # 仅中转：控制面 + Relay（仅骨架）
├── shared/
│   └── ui/         # NSH TSX 模块（被上面三个宿主共享；禁 react/react-dom）
└── docs/           # 文档中心（入口：docs/README.md）
```

各目录另有自己的 README，记该目录的用法与边界。生产路径说明见 [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) §1。

---

## 快速开始

### 前置

| 用途 | 依赖 | 版本 / 说明 |
| --- | --- | --- |
| CLI 与桌面壳 | Rust | `stable`（`rust-toolchain.toml` 锁 `rustfmt` + `clippy`），MSRV ≥ 1.78 |
| UI 与桌面壳构建 | `nsh` CLI | `0.3.0`（`curl -fsSL https://nsh.dev/install.sh \| NSH_VERSION=v0.3.0 sh`） |
| iOS 壳 | Xcode + iOS Simulator + `xcodegen` | 最低 iOS 15.0 |
| 中转骨架（可选） | `pnpm` + Cloudflare `wrangler` | P0 只放骨架，不部署 |

> 💡 **工作区命令路由**：仓库提供 `./nsh` 路由器。执行一次 `./nsh setup`（写入 `~/.zshrc` 拦截函数）后，在仓库内可直接执行：
> - `nsh run desktop`（运行桌面宿主壳）
> - `nsh run cli [subcommand]` 或 `nsh run serve`（运行 Agent CLI 运行时 / IPC 服务）
> - `nsh run ui` / `nsh run gallery`（运行 TSX 界面 / 组件画廊）
> - `nsh check all` / `nsh test cli`（一键检查与测试）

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

# 终端 B：构建并运行（build.rs 会把 shared/ui 编成三份 bundle 内嵌进二进制）
cd apps/desktop && cargo build && cargo run
```

打包成 `.app`：`cd apps/desktop && ./make-app.sh release`。详见 [`apps/desktop/README.md`](apps/desktop/README.md)。

### 3) iOS 壳

```bash
cd apps/mobile
./scripts/sync.sh          # 拷 NativeShell.xcframework + nsh build shared/ui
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

### 5) 中转骨架（可选）

```bash
cd apps/server
pnpm install && pnpm check # tsc --noEmit
pnpm dev                   # wrangler dev（业务路由返回 501）
```

详见 [`apps/server/README.md`](apps/server/README.md)。

---

## 尚未实现（诚实清单）

- **Android 壳**（`apps/mobile` 目前只有 iOS）与 **`apps/web`**（空目录）。
- **Relay / 托管 / 主动服务 / 跨 Bot 共享 / 多 Agent 编排**（P1–P3，见 [`docs/ROADMAP.md`](docs/ROADMAP.md)）。
- **Connector Host** 与 **Federation**；`grant.*` 的对外接口。

---

## 文档

文档中心入口：[`docs/README.md`](docs/README.md)。

| 我想知道 | 去读 |
| --- | --- |
| 产品要做什么、边界在哪 | [`docs/PRD.md`](docs/PRD.md) |
| 先做什么、做到什么算完成 | [`docs/ROADMAP.md`](docs/ROADMAP.md) |
| 系统怎么分层、代码放哪 | [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) |
| 每端用什么技术 | [`docs/TECH_STACK.md`](docs/TECH_STACK.md) |
| 运行时怎么实现、`rpi` 边界在哪 | [`docs/AGENT_RUNTIME.md`](docs/AGENT_RUNTIME.md) |
| 数据怎么存、表结构是什么 | [`docs/DATA_MODEL.md`](docs/DATA_MODEL.md) |
| CLI / 宿主桥的接口契约 | [`docs/API_SPEC.md`](docs/API_SPEC.md) |
| 权限、风险分级与审批 | [`docs/PERMISSIONS.md`](docs/PERMISSIONS.md) |
| 多任务、跨 Bot 与多 Agent | [`docs/MULTI_AGENT.md`](docs/MULTI_AGENT.md) |
| 怎么测 | [`docs/TESTING.md`](docs/TESTING.md) |
| 怎么构建、部署与升级 | [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md) |
| 为什么这样设计 | [`docs/adr/`](docs/adr/README.md) |

---

## 贡献

- 开发流程、代码规范与提交约定见 [`CONTRIBUTING.md`](CONTRIBUTING.md)。
- 给 AI 编码 agent 的仓库规则见 [`AGENTS.md`](AGENTS.md)。
