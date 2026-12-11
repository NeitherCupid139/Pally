// [INPUT]: 依赖 nsgo 的 Scroll/View/Text 与 signal、token，依赖 ../components/ui 的 button/icon 与 ./types
// [OUTPUT]: 导出 ChatConversation 与 ChatJumpToLatestButton
// [POS]: Chat 会话滚动面。内容内边距左右 16px、底部 16px，上下边缘 24px 渐隐遮罩随滚动位置浮现；距底超过 64px 时浮现回最新按钮，贴底时新消息自动跟随。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { Scroll, signal, Text, token, View, type YNode, type JSX } from "nsgo";
import { Button } from "../components/ui/button";
import { Icon } from "../components/ui/icon";
import { cn } from "../components/ui/utils";

export function ChatJumpToLatestButton(props: {
  label?: string;
  class?: string;
  onPress?: () => void;
}) {
  return (
    <View class="rounded-full bg-popover/90 backdrop-blur-xs">
      <Button
        variant="outline"
        size="xs"
        class={cn("pointer-events-auto gap-2 rounded-full", props.class)}
        accessibilityLabel={props.label ?? "跳到最新"}
        onPress={props.onPress}
      >
        <Icon
          name="arrow-down"
          size={14}
          color={token("foreground")}
          style={{ opacity: 0.8, marginHorizontal: -2 }}
        />
        <Text class="text-xs font-medium text-foreground">{props.label ?? "跳到最新"}</Text>
      </Button>
    </View>
  );
}

export interface ChatConversationProps {
  label: string;
  jumpLabel?: string;
  contentClass?: string;
  overlay?: JSX.Element;
  class?: string;
  children?: JSX.Element;
}

export function ChatConversation(props: ChatConversationProps) {
  const awayFromBottom = signal(false);
  const overflowTop = signal(false);
  const overflowBottom = signal(false);
  let node: YNode | null = null;
  let atBottom = true;
  let lastContentHeight = 0;
  let viewportHeight = 0;

  const jump = () => {
    atBottom = true;
    node?.scrollToOffset({ offset: Math.max(0, lastContentHeight - viewportHeight), animated: true } as never);
  };

  const fadeStyle = (orientation: "top" | "bottom") => ({
    backgroundImage:
      orientation === "top"
        ? `linear-gradient(to bottom, ${token("popover")}, transparent)`
        : `linear-gradient(to top, ${token("popover")}, transparent)`,
  });

  return (
    <View accessibilityLabel={props.label} class={cn("relative flex min-h-0 flex-1 flex-col overflow-hidden", props.class)}>
      <Scroll
        ref={(n: YNode) => {
          node = n;
        }}
        class="flex-1"
        contentClass={cn("px-4 pb-4", props.contentClass)}
        scrollbar
        onScroll={(e) => {
          const contentH = e.contentSize.height;
          viewportHeight = e.size.height;
          const remaining = contentH - e.size.height - e.offset.y;
          if (atBottom && contentH > lastContentHeight) {
            node?.scrollToOffset({ offset: Math.max(0, contentH - viewportHeight), animated: false } as never);
            awayFromBottom.set(false);
          } else {
            atBottom = remaining <= 64;
            awayFromBottom.set(remaining > 64);
          }
          overflowTop.set(e.offset.y > 1);
          overflowBottom.set(remaining > 1);
          lastContentHeight = contentH;
        }}
      >
        {props.children}
      </Scroll>
      <View
        class="pointer-events-none absolute inset-x-0 top-0 z-10 h-6"
        classList={{ "opacity-0": !overflowTop() }}
        style={fadeStyle("top")}
      />
      <View
        class="pointer-events-none absolute inset-x-0 bottom-0 z-10 h-6"
        classList={{ "opacity-0": !overflowBottom() }}
        style={fadeStyle("bottom")}
      />
      {awayFromBottom() ? (
        <View class="pointer-events-none absolute inset-x-0 bottom-3 z-30 flex-row justify-center">
          <ChatJumpToLatestButton label={props.jumpLabel} onPress={jump} />
        </View>
      ) : null}
      {props.overlay}
    </View>
  );
}
