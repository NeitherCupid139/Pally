// [INPUT]: 依赖 nsgo 的 View/Text，依赖 ./utils
// [OUTPUT]: 导出 Frame/FramePanel/FrameHeader/FrameTitle/FrameDescription/FrameFooter
// [POS]: components/ui 的框中框容器。外层 muted 衬底 4px 内衬，Panel 白面承载内容。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { Text, View, type JSX } from "nsgo";
import { cn } from "./utils";

interface BoxProps {
  class?: string;
  children?: JSX.Element;
}

export function Frame(props: BoxProps) {
  return <View class={cn("relative flex flex-col gap-1 rounded-2xl bg-muted/72 p-1", props.class)}>{props.children}</View>;
}

export function FramePanel(props: BoxProps) {
  return (
    <View class={cn("relative rounded-xl border border-border bg-background p-5 shadow-xs", props.class)}>
      {props.children}
    </View>
  );
}

export function FrameHeader(props: BoxProps) {
  return <View class={cn("flex flex-col px-5 py-4", props.class)}>{props.children}</View>;
}

export function FrameTitle(props: BoxProps) {
  const child = props.children;
  return (
    <Text class={cn("font-semibold text-sm", props.class)}>
      {typeof child === "string" || typeof child === "number" ? String(child) : child}
    </Text>
  );
}

export function FrameDescription(props: BoxProps) {
  const child = props.children;
  return (
    <Text class={cn("text-sm text-muted-foreground", props.class)}>
      {typeof child === "string" || typeof child === "number" ? String(child) : child}
    </Text>
  );
}

export function FrameFooter(props: BoxProps) {
  return <View class={cn("px-5 py-4", props.class)}>{props.children}</View>;
}
