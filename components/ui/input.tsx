// [INPUT]: 依赖 nsgo/base 的 Input 与 nsgo 的 colorScheme/reduceMotion/signal/token，依赖 ./utils 与 ./motion
// [OUTPUT]: 导出 Input 组件与 UNSTYLED_FIELD_CLASS 共用无框字段类
// [POS]: components/ui 的单行输入。外框承担边框/底色/悬停提亮/柔边羽化聚焦环与微阴影（以 focused/hovered 信号单源驱动，避免 focus: 与 focusStyle 冲突），内层只管文字与间距，光标色取 foreground 令牌；边框/底色/阴影按 MOTION.panel（200ms smoothOut）过渡并尊重 reduceMotion；masked 为 true 遮蔽字符（密码）；autoFocus 供点击即编辑的行内字段入场聚焦。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { Input as BaseInput } from "nsgo/base";
import { colorScheme, reduceMotion, signal, token } from "nsgo";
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

const INPUT_SURFACE = {
  light: {
    restShadow: "0 1px 2px 0 rgba(0,0,0,0.05), 0 1px 0 0 rgba(0,0,0,0.03) inset",
    focusShadow: "0 0 0 2px rgba(0,0,0,0.045), 0 0 8px 0 rgba(0,0,0,0.04), 0 1px 2px 0 rgba(0,0,0,0.04)",
    hoverBorder: "rgba(0,0,0,0.20)",
    focusBorder: "rgba(0,0,0,0.34)",
    invalidBorder: "rgba(239,68,68,0.40)",
    invalidHoverBorder: "rgba(239,68,68,0.56)",
    invalidFocusBorder: "rgba(239,68,68,0.72)",
    invalidFocusShadow: "0 0 0 2px rgba(239,68,68,0.10), 0 0 8px 0 rgba(239,68,68,0.08)",
  },
  dark: {
    restShadow: "0 1px 2px 0 rgba(0,0,0,0.12), 0 -1px 0 0 rgba(255,255,255,0.05) inset",
    focusShadow: "0 0 0 2px rgba(255,255,255,0.07), 0 0 8px 0 rgba(255,255,255,0.03), 0 1px 2px 0 rgba(0,0,0,0.22)",
    hoverBorder: "rgba(255,255,255,0.18)",
    focusBorder: "rgba(255,255,255,0.34)",
    invalidBorder: "rgba(241,87,87,0.44)",
    invalidHoverBorder: "rgba(241,87,87,0.58)",
    invalidFocusBorder: "rgba(241,87,87,0.76)",
    invalidFocusShadow: "0 0 0 2px rgba(241,87,87,0.12), 0 0 8px 0 rgba(241,87,87,0.09)",
  },
} as const;

export function Input(props: InputProps) {
  const size = props.size ?? "default";
  const reduce = reduceMotion();
  const focused = signal(false);
  const hovered = signal(false);
  const isDisabled = () => Boolean(props.disabled);
  const isFocused = () => !isDisabled() && focused();
  const isHovered = () => !isDisabled() && hovered();
  const palette = () => (colorScheme() === "dark" ? INPUT_SURFACE.dark : INPUT_SURFACE.light);

  const borderColor = () => {
    const p = palette();
    if (props.invalid) {
      return isFocused() ? p.invalidFocusBorder : isHovered() ? p.invalidHoverBorder : p.invalidBorder;
    }
    return isFocused() ? p.focusBorder : isHovered() ? p.hoverBorder : token("input");
  };

  const boxShadow = () => {
    if (props.unstyled || isDisabled()) return "none";
    const p = palette();
    if (isFocused()) return props.invalid ? p.invalidFocusShadow : p.focusShadow;
    if (props.invalid) return "none";
    return p.restShadow;
  };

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
      onFocus={() => {
        focused.set(true);
        props.onFocus?.();
      }}
      onBlur={() => {
        focused.set(false);
        props.onBlur?.();
      }}
      onMouseEnter={() => hovered.set(true)}
      onMouseLeave={() => hovered.set(false)}
      class={cn(
        props.unstyled
          ? "w-full rounded-lg bg-transparent text-foreground outline-none placeholder:text-muted-foreground/72"
          : "w-full rounded-lg border bg-background text-foreground text-sm outline-none placeholder:text-muted-foreground/72 dark:bg-input/32",
        props.disabled && "opacity-64",
        props.unstyled ? cn(OUTER_SIZE[size], "px-2 text-sm") : cn(OUTER_SIZE[size], X_SIZE[size]),
        props.class,
      )}
      style={{
        ...(props.unstyled ? {} : { borderColor: borderColor() }),
        boxShadow: boxShadow(),
        caretColor: token("foreground"),
        ...(props.unstyled || reduce
          ? {}
          : {
              transitionProperty: "border-color, background-color, box-shadow",
              transitionDuration: MOTION.panel.ms,
              transitionTimingFunction: MOTION.smoothOut,
            }),
      }}
    />
  );
}
