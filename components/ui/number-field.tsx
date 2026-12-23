// [INPUT]: 依赖 nsgo/base 的 Input 与 nsgo 的 View/token，依赖 ./icon、./input、./utils 与 ./motion
// [OUTPUT]: 导出 NumberField 组件
// [POS]: components/ui 的数字输入。减/值/加同行成框，值居中等宽数字，极简扁平边框无阴影无聚焦跳变，步进钮随尺寸档 28/32/36px 宽，步进行为在组件内钳制，光标色取 foreground 令牌并配合焦点防抖协调；步进钮统一 MOTION.quick 过渡与按压缩放 95%。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { token, View } from "nsgo";
import { Input as BaseInput } from "nsgo/base";
import { Icon } from "./icon";
import { markInputPointerDown } from "./input";
import { cn } from "./utils";
import { MOTION } from "./motion";

export interface NumberFieldProps {
  value?: number | null;
  defaultValue?: number | null;
  min?: number;
  max?: number;
  step?: number;
  size?: "sm" | "default" | "lg";
  disabled?: boolean;
  invalid?: boolean;
  placeholder?: string;
  class?: string;
  testID?: string;
  accessibilityLabel?: string;
  onChange?: (value: number | null) => void;
}

export function NumberField(props: NumberFieldProps) {
  const step = props.step ?? 1;
  const clamp = (v: number) => {
    let out = v;
    if (props.min !== undefined) out = Math.max(props.min, out);
    if (props.max !== undefined) out = Math.min(props.max, out);
    return out;
  };
  const bump = (dir: 1 | -1) => {
    if (props.disabled) return;
    const cur = props.value ?? props.defaultValue ?? 0;
    props.onChange?.(clamp(cur + dir * step));
  };
  const size = props.size ?? "default";
  const height = size === "sm" ? "h-[26px]" : size === "lg" ? "h-[34px]" : "h-[30px]";
  const inputPx = size === "sm" ? "px-[9px]" : "px-[11px]";
  const stepW = size === "sm" ? "w-7" : size === "lg" ? "w-9" : "w-8";
  return (
    <View
      onPressDown={markInputPointerDown}
      class={cn(
        "inline-flex w-full flex-row items-stretch justify-between rounded-lg border bg-background text-foreground text-sm dark:bg-input/32",
        props.invalid ? "border-destructive/40" : "border-input",
        props.disabled && "opacity-64",
        height,
        props.class,
      )}
      style={{ boxShadow: "none" }}
    >
      <View
        role="button"
        disabled={props.disabled}
        accessibilityLabel="减少"
        onPress={() => bump(-1)}
        class={cn(
          "flex shrink-0 cursor-pointer items-center justify-center rounded-s-[9px] transition hover:bg-accent active:scale-95",
          MOTION.quick.className,
          stepW,
        )}
      >
        <Icon name="minus" size={16} color={token("foreground")} />
      </View>
      <BaseInput
        value={props.value === null || props.value === undefined ? "" : String(props.value)}
        defaultValue={props.defaultValue === null || props.defaultValue === undefined ? undefined : String(props.defaultValue)}
        placeholder={props.placeholder}
        disabled={props.disabled}
        keyboardType="number-pad"
        accessibilityLabel={props.accessibilityLabel}
        testID={props.testID}
        onChange={(e) => {
          const n = Number(e.value);
          props.onChange?.(e.value.trim() === "" || Number.isNaN(n) ? null : clamp(n));
        }}
        onFocus={markInputPointerDown}
        class={cn("min-w-0 flex-1 bg-transparent text-center text-sm tabular-nums text-foreground outline-none", inputPx)}
        style={{ boxShadow: "none", caretColor: token("foreground") }}
      />
      <View
        role="button"
        disabled={props.disabled}
        accessibilityLabel="增加"
        onPress={() => bump(1)}
        class={cn(
          "flex shrink-0 cursor-pointer items-center justify-center rounded-e-[9px] transition hover:bg-accent active:scale-95",
          MOTION.quick.className,
          stepW,
        )}
      >
        <Icon name="plus" size={16} color={token("foreground")} />
      </View>
    </View>
  );
}
