module: chat/
level: L2
parent: CLAUDE.md
members:
  ChatApp.tsx: 默认应用挂载的书籍工作区视图壳（<550 行），组装侧栏导航（探索/复习/待办/资源库/灵感与书架章节树）、页面路由、命令面板与新建/偏好设置弹窗
  workspaceStore.ts: 全工作区领域状态与 CRUD 层，承接书籍/章节/会话/资料/批注/复习卡状态、应用托管 SQLite+.mdx 持久化与每日系统提醒
  ReviewPage.tsx: 个人学习 Agent 复习队列页，支持按书筛选、FSRS 提取率与四档调度、AI 自动出题、AI 判分、口语抽查、原文锚点直达与每日定时通知开关
  BookshelfPage.tsx: 独立「全部书籍」管理页，支持关键词筛选、网格/列表模式切换、新建与编辑书籍以及直达具体书籍或章节
  ExploreHomePage.tsx: 探索主页（首屏起点），等高顶栏、居中主题输入框与初始资料导入，回车建书并翻开；不陈列书架概览
  TodoPage.tsx: 全局待办看板，聚合全书架与未归书计划，支持三列拖动换列、关键词检索、完成进度、空列提示与弹窗新建/编辑
  LibraryPage.tsx: 全局资源库，聚合全书架与未归书资料源，支持关键词检索、分类筛选、空态引导、本地导入、详情编辑删除与归入/引用到书籍
  IdeaPage.tsx: 全局灵感卡片墙，聚合全书架与未归书知识卡片，支持关键词检索、空态引导、编辑与一键转为书籍章节
  studio/: 书籍工作台内核（左悬浮历史会话 / 中 MDX 双轨正文与右侧页边批注 / 右按需生成物·探究·资料），详见 studio/CLAUDE.md
  ChatActions.tsx: Chat 交互件，反应签选中按压缩放旋转（440ms）并可悬停列出回应者，消息操作条悬浮时浮现
  ChatBubble.tsx: Chat 气泡，入向前景色 4%、出向 12%，首条发送侧收小圆角，入场 0.92 弹簧放大
  ChatConversation.tsx: Chat 会话滚动面，内容左右与底部 16px，上下 24px 渐隐遮罩与回最新按钮
  ChatExtras.tsx: Chat 辅助件层，粘性时间标、未读线、送达态、打字中指示器、回复引用与长消息折叠
  ChatMessage.tsx: Chat 消息行，入向带头像列与作者名，出向右对齐，支持 @提及加粗与 bubbleRef 测量
  ChatReplyPreview.tsx: Chat 回复聚焦浮层，源气泡副本自原位 FLIP 飞落至会话底部（350ms）
  Composer.tsx: Chat 输入框，换行自适应编辑区与工具栏卡片形态
  types.ts: Chat 通用消息数据契约层
[PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
