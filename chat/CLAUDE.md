module: chat/
level: L2
parent: CLAUDE.md
members:
  ChatApp.tsx: 应用工作区。左侧 Sidebar 顶部项目切换下拉、三固定页、总群置顶与可折叠 Agent 分组（行右加号新建会话），右侧切三页或聊天流；消息按会话隔离。
  TodoPage.tsx: 待办看板。规划中/进行中/完成三列，卡片点按推进状态，顶部新建任务，列表随本地信号更新。
  IdeaPage.tsx: 灵感画板。Figma 风格设计稿网格，分类筛选、色块预览与作者署名，点卡片提示打开画板。
  LibraryPage.tsx: 资源库。图片/模型/字体/图标四类资源集合，分类筛选与卡片网格，显示类型、格式与大小。
  ChatActions.tsx: Chat 交互件。反应签选中按压缩放旋转（440ms）并可悬停列出回应者，反应选择器圆角浮层带笑脸加号触发，消息操作条悬浮时浮现。
  ChatBubble.tsx: Chat 气泡。入向前景色 4%、出向 12%，首条在发送侧收小圆角，组内四角皆大圆角；入场 0.92 弹簧放大，高亮时 1→1.05→1 脉冲并叠渐隐描边。
  ChatConversation.tsx: Chat 会话滚动面。内容左右与底部 16px，上下 24px 渐隐遮罩随滚动浮现，距底 64px 以上浮现回最新按钮，贴底时新消息自动跟随。
  ChatExtras.tsx: Chat 辅助件层。粘性时间标、未读线、送达态（已读天蓝双勾）、打字中三点弹跳、回复引用（悬停转主色）、成员与空/加载状态、长消息折叠预览。
  ChatMessage.tsx: Chat 消息行。入向带头像列与作者名（组内隐藏），出向右对齐；正文支持 @提及加粗与长文折叠，bubbleRef 供回复聚焦测量源气泡。
  ChatReplyPreview.tsx: Chat 回复聚焦浮层。遮罩浮现，源气泡副本自原位 FLIP 飞落至会话底部（350ms），取消飞回、发送淡出，带标签行与取消钮。
  Composer.tsx: Chat 输入框。基于 ui/Composer 自适应单行（桌面最小两行），@ 弹出成员建议（16px 头像行），左侧附加动作、右侧圆形发送钮。
  types.ts: Chat 数据契约层。消息与收发状态由应用持有，组件只负责呈现与局部交互。
protocol: 变更时更新此头部，然后检查 CLAUDE.md
