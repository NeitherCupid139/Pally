// [INPUT]: 依赖 nsgo/base 的 Popover，依赖 nsgo 的 View/Text，依赖 ./button 与 ./utils
// [OUTPUT]: 导出 Popover/PopoverTitle/PopoverDescription 组件
// [POS]: components/ui 的浮层卡。白面描边圆角，内边距 16px，触发元素由调用方传入。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { Text, View, type JSX } from "nsgo";
import { Popover as BasePopover } from "nsgo/base";
import { cn } from "./utils";

export interface PopoverProps {
  trigger: JSX.Element;
  open?: boolean;
  defaultOpen?: boolean;
  placement?: "top" | "bottom" | "left" | "right";
  align?: "start" | "center" | "end";
  class?: string;
  popupClass?: string;
  testID?: string;
  accessibilityLabel?: string;
  onOpenChange?: (open: boolean) => void;
  children?: JSX.Element;
}

export function Popover(props: PopoverProps) {
  return (
    <BasePopover
      trigger={props.trigger}
      open={props.open}
      defaultOpen={props.defaultOpen}
      placement={props.placement ?? "bottom"}
      align={props.align ?? "start"}
      offset={4}
      accessibilityLabel={props.accessibilityLabel}
      testID={props.testID}
      onOpenChange={(e) => props.onOpenChange?.(e.open)}
      popupClass={cn(
        "relative flex flex-col rounded-lg border border-border bg-popover text-popover-foreground shadow-lg outline-none",
        props.popupClass,
      )}
      class={cn(props.class)}
    >
      <View class="max-h-[480px] gap-3 overflow-hidden p-4">{props.children}</View>
    </BasePopover>
  );
}

export function PopoverTitle(props: { class?: string; children?: JSX.Element }) {
  const child = props.children;
  return (
    <Text class={cn("font-semibold leading-none text-lg text-popover-foreground", props.class)}>
      {typeof child === "string" || typeof child === "number" ? String(child) : child}
    </Text>
  );
}

export function PopoverDescription(props: { class?: string; children?: JSX.Element }) {
  const child = props.children;
  return (
    <Text class={cn("text-sm text-muted-foreground", props.class)}>
      {typeof child === "string" || typeof child === "number" ? String(child) : child}
    </Text>
  );
}
