// [INPUT]: 依赖 nsgo 的 computed/Each/signal/Text/token/View，依赖 ../components/ui 的 Button/ButtonFace/CommandPalette/Dialog/Icon/Input/Menu/Select/Sidebar/toast，依赖 ./ExploreHomePage、./studio/StudioApp、./studio/data、./studio/types、./TodoPage、./IdeaPage、./LibraryPage
// [OUTPUT]: 导出 ChatApp 书籍研究工作区
// [POS]: 应用根工作区壳。最左轻侧栏顶区为无约束全局入口（探索主页/待办/资源库/灵感），下区为可折叠书架（每本书可展开多条历史探究会话并支持新建会话）；翻开书籍进入三栏工作台，全局与单书资产共享统一响应式数据源。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { computed, signal, Text, token, View } from "nsgo";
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
  SidebarMenuAction,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarSeparator,
  SidebarTrigger,
  SidebarUserMenu,
  useSidebar,
} from "../components/ui/sidebar";
import { toastManager } from "../components/ui/toast";
import { cn } from "../components/ui/utils";
import { ExploreHomePage } from "./ExploreHomePage";
import { IdeaPage } from "./IdeaPage";
import { LibraryPage } from "./LibraryPage";
import {
  INITIAL_ARTIFACTS,
  INITIAL_IDEAS,
  INITIAL_MESSAGES,
  INITIAL_NOTEBOOKS,
  INITIAL_SESSIONS,
  INITIAL_SOURCES,
  INITIAL_TODOS,
  nowTime,
} from "./studio/data";
import { StudioApp } from "./studio/StudioApp";
import type {
  BookSession,
  KnowledgeIdea,
  Notebook,
  NotebookMessage,
  NotebookSource,
  ResearchTodo,
  SourceKind,
  StudioArtifact,
  TodoStatus,
} from "./studio/types";
import { TodoPage } from "./TodoPage";

type PageId = "todo" | "library" | "idea";
type WorkspaceView =
  | { kind: "explore" }
  | { kind: "notebook"; id: string; sessionId: string; mode: "read" | "explore" }
  | { kind: "page"; id: PageId };

const SPACES = [
  { id: "research", name: "个人书房", icon: "book-open" },
  { id: "product", name: "产品研习社", icon: "layers" },
  { id: "language", name: "语言精读库", icon: "headphones" },
];

const NOTEBOOK_ICONS: SelectOption[] = [
  { value: "book-open", title: "学术专著" },
  { value: "book", title: "学习手册" },
  { value: "globe", title: "调研报告" },
  { value: "notebook", title: "产品手记" },
  { value: "brain", title: "思维模型" },
];

function inferSourceKind(mime?: string, name?: string): SourceKind {
  const m = (mime ?? "").toLowerCase();
  const n = (name ?? "").toLowerCase();
  if (m.startsWith("audio/") || /\.(mp3|m4a|wav)$/.test(n)) return "audio";
  if (m.startsWith("video/") || /\.(mp4|mov|webm)$/.test(n)) return "video";
  if (m.includes("pdf") || n.endsWith(".pdf")) return "pdf";
  return "note";
}

export function ChatApp(props: { onBack?: () => void; class?: string }) {
  const spaceId = signal(SPACES[0].id);
  const notebooks = signal<Notebook[]>(INITIAL_NOTEBOOKS);
  const sessions = signal<BookSession[]>(INITIAL_SESSIONS);
  const sources = signal<NotebookSource[]>(INITIAL_SOURCES);
  const messages = signal<NotebookMessage[]>(INITIAL_MESSAGES);
  const artifacts = signal<StudioArtifact[]>(INITIAL_ARTIFACTS);
  const ideas = signal<KnowledgeIdea[]>(INITIAL_IDEAS);
  const todos = signal<ResearchTodo[]>(INITIAL_TODOS);

  const expandedBooks = signal<Record<string, boolean>>({
    [INITIAL_NOTEBOOKS[0].id]: true,
    [INITIAL_NOTEBOOKS[1].id]: false,
    [INITIAL_NOTEBOOKS[2].id]: false,
    [INITIAL_NOTEBOOKS[3].id]: false,
  });
  const lastNotebookId = signal(INITIAL_NOTEBOOKS[0].id);
  const view = signal<WorkspaceView>({ kind: "explore" });
  const paletteOpen = signal(false);
  const newNbOpen = signal(false);
  const newNbTitle = signal("");
  const newNbSummary = signal("");
  const newNbIcon = signal("book-open");

  const spaceOf = () => SPACES.find((s) => s.id === spaceId()) ?? SPACES[0];
  const activeNotebookId = () => (view().kind === "notebook" ? (view() as { kind: "notebook"; id: string }).id : lastNotebookId());
  const activeNotebook = () =>
    notebooks().find((n) => n.id === activeNotebookId()) ?? notebooks()[0];

  const sessionsOf = (nbId: string) => sessions().filter((s) => s.notebookId === nbId);

  const ensureSession = (nbId: string): BookSession => {
    const existing = sessionsOf(nbId)[0];
    if (existing) return existing;
    const created: BookSession = {
      id: `ses-${Date.now()}`,
      notebookId: nbId,
      title: "初始探究",
      updatedAt: nowTime(),
    };
    sessions.set([created, ...sessions()]);
    return created;
  };

  const openBook = (nbId: string, mode: "read" | "explore" = "read") => {
    const ses = ensureSession(nbId);
    lastNotebookId.set(nbId);
    expandedBooks.set({ ...expandedBooks(), [nbId]: true });
    view.set({ kind: "notebook", id: nbId, sessionId: ses.id, mode });
  };

  const openSession = (nbId: string, sessionId: string) => {
    lastNotebookId.set(nbId);
    expandedBooks.set({ ...expandedBooks(), [nbId]: true });
    view.set({ kind: "notebook", id: nbId, sessionId, mode: "explore" });
  };

  const createSessionInBook = (nbId: string) => {
    const count = sessionsOf(nbId).length + 1;
    const created: BookSession = {
      id: `ses-${Date.now()}`,
      notebookId: nbId,
      title: `探究会话 ${count}`,
      updatedAt: nowTime(),
    };
    sessions.set([created, ...sessions()]);
    openSession(nbId, created.id);
    toastManager.success("已新建会话", created.title);
  };

  const toggleBookFold = (nbId: string) => {
    expandedBooks.set({ ...expandedBooks(), [nbId]: !expandedBooks()[nbId] });
  };

  const openPage = (id: PageId) => view.set({ kind: "page", id });
  const openExplore = () => view.set({ kind: "explore" });

  const switchSpace = (id: string) => {
    if (id === spaceId()) return;
    spaceId.set(id);
    const label = SPACES.find((s) => s.id === id)?.name ?? id;
    toastManager.success("已切换空间", label);
  };

  const createBookWithStarter = (
    title: string,
    summary: string,
    icon: string,
    initialFiles: { name?: string; path?: string; mime?: string; size: number }[] = [],
  ) => {
    const nbId = `nb-${Date.now()}`;
    const nb: Notebook = {
      id: nbId,
      title,
      icon,
      summary: summary || `围绕《${title}》通读文献、持续探究，并把精华浓缩沉淀到目录。`,
      prompts: [
        `先梳理《${title}》最核心的 3 个基础概念`,
        `对比已有参考文献中的关键观点与分歧`,
        `把当前脉络提炼成一版精华简报或 PPT`,
      ],
      updatedAt: nowTime(),
    };
    const starterSource: NotebookSource = {
      id: `src-start-${Date.now()}`,
      notebookId: nbId,
      title: `${title} · 探索导览`,
      kind: "note",
      meta: "初始导览 · 自动生成",
      excerpt: nb.summary,
      overview: [
        `主题锚点：${title}`,
        "可先在左栏继续导入 PDF、网页或摘录，再在当前阅读态通览原文。",
        "阅读任意段落后点「问这段」，即可带着原文进入探究会话。",
      ],
      sections: [
        {
          id: `sec-start-${Date.now()}`,
          heading: "1. 探索起点",
          body: nb.summary + " 建议先导入 1–3 份关键一手资料，在阅读态通览核心章节，再带着具体问题展开多会话深挖。",
        },
      ],
      checked: true,
      addedAt: nowTime(),
    };
    const fileSources: NotebookSource[] = initialFiles.map((file) => {
      const kind = inferSourceKind(file.mime, file.name);
      const kb = Math.max(1, Math.round(file.size / 1024));
      return {
        id: `src-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        notebookId: nbId,
        title: file.name ?? "未命名文献",
        kind,
        meta: `${file.mime || kind.toUpperCase()} · ${kb} KB`,
        excerpt: `本地导入文件（${file.path ?? file.name ?? "本地路径"}），已加入《${title}》参考文献。`,
        overview: [`本地导入文献：${file.name ?? "未命名文献"}`],
        sections: [{ id: `sec-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`, heading: "文献摘要", body: `已关联本地文件 ${file.path ?? file.name ?? ""}，可在阅读或探究中直接引用。` }],
        checked: true,
        addedAt: nowTime(),
      };
    });
    const firstSession: BookSession = {
      id: `ses-${Date.now()}`,
      notebookId: nbId,
      title: `${title.slice(0, 12)} · 初始探究`,
      updatedAt: nowTime(),
    };

    notebooks.set([nb, ...notebooks()]);
    sources.set([...fileSources, starterSource, ...sources()]);
    sessions.set([firstSession, ...sessions()]);
    expandedBooks.set({ ...expandedBooks(), [nbId]: true });
    lastNotebookId.set(nbId);
    view.set({ kind: "notebook", id: nbId, sessionId: firstSession.id, mode: "read" });
    toastManager.success("已在书架建书", nb.title);
  };

  const submitNewBookDialog = () => {
    const title = newNbTitle().trim();
    if (!title) {
      toastManager.error("书名不能为空", "请填写书籍名称");
      return;
    }
    createBookWithStarter(title, newNbSummary().trim(), newNbIcon() || "book-open");
    newNbTitle.set("");
    newNbSummary.set("");
    newNbIcon.set("book-open");
    newNbOpen.set(false);
  };

  const toggleSource = (id: string) => {
    sources.set(sources().map((s) => (s.id === id ? { ...s, checked: !s.checked } : s)));
  };

  const toggleAllSources = (notebookId: string, checked: boolean) => {
    sources.set(sources().map((s) => (s.notebookId === notebookId ? { ...s, checked } : s)));
  };

  const addFilesToNotebook = (
    notebookId: string | null,
    files: { name?: string; path?: string; mime?: string; size: number }[],
  ) => {
    const added: NotebookSource[] = files.map((file) => {
      const kind = inferSourceKind(file.mime, file.name);
      const kb = Math.max(1, Math.round(file.size / 1024));
      return {
        id: `src-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        notebookId,
        title: file.name ?? "未命名文献",
        kind,
        meta: `${file.mime || kind.toUpperCase()} · ${kb} KB`,
        excerpt: `本地导入文件（${file.path ?? file.name ?? "本地路径"}），可点击阅读并参与上下文探究。`,
        overview: [`本地导入文献：${file.name ?? "未命名文献"}`],
        sections: [{ id: `sec-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`, heading: "导入内容", body: `文件路径：${file.path ?? file.name ?? "本地文件"}。可在阅读态摘录灵感或直接带入探究。` }],
        checked: true,
        addedAt: nowTime(),
      };
    });
    sources.set([...added, ...sources()]);
    toastManager.success("已导入文献", `${added.length} 份资料`);
  };

  const addTextSourceToNotebook = (
    notebookId: string | null,
    input: { title: string; kind: SourceKind; excerpt: string },
  ) => {
    const src: NotebookSource = {
      id: `src-${Date.now()}`,
      notebookId,
      title: input.title,
      kind: input.kind,
      meta: `${input.kind.toUpperCase()} · 手动录入`,
      excerpt: input.excerpt,
      overview: [input.excerpt.slice(0, 72)],
      sections: [{ id: `sec-${Date.now()}`, heading: input.title, body: input.excerpt }],
      checked: true,
      addedAt: nowTime(),
    };
    sources.set([src, ...sources()]);
    toastManager.success("已添加文献", src.title);
  };

  const assignOrCopySource = (source: NotebookSource, targetNotebookId: string) => {
    if (source.notebookId === null) {
      sources.set(sources().map((s) => (s.id === source.id ? { ...s, notebookId: targetNotebookId } : s)));
      const nbName = notebooks().find((n) => n.id === targetNotebookId)?.title ?? "书籍";
      toastManager.success("已归入书籍", `${source.title} → 《${nbName}》`);
      return;
    }
    const copy: NotebookSource = {
      ...source,
      id: `src-${Date.now()}`,
      notebookId: targetNotebookId,
      checked: true,
      addedAt: nowTime(),
    };
    sources.set([copy, ...sources()]);
    const nbName = notebooks().find((n) => n.id === targetNotebookId)?.title ?? "当前书籍";
    toastManager.success("已引用到书籍", `${source.title} → 《${nbName}》`);
  };

  const removeSource = (id: string) => {
    sources.set(sources().filter((s) => s.id !== id));
    toastManager.info("已移除文献", "仅从当前列表移除");
  };

  const appendMessage = (msg: NotebookMessage) => messages.set([...messages(), msg]);
  const replaceMessage = (id: string, patch: Partial<NotebookMessage>) => {
    messages.set(messages().map((m) => (m.id === id ? { ...m, ...patch } : m)));
  };

  const addArtifact = (artifact: StudioArtifact) => artifacts.set([artifact, ...artifacts()]);
  const updateArtifact = (artifact: StudioArtifact) => {
    artifacts.set(artifacts().map((a) => (a.id === artifact.id ? artifact : a)));
  };

  const saveIdea = (
    notebookId: string | null,
    input: { title: string; content: string; sourceTitle?: string },
  ) => {
    const idea: KnowledgeIdea = {
      id: `idea-${Date.now()}`,
      notebookId,
      title: input.title || "研究灵感",
      content: input.content,
      sourceTitle: input.sourceTitle,
      tags: [notebookId ? "书内沉淀" : "未归书"],
      updatedAt: nowTime(),
    };
    ideas.set([idea, ...ideas()]);
    toastManager.success("已存为灵感", idea.title);
  };

  const saveTodo = (
    notebookId: string | null,
    input: { title: string; detail: string; tag?: string },
  ) => {
    const todo: ResearchTodo = {
      id: `t-${Date.now()}`,
      notebookId,
      title: input.title || "跟进研究问题",
      detail: input.detail,
      status: "planned",
      tag: input.tag ?? "精读",
      owner: "Casey",
    };
    todos.set([todo, ...todos()]);
    toastManager.success("已加入待办", todo.title);
  };

  const moveTodo = (id: string, status: TodoStatus) => {
    const item = todos().find((t) => t.id === id);
    if (!item || item.status === status) return;
    todos.set(todos().map((t) => (t.id === id ? { ...t, status } : t)));
  };

  const promoteIdeaToSource = (idea: KnowledgeIdea) => {
    const targetNb = idea.notebookId ?? activeNotebookId();
    addTextSourceToNotebook(targetNb, {
      title: idea.title,
      kind: "note",
      excerpt: idea.content,
    });
    openBook(targetNb, "read");
  };

  const activeSession = (): BookSession => {
    const v = view();
    if (v.kind === "notebook") {
      const hit = sessions().find((s) => s.id === v.sessionId);
      if (hit) return hit;
    }
    return ensureSession(activeNotebook().id);
  };

  const paletteItems = computed((): CommandEntryItem[] => [
    { id: "explore", label: "探索主页", description: "输入新主题自动建书", icon: "compass", group: "全局" },
    { id: "page:todo", label: "待办总览", description: `${todos().length} 项计划`, icon: "list-checks", group: "全局" },
    { id: "page:library", label: "资源库总览", description: `${sources().length} 份文献`, icon: "folder-open", group: "全局" },
    { id: "page:idea", label: "灵感总览", description: `${ideas().length} 张卡片`, icon: "lightbulb", group: "全局" },
    ...notebooks().map((nb) => ({
      id: `notebook:${nb.id}`,
      label: nb.title,
      description: `${sources().filter((s) => s.notebookId === nb.id).length} 份文献`,
      icon: nb.icon,
      group: "书架",
    })),
    ...sessions().map((ses) => ({
      id: `session:${ses.notebookId}:${ses.id}`,
      label: ses.title,
      description: notebooks().find((n) => n.id === ses.notebookId)?.title ?? "历史会话",
      icon: "message-circle",
      group: "历史会话",
    })),
  ]);

  const onPaletteSelect = (id: string) => {
    if (id === "explore") openExplore();
    else if (id.startsWith("page:")) openPage(id.slice(5) as PageId);
    else if (id.startsWith("notebook:")) openBook(id.slice(9), "read");
    else if (id.startsWith("session:")) {
      const [, nbId, sesId] = id.split(":");
      if (nbId && sesId) openSession(nbId, sesId);
    }
  };

  const openTodoCount = () => todos().filter((t) => t.status !== "done").length;
  const activePageId = (): PageId | null => {
    const v = view();
    return v.kind === "page" ? v.id : null;
  };

  return (
    <Dialog open={newNbOpen()} onOpenChange={(open) => { if (!open) newNbOpen.set(false); }}>
      <SidebarProvider>
        <WorkspaceSidebar
          view={view()}
          space={spaceOf()}
          spaces={SPACES}
          notebooks={notebooks()}
          expandedBooks={expandedBooks()}
          sessionsOf={sessionsOf}
          todoCount={openTodoCount()}
          totalSources={sources().length}
          ideaCount={ideas().length}
          onExplore={openExplore}
          onPage={openPage}
          onOpenBook={(id) => openBook(id, "read")}
          onToggleFold={toggleBookFold}
          onOpenSession={openSession}
          onNewSession={createSessionInBook}
          onNewNotebook={() => newNbOpen.set(true)}
          onSwitchSpace={switchSpace}
          onSearch={() => paletteOpen.set(true)}
        />
        <SidebarInset class={cn("min-h-0 flex-1", props.class)}>
          {view().kind === "explore" ? (
            <ExploreHomePage
              notebooks={notebooks()}
              statsOf={(nbId) => ({
                sources: sources().filter((s) => s.notebookId === nbId).length,
                sessions: sessions().filter((s) => s.notebookId === nbId).length,
                artifacts: artifacts().filter((a) => a.notebookId === nbId).length,
              })}
              onCreateFromTopic={(topic, files) => createBookWithStarter(topic, "", "book-open", files)}
              onOpenBook={(id) => openBook(id, "read")}
              onOpenSearch={() => paletteOpen.set(true)}
            />
          ) : view().kind === "notebook" ? (
            <StudioApp
              notebook={activeNotebook()}
              session={activeSession()}
              mode={(view() as { kind: "notebook"; mode: "read" | "explore" }).mode}
              onModeChange={(mode) => {
                const cur = view();
                if (cur.kind === "notebook") view.set({ ...cur, mode });
              }}
              sources={sources().filter((s) => s.notebookId === activeNotebook().id)}
              ideas={ideas().filter((i) => i.notebookId === activeNotebook().id)}
              todos={todos().filter((t) => t.notebookId === activeNotebook().id)}
              messages={messages().filter((m) => m.sessionId === activeSession().id)}
              artifacts={artifacts().filter((a) => a.notebookId === activeNotebook().id)}
              onToggleSource={toggleSource}
              onToggleAllSources={(checked) => toggleAllSources(activeNotebook().id, checked)}
              onAddFiles={(files) => addFilesToNotebook(activeNotebook().id, files)}
              onAddTextSource={(input) => addTextSourceToNotebook(activeNotebook().id, input)}
              onRemoveSource={removeSource}
              onAppendMessage={appendMessage}
              onReplaceMessage={replaceMessage}
              onAddArtifact={addArtifact}
              onUpdateArtifact={updateArtifact}
              onSaveIdea={(input) => saveIdea(activeNotebook().id, input)}
              onPromoteIdea={promoteIdeaToSource}
              onSaveTodo={(input) => saveTodo(activeNotebook().id, input)}
              onMoveTodo={moveTodo}
              onNewSession={() => createSessionInBook(activeNotebook().id)}
              onOpenSearch={() => paletteOpen.set(true)}
            />
          ) : activePageId() === "todo" ? (
            <TodoPage
              todos={todos()}
              notebooks={notebooks()}
              activeNotebookId={activeNotebookId()}
              onMove={moveTodo}
              onSave={(next) => {
                todos.set(todos().map((t) => (t.id === next.id ? next : t)));
                toastManager.success("计划已更新", next.title);
              }}
              onDelete={(id) => {
                todos.set(todos().filter((t) => t.id !== id));
                toastManager.info("已删除计划", "已从待办看板移除");
              }}
              onAdd={(todo) => todos.set([...todos(), todo])}
              onOpenNotebook={(id) => openBook(id, "read")}
            />
          ) : activePageId() === "library" ? (
            <LibraryPage
              sources={sources()}
              notebooks={notebooks()}
              activeNotebookId={activeNotebookId()}
              onAddFiles={addFilesToNotebook}
              onAddText={addTextSourceToNotebook}
              onAssignToNotebook={assignOrCopySource}
              onOpenNotebook={(id) => openBook(id, "read")}
            />
          ) : (
            <IdeaPage
              ideas={ideas()}
              notebooks={notebooks()}
              activeNotebookId={activeNotebookId()}
              onAdd={(idea) => {
                ideas.set([idea, ...ideas()]);
                toastManager.success("已新建知识卡片", idea.title);
              }}
              onSave={(next) => {
                ideas.set(ideas().map((i) => (i.id === next.id ? next : i)));
                toastManager.success("卡片已更新", next.title);
              }}
              onDelete={(id) => {
                ideas.set(ideas().filter((i) => i.id !== id));
                toastManager.info("卡片已删除", "已从灵感库移除");
              }}
              onPromoteToSource={promoteIdeaToSource}
              onOpenNotebook={(id) => openBook(id, "read")}
            />
          )}
        </SidebarInset>

        <CommandPalette
          open={paletteOpen()}
          onOpenChange={(o) => paletteOpen.set(o)}
          items={paletteItems()}
          placeholder="搜索书籍、历史会话或页面…"
          shortcut={false}
          onSelect={onPaletteSelect}
        />
      </SidebarProvider>

      <DialogPopup>
        <DialogHeader>
          <DialogTitle>新建一本书</DialogTitle>
        </DialogHeader>
        <DialogPanel class="flex flex-col gap-3">
          <Input placeholder="书名，如：大模型评测方法论" value={newNbTitle()} onChange={(t) => newNbTitle.set(t)} />
          <Input placeholder="一句话主题简介（可选）" value={newNbSummary()} onChange={(t) => newNbSummary.set(t)} />
          <Select
            items={NOTEBOOK_ICONS}
            value={newNbIcon()}
            accessibilityLabel="选择书籍图标"
            onChange={(v) => newNbIcon.set(v ?? "book-open")}
          />
        </DialogPanel>
        <DialogFooter>
          <DialogClose size="sm" variant="outline">取消</DialogClose>
          <Button size="sm" onPress={submitNewBookDialog}>创建并翻开</Button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}

function WorkspaceSidebar(props: {
  view: WorkspaceView;
  space: (typeof SPACES)[number];
  spaces: (typeof SPACES)[number][];
  notebooks: Notebook[];
  expandedBooks: Record<string, boolean>;
  sessionsOf: (nbId: string) => BookSession[];
  todoCount: number;
  totalSources: number;
  ideaCount: number;
  onExplore: () => void;
  onPage: (id: PageId) => void;
  onOpenBook: (id: string) => void;
  onToggleFold: (id: string) => void;
  onOpenSession: (nbId: string, sessionId: string) => void;
  onNewSession: (nbId: string) => void;
  onNewNotebook: () => void;
  onSwitchSpace: (id: string) => void;
  onSearch: () => void;
}) {
  const { collapsed } = useSidebar();
  return (
    <Sidebar collapsible="icon">
      <SidebarHeader>
        <View class="flex flex-row items-center gap-2 px-2 py-1">
          {collapsed() ? null : (
            <Menu
              placement="bottom"
              align="start"
              popupClass="w-56"
              accessibilityLabel="切换空间"
              trigger={
                <ButtonFace variant="ghost" class="min-w-0 flex-1 justify-start gap-2 px-1.5">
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
          )}
          <Button size="icon-sm" variant="ghost" accessibilityLabel="搜索" onPress={props.onSearch}>
            <Icon name="search" size={16} color={token("sidebar-foreground")} />
          </Button>
          <SidebarTrigger />
        </View>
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
              <Button size="icon-xs" variant="ghost" accessibilityLabel="新建书籍" onPress={props.onNewNotebook}>
                <Icon name="plus" size={13} color={token("sidebar-foreground")} />
              </Button>
            )}
          </View>
          <SidebarGroupContent>
            <SidebarMenu>
              <Each of={props.notebooks} key={(nb) => nb.id}>
                {(nb) => {
                  const expanded = () => Boolean(props.expandedBooks[nb().id]);
                  const bookSessions = () => props.sessionsOf(nb().id);
                  const isBookActive = () => props.view.kind === "notebook" && props.view.id === nb().id;
                  return (
                    <View class="flex flex-col gap-0.5">
                      <SidebarMenuItem>
                        {collapsed() ? null : (
                          <Button
                            size="icon-xs"
                            variant="ghost"
                            accessibilityLabel={`展开或折叠 ${nb().title}`}
                            onPress={() => props.onToggleFold(nb().id)}
                          >
                            <Icon
                              name={expanded() ? "chevron-down" : "chevron-right"}
                              size={12}
                              color={token("sidebar-foreground")}
                            />
                          </Button>
                        )}
                        <SidebarMenuButton
                          icon={nb().icon}
                          label={nb().title}
                          isActive={isBookActive()}
                          onPress={() => props.onOpenBook(nb().id)}
                        />
                        {collapsed() ? null : (
                          <SidebarMenuAction
                            icon="circle-plus"
                            onPress={() => props.onNewSession(nb().id)}
                          />
                        )}
                      </SidebarMenuItem>
                      {!collapsed() && expanded() ? (
                        <View class="flex flex-col gap-0.5 pl-6">
                          {bookSessions().map((ses) => (
                            <SidebarMenuItem>
                              <SidebarMenuButton
                                icon="message-circle"
                                label={ses.title}
                                isActive={
                                  props.view.kind === "notebook"
                                  && props.view.id === nb().id
                                  && props.view.sessionId === ses.id
                                  && props.view.mode === "explore"
                                }
                                onPress={() => props.onOpenSession(nb().id, ses.id)}
                              />
                            </SidebarMenuItem>
                          ))}
                        </View>
                      ) : null}
                    </View>
                  );
                }}
              </Each>
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>
      <SidebarFooter>
        <SidebarUserMenu name="Casey" subtitle="casey@pally.app">
          <MenuItem icon="user" onSelect={() => toastManager.info("个人资料", "演示：未接真实账户体系")}>个人资料</MenuItem>
          <MenuItem icon="settings" onSelect={() => toastManager.info("设置", "演示：未接真实设置")}>设置</MenuItem>
          <MenuSeparator />
          <MenuItem icon="log-out" variant="destructive" onSelect={() => toastManager.info("退出登录", "演示：未结束真实会话")}>退出登录</MenuItem>
        </SidebarUserMenu>
      </SidebarFooter>
    </Sidebar>
  );
}
