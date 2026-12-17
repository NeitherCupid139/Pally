// [INPUT]: 依赖 nsgo 的 Text/View、组件库 Icon/Tooltip、../theme 的 V()/SidebarView 与 ../workspace 的 languageLabelOf
// [OUTPUT]: 导出 StatusBar（底部状态栏：视图 Tab、面包屑、分支、错误、光标、编码、语言与面板开关）
// [POS]: editor/components 的状态栏。视图 Tab 按模块开关过滤，分支来自真实 git 状态，未保存计数与问题计数实时更新。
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
  problemCount: number;
  dirtyCount: number;
  branch: string;
  changedCount: number;
  panelOpen: boolean;
  onTogglePanel: () => void;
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
        width: 30,
        height: 24,
        backgroundColor: active ? "#ffffff2e" : "transparent",
        borderTopWidth: active ? 2 : 0,
        borderTopColor: "#ffffff",
      }}
      hoverStyle={{ backgroundColor: "#ffffff26" }}
    >
      <Icon name={icon} size={15} color={V().statusText} />
    </View>
  );
  return (
    <View
      class="flex shrink-0 flex-row items-center justify-between"
      style={{ height: 24, paddingRight: 10, backgroundColor: V().accent }}
    >
      <View class="flex min-w-0 flex-1 flex-row items-center" style={{ gap: 2 }}>
        {VIEW_TABS.map((it) => {
          if (it.view === "search" && !props.modules.search) return null;
          if (it.view === "scm" && !props.modules.git) return null;
          if (it.view === "extensions" && !props.modules.extensions) return null;
          return tab(it.icon, it.label, props.sidebarOpen && props.activeView === it.view, () => props.onSelectView(it.view));
        })}
        {tab("settings", "设置", props.settingsOpen, props.onOpenSettings)}

        <View style={{ width: 1, height: 14, backgroundColor: "#ffffff40", marginLeft: 6, marginRight: 8 }} />
        <View class="flex min-w-0 flex-row items-center" style={{ gap: 4 }}>
          {props.crumbs.map((crumb, i) => (
            <View class="flex flex-row items-center" style={{ gap: 4 }}>
              {i > 0 ? <Icon name="chevron-right" size={11} color={V().statusText} /> : null}
              <Text
                style={{
                  fontSize: 12,
                  lineHeight: 16,
                  color: V().statusText,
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
            <Icon name="git-branch" size={12} color={V().statusText} />
            {item(`${props.branch || "main"}${props.changedCount > 0 ? `*` : ""}`)}
          </View>
        ) : null}
        {props.dirtyCount > 0 ? item(`${props.dirtyCount} 未保存`) : null}
        <View class="flex flex-row items-center" style={{ gap: 4 }}>
          <Icon name="circle-x" size={12} color={V().statusText} />
          {item(String(props.problemCount))}
        </View>
        <View class="flex flex-row items-center" style={{ gap: 4 }}>
          <Icon name="triangle-alert" size={12} color={V().statusText} />
          {item(String(props.problemCount))}
        </View>
        {item(`Ln ${props.line}, Col ${props.column}`)}
        {item("UTF-8")}
        {item("LF")}
        {item(languageLabelOf(props.language))}
        <View
          role="button"
          accessibilityLabel="切换终端面板"
          onPress={props.onTogglePanel}
          class="items-center justify-center rounded"
          style={{ width: 24, height: 18 }}
          hoverStyle={{ backgroundColor: "#ffffff33" }}
        >
          <Icon name="terminal" size={13} color={V().statusText} />
        </View>
      </View>
    </View>
  );
}
