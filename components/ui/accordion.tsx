// [INPUT]: 依赖 nsgo 的 View/Text 与 token({suffixIcon})、context，依赖 ./icon 与 ./utils
// [OUTPUT]: 导出 Accordion/AccordionItem/AccordionTrigger/AccordionPanel(AccordionContent)
// [POS]: components/ui 的折叠组。每项底边线，触发行 16px 纵距，展开箭头旋转 180°。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { context, signal, Text, token, View, type JSX } from "nsgo";
import { Icon } from "./icon";
import { cn } from "./utils";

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
        "flex flex-1 cursor-pointer flex-row items-start justify-between gap-4 rounded-md py-4 text-left outline-none transition-colors focus-visible:ring-[3px] focus-visible:ring-ring",
        props.class,
      )}
    >
      {typeof child === "string" || typeof child === "number" ? (
        <Text class="font-medium text-foreground text-sm">{String(child)}</Text>
      ) : (
        child
      )}
      <View style={{ transform: [{ rotate: isOpen() ? "180deg" : "0deg" }] }}>
        <Icon name="chevron-down" size={16} color={token("foreground")} />
      </View>
    </View>
  );
}

export function AccordionPanel(props: { class?: string; children?: JSX.Element }) {
  const isOpen = () => AccordionCtx().isOpen(ItemCtx());
  return (
    <View classList={{ hidden: !isOpen() }}>
      <View class={cn("overflow-hidden pb-4 text-sm text-muted-foreground", props.class)}>{props.children}</View>
    </View>
  );
}

export const AccordionContent = AccordionPanel;
