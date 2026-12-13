// [INPUT]: 依赖 nsgo 的 Each/Scroll/Text/token/View/signal，依赖 ../components/ui 的 Badge/Button/Dialog/Icon/Input/Select/toast 与 utils、./studio/types
// [OUTPUT]: 导出 TodoPage 全局待办看板
// [POS]: 全局研究计划看板。待研究/研读中/已沉淀三列，聚合全书架与未归书待办；卡片支持触摸拖动换列、关键词检索、按书或未归书筛选、弹窗新建/编辑与直达所属书籍。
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
import { toastManager } from "../components/ui/toast";
import { cn } from "../components/ui/utils";
import type { Notebook, ResearchTodo, TodoStatus } from "./studio/types";

interface ColumnBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

const COLUMNS: { id: TodoStatus; name: string; dot: string }[] = [
  { id: "planned", name: "待研究", dot: "bg-muted-foreground/48" },
  { id: "doing", name: "研读中", dot: "bg-info" },
  { id: "done", name: "已沉淀", dot: "bg-success" },
];

const STATUS_OPTIONS: SelectOption[] = COLUMNS.map((c) => ({ value: c.id, title: c.name }));
const NEXT: Record<TodoStatus, TodoStatus> = { planned: "doing", doing: "done", done: "planned" };

export function TodoPage(props: {
  todos: ResearchTodo[];
  notebooks: Notebook[];
  activeNotebookId: string;
  onMove: (id: string, status: TodoStatus) => void;
  onSave: (todo: ResearchTodo) => void;
  onDelete: (id: string) => void;
  onAdd: (todo: ResearchTodo) => void;
  onOpenNotebook: (notebookId: string) => void;
}) {
  const filterNb = signal<string>("all");
  const query = signal("");
  const columnBounds = signal<Record<string, ColumnBounds>>({});
  const draggingId = signal<string | null>(null);
  const dropStatus = signal<TodoStatus | null>(null);
  const dialogOpen = signal(false);
  const editingId = signal<string | null>(null);
  const editTitle = signal("");
  const editDetail = signal("");
  const editTag = signal("");
  const editOwner = signal("");
  const editStatus = signal<TodoStatus>("planned");
  const editNotebookId = signal<string>("none");

  const notebookName = (id: string | null) =>
    id ? (props.notebooks.find((n) => n.id === id)?.title ?? "未知书籍") : "未归书";
  const notebookOptions = (): SelectOption[] => [
    { value: "none", title: "不绑定书籍（全局）" },
    ...props.notebooks.map((n) => ({ value: n.id, title: n.title })),
  ];
  const visibleTodos = () => {
    const f = filterNb();
    const q = query().trim().toLowerCase();
    return props.todos.filter((t) => {
      if (f === "none" && t.notebookId !== null) return false;
      if (f !== "all" && f !== "none" && t.notebookId !== f) return false;
      if (q && !`${t.title} ${t.detail} ${t.tag}`.toLowerCase().includes(q)) return false;
      return true;
    });
  };
  const doneCount = () => visibleTodos().filter((t) => t.status === "done").length;

  const columnNameOf = (x: number, y: number): TodoStatus | null => {
    for (const col of COLUMNS) {
      const b = columnBounds()[col.id];
      if (!b) continue;
      if (x >= b.x && x <= b.x + b.width && y >= b.y && y <= b.y + b.height) return col.id;
    }
    return null;
  };
  const clearDrag = () => {
    draggingId.set(null);
    dropStatus.set(null);
  };
  const move = (id: string, status: TodoStatus) => props.onMove(id, status);
  const advance = (todo: ResearchTodo) => move(todo.id, NEXT[todo.status]);

  const openEditor = (todo: ResearchTodo) => {
    editingId.set(todo.id);
    editTitle.set(todo.title);
    editDetail.set(todo.detail);
    editTag.set(todo.tag);
    editOwner.set(todo.owner);
    editStatus.set(todo.status);
    editNotebookId.set(todo.notebookId ?? "none");
    dialogOpen.set(true);
  };
  const openNew = () => {
    const nb = filterNb() === "all" || filterNb() === "none" ? "none" : filterNb();
    editingId.set(null);
    editTitle.set("");
    editDetail.set("");
    editTag.set("研究");
    editOwner.set("Casey");
    editStatus.set("planned");
    editNotebookId.set(nb);
    dialogOpen.set(true);
  };
  const saveEdit = () => {
    const title = editTitle().trim();
    if (!title) {
      toastManager.error("标题不能为空", "请填写任务标题");
      return;
    }
    const payload: ResearchTodo = {
      id: editingId() ?? `t-${Date.now()}`,
      notebookId: editNotebookId() === "none" ? null : editNotebookId(),
      title,
      detail: editDetail().trim() || "补充核验目标",
      tag: editTag().trim() || "研究",
      owner: editOwner().trim() || "Casey",
      status: editStatus(),
    };
    if (editingId()) {
      props.onSave(payload);
    } else {
      props.onAdd(payload);
      toastManager.success("已新建计划", payload.title);
    }
    dialogOpen.set(false);
    editingId.set(null);
  };
  const removeEdit = () => {
    const id = editingId();
    if (!id) return;
    props.onDelete(id);
    dialogOpen.set(false);
    editingId.set(null);
  };

  return (
    <Dialog
      open={dialogOpen()}
      onOpenChange={(open) => { if (!open) { dialogOpen.set(false); editingId.set(null); } }}
      class="flex min-h-0 flex-1 flex-col"
    >
      <View class="flex min-h-0 flex-1 flex-col bg-background">
        <View class="flex shrink-0 flex-col gap-3 border-b border-border px-6 py-4">
          <View class="flex flex-row items-center gap-2.5">
            <Text class="text-lg font-semibold text-foreground">待办</Text>
            <Badge variant="secondary">{visibleTodos().length}</Badge>
            <Badge variant="outline" size="sm">已完成 {doneCount()}/{visibleTodos().length}</Badge>
            <View class="ml-auto flex flex-row items-center gap-2">
              <View class="w-48">
                <Input
                  size="sm"
                  placeholder="搜索待办或标签…"
                  value={query()}
                  onChange={(t) => query.set(t)}
                />
              </View>
              <Button size="sm" onPress={openNew}>
                <Icon name="plus" size={14} color={token("primary-foreground")} />
                新建计划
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

        <Scroll class="min-h-0 flex-1" contentClass="flex flex-row items-start gap-4 p-6">
          {COLUMNS.map((col) => {
            const items = () => visibleTodos().filter((t) => t.status === col.id);
            return (
              <View
                onLayout={(e) => columnBounds.set({
                  ...columnBounds(),
                  [col.id]: {
                    x: e.bounds.origin.x,
                    y: e.bounds.origin.y,
                    width: e.bounds.size.width,
                    height: e.bounds.size.height,
                  },
                })}
                class={cn(
                  "flex min-h-64 w-80 shrink-0 flex-col gap-3 rounded-xl border bg-muted/24 p-3 transition-colors",
                  draggingId() && dropStatus() === col.id ? "border-primary bg-primary/5" : "border-border",
                )}
              >
                <View class="flex flex-row items-center gap-2 px-1">
                  <View class={cn("size-2 rounded-full", col.dot)} />
                  <Text class="text-sm font-medium text-foreground">{col.name}</Text>
                  <Text class="ml-auto text-xs tabular-nums text-muted-foreground">
                    {items().length}
                  </Text>
                </View>
                {items().length === 0 ? (
                  <View class="flex flex-col items-center justify-center rounded-xl border border-dashed border-border/80 px-3 py-8">
                    <Text class="text-xs text-muted-foreground">暂无任务，可拖动卡片至此</Text>
                  </View>
                ) : (
                  <Each of={items()} key={(t) => t.id}>
                    {(todo) => (
                      <View
                        onStartShouldSetResponder={() => true}
                        onTouchStart={() => {
                          draggingId.set(todo().id);
                          dropStatus.set(todo().status);
                        }}
                        onTouchMove={(e) => {
                          if (draggingId() !== todo().id) return;
                          const target = columnNameOf(e.pageX, e.pageY);
                          if (target) dropStatus.set(target);
                        }}
                        onTouchEnd={(e) => {
                          if (draggingId() !== todo().id) return;
                          const target = columnNameOf(e.pageX, e.pageY);
                          if (target) move(todo().id, target);
                          clearDrag();
                        }}
                        onTouchCancel={clearDrag}
                        class={cn(
                          "flex cursor-grab flex-col gap-2 rounded-xl border border-border bg-popover p-3 shadow-xs transition-colors",
                          draggingId() === todo().id && "opacity-60",
                        )}
                      >
                        <Text class="text-sm font-medium text-foreground">{todo().title}</Text>
                        <Text class="text-xs text-muted-foreground">{todo().detail}</Text>
                        <View class="flex flex-row flex-wrap items-center gap-1.5 pt-0.5">
                          <Badge
                            variant={todo().notebookId ? "secondary" : "warning"}
                            size="sm"
                            onPress={todo().notebookId ? () => props.onOpenNotebook(todo().notebookId!) : undefined}
                          >
                            {notebookName(todo().notebookId)}
                          </Badge>
                          <Badge variant="outline" size="sm">{todo().tag}</Badge>
                          <View class="ml-auto flex flex-row items-center gap-1">
                            <Button
                              size="icon-xs"
                              variant="ghost"
                              accessibilityLabel={`编辑 ${todo().title}`}
                              onPress={() => openEditor(todo())}
                            >
                              <Icon name="pencil" size={13} color={token("foreground")} />
                            </Button>
                            <Button
                              size="icon-xs"
                              variant="ghost"
                              accessibilityLabel={`推进 ${todo().title}`}
                              onPress={() => advance(todo())}
                            >
                              <Icon name="arrow-right" size={13} color={token("foreground")} />
                            </Button>
                          </View>
                        </View>
                      </View>
                    )}
                  </Each>
                )}
              </View>
            );
          })}
        </Scroll>
      </View>

      <DialogPopup>
        <DialogHeader>
          <DialogTitle>{editingId() ? "编辑研究计划" : "新建研究计划"}</DialogTitle>
        </DialogHeader>
        <DialogPanel class="flex flex-col gap-3">
          <Select
            items={notebookOptions()}
            value={editNotebookId()}
            accessibilityLabel="归属书籍"
            onChange={(v) => editNotebookId.set(v ?? "none")}
          />
          <Input placeholder="标题" value={editTitle()} onChange={(t) => editTitle.set(t)} />
          <Input placeholder="研究目标" value={editDetail()} onChange={(t) => editDetail.set(t)} />
          <Input placeholder="标签" value={editTag()} onChange={(t) => editTag.set(t)} />
          <Select
            items={STATUS_OPTIONS}
            value={editStatus()}
            accessibilityLabel="任务状态"
            onChange={(v) => editStatus.set((v as TodoStatus) ?? "planned")}
          />
        </DialogPanel>
        <DialogFooter>
          {editingId() ? <Button size="sm" variant="destructive" onPress={removeEdit}>删除</Button> : null}
          <DialogClose size="sm" variant="outline">取消</DialogClose>
          <Button size="sm" onPress={saveEdit}>保存</Button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}
