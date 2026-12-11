// [INPUT]: 依赖 nsgo 的 View/Text 与 context，依赖 ./utils
// [OUTPUT]: 导出 Tabs/TabsList/TabsTab(TabsTrigger)/TabsPanel(TabsContent) 与 TabsSize/TabsVariant 类型
// [POS]: components/ui 的标签页。default 为分段胶囊轨道（选中面 sm/5 投影、底色 200ms 过渡），underline 为 2px 下划线指示，text 为纯文字切换（选中仅变文字色，无底色与下划线、无悬停）；选中态由组值驱动。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { context, signal, Text, View, type JSX } from "nsgo";
import { cn } from "./utils";

export type TabsVariant = "default" | "underline" | "text";
export type TabsSize = "sm" | "default" | "lg";

interface TabsState {
  valueOf: () => string | undefined;
  onChange?: (value: string) => void;
  variantOf: () => TabsVariant;
  sizeOf: () => TabsSize;
}

const TabsCtx = context<TabsState>({ valueOf: () => undefined, variantOf: () => "default", sizeOf: () => "default" });

const ITEM_SIZE: Record<TabsSize, string> = {
  default: "h-[30px] px-[9px] text-sm",
  lg: "h-[34px] px-[11px] text-sm",
  sm: "h-[26px] px-[7px] text-sm",
};

export function Tabs(props: {
  value?: string;
  defaultValue?: string;
  onChange?: (value: string) => void;
  class?: string;
  children?: JSX.Element;
}) {
  const internal = signal(props.defaultValue);
  const change = (v: string) => {
    internal.set(v);
    props.onChange?.(v);
  };
  return (
    <TabsCtx.Provider value={{ valueOf: () => props.value ?? internal(), onChange: change, variantOf: () => "default", sizeOf: () => "default" }}>
      <View class={cn("flex flex-col gap-2", props.class)}>{props.children}</View>
    </TabsCtx.Provider>
  );
}

export function TabsList(props: {
  variant?: TabsVariant;
  size?: TabsSize;
  class?: string;
  children?: JSX.Element;
}) {
  const outer = TabsCtx();
  const variant = () => props.variant ?? "default";
  const size = () => props.size ?? "default";
  return (
    <TabsCtx.Provider value={{ valueOf: outer.valueOf, onChange: outer.onChange, variantOf: () => props.variant ?? "default", sizeOf: () => props.size ?? "default" }}>
      <View
        role="tablist"
        class={cn(
          "relative z-0 flex w-auto items-center justify-center gap-x-0.5",
          props.class,
        )}
        classList={{
          "rounded-lg bg-muted p-0.5": variant() === "default",
          "py-1": variant() === "underline",
        }}
      >
        {props.children}
      </View>
    </TabsCtx.Provider>
  );
}

export interface TabsTabProps {
  value: string;
  disabled?: boolean;
  size?: TabsSize;
  class?: string;
  testID?: string;
  children?: JSX.Element;
}

export function TabsTab(props: TabsTabProps) {
  const isSelected = () => TabsCtx().valueOf() === props.value;
  const variantOf = () => TabsCtx().variantOf();
  const sizeOf = () => props.size ?? TabsCtx().sizeOf();
  const child = props.children;
  return (
    <View
      role="tab"
      disabled={props.disabled}
      accessibilityState={{ selected: isSelected(), disabled: props.disabled }}
      testID={props.testID}
      onPress={() => {
        if (!props.disabled) TabsCtx().onChange?.(props.value);
      }}
      class={cn(
        "relative flex shrink-0 cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-md border border-transparent font-medium outline-none transition-colors",
        props.disabled && "pointer-events-none opacity-64",
        props.class,
      )}
      classList={{
        [ITEM_SIZE[sizeOf()]]: true,
        "hover:bg-accent": variantOf() === "underline",
        "bg-background text-foreground dark:bg-input": isSelected() && variantOf() === "default",
        "text-foreground": isSelected() && (variantOf() === "underline" || variantOf() === "text"),
        "text-muted-foreground/72 hover:text-muted-foreground": !isSelected() && variantOf() !== "text",
        "text-muted-foreground": !isSelected() && variantOf() === "text",
      }}
      style={{
        transitionProperty: "background-color, box-shadow, color",
        transitionDuration: "200ms",
        transitionTimingFunction: "ease-in-out",
        boxShadow:
          isSelected() && variantOf() === "default"
            ? "0 1px 3px 0 rgba(0,0,0,0.05), 0 1px 2px -1px rgba(0,0,0,0.05)"
            : "none",
      }}
    >
      {typeof child === "string" || typeof child === "number" ? (
        <Text
          class="font-medium text-sm"
          classList={{
            "text-foreground": isSelected(),
            "text-muted-foreground/72 hover:text-muted-foreground": !isSelected() && variantOf() !== "text",
            "text-muted-foreground": !isSelected() && variantOf() === "text",
          }}
        >
          {String(child)}
        </Text>
      ) : (
        child
      )}
      {isSelected() && variantOf() === "underline" ? (
        <View class="absolute bottom-0 left-0 right-0 h-[2px] bg-primary" />
      ) : null}
    </View>
  );
}

export const TabsTrigger = TabsTab;

export function TabsPanel(props: { value: string; class?: string; children?: JSX.Element }) {
  const isActive = () => TabsCtx().valueOf() === props.value;
  return (
    <View class={cn("flex-1", props.class)} classList={{ hidden: !isActive() }}>
      {props.children}
    </View>
  );
}

export const TabsContent = TabsPanel;
