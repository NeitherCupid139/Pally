module: gallery/
level: L2
parent: CLAUDE.md
members:
  GalleryApp.tsx: 应用根。品牌 Pally，布局为左栏品牌墙 + 顶栏分类 + 卡片网格，点卡进详情调试面。
  catalog.tsx: 画廊的数据层。条目顺序与 coss 组件文档一致，Chat 单独成卡。
  demos-all.tsx: 画廊演示总线。catalog 只从这里取演示组件。
  demos-basic.tsx: 画廊卡片与详情舞台的演示面。每例自带信号状态，可直接交互。
  demos-form.tsx: 画廊卡片与详情舞台的演示面。每例自带信号状态，可直接交互。
  demos-nav.tsx: 画廊卡片与详情舞台的演示面。每例自带信号状态，可直接交互。
  demos-overlay.tsx: 画廊卡片与详情舞台的演示面。每例自带信号状态，可直接交互。
protocol: 变更时更新此头部，然后检查 CLAUDE.md
