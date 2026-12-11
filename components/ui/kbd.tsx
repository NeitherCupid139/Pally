// [INPUT]: 依赖 nsgo 的 View/Text，依赖 ./utils
// [OUTPUT]: 导出 Kbd 与 KbdGroup 组件
// [POS]: components/ui 的键盘键帽。快捷键提示的最小单元。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { Text, View, type JSX } from "nsgo";
import { cn } from "./utils";

export function Kbd(props: { class?: string; children?: JSX.Element }) {
  const child = props.children;
  return (
    <View
      class={cn(
        "pointer-events-none inline-flex h-5 min-w-5 select-none items-center justify-center gap-1 rounded-[4px] bg-muted px-1",
        props.class,
      )}
    >
      {typeof child === "string" || typeof child === "number" ? (
        <Text class="font-medium text-muted-foreground text-xs">{String(child)}</Text>
      ) : (
        child
      )}
    </View>
  );
}

export function KbdGroup(props: { class?: string; children?: JSX.Element }) {
  return <View class={cn("inline-flex items-center gap-1", props.class)}>{props.children}</View>;
}
