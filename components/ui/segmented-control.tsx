// [INPUT]: 依赖 nsgo 的 View/Text 与 context，依赖 ./utils
// [OUTPUT]: 导出 SegmentedControl 与 SegmentedControlItem、SegmentedControlSize 类型
// [POS]: components/ui 的分段选择。muted 轨道上白面滑块（sm/5 投影，底色 200ms 过渡），与 Tabs default 共用尺寸档。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { context, signal, Text, View, type JSX } from "nsgo";
import { cn } from "./utils";

export type SegmentedControlSize = "sm" | "default" | "lg";

interface SegState {
  valueOf: () => string | undefined;
  onChange?: (value: string) => void;
  sizeOf: () => SegmentedControlSize;
}

const SegCtx = context<SegState>({ valueOf: () => undefined, sizeOf: () => "default" });

const ITEM_SIZE: Record<SegmentedControlSize, string> = {
  default: "h-[30px] px-[9px]",
  lg: "h-[34px] px-[11px]",
  sm: "h-[26px] px-[7px]",
};

export function SegmentedControl(props: {
  value?: string;
  defaultValue?: string;
  size?: SegmentedControlSize;
  class?: string;
  onChange?: (value: string) => void;
  children?: JSX.Element;
}) {
  const internal = signal(props.defaultValue);
  const change = (v: string) => {
    internal.set(v);
    props.onChange?.(v);
  };
  return (
    <SegCtx.Provider value={{ valueOf: () => props.value ?? internal(), onChange: change, sizeOf: () => props.size ?? "default" }}>
      <View class={cn("relative z-0 flex w-auto items-center justify-center gap-0.5 rounded-lg bg-muted p-0.5", props.class)}>
        {props.children}
      </View>
    </SegCtx.Provider>
  );
}

export function SegmentedControlItem(props: {
  value: string;
  size?: SegmentedControlSize;
  disabled?: boolean;
  class?: string;
  testID?: string;
  children?: JSX.Element;
}) {
  const isSelected = () => SegCtx().valueOf() === props.value;
  const sizeOf = () => props.size ?? SegCtx().sizeOf();
  const child = props.children;
  return (
    <View
      role="button"
      disabled={props.disabled}
      accessibilityState={{ selected: isSelected(), disabled: props.disabled }}
      testID={props.testID}
      onPress={() => {
        if (!props.disabled) SegCtx().onChange?.(props.value);
      }}
      class={cn(
        "relative inline-flex shrink-0 cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-md border border-transparent font-medium outline-none transition-colors",
        props.disabled && "pointer-events-none opacity-64",
        props.class,
      )}
      classList={{
        [ITEM_SIZE[sizeOf()]]: true,
        "bg-background text-foreground dark:bg-input": isSelected(),
        "text-muted-foreground/72 hover:text-muted-foreground": !isSelected(),
      }}
      style={{
        transitionProperty: "background-color, box-shadow, color",
        transitionDuration: "200ms",
        transitionTimingFunction: "ease-in-out",
        boxShadow: isSelected() ? "0 1px 3px 0 rgba(0,0,0,0.05), 0 1px 2px -1px rgba(0,0,0,0.05)" : "none",
      }}
    >
      {typeof child === "string" || typeof child === "number" ? (
        <Text
          class="font-medium text-sm"
          classList={{ "text-foreground": isSelected(), "text-muted-foreground/72 hover:text-muted-foreground": !isSelected() }}
        >
          {String(child)}
        </Text>
      ) : (
        child
      )}
    </View>
  );
}
