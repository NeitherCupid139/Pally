# apps/desktop —— Pally 桌面宿主壳（macOS）

ROADMAP **P0.10**：NSH 宿主壳最小实现（macOS 半边）。Rust + AppKit，
嵌入 [`nsh-platform-macos`](https://crates.io/crates/nsh-platform-macos) 的
`AppView`（经 `run_app` 开窗），**零业务逻辑**。

## 它做什么

1. **构建期**（`build.rs`）：调 `nsh build --release` 把 `shared/ui` 编译成
   bundle，`include_str!` 进二进制 —— **首方模块随包内置，不走签名下载**
   （P0 只跑首方随包模块，ROADMAP §1.3）。
2. **启动时**：授予**最小能力集**（`src/main.rs` 的 `GRANTED`）：
   只放行 `images.unsplash.com` 的网络请求；clipboard / webview / statusBar
   一律不授（ADR-0003 安全约束：默认最小集）。改它必须同步
   `apps/mobile/Pally/HomeViewController.swift`。
3. 窗口 1200×800，标题 `Pally`；`run_app` 自带应用菜单 / Edit / Window。

任务状态机、策略、审批、审计全在 `apps/cli`（`pally`），壳里没有任何业务判定；
与 CLI 的 IPC 接线属于后续联调（P0.9 收尾 / P0.11）。

## 命令

```bash
cargo build              # 开发构建（build.rs 会先跑 nsh build shared/ui）
cargo run                # 直接跑（窗口）
./make-app.sh release    # 包成 build/Pally.app（二进制已内嵌模块）
```

前置：`nsh` CLI 在 PATH 上（`brew install nsh`，版本锁 0.1.1，
见 `docs/SPEC-TECH-STACK.md` §8）。macOS 14+。

## 边界（不得违反）

1. 壳里零业务逻辑：风险等级 / 该不该执行 / 任务状态由 `pally` CLI 决定。
2. 能力授予只收不放：本文件里的 `GRANTED` 是上限，UI 声明再多也拿不到。
3. 高危界面（R3 二次认证、密钥）由**本壳原生组件**渲染（P0.11），不走 TSX 模块。
4. Windows / Linux / GPUI 后端按 `docs/SPEC-TECH-STACK.md` §2 在各自本机构建，
   本 crate 仅锁 macOS（`nsh-platform-macos` 其余平台为空实现）。
