# apps/mobile —— Pally 移动宿主壳（iOS）

Swift + UIKit。主界面嵌入 NSH（[https://nsh.dev/](https://nsh.dev/)）的
`NativeShell.xcframework` 中 `NshAppView`，高风险界面由宿主原生组件提供。
**零业务逻辑**：风险等级、参数哈希、任务状态、审批判定全部在 `apps/cli` 的
`pally`。对应 ROADMAP P0.10（嵌入）与 P0.11（原生高风险界面）。Android 壳
尚未建立，选型见 [docs/TECH_STACK.md](../../docs/TECH_STACK.md) §3.2。

## 它做什么

1. **嵌入与入口**：`HomeViewController` 把 `NshAppView` 贴安全区铺满主界面，
   并转发状态栏样式 / 隐藏 / 动画三件套。导航栏右侧四个**原生**入口：
   「组件」（组件画廊）/「连接」（IPC 与设备凭据）/「密钥」/「审批」。
   窗口生命周期由 `SceneDelegate` 承担（`project.yml` 声明
   `UIApplicationSceneManifest`），`AppDelegate` 只做进程级回调。
2. **能力授予**：启动时读包资源里的 `host-capabilities.json`（由
   `scripts/sync.sh` 从 `shared/host-capabilities.json` 拷入，与桌面壳同源）。
   当前授予集只有 `clipboard`（消息「复制」）与
   `network.hosts: ["images.unsplash.com", "tile.openstreetmap.org"]`（后者为地图底图，
   ADR-0022）；webview / statusBar 不授，
   **loopback 网络绝不授**。UI 声明再多也拿不到授予集之外的能力。
3. **模块加载**：从 mainBundle 的 `nsh/` 目录加载 `bundle.js`（源码，随包内置，
   不走签名下载），沙箱限额 `NshLimits(memoryMB: 384, maxNodes: 400_000)`。
   `TrustedPackages` 在 `Application Support/Pally/packages/` 里找到验签通过的
   `.nshpkg` 时优先 `app.run(pkg)`；无包 / 验签失败 / 无信任根回退内置模块。
   信任材料与吊销策略见 [Trust/README.md](Trust/README.md)。
4. **原生高风险界面**（不经 TSX 沙箱）：
   - 「审批」`ApprovalsViewController`：待审批列表逐条强确认，展示 action /
     resource / 风险等级 / 参数哈希 / 剩余有效期；`requiresSecondFactor` 为真时
     走 `LAContext.deviceOwnerAuthentication`（Face ID / Touch ID / 锁屏密码），
     设备没有锁屏密码时退回安全输入框，并如实提示 CLI 会拒绝缺二次认证的 R3
     批准。决定经 `POST /v1/approval/decide`。
   - 「密钥」`SecretsViewController`：`GET /v1/secret/status` 只显示
     「已配置 + 长度 + 后端」或「未配置」，输入用原生安全输入框，永不回显明文；
     保存走 `POST /v1/secret/set`，清除走 `secret.clear`（清除前确认）。
   - 「连接」`ConnectionViewController`：粘贴 Mac Pally 创建的 `pally://pair/…` 邀请；
     领取后设备密钥与 E2E 根保存在 Keychain，Relay base / agent 仅为路由信息。
     旧版手动连接配置仍可用。
   - `DevicePairingImporter`：向 HTTPS Relay 领取一次性邀请（5 分钟有效）；链接 fragment
     中的解密密钥不发给服务器，D1 只保存邀请 id 哈希、密文和必要元数据，不存解密密钥或
     设备凭据明文。设备密钥与 E2E 根用 `kSecAttrAccessibleWhenUnlockedThisDeviceOnly`
     存入 Keychain。
   - `IPCClient`：设备凭据换取**短期连接票据**（`POST /v1/auth/ticket`，约 15 分钟，
     并发请求单飞换票）；票据只保存在内存。Relay 请求体与 `x-pally-token-enc` 中的
     票据均以 AES-GCM 端到端加密，本机 agent 解密后才把票据传给 CLI；新配对不分享
     owner token。`approval.*` / `secret.set` / `secret.clear` 请求带 `x-pally-native: 1`。
5. **宿主组件**（`app.register(component:)`）：
   - `PallyBridge`（`PallyBridgeComponent`）：每 2s 探测
     `GET /v1/sync/latest`，事件 id 前进才拉快照，变化时
     `emit("snapshot", JSON 字符串)`；空闲但探测成功时 `emit("heartbeat", …)`；
     命令与桌面桥同形：`createTask`（`POST /v1/task/chat`，分组由 CLI 判定）、
     `modelImportScan`、`modelImportApply`、`decideApproval`、`cancelTask`、
     `clearSession`、`steerTask`、`taskDetail`、`suggestDecide`、`fedMarkRead`、`fedShare`、
     `connectorConnect`、`connectorDisconnect`；回推 `modelImports` /
     `modelImportDone` / `taskDetail` / `suggestDecided` / `connectorResult` / `sessionCleared` /
     `fedShareResult`。
     批准 / 拒绝由应用内 Kit 审批弹窗采集（ADR-0035）：`decideApproval { id, approved, secondFactor? }`
     转发 `/v1/approval/decide`，结果经 `approvalDecision` 回模块；首页「审批」入口仍是原生 `ApprovalsViewController`。
   - `PallyProminentGlassButton`：composer 发送键的 prominent 玻璃；iOS 26 以下
     返回空视图，模块按能力探针回退 TSX。
   - `PallyComponents`：Layer 3 玻璃外壳 `PallyGlassSurface` /
     `PallyGlassButton` / `PallyGlassSegmented` / `PallySearchField` /
     `PallySFSymbol` 与能力探针 `PallyComponentsCapability`。

风险等级、参数哈希、任务状态全部由 `pally` CLI 决定；壳只展示事实、收集决定。

## 构建顺序（生成物不入库）

```bash
./scripts/sync.sh      # 1. 拷 NativeShell.xcframework + nsh build shared/ui -> Pally/nsh/
                       #    并编出 Pally/nsh-gallery/、拷贝 host-capabilities.json
xcodegen generate      # 2. 生成 Pally.xcodeproj（project.yml 入库）
xcodebuild -project Pally.xcodeproj -scheme Pally \
  -destination 'platform=iOS Simulator,name=iPhone 17' build
```

前置：`nsh` CLI 在 PATH 上（`curl -fsSL https://nsh.dev/install.sh | NSH_VERSION=v$(cat .nsh-version) sh`
装到 `~/.nsh`，版本以仓库根 `.nsh-version` 为准）；iOS 嵌入 SDK 另取同版本
release 的 `nsh-embed-ios.zip`，解压到 `~/.nsh/embed/ios/`（`nsh component add ios`
只装运行器，不含 `NativeShell.xcframework`）；另需 `xcodegen`、Xcode + iOS Simulator runtime。
框架最低 iOS 15.0。`scripts/sync.sh` 支持 `PALLY_NSH_EMBED` 指定 embed 目录，
找不到 `~/.nsh/embed/ios` 时回落 Homebrew 的 `libexec/embed/ios`。

## 测试

`PallyUITests` 是 13 项 XCUITest（`project.yml` 的 `PallyUITests` target）：

```bash
xcodebuild test -project Pally.xcodeproj -scheme Pally \
  -destination 'platform=iOS Simulator,name=iPhone 17'
```

首屏截图用例（`testCaptureFirstScreen`）把截图作为 `XCTAttachment` 随测试结果
存档；`LiveApprovalTests` / `LiveChatTests` / `LiveTaskDetailTests` 需要运行中的
`pally serve` 与设备凭据，探测不到 `/v1/health` 时 `XCTSkip`，只把「CLI 可用却
读不到数据」判为失败。

## 已知取舍

- **加载 `bundle.js`（源码）而非 `bundle.nshc`（字节码）**：字节码只认构建它的
  运行时版本（`BYTECODE_VERSION`）；壳与 `nsh` CLI 锁同一发行包后再切换，
  换来更快的启动。
- **只链 Release 版框架**：`project.yml` 只引用
  `Frameworks/NativeShell.xcframework`，`NativeShellDev.xcframework`（可连
  `nsh dev` 热更新）尚未接入。
- **连接信息分级存储**：Relay 基址与 agent 路由 id 在 UserDefaults；设备密钥、E2E 根与
  旧版 Relay token 在 ThisDeviceOnly Keychain；短期连接票据仅驻留内存。跨网访问通过
  Relay，新配对设备的请求体和设备票据均端到端加密。

## 边界（不得违反）

1. 壳里零业务逻辑：风险等级 / 该不该执行 / 任务状态由 `pally` CLI 决定。
2. 能力授予只收不放：`shared/host-capabilities.json` 是上限；loopback 网络永不授予。
3. 密钥等高危界面只由本壳原生组件渲染（`SecretsViewController`），不走 TSX 模块；
   审批的确认交互是 ADR-0035 的例外（应用内 Kit 弹窗采集、`decideApproval` 意图转发，
   风险与放行仍在 CLI）。`approval.*` / `grant.*` / `device.*` 仍不授予 TSX 模块。
