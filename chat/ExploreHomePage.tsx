// [INPUT]: 依赖 nsgo 的 Each/Scroll/signal/Text/token/View，依赖 pally/studio.FilePicker，依赖 ../components/ui 的 Badge/Button/Icon/Input/toast 与 ./studio/types
// [OUTPUT]: 导出 ExploreHomePage 探索主页
// [POS]: 应用首屏起点。居中探索输入框输入研究主题（可附带初始本地文件），回车即在左侧书架创建新书并自动翻开；下方陈列当前空间书架卡片概览与全部书籍直达入口。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { Scroll, signal, Text, token, View } from "nsgo";
import { FilePicker } from "pally/studio";
import { Badge } from "../components/ui/badge";
import { Button } from "../components/ui/button";
import { Icon } from "../components/ui/icon";
import { Input } from "../components/ui/input";
import { toastManager } from "../components/ui/toast";
import type { Notebook } from "./studio/types";

interface PickedFile {
  name?: string;
  path?: string;
  mime?: string;
  size: number;
}

const STARTER_TOPICS = [
  "RAG 检索增强与长上下文权衡",
  "第一性原理与系统设计方法论",
  "行为经济学中的决策偏误",
  "从零搭建本地语音播客管线",
];

export function ExploreHomePage(props: {
  notebooks: Notebook[];
  spaceName?: string;
  statsOf: (notebookId: string) => { chapters: number; sessions: number; artifacts: number };
  onCreateFromTopic: (topic: string, files: PickedFile[]) => void;
  onOpenBook: (notebookId: string) => void;
  onOpenAllBooks?: () => void;
  onOpenSearch: () => void;
}) {
  const query = signal("");
  const attached = signal<PickedFile[]>([]);

  const submit = (raw?: string) => {
    const topic = (raw ?? query()).trim();
    if (!topic) {
      toastManager.info("请输入探索主题", "输入你想研究的书名或问题，回车立即建书");
      return;
    }
    props.onCreateFromTopic(topic, attached());
    query.set("");
    attached.set([]);
  };

  return (
    <View class="flex min-h-0 flex-1 flex-col bg-background">
      <View class="flex h-14 shrink-0 flex-row items-center justify-between border-b border-border px-6">
        <View class="flex flex-row items-center gap-2">
          <Icon name="compass" size={16} color={token("foreground")} />
          <Text class="text-sm font-semibold text-foreground">探索</Text>
          {props.spaceName ? (
            <Badge variant="outline" size="sm">{props.spaceName}</Badge>
          ) : null}
        </View>
        <Button size="xs" variant="ghost" accessibilityLabel="全局搜索" onPress={props.onOpenSearch}>
          <Icon name="search" size={14} color={token("muted-foreground")} />
          搜索全书架
        </Button>
      </View>

      <Scroll class="min-h-0 flex-1" contentClass="mx-auto flex w-full max-w-4xl flex-col gap-10 px-8 py-12">
        <View class="mx-auto flex w-full max-w-2xl flex-col items-center gap-5">
          <Text class="text-2xl font-semibold text-foreground">今天想探索什么主题？</Text>

          <View class="flex w-full flex-col gap-3 rounded-2xl border border-border bg-popover p-4 shadow-xs">
            <Input
              placeholder="输入想研究的问题、论文或书名，回车自动在书架建书…"
              value={query()}
              onChange={(t) => query.set(t)}
              onSubmit={() => submit()}
            />
            {attached().length > 0 ? (
              <View class="flex flex-row flex-wrap gap-1.5">
                {attached().map((f, idx) => (
                  <View class="flex flex-row items-center gap-1 rounded-full border border-border bg-muted/48 px-2.5 py-0.5">
                    <Icon name="file-text" size={11} color={token("muted-foreground")} />
                    <Text class="max-w-[160px] text-[11px] text-foreground" style={{ numberOfLines: 1 }}>
                      {f.name ?? "未命名文件"}
                    </Text>
                    <View
                      role="button"
                      accessibilityLabel="移除附件"
                      onPress={() => attached.set(attached().filter((_, i) => i !== idx))}
                      class="cursor-pointer pl-0.5"
                    >
                      <Icon name="x" size={11} color={token("muted-foreground")} />
                    </View>
                  </View>
                ))}
              </View>
            ) : null}
            <View class="flex flex-row items-center justify-between gap-2">
              <FilePicker
                accessibilityLabel="+ 附带初始文献"
                accept="application/pdf,text/plain,text/markdown,audio/*,video/*,image/*"
                multiple
                onPick={(e) => attached.set([...attached(), ...e.files])}
              />
              <Button size="sm" onPress={() => submit()}>
                <Icon name="sparkles" size={14} color={token("primary-foreground")} />
                建书并探索
              </Button>
            </View>
          </View>

          <View class="flex flex-row flex-wrap items-center justify-center gap-2">
            {STARTER_TOPICS.map((topic) => (
              <View
                role="button"
                accessibilityLabel={`探索 ${topic}`}
                onPress={() => submit(topic)}
                class="cursor-pointer rounded-full border border-border bg-popover px-3 py-1 transition-colors hover:bg-accent"
              >
                <Text class="text-xs text-muted-foreground">{topic}</Text>
              </View>
            ))}
          </View>
        </View>

        <View class="flex flex-col gap-3">
          <View class="flex flex-row items-center gap-2">
            <Text class="text-sm font-semibold text-foreground">书架</Text>
            <Badge variant="secondary" size="sm">{props.notebooks.length}</Badge>
            {props.onOpenAllBooks ? (
              <Button size="xs" variant="ghost" class="ml-auto" onPress={props.onOpenAllBooks}>
                全部书籍
                <Icon name="chevron-right" size={13} color={token("muted-foreground")} />
              </Button>
            ) : null}
          </View>
          {props.notebooks.length === 0 ? (
            <View class="flex flex-col items-center gap-2 rounded-2xl border border-dashed border-border px-6 py-10">
              <Icon name="book-open" size={20} color={token("muted-foreground")} />
              <Text class="text-xs text-muted-foreground">当前空间还没有书籍，在上方输入主题即可一键建书</Text>
            </View>
          ) : (
            <View class="flex flex-row flex-wrap items-stretch gap-4">
              <Each of={props.notebooks} key={(nb) => nb.id}>
                {(nb) => {
                  const stats = () => props.statsOf(nb().id);
                  return (
                    <View
                      role="button"
                      accessibilityLabel={`翻开 ${nb().title}`}
                      onPress={() => props.onOpenBook(nb().id)}
                      class="flex w-[268px] cursor-pointer flex-col gap-3 rounded-2xl border border-border bg-popover p-4 shadow-xs transition-colors hover:border-primary/40 hover:bg-accent/30"
                    >
                      <View class="flex flex-row items-center gap-2.5">
                        <View class="flex size-8 shrink-0 items-center justify-center rounded-xl bg-muted">
                          <Icon name={nb().icon} size={16} color={token("foreground")} />
                        </View>
                        <Text class="min-w-0 flex-1 text-sm font-semibold text-foreground" style={{ numberOfLines: 1 }}>
                          {nb().title}
                        </Text>
                      </View>
                      <Text class="text-xs leading-relaxed text-muted-foreground" style={{ numberOfLines: 2 }}>
                        {nb().summary}
                      </Text>
                      <View class="mt-auto flex flex-row items-center gap-2 border-t border-border/60 pt-2.5">
                        <Text class="text-[11px] tabular-nums text-muted-foreground">{stats().chapters} 章节</Text>
                        <Text class="text-[11px] text-muted-foreground">·</Text>
                        <Text class="text-[11px] tabular-nums text-muted-foreground">{stats().sessions} 会话</Text>
                        <Text class="text-[11px] text-muted-foreground">·</Text>
                        <Text class="text-[11px] tabular-nums text-muted-foreground">{stats().artifacts} 生成物</Text>
                        <Text class="ml-auto text-[10px] text-muted-foreground">{nb().updatedAt}</Text>
                      </View>
                    </View>
                  );
                }}
              </Each>
            </View>
          )}
        </View>
      </Scroll>
    </View>
  );
}
