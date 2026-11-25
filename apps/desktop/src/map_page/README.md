# 地图页资源（PallyMap 宿主组件，ADR-0026）

`map.html` 是壳内 `PallyMap` 组件加载的整页：构建期由 `src/mapview.rs`
把 Leaflet 的 CSS / JS 内联进来，经 `loadHTMLString` 载入 WKWebView。

**位置说明**：本目录在 `src/` 下而非 `apps/desktop/assets/` —— 后者是
build.rs 的生成目录（重跑即整目录清空重建，.gitignore 不收），vendor
文件放那里必被构建清掉。

- `leaflet.js` / `leaflet.css` — [Leaflet 1.9.4](https://leafletjs.com)
  官方 dist，BSD-2-Clause（版权与许可见 <https://github.com/Leaflet/Leaflet/blob/main/LICENSE>），
  升级时从 <https://unpkg.com/leaflet@<版本>/dist/> 重下并同步改这里的版本号。
- 不 vendored Leaflet 自带的 `images/`：钉子用 `divIcon` + 内联 SVG，
  缩放控件是纯文本，无需图片。
- 页面只准拉公共瓦片 `tile.openstreetmap.org`，不加载任何远程脚本，
  不访问 loopback / 密钥（ADR-0026 的边界）。
