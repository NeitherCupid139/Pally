// [INPUT]: 依赖 nsgo 的 effect/signal，依赖 ../components/ui/toast，依赖 ./studio/data、./studio/study 与 ./studio/types
// [OUTPUT]: 导出 createWorkspaceStore、SPACES 与 WorkspaceView/PageId 类型，承载全工作区书籍/章节/会话/资料/批注/复习卡 CRUD 与应用托管 SQLite+.mdx 持久化
// [POS]: ChatApp 的状态与领域操作层。将实体集合、托管读写、每日复习提醒与跨页导航状态从视图壳抽离，保持 ChatApp 精简可读。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { effect, signal } from "nsgo";
import { toastManager } from "../components/ui/toast";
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

export type PageId = "review" | "todo" | "library" | "idea" | "books";

export type WorkspaceView =
  | { kind: "explore" }
  | { kind: "notebook"; id: string; sessionId: string; chapterId: string | null; artifactId?: string | null }
  | { kind: "page"; id: PageId; bookId?: string };

export const SPACES = [
  { id: "all", name: "全部书房", icon: "book-open" },
  { id: "research", name: "深度研读", icon: "globe" },
  { id: "product", name: "产品研习社", icon: "layers" },
  { id: "language", name: "语言精读库", icon: "headphones" },
];

function inferSourceKind(mime?: string, name?: string): SourceKind {
  const m = (mime ?? "").toLowerCase();
  const n = (name ?? "").toLowerCase();
  if (m.startsWith("audio/") || /\.(mp3|m4a|wav)$/.test(n)) return "audio";
  if (m.startsWith("video/") || /\.(mp4|mov|webm)$/.test(n)) return "video";
  if (m.includes("pdf") || n.endsWith(".pdf")) return "pdf";
  return "note";
}

export function createWorkspaceStore() {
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

  const lastNotebookId = signal(INITIAL_NOTEBOOKS[0].id);
  const view = signal<WorkspaceView>({ kind: "explore" });
  const expandedBooks = signal<string[]>([INITIAL_NOTEBOOKS[0].id]);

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

  const spaceOf = () => SPACES.find((s) => s.id === spaceId()) ?? SPACES[0];
  const visibleNotebooks = () => {
    const sid = spaceId();
    return sid === "all" ? notebooks() : notebooks().filter((n) => n.spaceId === sid);
  };
  const activeNotebookId = () => (view().kind === "notebook" ? (view() as { kind: "notebook"; id: string }).id : lastNotebookId());
  const activeNotebook = () => notebooks().find((n) => n.id === activeNotebookId()) ?? notebooks()[0];
  const activeChapterIdOfView = (): string | null => {
    const v = view();
    return v.kind === "notebook" ? v.chapterId : null;
  };
  const activeArtifactIdOfView = (): string | null => {
    const v = view();
    return v.kind === "notebook" ? (v.artifactId ?? null) : null;
  };
  const activePageId = (): PageId | null => {
    const v = view();
    return v.kind === "page" ? v.id : null;
  };
  const reviewBookId = (): string | undefined => {
    const v = view();
    return v.kind === "page" ? v.bookId : undefined;
  };

  const chaptersOf = (nbId: string) => chapters().filter((c) => c.notebookId === nbId);
  const sessionsOf = (nbId: string) => sessions().filter((s) => s.notebookId === nbId);
  const openTodoCount = () => todos().filter((t) => t.status !== "done").length;
  const dueReviewCount = () => reviewCards().filter((c) => isCardDue(c)).length;
  const bookDueCount = (nbId: string) => reviewCards().filter((c) => c.notebookId === nbId && isCardDue(c)).length;

  const ensureExpanded = (nbId: string) => {
    if (!expandedBooks().includes(nbId)) expandedBooks.set([...expandedBooks(), nbId]);
  };
  const toggleBookExpand = (nbId: string) => {
    const cur = expandedBooks();
    expandedBooks.set(cur.includes(nbId) ? cur.filter((id) => id !== nbId) : [...cur, nbId]);
  };

  const ensureSession = (nbId: string): BookSession => {
    const existing = sessionsOf(nbId)[0];
    if (existing) return existing;
    const created: BookSession = { id: `ses-${Date.now()}`, notebookId: nbId, title: "书内探究", updatedAt: nowTime() };
    sessions.set([created, ...sessions()]);
    return created;
  };

  const activeSession = (): BookSession => {
    const v = view();
    const nbId = activeNotebook().id;
    const list = sessionsOf(nbId);
    if (v.kind === "notebook") {
      const hit = list.find((s) => s.id === v.sessionId);
      if (hit) return hit;
    }
    return list[0] ?? ensureSession(nbId);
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

  const openPage = (id: PageId, bookId?: string) => view.set({ kind: "page", id, bookId });
  const openExplore = () => view.set({ kind: "explore" });

  const switchSpace = (id: string) => {
    if (id === spaceId()) return;
    spaceId.set(id);
    const label = SPACES.find((s) => s.id === id)?.name ?? id;
    toastManager.success("已切换空间", label);
  };

  const selectSession = (sessionId: string) => {
    const v = view();
    if (v.kind === "notebook") view.set({ ...v, sessionId });
  };

  const createSession = (nbId: string, title: string) => {
    const created: BookSession = { id: `ses-${Date.now()}`, notebookId: nbId, title: title.trim() || "新会话", updatedAt: nowTime() };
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

  const createChapter = (nbId: string, title: string, summary: string, body: string) => {
    const created: BookChapter = {
      id: `ch-${Date.now()}`,
      notebookId: nbId,
      title,
      summary: summary || "新建书籍文稿章节",
      content: body || `## ${title}\n在这里开始撰写本节 MDX 正文，输入 / 插入卡片，输入 @ 引用资料。`,
      updatedAt: nowTime(),
    };
    chapters.set([...chapters(), created]);
    openChapter(nbId, created.id);
    toastManager.success("已新增章节", created.title);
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
      summary: summary || `围绕《${title}》组织 MDX 目录章节，在右侧页边随时批注并自动沉淀 FSRS 复习卡。`,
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
      summary: "自动生成的开篇 MDX 章节",
      content: `## 本书定位\n${nb.summary}\n\n## 阅读与批注\n- 划选任意段落即可在右侧页边写批注或向 AI 追问\n- 输入 \`/\` 插入录音、口语跟读、测验卡，输入 \`@\` 引用资料\n- 点右上角可随时切换视图与 MDX 源码，学习弱点自动进入 FSRS 复习`,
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
    const firstSession: BookSession = { id: `ses-${Date.now()}`, notebookId: nbId, title: "书内探究", updatedAt: nowTime() };

    notebooks.set([nb, ...notebooks()]);
    chapters.set([starterChapter, ...chapters()]);
    if (fileSources.length > 0) sources.set([...fileSources, ...sources()]);
    sessions.set([firstSession, ...sessions()]);
    lastNotebookId.set(nbId);
    ensureExpanded(nbId);
    view.set({ kind: "notebook", id: nbId, sessionId: firstSession.id, chapterId: starterChapter.id, artifactId: null });
    toastManager.success("已在书架建书", nb.title);
  };

  const updateBook = (id: string, patch: { title: string; summary: string; icon: string; spaceId: string }) => {
    notebooks.set(notebooks().map((n) => (
      n.id === id
        ? { ...n, title: patch.title, summary: patch.summary || n.summary, icon: patch.icon || n.icon, spaceId: patch.spaceId, updatedAt: nowTime() }
        : n
    )));
    toastManager.success("书籍已更新", patch.title);
  };

  const deleteBook = (id: string) => {
    if (notebooks().length <= 1) {
      toastManager.info("保留最后一本书", "书架至少需要保留一本书籍");
      return false;
    }
    const target = notebooks().find((n) => n.id === id);
    const remaining = notebooks().filter((n) => n.id !== id);
    notebooks.set(remaining);
    chapters.set(chapters().filter((c) => c.notebookId !== id));
    sessions.set(sessions().filter((s) => s.notebookId !== id));
    messages.set(messages().filter((m) => m.notebookId !== id));
    artifacts.set(artifacts().filter((a) => a.notebookId !== id));
    annotations.set(annotations().filter((a) => a.notebookId !== id));
    reviewCards.set(reviewCards().filter((c) => c.notebookId !== id));
    sources.set(sources().map((s) => (s.notebookId === id ? { ...s, notebookId: null } : s)));
    ideas.set(ideas().map((i) => (i.notebookId === id ? { ...i, notebookId: null } : i)));
    todos.set(todos().map((t) => (t.notebookId === id ? { ...t, notebookId: null } : t)));
    if (lastNotebookId() === id) lastNotebookId.set(remaining[0].id);
    const v = view();
    if (v.kind === "notebook" && v.id === id) view.set({ kind: "explore" });
    toastManager.info("已删除书籍", target?.title ?? "书籍已移除");
    return true;
  };

  const addFilesToNotebook = (notebookId: string | null, files: { name?: string; path?: string; mime?: string; size: number }[]) => {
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

  const addTextSourceToNotebook = (notebookId: string | null, input: { title: string; kind: SourceKind; excerpt: string }) => {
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

  const toggleSourceChecked = (id: string) => sources.set(sources().map((s) => (s.id === id ? { ...s, checked: !s.checked } : s)));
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
    const copy: NotebookSource = { ...source, id: `src-${Date.now()}`, notebookId: targetNotebookId, checked: true, addedAt: nowTime() };
    sources.set([copy, ...sources()]);
    const nbName = notebooks().find((n) => n.id === targetNotebookId)?.title ?? "当前书籍";
    toastManager.success("已引用到书籍", `${source.title} → 《${nbName}》`);
  };

  const appendMessage = (msg: NotebookMessage) => messages.set([...messages(), msg]);
  const replaceMessage = (id: string, patch: Partial<NotebookMessage>) => {
    messages.set(messages().map((m) => (m.id === id ? { ...m, ...patch } : m)));
  };
  const addArtifact = (artifact: StudioArtifact) => artifacts.set([artifact, ...artifacts()]);
  const updateArtifact = (artifact: StudioArtifact) => artifacts.set(artifacts().map((a) => (a.id === artifact.id ? artifact : a)));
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
    chapters.set([...chapters(), created]);
    openChapter(artifact.notebookId, created.id);
    toastManager.success("已转为本书章节", created.title);
  };

  const saveIdea = (notebookId: string | null, input: { title: string; content: string; sourceTitle?: string }) => {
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
  const saveTodo = (notebookId: string | null, input: { title: string; detail: string; tag?: string }) => {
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
    if (item && item.status !== status) todos.set(todos().map((t) => (t.id === id ? { ...t, status } : t)));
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
    chapters.set([...chapters(), chapter]);
    openChapter(targetNb, chapter.id);
    toastManager.success("已转为书籍章节", idea.title);
  };

  const addAnnotation = (ann: MarginAnnotation) => annotations.set([ann, ...annotations()]);
  const updateAnnotation = (id: string, updater: (prev: MarginAnnotation) => MarginAnnotation) => {
    annotations.set(annotations().map((a) => (a.id === id ? updater(a) : a)));
  };
  const deleteAnnotation = (id: string) => annotations.set(annotations().filter((a) => a.id !== id));

  const addReviewCards = (cards: ReviewCard[]) => {
    if (cards.length > 0) reviewCards.set([...cards, ...reviewCards()]);
  };
  const updateReviewCard = (next: ReviewCard) => {
    reviewCards.set(reviewCards().map((c) => (c.id === next.id ? next : c)));
  };
  const deleteReviewCard = (id: string) => reviewCards.set(reviewCards().filter((c) => c.id !== id));
  const updateStudySettings = (next: StudySettings) => {
    studySettings.set(next);
    void syncReviewReminder(next, dueReviewCount());
  };

  return {
    spaceId,
    notebooks,
    chapters,
    sessions,
    sources,
    messages,
    artifacts,
    ideas,
    todos,
    annotations,
    reviewCards,
    studySettings,
    view,
    expandedBooks,
    spaceOf,
    visibleNotebooks,
    activeNotebookId,
    activeNotebook,
    activeSession,
    activeChapterIdOfView,
    activeArtifactIdOfView,
    activePageId,
    reviewBookId,
    chaptersOf,
    sessionsOf,
    openTodoCount,
    dueReviewCount,
    bookDueCount,
    openBook,
    openChapter,
    openPage,
    openExplore,
    switchSpace,
    selectSession,
    createSession,
    renameSession,
    deleteSession,
    updateChapter,
    deleteChapter,
    createChapter,
    createBookWithStarter,
    updateBook,
    deleteBook,
    addFilesToNotebook,
    addTextSourceToNotebook,
    toggleSourceChecked,
    updateSource,
    deleteSource,
    assignOrCopySource,
    appendMessage,
    replaceMessage,
    addArtifact,
    updateArtifact,
    deleteArtifact,
    promoteArtifactToChapter,
    saveIdea,
    saveTodo,
    moveTodo,
    promoteIdeaToChapter,
    addAnnotation,
    updateAnnotation,
    deleteAnnotation,
    addReviewCards,
    updateReviewCard,
    deleteReviewCard,
    updateStudySettings,
  };
}
