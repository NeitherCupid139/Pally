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
6. **宿主桥**（P0.9 联调，`src/bridge.rs`）：注册 `PallyBridge` 原生组件——
   后台 2s 轮询 IPC，快照（任务 + 待审批）变化时 `emit("snapshot", …)` 给模块
   （发现文件按 mtime 缓存；CLI 不在时退避到 10s，不空转）；
   模块命令 `createTask` → 后台 `task/run`，`decideApproval` → 回主线程弹
   **原生**审批面板（P0.11 边界），`modelImportScan` / `modelImportApply` →
   模型配置一键导入（P0.13）。桥只转发数据与意图，不做业务判定。
7. **原生顶栏按钮**（P0.14，`src/glass.rs`）：macOS 26+ 注册
   `PallyGlassButton` 与能力探针 `PallyGlassCapability`。材质是系统液态
   玻璃按钮（`NSButton` + `NSBezelStyleGlass`，Apple《Adopting Liquid
   Glass》给按钮的官方路线）并锁浅色外观——顶栏只有浅色一套，深色
   系统下的黑玻璃由此解决；曾按 2026-10-22 指示用 `NSGlassEffectView` +
   不透明白 tint 自拼白玻璃，tint 把材质盖死只剩白塑料感（2026-10-23
   人工反馈），改回系统玻璃。**圆角修正**：bezel 的底圆角是系统按内容
   测量的固定几何，显式方形 frame 会被画成圆角方块，所以按钮是 `NSButton`
   的派生类 `PallyGlassButtonView`，在 `setFrame:` 里把 layer 圆角压到
   半高（icon-only 正圆、带文字胶囊同一公式）。模块的 `BarButton` 收到
   探针的 `ready` 才切到原生按钮，否则继续用 TSX 的 `GlassButton`——
   老系统与 `nsh run` 的开发宿主里不会出现空白按钮。**几何以模块给的
   `style` 为准**（正方形）；宿主上报的 `fittingSize` 只是没给尺寸时的兜底。
8. **原生开关**（P0.14，`src/glass.rs`）：注册 `PallyNativeSwitch`
   （`NSSwitch`，macOS 10.15+，不设 26 门槛）。设置页的开关在 macOS 上是
   系统控件；模块的 `BarSwitch` 复用玻璃探针分流。`NSSwitch` /
   `NSFontWeight*` / `NSToolbar` 等在 nsh 自身的 feature 集之外，本 crate
   直接引同版本 `objc2-app-kit` 补 feature（cargo 的 feature 是加法，
   两处声明合并）。
8b. **发送键 prominent 玻璃**（P0.16，`src/glass.rs`）：macOS 26+ 注册
    `PallyProminentGlassButton`。AppKit **没有** SwiftUI
    `ToolbarItem.style = .prominent` 的对应物（`NSGlassEffectViewStyle`
    只有 Regular/Clear，`NSBezelStyleGlass` 只有一档），按《Adopting
    Liquid Glass》自定义视图路线用 `NSGlassEffectView` +
    `tintColor = controlAccentColor` + 内嵌无边框 `NSButton` 自组——与
    iOS 的 `UIButton.Configuration.prominentGlass` 语义一致（强调色
    prominent 玻璃），两平台共用模块侧 `nativeui.tsx` 的 `SendButton`
    分流（COMPAT C-33）。不锁浅色外观：强调色在两种外观下都是系统配的
    可读色。
9. **空 unified 工具栏**（`build_main_window`，2026-10-22）：主窗口挂一个
   无内容的 `NSToolbar`（`.unified`）。AppKit 原生把标题栏撑到 52pt、
   红绿灯中心 26pt——与模块 `setTitleBar("hidden", 52)` 的居中目标重合，
   nsh 的重排全部变 no-op。没有它，双击缩放的动画边界上 AppKit 会按裸
   标题栏（32pt/中心 16pt）重排红绿灯、nsh 的 frame 观察者再拉回，两边
   拉扯 = 红绿灯抖动（人工报告）。工具栏无 item，窗口外观与没有它时一致。
10. **原生弹窗窗口**（P0.15，`src/dialogs.rs`）：设置 / 新建 bot 是平台
    `NSWindow`（带系统标题栏、原生关闭、Escape），不是主窗内的遮罩卡片。
    弹窗种类落在**编译期入口**（引擎环境没有参数口子）：每种弹窗一个
    bundle（`DialogsSettings.tsx` / `DialogsNewBot.tsx`）、一个 `AppView`
    实例，按需建窗、复用至关闭。弹窗与主窗是两个引擎实例，数据经
    `PallyDialogHost`（主窗，`state` prop 外发快照 + `apply` 事件收补丁
    + `open` 命令开窗）↔ `PallyDialog`（弹窗窗，收 `state` 推送、回
    `apply` / `close` 命令）两个组件中转——壳只当信使，合并逻辑在主窗
    模块（`shared/ui/src/dialoghost.tsx` 的 `onPatch`）。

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
