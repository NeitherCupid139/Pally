// [INPUT]: 依赖 nsgo 的 View/Text/createAnimatedValue/effect/reduceMotion/token 与 YNode，依赖 ../components/ui 的 button/icon，依赖 ./ChatBubble 与 ./types
// [OUTPUT]: 导出 ChatReplyPreview 回复聚焦浮层
// [POS]: Chat 回复聚焦。点击回复时全屏遮罩浮现（popover 32% + 顶部渐变），源气泡副本自原位置 FLIP 飞落至会话底部（350ms、cubic-bezier(0.3,0.84,0.24,1)），带标签行、头像列与左上/右上取消钮；取消飞回原位，发送后淡出下沉 6px。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import {
  createAnimatedValue,
  effect,
  reduceMotion,
  signal,
  Text,
  token,
  View,
  type JSX,
  type YNode,
} from "nsgo";
import { Button } from "../components/ui/button";
import { Icon } from "../components/ui/icon";
import { cn } from "../components/ui/utils";
import { ChatMessageBubble } from "./ChatBubble";
import type { ChatSide } from "./types";

export type ChatReplyDismissal = "cancel" | "send";

export function ChatReplyPreview(props: {
  side: ChatSide;
  author: string;
  replyLabel: string;
  cancelLabel: string;
  firstInGroup?: boolean;
  avatar?: JSX.Element;
  sourceNode: YNode | null;
  dismissal: ChatReplyDismissal | null;
  onCancel: () => void;
  onExited: () => void;
  class?: string;
  children?: JSX.Element;
}) {
  const outgoing = props.side === "outgoing";
  const animated = !reduceMotion();
  const ty = createAnimatedValue(0);
  const fade = createAnimatedValue(animated ? 0 : 1);
  const headFade = createAnimatedValue(animated ? 0 : 1);
  const bubbleOpacity = createAnimatedValue(1);
  const measured = signal(!animated);
  const width = signal<number | undefined>(undefined);
  let bubbleNode: YNode | null = null;
  let originY = 0;
  let positioned = false;

  effect(() => {
    let cancelled = false;
    if (!animated) {
      measured.set(true);
      return;
    }
    (async () => {
      const dst = await bubbleNode?.measure();
      const src = await props.sourceNode?.measure();
      if (cancelled || !dst || !src) {
        if (!cancelled) measured.set(true);
        return;
      }
      originY = src.pagePosition.y - dst.pagePosition.y;
      width.set(Math.round(src.bounds.size.width));
      ty.set(originY);
      positioned = true;
      measured.set(true);
      fade.timing(1, { duration: 220, easing: "easeOut" });
      headFade.timing(1, { duration: 180, easing: "easeOut" });
      ty.timing(0, { duration: 350, easing: [0.3, 0.84, 0.24, 1] });
    })();
    return () => {
      cancelled = true;
    };
  });

  effect(() => {
    const dismissal = props.dismissal;
    if (!dismissal || !measured()) return;
    if (!animated) {
      props.onExited();
      return;
    }
    fade.timing(0, { duration: 220, easing: "easeOut" });
    headFade.timing(0, { duration: 180, easing: "easeOut" });
    if (dismissal === "cancel" && positioned) {
      ty.timing(originY, { duration: 350, easing: [0.3, 0.84, 0.24, 1] }).then(() => props.onExited());
    } else {
      bubbleOpacity.timing(0, { duration: 300, easing: [0.22, 1, 0.36, 1] });
      ty.timing(6, { duration: 300, easing: [0.22, 1, 0.36, 1] }).then(() => props.onExited());
    }
  });

  const popover = token("popover");
  const header = (
    <View class={cn("flex h-4 flex-row items-center gap-2 px-1", outgoing && "justify-end")} style={{ opacity: headFade }}>
      <Text class="min-w-0 flex-1 text-xs font-medium text-muted-foreground" style={{ numberOfLines: 1 }}>
        {props.dismissal ? props.author : props.replyLabel}
      </Text>
    </View>
  );

  const bubble = (
    <View
      class={cn(
        "relative max-w-full rounded-2xl bg-popover",
        props.firstInGroup !== false && (outgoing ? "rounded-se-md" : "rounded-ss-md"),
        outgoing && "self-end",
      )}
      style={{ width: width(), opacity: measured() ? bubbleOpacity : 0 }}
      ref={(n: YNode) => {
        bubbleNode = n;
      }}
    >
      <ChatMessageBubble side={props.side} firstInGroup={props.firstInGroup !== false}>
        {props.children}
      </ChatMessageBubble>
      <View
        class="absolute -top-2.5 z-10"
        style={outgoing ? { left: -10 } : { right: -10 }}
      >
        <Button
          variant="outline"
          size="icon-xs"
          class="size-6 rounded-full"
          accessibilityLabel={props.cancelLabel}
          onPress={() => props.onCancel()}
        >
          <Icon name="x" size={14} color={token("foreground")} />
        </Button>
      </View>
    </View>
  );

  return (
    <View class={cn("absolute inset-0", props.class)}>
      <View
        role="button"
        accessibilityLabel={props.cancelLabel}
        onPress={() => props.onCancel()}
        class="absolute inset-0 z-40 bg-popover/32 backdrop-blur-sm"
        style={{ opacity: fade }}
      >
        <View
          class="absolute inset-x-0 top-0 h-6"
          style={{ backgroundImage: `linear-gradient(to bottom, ${popover}, transparent)` }}
        />
      </View>
      <View class="pointer-events-none absolute inset-0 z-50 flex-col overflow-hidden">
        <View class="flex-1 flex-col justify-end py-4">
          <View class="mx-4">
            <View
              class="absolute -inset-x-4 -top-20 -bottom-4"
              style={{
                opacity: fade,
                backgroundImage: `linear-gradient(to top, ${popover} calc(100% - 4rem), transparent)`,
              }}
            />
            <View style={{ transform: [{ translateY: ty }] }}>
              {outgoing ? (
                <View class="flex flex-col items-end gap-1">
                  {header}
                  {bubble}
                </View>
              ) : (
                <View class="flex flex-row items-start gap-2">
                  <View class="w-7 shrink-0" style={{ opacity: headFade }}>
                    {props.avatar}
                  </View>
                  <View class="flex min-w-0 flex-1 flex-col gap-1">
                    {header}
                    {bubble}
                  </View>
                </View>
              )}
            </View>
          </View>
        </View>
      </View>
    </View>
  );
}
