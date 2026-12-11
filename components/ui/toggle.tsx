// [INPUT]: 依赖 nsgo 的 View/Text 与 token({suffixIcon})、context({suffixGroup})，依赖 ./icon 与 ./utils
// [OUTPUT]: 导出 Toggle 与 ToggleGroup、ToggleGroupItem 组件及 ToggleVariant/ToggleSize 类型
// [POS]: components/ui 的双态钮。描边可选，按下填 input 色；Group 管理多/单选集合。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { context, signal, Text, token, View, type JSX } from "nsgo";
import { Icon } from "./icon";
import { cn } from "./utils";

export type ToggleVariant = "default" | "outline";
export type ToggleSize = "sm" | "default" | "lg";

interface ToggleGroupState {
  isPressed: (v: string) => boolean;
  toggle: (v: string) => void;
}

const ToggleGroupCtx = context<ToggleGroupState>({ isPressed: () => false, toggle: () => {} });

const SIZE_CLASS: Record<ToggleSize, string> = {
  default: "h-8 min-w-8 px-[7px] text-sm",
  lg: "h-9 min-w-9 px-[9px] text-sm",
  sm: "h-7 min-w-7 px-[5px] text-sm",
};

export interface ToggleProps {
  pressed?: boolean;
  defaultPressed?: boolean;
  value?: string;
  variant?: ToggleVariant;
  size?: ToggleSize;
  icon?: string;
  disabled?: boolean;
  class?: string;
  testID?: string;
  accessibilityLabel?: string;
  onPressedChange?: (pressed: boolean) => void;
  onChange?: (pressed: boolean) => void;
  children?: JSX.Element;
}

export function Toggle(props: ToggleProps) {
  const internal = signal(props.defaultPressed ?? false);
  const isPressed = () => {
    if (props.value !== undefined) return ToggleGroupCtx().isPressed(props.value);
    if (props.pressed !== undefined) return props.pressed;
    return internal();
  };
  const flip = () => {
    if (props.disabled) return;
    const next = !isPressed();
    internal.set(next);
    if (props.value !== undefined) ToggleGroupCtx().toggle(props.value);
    props.onPressedChange?.(next);
    props.onChange?.(next);
  };
  const variantOf = () => props.variant ?? "default";
  const sizeOf = () => props.size ?? "default";
  const child = props.children;
  return (
    <View
      role="button"
      disabled={props.disabled}
      accessibilityState={{ pressed: isPressed(), disabled: props.disabled }}
      accessibilityLabel={props.accessibilityLabel}
      testID={props.testID}
      onPress={flip}
      class={cn(
        "relative inline-flex shrink-0 cursor-pointer select-none items-center justify-center gap-2 whitespace-nowrap rounded-lg border font-medium outline-none transition-shadow focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background disabled:pointer-events-none disabled:opacity-64",
        props.class,
      )}
      classList={{
        [SIZE_CLASS[sizeOf()]]: true,
        "border-transparent": variantOf() === "default",
        "border-input bg-background shadow-xs dark:bg-input/32": variantOf() === "outline",
        "bg-input/64 text-accent-foreground": isPressed(),
        "dark:bg-input": isPressed() && variantOf() === "outline",
      }}
    >
      {props.icon ? <Icon name={props.icon} size={16} color={token("foreground")} /> : null}
      {typeof child === "string" || typeof child === "number" ? (
        <Text class="font-medium text-sm text-foreground">{String(child)}</Text>
      ) : (
        child
      )}
    </View>
  );
}

export function ToggleGroup(props: {
  value?: string[];
  defaultValue?: string[];
  multiple?: boolean;
  disabled?: boolean;
  class?: string;
  onChange?: (value: string[]) => void;
  children?: JSX.Element;
}) {
  const current = signal<string[]>(props.defaultValue ?? []);
  const valueOf = () => props.value ?? current();
  const toggle = (v: string) => {
    if (props.disabled) return;
    const cur = valueOf();
    const next = cur.includes(v)
      ? cur.filter((x) => x !== v)
      : props.multiple
        ? [...cur, v]
        : [v];
    current.set(next);
    props.onChange?.(next);
  };
  return (
    <ToggleGroupCtx.Provider value={{ isPressed: (v) => valueOf().includes(v), toggle }}>
      <View role="group" class={cn("flex flex-row items-center gap-2", props.class)}>
        {props.children}
      </View>
    </ToggleGroupCtx.Provider>
  );
}

export const ToggleGroupItem = Toggle;
