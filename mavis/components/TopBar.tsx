// [INPUT]: 依赖 nsgo 的 Text/View、./Icon、../theme 的 C
// [OUTPUT]: 导出 TopBar（56px 顶栏：当前任务标题与下拉、工作区面板开关）
// [POS]: mavis/components 的顶栏。标题来自侧栏当前任务，右侧保留工作区面板开关。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { Text, View } from "nsgo";
import { C, FONT } from "../theme";
import { Icon } from "./Icon";

export function TopBar(props: {
  title: string;
  panelOpen: boolean;
  onTogglePanel: () => void;
}) {
  return (
    <View
      desktop={{ windowDrag: true }}
      style={{
        height: 56,
        flexShrink: 0,
        flexDirection: "row",
        alignItems: "center",
        paddingLeft: 8,
        paddingRight: 8,
        backgroundColor: C.bg,
      }}
    >
      <View style={{ flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: 2 }}>
        <View
          role="button"
          accessibilityLabel={props.title}
          hoverStyle={{ backgroundColor: C.hover }}
          style={{
            height: 32,
            maxWidth: 250,
            flexDirection: "row",
            alignItems: "center",
            gap: 2,
            paddingLeft: 8,
            paddingRight: 6,
            borderRadius: 8,
          }}
        >
          <Text
            style={{ fontFamily: FONT,
              fontSize: 13,
              lineHeight: 18,
              fontWeight: "500",
              color: C.text,
              numberOfLines: 1,
            }}
          >
            {props.title}
          </Text>
          <Icon name="chevronDown" size={16} color={C.text2} />
        </View>
      </View>

      <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
        <View
          role="button"
          accessibilityLabel="工作区面板"
          onPress={props.onTogglePanel}
          hoverStyle={{ backgroundColor: C.hover }}
          style={{
            width: 30,
            height: 30,
            alignItems: "center",
            justifyContent: "center",
            borderRadius: 8,
            backgroundColor: props.panelOpen ? C.hover : "transparent",
          }}
        >
          <Icon name="workspace" size={20} color={C.text} />
        </View>
      </View>
    </View>
  );
}
