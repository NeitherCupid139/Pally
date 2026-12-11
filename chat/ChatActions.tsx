// [INPUT]: 依赖 nsgo 的 View/Text/createAnimatedValue/effect/reduceMotion/token ，依赖 ../components/ui 的 button/icon/popover/preview-card 与 ./types
// [OUTPUT]: 导出 ChatReactionChip/ChatReactionPicker/ChatMessageActionToolbar
// [POS]: Chat 交互件。反应签选中瞬间按压缩放旋转（1→1.55→1.12→1，440ms）、入场 0.55 弹性浮现并可悬停列出回应者；反应选择器圆角浮层；消息操作条仅在悬浮/聚焦时浮现（带 1px 边框）。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { createAnimatedValue, effect, reduceMotion, Text, token, View, type JSX } from "nsgo";
import { Button } from "../components/ui/button";
import { Icon } from "../components/ui/icon";
import { Popover } from "../components/ui/popover";
import { PreviewCard } from "../components/ui/preview-card";
import { cn } from "../components/ui/utils";
import type { ChatReactionOption, ChatSide } from "./types";

export function ChatReactionChip(props: {
  emoji: string;
  count: number;
  selected: boolean;
  label: string;
  reactors?: string[];
  animateEntrance?: boolean;
  onPress?: () => void;
  class?: string;
}) {
  const animated = !reduceMotion();
  const scale = createAnimatedValue(props.animateEntrance && animated ? 0.55 : 1);
  const opacity = createAnimatedValue(props.animateEntrance && animated ? 0 : 1);
  const spin = createAnimatedValue(0);
  let wasSelected = props.selected;

  effect(() => {
    if (!animated) {
      scale.set(1);
      opacity.set(1);
      wasSelected = props.selected;
      return;
    }
    if (props.animateEntrance) {
      scale.spring(1, { stiffness: 1320, damping: 18, mass: 1 });
      opacity.timing(1, { duration: 120, easing: "easeOut" });
    }
    const becameSelected = props.selected && !wasSelected;
    wasSelected = props.selected;
    if (becameSelected) {
      scale.keyframes(
        [
          { offset: 0, value: 1 },
          { offset: 0.35, value: 1.55 },
          { offset: 0.65, value: 1.12 },
          { offset: 1, value: 1 },
        ],
        { duration: 440, easing: "easeOut" },
      );
      spin.keyframes(
        [
          { offset: 0, value: 0 },
          { offset: 0.35, value: -12 },
          { offset: 0.65, value: 6 },
          { offset: 1, value: 0 },
        ],
        { duration: 440, easing: "easeOut" },
      );
    }
  });

  const chip = (
    <View
      role="button"
      accessibilityLabel={`${props.label}，${props.count} 个反应`}
      accessibilityState={{ pressed: props.selected }}
      onPress={() => props.onPress?.()}
      class={cn(
        "flex h-6 min-w-0 cursor-pointer flex-row items-center gap-1 rounded-full border px-2 shadow-none transition-transform duration-150 active:scale-95",
        props.selected
          ? "border-primary/48 bg-primary/12 dark:bg-primary/8"
          : "border-border bg-popover",
        props.class,
      )}
    >
      <View style={{ opacity, transform: [{ scale }, { rotate: spin }] }}>
        <Text class="text-xs">{props.emoji}</Text>
      </View>
      <Text class="text-xs font-medium text-foreground tabular-nums">{props.count}</Text>
    </View>
  );

  if (!props.reactors || props.reactors.length === 0) return chip;
  return (
    <PreviewCard
      trigger={chip}
      placement="top"
      align="center"
      openDelay={300}
      closeDelay={150}
      class="w-52 p-1.5"
    >
      <View class="flex flex-col gap-1">
        <Text class="text-xs font-medium text-foreground">{props.label}</Text>
        {props.reactors.map((name) => (
          <Text class="text-xs text-muted-foreground">{name}</Text>
        ))}
      </View>
    </PreviewCard>
  );
}

export function ChatReactionPicker(props: {
  options: readonly ChatReactionOption[];
  selectedEmojis?: readonly string[];
  triggerLabel: string;
  triggerTooltip?: string;
  popupLabel?: string;
  onSelect: (emoji: string) => void;
  class?: string;
}) {
  const selected = props.selectedEmojis ?? [];
  return (
    <Popover
      placement="top"
      align="center"
      popupClass="rounded-full"
      contentClass="p-1"
      accessibilityLabel={props.popupLabel ?? props.triggerLabel}
      trigger={
        <Button
          size="icon-xs"
          variant="ghost"
          class="rounded-full"
          accessibilityLabel={props.triggerLabel}
        >
          <Icon name="smile-plus" size={14} color={token("foreground")} />
        </Button>
      }
    >
      <View class="flex flex-row items-center">
        {props.options.map((option) => (
          <Button
            size="icon-lg"
            variant="ghost"
            class="rounded-full"
            accessibilityLabel={option.label}
            onPress={() => props.onSelect(option.emoji)}
          >
            <Text class="text-lg leading-none">{option.emoji}</Text>
          </Button>
        ))}
      </View>
    </Popover>
  );
}

export function ChatMessageActionToolbar(props: {
  side: ChatSide;
  onReply?: () => void;
  onQuickReact?: () => void;
  quickReactEmoji?: string;
  children?: JSX.Element;
  class?: string;
}) {
  return (
    <View
      role="toolbar"
      accessibilityLabel="消息操作"
      class={cn(
        "z-10 flex min-w-max shrink-0 flex-row items-center gap-0 self-center rounded-full border border-border bg-transparent p-0.5 opacity-0 transition-opacity pointer-coarse:opacity-100 group-hover/message:opacity-100 focus-within:opacity-100",
        props.class,
      )}
    >
      {props.onQuickReact ? (
        <Button size="icon-xs" variant="ghost" class="rounded-full" accessibilityLabel="回应" onPress={props.onQuickReact}>
          <Text class="text-xs">{props.quickReactEmoji ?? "👍"}</Text>
        </Button>
      ) : null}
      {props.onReply ? (
        <Button
          size="icon-xs"
          variant="ghost"
          class="rounded-full"
          accessibilityLabel="回复"
          onPress={() => props.onReply?.()}
        >
          <Icon name="corner-down-left" size={14} color={token("foreground")} />
        </Button>
      ) : null}
      {props.children}
    </View>
  );
}
