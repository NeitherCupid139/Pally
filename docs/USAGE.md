# USAGE — 依赖安装、构建与运行指南

| 字段 | 值 |
| --- | --- |
| 文档编号 | PALLY-USAGE |
| 状态 | 生效 |
| 负责 | 前置依赖安装、各子项目本地构建、运行方式、基础环境配置与常用开发校验命令 |
| 不负责 | 生产部署、发布打包与运维升级（[`DEPLOYMENT.md`](DEPLOYMENT.md)）；需求与权限边界（[`PRD.md`](PRD.md)）；系统分层与架构决策（[`ARCHITECTURE.md`](ARCHITECTURE.md)、[`adr/README.md`](adr/README.md)）；完整测试分层与 CI 门禁（[`TESTING.md`](TESTING.md)） |
| 上游 | [`Cargo.toml`](../Cargo.toml)、[`apps/cli/Cargo.toml`](../apps/cli/Cargo.toml)、[`apps/desktop/Cargo.toml`](../apps/desktop/Cargo.toml)、[`apps/server/package.json`](../apps/server/package.json)、[`rust-toolchain.toml`](../rust-toolchain.toml)、[`.nsh-version`](../.nsh-version)、[`nsh`](../nsh) |
| 下游 | 日常本地开发与跨端联调；上线与签名分发另见 [`DEPLOYMENT.md`](DEPLOYMENT.md) |

---

## 1. 本文职责 / 不负责

**负责**：

- 基于仓库内实际的 `Cargo.toml`、`package.json`、`rust-toolchain.toml`、`.nsh-version` 与 `./nsh` 路由脚本，说明如何安装依赖、构建与运行本项目。
- 给出各主要目标（CLI、macOS 桌面壳、共享 UI / 组件画廊、中转层 `apps/server`、iOS 壳）的本地开发启动路径与常用检查命令。

**不负责**：

- 生产环境构建打包、签名公证、D1/Workers 生产部署与数据迁移 → 见 [`DEPLOYMENT.md`](DEPLOYMENT.md)。
- 技术选型理由与目录边界铁律 → 见 [`TECH_STACK.md`](TECH_STACK.md) 与 [`ARCHITECTURE.md`](ARCHITECTURE.md)。
- CLI 完整子命令与环境变量说明 → 见 [`apps/cli/README.md`](../apps/cli/README.md)。

---

## 2. 构建单元总览

本项目由 Rust Cargo workspace、NSH（[Native Shell](https://nsh.dev/)）TSX 模块、Bun/Cloudflare Workers 中转层与 Swift iOS 工程组成：

| 目录 | 清单文件 | 包名 / 产物 | 说明 |
| --- | --- | --- | --- |
| 仓库根 | [`Cargo.toml`](../Cargo.toml) | Cargo workspace（`resolver = "2"`） | 统一管理 `apps/cli` 与 `apps/desktop`，共享 `Cargo.lock` 与 `target/` |
| `apps/cli` | [`apps/cli/Cargo.toml`](../apps/cli/Cargo.toml) | `pally`（bin: `pally`） | Rust Agent Runtime 本体，唯一业务逻辑层 |
| `apps/desktop` | [`apps/desktop/Cargo.toml`](../apps/desktop/Cargo.toml) | `pally-desktop`（bin: `pally-desktop`） | macOS 原生宿主壳（AppKit + NSH `AppView`） |
| `apps/server` | [`apps/server/package.json`](../apps/server/package.json) | `pally-server`（Cloudflare Worker） | 控制面与 Relay 中转层（Hono + Better Auth + Wrangler） |
| `shared/ui` | `shared/ui/nsh.json` | `bundle.nshc` | 跨端主界面 TSX 模块（由 `nsh` CLI 编译，无需 Node） |
| `apps/gallery` | `apps/gallery/nsh.json` | `bundle.nshc` | 开发用组件画廊（不进生产路径） |
| `apps/mobile` | `apps/mobile/project.yml` | `Pally.xcodeproj` | iOS 宿主壳（Swift + UIKit + `xcodegen`） |

> 未实现端：Android 壳与 `apps/web` 尚未落地。

---

## 3. 安装前置与依赖

### 3.1 Rust 工具链与 Cargo 依赖

- 仓库根 [`rust-toolchain.toml`](../rust-toolchain.toml) 锁定 `stable` 通道并附带 `rustfmt`、`clippy` 组件。
- [`apps/cli/Cargo.toml`](../apps/cli/Cargo.toml) 声明 MSRV 为 `rust-version = "1.78"`（edition `2021`）。
- Cargo 依赖由根 [`Cargo.toml`](../Cargo.toml) 与 `Cargo.lock` 统一管理，无需单独执行依赖安装命令（首次 `cargo build` / `cargo test` 自动拉取并编译）：
  - SQLite 使用 `rusqlite` 的 `bundled` 特性，TLS 走纯 Rust `rustls`，无需额外安装系统级 SQLite 或 OpenSSL 开发库。
  - `imap-proto` 通过根 `Cargo.toml` 的 `[patch.crates-io]` 指向仓库内 `vendor/imap-proto`。
  - `octet-agent` 与 `octet-ai` 通过 git tag `v0.10.4` 拉取，首次构建需可访问 GitHub。

### 3.2 NSH CLI（UI 与桌面壳必需）

`shared/ui`、`apps/gallery` 的编译以及 `apps/desktop` 的 `build.rs` 均依赖 NSH CLI，且版本必须与根 [`.nsh-version`](../.nsh-version)（当前 `0.7.0`）精确一致（同时对应 `apps/cli/Cargo.toml` 与 `apps/desktop/Cargo.toml` 中的 `=0.7.0` 依赖锁定）：

```bash
curl -fsSL https://nsh.dev/install.sh | NSH_VERSION=v$(cat .nsh-version) sh
```

确认版本匹配：

```bash
nsh --version
```

（可选）配置仓库根 [`./nsh`](../nsh) 工作区命令路由器，将拦截函数写入 `~/.zshrc`，之后在仓库内可直接用 `nsh run cli|dev|desktop|server|ui|gallery`：

```bash
./nsh setup
source ~/.zshrc
```

### 3.3 Bun 与中转层依赖（可选，开发 `apps/server` 时需要）

[`apps/server/package.json`](../apps/server/package.json) 声明 `"packageManager": "bun@1.4.4"`，依赖 `hono`、`better-auth` 与开发依赖 `typescript`、`wrangler`：

```bash
cd apps/server
bun install
```

### 3.4 iOS 壳前置（可选，仅 macOS）

构建 `apps/mobile` 另需：

- Xcode 与对应 iOS Simulator runtime（最低支持 iOS 15.0）
- `xcodegen`（如 `brew install xcodegen`）
- 与 `.nsh-version` 同版本的 `nsh-embed-ios.zip`，解压后将 `embed/ios/` 放到 `~/.nsh/embed/ios/`（或通过 `PALLY_NSH_EMBED` 显式指定目录）

---

## 4. 构建项目

### 4.1 构建 Rust Workspace（CLI + 桌面壳）

在仓库根目录执行：

```bash
# 同时构建 apps/cli (pally) 与 apps/desktop (pally-desktop)
cargo build --workspace

# 仅构建 CLI（产物：target/debug/pally）
cargo build -p pally

# 构建 CLI 发布版（产物：target/release/pally）
cargo build --release -p pally
```

> 说明：根 [`Cargo.toml`](../Cargo.toml) 已为 `[profile.dev]` 开启 `opt-level = 1` 且对所有依赖启用 `[profile.dev.package."*"] opt-level = 3`，开发构建即可获得流畅的界面与脚本性能；`[profile.release]` 启用 `opt-level = 3`、`lto = "thin"`、`codegen-units = 1`、`strip = true`。

### 4.2 构建桌面壳（macOS，`apps/desktop`）

前提：PATH 上存在与 `.nsh-version` 一致的 `nsh`（或通过 `NSH=/path/to/nsh` 指定）。

```bash
# 仓库根或 apps/desktop 目录均可
cargo build -p pally-desktop
```

- `apps/desktop/build.rs` 会在构建期调用 `nsh build --release` 将 `shared/ui` 与 `apps/gallery` 编译为 bundle 并经 `include_bytes!` 内嵌进二进制，同时复制资源到 `apps/desktop/assets/`。修改 TSX 后需重新执行 `cargo build`（或使用下方的 `dev-ui` 特性热更新）。
- 如需在无 `nsh` 环境中仅编译/跑 Rust 单测，可显式设置 `NSH_ALLOW_STUB=1`（生成的 stub 产物不可运行界面）。
- 启用开发期 TSX 热更新支持（[`apps/desktop/Cargo.toml`](../apps/desktop/Cargo.toml) 的 `dev-ui` feature）：

```bash
cargo build -p pally-desktop --features dev-ui
```

- 打包为 `.app`（`./make-app.sh release`）及签名公证步骤见 [`DEPLOYMENT.md`](DEPLOYMENT.md)。

### 4.3 构建 TSX 模块（`shared/ui` / `apps/gallery`）

```bash
# 使用工作区路由器
./nsh build ui
./nsh build gallery

# 或直接调用系统 nsh
nsh build shared/ui
nsh build apps/gallery
```

### 4.4 检查与构建中转层（`apps/server`）

[`apps/server/package.json`](../apps/server/package.json) 提供的脚本：

```bash
cd apps/server
bun run types    # wrangler types --env-interface RelayEnv
bun run check    # 生成类型并执行 tsc --noEmit
bun run deploy   # wrangler deploy（部署到 Cloudflare Workers）
```

### 4.5 构建 iOS 壳（`apps/mobile`）

```bash
cd apps/mobile
./scripts/sync.sh       # 拷贝 NativeShell.xcframework、编译 shared/ui 与 apps/gallery、同步能力清单
xcodegen generate       # 由 project.yml 生成 Pally.xcodeproj
xcodebuild -project Pally.xcodeproj -scheme Pally \
  -destination 'platform=iOS Simulator,name=iPhone 17' build
```

---

## 5. 运行项目

### 5.1 使用工作区路由器（`./nsh`）

若已执行 `./nsh setup`，可将下列命令中的 `./nsh` 简写为 `nsh`：

| 命令 | 实际行为 |
| --- | --- |
| `./nsh run cli` | 启动本地 Rust Agent IPC 服务（等价 `cargo run --manifest-path apps/cli/Cargo.toml -- serve`） |
| `./nsh run cli <子命令…>` | 执行 `pally` 子命令（如 `./nsh run cli task list`） |
| `./nsh run desktop` | 启动 macOS 桌面壳（账户地址指向已部署 Worker） |
| `./nsh run dev [target]` | 开发模式（默认 `desktop`），自动设置 `PALLY_ACCOUNT_URL=http://localhost:8787` 与 `PALLY_RELAY_URL=ws://localhost:8787` 指向本地 server |
| `./nsh run server` | 启动本地中转层（`bun run --cwd apps/server dev` → `wrangler dev`） |
| `./nsh run ui` | 在 NSH 开发宿主中运行 `shared/ui/DevApp.tsx`（含模拟桥，默认 `--release` 以避开 16 MiB 单帧上限） |
| `./nsh run gallery` | 在 NSH 开发宿主中运行 `apps/gallery` 组件画廊（默认 `--release`） |

### 5.2 纯终端运行 CLI（推荐起点）

CLI 在纯终端、无 UI、无网络下即可独立跑通任务闭环。首次运行前可按需复制环境变量模板：

```bash
mkdir -p ~/.pally
cp apps/cli/.env.example ~/.pally/.env
```

常用运行命令：

```bash
# 使用 --offline（faux provider）不联网验证任务闭环
cargo run -p pally -- --offline run "帮我把这周的日程整理一下"

# 正常执行（需已配置模型 provider 与密钥）
cargo run -p pally -- run "帮我把这周的日程整理一下"

# 查看任务、待审批项与审计日志
cargo run -p pally -- task list
cargo run -p pally -- approval list
cargo run -p pally -- audit

# 启动本地 loopback IPC 服务（供桌面壳或本地客户端连接）
cargo run -p pally -- serve
```

常用全局参数：`--data-dir <path>`（默认 `~/.pally`）、`--work-dir <path>`（默认当前目录）、`--offline`（离线模式）。完整参数与配置见 [`apps/cli/README.md`](../apps/cli/README.md)。

### 5.3 运行桌面壳（macOS）

桌面壳只连接本地 `pally serve`（通过 `~/.pally/ipc.json` 发现地址与 token）：

```bash
# 终端 1：启动本地 Agent IPC 服务
cargo run -p pally -- serve

# 终端 2：启动桌面壳
cargo run -p pally-desktop
```

配合 TSX 热更新开发桌面界面时，启用 `dev-ui` 特性并设置 `PALLY_DEV_UI=1`（需配合 `nsh dev --server-only`）：

```bash
PALLY_DEV_UI=1 cargo run -p pally-desktop --features dev-ui
```

### 5.4 运行中转层（`apps/server`，可选）

```bash
cd apps/server
cp .env.example .env    # 按需配置本地 OAuth / 密钥，见 .env.example
bun run dev             # 启动 wrangler dev，默认监听 http://localhost:8787
```

本地联调桌面壳与本地中转层时，可用 `./nsh run dev` 自动将账户与 Relay 指向 `http://localhost:8787`。

### 5.5 独立运行共享 UI / 画廊

```bash
# 通过工作区路由器（推荐，默认附带 --release）
./nsh run ui
./nsh run gallery

# 或进入目录直接运行
cd shared/ui && nsh run
```

---

## 6. 常用检查与测试

本地提交前的快速回归校验（详见 [`TESTING.md`](TESTING.md)）：

```bash
cargo test --workspace
```

按模块单独检查与测试：

```bash
# 一键静态检查（cli / desktop / ui / gallery / server）
./nsh check all

# Rust 单测与集成测试
cargo test -p pally
cargo test -p pally-desktop

# 共享 UI 类型检查与无头测试
cd shared/ui && nsh check && nsh test tests/ui.test.tsx

# 画廊无头测试
./nsh test gallery

# 中转层类型检查与本机冒烟测试
cd apps/server && bun run check && ./scripts/smoke-local.sh
```
