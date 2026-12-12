// [INPUT]: 依赖 nsgo 的 Each/Scroll/Text/View/signal，依赖 ../components/ui 的 Badge/Button/toast
// [OUTPUT]: 导出 TodoPage 待办看板
// [POS]: 工作区待办页。规划中/进行中/完成三列看板，卡片点按推进状态，顶部新建任务追加到规划中；列表以 Each 随本地信号更新。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { Scroll, signal, Text, View } from "nsgo";
import { Badge } from "../components/ui/badge";
import { Button } from "../components/ui/button";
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

const COLUMNS: { id: TodoStatus; name: string; dot: string }[] = [
  { id: "planned", name: "规划中", dot: "bg-muted-foreground/48" },
  { id: "doing", name: "进行中", dot: "bg-info" },
  { id: "done", name: "完成", dot: "bg-success" },
];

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
  const advance = (todo: Todo) => {
    const next = NEXT[todo.status];
    todos.set(todos().map((t) => (t.id === todo.id ? { ...t, status: next } : t)));
    toastManager.info("状态已更新", `${todo.title} → ${COLUMNS.find((c) => c.id === next)?.name ?? next}`);
  };
  const add = () => {
    todos.set([...todos(), {
      id: `t-${Date.now()}`,
      title: `新任务 ${todos().length + 1}`,
      detail: "点击卡片可推进到下一状态",
      status: "planned",
      tag: "规划",
      owner: "Casey",
    }]);
    toastManager.success("已新建任务", "演示：任务仅存在于本地状态");
  };

  return (
    <View class="flex min-h-0 flex-1 flex-col bg-background">
      <View class="flex shrink-0 flex-row items-center gap-3 border-b border-border px-6 py-4">
        <View class="flex min-w-0 flex-1 flex-col gap-0.5">
          <Text class="text-lg font-semibold text-foreground">待办</Text>
          <Text class="text-xs text-muted-foreground">按状态分组，点卡片推进任务。</Text>
        </View>
        <Button size="sm" onPress={add}>新建任务</Button>
      </View>
      <Scroll class="min-h-0 flex-1" contentClass="flex flex-row items-start gap-4 p-6">
        {COLUMNS.map((col) => (
          <View class="flex w-72 shrink-0 flex-col gap-3 rounded-xl border border-border bg-muted/24 p-3">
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
                  role="button"
                  accessibilityLabel={`推进 ${todo().title}`}
                  onPress={() => advance(todo())}
                  class="flex cursor-pointer flex-col gap-2 rounded-lg border border-border bg-popover p-3 shadow-xs transition-colors hover:bg-accent/40"
                >
                  <Text class="text-sm font-medium text-foreground">{todo().title}</Text>
                  <Text class="text-xs text-muted-foreground">{todo().detail}</Text>
                  <View class="flex flex-row items-center gap-2">
                    <Badge variant="outline" size="sm">{todo().tag}</Badge>
                    <Text class="ml-auto text-[11px] text-muted-foreground">{todo().owner}</Text>
                  </View>
                </View>
              )}
            </Each>
          </View>
        ))}
      </Scroll>
    </View>
  );
}
