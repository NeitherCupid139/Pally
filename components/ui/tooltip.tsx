// [INPUT]: 依赖 nsgo/base 的 Tooltip，依赖 ./utils
// [OUTPUT]: 导出 Tooltip 组件
// [POS]: components/ui 的提示浮层。小字白面描边，悬停触发，内边距 8px 横向。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { Text, type JSX } from "nsgo";
import { Tooltip as BaseTooltip } from "nsgo/base";
import { cn } from "./utils";

export interface TooltipProps {
  content: string;
  placement?: "top" | "bottom" | "left" | "right";
  align?: "start" | "center" | "end";
  delay?: number;
  disabled?: boolean;
  class?: string;
  trigger: JSX.Element;
}

export function Tooltip(props: TooltipProps) {
  return (
    <BaseTooltip
      trigger={props.trigger}
      placement={props.placement ?? "top"}
      align={props.align ?? "center"}
      offset={6}
      delay={props.delay ?? 300}
      disabled={props.disabled}
      popupClass={cn(
        "relative rounded-md border border-border bg-popover px-2 py-1 text-popover-foreground text-xs shadow-md outline-none",
        props.class,
      )}
    >
      <Text class="text-xs text-popover-foreground">{props.content}</Text>
    </BaseTooltip>
  );
}
