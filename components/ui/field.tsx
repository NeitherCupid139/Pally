// [INPUT]: 依赖 nsgo 的 View/Text 与 context，依赖 ./utils
// [OUTPUT]: 导出 Field/FieldLabel/FieldItem/FieldDescription/FieldError
// [POS]: components/ui 的表单骨架。Field 纵排标签-控件-说明-错误，禁用时仅标签降至 64% 透明；Fieldset 分组带 Legend；Form 为提交容器。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { context, Text, View, type JSX } from "nsgo";
import { cn } from "./utils";

interface BoxProps {
  class?: string;
  children?: JSX.Element;
}

const FieldCtx = context<{ disabledOf: () => boolean }>({ disabledOf: () => false });

export function Field(props: BoxProps & { disabled?: boolean }) {
  return (
    <FieldCtx.Provider value={{ disabledOf: () => Boolean(props.disabled) }}>
      <View class={cn("flex flex-col items-start gap-2", props.class)}>{props.children}</View>
    </FieldCtx.Provider>
  );
}

export function FieldLabel(props: BoxProps) {
  const child = props.children;
  const disabled = FieldCtx().disabledOf();
  return (
    <Text class={cn("font-medium leading-4 text-foreground text-sm", disabled && "opacity-64", props.class)}>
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

