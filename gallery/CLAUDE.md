module: gallery/
level: L2
parent: CLAUDE.md
members:
  GalleryApp.tsx: 应用根。左侧 Sidebar 随段切换成员：组件段列首页与分类组件，页面段只列英文页面名（无首页），图标段列首页与全部图标名且头部无搜索框；搜索入口及 ⌘K 打开全局命令面板并跳转；右侧直接呈现当前段选中项，组件详情左舞台右文档分栏。
  catalog.tsx: 画廊的数据层。条目顺序与 coss 组件文档一致，Chat 单独成卡；SidebarUserMenu 子组件单独立条；条目与 components/ui 组件文件对称由 lint-static catalog-mount 门禁守护。
  demos-all.tsx: 画廊演示总线。catalog 只从这里取演示组件。
  demos-basic.tsx: 画廊卡片与详情舞台的演示面。每例自带信号状态，可直接交互。
  demos-form.tsx: 画廊卡片与详情舞台的演示面。每例自带信号状态，可直接交互。
  demos-nav.tsx: 画廊卡片与详情舞台的演示面。每例自带信号状态，可直接交互。
  demos-overlay.tsx: 画廊卡片与详情舞台的演示面。每例自带信号状态，可直接交互。
  pages.tsx: 画廊“页面”段的组合页。SettingsPage 以 Sidebar 组件搭侧边栏壳（菜单、底部头像菜单、折叠）加表单内容，并再导出 ChatApp，非单组件演示。
protocol: 变更时更新此头部，然后检查 CLAUDE.md
