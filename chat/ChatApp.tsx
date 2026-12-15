// [INPUT]: 依赖 nsgo 的 colorScheme/computed/setColorScheme/signal/Text/token/View，依赖 ../components/ui 的侧栏与弹窗组件，依赖 ./workspaceStore、./BookshelfPage、./ExploreHomePage、./ReviewPage、./studio/StudioApp、./TodoPage、./IdeaPage、./LibraryPage
// [OUTPUT]: 导出 ChatApp 书籍研究工作区根壳
// [POS]: 应用根工作区视图壳。业务状态与托管存储由 workspaceStore.ts 承接，本文件专注组装左侧侧栏（空间过滤、探索/复习/待办/资源库/灵感、书架章节树）、页面路由、命令面板与新建/设置弹窗。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { colorScheme, computed, setColorScheme, signal, Text, token, View } from "nsgo";
import { Button, ButtonFace } from "../components/ui/button";
import { CommandPalette, type CommandEntryItem } from "../components/ui/command";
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
import { Menu, MenuCheckboxItem, MenuItem, MenuSeparator } from "../components/ui/menu";
import { Select, type SelectOption } from "../components/ui/select";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSub,
  SidebarMenuSubButton,
  SidebarMenuSubItem,
  SidebarProvider,
  SidebarSeparator,
  SidebarTrigger,
  SidebarUserMenu,
  useSidebar,
} from "../components/ui/sidebar";
import { Textarea } from "../components/ui/textarea";
import { toastManager } from "../components/ui/toast";
import { cn } from "../components/ui/utils";
import { BookshelfPage } from "./BookshelfPage";
import { ExploreHomePage } from "./ExploreHomePage";
import { IdeaPage } from "./IdeaPage";
import { LibraryPage } from "./LibraryPage";
import { ReviewPage } from "./ReviewPage";
import { StudioApp } from "./studio/StudioApp";
import type { BookChapter, Notebook } from "./studio/types";
import { TodoPage } from "./TodoPage";
import { createWorkspaceStore, type PageId, SPACES, type WorkspaceView } from "./workspaceStore";

const NOTEBOOK_ICONS: SelectOption[] = [
  { value: "book-open", title: "学术专著" },
  { value: "book", title: "学习手册" },
  { value: "globe", title: "调研报告" },
  { value: "notebook", title: "产品手记" },
  { value: "brain", title: "思维模型" },
];

const SPACE_OPTIONS: SelectOption[] = SPACES.filter((s) => s.id !== "all").map((s) => ({
  value: s.id,
  title: s.name,
}));

const BACKEND_OPTIONS: SelectOption[] = [
  { value: "pi", title: "Pi" },
  { value: "opencode", title: "OpenCode" },
  { value: "claude", title: "Claude Code" },
  { value: "codex", title: "Codex" },
];

const VOICE_LANG_OPTIONS: SelectOption[] = [
  { value: "zh-CN", title: "中文 (zh-CN)" },
  { value: "en-US", title: "English (en-US)" },
];

const SCHEME_OPTIONS: SelectOption[] = [
  { value: "light", title: "浅色外观" },
  { value: "dark", title: "深色外观" },
  { value: "system", title: "跟随系统" },
];

const REMINDER_HOUR_OPTIONS: SelectOption[] = [
  { value: "off", title: "关闭每日提醒" },
  { value: "8", title: "每天 08:00" },
  { value: "12", title: "每天 12:00" },
  { value: "19", title: "每天 19:00" },
  { value: "20", title: "每天 20:00" },
  { value: "21", title: "每天 21:00" },
  { value: "22", title: "每天 22:00" },
];

export function ChatApp(props: { onBack?: () => void; class?: string }) {
  const store = createWorkspaceStore();

  const defaultBackend = signal("pi");
  const defaultVoiceLang = signal<"en-US" | "zh-CN">("zh-CN");
  const settingsOpen = signal(false);
  const paletteOpen = signal(false);

  const bookDialogOpen = signal(false);
  const editingBookId = signal<string | null>(null);
  const newNbTitle = signal("");
  const newNbSummary = signal("");
  const newNbIcon = signal("book-open");
  const newNbSpace = signal("research");

  const newChBookId = signal<string | null>(null);
  const newChTitle = signal("");
  const newChSummary = signal("");
  const newChBody = signal("");

  const openNewBookDialog = () => {
    editingBookId.set(null);
    newNbTitle.set("");
    newNbSummary.set("");
    newNbIcon.set("book-open");
    newNbSpace.set(store.spaceId() === "all" ? "research" : store.spaceId());
    bookDialogOpen.set(true);
  };

  const openEditBookDialog = (nb: Notebook) => {
    editingBookId.set(nb.id);
    newNbTitle.set(nb.title);
    newNbSummary.set(nb.summary);
    newNbIcon.set(nb.icon);
    newNbSpace.set(nb.spaceId ?? "research");
    bookDialogOpen.set(true);
  };

  const submitBookDialog = () => {
    const title = newNbTitle().trim();
    if (!title) {
      toastManager.error("书名不能为空", "请填写书籍名称");
      return;
    }
    const id = editingBookId();
    if (id) {
      store.updateBook(id, {
        title,
        summary: newNbSummary().trim(),
        icon: newNbIcon() || "book-open",
        spaceId: newNbSpace(),
      });
    } else {
      store.createBookWithStarter(title, newNbSummary().trim(), newNbIcon() || "book-open", [], newNbSpace());
    }
    editingBookId.set(null);
    bookDialogOpen.set(false);
  };

  const deleteEditingBook = () => {
    const id = editingBookId();
    if (!id) return;
    if (store.deleteBook(id)) {
      editingBookId.set(null);
      bookDialogOpen.set(false);
    }
  };

  const submitNewChapterDialog = () => {
    const nbId = newChBookId();
    const cleanTitle = newChTitle().trim();
    if (!nbId || !cleanTitle) {
      toastManager.error("章节标题不能为空", "请填写章节名称");
      return;
    }
    store.createChapter(nbId, cleanTitle, newChSummary().trim(), newChBody().trim());
    newChTitle.set("");
    newChSummary.set("");
    newChBody.set("");
    newChBookId.set(null);
  };

  const paletteItems = computed<CommandEntryItem[]>(() => {
    const items: CommandEntryItem[] = [
      { id: "explore", label: "探索主页", icon: "compass", group: "全局" },
      { id: "page:review", label: "今日复习", icon: "brain", group: "全局" },
      { id: "page:books", label: "全部书籍", icon: "layout-grid", group: "全局" },
      { id: "page:todo", label: "待办看板", icon: "list-checks", group: "全局" },
      { id: "page:library", label: "资源库", icon: "folder-open", group: "全局" },
      { id: "page:idea", label: "灵感卡片", icon: "lightbulb", group: "全局" },
    ];
    for (const nb of store.notebooks()) {
      items.push({ id: `notebook:${nb.id}`, label: nb.title, icon: nb.icon, group: "书架" });
    }
    for (const ch of store.chapters()) {
      const nb = store.notebooks().find((n) => n.id === ch.notebookId);
      items.push({
        id: `chapter:${ch.notebookId}:${ch.id}`,
        label: `${ch.title} · ${nb?.title ?? ""}`,
        icon: "file-text",
        group: "章节",
      });
    }
    for (const art of store.artifacts()) {
      items.push({ id: `artifact:${art.notebookId}:${art.id}`, label: art.title, icon: "sparkles", group: "生成物" });
    }
    for (const idea of store.ideas()) {
      items.push({ id: `idea:${idea.id}`, label: idea.title, icon: "lightbulb", group: "灵感" });
    }
    return items;
  });

  const onPaletteSelect = (id: string) => {
    if (id === "explore") store.openExplore();
    else if (id.startsWith("page:")) store.openPage(id.slice(5) as PageId);
    else if (id.startsWith("notebook:")) store.openBook(id.slice(9));
    else if (id.startsWith("chapter:")) {
      const [, nbId, chId] = id.split(":");
      if (nbId && chId) store.openChapter(nbId, chId);
    } else if (id.startsWith("artifact:")) {
      const [, nbId, artId] = id.split(":");
      if (nbId && artId) store.openBook(nbId, artId);
    } else if (id.startsWith("idea:")) {
      store.openPage("idea");
    }
  };

  const reminderSelectValue = () => {
    const st = store.studySettings();
    return st.reminderEnabled ? String(st.reminderHour) : "off";
  };

  return (
    <Dialog
      open={bookDialogOpen()}
      onOpenChange={(open) => {
        if (!open) {
          bookDialogOpen.set(false);
          editingBookId.set(null);
        }
      }}
      class={cn("flex min-h-0 flex-1 flex-col", props.class)}
    >
      <SidebarProvider>
        <WorkspaceSidebar
          view={store.view()}
          space={store.spaceOf()}
          spaces={SPACES}
          notebooks={store.visibleNotebooks()}
          chaptersOf={store.chaptersOf}
          activeChapterId={store.activeChapterIdOfView()}
          expandedBooks={store.expandedBooks()}
          dueReviewCount={store.dueReviewCount()}
          todoCount={store.openTodoCount()}
          totalSources={store.sources().length}
          ideaCount={store.ideas().length}
          onExplore={store.openExplore}
          onPage={(id) => store.openPage(id)}
          onOpenBook={(id) => store.openBook(id)}
          onOpenChapter={store.openChapter}
          onRequestAddChapter={(nbId) => newChBookId.set(nbId)}
          onNewNotebook={openNewBookDialog}
          onSwitchSpace={store.switchSpace}
          onSearch={() => paletteOpen.set(true)}
          onOpenSettings={() => settingsOpen.set(true)}
        />
        <SidebarInset class="min-h-0 flex-1">
          {store.view().kind === "explore" ? (
            <ExploreHomePage
              spaceName={store.spaceId() === "all" ? undefined : store.spaceOf().name}
              onCreateFromTopic={(topic, files) => store.createBookWithStarter(topic, "", "book-open", files)}
              onOpenSearch={() => paletteOpen.set(true)}
            />
          ) : store.view().kind === "notebook" ? (
            <StudioApp
              notebook={store.activeNotebook()}
              session={store.activeSession()}
              sessions={store.sessionsOf(store.activeNotebook().id)}
              chapters={store.chaptersOf(store.activeNotebook().id)}
              activeChapterId={store.activeChapterIdOfView()}
              initialArtifactId={store.activeArtifactIdOfView()}
              defaultBackend={defaultBackend()}
              defaultVoiceLang={defaultVoiceLang()}
              messages={store.messages().filter((m) => m.sessionId === store.activeSession().id)}
              allBookMessages={store.messages().filter((m) => m.notebookId === store.activeNotebook().id)}
              artifacts={store.artifacts().filter((a) => a.notebookId === store.activeNotebook().id)}
              sources={store.sources().filter((s) => s.notebookId === store.activeNotebook().id)}
              annotations={store.annotations().filter((a) => a.notebookId === store.activeNotebook().id)}
              bookDueCount={store.bookDueCount(store.activeNotebook().id)}
              onSelectChapter={(chId) => store.openChapter(store.activeNotebook().id, chId)}
              onUpdateChapter={store.updateChapter}
              onDeleteChapter={store.deleteChapter}
              onSelectSession={store.selectSession}
              onCreateSession={(title) => store.createSession(store.activeNotebook().id, title)}
              onRenameSession={store.renameSession}
              onDeleteSession={store.deleteSession}
              onAddFiles={(files) => store.addFilesToNotebook(store.activeNotebook().id, files)}
              onToggleSource={store.toggleSourceChecked}
              onDeleteSource={store.deleteSource}
              onAppendMessage={store.appendMessage}
              onReplaceMessage={store.replaceMessage}
              onAddArtifact={store.addArtifact}
              onUpdateArtifact={store.updateArtifact}
              onDeleteArtifact={store.deleteArtifact}
              onPromoteArtifactToChapter={store.promoteArtifactToChapter}
              onAddAnnotation={store.addAnnotation}
              onUpdateAnnotation={store.updateAnnotation}
              onDeleteAnnotation={store.deleteAnnotation}
              onAddReviewCards={store.addReviewCards}
              onOpenReview={() => store.openPage("review", store.activeNotebook().id)}
              onSaveIdea={(input) => store.saveIdea(store.activeNotebook().id, input)}
              onSaveTodo={(input) => store.saveTodo(store.activeNotebook().id, input)}
              onOpenSearch={() => paletteOpen.set(true)}
            />
          ) : store.activePageId() === "review" ? (
            <ReviewPage
              cards={store.reviewCards()}
              notebooks={store.notebooks()}
              chapters={store.chapters()}
              annotations={store.annotations()}
              messages={store.messages()}
              backend={defaultBackend()}
              initialBookId={store.reviewBookId()}
              settings={store.studySettings()}
              onUpdateCard={store.updateReviewCard}
              onAddCards={store.addReviewCards}
              onDeleteCard={store.deleteReviewCard}
              onUpdateSettings={store.updateStudySettings}
              onOpenChapter={store.openChapter}
            />
          ) : store.activePageId() === "books" ? (
            <BookshelfPage
              notebooks={store.visibleNotebooks()}
              chaptersOf={store.chaptersOf}
              sessionCountOf={(nbId) => store.sessionsOf(nbId).length}
              artifactCountOf={(nbId) => store.artifacts().filter((a) => a.notebookId === nbId).length}
              onOpenBook={(id) => store.openBook(id)}
              onOpenChapter={store.openChapter}
              onEditBook={openEditBookDialog}
              onNewNotebook={openNewBookDialog}
            />
          ) : store.activePageId() === "todo" ? (
            <TodoPage
              todos={store.todos()}
              notebooks={store.notebooks()}
              activeNotebookId={store.activeNotebookId()}
              onMove={store.moveTodo}
              onSave={(next) => {
                store.todos.set(store.todos().map((t) => (t.id === next.id ? next : t)));
                toastManager.success("计划已更新", next.title);
              }}
              onDelete={(id) => {
                store.todos.set(store.todos().filter((t) => t.id !== id));
                toastManager.info("已删除计划", "已从待办看板移除");
              }}
              onAdd={(todo) => store.todos.set([...store.todos(), todo])}
              onOpenNotebook={(id) => store.openBook(id)}
            />
          ) : store.activePageId() === "library" ? (
            <LibraryPage
              sources={store.sources()}
              notebooks={store.notebooks()}
              activeNotebookId={store.activeNotebookId()}
              onAddFiles={store.addFilesToNotebook}
              onAddText={store.addTextSourceToNotebook}
              onUpdateSource={store.updateSource}
              onDeleteSource={store.deleteSource}
              onAssignToNotebook={store.assignOrCopySource}
              onOpenNotebook={(id) => store.openBook(id)}
            />
          ) : (
            <IdeaPage
              ideas={store.ideas()}
              notebooks={store.notebooks()}
              activeNotebookId={store.activeNotebookId()}
              onAdd={(idea) => {
                store.ideas.set([idea, ...store.ideas()]);
                toastManager.success("已新建知识卡片", idea.title);
              }}
              onSave={(next) => {
                store.ideas.set(store.ideas().map((i) => (i.id === next.id ? next : i)));
                toastManager.success("卡片已更新", next.title);
              }}
              onDelete={(id) => {
                store.ideas.set(store.ideas().filter((i) => i.id !== id));
                toastManager.info("卡片已删除", "已从灵感库移除");
              }}
              onPromoteToSource={store.promoteIdeaToChapter}
              onOpenNotebook={(id) => store.openBook(id)}
            />
          )}
        </SidebarInset>

        <CommandPalette
          open={paletteOpen()}
          onOpenChange={(o) => paletteOpen.set(o)}
          items={paletteItems()}
          placeholder="搜索书籍、章节、生成物或灵感…"
          shortcut={false}
          onSelect={onPaletteSelect}
        />
      </SidebarProvider>

      <DialogPopup>
        <DialogHeader>
          <DialogTitle>{editingBookId() ? "编辑书籍信息" : "新建一本书"}</DialogTitle>
        </DialogHeader>
        <DialogPanel class="flex flex-col gap-3">
          <Input placeholder="书名，如：英语口语练习" value={newNbTitle()} onChange={(t) => newNbTitle.set(t)} />
          <Input placeholder="一句话主题简介（可选）" value={newNbSummary()} onChange={(t) => newNbSummary.set(t)} />
          <Select
            items={NOTEBOOK_ICONS}
            value={newNbIcon()}
            accessibilityLabel="选择书籍图标"
            onChange={(v) => newNbIcon.set(v ?? "book-open")}
          />
          <Select
            items={SPACE_OPTIONS}
            value={newNbSpace()}
            accessibilityLabel="选择所属空间"
            onChange={(v) => newNbSpace.set(v ?? "research")}
          />
        </DialogPanel>
        <DialogFooter>
          {editingBookId() ? (
            <Button size="sm" variant="destructive" onPress={deleteEditingBook}>删除书籍</Button>
          ) : null}
          <DialogClose size="sm" variant="outline">取消</DialogClose>
          <Button size="sm" onPress={submitBookDialog}>{editingBookId() ? "保存修改" : "创建并翻开"}</Button>
        </DialogFooter>
      </DialogPopup>

      <Dialog open={newChBookId() !== null} onOpenChange={(open) => { if (!open) newChBookId.set(null); }}>
        <DialogPopup>
          <DialogHeader>
            <DialogTitle>新增章节文稿</DialogTitle>
          </DialogHeader>
          <DialogPanel class="flex flex-col gap-3">
            <Input placeholder="章节标题，如：第 4 节 · 酒店入住办理" value={newChTitle()} onChange={(t) => newChTitle.set(t)} />
            <Input placeholder="一句话简介（可选）" value={newChSummary()} onChange={(t) => newChSummary.set(t)} />
            <Textarea placeholder="MDX 正文内容（支持 Markdown 与卡片标签）" value={newChBody()} onChange={(t) => newChBody.set(t)} />
          </DialogPanel>
          <DialogFooter>
            <DialogClose size="sm" variant="outline">取消</DialogClose>
            <Button size="sm" onPress={submitNewChapterDialog}>加入目录</Button>
          </DialogFooter>
        </DialogPopup>
      </Dialog>

      <Dialog open={settingsOpen()} onOpenChange={(open) => { if (!open) settingsOpen.set(false); }}>
        <DialogPopup>
          <DialogHeader>
            <DialogTitle>工作区偏好设置</DialogTitle>
          </DialogHeader>
          <DialogPanel class="flex flex-col gap-3">
            <Text class="text-xs font-medium text-muted-foreground">界面外观</Text>
            <Select
              items={SCHEME_OPTIONS}
              value={colorScheme()}
              accessibilityLabel="切换外观主题"
              onChange={(v) => {
                if (v === "light" || v === "dark" || v === "system") {
                  setColorScheme(v);
                  toastManager.success("外观已切换", v === "dark" ? "深色模式" : v === "light" ? "浅色模式" : "跟随系统");
                }
              }}
            />
            <Text class="text-xs font-medium text-muted-foreground">默认 ACP Agent</Text>
            <Select
              items={BACKEND_OPTIONS}
              value={defaultBackend()}
              accessibilityLabel="默认 ACP Agent"
              onChange={(v) => defaultBackend.set(v ?? "pi")}
            />
            <Text class="text-xs font-medium text-muted-foreground">默认语音识别语言</Text>
            <Select
              items={VOICE_LANG_OPTIONS}
              value={defaultVoiceLang()}
              accessibilityLabel="默认语音识别语言"
              onChange={(v) => defaultVoiceLang.set((v as "en-US" | "zh-CN") ?? "zh-CN")}
            />
            <Text class="text-xs font-medium text-muted-foreground">FSRS 每日复习提醒</Text>
            <Select
              items={REMINDER_HOUR_OPTIONS}
              value={reminderSelectValue()}
              accessibilityLabel="每日复习提醒设置"
              onChange={(v) => {
                const cur = store.studySettings();
                if (!v || v === "off") {
                  store.updateStudySettings({ ...cur, reminderEnabled: false });
                  toastManager.info("已关闭每日提醒", "可随时重新开启");
                  return;
                }
                const hour = parseInt(v, 10);
                if (!isNaN(hour)) {
                  store.updateStudySettings({ ...cur, reminderEnabled: true, reminderHour: hour, reminderMinute: 0 });
                  toastManager.success("每日提醒已更新", `每天 ${String(hour).padStart(2, "0")}:00`);
                }
              }}
            />
          </DialogPanel>
          <DialogFooter>
            <DialogClose size="sm">完成</DialogClose>
          </DialogFooter>
        </DialogPopup>
      </Dialog>
    </Dialog>
  );
}

function WorkspaceSidebar(props: {
  view: WorkspaceView;
  space: (typeof SPACES)[number];
  spaces: (typeof SPACES)[number][];
  notebooks: Notebook[];
  chaptersOf: (nbId: string) => BookChapter[];
  activeChapterId: string | null;
  expandedBooks: string[];
  dueReviewCount: number;
  todoCount: number;
  totalSources: number;
  ideaCount: number;
  onExplore: () => void;
  onPage: (id: PageId) => void;
  onOpenBook: (id: string) => void;
  onOpenChapter: (nbId: string, chapterId: string) => void;
  onRequestAddChapter: (nbId: string) => void;
  onNewNotebook: () => void;
  onSwitchSpace: (id: string) => void;
  onSearch: () => void;
  onOpenSettings: () => void;
}) {
  const { collapsed } = useSidebar();
  return (
    <Sidebar collapsible="icon">
      <SidebarHeader class="h-14 justify-center px-2 py-0">
        {collapsed() ? (
          <View class="flex w-full flex-row items-center justify-center">
            <SidebarTrigger />
          </View>
        ) : (
          <View class="flex w-full flex-row items-center gap-1 px-1">
            <View class="min-w-0 flex-1">
              <Menu
                placement="bottom"
                align="start"
                popupClass="w-56"
                accessibilityLabel="切换空间"
                trigger={
                  <ButtonFace variant="ghost" class="w-full min-w-0 justify-start gap-2 px-1.5">
                    <Icon name={props.space.icon} size={16} color={token("sidebar-foreground")} />
                    <Text class="min-w-0 flex-1 text-left text-sm font-medium text-sidebar-foreground" style={{ numberOfLines: 1 }}>
                      {props.space.name}
                    </Text>
                    <Icon name="chevron-down" size={14} color={token("sidebar-foreground")} style={{ opacity: 0.7 }} />
                  </ButtonFace>
                }
              >
                {props.spaces.map((s) => (
                  <MenuCheckboxItem checked={s.id === props.space.id} onSelect={() => props.onSwitchSpace(s.id)}>
                    {s.name}
                  </MenuCheckboxItem>
                ))}
              </Menu>
            </View>
            <View class="flex shrink-0 flex-row items-center gap-0.5">
              <Button size="icon-sm" variant="ghost" accessibilityLabel="搜索" onPress={props.onSearch}>
                <Icon name="search" size={16} color={token("sidebar-foreground")} />
              </Button>
              <SidebarTrigger />
            </View>
          </View>
        )}
      </SidebarHeader>
      <SidebarSeparator />
      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupLabel>全局</SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              <SidebarMenuItem>
                <SidebarMenuButton
                  icon="compass"
                  label="探索"
                  isActive={props.view.kind === "explore"}
                  onPress={props.onExplore}
                />
              </SidebarMenuItem>
              <SidebarMenuItem>
                <SidebarMenuButton
                  icon="brain"
                  label="复习"
                  isActive={props.view.kind === "page" && props.view.id === "review"}
                  onPress={() => props.onPage("review")}
                />
                {props.dueReviewCount > 0 ? <SidebarMenuBadge>{String(props.dueReviewCount)}</SidebarMenuBadge> : null}
              </SidebarMenuItem>
              <SidebarMenuItem>
                <SidebarMenuButton
                  icon="list-checks"
                  label="待办"
                  isActive={props.view.kind === "page" && props.view.id === "todo"}
                  onPress={() => props.onPage("todo")}
                />
                {props.todoCount > 0 ? <SidebarMenuBadge>{String(props.todoCount)}</SidebarMenuBadge> : null}
              </SidebarMenuItem>
              <SidebarMenuItem>
                <SidebarMenuButton
                  icon="folder-open"
                  label="资源库"
                  isActive={props.view.kind === "page" && props.view.id === "library"}
                  onPress={() => props.onPage("library")}
                />
                <SidebarMenuBadge>{String(props.totalSources)}</SidebarMenuBadge>
              </SidebarMenuItem>
              <SidebarMenuItem>
                <SidebarMenuButton
                  icon="lightbulb"
                  label="灵感"
                  isActive={props.view.kind === "page" && props.view.id === "idea"}
                  onPress={() => props.onPage("idea")}
                />
                <SidebarMenuBadge>{String(props.ideaCount)}</SidebarMenuBadge>
              </SidebarMenuItem>
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>

        <SidebarSeparator />

        <SidebarGroup>
          <View class="flex flex-row items-center justify-between pr-1">
            <SidebarGroupLabel>书架</SidebarGroupLabel>
            {collapsed() ? null : (
              <View class="flex flex-row items-center gap-0.5">
                <Button
                  size="icon-xs"
                  variant={props.view.kind === "page" && props.view.id === "books" ? "outline" : "ghost"}
                  accessibilityLabel="全部书籍（网格 / 列表）"
                  onPress={() => props.onPage("books")}
                >
                  <Icon name="layout-grid" size={13} color={token("sidebar-foreground")} />
                </Button>
                <Button size="icon-xs" variant="ghost" accessibilityLabel="新建书籍" onPress={props.onNewNotebook}>
                  <Icon name="plus" size={13} color={token("sidebar-foreground")} />
                </Button>
              </View>
            )}
          </View>
          <SidebarGroupContent>
            <SidebarMenu>
              <Each of={props.notebooks} key={(nb) => nb.id}>
                {(nb) => {
                  const chList = () => props.chaptersOf(nb().id);
                  const expanded = () => props.expandedBooks.includes(nb().id);
                  return (
                    <SidebarMenuItem>
                      <SidebarMenuButton
                        icon={nb().icon}
                        label={nb().title}
                        isActive={props.view.kind === "notebook" && props.view.id === nb().id}
                        onPress={() => props.onOpenBook(nb().id)}
                      />
                      <SidebarMenuBadge>{String(chList().length)}</SidebarMenuBadge>
                      {expanded() ? (
                        <SidebarMenuSub>
                          <Each of={chList()} key={(ch) => ch.id}>
                            {(ch) => (
                              <SidebarMenuSubItem>
                                <SidebarMenuSubButton
                                  size="sm"
                                  label={ch().title}
                                  isActive={
                                    props.view.kind === "notebook" &&
                                    props.view.id === nb().id &&
                                    props.activeChapterId === ch().id
                                  }
                                  onPress={() => props.onOpenChapter(nb().id, ch().id)}
                                />
                              </SidebarMenuSubItem>
                            )}
                          </Each>
                          <SidebarMenuSubItem>
                            <SidebarMenuSubButton
                              size="sm"
                              label="+ 新增章节"
                              onPress={() => props.onRequestAddChapter(nb().id)}
                            />
                          </SidebarMenuSubItem>
                        </SidebarMenuSub>
                      ) : null}
                    </SidebarMenuItem>
                  );
                }}
              </Each>
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>
      <SidebarFooter>
        <SidebarUserMenu name="Casey" subtitle="casey@pally.app">
          <MenuItem icon="sliders" onSelect={props.onOpenSettings}>工作区设置</MenuItem>
          <MenuItem
            icon={colorScheme() === "dark" ? "sun" : "moon"}
            onSelect={() => setColorScheme(colorScheme() === "dark" ? "light" : "dark")}
          >
            {colorScheme() === "dark" ? "切至浅色模式" : "切至深色模式"}
          </MenuItem>
          <MenuSeparator />
          <MenuItem icon="compass" onSelect={props.onExplore}>返回探索主页</MenuItem>
        </SidebarUserMenu>
      </SidebarFooter>
    </Sidebar>
  );
}
