// [INPUT]: 依赖 nsgo 的 effect/signal/Text/token/View，依赖 ../../components/ui 的 Badge/Button/Icon/Input/cn
// [OUTPUT]: 导出 renderMdxNodeCard，将受控 MDX 块级节点渲染为所见即所得原地可编辑的原生交互卡片
// [POS]: MDX 文档流内嵌交互卡片家族。每张卡片内的标题、说明、示范句与题干答案均为无边框原地编辑输入，编辑态与阅读态外观完全一致，改动即时写回 ProseMirror 节点属性并同步落盘 .mdx。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { effect, signal, Text, token, View } from "nsgo";
import { Badge } from "../../components/ui/badge";
import { Button } from "../../components/ui/button";
import { Icon } from "../../components/ui/icon";
import { Input } from "../../components/ui/input";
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
  onPatchAttrs?: (patch: Record<string, string>) => void;
  onDeleteBlock?: () => void;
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
  initialPrompt: string;
  initialLabel: string;
  handlers: MdxCardHandlers;
}) {
  const prompt = signal(props.initialPrompt);
  const label = signal(props.initialLabel || "口语跟读");

  return (
    <View class="my-2 flex flex-row items-center gap-3 rounded-2xl border border-primary/25 bg-primary/[0.03] px-4 py-3">
      <View class="flex size-8 shrink-0 items-center justify-center rounded-xl bg-primary/12">
        <Icon name="mic" size={14} color={token("primary")} />
      </View>
      <View class="min-w-0 flex-1 flex-col gap-0.5">
        <Input
          unstyled
          size="sm"
          accessibilityLabel="编辑口语卡片标题"
          class="w-full text-[11px] font-medium text-primary"
          value={label()}
          onChange={(t) => {
            label.set(t);
            props.handlers.onPatchAttrs?.({ label: t });
          }}
        />
        <Input
          unstyled
          size="sm"
          accessibilityLabel="编辑口语示范句"
          class="w-full text-xs leading-relaxed text-foreground"
          value={prompt()}
          onChange={(t) => {
            prompt.set(t);
            props.handlers.onPatchAttrs?.({ prompt: t });
          }}
        />
      </View>
      {props.handlers.onAnnotateBlock ? (
        <Button
          size="icon-xs"
          variant="ghost"
          accessibilityLabel="批注此口语卡片"
          onPress={() => props.handlers.onAnnotateBlock?.(prompt())}
        >
          <Icon name="message-square" size={13} color={token("muted-foreground")} />
        </Button>
      ) : null}
      {props.handlers.onStartVoicePractice ? (
        <Button size="sm" onPress={() => props.handlers.onStartVoicePractice?.(prompt())}>
          <Icon name="mic" size={13} color={token("primary-foreground")} />
          开口评分
        </Button>
      ) : null}
      {props.handlers.onDeleteBlock ? (
        <Button size="icon-xs" variant="ghost" accessibilityLabel="删除此卡片" onPress={() => props.handlers.onDeleteBlock?.()}>
          <Icon name="x" size={12} color={token("muted-foreground")} />
        </Button>
      ) : null}
    </View>
  );
}

function MediaPlayerCard(props: {
  kind: "audio" | "video";
  initialTitle: string;
  initialCaption: string;
  duration: string;
  handlers: MdxCardHandlers;
}) {
  const title = signal(props.initialTitle);
  const caption = signal(props.initialCaption);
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
    <View class="my-2 flex flex-col gap-2.5 rounded-2xl border border-border bg-muted/28 px-4 py-3">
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
          <Input
            unstyled
            size="sm"
            accessibilityLabel="编辑媒体标题"
            class="w-full text-xs font-semibold text-foreground"
            value={title()}
            onChange={(t) => {
              title.set(t);
              props.handlers.onPatchAttrs?.({ title: t });
            }}
          />
          <Input
            unstyled
            size="sm"
            accessibilityLabel="编辑媒体说明"
            class="w-full text-[11px] text-muted-foreground"
            value={caption()}
            onChange={(t) => {
              caption.set(t);
              props.handlers.onPatchAttrs?.({ caption: t });
            }}
          />
        </View>
        {props.duration ? (
          <Badge variant="outline" size="sm">
            {playing() || elapsed() > 0 ? `${formatSec(elapsed())} / ${props.duration}` : props.duration}
          </Badge>
        ) : null}
        {props.handlers.onAnnotateBlock ? (
          <Button
            size="icon-xs"
            variant="ghost"
            accessibilityLabel="批注此音视频"
            onPress={() => props.handlers.onAnnotateBlock?.(`${title()}：${caption()}`)}
          >
            <Icon name="message-square" size={13} color={token("muted-foreground")} />
          </Button>
        ) : null}
        {props.handlers.onDeleteBlock ? (
          <Button size="icon-xs" variant="ghost" accessibilityLabel="删除此媒体卡" onPress={() => props.handlers.onDeleteBlock?.()}>
            <Icon name="x" size={12} color={token("muted-foreground")} />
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
  initialTitle: string;
  initialCaption: string;
  colorsRaw: string;
  handlers: MdxCardHandlers;
}) {
  const title = signal(props.initialTitle);
  const caption = signal(props.initialCaption);
  const colors = () => {
    const arr = props.colorsRaw.split(",").map((s) => s.trim()).filter(Boolean);
    return arr.length >= 3 ? arr : ["#E7E9F5", "#A8B4F0", "#5566C9"];
  };

  return (
    <View class="my-2 flex flex-col gap-2.5 overflow-hidden rounded-2xl border border-border bg-muted/20 p-3.5">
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
          <Input
            unstyled
            size="sm"
            accessibilityLabel="编辑插画标题"
            class="w-full text-xs font-semibold text-foreground"
            value={title()}
            onChange={(t) => {
              title.set(t);
              props.handlers.onPatchAttrs?.({ title: t });
            }}
          />
          <Input
            unstyled
            size="sm"
            accessibilityLabel="编辑插画说明"
            class="w-full text-[11px] text-muted-foreground"
            value={caption()}
            onChange={(t) => {
              caption.set(t);
              props.handlers.onPatchAttrs?.({ caption: t });
            }}
          />
        </View>
        {props.handlers.onAnnotateBlock ? (
          <Button
            size="icon-xs"
            variant="ghost"
            accessibilityLabel="批注此插画"
            onPress={() => props.handlers.onAnnotateBlock?.(`${title()}：${caption()}`)}
          >
            <Icon name="message-square" size={13} color={token("muted-foreground")} />
          </Button>
        ) : null}
        {props.handlers.onDeleteBlock ? (
          <Button size="icon-xs" variant="ghost" accessibilityLabel="删除此插画" onPress={() => props.handlers.onDeleteBlock?.()}>
            <Icon name="x" size={12} color={token("muted-foreground")} />
          </Button>
        ) : null}
      </View>
    </View>
  );
}

function QuizInlineCard(props: {
  kind: QuizKind;
  initialQuestion: string;
  optionsRaw: string;
  initialAnswer: string;
  initialExplanation: string;
  handlers: MdxCardHandlers;
}) {
  const question = signal(props.initialQuestion);
  const answer = signal(props.initialAnswer);
  const explanation = signal(props.initialExplanation);
  const picked = signal<string | null>(null);
  const revealed = signal(false);
  const options = () => props.optionsRaw.split("|").map((s) => s.trim()).filter(Boolean);

  return (
    <View class="my-2 flex flex-col gap-2.5 rounded-2xl border border-border bg-popover p-4">
      <View class="flex flex-row items-center justify-between gap-2">
        <Badge variant="secondary" size="sm">
          {props.kind === "choice" ? "选择题" : props.kind === "cloze" ? "填空题" : props.kind === "voice" ? "口语抽查" : "自测卡"}
        </Badge>
        <View class="flex flex-row items-center gap-1">
          {props.handlers.onSaveQuizCard ? (
            <Button
              size="xs"
              variant="ghost"
              onPress={() =>
                props.handlers.onSaveQuizCard?.({
                  kind: props.kind,
                  front: question(),
                  back: answer(),
                  options: options(),
                  explanation: explanation(),
                  sourceQuote: question(),
                })
              }
            >
              加入复习
            </Button>
          ) : null}
          {props.handlers.onDeleteBlock ? (
            <Button size="icon-xs" variant="ghost" accessibilityLabel="删除测验卡" onPress={() => props.handlers.onDeleteBlock?.()}>
              <Icon name="x" size={12} color={token("muted-foreground")} />
            </Button>
          ) : null}
        </View>
      </View>
      <Input
        unstyled
        size="sm"
        accessibilityLabel="编辑题干"
        class="w-full text-sm font-medium leading-relaxed text-foreground"
        value={question()}
        onChange={(t) => {
          question.set(t);
          props.handlers.onPatchAttrs?.({ question: t });
        }}
      />
      {options().length > 0 ? (
        <View class="flex flex-col gap-1.5">
          {options().map((opt) => {
            const isPicked = picked() === opt;
            const isRight = revealed() && opt === answer();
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
            {revealed() ? "隐藏答案" : "查看答案"}
          </Button>
          {props.kind === "voice" && props.handlers.onStartVoicePractice ? (
            <Button size="xs" onPress={() => props.handlers.onStartVoicePractice?.(answer())}>
              <Icon name="mic" size={12} color={token("primary-foreground")} />
              口语作答
            </Button>
          ) : null}
        </View>
      )}
      {revealed() ? (
        <View class="flex flex-col gap-1 rounded-xl bg-muted/36 px-3 py-2">
          <Input
            unstyled
            size="sm"
            accessibilityLabel="编辑参考答案"
            class="w-full text-xs font-medium text-foreground"
            value={answer()}
            onChange={(t) => {
              answer.set(t);
              props.handlers.onPatchAttrs?.({ answer: t });
            }}
          />
          <Input
            unstyled
            size="sm"
            accessibilityLabel="编辑解析"
            placeholder="补充解析…"
            class="w-full text-[11px] leading-relaxed text-muted-foreground"
            value={explanation()}
            onChange={(t) => {
              explanation.set(t);
              props.handlers.onPatchAttrs?.({ explanation: t });
            }}
          />
        </View>
      ) : null}
    </View>
  );
}

function SourceRefCard(props: {
  sourceId: string;
  title: string;
  excerpt: string;
  handlers: MdxCardHandlers;
}) {
  return (
    <View class="my-1.5 flex flex-row items-center gap-2.5 rounded-xl border border-border bg-muted/24 px-3.5 py-2.5">
      <View
        role="button"
        accessibilityLabel={`查看引用资料 ${props.title}`}
        onPress={() => props.handlers.onOpenSourceRef?.(props.sourceId, props.title)}
        class="flex min-w-0 flex-1 cursor-pointer flex-row items-center gap-2.5"
      >
        <Icon name="file-text" size={14} color={token("primary")} />
        <View class="min-w-0 flex-1 flex-col gap-0.5">
          <Text class="text-xs font-medium text-foreground" style={{ numberOfLines: 1 }}>@{props.title}</Text>
          {props.excerpt ? (
            <Text class="text-[11px] text-muted-foreground" style={{ numberOfLines: 1 }}>{props.excerpt}</Text>
          ) : null}
        </View>
      </View>
      {props.handlers.onDeleteBlock ? (
        <Button size="icon-xs" variant="ghost" accessibilityLabel="删除引用卡" onPress={() => props.handlers.onDeleteBlock?.()}>
          <Icon name="x" size={12} color={token("muted-foreground")} />
        </Button>
      ) : null}
    </View>
  );
}

function CalloutCard(props: {
  initialTitle: string;
  initialBody: string;
  handlers: MdxCardHandlers;
}) {
  const title = signal(props.initialTitle);
  const body = signal(props.initialBody);

  return (
    <View class="my-2 flex flex-row items-start gap-2.5 rounded-xl border border-border bg-muted/30 px-3.5 py-3">
      <Icon name="lightbulb" size={14} color={token("primary")} />
      <View class="min-w-0 flex-1 flex-col gap-0.5">
        <Input
          unstyled
          size="sm"
          accessibilityLabel="编辑要点标题"
          class="w-full text-xs font-semibold text-foreground"
          value={title()}
          onChange={(t) => {
            title.set(t);
            props.handlers.onPatchAttrs?.({ title: t });
          }}
        />
        <Input
          unstyled
          size="sm"
          accessibilityLabel="编辑要点正文"
          class="w-full text-xs leading-relaxed text-foreground/90"
          value={body()}
          onChange={(t) => {
            body.set(t);
            props.handlers.onPatchAttrs?.({ body: t });
          }}
        />
      </View>
      {props.handlers.onAnnotateBlock ? (
        <Button
          size="icon-xs"
          variant="ghost"
          accessibilityLabel="批注此要点"
          onPress={() => props.handlers.onAnnotateBlock?.(body() || title())}
        >
          <Icon name="message-square" size={13} color={token("muted-foreground")} />
        </Button>
      ) : null}
      {props.handlers.onDeleteBlock ? (
        <Button size="icon-xs" variant="ghost" accessibilityLabel="删除要点框" onPress={() => props.handlers.onDeleteBlock?.()}>
          <Icon name="x" size={12} color={token("muted-foreground")} />
        </Button>
      ) : null}
    </View>
  );
}

export function renderMdxNodeCard(
  name: string,
  attrs: Record<string, unknown>,
  handlers: MdxCardHandlers,
) {
  const str = (key: string, fallback = "") => String(attrs?.[key] ?? fallback);
  if (name === "voicePractice") {
    return (
      <VoicePracticeCard
        initialPrompt={str("prompt")}
        initialLabel={str("label", "口语跟读")}
        handlers={handlers}
      />
    );
  }
  if (name === "audioCard" || name === "videoCard") {
    return (
      <MediaPlayerCard
        kind={name === "videoCard" ? "video" : "audio"}
        initialTitle={str("title", "媒体片段")}
        initialCaption={str("caption")}
        duration={str("duration", "01:30")}
        handlers={handlers}
      />
    );
  }
  if (name === "illustrationCard") {
    return (
      <IllustrationCard
        initialTitle={str("title", "章节插画")}
        initialCaption={str("caption")}
        colorsRaw={str("colors", "#E7E9F5,#A8B4F0,#5566C9")}
        handlers={handlers}
      />
    );
  }
  if (name === "quizCard") {
    const rawKind = str("kind", "qa");
    const kind: QuizKind = rawKind === "choice" || rawKind === "cloze" || rawKind === "voice" ? rawKind : "qa";
    return (
      <QuizInlineCard
        kind={kind}
        initialQuestion={str("question")}
        optionsRaw={str("options")}
        initialAnswer={str("answer")}
        initialExplanation={str("explanation")}
        handlers={handlers}
      />
    );
  }
  if (name === "sourceRef") {
    return (
      <SourceRefCard
        sourceId={str("sourceId")}
        title={str("title", "参考资料")}
        excerpt={str("excerpt")}
        handlers={handlers}
      />
    );
  }
  return (
    <CalloutCard
      initialTitle={str("title", "笔记要点")}
      initialBody={str("body")}
      handlers={handlers}
    />
  );
}
