module: mavis/
level: L2
parent: CLAUDE.md
members:
  MavisApp.tsx: MiniMax Code 对话页入口，画廊同源 Sidebar + 全局搜索面板 + 新建任务空态舞台 + 顶栏 + 会话流与常驻待办浮层 + 可展开右侧工作区侧边栏，持有侧栏/命令面板/当前任务/项目分支模式模型上下文/输入草稿/新建任务消息流/右侧侧边栏开关状态
  theme.ts: 参考页面设计令牌 C（灰阶/蓝强调/黑透明边框）与界面/等宽字体栈
  data.ts: 参考页面会话数据（任务列表、功能导航、PDF 文件卡片、tl;dr 用户消息、助手回复要点与有序列表）
  task.ts: 任务上下文与调度层，定义 ProjectOption/TaskContext/DEFAULT_PROJECTS 并通过 pally/native 调度本机 Agent CLI
  assets.ts: 从保存页面提取的 MiniMaxCode 字标、头像、代理头像与原始 SVG 图标数据 URI，iconUri 按前景色替换 currentColor
  components/Sidebar.tsx: 应用侧边栏唯一装配层，复用 components/ui/Sidebar 原生形态与 kubai 图标，供 MavisApp、gallery/demos-overlay 与 gallery/pages 同源使用
  components/AssistantBadge.tsx: 悬挂助理工牌（挂绳/夹扣/冲孔卡片 + 呼吸、眨眼、歪头、挥手互动的动态助理角色），随模式切换状态色并支持悬停/点击轻拨摇摆
  components/NewTaskStage.tsx: 贴顶新建任务舞台（上方悬挂大工牌 + 欢迎标题 + 左侧紧挨的项目/分支向上菜单 + 右侧单人/多人并排协作者头像 + Composer），提交时输出 TaskContext，供 MavisApp 与 gallery/pages 同源复用
  components/TopBar.tsx: 56px 顶栏（侧栏收起时左侧避让红绿灯并显示展开钮、左上当前 Git 分支与待提交计数直达 Git 视图、右侧栏收起时右上显示展开钮）
  components/ChatFlow.tsx: 居中 768px 会话流（PDF 文件卡片与气泡、ThinkingReasoning 思考轨迹块、Markdown 要点与列表、追加消息）
  components/ThinkingReasoning.tsx: 思考与推理轨迹组件（复刻 AICSS Thinking + Reasoning Step ticker：双色头部标签 + 箭头旋转 + 左侧细线步骤列表）
  components/Composer.tsx: 底部悬浮输入区定位壳（768px 居中），透传 mode/model 并直接复用 components/ui/composer.tsx 与画廊同源
  components/WorkspacePanel.tsx: 右侧 288px 常驻浮层嵌套待办卡片（复刻 AICSS To-do List：头部完成态图标/悬停箭头/计数，分组与子项可折叠并支持点击切换状态）
  components/RightSidebar.tsx: 全高无底色右侧边栏（56px 顶栏含已开工具标签/+选择入口与收起钮），按需选择添加 文件/Git/终端（真实 Ghostty）/浏览器预览（真实 WebView），文件与 Git 直接复用 editor/components/Sidebar（flat 透明模式）
  components/WorkspaceViews.tsx: 侧栏功能页视图集合（PluginsView/SchedulesView/LibraryView/RemoteView/InboxView），供 MavisApp 与 gallery/pages 同源复用
  components/Icon.tsx: SVG 图标渲染（data URI）
[PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
