# ADR-0003：UI 层采用 Native Shell (NSH)，不自建跨端 UI 框架

| 字段 | 值 |
| --- | --- |
| 编号 | ADR-0003 |
| 状态 | 被 ADR-0018 取代（「NSH 是唯一 UI 运行时」结论部分）；平台清单被 ADR-0038 取代（移除 GPUI，收敛为六端）；其余结论继续有效 |
| 关联 | `PRD.md` §0-3、§3；`ARCHITECTURE.md` §2；ADR-0011（NSH 版本锁定）、ADR-0007（首方模块打包）、ADR-0018（宿主侧产物预览）、ADR-0038（平台清单） |

> **NSH 指 [nsh.dev](https://nsh.dev/) 的 Native Shell**，不是「共享 UI 层」的泛称。
>
> **平台清单已由 ADR-0038 取代**：目标端为 macOS / iOS / Android / Windows / Linux / Web，GPUI 移出范围。
> 本文其余结论（签名下发、QuickJS 沙箱、能力授予）继续有效。

## 背景

产品要在 iOS / Android / macOS / Windows / Linux / GPUI / Web 七个平台交付同一套交互，
并且要能**在发布后继续下发 UI**（AI 生成的界面、按需新增的界面）。
平台能力（通知、后台、推送、文件权限、生物识别）又必须由宿主原生实现。

候选路线有四类：壳方案（Tauri/Electron）、跨端框架（React Native/Flutter）、自建共享 UI 层、使用 NSH。

## 决策

采用 **NSH（Native Shell）** 作为主 UI 运行时（原「唯一 UI 运行时」结论已被 ADR-0018 取代，见下）。

> **本 ADR 的「唯一」结论部分已被 ADR-0018 取代**：NSH 仍是主 UI 与唯一**业务** JS 环境，
> 但产物预览由宿主原生 WKWebView 承担（宿主侧行为，不进入模块的能力授予面）。
> 本 ADR 其余结论（签名下发、QuickJS 沙箱、能力授予）继续有效。

### 它是什么（决定我们怎么用它）

- TSX 模块 + Rust runtime，布局用 Taffy，绘制走各平台**原生控件**
  （`UIView` / `android.view.View` / `NSView` / `Direct2D` / `GtkWidget` / GPUI / HTML）。
- 每 view 一个 QuickJS VM，能拿到的只有宿主 `grantCapabilities` 授予的能力。
  能力检查是「声明 ∩ 授予」：模块在 `nsh.json` 声明的 `capabilities` 与宿主授予的 JSON 两者都必须放行
  （`nsh-core` 的 `Access::each`）。
- 模块以 Ed25519 签名的 `.nshpkg` 下发，设备端验签 + 吊销检查 + 回滚保护。
- 宿主通过 `NshAppView`(iOS) / `NshView`(Android) / `AppView`(桌面) / `createPlayer`(Web) 嵌入。

### 分工线（关键）

| 事项 | 归属 |
| --- | --- |
| 页面、组件、交互、signals、Tailwind 类 | NSH TSX 模块（我方） |
| 布局/渲染/reactive graph/沙箱 | NSH runtime（上游） |
| 通知、推送、后台唤醒、文件、生物识别、Keychain | 宿主原生（我方 Adapter） |
| 任务状态机、策略、审批、存储 | `pally` CLI（Rust，非 UI 进程） |

NSH **不提供**系统通知、推送、安全存储、生物识别。这四项必须由宿主实现，
否则 R3 审批失去可信路径。

### 安全约束

1. 密钥 / 支付界面由**宿主原生组件**渲染，不以可下发模块形式交付。审批的确认交互已由
   [ADR-0035](ADR-0035-approval-in-app-kit-dialog.md) 取代：应用内 Kit 弹窗采集决定，
   风险 / 放行 / 哈希复核 / 状态转移仍在 CLI。
2. `approval.*` / `grant.*` / `device.*` 三个高危接口**不可授予**任何可下发模块
   （`approval.*` 由模块经宿主桥提交意图，不直接调用）。
   当前实现三重不可达：grant 不含 loopback 网络（模块连不到本地 IPC）+ 这些端点要求 `x-pally-native: 1` 头
   （`NativeOnly` 提取器，`apps/cli/src/api/server.rs`）+ 契约标注。
3. 能力默认最小集，且可回收：主窗口模块的 grant 以 `shared/host-capabilities.json` 为两端唯一真源
   （desktop 用 `include_str!` 编译进二进制，iOS 由 `scripts/sync.sh` 拷进资源）。
   当前实现是**每个宿主窗口在加载前授予一次**（macOS 的 `Policy::granted`、iOS 的 `grantCapabilities`），
   「按屏授予并回收」尚未实现；各窗口实际用的 grant 见 ADR-0007 的加载路径表。
4. 吊销状态在设备端检查；离线过期策略必须显式定义（不允许「永久信任」）。
   当前策略：吊销清单随包内置，只接受更新的序列号；序列回退或签名根不符一律拒绝。

## 备选与否决理由

| 方案 | 否决原因 |
| --- | --- |
| Tauri | 桌面侧用系统 WebView 渲染，与 NSH 原生控件路线重叠，并引入第二个运行时 |
| Electron | 自带 Chromium，体积/内存不适合作为常驻客户端 |
| React Native | 另一套渲染映射，与 NSH 的模块化/沙箱/签名机制不兼容，且盖不到 GPUI |
| 自建共享 UI 层 + 自研签名下发 | 等于重做 NSH 的签名、沙箱、能力授权与七端后端，成本远大于收益 |

## 后果

- **正面**：七端一套 TSX；原生控件带来真实的无障碍与输入；签名/沙箱/能力白名单/吊销**不用自研**。
- **负面**：绑定上游项目节奏（版本严格锁定见 ADR-0011）；`shared/ui/` 不能用 `react`/`react-dom`。
- **现状**：只有 macOS（`apps/desktop`）与 iOS（`apps/mobile`）两个壳存在；Android / Windows / Linux / GPUI / Web 无壳目录，
  一律标注「不支持」（`MATRIX.md` §3）。
- **风险**：NSH 的成熟度与长期维护。缓解：模块以 TSX 为主、平台相关代码集中在 Adapter，
  TSX 层代码本身可迁移（signals + 元素树与 React 心智接近）。
