module: chat/
level: L2
parent: CLAUDE.md
members:
  ChatApp.tsx: Chat UI 调试面，由画廊的 Chat 卡进入。左侧 Sidebar 会话栏（切换会话、底部头像菜单、折叠）加右侧会话列；本地状态模拟收发、打字中与回复流程。
  ChatActions.tsx: Chat 交互件。反应签选中按压缩放旋转（440ms）并可悬停列出回应者，反应选择器圆角浮层带笑脸加号触发，消息操作条悬浮时浮现。
  ChatBubble.tsx: Chat 气泡。入向前景色 4%、出向 12%，首条在发送侧收小圆角，组内四角皆大圆角；入场 0.92 弹簧放大，高亮时 1→1.05→1 脉冲并叠渐隐描边。
  ChatConversation.tsx: Chat 会话滚动面。内容左右与底部 16px，上下 24px 渐隐遮罩随滚动浮现，距底 64px 以上浮现回最新按钮，贴底时新消息自动跟随。
  ChatExtras.tsx: Chat 辅助件层。粘性时间标、未读线、送达态（已读天蓝双勾）、打字中三点弹跳、回复引用（悬停转主色）、成员与空/加载状态、长消息折叠预览。
  ChatMessage.tsx: Chat 消息行。入向带头像列与作者名（组内隐藏），出向右对齐；正文支持 @提及加粗与长文折叠，bubbleRef 供回复聚焦测量源气泡。
  ChatReplyPreview.tsx: Chat 回复聚焦浮层。遮罩浮现，源气泡副本自原位 FLIP 飞落至会话底部（350ms），取消飞回、发送淡出，带标签行与取消钮。
  Composer.tsx: Chat 输入框。基于 ui/Composer 自适应单行（桌面最小两行），@ 弹出成员建议（16px 头像行），左侧附加动作、右侧圆形发送钮。
  types.ts: Chat 数据契约层。消息与收发状态由应用持有，组件只负责呈现与局部交互。
protocol: 变更时更新此头部，然后检查 CLAUDE.md
