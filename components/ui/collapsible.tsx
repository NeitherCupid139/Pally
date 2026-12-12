// [INPUT]: 依赖 nsgo 的 View 与 signal、context，依赖 ./utils
// [OUTPUT]: 导出 Collapsible/CollapsibleTrigger/CollapsiblePanel(CollapsibleContent)
// [POS]: components/ui 的折叠容器。受控优先，未控内建信号；面板高度 250ms 过渡，禁用时触发钮不可按。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { context, signal, View, type JSX } from "nsgo";
import { cn } from "./utils";
import { MOTION } from "./motion";

interface CollapsibleState {
  openOf: () => boolean;
  disabledOf: () => boolean;
  toggle: () => void;
}

const CollapsibleCtx = context<CollapsibleState>({
  openOf: () => false,
  disabledOf: () => false,
  toggle: () => {},
});

export function Collapsible(props: {
  open?: boolean;
  defaultOpen?: boolean;
  disabled?: boolean;
  class?: string;
  onOpenChange?: (open: boolean) => void;
  children?: JSX.Element;
}) {
  const internal = signal(props.defaultOpen ?? false);
  const openOf = () => props.open ?? internal();
  const toggle = () => {
    if (props.disabled) return;
    const next = !openOf();
    internal.set(next);
    props.onOpenChange?.(next);
  };
  return (
    <CollapsibleCtx.Provider value={{ openOf, disabledOf: () => Boolean(props.disabled), toggle }}>
      <View class={cn(props.class)}>{props.children}</View>
    </CollapsibleCtx.Provider>
  );
}

export function CollapsibleTrigger(props: { class?: string; children?: JSX.Element }) {
  const ctx = CollapsibleCtx();
  return (
    <View
      role="button"
      disabled={ctx.disabledOf()}
      accessibilityState={{ expanded: ctx.openOf(), disabled: ctx.disabledOf() }}
      onPress={() => ctx.toggle()}
      class={cn("cursor-pointer", props.class)}
    >
      {props.children}
    </View>
  );
}

export function CollapsiblePanel(props: { class?: string; children?: JSX.Element }) {
  const ctx = CollapsibleCtx();
  const contentHeight = signal(0);
  return (
    <View
      style={{
        overflow: "hidden",
        height: ctx.openOf() ? contentHeight() : 0,
        transitionProperty: "height",
        transitionDuration: MOTION.fast.ms,
        transitionTimingFunction: MOTION.smoothOut,
      }}
      class={cn(props.class)}
    >
      <View onLayout={(e) => contentHeight.set(e.bounds.size.height)}>{props.children}</View>
    </View>
  );
}

export const CollapsibleContent = CollapsiblePanel;
