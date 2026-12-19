// [INPUT]: 依赖 nsgo 的 Text/token/View、nsgo/desktop 的 titleBar、components/ui 的 Button/Icon、../theme 的 C/FONT
// [OUTPUT]: 导出 TopBar（单行顶栏：侧栏展开钮、当前对话标题与副标题、右栏“对照”抽屉开关）
// [POS]: mavis/components 的顶栏。模式切换收口到底部输入栏，顶栏仅保留对话标题与提词对照抽屉入口。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { Text, token, View } from "nsgo";
import { titleBar } from "nsgo/desktop";
import { Button } from "../../components/ui/button";
import { Icon as UiIcon } from "../../components/ui/icon";
import { C, FONT } from "../theme";

export function TopBar(props: {
  title: string;
  subtitle?: string;
  sidebarOpen: boolean;
  onToggleSidebar: () => void;
  rightOpen: boolean;
  onToggleRight: () => void;
  avoidTitleBar?: boolean;
}) {
  const leftPad = () =>
    props.sidebarOpen ? 14 : (props.avoidTitleBar === false ? 0 : titleBar().left) + 8;

  return (
    <View
      desktop={{ windowDrag: props.avoidTitleBar !== false }}
      style={{
        height: 50,
        flexShrink: 0,
        flexDirection: "row",
        alignItems: "center",
        gap: 8,
        paddingLeft: leftPad(),
        paddingRight: 10,
        backgroundColor: C.bg,
        borderBottomWidth: 1,
        borderBottomColor: C.borderLight,
      }}
    >
      {props.sidebarOpen ? null : (
        <Button size="icon-sm" variant="ghost" accessibilityLabel="展开侧栏" onPress={props.onToggleSidebar}>
          <UiIcon name="panel-left" size={16} color={token("foreground")} />
        </Button>
      )}

      <View class="flex min-w-0 flex-1 flex-row items-center gap-2">
        <Text
          style={{
            fontFamily: FONT,
            fontSize: 13.5,
            fontWeight: "600",
            color: C.text,
            numberOfLines: 1,
          }}
        >
          {props.title}
        </Text>
        {props.subtitle ? (
          <Text
            style={{
              fontFamily: FONT,
              fontSize: 12,
              color: C.text3,
              numberOfLines: 1,
            }}
          >
            {props.subtitle}
          </Text>
        ) : null}
      </View>

      <View class="flex shrink-0 flex-row items-center gap-1.5">
        <View
          role="button"
          accessibilityLabel={props.rightOpen ? "收起提词与对照" : "展开提词与对照"}
          onPress={props.onToggleRight}
          hoverStyle={{ backgroundColor: C.hover }}
          style={{
            height: 28,
            flexDirection: "row",
            alignItems: "center",
            gap: 5,
            paddingLeft: 9,
            paddingRight: 9,
            borderRadius: 8,
            backgroundColor: props.rightOpen ? C.fill : "transparent",
            cursor: "pointer",
          }}
        >
          <UiIcon name="languages" size={14} color={props.rightOpen ? C.text : C.text2} />
          <Text style={{ fontFamily: FONT, fontSize: 12, color: props.rightOpen ? C.text : C.text2 }}>
            对照
          </Text>
        </View>
      </View>
    </View>
  );
}
