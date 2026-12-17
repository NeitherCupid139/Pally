// [INPUT]: 依赖 nsgo 的 effect/signal/View、nsgo/desktop 的 Menu/MenuItem，依赖 ./components 的 Sidebar/Tabs/EditorPane/SettingsPage/Panel/StatusBar，依赖 ./theme 与 ./workspace
// [OUTPUT]: 导出 EditorApp（VS Code 风格代码编辑器整页：系统菜单栏、侧栏、标签栏、代码编辑区/设置页、底部面板与底部视图 Tab 状态栏）
// [POS]: editor/ 的页面入口。由根 App.tsx 挂载；菜单项注册到 macOS 应用菜单栏，底部蓝栏 Tab 切换侧栏视图与设置页，工作区由 src 示例代码与 data/notes 的 Markdown 文件组成。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { effect, signal, View } from "nsgo";
import { Menu, type MenuItem } from "nsgo/desktop";
import { EditorPane, Welcome } from "./components/EditorPane";
import { Panel } from "./components/Panel";
import { type EditorSettings, SettingsPage } from "./components/SettingsPage";
import { Sidebar } from "./components/Sidebar";
import { StatusBar } from "./components/StatusBar";
import { SETTINGS_TAB_ID, Tabs } from "./components/Tabs";
import { VS, type PanelTab, type SidebarView } from "./theme";
import { VSCODE_WORKSPACE, type WorkspaceFile } from "./workspace";

const workspace = VSCODE_WORKSPACE;

function initialContents(): Record<string, string> {
  const out: Record<string, string> = {};
  for (const file of Object.values(workspace.files)) out[file.id] = file.content;
  return out;
}

export function EditorApp() {
  const contents = signal<Record<string, string>>(initialContents());
  const dirty = signal<Record<string, boolean>>({});
  const tabs = signal<string[]>(["src/main.ts", "note-action-potential"]);
  const activeId = signal("src/main.ts");
  const sidebarView = signal<SidebarView>("explorer");
  const sidebarOpen = signal(true);
  const expanded = signal<Record<string, boolean>>({ src: true, "notes-signals": true });
  const panelOpen = signal(true);
  const panelTab = signal<PanelTab>("terminal");
  const cursor = signal({ line: 1, column: 1 });
  const query = signal("");
  const settingsOpen = signal(false);
  const settings = signal<EditorSettings>({
    fontSize: 13,
    lineHeight: 21,
    tabSize: 2,
    softWrap: true,
    lineNumbers: true,
  });

  const activeFile = (): WorkspaceFile | null =>
    activeId() === SETTINGS_TAB_ID ? null : workspace.files[activeId()] ?? null;
  const activeContent = () => contents()[activeId()] ?? "";
  const activeSettings = () => settingsOpen() && activeId() === SETTINGS_TAB_ID;

  const openFile = (id: string) => {
    if (!workspace.files[id]) return;
    if (!tabs().includes(id)) tabs.set([...tabs(), id]);
    activeId.set(id);
    cursor.set({ line: 1, column: 1 });
  };

  const closeTab = (id: string) => {
    const list = tabs();
    const idx = list.indexOf(id);
    if (idx < 0) return;
    const next = list.filter((x) => x !== id);
    tabs.set(next);
    if (activeId() === id) {
      activeId.set(next[Math.min(idx, next.length - 1)] ?? "");
      cursor.set({ line: 1, column: 1 });
    }
  };

  const openSettings = () => {
    settingsOpen.set(true);
    activeId.set(SETTINGS_TAB_ID);
  };

  const closeSettings = () => {
    settingsOpen.set(false);
    if (activeId() === SETTINGS_TAB_ID) {
      const list = tabs();
      activeId.set(list[list.length - 1] ?? "");
      cursor.set({ line: 1, column: 1 });
    }
  };

  const changeContent = (id: string, value: string) => {
    contents.set({ ...contents(), [id]: value });
    dirty.set({ ...dirty(), [id]: workspace.files[id]?.content !== value });
  };

  const toggleFolder = (id: string) => {
    expanded.set({ ...expanded(), [id]: !expanded()[id] });
  };

  const selectView = (view: SidebarView) => {
    if (sidebarView() === view && sidebarOpen()) {
      sidebarOpen.set(false);
      return;
    }
    sidebarView.set(view);
    sidebarOpen.set(true);
  };

  const showView = (view: SidebarView) => {
    sidebarView.set(view);
    sidebarOpen.set(true);
  };

  const crumbsFor = (file: WorkspaceFile): string[] => {
    const parent = Object.values(workspace.folders).find((f) => f.fileIds.includes(file.id));
    return parent ? [parent.name, file.name] : [file.name];
  };

  const toggleSidebar = () => sidebarOpen.set(!sidebarOpen());
  const togglePanel = () => panelOpen.set(!panelOpen());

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
          { label: "设置", shortcut: "CmdOrCtrl+,", onSelect: openSettings },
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
          { label: "切换侧栏", shortcut: "CmdOrCtrl+B", onSelect: toggleSidebar },
          { label: "切换面板", shortcut: "CmdOrCtrl+J", onSelect: togglePanel },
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
          { type: "separator" },
          { label: "设置", shortcut: "CmdOrCtrl+,", onSelect: openSettings },
        ],
      },
      {
        label: "运行",
        submenu: [
          { label: "显示问题", onSelect: () => { panelTab.set("problems"); panelOpen.set(true); } },
          { label: "显示输出", onSelect: () => { panelTab.set("output"); panelOpen.set(true); } },
        ],
      },
      {
        label: "终端",
        submenu: [{ label: "切换终端", shortcut: "CmdOrCtrl+`", onSelect: () => { panelTab.set("terminal"); panelOpen.set(!panelOpen()); } }],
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
        submenu: [{ label: "编辑器设置", onSelect: openSettings }],
      },
    ];
    Menu.setApplicationMenu(items);
  });

  return (
    <View class="relative flex min-h-0 w-full flex-1 flex-col" style={{ backgroundColor: VS.bg }}>
      <View class="flex min-h-0 min-w-0 flex-1 flex-row">
        {sidebarOpen() ? (
          <Sidebar
            view={sidebarView()}
            workspace={workspace}
            contents={contents()}
            dirty={dirty()}
            activeId={activeId()}
            expanded={expanded()}
            query={query()}
            onToggleFolder={toggleFolder}
            onOpenFile={openFile}
            onQuery={(text) => query.set(text)}
          />
        ) : null}

        <View class="flex min-h-0 min-w-0 flex-1 flex-col" style={{ backgroundColor: VS.bg }}>
          <Tabs
            tabs={tabs()}
            activeId={activeId()}
            files={workspace.files}
            dirty={dirty()}
            settingsOpen={settingsOpen()}
            onSelect={openFile}
            onClose={closeTab}
            onSelectSettings={openSettings}
            onCloseSettings={closeSettings}
          />
          {activeSettings() ? (
            <SettingsPage
              settings={settings()}
              onChange={(patch) => settings.set({ ...settings(), ...patch })}
            />
          ) : activeFile() ? (
            <EditorPane
              file={activeFile()!}
              content={activeContent()}
              fontSize={settings().fontSize}
              lineHeight={settings().lineHeight}
              tabSize={settings().tabSize}
              softWrap={settings().softWrap}
              lineNumbers={settings().lineNumbers}
              onChange={(value) => changeContent(activeId(), value)}
              onCursor={(line, column) => cursor.set({ line, column })}
            />
          ) : (
            <Welcome
              workspaceName={workspace.rootName}
              onOpenExplorer={() => {
                sidebarView.set("explorer");
                sidebarOpen.set(true);
              }}
            />
          )}
          {panelOpen() ? (
            <Panel tab={panelTab()} onTab={(tab) => panelTab.set(tab)} onClose={() => panelOpen.set(false)} />
          ) : null}
        </View>
      </View>

      <StatusBar
        activeView={sidebarView()}
        sidebarOpen={sidebarOpen()}
        onSelectView={selectView}
        settingsOpen={activeSettings()}
        onOpenSettings={openSettings}
        crumbs={activeSettings() ? ["设置"] : activeFile() ? crumbsFor(activeFile()!) : []}
        line={cursor().line}
        column={cursor().column}
        language={activeSettings() ? "settings" : activeFile()?.language ?? "plaintext"}
        problemCount={0}
        panelOpen={panelOpen()}
        onTogglePanel={() => panelOpen.set(!panelOpen())}
      />
    </View>
  );
}
