// [INPUT]: 依赖 nsgo 的 Scroll/Text/View、nsgo/base 的 Terminal、components/ui 的 Icon、../../editor/git 的 workspaceRootOf、../../editor/theme 的 V()、../workbench 的 Workbench/tabIconOf、../theme 的 C/FONT/MONO
// [OUTPUT]: 导出 BottomPanel（底部全标签面板：默认打开多开终端，支持新增终端、切换保活、移至右栏或关闭）
// [POS]: mavis/components 的底部工作区面板。由 TopBar 右上底栏按钮展开，与 RightSidebar 通过同一 Workbench 实例互通标签。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { Scroll, Text, View } from "nsgo";
import { Terminal } from "nsgo/base";
import { Icon } from "../../components/ui/icon";
import { workspaceRootOf } from "../../editor/git";
import { V } from "../../editor/theme";
import { C, FONT, MONO } from "../theme";
import { tabIconOf, type Workbench } from "../workbench";

export function BottomPanel(props: { workbench: Workbench }) {
  const wb = props.workbench;

  return (
    <View
      style={{
        flex: 1,
        width: "100%",
        minHeight: 0,
        flexDirection: "column",
        backgroundColor: C.bg,
        borderTopWidth: 0.5,
        borderTopColor: C.border,
      }}
    >
      <View
        style={{
          height: 36,
          flexShrink: 0,
          flexDirection: "row",
          alignItems: "center",
          gap: 4,
          paddingLeft: 8,
          paddingRight: 8,
          borderBottomWidth: 0.5,
          borderBottomColor: C.borderLight,
        }}
      >
        <Scroll
          horizontal
          showsHorizontalScrollIndicator={false}
          style={{ flex: 1, minWidth: 0 }}
          contentStyle={{ flexDirection: "row", alignItems: "center", gap: 2 }}
        >
          <Each of={wb.bottomTabs()} key={(t) => t.id}>
            {(t) => {
              const active = () => wb.activeBottomId() === t().id;
              return (
                <View
                  role="tab"
                  accessibilityLabel={t().title}
                  onPress={() => wb.focusTab("bottom", t().id)}
                  hoverStyle={{ backgroundColor: C.hover }}
                  style={{
                    height: 26,
                    flexShrink: 0,
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 5,
                    paddingLeft: 8,
                    paddingRight: 5,
                    borderRadius: 6,
                    backgroundColor: active() ? C.fill : "transparent",
                    cursor: "pointer",
                  }}
                >
                  <Icon name={tabIconOf(t().kind)} size={12} color={active() ? C.text : C.text3} />
                  <Text
                    style={{
                      fontFamily: FONT,
                      fontSize: 12,
                      lineHeight: 16,
                      fontWeight: active() ? "500" : "400",
                      color: active() ? C.text : C.text2,
                      numberOfLines: 1,
                    }}
                  >
                    {t().title}
                  </Text>
                  <View
                    role="button"
                    accessibilityLabel={`移至右侧栏 ${t().title}`}
                    onPress={() => wb.moveTab(t().id, "bottom", "right")}
                    hoverStyle={{ backgroundColor: C.press }}
                    style={{
                      width: 15,
                      height: 15,
                      alignItems: "center",
                      justifyContent: "center",
                      borderRadius: 4,
                      cursor: "pointer",
                    }}
                  >
                    <Icon name="arrow-right" size={10} color={C.text3} />
                  </View>
                  <View
                    role="button"
                    accessibilityLabel={`关闭 ${t().title}`}
                    onPress={() => wb.closeTab("bottom", t().id)}
                    hoverStyle={{ backgroundColor: C.press }}
                    style={{
                      width: 15,
                      height: 15,
                      alignItems: "center",
                      justifyContent: "center",
                      borderRadius: 4,
                      cursor: "pointer",
                    }}
                  >
                    <Icon name="x" size={10} color={C.text3} />
                  </View>
                </View>
              );
            }}
          </Each>

          <View
            role="button"
            accessibilityLabel="新建终端"
            onPress={() => wb.addTerminal("bottom")}
            hoverStyle={{ backgroundColor: C.hover }}
            style={{
              width: 24,
              height: 24,
              flexShrink: 0,
              alignItems: "center",
              justifyContent: "center",
              borderRadius: 6,
              cursor: "pointer",
            }}
          >
            <Icon name="plus" size={13} color={C.text2} />
          </View>
        </Scroll>

        <View
          role="button"
          accessibilityLabel="关闭底部栏"
          onPress={() => wb.bottomOpen.set(false)}
          hoverStyle={{ backgroundColor: C.hover }}
          style={{
            width: 24,
            height: 24,
            flexShrink: 0,
            alignItems: "center",
            justifyContent: "center",
            borderRadius: 6,
            cursor: "pointer",
          }}
        >
          <Icon name="x" size={13} color={C.text2} />
        </View>
      </View>

      <View style={{ flex: 1, minHeight: 0, flexDirection: "column" }}>
        <Each of={wb.bottomTabs()} key={(t) => t.id}>
          {(t) => {
            const active = () => wb.activeBottomId() === t().id;
            return (
              <View
                style={{
                  flex: active() ? 1 : 0,
                  display: active() ? "flex" : "none",
                  minHeight: 0,
                  flexDirection: "column",
                }}
              >
                {t().kind === "terminal" ? (
                  <Terminal
                    class="min-h-0 min-w-0 flex-1"
                    command={["/bin/zsh", "-l"]}
                    dir={workspaceRootOf()}
                    scrollback={2000}
                    cursor="block"
                    cursorBlink={true}
                    fontFamily="Menlo"
                    fontSize={12}
                    paddingX={12}
                    paddingY={6}
                    paddingColor="background"
                    theme={V().dark ? "GitHub Dark Default" : "GitHub Light Default"}
                    autoFocus={false}
                    allowClipboardRead={true}
                    allowClipboardWrite={true}
                    accessibilityLabel={t().title}
                  />
                ) : (
                  <Scroll class="min-h-0 flex-1" contentStyle={{ padding: 12 }}>
                    <Text style={{ fontFamily: MONO, fontSize: 12, lineHeight: 18, color: C.text }}>
                      {t().body ?? t().title}
                    </Text>
                  </Scroll>
                )}
              </View>
            );
          }}
        </Each>
      </View>
    </View>
  );
}
