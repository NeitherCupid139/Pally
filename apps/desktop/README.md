# apps/desktop —— Pally 桌面宿主壳（macOS）

ROADMAP **P0.10 + P0.11**（macOS 半边）。Rust + AppKit：主窗口嵌入
[`nsh-platform-macos`](https://crates.io/crates/nsh-platform-macos) 的
`AppView`，另以**宿主原生组件**提供高风险界面。**零业务逻辑**。

## 它做什么

1. **构建期**（`build.rs`）：调 `nsh build --release` 把 `shared/ui` 编译成
   bundle，`include_str!` 进二进制 —— **首方模块随包内置，不走签名下载**
   （P0 只跑首方随包模块，ROADMAP §1.3）。
2. **主窗口**（`src/main.rs`）：NSH 模块的展示面（会话 / 任务 / 设置等
   低风险界面）。菜单栏由本壳自持（应用 / 高风险 / Edit / Window）。
3. **能力授予**：最小集（`src/main.rs` 的 `GRANTED`）——只放行
   `images.unsplash.com`；clipboard / webview / statusBar 不授，
   **loopback 网络绝不授**（否则模块可能摸到本地 IPC）。必须与
   `apps/mobile/Pally/HomeViewController.swift` 保持一致。
4. **原生高风险界面**（P0.11，`src/panels.rs`，不经 TSX 沙箱）：
   - 菜单「审批…」（⇧⌘A）：逐条 `NSAlert` 强确认，展示 action / resource /
     风险等级 / 参数哈希 / 剩余有效期；R3 用原生安全输入采集二次认证。
   - 菜单「密钥设置…」（⌘,）：原生安全输入保存 / 清除模型 API Key；
     状态只显示「已配置 + 长度 + 后端」，永不回显明文。
5. **IPC 客户端**（`src/ipc.rs`）：只连 `pally serve` 的 loopback 端口，
   地址与 token 读 `~/.pally/ipc.json`（CLI 启动时写入，0600）；
   `approval.*` / `secret.set` / `secret.clear` 请求带 `x-pally-native: 1`。
6. **宿主桥**（P0.9 联调，`src/bridge.rs`）：注册 `PallyBridge` 原生组件——
   后台 2s 轮询 IPC，快照（任务 + 待审批）变化时 `emit("snapshot", …)` 给模块；
   模块命令 `createTask` → 后台 `task/run`，`decideApproval` → 回主线程弹
   **原生**审批面板（P0.11 边界），`modelImportScan` / `modelImportApply` →
   模型配置一键导入（P0.13）。桥只转发数据与意图，不做业务判定。

风险等级、参数哈希、任务状态全部由 `pally` CLI 决定；壳只展示事实、
收集决定。CLI 未运行时菜单项会弹「先启动 `pally serve`」。

## 命令

```bash
pally serve &            # 先起本地 IPC（另一个终端）
cargo build              # 开发构建（build.rs 会先跑 nsh build shared/ui）
cargo run                # 直接跑（窗口）
./make-app.sh release    # 包成 build/Pally.app（二进制已内嵌模块）
```

前置：`nsh` CLI 在 PATH 上（`brew install nsh`，版本锁 0.1.1，
见 `docs/SPEC-TECH-STACK.md` §8）。macOS 14+。

## 边界（不得违反）

1. 壳里零业务逻辑：风险等级 / 该不该执行 / 任务状态由 `pally` CLI 决定。
2. 能力授予只收不放：本文件里的 `GRANTED` 是上限，UI 声明再多也拿不到；
   loopback 网络永不授予。
3. 高危界面（审批、密钥、R3 二次认证）只由 `panels.rs` 的原生组件渲染
   （P0.11），不走 TSX 模块；`approval.*` / `grant.*` / `device.*`
   永不授予 TSX 模块。
4. Windows / Linux / GPUI 后端按 `docs/SPEC-TECH-STACK.md` §2 在各自本机构建，
   本 crate 仅锁 macOS（`nsh-platform-macos` 其余平台为空实现）。
