# apps/mobile —— Pally 移动宿主壳（iOS）

ROADMAP **P0.10 + P0.11**（iOS 半边）。Swift + UIKit：主界面嵌入
[`NativeShell.xcframework`](https://nsh.dev/docs/ios.md) 的 `NshAppView`，
另以**宿主原生组件**提供高风险界面。**零业务逻辑**。
（Android 壳按 `docs/SPEC-TECH-STACK.md` §3.2 后置。）

## 它做什么

1. `HomeViewController` 全屏嵌入 `NshAppView`，转发状态栏三件套；
   导航栏提供三个**原生**入口：「审批」/「密钥」（P0.11）与「连接」（P0.12）。
2. 启动时授予**最小能力集**：只放行 `images.unsplash.com` 的网络请求，
   clipboard / webview / statusBar 一律不授，**loopback 网络绝不授**
   （否则模块可能摸到本地 IPC）。必须与
   `apps/desktop/src/main.rs` 的 `GRANTED` 保持一致（ADR-0003：默认最小集）。
3. 从 mainBundle 的 `nsh/` 目录加载首方模块 —— **随包内置，不走签名下载**
   （P0 只跑首方随包模块，ROADMAP §1.3）。
4. **原生高风险界面**（P0.11，不经 TSX 沙箱）：
   - `ApprovalsViewController`（导航栏「审批」）：待审批列表，逐条强确认；
     R3 二次认证用设备原生认证（Face ID / Touch ID / 锁屏密码，
     LocalAuthentication），CLI 只在 R3 时要求它存在。
   - `SecretsViewController`（导航栏「密钥」）：原生安全输入保存 / 清除
     模型 API Key；状态只显示「已配置 + 长度 + 后端」，永不回显明文。
   - `IPCClient`：只连 `pally serve`；**鉴权走短期连接票据**（P0.12）——
     「连接」页填入 `pally device register` 发的 device_id / device_secret，
     客户端自动换约 15 分钟的票据并缓存；撤销后旧票据即刻失效。
     真机跨网可达性受 P0 loopback 限制，跨设备中继是 P1.2 的 Relay；
     `approval.*` / `secret.set` / `secret.clear` 带 `x-pally-native: 1`。
5. **宿主桥**（P0.9 联调，`PallyBridgeComponent`）：`register(component:)`
   注册到 `NshAppView`——每 2s 轮询 IPC，快照变化 `emit("snapshot", …)`；
   模块命令 `createTask` → `task/run`，`decideApproval` → 弹原生审批页，
   `modelImportScan` / `modelImportApply` → 模型配置一键导入（P0.13）。
   Tasks 页「本机任务」段显示真实任务（设计稿之外的增量，见 COMPAT C-25）。

风险等级、参数哈希、任务状态全部由 `pally` CLI 决定；壳只展示事实、收集决定。

## 构建顺序（生成物不入库）

```bash
./scripts/sync.sh      # 1. 拷 NativeShell.xcframework + nsh build shared/ui -> Pally/nsh/
xcodegen generate      # 2. 生成 Pally.xcodeproj（project.yml 入库）
xcodebuild -project Pally.xcodeproj -scheme Pally \
  -destination 'platform=iOS Simulator,name=iPhone 17' build
```

前置：`nsh` CLI 在 PATH 上（`curl -fsSL https://nsh.dev/install.sh | NSH_VERSION=v0.2.0 sh`
装到 `~/.nsh`，版本锁 0.2.0，见 `docs/SPEC-TECH-STACK.md` §7 – 发行包布局变了，
0.2.0 的 `NativeShell.xcframework` 在 `~/.nsh/embed/ios/`，不再在 Homebrew 的 `libexec`）；
另需 `xcodegen`。Xcode + iOS Simulator runtime。框架最低 iOS 15.0。

## 已知取舍

- **加载 `bundle.js`（源码）而非 `bundle.nshc`（字节码）**：字节码只认构建它的
  运行时版本（`BYTECODE_VERSION`）。等壳与 `nsh` CLI 锁同一发行包后再切换，
  换来更快的启动。
- **只链 Release 版框架**：`NativeShellDev.xcframework`（可连 `nsh dev` 热更新）
  留给 P0.9 联调阶段，用两个 configuration 分别链接。
- **IPC 端点进 UserDefaults**：原生界面直连本机 `pally serve`；设备凭据与短期票据
  也存 UserDefaults（`pally.device.ticket` + 到期时间）。真机跨网可达性受 P0 loopback 限制，
  跨设备中继是 P1.2 的 Relay。

## 边界（不得违反）

1. 壳里零业务逻辑：风险等级 / 该不该执行 / 任务状态由 `pally` CLI 决定。
2. 能力授予只收不放：`grantCapabilities` 是上限，UI 声明再多也拿不到；
   loopback 网络永不授予。
3. 高危界面（审批、密钥、R3 二次认证）只由本壳原生组件渲染
   （P0.11：`ApprovalsViewController` / `SecretsViewController`），不走 TSX 模块；
   `approval.*` / `grant.*` / `device.*` 永不授予 TSX 模块。
