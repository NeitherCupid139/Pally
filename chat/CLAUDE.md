module: chat/
level: L2
parent: CLAUDE.md
members:
  ChatApp.tsx: 书籍工作区壳，最左轻侧栏顶区为全局入口（探索/待办/资源库/灵感），下区为书架（每本书下直接展开具体章节目录，顶部右侧可进独立「全部书籍」页），翻开书籍进入「左悬浮历史会话 · 中正面富媒体正文与悬浮框 · 右按需探究与生成物」工作台
  BookshelfPage.tsx: 独立「全部书籍」管理页，支持关键词筛选、网格模式与列表模式自由切换、新建书籍以及点击直达具体书籍或章节
  ExploreHomePage.tsx: 探索主页（首屏起点），居中主题输入框与初始资料导入，回车自动在书架建书并翻开，下方陈列书架卡片概览
  TodoPage.tsx: 全局待办看板，聚合全书架与未归书计划，支持三列拖动换列、筛选与弹窗编辑
  LibraryPage.tsx: 全局资源库，聚合全书架与未归书资料源，支持分类筛选、本地导入与归入/引用到书籍
  IdeaPage.tsx: 全局灵感卡片墙，聚合全书架与未归书知识卡片，支持筛选、编辑与一键加入书籍目录
  studio/: 书籍工作台内核（左悬浮历史会话 / 中正面富媒体正文与悬浮输入框 / 右按需生成物与探究），详见 studio/CLAUDE.md
  ChatActions.tsx: Chat 交互件，反应签选中按压缩放旋转（440ms）并可悬停列出回应者，消息操作条悬浮时浮现
  ChatBubble.tsx: Chat 气泡，入向前景色 4%、出向 12%，首条发送侧收小圆角，入场 0.92 弹簧放大
  ChatConversation.tsx: Chat 会话滚动面，内容左右与底部 16px，上下 24px 渐隐遮罩与回最新按钮
  ChatExtras.tsx: Chat 辅助件层，粘性时间标、未读线、送达态、打字中指示器、回复引用与长消息折叠
  ChatMessage.tsx: Chat 消息行，入向带头像列与作者名，出向右对齐，支持 @提及加粗与 bubbleRef 测量
  ChatReplyPreview.tsx: Chat 回复聚焦浮层，源气泡副本自原位 FLIP 飞落至会话底部（350ms）
  Composer.tsx: Chat 输入框，基于 ui/Composer 的换行自适应胶囊/圆角双形态，@ 成员建议、左侧附件常驻与图标发送钮
  types.ts: Chat 通用消息数据契约层
protocol: 变更时更新此头部，然后检查 CLAUDE.md
