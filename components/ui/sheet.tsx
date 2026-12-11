// [INPUT]: 依赖 nsgo/base 的 Sheet，依赖 nsgo 的 View/Text 与 context/signal/token，依赖 ./button、./icon 与 ./utils
// [OUTPUT]: 导出 Sheet/SheetTrigger/SheetClose/SheetPopup/SheetHeader/SheetFooter/SheetTitle/SheetDescription/SheetPanel 与 SheetSide 类型
// [POS]: components/ui 的侧滑面板。Popup 按 side 贴边成面，inset 变体四周留白圆角。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { context, Scroll, signal, Text, token, View, type JSX } from "nsgo";
import { Sheet as BaseSheet } from "nsgo/base";
import { Button, type ButtonProps } from "./button";
import { Icon } from "./icon";
import { cn } from "./utils";

export type SheetSide = "right" | "left" | "top" | "bottom";

interface SheetState {
  openOf: () => boolean;
  close: () => void;
  toggle: () => void;
}

const SheetCtx = context<SheetState>({ openOf: () => false, close: () => {}, toggle: () => {} });

export function Sheet(props: {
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
    <SheetCtx.Provider value={{ openOf, close: () => setOpen(false), toggle: () => setOpen(!openOf()) }}>
      {props.children}
    </SheetCtx.Provider>
  );
}

export function SheetTrigger(props: ButtonProps) {
  return (
    <Button
      {...props}
      onPress={() => {
        props.onPress?.();
        SheetCtx().toggle();
      }}
    />
  );
}

export function SheetClose(props: ButtonProps) {
  return (
    <Button
      {...props}
      onPress={() => {
        props.onPress?.();
        SheetCtx().close();
      }}
    />
  );
}

const SIDE_CLASS: Record<SheetSide, string> = {
  bottom: "border-t border-border",
  top: "border-b border-border",
  left: "max-w-md border-e border-border",
  right: "max-w-md border-s border-border",
};

export function SheetPopup(props: {
  side?: SheetSide;
  inset?: boolean;
  showCloseButton?: boolean;
  class?: string;
  testID?: string;
  children?: JSX.Element;
}) {
  const ctx = SheetCtx();
  const side = props.side ?? "right";
  return (
    <BaseSheet
      open={ctx.openOf()}
      side={side}
      onOpenChange={(e) => {
        if (!e.open) ctx.close();
      }}
      testID={props.testID}
      backdropClass="bg-black/32 backdrop-blur-sm"
      popupClass={cn(
        "relative flex max-h-full min-h-0 flex-col bg-popover text-popover-foreground shadow-lg outline-none",
        SIDE_CLASS[side],
        props.inset && "m-4 rounded-2xl border border-border",
        props.class,
      )}
      accessibilityLabel="抽屉面板"
    >
      {props.children}
      {props.showCloseButton ?? true ? (
        <View class="absolute right-2 top-2">
          <Button size="icon-sm" variant="ghost" accessibilityLabel="关闭" onPress={() => ctx.close()}>
            <Icon name="x" size={16} color={token("foreground")} />
          </Button>
        </View>
      ) : null}
    </BaseSheet>
  );
}

interface BoxProps {
  class?: string;
  children?: JSX.Element;
}

export function SheetHeader(props: BoxProps) {
  return <View class={cn("flex flex-col gap-2 p-6 pb-3", props.class)}>{props.children}</View>;
}

export function SheetFooter(props: BoxProps & { variant?: "default" | "bare" }) {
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

export function SheetTitle(props: BoxProps) {
  const child = props.children;
  return (
    <Text class={cn("text-xl font-bold leading-none text-popover-foreground", props.class)}>
      {typeof child === "string" || typeof child === "number" ? String(child) : child}
    </Text>
  );
}

export function SheetDescription(props: BoxProps) {
  const child = props.children;
  return (
    <Text class={cn("text-sm text-muted-foreground", props.class)}>
      {typeof child === "string" || typeof child === "number" ? String(child) : child}
    </Text>
  );
}

export function SheetPanel(props: BoxProps) {
  return (
    <Scroll class="min-h-0 flex-1">
      <View class={cn("p-6 pt-1", props.class)}>{props.children}</View>
    </Scroll>
  );
}
