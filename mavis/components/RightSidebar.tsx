// [INPUT]: 依赖 nsgo 的 Scroll/signal/Text/View/WebView、nsgo/base 的 Terminal、components/ui 的 Icon/Input、../../editor/components/Sidebar、../../editor/workspace 的 VSCODE_WORKSPACE、../../editor/git 的真实 Git 桥与 workspaceRootOf、../../editor/theme 的 V()/F()、./Icon、../theme 的 C/FONT/MONO
// [OUTPUT]: 导出 RightSidebar（全高无底色右侧边栏：按需选择添加 文件/Git/终端/浏览器预览，头部承载已开标签、新增入口与收起钮）与 RightTool 类型
// [POS]: mavis/components 的右侧工作区侧边栏。从顶到底占满整栏高度，收起后入口回到 TopBar 右上；供 MavisApp 与 gallery/pages 同源挂载。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { effect, Scroll, signal, Text, View, WebView } from "nsgo";
import { Terminal } from "nsgo/base";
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
import { F, V } from "../../editor/theme";
import { VSCODE_WORKSPACE } from "../../editor/workspace";
import { C, FONT, MONO } from "../theme";
import { Icon as MavisIcon } from "./Icon";

export type RightTool = "files" | "git" | "terminal" | "browser";

const TOOL_CATALOG: { id: RightTool; label: string; icon: string }[] = [
  { id: "files", label: "文件", icon: "folder" },
  { id: "git", label: "Git", icon: "git-branch" },
  { id: "terminal", label: "终端", icon: "terminal" },
  { id: "browser", label: "浏览器预览", icon: "globe" },
];

function toolMeta(id: RightTool) {
  return TOOL_CATALOG.find((t) => t.id === id) ?? TOOL_CATALOG[0];
}

function buildInitialContents(): Record<string, string> {
  const map: Record<string, string> = {};
  for (const id of Object.keys(VSCODE_WORKSPACE.files)) {
    map[id] = VSCODE_WORKSPACE.files[id].content;
  }
  return map;
}

interface PreviewDoc {
  title: string;
  body: string;
}

export function RightSidebar(props: {
  initialTool?: RightTool | null;
  focusRequest?: { tool: RightTool; seq: number } | null;
  dragRegion?: boolean;
  onClose: () => void;
}) {
  const openTools = signal<RightTool[]>(props.initialTool ? [props.initialTool] : []);
  const activeTool = signal<RightTool | null>(props.initialTool ?? null);
  const picking = signal(props.initialTool == null);
  let lastSeq = props.focusRequest?.seq ?? 0;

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
  const preview = signal<PreviewDoc | null>(null);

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

  if (props.initialTool === "git") refreshGit();

  const selectTool = (tool: RightTool) => {
    if (!openTools().includes(tool)) {
      openTools.update((list) => [...list, tool]);
    }
    activeTool.set(tool);
    picking.set(false);
    preview.set(null);
    if (tool === "git") refreshGit();
  };

  effect(() => {
    const req = props.focusRequest;
    if (req && req.seq !== lastSeq) {
      lastSeq = req.seq;
      selectTool(req.tool);
    }
  });

  const closeTool = (tool: RightTool) => {
    const next = openTools().filter((t) => t !== tool);
    openTools.set(next);
    preview.set(null);
    if (activeTool() === tool) {
      if (next.length > 0) {
        activeTool.set(next[next.length - 1]);
      } else {
        activeTool.set(null);
        picking.set(true);
      }
    }
  };

  const toggleFolder = (id: string) => {
    expanded.update((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const openFile = (id: string) => {
    activeFileId.set(id);
    const file = VSCODE_WORKSPACE.files[id];
    if (!file) return;
    preview.set({ title: file.name, body: contents()[id] ?? file.content });
  };

  const openChange = (change: GitChange) => {
    preview.set({ title: `${change.code} ${change.path}`, body: "正在加载差异…" });
    void fetchGitDiff(change.path)
      .then((diff) => preview.set({ title: change.path, body: diff.trim() || "暂无差异输出。" }))
      .catch((err) => preview.set({ title: change.path, body: String(err) }));
  };

  const openCommit = (commit: GitCommit) => {
    preview.set({ title: `${commit.shortHash} ${commit.subject}`, body: "正在加载提交详情…" });
    void fetchGitShow(commit.hash)
      .then((patch) =>
        preview.set({ title: `${commit.shortHash} ${commit.subject}`, body: patch.trim() || "无补丁内容。" }),
      )
      .catch((err) => preview.set({ title: commit.shortHash, body: String(err) }));
  };

  const resolveConflict = (conflict: GitConflict) => {
    preview.set({ title: `冲突 · ${conflict.path}`, body: "正在读取冲突文件…" });
    void readRepoFile(conflict.path)
      .then((text) => preview.set({ title: `冲突 · ${conflict.path}`, body: text || "空文件。" }))
      .catch((err) => preview.set({ title: conflict.path, body: String(err) }));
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

  const showPicker = () => picking() || activeTool() === null;

  return (
    <View
      style={{
        width: 340,
        flexShrink: 0,
        height: "100%",
        flexDirection: "column",
        backgroundColor: C.bg,
        borderLeftWidth: 0.5,
        borderLeftColor: C.border,
      }}
    >
      {/* 56px 顶栏：与左侧栏及主 TopBar 齐平，收起按钮位于右上 */}
      <View
        desktop={{ windowDrag: props.dragRegion === true }}
        style={{
          height: 56,
          flexShrink: 0,
          flexDirection: "row",
          alignItems: "center",
          gap: 4,
          paddingLeft: 10,
          paddingRight: 8,
          borderBottomWidth: 0.5,
          borderBottomColor: C.borderLight,
        }}
      >
        <View style={{ flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: 2 }}>
          <Each of={openTools()} key={(t) => t}>
            {(t) => {
              const meta = toolMeta(t());
              const active = () => !picking() && activeTool() === t();
              return (
                <View
                  role="tab"
                  accessibilityLabel={meta.label}
                  onPress={() => {
                    activeTool.set(t());
                    picking.set(false);
                    preview.set(null);
                  }}
                  hoverStyle={{ backgroundColor: C.hover }}
                  style={{
                    height: 28,
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 5,
                    paddingLeft: 8,
                    paddingRight: 5,
                    borderRadius: 7,
                    cursor: "pointer",
                  }}
                >
                  <Icon name={meta.icon} size={13} color={active() ? C.text : C.text3} />
                  <Text
                    style={{
                      fontFamily: FONT,
                      fontSize: 12,
                      lineHeight: 16,
                      fontWeight: active() ? "600" : "400",
                      color: active() ? C.text : C.text2,
                      numberOfLines: 1,
                    }}
                  >
                    {meta.label}
                  </Text>
                  <View
                    role="button"
                    accessibilityLabel={`关闭 ${meta.label}`}
                    onPress={() => closeTool(t())}
                    hoverStyle={{ backgroundColor: C.hover }}
                    style={{
                      width: 16,
                      height: 16,
                      alignItems: "center",
                      justifyContent: "center",
                      borderRadius: 4,
                      cursor: "pointer",
                    }}
                  >
                    <Icon name="x" size={11} color={C.text3} />
                  </View>
                </View>
              );
            }}
          </Each>

          <View
            role="button"
            accessibilityLabel="选择工具"
            onPress={() => picking.set(!picking())}
            hoverStyle={{ backgroundColor: C.hover }}
            style={{
              width: 26,
              height: 26,
              alignItems: "center",
              justifyContent: "center",
              borderRadius: 7,
              cursor: "pointer",
            }}
          >
            <Icon name="plus" size={14} color={picking() ? C.text : C.text2} />
          </View>
        </View>

        <View
          role="button"
          accessibilityLabel="收起右侧栏"
          onPress={props.onClose}
          hoverStyle={{ backgroundColor: C.hover }}
          style={{
            width: 30,
            height: 30,
            alignItems: "center",
            justifyContent: "center",
            borderRadius: 8,
            cursor: "pointer",
          }}
        >
          <MavisIcon name="workspace" size={20} color={C.text} />
        </View>
      </View>

      {/* 内容区：纯白无额外底色 */}
      {showPicker() ? (
        <View style={{ flex: 1, minHeight: 0, flexDirection: "column", padding: 12, gap: 4 }}>
          {TOOL_CATALOG.map((item) => {
            const added = () => openTools().includes(item.id);
            return (
              <View
                role="button"
                accessibilityLabel={`打开 ${item.label}`}
                onPress={() => selectTool(item.id)}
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
                <Text
                  style={{
                    flex: 1,
                    fontFamily: FONT,
                    fontSize: 13,
                    fontWeight: "500",
                    color: C.text,
                  }}
                >
                  {item.label}
                </Text>
                {added() ? <Icon name="check" size={14} color={C.text3} /> : null}
              </View>
            );
          })}
        </View>
      ) : preview() ? (
        <View style={{ flex: 1, minHeight: 0, flexDirection: "column" }}>
          <View
            style={{
              height: 36,
              flexShrink: 0,
              flexDirection: "row",
              alignItems: "center",
              gap: 6,
              paddingLeft: 8,
              paddingRight: 10,
              borderBottomWidth: 0.5,
              borderBottomColor: C.borderLight,
            }}
          >
            <View
              role="button"
              accessibilityLabel="返回"
              onPress={() => preview.set(null)}
              hoverStyle={{ backgroundColor: C.hover }}
              style={{
                width: 24,
                height: 24,
                alignItems: "center",
                justifyContent: "center",
                borderRadius: 6,
                cursor: "pointer",
              }}
            >
              <Icon name="chevron-left" size={14} color={C.text} />
            </View>
            <Text
              style={{
                flex: 1,
                minWidth: 0,
                fontFamily: F(),
                fontSize: 12,
                fontWeight: "500",
                color: C.text,
                numberOfLines: 1,
              }}
            >
              {preview()?.title ?? ""}
            </Text>
          </View>
          <Scroll class="min-h-0 flex-1" contentStyle={{ padding: 12 }}>
            <Text style={{ fontFamily: MONO, fontSize: 11, lineHeight: 18, color: C.text }}>
              {preview()?.body ?? ""}
            </Text>
          </Scroll>
        </View>
      ) : activeTool() === "terminal" ? (
        <View style={{ flex: 1, minHeight: 0, flexDirection: "column" }}>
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
            accessibilityLabel="右侧栏终端"
          />
        </View>
      ) : activeTool() === "browser" ? (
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
      ) : (
        <EditorSidebar
          flat
          view={activeTool() === "git" ? "scm" : "explorer"}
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
      )}
    </View>
  );
}
