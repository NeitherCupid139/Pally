# ADR-0003：UI 层采用 Native Shell (NSH)，不自建跨端 UI 框架

| 字段 | 值 |
| --- | --- |
| 文档编号 | ADR-0003 |
| 版本 | v0.2.1-draft |
| 状态 | 草案（已采纳） |
| 日期 | 2026-10-22 |
| 关联 | `PRD.md` v0.10.0-draft §0-3、§3；`ARCHITECTURE.md` v0.12.0-draft §2 |

> **NSH 指 [nsh.dev](https://nsh.dev/) 的 Native Shell**，不是「共享 UI 层」的泛称。

## 背景

产品需要在 iOS / Android / macOS / Windows / Linux / GPUI / Web 七个平台交付同一套交互，
并且要能**在发布后继续下发 UI**（AI 生成的界面、按需新增的界面）。
平台能力（通知、后台、推送、文件权限、生物识别）又必须由宿主原生实现。

候选路线有四类：壳方案（Tauri/Electron）、跨端框架（React Native/Flutter）、自建共享 UI 层、使用 NSH。

## 决策

采用 **NSH（Native Shell）** 作为唯一 UI 运行时。

### 它是什么（决定我们怎么用它）

- TSX 模块 + Rust runtime，布局用 Taffy，绘制走各平台**原生控件**
  （`UIView` / `android.view.View` / `NSView` / `Direct2D` / `GtkWidget` / GPUI / HTML）。
- 每 view 一个 QuickJS VM，能拿到的只有宿主 `grantCapabilities` 授予的能力。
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
否则 R3 审批将失去可信路径。

### 安全约束

1. 审批 / 支付 / 密钥界面由**宿主原生组件**渲染，不以可下发模块形式交付。
2. `approval.*` / `grant.*` / `device.*` 三个高危接口**不可授予**任何可下发模块。
3. 能力按屏授予并回收，默认最小集。
4. 吊销状态在设备端检查；离线过期策略必须显式定义（不允许「永久信任」）。

## 备选方案

| 方案 | 否决原因 |
| --- | --- |
| Tauri | 桌面侧用系统 WebView 渲染，与 NSH 原生控件路线重叠，并引入第二个运行时 |
| Electron | 自带 Chromium，体积/内存不适合作为常驻客户端 |
| React Native | 另一套渲染映射，与 NSH 的模块化/沙箱/签名机制不兼容，且盖不到 GPUI |
| 自建共享 UI 层 + 自研签名下发 | 等于重做 NSH 的签名、沙箱、能力授权与七端后端，成本远大于收益 |

## 后果

- **正面**：七端一套 TSX；原生控件带来真实的无障碍与输入；签名/沙箱/能力白名单/吊销**不用自研**。
- **负面**：绑定上游项目节奏；`shared/ui/` 不能用 `react`/`react-dom`。
- **风险**：NSH 的成熟度与长期维护。缓解：模块以 TSX 为主、平台相关代码集中在 Adapter，
  TSX 层代码本身可迁移（signals + 元素树与 React 心智接近）。

## 变更记录

| 版本 | 日期 | 变更 |
| --- | --- | --- |
| v0.1.0-draft | 2026-10-22 | 初稿（早期把 NSH 误作「共享 UI 层」的泛称） |
| v0.2.0-draft | 2026-10-22 | 校正为 Native Shell (nsh.dev)；补运行时分层、嵌入入口、分工线、安全约束与备选方案对比 |
| v0.2.1-draft | 2026-10-23 | 后果一节删去 `apps/design` React 原型（该原型已完成使命、整体移除，交付 UI 只剩 `shared/ui` NSH TSX） |
