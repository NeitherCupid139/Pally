// [INPUT]: 依赖 nsgo 的 effect/signal/computed/cleanup/keymap/Storage/Secrets/setColorScheme/View，nsgo/base 的 ResizablePanelGroup/ResizablePanel，nsgo/desktop 的 Menu/MenuItem，./components 各界面组件、./theme、./workspace、./settings、./git、./ai
// [OUTPUT]: 导出 EditorApp（REX 独立岛屿风格可拖拽布局：顶部无标题栏预留窗口按钮与拖拽区，左侧多项目侧栏 / 中部编辑区（代码与 AI 对话同为标签页，下方终端）/ 右侧资源管理器三栏 + 底部悬浮状态栏，支持布局尺寸与项目列表持久化）
// [POS]: editor/ 的页面入口。由根 App.tsx 挂载；项目、设置与 AI 会话持久化到 Storage，AI Key 存钥匙串，Git/Agent 通过 pally/native 桥调用真实本机命令，光标去重与 computed 缓存降低重算和内存占用。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import {
  cleanup,
  computed,
  effect,
  keymap,
  Secrets,
  setColorScheme,
  signal,
  Storage,
  View,
} from "nsgo";
import { ResizablePanel, ResizablePanelGroup } from "nsgo/base";
import { Menu, titleBar, type MenuItem } from "nsgo/desktop";
import { AIPanel } from "./components/AIPanel";
import { DiffPage, type DiffDocument } from "./components/DiffPage";
import { EditorPane, Welcome } from "./components/EditorPane";
import { Onboarding } from "./components/Onboarding";
import { Panel } from "./components/Panel";
import { ProjectsSidebar, type Project } from "./components/ProjectsSidebar";
import { SettingsPage } from "./components/SettingsPage";
import { Sidebar } from "./components/Sidebar";
import { StatusBar } from "./components/StatusBar";
import { SETTINGS_TAB_ID, Tabs } from "./components/Tabs";
import {
  createAiSession,
  extractReplyContent,
  firstLineOf,
  loadAiSessions,
  messageOf,
  nextSessionTitle,
  persistAiSessions,
  runAgentReply,
  type AiSession,
} from "./ai";
import {
  commitGit,
  fetchAgents,
  fetchGitConflicts,
  fetchGitDiff,
  fetchGitLog,
  fetchGitShow,
  fetchGitStatus,
  readRepoFile,
  runtimeInfoOf,
  workspaceRootOf,
  writeRepoFile,
  type AgentInfo,
  type GitChange,
  type GitCommit,
  type GitConflict,
} from "./git";
import {
  CONTENTS_KEY,
  DEFAULT_SETTINGS,
  formatSource,
  loadSettings,
  persistSettings,
  type EditorSettings,
} from "./settings";
import {
  F,
  uiFontSignal,
  V,
  type SettingsSection,
  type SidebarView,
} from "./theme";
import { VSCODE_WORKSPACE, type Workspace, type WorkspaceFile } from "./workspace";

const BASE_WORKSPACE = VSCODE_WORKSPACE;
const ONBOARDED_KEY = "pally.editor.onboarded.v1";
const LAYOUT_KEY = "pally.editor.layout.v1";
const PROJECTS_KEY = "pally.editor.projects.v1";
const DEFAULT_PROJECT_ID = "pally-workspace";
const AI_TAB_PREFIX = "__ai__:";

function aiTabId(sessionId: string): string {
  return `${AI_TAB_PREFIX}${sessionId}`;
}

function initialContents(): Record<string, string> {
  const out: Record<string, string> = {};
  for (const file of Object.values(BASE_WORKSPACE.files)) out[file.id] = file.content;
  return out;
}

function clockNow(): string {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, "0");
  return `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
}

export function EditorApp() {
  const settings = signal<EditorSettings>(DEFAULT_SETTINGS);
  const storeLoaded = signal(false);
  const showOnboarding = signal(false);

  const contents = signal<Record<string, string>>(initialContents());
  const savedContents = signal<Record<string, string>>(initialContents());
  const dirty = signal<Record<string, boolean>>({});
  const tabs = signal<string[]>(["src/main.ts", "note-action-potential"]);
  const activeId = signal("src/main.ts");
  const sidebarView = signal<SidebarView>("explorer");
  const sidebarOpen = signal(false);
  const expanded = signal<Record<string, boolean>>({ src: true, "notes-signals": true });
  const panelOpen = signal(true);
  const cursor = signal({ line: 1, column: 1 });
  const query = signal("");
  const settingsOpen = signal(false);
  const settingsSection = signal<SettingsSection>("appearance");
  const outputLines = signal<string[]>([]);
  const projectsWidth = signal(196);
  const sidebarWidth = signal(268);
  const panelHeight = signal(220);
  const projects = signal<Project[]>([
    { id: DEFAULT_PROJECT_ID, name: BASE_WORKSPACE.rootName, path: workspaceRootOf() },
  ]);
  const activeProjectId = signal(DEFAULT_PROJECT_ID);

  const gitBranch = signal("main");
  const gitError = signal("");
  const gitBusy = signal(false);
  const gitChanges = signal<GitChange[]>([]);
  const gitHistory = signal<GitCommit[]>([]);
  const gitConflicts = signal<GitConflict[]>([]);
  const gitRefreshSeq = signal(0);
  const commitMessage = signal("");
  const diffDocs = signal<Record<string, DiffDocument>>({});

  const agents = signal<AgentInfo[]>([]);
  const sessions = signal<AiSession[]>([]);
  const activeSessionId = signal("");
  const aiBusy = signal(false);
  const aiLoaded = signal(false);
  const aiKey = signal("");

  let gitRequest = 0;
  let autoTimer: ReturnType<typeof setTimeout> | null = null;

  const appendOutput = (line: string) => {
    outputLines.update((prev) => [...prev.slice(-399), `[${clockNow()}] ${line}`]);
  };

  // ---------- 启动加载：设置 / 内容 / 引导标记 / AI 会话 / Agent 探测 / 钥匙串 ----------
  effect(() => {
    let alive = true;
    Promise.all([
      loadSettings().catch(() => null),
      Storage.getItem(ONBOARDED_KEY).catch(() => "1"),
      Storage.getItem(CONTENTS_KEY).catch(() => null),
      Storage.getItem(LAYOUT_KEY).catch(() => null),
      loadAiSessions().catch(() => null),
      fetchAgents().catch(() => [] as AgentInfo[]),
      Secrets.get("pally.ai.apiKey").catch(() => null),
      Storage.getItem(PROJECTS_KEY).catch(() => null),
    ]).then((results) => {
      if (!alive) return;
      const [savedSettings, onboarded, rawContents, rawLayout, savedAi, agentList, secretKey, rawProjects] = results;
      if (savedSettings) settings.set(savedSettings);
      if (rawLayout) {
        try {
          const lay = JSON.parse(rawLayout) as { sidebarWidth?: number; panelHeight?: number; projectsWidth?: number };
          if (typeof lay.projectsWidth === "number" && lay.projectsWidth >= 150 && lay.projectsWidth <= 360) {
            projectsWidth.set(lay.projectsWidth);
          }
          if (typeof lay.sidebarWidth === "number" && lay.sidebarWidth >= 180 && lay.sidebarWidth <= 520) {
            sidebarWidth.set(lay.sidebarWidth);
          }
          if (typeof lay.panelHeight === "number" && lay.panelHeight >= 110 && lay.panelHeight <= 560) {
            panelHeight.set(lay.panelHeight);
          }
        } catch {
          // 忽略损坏的布局尺寸缓存
        }
      }
      const rootPath = workspaceRootOf();
      if (rawProjects) {
        try {
          const parsed = JSON.parse(rawProjects) as { projects?: Project[]; activeId?: string };
          if (parsed && Array.isArray(parsed.projects)) {
            const list = parsed.projects
              .filter((p) => p && typeof p.id === "string" && typeof p.name === "string")
              .map((p) => ({ id: p.id, name: p.name, path: typeof p.path === "string" ? p.path : "" }));
            if (list.length > 0) {
              projects.set(list.map((p) => (p.id === DEFAULT_PROJECT_ID && rootPath ? { ...p, path: rootPath } : p)));
              if (typeof parsed.activeId === "string" && list.some((p) => p.id === parsed.activeId)) {
                activeProjectId.set(parsed.activeId);
              }
            }
          }
        } catch {
          // 忽略损坏的项目列表缓存
        }
      } else if (rootPath) {
        projects.update((list) => list.map((p) => (p.id === DEFAULT_PROJECT_ID ? { ...p, path: rootPath } : p)));
      }
      if (rawContents) {
        try {
          const parsed = JSON.parse(rawContents) as Record<string, string>;
          const base = initialContents();
          const next: Record<string, string> = { ...base };
          for (const id of Object.keys(base)) {
            if (typeof parsed[id] === "string") next[id] = parsed[id];
          }
          contents.set(next);
          savedContents.set(next);
        } catch {
          // 忽略损坏的本地内容缓存
        }
      }
      let activeSid = "";
      if (savedAi && savedAi.sessions.length > 0) {
        sessions.set(savedAi.sessions);
        activeSessionId.set(savedAi.activeId);
        activeSid = savedAi.activeId;
      } else {
        const first = createAiSession("builtin");
        sessions.set([first]);
        activeSessionId.set(first.id);
        activeSid = first.id;
      }
      const aiTab = aiTabId(activeSid);
      if (!tabs().includes(aiTab)) tabs.set([...tabs(), aiTab]);
      activeId.set(aiTab);
      agents.set(Array.isArray(agentList) ? agentList : []);
      if (secretKey) aiKey.set(secretKey);
      aiLoaded.set(true);
      if (onboarded !== "1") showOnboarding.set(true);
      storeLoaded.set(true);
      appendOutput("[info] 工作台已加载");
    });
    return () => {
      alive = false;
    };
  });

  // 主题与界面字体实时应用并持久化
  effect(() => {
    const cur = settings();
    setColorScheme(cur.appearance.theme);
    uiFontSignal.set(cur.appearance.uiFont);
    if (!storeLoaded()) return;
    void persistSettings(cur);
  });

  effect(() => {
    const lay = {
      projectsWidth: Math.round(projectsWidth()),
      sidebarWidth: Math.round(sidebarWidth()),
      panelHeight: Math.round(panelHeight()),
    };
    if (!storeLoaded()) return;
    void Storage.setItem(LAYOUT_KEY, JSON.stringify(lay)).catch(() => {});
  });

  effect(() => {
    const payload = { projects: projects(), activeId: activeProjectId() };
    if (!storeLoaded()) return;
    void Storage.setItem(PROJECTS_KEY, JSON.stringify(payload)).catch(() => {});
  });

  effect(() => {
    const list = sessions();
    const active = activeSessionId();
    if (!aiLoaded()) return;
    void persistAiSessions(list, active);
  });

  // ---------- Git ----------
  const refreshGit = async (limit: number) => {
    if (!settings().modules.git) {
      gitChanges.set([]);
      gitConflicts.set([]);
      gitHistory.set([]);
      gitError.set("");
      return;
    }
    const seq = ++gitRequest;
    gitBusy.set(true);
    try {
      const [status, commits, conflicts] = await Promise.all([
        fetchGitStatus(),
        fetchGitLog(limit),
        fetchGitConflicts(),
      ]);
      if (seq !== gitRequest) return;
      gitBranch.set(status.branch || "main");
      gitError.set(status.error ?? "");
      gitChanges.set(status.changes);
      gitHistory.set(commits);
      gitConflicts.set(conflicts);
      appendOutput(`[git] 刷新：${status.changes.length} 项更改，${commits.length} 条历史`);
    } catch (err) {
      if (seq === gitRequest) gitError.set(String(err));
    } finally {
      if (seq === gitRequest) gitBusy.set(false);
    }
  };

  let lastGitSeq = -1;
  effect(() => {
    const seq = gitRefreshSeq();
    const auto = settings().git.autoRefresh;
    const limit = settings().git.historyLimit;
    if (!auto && seq === lastGitSeq) return;
    lastGitSeq = seq;
    void refreshGit(limit);
  });

  // 模块关闭时把侧栏从对应视图退回资源管理器
  effect(() => {
    const m = settings().modules;
    const view = sidebarView();
    if (view === "search" && !m.search) sidebarView.set("explorer");
    if (view === "scm" && !m.git) sidebarView.set("explorer");
    if (view === "extensions" && !m.extensions) sidebarView.set("explorer");
  });

  // ---------- 派生状态 ----------
  const activeProject = computed((): Project => {
    const list = projects();
    return list.find((p) => p.id === activeProjectId()) ?? list[0] ?? {
      id: DEFAULT_PROJECT_ID,
      name: BASE_WORKSPACE.rootName,
      path: "",
    };
  });
  const workspace = computed((): Workspace => {
    const project = activeProject();
    if (project.id === DEFAULT_PROJECT_ID) return BASE_WORKSPACE;
    return { rootName: project.name, rootFileIds: [], rootFolderIds: [], folders: {}, files: {} };
  });
  const activeAiSession = computed((): AiSession | null => {
    const id = activeId();
    if (!id.startsWith(AI_TAB_PREFIX)) return null;
    const sid = id.slice(AI_TAB_PREFIX.length);
    return sessions().find((s) => s.id === sid) ?? null;
  });
  const aiTitles = computed((): Record<string, string> => {
    const out: Record<string, string> = {};
    for (const s of sessions()) out[aiTabId(s.id)] = s.title;
    return out;
  });
  const activeFile = computed((): WorkspaceFile | null => {
    if (activeId() === SETTINGS_TAB_ID) return null;
    return workspace().files[activeId()] ?? null;
  });
  const activeSettings = computed(() => activeId() === SETTINGS_TAB_ID && settingsOpen());
  const activeDiffDoc = computed((): DiffDocument | null => diffDocs()[activeId()] ?? null);
  const activeContent = computed(() => contents()[activeId()] ?? activeFile()?.content ?? "");
  const dirtyCount = computed(() => Object.keys(dirty()).filter((id) => dirty()[id]).length);

  const diffTitles = computed((): Record<string, string> => {
    const out: Record<string, string> = {};
    for (const [id, doc] of Object.entries(diffDocs())) out[id] = doc.title;
    return out;
  });

  const crumbs = computed((): string[] => {
    const id = activeId();
    if (id === SETTINGS_TAB_ID) return ["设置"];
    if (id.startsWith(AI_TAB_PREFIX)) {
      const session = sessions().find((s) => aiTabId(s.id) === id);
      return ["AI 助手", session?.title ?? "对话"];
    }
    if (id.startsWith("__commit__:") || id.startsWith("__diff__:")) {
      return ["Git", diffDocs()[id]?.title ?? "更改"];
    }
    const file = workspace().files[id];
    if (!file) return [];
    const parent = Object.values(workspace().folders).find((f) => f.fileIds.includes(file.id));
    return parent ? [parent.name, file.name] : [file.name];
  });

  // ---------- 文件与标签 ----------
  const openFile = (id: string) => {
    if (!workspace().files[id]) return;
    if (!tabs().includes(id)) tabs.set([...tabs(), id]);
    activeId.set(id);
    cursor.set({ line: 1, column: 1 });
  };

  const closeTab = (id: string) => {
    if (id === SETTINGS_TAB_ID) {
      closeSettings();
      return;
    }
    const list = tabs();
    const idx = list.indexOf(id);
    if (idx < 0) return;
    const next = list.filter((x) => x !== id);
    tabs.set(next);
    if (id.startsWith("__commit__:") || id.startsWith("__diff__:")) {
      diffDocs.update((prev) => {
        const copy = { ...prev };
        delete copy[id];
        return copy;
      });
    }
    if (activeId() === id) {
      activeId.set(next[Math.min(idx, next.length - 1)] ?? "");
      cursor.set({ line: 1, column: 1 });
    }
  };

  const openSettings = (section?: SettingsSection) => {
    settingsOpen.set(true);
    if (section) settingsSection.set(section);
    activeId.set(SETTINGS_TAB_ID);
  };

  const closeSettings = () => {
    settingsOpen.set(false);
    if (activeId() === SETTINGS_TAB_ID) {
      const list = tabs().filter(
        (id) =>
          Boolean(workspace().files[id]) || id.startsWith("__commit__:") || id.startsWith("__diff__:") || id.startsWith(AI_TAB_PREFIX),
      );
      activeId.set(list[list.length - 1] ?? "");
      cursor.set({ line: 1, column: 1 });
    }
  };

  const changeCursor = (line: number, column: number) => {
    const cur = cursor();
    if (cur.line === line && cur.column === column) return;
    cursor.set({ line, column });
  };

  const toggleFolder = (id: string) => {
    expanded.update((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const persistContents = async () => {
    try {
      await Storage.setItem(CONTENTS_KEY, JSON.stringify(contents()));
    } catch {
      appendOutput("[file] 本地存储不可用，内容仅保留在当前会话");
    }
  };

  const saveFile = (id: string, formatNow: boolean) => {
    const file = workspace().files[id];
    if (!file) return;
    const s = settings();
    let value = contents()[id] ?? file.content;
    if (formatNow || s.format.onSave) {
      value = formatSource(value, file.language, {
        trimTrailingWhitespace: s.files.trimTrailingWhitespace,
        insertFinalNewline: s.files.insertFinalNewline,
        formatJson: true,
      });
    }
    contents.update((prev) => {
      if (prev[id] === value) return prev;
      return { ...prev, [id]: value };
    });
    savedContents.update((prev) => ({ ...prev, [id]: value }));
    dirty.update((prev) => (prev[id] ? { ...prev, [id]: false } : prev));
    void persistContents();
    appendOutput(`[file] 已保存 ${file.name}`);
  };

  const saveActive = () => {
    const id = activeId();
    if (workspace().files[id]) {
      saveFile(id, false);
    } else if (id === SETTINGS_TAB_ID) {
      appendOutput("[file] 设置已自动持久化");
    } else {
      appendOutput("[file] 当前没有可保存的文件");
    }
  };

  const formatActive = () => {
    const id = activeId();
    const file = workspace().files[id];
    if (!file) {
      appendOutput("[format] 当前没有可格式化的文本文件");
      return;
    }
    const s = settings();
    const before = contents()[id] ?? file.content;
    const after = formatSource(before, file.language, {
      trimTrailingWhitespace: s.files.trimTrailingWhitespace,
      insertFinalNewline: s.files.insertFinalNewline,
      formatJson: true,
    });
    if (after === before) {
      appendOutput(`[format] ${file.name} 已是规范格式`);
      return;
    }
    contents.update((prev) => ({ ...prev, [id]: after }));
    dirty.update((prev) => ({ ...prev, [id]: savedContents()[id] !== after }));
    appendOutput(`[format] 已格式化 ${file.name}`);
  };

  const changeContent = (id: string, value: string) => {
    const prevValue = contents()[id] ?? workspace().files[id]?.content ?? "";
    if (prevValue === value) return;
    contents.update((prev) => ({ ...prev, [id]: value }));
    const changed = savedContents()[id] !== value;
    if (Boolean(dirty()[id]) !== changed) {
      dirty.update((prev) => ({ ...prev, [id]: changed }));
    }
    if (settings().files.autoSave) {
      if (autoTimer) clearTimeout(autoTimer);
      autoTimer = setTimeout(() => {
        autoTimer = null;
        saveFile(id, false);
      }, 600);
    }
  };

  // ---------- Git 操作与 Diff 页 ----------
  const setDiffDoc = (id: string, doc: DiffDocument) => {
    diffDocs.update((prev) => {
      const next: Record<string, DiffDocument> = { ...prev, [id]: doc };
      const keys = Object.keys(next);
      if (keys.length > 8) {
        const keepTabs = tabs();
        for (const key of keys) {
          if (Object.keys(next).length <= 8) break;
          if (key !== id && key !== activeId() && !keepTabs.includes(key)) delete next[key];
        }
      }
      return next;
    });
  };

  const openCommit = (commit: GitCommit) => {
    const id = `__commit__:${commit.hash}`;
    if (!tabs().includes(id)) tabs.set([...tabs(), id]);
    activeId.set(id);
    const existing = diffDocs()[id];
    if (existing) return;
    const seed = {
      title: commit.subject,
      subtitle: `${commit.shortHash} · ${commit.author} · ${commit.date}`,
      kind: "commit" as const,
    };
    setDiffDoc(id, { ...seed, patch: "", loading: true, error: "" });
    fetchGitShow(commit.hash)
      .then((patch) => {
        if (!tabs().includes(id)) return;
        setDiffDoc(id, { ...seed, patch, loading: false, error: "" });
      })
      .catch((err) => {
        if (!tabs().includes(id)) return;
        setDiffDoc(id, { ...seed, patch: "", loading: false, error: String(err) });
      });
  };

  const openChange = (change: GitChange) => {
    const id = `__diff__:${change.path}`;
    if (!tabs().includes(id)) tabs.set([...tabs(), id]);
    activeId.set(id);
    if (diffDocs()[id]) return;
    const seed = {
      title: change.path,
      subtitle: `${change.status} · ${change.code} · 工作区相对 HEAD`,
      kind: "working" as const,
    };
    setDiffDoc(id, { ...seed, patch: "", loading: true, error: "" });
    fetchGitDiff(change.path)
      .then((patch) => {
        if (!tabs().includes(id)) return;
        setDiffDoc(id, { ...seed, patch, loading: false, error: "" });
      })
      .catch((err) => {
        if (!tabs().includes(id)) return;
        setDiffDoc(id, { ...seed, patch: "", loading: false, error: String(err) });
      });
  };

  const doCommit = async () => {
    const message = commitMessage().trim();
    if (!message || gitBusy()) return;
    gitBusy.set(true);
    try {
      const out = await commitGit(message);
      commitMessage.set("");
      appendOutput(`[git] ${out.split("\n")[0] || "提交成功"}`);
      gitRefreshSeq.update((n) => n + 1);
    } catch (err) {
      gitError.set(String(err));
      appendOutput(`[git] 提交失败：${String(err)}`);
    } finally {
      gitBusy.set(false);
    }
  };

  // ---------- AI 会话 ----------
  const ensureAiTab = (sessionId: string, activate = true) => {
    const tab = aiTabId(sessionId);
    if (!tabs().includes(tab)) tabs.set([...tabs(), tab]);
    if (activate) activeId.set(tab);
  };

  const selectSessionTab = (sessionId: string) => {
    activeSessionId.set(sessionId);
    ensureAiTab(sessionId, true);
  };

  const activeSession = computed((): AiSession | null => {
    const list = sessions();
    return list.find((s) => s.id === activeSessionId()) ?? list[0] ?? null;
  });

  const updateSession = (id: string, fn: (session: AiSession) => AiSession) => {
    sessions.update((list) => list.map((s) => (s.id === id ? fn(s) : s)));
  };

  const ensureActiveSession = (): AiSession => {
    const cur = activeSession();
    if (cur) return cur;
    const fresh = createAiSession("builtin");
    sessions.set([fresh]);
    activeSessionId.set(fresh.id);
    return fresh;
  };

  const resolveKey = async (): Promise<string> => {
    if (aiKey()) return aiKey();
    try {
      const key = await Secrets.get("pally.ai.apiKey");
      if (key) {
        aiKey.set(key);
        return key;
      }
    } catch {
      // 钥匙串不可用时使用空密钥
    }
    return "";
  };

  const askAgent = async (agentId: string, prompt: string, history: AiSession["messages"]): Promise<string> => {
    const s = settings();
    const key = agentId === "builtin" ? await resolveKey() : "";
    const mapped = history.slice(-20).map((m) => ({ role: m.role, content: m.content }));
    return runAgentReply(agentId, prompt, mapped, s.ai.provider, s.ai.model, key);
  };

  const sendAi = async (text: string) => {
    const prompt = text.trim();
    if (!prompt || aiBusy()) return;
    const session = ensureActiveSession();
    ensureAiTab(session.id, true);
    const history = session.messages;
    const agentId = session.agentId;
    updateSession(session.id, (s) => ({
      ...s,
      title: s.messages.length === 0 ? nextSessionTitle(prompt) : s.title,
      messages: [...s.messages, messageOf("user", prompt)].slice(-120),
    }));
    aiBusy.set(true);
    appendOutput(`[ai] ${agentId === "builtin" ? "内置模型" : agentId} 正在处理请求`);
    try {
      const reply = await askAgent(agentId, prompt, history);
      updateSession(session.id, (s) => ({
        ...s,
        messages: [...s.messages, messageOf("assistant", reply)].slice(-120),
      }));
      appendOutput(`[ai] 已收到回复`);
    } catch (err) {
      const msg = `请求失败：${String(err)}`;
      updateSession(session.id, (s) => ({
        ...s,
        messages: [...s.messages, messageOf("assistant", msg)].slice(-120),
      }));
      appendOutput(`[ai] ${msg}`);
    } finally {
      aiBusy.set(false);
    }
  };

  const runAiCollect = async (prompt: string, agentId?: string): Promise<string> => {
    const session = ensureActiveSession();
    const useAgent = agentId ?? session.agentId;
    const history = session.messages;
    ensureAiTab(session.id, true);
    updateSession(session.id, (s) => ({
      ...s,
      title: s.messages.length === 0 ? nextSessionTitle(prompt) : s.title,
      messages: [...s.messages, messageOf("user", prompt)].slice(-120),
    }));
    aiBusy.set(true);
    appendOutput(`[ai] ${useAgent === "builtin" ? "内置模型" : useAgent} 正在处理 Git 请求`);
    try {
      const reply = await askAgent(useAgent, prompt, history);
      updateSession(session.id, (s) => ({
        ...s,
        messages: [...s.messages, messageOf("assistant", reply)].slice(-120),
      }));
      return reply;
    } catch (err) {
      const msg = `请求失败：${String(err)}`;
      updateSession(session.id, (s) => ({
        ...s,
        messages: [...s.messages, messageOf("assistant", msg)].slice(-120),
      }));
      appendOutput(`[ai] ${msg}`);
      throw err;
    } finally {
      aiBusy.set(false);
    }
  };

  const newAiSession = () => {
    const fresh = createAiSession("builtin");
    sessions.update((list) => [...list, fresh].slice(-20));
    activeSessionId.set(fresh.id);
    ensureAiTab(fresh.id, true);
  };

  const deleteAiSession = (id: string) => {
    const tab = aiTabId(id);
    if (tabs().includes(tab)) {
      const rest = tabs().filter((x) => x !== tab);
      tabs.set(rest);
      if (activeId() === tab) {
        activeId.set(rest[rest.length - 1] ?? "");
        cursor.set({ line: 1, column: 1 });
      }
    }
    const next = sessions().filter((s) => s.id !== id);
    if (next.length === 0) {
      const fresh = createAiSession("builtin");
      sessions.set([fresh]);
      activeSessionId.set(fresh.id);
      return;
    }
    sessions.set(next);
    if (activeSessionId() === id) activeSessionId.set(next[next.length - 1].id);
  };

  const selectAgentForActive = (agentId: string) => {
    const session = activeSession();
    if (!session) return;
    updateSession(session.id, (s) => ({ ...s, agentId }));
  };

  const openAiPanel = () => {
    if (!settings().modules.ai) {
      settings.update((s) => ({ ...s, modules: { ...settings().modules, ai: true } }));
    }
    const session = ensureActiveSession();
    ensureAiTab(session.id, true);
  };

  const toggleAiPanel = () => {
    if (!settings().modules.ai) return;
    const id = activeId();
    if (id.startsWith(AI_TAB_PREFIX)) closeTab(id);
    else openAiPanel();
  };

  const selectProject = (id: string) => {
    if (id === activeProjectId()) return;
    const project = projects().find((p) => p.id === id);
    if (!project) return;
    activeProjectId.set(id);
    appendOutput(`[project] 已切换到 ${project.name}`);
  };

  const addProject = (name: string) => {
    const clean = name.trim();
    if (!clean) return;
    const id = `project-${Date.now().toString(36)}`;
    const slug = clean.toLowerCase().replace(/\s+/g, "-");
    projects.update((list) => [...list, { id, name: clean, path: `~/${slug || "project"}` }]);
    activeProjectId.set(id);
    appendOutput(`[project] 已添加项目 ${clean}`);
  };

  const removeProject = (id: string) => {
    if (id === DEFAULT_PROJECT_ID) return;
    const target = projects().find((p) => p.id === id);
    const next = projects().filter((p) => p.id !== id);
    if (next.length === 0) return;
    projects.set(next);
    if (activeProjectId() === id) activeProjectId.set(next[0].id);
    if (target) appendOutput(`[project] 已移除项目 ${target.name}`);
  };

  const generateCommit = async () => {
    if (!settings().modules.ai) {
      appendOutput("[git] AI 模块已在 设置 → 模块 中关闭");
      return;
    }
    if (aiBusy()) return;
    try {
      const status = await fetchGitStatus();
      const changes = status.changes
        .slice(0, 10)
        .map((c) => `${c.code} ${c.path} (${c.status})`)
        .join("\n");
      let snippets = "";
      for (const change of status.changes.slice(0, 3)) {
        try {
          const diff = await fetchGitDiff(change.path);
          snippets += `\n--- ${change.path} ---\n${diff.slice(0, 2500)}\n`;
        } catch {
          // 单个文件的 diff 失败不阻断提交信息生成
        }
      }
      const prompt = `请根据以下 Git 状态与差异，为这次提交生成一条简洁清晰的中文提交信息（不超过 72 个字符，只输出提交信息本身，不要编号、引号或解释）。\n\n分支：${status.branch}\n更改：\n${changes || "（无）"}\n差异片段：\n${snippets || "（无）"}`;
      const reply = await runAiCollect(prompt);
      commitMessage.set(firstLineOf(reply));
      appendOutput("[git] AI 已生成提交信息");
    } catch (err) {
      appendOutput(`[git] 生成提交信息失败：${String(err)}`);
    }
  };

  const resolveConflict = async (conflict: GitConflict) => {
    if (!settings().modules.ai) {
      appendOutput("[git] AI 模块已在 设置 → 模块 中关闭");
      return;
    }
    if (aiBusy()) return;
    try {
      const content = await readRepoFile(conflict.path);
      const prompt = `文件 ${conflict.path} 存在 Git 合并冲突。请解决冲突并只输出解决后的完整文件内容，放在一个 \`\`\` 代码块中，不要任何解释。\n\n${content}`;
      const reply = await runAiCollect(prompt);
      const resolved = extractReplyContent(reply);
      if (!resolved) {
        appendOutput("[git] AI 未返回可写入的内容");
        return;
      }
      const finalText = resolved.endsWith("\n") ? resolved : resolved + "\n";
      const written = await writeRepoFile(conflict.path, finalText);
      appendOutput(`[git] ${written}`);
      gitRefreshSeq.update((n) => n + 1);
    } catch (err) {
      appendOutput(`[git] 冲突处理失败：${String(err)}`);
    }
  };

  const toggleExtension = (id: string, on: boolean) => {
    settings.update((s) => ({ ...s, extensions: { ...settings().extensions, [id]: on } }));
    appendOutput(`[extensions] ${id} ${on ? "已启用" : "已停用"}`);
  };

  type ModuleKey = keyof EditorSettings["modules"];
  const moduleRow = (key: ModuleKey, label: string, icon: string): MenuItem => ({
    label,
    icon,
    checked: settings().modules[key],
    onSelect: () => {
      settings.update((s) => ({ ...s, modules: { ...settings().modules, [key]: !settings().modules[key] } }));
    },
  });

  const selectView = (view: SidebarView) => {
    if (view === "search" && !settings().modules.search) return;
    if (view === "scm" && !settings().modules.git) return;
    if (view === "extensions" && !settings().modules.extensions) return;
    if (sidebarView() === view && sidebarOpen()) {
      sidebarOpen.set(false);
      return;
    }
    sidebarView.set(view);
    sidebarOpen.set(true);
  };

  const showView = (view: SidebarView) => {
    if (view === "search" && !settings().modules.search) return;
    if (view === "scm" && !settings().modules.git) return;
    if (view === "extensions" && !settings().modules.extensions) return;
    sidebarView.set(view);
    sidebarOpen.set(true);
  };

  const finishOnboarding = () => {
    showOnboarding.set(false);
    void Storage.setItem(ONBOARDED_KEY, "1").catch(() => {});
    appendOutput("[onboarding] 引导已完成");
  };

  // ---------- 应用菜单 ----------
  effect(() => {
    const items: MenuItem[] = [
      {
        label: "Pally Code",
        submenu: [
          { role: "about", label: "关于 Pally Code" },
          { type: "separator" },
          { role: "hide", label: "隐藏 Pally Code" },
          { role: "hideOthers", label: "隐藏其他" },
          { role: "showAll", label: "全部显示" },
          { type: "separator" },
          { role: "quit", label: "退出 Pally Code" },
        ],
      },
      {
        label: "文件",
        submenu: [
          { label: "保存", shortcut: "CmdOrCtrl+S", onSelect: saveActive },
          { label: "格式化文档", shortcut: "Alt+Shift+F", onSelect: formatActive },
          { type: "separator" },
          { label: "设置", shortcut: "CmdOrCtrl+,", onSelect: () => openSettings("appearance") },
          { type: "separator" },
          { label: "关闭标签页", shortcut: "CmdOrCtrl+W", onSelect: () => closeTab(activeId()) },
          { type: "separator" },
          { role: "close", label: "关闭窗口" },
        ],
      },
      {
        label: "编辑",
        submenu: [
          { role: "undo", label: "撤销" },
          { role: "redo", label: "重做" },
          { type: "separator" },
          { role: "cut", label: "剪切" },
          { role: "copy", label: "复制" },
          { role: "paste", label: "粘贴" },
          { role: "selectAll", label: "全选" },
        ],
      },
      {
        label: "选择",
        submenu: [{ role: "selectAll", label: "全选" }],
      },
      {
        label: "查看",
        submenu: [
          { label: "切换侧栏", shortcut: "CmdOrCtrl+B", onSelect: () => sidebarOpen.set(!sidebarOpen()) },
          { label: "切换面板", shortcut: "CmdOrCtrl+J", onSelect: () => panelOpen.set(!panelOpen()) },
          { label: "AI 对话", shortcut: "CmdOrCtrl+Shift+A", onSelect: toggleAiPanel },
          { type: "separator" },
          { label: "浅色主题", radio: true, checked: settings().appearance.theme === "light", onSelect: () => settings.update((s) => ({ ...s, appearance: { ...settings().appearance, theme: "light" } })) },
          { label: "深色主题", radio: true, checked: settings().appearance.theme === "dark", onSelect: () => settings.update((s) => ({ ...s, appearance: { ...settings().appearance, theme: "dark" } })) },
          { label: "跟随系统", radio: true, checked: settings().appearance.theme === "system", onSelect: () => settings.update((s) => ({ ...s, appearance: { ...settings().appearance, theme: "system" } })) },
          { type: "separator" },
          { role: "toggleFullScreen", label: "切换全屏" },
        ],
      },
      {
        label: "转到",
        submenu: [
          { label: "资源管理器", onSelect: () => showView("explorer") },
          { label: "搜索", shortcut: "Shift+CmdOrCtrl+F", onSelect: () => showView("search") },
          { label: "源代码管理", onSelect: () => showView("scm") },
          { label: "扩展", onSelect: () => showView("extensions") },
          { type: "separator" },
          { label: "AI 助手", onSelect: openAiPanel },
          { label: "设置", shortcut: "CmdOrCtrl+,", onSelect: () => openSettings("appearance") },
          { type: "separator" },
          { label: "模块", submenu: [
            moduleRow("terminal", "终端", "terminal"),
            moduleRow("git", "源代码管理", "git-branch"),
            moduleRow("search", "搜索", "search"),
            moduleRow("extensions", "扩展", "puzzle"),
            moduleRow("ai", "AI 助手", "sparkles"),
          ] },
        ],
      },
      {
        label: "终端",
        submenu: [{ label: "切换终端", shortcut: "CmdOrCtrl+`", onSelect: () => panelOpen.set(!panelOpen()) }],
      },
      {
        label: "窗口",
        submenu: [
          { role: "minimize", label: "最小化" },
          { role: "zoom", label: "缩放" },
          { type: "separator" },
          { role: "bringAllToFront", label: "前置全部窗口" },
        ],
      },
      {
        label: "帮助",
        submenu: [
          { label: "重新运行引导", onSelect: () => showOnboarding.set(true) },
          { label: "编辑器设置", onSelect: () => openSettings("appearance") },
        ],
      },
    ];
    Menu.setApplicationMenu(items);
  });

  // ---------- 键位（菜单已带快捷键时让位给菜单） ----------
  const keyOffs = [
    keymap.bind("mod+s", () => saveActive(), { when: "always", yieldsToMenu: true }),
    keymap.bind("alt+shift+f", () => formatActive(), { when: "always", yieldsToMenu: true }),
    keymap.bind("mod+b", () => sidebarOpen.set(!sidebarOpen()), { yieldsToMenu: true }),
    keymap.bind("mod+j", () => panelOpen.set(!panelOpen()), { yieldsToMenu: true }),
    keymap.bind("mod+shift+a", toggleAiPanel, { yieldsToMenu: true }),
  ];
  cleanup(() => {
    for (const off of keyOffs) off();
    if (autoTimer) clearTimeout(autoTimer);
  });

  return (
    <View class="relative flex min-h-0 w-full flex-1 flex-col" style={{ backgroundColor: V().canvas }}>
      <View
        desktop={{ windowDrag: true }}
        class="shrink-0 w-full"
        style={{ height: titleBar().height, paddingLeft: titleBar().left }}
      />
      {showOnboarding() ? (
        <Onboarding
          settings={settings()}
          onChange={(next) => settings.set(next)}
          onFinish={finishOnboarding}
          onOpenSection={(section) => {
            finishOnboarding();
            openSettings(section);
          }}
        />
      ) : (
        <View
          class="flex min-h-0 min-w-0 flex-1 flex-col"
          style={{ padding: 8, gap: 8, backgroundColor: V().canvas }}
        >
          <ResizablePanelGroup
            testID="pally-island-horizontal"
            axis="horizontal"
            handleAccessibilityLabel="调整项目侧栏与编辑器宽度"
            style={{ flexGrow: 1, flexBasis: 0, minHeight: 0, minWidth: 0 }}
            handleStyle={{ width: 8, backgroundColor: "transparent" }}
            handleThumbStyle={{ width: 3, height: 34, borderRadius: 2, backgroundColor: V().islandHandle }}
          >
            <ResizablePanel
              size={projectsWidth()}
              minSize={156}
              maxSize={340}
              onResize={({ size }) => projectsWidth.set(size)}
              style={{ flexDirection: "column", minWidth: 0, minHeight: 0 }}
            >
              <ProjectsSidebar
                projects={projects()}
                activeId={activeProjectId()}
                compact={settings().appearance.compact}
                onSelect={selectProject}
                onAdd={addProject}
                onRemove={removeProject}
              />
            </ResizablePanel>

            <ResizablePanel
              minSize={420}
              style={{ flexDirection: "column", minWidth: 0, minHeight: 0 }}
            >
              <ResizablePanelGroup
                testID="pally-island-vertical"
                axis="vertical"
                handleAccessibilityLabel="调整底部面板高度"
                style={{ flexGrow: 1, flexBasis: 0, minHeight: 0, minWidth: 0 }}
                handleStyle={{ height: 8, backgroundColor: "transparent" }}
                handleThumbStyle={{ width: 3, height: 34, borderRadius: 2, backgroundColor: V().islandHandle }}
              >
                <ResizablePanel
                  minSize={180}
                  style={{ flexDirection: "column", minWidth: 0, minHeight: 0 }}
                >
                  <View
                    class="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden"
                    style={{
                      backgroundColor: V().bg,
                      borderRadius: 12,
                      borderWidth: 1,
                      borderColor: V().islandBorder,
                    }}
                  >
                    <Tabs
                      tabs={tabs()}
                      activeId={activeId()}
                      files={workspace().files}
                      dirty={dirty()}
                      settingsOpen={settingsOpen()}
                      extraTitles={diffTitles()}
                      aiTitles={aiTitles()}
                      onSelect={(id) => {
                        if (id.startsWith(AI_TAB_PREFIX)) activeSessionId.set(id.slice(AI_TAB_PREFIX.length));
                        activeId.set(id);
                        cursor.set({ line: 1, column: 1 });
                      }}
                      onClose={closeTab}
                      onSelectSettings={() => openSettings()}
                      onCloseSettings={closeSettings}
                    />
                    {activeAiSession() ? (
                      <AIPanel
                        embedded
                        sessions={sessions()}
                        activeId={activeAiSession()!.id}
                        agents={agents()}
                        busy={aiBusy()}
                        uiFont={F()}
                        onClose={() => closeTab(activeId())}
                        onNewSession={newAiSession}
                        onSelectSession={selectSessionTab}
                        onDeleteSession={deleteAiSession}
                        onSelectAgent={selectAgentForActive}
                        onSend={sendAi}
                        onOpenSettings={() => openSettings("ai")}
                      />
                    ) : activeSettings() ? (
                      <SettingsPage
                        settings={settings()}
                        section={settingsSection()}
                        onSection={(section) => settingsSection.set(section)}
                        onChange={(next) => settings.set(next)}
                        workspaceRoot={workspaceRootOf()}
                        runtimeInfo={runtimeInfoOf()}
                        agents={agents()}
                        gitBranch={gitBranch()}
                        changedCount={gitChanges().length}
                        onFormatActive={formatActive}
                        onSaveActive={saveActive}
                        onResetSettings={() => {
                          settings.set(DEFAULT_SETTINGS);
                          appendOutput("[settings] 已重置为默认设置");
                        }}
                        onRerunOnboarding={() => showOnboarding.set(true)}
                        onOpenAiPanel={openAiPanel}
                        onOpenGit={() => {
                          showView("scm");
                          panelOpen.set(false);
                        }}
                      />
                    ) : activeDiffDoc() ? (
                      <DiffPage
                        doc={activeDiffDoc()!}
                        fontSize={settings().editor.fontSize}
                        lineHeight={settings().editor.lineHeight}
                        fontFamily={settings().editor.fontFamily}
                        contextLines={settings().git.contextLines}
                        layout="unified"
                      />
                    ) : activeFile() ? (
                      <EditorPane
                        file={activeFile()!}
                        content={activeContent()}
                        fontSize={settings().editor.fontSize}
                        lineHeight={settings().editor.lineHeight}
                        tabSize={settings().editor.tabSize}
                        softWrap={settings().editor.softWrap}
                        lineNumbers={settings().editor.lineNumbers}
                        fontFamily={settings().editor.fontFamily}
                        onChange={(value) => changeContent(activeId(), value)}
                        onCursor={changeCursor}
                      />
                    ) : (
                      <Welcome
                        workspaceName={workspace().rootName}
                        onOpenExplorer={() => {
                          sidebarView.set("explorer");
                          sidebarOpen.set(true);
                        }}
                        onOpenSettings={() => openSettings("appearance")}
                        onOpenOnboarding={() => showOnboarding.set(true)}
                      />
                    )}
                  </View>
                </ResizablePanel>

                <ResizablePanel
                  size={panelHeight()}
                  minSize={120}
                  maxSize={520}
                  visible={panelOpen()}
                  onResize={({ size }) => panelHeight.set(size)}
                  style={{ flexDirection: "column", minWidth: 0, minHeight: 0 }}
                >
                  <Panel
                    onClose={() => panelOpen.set(false)}
                    settings={settings()}
                    terminalEnabled={settings().modules.terminal}
                  />
                </ResizablePanel>
              </ResizablePanelGroup>
            </ResizablePanel>

            <ResizablePanel
              size={sidebarWidth()}
              minSize={196}
              maxSize={460}
              visible={sidebarOpen()}
              onResize={({ size }) => sidebarWidth.set(size)}
              style={{ flexDirection: "column", minWidth: 0, minHeight: 0 }}
            >
              <Sidebar
                view={sidebarView()}
                workspace={workspace()}
                contents={contents()}
                dirty={dirty()}
                activeId={activeId()}
                expanded={expanded()}
                query={query()}
                compact={settings().appearance.compact}
                outlineDepth={settings().markdown.outlineDepth}
                modules={settings().modules}
                extensionState={settings().extensions}
                gitBranch={gitBranch()}
                gitError={gitError()}
                gitBusy={gitBusy()}
                gitChanges={gitChanges()}
                gitHistory={gitHistory()}
                gitConflicts={gitConflicts()}
                commitMessage={commitMessage()}
                aiBusy={aiBusy()}
                onToggleFolder={toggleFolder}
                onOpenFile={openFile}
                onQuery={(text) => query.set(text)}
                onRefreshGit={() => gitRefreshSeq.update((n) => n + 1)}
                onOpenCommit={openCommit}
                onOpenChange={openChange}
                onCommitMessage={(text) => commitMessage.set(text)}
                onCommit={doCommit}
                onGenerateCommit={generateCommit}
                onResolveConflict={resolveConflict}
                onToggleExtension={toggleExtension}
              />
            </ResizablePanel>
          </ResizablePanelGroup>

          <StatusBar
            activeView={sidebarView()}
            sidebarOpen={sidebarOpen()}
            onSelectView={selectView}
            settingsOpen={activeSettings()}
            onOpenSettings={() => openSettings("appearance")}
            crumbs={crumbs()}
            line={cursor().line}
            column={cursor().column}
            language={activeSettings() ? "settings" : activeDiffDoc() ? "diff" : activeAiSession() ? "ai" : activeFile()?.language ?? "plaintext"}
            dirtyCount={dirtyCount()}
            branch={gitBranch()}
            changedCount={gitChanges().length}
            panelOpen={panelOpen()}
            onTogglePanel={() => panelOpen.set(!panelOpen())}
            onToggleSidebar={() => sidebarOpen.set(!sidebarOpen())}
            modules={settings().modules}
          />
        </View>
      )}
    </View>
  );
}
