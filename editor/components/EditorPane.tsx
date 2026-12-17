// [INPUT]: 依赖 nsgo 的 Text/View、nsgo/base 的 Editor、组件库 Icon、../theme 与 ../workspace
// [OUTPUT]: 导出 EditorPane（NSGo 代码编辑器）与 Welcome（无打开文件时的欢迎页）
// [POS]: editor/components 的编辑区。按文件语言启用语法高亮与行号，受控写回文件内容并上报光标位置；面包屑由底部状态栏展示。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { Text, View } from "nsgo";
import { Editor } from "nsgo/base";
import { Icon } from "../../components/ui/icon";
import { VS } from "../theme";
import type { WorkspaceFile } from "../workspace";

export function EditorPane(props: {
  file: WorkspaceFile;
  content: string;
  fontSize: number;
  lineHeight: number;
  tabSize: number;
  softWrap: boolean;
  lineNumbers: boolean;
  onChange: (value: string) => void;
  onCursor: (line: number, column: number) => void;
}) {
  return (
    <View class="flex min-h-0 min-w-0 flex-1 flex-col" style={{ backgroundColor: VS.bg }}>
      <View class="flex min-h-0 min-w-0 flex-1" style={{ backgroundColor: VS.bg }}>
        <Editor
          testID="vscode-editor"
          class="min-h-0 min-w-0 flex-1"
          accessibilityLabel={`编辑 ${props.file.name}`}
          language={props.file.language}
          value={props.content}
          onChange={(e) => props.onChange(e.value)}
          onSelectionChange={(e) => {
            const sel = e.selections[0];
            if (sel) props.onCursor(sel.head.line + 1, sel.head.column + 1);
          }}
          lineNumbers={props.lineNumbers}
          softWrap={props.softWrap}
          tabSize={props.tabSize}
          folding={true}
          autoClose={true}
          autoIndent={true}
          activeLine={true}
          indentGuides={true}
          fontFamily="Menlo"
          fontSize={props.fontSize}
          lineHeight={props.lineHeight}
          styles={{
            gutter: { color: "#858585", backgroundColor: VS.bg },
            lineNumber: { color: "#858585", fontFamily: "Menlo" },
            activeLineNumber: { color: "#c6c6c6", fontFamily: "Menlo" },
            foldMarker: { color: "#858585" },
            content: { color: "#d4d4d4", fontFamily: "Menlo" },
            activeLine: { backgroundColor: "#2a2d2e" },
            selection: { backgroundColor: "#264f78" },
            caret: { backgroundColor: "#aeafad" },
            indentGuide: { color: "#404040" },
            matchingBracket: { color: "#888888", backgroundColor: "#3a3d41" },
            foldPlaceholder: { color: "#858585", backgroundColor: "#3a3d41" },
            placeholder: { color: "#6f6f6f" },
            searchMatch: { backgroundColor: "#515c6a" },
            currentSearchMatch: { backgroundColor: "#9e6a03" },
            completionMenu: { backgroundColor: "#252526" },
          }}
        />
      </View>
    </View>
  );
}

export function Welcome(props: { workspaceName: string; onOpenExplorer: () => void }) {
  const hint = (keys: string, label: string) => (
    <View class="flex flex-row items-center justify-between" style={{ width: 360, paddingTop: 3, paddingBottom: 3 }}>
      <Text style={{ fontSize: 13, color: VS.muted, fontFamily: "system-ui" }}>{label}</Text>
      <Text style={{ fontSize: 12, color: VS.text, fontFamily: "Menlo" }}>{keys}</Text>
    </View>
  );
  return (
    <View class="flex min-h-0 min-w-0 flex-1 flex-col items-center justify-center" style={{ backgroundColor: VS.bg }}>
      <View class="items-center justify-center" style={{ width: 96, height: 96 }}>
        <Icon name="code" size={68} color={VS.accent} />
      </View>
      <Text style={{ fontSize: 26, lineHeight: 36, color: VS.text, fontFamily: "system-ui", fontWeight: "300" }}>
        Pally Code
      </Text>
      <Text style={{ fontSize: 13, lineHeight: 20, color: VS.muted, fontFamily: "system-ui", marginBottom: 18 }}>
        {props.workspaceName}
      </Text>
      {hint("⌘P", "快速打开文件")}
      {hint("⇧⌘F", "搜索工作区")}
      {hint("⌘B", "切换侧栏")}
      <View
        role="button"
        accessibilityLabel="打开资源管理器"
        onPress={props.onOpenExplorer}
        class="rounded"
        style={{ marginTop: 18, paddingTop: 7, paddingBottom: 7, paddingLeft: 14, paddingRight: 14, backgroundColor: VS.accent }}
        hoverStyle={{ backgroundColor: VS.accentBright }}
      >
        <Text style={{ fontSize: 13, color: VS.statusText, fontFamily: "system-ui" }}>打开资源管理器</Text>
      </View>
    </View>
  );
}
