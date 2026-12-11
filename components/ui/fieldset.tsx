// [INPUT]: 依赖 nsgo 的 View/Text，依赖 ./utils
// [OUTPUT]: 导出 Fieldset 与 FieldsetLegend 组件
// [POS]: components/ui 的字段分组。Legend 为分组标题，子项归 Field 排列。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { Text, View, type JSX } from "nsgo";
import { cn } from "./utils";

export function Fieldset(props: { class?: string; children?: JSX.Element }) {
  return <View class={cn(props.class)}>{props.children}</View>;
}

export function FieldsetLegend(props: { class?: string; children?: JSX.Element }) {
  const child = props.children;
  return (
    <Text class={cn("font-semibold text-foreground", props.class)}>
      {typeof child === "string" || typeof child === "number" ? String(child) : child}
    </Text>
  );
}
