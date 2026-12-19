// [INPUT]: 依赖 nsgo 的 signal/View，依赖 ../components/ui 的 ThinkingReasoning/TodoList/ToolCallRow/CodeBlockCard/DiffBlockCard/CitationRow/ContextMeter/MessageActions/ApprovalCard/Button/toastManager
// [OUTPUT]: 导出 9 个 AI 对话组件演示（ThinkingReasoningDemo/TodoListDemo/ToolCallDemo/CodeBlockDemo/DiffBlockDemo/CitationDemo/ContextMeterDemo/MessageActionsDemo/ApprovalCardDemo）
// [POS]: 画廊演示分册（AI 对话）。供 demos-all 聚合及 catalog 引用。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { signal, View } from "nsgo";
import { ApprovalCard } from "../components/ui/approval-card";
import { Button } from "../components/ui/button";
import { CitationRow } from "../components/ui/citation";
import { CodeBlockCard } from "../components/ui/code-block";
import { ContextMeter } from "../components/ui/context-meter";
import { DiffBlockCard } from "../components/ui/diff-block";
import { MessageActions } from "../components/ui/message-actions";
import { ThinkingReasoning } from "../components/ui/thinking-reasoning";
import { TodoList } from "../components/ui/todo-list";
import { toastManager } from "../components/ui/toast";
import { ToolCallRow } from "../components/ui/tool-call";

export function ThinkingReasoningDemo() {
  const replayKey = signal(0);
  return (
    <View class="flex w-full max-w-md flex-col gap-3">
      <Each of={[replayKey()]} key={(k) => String(k)}>
        {() => (
          <ThinkingReasoning
            live
            verb="Thought"
            thinkingVerb="Thinking"
            suffix="for 5s"
            stepDurationMs={1200}
            steps={[
              "Reading the uploaded PDF attachment",
              "Checking embedded CJK font encoding tables",
              "Selecting PDF-to-text conversion pipeline",
            ]}
          />
        )}
      </Each>
      <View class="flex flex-row items-center gap-2">
        <Button size="xs" variant="outline" onPress={() => replayKey.update((n) => n + 1)}>
          重播思考动画
        </Button>
      </View>
      <ThinkingReasoning
        verb="Thought"
        suffix="for 3s"
        steps={[
          "Extracting theme, schedule, and 5 key workstreams",
          "Summarizing action items and reporting requirements",
        ]}
      />
    </View>
  );
}

export function ToolCallDemo() {
  return (
    <View class="flex w-full max-w-md flex-col gap-2">
      <ToolCallRow
        name="read_pdf"
        target="2026年工作要点.pdf"
        duration="0.4s"
        defaultOpen
        output="Pages: 6 · Encoding: Identity-H (OCR fallback)"
      />
      <ToolCallRow
        name="ocr_extract"
        target="pages 1–6"
        duration="1.2s"
        status="running"
        output="Processing page 4 of 6…"
      />
      <ToolCallRow
        name="lint_check"
        target="scripts/lint-static.mjs"
        duration="0.2s"
        status="error"
        output="Exit code 1: missing L3 header"
      />
    </View>
  );
}

export function CodeBlockDemo() {
  return (
    <View class="w-full max-w-md">
      <CodeBlockCard
        filename="extract.sh"
        language="bash"
        code={`pdftotext -enc UTF-8 "report.pdf" - | sed -n '1,120p'`}
        onCopy={() => toastManager.success("已复制代码")}
      />
    </View>
  );
}

export function DiffBlockDemo() {
  return (
    <View class="w-full max-w-md">
      <DiffBlockCard
        filename="scripts/extract.ts"
        lines={[
          { kind: "context", text: "export const SUMMARY_OPTS = {" },
          { kind: "del", text: "  encoding: 'latin1'," },
          { kind: "add", text: "  encoding: 'utf-8'," },
          { kind: "add", text: "  ocrFallback: true," },
          { kind: "context", text: "};" },
        ]}
      />
    </View>
  );
}

export function CitationDemo() {
  return (
    <View class="w-full max-w-md">
      <CitationRow
        items={[
          { index: 1, label: "2026年工作要点.pdf", meta: "p.1–2" },
          { index: 2, label: "2026年工作要点.pdf", meta: "p.3–6" },
          { index: 3, label: "theme.yaml", meta: "L1–L30" },
        ]}
        onSelect={(item) => toastManager.info(`引用 ${item.index}`, item.label)}
      />
    </View>
  );
}

export function ContextMeterDemo() {
  const used = signal(24800);
  return (
    <View class="flex flex-col gap-3">
      <ContextMeter used={used()} total={128000} />
      <View class="flex flex-row gap-2">
        <Button size="xs" variant="outline" onPress={() => used.set(24800)}>低</Button>
        <Button size="xs" variant="outline" onPress={() => used.set(88000)}>中</Button>
        <Button size="xs" variant="outline" onPress={() => used.set(116000)}>高</Button>
      </View>
    </View>
  );
}

export function MessageActionsDemo() {
  return (
    <View class="flex flex-row items-center gap-6">
      <MessageActions
        copyText="已复制的消息内容"
        onCopy={() => toastManager.success("已复制")}
        onRetry={() => toastManager.info("已触发重试")}
      />
      <MessageActions align="end" copyText="用户消息" onCopy={() => toastManager.success("已复制")} />
    </View>
  );
}

export function TodoListDemo() {
  const replayKey = signal(0);
  const groups = [
    {
      id: "auth",
      label: "Harden the auth middleware",
      open: true,
      steps: [
        { id: "auth-1", label: "Find every jwt.verify call site", status: "done" as const },
        { id: "auth-2", label: "Pin the algorithm to HS256", status: "done" as const },
      ],
    },
    {
      id: "ship",
      label: "Prepare the pull request",
      open: true,
      steps: [
        { id: "ship-1", label: "Run static lint checks", status: "done" as const },
        { id: "ship-2", label: "Write the change summary", status: "done" as const },
      ],
    },
  ];
  return (
    <View class="flex w-full max-w-xs flex-col gap-3">
      <Each of={[replayKey()]} key={(k) => String(k)}>
        {() => <TodoList live groups={groups} stepIntervalMs={750} />}
      </Each>
      <View class="flex flex-row">
        <Button size="xs" variant="outline" onPress={() => replayKey.update((n) => n + 1)}>
          重播待办动画
        </Button>
      </View>
    </View>
  );
}

export function ApprovalCardDemo() {
  return (
    <View class="w-full max-w-md">
      <ApprovalCard
        title="写入提取脚本"
        command="node scripts/extract.ts --fix-encoding"
        onApprove={() => toastManager.success("已允许执行")}
        onReject={() => toastManager.info("已拒绝执行")}
      />
    </View>
  );
}
