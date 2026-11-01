# apps/desktop —— Pally 桌面宿主壳（macOS）

ROADMAP **P0.10 + P0.11**（macOS 半边）。Rust + AppKit：主窗口嵌入
[`nsh-platform-macos`](https://crates.io/crates/nsh-platform-macos) 的
`AppView`，另以**宿主原生组件**提供高风险界面。**零业务逻辑**。

## 它做什么

1. **构建期**（`build.rs`）：调 `nsh build --release` 把 `shared/ui` 编译成
   **三份 bundle**（主包 `App.tsx` + 弹窗入口 `DialogsSettings.tsx` /
   `DialogsNewBot.tsx`），`include_str!` 进二进制 —— **首方模块随包内置，
   不走签名下载**（P0 只跑首方随包模块，ROADMAP §1.3）。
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
6. **宿主原生组件：已整批撤销（2026-10-27，人工指示）**。原先在这里注册的
   `PallyBridge`（CLI 数据桥：2s 轮询 IPC 推 `snapshot` / 模型导入）、
   `PallyGlassButton` / `PallyProminentGlassButton` / `PallyNativeSwitch`
   （顶栏玻璃与原生开关）、玻璃外壳（`PallyGlassSurface` / `PallyGlassSegmented` /
   `PallySearchField` / `PallySidebar` / 能力探针）、`PallySFSymbol`（画廊图标）
   全部删除（`src/bridge.rs` / `src/glass.rs` / `src/chrome.rs`）。壳现在只做
   开窗 + 嵌 `AppView` + 授权 + 高风险原生面板。模块侧未注册的原生元素是空
   视图、`hasNative(...)` 恒 false，于是图标一律 `<Canvas>` 画 lucide、玻璃走
   TSX 自绘；**CLI 数据通道目前没有宿主实现**，任务页「本机任务」段与模型导入
   卡因此不再出现（要接回来见 `docs/API_SPEC.md` §9 的桥契约）。
7. **空 unified 工具栏**（`build_main_window`，2026-10-22）：主窗口挂一个
   无内容的 `NSToolbar`（`.unified`）。AppKit 原生把标题栏撑到 52pt、
   红绿灯中心 26pt——与模块 `setTitleBar({ style: "hidden", height: 52 })` 的居中目标重合，
   nsh 的重排全部变 no-op。没有它，双击缩放的动画边界上 AppKit 会按裸
   标题栏（32pt/中心 16pt）重排红绿灯、nsh 的 frame 观察者再拉回，两边
   拉扯 = 红绿灯抖动（人工报告）。工具栏无 item，窗口外观与没有它时一致。
风险等级、参数哈希、任务状态全部由 `pally` CLI 决定；壳只展示事实、
收集决定。CLI 未运行时菜单项会弹「先启动 `pally serve`」。

## 命令

```bash
pally serve &            # 先起本地 IPC（另一个终端）
cargo build              # 开发构建（build.rs 会先跑 nsh build shared/ui）
cargo run                # 直接跑（窗口）
./make-app.sh release    # 包成 build/Pally.app（二进制已内嵌模块）

# 界面热更新（改 TSX 不用重编壳）：
# 终端 A：cd shared/ui && nsh dev --server-only     # 打印 ws://127.0.0.1:8790/ws
# 终端 B：cargo run --features dev-ui               # 另一终端；窗口里带 PALLY_DEV_UI=1
PALLY_DEV_UI=1 cargo run --features dev-ui
```

前置：`nsh` CLI 在 PATH 上（`curl -fsSL https://nsh.dev/install.sh | NSH_VERSION=v0.3.0 sh`，
版本锁 0.3.0，见 `docs/TECH_STACK.md` §7）。macOS 14+（液态玻璃顶栏按钮需 macOS 26+，
更低版本自动退回 TSX 按钮）。

改 `shared/ui` 的 TSX 后必须重新 `cargo build`：模块是 `include_str!` 进
二进制的，只跑 `nsh build` 不会更新壳。

## 边界（不得违反）

1. 壳里零业务逻辑：风险等级 / 该不该执行 / 任务状态由 `pally` CLI 决定。
2. 能力授予只收不放：本文件里的 `GRANTED` 是上限，UI 声明再多也拿不到；
   loopback 网络永不授予。
3. 高危界面（审批、密钥、R3 二次认证）只由 `panels.rs` 的原生组件渲染
   （P0.11），不走 TSX 模块；`approval.*` / `grant.*` / `device.*`
   永不授予 TSX 模块。
4. Windows / Linux / GPUI 后端按 `docs/TECH_STACK.md` §2 在各自本机构建，
   本 crate 仅锁 macOS（`nsh-platform-macos` 其余平台为空实现）。
