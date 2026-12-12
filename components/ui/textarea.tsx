// [INPUT]: 依赖 nsgo/base 的 Input（multiline）与 nsgo 的 colorScheme/token，依赖 ./utils
// [OUTPUT]: 导出 Textarea 组件
// [POS]: components/ui 的多行输入。最小高度按尺寸档 66/70/74px；外框 xs/5 投影在聚焦/无效/禁用时消失，留顶部内高光，光标色取 foreground 令牌；边框与底色 150ms 过渡。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { Input as BaseInput } from "nsgo/base";
import { colorScheme, token } from "nsgo";
import { cn } from "./utils";
import { MOTION } from "./motion";

export type TextareaSize = "sm" | "default" | "lg";

export interface TextareaProps {
  value?: string;
  defaultValue?: string;
  placeholder?: string;
  disabled?: boolean;
  invalid?: boolean;
  readOnly?: boolean;
  size?: TextareaSize;
  unstyled?: boolean;
  rows?: number;
  class?: string;
  testID?: string;
  accessibilityLabel?: string;
  onChange?: (text: string) => void;
  onSubmit?: (text: string) => void;
}

const SIZE_CLASS: Record<TextareaSize, string> = {
  sm: "min-h-[66px] px-[9px] py-[3px]",
  default: "min-h-[70px] px-[11px] py-[5px]",
  lg: "min-h-[74px] px-[11px] py-[7px]",
};

export function Textarea(props: TextareaProps) {
  const size = props.size ?? "default";
  const noShadow = Boolean(props.disabled || props.invalid);
  const shadow =
    colorScheme() === "dark"
      ? "0 1px 2px 0 rgba(0,0,0,0.05), 0 -1px 0 0 rgba(255,255,255,0.06) inset"
      : "0 1px 2px 0 rgba(0,0,0,0.05), 0 1px 0 0 rgba(0,0,0,0.04) inset";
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
        props.unstyled
          ? "w-full rounded-lg bg-transparent text-foreground text-sm outline-none placeholder:text-muted-foreground/72"
          : `w-full rounded-lg border bg-background text-foreground text-sm outline-none transition ${MOTION.quick.className} placeholder:text-muted-foreground/72 dark:bg-input/32`,
        !props.unstyled && (props.invalid ? "border-destructive/36" : "border-input"),
        !props.unstyled &&
          (props.invalid
            ? "focus:border-destructive/64 focus:ring-[3px] focus:ring-destructive/16"
            : "focus:border-ring focus:ring-[3px] focus:ring-ring/24"),
        props.disabled && "opacity-64",
        SIZE_CLASS[size],
        props.class,
      )}
      style={{ boxShadow: props.unstyled || noShadow ? "none" : shadow, caretColor: token("foreground") }}
      focusStyle={{ boxShadow: "none" }}
    />
  );
}
