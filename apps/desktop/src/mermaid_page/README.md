# 图表页资源（PallyDiagram 宿主组件，ADR-0035）

`mermaid.html` 是壳内 `PallyDiagram` 组件加载的整页：构建期由 `src/diagramview.rs`
把 Pele 的 JS 内联进来，经 `loadHTMLString` 载入 WKWebView。

**位置说明**：本目录在 `src/` 下而非 `apps/desktop/assets/` —— 后者是
build.rs 的生成目录（重跑即整目录清空重建，.gitignore 不收），vendor
文件放那里必被构建清掉。

- `pele.global.js` — [Pele 1.13.0](https://github.com/obsidianmd/pele)
  官方 dist（`pele.global.js`，MIT），零运行时依赖、同步把 Mermaid 源码渲染成 SVG。
  升级时从 <https://unpkg.com/pele@<版本>/dist/pele.global.js> 重下并同步改这里的版本号。
- `pele-LICENSE.txt` — 上游 MIT 全文（Copyright (c) 2026 kepano）。

页面只用 Pele 的 `mount` / `PeleError`，不拉任何远程脚本、不访问 loopback /
密钥（与 ADR-0026 地图页同一口径）。Mermaid 源码由模块经单一 prop `state`
推给页面，页面渲染完把尺寸回报给宿主。
