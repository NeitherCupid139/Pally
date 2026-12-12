// [INPUT]: 依赖 nsgo 的 View/Text/Scroll 与 context/signal/token，依赖 ./avatar、./icon、./input、./menu、./separator、./skeleton 与 ./utils
// [OUTPUT]: 导出 SidebarProvider/Sidebar/useSidebar/SidebarTrigger/SidebarRail/SidebarInset/SidebarInput/SidebarHeader/SidebarFooter/SidebarSeparator/SidebarContent/SidebarGroup/SidebarGroupLabel/SidebarGroupAction/SidebarGroupContent/SidebarMenu/SidebarMenuItem/SidebarMenuButton/SidebarMenuAction/SidebarMenuBadge/SidebarMenuSkeleton/SidebarMenuSub/SidebarMenuSubItem/SidebarMenuSubButton/SidebarUserMenu
// [POS]: components/ui 的侧栏系统。宽 256px，折叠 icon 态 48px 只留图标且行/头/尾水平居中，宽度 200ms smooth-out 过渡；MenuButton 为导航行主体，GroupLabel 折叠时上收淡出，useSidebar 供调用方按折叠态隐藏文字；SidebarUserMenu 为底部头像菜单（折叠态只留头像、菜单向上弹出且与触发行同宽，测宽经 onLayout 回填、128px 下限保折叠态可读）；side=right 只翻转边框侧，左右排序由父级布局决定（NSGo 无 flex order）。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { context, Scroll, signal, Text, token, View, type JSX } from "nsgo";
import { Avatar } from "./avatar";
import { Icon } from "./icon";
import { Input } from "./input";
import { Menu } from "./menu";
import { Separator } from "./separator";
import { Skeleton } from "./skeleton";
import { cn } from "./utils";
import { MOTION } from "./motion";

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

const SidebarVariantCtx = context<string>("sidebar");

/** 读当前侧栏折叠态与切换器，供调用方按折叠态隐藏文字、只留居中图标。 */
export function useSidebar() {
  const state = SidebarCtx();
  return { collapsed: state.collapsedOf, toggle: state.toggle, setOpen: state.setOpen };
}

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
    <SidebarVariantCtx.Provider value={variant}>
      <View
        class={cn(
          "relative flex h-full shrink-0 flex-col overflow-hidden bg-sidebar text-sidebar-foreground",
          variant === "sidebar" && "border-r border-sidebar-border",
          variant === "floating" && "m-2 rounded-xl border border-sidebar-border shadow-sm/5",
          props.side === "right" && "border-l border-sidebar-border border-r-0",
          props.class,
        )}
        classList={{
          "w-64": !(collapsed() && collapsible === "icon") && !(collapsed() && collapsible === "offcanvas"),
          "w-12": collapsed() && collapsible === "icon",
          "w-0 overflow-hidden border-transparent": collapsed() && collapsible === "offcanvas",
        }}
        style={{ transitionProperty: "width", transitionDuration: MOTION.panel.ms, transitionTimingFunction: MOTION.smoothOut }}
      >
        {props.children}
      </View>
    </SidebarVariantCtx.Provider>
  );
}

export function SidebarTrigger(props: { class?: string }) {
  const collapsed = () => SidebarCtx().collapsedOf();
  return (
    <View
      role="button"
      accessibilityLabel={collapsed() ? "展开侧栏" : "收起侧栏"}
      accessibilityState={{ expanded: !collapsed() }}
      onPress={() => SidebarCtx().toggle()}
      class={cn("inline-flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-lg text-sidebar-foreground hover:bg-sidebar-accent", props.class)}
      classList={{ "self-center": collapsed() }}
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
      class={cn("group/rail absolute inset-y-0 -right-2 flex w-4 cursor-col-resize items-center justify-center", props.class)}
    >
      <View class="w-[2px] self-stretch bg-transparent group-hover/rail:bg-sidebar-border" />
    </View>
  );
}

export function SidebarInset(props: { class?: string; children?: JSX.Element }) {
  const inset = SidebarVariantCtx() === "inset";
  return (
    <View
      class={cn(
        "relative flex min-w-0 flex-1 flex-col bg-background",
        inset && "m-2 ml-0 rounded-xl shadow-sm/5",
        props.class,
      )}
    >
      {props.children}
    </View>
  );
}

export function SidebarInput(props: { placeholder?: string; value?: string; onChange?: (t: string) => void; class?: string }) {
  return (
    <Input
      unstyled
      placeholder={props.placeholder ?? "搜索"}
      value={props.value}
      onChange={props.onChange}
      class={cn("h-8 w-full bg-background px-2 shadow-none", props.class)}
    />
  );
}

interface BoxProps {
  class?: string;
  children?: JSX.Element;
}

export function SidebarHeader(props: BoxProps) {
  const collapsed = () => SidebarCtx().collapsedOf();
  return (
    <View class={cn("flex flex-col gap-2 p-2", props.class)} classList={{ "items-center": collapsed() }}>
      {props.children}
    </View>
  );
}

export function SidebarFooter(props: BoxProps) {
  const collapsed = () => SidebarCtx().collapsedOf();
  return (
    <View class={cn("flex flex-col gap-2 p-2", props.class)} classList={{ "items-center": collapsed() }}>
      {props.children}
    </View>
  );
}

export interface SidebarUserMenuProps {
  name: string;
  subtitle?: string;
  src?: string;
  fallback?: string;
  placement?: "top" | "bottom" | "left" | "right";
  align?: "start" | "center" | "end";
  class?: string;
  testID?: string;
  accessibilityLabel?: string;
  onOpenChange?: (open: boolean) => void;
  children?: JSX.Element;
}

/** 头像菜单：被动触发面（头像、名称、副标题与双向箭头）外包 Menu，折叠态只留居中头像；菜单项由调用方以 MenuItem 等子件排版。弹出菜单与触发行同宽：onLayout 测行宽回填 popupStyle.width（Menu 的 min-w-32 为下限，折叠态仍保可读） */
export function SidebarUserMenu(props: SidebarUserMenuProps) {
  const collapsed = () => SidebarCtx().collapsedOf();
  const rowWidth = signal(0);
  return (
    <Menu
      placement={props.placement ?? "top"}
      align={props.align ?? "start"}
      popupStyle={rowWidth() ? { width: rowWidth() } : undefined}
      testID={props.testID}
      accessibilityLabel={props.accessibilityLabel ?? props.name}
      onOpenChange={(open) => props.onOpenChange?.(open)}
      trigger={
        <View
          onLayout={(e) => {
            const w = Math.round(e.bounds.size.width);
            if (w > 0 && w !== rowWidth()) rowWidth.set(w);
          }}
          class={cn(
            "flex w-full cursor-pointer flex-row items-center gap-2 rounded-lg p-2 text-left text-sidebar-foreground outline-none hover:bg-sidebar-accent",
            collapsed() && "justify-center",
            props.class,
          )}
        >
          <Avatar size={32} name={props.name} src={props.src} fallback={props.fallback} />
          {collapsed() ? null : (
            <>
              <View class="min-w-0 flex-1 flex-col">
                <Text class="text-sm font-medium text-sidebar-foreground" style={{ numberOfLines: 1 }}>
                  {props.name}
                </Text>
                {props.subtitle ? (
                  <Text class="text-xs text-muted-foreground" style={{ numberOfLines: 1 }}>
                    {props.subtitle}
                  </Text>
                ) : null}
              </View>
              <Icon name="chevrons-up-down" size={16} color={token("sidebar-foreground")} style={{ opacity: 0.7 }} />
            </>
          )}
        </View>
      }
    >
      {props.children}
    </Menu>
  );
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
  return <View class={cn("relative flex w-full min-w-0 flex-col p-2", props.class)}>{props.children}</View>;
}

export function SidebarGroupLabel(props: BoxProps) {
  const collapsed = () => SidebarCtx().collapsedOf();
  const child = props.children;
  return (
    <View
      class={cn("flex h-8 shrink-0 flex-row items-center rounded-lg px-2", props.class)}
      style={{
        marginTop: collapsed() ? -32 : 0,
        opacity: collapsed() ? 0 : 1,
        transitionProperty: "margin-top, opacity",
        transitionDuration: MOTION.panel.ms,
        transitionTimingFunction: MOTION.smoothOut,
      }}
    >
      <Text class="text-xs font-medium text-sidebar-foreground" style={{ numberOfLines: 1 }}>
        {typeof child === "string" || typeof child === "number" ? String(child) : child}
      </Text>
    </View>
  );
}

export function SidebarGroupAction(props: { class?: string; icon?: string; onPress?: () => void }) {
  const collapsed = () => SidebarCtx().collapsedOf();
  return (
    <View
      role="button"
      accessibilityLabel="组操作"
      onPress={props.onPress}
      class={cn("absolute right-3 top-3.5 aspect-square w-5 cursor-pointer items-center justify-center rounded-lg text-sidebar-foreground hover:bg-sidebar-accent", props.class)}
      classList={{ hidden: collapsed() }}
    >
      {props.icon ? <Icon name={props.icon} size={16} color={token("sidebar-foreground")} /> : null}
    </View>
  );
}

export function SidebarGroupContent(props: BoxProps) {
  return <View class={cn(props.class)}>{props.children}</View>;
}

export function SidebarMenu(props: BoxProps) {
  return <View class={cn("flex w-full min-w-0 flex-col gap-1", props.class)}>{props.children}</View>;
}

export function SidebarMenuItem(props: BoxProps) {
  const collapsed = () => SidebarCtx().collapsedOf();
  return (
    <View class={cn("group relative flex flex-col", props.class)} classList={{ "items-center": collapsed() }}>
      {props.children}
    </View>
  );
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
        collapsed() && (props.size === "lg" ? "size-8 justify-center self-center p-0" : "size-8 justify-center self-center p-2"),
        props.class,
      )}
    >
      {props.icon ? <Icon name={props.icon} size={16} color={token(props.isActive ? "sidebar-accent-foreground" : "sidebar-foreground")} /> : null}
      {label && !collapsed() ? (
        <Text
          class="min-w-0 flex-1 text-sm text-sidebar-foreground"
          classList={{ "text-sidebar-accent-foreground": Boolean(props.isActive), "font-medium": Boolean(props.isActive) }}
          style={{ numberOfLines: 1 }}
        >
          {label}
        </Text>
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

export function SidebarMenuSkeleton(props: { class?: string; showIcon?: boolean }) {
  const collapsed = () => SidebarCtx().collapsedOf();
  const width = `${Math.floor(Math.random() * 40) + 50}%`;
  return (
    <View class={cn("flex h-8 flex-row items-center gap-2 rounded-lg px-2", props.class)} classList={{ "justify-center": collapsed() }}>
      {props.showIcon ? <Skeleton class="size-4 shrink-0 rounded-lg" /> : null}
      {collapsed() ? null : <Skeleton class="h-4 flex-1" style={{ maxWidth: width }} />}
    </View>
  );
}

export function SidebarMenuSub(props: BoxProps) {
  const collapsed = () => SidebarCtx().collapsedOf();
  return (
    <View
      class={cn("mx-3.5 flex min-w-0 translate-x-px flex-col gap-1 border-l border-sidebar-border px-2.5 py-0.5", props.class)}
      classList={{ hidden: collapsed() }}
    >
      {props.children}
    </View>
  );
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
        "flex h-7 cursor-pointer items-center gap-2 overflow-hidden rounded-lg px-2 text-sidebar-foreground outline-none hover:bg-sidebar-accent hover:text-sidebar-accent-foreground",
        props.isActive && "bg-sidebar-accent font-medium text-sidebar-accent-foreground",
        props.class,
      )}
    >
      {label ? (
        <Text
          class="min-w-0 flex-1 text-sm text-sidebar-foreground"
          classList={{ "text-xs": props.size === "sm", "text-sidebar-accent-foreground": Boolean(props.isActive) }}
          style={{ numberOfLines: 1 }}
        >
          {label}
        </Text>
      ) : (
        props.children
      )}
    </View>
  );
}
