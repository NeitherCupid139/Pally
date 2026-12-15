// [INPUT]: 依赖 nsgo 的 effect/signal/Text/token/View，依赖 ../../components/ui 的 Badge/Button/Icon/cn
// [OUTPUT]: 导出 renderMdxNodeCard，将受控 MDX 块级节点（VoicePractice/AudioCard/VideoCard/Illustration/QuizCard/SourceRef/Callout）渲染为原生交互组件
// [POS]: MDX 文档流内嵌交互卡片家族。由 ArtifactStage 通过 pally/mdx.MdxEditor 的 renderNode 回调挂载，实现所见即所得正文内的录音播放、口语跟读触发、随堂测验与资料引用跳转。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { effect, signal, Text, token, View } from "nsgo";
import { Badge } from "../../components/ui/badge";
import { Button } from "../../components/ui/button";
import { Icon } from "../../components/ui/icon";
import { cn } from "../../components/ui/utils";
import type { QuizKind } from "./types";

function parseDurationSec(raw?: string): number {
  if (!raw) return 60;
  const parts = raw.split(":").map((n) => parseInt(n, 10));
  if (parts.length === 2 && !isNaN(parts[0]) && !isNaN(parts[1])) {
    return Math.max(10, parts[0] * 60 + parts[1]);
  }
  return 60;
}

function formatSec(sec: number): string {
  const clamped = Math.max(0, Math.floor(sec));
  const m = Math.floor(clamped / 60);
  const s = clamped % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

export interface MdxCardHandlers {
  onStartVoicePractice?: (prompt?: string) => void;
  onAnnotateBlock?: (quote: string) => void;
  onSaveQuizCard?: (input: {
    kind: QuizKind;
    front: string;
    back: string;
    options?: string[];
    explanation?: string;
    sourceQuote?: string;
  }) => void;
  onOpenSourceRef?: (sourceId: string, title: string) => void;
}

function VoicePracticeCard(props: {
  prompt: string;
  label: string;
  selected: boolean;
  onStart?: (prompt?: string) => void;
  onAnnotate?: (quote: string) => void;
}) {
  return (
    <View
      class={cn(
        "my-2 flex flex-row items-center gap-3 rounded-2xl border px-4 py-3 transition-colors",
        props.selected ? "border-primary bg-primary/[0.06]" : "border-primary/25 bg-primary/[0.03]",
      )}
    >
      <View class="flex size-8 shrink-0 items-center justify-center rounded-xl bg-primary/12">
        <Icon name="mic" size={14} color={token("primary")} />
      </View>
      <View class="min-w-0 flex-1 flex-col gap-0.5">
        <Text class="text-[11px] font-medium text-primary">{props.label || "口语跟读"}</Text>
        <Text class="text-xs leading-relaxed text-foreground">{props.prompt}</Text>
      </View>
      {props.onAnnotate ? (
        <Button
          size="icon-xs"
          variant="ghost"
          accessibilityLabel="批注此口语卡片"
          onPress={() => props.onAnnotate?.(props.prompt)}
        >
          <Icon name="message-square" size={13} color={token("muted-foreground")} />
        </Button>
      ) : null}
      {props.onStart ? (
        <Button size="sm" onPress={() => props.onStart?.(props.prompt)}>
          <Icon name="mic" size={13} color={token("primary-foreground")} />
          开口评分
        </Button>
      ) : null}
    </View>
  );
}

function MediaPlayerCard(props: {
  kind: "audio" | "video";
  title: string;
  caption: string;
  duration: string;
  selected: boolean;
  onAnnotate?: (quote: string) => void;
}) {
  const playing = signal(false);
  const elapsed = signal(0);
  const totalSec = () => parseDurationSec(props.duration);

  effect(() => {
    if (!playing()) return;
    const timer = setInterval(() => {
      const next = elapsed() + 1;
      if (next >= totalSec()) {
        elapsed.set(0);
        playing.set(false);
      } else {
        elapsed.set(next);
      }
    }, 1000);
    return () => clearInterval(timer);
  });

  const pct = () => Math.min(100, Math.round((elapsed() / totalSec()) * 100));

  return (
    <View
      class={cn(
        "my-2 flex flex-col gap-2.5 rounded-2xl border px-4 py-3 transition-colors",
        props.selected ? "border-primary bg-accent/50" : "border-border bg-muted/28",
      )}
    >
      <View class="flex flex-row items-center gap-3">
        <Button size="sm" variant={playing() ? "default" : "outline"} onPress={() => playing.set(!playing())}>
          <Icon
            name={playing() ? "pause" : props.kind === "video" ? "video" : "headphones"}
            size={13}
            color={token(playing() ? "primary-foreground" : "foreground")}
          />
          {playing() ? "暂停" : props.kind === "video" ? "播放视频" : "播放音频"}
        </Button>
        <View class="min-w-0 flex-1 flex-col gap-0.5">
          <Text class="text-xs font-semibold text-foreground" style={{ numberOfLines: 1 }}>{props.title}</Text>
          <Text class="text-[11px] text-muted-foreground" style={{ numberOfLines: 1 }}>{props.caption}</Text>
        </View>
        {props.duration ? (
          <Badge variant="outline" size="sm">
            {playing() || elapsed() > 0 ? `${formatSec(elapsed())} / ${props.duration}` : props.duration}
          </Badge>
        ) : null}
        {props.onAnnotate ? (
          <Button
            size="icon-xs"
            variant="ghost"
            accessibilityLabel="批注此音视频"
            onPress={() => props.onAnnotate?.(`${props.title}：${props.caption}`)}
          >
            <Icon name="message-square" size={13} color={token("muted-foreground")} />
          </Button>
        ) : null}
      </View>
      {playing() || elapsed() > 0 ? (
        <View class="h-1 w-full overflow-hidden rounded-full bg-border">
          <View class="h-full rounded-full bg-primary" style={{ width: `${Math.max(4, pct())}%` }} />
        </View>
      ) : null}
    </View>
  );
}

function IllustrationCard(props: {
  title: string;
  caption: string;
  colorsRaw: string;
  selected: boolean;
  onAnnotate?: (quote: string) => void;
}) {
  const colors = () => {
    const arr = props.colorsRaw.split(",").map((s) => s.trim()).filter(Boolean);
    return arr.length >= 3 ? arr : ["#E7E9F5", "#A8B4F0", "#5566C9"];
  };
  return (
    <View
      class={cn(
        "my-2 flex flex-col gap-2.5 overflow-hidden rounded-2xl border p-3.5 transition-colors",
        props.selected ? "border-primary bg-accent/35" : "border-border bg-muted/20",
      )}
    >
      <View class="flex h-36 flex-col justify-between rounded-xl p-4" style={{ backgroundColor: colors()[0] }}>
        <View class="flex flex-row items-center justify-between">
          <Badge variant="secondary" size="sm">MDX 图板</Badge>
          <View class="h-2.5 w-10 rounded-full" style={{ backgroundColor: colors()[2] }} />
        </View>
        <View class="flex flex-col gap-1.5">
          <View class="h-2.5 w-2/3 rounded-full bg-white/75" />
          <View class="h-2 w-1/2 rounded-full bg-white/55" />
        </View>
      </View>
      <View class="flex flex-row items-center gap-2 px-1">
        <View class="min-w-0 flex-1 flex-col gap-0.5">
          <Text class="text-xs font-semibold text-foreground">{props.title}</Text>
          <Text class="text-[11px] text-muted-foreground">{props.caption}</Text>
        </View>
        {props.onAnnotate ? (
          <Button
            size="icon-xs"
            variant="ghost"
            accessibilityLabel="批注此插画"
            onPress={() => props.onAnnotate?.(`${props.title}：${props.caption}`)}
          >
            <Icon name="message-square" size={13} color={token("muted-foreground")} />
          </Button>
        ) : null}
      </View>
    </View>
  );
}

function QuizInlineCard(props: {
  kind: QuizKind;
  question: string;
  optionsRaw: string;
  answer: string;
  explanation: string;
  selected: boolean;
  onSaveQuiz?: MdxCardHandlers["onSaveQuizCard"];
  onStartVoice?: (prompt?: string) => void;
}) {
  const picked = signal<string | null>(null);
  const revealed = signal(false);
  const options = () => props.optionsRaw.split("|").map((s) => s.trim()).filter(Boolean);

  return (
    <View
      class={cn(
        "my-2 flex flex-col gap-2.5 rounded-2xl border p-4 transition-colors",
        props.selected ? "border-primary bg-accent/40" : "border-border bg-popover",
      )}
    >
      <View class="flex flex-row items-center justify-between gap-2">
        <Badge variant="secondary" size="sm">
          {props.kind === "choice" ? "选择题" : props.kind === "cloze" ? "填空题" : props.kind === "voice" ? "口语抽查" : "自测卡"}
        </Badge>
        <View class="flex flex-row items-center gap-1">
          {props.onSaveQuiz ? (
            <Button
              size="xs"
              variant="ghost"
              onPress={() =>
                props.onSaveQuiz?.({
                  kind: props.kind,
                  front: props.question,
                  back: props.answer,
                  options: options(),
                  explanation: props.explanation,
                  sourceQuote: props.question,
                })
              }
            >
              加入 FSRS 复习
            </Button>
          ) : null}
        </View>
      </View>
      <Text class="text-sm font-medium leading-relaxed text-foreground">{props.question}</Text>
      {options().length > 0 ? (
        <View class="flex flex-col gap-1.5">
          {options().map((opt) => {
            const isPicked = picked() === opt;
            const isRight = revealed() && opt === props.answer;
            return (
              <View
                role="button"
                accessibilityLabel={`选择 ${opt}`}
                onPress={() => {
                  picked.set(opt);
                  revealed.set(true);
                }}
                class={cn(
                  "flex cursor-pointer flex-row items-center gap-2 rounded-xl border px-3 py-2 transition-colors",
                  isRight
                    ? "border-primary bg-primary/10"
                    : isPicked
                      ? "border-destructive/60 bg-destructive/10"
                      : "border-border bg-muted/24 hover:bg-accent",
                )}
              >
                <Text class="text-xs text-foreground">{opt}</Text>
              </View>
            );
          })}
        </View>
      ) : (
        <View class="flex flex-row items-center gap-2">
          <Button size="xs" variant="outline" onPress={() => revealed.set(!revealed())}>
            {revealed() ? "隐藏解析" : "查看答案"}
          </Button>
          {props.kind === "voice" && props.onStartVoice ? (
            <Button size="xs" onPress={() => props.onStartVoice?.(props.answer)}>
              <Icon name="mic" size={12} color={token("primary-foreground")} />
              口语作答
            </Button>
          ) : null}
        </View>
      )}
      {revealed() ? (
        <View class="flex flex-col gap-1 rounded-xl bg-muted/36 px-3 py-2">
          <Text class="text-xs font-medium text-foreground">参考答案：{props.answer}</Text>
          {props.explanation ? <Text class="text-[11px] leading-relaxed text-muted-foreground">{props.explanation}</Text> : null}
        </View>
      ) : null}
    </View>
  );
}

function SourceRefCard(props: {
  sourceId: string;
  title: string;
  excerpt: string;
  selected: boolean;
  onOpen?: (sourceId: string, title: string) => void;
}) {
  return (
    <View
      role="button"
      accessibilityLabel={`查看引用资料 ${props.title}`}
      onPress={() => props.onOpen?.(props.sourceId, props.title)}
      class={cn(
        "my-1.5 flex cursor-pointer flex-row items-center gap-2.5 rounded-xl border px-3.5 py-2.5 transition-colors",
        props.selected ? "border-primary bg-accent" : "border-border bg-muted/24 hover:bg-accent/60",
      )}
    >
      <Icon name="file-text" size={14} color={token("primary")} />
      <View class="min-w-0 flex-1 flex-col gap-0.5">
        <Text class="text-xs font-medium text-foreground" style={{ numberOfLines: 1 }}>@{props.title}</Text>
        {props.excerpt ? (
          <Text class="text-[11px] text-muted-foreground" style={{ numberOfLines: 1 }}>{props.excerpt}</Text>
        ) : null}
      </View>
      <Icon name="chevron-right" size={13} color={token("muted-foreground")} />
    </View>
  );
}

function CalloutCard(props: {
  tone: string;
  title: string;
  body: string;
  selected: boolean;
  onAnnotate?: (quote: string) => void;
}) {
  return (
    <View
      class={cn(
        "my-2 flex flex-row items-start gap-2.5 rounded-xl border px-3.5 py-3 transition-colors",
        props.selected ? "border-primary bg-primary/[0.06]" : "border-border bg-muted/30",
      )}
    >
      <Icon name="lightbulb" size={14} color={token("primary")} />
      <View class="min-w-0 flex-1 flex-col gap-0.5">
        {props.title ? <Text class="text-xs font-semibold text-foreground">{props.title}</Text> : null}
        <Text class="text-xs leading-relaxed text-foreground/90">{props.body}</Text>
      </View>
      {props.onAnnotate ? (
        <Button
          size="icon-xs"
          variant="ghost"
          accessibilityLabel="批注此要点"
          onPress={() => props.onAnnotate?.(props.body || props.title)}
        >
          <Icon name="message-square" size={13} color={token("muted-foreground")} />
        </Button>
      ) : null}
    </View>
  );
}

export function renderMdxNodeCard(
  name: string,
  attrs: Record<string, unknown>,
  selected: boolean,
  handlers: MdxCardHandlers,
) {
  const str = (key: string, fallback = "") => String(attrs?.[key] ?? fallback);
  if (name === "voicePractice") {
    return (
      <VoicePracticeCard
        prompt={str("prompt")}
        label={str("label", "口语跟读")}
        selected={selected}
        onStart={handlers.onStartVoicePractice}
        onAnnotate={handlers.onAnnotateBlock}
      />
    );
  }
  if (name === "audioCard" || name === "videoCard") {
    return (
      <MediaPlayerCard
        kind={name === "videoCard" ? "video" : "audio"}
        title={str("title", "媒体片段")}
        caption={str("caption")}
        duration={str("duration", "01:30")}
        selected={selected}
        onAnnotate={handlers.onAnnotateBlock}
      />
    );
  }
  if (name === "illustrationCard") {
    return (
      <IllustrationCard
        title={str("title", "章节插画")}
        caption={str("caption")}
        colorsRaw={str("colors", "#E7E9F5,#A8B4F0,#5566C9")}
        selected={selected}
        onAnnotate={handlers.onAnnotateBlock}
      />
    );
  }
  if (name === "quizCard") {
    const rawKind = str("kind", "qa");
    const kind: QuizKind = rawKind === "choice" || rawKind === "cloze" || rawKind === "voice" ? rawKind : "qa";
    return (
      <QuizInlineCard
        kind={kind}
        question={str("question")}
        optionsRaw={str("options")}
        answer={str("answer")}
        explanation={str("explanation")}
        selected={selected}
        onSaveQuiz={handlers.onSaveQuizCard}
        onStartVoice={handlers.onStartVoicePractice}
      />
    );
  }
  if (name === "sourceRef") {
    return (
      <SourceRefCard
        sourceId={str("sourceId")}
        title={str("title", "参考资料")}
        excerpt={str("excerpt")}
        selected={selected}
        onOpen={handlers.onOpenSourceRef}
      />
    );
  }
  return (
    <CalloutCard
      tone={str("tone", "tip")}
      title={str("title", "笔记要点")}
      body={str("body")}
      selected={selected}
      onAnnotate={handlers.onAnnotateBlock}
    />
  );
}
