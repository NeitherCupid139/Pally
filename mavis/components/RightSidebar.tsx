// [INPUT]: 依赖 nsgo 的 Scroll/signal/Text/View/WebView、nsgo/base 的 ResizablePanelGroup/ResizablePanel/Terminal、components/ui 的 Icon/Input、../../editor/components/Sidebar、../../editor/workspace、../../editor/git、../../editor/theme、../workbench 的 Workbench/RightTool/WorkbenchTab、./Icon、../theme 的 C/FONT/MONO
// [OUTPUT]: 导出 RightSidebar（全高无底色右侧边栏：按需添加 文件/Git/多开终端/浏览器预览，支持上下/左右分屏与将标签移至中栏或底栏，打开文件/Diff 直达中栏新标签页）
// [POS]: mavis/components 的右侧工作区侧边栏。与 TopBar/BottomPanel 共享 Workbench 状态，供 MavisApp 与 gallery/pages 同源挂载。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { Scroll, signal, Text, View, WebView } from "nsgo";
import { ResizablePanel, ResizablePanelGroup, Terminal } from "nsgo/base";
import { Icon } from "../../components/ui/icon";
import { Input } from "../../components/ui/input";
import { Sidebar as EditorSidebar } from "../../editor/components/Sidebar";
import {
  commitGit,
  fetchGitConflicts,
  fetchGitDiff,
  fetchGitLog,
  fetchGitShow,
  fetchGitStatus,
  readRepoFile,
  workspaceRootOf,
  type GitChange,
  type GitCommit,
  type GitConflict,
} from "../../editor/git";
import { V } from "../../editor/theme";
import { VSCODE_WORKSPACE } from "../../editor/workspace";
import { C, FONT, MONO } from "../theme";
import { tabIconOf, type RightTool, type Workbench, type WorkbenchTab } from "../workbench";
import { Icon as MavisIcon } from "./Icon";

export type { RightTool };

const TOOL_CATALOG: { id: RightTool; label: string; icon: string }[] = [
  { id: "files", label: "文件", icon: "folder" },
  { id: "git", label: "Git", icon: "git-branch" },
  { id: "terminal", label: "终端", icon: "terminal" },
  { id: "browser", label: "浏览器预览", icon: "globe" },
];

function buildInitialContents(): Record<string, string> {
  const map: Record<string, string> = {};
  for (const id of Object.keys(VSCODE_WORKSPACE.files)) {
    map[id] = VSCODE_WORKSPACE.files[id].content;
  }
  return map;
}

export function RightSidebar(props: {
  workbench: Workbench;
  dragRegion?: boolean;
}) {
  const wb = props.workbench;

  const contents = signal<Record<string, string>>(buildInitialContents());
  const activeFileId = signal("src/main.ts");
  const expanded = signal<Record<string, boolean>>({ src: true, "notes-signals": true });
  const query = signal("");
  const gitBranch = signal("");
  const gitError = signal("");
  const gitBusy = signal(false);
  const gitChanges = signal<GitChange[]>([]);
  const gitHistory = signal<GitCommit[]>([]);
  const gitConflicts = signal<GitConflict[]>([]);
  const commitMessage = signal("");

  const urlDraft = signal("http://localhost:5173");
  const urlCommitted = signal("http://localhost:5173");
  const reloadTick = signal(0);

  const refreshGit = () => {
    gitBusy.set(true);
    void Promise.all([fetchGitStatus(), fetchGitLog(20), fetchGitConflicts()])
      .then(([st, log, conflicts]) => {
        gitBranch.set(st.branch);
        gitChanges.set(st.changes);
        gitError.set(st.error ?? "");
        gitHistory.set(log);
        gitConflicts.set(conflicts);
      })
      .finally(() => gitBusy.set(false));
  };

  refreshGit();

  const toggleFolder = (id: string) => {
    expanded.update((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const openFile = (id: string) => {
    activeFileId.set(id);
    const file = VSCODE_WORKSPACE.files[id];
    if (!file) return;
    wb.openCenterFile(id, file.name, contents()[id] ?? file.content);
  };

  const openChange = (change: GitChange) => {
    const title = `${change.code} ${change.path.split("/").pop() ?? change.path}`;
    wb.openCenterDiff(`change:${change.path}`, title, "正在加载差异…");
    void fetchGitDiff(change.path)
      .then((diff) => wb.openCenterDiff(`change:${change.path}`, title, diff.trim() || "暂无差异输出。"))
      .catch((err) => wb.openCenterDiff(`change:${change.path}`, title, String(err)));
  };

  const openCommit = (commit: GitCommit) => {
    const title = `${commit.shortHash} ${commit.subject}`;
    wb.openCenterDiff(`commit:${commit.hash}`, title, "正在加载提交详情…");
    void fetchGitShow(commit.hash)
      .then((patch) => wb.openCenterDiff(`commit:${commit.hash}`, title, patch.trim() || "无补丁内容。"))
      .catch((err) => wb.openCenterDiff(`commit:${commit.hash}`, title, String(err)));
  };

  const resolveConflict = (conflict: GitConflict) => {
    const title = `冲突 · ${conflict.path.split("/").pop() ?? conflict.path}`;
    wb.openCenterDiff(`conflict:${conflict.path}`, title, "正在读取冲突文件…");
    void readRepoFile(conflict.path)
      .then((text) => wb.openCenterDiff(`conflict:${conflict.path}`, title, text || "空文件。"))
      .catch((err) => wb.openCenterDiff(`conflict:${conflict.path}`, title, String(err)));
  };

  const generateCommit = () => {
    const list = gitChanges();
    if (list.length === 0) {
      commitMessage.set("chore: update workspace");
      return;
    }
    const head = list
      .slice(0, 3)
      .map((c) => c.path.split("/").pop() ?? c.path)
      .join(", ");
    const more = list.length > 3 ? ` (+${list.length - 3})` : "";
    commitMessage.set(`chore: update ${head}${more}`);
  };

  const submitCommit = () => {
    const msg = commitMessage().trim();
    if (!msg) return;
    gitBusy.set(true);
    void commitGit(msg)
      .then(() => {
        commitMessage.set("");
        refreshGit();
      })
      .catch((err) => {
        gitError.set(String(err));
        gitBusy.set(false);
      });
  };

  const navigateUrl = () => {
    const raw = urlDraft().trim();
    if (!raw) return;
    const normalized = /^https?:\/\//i.test(raw) ? raw : `http://${raw}`;
    urlDraft.set(normalized);
    urlCommitted.set(normalized);
    reloadTick.update((n) => n + 1);
  };

  const primaryTab = (): WorkbenchTab | null => {
    const id = wb.activeRightId();
    if (!id) return null;
    return wb.rightTabs().find((t) => t.id === id) ?? null;
  };
  const secondaryTab = (): WorkbenchTab | null => {
    if (wb.rightSplit() === "none") return null;
    const id = wb.rightSecondaryId();
    if (!id) return null;
    return wb.rightTabs().find((t) => t.id === id) ?? null;
  };

  const showPicker = () => wb.rightPicking() || primaryTab() === null;
  const terminalTabs = () => wb.rightTabs().filter((t) => t.kind === "terminal");

  const renderNonTerminal = (tab: WorkbenchTab) => {
    if (tab.kind === "browser") {
      return (
        <View style={{ flex: 1, minHeight: 0, flexDirection: "column" }}>
          <View
            style={{
              flexShrink: 0,
              flexDirection: "row",
              alignItems: "center",
              gap: 6,
              paddingLeft: 10,
              paddingRight: 10,
              paddingTop: 8,
              paddingBottom: 8,
              borderBottomWidth: 0.5,
              borderBottomColor: C.borderLight,
            }}
          >
            <View style={{ flex: 1, minWidth: 0 }}>
              <Input
                placeholder="http://localhost:5173"
                value={urlDraft()}
                onChange={(t) => urlDraft.set(t)}
                onSubmit={navigateUrl}
              />
            </View>
            <View
              role="button"
              accessibilityLabel="前往网址"
              onPress={navigateUrl}
              hoverStyle={{ backgroundColor: C.hover }}
              style={{
                width: 28,
                height: 28,
                alignItems: "center",
                justifyContent: "center",
                borderRadius: 7,
                cursor: "pointer",
              }}
            >
              <Icon name="play" size={13} color={C.text} />
            </View>
          </View>
          <Each of={[reloadTick()]} key={(n) => String(n)}>
            {() => <WebView src={urlCommitted()} class="min-h-0 min-w-0 flex-1" />}
          </Each>
        </View>
      );
    }

    if (tab.kind === "file" || tab.kind === "git-diff") {
      return (
        <Scroll class="min-h-0 flex-1" contentStyle={{ padding: 12 }}>
          <Text style={{ fontFamily: MONO, fontSize: 11, lineHeight: 18, color: C.text }}>
            {tab.body ?? ""}
          </Text>
        </Scroll>
      );
    }

    return (
      <EditorSidebar
        flat
        view={tab.kind === "git" ? "scm" : "explorer"}
        workspace={VSCODE_WORKSPACE}
        contents={contents()}
        dirty={{}}
        activeId={activeFileId()}
        expanded={expanded()}
        query={query()}
        compact={false}
        outlineDepth={3}
        modules={{ search: false, git: true, extensions: false }}
        extensionState={{}}
        gitBranch={gitBranch()}
        gitError={gitError()}
        gitBusy={gitBusy()}
        gitChanges={gitChanges()}
        gitHistory={gitHistory()}
        gitConflicts={gitConflicts()}
        commitMessage={commitMessage()}
        aiBusy={false}
        onToggleFolder={toggleFolder}
        onOpenFile={openFile}
        onQuery={(t) => query.set(t)}
        onRefreshGit={refreshGit}
        onOpenCommit={openCommit}
        onOpenChange={openChange}
        onCommitMessage={(t) => commitMessage.set(t)}
        onCommit={submitCommit}
        onGenerateCommit={generateCommit}
        onResolveConflict={resolveConflict}
        onToggleExtension={(id) => activeFileId.set(id)}
      />
    );
  };

  const renderTerminalSlot = (visibleTab: WorkbenchTab | null) => {
    const show = () => visibleTab !== null && visibleTab.kind === "terminal";
    return (
      <View
        style={{
          flex: show() ? 1 : 0,
          display: show() ? "flex" : "none",
          minHeight: 0,
          flexDirection: "column",
        }}
      >
        <Each of={terminalTabs()} key={(t) => t.id}>
          {(t) => {
            const isActive = () => show() && visibleTab?.id === t().id;
            return (
              <View
                style={{
                  flex: isActive() ? 1 : 0,
                  display: isActive() ? "flex" : "none",
                  minHeight: 0,
                  flexDirection: "column",
                }}
              >
                <Terminal
                  class="min-h-0 min-w-0 flex-1"
                  command={["/bin/zsh", "-l"]}
                  dir={workspaceRootOf()}
                  scrollback={2000}
                  cursor="block"
                  cursorBlink={true}
                  fontFamily="Menlo"
                  fontSize={12}
                  paddingX={12}
                  paddingY={8}
                  paddingColor="background"
                  theme={V().dark ? "GitHub Dark Default" : "GitHub Light Default"}
                  autoFocus={false}
                  allowClipboardRead={true}
                  allowClipboardWrite={true}
                  accessibilityLabel={t().title}
                />
              </View>
            );
          }}
        </Each>
      </View>
    );
  };

  const splitLabel = () => {
    if (wb.rightSplit() === "vertical") return "上下分屏（点击切左右分屏）";
    if (wb.rightSplit() === "horizontal") return "左右分屏（点击关闭分屏）";
    return "开启分屏（上下分屏）";
  };

  return (
    <View
      style={{
        flex: 1,
        width: "100%",
        minWidth: 0,
        height: "100%",
        flexDirection: "column",
        backgroundColor: C.bg,
        borderLeftWidth: 0.5,
        borderLeftColor: C.border,
      }}
    >
      {/* 56px 顶栏 */}
      <View
        desktop={{ windowDrag: props.dragRegion === true }}
        style={{
          height: 56,
          flexShrink: 0,
          flexDirection: "row",
          alignItems: "center",
          gap: 4,
          paddingLeft: 8,
          paddingRight: 8,
          borderBottomWidth: 0.5,
          borderBottomColor: C.borderLight,
        }}
      >
        <Scroll
          horizontal
          showsHorizontalScrollIndicator={false}
          style={{ flex: 1, minWidth: 0 }}
          contentStyle={{ flexDirection: "row", alignItems: "center", gap: 2 }}
        >
          <Each of={wb.rightTabs()} key={(t) => t.id}>
            {(t) => {
              const active = () => !wb.rightPicking() && wb.activeRightId() === t().id;
              const isSecondary = () => wb.rightSplit() !== "none" && wb.rightSecondaryId() === t().id;
              return (
                <View
                  role="tab"
                  accessibilityLabel={t().title}
                  onPress={() => {
                    if (wb.rightSplit() !== "none" && active()) return;
                    wb.activeRightId.set(t().id);
                    wb.rightPicking.set(false);
                  }}
                  hoverStyle={{ backgroundColor: C.hover }}
                  style={{
                    height: 28,
                    flexShrink: 0,
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 4,
                    paddingLeft: 7,
                    paddingRight: 4,
                    borderRadius: 7,
                    backgroundColor: active() ? C.fill : "transparent",
                    cursor: "pointer",
                  }}
                >
                  <Icon
                    name={tabIconOf(t().kind)}
                    size={12}
                    color={active() || isSecondary() ? C.text : C.text3}
                  />
                  <Text
                    style={{
                      fontFamily: FONT,
                      fontSize: 12,
                      lineHeight: 16,
                      fontWeight: active() ? "600" : "400",
                      color: active() || isSecondary() ? C.text : C.text2,
                      numberOfLines: 1,
                    }}
                  >
                    {t().title}
                  </Text>
                  <View
                    role="button"
                    accessibilityLabel={`移至底部 ${t().title}`}
                    onPress={() => wb.moveTab(t().id, "right", "bottom")}
                    hoverStyle={{ backgroundColor: C.press }}
                    style={{
                      width: 15,
                      height: 15,
                      alignItems: "center",
                      justifyContent: "center",
                      borderRadius: 4,
                      cursor: "pointer",
                    }}
                  >
                    <Icon name="arrow-down" size={10} color={C.text3} />
                  </View>
                  <View
                    role="button"
                    accessibilityLabel={`关闭 ${t().title}`}
                    onPress={() => wb.closeTab("right", t().id)}
                    hoverStyle={{ backgroundColor: C.press }}
                    style={{
                      width: 15,
                      height: 15,
                      alignItems: "center",
                      justifyContent: "center",
                      borderRadius: 4,
                      cursor: "pointer",
                    }}
                  >
                    <Icon name="x" size={10} color={C.text3} />
                  </View>
                </View>
              );
            }}
          </Each>

          <View
            role="button"
            accessibilityLabel="选择工具"
            onPress={() => wb.rightPicking.set(!wb.rightPicking())}
            hoverStyle={{ backgroundColor: C.hover }}
            style={{
              width: 26,
              height: 26,
              flexShrink: 0,
              alignItems: "center",
              justifyContent: "center",
              borderRadius: 7,
              cursor: "pointer",
            }}
          >
            <Icon name="plus" size={14} color={wb.rightPicking() ? C.text : C.text2} />
          </View>
        </Scroll>

        <View
          role="button"
          accessibilityLabel={splitLabel()}
          onPress={() => wb.cycleRightSplit()}
          hoverStyle={{ backgroundColor: C.hover }}
          style={{
            width: 26,
            height: 26,
            flexShrink: 0,
            alignItems: "center",
            justifyContent: "center",
            borderRadius: 7,
            backgroundColor: wb.rightSplit() !== "none" ? C.fill : "transparent",
            cursor: "pointer",
          }}
        >
          <Icon name="layout-grid" size={14} color={wb.rightSplit() !== "none" ? C.text : C.text2} />
        </View>

        <View
          role="button"
          accessibilityLabel="收起右侧栏"
          onPress={() => wb.rightOpen.set(false)}
          hoverStyle={{ backgroundColor: C.hover }}
          style={{
            width: 30,
            height: 30,
            flexShrink: 0,
            alignItems: "center",
            justifyContent: "center",
            borderRadius: 8,
            cursor: "pointer",
          }}
        >
          <MavisIcon name="workspace" size={20} color={C.text} />
        </View>
      </View>

      {/* 内容区：纯白无额外底色，支持单栏 / 上下分 / 左右分 */}
      {showPicker() ? (
        <View style={{ flex: 1, minHeight: 0, flexDirection: "column", padding: 12, gap: 4 }}>
          {TOOL_CATALOG.map((item) => {
            const addedCount = () => wb.rightTabs().filter((t) => t.kind === item.id).length;
            return (
              <View
                role="button"
                accessibilityLabel={item.id === "terminal" ? "新建终端" : `打开 ${item.label}`}
                onPress={() => wb.openRightTool(item.id)}
                hoverStyle={{ backgroundColor: C.hover }}
                style={{
                  height: 40,
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 10,
                  paddingLeft: 10,
                  paddingRight: 10,
                  borderRadius: 8,
                  cursor: "pointer",
                }}
              >
                <Icon name={item.icon} size={16} color={C.text} />
                <Text style={{ flex: 1, fontFamily: FONT, fontSize: 13, fontWeight: "500", color: C.text }}>
                  {item.label}
                </Text>
                {item.id === "terminal" ? (
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                    {addedCount() > 0 ? (
                      <Text style={{ fontFamily: MONO, fontSize: 11, color: C.text3 }}>{String(addedCount())}</Text>
                    ) : null}
                    <Icon name="plus" size={14} color={C.text3} />
                  </View>
                ) : addedCount() > 0 ? (
                  <Icon name="check" size={14} color={C.text3} />
                ) : null}
              </View>
            );
          })}
        </View>
      ) : wb.rightSplit() !== "none" ? (
        <ResizablePanelGroup
          axis={wb.rightSplit() === "vertical" ? "vertical" : "horizontal"}
          handleAccessibilityLabel="调整分屏比例"
          style={{ flexGrow: 1, flexBasis: 0, minHeight: 0, minWidth: 0 }}
          handleStyle={
            wb.rightSplit() === "vertical"
              ? { height: 5, backgroundColor: "transparent", borderTopWidth: 0.5, borderTopColor: C.border }
              : { width: 5, backgroundColor: "transparent", borderLeftWidth: 0.5, borderLeftColor: C.border }
          }
        >
          <ResizablePanel minSize={120} style={{ flexDirection: "column", minWidth: 0, minHeight: 0 }}>
            {primaryTab()?.kind === "terminal"
              ? renderTerminalSlot(primaryTab())
              : primaryTab()
                ? renderNonTerminal(primaryTab() as WorkbenchTab)
                : null}
          </ResizablePanel>
          <ResizablePanel minSize={120} style={{ flexDirection: "column", minWidth: 0, minHeight: 0 }}>
            {secondaryTab() ? (
              secondaryTab()?.kind === "terminal" ? (
                <Scroll class="min-h-0 flex-1" contentStyle={{ padding: 12 }}>
                  <Text style={{ fontFamily: FONT, fontSize: 12, color: C.text3 }}>
                    分屏终端请在主区域或底部栏操作
                  </Text>
                </Scroll>
              ) : (
                renderNonTerminal(secondaryTab() as WorkbenchTab)
              )
            ) : (
              <View style={{ flex: 1, minHeight: 0, flexDirection: "column", padding: 12, gap: 4 }}>
                {wb.rightTabs().map((t) => (
                  <View
                    role="button"
                    accessibilityLabel={`在分屏打开 ${t.title}`}
                    onPress={() => wb.rightSecondaryId.set(t.id)}
                    hoverStyle={{ backgroundColor: C.hover }}
                    style={{
                      height: 34,
                      flexDirection: "row",
                      alignItems: "center",
                      gap: 8,
                      paddingLeft: 8,
                      paddingRight: 8,
                      borderRadius: 7,
                      cursor: "pointer",
                    }}
                  >
                    <Icon name={tabIconOf(t.kind)} size={14} color={C.text2} />
                    <Text style={{ fontFamily: FONT, fontSize: 12.5, color: C.text }}>{t.title}</Text>
                  </View>
                ))}
              </View>
            )}
          </ResizablePanel>
        </ResizablePanelGroup>
      ) : (
        <View style={{ flex: 1, minHeight: 0, flexDirection: "column" }}>
          {renderTerminalSlot(primaryTab())}
          {primaryTab() && primaryTab()?.kind !== "terminal"
            ? renderNonTerminal(primaryTab() as WorkbenchTab)
            : null}
        </View>
      )}
    </View>
  );
}
