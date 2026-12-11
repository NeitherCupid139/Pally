// [INPUT]: 依赖 nsgo 的 View/Text，依赖 ./utils
// [OUTPUT]: 导出 Field/FieldLabel/FieldItem/FieldDescription/FieldError
// [POS]: components/ui 的表单骨架。Field 纵排标签-控件-说明-错误；Fieldset 分组带 Legend；Form 为提交容器。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { Text, View, type JSX } from "nsgo";
import { cn } from "./utils";

interface BoxProps {
  class?: string;
  children?: JSX.Element;
}

export function Field(props: BoxProps & { disabled?: boolean }) {
  return <View class={cn("flex flex-col items-start gap-2", props.disabled && "opacity-64", props.class)}>{props.children}</View>;
}

export function FieldLabel(props: BoxProps) {
  const child = props.children;
  return (
    <Text class={cn("font-medium text-foreground text-sm", props.class)}>
      {typeof child === "string" || typeof child === "number" ? String(child) : child}
    </Text>
  );
}

export function FieldItem(props: BoxProps) {
  return <View class={cn("flex", props.class)}>{props.children}</View>;
}

export function FieldDescription(props: BoxProps) {
  const child = props.children;
  return (
    <Text class={cn("text-xs text-muted-foreground", props.class)}>
      {typeof child === "string" || typeof child === "number" ? String(child) : child}
    </Text>
  );
}

export function FieldError(props: BoxProps & { children?: JSX.Element }) {
  const child = props.children;
  if (child === undefined || child === null) return null;
  return (
    <Text class={cn("text-xs text-destructive-foreground", props.class)}>
      {typeof child === "string" || typeof child === "number" ? String(child) : child}
    </Text>
  );
}

