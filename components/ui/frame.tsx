// [INPUT]: 依赖 nsgo 的 View/Text/colorScheme，依赖 ./utils
// [OUTPUT]: 导出 Frame/FramePanel/FrameHeader/FrameTitle/FrameDescription/FrameFooter
// [POS]: components/ui 的框中框容器。外层 muted 衬底 4px 内衬，Panel 白面（xs/5 投影加顶部内高光）承载内容。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { colorScheme, Text, View, type JSX } from "nsgo";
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
    <View
      class={cn("relative rounded-xl border border-border bg-background p-5", props.class)}
      style={{
        boxShadow:
          colorScheme() === "dark"
            ? "0 1px 2px 0 rgba(0,0,0,0.05), 0 -1px 0 0 rgba(255,255,255,0.06) inset"
            : "0 1px 2px 0 rgba(0,0,0,0.05), 0 1px 0 0 rgba(0,0,0,0.04) inset",
      }}
    >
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
