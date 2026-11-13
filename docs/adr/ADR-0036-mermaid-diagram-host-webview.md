# ADR-0036：Mermaid 图表改由宿主 WKWebView 渲染（vendored Pele）

| 字段 | 值 |
| --- | --- |
| 编号 | ADR-0036 |
| 状态 | 已采纳（扩展 ADR-0026 的 WKWebView 适用面：另开「图表」一类；铁律 7 文案不变） |
| 关联 | ADR-0026（宿主 WKWebView 先例与边界）、ADR-0018（`webview` 能力不授予模块）、ADR-0022（富卡片围栏管线）；`apps/desktop/src/diagramview.rs`、`apps/desktop/src/mermaid_page/`、`apps/desktop/src/probe.rs`、`shared/components/src/kit/kit-diagram.tsx`、`shared/ui/src/card-directive.ts`；`shared/ui/COMPAT.md` C-119 |

## 背景

模型常在回复里画流程图 / 时序图 / 状态图，写法是 ```` ```mermaid ```` 围栏。NSH 的 `TextView markdown`
只有 `codeBlock`（等宽文本），不认识 mermaid；NSH 也没有 SVG 渲染能力——只有 `Canvas` / `Path2D`，
拿不到任意外部 SVG 的排版结果。

自己实现不成立：Mermaid 是一门完整语法（flowchart / sequence / class / state / ER / gantt / pie /
mindmap / timeline / gitGraph / quadrant / requirement / C4），布局算法（DAG 分层、边路由、
标签避让）是它的核心价值。手搓一个子集只能画出「大概意思」，而且模型会用到的每一种图都要单独补。

可用的现成渲染器是 [Pele](https://github.com/obsidianmd/pele)（Obsidian 出品）：MIT、零运行时依赖、
**同步**把 Mermaid 文本渲染成 SVG，支持 Mermaid 12.1.0 的内建图类型全集，用 CSS 变量控制配色。
它是浏览器库（要 DOM / Canvas 量文字），因此必须跑在 WebView 里。

宿主嵌 WKWebView 已有两处成熟先例与边界：ADR-0018（产物预览）、ADR-0026（地图卡）。
铁律 7 禁止把 `webview` 能力授予模块，但宿主原生侧嵌受信静态页面不在此列。

## 决策

### D1 宿主注册 `PallyDiagram` 原生组件（macOS 桌面壳）

`apps/desktop/src/diagramview.rs` 注册 `PallyDiagram`：容器 `NSView`（覆写 `setFrameSize:` 让
webview 随 nsh 布局铺满）+ `WKWebView`。页面 = **壳内 vendored 静态资源** `src/mermaid_page/`
（Pele 1.13.0 的 `pele.global.js` + 胶水页，构建期 `include_str!` 内联成一页，`loadHTMLString` 载入）
——不加载任何远程脚本，页面 JS 是我们写死的那一份，Mermaid 源码由页面内 `pele.mount()` 处理。

### D2 数据面单向收口

- 模块 → 页面：单一 prop `state`（JSON：`code` / `dark` / `idPrefix`）。页面就绪（script message
  `ready`）前宿主暂存，就绪后每次变化 `evaluateJavaScript` 调 `window.pallyRender(state)`。
  页面用 `pele.mount()`：自己量容器宽度、尺寸变了重排（窄屏自动转竖向，`autoDirection` 默认开）。
- 页面 → 模块：script message（一律 JSON 字符串）。`rendered` 报尺寸，`error` 报 Pele 的报错文案；
  宿主 `ctx.emit("error", …)` 回给模块，模块据此显示「图画不出来 + 原因」而不是空白。
- 页面网络边界：不发起任何网络请求（Pele 纯本地渲染）。图片 / 链接在 SVG 里只作为 `href`，
  不自动加载（`links` / `images` 仍受 Pele 的 scheme 白名单约束）。

### D3 探针合并为一个（`probe.rs`）

原先探针写在 `mapview.rs`，报的是 `["PallyMap"]`。加图表后若再注册一个同名探针，后注册会覆盖
前一个的 `ready` 负载，模块只能看到一半的组件名。改为 `apps/desktop/src/probe.rs` 统一注册一次，
报**全部**已注册组件（`PallyMap` / `PallyDiagram`）。`mapview.rs` 不再注册探针。

### D4 模块侧按探针分流，代码块兜底

`kit-diagram.tsx` 的 `MermaidDiagram`：`hasNative("PallyDiagram")` 为真才挂宿主组件，否则显示
源码（等宽字体）+ 一行「宿主不支持图表渲染，以下为源码」——不猜、不装渲染。iOS 壳不注册该组件，
因此移动端恒为兜底；这是可接受的降级（图表在手机上本就该能横向滚动看，代码块至少不丢内容）。

### D5 围栏形态：唯一非 JSON 的卡片

其余卡片围栏的体是一行 JSON；mermaid 的体是 **Mermaid 源码原样**（多行）。理由：图表本身就是
文本语法，再包一层 JSON 需要转义所有换行，模型容易写坏、出错后整段卡被丢弃。围栏解析在
`shared/ui/src/card-directive.ts` 的 `parseMermaid()`：校验非空、体积 ≤ 32 KiB、首行是 Pele 认识的
图类型头——防模型把 ```` ```mermaid ```` 当普通代码块乱用。任一条不满足即整段回落正文（与其余卡片
同一纪律）。

CLI 侧不参与补全（`fill_card_fences` 不处理 mermaid）：图表没有外部数据源要取，模型直接给源码即可
（与 ADR-0022 D3「个人数据卡只认真实来源」不冲突）。

## 备选与否决

- **在 TSX 里自研 Mermaid 子集渲染器**：只能画「大概意思」，且每加一种图都要重写布局；否决。
- **给模块 `webview` 能力，让模块自己装 Pele**：违反铁律 7（可下发模块拿浏览器内核）；否决。
- **把 mermaid 当普通代码块，不渲染**：就是现状；用户要的是图不是源码；否决。
- **用 `TextView` 的 `renderCodeBlock` 钩子接宿主**：钩子返回的是模块内 TSX 元素，拿不到 SVG；
  仍需宿主承载，反而多一层；否决。

## 后果

- 新增 vendored 第三方文件（Pele 1.13.0 dist，MIT，`apps/desktop/src/mermaid_page/README.md` 记来源、
  升级方式与许可）。**构建产物增大约 700 KB**（`pele.global.js` 未压缩 733 KB，含全部图类型；
  若要压缩体积可改用 `pele/core` + 按需注册，但那样得自己打包，与 `include_str!` 内联的口径冲突，
  暂不做）。
- WKWebView 进程模型比普通 NSView 重：每条 mermaid 消息各起一个组件实例 / WebContent 进程，
  暂不做池化（与地图卡同一处理）。
- 模块可测性：dev host（`nsh run gallery`）没有探针，看到的永远是代码块兜底——WebView 渲染必须在
  Pally 宿主壳里人工验收。
- 深色外观：模块把 `dark` 推进 `state`，页面切 `--pele-fg`；`Pele` 的其余色板走它自己的 CSS 变量，
  目前只对齐了前景色，完整主题映射留待人工视觉确认后补。
