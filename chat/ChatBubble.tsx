// [INPUT]: 依赖 nsgo 的 View，依赖 ../components/ui/utils
// [OUTPUT]: 导出 ChatBubble/ChatMessageBubble/ChatBubbleReactions
// [POS]: Chat 气泡。入向前景色 4%、出向 12%，首条在发送侧收小圆角，组内四角皆大圆角。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { View, type JSX } from "nsgo";
import { cn } from "../components/ui/utils";
import type { ChatSide } from "./types";

export function ChatBubble(props: {
  align?: "start" | "end";
  variant?: "default" | "muted";
  grouped?: boolean;
  class?: string;
  children?: JSX.Element;
}) {
  const align = props.align ?? "start";
  const variant = props.variant ?? "default";
  return (
    <View
      class={cn(
        "relative flex min-w-0 flex-col gap-2 rounded-2xl px-3.5 py-2.5 text-foreground text-sm",
        variant === "default" ? "bg-foreground/12" : "bg-foreground/4",
        !props.grouped && (align === "end" ? "rounded-se-md" : "rounded-ss-md"),
        props.class,
      )}
    >
      {props.children}
    </View>
  );
}

export function ChatMessageBubble(props: {
  side: ChatSide;
  firstInGroup?: boolean;
  highlighted?: boolean;
  class?: string;
  children?: JSX.Element;
}) {
  const outgoing = props.side === "outgoing";
  return (
    <View
      class={cn(
        "relative",
        props.highlighted && "rounded-2xl outline outline-2 outline-foreground/25 outline-offset-2",
        props.class,
      )}
    >
      <ChatBubble
        align={outgoing ? "end" : "start"}
        variant={outgoing ? "default" : "muted"}
        grouped={props.firstInGroup === false}
      >
        {props.children}
      </ChatBubble>
    </View>
  );
}

export function ChatBubbleReactions(props: { class?: string; children?: JSX.Element }) {
  return <View class={cn("flex flex-row flex-wrap gap-1 px-0.5", props.class)}>{props.children}</View>;
}
