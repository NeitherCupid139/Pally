// [INPUT]: 依赖 nsgo 的 View/Text，依赖 ./separator 与 ./utils
// [OUTPUT]: 导出 Group/GroupText/GroupSeparator 及 ButtonGroup 别名
// [POS]: components/ui 的同排控件组。子项直接相邻，Text 段落作组内固定文本。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { Text, View, type JSX } from "nsgo";
import { Separator } from "./separator";
import { cn } from "./utils";

export function Group(props: {
  orientation?: "horizontal" | "vertical";
  class?: string;
  children?: JSX.Element;
}) {
  const vertical = (props.orientation ?? "horizontal") === "vertical";
  return (
    <View role="toolbar" class={cn("flex w-fit", vertical && "flex-col", props.class)}>
      {props.children}
    </View>
  );
}

export function GroupText(props: { class?: string; children?: JSX.Element }) {
  const child = props.children;
  return (
    <View
      class={cn(
        "relative inline-flex items-center gap-2 whitespace-nowrap rounded-lg border border-input bg-muted px-[11px] text-sm text-muted-foreground shadow-xs outline-none dark:bg-input/64",
        props.class,
      )}
    >
      {typeof child === "string" || typeof child === "number" ? (
        <Text class="text-muted-foreground text-sm">{String(child)}</Text>
      ) : (
        child
      )}
    </View>
  );
}

export function GroupSeparator(props: { orientation?: "horizontal" | "vertical"; class?: string }) {
  return <Separator orientation={props.orientation ?? "vertical"} class={cn("relative z-10 bg-input", props.class)} />;
}

export const ButtonGroup = Group;
export const ButtonGroupText = GroupText;
export const ButtonGroupSeparator = GroupSeparator;
