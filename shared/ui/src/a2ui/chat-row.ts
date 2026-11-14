import type { Message } from "../data"

/** Updates the server-owned global source row; taskId adds a scope check when available. */
export function upsertStableAssistantMessage(
  messages: Message[],
  identity: { botId: string; taskId?: string; sourceMessageId: string },
  text: string,
  streamId?: string,
  streamComplete = true,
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
  return [...messages, {
    id: identity.sourceMessageId,
    kind: "bot",
    text,
    ...(identity.taskId ? { taskId: identity.taskId } : {}),
    ...(streamId ? { streamId } : {}),
    streamComplete,
    sentAt: Date.now(),
  }]
}

export function streamFrameMatchesReceipt(
  frame: { botId: string; taskId: string; sessionId: string; sourceMessageId: string; streamId: string },
  receipt: { botId: string; taskId: string; sessionId: string; sourceMessageId: string; streamId: string },
): boolean {
  return frame.botId === receipt.botId && frame.taskId === receipt.taskId && frame.sessionId === receipt.sessionId && frame.sourceMessageId === receipt.sourceMessageId && frame.streamId === receipt.streamId && receipt.taskId === receipt.sessionId
}
