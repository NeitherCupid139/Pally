// [INPUT]: 依赖 nsgo 的 Each/Scroll/Text/token/View，依赖 ../../components/ui 的 Badge/Button/Icon 与 ./data、./types
// [OUTPUT]: 导出 SourceReaderView 沉浸式文献阅读器
// [POS]: 中栏 Content 阅读态。全宽呈现选中参考文献的 30 秒导览与完整分节正文，支持引用溯源高亮，以及每段一键「问这段」「摘为灵感」「标为待研」，构成通读→探究→浓缩起点。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { Scroll, Text, token, View } from "nsgo";
import { Badge } from "../../components/ui/badge";
import { Button } from "../../components/ui/button";
import { Icon } from "../../components/ui/icon";
import { cn } from "../../components/ui/utils";
import { SOURCE_KIND_META } from "./data";
import type { NotebookSource, SourceSection } from "./types";

export function SourceReaderView(props: {
  source: NotebookSource | null;
  highlighted: boolean;
  onAskPassage: (source: NotebookSource, section: SourceSection) => void;
  onSaveIdea: (input: { title: string; content: string; sourceTitle?: string }) => void;
  onSaveTodo: (input: { title: string; detail: string; tag?: string }) => void;
  onGoExplore: () => void;
}) {
  if (!props.source) {
    return (
      <View class="flex min-h-0 flex-1 flex-col items-center justify-center gap-3 p-8">
        <Icon name="book-open" size={28} color={token("muted-foreground")} />
        <Text class="text-sm font-medium text-foreground">左栏导入或点选文献即可开始通读</Text>
        <Button size="sm" variant="outline" onPress={props.onGoExplore}>进入探究对话</Button>
      </View>
    );
  }

  const src = () => props.source!;
  const sections = (): SourceSection[] => {
    if (src().sections.length > 0) return src().sections;
    return [{ id: `${src().id}-body`, heading: "正文摘录", body: src().excerpt }];
  };
  const overview = (): string[] => (src().overview.length > 0 ? src().overview : [src().excerpt]);

  return (
    <Scroll class="min-h-0 flex-1" contentClass="mx-auto flex w-full max-w-2xl flex-col gap-6 px-8 py-6">
      <View class="flex flex-col gap-2 border-b border-border pb-4">
        <View class="flex flex-row items-center gap-2">
          <Badge variant="outline" size="sm">{SOURCE_KIND_META[src().kind].label}</Badge>
          <Text class="text-xs text-muted-foreground">{src().meta}</Text>
          {props.highlighted ? <Badge variant="info" size="sm">引用定位</Badge> : null}
          <Button size="xs" variant="outline" class="ml-auto" onPress={props.onGoExplore}>
            <Icon name="message-circle" size={12} color={token("foreground")} />
            去探究
          </Button>
        </View>
        <Text class="text-xl font-semibold leading-snug text-foreground">{src().title}</Text>
      </View>

      <View class="flex flex-col gap-2 rounded-2xl border border-border bg-muted/24 p-4">
        <View class="flex flex-row items-center gap-1.5">
          <Icon name="sparkles" size={14} color={token("foreground")} />
          <Text class="text-xs font-semibold text-foreground">速览导读</Text>
        </View>
        {overview().map((point) => (
          <Text class="text-xs leading-relaxed text-foreground/85">• {point}</Text>
        ))}
      </View>

      <View class="flex flex-col gap-5 pb-6">
        <Each of={sections()} key={(sec) => sec.id}>
          {(sec) => (
            <View
              class={cn(
                "flex flex-col gap-3 rounded-2xl border p-5 transition-colors",
                props.highlighted ? "border-primary/40 bg-primary/[0.03]" : "border-border bg-popover",
              )}
            >
              <Text class="text-sm font-semibold text-foreground">{sec().heading}</Text>
              <Text class="text-sm leading-relaxed text-foreground/90">{sec().body}</Text>
              <View class="flex flex-row items-center gap-1.5 border-t border-border/60 pt-2.5">
                <Button size="xs" variant="outline" onPress={() => props.onAskPassage(src(), sec())}>
                  <Icon name="message-circle" size={12} color={token("foreground")} />
                  问这段
                </Button>
                <Button
                  size="xs"
                  variant="ghost"
                  onPress={() => props.onSaveIdea({
                    title: sec().heading,
                    content: sec().body,
                    sourceTitle: src().title,
                  })}
                >
                  <Icon name="lightbulb" size={12} color={token("muted-foreground")} />
                  摘为灵感
                </Button>
                <Button
                  size="xs"
                  variant="ghost"
                  onPress={() => props.onSaveTodo({
                    title: `深研：${sec().heading}`,
                    detail: sec().body.slice(0, 80),
                    tag: "精读",
                  })}
                >
                  <Icon name="list-checks" size={12} color={token("muted-foreground")} />
                  标为待研
                </Button>
              </View>
            </View>
          )}
        </Each>
      </View>
    </Scroll>
  );
}
