// [INPUT]: 依赖 nsgo/base 的 Tabs/Tab（原生指示层滑移），依赖 nsgo 的 Text 与 context/signal，依赖 ./utils
// [OUTPUT]: 导出 SegmentedControl 与 SegmentedControlItem、SegmentedControlSize 类型
// [POS]: components/ui 的分段选择。muted 轨道上基座 Tabs 指示层滑块（280ms 弹性滑移、sm/5 投影），与 Tabs default 同模型；尺寸档独立三档。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { context, signal, Text, type JSX } from "nsgo";
import { Tab as BaseTab, Tabs as BaseTabs } from "nsgo/base";
import { cn } from "./utils";
import { MOTION } from "./motion";

export type SegmentedControlSize = "sm" | "default" | "lg";

interface SegState {
  valueOf: () => string | undefined;
  onChange?: (value: string) => void;
  sizeOf: () => SegmentedControlSize;
}

const SegCtx = context<SegState>({ valueOf: () => undefined, onChange: undefined, sizeOf: () => "default" });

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
      <BaseTabs
        class={cn("relative z-0 flex w-auto items-center justify-center gap-0.5 rounded-lg bg-muted p-0.5", props.class)}
        indicatorClass="inset-y-0 rounded-md bg-background shadow-[0_1px_3px_0_rgba(0,0,0,0.05),0_1px_2px_-1px_rgba(0,0,0,0.05)] dark:bg-input"
      >
        {props.children}
      </BaseTabs>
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
    <BaseTab
      selected={isSelected()}
      disabled={props.disabled}
      testID={props.testID}
      onPress={() => {
        if (!props.disabled) SegCtx().onChange?.(props.value);
      }}
      class={cn(
        "relative z-10 inline-flex shrink-0 cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-md border border-transparent font-medium outline-none transition-colors",
        props.disabled && "pointer-events-none opacity-64",
        props.class,
      )}
      classList={{
        [ITEM_SIZE[sizeOf()]]: true,
        "text-foreground": isSelected(),
        "text-muted-foreground/72 hover:text-muted-foreground": !isSelected(),
      }}
      style={{
        transitionProperty: "color",
        transitionDuration: MOTION.quick.ms,
        transitionTimingFunction: "ease-in-out",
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
    </BaseTab>
  );
}
