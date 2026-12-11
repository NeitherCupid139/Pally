// [INPUT]: 依赖 nsgo/base 的 Input，依赖 ./utils
// [OUTPUT]: 导出 Input 组件
// [POS]: components/ui 的单行输入。外框承担边框/底色/聚焦环，内层只管文字与间距。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { Input as BaseInput } from "nsgo/base";
import { cn } from "./utils";

export type InputSize = "sm" | "default" | "lg";

export interface InputProps {
  value?: string;
  defaultValue?: string;
  placeholder?: string;
  disabled?: boolean;
  invalid?: boolean;
  readOnly?: boolean;
  size?: InputSize;
  unstyled?: boolean;
  class?: string;
  testID?: string;
  accessibilityLabel?: string;
  onChange?: (text: string) => void;
  onSubmit?: (text: string) => void;
  onFocus?: () => void;
  onBlur?: () => void;
}

const INNER_SIZE: Record<InputSize, string> = {
  default: "px-[11px] text-sm",
  sm: "px-[9px] text-sm",
  lg: "px-[11px] text-sm",
};

const OUTER_SIZE: Record<InputSize, string> = {
  default: "h-[30px]",
  sm: "h-[26px]",
  lg: "h-[34px]",
};

export function Input(props: InputProps) {
  const size = props.size ?? "default";
  return (
    <BaseInput
      value={props.value}
      defaultValue={props.defaultValue}
      placeholder={props.placeholder}
      disabled={props.disabled}
      readonly={props.readOnly}
      accessibilityLabel={props.accessibilityLabel}
      testID={props.testID}
      onChange={(e) => props.onChange?.(e.value)}
      onSubmit={(e) => props.onSubmit?.(e.text)}
      onFocus={props.onFocus}
      onBlur={props.onBlur}
      class={cn(
        props.unstyled
          ? "w-full rounded-[inherit] bg-transparent text-foreground outline-none"
          : "w-full rounded-lg border bg-background text-foreground shadow-xs outline-none dark:bg-input/32",
        !props.unstyled && (props.invalid ? "border-destructive/36" : "border-input"),
        !props.unstyled && "focus:border-ring focus:ring-[3px] focus:ring-ring/24",
        props.disabled && "opacity-64",
        props.unstyled ? "px-2" : OUTER_SIZE[size],
        props.class,
      )}
      style={{
        ...(size === "sm" ? { fontSize: 14 } : size === "lg" ? { fontSize: 14 } : { fontSize: 14 }),
      }}
    />
  );
}
