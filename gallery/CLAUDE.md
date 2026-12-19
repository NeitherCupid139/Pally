module: gallery/
level: L2
parent: CLAUDE.md
members:
  GalleryApp.tsx: 应用根。左侧 Sidebar 随段切换成员：组件段列首页与分类组件，页面段只列英文页面名（无首页），图标段列首页与全部图标名且头部无搜索框；搜索入口及 ⌘K 打开全局命令面板并跳转；右侧直接呈现当前段选中项，组件详情左舞台右文档分栏。
  catalog.tsx: 画廊的数据层。条目顺序与 coss 组件文档一致；旧 Sidebar 与 SidebarUserMenu 已删除，侧栏由 Sidebar 承载；条目与 components/ui 组件文件对称由 lint-static catalog-mount 门禁守护。
  demos-all.tsx: 画廊演示总线。catalog 只从这里取演示组件。
  demos-basic.tsx: 画廊卡片与详情舞台的演示面。每例自带信号状态，可直接交互。
  demos-form.tsx: 画廊卡片与详情舞台的演示面。每例自带信号状态，可直接交互。
  demos-nav.tsx: 画廊卡片与详情舞台的演示面。每例自带信号状态，可直接交互。
  demos-overlay.tsx: 画廊卡片与详情舞台的演示面。每例自带信号状态，可直接交互；SidebarDemo 直接复用 mavis/components/Sidebar 与首页同源。
  demos-ai.tsx: 画廊 AI 对话组件演示分册。含 ThinkingReasoning/TodoList/ToolCall/CodeBlock/DiffBlock/Citation/ContextMeter/MessageActions/ApprovalCard 9 个可交互演示。
  pages.tsx: 画廊“页面”段的组合页。导出 OnboardingGalleryPage、NewTaskPage、ProjectPage 等 8 个整页；OnboardingGalleryPage 为整页引导不套侧栏壳，其余页面共用同色 sidebar 画布、borderless 侧栏与中栏悬浮 island 卡片。
[PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
