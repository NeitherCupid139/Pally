// [INPUT]: 依赖 nsgo 的 View/Text，依赖 ./utils
// [OUTPUT]: 导出 Card/CardHeader/CardTitle/CardDescription/CardAction/CardPanel/CardFooter 与 CardFrame 全家
// [POS]: components/ui 的内容容器。16px 圆角、描边与极轻阴影；Panel 在有 Header/Footer 时收紧纵向内边距。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { Text, View, type JSX } from "nsgo";
import { cn } from "./utils";

interface BoxProps {
  class?: string;
  children?: JSX.Element;
}

export function Card(props: BoxProps) {
  return (
    <View
      class={cn(
        "relative flex flex-col rounded-2xl border border-border bg-card text-card-foreground shadow-xs",
        props.class,
      )}
    >
      {props.children}
    </View>
  );
}

export function CardFrame(props: BoxProps) {
  return (
    <View
      class={cn(
        "relative flex flex-col gap-px rounded-2xl border border-border bg-muted/72 p-1 text-card-foreground shadow-xs",
        props.class,
      )}
    >
      {props.children}
    </View>
  );
}

export function CardHeader(props: BoxProps) {
  return <View class={cn("flex-row items-start justify-between gap-4 px-6 py-4", props.class)}>{props.children}</View>;
}

export function CardFrameHeader(props: BoxProps) {
  return <View class={cn("flex-row items-start justify-between gap-4 px-6 py-4", props.class)}>{props.children}</View>;
}

export function CardTitle(props: BoxProps) {
  const child = props.children;
  return (
    <Text class={cn("font-semibold text-card-foreground text-lg leading-none", props.class)}>
      {typeof child === "string" || typeof child === "number" ? String(child) : child}
    </Text>
  );
}

export function CardFrameTitle(props: BoxProps) {
  const child = props.children;
  return (
    <Text class={cn("self-center font-semibold text-sm", props.class)}>
      {typeof child === "string" || typeof child === "number" ? String(child) : child}
    </Text>
  );
}

export function CardDescription(props: BoxProps) {
  const child = props.children;
  return (
    <Text class={cn("text-sm text-muted-foreground", props.class)}>
      {typeof child === "string" || typeof child === "number" ? String(child) : child}
    </Text>
  );
}

export function CardFrameDescription(props: BoxProps) {
  const child = props.children;
  return (
    <Text class={cn("text-sm text-muted-foreground", props.class)}>
      {typeof child === "string" || typeof child === "number" ? String(child) : child}
    </Text>
  );
}

export function CardAction(props: BoxProps) {
  return <View class={cn("inline-flex shrink-0 items-start justify-end", props.class)}>{props.children}</View>;
}

export function CardFrameAction(props: BoxProps) {
  return <View class={cn("inline-flex shrink-0 items-center justify-end", props.class)}>{props.children}</View>;
}

export function CardPanel(props: BoxProps) {
  return <View class={cn("flex-1 px-6 py-6", props.class)}>{props.children}</View>;
}

export const CardContent = CardPanel;

export function CardFooter(props: BoxProps) {
  return <View class={cn("flex flex-row items-center px-6 py-6", props.class)}>{props.children}</View>;
}

export function CardFrameFooter(props: BoxProps) {
  return <View class={cn("px-6 py-4", props.class)}>{props.children}</View>;
}
