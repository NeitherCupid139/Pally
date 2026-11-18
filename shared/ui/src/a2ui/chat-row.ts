import type { Message } from "../data"

/** Updates the server-owned global source row; taskId adds a scope check when available.
 *  `insertSentAt` 只在**新建**行时生效：带值 = 按时间戳插进会话的正确位置（feed
 *  补放旧行——历史缺口行的 seq 位置在时间上早于会话尾部，尾部追加会排错日次）；
 *  不带 = 追加到尾部（流式路径，行本来就是最新的）。已存在的行永远原位更新。 */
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

export function streamFrameMatchesReceipt(
  frame: { botId: string; taskId: string; sessionId: string; sourceMessageId: string; streamId: string },
  receipt: { botId: string; taskId: string; sessionId: string; sourceMessageId: string; streamId: string },
): boolean {
  return frame.botId === receipt.botId && frame.taskId === receipt.taskId && frame.sessionId === receipt.sessionId && frame.sourceMessageId === receipt.sourceMessageId && frame.streamId === receipt.streamId && receipt.taskId === receipt.sessionId
}
