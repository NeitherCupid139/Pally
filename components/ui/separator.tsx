// [INPUT]: 依赖 nsgo 的 View，依赖 ./utils
// [OUTPUT]: 导出 Separator 组件
// [POS]: components/ui 的分隔线。横向占满宽，纵向拉满高。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { View } from "nsgo";
import { cn } from "./utils";

export function Separator(props: { orientation?: "horizontal" | "vertical"; class?: string }) {
  const vertical = (props.orientation ?? "horizontal") === "vertical";
  return (
    <View
      class={cn(
        "shrink-0 bg-border",
        vertical ? "w-px self-stretch" : "h-px w-full",
        props.class,
      )}
    />
  );
}
