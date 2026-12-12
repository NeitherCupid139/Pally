// [INPUT]: 依赖 nsgo 的 Text/View 与 ./idea-types 的 IdeaArtboard
// [OUTPUT]: 导出 IdeaCanvas 画板预览组件
// [POS]: 灵感工作台的中央画板。固定宽度预览面由当前画板的三色驱动：底色、主形与强调块同步刷新，标题/摘要/标签直读画板状态；改稿中显示当前角色，不持有编辑状态。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { Text, View } from "nsgo";
import type { IdeaArtboard } from "./idea-types";

export function IdeaCanvas(props: { artboard: IdeaArtboard; roleName: string; busy: boolean }) {
  const art = () => props.artboard;
  return (
    <View class="flex min-h-0 flex-1 items-center justify-center p-8">
      <View class="w-full max-w-[720px] overflow-hidden rounded-2xl border border-border bg-popover shadow-sm">
        <View class="flex flex-row items-center justify-between gap-3 border-b border-border px-5 py-3">
          <View class="flex min-w-0 flex-col gap-0.5">
            <Text class="text-base font-semibold text-foreground" style={{ numberOfLines: 1 }}>{art().title}</Text>
            <Text class="text-xs text-muted-foreground" style={{ numberOfLines: 1 }}>{art().summary}</Text>
          </View>
          <Text class="shrink-0 text-[11px] text-muted-foreground">
            {props.busy ? `${props.roleName} 改稿中…` : `由 ${art().author} 创作`}
          </Text>
        </View>
        <View class="flex flex-col gap-4 p-5" style={{ backgroundColor: art().colors[0] }}>
          <View class="flex h-40 flex-row items-end gap-3 rounded-xl p-4" style={{ backgroundColor: art().colors[1] }}>
            <View class="flex min-w-0 flex-1 flex-col gap-2">
              <View class="h-3 w-2/3 rounded-full bg-background/70" />
              <View class="h-2 w-1/2 rounded-full bg-background/50" />
              <View class="mt-2 h-7 w-24 rounded-md" style={{ backgroundColor: art().colors[2] }} />
            </View>
            <View class="size-20 shrink-0 rounded-xl" style={{ backgroundColor: art().colors[2] }} />
          </View>
          <View class="flex flex-row gap-3">
            <View class="h-16 flex-1 rounded-lg border border-background/40 bg-background/60" />
            <View class="h-16 flex-1 rounded-lg" style={{ backgroundColor: art().colors[2] }} />
            <View class="h-16 flex-1 rounded-lg border border-background/40" style={{ backgroundColor: art().colors[1] }} />
          </View>
          <View class="flex flex-row items-center gap-2">
            {art().tags.map((tag) => (
              <View class="rounded-full bg-background/70 px-2 py-1">
                <Text class="text-[11px] text-foreground">{tag}</Text>
              </View>
            ))}
            <Text class="ml-auto text-[11px] text-foreground/60">♥ {art().likes}</Text>
          </View>
        </View>
      </View>
    </View>
  );
}
