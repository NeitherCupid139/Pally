// [INPUT]: 依赖 nsgo 的 Scroll/signal/Text/token/View，依赖 ../../components/ui 的 Badge/Button/Icon 与 ./LearningViews、./types
// [OUTPUT]: 导出 ArtifactStage 精华沉浸舞台
// [POS]: 中栏 Content 精华消费态。按 kind 提供专属舞台：音频播客含播放/倍速与迷你条吸顶，PPT 提供 16:9 幻灯片与缩略页条翻页，做题与闪卡接入批改与间隔复习闭环并支持回溯文献。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { Scroll, signal, Text, token, View } from "nsgo";
import { Badge } from "../../components/ui/badge";
import { Button } from "../../components/ui/button";
import { Icon } from "../../components/ui/icon";
import { cn } from "../../components/ui/utils";
import { ReadingQuizView, SpeechPracticeView, VocabularyView } from "./LearningViews";
import type { StudioArtifact } from "./types";

const KIND_LABEL: Record<StudioArtifact["kind"], string> = {
  paper: "简报", speaking: "口语", vocabulary: "闪卡", reading: "做题", broadcast: "播客",
  video: "脚本", slides: "PPT", image: "插画", board: "画板",
};

interface ParsedSlide {
  title: string;
  points: string[];
}

function parseSlides(content: string): ParsedSlide[] {
  const slides: ParsedSlide[] = [];
  let cur: ParsedSlide | null = null;
  for (const raw of content.split("\n")) {
    const line = raw.trim();
    if (!line) continue;
    if (line.startsWith("## ")) {
      cur = { title: line.slice(3), points: [] };
      slides.push(cur);
    } else {
      if (!cur) {
        cur = { title: "概览", points: [] };
        slides.push(cur);
      }
      cur.points.push(line.startsWith("- ") ? line.slice(2) : line);
    }
  }
  return slides.length > 0 ? slides : [{ title: "演示文稿", points: ["等待生成页面内容"] }];
}

function MarkdownView(props: { content: string }) {
  return (
    <View class="flex flex-col gap-1.5">
      {props.content.split("\n").filter((line) => line.trim() !== "").map((line) => {
        if (line.startsWith("## ")) {
          return <Text class="pt-2 text-sm font-semibold text-foreground">{line.slice(3)}</Text>;
        }
        if (line.startsWith("- ")) {
          return <Text class="pl-3 text-xs leading-relaxed text-foreground">• {line.slice(2)}</Text>;
        }
        return <Text class="text-xs leading-relaxed text-foreground/88">{line}</Text>;
      })}
    </View>
  );
}

function SpeakingView(props: { content: string }) {
  return (
    <View class="flex flex-col gap-2">
      {props.content.split("\n").filter((line) => line.trim() !== "").map((line) => (
        <View class={cn("rounded-lg px-3 py-2", line.startsWith("## ") ? "bg-accent" : "bg-muted/48")}>
          <Text class="text-xs leading-relaxed text-foreground">{line.startsWith("## ") ? line.slice(3) : line}</Text>
        </View>
      ))}
    </View>
  );
}

function PodcastPlayerView(props: {
  artifact: StudioArtifact;
  onPinPodcast?: (artifact: StudioArtifact) => void;
}) {
  const playing = signal(false);
  const speedIdx = signal(0);
  const speeds = ["1.0x", "1.25x", "1.5x"];
  const cycleSpeed = () => speedIdx.set((speedIdx() + 1) % speeds.length);
  const togglePlay = () => {
    const next = !playing();
    playing.set(next);
    if (next) props.onPinPodcast?.(props.artifact);
  };
  return (
    <View class="flex flex-col gap-4">
      <View class="flex flex-col gap-3 rounded-2xl border border-border bg-muted/32 p-4">
        <View class="flex flex-row items-center gap-3">
          <Button size="sm" onPress={togglePlay}>
            <Icon name={playing() ? "headphones" : "play"} size={14} color={token("primary-foreground")} />
            {playing() ? "暂停播客" : "播放播客"}
          </Button>
          <View class="flex min-w-0 flex-1 flex-col gap-1.5">
            <View class="h-1.5 w-full overflow-hidden rounded-full bg-border">
              <View class={cn("h-full rounded-full bg-primary transition-all", playing() ? "w-2/5" : "w-1/6")} />
            </View>
            <View class="flex flex-row items-center justify-between">
              <Text class="text-[10px] tabular-nums text-muted-foreground">{playing() ? "01:18" : "00:24"}</Text>
              <Text class="text-[10px] tabular-nums text-muted-foreground">03:20</Text>
            </View>
          </View>
          <Button size="xs" variant="outline" onPress={cycleSpeed}>{speeds[speedIdx()]}</Button>
          {props.onPinPodcast ? (
            <Button size="xs" variant="ghost" onPress={() => props.onPinPodcast?.(props.artifact)}>
              边听边读
            </Button>
          ) : null}
        </View>
      </View>
      <MarkdownView content={props.artifact.content} />
    </View>
  );
}

function SlidesDeckView(props: { content: string; colors: string[] }) {
  const slides = () => parseSlides(props.content);
  const idx = signal(0);
  const safeIdx = () => Math.min(idx(), Math.max(0, slides().length - 1));
  const current = () => slides()[safeIdx()];
  const step = (delta: number) => {
    const total = slides().length;
    idx.set((safeIdx() + delta + total) % total);
  };

  return (
    <View class="flex flex-col gap-4">
      <View
        class="flex min-h-[260px] flex-col justify-between gap-4 rounded-2xl border border-border p-7"
        style={{ backgroundColor: props.colors[0] ?? "#E8EDF5" }}
      >
        <View class="flex flex-row items-center justify-between">
          <Badge variant="secondary" size="sm">第 {safeIdx() + 1} / {slides().length} 页</Badge>
          <View class="h-2 w-12 rounded-full" style={{ backgroundColor: props.colors[2] ?? "#3C639E" }} />
        </View>
        <View class="flex flex-col gap-3">
          <Text class="text-xl font-semibold text-neutral-900">{current().title}</Text>
          <View class="flex flex-col gap-1.5">
            {current().points.map((pt) => (
              <Text class="text-sm leading-relaxed text-neutral-800">• {pt}</Text>
            ))}
          </View>
        </View>
        <View class="flex flex-row items-center justify-end gap-1.5">
          <Button size="xs" variant="outline" onPress={() => step(-1)}>上一页</Button>
          <Button size="xs" variant="outline" onPress={() => step(1)}>下一页</Button>
        </View>
      </View>

      <View class="flex flex-row flex-wrap gap-2">
        {slides().map((s, i) => (
          <View
            role="button"
            accessibilityLabel={`切到第 ${i + 1} 页`}
            onPress={() => idx.set(i)}
            class={cn(
              "flex w-[156px] cursor-pointer flex-col gap-1 rounded-xl border p-2.5 transition-colors",
              i === safeIdx() ? "border-primary bg-accent" : "border-border bg-popover hover:bg-muted/48",
            )}
          >
            <Text class="text-[10px] font-semibold tabular-nums text-muted-foreground">0{i + 1}</Text>
            <Text class="text-xs font-medium text-foreground" style={{ numberOfLines: 1 }}>{s.title}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

function PreviewView(props: { artifact: StudioArtifact }) {
  const colors = () => (props.artifact.colors.length >= 3 ? props.artifact.colors : ["#E7E9F5", "#A8B4F0", "#5566C9"]);
  return (
    <View class="flex flex-col gap-3">
      <View class="flex h-48 flex-col justify-end gap-2 rounded-xl p-4" style={{ backgroundColor: colors()[0] }}>
        <View class="h-3 w-2/3 rounded-full bg-background/70" />
        <View class="h-2 w-1/2 rounded-full bg-background/50" />
        <View class="h-8 w-24 rounded-md" style={{ backgroundColor: colors()[2] }} />
      </View>
      <View class="flex flex-row gap-2">
        <View class="h-12 flex-1 rounded-lg" style={{ backgroundColor: colors()[1] }} />
        <View class="h-12 flex-1 rounded-lg" style={{ backgroundColor: colors()[2] }} />
        <View class="h-12 flex-1 rounded-lg border border-border" style={{ backgroundColor: colors()[1] }} />
      </View>
      <MarkdownView content={props.artifact.content} />
    </View>
  );
}

function firstAfterHeading(content: string, heading: string): string {
  const lines = content.split("\n");
  const index = lines.findIndex((line) => line.trim() === heading || line.startsWith(heading));
  if (index < 0) return "";
  return lines.slice(index + 1).find((line) => line.trim() !== "" && !line.startsWith("## "))?.trim() ?? "";
}

export function ArtifactStage(props: {
  artifact: StudioArtifact;
  busy: boolean;
  onReview: (word: string) => void;
  onPinPodcast?: (artifact: StudioArtifact) => void;
  onTraceSource?: () => void;
  onMistakeToTodo?: (title: string) => void;
}) {
  const artifact = () => props.artifact;
  return (
    <Scroll class="min-h-0 flex-1" contentClass="mx-auto w-full max-w-3xl p-6">
      <View class="flex flex-col gap-4 rounded-2xl border border-border bg-popover p-5 shadow-xs">
        <View class="flex flex-row items-center gap-2 border-b border-border pb-3">
          <Badge variant="secondary" size="sm">{KIND_LABEL[artifact().kind]}</Badge>
          <Text class="min-w-0 flex-1 text-base font-semibold text-foreground" style={{ numberOfLines: 1 }}>
            {artifact().title}
          </Text>
          <Text class="text-[11px] text-muted-foreground">{artifact().sourceCount} 文献 · {artifact().updatedAt}</Text>
        </View>
        {props.busy ? <Text class="text-xs text-primary">ACP Agent 正在深化…</Text> : null}

        {artifact().kind === "broadcast" ? (
          <View class="flex flex-col gap-4">
            <PodcastPlayerView artifact={artifact()} onPinPodcast={props.onPinPodcast} />
            <SpeechPracticeView target={firstAfterHeading(artifact().content, "## 逐句稿")} label="播客跟读" />
          </View>
        ) : null}

        {artifact().kind === "slides" ? (
          <SlidesDeckView content={artifact().content} colors={artifact().colors} />
        ) : null}

        {artifact().kind === "speaking" ? (
          <View class="flex flex-col gap-3">
            <SpeakingView content={artifact().content} />
            <SpeechPracticeView target={firstAfterHeading(artifact().content, "## 当前版本")} label="跟读目标" />
          </View>
        ) : null}

        {artifact().kind === "vocabulary" ? (
          <View class="flex flex-col gap-3">
            <VocabularyView content={artifact().content} review={artifact().review} onReview={props.onReview} />
            <MarkdownView content={artifact().content} />
          </View>
        ) : null}

        {artifact().kind === "reading" ? (
          <View class="flex flex-col gap-4">
            <ReadingQuizView content={artifact().content} />
            <View class="flex flex-row items-center gap-2 border-t border-border/60 pt-3">
              {props.onTraceSource ? (
                <Button size="xs" variant="outline" onPress={props.onTraceSource}>
                  <Icon name="book-open" size={12} color={token("foreground")} />
                  回溯参考文献原文
                </Button>
              ) : null}
              {props.onMistakeToTodo ? (
                <Button size="xs" variant="ghost" onPress={() => props.onMistakeToTodo?.(`复盘错题：${artifact().title}`)}>
                  <Icon name="list-checks" size={12} color={token("muted-foreground")} />
                  错题转待办
                </Button>
              ) : null}
            </View>
          </View>
        ) : null}

        {artifact().kind === "paper" || artifact().kind === "video" ? <MarkdownView content={artifact().content} /> : null}
        {artifact().kind === "image" || artifact().kind === "board" ? <PreviewView artifact={artifact()} /> : null}
      </View>
    </Scroll>
  );
}
