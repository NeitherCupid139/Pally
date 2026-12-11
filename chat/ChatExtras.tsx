// [INPUT]: 依赖 nsgo 的 View/Text 与 token/colorScheme/createAnimatedValue/effect/reduceMotion，依赖 ../components/ui 的 icon、avatar、empty、skeleton、collapsible 与 ./types
// [OUTPUT]: 导出 ChatDatePill/ChatUnreadDivider/ChatDeliveryIndicator/ChatTypingIndicator/ChatReplyReference/ChatMemberList/ChatMemberSection/ChatMessageInfo/ChatEmptyState/ChatLoadingState/ChatStatusBar/ChatCollapsibleMessage
// [POS]: Chat 辅助件层。时间标粘性悬浮、未读线、送达态（已读天蓝双勾）、打字中三点逐帧弹跳（1.4s）、回复引用、成员与消息信息、空/加载状态、长消息折叠（500 字预览）。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import {
  Animated,
  colorScheme,
  createAnimatedValue,
  effect,
  reduceMotion,
  signal,
  Text,
  token,
  View,
  type JSX,
} from "nsgo";
import { Avatar } from "../components/ui/avatar";
import { Collapsible, CollapsiblePanel } from "../components/ui/collapsible";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "../components/ui/empty";
import { Icon } from "../components/ui/icon";
import { Skeleton } from "../components/ui/skeleton";
import { cn } from "../components/ui/utils";
import type { ChatDeliveryStatus, ChatMemberData } from "./types";

export function ChatDatePill(props: { class?: string; children?: JSX.Element }) {
  const child = props.children;
  return (
    <View
      class={cn(
        "pointer-events-none sticky top-4 z-20 mx-auto flex h-6 w-auto items-center justify-center rounded-full border border-border bg-popover/90 px-2 backdrop-blur-xs",
        props.class,
      )}
    >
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
    <View class={cn("my-4 flex flex-row items-center gap-3 font-medium text-foreground text-xs", props.class)}>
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
  delivered: "check-check",
  read: "check-check",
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

function TypingDot(props: { delay: number }) {
  const phase = createAnimatedValue(0);
  effect(() => {
    if (reduceMotion()) {
      phase.set(1);
      return;
    }
    phase.keyframes(
      [
        { offset: 0, value: 0 },
        { offset: 0.22, value: 0.22 },
        { offset: 0.44, value: 0.44 },
        { offset: 1, value: 1 },
      ],
      { duration: 1400, delay: props.delay, easing: "easeInOut", iterations: "infinite" },
    );
  });
  const range = [0, 0.22, 0.44, 1];
  const translateY = phase.interpolate({ inputRange: range, outputRange: [0, -2, 0, 0], extrapolate: "clamp" });
  const scale = phase.interpolate({ inputRange: range, outputRange: [0.8, 1.1, 0.8, 0.8], extrapolate: "clamp" });
  const opacity = phase.interpolate({ inputRange: range, outputRange: [0.4, 1, 0.4, 0.4], extrapolate: "clamp" });
  return (
    <View
      class="size-1.5 rounded-full bg-muted-foreground"
      style={{ opacity, transform: [{ translateY }, { scale }] }}
    />
  );
}

export function ChatTypingIndicator(props: { label: string; visible?: boolean; class?: string }) {
  const visible = () => props.visible ?? true;
  const contentHeight = signal(0);
  const bubbleScale = createAnimatedValue(reduceMotion() ? 1 : 0.92);
  effect(() => {
    if (!visible() || reduceMotion()) {
      bubbleScale.set(1);
      return;
    }
    Animated.timing(bubbleScale, { toValue: 1, duration: 200, easing: [0.22, 1, 0.36, 1] }).start();
  });
  return (
    <View
      style={{
        overflow: "hidden",
        height: visible() ? contentHeight() : 0,
        opacity: visible() ? 1 : 0,
        transitionProperty: "height, opacity",
        transitionDuration: "200ms",
        transitionTimingFunction: "cubic-bezier(0.22, 1, 0.36, 1)",
      }}
    >
      <View
        accessibilityLabel={props.label}
        class={cn("flex flex-row items-center gap-2.5", props.class)}
        onLayout={(e) => contentHeight.set(e.bounds.size.height)}
      >
        <View
          class="origin-bottom-left flex flex-row items-center gap-1 rounded-2xl rounded-bl-md bg-muted/72 px-3 py-3.5"
          style={{ transform: [{ scale: bubbleScale }], transformOrigin: "bottom left" }}
        >
          <TypingDot delay={0} />
          <TypingDot delay={160} />
          <TypingDot delay={320} />
        </View>
        <Text class="min-w-0 text-xs text-muted-foreground">{props.label}</Text>
      </View>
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
      class={cn("group/reply-reference flex min-w-0 cursor-pointer flex-row items-start gap-1.5 text-xs", props.class)}
    >
      <View
        class="mt-0.5 shrink-0 opacity-64 transition-opacity group-hover/reply-reference:opacity-100"
        style={{ marginTop: 2 }}
      >
        <Icon name="corner-down-right" size={14} color={token("foreground")} />
      </View>
      <View class="flex min-w-0 flex-col gap-0.5">
        <Text class="text-xs font-medium text-foreground transition-colors hover:text-primary">{props.author}</Text>
        <Text class="text-xs text-foreground/80 transition-colors hover:text-primary" style={{ numberOfLines: 2 }}>
          {props.preview}
        </Text>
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
            <Text
              class={cn("text-sm", m.dimmed ? "text-muted-foreground" : "font-medium text-foreground")}
              style={{ numberOfLines: 1 }}
            >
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

export function ChatMemberSection(props: {
  label: string;
  icon?: string;
  members: ChatMemberData[];
  class?: string;
}) {
  if (props.members.length === 0) return null;
  return (
    <View class={cn("flex flex-col gap-4", props.class)}>
      <View class="flex flex-row items-center gap-2">
        {props.icon ? <Icon name={props.icon} size={14} color={token("muted-foreground")} /> : null}
        <Text class="text-xs font-medium text-muted-foreground">{props.label}</Text>
      </View>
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
    <View>
      <View class="mb-7 flex flex-col items-end gap-1">
        <View class="w-auto min-w-0 max-w-[83%]">{props.message}</View>
        <View class="flex flex-row items-center gap-1.5 px-1 pt-0.5 text-[10px] text-muted-foreground">{props.metadata}</View>
      </View>
      <View class="flex flex-col gap-7">
        {props.groups.map((g) => (
          <ChatMemberSection label={g.label} icon={g.icon} members={g.members} />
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
        <EmptyMedia variant="icon" class="mb-2 bg-popover">
          <Icon name={props.icon} size={18} color={token("foreground")} />
        </EmptyMedia>
        <EmptyTitle>{props.title}</EmptyTitle>
        {props.description ? <EmptyDescription>{props.description}</EmptyDescription> : null}
      </EmptyHeader>
      {props.children ? <EmptyContent>{props.children}</EmptyContent> : null}
    </Empty>
  );
}

const LOADING_SIDES = ["incoming", "outgoing", "incoming", "outgoing"] as const;

export function ChatLoadingState(props: { label: string; class?: string }) {
  return (
    <View accessibilityLabel={props.label} class={cn("flex flex-col gap-5 py-4", props.class)}>
      {LOADING_SIDES.map((side) => {
        const incoming = side === "incoming";
        return (
          <View class="flex flex-col gap-1">
            {incoming ? (
              <View class="px-1" style={{ marginLeft: 36 }}>
                <Skeleton class="h-3 w-20" />
              </View>
            ) : null}
            <View class={cn("flex w-full min-w-0 flex-row items-start gap-2", !incoming && "flex-row-reverse")}>
              {incoming ? <Skeleton class="size-7 rounded-full" /> : null}
              <View class={cn("flex min-w-0 flex-1 flex-col gap-1", incoming ? "items-start" : "items-end")}>
                <Skeleton
                  class={cn(
                    "h-11 w-56 max-w-[83%] rounded-2xl",
                    incoming ? "rounded-ss-md" : "rounded-se-md",
                  )}
                />
                <Skeleton class="mx-1 h-2 w-9" />
              </View>
            </View>
          </View>
        );
      })}
    </View>
  );
}

export function ChatStatusBar(props: {
  title?: string;
  description?: string;
  action?: JSX.Element;
  class?: string;
  children?: JSX.Element;
}) {
  return (
    <View
      class={cn(
        "flex shrink-0 flex-row items-center justify-between gap-3 border-y border-border/60 bg-muted/72 px-5 py-2.5",
        props.class,
      )}
    >
      <View class="min-w-0 flex-col text-xs">
        <Text class="text-xs font-medium text-foreground">{props.title ?? ""}</Text>
        {props.description ? (
          <Text class="mt-1 text-xs text-muted-foreground">{props.description}</Text>
        ) : null}
      </View>
      {props.action ?? props.children}
    </View>
  );
}

function splitPreview(text: string, limit: number): { preview: string; hasMore: boolean } {
  if (text.length <= limit) return { preview: text, hasMore: false };
  const safeLimit = Math.max(1, Math.floor(limit));
  let splitAt = safeLimit;
  const paragraphBreak = text.lastIndexOf("\n\n", safeLimit);
  if (paragraphBreak > safeLimit / 2) {
    splitAt = paragraphBreak;
  } else {
    for (let index = safeLimit; index > 0; index--) {
      if (/\s/u.test(text[index] ?? "")) {
        splitAt = index;
        break;
      }
    }
  }
  const code = text.charCodeAt(splitAt);
  if (code >= 0xdc00 && code <= 0xdfff) splitAt = splitAt === 1 ? 2 : splitAt - 1;
  const preview = text.slice(0, splitAt).trimEnd();
  const remainder = text.slice(splitAt).trimStart();
  return { preview, hasMore: remainder.length > 0 };
}

export function ChatCollapsibleMessage(props: {
  text: string;
  side: "incoming" | "outgoing";
  maxPreviewLength?: number;
  defaultOpen?: boolean;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  showMoreLabel?: string;
  showLessLabel?: string;
  renderText?: (text: string) => JSX.Element;
  class?: string;
}) {
  const renderText =
    props.renderText ??
    ((t: string) => <Text class="text-sm leading-[1.55] text-foreground">{t}</Text>);
  const { preview, hasMore } = splitPreview(props.text, props.maxPreviewLength ?? 500);
  if (!hasMore) {
    return <View class={cn("min-w-0", props.class)}>{renderText(props.text)}</View>;
  }
  const internal = signal(props.defaultOpen ?? false);
  const openOf = () => props.open ?? internal();
  const setOpen = (next: boolean) => {
    if (props.open === undefined) internal.set(next);
    props.onOpenChange?.(next);
  };
  const outgoing = props.side === "outgoing";
  return (
    <Collapsible
      open={openOf()}
      defaultOpen={props.defaultOpen}
      onOpenChange={setOpen}
      class={cn("flex min-w-0 flex-col", props.class)}
    >
      <View classList={{ hidden: openOf() }}>{renderText(preview)}</View>
      <CollapsiblePanel>
        <View classList={{ invisible: !openOf() }}>{renderText(props.text)}</View>
      </CollapsiblePanel>
      <View
        role="button"
        accessibilityLabel={openOf() ? props.showLessLabel : props.showMoreLabel}
        accessibilityState={{ expanded: openOf() }}
        onPress={() => setOpen(!openOf())}
        class="mt-2 flex cursor-pointer flex-row items-center gap-1 self-start"
      >
        <Text
          class={cn(
            "text-xs transition-colors",
            outgoing ? "text-foreground/80 hover:text-foreground" : "text-muted-foreground hover:text-foreground",
          )}
        >
          {openOf() ? props.showLessLabel ?? "收起" : props.showMoreLabel ?? "展开"}
        </Text>
        <Icon
          name={openOf() ? "chevron-up" : "chevron-down"}
          size={14}
          color={token(outgoing ? "foreground" : "muted-foreground")}
        />
      </View>
    </Collapsible>
  );
}
