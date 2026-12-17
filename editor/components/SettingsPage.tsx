// [INPUT]: 依赖 nsgo 的 Scroll/Text/View、组件库 Icon、../theme 的 VS
// [OUTPUT]: 导出 SettingsPage（可交互的 VS Code 风格设置页：字体大小/行高/制表符/自动换行/显示行号）
// [POS]: editor/components 的设置页。各项修改直接写回 EditorApp 的编辑设置，并实时作用于代码编辑器。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { Scroll, Text, View, type JSX } from "nsgo";
import { Icon } from "../../components/ui/icon";
import { VS } from "../theme";

export interface EditorSettings {
  fontSize: number;
  lineHeight: number;
  tabSize: number;
  softWrap: boolean;
  lineNumbers: boolean;
}

export function SettingsPage(props: {
  settings: EditorSettings;
  onChange: (patch: Partial<EditorSettings>) => void;
}) {
  const choice = (options: number[], current: number, run: (value: number) => void) => (
    <View class="flex flex-row items-center" style={{ gap: 6 }}>
      {options.map((value) => {
        const active = current === value;
        return (
          <View
            role="button"
            accessibilityLabel={String(value)}
            onPress={() => run(value)}
            class="items-center justify-center rounded"
            style={{
              minWidth: 34,
              height: 24,
              paddingLeft: 8,
              paddingRight: 8,
              backgroundColor: active ? VS.accent : VS.inputBg,
            }}
            hoverStyle={{ backgroundColor: active ? VS.accentBright : "#4a4a4a" }}
          >
            <Text style={{ fontSize: 12, color: active ? VS.statusText : VS.text, fontFamily: "system-ui" }}>
              {String(value)}
            </Text>
          </View>
        );
      })}
    </View>
  );

  const toggle = (on: boolean, run: () => void) => (
    <View
      role="switch"
      accessibilityLabel={on ? "已开启" : "已关闭"}
      onPress={run}
      class="flex flex-row items-center rounded"
      style={{
        width: 44,
        height: 24,
        paddingLeft: on ? 22 : 2,
        backgroundColor: on ? VS.accent : "#3c3c3c",
      }}
      hoverStyle={{ backgroundColor: on ? VS.accentBright : "#4a4a4a" }}
    >
      <View style={{ width: 20, height: 20, borderRadius: 10, backgroundColor: "#ffffff" }} />
    </View>
  );

  const row = (title: string, desc: string, control: () => JSX.Element) => (
    <View
      class="flex flex-row items-center justify-between"
      style={{ paddingTop: 12, paddingBottom: 12, paddingLeft: 24, paddingRight: 24, gap: 24 }}
    >
      <View class="flex min-w-0 flex-1 flex-col" style={{ gap: 2 }}>
        <Text style={{ fontSize: 13, lineHeight: 19, color: VS.text, fontFamily: "system-ui" }}>{title}</Text>
        <Text style={{ fontSize: 12, lineHeight: 17, color: VS.muted, fontFamily: "system-ui" }}>{desc}</Text>
      </View>
      {control()}
    </View>
  );

  const section = (title: string) => (
    <View class="flex flex-row items-center" style={{ paddingLeft: 24, paddingTop: 18, paddingBottom: 6, gap: 6 }}>
      <Icon name="chevron-down" size={12} color={VS.icon} />
      <Text style={{ fontSize: 13, fontWeight: "600", color: VS.textBright, fontFamily: "system-ui" }}>{title}</Text>
    </View>
  );

  return (
    <View class="flex min-h-0 min-w-0 flex-1 flex-col" style={{ backgroundColor: VS.bg }}>
      <Scroll class="min-h-0 flex-1" contentStyle={{ paddingBottom: 40 }}>
        <View style={{ paddingLeft: 24, paddingRight: 24, paddingTop: 12 }}>
          <Text style={{ fontSize: 22, lineHeight: 30, color: VS.textBright, fontFamily: "system-ui", fontWeight: "400" }}>
            设置
          </Text>
          <Text style={{ fontSize: 12, lineHeight: 18, color: VS.muted, fontFamily: "system-ui" }}>
            修改后会立即应用到代码编辑器，设置保留在当前会话中。
          </Text>
        </View>

        {section("文本编辑器 · Editor")}
        {row(
          "Font Size",
          "控制编辑器的字体大小（像素）。",
          () => choice([12, 13, 14, 16], props.settings.fontSize, (value) => props.onChange({ fontSize: value })),
        )}
        {row(
          "Line Height",
          "控制编辑器的行高（像素）。",
          () => choice([19, 21, 24], props.settings.lineHeight, (value) => props.onChange({ lineHeight: value })),
        )}
        {row(
          "Tab Size",
          "一个制表符等于的空格数。",
          () => choice([2, 4], props.settings.tabSize, (value) => props.onChange({ tabSize: value })),
        )}
        {row(
          "Word Wrap",
          "控制超长行是否在编辑器宽度内自动换行。",
          () => toggle(props.settings.softWrap, () => props.onChange({ softWrap: !props.settings.softWrap })),
        )}
        {row(
          "Line Numbers",
          "控制是否在左侧装订线显示行号。",
          () => toggle(props.settings.lineNumbers, () => props.onChange({ lineNumbers: !props.settings.lineNumbers })),
        )}

        {section("外观 · Workbench")}
        {row(
          "Color Theme",
          "控制工作台与编辑器的配色主题。",
          () => (
            <Text style={{ fontSize: 12, color: VS.text, fontFamily: "system-ui" }}>Default Dark+</Text>
          ),
        )}
      </Scroll>
    </View>
  );
}
