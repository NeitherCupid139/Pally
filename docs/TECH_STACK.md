# TECH_STACK — 各端技术选型

| 字段 | 值 |
| --- | --- |
| 文档编号 | PALLY-TECH-STACK |
| 状态 | 生效 |
| 负责 | 每一端到底用什么技术写：语言、框架、库、产物、版本锁定点 |
| 不负责 | 结构关系（`ARCHITECTURE.md`）；选型理由（`docs/adr/`）；构建与部署步骤（`DEPLOYMENT.md`） |
| 上游 | `PRD.md` §11；ADR-0002、ADR-0003、ADR-0006 |
| 下游 | `AGENT_RUNTIME.md`（运行时落地）、`DEPLOYMENT.md`（构建与部署）、`ROADMAP.md` |

> 本文只列事实（语言、框架、库、产物）。

---

## 0. 总表

| 端 | 目录 | 语言 | 关键依赖 | 产物 |
| --- | --- | --- | --- | --- |
| CLI / 运行时 | `apps/cli` | Rust | `octet-*` + Tokio + Axum + SQLite | `pally` 二进制 |
| 桌面壳 | `apps/desktop` | Rust | `nsh-platform-macos` | `pally-desktop` 二进制；`make-app.sh` 产出 `Pally.app` |
| iOS 壳 | `apps/mobile`（iOS） | Swift | `NativeShell.xcframework` | `.app`（模拟器）、签名 `.ipa` |
| Android 壳 | `apps/mobile`（Android，未建） | Kotlin / Java | `nsh.aar` | 签名 `.apk` |
| Web 壳 | `apps/web`（未建） | TS + HTML | NSH（[Native Shell](https://nsh.dev/)）web runtime（wasm） | 静态站 |
| 共享 UI | `shared/ui` | TSX（Tailwind 类） | `nsh`、`nsh/*` | `bundle.nshc`（字节码）+ `bundle.js` |
| 组件库 | `shared/components` | TSX | `nsh`、`nsh/base`（图标为生成数据，无图标库依赖） | 源码直接 import（`shared/ui` / `apps/gallery`） |
| 组件画廊 | `apps/gallery` | TSX | `shared/components` | `bundle.nshc`（开发用，编进桌面 / iOS 二进制） |
| 中转服务 | `apps/server` | TypeScript | Hono + Workers + Durable Objects | Worker（D1 已绑；R2 / KV 未绑） |

---

## 1. CLI / 运行时（`apps/cli`）

**语言**：Rust（`edition 2021`，`rust-version = "1.78"`）

### 1.1 核心依赖：`octet` 运行时

`octet`（[skaft-software/octet](https://github.com/skaft-software/octet)）是一个 **library-first 的 Rust agent runtime**：
`octet-ai` 提供 provider 抽象与协议实现，`octet-agent` 在其上提供 Agent Loop、工具契约、effect 策略与会话。
**未发布到 crates.io**，以 git tag `v=0.10.4`（commit `fc3a6570`）锁定。

| crate | 我们用它做什么 | 状态 |
| --- | --- | --- |
| `octet-agent` | Agent Loop：`Agent` / `Run` / `AgentEvent`、工具批次、取消与 steering、`Session` 持久化、`EffectBroker` | **直接依赖** `v0.10.4`（git tag） |
| `octet-ai` | Provider 抽象：`AiClient`、`ModelCatalog`、`Endpoint`、消息/流式/tool-schema 类型；Anthropic + OpenAI 兼容 + `FauxProvider` | **直接依赖** `v0.10.4`（git tag） |

上游历史：`rpi-*`（`rpi-agent` / `rpi-ai` / `rpi-tools` / `rpi-harness` / `rpi-extensions` 等九个 crate）
曾是底座，已按 ADR-0046 全部移除；本文其它章节若提到「运行时」均指 `octet`。

| 能力 | 现在由谁承担 | 说明 |
| --- | --- | --- |
| Agent Loop | `octet-agent` | 工具结果按调用顺序 emit、每轮恰好一次 `TurnFinished`、截断的 tool call 不留悬挂结果 |
| Provider / 模型目录 | `octet-ai` | Key 每次从 `secret/` 取，不进 provider 状态 |
| 会话持久化 | `octet-agent::Session` | JSONL；Pally 的 role+text transcript 另存侧车 `<task>.transcript.jsonl` |
| 内建工具 | **Pally 自研** `src/tools/builtin.rs` | `read`/`write`/`edit`/`bash`/`grep`/`find`/`ls`；经准入钩子判定 + `Executor::execute_admitted` 记账（ADR-0047） |
| Pally Kit / 准入钩子 | **Pally 自研** `src/loop/kit.rs` | `todo`/`goal`/`plan_mode_*`/`ask_user` 与 `PolicyHook`（放行执行点，ADR-0047） |
| 原生委派运行时 | `octet-agent::delegation` | `enable_v2_delegation` 六协作工具；子代理模型 = 父任务模型（ADR-0047） |
| 插件宿主（cdylib） | **已下线** | `rpi-extensions` / `rpi-mcp-adapter` 与六个官方插件一并移除（ADR-0046）；MCP 走 Pally 自研客户端 |
| 子进程扩展宿主 | **不启用** | octet 自带的子进程扩展机制未接（Kit 走 in-process `ToolRunner` 同管线）；能力扩展只有 MCP（ADR-0012） |

> 版本以 `apps/cli/Cargo.toml` 声明为准，解析结果见根 `Cargo.lock`。`octet-*` 的 API 只允许出现在
> `src/loop/`，见 `ARCHITECTURE.md` §1.1 与 ADR-0046。
> **产品级插件机制已下线**（ADR-0014）：能力扩展只走 MCP（ADR-0012）。

### 1.2 为什么用 octet 而不是从零写

- **它已经把 agent loop 的硬不变量做对了**：工具结果按调用顺序 emit、`MessageEnd` 恰好一次、
  被截断的 tool call 不会留下无结果的悬挂调用。
- **唯一 LLM 边界是 `StreamFn`**，其余只认 `AgentMessage`，所以换 provider / 测试替身 / 录制的 transcript 可互换。
- **崩溃恢复是内建的**：session 是树 + JSONL per-frame 进度，崩溃后从最后提交帧恢复，而不是重放整轮。
  这正是我们「重启不盲目重放未知副作用」需要的底座。
- **工具契约足够薄**：`Tool`（`definition` / `effect` / `execute`）让我们把每个工具包成 `ToolRunner` 后再交给 `Executor`，策略前置、幂等键与审计仍在我们这一侧。

### 1.3 我们自己写、**不交给运行时** 的部分

| 组件 | 为什么不复用 |
| --- | --- |
| **Task 状态机** | 运行时的会话不是任务状态机；我们需要 `queued→running→waiting_approval→…` 与审批闸门 |
| **Policy Engine** | 风险分级 R0–R3 必须确定性、可审计，不能由模型或框架决定 |
| **Approval Service** | 参数哈希绑定 + 过期 + 二次认证，运行时无此概念 |
| **Secret Store** | OS Keychain 封装与轮换 |
| **Connector Host** | 外部连接器的最小权限、路径/Schema 校验 |
| **Federation** | 跨 Bot 信封、验签、防重放 |
| **Task Store** | 任务表、事件表、审计表（SQLite），与 session JSONL 分开 |

> 这条边界与 ADR-0046 的判定一致：**换掉运行时只需重写 `loop/`**，任务状态机与 Policy Engine 不改。

### 1.4 其他依赖

| 用途 | 选型 |
| --- | --- |
| 异步运行时 | `tokio`（`rt-multi-thread`、`macros`、`sync`、`time`、`fs`、`process`、`io-util`、`net`）+ `tokio-util`（`rt`） |
| HTTP / WS 服务 | `axum` 0.7（`json`、`tokio`、`http1`、`ws`）+ `tower` 0.5、`http-body-util`；本地 IPC 用 HTTP over loopback |
| 出站 HTTP / WSS | `reqwest` 0.12（`rustls-tls`）+ `tokio-tungstenite` 0.29（`rustls-tls-native-roots`，Relay 出站 + agent-browser 观察面的会话截屏流客户端，ADR-0029） |
| 邮件协议（第三方连接器） | `imap` 2.4（`--no-default-features`，收件箱 / XOAUTH2）+ 最小 SMTP 客户端；`imap-proto` 0.10 由 `vendor/imap-proto` 本地补丁（只去掉 nom 宏尾分号，避开 future-incompat，`[patch.crates-io]` 见根 `Cargo.toml`）；TLS 用 `rustls` 0.23（`ring`）+ `rustls-native-certs` 0.8（系统根证书），不引 `native-tls` / OpenSSL |
| 存储 | `rusqlite`（bundled）；迁移用手写 SQL + `PRAGMA user_version` |
| 序列化 | `serde` + `serde_json` + `schemars`（版本化 JSON Schema） |
| 参数校验 | `jsonschema` |
| 可观测 | `tracing` + `tracing-subscriber`（结构化日志，脱敏层在前） |
| 密钥 | `keyring` 3（apple-native / windows-native / sync-secret-service） |
| 加密 / 签名 | `ed25519-dalek`（签名）、`x25519-dalek` + `hkdf` + `aes-gcm`（Federation 与帧体端到端） |
| 票据 / 摘要 | `hmac` + `sha2` + `hex` + `base64` |
| 错误 | `thiserror`（库内）+ `anyhow`（二进制边界） |
| CLI 解析 | `clap`（derive） |
| 配置 | `toml`（`config.toml` 持久化模型选择等）+ `uuid` + `chrono` |
| 网络探测 | `stun_codec` 0.3 + `bytecodec` 0.4、`socket2` 0.6、`libc` 0.2（NAT 映射探测） |
| 异步 trait / 流 | `async-trait` 0.1、`futures` 0.3 |
| Craft（ADR-0037） | **无编译依赖**：产物是模型直接写出的网页（HTML + 样式 / 脚本），不做 TSX 转译、也不引入编译器。代码里仍留着上一轮的 `nsh-bundler` `=0.7.0` 与 rolldown 家族回钉（`cargo update` 后要 `cargo update -p rolldown_std_utils --precise 1.2.13` 等），**待随 TSX 链路清理移除** |

### 1.5 交互形态

一个二进制，全部是**子命令式用法**（无交互式终端 UI），共享同一套 runtime 代码：

```
pally run "..."                    # 一次性任务
pally task list|show|resume|abandon|dep|schedule|graph
pally approval list|grant|deny
pally audit [task_id] [--after <seq>]
pally policy show|test
pally tool <name> <json>
pally secret set|check|clear
pally device register|list|revoke
pally model scan|use|show
pally mcp list
pally serve                        # 启动本地 IPC（供 NSH 壳连接）；--relay 连 Relay
pally relay ...                    # 直连可行性探测
pally cost ...
pally fed ...                      # Federation 身份 / 对端 / 信封
pally usage [--days N]
pally port ...                     # 数据导出 / 导入
pally contract                     # 打印 Typed Client API 契约
pally plugins                      # 产品插件状态一览（插件挂点已下线）
pally x <plugin_id> ...            # 生态扩展子命令透传
```

> `serve` 与子命令**不得复制逻辑**：都调同一组 `runtime::*` 函数。
> 完整用法见 `apps/cli/README.md`。

---

## 2. 桌面端（`apps/desktop`）

**语言**：Rust（宿主侧）

| 平台 | 后端 | 嵌入方式 | 依赖 crate |
| --- | --- | --- | --- |
| macOS（已接） | AppKit + Core Animation，CoreText | `AppView`（`NSView`） | `nsh-platform-macos` |
| Windows（未接） | Win32 + Direct2D，DirectWrite | `AppView`（子窗口） | `nsh-platform-windows` |
| Linux（未接） | GTK 4，Pango | `AppView`（GTK widget） | `nsh-platform-linux` |

要点：

- **桌面宿主是 Rust，不是 Swift/C#/Vala**。NSH 的桌面 SDK 就是 Rust crate，直接用 `cargo` 构建。
- 当前仓库只链 macOS 后端：`nsh-engine` / `nsh-platform-macos` / `nsh-base` / `nsh-extra` 精确锁 `0.7.0`，另有 `objc2` 0.6、`objc2-app-kit` 0.3.2（窗口 / 状态栏 / Dock / NSWorkspace 等 feature）、`objc2-foundation` 0.3.2、`objc2-user-notifications` 0.3.2（原生通知）、`objc2-core-foundation` 0.3.2、`dispatch2` 0.3、`serde_json` 1、`ureq` 2（`tls`，Relay 回退）、`libc` 0.2（单实例 flock）；产物预览另用 `objc2-web-kit` 0.3.2（`WKWebView`）；应用更新走平台官方渠道，不引入第三方更新框架（ADR-0028 已下线）。Windows / Linux 各自在本机构建，无交叉编译路径。GPUI 不在交付范围（ADR-0038）。
- 桌面 `AppView` 的默认能力集与限额由我们授予（`shared/host-capabilities.json`，`include_str!` 进二进制）；它加载 bundle 从应用自身资源，不走签名下载。
- 首方模块在**构建期**由 `build.rs` 调 `nsh build --release` 编译进二进制（`include_bytes!`），不运行时下载；画廊包同法内嵌，供开发菜单打开。
- 产物预览：宿主原生 `WKWebView`（独立 `NSWindow`）——文件模式只打开 `work_dir` 内 ≤ 20 MiB 的
  `.html` / `.htm`；URL 模式（ADR-0018）打开 agent 起的回环 dev server（`http` + `127.0.0.1` /
  `[::1]` + 显式端口，导航限于同 origin）；`webview` 能力仍**不授予** TSX 模块（ADR-0018）。

**宿主侧能力**：原生通知 + Dock 徽标（审批 / 任务中断 / 终态）、菜单栏托盘与关窗驻留、单实例 flock、窗口位置记忆、`openExternal` 宿主外链白名单。应用更新走平台官方渠道（签名 / 公证后分发），不引入第三方框架。移动端 iOS 的本地通知 feed（通知中心投递 + ack）已接；APNs 远端推送、后台刷新、文件选择器仍为 backlog。

---

## 3. 移动端（`apps/mobile`）

### 3.1 iOS

| 项 | 选型 |
| --- | --- |
| 宿主语言 | **Swift** |
| SDK | `NativeShell.xcframework`（0.5 起由 release asset `nsh-embed-ios.zip` 单独发行，解压到 `~/.nsh/embed/ios/`；`scripts/sync.sh` 拷入 `Frameworks/`） |
| 视图 | `NshAppView`（一个 `UIView`，可嵌任意层级） |
| 构建 | Xcode + iOS Simulator runtime；`xcodebuild`（工程由 `xcodegen` 从 `project.yml` 生成） |
| 系统下限 | iOS 15.0+（XCFramework 三个 arm64 slice：设备 / 模拟器 / Mac Catalyst） |
| 产物 | `.app`（模拟器）、签名 `.ipa`（设备 / TestFlight / App Store） |
| Debug/Release | 发行包同时提供 `NativeShellDev.xcframework`（Debug，可连 `nsh dev`）与 `NativeShell.xcframework`（Release）；本壳固定用 Release 版 |
| 模块加载 | 随包内置的 `bundle.js`（`scripts/sync.sh` 生成）；`bundle.nshc` 字节码只认构建它的运行时版本 |
| 沙箱限额 | `NshLimits`（主 app 档 384 MB / 400k 节点） |

已实现的原生侧件：高风险原生界面（`ApprovalsViewController` / `SecretsViewController` / `ConnectionViewController`，
R3 二次认证走 `LocalAuthentication`）、宿主桥 `PallyBridgeComponent`（含 `weather` / `previewArtifact`
命令，`previewArtifact` 支持文件与回环 dev server URL 两种参数）、产物预览模态 `PreviewViewController`
（原生 `WKWebView`，ADR-0018 / ADR-0018）、Layer 3 玻璃组件注册（`PallyGlassComponents`）。
尚未接入：APNs 注册与远端推送、后台刷新、文件选择器。

### 3.2 Android

| 项 | 选型 |
| --- | --- |
| 宿主语言 | **Kotlin**（或 Java） |
| SDK | `nsh.aar`（含 `libnsh.so`，`arm64-v8a` + `x86_64`，仅 64 位） |
| 视图 | `com.longbridge.nsh.NshView`（一个 `FrameLayout`） |
| 构建 | Android SDK（`platforms;android-35` + build-tools + platform-tools）+ JDK；Gradle 引入 aar |
| 系统下限 | Android 9（API 28）+ |
| 产物 | 签名 `.apk` |
| Debug/Release | `nsh-dev.aar` / `nsh.aar` |

现状：Android 壳尚未建立（`apps/mobile` 只有 iOS 工程）。

`NshView` 的关键方法（我们会用到）：`setLimits`、`setGrantedCapabilities(json)`、
`setErrorListener`、`setStorageDirectory`、`loadAssetBundle`、`registerComponent`、`destroy`。

原生侧需要自写：FCM、前台服务 / WorkManager、Keystore、BiometricPrompt、SAF 文件选择。

> 注意：NSH 打包 APK 时**不用 Gradle**（走 SDK build-tools）；但**我们的宿主壳是普通 Android 应用**，
> 仍然需要 Gradle 来管理 aar 依赖与签名。

---

## 4. Web 端（`apps/web`）

| 项 | 选型 |
| --- | --- |
| 语言 | TypeScript + HTML |
| 运行时 | NSH web runtime（`nsh.wasm` + `nsh.js`） |
| 嵌入 | `createPlayer`（页面内元素）或 `<iframe>` |
| 产物 | 静态站（`nsh package --target web`），可托管任意 CDN |
| 浏览器 | 现代浏览器，桌面与手机 |

现状：`apps/web` 目录尚未建立。

约束：Web 端**没有**系统通知、后台、安全存储、生物识别，只能降级（Web Notifications / IndexedDB / WebAuthn 尽力而为），
且必须显式标注「Web 端权限较弱」。R3 审批在 Web 端**不允许**作为唯一确认路径。

---

## 5. 共享 UI（`shared/ui`）

| 项 | 选型 |
| --- | --- |
| 语言 | TSX（TypeScript + JSX） |
| 元素 | NSH 原语：`View`、`Text`、`Scroll`、`List`、`Overlay`、`Canvas`、`Shader`、`Image`；`If` / `Each` 是全局（无需 import）。**不用 `WebView`**：产物预览由宿主原生 WKWebView 承担，模块不声明 / 不授予 `webview`（ADR-0018） |
| 基础组件 | `nsh/base`（Button / Checkbox / Radio / Switch / Dialog / Sheet / Menu / Tooltip …） |
| 组件库 | `nsh/mobile`（`TabBar` / `BackHandler` / `InputAccessoryView`；类型见 `.nsh/types/nsh/mobile.d.ts`，当前仓库未引用） |
| 业务外壳 | `shared/components`（Layer 3 液态玻璃外壳 + Kit 套件 + 图标），见 §5.1 |
| 状态 | NSH signals：`signal`、`computed`、`effect`、`batch`、`untracked`、`context` |
| 样式 | Tailwind 类名，**由 NSH 原生解析**（非浏览器 CSS 引擎）；设计令牌在 `shared/ui/src/theme.ts` 与 `shared/components/src/kit/tokens.ts` |
| 模块 API | 实际引用：`nsh`（元素、signals、`Clipboard`、`Storage`、`keymap`、`windowSize`、`platform`、`nativeComponent`）、`nsh/base`、`nsh/desktop`、`nsh/test`；`shared/components` 另引 `nsh/native` 与 `nsh/device`（`.nsh/types` 未生成这两个子路径的声明） |
| 产物 | `bundle.nshc`（字节码）+ `bundle.js` + `.map` + `capabilities.json` + `assets/`；生产入口 `App.tsx`，`nsh run ui` 用 `DevApp.tsx`（独立引入 `src/mock-bridge.tsx`，不进生产 bundle） |

**禁止**：`react`、`react-dom`、DOM API、`localStorage`、任何浏览器专有对象。
**类型来源**：`.nsh/types`（由 NSH 从自身 Rust 源码生成；`nsh` 侧）+ 契约 v1 的类型以 `apps/cli/src/api/` 为唯一真源（`pally contract` 输出的 TS 骨架，壳侧不得手写同名类型）。

平台差异表达（唯一允许的写法）：

```tsx
<View
	ios={{ paddingTop: 0 }}
	android={{ paddingTop: 24 }}
	desktop={{ padding: 16 }}
/>;
Platform.select({ ios: "a", android: "b", desktop: "c" });
```

### 5.1 组件库与画廊

| 目录 | 内容 |
| --- | --- |
| `shared/components/src/` | 液态玻璃外壳（`GlassSurface` / `GlassPanel` / `GlassBar` / `Toolbar` / `GlassButton` / `GlassMenu` / `GlassSidebar` / `GlassSwitch` / `GlassPopover` / `GlassSheet` / `GlassSegmentedControl` / `GlassSearchField`）、`native.tsx` 原生适配层、`tokens.ts` |
| `shared/components/src/kit/` | Kit 组件套件（按钮 / 控件 / 表单 / 导航 / 浮层 / 反馈 / 图表 / 地图 / 日期时间 / 色板 / 机器人卡片 + 自有 `tokens.ts`） |
| `shared/components/src/icons*.ts` | 图标：lucide 1.62.0 全量字形（`icons-data.ts`）、实际用到子集（`icons-used.ts`）、品牌图标、`sf-symbols.ts` 白名单；`Icons` 组件按平台分流（苹果 SF Symbol / 其它画 lucide） |
| `apps/gallery` | 组件画廊：Fumadocs 文档站版式（侧栏 + 文档面板），开发用；`nsh run` 独立打开，桌面 / iOS 编进二进制由开发菜单打开；不进生产路径 |

图标数据是**生成物**：`shared/components/gen-icons.mjs` 把 lucide 字形折成 SVG path 字符串
（NSH 没有 SVG 元素，也不允许引第二个 JS 运行时）；`--used` 扫两个 app 源码产出子集表。

---

## 6. 中转服务（`apps/server`）

| 项 | 选型 |
| --- | --- |
| 运行时 | Cloudflare Workers |
| 框架 | **HonoJS** 4（TypeScript，轻量、Workers 原生） |
| 实时 | Durable Objects（每设备一个反向隧道，仅转发加密帧 + 限额 + 背压） |
| 关系数据 | D1（`schema.sql`：`devices` 设备元数据 + `kv` 单行实例密钥） |
| 对象 | R2（文件对象）——**未绑定** |
| 缓存 / 非强一致配置 | KV——**未绑定** |
| 鉴权 | 设备注册 / 公钥 / 心跳 / 撤销 + 短期连接票据（`tk1.<payload>.<hmac>`，HMAC-SHA256，TTL 15 分钟）；唯一无鉴权端点是 `POST /v1/auth/ticket` |
| 计费 / 订阅 | 已实现：Dodo 托管收银台跳转（`GET /api/billing/checkout`）+ webhook 验签幂等落库 + D1 权益表（`billing_entitlements`）；`GET /api/billing/entitlements` 用 Better Auth Bearer 会话鉴权，CLI 侧只消费权益做配额闸门（ADR-0016），不调用动钱端点 |
| 语言工具链 | TypeScript 5 + `wrangler` 4（`wrangler types` 生成 workerd 运行时与绑定类型）+ `tsc --noEmit` 做类型检查 |

**明确不做**：任务语义、审批判定、策略求值、会话正文落盘、模型 Key 存储。

---

## 7. 工具链与版本锁定

| 工具 | 用途 | 锁定方式 |
| --- | --- | --- |
| `nsh` CLI | 构建/运行/打包/签名 TSX 与 Rust app；iOS 嵌入 SDK 由同版本 release 的 `nsh-embed-ios.zip` 提供（`nsh component add ios` 只装运行器） | 锁 `nsh` 版本（`0.7.0`，官方 `longbridge/nsh` 预编译发行包，`curl -fsSL https://nsh.dev/install.sh | sh`）；版本号单一真源为根目录 `.nsh-version`，`apps/desktop/Cargo.toml` 的 `nsh-engine` / `nsh-platform-macos` / `nsh-base` / `nsh-extra` 与 `apps/cli/Cargo.toml` 的 `nsh-bundler` / `nsh-core` / `nsh-base` 用精确版本 `=0.7.0`（严格相等，不等即构建失败，见 `TECH_STACK.md` §7）。Craft 产物是模型现写的网页，不需要 TSX 编译（ADR-0037）；代码里的 `nsh-bundler` 依赖待清理 |
| Rust toolchain | CLI 与桌面壳 | `rust-toolchain.toml`（`stable` + `rustfmt` + `clippy`） |
| Cargo 依赖 | `octet-*`、`tokio`、`axum` 等 | 根 `Cargo.lock`（workspace 单一锁）提交入库；`apps/cli/Cargo.lock` 是残留的单 crate 锁、与依赖树不一致，不作为解析依据 |
| Bun / 包管理 | `apps/server`（`shared/ui`、`apps/gallery` 无 `package.json`，依赖由 NSH 工具链与 `.nsh/` 类型提供） | Bun 1.4；`apps/server/bun.lock` 提交入库 |
| `xcodegen` | iOS 壳的 Xcode 工程生成 | `apps/mobile/project.yml` 入库；`.xcodeproj` 生成不入库 |
| Xcode | iOS 构建 | 本地 Xcode 大版本按约定记录、各机保持一致 |
| Android SDK / JDK | Android 构建 | 目标 `compileSdk 35` + 固定 JDK 大版本；**未落地**（Android 壳未建） |
| Cloudflare | Worker / DO / D1 / R2 / KV | `wrangler.toml` 提交入库 |

**跨端校验（静态检查，非测试）**：`nsh check`（类型与类名校验）、`cargo clippy`、`cargo check`、
`tsc --noEmit`。这些是编译期/静态检查，不进运行时。
