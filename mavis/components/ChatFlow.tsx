// [INPUT]: 依赖 nsgo 的 Scroll/Text/View、./Icon、./Composer、../../components/ui 的 thinking-reasoning/tool-call/code-block/diff-block/citation/context-meter/message-actions/approval-card、../data 的会话内容、../assets 的 pdf 图标、../theme 的 C 与 MONO
// [OUTPUT]: 导出 ChatFlow（会话消息流：用户 PDF 文件卡片与气泡、ThinkingReasoning 思考轨迹块、ToolCallRow 工具调用、Markdown 要点与有序列表、CitationRow 引用、MessageActions 操作条、追加发送的用户消息，底部悬浮输入区）
// [POS]: mavis/components 的会话主体。消息列居中最大 768px，排版节奏与参考页面一致；发送的新消息追加在末尾。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { Scroll, Text, View } from "nsgo";
import {
  ASSISTANT_TEXT_1,
  FOLLOW_UP,
  INTRO,
  LIST_ITEMS,
  PERIOD,
  REQUIREMENT,
  SECTIONS_HEAD,
  THEME,
  USER_FILE,
  USER_TEXT,
  type Part,
} from "../data";
import { C, FONT, MONO } from "../theme";
import { Icon } from "./Icon";
import { Composer } from "./Composer";
import { ThinkingReasoning } from "../../components/ui/thinking-reasoning";
import { ToolCallRow } from "../../components/ui/tool-call";
import { CodeBlockCard } from "../../components/ui/code-block";
import { DiffBlockCard, type DiffLine } from "../../components/ui/diff-block";
import { CitationRow } from "../../components/ui/citation";
import { ContextMeter } from "../../components/ui/context-meter";
import { MessageActions } from "../../components/ui/message-actions";
import { ApprovalCard } from "../../components/ui/approval-card";

function Rich(props: { parts: Part[]; marginBottom?: number }) {
  return (
    <Text
      style={{ fontFamily: FONT,
        fontSize: 16,
        lineHeight: 26,
        color: C.text,
        marginBottom: props.marginBottom ?? 0,
      }}
    >
      {props.parts.map((p, i) => {
        if (p.k === "b") {
          return (
            <Text style={{ fontFamily: FONT, fontWeight: "600" }}>
              {p.s}
            </Text>
          );
        }
        if (p.k === "c") {
          return (
            <Text
              style={{
                fontSize: 14,
                fontWeight: "400",
                color: C.text,
                backgroundColor: C.codeBg,
                borderRadius: 6,
                fontFamily: MONO,
              }}
            >
              {"\u00a0" + p.s + "\u00a0"}
            </Text>
          );
        }
        return <Text>{p.s}</Text>;
      })}
    </Text>
  );
}

const THINKING_STEPS_1 = [
  "Reading the uploaded PDF attachment",
  "Checking embedded CJK font encoding tables",
  "Detecting garbled glyph mappings in text stream",
  "Selecting PDF-to-text conversion pipeline",
];

const THINKING_STEPS_2 = [
  "Running OCR and encoding repair on pages 1–6",
  "Extracting theme, schedule, and 5 key workstreams",
  "Summarizing action items and reporting requirements",
];

const CITATIONS = [
  { index: 1, label: USER_FILE.name, meta: "p.1–2" },
  { index: 2, label: USER_FILE.name, meta: "p.3–6" },
];

const EXTRACT_CMD = `pdftotext -enc UTF-8 "${USER_FILE.name}" - | sed -n '1,120p'`;

const SAMPLE_DIFF: DiffLine[] = [
  { kind: "context", text: "export const SUMMARY_OPTS = {" },
  { kind: "del", text: "  encoding: 'latin1'," },
  { kind: "add", text: "  encoding: 'utf-8'," },
  { kind: "add", text: "  ocrFallback: true," },
  { kind: "context", text: "};" },
];

function FileCard() {
  return (
    <View
      role="button"
      accessibilityLabel={USER_FILE.name}
      style={{
        width: 250,
        flexDirection: "row",
        alignItems: "center",
        borderRadius: 12,
        borderWidth: 0.5,
        borderColor: C.border,
        backgroundColor: C.bg,
        paddingTop: 9,
        paddingBottom: 9,
        paddingLeft: 9,
        paddingRight: 9,
      }}
    >
      <View style={{ flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: 11 }}>
        <View
          style={{
            width: 38,
            height: 38,
            flexShrink: 0,
            borderRadius: 8,
            backgroundColor: C.pdfRed,
            alignItems: "center",
            justifyContent: "center",
            overflow: "hidden",
          }}
        >
          <Icon name="pdf" size={38} color="#ffffff" />
        </View>
        <View style={{ flex: 1, minWidth: 0, flexDirection: "column" }}>
          <Text
            style={{ fontFamily: FONT,
              fontSize: 14,
              lineHeight: 20,
              color: C.text,
              numberOfLines: 1,
            }}
          >
            {USER_FILE.name}
          </Text>
          <Text style={{ fontFamily: FONT, fontSize: 12, lineHeight: 16, color: C.text3, marginTop: 1 }}>
            {USER_FILE.kind}
          </Text>
        </View>
      </View>
    </View>
  );
}

function Bubble(props: { text: string }) {
  return (
    <View
      style={{
        backgroundColor: C.fill,
        borderRadius: 16,
        paddingLeft: 12,
        paddingRight: 12,
        paddingTop: 10,
        paddingBottom: 6,
        maxWidth: "80%",
      }}
    >
      <Text style={{ fontFamily: FONT, fontSize: 16, lineHeight: 26, color: C.text }}>{props.text}</Text>
    </View>
  );
}

export interface ChatSentMessage {
  id: number;
  role?: "user" | "assistant";
  text: string;
}

export function ChatFlow(props: {
  sent: ChatSentMessage[];
  draft: string;
  onDraft: (v: string) => void;
  onSend: () => void;
  mode?: string;
  onModeChange?: (v: string) => void;
  model?: string;
  onModelChange?: (v: string) => void;
}) {
  return (
    <View style={{ flex: 1, minHeight: 0, position: "relative", flexDirection: "column" }}>
      <Scroll
        class="min-h-0 flex-1"
        style={{ width: "100%" }}
        contentStyle={{
          alignItems: "center",
          paddingTop: 0,
          paddingBottom: 144,
          flexDirection: "column",
        }}
      >
        <View
          style={{
            width: "100%",
            maxWidth: 768,
            paddingLeft: 16,
            paddingRight: 16,
            flexDirection: "column",
          }}
        >
          {/* 用户消息：PDF 文件卡片 + tl;dr 气泡 */}
          <View style={{ width: "100%", flexDirection: "column", alignItems: "flex-end", gap: 6 }}>
            <FileCard />
            <Bubble text={USER_TEXT} />
            <MessageActions align="end" copyText={USER_TEXT} />
          </View>
          <View style={{ height: 16 }} />

          {/* 助手消息 */}
          <View style={{ width: "100%", flexDirection: "column" }}>
            <ThinkingReasoning live verb="Thought" thinkingVerb="Thinking" suffix="for 5s" steps={THINKING_STEPS_1} defaultOpen />
            <View style={{ height: 8 }} />
            <ToolCallRow
              name="read_pdf"
              target={USER_FILE.name}
              duration="0.4s"
              output="Pages: 6 · Encoding: Identity-H (needs OCR fallback)"
            />
            <View style={{ height: 13 }} />
            <Text style={{ fontFamily: FONT, fontSize: 16, lineHeight: 26, color: C.text }}>{ASSISTANT_TEXT_1}</Text>
            <View style={{ height: 12 }} />
            <CodeBlockCard filename="extract.sh" language="bash" code={EXTRACT_CMD} />
            <View style={{ height: 12 }} />
            <ThinkingReasoning verb="Thought" suffix="for 3s" steps={THINKING_STEPS_2} />
            <View style={{ height: 8 }} />
            <ToolCallRow
              name="ocr_extract"
              target="pages 1–6"
              duration="1.2s"
              output="Extracted 5 sections, 1 schedule window, 2 reporting rules."
            />
            <View style={{ height: 18 }} />

            <Rich parts={INTRO} marginBottom={16} />
            <Rich parts={THEME} marginBottom={16} />
            <Rich parts={PERIOD} marginBottom={16} />
            <Rich parts={SECTIONS_HEAD} marginBottom={16} />

            <View style={{ flexDirection: "column" }}>
              {LIST_ITEMS.map((item, i) => (
                <View
                  style={{ flexDirection: "row", alignItems: "flex-start", marginBottom: 8 }}
                >
                  <Text style={{ fontFamily: FONT, width: 16, fontSize: 16, lineHeight: 26, color: C.text }}>
                    {`${i + 1}.`}
                  </Text>
                  <View style={{ width: 10 }} />
                  <Text style={{ fontFamily: FONT, flex: 1, minWidth: 0, fontSize: 16, lineHeight: 26, color: C.text }}>
                    <Text style={{ fontFamily: FONT, fontWeight: "600" }}>{item.head}</Text>
                    {item.body}
                  </Text>
                </View>
              ))}
            </View>

            <Rich parts={REQUIREMENT} marginBottom={16} />
            <Rich parts={FOLLOW_UP} marginBottom={14} />
            <DiffBlockCard filename="scripts/extract.ts" lines={SAMPLE_DIFF} />
            <View style={{ height: 12 }} />
            <ApprovalCard title="写入提取脚本" command="node scripts/extract.ts --fix-encoding" />
            <View style={{ height: 14 }} />
            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
              <CitationRow items={CITATIONS} />
              <ContextMeter used={24800} total={128000} />
            </View>
            <View style={{ height: 8 }} />
            <MessageActions copyText={LIST_ITEMS.map((i, idx) => `${idx + 1}. ${i.head}${i.body}`).join("\n")} />

            {/* 追加发送的消息 */}
            <Each of={props.sent} key={(m) => m.id}>
              {(m) =>
                m().role === "assistant" ? (
                  <View style={{ width: "100%", flexDirection: "column", marginTop: 16 }}>
                    <Text style={{ fontFamily: FONT, fontSize: 16, lineHeight: 26, color: C.text }}>
                      {m().text}
                    </Text>
                  </View>
                ) : (
                  <View
                    style={{
                      width: "100%",
                      flexDirection: "column",
                      alignItems: "flex-end",
                      marginTop: 20,
                    }}
                  >
                    <Bubble text={m().text} />
                  </View>
                )
              }
            </Each>
          </View>
        </View>
      </Scroll>

      <Composer
        draft={props.draft}
        onDraft={props.onDraft}
        onSend={props.onSend}
        mode={props.mode}
        onModeChange={props.onModeChange}
        model={props.model}
        onModelChange={props.onModelChange}
      />
    </View>
  );
}
