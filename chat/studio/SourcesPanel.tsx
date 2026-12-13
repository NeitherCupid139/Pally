// [INPUT]: 依赖 nsgo 的 Each/Scroll/Text/token/View/signal，依赖 pally/studio.FilePicker，依赖 ../../components/ui 的 Badge/Button/Checkbox/Dialog/Icon/Input/Select/Textarea 与 ./data、./types
// [OUTPUT]: 导出 SourcesPanel 书籍左栏绑定资产面板（文献 / 灵感 / 待办）
// [POS]: 书籍三栏左翼。强绑定当前书籍的文献、灵感与待办；默认文献页管理勾选态与导入，点选文献标题直达中栏沉浸阅读器，并可在书内直接查阅与增补本书专属灵感和待办。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { Scroll, signal, Text, token, View } from "nsgo";
import { FilePicker } from "pally/studio";
import { Badge } from "../../components/ui/badge";
import { Button } from "../../components/ui/button";
import { Checkbox, type CheckboxChecked } from "../../components/ui/checkbox";
import {
  Dialog,
  DialogClose,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "../../components/ui/dialog";
import { Icon } from "../../components/ui/icon";
import { Input } from "../../components/ui/input";
import { Select, type SelectOption } from "../../components/ui/select";
import { Textarea } from "../../components/ui/textarea";
import { cn } from "../../components/ui/utils";
import { SOURCE_KIND_META } from "./data";
import type { KnowledgeIdea, NotebookSource, ResearchTodo, SourceKind, TodoStatus } from "./types";

type LeftTab = "refs" | "ideas" | "todos";

const KIND_OPTIONS: SelectOption[] = [
  { value: "pdf", title: "PDF 文献" },
  { value: "web", title: "网页链接" },
  { value: "note", title: "研究摘录" },
  { value: "audio", title: "音频资料" },
  { value: "video", title: "视频资料" },
];

export function SourcesPanel(props: {
  sources: NotebookSource[];
  ideas: KnowledgeIdea[];
  todos: ResearchTodo[];
  activeReadId: string | null;
  highlightedId: string | null;
  onReadSource: (id: string) => void;
  onToggle: (id: string) => void;
  onToggleAll: (checked: boolean) => void;
  onAddFiles: (files: { name?: string; path?: string; mime?: string; size: number }[]) => void;
  onAddText: (input: { title: string; kind: SourceKind; excerpt: string }) => void;
  onRemove: (id: string) => void;
  onAddIdea: (input: { title: string; content: string }) => void;
  onPromoteIdea: (idea: KnowledgeIdea) => void;
  onAddTodo: (input: { title: string; detail: string; tag?: string }) => void;
  onMoveTodo: (id: string, status: TodoStatus) => void;
  onCollapse: () => void;
}) {
  const tab = signal<LeftTab>("refs");
  const addOpen = signal(false);
  const newTitle = signal("");
  const newKind = signal<SourceKind>("web");
  const newExcerpt = signal("");

  const quickIdea = signal("");
  const quickTodo = signal("");

  const checkedCount = () => props.sources.filter((s) => s.checked).length;
  const allState = (): CheckboxChecked => {
    const total = props.sources.length;
    const checked = checkedCount();
    if (total === 0 || checked === 0) return false;
    if (checked === total) return true;
    return "indeterminate";
  };

  const submitText = () => {
    const title = newTitle().trim();
    if (!title) return;
    props.onAddText({
      title,
      kind: newKind(),
      excerpt: newExcerpt().trim() || "手动录入的参考文献。",
    });
    newTitle.set("");
    newExcerpt.set("");
    newKind.set("web");
    addOpen.set(false);
  };

  const submitQuickIdea = () => {
    const text = quickIdea().trim();
    if (!text) return;
    props.onAddIdea({ title: text.slice(0, 20), content: text });
    quickIdea.set("");
  };

  const submitQuickTodo = () => {
    const text = quickTodo().trim();
    if (!text) return;
    props.onAddTodo({ title: text, detail: "本书研究待办", tag: "精读" });
    quickTodo.set("");
  };

  return (
    <Dialog open={addOpen()} onOpenChange={(open) => { if (!open) addOpen.set(false); }}>
      <View class="flex w-64 shrink-0 flex-col border-r border-border bg-muted/16">
        <View class="flex shrink-0 flex-row items-center gap-1 border-b border-border px-2.5 py-2">
          <Button size="xs" variant={tab() === "refs" ? "default" : "ghost"} onPress={() => tab.set("refs")}>
            文献 {props.sources.length}
          </Button>
          <Button size="xs" variant={tab() === "ideas" ? "default" : "ghost"} onPress={() => tab.set("ideas")}>
            灵感 {props.ideas.length}
          </Button>
          <Button size="xs" variant={tab() === "todos" ? "default" : "ghost"} onPress={() => tab.set("todos")}>
            待办 {props.todos.filter((t) => t.status !== "done").length}
          </Button>
          <Button size="icon-xs" variant="ghost" class="ml-auto" accessibilityLabel="收起左栏" onPress={props.onCollapse}>
            <Icon name="panel-left" size={14} color={token("muted-foreground")} />
          </Button>
        </View>

        {tab() === "refs" ? (
          <View class="flex min-h-0 flex-1 flex-col">
            <View class="flex shrink-0 flex-row items-center gap-1.5 border-b border-border px-3 py-2.5">
              <FilePicker
                accessibilityLabel="+ 导入文献"
                accept="application/pdf,text/plain,text/markdown,audio/*,video/*,image/*"
                multiple
                onPick={(e) => props.onAddFiles(e.files)}
              />
              <Button size="sm" variant="outline" class="min-w-0 flex-1" onPress={() => addOpen.set(true)}>
                <Icon name="plus" size={13} color={token("foreground")} />
                摘录
              </Button>
            </View>

            <View class="flex shrink-0 flex-row items-center gap-2 border-b border-border/60 px-3 py-2">
              <Checkbox
                checked={allState()}
                accessibilityLabel="全选参考文献"
                onChange={(next) => props.onToggleAll(next)}
              />
              <Text class="min-w-0 flex-1 text-xs text-muted-foreground">References</Text>
              <Text class="text-[11px] tabular-nums text-muted-foreground">
                {checkedCount()}/{props.sources.length}
              </Text>
            </View>

            <Scroll class="min-h-0 flex-1" contentClass="flex flex-col gap-1.5 p-2.5">
              {props.sources.length === 0 ? (
                <View class="flex flex-col items-center gap-2 rounded-xl border border-dashed border-border px-3 py-6">
                  <Icon name="book-open" size={20} color={token("muted-foreground")} />
                  <Text class="text-xs text-muted-foreground">导入 PDF、网页或摘录开始阅读</Text>
                </View>
              ) : (
                <Each of={props.sources} key={(s) => s.id}>
                  {(src) => {
                    const isReading = () => props.activeReadId === src().id;
                    const isHighlighted = () => props.highlightedId === src().id;
                    return (
                      <View
                        class={cn(
                          "flex flex-col gap-1.5 rounded-xl border p-2.5 transition-colors",
                          isHighlighted() || isReading()
                            ? "border-primary bg-primary/5"
                            : src().checked
                              ? "border-border bg-popover"
                              : "border-transparent bg-muted/30 opacity-75",
                        )}
                      >
                        <View class="flex flex-row items-center gap-2">
                          <Checkbox
                            checked={src().checked}
                            accessibilityLabel={`勾选文献 ${src().title}`}
                            onChange={() => props.onToggle(src().id)}
                          />
                          <Icon
                            name={SOURCE_KIND_META[src().kind].icon}
                            size={14}
                            color={token("muted-foreground")}
                          />
                          <View
                            role="button"
                            accessibilityLabel={`阅读文献 ${src().title}`}
                            onPress={() => props.onReadSource(src().id)}
                            class="min-w-0 flex-1 cursor-pointer flex-col"
                          >
                            <Text class="text-xs font-medium text-foreground" style={{ numberOfLines: 1 }}>
                              {src().title}
                            </Text>
                            <Text class="text-[10px] text-muted-foreground" style={{ numberOfLines: 1 }}>
                              {src().meta}
                            </Text>
                          </View>
                        </View>
                        {isReading() ? (
                          <View class="flex flex-row items-center justify-between border-t border-border/60 pt-1.5">
                            <Badge variant="secondary" size="sm">阅读中</Badge>
                            <Button
                              size="xs"
                              variant="ghost"
                              accessibilityLabel={`移除文献 ${src().title}`}
                              onPress={() => props.onRemove(src().id)}
                            >
                              <Icon name="trash" size={11} color={token("muted-foreground")} />
                              移除
                            </Button>
                          </View>
                        ) : null}
                      </View>
                    );
                  }}
                </Each>
              )}
            </Scroll>
          </View>
        ) : null}

        {tab() === "ideas" ? (
          <View class="flex min-h-0 flex-1 flex-col">
            <View class="flex shrink-0 flex-row items-center gap-1.5 border-b border-border px-2.5 py-2">
              <Input
                size="sm"
                placeholder="记一条本书灵感…"
                value={quickIdea()}
                onChange={(t) => quickIdea.set(t)}
                onSubmit={submitQuickIdea}
              />
              <Button size="icon-xs" variant="outline" accessibilityLabel="添加本书灵感" onPress={submitQuickIdea}>
                <Icon name="plus" size={13} color={token("foreground")} />
              </Button>
            </View>
            <Scroll class="min-h-0 flex-1" contentClass="flex flex-col gap-2 p-2.5">
              {props.ideas.length === 0 ? (
                <Text class="px-2 py-4 text-center text-xs text-muted-foreground">阅读或探究时点「摘灵感」会留在这里</Text>
              ) : (
                <Each of={props.ideas} key={(i) => i.id}>
                  {(idea) => (
                    <View class="flex flex-col gap-1.5 rounded-xl border border-border bg-popover p-2.5">
                      <Text class="text-xs font-medium text-foreground" style={{ numberOfLines: 2 }}>{idea().title}</Text>
                      <Text class="text-[11px] leading-relaxed text-muted-foreground" style={{ numberOfLines: 3 }}>{idea().content}</Text>
                      <View class="flex flex-row items-center justify-between pt-1">
                        <Text class="text-[10px] text-muted-foreground">{idea().updatedAt}</Text>
                        <Button size="xs" variant="ghost" onPress={() => props.onPromoteIdea(idea())}>
                          加入文献
                        </Button>
                      </View>
                    </View>
                  )}
                </Each>
              )}
            </Scroll>
          </View>
        ) : null}

        {tab() === "todos" ? (
          <View class="flex min-h-0 flex-1 flex-col">
            <View class="flex shrink-0 flex-row items-center gap-1.5 border-b border-border px-2.5 py-2">
              <Input
                size="sm"
                placeholder="记一项本书待办…"
                value={quickTodo()}
                onChange={(t) => quickTodo.set(t)}
                onSubmit={submitQuickTodo}
              />
              <Button size="icon-xs" variant="outline" accessibilityLabel="添加本书待办" onPress={submitQuickTodo}>
                <Icon name="plus" size={13} color={token("foreground")} />
              </Button>
            </View>
            <Scroll class="min-h-0 flex-1" contentClass="flex flex-col gap-2 p-2.5">
              {props.todos.length === 0 ? (
                <Text class="px-2 py-4 text-center text-xs text-muted-foreground">本书暂无待研事项</Text>
              ) : (
                <Each of={props.todos} key={(t) => t.id}>
                  {(todo) => (
                    <View class="flex flex-row items-start gap-2 rounded-xl border border-border bg-popover p-2.5">
                      <Checkbox
                        checked={todo().status === "done"}
                        accessibilityLabel={`切换完成 ${todo().title}`}
                        onChange={(done) => props.onMoveTodo(todo().id, done ? "done" : "doing")}
                      />
                      <View class="min-w-0 flex-1 flex-col gap-0.5">
                        <Text
                          class={cn("text-xs font-medium", todo().status === "done" ? "text-muted-foreground line-through" : "text-foreground")}
                          style={{ numberOfLines: 2 }}
                        >
                          {todo().title}
                        </Text>
                        <Text class="text-[10px] text-muted-foreground" style={{ numberOfLines: 1 }}>{todo().detail}</Text>
                      </View>
                    </View>
                  )}
                </Each>
              )}
            </Scroll>
          </View>
        ) : null}
      </View>

      <DialogPopup>
        <DialogHeader>
          <DialogTitle>添加参考文献</DialogTitle>
        </DialogHeader>
        <DialogPanel class="flex flex-col gap-3">
          <Select
            items={KIND_OPTIONS}
            value={newKind()}
            accessibilityLabel="文献类型"
            onChange={(v) => newKind.set((v as SourceKind) ?? "web")}
          />
          <Input placeholder="文献标题或网页链接" value={newTitle()} onChange={(t) => newTitle.set(t)} />
          <Textarea placeholder="正文或摘录内容" value={newExcerpt()} onChange={(t) => newExcerpt.set(t)} />
        </DialogPanel>
        <DialogFooter>
          <DialogClose size="sm" variant="outline">取消</DialogClose>
          <Button size="sm" onPress={submitText}>加入文献</Button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}
