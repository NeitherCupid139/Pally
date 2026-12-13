// [INPUT]: 依赖 nsgo 的 Each/Scroll/signal/Text/token/View，依赖 ../components/ui 的 Button/Icon/Input 与 ./studio/types
// [OUTPUT]: 导出 BookshelfPage 独立全部书籍管理页（支持网格 / 列表双模式切换与编辑）
// [POS]: 右侧主舞台独立书架页。当书籍数量增多时，由左侧侧栏「书架」右侧切换入口直达，支持关键词检索、网格视图与列表视图自由切换、新建或编辑书籍以及点击直达具体书籍或章节。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { Scroll, signal, Text, token, View } from "nsgo";
import { Button } from "../components/ui/button";
import { Icon } from "../components/ui/icon";
import { Input } from "../components/ui/input";
import { cn } from "../components/ui/utils";
import type { BookChapter, Notebook } from "./studio/types";

export function BookshelfPage(props: {
  notebooks: Notebook[];
  chaptersOf: (nbId: string) => BookChapter[];
  sessionCountOf: (nbId: string) => number;
  artifactCountOf: (nbId: string) => number;
  onOpenBook: (nbId: string) => void;
  onOpenChapter: (nbId: string, chapterId: string) => void;
  onEditBook?: (nb: Notebook) => void;
  onNewNotebook: () => void;
}) {
  const layout = signal<"grid" | "list">("grid");
  const query = signal("");

  const filtered = (): Notebook[] => {
    const q = query().trim().toLowerCase();
    if (!q) return props.notebooks;
    return props.notebooks.filter((nb) => {
      if (nb.title.toLowerCase().includes(q) || nb.summary.toLowerCase().includes(q)) return true;
      return props.chaptersOf(nb.id).some((c) => c.title.toLowerCase().includes(q));
    });
  };

  return (
    <View class="flex min-h-0 flex-1 flex-col bg-background">
      <View class="flex h-14 shrink-0 flex-row items-center gap-3 border-b border-border px-6">
        <View class="flex flex-row items-center gap-2">
          <Icon name="book-open" size={16} color={token("foreground")} />
          <Text class="text-sm font-semibold text-foreground">全部书籍</Text>
          <Text class="text-xs tabular-nums text-muted-foreground">{props.notebooks.length}</Text>
        </View>

        <View class="ml-auto flex flex-row items-center gap-2">
          <View class="w-56">
            <Input
              size="sm"
              placeholder="筛选书名或章节…"
              value={query()}
              onChange={(t) => query.set(t)}
            />
          </View>

          <View class="flex flex-row items-center rounded-lg border border-border bg-muted/32 p-0.5">
            <Button
              size="icon-xs"
              variant={layout() === "grid" ? "outline" : "ghost"}
              accessibilityLabel="网格模式"
              onPress={() => layout.set("grid")}
            >
              <Icon name="layout-grid" size={14} color={token("foreground")} />
            </Button>
            <Button
              size="icon-xs"
              variant={layout() === "list" ? "outline" : "ghost"}
              accessibilityLabel="列表模式"
              onPress={() => layout.set("list")}
            >
              <Icon name="list" size={14} color={token("foreground")} />
            </Button>
          </View>

          <Button size="xs" onPress={props.onNewNotebook}>
            <Icon name="plus" size={13} color={token("primary-foreground")} />
            新建书籍
          </Button>
        </View>
      </View>

      <Scroll class="min-h-0 flex-1" contentClass="flex flex-col gap-4 px-6 py-6">
        {filtered().length === 0 ? (
          <View class="mx-auto flex w-full max-w-md flex-col items-center gap-2.5 rounded-2xl border border-dashed border-border px-6 py-12">
            <Icon name="book-open" size={22} color={token("muted-foreground")} />
            <Text class="text-sm font-medium text-foreground">
              {query().trim() ? "没有匹配的书籍或章节" : "书架还是空的"}
            </Text>
            <Text class="text-xs text-muted-foreground">
              {query().trim() ? "试试换个关键词，或者新建一本书开始记录" : "点击右上角新建你的第一本书"}
            </Text>
            {query().trim() ? (
              <Button size="xs" variant="outline" onPress={() => query.set("")}>
                清空筛选
              </Button>
            ) : (
              <Button size="xs" onPress={props.onNewNotebook}>
                新建书籍
              </Button>
            )}
          </View>
        ) : layout() === "grid" ? (
          <View class="mx-auto flex w-full max-w-5xl flex-row flex-wrap gap-4">
            <Each of={filtered()} key={(nb) => nb.id}>
              {(nb) => {
                const chList = () => props.chaptersOf(nb().id);
                const artCount = () => props.artifactCountOf(nb().id);
                const sesCount = () => props.sessionCountOf(nb().id);
                return (
                  <View
                    role="button"
                    accessibilityLabel={`翻开书籍 ${nb().title}`}
                    onPress={() => props.onOpenBook(nb().id)}
                    class="flex w-72 cursor-pointer flex-col gap-3 rounded-2xl border border-border bg-popover p-4 transition-colors hover:border-primary/50 hover:bg-accent/30"
                  >
                    <View class="flex flex-row items-start justify-between gap-2">
                      <View class="flex size-10 shrink-0 items-center justify-center rounded-xl border border-border bg-muted/40">
                        <Icon name={nb().icon} size={18} color={token("foreground")} />
                      </View>
                      <View class="flex flex-row items-center gap-1">
                        <Text class="text-[11px] tabular-nums text-muted-foreground">{nb().updatedAt}</Text>
                        {props.onEditBook ? (
                          <Button
                            size="icon-xs"
                            variant="ghost"
                            accessibilityLabel={`编辑书籍 ${nb().title}`}
                            onPress={() => props.onEditBook?.(nb())}
                          >
                            <Icon name="pencil" size={12} color={token("muted-foreground")} />
                          </Button>
                        ) : null}
                      </View>
                    </View>

                    <View class="flex flex-col gap-1">
                      <Text class="text-sm font-semibold text-foreground" style={{ numberOfLines: 1 }}>
                        {nb().title}
                      </Text>
                      <Text class="text-xs text-muted-foreground" style={{ numberOfLines: 2 }}>
                        {nb().summary}
                      </Text>
                    </View>

                    {chList().length > 0 ? (
                      <View class="flex flex-col gap-1 border-t border-border/70 pt-2.5">
                        {chList().slice(0, 2).map((ch) => (
                          <View
                            role="button"
                            accessibilityLabel={`直达章节 ${ch.title}`}
                            onPress={() => props.onOpenChapter(nb().id, ch.id)}
                            class="flex cursor-pointer flex-row items-center gap-1.5 rounded-md px-1.5 py-1 hover:bg-accent"
                          >
                            <Icon name="file-text" size={11} color={token("muted-foreground")} />
                            <Text class="min-w-0 flex-1 text-[11px] text-foreground" style={{ numberOfLines: 1 }}>
                              {ch.title}
                            </Text>
                          </View>
                        ))}
                        {chList().length > 2 ? (
                          <Text class="px-1.5 text-[10px] text-muted-foreground">
                            还有 {chList().length - 2} 篇章节…
                          </Text>
                        ) : null}
                      </View>
                    ) : null}

                    <View class="mt-auto flex flex-row items-center gap-3 border-t border-border/70 pt-2.5">
                      <Text class="text-[11px] tabular-nums text-muted-foreground">{chList().length} 章节</Text>
                      <Text class="text-[11px] tabular-nums text-muted-foreground">{sesCount()} 会话</Text>
                      <Text class="text-[11px] tabular-nums text-muted-foreground">{artCount()} 生成物</Text>
                    </View>
                  </View>
                );
              }}
            </Each>
          </View>
        ) : (
          <View class="mx-auto flex w-full max-w-4xl flex-col gap-2">
            <Each of={filtered()} key={(nb) => nb.id}>
              {(nb) => {
                const chList = () => props.chaptersOf(nb().id);
                const artCount = () => props.artifactCountOf(nb().id);
                const sesCount = () => props.sessionCountOf(nb().id);
                return (
                  <View
                    role="button"
                    accessibilityLabel={`翻开书籍 ${nb().title}`}
                    onPress={() => props.onOpenBook(nb().id)}
                    class={cn(
                      "flex cursor-pointer flex-row items-center gap-3.5 rounded-xl border border-border bg-popover px-4 py-3 transition-colors hover:border-primary/50 hover:bg-accent/30",
                    )}
                  >
                    <View class="flex size-9 shrink-0 items-center justify-center rounded-lg border border-border bg-muted/40">
                      <Icon name={nb().icon} size={16} color={token("foreground")} />
                    </View>

                    <View class="min-w-0 flex-1 flex-col gap-0.5">
                      <Text class="text-sm font-semibold text-foreground" style={{ numberOfLines: 1 }}>
                        {nb().title}
                      </Text>
                      <Text class="text-xs text-muted-foreground" style={{ numberOfLines: 1 }}>
                        {nb().summary}
                      </Text>
                    </View>

                    <View class="flex shrink-0 flex-row items-center gap-3">
                      <Text class="text-xs tabular-nums text-muted-foreground">{chList().length} 章节</Text>
                      <Text class="text-xs tabular-nums text-muted-foreground">{sesCount()} 会话</Text>
                      <Text class="text-xs tabular-nums text-muted-foreground">{artCount()} 生成物</Text>
                      <Text class="w-11 text-right text-[11px] tabular-nums text-muted-foreground">{nb().updatedAt}</Text>
                      {props.onEditBook ? (
                        <Button
                          size="icon-xs"
                          variant="ghost"
                          accessibilityLabel={`编辑书籍 ${nb().title}`}
                          onPress={() => props.onEditBook?.(nb())}
                        >
                          <Icon name="pencil" size={12} color={token("muted-foreground")} />
                        </Button>
                      ) : null}
                      <Icon name="chevron-right" size={14} color={token("muted-foreground")} />
                    </View>
                  </View>
                );
              }}
            </Each>
          </View>
        )}
      </Scroll>
    </View>
  );
}
