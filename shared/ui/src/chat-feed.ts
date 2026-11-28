import type { Message } from "./data"

/** 对话 feed 快照的应用判定：壳按 `pally.chatSeq` 游标增量消费 assistant 行。 */
export interface ChatFeedRowLite {
  seq: number
  text: string
}

/** 快照行 → 本轮要应用的行（新行在前，其余按快照顺序）。泛型保住调用方的完整行
 * 类型（应用层还要读 `bot_id` / `created_at` / `source_message_id`）。
 * `cursor` 是调用时刻的游标（select 内部不推进游标，由调用方按返回的新行推进）。 */
export function selectChatRowsToApply<T extends ChatFeedRowLite>(
  rows: T[],
  cursor: number,
  consumedTexts: ReadonlyMap<number, string>,
): T[] {
  const fresh: T[] = []
  const restale: T[] = []
  for (const row of rows) {
    const seen = consumedTexts.get(row.seq)
    if (seen === undefined) {
      if (row.seq > cursor) fresh.push(row)
      else restale.push(row)
    } else if (seen !== row.text) {
      restale.push(row)
    }
  }
  return [...fresh, ...restale]
}

/** 按稳定 sourceMessageId 原位更新或按时间戳插位写入助理消息。 */
export function upsertStableAssistantMessage(
  messages: Message[],
  identity: { botId: string; taskId?: string; sourceMessageId: string },
  text: string,
  streamId?: string,
  streamComplete = true,
  insertSentAt?: number,
): Message[] {
  let matched = false
  const next = messages.map((message) => {
    if (message.kind !== "bot" || message.id !== identity.sourceMessageId || (identity.taskId !== undefined && message.taskId !== undefined && message.taskId !== identity.taskId)) return message
    matched = true
    return {
      ...message,
      text,
      ...(identity.taskId ? { taskId: identity.taskId } : {}),
      ...(streamId ? { streamId } : {}),
      streamComplete: message.streamComplete === true || streamComplete,
    }
  })
  if (matched) return next
  const created: Message = {
    id: identity.sourceMessageId,
    kind: "bot",
    text,
    ...(identity.taskId ? { taskId: identity.taskId } : {}),
    ...(streamId ? { streamId } : {}),
    streamComplete,
    sentAt: insertSentAt ?? Date.now(),
  }
  if (insertSentAt === undefined) return [...messages, created]
  const at = messages.findIndex((m) => (m.sentAt ?? 0) > insertSentAt)
  if (at < 0) return [...messages, created]
  return [...messages.slice(0, at), created, ...messages.slice(at)]
}
