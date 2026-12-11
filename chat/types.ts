// [INPUT]: 无依赖
// [OUTPUT]: 导出聊天数据类型：消息、反应、成员、投递状态、回复目标
// [POS]: Chat 数据契约层。消息与收发状态由应用持有，组件只负责呈现与局部交互。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md

export type ChatSide = "incoming" | "outgoing";
export type ChatDeliveryStatus = "sending" | "sent" | "delivered" | "read" | "failed";

export interface ChatReactionData {
  emoji: string;
  count: number;
  selected: boolean;
  label: string;
  /** 做出回应的成员名，供反应签浮层列出。 */
  reactors?: string[];
}

export interface ChatReplyToData {
  author: string;
  preview: string;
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
  replyTo?: ChatReplyToData;
}

export interface ChatMemberData {
  id: string;
  name: string;
  initials: string;
  role?: string;
  dimmed?: boolean;
  online?: boolean;
}

/** 反应选项，供 composer/反应选择器展示。 */
export interface ChatReactionOption {
  emoji: string;
  label: string;
}
