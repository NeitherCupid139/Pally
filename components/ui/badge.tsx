// [INPUT]: 依赖 nsgo 的 View/Text，依赖 ./utils
// [OUTPUT]: 导出 Badge 组件与 BadgeVariant/BadgeSize 类型
// [POS]: components/ui 的状态小标。纯展示容器，可带 onPress 作可点标记。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { Text, View, type JSX } from "nsgo";
import { cn } from "./utils";

export type BadgeVariant =
  | "default"
  | "destructive"
  | "error"
  | "info"
  | "outline"
  | "secondary"
  | "success"
  | "warning";
export type BadgeSize = "default" | "lg" | "sm";

const SIZE_CLASS: Record<BadgeSize, string> = {
  default: "h-[18px] min-w-[18px] px-[3px] text-xs",
  lg: "h-[22px] min-w-[22px] px-[5px] text-sm",
  sm: "h-4 min-w-4 rounded-[4px] px-[3px] text-[10px]",
};

const VARIANT_CLASS: Record<BadgeVariant, string> = {
  default: "bg-primary text-primary-foreground",
  destructive: "bg-destructive text-white",
  error: "bg-destructive/8 text-destructive-foreground dark:bg-destructive/16",
  info: "bg-info/8 text-info-foreground dark:bg-info/16",
  outline: "border-input bg-background text-foreground dark:bg-input/32",
  secondary: "bg-secondary text-secondary-foreground",
  success: "bg-success/8 text-success-foreground dark:bg-success/16",
  warning: "bg-warning/8 text-warning-foreground dark:bg-warning/16",
};

export interface BadgeProps {
  variant?: BadgeVariant;
  size?: BadgeSize;
  class?: string;
  onPress?: () => void;
  children?: JSX.Element;
}

export function Badge(props: BadgeProps) {
  const variant = props.variant ?? "default";
  const size = props.size ?? "default";
  const child = props.children;
  return (
    <View
      role={props.onPress ? "button" : undefined}
      onPress={props.onPress}
      class={cn(
        "relative inline-flex shrink-0 items-center justify-center gap-1 whitespace-nowrap rounded-sm border border-transparent font-medium outline-none transition-shadow focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:ring-offset-background disabled:pointer-events-none disabled:opacity-64",
        SIZE_CLASS[size],
        VARIANT_CLASS[variant],
        props.class,
      )}
    >
      {typeof child === "string" || typeof child === "number" ? (
        <Text class="font-medium">{String(child)}</Text>
      ) : (
        child
      )}
    </View>
  );
}
