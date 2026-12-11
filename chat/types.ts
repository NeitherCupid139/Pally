// [INPUT]: 无依赖
// [OUTPUT]: 导出聊天数据类型：消息、反应、成员、投递状态
// [POS]: Chat 数据契约层。消息与收发状态由应用持有，组件只负责呈现与局部交互。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md

export type ChatSide = "incoming" | "outgoing";
export type ChatDeliveryStatus = "sending" | "sent" | "delivered" | "read" | "failed";

export interface ChatReactionData {
  emoji: string;
  count: number;
  selected: boolean;
  label: string;
}

export interface ChatMessageData {
  id: string;
  side: ChatSide;
  author?: string;
  initials?: string;
  text: string;
  time?: string;
  status?: ChatDeliveryStatus;
  grouped?: boolean;
  mentions?: string[];
  reactions?: ChatReactionData[];
  replyTo?: { author: string; preview: string };
}

export interface ChatMemberData {
  id: string;
  name: string;
  initials: string;
  role?: string;
  dimmed?: boolean;
  online?: boolean;
}
