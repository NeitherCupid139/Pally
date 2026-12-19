// [INPUT]: 依赖 nsgo 的 signal
// [OUTPUT]: 导出 ToolKind/DockZone/SplitMode/WorkbenchTab 类型与 createWorkbench（集中管理中栏/右栏/底栏标签页、分屏模式、面板开关与跨区移动）
// [POS]: mavis/ 的工作台布局状态层。供 MavisApp 与 gallery/pages 同源持有，驱动 TopBar 标签栏、WorkspacePanel Git 状态、BottomPanel 与 RightSidebar。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { signal } from "nsgo";

export type ToolKind = "chat" | "files" | "file" | "git" | "git-diff" | "terminal" | "browser";
export type RightTool = "files" | "git" | "terminal" | "browser";
export type DockZone = "center" | "right" | "bottom";
export type SplitMode = "none" | "vertical" | "horizontal";

export interface WorkbenchTab {
  id: string;
  kind: ToolKind;
  title: string;
  fileId?: string;
  body?: string;
  url?: string;
}

export function tabIconOf(kind: ToolKind): string {
  switch (kind) {
    case "chat":
      return "message-circle";
    case "files":
      return "folder";
    case "file":
      return "file-code";
    case "git":
    case "git-diff":
      return "git-branch";
    case "terminal":
      return "terminal";
    case "browser":
      return "globe";
  }
}

export function createWorkbench() {
  let termSeq = 1;

  const centerTabs = signal<WorkbenchTab[]>([{ id: "chat", kind: "chat", title: "对话" }]);
  const activeCenterId = signal("chat");

  const rightTabs = signal<WorkbenchTab[]>([]);
  const activeRightId = signal<string | null>(null);
  const rightPicking = signal(true);
  const rightSplit = signal<SplitMode>("none");
  const rightSecondaryId = signal<string | null>(null);

  const bottomTabs = signal<WorkbenchTab[]>([{ id: "term-1", kind: "terminal", title: "终端 1" }]);
  const activeBottomId = signal<string | null>("term-1");

  const rightOpen = signal(false);
  const bottomOpen = signal(false);
  const rightWidth = signal(380);
  const bottomHeight = signal(240);

  const getList = (zone: DockZone) =>
    zone === "center" ? centerTabs : zone === "right" ? rightTabs : bottomTabs;

  const getActive = (zone: DockZone) =>
    zone === "center" ? activeCenterId : zone === "right" ? activeRightId : activeBottomId;

  const focusTab = (zone: DockZone, tabId: string) => {
    if (zone === "center") {
      activeCenterId.set(tabId);
    } else if (zone === "right") {
      activeRightId.set(tabId);
      rightPicking.set(false);
      rightOpen.set(true);
    } else {
      activeBottomId.set(tabId);
      bottomOpen.set(true);
    }
  };

  const openCenterTab = (tab: WorkbenchTab) => {
    const existing = centerTabs().find((t) => t.id === tab.id);
    if (existing) {
      centerTabs.update((list) => list.map((t) => (t.id === tab.id ? { ...t, ...tab } : t)));
    } else {
      centerTabs.update((list) => [...list, tab]);
    }
    activeCenterId.set(tab.id);
  };

  const openCenterFile = (fileId: string, title: string, content: string) => {
    openCenterTab({ id: `file:${fileId}`, kind: "file", title, fileId, body: content });
  };

  const openCenterDiff = (key: string, title: string, body: string) => {
    openCenterTab({ id: `diff:${key}`, kind: "git-diff", title, body });
  };

  const addTerminal = (zone: "right" | "bottom" | "center") => {
    termSeq += 1;
    const tab: WorkbenchTab = { id: `term-${termSeq}`, kind: "terminal", title: `终端 ${termSeq}` };
    const listSig = getList(zone);
    listSig.update((list) => [...list, tab]);
    focusTab(zone, tab.id);
    return tab;
  };

  const openRightTool = (tool: RightTool) => {
    rightOpen.set(true);
    if (tool === "terminal") {
      addTerminal("right");
      return;
    }
    const existing = rightTabs().find((t) => t.kind === tool);
    if (existing) {
      if (rightSplit() !== "none" && activeRightId() !== existing.id) {
        rightSecondaryId.set(existing.id);
      } else {
        activeRightId.set(existing.id);
      }
      rightPicking.set(false);
      return;
    }
    const meta: Record<Exclude<RightTool, "terminal">, string> = {
      files: "文件",
      git: "Git",
      browser: "浏览器预览",
    };
    const tab: WorkbenchTab = { id: `tool:${tool}`, kind: tool, title: meta[tool], url: "http://localhost:5173" };
    rightTabs.update((list) => [...list, tab]);
    if (rightSplit() !== "none" && activeRightId() !== null && rightSecondaryId() === null) {
      rightSecondaryId.set(tab.id);
    } else {
      activeRightId.set(tab.id);
    }
    rightPicking.set(false);
  };

  const closeTab = (zone: DockZone, tabId: string) => {
    if (zone === "center" && tabId === "chat") return;
    const listSig = getList(zone);
    const activeSig = getActive(zone);
    const next = listSig().filter((t) => t.id !== tabId);
    listSig.set(next);

    if (zone === "right" && rightSecondaryId() === tabId) {
      const fallback = next.find((t) => t.id !== activeRightId()) ?? null;
      rightSecondaryId.set(fallback?.id ?? null);
      if (!fallback) rightSplit.set("none");
    }

    if (activeSig() === tabId) {
      if (next.length > 0) {
        activeSig.set(next[next.length - 1].id);
      } else if (zone === "center") {
        activeCenterId.set("chat");
      } else if (zone === "right") {
        activeRightId.set(null);
        rightPicking.set(true);
        rightSplit.set("none");
      } else {
        activeBottomId.set(null);
        bottomOpen.set(false);
      }
    }
  };

  const moveTab = (tabId: string, from: DockZone, to: DockZone) => {
    if (from === to) return;
    if (from === "center" && tabId === "chat") return;
    const fromList = getList(from);
    const tab = fromList().find((t) => t.id === tabId);
    if (!tab) return;

    closeTab(from, tabId);
    const toList = getList(to);
    if (!toList().some((t) => t.id === tab.id)) {
      toList.update((list) => [...list, tab]);
    }
    focusTab(to, tab.id);
  };

  const cycleRightSplit = () => {
    const cur = rightSplit();
    const tabs = rightTabs();
    if (cur === "none") {
      rightSplit.set("vertical");
      if (!rightSecondaryId() && tabs.length >= 2) {
        const other = tabs.find((t) => t.id !== activeRightId());
        rightSecondaryId.set(other?.id ?? null);
      }
    } else if (cur === "vertical") {
      rightSplit.set("horizontal");
    } else {
      rightSplit.set("none");
      rightSecondaryId.set(null);
    }
  };

  return {
    centerTabs,
    activeCenterId,
    rightTabs,
    activeRightId,
    rightPicking,
    rightSplit,
    rightSecondaryId,
    bottomTabs,
    activeBottomId,
    rightOpen,
    bottomOpen,
    rightWidth,
    bottomHeight,
    focusTab,
    openCenterTab,
    openCenterFile,
    openCenterDiff,
    addTerminal,
    openRightTool,
    closeTab,
    moveTab,
    cycleRightSplit,
  };
}

export type Workbench = ReturnType<typeof createWorkbench>;
