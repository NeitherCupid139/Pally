// [INPUT]: 依赖 nsgo 的 View/Text/signal/context/token 与 ./icon、./utils
// [OUTPUT]: 导出 Accordion/AccordionItem/AccordionTrigger/AccordionPanel(AccordionContent)
// [POS]: components/ui 的折叠组。每项底边线，触发行 16px 纵距；面板高度 250ms 过渡，展开箭头旋转 180°。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { context, signal, Text, token, View, type JSX } from "nsgo";
import { Icon } from "./icon";
import { cn } from "./utils";
import { MOTION } from "./motion";

interface AccordionState {
  isOpen: (v: string) => boolean;
  toggle: (v: string) => void;
}

const AccordionCtx = context<AccordionState>({ isOpen: () => false, toggle: () => {} });
const ItemCtx = context<string>("");

export function Accordion(props: {
  value?: string[];
  defaultValue?: string[];
  multiple?: boolean;
  disabled?: boolean;
  class?: string;
  onChange?: (value: string[]) => void;
  children?: JSX.Element;
}) {
  const internal = signal<string[]>(props.defaultValue ?? []);
  const valueOf = () => props.value ?? internal();
  const toggle = (v: string) => {
    if (props.disabled) return;
    const cur = valueOf();
    const next = cur.includes(v)
      ? cur.filter((x) => x !== v)
      : props.multiple
        ? [...cur, v]
        : [v];
    internal.set(next);
    props.onChange?.(next);
  };
  return (
    <AccordionCtx.Provider value={{ isOpen: (v) => valueOf().includes(v), toggle }}>
      <View class={cn(props.class)}>{props.children}</View>
    </AccordionCtx.Provider>
  );
}

export function AccordionItem(props: { value: string; disabled?: boolean; class?: string; children?: JSX.Element }) {
  return (
    <ItemCtx.Provider value={props.value}>
      <View class={cn("border-b border-border last:border-b-0", props.class)}>{props.children}</View>
    </ItemCtx.Provider>
  );
}

export function AccordionTrigger(props: { class?: string; children?: JSX.Element }) {
  const isOpen = () => AccordionCtx().isOpen(ItemCtx());
  const child = props.children;
  return (
    <View
      role="button"
      accessibilityState={{ expanded: isOpen() }}
      onPress={() => AccordionCtx().toggle(ItemCtx())}
      class={cn(
        "flex flex-1 cursor-pointer flex-row items-start justify-between gap-4 rounded-md py-4 text-left font-medium text-sm outline-none transition-all focus-visible:ring-[3px] focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-64",
        props.class,
      )}
    >
      {typeof child === "string" || typeof child === "number" ? (
        <Text class="font-medium text-foreground text-sm">{String(child)}</Text>
      ) : (
        child
      )}
      <View
        style={{
          transform: [{ translateY: 2 }, { rotate: isOpen() ? "180deg" : "0deg" }],
          opacity: 0.8,
          transitionProperty: "transform",
          transitionDuration: MOTION.fast.ms,
          transitionTimingFunction: MOTION.smoothOut,
        }}
      >
        <Icon name="chevron-down" size={16} color={token("foreground")} />
      </View>
    </View>
  );
}

export function AccordionPanel(props: { class?: string; children?: JSX.Element }) {
  const isOpen = () => AccordionCtx().isOpen(ItemCtx());
  const contentHeight = signal(0);
  return (
    <View
      style={{
        overflow: "hidden",
        height: isOpen() ? contentHeight() : 0,
        transitionProperty: "height",
        transitionDuration: MOTION.fast.ms,
        transitionTimingFunction: MOTION.smoothOut,
      }}
      class="text-sm text-muted-foreground"
    >
      <View
        onLayout={(e) => contentHeight.set(e.bounds.size.height)}
        class={cn("pt-0 pb-4", props.class)}
      >
        {props.children}
      </View>
    </View>
  );
}

export const AccordionContent = AccordionPanel;
