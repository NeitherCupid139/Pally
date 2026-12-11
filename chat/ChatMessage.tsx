// [INPUT]: 依赖 nsgo 的 View/Text，依赖 ../components/ui/avatar 与 ./ChatBubble、./types
// [OUTPUT]: 导出 ChatMessage 与 ChatMessageText
// [POS]: Chat 消息行。入向带头像列与作者名（组内隐藏），出向右对齐；正文支持 @提及加粗。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { Text, View, type JSX } from "nsgo";
import { Avatar } from "../components/ui/avatar";
import { cn } from "../components/ui/utils";
import { ChatBubbleReactions, ChatMessageBubble } from "./ChatBubble";
import type { ChatMessageData } from "./types";

export function ChatMessageText(props: { text: string; mentions?: string[]; class?: string }) {
  const names = new Set((props.mentions ?? []).map((n) => `@${n}`));
  const parts = props.text.split(/(@(?:[\w.-]|[\u4e00-\u9fa5])+)/);
  return (
    <Text class={cn("text-sm leading-snug text-foreground", props.class)}>
      {parts.map((part, index) => {
        const prev = parts[index - 1] ?? "";
        if (index > 0 && !/(?:^|\s)$/.test(prev)) return part;
        const mention = names.has(part) ? part : part.replace(/[.-]+$/, "");
        if (!names.has(mention)) return part;
        return (
          <>
            <Text class="font-medium text-foreground">{mention}</Text>
            {part.slice(mention.length)}
          </>
        );
      })}
    </Text>
  );
}

export interface ChatMessageProps {
  message: ChatMessageData;
  actions?: JSX.Element;
  reactions?: JSX.Element;
  footer?: JSX.Element;
  highlighted?: boolean;
  onReplyPress?: () => void;
}

export function ChatMessage(props: ChatMessageProps) {
  const m = props.message;
  const outgoing = m.side === "outgoing";
  const grouped = Boolean(m.grouped);
  return (
    <View class={cn("flex flex-col gap-1", outgoing ? "items-end" : "items-start")}>
      {!outgoing && !grouped && m.author ? (
        <View class={cn("px-1", m.initials || m.author ? "ml-9" : "")}>
          <Text class="text-xs font-medium text-muted-foreground">{m.author}</Text>
        </View>
      ) : null}
      <View class={cn("flex w-full flex-row gap-2", outgoing && "flex-row-reverse")}>
        {!outgoing ? (
          <View class="w-7 shrink-0 items-start">
            {!grouped && m.initials ? <Avatar size={28} name={m.author} fallback={m.initials} /> : null}
          </View>
        ) : null}
        <View class={cn("flex min-w-0 flex-col gap-1", outgoing ? "items-end" : "items-start", "max-w-[83%]")}>
          {m.replyTo ? (
            <View class="flex flex-row items-start gap-1.5 px-1">
              <Text class="text-xs text-muted-foreground">↩</Text>
              <View class="flex flex-col gap-0.5">
                <Text class="text-xs font-medium text-foreground">{m.replyTo.author}</Text>
                <Text class="text-xs text-muted-foreground" style={{ numberOfLines: 1 }}>{m.replyTo.preview}</Text>
              </View>
            </View>
          ) : null}
          <View class={cn("flex w-full min-w-0 flex-row items-center gap-2", outgoing && "flex-row-reverse")}>
            <View class="min-w-0 max-w-full shrink">
              <ChatMessageBubble side={m.side} firstInGroup={!grouped} highlighted={props.highlighted}>
                <ChatMessageText text={m.text} mentions={m.mentions} />
              </ChatMessageBubble>
            </View>
            {props.actions}
          </View>
          {props.reactions ?? (m.reactions && m.reactions.length > 0 ? (
            <ChatBubbleReactions>
              {m.reactions.map((r) => (
                <View class="flex h-6 flex-row items-center gap-1 rounded-full border border-border bg-popover px-2">
                  <Text class="text-xs">{r.emoji}</Text>
                  <Text class="text-xs font-medium text-foreground">{r.count}</Text>
                </View>
              ))}
            </ChatBubbleReactions>
          ) : null)}
          {props.footer ?? (
            <View class="flex flex-row items-center gap-1.5 px-1 pt-0.5">
              {m.time ? <Text class="text-[10px] text-muted-foreground">{m.time}</Text> : null}
            </View>
          )}
        </View>
      </View>
    </View>
  );
}
