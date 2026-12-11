module: chat/
level: L2
parent: CLAUDE.md
members:
  ChatApp.tsx: Chat UI 调试面，由画廊的 Chat 卡进入。本地状态模拟收发、打字中与回复流程。
  ChatBubble.tsx: Chat 气泡。入向前景色 4%、出向 12%，首条在发送侧收小圆角，组内四角皆大圆角。
  ChatConversation.tsx: Chat 会话滚动面。内容内边距 16px，离开底部时浮现回最新按钮，overlay 槽贴底覆盖。
  ChatExtras.tsx: Chat 辅助件层。时间标、未读线、送达态、打字中、成员与空/加载状态、长消息折叠、反应签与回复引用条。
  ChatMessage.tsx: Chat 消息行。入向带头像列与作者名（组内隐藏），出向右对齐；正文支持 @提及加粗。
  Composer.tsx: Chat 输入框。12px 圆角边框面，左附加动作、右发送钮；输入 @ 弹出成员建议，选中插入提及。
  types.ts: Chat 数据契约层。消息与收发状态由应用持有，组件只负责呈现与局部交互。
protocol: 变更时更新此头部，然后检查 CLAUDE.md
