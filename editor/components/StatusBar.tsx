// [INPUT]: 依赖 nsgo 的 Text/View、组件库 Icon/Tooltip、../theme 的 V()/SidebarView 与 ../workspace 的 languageLabelOf
// [OUTPUT]: 导出 StatusBar（底部状态栏：视图 Tab、面包屑、分支、未保存计数、光标、编码、语言、侧边栏展开/收起与终端开关）
// [POS]: editor/components 的状态栏。视图 Tab 按模块开关过滤，分支来自真实 git 状态，未保存计数实时更新。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { Text, View } from "nsgo";
import { Icon } from "../../components/ui/icon";
import { V, type SidebarView, F } from "../theme";
import { languageLabelOf } from "../workspace";

const VIEW_TABS: { view: SidebarView; icon: string; label: string }[] = [
  { view: "explorer", icon: "files", label: "文件树" },
  { view: "search", icon: "search", label: "搜索" },
  { view: "scm", icon: "git-branch", label: "源代码管理" },
  { view: "extensions", icon: "puzzle", label: "扩展" },
];

export function StatusBar(props: {
  activeView: SidebarView;
  sidebarOpen: boolean;
  onSelectView: (view: SidebarView) => void;
  settingsOpen: boolean;
  onOpenSettings: () => void;
  crumbs: string[];
  line: number;
  column: number;
  language: string;
  dirtyCount: number;
  branch: string;
  changedCount: number;
  panelOpen: boolean;
  onTogglePanel: () => void;
  onToggleSidebar: () => void;
  modules: { search: boolean; git: boolean; extensions: boolean };
}) {
  const item = (text: string) => (
    <Text style={{ fontSize: 12, lineHeight: 16, color: V().statusText, fontFamily: F(), numberOfLines: 1 }}>
      {text}
    </Text>
  );
  const tab = (icon: string, label: string, active: boolean, run: () => void) => (
    <View
      role="tab"
      accessibilityLabel={label}
      onPress={run}
      class="items-center justify-center"
      style={{
        width: 26,
        height: 22,
        borderRadius: 6,
        backgroundColor: active ? V().selection : "transparent",
      }}
      hoverStyle={{ backgroundColor: V().hover }}
    >
      <Icon name={icon} size={14} color={active ? V().accentBright : V().muted} />
    </View>
  );
  return (
    <View
      class="flex shrink-0 flex-row items-center justify-between"
      style={{
        height: 30,
        paddingLeft: 6,
        paddingRight: 10,
        borderRadius: 10,
        borderWidth: 1,
        borderColor: V().islandBorder,
        backgroundColor: V().statusBg,
      }}
    >
      <View class="flex min-w-0 flex-1 flex-row items-center" style={{ gap: 2 }}>
        {VIEW_TABS.map((it) => {
          if (it.view === "search" && !props.modules.search) return null;
          if (it.view === "scm" && !props.modules.git) return null;
          if (it.view === "extensions" && !props.modules.extensions) return null;
          return tab(it.icon, it.label, props.sidebarOpen && props.activeView === it.view, () => props.onSelectView(it.view));
        })}
        {tab("settings", "设置", props.settingsOpen, props.onOpenSettings)}

        <View style={{ width: 1, height: 14, backgroundColor: V().line, marginLeft: 6, marginRight: 8 }} />
        <View class="flex min-w-0 flex-row items-center" style={{ gap: 4 }}>
          {props.crumbs.map((crumb, i) => (
            <View class="flex flex-row items-center" style={{ gap: 4 }}>
              {i > 0 ? <Icon name="chevron-right" size={11} color={V().muted} /> : null}
              <Text
                style={{
                  fontSize: 12,
                  lineHeight: 16,
                  color: i === props.crumbs.length - 1 ? V().text : V().muted,
                  fontFamily: F(),
                  numberOfLines: 1,
                }}
              >
                {crumb}
              </Text>
            </View>
          ))}
        </View>
      </View>

      <View class="flex shrink-0 flex-row items-center" style={{ gap: 14 }}>
        {props.modules.git ? (
          <View class="flex flex-row items-center" style={{ gap: 4 }}>
            <Icon name="git-branch" size={12} color={V().blue} />
            {item(`${props.branch || "main"}${props.changedCount > 0 ? `*` : ""}`)}
          </View>
        ) : null}
        {props.dirtyCount > 0 ? item(`${props.dirtyCount} 未保存`) : null}
        {item(`Ln ${props.line}, Col ${props.column}`)}
        {item("UTF-8")}
        {item("LF")}
        {item(languageLabelOf(props.language))}
        <View
          role="button"
          accessibilityLabel={props.sidebarOpen ? "收起侧边栏" : "展开侧边栏"}
          onPress={props.onToggleSidebar}
          class="items-center justify-center rounded-md"
          style={{
            width: 24,
            height: 20,
            backgroundColor: props.sidebarOpen ? V().selection : "transparent",
          }}
          hoverStyle={{ backgroundColor: V().hover }}
        >
          <Icon name="sidebar" size={13} color={props.sidebarOpen ? V().accentBright : V().muted} />
        </View>
        <View
          role="button"
          accessibilityLabel="切换终端面板"
          onPress={props.onTogglePanel}
          class="items-center justify-center rounded-md"
          style={{
            width: 24,
            height: 20,
            backgroundColor: props.panelOpen ? V().selection : "transparent",
          }}
          hoverStyle={{ backgroundColor: V().hover }}
        >
          <Icon name="terminal" size={13} color={props.panelOpen ? V().accentBright : V().muted} />
        </View>
      </View>
    </View>
  );
}
