// [INPUT]: 依赖 nsgo 的 Each/Scroll/signal/Text/token/View，依赖 pally/studio.FilePicker，依赖 ../components/ui 的 Badge/Button/Dialog/Icon/Input/Select/Textarea 与 ./studio/data、./studio/types
// [OUTPUT]: 导出 LibraryPage 全局资源库页
// [POS]: 全局资源库总览。聚合全部书籍参考文献与未归书的散装资料，支持分类筛选、本地导入、手动录入与一键归入/引用到目标书籍。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { Scroll, signal, Text, token, View } from "nsgo";
import { FilePicker } from "pally/studio";
import { Badge } from "../components/ui/badge";
import { Button } from "../components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "../components/ui/dialog";
import { Icon } from "../components/ui/icon";
import { Input } from "../components/ui/input";
import { Select, type SelectOption } from "../components/ui/select";
import { Textarea } from "../components/ui/textarea";
import { SOURCE_KIND_META } from "./studio/data";
import type { Notebook, NotebookSource, SourceKind } from "./studio/types";

type FilterKind = "all" | "unassigned" | "pdf" | "web" | "media" | "note";

const FILTERS: { id: FilterKind; name: string }[] = [
  { id: "all", name: "全部" },
  { id: "unassigned", name: "未归书" },
  { id: "pdf", name: "PDF 文献" },
  { id: "web", name: "网页链接" },
  { id: "media", name: "音视频" },
  { id: "note", name: "摘录" },
];

const KIND_OPTIONS: SelectOption[] = [
  { value: "pdf", title: "PDF 文献" },
  { value: "web", title: "网页链接" },
  { value: "audio", title: "音频资料" },
  { value: "video", title: "视频资料" },
  { value: "note", title: "研究摘录" },
];

export function LibraryPage(props: {
  sources: NotebookSource[];
  notebooks: Notebook[];
  activeNotebookId: string;
  onAddFiles: (notebookId: string | null, files: { name?: string; path?: string; mime?: string; size: number }[]) => void;
  onAddText: (notebookId: string | null, input: { title: string; kind: SourceKind; excerpt: string }) => void;
  onAssignToNotebook: (source: NotebookSource, targetNotebookId: string) => void;
  onOpenNotebook: (notebookId: string) => void;
}) {
  const filter = signal<FilterKind>("all");
  const addOpen = signal(false);
  const targetNb = signal<string>("none");
  const newKind = signal<SourceKind>("web");
  const newTitle = signal("");
  const newExcerpt = signal("");

  const notebookName = (id: string | null) =>
    id ? (props.notebooks.find((n) => n.id === id)?.title ?? "未知书籍") : "未归书";
  const notebookOptions = (): SelectOption[] => [
    { value: "none", title: "暂不归书（全局收集箱）" },
    ...props.notebooks.map((n) => ({ value: n.id, title: n.title })),
  ];

  const visible = () => {
    const f = filter();
    if (f === "all") return props.sources;
    if (f === "unassigned") return props.sources.filter((s) => s.notebookId === null);
    if (f === "media") return props.sources.filter((s) => s.kind === "audio" || s.kind === "video");
    return props.sources.filter((s) => s.kind === f);
  };

  const submitAdd = () => {
    const title = newTitle().trim();
    if (!title) return;
    const nb = targetNb() === "none" ? null : targetNb();
    props.onAddText(nb, {
      title,
      kind: newKind(),
      excerpt: newExcerpt().trim() || "手动添加的研究资料。",
    });
    newTitle.set("");
    newExcerpt.set("");
    addOpen.set(false);
  };

  return (
    <Dialog
      open={addOpen()}
      onOpenChange={(open) => { if (!open) addOpen.set(false); }}
      class="flex min-h-0 flex-1 flex-col"
    >
      <View class="flex min-h-0 flex-1 flex-col bg-background">
        <View class="flex shrink-0 flex-col gap-3 border-b border-border px-6 py-4">
          <View class="flex flex-row items-center gap-2.5">
            <Text class="text-lg font-semibold text-foreground">资源库</Text>
            <Badge variant="secondary">{props.sources.length}</Badge>
            <View class="ml-auto flex flex-row items-center gap-2">
              <FilePicker
                accessibilityLabel="+ 导入散装文献"
                accept="application/pdf,text/plain,text/markdown,audio/*,video/*,image/*"
                multiple
                onPick={(e) => props.onAddFiles(null, e.files)}
              />
              <Button size="sm" onPress={() => { targetNb.set("none"); addOpen.set(true); }}>
                <Icon name="plus" size={14} color={token("primary-foreground")} />
                录入资料
              </Button>
            </View>
          </View>
          <View class="flex flex-row flex-wrap gap-1.5">
            {FILTERS.map((c) => (
              <Button size="sm" variant={filter() === c.id ? "default" : "outline"} onPress={() => filter.set(c.id)}>
                {c.name}
              </Button>
            ))}
          </View>
        </View>

        <Scroll class="min-h-0 flex-1" contentClass="flex flex-row flex-wrap items-start gap-4 p-6">
          <Each of={visible()} key={(s) => s.id}>
            {(src) => (
              <View class="flex w-[272px] flex-col gap-2.5 rounded-xl border border-border bg-popover p-4 shadow-xs">
                <View class="flex flex-row items-center gap-2">
                  <View class="flex size-7 shrink-0 items-center justify-center rounded-lg bg-muted">
                    <Icon name={SOURCE_KIND_META[src().kind].icon} size={15} color={token("foreground")} />
                  </View>
                  <Badge variant="outline" size="sm">{SOURCE_KIND_META[src().kind].label}</Badge>
                  <Text class="ml-auto text-[11px] text-muted-foreground">{src().addedAt}</Text>
                </View>

                <Text class="text-sm font-semibold text-foreground" style={{ numberOfLines: 1 }}>
                  {src().title}
                </Text>
                <Text class="text-xs leading-relaxed text-muted-foreground" style={{ numberOfLines: 2 }}>
                  {src().excerpt}
                </Text>

                <View class="flex flex-row items-center gap-1.5 border-t border-border/60 pt-2.5">
                  <Badge
                    variant={src().notebookId ? "secondary" : "warning"}
                    size="sm"
                    onPress={src().notebookId ? () => props.onOpenNotebook(src().notebookId!) : undefined}
                  >
                    {notebookName(src().notebookId)}
                  </Badge>
                  <View class="ml-auto flex flex-row items-center gap-1">
                    {src().notebookId !== props.activeNotebookId ? (
                      <Button
                        size="xs"
                        variant="ghost"
                        onPress={() => props.onAssignToNotebook(src(), props.activeNotebookId)}
                      >
                        {src().notebookId === null ? "归入当前书" : "引用"}
                      </Button>
                    ) : null}
                    {src().notebookId ? (
                      <Button
                        size="xs"
                        variant="outline"
                        onPress={() => props.onOpenNotebook(src().notebookId!)}
                      >
                        打开
                      </Button>
                    ) : null}
                  </View>
                </View>
              </View>
            )}
          </Each>
        </Scroll>
      </View>

      <DialogPopup>
        <DialogHeader>
          <DialogTitle>录入参考文献</DialogTitle>
        </DialogHeader>
        <DialogPanel class="flex flex-col gap-3">
          <Select
            items={notebookOptions()}
            value={targetNb()}
            accessibilityLabel="归属书籍"
            onChange={(v) => targetNb.set(v ?? "none")}
          />
          <Select
            items={KIND_OPTIONS}
            value={newKind()}
            accessibilityLabel="资料类型"
            onChange={(v) => newKind.set((v as SourceKind) ?? "web")}
          />
          <Input placeholder="标题或链接" value={newTitle()} onChange={(t) => newTitle.set(t)} />
          <Textarea placeholder="摘要或摘录" value={newExcerpt()} onChange={(t) => newExcerpt.set(t)} />
        </DialogPanel>
        <DialogFooter>
          <DialogClose size="sm" variant="outline">取消</DialogClose>
          <Button size="sm" onPress={submitAdd}>保存</Button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}
