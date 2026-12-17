// [INPUT]: 依赖 nsgo 的 Scroll/Text/View、组件库 Icon、../theme 与 ../workspace
// [OUTPUT]: 导出 Panel（VS Code 底部面板：问题/输出/终端）
// [POS]: editor/components 的底部面板。终端展示静态开发会话输出，问题与输出对应工作区状态。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { Scroll, Text, View } from "nsgo";
import { Icon } from "../../components/ui/icon";
import { VS, type PanelTab } from "../theme";
import { VSCODE_TERMINAL_LINES } from "../workspace";

const TABS: { tab: PanelTab; label: string }[] = [
  { tab: "problems", label: "问题" },
  { tab: "output", label: "输出" },
  { tab: "terminal", label: "终端" },
];

export function Panel(props: {
  tab: PanelTab;
  onTab: (tab: PanelTab) => void;
  onClose: () => void;
}) {
  return (
    <View
      class="flex shrink-0 flex-col"
      style={{ height: 190, backgroundColor: VS.panel, borderTopWidth: 1, borderTopColor: VS.line }}
    >
      <View class="flex shrink-0 flex-row items-center" style={{ height: 34, paddingLeft: 14, paddingRight: 8 }}>
        {TABS.map((it) => {
          const active = props.tab === it.tab;
          return (
            <View
              role="button"
              accessibilityLabel={it.label}
              onPress={() => props.onTab(it.tab)}
              class="items-center justify-center"
              style={{
                height: 34,
                paddingLeft: 10,
                paddingRight: 10,
                borderBottomWidth: active ? 1 : 0,
                borderBottomColor: "#e7e7e7",
              }}
              hoverStyle={{ backgroundColor: "#ffffff0a" }}
            >
              <Text
                style={{
                  fontSize: 12,
                  lineHeight: 16,
                  color: active ? VS.textBright : VS.muted,
                  fontFamily: "system-ui",
                }}
              >
                {it.label}
              </Text>
            </View>
          );
        })}
        <View class="flex-1" />
        <View
          role="button"
          accessibilityLabel="关闭面板"
          onPress={props.onClose}
          class="items-center justify-center rounded"
          style={{ width: 24, height: 24 }}
          hoverStyle={{ backgroundColor: "#ffffff1a" }}
        >
          <Icon name="x" size={13} color={VS.muted} />
        </View>
      </View>

      <Scroll class="min-h-0 flex-1" contentStyle={{ paddingLeft: 16, paddingRight: 16, paddingBottom: 10 }}>
        {props.tab === "terminal" ? (
          <View class="flex flex-col" style={{ gap: 1 }}>
            {VSCODE_TERMINAL_LINES.map((line) =>
              line.prompt ? (
                <View class="flex flex-row items-center" style={{ gap: 6 }}>
                  <Text style={{ fontSize: 12, lineHeight: 19, color: VS.terminalPrompt, fontFamily: "Menlo" }}>
                    {"pally-workspace %"}
                  </Text>
                  <Text style={{ fontSize: 12, lineHeight: 19, color: VS.terminalText, fontFamily: "Menlo" }}>
                    {line.text}
                  </Text>
                </View>
              ) : (
                <Text style={{ fontSize: 12, lineHeight: 19, color: VS.terminalText, fontFamily: "Menlo" }}>
                  {line.text}
                </Text>
              ),
            )}
          </View>
        ) : null}

        {props.tab === "problems" ? (
          <View class="items-center justify-center" style={{ paddingTop: 34 }}>
            <Text style={{ fontSize: 12, lineHeight: 18, color: VS.muted, fontFamily: "system-ui" }}>
              未在工作区中检测到问题。
            </Text>
          </View>
        ) : null}

        {props.tab === "output" ? (
          <View class="flex flex-col" style={{ gap: 1 }}>
            <Text style={{ fontSize: 12, lineHeight: 19, color: VS.muted, fontFamily: "Menlo" }}>
              [info] Extension host started.
            </Text>
            <Text style={{ fontSize: 12, lineHeight: 19, color: VS.muted, fontFamily: "Menlo" }}>
              [info] TypeScript server ready.
            </Text>
            <Text style={{ fontSize: 12, lineHeight: 19, color: VS.muted, fontFamily: "Menlo" }}>
              [info] Workspace loaded: PALLY-WORKSPACE
            </Text>
          </View>
        ) : null}
      </Scroll>
    </View>
  );
}
