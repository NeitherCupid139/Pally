// [INPUT]: 依赖 nsgo 的 Text/View、nsgo/base 的 Terminal、组件库 Icon、../theme 的 V()/F、../git 的 workspaceRootOf 与 ../settings
// [OUTPUT]: 导出 Panel（Ghostty 终端面板）
// [POS]: editor/components 的底部面板，只有终端一页。终端使用 NSGo 自带 libghostty-vt 的真实 Terminal，会话启动于当前仓库根，主题/字体跟随设置。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { Text, View } from "nsgo";
import { Terminal } from "nsgo/base";
import { Icon } from "../../components/ui/icon";
import { workspaceRootOf } from "../git";
import type { EditorSettings } from "../settings";
import { V, F } from "../theme";

export function Panel(props: {
  onClose: () => void;
  settings: EditorSettings;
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
          paddingLeft: 12,
          paddingRight: 8,
          gap: 6,
          borderBottomWidth: 1,
          borderBottomColor: V().line,
        }}
      >
        <Icon name="terminal" size={13} color={V().blue} />
        <Text style={{ flex: 1, fontSize: 12, lineHeight: 16, fontWeight: "600", color: V().textBright, fontFamily: F() }}>
          终端
        </Text>
        <View
          role="button"
          accessibilityLabel="关闭终端面板"
          onPress={props.onClose}
          class="items-center justify-center rounded"
          style={{ width: 24, height: 24 }}
          hoverStyle={{ backgroundColor: V().hover }}
        >
          <Icon name="x" size={13} color={V().muted} />
        </View>
      </View>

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
    </View>
  );
}
