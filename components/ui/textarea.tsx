// [INPUT]: 依赖 nsgo/base 的 Input（multiline），依赖 ./utils
// [OUTPUT]: 导出 Textarea 组件
// [POS]: components/ui 的多行输入。最小高度 70px，尺寸档位控制内边距。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { Input as BaseInput } from "nsgo/base";
import { cn } from "./utils";

export type TextareaSize = "sm" | "default" | "lg";

export interface TextareaProps {
  value?: string;
  defaultValue?: string;
  placeholder?: string;
  disabled?: boolean;
  invalid?: boolean;
  readOnly?: boolean;
  size?: TextareaSize;
  rows?: number;
  class?: string;
  testID?: string;
  accessibilityLabel?: string;
  onChange?: (text: string) => void;
  onSubmit?: (text: string) => void;
}

export function Textarea(props: TextareaProps) {
  const size = props.size ?? "default";
  return (
    <BaseInput
      multiline
      value={props.value}
      defaultValue={props.defaultValue}
      placeholder={props.placeholder}
      disabled={props.disabled}
      readonly={props.readOnly}
      accessibilityLabel={props.accessibilityLabel}
      testID={props.testID}
      onChange={(e) => props.onChange?.(e.value)}
      onSubmit={(e) => props.onSubmit?.(e.text)}
      class={cn(
        "w-full rounded-lg border bg-background text-foreground shadow-xs outline-none dark:bg-input/32",
        props.invalid ? "border-destructive/36" : "border-input",
        "focus:border-ring focus:ring-[3px] focus:ring-ring/24",
        props.disabled && "opacity-64",
        size === "sm" && "min-h-[66px] px-[9px] py-[3px] text-sm",
        size === "default" && "min-h-[70px] px-[11px] py-[5px] text-sm",
        size === "lg" && "min-h-[74px] px-[11px] py-[7px] text-sm",
        props.class,
      )}
    />
  );
}
