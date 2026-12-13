// [INPUT]: 依赖 nsgo 的 Scroll/signal/Text/token/View，依赖 ../../components/ui 的 Badge/Button/Icon 与 ./types
// [OUTPUT]: 导出 ArtifactStage 书籍正面阅读与生成物预览舞台
// [POS]: 书籍正面主舞台。默认沉浸呈现左侧目录选中的富媒体文稿（正文 + 内嵌插画/视频/音频块 + 口语场景示范条）；当用户从右侧边栏点开生成的 PPT/播客/视频/简报时，临时在正面展开完整预览并支持一键返回正文。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { Scroll, signal, Text, token, View } from "nsgo";
import { Badge } from "../../components/ui/badge";
import { Button } from "../../components/ui/button";
import { Icon } from "../../components/ui/icon";
import { cn } from "../../components/ui/utils";
import type { BookChapter, ChapterMedia, StudioArtifact } from "./types";

const KIND_LABEL: Record<StudioArtifact["kind"], string> = {
  paper: "简报",
  broadcast: "播客",
  video: "视频",
  slides: "PPT",
  image: "插画",
  board: "画板",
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
    <View class="flex flex-col gap-2">
      {props.content.split("\n").filter((line) => line.trim() !== "").map((line) => {
        if (line.startsWith("## ")) {
          return <Text class="pt-3 text-base font-semibold text-foreground">{line.slice(3)}</Text>;
        }
        if (line.startsWith("- ")) {
          return <Text class="pl-3 text-sm leading-relaxed text-foreground/90">• {line.slice(2)}</Text>;
        }
        return <Text class="text-sm leading-relaxed text-foreground/88">{line}</Text>;
      })}
    </View>
  );
}

function ChapterMediaBlock(props: { item: ChapterMedia }) {
  const playing = signal(false);
  const colors = () => props.item.colors ?? ["#E7E9F5", "#A8B4F0", "#5566C9"];

  if (props.item.kind === "illustration") {
    return (
      <View class="flex flex-col gap-2.5 overflow-hidden rounded-2xl border border-border bg-muted/20 p-3.5">
        <View
          class="flex h-44 flex-col justify-between rounded-xl p-4"
          style={{ backgroundColor: colors()[0] }}
        >
          <View class="flex flex-row items-center justify-between">
            <Badge variant="secondary" size="sm">章节插图</Badge>
            <View class="h-2.5 w-10 rounded-full" style={{ backgroundColor: colors()[2] }} />
          </View>
          <View class="flex flex-col gap-1.5">
            <View class="h-2.5 w-2/3 rounded-full bg-white/75" />
            <View class="h-2 w-1/2 rounded-full bg-white/55" />
          </View>
        </View>
        <View class="flex flex-col gap-0.5 px-1">
          <Text class="text-xs font-semibold text-foreground">{props.item.title}</Text>
          <Text class="text-[11px] text-muted-foreground">{props.item.caption}</Text>
        </View>
      </View>
    );
  }

  return (
    <View class="flex flex-row items-center gap-3 rounded-2xl border border-border bg-muted/28 px-4 py-3">
      <Button size="sm" variant={playing() ? "default" : "outline"} onPress={() => playing.set(!playing())}>
        <Icon
          name={playing() ? "square" : (props.item.kind === "video" ? "video" : "headphones")}
          size={13}
          color={token(playing() ? "primary-foreground" : "foreground")}
        />
        {playing() ? "暂停" : (props.item.kind === "video" ? "播放视频" : "播放音频")}
      </Button>
      <View class="min-w-0 flex-1 flex-col gap-0.5">
        <Text class="text-xs font-semibold text-foreground" style={{ numberOfLines: 1 }}>{props.item.title}</Text>
        <Text class="text-[11px] text-muted-foreground" style={{ numberOfLines: 1 }}>{props.item.caption}</Text>
      </View>
      {props.item.duration ? (
        <Badge variant="outline" size="sm">{props.item.duration}</Badge>
      ) : null}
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
              吸顶播放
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
        class="flex min-h-[280px] flex-col justify-between gap-4 rounded-2xl border border-border p-7"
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

export function ArtifactStage(props: {
  chapter: BookChapter | null;
  previewArtifact: StudioArtifact | null;
  busy: boolean;
  onClosePreview: () => void;
  onPinPodcast?: (artifact: StudioArtifact) => void;
  onStartVoicePractice?: () => void;
}) {
  if (props.previewArtifact) {
    const artifact = () => props.previewArtifact!;
    return (
      <Scroll class="min-h-0 flex-1" contentClass="mx-auto w-full max-w-3xl px-8 py-6 pb-36">
        <View class="flex flex-col gap-5 rounded-2xl border border-border bg-popover p-6 shadow-xs">
          <View class="flex flex-row items-center gap-2 border-b border-border pb-3.5">
            <Button size="xs" variant="ghost" onPress={props.onClosePreview}>
              <Icon name="arrow-left" size={13} color={token("foreground")} />
              返回正文
            </Button>
            <Badge variant="secondary" size="sm">{KIND_LABEL[artifact().kind]}</Badge>
            <Text class="min-w-0 flex-1 text-base font-semibold text-foreground" style={{ numberOfLines: 1 }}>
              {artifact().title}
            </Text>
            <Text class="text-[11px] text-muted-foreground">{artifact().updatedAt}</Text>
          </View>

          {props.busy ? <Text class="text-xs text-primary">ACP Agent 正在深化生成物…</Text> : null}

          {artifact().kind === "broadcast" ? (
            <PodcastPlayerView artifact={artifact()} onPinPodcast={props.onPinPodcast} />
          ) : null}

          {artifact().kind === "slides" ? (
            <SlidesDeckView content={artifact().content} colors={artifact().colors} />
          ) : null}

          {artifact().kind === "paper" || artifact().kind === "video" ? (
            <MarkdownView content={artifact().content} />
          ) : null}

          {artifact().kind === "image" || artifact().kind === "board" ? (
            <PreviewView artifact={artifact()} />
          ) : null}
        </View>
      </Scroll>
    );
  }

  if (!props.chapter) {
    return (
      <View class="flex min-h-0 flex-1 flex-col items-center justify-center gap-3 p-8 pb-36">
        <Icon name="book-open" size={28} color={token("muted-foreground")} />
        <Text class="text-sm font-medium text-foreground">从左侧目录选择一章开始阅读，或在下方悬浮框直接提问</Text>
      </View>
    );
  }

  const ch = () => props.chapter!;
  return (
    <Scroll class="min-h-0 flex-1" contentClass="mx-auto w-full max-w-3xl px-8 py-6 pb-36">
      <View class="flex flex-col gap-5">
        <View class="flex flex-col gap-1.5 border-b border-border pb-4">
          <Text class="text-2xl font-semibold leading-snug text-foreground">{ch().title}</Text>
          <View class="flex flex-row items-center gap-2">
            <Text class="text-xs text-muted-foreground">{ch().summary}</Text>
            <Text class="ml-auto text-[11px] text-muted-foreground">更新于 {ch().updatedAt}</Text>
          </View>
        </View>

        {ch().practicePrompt ? (
          <View class="flex flex-row items-center gap-3 rounded-2xl border border-primary/25 bg-primary/[0.04] px-4 py-3">
            <View class="min-w-0 flex-1 flex-col gap-0.5">
              <Text class="text-[11px] font-medium text-primary">本节口语示范句（点下方悬浮输入框的语音键即可开口评分）</Text>
              <Text class="text-xs leading-relaxed text-foreground">{ch().practicePrompt}</Text>
            </View>
            {props.onStartVoicePractice ? (
              <Button size="sm" onPress={props.onStartVoicePractice}>
                <Icon name="mic" size={13} color={token("primary-foreground")} />
                开始练习
              </Button>
            ) : null}
          </View>
        ) : null}

        {ch().media && ch().media!.length > 0 ? (
          <View class="flex flex-col gap-3">
            {ch().media!.map((m) => <ChapterMediaBlock item={m} />)}
          </View>
        ) : null}

        <MarkdownView content={ch().content} />
      </View>
    </Scroll>
  );
}
