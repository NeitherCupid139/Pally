// [INPUT]: 依赖 nsgo 的 Text/View、nsgo/base 的 Editor 与 EditorRef/EditorCompletionRequest 类型、pally/jimo 的 JimoEditor、组件库 Button/Icon/Kbd、../lsp 的 completeAt、../theme 的 V() 与 ../workspace
// [OUTPUT]: 导出 EditorPane（Markdown 文件走即墨原生编辑器，代码文件走 NSGo 代码编辑器并接入 LSP/兜底自动补全，均跟随明暗主题与字体设置）与 Welcome（入门欢迎页）
// [POS]: editor/components 的编辑区。按文件语言分流：markdown 挂载 pally/jimo.JimoEditor（即时排版/源码/专注/查找替换/HTML 导出），其余语言挂载 NSGo Editor，输入时经 Go 桥向真实语言服务器请求补全。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { Text, View } from "nsgo";
import { Editor, type EditorCompletionRequest, type EditorRef } from "nsgo/base";
import { JimoEditor } from "pally/jimo";
import { Button } from "../../components/ui/button";
import { Icon } from "../../components/ui/icon";
import { Kbd } from "../../components/ui/kbd";
import { completeAt } from "../lsp";
import { V, F } from "../theme";
import type { WorkspaceFile } from "../workspace";

export function EditorPane(props: {
  file: WorkspaceFile;
  content: string;
  fontSize: number;
  lineHeight: number;
  tabSize: number;
  softWrap: boolean;
  lineNumbers: boolean;
  fontFamily: string;
  onChange: (value: string) => void;
  onCursor: (line: number, column: number) => void;
}) {
  if (props.file.language === "markdown") {
    return (
      <View class="flex min-h-0 min-w-0 flex-1 flex-col" style={{ backgroundColor: V().bg }}>
        <JimoEditor
          testID="jimo-markdown-editor"
          class="min-h-0 min-w-0 flex-1"
          fileID={props.file.id}
          fileName={props.file.name}
          value={props.content}
          dark={V().dark}
          fontSize={props.fontSize}
          lineHeight={props.lineHeight}
          fontFamily={props.fontFamily}
          softWrap={props.softWrap}
          lineNumbers={props.lineNumbers}
          onChange={(e) => props.onChange(e.value)}
          onCursor={(e) => props.onCursor(e.line, e.column)}
        />
      </View>
    );
  }
  let editorRef: EditorRef | null = null;
  const requestCompletion = async (request: EditorCompletionRequest) => {
    const payload = await completeAt(
      props.file.id,
      props.file.language,
      props.content,
      request.position.line,
      request.position.column,
      request.query,
    );
    if (!editorRef) return;
    editorRef.presentCompletions(request.id, payload.items, false);
  };
  return (
    <View class="flex min-h-0 min-w-0 flex-1 flex-col" style={{ backgroundColor: V().bg }}>
      <View class="flex min-h-0 min-w-0 flex-1" style={{ backgroundColor: V().bg }}>
        <Editor
          ref={(r: EditorRef) => {
            editorRef = r;
          }}
          testID="vscode-editor"
          class="min-h-0 min-w-0 flex-1"
          accessibilityLabel={`编辑 ${props.file.name}`}
          language={props.file.language}
          completion={true}
          completionTriggerCharacters={["."]}
          onCompletionRequest={requestCompletion}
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
          fontFamily={props.fontFamily}
          fontSize={props.fontSize}
          lineHeight={props.lineHeight}
          styles={{
            gutter: { color: V().editor.gutter, backgroundColor: V().bg },
            lineNumber: { color: V().editor.lineNumber, fontFamily: props.fontFamily },
            activeLineNumber: { color: V().editor.activeLineNumber, fontFamily: props.fontFamily },
            foldMarker: { color: V().editor.foldMarker },
            content: { color: V().editor.content, fontFamily: props.fontFamily },
            activeLine: { backgroundColor: V().editor.activeLine },
            selection: { backgroundColor: V().editor.selection },
            caret: { backgroundColor: V().editor.caret },
            indentGuide: { color: V().editor.indentGuide },
            matchingBracket: { color: V().editor.matchingBracket, backgroundColor: V().editor.matchingBracketBg },
            foldPlaceholder: { color: V().editor.foldMarker, backgroundColor: V().editor.foldBg },
            placeholder: { color: V().editor.placeholder },
            searchMatch: { backgroundColor: V().editor.searchMatch },
            currentSearchMatch: { backgroundColor: V().editor.currentSearchMatch },
            completionMenu: { backgroundColor: V().editor.completionMenu },
          }}
        />
      </View>
    </View>
  );
}

export function Welcome(props: {
  workspaceName: string;
  onOpenExplorer: () => void;
  onOpenSettings: () => void;
  onOpenOnboarding: () => void;
}) {
  const hint = (keys: string, label: string) => (
    <View class="flex flex-row items-center justify-between" style={{ width: 360, paddingTop: 3, paddingBottom: 3 }}>
      <Text style={{ fontSize: 13, color: V().muted, fontFamily: F() }}>{label}</Text>
      <Kbd>{keys}</Kbd>
    </View>
  );
  return (
    <View class="flex min-h-0 min-w-0 flex-1 flex-col items-center justify-center" style={{ backgroundColor: V().bg }}>
      <View class="items-center justify-center" style={{ width: 96, height: 96 }}>
        <Icon name="code" size={68} color={V().accent} />
      </View>
      <Text style={{ fontSize: 26, lineHeight: 36, color: V().textBright, fontFamily: F(), fontWeight: "300" }}>
        Pally Code
      </Text>
      <Text style={{ fontSize: 13, lineHeight: 20, color: V().muted, fontFamily: F(), marginBottom: 18 }}>
        {props.workspaceName}
      </Text>
      {hint("⌘P", "快速打开文件")}
      {hint("⇧⌘F", "搜索工作区")}
      {hint("⌘B", "切换侧栏")}
      {hint("⌘S", "保存当前文件")}
      <View class="flex flex-row items-center" style={{ marginTop: 18, gap: 8 }}>
        <Button variant="default" size="default" onPress={props.onOpenExplorer}>
          打开资源管理器
        </Button>
        <Button variant="outline" size="default" onPress={props.onOpenSettings}>
          打开设置
        </Button>
        <Button variant="ghost" size="default" onPress={props.onOpenOnboarding}>
          重新运行引导
        </Button>
      </View>
    </View>
  );
}
