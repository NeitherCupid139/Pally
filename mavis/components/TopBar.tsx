// [INPUT]: 依赖 nsgo 的 Scroll/Text/token/View、nsgo/desktop 的 titleBar、components/ui 的 Button/Icon、../workbench 的 WorkbenchTab/tabIconOf、./Icon、../theme 的 C/FONT
// [OUTPUT]: 导出 TopBar（56px 中栏标签页顶栏：侧栏展开钮、对话/代码/Git 差异等多标签条、右侧底栏与右栏开关）
// [POS]: mavis/components 的顶栏。中栏内容均通过顶部标签页切换，非对话标签支持关闭与移至右栏/底栏。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { Scroll, Text, token, View } from "nsgo";
import { titleBar } from "nsgo/desktop";
import { Button } from "../../components/ui/button";
import { Icon as UiIcon } from "../../components/ui/icon";
import { C, FONT } from "../theme";
import { tabIconOf, type WorkbenchTab } from "../workbench";
import { Icon } from "./Icon";

export function TopBar(props: {
  tabs: WorkbenchTab[];
  activeTabId: string;
  onSelectTab: (id: string) => void;
  onCloseTab: (id: string) => void;
  onMoveTabToRight?: (id: string) => void;
  sidebarOpen: boolean;
  onToggleSidebar: () => void;
  bottomOpen: boolean;
  onToggleBottom: () => void;
  rightOpen: boolean;
  onToggleRight: () => void;
  avoidTitleBar?: boolean;
}) {
  const leftPad = () =>
    props.sidebarOpen ? 8 : (props.avoidTitleBar === false ? 0 : titleBar().left) + 8;

  return (
    <View
      desktop={{ windowDrag: props.avoidTitleBar !== false }}
      style={{
        height: 56,
        flexShrink: 0,
        flexDirection: "row",
        alignItems: "center",
        gap: 6,
        paddingLeft: leftPad(),
        paddingRight: 8,
        backgroundColor: C.bg,
        borderBottomWidth: 0.5,
        borderBottomColor: C.borderLight,
      }}
    >
      {props.sidebarOpen ? null : (
        <Button size="icon-sm" variant="ghost" accessibilityLabel="展开侧栏" onPress={props.onToggleSidebar}>
          <UiIcon name="panel-left" size={16} color={token("foreground")} />
        </Button>
      )}

      <Scroll
        horizontal
        showsHorizontalScrollIndicator={false}
        style={{ flex: 1, minWidth: 0 }}
        contentStyle={{ flexDirection: "row", alignItems: "center", gap: 4 }}
      >
        <Each of={props.tabs} key={(t) => t.id}>
          {(t) => {
            const active = () => props.activeTabId === t().id;
            const isChat = () => t().kind === "chat";
            return (
              <View
                role="tab"
                accessibilityLabel={t().title}
                onPress={() => props.onSelectTab(t().id)}
                hoverStyle={{ backgroundColor: C.hover }}
                style={{
                  height: 30,
                  maxWidth: 220,
                  flexShrink: 0,
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 6,
                  paddingLeft: 10,
                  paddingRight: isChat() ? 10 : 6,
                  borderRadius: 8,
                  backgroundColor: active() ? C.fill : "transparent",
                  cursor: "pointer",
                }}
              >
                <UiIcon name={tabIconOf(t().kind)} size={13} color={active() ? C.text : C.text3} />
                <Text
                  style={{
                    fontFamily: FONT,
                    fontSize: 12.5,
                    lineHeight: 16,
                    fontWeight: active() ? "500" : "400",
                    color: active() ? C.text : C.text2,
                    numberOfLines: 1,
                  }}
                >
                  {t().title}
                </Text>
                {!isChat() && props.onMoveTabToRight ? (
                  <View
                    role="button"
                    accessibilityLabel={`移至右侧栏 ${t().title}`}
                    onPress={() => props.onMoveTabToRight?.(t().id)}
                    hoverStyle={{ backgroundColor: C.press }}
                    style={{
                      width: 16,
                      height: 16,
                      alignItems: "center",
                      justifyContent: "center",
                      borderRadius: 4,
                      cursor: "pointer",
                    }}
                  >
                    <UiIcon name="arrow-right" size={10} color={C.text3} />
                  </View>
                ) : null}
                {!isChat() ? (
                  <View
                    role="button"
                    accessibilityLabel={`关闭 ${t().title}`}
                    onPress={() => props.onCloseTab(t().id)}
                    hoverStyle={{ backgroundColor: C.press }}
                    style={{
                      width: 16,
                      height: 16,
                      alignItems: "center",
                      justifyContent: "center",
                      borderRadius: 4,
                      cursor: "pointer",
                    }}
                  >
                    <UiIcon name="x" size={11} color={C.text3} />
                  </View>
                ) : null}
              </View>
            );
          }}
        </Each>
      </Scroll>

      <View style={{ flexDirection: "row", alignItems: "center", gap: 4, flexShrink: 0 }}>
        {props.bottomOpen ? null : (
          <View
            role="button"
            accessibilityLabel="打开底部终端栏"
            onPress={props.onToggleBottom}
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
            <UiIcon name="panel-bottom" size={17} color={C.text} />
          </View>
        )}
        {props.rightOpen ? null : (
          <View
            role="button"
            accessibilityLabel="展开右侧栏"
            onPress={props.onToggleRight}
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
            <Icon name="workspace" size={20} color={C.text} />
          </View>
        )}
      </View>
    </View>
  );
}
