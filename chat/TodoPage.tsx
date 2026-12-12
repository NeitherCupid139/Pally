// [INPUT]: 依赖 nsgo 的 Each/Scroll/Text/View/signal，依赖 ../components/ui 的 Badge/Button/Dialog/Icon/Input/Select/toast 与 utils
// [OUTPUT]: 导出 TodoPage 待办看板
// [POS]: 工作区待办页。规划中/进行中/完成三列看板：卡片可按住拖到任意列，拖动时目标列高亮；卡片按钮可推进或打开编辑框改标题、描述、标签、负责人与状态；新建任务直接进入编辑框，列表随本地信号更新。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { Scroll, signal, Text, token, View } from "nsgo";
import { Badge } from "../components/ui/badge";
import { Button } from "../components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogDescription,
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

type TodoStatus = "planned" | "doing" | "done";

interface Todo {
  id: string;
  title: string;
  detail: string;
  status: TodoStatus;
  tag: string;
  owner: string;
}

interface ColumnBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

const COLUMNS: { id: TodoStatus; name: string; dot: string }[] = [
  { id: "planned", name: "规划中", dot: "bg-muted-foreground/48" },
  { id: "doing", name: "进行中", dot: "bg-info" },
  { id: "done", name: "完成", dot: "bg-success" },
];

const STATUS_OPTIONS: SelectOption[] = COLUMNS.map((c) => ({ value: c.id, title: c.name }));
const NEXT: Record<TodoStatus, TodoStatus> = { planned: "doing", doing: "done", done: "planned" };

const INITIAL_TODOS: Todo[] = [
  { id: "t1", title: "走查清单整理", detail: "汇总设计稿的交互与视觉问题", status: "planned", tag: "设计", owner: "Casey" },
  { id: "t2", title: "动效令牌评审", detail: "确认 quick/fast 两档时长与缓动", status: "planned", tag: "动效", owner: "Mara" },
  { id: "t3", title: "组件库图标升级", detail: "接入 kubai 彩色图标全集", status: "doing", tag: "工程", owner: "Jonas" },
  { id: "t4", title: "侧栏结构对齐", detail: "应用级导航与会话折叠", status: "doing", tag: "设计", owner: "Casey" },
  { id: "t5", title: "主题令牌落库", detail: "明暗两套中性色写入 theme.yaml", status: "done", tag: "基础", owner: "Mara" },
];

export function TodoPage() {
  const todos = signal<Todo[]>(INITIAL_TODOS);
  const columnBounds = signal<Record<string, ColumnBounds>>({});
  const draggingId = signal<string | null>(null);
  const dropStatus = signal<TodoStatus | null>(null);
  const editingId = signal<string | null>(null);
  const editTitle = signal("");
  const editDetail = signal("");
  const editTag = signal("");
  const editOwner = signal("");
  const editStatus = signal<TodoStatus>("planned");

  const statusName = (id: TodoStatus) => COLUMNS.find((c) => c.id === id)?.name ?? id;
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
  const move = (id: string, status: TodoStatus) => {
    const todo = todos().find((t) => t.id === id);
    if (!todo || todo.status === status) return;
    todos.set(todos().map((t) => (t.id === id ? { ...t, status } : t)));
    toastManager.info("状态已更新", `${todo.title} → ${statusName(status)}`);
  };
  const advance = (todo: Todo) => move(todo.id, NEXT[todo.status]);

  const openEditor = (todo: Todo) => {
    editingId.set(todo.id);
    editTitle.set(todo.title);
    editDetail.set(todo.detail);
    editTag.set(todo.tag);
    editOwner.set(todo.owner);
    editStatus.set(todo.status);
  };
  const saveEdit = () => {
    const id = editingId();
    const title = editTitle().trim();
    if (!id || !title) {
      toastManager.error("标题不能为空", "请填写任务标题");
      return;
    }
    todos.set(todos().map((t) => t.id === id ? {
      ...t,
      title,
      detail: editDetail().trim(),
      tag: editTag().trim() || "任务",
      owner: editOwner().trim() || "Casey",
      status: editStatus(),
    } : t));
    editingId.set(null);
    toastManager.success("任务已更新", title);
  };
  const removeEdit = () => {
    const id = editingId();
    if (!id) return;
    todos.set(todos().filter((t) => t.id !== id));
    editingId.set(null);
    toastManager.info("任务已删除", "仅移除本地演示数据");
  };
  const add = () => {
    const todo: Todo = {
      id: `t-${Date.now()}`,
      title: `新任务 ${todos().length + 1}`,
      detail: "补充任务描述",
      status: "planned",
      tag: "任务",
      owner: "Casey",
    };
    todos.set([...todos(), todo]);
    openEditor(todo);
  };

  return (
    <Dialog open={editingId() !== null} onOpenChange={(open) => { if (!open) editingId.set(null); }}>
      <View class="flex min-h-0 flex-1 flex-col bg-background">
        <View class="flex shrink-0 flex-row items-center gap-3 border-b border-border px-6 py-4">
          <View class="flex min-w-0 flex-1 flex-col gap-0.5">
            <Text class="text-lg font-semibold text-foreground">待办</Text>
            <Text class="text-xs text-muted-foreground">拖动卡片换列，点铅笔编辑任务。</Text>
          </View>
          <Button size="sm" onPress={add}>新建任务</Button>
        </View>
        <Scroll class="min-h-0 flex-1" contentClass="flex flex-row items-start gap-4 p-6">
          {COLUMNS.map((col) => (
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
                "flex min-h-64 w-72 shrink-0 flex-col gap-3 rounded-xl border bg-muted/24 p-3 transition-colors",
                draggingId() && dropStatus() === col.id ? "border-primary bg-primary/5" : "border-border",
              )}
            >
              <View class="flex flex-row items-center gap-2 px-1">
                <View class={cn("size-2 rounded-full", col.dot)} />
                <Text class="text-sm font-medium text-foreground">{col.name}</Text>
                <Text class="ml-auto text-xs tabular-nums text-muted-foreground">
                  {todos().filter((t) => t.status === col.id).length}
                </Text>
              </View>
              <Each of={todos().filter((t) => t.status === col.id)} key={(t) => t.id}>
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
                      "flex cursor-grab flex-col gap-2 rounded-lg border border-border bg-popover p-3 shadow-xs transition-colors",
                      draggingId() === todo().id && "opacity-60",
                    )}
                  >
                    <Text class="text-sm font-medium text-foreground">{todo().title}</Text>
                    <Text class="text-xs text-muted-foreground">{todo().detail}</Text>
                    <View class="flex flex-row items-center gap-2">
                      <Badge variant="outline" size="sm">{todo().tag}</Badge>
                      <Text class="text-[11px] text-muted-foreground">{todo().owner}</Text>
                      <View class="ml-auto flex flex-row items-center gap-1">
                        <Button
                          size="icon-sm"
                          variant="ghost"
                          accessibilityLabel={`编辑 ${todo().title}`}
                          onPress={() => openEditor(todo())}
                        >
                          <Icon name="pencil" size={14} color={token("foreground")} />
                        </Button>
                        <Button
                          size="icon-sm"
                          variant="ghost"
                          accessibilityLabel={`推进 ${todo().title}`}
                          onPress={() => advance(todo())}
                        >
                          <Icon name="arrow-right" size={14} color={token("foreground")} />
                        </Button>
                      </View>
                    </View>
                  </View>
                )}
              </Each>
            </View>
          ))}
        </Scroll>
      </View>
      <DialogPopup>
        <DialogHeader>
          <DialogTitle>编辑任务</DialogTitle>
          <DialogDescription>改标题、描述、负责人与状态。</DialogDescription>
        </DialogHeader>
        <DialogPanel class="flex flex-col gap-3">
          <Input placeholder="标题" value={editTitle()} onChange={(t) => editTitle.set(t)} />
          <Input placeholder="描述" value={editDetail()} onChange={(t) => editDetail.set(t)} />
          <Input placeholder="标签" value={editTag()} onChange={(t) => editTag.set(t)} />
          <Input placeholder="负责人" value={editOwner()} onChange={(t) => editOwner.set(t)} />
          <Select
            items={STATUS_OPTIONS}
            value={editStatus()}
            accessibilityLabel="任务状态"
            onChange={(v) => editStatus.set((v as TodoStatus) ?? "planned")}
          />
        </DialogPanel>
        <DialogFooter>
          <Button size="sm" variant="destructive" onPress={removeEdit}>删除</Button>
          <DialogClose size="sm" variant="outline">取消</DialogClose>
          <Button size="sm" onPress={saveEdit}>保存</Button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}
