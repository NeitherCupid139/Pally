// [INPUT]: 依赖 nsgo 的 View 与 signal、context，依赖 ./utils
// [OUTPUT]: 导出 Collapsible/CollapsibleTrigger/CollapsiblePanel(CollapsibleContent)
// [POS]: components/ui 的折叠容器。受控优先，未控内建信号；面板展开时渲染子项。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { context, signal, View, type JSX } from "nsgo";
import { cn } from "./utils";

interface CollapsibleState {
  openOf: () => boolean;
  toggle: () => void;
}

const CollapsibleCtx = context<CollapsibleState>({ openOf: () => false, toggle: () => {} });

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
    <CollapsibleCtx.Provider value={{ openOf, toggle }}>
      <View class={cn(props.class)}>{props.children}</View>
    </CollapsibleCtx.Provider>
  );
}

export function CollapsibleTrigger(props: { class?: string; children?: JSX.Element }) {
  const isOpen = () => CollapsibleCtx().openOf();
  return (
    <View
      role="button"
      disabled={false}
      accessibilityState={{ expanded: isOpen() }}
      onPress={() => CollapsibleCtx().toggle()}
      class={cn("cursor-pointer", props.class)}
    >
      {props.children}
    </View>
  );
}

export function CollapsiblePanel(props: { class?: string; children?: JSX.Element }) {
  const isOpen = () => CollapsibleCtx().openOf();
  return <View class={cn("overflow-hidden", props.class)} classList={{ hidden: !isOpen() }}>{props.children}</View>;
}

export const CollapsibleContent = CollapsiblePanel;
