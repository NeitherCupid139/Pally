// [INPUT]: 依赖 nsgo 的 computed/Each/signal/Text/token/View，依赖 ../components/ui 的 Button/ButtonFace/CommandPalette/Dialog/Icon/Input/Menu/Select/Sidebar/Textarea/toast，依赖 ./BookshelfPage、./ExploreHomePage、./studio/StudioApp、./studio/data、./studio/types、./TodoPage、./IdeaPage、./LibraryPage
// [OUTPUT]: 导出 ChatApp 书籍研究工作区
// [POS]: 应用根工作区壳。最左轻侧栏顶区为无约束全局入口（探索主页/待办/资源库/灵感），下区为书籍书架（每本书下直接展开具体章节目录，顶部右侧可进独立「全部书籍」页切换网格/列表模式）；翻开书籍进入「左悬浮历史会话 · 中正面富媒体正文与悬浮输入框 · 右按需探究与生成物」工作台。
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
import {
  INITIAL_ARTIFACTS,
  INITIAL_CHAPTERS,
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
  BookChapter,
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

type PageId = "todo" | "library" | "idea" | "books";
type WorkspaceView =
  | { kind: "explore" }
  | { kind: "notebook"; id: string; sessionId: string; chapterId: string | null }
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
  const chapters = signal<BookChapter[]>(INITIAL_CHAPTERS);
  const sessions = signal<BookSession[]>(INITIAL_SESSIONS);
  const sources = signal<NotebookSource[]>(INITIAL_SOURCES);
  const messages = signal<NotebookMessage[]>(INITIAL_MESSAGES);
  const artifacts = signal<StudioArtifact[]>(INITIAL_ARTIFACTS);
  const ideas = signal<KnowledgeIdea[]>(INITIAL_IDEAS);
  const todos = signal<ResearchTodo[]>(INITIAL_TODOS);

  const lastNotebookId = signal(INITIAL_NOTEBOOKS[0].id);
  const view = signal<WorkspaceView>({ kind: "explore" });
  const expandedBooks = signal<string[]>([INITIAL_NOTEBOOKS[0].id]);
  const paletteOpen = signal(false);
  const newNbOpen = signal(false);
  const newNbTitle = signal("");
  const newNbSummary = signal("");
  const newNbIcon = signal("book-open");
  const newChBookId = signal<string | null>(null);
  const newChTitle = signal("");
  const newChSummary = signal("");
  const newChBody = signal("");

  const spaceOf = () => SPACES.find((s) => s.id === spaceId()) ?? SPACES[0];
  const activeNotebookId = () => (view().kind === "notebook" ? (view() as { kind: "notebook"; id: string }).id : lastNotebookId());
  const activeNotebook = () =>
    notebooks().find((n) => n.id === activeNotebookId()) ?? notebooks()[0];
  const activeChapterIdOfView = (): string | null => {
    const v = view();
    return v.kind === "notebook" ? v.chapterId : null;
  };

  const chaptersOf = (nbId: string) => chapters().filter((c) => c.notebookId === nbId);
  const sessionsOf = (nbId: string) => sessions().filter((s) => s.notebookId === nbId);

  const ensureExpanded = (nbId: string) => {
    if (!expandedBooks().includes(nbId)) {
      expandedBooks.set([...expandedBooks(), nbId]);
    }
  };

  const toggleBookExpand = (nbId: string) => {
    const cur = expandedBooks();
    if (cur.includes(nbId)) expandedBooks.set(cur.filter((id) => id !== nbId));
    else expandedBooks.set([...cur, nbId]);
  };

  const ensureSession = (nbId: string): BookSession => {
    const existing = sessionsOf(nbId)[0];
    if (existing) return existing;
    const created: BookSession = {
      id: `ses-${Date.now()}`,
      notebookId: nbId,
      title: "书内探究",
      updatedAt: nowTime(),
    };
    sessions.set([created, ...sessions()]);
    return created;
  };

  const openBook = (nbId: string) => {
    const v = view();
    if (v.kind === "notebook" && v.id === nbId) {
      toggleBookExpand(nbId);
      return;
    }
    const ses = ensureSession(nbId);
    const firstCh = chaptersOf(nbId)[0]?.id ?? null;
    lastNotebookId.set(nbId);
    ensureExpanded(nbId);
    view.set({ kind: "notebook", id: nbId, sessionId: ses.id, chapterId: firstCh });
  };

  const openChapter = (nbId: string, chapterId: string) => {
    const v = view();
    const sesId = v.kind === "notebook" && v.id === nbId ? v.sessionId : ensureSession(nbId).id;
    lastNotebookId.set(nbId);
    ensureExpanded(nbId);
    view.set({ kind: "notebook", id: nbId, sessionId: sesId, chapterId });
  };

  const selectSession = (sessionId: string) => {
    const v = view();
    if (v.kind !== "notebook") return;
    view.set({ ...v, sessionId });
  };

  const createSession = (nbId: string, title: string) => {
    const created: BookSession = {
      id: `ses-${Date.now()}`,
      notebookId: nbId,
      title: title.trim() || "新会话",
      updatedAt: nowTime(),
    };
    sessions.set([created, ...sessions()]);
    const v = view();
    const chapterId = v.kind === "notebook" && v.id === nbId ? v.chapterId : (chaptersOf(nbId)[0]?.id ?? null);
    view.set({ kind: "notebook", id: nbId, sessionId: created.id, chapterId });
    toastManager.success("已新建会话", created.title);
  };

  const submitNewChapterDialog = () => {
    const nbId = newChBookId();
    const cleanTitle = newChTitle().trim();
    if (!nbId || !cleanTitle) {
      toastManager.error("章节标题不能为空", "请填写章节名称");
      return;
    }
    const created: BookChapter = {
      id: `ch-${Date.now()}`,
      notebookId: nbId,
      title: cleanTitle,
      summary: newChSummary().trim() || "新建书籍文稿章节",
      content: newChBody().trim() || `## ${cleanTitle}\n在这里开始撰写本节正文，也可在下方悬浮输入框随时向 AI 提问或生成配图与讲解。`,
      updatedAt: nowTime(),
    };
    chapters.set([...chapters(), created]);
    newChTitle.set("");
    newChSummary.set("");
    newChBody.set("");
    newChBookId.set(null);
    openChapter(nbId, created.id);
    toastManager.success("已新增章节", created.title);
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
      summary: summary || `围绕《${title}》组织目录章节，并通过右侧探究持续沉淀文稿、PPT 与音视频。`,
      prompts: [
        `先梳理《${title}》最核心的 3 个主题方向`,
        `帮我生成一份《${title}》导读 PPT`,
        `基于当前章节制作一段双人播客`,
      ],
      updatedAt: nowTime(),
    };
    const starterChapter: BookChapter = {
      id: `ch-start-${Date.now()}`,
      notebookId: nbId,
      title: `第 1 章 · ${title}导览`,
      summary: "自动生成的开篇文稿章节",
      content: `## 本书定位\n${nb.summary}\n\n## 阅读与互动\n- 左侧书架各书下方展开具体章节目录，点击即可切换阅读\n- 书内左上角按钮可悬浮打开历史会话（Session）筛选与切换\n- 下方悬浮输入框可直接提问、语音开口评分或生成 PPT、播客与视频`,
      updatedAt: nowTime(),
    };
    const fileSources: NotebookSource[] = initialFiles.map((file) => {
      const kind = inferSourceKind(file.mime, file.name);
      const kb = Math.max(1, Math.round(file.size / 1024));
      return {
        id: `src-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        notebookId: nbId,
        title: file.name ?? "未命名资料",
        kind,
        meta: `${file.mime || kind.toUpperCase()} · ${kb} KB`,
        excerpt: `本地导入文件（${file.path ?? file.name ?? "本地路径"}），已关联到《${title}》。`,
        overview: [`本地导入资料：${file.name ?? "未命名资料"}`],
        sections: [{ id: `sec-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`, heading: "资料摘要", body: `已关联本地文件 ${file.path ?? file.name ?? ""}。` }],
        checked: true,
        addedAt: nowTime(),
      };
    });
    const firstSession: BookSession = {
      id: `ses-${Date.now()}`,
      notebookId: nbId,
      title: "书内探究",
      updatedAt: nowTime(),
    };

    notebooks.set([nb, ...notebooks()]);
    chapters.set([starterChapter, ...chapters()]);
    if (fileSources.length > 0) sources.set([...fileSources, ...sources()]);
    sessions.set([firstSession, ...sessions()]);
    lastNotebookId.set(nbId);
    ensureExpanded(nbId);
    view.set({ kind: "notebook", id: nbId, sessionId: firstSession.id, chapterId: starterChapter.id });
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
        title: file.name ?? "未命名资料",
        kind,
        meta: `${file.mime || kind.toUpperCase()} · ${kb} KB`,
        excerpt: `本地导入文件（${file.path ?? file.name ?? "本地路径"}）。`,
        overview: [`本地导入资料：${file.name ?? "未命名资料"}`],
        sections: [{ id: `sec-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`, heading: "导入内容", body: `文件路径：${file.path ?? file.name ?? "本地文件"}。` }],
        checked: true,
        addedAt: nowTime(),
      };
    });
    sources.set([...added, ...sources()]);
    toastManager.success("已导入资料", `${added.length} 份文件`);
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
    toastManager.success("已添加资料", src.title);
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

  const appendMessage = (msg: NotebookMessage) => messages.set([...messages(), msg]);
  const replaceMessage = (id: string, patch: Partial<NotebookMessage>) => {
    messages.set(messages().map((m) => (m.id === id ? { ...m, ...patch } : m)));
  };

  const addChapter = (chapter: BookChapter) => chapters.set([...chapters(), chapter]);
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
      title: input.title || "跟进事项",
      detail: input.detail,
      status: "planned",
      tag: input.tag ?? "书籍",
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

  const promoteIdeaToChapter = (idea: KnowledgeIdea) => {
    const targetNb = idea.notebookId ?? activeNotebookId();
    const chapter: BookChapter = {
      id: `ch-idea-${Date.now()}`,
      notebookId: targetNb,
      title: idea.title,
      summary: "由灵感卡片转入本书目录",
      content: `## 灵感原文\n${idea.content}`,
      updatedAt: nowTime(),
    };
    addChapter(chapter);
    openChapter(targetNb, chapter.id);
    toastManager.success("已加入书籍目录", idea.title);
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
    { id: "page:books", label: "全部书籍", description: `${notebooks().length} 本书 · 网格 / 列表视图`, icon: "layout-grid", group: "全局" },
    { id: "page:todo", label: "待办总览", description: `${todos().length} 项计划`, icon: "list-checks", group: "全局" },
    { id: "page:library", label: "资源库总览", description: `${sources().length} 份资料`, icon: "folder-open", group: "全局" },
    { id: "page:idea", label: "灵感总览", description: `${ideas().length} 张卡片`, icon: "lightbulb", group: "全局" },
    ...notebooks().map((nb) => ({
      id: `notebook:${nb.id}`,
      label: nb.title,
      description: `${chapters().filter((c) => c.notebookId === nb.id).length} 篇章节`,
      icon: nb.icon,
      group: "书架",
    })),
  ]);

  const onPaletteSelect = (id: string) => {
    if (id === "explore") openExplore();
    else if (id.startsWith("page:")) openPage(id.slice(5) as PageId);
    else if (id.startsWith("notebook:")) openBook(id.slice(9));
  };

  const openTodoCount = () => todos().filter((t) => t.status !== "done").length;
  const activePageId = (): PageId | null => {
    const v = view();
    return v.kind === "page" ? v.id : null;
  };

  return (
    <Dialog
      open={newNbOpen()}
      onOpenChange={(open) => { if (!open) newNbOpen.set(false); }}
      class={cn("flex min-h-0 flex-1 flex-col", props.class)}
    >
      <SidebarProvider>
        <WorkspaceSidebar
          view={view()}
          space={spaceOf()}
          spaces={SPACES}
          notebooks={notebooks()}
          chaptersOf={chaptersOf}
          activeChapterId={activeChapterIdOfView()}
          expandedBooks={expandedBooks()}
          todoCount={openTodoCount()}
          totalSources={sources().length}
          ideaCount={ideas().length}
          onExplore={openExplore}
          onPage={openPage}
          onOpenBook={openBook}
          onOpenChapter={openChapter}
          onRequestAddChapter={(nbId) => newChBookId.set(nbId)}
          onNewNotebook={() => newNbOpen.set(true)}
          onSwitchSpace={switchSpace}
          onSearch={() => paletteOpen.set(true)}
        />
        <SidebarInset class="min-h-0 flex-1">
          {view().kind === "explore" ? (
            <ExploreHomePage
              notebooks={notebooks()}
              statsOf={(nbId) => ({
                sources: chapters().filter((c) => c.notebookId === nbId).length,
                sessions: sessions().filter((s) => s.notebookId === nbId).length,
                artifacts: artifacts().filter((a) => a.notebookId === nbId).length,
              })}
              onCreateFromTopic={(topic, files) => createBookWithStarter(topic, "", "book-open", files)}
              onOpenBook={openBook}
              onOpenSearch={() => paletteOpen.set(true)}
            />
          ) : view().kind === "notebook" ? (
            <StudioApp
              notebook={activeNotebook()}
              session={activeSession()}
              sessions={sessionsOf(activeNotebook().id)}
              chapters={chaptersOf(activeNotebook().id)}
              activeChapterId={activeChapterIdOfView()}
              messages={messages().filter((m) => m.sessionId === activeSession().id)}
              allBookMessages={messages().filter((m) => m.notebookId === activeNotebook().id)}
              artifacts={artifacts().filter((a) => a.notebookId === activeNotebook().id)}
              onSelectSession={selectSession}
              onCreateSession={(title) => createSession(activeNotebook().id, title)}
              onAddFiles={(files) => addFilesToNotebook(activeNotebook().id, files)}
              onAppendMessage={appendMessage}
              onReplaceMessage={replaceMessage}
              onAddArtifact={addArtifact}
              onUpdateArtifact={updateArtifact}
              onSaveIdea={(input) => saveIdea(activeNotebook().id, input)}
              onSaveTodo={(input) => saveTodo(activeNotebook().id, input)}
              onOpenSearch={() => paletteOpen.set(true)}
            />
          ) : activePageId() === "books" ? (
            <BookshelfPage
              notebooks={notebooks()}
              chaptersOf={chaptersOf}
              sessionCountOf={(nbId) => sessionsOf(nbId).length}
              artifactCountOf={(nbId) => artifacts().filter((a) => a.notebookId === nbId).length}
              onOpenBook={openBook}
              onOpenChapter={openChapter}
              onNewNotebook={() => newNbOpen.set(true)}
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
              onOpenNotebook={openBook}
            />
          ) : activePageId() === "library" ? (
            <LibraryPage
              sources={sources()}
              notebooks={notebooks()}
              activeNotebookId={activeNotebookId()}
              onAddFiles={addFilesToNotebook}
              onAddText={addTextSourceToNotebook}
              onAssignToNotebook={assignOrCopySource}
              onOpenNotebook={openBook}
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
              onPromoteToSource={promoteIdeaToChapter}
              onOpenNotebook={openBook}
            />
          )}
        </SidebarInset>

        <CommandPalette
          open={paletteOpen()}
          onOpenChange={(o) => paletteOpen.set(o)}
          items={paletteItems()}
          placeholder="搜索书籍或页面…"
          shortcut={false}
          onSelect={onPaletteSelect}
        />
      </SidebarProvider>

      <DialogPopup>
        <DialogHeader>
          <DialogTitle>新建一本书</DialogTitle>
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
        </DialogPanel>
        <DialogFooter>
          <DialogClose size="sm" variant="outline">取消</DialogClose>
          <Button size="sm" onPress={submitNewBookDialog}>创建并翻开</Button>
        </DialogFooter>
      </DialogPopup>

      <Dialog
        open={newChBookId() !== null}
        onOpenChange={(open) => { if (!open) newChBookId.set(null); }}
      >
        <DialogPopup>
          <DialogHeader>
            <DialogTitle>新增章节文稿</DialogTitle>
          </DialogHeader>
          <DialogPanel class="flex flex-col gap-3">
            <Input placeholder="章节标题，如：第 4 节 · 酒店入住办理" value={newChTitle()} onChange={(t) => newChTitle.set(t)} />
            <Input placeholder="一句话简介（可选）" value={newChSummary()} onChange={(t) => newChSummary.set(t)} />
            <Textarea placeholder="正文内容（支持 ## 小节标题与 - 列表）" value={newChBody()} onChange={(t) => newChBody.set(t)} />
          </DialogPanel>
          <DialogFooter>
            <DialogClose size="sm" variant="outline">取消</DialogClose>
            <Button size="sm" onPress={submitNewChapterDialog}>加入目录</Button>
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
          <MenuItem icon="user" onSelect={() => toastManager.info("个人资料", "演示：未接真实账户体系")}>个人资料</MenuItem>
          <MenuItem icon="settings" onSelect={() => toastManager.info("设置", "演示：未接真实设置")}>设置</MenuItem>
          <MenuSeparator />
          <MenuItem icon="log-out" variant="destructive" onSelect={() => toastManager.info("退出登录", "演示：未结束真实会话")}>退出登录</MenuItem>
        </SidebarUserMenu>
      </SidebarFooter>
    </Sidebar>
  );
}
