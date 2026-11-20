# apps/desktop —— Pally 桌面宿主壳（macOS）

Rust + AppKit。主窗口嵌入 NSH（[https://nsh.dev/](https://nsh.dev/)）的
[`nsh-platform-macos`](https://crates.io/crates/nsh-platform-macos) `AppView`，
高风险界面由宿主原生组件提供。**零业务逻辑**：风险等级、参数哈希、
任务状态、审批判定全部在 `apps/cli` 的 `pally`。对应 ROADMAP P0.10（嵌入）
与 P0.11（原生高风险界面）。

## 它做什么

1. **构建期**（`build.rs`）：用与仓库根 `.nsh-version` **严格比对**的 `nsh`
   CLI 执行 `nsh build shared/ui --release`，把产出的 `bundle.nshc` 以
   `include_bytes!` 嵌进二进制；同一轮把 `apps/gallery` 编成画廊包
   （`src/gallery.rs` 内嵌），并把资源拷到 `apps/desktop/assets/`（生成目录，
   不入库）。内置的首方模块不依赖下载；签名的下载包是可选增强（见第 8 条）。
   `nsh` 缺失或版本不等于 `.nsh-version` 时构建直接失败；`NSH_ALLOW_STUB=1`
   只用于无 `nsh` 环境跑 Rust 单测，产物带 `PALLY_NSH_STUB` 标记，不能运行界面。
2. **主窗口与菜单**（`src/main.rs`）：`1200×800` 的 `NSWindow`，标题 `Pally`，
   内容视图是 `AppView`（会话 / 任务 / 设置等低风险界面）。窗口位置/尺寸跨启动
   记忆（`setFrameAutosaveName`）。菜单栏由本壳自持：
   `Pally`（关于 / 检查更新… / 退出；「检查更新…」随 Sparkle 接线待清理）、`高风险`（审批… ⇧⌘A、密钥设置… ⌘,、配对 iPhone… ⇧⌘P）、
   `开发`（组件画廊… ⌥⌘G）、`编辑`、`窗口`。关窗不退出：App 驻留菜单栏。
3. **能力授予**：`GRANTED` 是 `shared/host-capabilities.json` 的 `include_str!`，
   当前授予 `clipboard`（消息「复制」）与 `network.hosts`（`images.unsplash.com` /
   `tile.openstreetmap.org`）。webview / statusBar 不授，**loopback 网络绝不授**。
   外链不再走模块 `openUrl`（`shared/ui/nsh.json` 已移除声明），改由宿主
   `openExternal` 命令 + `src/external.rs` 的 scheme 白名单打开。
4. **原生高风险界面**（`src/panels.rs`，不经 TSX 沙箱）：
   - 「审批…」：`GET /v1/approval/list` 逐条 `NSAlert` 强确认，展示 action /
     resource / 风险等级 / 参数哈希（CLI 给什么展示什么，壳不算哈希）/
     剩余有效期；`requires_second_factor` 为真时用 `NSSecureTextField` 采集
     本机登录密码，决定发往 `POST /v1/approval/decide`。风险等级与是否需要
     二次认证由 CLI 决定，壳不判断。
   - 「密钥设置…」：`GET /v1/secret/status` 只显示「已配置 + 长度 + 后端」或
     「未配置」，永不回显明文；输入走 `NSSecureTextField`，保存发往
     `POST /v1/secret/set`，清除走 `secret.clear`（清除前再弹一次确认）。
   - 「配对 iPhone…」：宿主调用原生专用 `/v1/device/pair/start`，由 CLI 以账户会话注册设备并
     创建 5 分钟有效的一次性邀请；宿主将 `pally://pair/...#...` 链接复制到剪贴板供手机粘贴，
     fragment 中的解密密钥不会发送给 Relay。
   - `approval.*` / `secret.set` / `secret.clear` / `device.pair.start` 请求都带 `x-pally-native: 1`。
5. **IPC 客户端**（`src/ipc.rs`）：只连 `pally serve`。地址与 token 读
   `~/.pally/ipc.json`（CLI 启动时写入，0600）；本机 TCP 优先，连不上且
   `ipc.json` 配了 `relay: { base, agent_device_id, token }` 时回退
   `{base}/c/{agent_device_id}/…` 的 HTTPS 数据面，带 `x-pally-token` /
   `x-pally-device`，原生请求透传 `x-pally-native: 1`。读写超时默认各 10s；
   语音转写原本也走这条通道（最长 70s / 30s，等上游）。ADR-0024 改为平台原生识别后，
   CLI 端与 `/v1/asr/*` 已删除，本壳的采样上行、`asr.rs` 采集与 `voiceStart` / `voiceStop`
   一并移除（语音输入暂不可用，界面如实提示）。
6. **宿主原生组件：只注册 `PallyBridge`**（`src/bridge.rs`）。它是 `0×0`
   隐形视图，也是 `native_components()` 里唯一的注册项。
   - 宿主 → 模块：后台线程每 2s 探测 `GET /v1/sync/latest`，事件 id 前进才
     重拉十三段列表（任务 / 审批 / 建议 / 通知 feed / 联邦收件箱 / 联邦对端 /
     邮件 / 提醒 / 日历 / 本机资源 / 交付文件 / 账户登录态 / 连接器），内容变化时
     `emit("snapshot", JSON 字符串)`；连续失败退避到 10s。
   - 模块 → 宿主：`createTask`、`modelImportScan`、`modelImportApply`、
     `decideApproval`、`cancelTask`、`clearSession`、`taskDetail`、`steerTask`、
     `suggestDecide`、`fedMarkRead`、`fedShare`、`connectorConnect`、`connectorDisconnect`、
     `openExternal`、`previewArtifact`、
     `settingsApi`（op 白名单含 `mcp.*` / `skills.*` / `memory.list` 等；`asr.*` 已随
     ADR-0024 删除），回推 `modelImports` / `modelImportDone` / `taskDetail` / `suggestDecided` /
     `connectorResult` / `sessionCleared` / `approvalDecision` / `fedShareResult`。
     `createTask` 走 `POST /v1/task/chat`：并入当前任务还是新建由 CLI 判定。
   - 批准 / 拒绝由应用内 Kit 审批弹窗采集（ADR-0035）：`decideApproval { id, approved, secondFactor? }` 后台转发 `/v1/approval/decide`，结果经 `approvalDecision` 回模块；菜单「审批…」仍走 `panels.rs` 的原生确认。
   - 玻璃按钮、开关、搜索框、SF Symbol 等原生控件**不注册**。模块侧这些
     元素是空视图、`hasNative(...)` 为 false，图标由 `<Canvas>` 画 lucide、
     玻璃由 TSX 自绘。iOS 壳的注册范围不同（多出 `PallyProminentGlassButton`
     与 Layer 3 玻璃组件），见 [apps/mobile/README.md](../mobile/README.md)。
7. **窗口装饰**（`build_main_window`）：系统标题栏由壳原生隐藏
   （`setTitlebarAppearsTransparent(true)` + `setTitleVisibility(.hidden)` +
   `FullSizeContentView`），只留红绿灯、不显示「Pally」标题文字；模块声明的
   `currentWindow().set({ titleBar: { style: "hidden", height: 52 } })` 只是同一
   意图（供 nsh 开发宿主用），宿主不依赖它——它的属性在内容视图挂进来之前就
   发出，可能整条被丢掉。主窗口另挂一个无 item 的 `.unified` `NSToolbar`，
   AppKit 因此把标题栏维持为 52pt、红绿灯中心 26pt，nsh 的重排全部成为 no-op；
   没有它，双击缩放的动画边界上 AppKit 会按裸标题栏（32pt / 中心 16pt）重排、
   nsh 的 frame 观察者再拉回，红绿灯抖动。工具栏无 item，窗口外观不因此改变。
8. **签名下发**（`src/packages.rs` + `trust/`）：启动时读信任材料
   （`PALLY_TRUST_DIR` → 可执行文件旁的 `trust/` → 源码树），
   `~/Library/Application Support/Pally/packages/*.nshpkg` 中有验签通过的包就
   优先运行，1.5s 后 `accept_latest` 接受该 build；无包 / 验签失败 / 无信任根
   时回退随包内置模块。信任材料格式、离线吊销与轮换规则见
   [trust/README.md](trust/README.md)。
9. **组件画廊与沙箱限额**（`src/gallery.rs`、`src/limits.rs`）：`开发 →
   组件画廊…` 打开 `960×720` 窗口，加载构建期内嵌的 `apps/gallery` 包，
   不注册宿主组件；窗口关闭即释放，下次重建。限额按屏分档：主 app
   768 MB / 400k 节点；画廊 512 MB / 600k 节点 / 单次调用预算 3s。

10. **桌面存在感**（`src/notify.rs` / `src/tray.rs` / `src/instance.rs`）：
    - 原生通知：待审批、任务中断 / 终态；任务标题可出现，prompt/正文不出现。
    - Dock 徽标与菜单栏计数 = 待审批 + `interrupted` 任务。
    - 关窗驻留菜单栏；Dock 点击 / 菜单「显示主窗口」恢复；「退出 Pally」结束进程。
    - 单实例：`~/Library/Application Support/Pally/desktop.lock`，第二个实例只激活已有 App。
11. **应用更新**：走**平台官方渠道**——`release.sh` 签名（`PALLY_CODESIGN_IDENTITY`）
    与公证（`PALLY_NOTARY_PROFILE`）后由官网 / 商店分发，不引入第三方更新框架
    （ADR-0028 已下线）。代码里仍有上一轮的 Sparkle 接线（`src/updater.rs`、
    `scripts/fetch-sparkle.sh`、appcast 脚本），**待清理移除**。
12. **日志**（`install_logging`，`src/main.rs`）：引擎的 `log::*` 由壳自己接上——
    nsh 只在它自己的 runner 里装 logger，嵌入式宿主不装就全静默（模块加载失败也只
    是白屏）。装完后两类输出：终端（`RUST_LOG` 优先，否则警告与错误；开发构建额外
    放开 info）与滚动文件 `~/Library/Application Support/dev.pally.app/logs/app.log`
    （5 MiB 滚动，留 3 份）——从 Finder 双击启动时没有终端，那份文件是唯一现场。
    首方模块的 app id 由 `build.rs` 从 `shared/ui/nsh.json` 读入 `PALLY_APP_ID`。

风险等级、参数哈希、任务状态全部由 `pally` CLI 决定；壳只展示事实、收集决定。
CLI 未运行时菜单项会弹「先启动 `pally serve`」。

## 命令

```bash
pally serve &            # 先起本地 IPC（另一个终端）
cargo build              # 开发构建（build.rs 会先跑 nsh build shared/ui）
cargo run                # 直接跑（窗口）
./make-app.sh release    # 包成 build/Pally.app（二进制已内嵌模块）

# 界面热更新（改 TSX 不用重编壳）：
# 终端 A：cd shared/ui && nsh dev --server-only     # 打印 ws://127.0.0.1:8790/ws
# 终端 B：cargo run --features dev-ui               # PALLY_DEV_UI 可指定别的 ws 地址
PALLY_DEV_UI=1 cargo run --features dev-ui

# 无 GUI 环境下验证桥的 IPC 流量（--assert 供本地门禁用）
./scripts/observe-bridge.sh --assert

# 发布：签名 + 公证（需要 Apple Developer 证书；不引入第三方更新框架）
PALLY_CODESIGN_IDENTITY="Developer ID Application: …" ./scripts/release.sh
```

前置：`nsh` CLI 在 PATH 上（`curl -fsSL https://nsh.dev/install.sh | NSH_VERSION=v$(cat .nsh-version) sh`，
单一真源是仓库根 `.nsh-version`，见
[docs/TECH_STACK.md](../../docs/TECH_STACK.md) §7）。macOS 14+。

`--features dev-ui` 只用于迭代界面：窗口、菜单、能力集与包体由 nsh 的开发宿主
决定，不用于生产。改 `shared/ui` 的 TSX 后必须重新 `cargo build`：模块是
`include_bytes!` 进二进制的，只跑 `nsh build` 不会更新壳。

## 边界（不得违反）

1. 壳里零业务逻辑：风险等级 / 该不该执行 / 任务状态由 `pally` CLI 决定。
2. 能力授予只收不放：`shared/host-capabilities.json` 是上限，UI 声明再多也拿不到；
   loopback 网络永不授予。
3. 高危界面（审批、密钥、二次认证）只由 `panels.rs` 的原生组件渲染，不走 TSX
   模块；`approval.*` / `grant.*` / `device.*` 永不授予 TSX 模块。
4. Windows / Linux 后端在各自本机构建（见
   [docs/TECH_STACK.md](../../docs/TECH_STACK.md) §2），本 crate 仅锁 macOS
   （`nsh-platform-macos` 其余平台为空实现）。
