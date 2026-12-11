// [INPUT]: 无依赖
// [OUTPUT]: 导出 ChatMessageData 等类型占位
// [POS]: Chat 数据契约层。消息体与收发状态由应用层持有。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md

export interface ChatMessageData {
  id: string;
  own: boolean;
  text: string;
}
