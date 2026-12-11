// [INPUT]: 依赖 nsgo 的 View/Text 与 token({suffix}Icon 图标色)，依赖 ./icon 与 ./utils
// [OUTPUT]: 导出 Alert/AlertTitle/AlertDescription/AlertAction 与 AlertVariant 类型
// [POS]: components/ui 的行内提示条。图标单独着色，标题在上、描述在下、动作靠右。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { Text, token, View, type JSX } from "nsgo";
import { Icon } from "./icon";
import { cn } from "./utils";

export type AlertVariant = "default" | "error" | "info" | "success" | "warning";

const VARIANT_CLASS: Record<AlertVariant, string> = {
  default: "border-border bg-transparent dark:bg-input/32",
  error: "border-destructive/32 bg-destructive/4",
  info: "border-info/32 bg-info/4",
  success: "border-success/32 bg-success/4",
  warning: "border-warning/32 bg-warning/4",
};

const VARIANT_ICON: Record<AlertVariant, string> = {
  default: "info",
  error: "octagon-alert",
  info: "info",
  success: "circle-check",
  warning: "triangle-alert",
};

const VARIANT_ICON_TOKEN: Record<AlertVariant, string> = {
  default: "muted-foreground",
  error: "destructive",
  info: "info",
  success: "success",
  warning: "warning",
};

export interface AlertProps {
  variant?: AlertVariant;
  icon?: string;
  class?: string;
  children?: JSX.Element;
}

export function Alert(props: AlertProps) {
  const variant = props.variant ?? "default";
  const iconName = props.icon ?? VARIANT_ICON[variant];
  const iconColor = token(VARIANT_ICON_TOKEN[variant] as never);
  return (
    <View
      role="alert"
      class={cn(
        "relative flex-row items-start gap-x-2 rounded-xl border px-[14px] py-3 text-card-foreground text-sm",
        VARIANT_CLASS[variant],
        props.class,
      )}
    >
      <Icon name={iconName} size={16} color={iconColor} style={{ marginTop: 1 }} />
      <View class="min-w-0 flex-1 gap-y-0.5">{props.children}</View>
    </View>
  );
}

export function AlertTitle(props: { class?: string; children?: JSX.Element }) {
  const child = props.children;
  return (
    <Text class={cn("font-medium", props.class)}>
      {typeof child === "string" || typeof child === "number" ? String(child) : child}
    </Text>
  );
}

export function AlertDescription(props: { class?: string; children?: JSX.Element }) {
  return <View class={cn("flex flex-col gap-2.5 text-muted-foreground text-sm", props.class)}>{props.children}</View>;
}

export function AlertAction(props: { class?: string; children?: JSX.Element }) {
  return <View class={cn("flex shrink-0 flex-row gap-1 self-center", props.class)}>{props.children}</View>;
}
