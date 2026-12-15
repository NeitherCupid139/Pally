// [INPUT]: 依赖 nsgo 的 colorScheme/computed/Each/effect/setColorScheme/signal/Text/token/View，依赖 ../components/ui 的 Button/ButtonFace/CommandPalette/Dialog/Icon/Input/Menu/Select/Sidebar/Textarea/toast，依赖 ./BookshelfPage、./ExploreHomePage、./ReviewPage、./studio/StudioApp、./studio/data、./studio/study、./studio/types、./TodoPage、./IdeaPage、./LibraryPage
// [OUTPUT]: 导出 ChatApp 书籍研究工作区
// [POS]: 应用根工作区壳。最左轻侧栏含全局入口（探索/复习/待办/资源库/灵感）与书架章节树；内置托管目录 SQLite+.mdx 自动读写、右侧页边批注状态、FSRS 复习队列与每日系统提醒调度。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { colorScheme, computed, effect, setColorScheme, signal, Text, token, View } from "nsgo";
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
import {
  createInitialAnnotations,
  createInitialReviewCards,
  DEFAULT_STUDY_SETTINGS,
  isCardDue,
  loadManagedWorkspace,
  saveManagedWorkspace,
  syncReviewReminder,
} from "./studio/study";
import type {
  BookChapter,
  BookSession,
  KnowledgeIdea,
  MarginAnnotation,
  Notebook,
  NotebookMessage,
  NotebookSource,
  ResearchTodo,
  ReviewCard,
  SourceKind,
  StudioArtifact,
  StudySettings,
  TodoStatus,
} from "./studio/types";
import { TodoPage } from "./TodoPage";

type PageId = "review" | "todo" | "library" | "idea" | "books";
type WorkspaceView =
  | { kind: "explore" }
  | { kind: "notebook"; id: string; sessionId: string; chapterId: string | null; artifactId?: string | null }
  | { kind: "page"; id: PageId };

const SPACES = [
  { id: "all", name: "全部书房", icon: "book-open" },
  { id: "research", name: "深度研读", icon: "globe" },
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
  const annotations = signal<MarginAnnotation[]>(createInitialAnnotations());
  const reviewCards = signal<ReviewCard[]>(createInitialReviewCards());
  const studySettings = signal<StudySettings>(DEFAULT_STUDY_SETTINGS);
  const hydrated = signal(false);

  void loadManagedWorkspace().then((saved) => {
    if (saved) {
      if (saved.notebooks?.length) notebooks.set(saved.notebooks);
      if (saved.chapters?.length) chapters.set(saved.chapters);
      if (saved.sessions?.length) sessions.set(saved.sessions);
      if (saved.sources) sources.set(saved.sources);
      if (saved.messages) messages.set(saved.messages);
      if (saved.artifacts) artifacts.set(saved.artifacts);
      if (saved.ideas) ideas.set(saved.ideas);
      if (saved.todos) todos.set(saved.todos);
      if (saved.annotations) annotations.set(saved.annotations);
      if (saved.reviewCards) reviewCards.set(saved.reviewCards);
      if (saved.studySettings) studySettings.set(saved.studySettings);
    }
    hydrated.set(true);
    const due = reviewCards().filter((c) => isCardDue(c)).length;
    void syncReviewReminder(studySettings(), due);
  });

  effect(() => {
    if (!hydrated()) return;
    const payload = {
      notebooks: notebooks(),
      chapters: chapters(),
      sessions: sessions(),
      sources: sources(),
      messages: messages(),
      artifacts: artifacts(),
      ideas: ideas(),
      todos: todos(),
      annotations: annotations(),
      reviewCards: reviewCards(),
      studySettings: studySettings(),
    };
    const timer = setTimeout(() => {
      void saveManagedWorkspace(payload);
    }, 500);
    return () => clearTimeout(timer);
  });

  const defaultBackend = signal("pi");
  const defaultVoiceLang = signal<"en-US" | "zh-CN">("zh-CN");
  const settingsOpen = signal(false);

  const lastNotebookId = signal(INITIAL_NOTEBOOKS[0].id);
  const view = signal<WorkspaceView>({ kind: "explore" });
  const expandedBooks = signal<string[]>([INITIAL_NOTEBOOKS[0].id]);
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

  const spaceOf = () => SPACES.find((s) => s.id === spaceId()) ?? SPACES[0];
  const visibleNotebooks = () => {
    const sid = spaceId();
    if (sid === "all") return notebooks();
    return notebooks().filter((n) => n.spaceId === sid);
  };
  const activeNotebookId = () => (view().kind === "notebook" ? (view() as { kind: "notebook"; id: string }).id : lastNotebookId());
  const activeNotebook = () =>
    notebooks().find((n) => n.id === activeNotebookId()) ?? notebooks()[0];
  const activeChapterIdOfView = (): string | null => {
    const v = view();
    return v.kind === "notebook" ? v.chapterId : null;
  };
  const activeArtifactIdOfView = (): string | null => {
    const v = view();
    return v.kind === "notebook" ? (v.artifactId ?? null) : null;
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

  const openBook = (nbId: string, artifactId?: string | null) => {
    const v = view();
    if (!artifactId && v.kind === "notebook" && v.id === nbId) {
      toggleBookExpand(nbId);
      return;
    }
    const ses = ensureSession(nbId);
    const firstCh = chaptersOf(nbId)[0]?.id ?? null;
    lastNotebookId.set(nbId);
    ensureExpanded(nbId);
    view.set({ kind: "notebook", id: nbId, sessionId: ses.id, chapterId: firstCh, artifactId: artifactId ?? null });
  };

  const openChapter = (nbId: string, chapterId: string) => {
    const v = view();
    const sesId = v.kind === "notebook" && v.id === nbId ? v.sessionId : ensureSession(nbId).id;
    lastNotebookId.set(nbId);
    ensureExpanded(nbId);
    view.set({ kind: "notebook", id: nbId, sessionId: sesId, chapterId, artifactId: null });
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
    view.set({ kind: "notebook", id: nbId, sessionId: created.id, chapterId, artifactId: null });
    toastManager.success("已新建会话", created.title);
  };

  const renameSession = (id: string, title: string) => {
    sessions.set(sessions().map((s) => (s.id === id ? { ...s, title, updatedAt: nowTime() } : s)));
    toastManager.success("会话已重命名", title);
  };

  const deleteSession = (id: string) => {
    const target = sessions().find((s) => s.id === id);
    if (!target) return;
    const remaining = sessions().filter((s) => s.id !== id);
    sessions.set(remaining);
    messages.set(messages().filter((m) => m.sessionId !== id));
    const v = view();
    if (v.kind === "notebook" && v.sessionId === id) {
      const next = remaining.find((s) => s.notebookId === target.notebookId);
      if (next) view.set({ ...v, sessionId: next.id });
    }
    toastManager.info("已删除会话", target.title);
  };

  const updateChapter = (next: BookChapter) => {
    chapters.set(chapters().map((c) => (c.id === next.id ? next : c)));
  };

  const deleteChapter = (chapterId: string) => {
    const target = chapters().find((c) => c.id === chapterId);
    if (!target) return;
    const nextList = chapters().filter((c) => c.id !== chapterId);
    chapters.set(nextList);
    const v = view();
    if (v.kind === "notebook" && v.chapterId === chapterId) {
      const fallback = nextList.find((c) => c.notebookId === target.notebookId)?.id ?? null;
      view.set({ ...v, chapterId: fallback });
    }
    toastManager.info("已删除章节", target.title);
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
    targetSpaceId?: string,
  ) => {
    const nbId = `nb-${Date.now()}`;
    const resolvedSpace = targetSpaceId ?? (spaceId() === "all" ? "research" : spaceId());
    const nb: Notebook = {
      id: nbId,
      title,
      icon,
      spaceId: resolvedSpace,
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
    view.set({ kind: "notebook", id: nbId, sessionId: firstSession.id, chapterId: starterChapter.id, artifactId: null });
    toastManager.success("已在书架建书", nb.title);
  };

  const openNewBookDialog = () => {
    editingBookId.set(null);
    newNbTitle.set("");
    newNbSummary.set("");
    newNbIcon.set("book-open");
    newNbSpace.set(spaceId() === "all" ? "research" : spaceId());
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
      notebooks.set(notebooks().map((n) => (
        n.id === id
          ? { ...n, title, summary: newNbSummary().trim() || n.summary, icon: newNbIcon() || n.icon, spaceId: newNbSpace(), updatedAt: nowTime() }
          : n
      )));
      toastManager.success("书籍已更新", title);
    } else {
      createBookWithStarter(title, newNbSummary().trim(), newNbIcon() || "book-open", [], newNbSpace());
    }
    editingBookId.set(null);
    bookDialogOpen.set(false);
  };

  const deleteEditingBook = () => {
    const id = editingBookId();
    if (!id) return;
    if (notebooks().length <= 1) {
      toastManager.info("保留最后一本书", "书架至少需要保留一本书籍");
      return;
    }
    const target = notebooks().find((n) => n.id === id);
    const remaining = notebooks().filter((n) => n.id !== id);
    notebooks.set(remaining);
    chapters.set(chapters().filter((c) => c.notebookId !== id));
    sessions.set(sessions().filter((s) => s.notebookId !== id));
    messages.set(messages().filter((m) => m.notebookId !== id));
    artifacts.set(artifacts().filter((a) => a.notebookId !== id));
    sources.set(sources().map((s) => (s.notebookId === id ? { ...s, notebookId: null } : s)));
    ideas.set(ideas().map((i) => (i.notebookId === id ? { ...i, notebookId: null } : i)));
    todos.set(todos().map((t) => (t.notebookId === id ? { ...t, notebookId: null } : t)));
    if (lastNotebookId() === id) lastNotebookId.set(remaining[0].id);
    const v = view();
    if (v.kind === "notebook" && v.id === id) view.set({ kind: "explore" });
    editingBookId.set(null);
    bookDialogOpen.set(false);
    toastManager.info("已删除书籍", target?.title ?? "书籍已移除");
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

  const toggleSourceChecked = (id: string) => {
    sources.set(sources().map((s) => (s.id === id ? { ...s, checked: !s.checked } : s)));
  };

  const updateSource = (next: NotebookSource) => {
    sources.set(sources().map((s) => (s.id === next.id ? next : s)));
    toastManager.success("资料已更新", next.title);
  };

  const deleteSource = (id: string) => {
    sources.set(sources().filter((s) => s.id !== id));
    toastManager.info("已移除资料", "已从资源库删除");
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
  const deleteArtifact = (id: string) => {
    const hit = artifacts().find((a) => a.id === id);
    artifacts.set(artifacts().filter((a) => a.id !== id));
    toastManager.info("已删除生成物", hit?.title ?? "已移除");
  };
  const promoteArtifactToChapter = (artifact: StudioArtifact) => {
    const created: BookChapter = {
      id: `ch-art-${Date.now()}`,
      notebookId: artifact.notebookId,
      title: artifact.title,
      summary: artifact.summary,
      content: artifact.content,
      updatedAt: nowTime(),
    };
    addChapter(created);
    openChapter(artifact.notebookId, created.id);
    toastManager.success("已转为本书章节", created.title);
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

  const paletteItems = computed((): CommandEntryItem[] => {
    const nbName = (id: string) => notebooks().find((n) => n.id === id)?.title ?? "书籍";
    return [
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
      ...chapters().map((ch) => ({
        id: `chapter:${ch.notebookId}:${ch.id}`,
        label: ch.title,
        description: `《${nbName(ch.notebookId)}》 · ${ch.summary}`,
        icon: "file-text",
        group: "章节",
      })),
      ...artifacts().map((art) => ({
        id: `artifact:${art.notebookId}:${art.id}`,
        label: art.title,
        description: `《${nbName(art.notebookId)}》 · ${art.summary}`,
        icon: "sparkles",
        group: "生成物",
      })),
      ...ideas().map((idea) => ({
        id: `idea:${idea.id}`,
        label: idea.title,
        description: idea.content.slice(0, 48),
        icon: "lightbulb",
        group: "灵感",
      })),
    ];
  });

  const onPaletteSelect = (id: string) => {
    if (id === "explore") openExplore();
    else if (id.startsWith("page:")) openPage(id.slice(5) as PageId);
    else if (id.startsWith("notebook:")) openBook(id.slice(9));
    else if (id.startsWith("chapter:")) {
      const [, nbId, chId] = id.split(":");
      if (nbId && chId) openChapter(nbId, chId);
    } else if (id.startsWith("artifact:")) {
      const [, nbId, artId] = id.split(":");
      if (nbId && artId) openBook(nbId, artId);
    } else if (id.startsWith("idea:")) {
      openPage("idea");
    }
  };

  const openTodoCount = () => todos().filter((t) => t.status !== "done").length;
  const dueReviewCount = () => reviewCards().filter((c) => isCardDue(c)).length;
  const bookDueCount = (nbId: string) => reviewCards().filter((c) => c.notebookId === nbId && isCardDue(c)).length;
  const activePageId = (): PageId | null => {
    const v = view();
    return v.kind === "page" ? v.id : null;
  };

  const addAnnotation = (ann: MarginAnnotation) => annotations.set([ann, ...annotations()]);
  const updateAnnotation = (id: string, updater: (prev: MarginAnnotation) => MarginAnnotation) => {
    annotations.set(annotations().map((a) => (a.id === id ? updater(a) : a)));
  };
  const deleteAnnotation = (id: string) => annotations.set(annotations().filter((a) => a.id !== id));
  const addReviewCards = (cards: ReviewCard[]) => {
    if (cards.length === 0) return;
    reviewCards.set([...cards, ...reviewCards()]);
  };
  const updateReviewCard = (next: ReviewCard) => {
    reviewCards.set(reviewCards().map((c) => (c.id === next.id ? next : c)));
  };
  const deleteReviewCard = (id: string) => {
    reviewCards.set(reviewCards().filter((c) => c.id !== id));
  };

  return (
    <Dialog
      open={bookDialogOpen()}
      onOpenChange={(open) => { if (!open) { bookDialogOpen.set(false); editingBookId.set(null); } }}
      class={cn("flex min-h-0 flex-1 flex-col", props.class)}
    >
      <SidebarProvider>
        <WorkspaceSidebar
          view={view()}
          space={spaceOf()}
          spaces={SPACES}
          notebooks={visibleNotebooks()}
          chaptersOf={chaptersOf}
          activeChapterId={activeChapterIdOfView()}
          expandedBooks={expandedBooks()}
          dueReviewCount={dueReviewCount()}
          todoCount={openTodoCount()}
          totalSources={sources().length}
          ideaCount={ideas().length}
          onExplore={openExplore}
          onPage={openPage}
          onOpenBook={(id) => openBook(id)}
          onOpenChapter={openChapter}
          onRequestAddChapter={(nbId) => newChBookId.set(nbId)}
          onNewNotebook={openNewBookDialog}
          onSwitchSpace={switchSpace}
          onSearch={() => paletteOpen.set(true)}
          onOpenSettings={() => settingsOpen.set(true)}
        />
        <SidebarInset class="min-h-0 flex-1">
          {view().kind === "explore" ? (
            <ExploreHomePage
              spaceName={spaceId() === "all" ? undefined : spaceOf().name}
              onCreateFromTopic={(topic, files) => createBookWithStarter(topic, "", "book-open", files)}
              onOpenSearch={() => paletteOpen.set(true)}
            />
          ) : view().kind === "notebook" ? (
            <StudioApp
              notebook={activeNotebook()}
              session={activeSession()}
              sessions={sessionsOf(activeNotebook().id)}
              chapters={chaptersOf(activeNotebook().id)}
              activeChapterId={activeChapterIdOfView()}
              initialArtifactId={activeArtifactIdOfView()}
              defaultBackend={defaultBackend()}
              defaultVoiceLang={defaultVoiceLang()}
              messages={messages().filter((m) => m.sessionId === activeSession().id)}
              allBookMessages={messages().filter((m) => m.notebookId === activeNotebook().id)}
              artifacts={artifacts().filter((a) => a.notebookId === activeNotebook().id)}
              sources={sources().filter((s) => s.notebookId === activeNotebook().id)}
              annotations={annotations().filter((a) => a.notebookId === activeNotebook().id)}
              bookDueCount={bookDueCount(activeNotebook().id)}
              onSelectChapter={(chId) => openChapter(activeNotebook().id, chId)}
              onUpdateChapter={updateChapter}
              onDeleteChapter={deleteChapter}
              onSelectSession={selectSession}
              onCreateSession={(title) => createSession(activeNotebook().id, title)}
              onRenameSession={renameSession}
              onDeleteSession={deleteSession}
              onAddFiles={(files) => addFilesToNotebook(activeNotebook().id, files)}
              onToggleSource={toggleSourceChecked}
              onDeleteSource={deleteSource}
              onAppendMessage={appendMessage}
              onReplaceMessage={replaceMessage}
              onAddArtifact={addArtifact}
              onUpdateArtifact={updateArtifact}
              onDeleteArtifact={deleteArtifact}
              onPromoteArtifactToChapter={promoteArtifactToChapter}
              onAddAnnotation={addAnnotation}
              onUpdateAnnotation={updateAnnotation}
              onDeleteAnnotation={deleteAnnotation}
              onAddReviewCards={addReviewCards}
              onOpenReview={() => openPage("review")}
              onSaveIdea={(input) => saveIdea(activeNotebook().id, input)}
              onSaveTodo={(input) => saveTodo(activeNotebook().id, input)}
              onOpenSearch={() => paletteOpen.set(true)}
            />
          ) : activePageId() === "review" ? (
            <ReviewPage
              cards={reviewCards()}
              notebooks={notebooks()}
              chapters={chapters()}
              annotations={annotations()}
              messages={messages()}
              backend={defaultBackend()}
              settings={studySettings()}
              onUpdateCard={updateReviewCard}
              onAddCards={addReviewCards}
              onDeleteCard={deleteReviewCard}
              onUpdateSettings={(next) => studySettings.set(next)}
              onOpenChapter={openChapter}
            />
          ) : activePageId() === "books" ? (
            <BookshelfPage
              notebooks={visibleNotebooks()}
              chaptersOf={chaptersOf}
              sessionCountOf={(nbId) => sessionsOf(nbId).length}
              artifactCountOf={(nbId) => artifacts().filter((a) => a.notebookId === nbId).length}
              onOpenBook={(id) => openBook(id)}
              onOpenChapter={openChapter}
              onEditBook={openEditBookDialog}
              onNewNotebook={openNewBookDialog}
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
              onOpenNotebook={(id) => openBook(id)}
            />
          ) : activePageId() === "library" ? (
            <LibraryPage
              sources={sources()}
              notebooks={notebooks()}
              activeNotebookId={activeNotebookId()}
              onAddFiles={addFilesToNotebook}
              onAddText={addTextSourceToNotebook}
              onUpdateSource={updateSource}
              onDeleteSource={deleteSource}
              onAssignToNotebook={assignOrCopySource}
              onOpenNotebook={(id) => openBook(id)}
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
              onOpenNotebook={(id) => openBook(id)}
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

      <Dialog
        open={settingsOpen()}
        onOpenChange={(open) => { if (!open) settingsOpen.set(false); }}
      >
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
