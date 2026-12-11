// [INPUT]: 依赖 nsgo/base 的 Sheet（side=bottom），依赖 nsgo 的 View/Text 与 context/signal，依赖 ./button 与 ./utils
// [OUTPUT]: 导出 Drawer/DrawerTrigger/DrawerClose/DrawerPopup/DrawerBar/DrawerHeader/DrawerFooter/DrawerTitle/DrawerDescription/DrawerPanel
// [POS]: components/ui 的底部抽屉。顶部抓手条，面板白面贴底圆角，内容可滚。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { context, Scroll, signal, Text, View, type JSX } from "nsgo";
import { Sheet as BaseSheet } from "nsgo/base";
import { Button, type ButtonProps } from "./button";
import { cn } from "./utils";

interface DrawerState {
  openOf: () => boolean;
  close: () => void;
  toggle: () => void;
}

const DrawerCtx = context<DrawerState>({ openOf: () => false, close: () => {}, toggle: () => {} });

export function Drawer(props: {
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  children?: JSX.Element;
}) {
  const internal = signal(props.defaultOpen ?? false);
  const openOf = () => props.open ?? internal();
  const setOpen = (v: boolean) => {
    internal.set(v);
    props.onOpenChange?.(v);
  };
  return (
    <DrawerCtx.Provider value={{ openOf, close: () => setOpen(false), toggle: () => setOpen(!openOf()) }}>
      {props.children}
    </DrawerCtx.Provider>
  );
}

export function DrawerTrigger(props: ButtonProps) {
  return (
    <Button
      {...props}
      onPress={() => {
        props.onPress?.();
        DrawerCtx().toggle();
      }}
    />
  );
}

export function DrawerClose(props: ButtonProps) {
  return (
    <Button
      {...props}
      onPress={() => {
        props.onPress?.();
        DrawerCtx().close();
      }}
    />
  );
}

export function DrawerBar(props: { class?: string }) {
  return (
    <View class={cn("flex w-full items-center justify-center pt-2", props.class)}>
      <View class="h-1.5 w-12 rounded-full bg-input" />
    </View>
  );
}

export function DrawerPopup(props: { showBar?: boolean; class?: string; testID?: string; children?: JSX.Element }) {
  const ctx = DrawerCtx();
  return (
    <BaseSheet
      open={ctx.openOf()}
      side="bottom"
      onOpenChange={(e) => {
        if (!e.open) ctx.close();
      }}
      testID={props.testID}
      backdropClass="bg-black/32 backdrop-blur-sm"
      popupClass={cn(
        "relative flex max-h-full min-h-0 flex-col rounded-t-2xl border-t border-border bg-popover text-popover-foreground shadow-lg outline-none",
        props.class,
      )}
      accessibilityLabel="抽屉"
    >
      {props.showBar ?? true ? <DrawerBar /> : null}
      {props.children}
    </BaseSheet>
  );
}

interface BoxProps {
  class?: string;
  children?: JSX.Element;
}

export function DrawerHeader(props: BoxProps) {
  return <View class={cn("flex flex-col gap-2 p-6 pb-3 text-center", props.class)}>{props.children}</View>;
}

export function DrawerFooter(props: BoxProps & { variant?: "default" | "bare" }) {
  const variant = props.variant ?? "default";
  return (
    <View
      class={cn(
        "flex flex-row items-center justify-end gap-2 px-6",
        variant === "default" ? "border-t border-border bg-muted/72 py-4" : "pb-6 pt-4",
        props.class,
      )}
    >
      {props.children}
    </View>
  );
}

export function DrawerTitle(props: BoxProps) {
  const child = props.children;
  return (
    <Text class={cn("text-xl font-bold leading-none text-popover-foreground", props.class)}>
      {typeof child === "string" || typeof child === "number" ? String(child) : child}
    </Text>
  );
}

export function DrawerDescription(props: BoxProps) {
  const child = props.children;
  return (
    <Text class={cn("text-sm text-muted-foreground", props.class)}>
      {typeof child === "string" || typeof child === "number" ? String(child) : child}
    </Text>
  );
}

export function DrawerPanel(props: BoxProps) {
  return (
    <Scroll class="min-h-0 flex-1">
      <View class={cn("p-6 pt-1", props.class)}>{props.children}</View>
    </Scroll>
  );
}
