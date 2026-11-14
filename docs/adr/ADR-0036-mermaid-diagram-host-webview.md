# ADR-0036：Mermaid 图表由宿主 WKWebView 渲染，使用内嵌 Pele

| 字段 | 值 |
| --- | --- |
| 文档编号 | ADR-0036 |
| 状态 | 已采纳；扩展 ADR-0026 的宿主 WKWebView 适用范围，不改变 ADR-0018 的模块边界 |
| 负责 | Mermaid 围栏的解析、宿主渲染、探针协商与不支持时的降级 |
| 不负责 | 通用 HTML 预览、任意网页加载、图表数据补全和模块 WebView 能力 |
| 上游 | ADR-0018、ADR-0022、ADR-0026；`shared/ui/COMPAT.md` C-119 |
| 下游 | `apps/desktop/src/diagramview.rs`、`mermaid_page/`、`probe.rs`；`kit-diagram.tsx`、`card-directive.ts` |

## 背景

NSH `TextView` 能显示代码块，但不解析 Mermaid；Canvas 也没有 SVG 图表布局能力。Mermaid 语法包含多类图形与布局算法，自行实现一个子集会在不同图类型间产生不一致。Pele 可在浏览器环境中把 Mermaid 源码同步转换为 SVG，因此可复用 WKWebView，但必须由宿主承载受信的静态资源，而不能给 TSX 模块通用 WebView 权限。

## 决策

### 宿主静态页面与单向消息

macOS 桌面宿主注册 `PallyDiagram` 原生组件，使用 WKWebView 加载壳内 vendored Pele 1.13.0 `pele.global.js` 与固定胶水页。构建时将资源内联，不加载远程脚本；页面用 Pele 处理 Mermaid 12.1.0 支持的图类型。

模块只传递 `state { code, dark, idPrefix }`。页面就绪后宿主以 `pallyRender(state)` 更新；页面可回报渲染尺寸或错误，宿主再将结构化结果转发给模块。页面不得主动访问网络；SVG 中的链接和图片不自动加载，并遵守 Pele 的 scheme 白名单。

### 统一宿主组件探针与降级

`probe.rs` 统一报告已注册的原生组件 `PallyMap` 与 `PallyDiagram`，避免各组件各自注册探针而互相覆盖。只有 `hasNative("PallyDiagram")` 为真时，UI 才挂载原生组件；否则显示 Mermaid 源码并提示宿主不支持渲染。iOS 当前不注册此组件，因此保留可读源码降级。

Mermaid 是唯一允许使用原始多行文本而非一行 JSON 的卡片围栏。解析器拒绝空内容、超过 32 KiB 的源码或不以 Pele 支持的图类型头开头的内容；任一条件不符，整段按普通正文显示。CLI 不补全 Mermaid 围栏，因为它没有外部数据源；模型直接提供源码。

### 能力边界

`PallyDiagram` 是固定的、随宿主打包的图表组件，不是任意 HTML 入口。模块仍不获得 `webview` 能力；移动端或未注册组件的宿主使用源码降级。

## 备选方案

| 方案 | 不采用的原因 |
| --- | --- |
| 在 TSX 自研 Mermaid 子集渲染器 | 每种图都需重写布局，难以达到 Mermaid 的完整语义 |
| 给模块授予 WebView 并自行加载 Pele | 违反最小能力授予，扩大可下发模块的攻击面 |
| 只显示普通代码块 | 保留源码却无法提供用户需要的图形视图 |
| 通过 `TextView` 的代码块钩子渲染 | 钩子无法取得宿主 SVG 渲染能力，仍需原生宿主组件 |

## 后果

- 新增约 700 KiB 的 vendored Pele 资源；若改为按需注册图类型，需另行承担打包复杂度。
- 每个图表组件由 WebKit 承载；当前不做进程池化，资源开销高于普通 NSView。
- dev host 不具备宿主探针时只显示源码；原生渲染须在 Pally 宿主中验收。
- 深色模式只把 `dark` 状态传入并调整前景变量；其余 Pele 色板的完整映射仍需视觉验收，不能视为已完成。
