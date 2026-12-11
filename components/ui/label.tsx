// [INPUT]: 依赖 nsgo 的 Text，依赖 ./utils
// [OUTPUT]: 导出 Label 组件
// [POS]: components/ui 的表单标签。14px 中等字重、16px 行高，与输入框配对使用。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { Text, type JSX } from "nsgo";
import { cn } from "./utils";

export function Label(props: { class?: string; children?: JSX.Element }) {
  const child = props.children;
  return (
    <Text class={cn("font-medium leading-4 text-foreground text-sm", props.class)}>
      {typeof child === "string" || typeof child === "number" ? String(child) : child}
    </Text>
  );
}
