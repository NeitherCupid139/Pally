// [INPUT]: 依赖 nsgo 的 View/Text/Scroll 与 context/signal/token，依赖 ./icon、./input、./separator、./skeleton 与 ./utils
// [OUTPUT]: 导出 SidebarProvider/Sidebar/SidebarTrigger/SidebarRail/SidebarInset/SidebarInput/SidebarHeader/SidebarFooter/SidebarSeparator/SidebarContent/SidebarGroup/SidebarGroupLabel/SidebarGroupAction/SidebarGroupContent/SidebarMenu/SidebarMenuItem/SidebarMenuButton/SidebarMenuAction/SidebarMenuBadge/SidebarMenuSkeleton/SidebarMenuSub/SidebarMenuSubItem/SidebarMenuSubButton
// [POS]: components/ui 的侧栏系统。宽 256px，折叠 icon 态 48px 只留图标；MenuButton 为导航行主体。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { context, Scroll, signal, Text, token, View, type JSX } from "nsgo";
import { Icon } from "./icon";
import { Input } from "./input";
import { Separator } from "./separator";
import { Skeleton } from "./skeleton";
import { cn } from "./utils";

interface SidebarState {
  collapsedOf: () => boolean;
  toggle: () => void;
  setOpen: (open: boolean) => void;
}

const SidebarCtx = context<SidebarState>({
  collapsedOf: () => false,
  toggle: () => {},
  setOpen: () => {},
});

export function SidebarProvider(props: {
  defaultOpen?: boolean;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  class?: string;
  children?: JSX.Element;
}) {
  const internal = signal(props.defaultOpen ?? true);
  const openOf = () => props.open ?? internal();
  const setOpen = (v: boolean) => {
    internal.set(v);
    props.onOpenChange?.(v);
  };
  return (
    <SidebarCtx.Provider value={{ collapsedOf: () => !openOf(), toggle: () => setOpen(!openOf()), setOpen }}>
      <View class={cn("group flex min-h-0 flex-1 flex-row", props.class)}>{props.children}</View>
    </SidebarCtx.Provider>
  );
}

export function Sidebar(props: {
  side?: "left" | "right";
  collapsible?: "icon" | "offcanvas" | "none";
  variant?: "sidebar" | "floating" | "inset";
  class?: string;
  children?: JSX.Element;
}) {
  const collapsible = props.collapsible ?? "icon";
  const collapsed = () => SidebarCtx().collapsedOf();
  const variant = props.variant ?? "sidebar";
  return (
    <View
      class={cn(
        "relative flex h-full shrink-0 flex-col overflow-hidden bg-sidebar text-sidebar-foreground transition-all duration-200",
        variant === "sidebar" && "border-r border-sidebar-border",
        variant === "floating" && "m-2 rounded-xl border border-sidebar-border shadow-xs",
        props.side === "right" && "order-last border-l border-sidebar-border border-r-0",
        props.class,
      )}
      classList={{
        "w-64": !(collapsed() && collapsible === "icon") && !(collapsed() && collapsible === "offcanvas"),
        "w-12": collapsed() && collapsible === "icon",
        "w-0 overflow-hidden border-transparent": collapsed() && collapsible === "offcanvas",
      }}
    >
      {props.children}
    </View>
  );
}

export function SidebarTrigger(props: { class?: string }) {
  return (
    <View
      role="button"
      accessibilityLabel="切换侧栏"
      onPress={() => SidebarCtx().toggle()}
      class={cn("inline-flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-lg text-foreground hover:bg-accent", props.class)}
    >
      <Icon name="panel-left" size={16} color={token("foreground")} />
    </View>
  );
}

export function SidebarRail(props: { class?: string }) {
  return (
    <View
      role="button"
      accessibilityLabel="切换侧栏"
      onPress={() => SidebarCtx().toggle()}
      class={cn("absolute inset-y-0 right-0 w-1 cursor-col-resize hover:bg-sidebar-accent", props.class)}
    />
  );
}

export function SidebarInset(props: { class?: string; children?: JSX.Element }) {
  return <View class={cn("relative flex min-w-0 flex-1 flex-col bg-background", props.class)}>{props.children}</View>;
}

export function SidebarInput(props: { placeholder?: string; value?: string; onChange?: (t: string) => void; class?: string }) {
  return (
    <View class={cn("px-2 py-2", props.class)}>
      <Input placeholder={props.placeholder ?? "搜索"} value={props.value} onChange={props.onChange} />
    </View>
  );
}

interface BoxProps {
  class?: string;
  children?: JSX.Element;
}

export function SidebarHeader(props: BoxProps) {
  return <View class={cn("flex flex-col gap-2 p-2", props.class)}>{props.children}</View>;
}

export function SidebarFooter(props: BoxProps) {
  return <View class={cn("flex flex-col gap-2 p-2", props.class)}>{props.children}</View>;
}

export function SidebarSeparator(props: { class?: string }) {
  return (
    <View class={cn("mx-2", props.class)}>
      <Separator class="bg-sidebar-border" />
    </View>
  );
}

export function SidebarContent(props: BoxProps) {
  return (
    <Scroll class="min-h-0 flex-1" contentClass="px-2 py-2">
      <View class={cn("flex flex-col gap-2", props.class)}>{props.children}</View>
    </Scroll>
  );
}

export function SidebarGroup(props: BoxProps) {
  return <View class={cn("flex flex-col gap-1 px-2 py-2", props.class)}>{props.children}</View>;
}

export function SidebarGroupLabel(props: BoxProps) {
  const collapsed = () => SidebarCtx().collapsedOf();
  const child = props.children;
  return (
    <View class={cn("flex h-6 flex-row items-center px-2", props.class)} classList={{ hidden: collapsed() }}>
      <Text class="text-xs font-medium text-sidebar-foreground/70" style={{ numberOfLines: 1 }}>
        {typeof child === "string" || typeof child === "number" ? String(child) : ""}
      </Text>
    </View>
  );
}

export function SidebarGroupAction(props: { class?: string; icon?: string; onPress?: () => void }) {
  return (
    <View
      role="button"
      accessibilityLabel="组操作"
      onPress={props.onPress}
      class={cn("absolute right-3 top-3.5 aspect-square w-5 cursor-pointer items-center justify-center rounded-lg text-sidebar-foreground hover:bg-sidebar-accent", props.class)}
    >
      {props.icon ? <Icon name={props.icon} size={16} color={token("sidebar-foreground")} /> : null}
    </View>
  );
}

export function SidebarGroupContent(props: BoxProps) {
  return <View class={cn(props.class)}>{props.children}</View>;
}

export function SidebarMenu(props: BoxProps) {
  return <View class={cn("flex flex-col gap-1", props.class)}>{props.children}</View>;
}

export function SidebarMenuItem(props: BoxProps) {
  return <View class={cn("group relative", props.class)}>{props.children}</View>;
}

export interface SidebarMenuButtonProps {
  icon?: string;
  label?: string;
  isActive?: boolean;
  size?: "sm" | "default" | "lg";
  disabled?: boolean;
  class?: string;
  testID?: string;
  accessibilityLabel?: string;
  onPress?: () => void;
  children?: JSX.Element;
}

export function SidebarMenuButton(props: SidebarMenuButtonProps) {
  const collapsed = () => SidebarCtx().collapsedOf();
  const sizeClass = props.size === "sm" ? "h-7 text-xs" : props.size === "lg" ? "h-12 text-sm" : "h-8 text-sm";
  const label = props.label ?? (typeof props.children === "string" ? props.children : undefined);
  return (
    <View
      role="button"
      disabled={props.disabled}
      accessibilityLabel={props.accessibilityLabel ?? label}
      testID={props.testID}
      accessibilityState={{ selected: props.isActive, disabled: props.disabled }}
      onPress={() => {
        if (!props.disabled) props.onPress?.();
      }}
      class={cn(
        "peer flex w-full cursor-pointer items-center gap-2 overflow-hidden rounded-lg p-2 text-left text-sidebar-foreground outline-none transition-colors hover:bg-sidebar-accent hover:text-sidebar-accent-foreground active:bg-sidebar-accent disabled:pointer-events-none disabled:opacity-50",
        sizeClass,
        props.isActive && "bg-sidebar-accent font-medium text-sidebar-accent-foreground",
        collapsed() && "size-8 justify-center p-2",
        props.class,
      )}
    >
      {props.icon ? <Icon name={props.icon} size={16} color={token(props.isActive ? "sidebar-accent-foreground" : "sidebar-foreground")} /> : null}
      {label && !collapsed() ? (
        <Text class="min-w-0 flex-1 text-sm text-sidebar-foreground" style={{ numberOfLines: 1 }}>{label}</Text>
      ) : null}
      {!label ? props.children : null}
    </View>
  );
}

export function SidebarMenuAction(props: { icon?: string; showOnHover?: boolean; class?: string; onPress?: () => void; children?: JSX.Element }) {
  const collapsed = () => SidebarCtx().collapsedOf();
  return (
    <View
      role="button"
      accessibilityLabel="行操作"
      onPress={props.onPress}
      class={cn(
        "absolute right-1 top-1.5 flex aspect-square w-5 cursor-pointer items-center justify-center rounded-lg text-sidebar-foreground hover:bg-sidebar-accent",
        props.class,
      )}
      classList={{ hidden: collapsed() }}
    >
      {props.icon ? <Icon name={props.icon} size={16} color={token("sidebar-foreground")} /> : props.children}
    </View>
  );
}

export function SidebarMenuBadge(props: { class?: string; children?: JSX.Element }) {
  const collapsed = () => SidebarCtx().collapsedOf();
  const child = props.children;
  return (
    <View
      class={cn("pointer-events-none absolute right-1 top-1.5 flex h-5 min-w-5 items-center justify-center rounded-lg px-1", props.class)}
      classList={{ hidden: collapsed() }}
    >
      {typeof child === "string" || typeof child === "number" ? (
        <Text class="text-xs font-medium tabular-nums text-sidebar-foreground">{String(child)}</Text>
      ) : (
        child
      )}
    </View>
  );
}

export function SidebarMenuSkeleton(props: { class?: string }) {
  return (
    <View class={cn("flex h-8 flex-row items-center gap-2 rounded-lg px-2", props.class)}>
      <Skeleton class="size-4 rounded-lg" />
      <Skeleton class="h-4 flex-1" />
    </View>
  );
}

export function SidebarMenuSub(props: BoxProps) {
  return <View class={cn("mx-3.5 flex flex-col gap-1 border-l border-sidebar-border px-2.5 py-1.5", props.class)}>{props.children}</View>;
}

export function SidebarMenuSubItem(props: BoxProps) {
  return <View class={cn("group relative", props.class)}>{props.children}</View>;
}

export function SidebarMenuSubButton(props: {
  label?: string;
  isActive?: boolean;
  size?: "sm" | "default";
  class?: string;
  onPress?: () => void;
  children?: JSX.Element;
}) {
  const label = props.label ?? (typeof props.children === "string" ? props.children : undefined);
  return (
    <View
      role="button"
      accessibilityState={{ selected: props.isActive }}
      onPress={props.onPress}
      class={cn(
        "flex h-7 cursor-pointer items-center overflow-hidden rounded-md px-2 text-sidebar-foreground outline-none hover:bg-sidebar-accent hover:text-sidebar-accent-foreground",
        props.isActive && "bg-sidebar-accent font-medium text-sidebar-accent-foreground",
        props.class,
      )}
    >
      {label ? (
        <Text class="min-w-0 flex-1 text-sm text-sidebar-foreground" style={{ numberOfLines: 1 }}>{label}</Text>
      ) : (
        props.children
      )}
    </View>
  );
}
