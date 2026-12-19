module: mavis/
level: L2
parent: CLAUDE.md
members:
  MavisApp.tsx: MiniMax Code 对话页入口，根容器与左右侧栏统一 sidebar 背景色，中栏以圆角白卡上下留白 8px 嵌入其中；含画廊同源 Sidebar、中栏标签页、常驻待办与分支胶囊、底部多开终端栏与可拖拽调宽/分屏全高右侧边栏
  workbench.ts: 工作台共享状态层，集中管理中/右/底三区标签页、分屏模式（单栏/上下分/左右分）、面板开关与跨区移动
  theme.ts: 参考页面设计令牌 C（灰阶/蓝强调/黑透明边框）与界面/等宽字体栈
  data.ts: 参考页面会话数据（任务列表、功能导航、PDF 文件卡片、tl;dr 用户消息、助手回复要点与有序列表）
  task.ts: 任务上下文与调度层，定义 ProjectOption/TaskContext/DEFAULT_PROJECTS 并通过 pally/native 调度本机 Agent CLI
  assets.ts: 从保存页面提取的 MiniMaxCode 字标、头像、代理头像与原始 SVG 图标数据 URI，iconUri 按前景色替换 currentColor
  badgeArt.ts: 助理工牌矢量图元层（蓝色鱼纹挂绳与金属夹扣、海岸天空背景、三态 Q 版角色、蓝海豹伙伴、欢呼光线、山峰徽标/条码/海浪）
  components/Sidebar.tsx: 应用侧边栏唯一装配层，复用 components/ui/Sidebar 原生形态与 kubai 图标，底部设置钮弹出独立 SettingsDialog，供 MavisApp、gallery/demos-overlay 与 gallery/pages 同源使用
  components/AssistantBadge.tsx: 透明 PVC 卡套助理工牌（蓝色鱼纹双层挂绳 + 金属夹扣 + 海岸 Q 版角色与蓝海豹伙伴 + 铭牌/山峰徽标/条码/海浪），支持摆动、呼吸、眨眼与悬停/点击欢呼互动
  components/NewTaskStage.tsx: 贴顶新建任务舞台（上方悬挂大工牌 + 欢迎标题 + 左侧紧挨的项目/分支向上菜单 + 右侧单人/多人并排协作者头像 + Composer），提交时输出 TaskContext，供 MavisApp 与 gallery/pages 同源复用
  components/TopBar.tsx: 56px 中栏标签页顶栏（侧栏收起时的展开钮、对话/代码/Git 差异标签切换与关闭/移至右栏、底栏与右栏开关）
  components/ChatFlow.tsx: 居中 768px 会话流（PDF 文件卡片与气泡、ThinkingReasoning 思考轨迹块、ToolCallRow 工具调用、CodeBlockCard 代码块、DiffBlockCard 差异块、ApprovalCard 确认卡、Markdown 要点与列表、CitationRow 来源引用、ContextMeter 上下文计量、MessageActions 操作条、追加消息）
  components/ChatBlocks.tsx: 兼容转出层，统一自 components/ui/ 转出 7 个 AI 对话富组件（ToolCallRow/CodeBlockCard/DiffBlockCard/CitationRow/ContextMeter/MessageActions/ApprovalCard）
  components/ThinkingReasoning.tsx: 兼容转出层，自 components/ui/thinking-reasoning 转出 ThinkingReasoning 保持单一真相源
  components/Composer.tsx: 底部悬浮输入区定位壳（768px 居中），透传 mode/model 并直接复用 components/ui/composer.tsx 与画廊同源
  components/WorkspacePanel.tsx: 右侧 288px 常驻浮层（直接复用 components/ui/TodoList + 下方当前 Git 分支与待提交计数胶囊，点击直达 Git 视图）
  components/RightSidebar.tsx: 全高 sidebar 底色右侧边栏（与左侧栏同色；支持单栏/上下分/左右分屏与将标签移至底栏，按需添加 文件/Git/多开终端/浏览器预览，打开文件或 Diff 直达中栏标签页）
  components/BottomPanel.tsx: 底部全标签面板（默认打开多开终端，支持新建终端、切换保活、移至右栏或关闭）
  components/WorkspaceViews.tsx: 侧栏功能页视图集合（PluginsView/SchedulesView/LibraryView/RemoteView/InboxView），供 MavisApp 与 gallery/pages 同源复用
  components/SettingsDialog.tsx: 独立设置弹窗（Dialog 模态框包装 editor/components/SettingsPage），由侧栏底部设置钮与画廊顶栏/命令面板触发
  components/Icon.tsx: SVG 图标渲染（data URI）
[PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
