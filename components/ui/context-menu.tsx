// [INPUT]: 依赖 nsgo/base 的 ContextMenu，依赖 ./menu 的行组件，依赖 ./utils
// [OUTPUT]: 导出 ContextMenu 与 ContextMenuItem/ContextMenuCheckboxItem/ContextMenuRadioGroup/ContextMenuRadioItem/ContextMenuGroup/ContextMenuGroupLabel/ContextMenuSeparator/ContextMenuShortcut/ContextMenuSub
// [POS]: components/ui 的右键菜单。与 Menu 共用行形态（lg/5 投影加顶部内高光），触发面由调用方给区域；进场 250ms、出场 150ms 淡入淡出缩放。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { View, type JSX } from "nsgo";
import { ContextMenu as BaseContextMenu } from "nsgo/base";
import {
  MenuCheckboxItem,
  MenuGroup,
  MenuGroupLabel,
  MenuItem,
  MenuRadioGroup,
  MenuRadioItem,
  MenuSeparator,
  MenuShortcut,
  MenuSub,
  type MenuItemProps,
} from "./menu";
import { cn } from "./utils";
import { MOTION } from "./motion";

export interface ContextMenuProps {
  trigger: JSX.Element;
  disabled?: boolean;
  class?: string;
  popupClass?: string;
  onOpenChange?: (open: boolean) => void;
  children?: JSX.Element;
}

export function ContextMenu(props: ContextMenuProps) {
  return (
    <BaseContextMenu
      trigger={props.trigger}
      disabled={props.disabled}
      onOpenChange={(e) => props.onOpenChange?.(e.open)}
      popupStartingClass="opacity-0 scale-97"
      popupEndingClass="opacity-0 scale-99"
      popupClass={cn(
        "relative min-w-32 rounded-lg border border-border bg-popover text-foreground shadow-[0_10px_15px_-3px_rgba(0,0,0,0.05),0_4px_6px_-4px_rgba(0,0,0,0.05),0_1px_0_0_rgba(0,0,0,0.04)_inset] outline-none transition dark:shadow-[0_10px_15px_-3px_rgba(0,0,0,0.05),0_4px_6px_-4px_rgba(0,0,0,0.05),0_-1px_0_0_rgba(255,255,255,0.06)_inset]", MOTION.fast.className,
        props.popupClass,
      )}
    >
      <View class={cn("flex flex-col p-1", props.class)}>{props.children}</View>
    </BaseContextMenu>
  );
}

export function ContextMenuItem(props: MenuItemProps) {
  return <MenuItem {...props} />;
}

export function ContextMenuCheckboxItem(props: MenuItemProps & { checked?: boolean }) {
  return <MenuCheckboxItem {...props} />;
}

export function ContextMenuRadioGroup(props: { value?: string; onChange?: (v: string) => void; children?: JSX.Element }) {
  return <MenuRadioGroup {...props} />;
}

export function ContextMenuRadioItem(props: { value: string; disabled?: boolean; class?: string; onSelect?: () => void; children?: JSX.Element }) {
  return <MenuRadioItem {...props} />;
}

export function ContextMenuGroup(props: { class?: string; children?: JSX.Element }) {
  return <MenuGroup {...props} />;
}

export function ContextMenuGroupLabel(props: { class?: string; children?: JSX.Element }) {
  return <MenuGroupLabel {...props} />;
}

export function ContextMenuSeparator(props: { class?: string }) {
  return <MenuSeparator {...props} />;
}

export function ContextMenuShortcut(props: { class?: string; children?: JSX.Element }) {
  return <MenuShortcut {...props} />;
}

export function ContextMenuSub(props: { trigger: JSX.Element; class?: string; children?: JSX.Element }) {
  return <MenuSub {...props} />;
}

export function ContextMenuSubTrigger(props: MenuItemProps) {
  return <MenuItem {...props} />;
}

export function ContextMenuSubPopup(props: { class?: string; children?: JSX.Element }) {
  return <View class={cn("flex flex-col p-1", props.class)}>{props.children}</View>;
}
