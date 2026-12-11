// [INPUT]: 依赖 nsgo 的 View/Animated/createAnimatedValue/reduceMotion/effect，依赖 ../components/ui/utils 与 ./types
// [OUTPUT]: 导出 ChatBubble/ChatMessageBubble/ChatBubbleReactions
// [POS]: Chat 气泡。入向前景色 4%、出向 12%；首条在发送侧收小圆角，组内四角皆大圆角。消息入场自 0.92 按 0.35s/回弹 0.45 弹簧放大，被高亮时 1→1.05→1 脉冲并叠一圈渐隐描边。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { Animated, createAnimatedValue, effect, reduceMotion, View, type JSX } from "nsgo";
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
  animateEntrance?: boolean;
  highlighted?: boolean;
  class?: string;
  onAnimationComplete?: () => void;
  children?: JSX.Element;
}) {
  const outgoing = props.side === "outgoing";
  const animated = !reduceMotion();
  const scale = createAnimatedValue(props.animateEntrance && animated ? 0.92 : 1);
  const pulse = createAnimatedValue(1);
  const ring = createAnimatedValue(0);
  const scaleNode = Animated.multiply(scale, pulse);

  effect(() => {
    if (!animated) {
      scale.set(1);
      pulse.set(1);
      ring.set(0);
      props.onAnimationComplete?.();
      return;
    }
    if (props.animateEntrance) {
      scale
        .spring(1, { stiffness: 2100, damping: 23, mass: 1 })
        .then(() => props.onAnimationComplete?.());
    }
    if (props.highlighted) {
      pulse.keyframes(
        [
          { offset: 0, value: 1, easing: [0.16, 1, 0.3, 1] },
          { offset: 0.28, value: 1.05, easing: [0.34, 1.56, 0.64, 1] },
          { offset: 1, value: 1 },
        ],
        { duration: 420 },
      );
      ring.keyframes(
        [
          { offset: 0, value: 0 },
          { offset: 0.28, value: 1 },
          { offset: 1, value: 0 },
        ],
        { duration: 420, easing: "easeOut" },
      );
    }
  });

  const originClass = props.highlighted
    ? "origin-center"
    : outgoing
      ? "origin-top-right"
      : "origin-top-left";
  const originStyle = props.highlighted ? "center" : outgoing ? "top right" : "top left";

  return (
    <ChatBubble
      align={outgoing ? "end" : "start"}
      variant={outgoing ? "default" : "muted"}
      grouped={props.firstInGroup === false}
      class={cn(originClass, props.class)}
    >
      <View class="min-w-0" style={{ transform: [{ scale: scaleNode }], transformOrigin: originStyle }}>
        {props.children}
      </View>
      <View
        class="pointer-events-none absolute inset-0 rounded-2xl ring-2 ring-foreground/25 ring-offset-2 ring-offset-background"
        style={{ opacity: ring }}
      />
    </ChatBubble>
  );
}

export function ChatBubbleReactions(props: { class?: string; children?: JSX.Element }) {
  return <View class={cn("flex flex-row flex-wrap gap-1 px-0.5", props.class)}>{props.children}</View>;
}
