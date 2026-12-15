// [INPUT]: 依赖 nsgo/base 的 Input 与 nsgo 的 colorScheme/token，依赖 ./utils
// [OUTPUT]: 导出 Input 组件与 UNSTYLED_FIELD_CLASS 共用无框字段类
// [POS]: components/ui 的单行输入。外框承担边框/底色/聚焦环与 xs/5 投影（聚焦/无效/禁用时投影消失、留顶部内高光），内层只管文字与间距，光标色取 foreground 令牌；masked 为 true 遮蔽字符（密码）；边框、底色与阴影 150ms 过渡；autoFocus 供点击即编辑的行内字段入场聚焦。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { Input as BaseInput } from "nsgo/base";
import { colorScheme, token } from "nsgo";
import { cn } from "./utils";
import { MOTION } from "./motion";

export type InputSize = "sm" | "default" | "lg";

/** 无框字段面：边框/底色/内边距由容器承担（Command 搜索行、Select 搜索行共用），与 Input 的文字、占位与光标色同轨。 */
export const UNSTYLED_FIELD_CLASS =
  "bg-transparent text-sm text-foreground caret-foreground placeholder:text-muted-foreground/72";

export interface InputProps {
  value?: string;
  defaultValue?: string;
  placeholder?: string;
  disabled?: boolean;
  invalid?: boolean;
  readOnly?: boolean;
  autoFocus?: boolean;
  masked?: boolean;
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

const OUTER_SIZE: Record<InputSize, string> = {
  default: "h-[30px]",
  sm: "h-[26px]",
  lg: "h-[34px]",
};

const X_SIZE: Record<InputSize, string> = {
  default: "px-[11px]",
  sm: "px-[9px]",
  lg: "px-[11px]",
};

export function Input(props: InputProps) {
  const size = props.size ?? "default";
  const noShadow = Boolean(props.disabled || props.invalid);
  const shadow =
    colorScheme() === "dark"
      ? "0 1px 2px 0 rgba(0,0,0,0.05), 0 -1px 0 0 rgba(255,255,255,0.06) inset"
      : "0 1px 2px 0 rgba(0,0,0,0.05), 0 1px 0 0 rgba(0,0,0,0.04) inset";
  return (
    <BaseInput
      value={props.value}
      defaultValue={props.defaultValue}
      placeholder={props.placeholder}
      disabled={props.disabled}
      readonly={props.readOnly}
      autoFocus={props.autoFocus}
      masked={props.masked}
      accessibilityLabel={props.accessibilityLabel}
      testID={props.testID}
      onChange={(e) => props.onChange?.(e.value)}
      onSubmit={(e) => props.onSubmit?.(e.text)}
      onFocus={props.onFocus}
      onBlur={props.onBlur}
      class={cn(
        props.unstyled
          ? "w-full rounded-lg bg-transparent text-foreground outline-none placeholder:text-muted-foreground/72"
          : `w-full rounded-lg border bg-background text-foreground text-sm outline-none transition ${MOTION.quick.className} placeholder:text-muted-foreground/72 dark:bg-input/32`,
        !props.unstyled && (props.invalid ? "border-destructive/36" : "border-input"),
        !props.unstyled &&
          (props.invalid
            ? "focus:border-destructive/64 focus:ring-[3px] focus:ring-destructive/16"
            : "focus:border-ring focus:ring-[3px] focus:ring-ring/24"),
        props.disabled && "opacity-64",
        props.unstyled ? cn(OUTER_SIZE[size], "px-2 text-sm") : cn(OUTER_SIZE[size], X_SIZE[size]),
        props.class,
      )}
      style={{ boxShadow: props.unstyled || noShadow ? "none" : shadow, caretColor: token("foreground") }}
      focusStyle={{ boxShadow: "none" }}
    />
  );
}
