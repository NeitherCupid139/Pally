// [INPUT]: 依赖 nsgo 的 Text/View、nsgo/base 的 DiffView、组件库 Badge/Icon/Spinner、../theme 的 V()
// [OUTPUT]: 导出 DiffDocument 与 DiffPage（Git 提交/工作区更改的 Diff 查看页）
// [POS]: editor/components 的只读 Diff 页。标题栏展示提交或文件信息，正文由原生 DiffView 渲染真实 git patch，支持统一/并排布局与加载/错误态。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { Text, View } from "nsgo";
import { DiffView } from "nsgo/base";
import { Badge } from "../../components/ui/badge";
import { Icon } from "../../components/ui/icon";
import { Spinner } from "../../components/ui/spinner";
import { F, V } from "../theme";

export interface DiffDocument {
  title: string;
  subtitle: string;
  patch: string;
  loading: boolean;
  error: string;
  kind: "commit" | "working";
}

export function DiffPage(props: {
  doc: DiffDocument;
  fontSize: number;
  lineHeight: number;
  fontFamily: string;
  contextLines: number;
  layout: "unified" | "split";
}) {
  const ready = () => !props.doc.loading && !props.doc.error && props.doc.patch.trim() !== "";
  return (
    <View class="flex min-h-0 min-w-0 flex-1 flex-col" style={{ backgroundColor: V().bg }}>
      <View
        class="flex shrink-0 flex-row items-center"
        style={{
          gap: 8,
          paddingLeft: 16,
          paddingRight: 16,
          paddingTop: 10,
          paddingBottom: 10,
          borderBottomWidth: 1,
          borderBottomColor: V().line,
          backgroundColor: V().sidebar,
        }}
      >
        <Icon name={props.doc.kind === "commit" ? "git-commit" : "file-diff"} size={16} color={V().blue} />
        <View class="min-w-0 flex flex-1 flex-col" style={{ gap: 2 }}>
          <Text style={{ fontSize: 13, lineHeight: 18, fontWeight: "600", color: V().textBright, fontFamily: F(), numberOfLines: 1 }}>
            {props.doc.title}
          </Text>
          <Text style={{ fontSize: 11, lineHeight: 15, color: V().muted, fontFamily: "Menlo", numberOfLines: 1 }}>
            {props.doc.subtitle}
          </Text>
        </View>
        <Badge variant={props.doc.kind === "commit" ? "info" : "warning"} size="sm">
          {props.doc.kind === "commit" ? "提交记录" : "工作区更改"}
        </Badge>
      </View>

      {props.doc.loading ? (
        <View class="flex flex-1 flex-row items-center justify-center" style={{ gap: 8 }}>
          <Spinner size={16} color={V().muted} />
          <Text style={{ fontSize: 12, color: V().muted, fontFamily: F() }}>正在读取 diff…</Text>
        </View>
      ) : props.doc.error ? (
        <View class="flex flex-1 flex-col items-center justify-center" style={{ gap: 6, padding: 24 }}>
          <Icon name="circle-x" size={24} color={V().red} />
          <Text style={{ fontSize: 13, color: V().red, fontFamily: F() }}>{props.doc.error}</Text>
        </View>
      ) : !ready() ? (
        <View class="flex flex-1 flex-col items-center justify-center" style={{ gap: 6, padding: 24 }}>
          <Text style={{ fontSize: 12, color: V().muted, fontFamily: F() }}>没有可显示的文本差异。</Text>
        </View>
      ) : (
        <View class="flex min-h-0 flex-1 flex-col" style={{ backgroundColor: V().bg }}>
          <DiffView
            class="min-h-0 min-w-0 flex-1"
            patch={props.doc.patch}
            layout={props.layout}
            contextLines={props.contextLines}
            fontFamily={props.fontFamily}
            fontSize={props.fontSize}
            lineHeight={props.lineHeight}
            lineNumbers={true}
            softWrap={false}
            fitContent={false}
            styles={{
              gutter: { backgroundColor: V().panel, color: V().muted },
              lineNumber: { color: V().muted, fontFamily: props.fontFamily },
              content: { color: V().text, fontFamily: props.fontFamily },
              fileHeader: { backgroundColor: V().sidebar, color: V().textBright, fontFamily: props.fontFamily },
            }}
          />
        </View>
      )}
    </View>
  );
}
