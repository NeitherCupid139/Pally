// [INPUT]: 依赖 nsgo 的 Scroll/View/Text 与 signal、token，依赖 ../components/ui/icon、./types
// [OUTPUT]: 导出 ChatConversation
// [POS]: Chat 会话滚动面。内容内边距 16px，离开底部时浮现回最新按钮，overlay 槽贴底覆盖。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { Scroll, signal, Text, token, View, type YNode, type JSX } from "nsgo";
import { Icon } from "../components/ui/icon";
import { cn } from "../components/ui/utils";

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
  const contentHeight = signal(0);
  const viewportHeight = signal(0);
  let node: YNode | null = null;

  const jump = () => {
    node?.scrollToOffset({ offset: Math.max(0, contentHeight() - viewportHeight()), animated: true } as never);
  };

  return (
    <View accessibilityLabel={props.label} class={cn("relative flex min-h-0 flex-1 flex-col overflow-hidden", props.class)}>
      <Scroll
        ref={(n: YNode) => {
          node = n;
        }}
        class="flex-1"
        contentClass={cn("px-4 pb-4 pt-4", props.contentClass)}
        scrollbar
        onScroll={(e) => {
          contentHeight.set(e.contentSize.height);
          viewportHeight.set(e.size.height);
          const remaining = e.contentSize.height - e.size.height - e.offset.y;
          awayFromBottom.set(remaining > 240);
        }}
      >
        {props.children}
      </Scroll>
      {awayFromBottom() ? (
        <View class="pointer-events-none absolute inset-x-0 bottom-3 z-30 flex-row justify-center">
          <View
            role="button"
            accessibilityLabel={props.jumpLabel ?? "跳到最新"}
            onPress={jump}
            class="pointer-events-auto flex h-6 cursor-pointer flex-row items-center gap-2 rounded-full border border-border bg-popover/90 px-2.5 shadow-xs backdrop-blur-sm"
          >
            <Icon name="arrow-down" size={12} color={token("foreground")} />
            <Text class="text-xs font-medium text-foreground">{props.jumpLabel ?? "跳到最新"}</Text>
          </View>
        </View>
      ) : null}
      {props.overlay}
    </View>
  );
}
