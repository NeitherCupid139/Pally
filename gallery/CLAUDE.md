module: gallery/
level: L2
parent: CLAUDE.md
members:
  GalleryApp.tsx: 应用根。左侧 Sidebar 组件导航（首页置顶、组件按类分组、页面组、图标），右侧内容随选中项切换；组件详情左舞台右文档分栏，右栏含效果调试面板、设计与实现五构件与属性表；图标库含五色强调色切换。
  catalog.tsx: 画廊的数据层。条目顺序与 coss 组件文档一致，Chat 单独成卡。
  demos-all.tsx: 画廊演示总线。catalog 只从这里取演示组件。
  demos-basic.tsx: 画廊卡片与详情舞台的演示面。每例自带信号状态，可直接交互。
  demos-form.tsx: 画廊卡片与详情舞台的演示面。每例自带信号状态，可直接交互。
  demos-nav.tsx: 画廊卡片与详情舞台的演示面。每例自带信号状态，可直接交互。
  demos-overlay.tsx: 画廊卡片与详情舞台的演示面。每例自带信号状态，可直接交互。
  pages.tsx: 画廊“页面”段的组合页。用组件库拼装完整页面形态，非单组件演示。
protocol: 变更时更新此头部，然后检查 CLAUDE.md
