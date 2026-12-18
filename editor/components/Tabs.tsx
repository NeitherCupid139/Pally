// [INPUT]: 依赖 nsgo 的 Scroll/Text/View、组件库 Icon、../theme 的 V() 与 ../workspace
// [OUTPUT]: 导出 Tabs（文件/AI 对话/设置/Git 提交与 Diff 标签栏）与 SETTINGS_TAB_ID
// [POS]: editor/components 的标签栏。激活标签使用编辑器底色与顶部强调线，未保存文件显示圆点；AI 对话与 Git 提交/工作区 Diff 标签带专用图标与关闭钮。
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
  isAi: boolean;
}

export function Tabs(props: {
  tabs: string[];
  activeId: string;
  files: Record<string, WorkspaceFile>;
  dirty: Record<string, boolean>;
  settingsOpen: boolean;
  extraTitles?: Record<string, string>;
  aiTitles?: Record<string, string>;
  onSelect: (id: string) => void;
  onClose: (id: string) => void;
  onSelectSettings: () => void;
  onCloseSettings: () => void;
}) {
  const metaOf = (id: string): TabMeta | null => {
    if (id === SETTINGS_TAB_ID) {
      return props.settingsOpen
        ? { name: "设置", language: "settings", icon: "settings", isSettings: true, isGit: false, isAi: false }
        : null;
    }
    if (id.startsWith("__ai__:")) {
      return {
        name: props.aiTitles?.[id] ?? "AI 对话",
        language: "ai",
        icon: "sparkles",
        isSettings: false,
        isGit: false,
        isAi: true,
      };
    }
    const file = props.files[id];
    if (file) {
      return {
        name: file.name,
        language: file.language,
        icon: "file-code",
        isSettings: false,
        isGit: false,
        isAi: false,
      };
    }
    if (id.startsWith("__commit__:") || id.startsWith("__diff__:")) {
      return {
        name: props.extraTitles?.[id] ?? (id.startsWith("__commit__:") ? "提交" : "更改"),
        language: "git",
        icon: id.startsWith("__commit__:") ? "git-commit" : "file-diff",
        isSettings: false,
        isGit: true,
        isAi: false,
      };
    }
    return null;
  };

  const orderedTabs = () => {
    const list = props.tabs.filter(
      (id) => Boolean(props.files[id]) || id.startsWith("__commit__:") || id.startsWith("__diff__:") || id.startsWith("__ai__:"),
    );
    if (props.settingsOpen) list.push(SETTINGS_TAB_ID);
    return list;
  };

  const closeTab = (id: string) => {
    if (id === SETTINGS_TAB_ID) props.onCloseSettings();
    else props.onClose(id);
  };

  return (
    <View
      class="flex shrink-0 flex-row items-center"
      style={{
        height: 40,
        paddingLeft: 6,
        paddingRight: 6,
        backgroundColor: V().tabBar,
        borderBottomWidth: 1,
        borderBottomColor: V().line,
      }}
    >
      <Scroll
        horizontal
        class="min-h-0 min-w-0 flex-1"
        contentStyle={{ flexDirection: "row", alignItems: "center", gap: 4, height: 40 }}
      >
        {orderedTabs().map((id) => {
          const meta = metaOf(id);
          if (!meta) return null;
          const active = id === props.activeId;
          const changed = Boolean(props.dirty[id]);
          const color = meta.isSettings || meta.isGit || meta.isAi
            ? V().blue
            : languageColorOf(meta.language);
          const labelColor = active ? V().textBright : V().muted;
          return (
            <View
              class="flex flex-row items-center"
              style={{
                height: 28,
                minWidth: 112,
                maxWidth: 210,
                borderRadius: 8,
                backgroundColor: active ? V().tabActive : V().tabInactive,
                borderWidth: active ? 1 : 0,
                borderColor: active ? V().islandBorder : "transparent",
              }}
            >
              <View
                role="button"
                accessibilityLabel={`打开 ${meta.name}`}
                onPress={() => (meta.isSettings ? props.onSelectSettings() : props.onSelect(id))}
                class="min-w-0 flex-1 flex-row items-center"
                style={{ height: 28, paddingLeft: 10, paddingRight: 4, gap: 6, borderRadius: 8 }}
                hoverStyle={{ backgroundColor: active ? V().tabActive : V().hover }}
              >
                <Icon name={meta.icon} size={14} color={color} />
                <Text
                  style={{
                    flex: 1,
                    fontSize: 12,
                    lineHeight: 16,
                    fontWeight: active ? "500" : "400",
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
                class="items-center justify-center rounded-md"
                style={{ width: 20, height: 20, marginRight: 4 }}
                hoverStyle={{ backgroundColor: V().hover }}
              >
                {changed ? (
                  <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: V().accent }} />
                ) : (
                  <Icon name="x" size={12} color={labelColor} />
                )}
              </View>
            </View>
          );
        })}
      </Scroll>
    </View>
  );
}
