// [INPUT]: 依赖 nsgo 的 View/Text 与 YNode，依赖 ../components/ui/avatar、./ChatBubble、./ChatExtras(回复引用/折叠)、./ChatActions(反应签) 与 ./types
// [OUTPUT]: 导出 ChatMessage 与 ChatMessageText
// [POS]: Chat 消息行。入向带头像列与作者名（组内隐藏头像仍留列对齐），出向右对齐；正文 1.55 行高、@提及加粗、长文折叠；反应签与悬浮操作条随消息呈现，bubbleRef 供回复聚焦测量源气泡。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { Text, View, type JSX, type YNode } from "nsgo";
import { Avatar } from "../components/ui/avatar";
import { cn } from "../components/ui/utils";
import { ChatBubbleReactions, ChatMessageBubble } from "./ChatBubble";
import { ChatReactionChip } from "./ChatActions";
import { ChatCollapsibleMessage, ChatReplyReference } from "./ChatExtras";
import type { ChatMessageData } from "./types";

function mentionParts(line: string, names: Set<string>): JSX.Element {
  const segs = line.split(/(@(?:[\w\u4e00-\u9fa5.-])+)/);
  return segs.map((part, index) => {
    const prev = segs[index - 1] ?? "";
    if (index > 0 && !/(?:^|\s)$/.test(prev)) return part;
    const mention = names.has(part) ? part : part.replace(/[.-]+$/, "");
    if (!names.has(mention)) return part;
    return (
      <>
        <Text class="font-medium text-foreground">{mention}</Text>
        {part.slice(mention.length)}
      </>
    );
  });
}

export function ChatMessageText(props: { text: string; mentions?: string[]; class?: string }) {
  const names = new Set((props.mentions ?? []).map((n) => `@${n}`));
  const lines = props.text.split("\n");
  return (
    <View class={cn("flex flex-col", props.class)}>
      {lines.map((line) => (
        <Text class="text-sm leading-[1.55] text-foreground">{line === "" ? " " : mentionParts(line, names)}</Text>
      ))}
    </View>
  );
}

export interface ChatMessageProps {
  message: ChatMessageData;
  actions?: JSX.Element;
  reactions?: JSX.Element;
  footer?: JSX.Element;
  highlighted?: boolean;
  animateEntrance?: boolean;
  bubbleRef?: { current: YNode | null };
  onReplyPress?: () => void;
  onReactionPress?: (emoji: string) => void;
  class?: string;
}

export function ChatMessage(props: ChatMessageProps) {
  const m = props.message;
  const outgoing = m.side === "outgoing";
  const grouped = Boolean(m.grouped);
  const hasAvatar = !outgoing && Boolean(m.initials);
  const showAuthor = !outgoing && !grouped && Boolean(m.author);

  const body =
    m.text.length > 500 ? (
      <ChatCollapsibleMessage
        text={m.text}
        side={m.side}
        showMoreLabel="展开全文"
        showLessLabel="收起"
        renderText={(t: string) => <ChatMessageText text={t} mentions={m.mentions} />}
      />
    ) : (
      <ChatMessageText text={m.text} mentions={m.mentions} />
    );

  const reactions =
    props.reactions ??
    (m.reactions && m.reactions.length > 0 ? (
      <ChatBubbleReactions>
        {m.reactions.map((r) => (
          <ChatReactionChip
            emoji={r.emoji}
            count={r.count}
            selected={r.selected}
            label={r.label}
            reactors={r.reactors}
            onPress={() => props.onReactionPress?.(r.emoji)}
          />
        ))}
      </ChatBubbleReactions>
    ) : null);

  const footer =
    props.footer ??
    (m.time ? (
      <View class={cn("flex flex-row items-center gap-1.5 px-1 pt-0.5", outgoing && "justify-end")}>
        <Text class="text-[.625rem] text-muted-foreground">{m.time}</Text>
      </View>
    ) : null);

  return (
    <View class={cn("group/message relative flex scroll-m-8 flex-col gap-1 rounded-xl outline-none", props.class)}>
      {showAuthor ? (
        <View class="px-1" style={{ marginLeft: hasAvatar ? 36 : 0 }}>
          <Text class="text-xs font-medium text-muted-foreground">{m.author}</Text>
        </View>
      ) : null}
      <View class={cn("flex w-full min-w-0 flex-row items-start gap-2", outgoing && "flex-row-reverse")}>
        {hasAvatar ? (
          <View class="w-7 shrink-0">{!grouped ? <Avatar size={28} name={m.author} fallback={m.initials} /> : null}</View>
        ) : null}
        <View class={cn("flex min-w-0 flex-col flex-1 gap-1", outgoing ? "items-end" : "items-start")}>
          {m.replyTo ? (
            <ChatReplyReference author={m.replyTo.author} preview={m.replyTo.preview} class="px-1" />
          ) : null}
          <View class={cn("flex w-full min-w-0 flex-row items-center gap-2", outgoing && "flex-row-reverse")}>
            <View
              class="relative min-w-0 max-w-[83%] shrink"
              ref={(n: YNode) => {
                if (props.bubbleRef) props.bubbleRef.current = n;
              }}
            >
              <ChatMessageBubble
                side={m.side}
                firstInGroup={!grouped}
                highlighted={props.highlighted}
                animateEntrance={props.animateEntrance}
              >
                {body}
              </ChatMessageBubble>
            </View>
            {props.actions}
          </View>
          {reactions}
          {footer}
        </View>
      </View>
    </View>
  );
}
