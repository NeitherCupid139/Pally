# TECH_STACK — 各端技术选型

| 字段 | 值 |
| --- | --- |
| 文档版本 | v0.3.4-draft |
| 状态 | 草案（选型已定，版本待锁） |
| 首次成文 | 2026-10-22 |
| 最近更新 | 2026-11-01 |
| 上游依据 | `PRD.md` v0.10.0-draft §11、`ARCHITECTURE.md` v0.12.0-draft §1–§3、ADR-0002、ADR-0003、ADR-0006 |
| 下游文档 | `ROADMAP.md`（P0.0 技术栈锁定）、`AGENT_RUNTIME.md`（运行时落地）、`DEPLOYMENT.md`（构建与部署） |

> 本文回答一个问题：**每一端到底用什么技术写的。**
> 结构关系见 `ARCHITECTURE.md`；为什么这样选见 `docs/adr/`。本文只列事实（语言、框架、库、产物）。

---

## 0. 总表

| 端 | 目录 | 语言 | 关键依赖 | 产物 |
| --- | --- | --- | --- | --- |
| CLI / 运行时 | `apps/cli` | Rust | `rpi-*` + Tokio + Axum + SQLite | `pally` 二进制 |
| 桌面壳 | `apps/desktop` | Rust | `nsh-platform-{macos,windows,linux}` | `.app` / `.zip` / `.tar.gz` |
| iOS 壳 | `apps/mobile`（iOS） | Swift | `NativeShell.xcframework` | `.ipa` |
| Android 壳 | `apps/mobile`（Android） | Kotlin / Java | `nsh.aar` | `.apk` |
| Web 壳 | `apps/web` | TS + HTML | NSH web runtime（wasm） | 静态站 |
| 共享 UI | `shared/ui` | TSX + Tailwind v4 | `nsh`、`nsh/*` | `bundle.nshc` |
| 中转服务 | `apps/server` | TypeScript | Hono + Workers + Durable Objects | Worker + D1/R2/KV |

> 设计原型 `apps/design`（React 19 + Vite）已完成使命、2026-10-23 移除；
> 交付 UI 只有 `shared/ui` 的 NSH TSX（溯源走 git 历史）。

---

## 1. CLI / 运行时（`apps/cli`）

**语言**：Rust（edition 2021+，MSRV ≥ 1.78）

### 1.1 核心依赖：`rpi` 系列 crate

`rpi` 是一个 **library-first 的 Rust agent runtime**（[pi-rust](https://github.com/bigfish1913/pi-rust)），
九个 crate 单一版本发布，依赖方向单向：`rpi-telemetry → rpi-ai → rpi-agent → rpi-tools → rpi-harness`。

上游九个 crate 与本项目的关系：

| crate | 我们用它做什么 | 状态 |
| --- | --- | --- |
| `rpi-agent` | Agent Loop：`AgentTool` trait、事件、hooks、队列、取消 | **直接依赖** |
| `rpi-ai` | Provider 抽象：`StreamFn`、消息/流式/tool-schema 类型；Anthropic + OpenAI 兼容 + `faux` | **直接依赖** |
| `rpi-tools` | 内建 `read`/`write`/`edit`/`bash`/`grep`/`find`/`ls` + `ExecutionEnv` 接缝 | **直接依赖** |
| `rpi-harness` | Session tree、JSONL 持久化、compaction、崩溃恢复、run loop | **直接依赖** |
| `rpi-telemetry` | span / event 契约（默认 no-op，可选接入） | 传递依赖（经 `rpi-ai`） |
| `rpi-plugin-sdk` | `#[repr(C)]` 插件 ABI，跨编译器版本稳定 | 传递依赖（经 `rpi-tools`） |
| `rpi-tui` | 终端 UI 原语：组件、布局、编辑器、transcript | 不采用（CLI 只有子命令用法，无 TUI） |
| `rpi-cli` | 上游 CLI 脚手架 | 不采用（我们自建 `pally` 子命令） |
| `rpi-extensions` | 宿主侧插件加载器 + 异步跨 ABI 桥 | **直接依赖**（铁律 10 复用优先：规划模式 / 目标跟踪 / 会话待办等 agent 行为经 `loop/` 接入；`<data_dir>/plugins` 动态工具插件也走它）。**产品级 / 商业插件不走它**——见 ADR-0014（编译期 crate 边界，`pally::plugin`） |

> 当前锁定版本 `0.7.1`（见 `apps/cli/Cargo.lock`）。`rpi-*` 的 API 只允许出现在 `src/loop/`，
> 见 `ARCHITECTURE.md` §1.1 与 ADR-0006。

### 1.2 为什么用 rpi 而不是从零写

- **它已经把 agent loop 的硬不变量做对了**：工具结果按调用顺序 emit、`MessageEnd` 恰好一次、
  被截断的 tool call 不会留下无结果的悬挂调用。
- **唯一 LLM 边界是 `StreamFn`**，其余只认 `AgentMessage`，所以换 provider / 测试替身 / 录制的 transcript 可互换。
- **崩溃恢复是内建的**：session 是树 + JSONL per-frame 进度，崩溃后从最后提交帧恢复，而不是重放整轮。
  这正是我们「重启不盲目重放未知副作用」需要的底座。
- **`ExecutionEnv` 接缝**让我们能把工具执行替换为受控实现（沙箱化、幂等键、策略前置）。

### 1.3 我们自己写、**不交给 rpi** 的部分

| 组件 | 为什么不复用 |
| --- | --- |
| **Task 状态机** | rpi 的 session 树不是任务状态机；我们需要 `queued→running→waiting_approval→…` 与审批闸门 |
| **Policy Engine** | 风险分级 R0–R3 必须确定性、可审计，不能由模型或框架决定 |
| **Approval Service** | 参数哈希绑定 + 过期 + 二次认证，rpi 无此概念 |
| **Secret Store** | OS Keychain 封装与轮换 |
| **Connector Host** | 外部连接器的最小权限、路径/Schema 校验 |
| **Federation** | 跨 Bot 信封、验签、防重放 |
| **Task Store** | 任务表、事件表、审计表（SQLite），与 session JSONL 分开 |

> 这条边界与 ADR-0006 的判定标准一致：**可以把 `rpi-*` 整个移除而 Agent Loop 与 Policy Engine 不改**（Adapter 层吸收）。

### 1.4 其他依赖

| 用途 | 选型 |
| --- | --- |
| 异步运行时 | `tokio`（`rt-multi-thread`、`macros`、`sync`、`time`） |
| HTTP / WS 服务 | `axum` + `tower`（本地 IPC 用 HTTP over UDS / loopback） |
| 存储 | `rusqlite`（bundled）；迁移用手写 SQL + `schema_version` |
| 序列化 | `serde` + `serde_json` + `schemars`（版本化 JSON Schema） |
| 可观测 | `tracing` + `tracing-subscriber`（结构化日志，脱敏层在前） |
| 密钥 | `keyring`（OS Keychain / Credential Manager / libsecret） |
| 加密 | `ed25519-dalek`（签名）、`x25519-dalek` + `chacha20poly1305`（Federation 端到端） |
| 错误 | `thiserror`（库内）+ `anyhow`（二进制边界） |
| CLI 解析 | `clap`（derive） |
| 哈希 | `sha2`（参数规范化哈希） |
| 配置 | `toml`（`config.toml` 持久化模型选择等）+ `uuid` + `chrono` |

### 1.5 交互形态

一个二进制，全部是**子命令式用法**（无交互式终端 UI），共享同一套 runtime 代码：

```
pally run "..."           # 一次性任务
pally task list|show      # 任务查询
pally approval list|grant|deny
pally audit               # 审计回溯
pally policy show|test
pally serve               # 启动本地 IPC 服务（供 NSH 壳连接）
```

> `serve` 与子命令**不得复制逻辑**：都调同一组 `runtime::*` 函数。
> 完整子命令清单见 `apps/cli/README.md`。

---

## 2. 桌面端（`apps/desktop`）

**语言**：Rust（宿主侧）

| 平台 | 后端 | 嵌入方式 | 依赖 crate |
| --- | --- | --- | --- |
| macOS | AppKit + Core Animation，CoreText | `AppView`（`NSView`） | `nsh-platform-macos` |
| Windows | Win32 + Direct2D，DirectWrite | `AppView`（子窗口） | `nsh-platform-windows` |
| Linux | GTK 4，Pango | `AppView`（GTK widget） | `nsh-platform-linux` |
| 可选 | GPUI | `AppView`（GPUI view） | `nsh-platform-gpui` |

要点：

- **桌面宿主是 Rust，不是 Swift/C#/Vala**。NSH 的桌面 SDK 就是 Rust crate，直接用 `cargo` 构建。
- 三个桌面后端**各自在本机构建**：Mac 上出 Mac 包、Windows 上出 Windows 包、Linux 上出 Linux 包（无交叉编译路径）。
- 桌面 `AppView` 的默认能力集与限额由我们授予；它加载 bundle 从应用自身资源，不走签名下载。
- 首方模块在**构建期**由 `build.rs` 调 `nsh build --release` 编译进二进制（`include_str!`），不运行时下载。

**还需要的宿主侧 Rust 依赖**：托盘与通知（不引入 `tauri-plugin`；用 `notify-rust` / 平台原生 crate）、
单实例（文件锁自实现）、应用更新（阶段后置）。

---

## 3. 移动端（`apps/mobile`）

### 3.1 iOS

| 项 | 选型 |
| --- | --- |
| 宿主语言 | **Swift** |
| SDK | `NativeShell.xcframework`（静态，或 `--dynamic` 动态） |
| 视图 | `NshAppView`（一个 `UIView`，可嵌任意层级） |
| 构建 | Xcode + iOS Simulator runtime；`xcodebuild`（工程由 `xcodegen` 从 `project.yml` 生成） |
| 系统下限 | iOS 15.0+（XCFramework 三个 arm64 slice：设备 / 模拟器 / Mac Catalyst） |
| 产物 | `.app`（模拟器）、签名 `.ipa`（设备 / TestFlight / App Store） |
| Debug/Release | `NativeShellDev.xcframework`（Debug，可连 `nsh dev`）/ `NativeShell.xcframework`（Release） |

原生侧需要自写：通知中心投递、APNs 注册、后台刷新、Keychain、Face ID / Touch ID、文件选择器。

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

约束：Web 端**没有**系统通知、后台、安全存储、生物识别，只能降级（Web Notifications / IndexedDB / WebAuthn 尽力而为），
且必须显式标注「Web 端权限较弱」。R3 审批在 Web 端**不允许**作为唯一确认路径。

---

## 5. 共享 UI（`shared/ui`）

| 项 | 选型 |
| --- | --- |
| 语言 | TSX（TypeScript + JSX） |
| 元素 | NSH 原语：`View`、`Text`、`Scroll`、`List`、`Input`、`NavStack`、`Overlay`、`Canvas`、`WebView`… |
| 基础组件 | `nsh/base`（Button / Checkbox / Radio / Switch / Dialog / Sheet / Menu / Tooltip …） |
| 组件库 | `nsh/ui/mobile`（移动风格，桌面也能跑） |
| 状态 | NSH signals：`signal`、`computed`、`effect`、`batch`、`untracked`、`context` |
| 样式 | Tailwind v4 类名，**由 NSH 原生解析**（非浏览器 CSS 引擎）；主题在 `nsh.json` |
| 模块 API | `nsh`、`nsh/device`、`nsh/storage`、`nsh/clipboard`、`nsh/keymap`、`nsh/desktop`、`nsh/native`、`nsh/accessibility`、`nsh/animated`、`nsh/gesture`、`nsh/ios`、`nsh/android` |
| 产物 | `bundle.nshc`（字节码）+ `bundle.js` + `.map` + `capabilities.json` + `assets/` |

**禁止**：`react`、`react-dom`、DOM API、`localStorage`、任何浏览器专有对象。
**类型来源**：`.nsh/types`（由 NSH 从 Rust 源码生成）+ 我们自己的 Typed Client API 类型（从 `apps/cli` 的 `src/api/` 导出）。

平台差异表达（唯一允许的写法）：

```tsx
<View
	ios={{ paddingTop: 0 }}
	android={{ paddingTop: 24 }}
	desktop={{ padding: 16 }}
/>;
Platform.select({ ios: "a", android: "b", desktop: "c" });
```

---

## 6. 中转服务（`apps/server`）

| 项 | 选型 |
| --- | --- |
| 运行时 | Cloudflare Workers |
| 框架 | **HonoJS**（TypeScript，轻量、Workers 原生） |
| 实时 | Durable Objects（WebSocket Relay，仅转发加密帧 + 限额 + 背压） |
| 关系数据 | D1（账户、设备、业务元数据） |
| 对象 | R2（文件对象） |
| 缓存 / 非强一致配置 | KV |
| 鉴权 | 自建账户体系；设备公钥登记与轮换；短期连接票据 |
| 计费 | Permission/Billing API + 订阅校验 |

**明确不做**：任务语义、审批判定、策略求值、会话正文落盘、模型 Key 存储。

---

## 7. 工具链与版本锁定

| 工具 | 用途 | 锁定方式 |
| --- | --- | --- |
| `nsh` CLI | 构建/运行/打包/签名 TSX 与 Rust app；`embed/ios/` 自带 `NativeShell*.xcframework`（iOS 壳的 SDK 来源） | 锁 `nsh` 版本（当前 `0.3.1`，采用 `NeitherCupid139/nsh` fork 预编译发行包）；版本号单一真源为根目录 `.nsh-version`，`apps/desktop/Cargo.toml` 的 `nsh-engine` / `nsh-platform-macos` 同版本 |
| Rust toolchain | CLI 与桌面壳 | `rust-toolchain.toml`（`stable` + `rustfmt` + `clippy`） |
| Cargo 依赖 | `rpi-*`、`tokio`、`axum` 等 | `Cargo.lock` 提交入库 |
| Node / 包管理 | `shared/ui`、`apps/server` | pnpm + lockfile |
| `xcodegen` | iOS 壳的 Xcode 工程生成 | `apps/mobile/project.yml` 入库；`.xcodeproj` 生成不入库 |
| Xcode | iOS 构建 | 记录 Xcode 大版本，CI 一致 |
| Android SDK / JDK | Android 构建 | `compileSdk 35`、固定 JDK 大版本 |
| Cloudflare | Worker / DO / D1 / R2 / KV | `wrangler.toml` 提交入库 |

**跨端校验（静态检查，非测试）**：`nsh check`（类型与类名校验）、`cargo clippy`、`cargo check`、
`tsc --noEmit`。这些是编译期/静态检查，不进运行时。

---

## 8. 版本记录

| 版本 | 日期 | 变更 | 作者 |
| --- | --- | --- | --- |
| v0.1.0-draft | 2026-10-22 | 初稿：按 CLI / 桌面 / 移动 / Web / 共享 UI / 中转 / 原型 分节，补 `rpi-*` crate 映射与自研边界、工具链锁定 | — |
| v0.2.0-draft | 2026-10-22 | **校正 `rpi` crate 清单**：上游实为九个 crate，补上此前遗漏的 `rpi-cli`；区分「直接依赖 / 传递依赖 / 预留 / 不采用」，并标出 `rpi-tui` 尚未采用（原表误标为 CLI 交互界面）；补当前锁定版本 `0.7.1`；§1.4 补 `toml`/`uuid`/`chrono`；§2 补 `build.rs` 构建期内嵌；§8 补 `NSH_VERSION` 锁定位置与 `rust-toolchain.toml` 实际内容 | — |
| v0.3.0-draft | 2026-10-22 | **CLI 移除 TUI（人工指示）**：`rpi-tui` 从「预留」改为「不采用」；§1.5 改为「全部子命令式用法」，删裸 `pally` 进 TUI 的示例 | — |
| v0.3.1-draft | 2026-10-24 | **文档更名**：`SPEC-TECH-STACK.md` → `TECH_STACK.md`，文档编号 `PALLY-SPEC-TECH` → `PALLY-TECH-STACK`；全仓引用同步。正文内容不变 | — |
| v0.3.2-draft | 2026-10-26 | **NSH 升级 0.3.0**：CLI / `nsh-engine` / `nsh-platform-macos` / iOS `NativeShell.xcframework` 四处同版本锁 0.3.0；TSX 侧子路径模块并入 `nsh` 主模块、`Input` 改从 `nsh/base`（机械改名表见 `shared/ui/COMPAT.md` §5） | — |
| v0.3.3-draft | 2026-11-01 | **NSH 切换 fork 预编译源并升级 0.3.1**：上游源从 `longbridge/nsh` 切为 `NeitherCupid139/nsh` fork，采用其 CI 产出的预编译包，免除本地拉取源码与二次编译负担；`.nsh-version` 升至 0.3.1 | — |
| v0.3.4-draft | 2026-11-02 | `rpi-extensions` 行由过期的「不采用」更正为直接依赖（agent 行为扩展与动态工具插件），并注明产品级 / 商业插件走 ADR-0014 的编译期 crate 边界 | — |
