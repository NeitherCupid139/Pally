// [INPUT]: 依赖 nsgo 的 Scroll/Text/View、组件库 Icon、../theme 与 ../workspace
// [OUTPUT]: 导出 Tabs（VS Code 编辑器标签栏，支持文件标签切换/关闭/未保存圆点与设置标签页）
// [POS]: editor/components 的标签栏。激活标签使用编辑器底色与顶部蓝线，未保存文件显示圆点代替关闭按钮，设置页作为特殊标签常驻可关闭。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { Scroll, Text, View } from "nsgo";
import { Icon } from "../../components/ui/icon";
import { VS } from "../theme";
import { languageColorOf, type WorkspaceFile } from "../workspace";

export const SETTINGS_TAB_ID = "__settings__";

export function Tabs(props: {
  tabs: string[];
  activeId: string;
  files: Record<string, WorkspaceFile>;
  dirty: Record<string, boolean>;
  settingsOpen: boolean;
  onSelect: (id: string) => void;
  onClose: (id: string) => void;
  onSelectSettings: () => void;
  onCloseSettings: () => void;
}) {
  const closeButton = (id: string, iconColor: string) => (
    <View
      role="button"
      accessibilityLabel={`关闭 ${id === SETTINGS_TAB_ID ? "设置" : props.files[id]?.name ?? id}`}
      onPress={() => (id === SETTINGS_TAB_ID ? props.onCloseSettings() : props.onClose(id))}
      class="items-center justify-center rounded"
      style={{ width: 22, height: 22, marginRight: 4, backgroundColor: "transparent" }}
      hoverStyle={{ backgroundColor: "#ffffff26" }}
    >
      <Icon name="x" size={13} color={iconColor} />
    </View>
  );
  return (
    <View class="flex shrink-0 flex-row items-stretch" style={{ height: 35, backgroundColor: VS.tabBar }}>
      <Scroll
        class="min-h-0 min-w-0 flex-1"
        contentStyle={{ flexDirection: "row", alignItems: "stretch", height: 35 }}
      >
        {props.tabs.map((id) => {
          const file = props.files[id];
          if (!file) return null;
          const active = id === props.activeId;
          const changed = Boolean(props.dirty[id]);
          return (
            <View
              class="flex flex-row items-center"
              style={{
                height: 35,
                minWidth: 132,
                maxWidth: 220,
                backgroundColor: active ? VS.tabActive : VS.tabInactive,
                borderTopWidth: active ? 1 : 0,
                borderTopColor: VS.accent,
                borderRightWidth: 1,
                borderRightColor: "#252526",
              }}
            >
              <View
                role="button"
                accessibilityLabel={`打开 ${file.name}`}
                onPress={() => props.onSelect(id)}
                class="min-w-0 flex-1 flex-row items-center"
                style={{ height: 35, paddingLeft: 10, paddingRight: 4, gap: 6 }}
                hoverStyle={{ backgroundColor: active ? VS.tabActive : "#ffffff0d" }}
              >
                <Icon name="file-code" size={15} color={languageColorOf(file.language)} />
                <Text
                  style={{
                    flex: 1,
                    fontSize: 13,
                    lineHeight: 18,
                    color: active ? VS.textBright : "#969696",
                    fontFamily: "system-ui",
                    numberOfLines: 1,
                  }}
                >
                  {file.name}
                </Text>
              </View>
              <View
                role="button"
                accessibilityLabel={changed ? `未保存 ${file.name}` : `关闭 ${file.name}`}
                onPress={() => props.onClose(id)}
                class="items-center justify-center rounded"
                style={{ width: 22, height: 22, marginRight: 4, backgroundColor: active ? "#ffffff1a" : "transparent" }}
                hoverStyle={{ backgroundColor: "#ffffff26" }}
              >
                {changed ? (
                  <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: VS.text }} />
                ) : (
                  <Icon name="x" size={13} color={active ? VS.textBright : "#969696"} />
                )}
              </View>
            </View>
          );
        })}

        {props.settingsOpen ? (
          <View
            class="flex flex-row items-center"
            style={{
              height: 35,
              minWidth: 132,
              backgroundColor: props.activeId === SETTINGS_TAB_ID ? VS.tabActive : VS.tabInactive,
              borderTopWidth: props.activeId === SETTINGS_TAB_ID ? 1 : 0,
              borderTopColor: VS.accent,
              borderRightWidth: 1,
              borderRightColor: "#252526",
            }}
          >
            <View
              role="button"
              accessibilityLabel="打开 设置"
              onPress={props.onSelectSettings}
              class="min-w-0 flex-1 flex-row items-center"
              style={{ height: 35, paddingLeft: 10, paddingRight: 4, gap: 6 }}
              hoverStyle={{ backgroundColor: props.activeId === SETTINGS_TAB_ID ? VS.tabActive : "#ffffff0d" }}
            >
              <Icon name="settings" size={15} color={VS.blue} />
              <Text
                style={{
                  flex: 1,
                  fontSize: 13,
                  lineHeight: 18,
                  color: props.activeId === SETTINGS_TAB_ID ? VS.textBright : "#969696",
                  fontFamily: "system-ui",
                  numberOfLines: 1,
                }}
              >
                设置
              </Text>
            </View>
            {closeButton(SETTINGS_TAB_ID, props.activeId === SETTINGS_TAB_ID ? VS.textBright : "#969696")}
          </View>
        ) : null}
      </Scroll>
    </View>
  );
}
