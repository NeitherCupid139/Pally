// [INPUT]: 依赖 nsgo 的 Scroll/Text/View、组件库 Icon、../theme 的 V() 与 ../workspace
// [OUTPUT]: 导出 Tabs（文件/设置/Git 提交与 Diff 标签栏）与 SETTINGS_TAB_ID
// [POS]: editor/components 的标签栏。激活标签使用编辑器底色与顶部强调线，未保存文件显示圆点；Git 提交/工作区 Diff 标签带专用图标与关闭钮。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { Scroll, Text, View } from "nsgo";
import { Icon } from "../../components/ui/icon";
import { V, F } from "../theme";
import { languageColorOf, type WorkspaceFile } from "../workspace";

export const SETTINGS_TAB_ID = "__settings__";

interface TabMeta {
  name: string;
  language: string;
  icon: string;
  isSettings: boolean;
  isGit: boolean;
}

export function Tabs(props: {
  tabs: string[];
  activeId: string;
  files: Record<string, WorkspaceFile>;
  dirty: Record<string, boolean>;
  settingsOpen: boolean;
  extraTitles?: Record<string, string>;
  onSelect: (id: string) => void;
  onClose: (id: string) => void;
  onSelectSettings: () => void;
  onCloseSettings: () => void;
}) {
  const metaOf = (id: string): TabMeta | null => {
    if (id === SETTINGS_TAB_ID) {
      return props.settingsOpen
        ? { name: "设置", language: "settings", icon: "settings", isSettings: true, isGit: false }
        : null;
    }
    const file = props.files[id];
    if (file) {
      return {
        name: file.name,
        language: file.language,
        icon: "file-code",
        isSettings: false,
        isGit: false,
      };
    }
    if (id.startsWith("__commit__:") || id.startsWith("__diff__:")) {
      return {
        name: props.extraTitles?.[id] ?? (id.startsWith("__commit__:") ? "提交" : "更改"),
        language: "git",
        icon: id.startsWith("__commit__:") ? "git-commit" : "file-diff",
        isSettings: false,
        isGit: true,
      };
    }
    return null;
  };

  const orderedTabs = () => {
    const list = props.tabs.filter((id) => Boolean(props.files[id]) || id.startsWith("__commit__:") || id.startsWith("__diff__:"));
    if (props.settingsOpen) list.push(SETTINGS_TAB_ID);
    return list;
  };

  const closeTab = (id: string) => {
    if (id === SETTINGS_TAB_ID) props.onCloseSettings();
    else props.onClose(id);
  };

  return (
    <View class="flex shrink-0 flex-row items-stretch" style={{ height: 35, backgroundColor: V().tabBar }}>
      <Scroll
        class="min-h-0 min-w-0 flex-1"
        contentStyle={{ flexDirection: "row", alignItems: "stretch", height: 35 }}
      >
        {orderedTabs().map((id) => {
          const meta = metaOf(id);
          if (!meta) return null;
          const active = id === props.activeId;
          const changed = Boolean(props.dirty[id]);
          const color = meta.isSettings || meta.isGit
            ? V().blue
            : languageColorOf(meta.language);
          const labelColor = active ? V().textBright : V().muted;
          return (
            <View
              class="flex flex-row items-center"
              style={{
                height: 35,
                minWidth: 132,
                maxWidth: 220,
                backgroundColor: active ? V().tabActive : V().tabInactive,
                borderTopWidth: active ? 1 : 0,
                borderTopColor: V().accent,
                borderRightWidth: 1,
                borderRightColor: V().tabBar,
              }}
            >
              <View
                role="button"
                accessibilityLabel={`打开 ${meta.name}`}
                onPress={() => (meta.isSettings ? props.onSelectSettings() : props.onSelect(id))}
                class="min-w-0 flex-1 flex-row items-center"
                style={{ height: 35, paddingLeft: 10, paddingRight: 4, gap: 6 }}
                hoverStyle={{ backgroundColor: active ? V().tabActive : V().hover }}
              >
                <Icon name={meta.icon} size={15} color={color} />
                <Text
                  style={{
                    flex: 1,
                    fontSize: 13,
                    lineHeight: 18,
                    color: labelColor,
                    fontFamily: F(),
                    numberOfLines: 1,
                  }}
                >
                  {meta.name}
                </Text>
              </View>
              <View
                role="button"
                accessibilityLabel={changed ? `未保存 ${meta.name}` : `关闭 ${meta.name}`}
                onPress={() => closeTab(id)}
                class="items-center justify-center rounded"
                style={{ width: 22, height: 22, marginRight: 4, backgroundColor: active ? V().selection : "transparent" }}
                hoverStyle={{ backgroundColor: V().hover }}
              >
                {changed ? (
                  <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: V().text }} />
                ) : (
                  <Icon name="x" size={13} color={labelColor} />
                )}
              </View>
            </View>
          );
        })}
      </Scroll>
    </View>
  );
}
