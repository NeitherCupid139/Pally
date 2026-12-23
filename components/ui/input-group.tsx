// [INPUT]: 依赖 nsgo 的 View/Text，依赖 ./input 与 ./textarea、./utils
// [OUTPUT]: 导出 InputGroup/InputGroupAddon/InputGroupText/InputGroupInput/InputGroupTextarea
// [POS]: components/ui 的输入组合框。极简扁平边框在外框、无阴影、无聚焦环切换，前/后附加件贴边，内嵌输入无边框并配合焦点防抖协调。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { Text, View, type JSX } from "nsgo";
import { Input, markInputPointerDown, type InputProps } from "./input";
import { Textarea, type TextareaProps } from "./textarea";
import { cn } from "./utils";

export type InputGroupAddonAlign = "inline-start" | "inline-end" | "block-start" | "block-end";

const ADDON_CLASS: Record<InputGroupAddonAlign, string> = {
  "inline-start": "pl-[11px]",
  "inline-end": "pr-[11px]",
  "block-start": "w-full justify-start px-[11px] pt-[11px]",
  "block-end": "w-full justify-start px-[11px] pb-[11px]",
};

export function InputGroup(props: {
  invalid?: boolean;
  disabled?: boolean;
  class?: string;
  children?: JSX.Element;
}) {
  return (
    <View
      role="group"
      onPressDown={markInputPointerDown}
      class={cn(
        "relative inline-flex w-full min-w-0 items-center rounded-lg border bg-background text-foreground text-sm dark:bg-input/32",
        props.invalid ? "border-destructive/40" : "border-input",
        props.disabled && "opacity-64",
        props.class,
      )}
      style={{ boxShadow: "none" }}
    >
      {props.children}
    </View>
  );
}

export function InputGroupAddon(props: {
  align?: InputGroupAddonAlign;
  class?: string;
  children?: JSX.Element;
}) {
  const align = props.align ?? "inline-start";
  return (
    <View class={cn("flex shrink-0 select-none items-center justify-center gap-2", ADDON_CLASS[align], props.class)}>
      {props.children}
    </View>
  );
}

export function InputGroupText(props: { class?: string; children?: JSX.Element }) {
  const child = props.children;
  return (
    <View class={cn("flex items-center gap-2", props.class)}>
      {typeof child === "string" || typeof child === "number" ? (
        <Text class="text-sm text-muted-foreground">{String(child)}</Text>
      ) : (
        child
      )}
    </View>
  );
}

export function InputGroupInput(props: InputProps) {
  return (
    <View class="min-w-0 flex-1">
      <Input {...props} unstyled class={props.class} />
    </View>
  );
}

export function InputGroupTextarea(props: TextareaProps) {
  const { class: groupClass, ...rest } = props;
  return (
    <View class="min-w-0 flex-1">
      <Textarea {...rest} unstyled class={cn("min-h-[82px] py-[11px]", groupClass)} />
    </View>
  );
}
