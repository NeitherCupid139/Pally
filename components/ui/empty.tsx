// [INPUT]: 依赖 nsgo 的 View/Text，依赖 ./utils
// [OUTPUT]: 导出 Empty/EmptyHeader/EmptyMedia/EmptyTitle/EmptyDescription/EmptyContent
// [POS]: components/ui 的空状态。Media icon 变体带两页展开的衬底方块。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { Text, View, type JSX } from "nsgo";
import { cn } from "./utils";

interface BoxProps {
  class?: string;
  children?: JSX.Element;
}

export function Empty(props: BoxProps) {
  return (
    <View class={cn("flex min-w-0 flex-1 flex-col items-center justify-center gap-6 px-6 py-12 text-center", props.class)}>
      {props.children}
    </View>
  );
}

export function EmptyHeader(props: BoxProps) {
  return <View class={cn("flex max-w-sm flex-col items-center text-center", props.class)}>{props.children}</View>;
}

export function EmptyMedia(props: BoxProps & { variant?: "default" | "icon" }) {
  const variant = props.variant ?? "default";
  const box =
    variant === "icon"
      ? "relative flex size-9 shrink-0 items-center justify-center rounded-md border border-border bg-card text-foreground shadow-xs"
      : "flex shrink-0 items-center justify-center bg-transparent";
  return (
    <View class="relative mb-6">
      {variant === "icon" ? (
        <>
          <View
            class={cn(box, "absolute bottom-px left-0 shadow-none")}
            style={{ transform: [{ rotate: "-10deg" }], transformOrigin: "bottom left" }}
          />
          <View
            class={cn(box, "absolute bottom-px right-0 shadow-none")}
            style={{ transform: [{ rotate: "10deg" }], transformOrigin: "bottom right" }}
          />
        </>
      ) : null}
      <View class={cn(box, props.class)}>{props.children}</View>
    </View>
  );
}

export function EmptyTitle(props: BoxProps) {
  const child = props.children;
  return (
    <Text class={cn("font-bold text-xl text-foreground", props.class)}>
      {typeof child === "string" || typeof child === "number" ? String(child) : child}
    </Text>
  );
}

export function EmptyDescription(props: BoxProps) {
  const child = props.children;
  return (
    <Text class={cn("text-sm text-muted-foreground", props.class)}>
      {typeof child === "string" || typeof child === "number" ? String(child) : child}
    </Text>
  );
}

export function EmptyContent(props: BoxProps) {
  return <View class={cn("flex w-full min-w-0 max-w-sm flex-col items-center gap-4 text-sm", props.class)}>{props.children}</View>;
}
