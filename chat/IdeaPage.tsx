// [INPUT]: 依赖 nsgo 的 Each/Scroll/signal/Text/token/View，依赖 ../components/ui 的 Badge/Button/Dialog/Icon/Input/Select/Textarea/toast 与 ./studio/data、./studio/types
// [OUTPUT]: 导出 IdeaPage 全局灵感卡片页
// [POS]: 全局知识灵感总览。聚合全部书籍沉淀与未归书的随手灵感，支持关键词检索、按书/未归书筛选、新建编辑与一键转为书籍章节。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { Scroll, signal, Text, token, View } from "nsgo";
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
import { toastManager } from "../components/ui/toast";
import { nowTime } from "./studio/data";
import type { KnowledgeIdea, Notebook } from "./studio/types";

export function IdeaPage(props: {
  ideas: KnowledgeIdea[];
  notebooks: Notebook[];
  activeNotebookId: string;
  onAdd: (idea: KnowledgeIdea) => void;
  onSave: (idea: KnowledgeIdea) => void;
  onDelete: (id: string) => void;
  onPromoteToSource: (idea: KnowledgeIdea) => void;
  onOpenNotebook: (notebookId: string) => void;
}) {
  const filterNb = signal<string>("all");
  const query = signal("");
  const dialogOpen = signal(false);
  const editingId = signal<string | null>(null);
  const title = signal("");
  const content = signal("");
  const tags = signal("");
  const notebookId = signal<string>("none");

  const notebookName = (id: string | null) =>
    id ? (props.notebooks.find((n) => n.id === id)?.title ?? "未知书籍") : "未归书";
  const notebookOptions = (): SelectOption[] => [
    { value: "none", title: "不绑定书籍（随手灵感）" },
    ...props.notebooks.map((n) => ({ value: n.id, title: n.title })),
  ];
  const visible = () => {
    const f = filterNb();
    const q = query().trim().toLowerCase();
    return props.ideas.filter((i) => {
      if (f === "none" && i.notebookId !== null) return false;
      if (f !== "all" && f !== "none" && i.notebookId !== f) return false;
      if (q && !`${i.title} ${i.content} ${i.tags.join(" ")}`.toLowerCase().includes(q)) return false;
      return true;
    });
  };

  const openNew = () => {
    editingId.set(null);
    title.set("");
    content.set("");
    tags.set("洞察");
    notebookId.set(filterNb() === "all" || filterNb() === "none" ? "none" : filterNb());
    dialogOpen.set(true);
  };

  const openEdit = (idea: KnowledgeIdea) => {
    editingId.set(idea.id);
    title.set(idea.title);
    content.set(idea.content);
    tags.set(idea.tags.join(" "));
    notebookId.set(idea.notebookId ?? "none");
    dialogOpen.set(true);
  };

  const submit = () => {
    const cleanTitle = title().trim();
    if (!cleanTitle) {
      toastManager.error("标题不能为空", "请填写灵感标题");
      return;
    }
    const parsedTags = tags()
      .split(/[\s,，]+/)
      .map((t) => t.trim())
      .filter((t) => t !== "")
      .slice(0, 3);
    const nb = notebookId() === "none" ? null : notebookId();
    const id = editingId();
    if (id) {
      const existing = props.ideas.find((i) => i.id === id);
      props.onSave({
        id,
        notebookId: nb,
        title: cleanTitle,
        content: content().trim(),
        sourceTitle: existing?.sourceTitle,
        tags: parsedTags.length > 0 ? parsedTags : ["洞察"],
        updatedAt: nowTime(),
      });
    } else {
      props.onAdd({
        id: `idea-${Date.now()}`,
        notebookId: nb,
        title: cleanTitle,
        content: content().trim() || "记录新的思考片段。",
        tags: parsedTags.length > 0 ? parsedTags : ["洞察"],
        updatedAt: nowTime(),
      });
    }
    dialogOpen.set(false);
  };

  const removeCurrent = () => {
    const id = editingId();
    if (!id) return;
    props.onDelete(id);
    dialogOpen.set(false);
  };

  return (
    <Dialog
      open={dialogOpen()}
      onOpenChange={(open) => { if (!open) dialogOpen.set(false); }}
      class="flex min-h-0 flex-1 flex-col"
    >
      <View class="flex min-h-0 flex-1 flex-col bg-background">
        <View class="flex shrink-0 flex-col gap-3 border-b border-border px-6 py-4">
          <View class="flex flex-row items-center gap-2.5">
            <Text class="text-lg font-semibold text-foreground">灵感</Text>
            <Badge variant="secondary">{visible().length}</Badge>
            <View class="ml-auto flex flex-row items-center gap-2">
              <View class="w-48">
                <Input
                  size="sm"
                  placeholder="搜索灵感或标签…"
                  value={query()}
                  onChange={(t) => query.set(t)}
                />
              </View>
              <Button size="sm" onPress={openNew}>
                <Icon name="plus" size={14} color={token("primary-foreground")} />
                新建卡片
              </Button>
            </View>
          </View>
          <View class="flex flex-row flex-wrap gap-1.5">
            <Button size="sm" variant={filterNb() === "all" ? "default" : "outline"} onPress={() => filterNb.set("all")}>
              全部
            </Button>
            <Button size="sm" variant={filterNb() === "none" ? "default" : "outline"} onPress={() => filterNb.set("none")}>
              未归书
            </Button>
            {props.notebooks.map((nb) => (
              <Button size="sm" variant={filterNb() === nb.id ? "default" : "outline"} onPress={() => filterNb.set(nb.id)}>
                {nb.title}
              </Button>
            ))}
          </View>
        </View>

        <Scroll class="min-h-0 flex-1" contentClass="flex flex-row flex-wrap items-start gap-4 p-6">
          {visible().length === 0 ? (
            <View class="mx-auto flex w-full max-w-md flex-col items-center gap-2.5 rounded-2xl border border-dashed border-border px-6 py-12">
              <Icon name="lightbulb" size={22} color={token("muted-foreground")} />
              <Text class="text-sm font-medium text-foreground">没有匹配的灵感卡片</Text>
              <Text class="text-xs text-muted-foreground">试试切换书籍筛选、清空关键词，或新建一条灵感</Text>
              {filterNb() !== "all" || query().trim() ? (
                <Button size="xs" variant="outline" onPress={() => { filterNb.set("all"); query.set(""); }}>
                  重置筛选
                </Button>
              ) : (
                <Button size="xs" onPress={openNew}>新建卡片</Button>
              )}
            </View>
          ) : (
            <Each of={visible()} key={(i) => i.id}>
              {(idea) => (
                <View class="flex w-[300px] flex-col gap-2.5 rounded-xl border border-border bg-popover p-4 shadow-xs">
                  <View class="flex flex-row items-start gap-2">
                    <Text class="min-w-0 flex-1 text-sm font-semibold text-foreground" style={{ numberOfLines: 2 }}>
                      {idea().title}
                    </Text>
                    <Button
                      size="icon-xs"
                      variant="ghost"
                      accessibilityLabel={`编辑卡片 ${idea().title}`}
                      onPress={() => openEdit(idea())}
                    >
                      <Icon name="pencil" size={13} color={token("muted-foreground")} />
                    </Button>
                  </View>

                  <Text class="text-xs leading-relaxed text-foreground/82" style={{ numberOfLines: 4 }}>
                    {idea().content}
                  </Text>

                  {idea().sourceTitle ? (
                    <View class="flex flex-row items-center gap-1.5 rounded-lg bg-muted/48 px-2 py-1">
                      <Icon name="file-text" size={12} color={token("muted-foreground")} />
                      <Text class="min-w-0 flex-1 text-[10px] text-muted-foreground" style={{ numberOfLines: 1 }}>
                        {idea().sourceTitle}
                      </Text>
                    </View>
                  ) : null}

                  <View class="flex flex-row flex-wrap items-center gap-1.5 pt-0.5">
                    <Badge
                      variant={idea().notebookId ? "secondary" : "warning"}
                      size="sm"
                      onPress={idea().notebookId ? () => props.onOpenNotebook(idea().notebookId!) : undefined}
                    >
                      {notebookName(idea().notebookId)}
                    </Badge>
                    {idea().tags.map((tag) => (
                      <Badge variant="outline" size="sm">{tag}</Badge>
                    ))}
                  </View>

                  <View class="flex flex-row items-center gap-1.5 border-t border-border/60 pt-2.5">
                    <Text class="text-[10px] text-muted-foreground">{idea().updatedAt}</Text>
                    <Button
                      size="xs"
                      variant="outline"
                      class="ml-auto"
                      onPress={() => props.onPromoteToSource(idea())}
                    >
                      <Icon name="plus" size={12} color={token("foreground")} />
                      转为章节
                    </Button>
                  </View>
                </View>
              )}
            </Each>
          )}
        </Scroll>
      </View>

      <DialogPopup>
        <DialogHeader>
          <DialogTitle>{editingId() ? "编辑灵感卡片" : "新建灵感卡片"}</DialogTitle>
        </DialogHeader>
        <DialogPanel class="flex flex-col gap-3">
          <Select
            items={notebookOptions()}
            value={notebookId()}
            accessibilityLabel="归属书籍"
            onChange={(v) => notebookId.set(v ?? "none")}
          />
          <Input placeholder="核心观点标题" value={title()} onChange={(t) => title.set(t)} />
          <Textarea placeholder="记录摘录、思考或反驳" value={content()} onChange={(t) => content.set(t)} />
          <Input placeholder="标签（空格分隔）" value={tags()} onChange={(t) => tags.set(t)} />
        </DialogPanel>
        <DialogFooter>
          {editingId() ? <Button size="sm" variant="destructive" onPress={removeCurrent}>删除</Button> : null}
          <DialogClose size="sm" variant="outline">取消</DialogClose>
          <Button size="sm" onPress={submit}>保存</Button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}
