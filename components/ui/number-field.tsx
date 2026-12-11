// [INPUT]: 依赖 nsgo/base 的 Input 与 nsgo 的 View/token，依赖 ./icon 与 ./utils
// [OUTPUT]: 导出 NumberField 组件
// [POS]: components/ui 的数字输入。减/值/加同行成框，值居中，步进行为在组件内钳制。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { token, View } from "nsgo";
import { Input as BaseInput } from "nsgo/base";
import { Icon } from "./icon";
import { cn } from "./utils";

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
  return (
    <View
      class={cn(
        "inline-flex w-full flex-row items-stretch justify-between rounded-lg border border-input bg-background text-foreground shadow-xs transition-shadow focus-within:border-ring focus-within:ring-[3px] focus-within:ring-ring/24 dark:bg-input/32",
        props.invalid && "border-destructive/36",
        props.disabled && "opacity-64",
        height,
        props.class,
      )}
    >
      <View
        role="button"
        disabled={props.disabled}
        accessibilityLabel="减少"
        onPress={() => bump(-1)}
        class="cursor-pointer items-center justify-center rounded-s-[7px] px-[11px] hover:bg-accent active:bg-accent"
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
        class="min-w-0 flex-1 bg-transparent px-1 text-center text-sm text-foreground outline-none"
      />
      <View
        role="button"
        disabled={props.disabled}
        accessibilityLabel="增加"
        onPress={() => bump(1)}
        class="cursor-pointer items-center justify-center rounded-e-[7px] px-[11px] hover:bg-accent active:bg-accent"
      >
        <Icon name="plus" size={16} color={token("foreground")} />
      </View>
    </View>
  );
}
