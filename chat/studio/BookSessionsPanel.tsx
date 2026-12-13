// [INPUT]: 依赖 nsgo 的 Each/Scroll/signal/Text/token/View，依赖 ../../components/ui 的 Button/Dialog/Icon/Input 与 ./types
// [OUTPUT]: 导出 BookSessionsPanel 书籍内左栏「历史会话」面板
// [POS]: 书籍左翼历史会话栏。集中管理本书全部探究 Session，支持关键词实时筛选、点击切换会话上下文、新建、重命名与删除会话；章节目录已上移至最左书架各书下方。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { Scroll, signal, Text, token, View } from "nsgo";
import { Button } from "../../components/ui/button";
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
import { cn } from "../../components/ui/utils";
import type { BookSession, NotebookMessage } from "./types";

export function BookSessionsPanel(props: {
  sessions: BookSession[];
  activeSessionId: string;
  messages: NotebookMessage[];
  class?: string;
  onSelectSession: (id: string) => void;
  onCreateSession: (title: string) => void;
  onRenameSession?: (id: string, title: string) => void;
  onDeleteSession?: (id: string) => void;
}) {
  const query = signal("");
  const dialogOpen = signal(false);
  const editingId = signal<string | null>(null);
  const draftTitle = signal("");

  const filtered = (): BookSession[] => {
    const q = query().trim().toLowerCase();
    if (!q) return props.sessions;
    return props.sessions.filter((s) => {
      if (s.title.toLowerCase().includes(q)) return true;
      return props.messages.some(
        (m) => m.sessionId === s.id && m.text.toLowerCase().includes(q),
      );
    });
  };

  const countOf = (sessionId: string): number =>
    props.messages.filter((m) => m.sessionId === sessionId).length;

  const previewOf = (sessionId: string): string => {
    const list = props.messages.filter((m) => m.sessionId === sessionId);
    const last = list[list.length - 1];
    return last ? last.text.replace(/\s+/g, " ").trim() : "暂无对话记录，在底部输入框开始提问";
  };

  const openCreate = () => {
    editingId.set(null);
    draftTitle.set("");
    dialogOpen.set(true);
  };

  const openRename = (s: BookSession) => {
    editingId.set(s.id);
    draftTitle.set(s.title);
    dialogOpen.set(true);
  };

  const submitDialog = () => {
    const id = editingId();
    if (id) {
      const clean = draftTitle().trim();
      if (clean && props.onRenameSession) props.onRenameSession(id, clean);
    } else {
      const clean = draftTitle().trim() || `新会话 ${props.sessions.length + 1}`;
      props.onCreateSession(clean);
    }
    draftTitle.set("");
    editingId.set(null);
    dialogOpen.set(false);
  };

  const deleteEditing = () => {
    const id = editingId();
    if (!id || !props.onDeleteSession) return;
    props.onDeleteSession(id);
    editingId.set(null);
    dialogOpen.set(false);
  };

  return (
    <Dialog
      open={dialogOpen()}
      onOpenChange={(open) => { if (!open) { dialogOpen.set(false); editingId.set(null); } }}
      class={cn("flex min-h-0 w-72 shrink-0 flex-col", props.class)}
    >
      <View class="flex min-h-0 flex-1 flex-col border-r border-border bg-popover">
        <View class="flex shrink-0 flex-row items-center gap-1.5 border-b border-border px-3 py-2.5">
          <Text class="text-sm font-semibold text-foreground">历史会话</Text>
          <Text class="min-w-0 flex-1 text-[11px] tabular-nums text-muted-foreground">
            {props.sessions.length}
          </Text>
          <Button
            size="icon-xs"
            variant="ghost"
            accessibilityLabel="新建会话"
            onPress={openCreate}
          >
            <Icon name="plus" size={14} color={token("foreground")} />
          </Button>
        </View>

        <View class="shrink-0 border-b border-border px-2.5 py-2">
          <Input
            size="sm"
            placeholder="筛选 Session…"
            value={query()}
            onChange={(t) => query.set(t)}
          />
        </View>

        <Scroll class="min-h-0 flex-1" contentClass="flex flex-col gap-1.5 p-2.5">
          {filtered().length === 0 ? (
            <View class="flex flex-col items-center gap-2 rounded-xl border border-dashed border-border px-3 py-6">
              <Icon name="message-square" size={16} color={token("muted-foreground")} />
              <Text class="text-xs text-muted-foreground">
                {query().trim() ? "未找到匹配的会话" : "还没有历史会话"}
              </Text>
              {query().trim() ? (
                <Button size="xs" variant="ghost" onPress={() => query.set("")}>
                  清空筛选
                </Button>
              ) : (
                <Button size="xs" variant="outline" onPress={openCreate}>
                  新建会话
                </Button>
              )}
            </View>
          ) : (
            <Each of={filtered()} key={(s) => s.id}>
              {(session) => {
                const active = () => session().id === props.activeSessionId;
                const msgCount = () => countOf(session().id);
                return (
                  <View
                    role="button"
                    accessibilityLabel={`切换到会话 ${session().title}`}
                    onPress={() => props.onSelectSession(session().id)}
                    class={cn(
                      "flex cursor-pointer flex-col gap-1 rounded-xl border px-2.5 py-2.5 transition-colors",
                      active()
                        ? "border-primary bg-accent"
                        : "border-transparent bg-popover hover:border-border hover:bg-accent/50",
                    )}
                  >
                    <View class="flex flex-row items-center gap-1.5">
                      <Icon name="message-square" size={12} color={token(active() ? "foreground" : "muted-foreground")} />
                      <Text class="min-w-0 flex-1 text-xs font-medium text-foreground" style={{ numberOfLines: 1 }}>
                        {session().title}
                      </Text>
                      <Text class="shrink-0 text-[10px] tabular-nums text-muted-foreground">
                        {session().updatedAt}
                      </Text>
                      {props.onRenameSession ? (
                        <Button
                          size="icon-xs"
                          variant="ghost"
                          accessibilityLabel={`管理会话 ${session().title}`}
                          onPress={() => openRename(session())}
                        >
                          <Icon name="pencil" size={11} color={token("muted-foreground")} />
                        </Button>
                      ) : null}
                    </View>
                    <Text class="text-[11px] text-muted-foreground" style={{ numberOfLines: 2 }}>
                      {previewOf(session().id)}
                    </Text>
                    <View class="flex flex-row items-center justify-between pt-0.5">
                      <Text class="text-[10px] tabular-nums text-muted-foreground">
                        {msgCount()} 条记录
                      </Text>
                      {active() ? (
                        <Text class="text-[10px] font-medium text-primary">当前</Text>
                      ) : null}
                    </View>
                  </View>
                );
              }}
            </Each>
          )}
        </Scroll>
      </View>

      <DialogPopup>
        <DialogHeader>
          <DialogTitle>{editingId() ? "管理历史会话" : "新建历史会话"}</DialogTitle>
        </DialogHeader>
        <DialogPanel class="flex flex-col gap-3">
          <Input
            placeholder={`会话主题，如：第 ${props.sessions.length + 1} 次深度探究`}
            value={draftTitle()}
            onChange={(t) => draftTitle.set(t)}
          />
        </DialogPanel>
        <DialogFooter>
          {editingId() && props.onDeleteSession && props.sessions.length > 1 ? (
            <Button size="sm" variant="destructive" onPress={deleteEditing}>删除</Button>
          ) : null}
          <DialogClose size="sm" variant="outline">取消</DialogClose>
          <Button size="sm" onPress={submitDialog}>{editingId() ? "保存" : "创建并进入"}</Button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}
