export type MessageSide = "user" | "bot"

export const MESSAGE_COMPACT_WIDTH = 480
export const MESSAGE_BUBBLE_MAX_WIDTH = 620

export function messageRowLayout(side: MessageSide, viewportWidth: number) {
  const user = side === "user"
  const compact = viewportWidth < MESSAGE_COMPACT_WIDTH
  return {
    // 气泡列按内容收缩（flexShrink 1 + maxWidth），长文本受 78% 视口与 620pt 双上限；
    // 短消息时操作列紧贴气泡边缘，不再隔着固定列宽的空白。
    bubbleMaxWidth: Math.min(viewportWidth * 0.78, MESSAGE_BUBBLE_MAX_WIDTH),
    bubbleMinWidth: 0,
    rowDirection: user ? ("row-reverse" as const) : ("row" as const),
    rowJustify: "flex-start" as const,
    toolsAlign: user ? ("flex-end" as const) : ("flex-start" as const),
    metaAlign: user ? ("end" as const) : ("start" as const),
    compact,
    buttonSize: compact ? 18 : 22,
  }
}
