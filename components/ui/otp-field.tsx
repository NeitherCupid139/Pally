// [INPUT]: 依赖 nsgo/base 的 OtpInput，依赖 ./utils
// [OUTPUT]: 导出 OTPField 与 OTPFieldSeparator 组件
// [POS]: components/ui 的验证码输入。单格桌面 32px（lg 36px）圆角方框，聚焦环 3px ring/24，无效时边框/环转 destructive 色，整组横排。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { View } from "nsgo";
import { OtpInput } from "nsgo/base";
import { cn } from "./utils";

export interface OTPFieldProps {
  length?: number;
  value?: string;
  defaultValue?: string;
  masked?: boolean;
  disabled?: boolean;
  invalid?: boolean;
  size?: "default" | "lg";
  groups?: number;
  class?: string;
  testID?: string;
  accessibilityLabel?: string;
  onChange?: (value: string) => void;
  onComplete?: (value: string) => void;
}

export function OTPField(props: OTPFieldProps) {
  const size = props.size ?? "default";
  return (
    <OtpInput
      length={props.length ?? 6}
      value={props.value}
      defaultValue={props.defaultValue}
      masked={props.masked}
      disabled={props.disabled}
      invalid={props.invalid}
      groups={props.groups}
      accessibilityLabel={props.accessibilityLabel}
      testID={props.testID}
      onChange={(e) => props.onChange?.(e.value)}
      onComplete={(e) => props.onComplete?.(e.value)}
      class={cn("flex flex-row items-center gap-2", props.disabled && "opacity-64", props.class)}
      cellClass={cn(
        "rounded-lg border border-input bg-background text-center text-foreground shadow-xs outline-none focus:border-ring focus:ring-[3px] focus:ring-ring/24 dark:bg-input/32",
        size === "lg" ? "size-9 text-base leading-9" : "size-8 text-sm leading-8",
        props.invalid && "border-destructive/36 focus:border-destructive/64 focus:ring-destructive/16",
      )}
    />
  );
}

export function OTPFieldSeparator(props: { class?: string }) {
  return <View class={cn("h-[2px] w-3 rounded-full bg-input", props.class)} />;
}
