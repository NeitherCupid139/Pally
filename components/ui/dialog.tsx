// [INPUT]: 依赖 nsgo/base 的 Dialog，依赖 nsgo 的 View/Text 与 context/signal，依赖 ./button 与 ./icon、./utils
// [OUTPUT]: 导出 Dialog/DialogTrigger/DialogClose/DialogPopup(DialogContent)/DialogHeader/DialogFooter/DialogTitle/DialogDescription/DialogPanel
// [POS]: components/ui 的模态框。根组件管开关状态，Popup 承载白面圆角容器与关闭钮，页脚带 muted 底条。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { context, Scroll, signal, Text, token, View, type JSX } from "nsgo";
import { Dialog as BaseDialog } from "nsgo/base";
import { Button, type ButtonProps } from "./button";
import { Icon } from "./icon";
import { cn } from "./utils";

interface DialogState {
  openOf: () => boolean;
  close: () => void;
  toggle: () => void;
}

const DialogCtx = context<DialogState>({ openOf: () => false, close: () => {}, toggle: () => {} });

export function Dialog(props: {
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
    <DialogCtx.Provider value={{ openOf, close: () => setOpen(false), toggle: () => setOpen(!openOf()) }}>
      {props.children}
    </DialogCtx.Provider>
  );
}

export function DialogTrigger(props: ButtonProps) {
  return (
    <Button
      {...props}
      onPress={() => {
        props.onPress?.();
        DialogCtx().toggle();
      }}
    />
  );
}

export function DialogClose(props: ButtonProps) {
  return (
    <Button
      {...props}
      onPress={() => {
        props.onPress?.();
        DialogCtx().close();
      }}
    />
  );
}

export function DialogPopup(props: {
  showCloseButton?: boolean;
  class?: string;
  testID?: string;
  children?: JSX.Element;
}) {
  const ctx = DialogCtx();
  return (
    <BaseDialog
      open={ctx.openOf()}
      onOpenChange={(e) => {
        if (!e.open) ctx.close();
      }}
      testID={props.testID}
      class={cn(
        "relative flex max-h-full min-h-0 w-full min-w-0 max-w-lg flex-col rounded-2xl border border-border bg-popover text-popover-foreground shadow-lg outline-none",
        props.class,
      )}
      backdropClass="bg-black/32 backdrop-blur-sm"
      accessibilityLabel="对话框"
    >
      {props.children}
      {props.showCloseButton ?? true ? (
        <View class="absolute right-2 top-2">
          <Button
            size="icon-sm"
            variant="ghost"
            accessibilityLabel="关闭"
            onPress={() => ctx.close()}
          >
            <Icon name="x" size={16} color={token("foreground")} />
          </Button>
        </View>
      ) : null}
    </BaseDialog>
  );
}

export const DialogContent = DialogPopup;

interface BoxProps {
  class?: string;
  children?: JSX.Element;
}

export function DialogHeader(props: BoxProps) {
  return <View class={cn("flex flex-col gap-2 p-6 pb-3", props.class)}>{props.children}</View>;
}

export function DialogFooter(props: BoxProps & { variant?: "default" | "bare" }) {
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

export function DialogTitle(props: BoxProps) {
  const child = props.children;
  return (
    <Text class={cn("text-xl font-bold leading-none text-popover-foreground", props.class)}>
      {typeof child === "string" || typeof child === "number" ? String(child) : child}
    </Text>
  );
}

export function DialogDescription(props: BoxProps) {
  const child = props.children;
  return (
    <Text class={cn("text-sm text-muted-foreground", props.class)}>
      {typeof child === "string" || typeof child === "number" ? String(child) : child}
    </Text>
  );
}

export function DialogPanel(props: BoxProps) {
  return (
    <Scroll class="min-h-0 flex-1">
      <View class={cn("p-6 pt-1", props.class)}>{props.children}</View>
    </Scroll>
  );
}
