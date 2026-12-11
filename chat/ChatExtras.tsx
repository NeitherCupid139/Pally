// [INPUT]: 依赖 nsgo 的 View/Text 与 token/colorScheme，依赖 ../components/ui/icon、avatar、empty、skeleton 与 ./types
// [OUTPUT]: 导出 ChatDatePill/ChatUnreadDivider/ChatDeliveryIndicator/ChatTypingIndicator/ChatReplyReference/ChatMemberList/ChatMemberSection/ChatMessageInfo/ChatEmptyState/ChatLoadingState/ChatStatusBar/ChatCollapsibleMessage/ChatReactionChip/ChatMessageActionToolbar/ChatReplyPreview
// [POS]: Chat 辅助件层。时间标、未读线、送达态、打字中、成员与空/加载状态、长消息折叠、反应签与回复引用条。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { colorScheme, signal, Text, token, View, type JSX } from "nsgo";
import { Avatar } from "../components/ui/avatar";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "../components/ui/empty";
import { Icon } from "../components/ui/icon";
import { Skeleton } from "../components/ui/skeleton";
import { cn } from "../components/ui/utils";
import type { ChatDeliveryStatus, ChatMemberData, ChatReactionData } from "./types";

export function ChatDatePill(props: { class?: string; children?: JSX.Element }) {
  const child = props.children;
  return (
    <View class={cn("mx-auto flex h-6 w-fit items-center justify-center rounded-full border border-border bg-popover/90 px-2 backdrop-blur-sm", props.class)}>
      {typeof child === "string" || typeof child === "number" ? (
        <Text class="text-xs font-medium text-foreground">{String(child)}</Text>
      ) : (
        child
      )}
    </View>
  );
}

export function ChatUnreadDivider(props: { class?: string; children?: JSX.Element }) {
  const child = props.children;
  return (
    <View class={cn("my-4 flex flex-row items-center gap-3", props.class)}>
      <View class="h-px flex-1 bg-input" />
      {typeof child === "string" || typeof child === "number" ? (
        <Text class="text-xs font-medium text-foreground">{String(child)}</Text>
      ) : (
        child
      )}
      <View class="h-px flex-1 bg-input" />
    </View>
  );
}

const DELIVERY_ICON: Record<ChatDeliveryStatus, string> = {
  sending: "clock",
  sent: "check",
  delivered: "check",
  read: "check",
  failed: "circle-alert",
};

export function ChatDeliveryIndicator(props: { status: ChatDeliveryStatus; label?: string }) {
  const colorOf = () => {
    if (props.status === "failed") return token("destructive");
    if (props.status === "read") return colorScheme() === "dark" ? "#38bdf8" : "#0284c7";
    return token("muted-foreground");
  };
  return (
    <View accessibilityLabel={props.label ?? props.status} class="flex-row items-center">
      <Icon name={DELIVERY_ICON[props.status]} size={12} color={colorOf()} />
    </View>
  );
}

export function ChatTypingIndicator(props: { label: string; visible?: boolean; class?: string }) {
  if (props.visible === false) return null;
  const dots = [0, 1, 2];
  return (
    <View class={cn("flex flex-row items-center gap-2.5", props.class)}>
      <View class="flex flex-row items-center gap-1 rounded-2xl rounded-bl-md bg-muted/72 px-3 py-3.5">
        {dots.map((i) => (
          <View
            class="size-1.5 rounded-full bg-muted-foreground"
            style={{ animationName: "pulse", animationDuration: "1.4s", animationDelay: `${i * 0.16}s`, animationIterationCount: "infinite" }}
          />
        ))}
      </View>
      <Text class="min-w-0 text-xs text-muted-foreground">{props.label}</Text>
    </View>
  );
}

export function ChatReplyReference(props: {
  author: string;
  preview: string;
  class?: string;
  onPress?: () => void;
}) {
  return (
    <View
      role="button"
      accessibilityLabel={`回复 ${props.author}`}
      onPress={props.onPress}
      class={cn("flex min-w-0 cursor-pointer flex-row items-start gap-1.5", props.class)}
    >
      <Icon name="corner-up-left" size={14} color={token("muted-foreground")} />
      <View class="flex min-w-0 flex-col gap-0.5">
        <Text class="text-xs font-medium text-foreground">{props.author}</Text>
        <Text class="text-xs text-foreground/80" style={{ numberOfLines: 2 }}>{props.preview}</Text>
      </View>
    </View>
  );
}

export function ChatMemberList(props: { members: ChatMemberData[]; class?: string }) {
  return (
    <View class={cn("flex flex-col gap-2", props.class)}>
      {props.members.map((m) => (
        <View class="flex min-w-0 flex-row items-center gap-3">
          <Avatar size={28} name={m.name} fallback={m.initials} />
          <View class="flex min-w-0 flex-1 flex-row flex-wrap items-center gap-x-1.5 gap-y-1">
            <Text class={cn("text-sm", m.dimmed ? "text-muted-foreground" : "font-medium text-foreground")} style={{ numberOfLines: 1 }}>
              {m.name}
            </Text>
            {m.online ? <View class="size-2 rounded-full bg-success" /> : null}
            {m.role ? <Text class="text-xs text-muted-foreground">{m.role}</Text> : null}
          </View>
        </View>
      ))}
    </View>
  );
}

export function ChatMemberSection(props: { label: string; members: ChatMemberData[]; class?: string }) {
  if (props.members.length === 0) return null;
  return (
    <View class={cn("flex flex-col gap-4", props.class)}>
      <Text class="text-xs font-medium text-muted-foreground">{props.label}</Text>
      <ChatMemberList members={props.members} />
    </View>
  );
}

export function ChatMessageInfo(props: {
  message: JSX.Element;
  metadata: JSX.Element;
  groups: { id: string; label: string; icon?: string; members: ChatMemberData[] }[];
}) {
  return (
    <View class="flex flex-col gap-7">
      <View class="mb-7 flex flex-col items-end gap-1">
        <View class="w-fit min-w-0 max-w-[83%]">{props.message}</View>
        <View class="flex flex-row items-center gap-1.5 px-1">{props.metadata}</View>
      </View>
      <View class="flex flex-col gap-7">
        {props.groups.map((g) => (
          <ChatMemberSection label={g.label} members={g.members} />
        ))}
      </View>
    </View>
  );
}

export function ChatEmptyState(props: {
  title: string;
  description?: string;
  icon: string;
  class?: string;
  children?: JSX.Element;
}) {
  return (
    <Empty class={cn("min-h-64 gap-4 py-10", props.class)}>
      <EmptyHeader>
        <EmptyMedia variant="icon" class="mb-2">
          <Icon name={props.icon} size={18} color={token("foreground")} />
        </EmptyMedia>
        <EmptyTitle>{props.title}</EmptyTitle>
        {props.description ? <EmptyDescription>{props.description}</EmptyDescription> : null}
      </EmptyHeader>
      {props.children ? <EmptyContent>{props.children}</EmptyContent> : null}
    </Empty>
  );
}

export function ChatLoadingState(props: { label: string }) {
  return (
    <View accessibilityLabel={props.label} class="flex flex-col gap-4 px-1 py-2">
      <View class="flex flex-row items-center gap-2">
        <Skeleton class="size-7 rounded-full" />
        <Skeleton class="h-10 w-48 rounded-2xl" />
      </View>
      <View class="flex flex-row items-center justify-end gap-2">
        <Skeleton class="h-10 w-40 rounded-2xl" />
        <Skeleton class="size-7 rounded-full" />
      </View>
      <View class="flex flex-row items-center gap-2">
        <Skeleton class="size-7 rounded-full" />
        <Skeleton class="h-10 w-56 rounded-2xl" />
      </View>
      <View class="flex flex-row items-center justify-end gap-2">
        <Skeleton class="h-10 w-32 rounded-2xl" />
        <Skeleton class="size-7 rounded-full" />
      </View>
    </View>
  );
}

export function ChatStatusBar(props: {
  icon?: string;
  text: string;
  tone?: "default" | "destructive";
  class?: string;
  children?: JSX.Element;
}) {
  const destructive = () => (props.tone ?? "default") === "destructive";
  return (
    <View
      class={cn(
        "flex flex-row items-center justify-center gap-2 rounded-lg border border-border bg-muted/50 px-3 py-2",
        props.class,
      )}
      classList={{ "border-destructive/32 bg-destructive/4": destructive() }}
    >
      {props.icon ? (
        <Icon name={props.icon} size={14} color={token(destructive() ? "destructive" : "muted-foreground")} />
      ) : null}
      <Text class="text-xs text-muted-foreground">{props.text}</Text>
      {props.children}
    </View>
  );
}

export function ChatCollapsibleMessage(props: {
  text: string;
  side: "incoming" | "outgoing";
  maxPreviewLength?: number;
  showMoreLabel?: string;
  showLessLabel?: string;
}) {
  const limit = props.maxPreviewLength ?? 180;
  const expanded = signal(false);
  const truncated = props.text.length > limit;
  if (!truncated) {
    return <Text class="text-sm text-foreground">{props.text}</Text>;
  }
  const preview = props.text.slice(0, limit);
  return (
    <View class="flex flex-col gap-1.5">
      <Text class="text-sm text-foreground">{expanded() ? props.text : `${preview}…`}</Text>
      <View role="button" accessibilityLabel={expanded() ? "收起" : "展开"} onPress={() => expanded.set(!expanded())} class="cursor-pointer self-start">
        <Text class="text-xs font-medium text-muted-foreground">{expanded() ? props.showLessLabel ?? "收起" : props.showMoreLabel ?? "展开"}</Text>
      </View>
    </View>
  );
}

export function ChatReactionChip(props: {
  reaction: ChatReactionData;
  onPress?: (emoji: string, selected: boolean) => void;
}) {
  const r = props.reaction;
  return (
    <View
      role="button"
      accessibilityLabel={r.label}
      accessibilityState={{ pressed: r.selected }}
      onPress={() => props.onPress?.(r.emoji, r.selected)}
      class={cn(
        "flex h-6 cursor-pointer flex-row items-center gap-1 rounded-full border px-2 shadow-none",
        r.selected ? "border-primary/48 bg-primary/12 dark:bg-primary/8" : "border-border bg-popover",
      )}
    >
      <Text class="text-xs">{r.emoji}</Text>
      <Text class="text-xs font-medium text-foreground">{r.count}</Text>
    </View>
  );
}

export function ChatMessageActionToolbar(props: { class?: string; children?: JSX.Element }) {
  return (
    <View
      class={cn(
        "flex flex-row items-center gap-0.5 rounded-full border border-border bg-popover p-0.5 shadow-xs",
        props.class,
      )}
    >
      {props.children}
    </View>
  );
}

export function ChatReplyPreview(props: {
  author: string;
  preview: string;
  onCancel?: () => void;
  class?: string;
}) {
  return (
    <View
      class={cn(
        "flex flex-row items-center gap-3 rounded-lg border border-border bg-muted/50 px-3 py-2",
        props.class,
      )}
    >
      <View class="h-8 w-0.5 rounded-full bg-primary" />
      <View class="flex min-w-0 flex-1 flex-col gap-0.5">
        <Text class="text-xs font-medium text-foreground">{props.author}</Text>
        <Text class="text-xs text-muted-foreground" style={{ numberOfLines: 1 }}>{props.preview}</Text>
      </View>
      <View
        role="button"
        accessibilityLabel="取消回复"
        onPress={props.onCancel}
        class="cursor-pointer rounded-md p-1 hover:bg-accent"
      >
        <Icon name="x" size={14} color={token("muted-foreground")} />
      </View>
    </View>
  );
}
