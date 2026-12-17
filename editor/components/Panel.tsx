// [INPUT]: 依赖 nsgo 的 Scroll/Text/View、nsgo/base 的 Terminal、组件库 Icon/Tabs/Tooltip、../theme 的 V()、../git 的 workspaceRootOf 与 ../settings
// [OUTPUT]: 导出 Panel（问题/输出/Ghostty 终端）
// [POS]: editor/components 的底部面板。终端使用 NSGo 自带 libghostty-vt 的真实 Terminal，会话启动于当前仓库根，主题/字体跟随设置；输出页展示应用运行日志。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { Scroll, Text, View } from "nsgo";
import { Terminal } from "nsgo/base";
import { Icon } from "../../components/ui/icon";
import { Tabs, TabsList, TabsTab } from "../../components/ui/tabs";
import { workspaceRootOf } from "../git";
import type { EditorSettings } from "../settings";
import { V, type PanelTab, F } from "../theme";

const TABS: { tab: PanelTab; label: string; icon: string }[] = [
  { tab: "problems", label: "问题", icon: "triangle-alert" },
  { tab: "output", label: "输出", icon: "file-text" },
  { tab: "terminal", label: "终端", icon: "terminal" },
];

export function Panel(props: {
  tab: PanelTab;
  onTab: (tab: PanelTab) => void;
  onClose: () => void;
  settings: EditorSettings;
  outputLines: string[];
  problemCount: number;
  terminalEnabled: boolean;
}) {
  const root = workspaceRootOf();
  const shell = props.settings.terminal.shell || "/bin/zsh";
  return (
    <View
      class="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden"
      style={{
        backgroundColor: V().panel,
        borderRadius: 12,
        borderWidth: 1,
        borderColor: V().islandBorder,
      }}
    >
      <View
        class="flex shrink-0 flex-row items-center"
        style={{
          height: 36,
          paddingLeft: 10,
          paddingRight: 8,
          gap: 4,
          borderBottomWidth: 1,
          borderBottomColor: V().line,
        }}
      >
        <Tabs
          value={props.tab}
          onChange={(value) => {
            if (value === "problems" || value === "output" || value === "terminal") props.onTab(value);
          }}
          class="flex-row items-center gap-0"
        >
          <TabsList variant="text" size="sm" class="bg-transparent p-0">
            {TABS.map((it) => (
              <TabsTab value={it.tab} size="sm" class="h-7 px-2.5">
                <View class="flex flex-row items-center" style={{ gap: 5 }}>
                  <Icon name={it.icon} size={12} color={props.tab === it.tab ? V().textBright : V().muted} />
                  <Text style={{ fontSize: 12, lineHeight: 16, color: props.tab === it.tab ? V().textBright : V().muted, fontFamily: F() }}>
                    {it.label}
                  </Text>
                </View>
              </TabsTab>
            ))}
          </TabsList>
        </Tabs>
        <View class="flex-1" />
        <View
          role="button"
          accessibilityLabel="关闭面板"
          onPress={props.onClose}
          class="items-center justify-center rounded"
          style={{ width: 24, height: 24 }}
          hoverStyle={{ backgroundColor: V().hover }}
        >
          <Icon name="x" size={13} color={V().muted} />
        </View>
      </View>

      {props.tab === "terminal" ? (
        <View class="flex min-h-0 flex-1 flex-col" style={{ backgroundColor: V().panel }}>
          {props.terminalEnabled ? (
            <Terminal
              class="min-h-0 min-w-0 flex-1"
              command={[shell, "-l"]}
              dir={root}
              scrollback={2000}
              cursor="block"
              cursorBlink={props.settings.terminal.cursorBlink}
              fontFamily={props.settings.terminal.fontFamily}
              fontSize={props.settings.terminal.fontSize}
              paddingX={12}
              paddingY={6}
              paddingColor="background"
              theme={V().dark ? props.settings.terminal.themeDark : props.settings.terminal.themeLight}
              autoFocus={false}
              allowClipboardRead={true}
              allowClipboardWrite={true}
              accessibilityLabel="集成终端"
            />
          ) : (
            <View class="flex flex-1 items-center justify-center">
              <Text style={{ fontSize: 12, color: V().muted, fontFamily: F() }}>
                终端模块已在 设置 → 模块 中关闭。
              </Text>
            </View>
          )}
        </View>
      ) : null}

      {props.tab === "problems" ? (
        <Scroll class="min-h-0 flex-1" contentStyle={{ paddingLeft: 16, paddingRight: 16, paddingBottom: 10 }}>
          <View class="flex flex-col" style={{ paddingTop: 24, gap: 4 }}>
            <Text style={{ fontSize: 12, lineHeight: 18, color: V().muted, fontFamily: F() }}>
              {props.problemCount === 0 ? "未在工作区中检测到问题。" : `${props.problemCount} 个问题`}
            </Text>
          </View>
        </Scroll>
      ) : null}

      {props.tab === "output" ? (
        <Scroll class="min-h-0 flex-1" contentStyle={{ paddingLeft: 16, paddingRight: 16, paddingBottom: 10 }}>
          <View class="flex flex-col" style={{ gap: 1 }}>
            {props.outputLines.length === 0 ? (
              <Text style={{ fontSize: 12, lineHeight: 19, color: V().muted, fontFamily: "Menlo" }}>
                [info] Pally 工作台已就绪。
              </Text>
            ) : (
              props.outputLines.map((line) => (
                <Text style={{ fontSize: 12, lineHeight: 19, color: V().muted, fontFamily: "Menlo" }}>
                  {line}
                </Text>
              ))
            )}
          </View>
        </Scroll>
      ) : null}
    </View>
  );
}
