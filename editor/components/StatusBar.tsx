// [INPUT]: 依赖 nsgo 的 Text/View、组件库 Icon、../theme 的 VS/SidebarView 与 ../workspace 的 languageLabelOf
// [OUTPUT]: 导出 StatusBar（VS Code 底部蓝色状态栏：图标 Tab 切换、设置入口、面包屑、分支、错误、光标位置、语言与面板开关）
// [POS]: editor/components 的状态栏。文件树/搜索/源代码管理/扩展/设置作为图标 Tab 收纳在底部蓝栏左侧，其后显示当前文件面包屑，右侧显示光标与语言并切换底部面板。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { Text, View } from "nsgo";
import { Icon } from "../../components/ui/icon";
import { VS, type SidebarView } from "../theme";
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
  panelOpen: boolean;
  onTogglePanel: () => void;
}) {
  const item = (text: string) => (
    <Text style={{ fontSize: 12, lineHeight: 16, color: VS.statusText, fontFamily: "system-ui", numberOfLines: 1 }}>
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
      <Icon name={icon} size={15} color={VS.statusText} />
    </View>
  );
  return (
    <View
      class="flex shrink-0 flex-row items-center justify-between"
      style={{ height: 24, paddingRight: 10, backgroundColor: VS.accent }}
    >
      <View class="flex min-w-0 flex-1 flex-row items-center" style={{ gap: 2 }}>
        {VIEW_TABS.map((it) =>
          tab(it.icon, it.label, props.sidebarOpen && props.activeView === it.view, () => props.onSelectView(it.view)),
        )}
        {tab("settings", "设置", props.settingsOpen, props.onOpenSettings)}

        <View style={{ width: 1, height: 14, backgroundColor: "#ffffff40", marginLeft: 6, marginRight: 8 }} />
        <View class="flex min-w-0 flex-row items-center" style={{ gap: 4 }}>
          {props.crumbs.map((crumb, i) => (
            <View class="flex flex-row items-center" style={{ gap: 4 }}>
              {i > 0 ? <Icon name="chevron-right" size={11} color={VS.statusText} /> : null}
              <Text
                style={{
                  fontSize: 12,
                  lineHeight: 16,
                  color: VS.statusText,
                  fontFamily: "system-ui",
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
        <View class="flex flex-row items-center" style={{ gap: 4 }}>
          <Icon name="git-branch" size={12} color={VS.statusText} />
          {item("main*")}
        </View>
        <View class="flex flex-row items-center" style={{ gap: 4 }}>
          <Icon name="circle-x" size={12} color={VS.statusText} />
          {item(String(props.problemCount))}
        </View>
        <View class="flex flex-row items-center" style={{ gap: 4 }}>
          <Icon name="triangle-alert" size={12} color={VS.statusText} />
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
          <Icon name="terminal" size={13} color={VS.statusText} />
        </View>
      </View>
    </View>
  );
}
