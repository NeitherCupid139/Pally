export type MessageSide = "user" | "bot"

export const MESSAGE_COMPACT_WIDTH = 480
export const MESSAGE_BUBBLE_MAX_WIDTH = 620

export function messageRowLayout(side: MessageSide, viewportWidth: number) {
  const user = side === "user"
  const compact = viewportWidth < MESSAGE_COMPACT_WIDTH
  return {
    bubbleWidth: "78%" as const,
    bubbleMaxWidth: MESSAGE_BUBBLE_MAX_WIDTH,
    bubbleMinWidth: 0,
    toolsWidth: "22%" as const,
    rowDirection: user ? ("row-reverse" as const) : ("row" as const),
    rowJustify: "flex-start" as const,
    toolsAlign: user ? ("flex-end" as const) : ("flex-start" as const),
    metaAlign: user ? ("end" as const) : ("start" as const),
    compact,
    buttonSize: compact ? 18 : 22,
  }
}
