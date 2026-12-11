// [INPUT]: 依赖 nsgo 的 View，依赖 ./utils
// [OUTPUT]: 导出 Skeleton 组件
// [POS]: components/ui 的加载占位。呼吸透明度动画，尺寸由 class 给定。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { View } from "nsgo";
import { cn } from "./utils";

export function Skeleton(props: { class?: string }) {
  return (
    <View
      class={cn("rounded-sm bg-muted", props.class)}
      style={{ animationName: "pulse", animationDuration: "2s", animationIterationCount: "infinite" }}
    />
  );
}
