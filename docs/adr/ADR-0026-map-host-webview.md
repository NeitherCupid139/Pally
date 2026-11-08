# ADR-0026：地图卡的平移 / 缩放改由宿主 WKWebView 承担（vendored Leaflet 页面）

| 字段 | 值 |
| --- | --- |
| 编号 | ADR-0026 |
| 状态 | 已采纳（扩展 ADR-0018 的 WKWebView 适用面：预览决策不变，另开「地图卡」一类；铁律 7 文案已同步） |
| 关联 | ADR-0018（宿主 WKWebView 先例与边界）、ADR-0022（富卡片围栏，地图数据由 CLI 补全）；`apps/desktop/src/mapview.rs`、`apps/desktop/src/map_page/`、`apps/desktop/src/gallery.rs`、`shared/components/src/kit/kit-map.tsx`、`shared/components/src/native.tsx`；`shared/ui/COMPAT.md` C-92 |

## 背景

`MapView`（kit-map）是纯 TSX：OSM 栅格瓦片当 `<Image>` 网格摆、路线与钉子用 Canvas 画，视口 / 缩放级别是渲染期定死的 props，唯一交互是点钉子。给补上「可拖动」的第一轮实现（PanResponder + `AnimatedValue` 驱动世界层 transform、过半瓦片重锚）在 2026-11-08 被人工否掉——效果不佳。

平移 / 缩放要好，需要的是浏览器合成器那一整套：拖动惯性、双指捏合与滚轮的分数级缩放、缩放动画、瓦片预取与交叉淡入。这些在 NSH 的 Yoga 布局 + QuickJS 里要么没有原生通道、要么每帧都在和布局系统打架，自研地图引擎的工程面远大于收益。

WKWebView 是现成的合成器。铁律 7 禁止把 `webview` 能力授予模块，但宿主原生侧嵌 WKWebView 已有先例（ADR-0018 产物预览）与成熟边界：页面是受信静态资源、能力不进模块授予面。

## 决策

### D1 宿主注册 `PallyMap` 原生组件（macOS 桌面壳）

`apps/desktop/src/mapview.rs` 注册 `PallyMap`：容器 `NSView`（覆写 `setFrameSize:` 让 webview 随 nsh 布局铺满）+ `WKWebView`。页面 = **壳内 vendored 静态资源** `src/map_page/`（Leaflet 1.9.4 官方 dist + 胶水页，构建期 `include_str!` 内联成一页，`loadHTMLString` 载入）——不加载任何远程脚本，页面 JS 是我们写死的那一份。

### D2 数据面单向收口

- 模块 → 页面：单一 prop `state`（JSON：`markers` / `center` / `zoom` / `route` / `activeId`）。页面就绪（script message `ready`）前宿主暂存，就绪后每次变化 `evaluateJavaScript` 调 `window.pallyRender(state)`；`center` / `zoom` 未变就不 `setView`，用户拖出来的视角由 Leaflet 自己管，两边不打架。
- 页面 → 模块：script message（一律 JSON 字符串）。`select` 由宿主 `ctx.emit("select", …)` 回给模块 `onSelect`；页面不发起任何其他出站通道。
- 页面网络边界：只准拉公共瓦片 `tile.openstreetmap.org`；不得访问 loopback / 密钥（同 ADR-0018 预览页红线）。

### D3 模块侧按探针分流，TSX 实现保留为兜底

沿用 `native.tsx` 既有约定：宿主注册 `PallyComponentsCapability` 探针，`ready` 负载报出已注册组件名；`kit-map` 里 `hasNative("PallyMap")` 为真才挂宿主组件，否则走原 TSX 兜底（dev host、未挂探针的宿主、老系统）。TSX 兜底保留第一轮的静态视口 + PanResponder 拖动实现，不再继续投入。

画廊窗口 2026-10-27 的「宿主原生组件整批撤销」由此开一个口子：画廊窗口单独注册 `PallyMap` + 探针（`gallery.rs`），其余组件仍不注册；主 app 窗口也注册（`main.rs`），但主 app 模块根尚未挂探针，聊天地图卡暂仍走 TSX——挂探针属于后续独立改动。

### D4 适用面收窄

本通道只开给「浏览器合成器显著占优」的富交互媒体，当前唯一消费者是地图卡。不是通用 HTML 能力入口：不允许模块指定任意页面、不允许下发远程 URL、页面内容必须编进壳。

## 备选与否决

- **TSX 自研地图引擎**（惯性 / 捏合 / 分数缩放全自绘）：第一轮拖拽已被人观感否掉；补齐整套合成器行为等于在 Yoga 上重写半个 Leaflet。
- **授予模块 `webview` 能力**：违反铁律 7（可下发模块拿浏览器内核），不考虑。
- **MapKit 原生组件**：底图风格与 OSM 瓦片政策绑死，且壳侧要再养一份跨端实现；vendored Leaflet 在两端行为一致、升级只换文件。

## 后果

- 新增 vendored 第三方文件（Leaflet 1.9.4 dist，BSD-2-Clause，`apps/desktop/src/map_page/README.md` 记来源与升级方式）；构建产物增大约 160 KB。页面资源必须放 `src/` 下：`apps/desktop/assets/` 是 build.rs 的生成目录，重跑即整目录清空重建。
- WKWebView 的进程模型比普通 NSView 重：画廊每次打开地图页会起 WebContent 进程；地图卡在长会话里多次出现时按元素各自一个组件实例处理，暂不做池化。
- 模块可测性：dev host（`nsh run gallery`）没有探针，看到的永远是 TSX 兜底——WebView 行为必须在 Pally 宿主壳里人工验收（⌥⌘G）。
