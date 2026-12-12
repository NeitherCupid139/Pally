// [INPUT]: 依赖 nsgo/base 的 Tooltip，依赖 ./overlay 与 ./utils
// [OUTPUT]: 导出 Tooltip 组件
// [POS]: components/ui 的提示浮层。小字白面描边（md/5 投影加顶部内高光），悬停 80ms 触发，内边距 8px 横向、4px 纵向；进出场 150ms 淡化。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { Text, type JSX } from "nsgo";
import { Tooltip as BaseTooltip } from "nsgo/base";
import { OVERLAY_TOOLTIP } from "./overlay";
import { cn } from "./utils";
import { MOTION } from "./motion";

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
      placement={props.placement ?? OVERLAY_TOOLTIP.placement}
      align={props.align ?? OVERLAY_TOOLTIP.align}
      offset={OVERLAY_TOOLTIP.offset}
      margin={OVERLAY_TOOLTIP.margin}
      delay={props.delay ?? 80}
      disabled={props.disabled}
      startingClass="opacity-0 scale-98"
      endingClass="opacity-0"
      popupClass={cn(
        "relative rounded-md border border-border bg-popover px-2 py-1 text-popover-foreground text-xs shadow-[0_4px_6px_-1px_rgba(0,0,0,0.05),0_2px_4px_-2px_rgba(0,0,0,0.05),0_1px_0_0_rgba(0,0,0,0.04)_inset] outline-none transition-opacity dark:shadow-[0_4px_6px_-1px_rgba(0,0,0,0.05),0_2px_4px_-2px_rgba(0,0,0,0.05),0_-1px_0_0_rgba(255,255,255,0.06)_inset]", MOTION.quick.className, "ease-out",
        props.class,
      )}
    >
      <Text class="text-xs text-popover-foreground">{props.content}</Text>
    </BaseTooltip>
  );
}
