// [INPUT]: 依赖 nsgo 的 Clipboard/effect/Scroll/signal/Text/token/View，依赖 ../../components/ui 的 Badge/Button/Icon/Input/toast 与 ./data、./types
// [OUTPUT]: 导出 ArtifactStage 书籍正面阅读与生成物预览舞台
// [POS]: 书籍正面主舞台。预览即编辑：点标题、简介、示范句或正文任一段落直接行内改，改动即时写回 Markdown 源，无模式切换无弹窗；点开右侧生成物时展开完整预览并支持真实进度播放、复制、转为章节或删除。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { Clipboard, effect, Scroll, signal, Text, token, View } from "nsgo";
import { Badge } from "../../components/ui/badge";
import { Button } from "../../components/ui/button";
import { Icon } from "../../components/ui/icon";
import { Input } from "../../components/ui/input";
import { toastManager } from "../../components/ui/toast";
import { cn } from "../../components/ui/utils";
import { nowTime } from "./data";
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

type MarkdownKind = "plain" | "h3" | "h2" | "quote" | "bullet" | "number";

interface MarkdownLine {
  kind: MarkdownKind;
  prefix: string;
  text: string;
}

function parseMarkdownLine(raw: string): MarkdownLine {
  if (raw.startsWith("### ")) return { kind: "h3", prefix: "### ", text: raw.slice(4) };
  if (raw.startsWith("## ")) return { kind: "h2", prefix: "## ", text: raw.slice(3) };
  if (raw.startsWith("> ")) return { kind: "quote", prefix: "> ", text: raw.slice(2) };
  if (raw.startsWith("- ")) return { kind: "bullet", prefix: "- ", text: raw.slice(2) };
  const numbered = /^(\d+\.\s)/.exec(raw);
  if (numbered) return { kind: "number", prefix: numbered[1], text: raw.slice(numbered[1].length) };
  return { kind: "plain", prefix: "", text: raw };
}

function MarkdownView(props: {
  content: string;
  chapterId?: string;
  onContentChange?: (next: string) => void;
}) {
  const activeLine = signal<string | null>(null);
  const lines = () => props.content.split("\n");
  const lineKey = (idx: number) => `${props.chapterId ?? ""}:${idx}`;

  const changeLine = (idx: number, text: string) => {
    const all = lines();
    const prefix = parseMarkdownLine(all[idx] ?? "").prefix;
    const next = [...all];
    next[idx] = prefix + text;
    props.onContentChange?.(next.join("\n"));
  };

  const field = (idx: number, parsed: MarkdownLine, textClass: string) => {
    if (props.onContentChange && activeLine() === lineKey(idx)) {
      return (
        <Input
          autoFocus
          unstyled
          size="sm"
          accessibilityLabel="编辑 Markdown 段落"
          value={parsed.text}
          onChange={(t) => changeLine(idx, t)}
          onSubmit={() => activeLine.set(null)}
          onBlur={() => activeLine.set(null)}
          class={textClass}
        />
      );
    }
    return (
      <Text
        role={props.onContentChange ? "button" : undefined}
        accessibilityLabel={props.onContentChange ? "编辑 Markdown 段落" : undefined}
        onPress={props.onContentChange ? () => activeLine.set(lineKey(idx)) : undefined}
        class={cn(textClass, props.onContentChange && "cursor-pointer")}
      >
        {parsed.text}
      </Text>
    );
  };

  return (
    <View class="flex flex-col gap-2">
      {lines().map((raw, idx) => {
        if (!raw.trim()) return null;
        const parsed = parseMarkdownLine(raw);
        if (parsed.kind === "h3") return field(idx, parsed, "w-full pt-2 text-sm font-semibold text-foreground");
        if (parsed.kind === "h2") return field(idx, parsed, "w-full pt-3 text-base font-semibold text-foreground");
        if (parsed.kind === "quote") {
          return (
            <View class="border-l-2 border-primary/50 bg-muted/28 py-1.5 pl-3 pr-2">
              {field(idx, parsed, "w-full text-sm leading-relaxed text-foreground/85")}
            </View>
          );
        }
        if (parsed.kind === "bullet") {
          return (
            <View class="flex flex-row items-start gap-2 pl-3">
              <Text class="text-sm leading-relaxed text-foreground/90">•</Text>
              {field(idx, parsed, "min-w-0 flex-1 text-sm leading-relaxed text-foreground/90")}
            </View>
          );
        }
        if (parsed.kind === "number") {
          return (
            <View class="flex flex-row items-start gap-2 pl-2">
              <Text class="text-sm leading-relaxed text-foreground/90">{parsed.prefix}</Text>
              {field(idx, parsed, "min-w-0 flex-1 text-sm leading-relaxed text-foreground/90")}
            </View>
          );
        }
        return field(idx, parsed, "w-full text-sm leading-relaxed text-foreground/88");
      })}
    </View>
  );
}

function ChapterMediaBlock(props: { item: ChapterMedia }) {
  const playing = signal(false);
  const elapsed = signal(0);
  const totalSec = () => parseDurationSec(props.item.duration);
  const colors = () => props.item.colors ?? ["#E7E9F5", "#A8B4F0", "#5566C9"];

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

  const pct = () => Math.min(100, Math.round((elapsed() / totalSec()) * 100));

  return (
    <View class="flex flex-col gap-2.5 rounded-2xl border border-border bg-muted/28 px-4 py-3">
      <View class="flex flex-row items-center gap-3">
        <Button size="sm" variant={playing() ? "default" : "outline"} onPress={() => playing.set(!playing())}>
          <Icon
            name={playing() ? "pause" : (props.item.kind === "video" ? "video" : "headphones")}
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
          <Badge variant="outline" size="sm">
            {playing() || elapsed() > 0 ? `${formatSec(elapsed())} / ${props.item.duration}` : props.item.duration}
          </Badge>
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

function PodcastPlayerView(props: {
  artifact: StudioArtifact;
  onPinPodcast?: (artifact: StudioArtifact) => void;
}) {
  const totalSec = 200;
  const playing = signal(false);
  const elapsed = signal(24);
  const speedIdx = signal(0);
  const speeds = [1, 1.25, 1.5];
  const speedLabels = ["1.0x", "1.25x", "1.5x"];
  const cycleSpeed = () => speedIdx.set((speedIdx() + 1) % speeds.length);
  const togglePlay = () => {
    const next = !playing();
    playing.set(next);
    if (next) props.onPinPodcast?.(props.artifact);
  };

  effect(() => {
    if (!playing()) return;
    const stepMs = Math.round(1000 / speeds[speedIdx()]);
    const timer = setInterval(() => {
      const next = elapsed() + 1;
      if (next >= totalSec) {
        elapsed.set(0);
        playing.set(false);
      } else {
        elapsed.set(next);
      }
    }, stepMs);
    return () => clearInterval(timer);
  });

  const pct = () => Math.min(100, Math.round((elapsed() / totalSec) * 100));

  return (
    <View class="flex flex-col gap-4">
      <View class="flex flex-col gap-3 rounded-2xl border border-border bg-muted/32 p-4">
        <View class="flex flex-row items-center gap-3">
          <Button size="sm" onPress={togglePlay}>
            <Icon name={playing() ? "pause" : "play"} size={14} color={token("primary-foreground")} />
            {playing() ? "暂停播客" : "播放播客"}
          </Button>
          <View class="flex min-w-0 flex-1 flex-col gap-1.5">
            <View class="h-1.5 w-full overflow-hidden rounded-full bg-border">
              <View class="h-full rounded-full bg-primary" style={{ width: `${Math.max(3, pct())}%` }} />
            </View>
            <View class="flex flex-row items-center justify-between">
              <Text class="text-[10px] tabular-nums text-muted-foreground">{formatSec(elapsed())}</Text>
              <Text class="text-[10px] tabular-nums text-muted-foreground">{formatSec(totalSec)}</Text>
            </View>
          </View>
          <Button size="xs" variant="outline" onPress={cycleSpeed}>{speedLabels[speedIdx()]}</Button>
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
            <Text class="text-[10px] font-semibold tabular-nums text-muted-foreground">
              {String(i + 1).padStart(2, "0")}
            </Text>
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
  chapters?: BookChapter[];
  previewArtifact: StudioArtifact | null;
  busy: boolean;
  onClosePreview: () => void;
  onSelectChapter?: (chapterId: string) => void;
  onUpdateChapter?: (chapter: BookChapter) => void;
  onDeleteChapter?: (chapterId: string) => void;
  onDeleteArtifact?: (artifactId: string) => void;
  onPromoteArtifactToChapter?: (artifact: StudioArtifact) => void;
  onSaveChapterIdea?: (input: { title: string; content: string; sourceTitle?: string }) => void;
  onPinPodcast?: (artifact: StudioArtifact) => void;
  onStartVoicePractice?: () => void;
}) {
  const activeMeta = signal<string | null>(null);
  const metaDraft = signal("");

  const copyText = (text: string, label: string) => {
    Clipboard.writeText(text)
      .then(() => toastManager.success(`已复制${label}`, "可直接粘贴使用"))
      .catch(() => toastManager.error("复制失败", label));
  };

  const autosaveChapter = (patch: Partial<BookChapter>) => {
    const current = props.chapter;
    if (!current || !props.onUpdateChapter) return;
    props.onUpdateChapter({ ...current, ...patch, updatedAt: nowTime() });
  };

  const startMetaEdit = (field: string, value: string) => {
    metaDraft.set(value);
    activeMeta.set(`${props.chapter?.id ?? ""}:${field}`);
  };

  const endMetaEdit = () => activeMeta.set(null);

  const deleteCurrentChapter = () => {
    const ch = props.chapter;
    if (!ch || !props.onDeleteChapter) return;
    props.onDeleteChapter(ch.id);
    endMetaEdit();
  };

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
            <Button
              size="icon-xs"
              variant="ghost"
              accessibilityLabel="复制生成物内容"
              onPress={() => copyText(artifact().content, "生成物")}
            >
              <Icon name="copy" size={13} color={token("muted-foreground")} />
            </Button>
            {props.onPromoteArtifactToChapter ? (
              <Button
                size="xs"
                variant="outline"
                onPress={() => props.onPromoteArtifactToChapter?.(artifact())}
              >
                转为章节
              </Button>
            ) : null}
            {props.onDeleteArtifact ? (
              <Button
                size="icon-xs"
                variant="ghost"
                accessibilityLabel="删除生成物"
                onPress={() => {
                  props.onDeleteArtifact?.(artifact().id);
                  props.onClosePreview();
                }}
              >
                <Icon name="trash" size={13} color={token("muted-foreground")} />
              </Button>
            ) : null}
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
  const metaActive = (field: string) => activeMeta() === `${ch().id}:${field}`;
  const chapterList = () => props.chapters ?? [];
  const currentIdx = () => chapterList().findIndex((c) => c.id === ch().id);
  const prevChapter = () => (currentIdx() > 0 ? chapterList()[currentIdx() - 1] : null);
  const nextChapter = () => (currentIdx() >= 0 && currentIdx() < chapterList().length - 1 ? chapterList()[currentIdx() + 1] : null);

  return (
    <View class="flex min-h-0 flex-1 flex-col">
      <Scroll class="min-h-0 flex-1" contentClass="mx-auto w-full max-w-3xl px-8 py-6 pb-36">
        <View class="flex flex-col gap-5">
          <View class="flex flex-col gap-2 border-b border-border pb-4">
            <View class="flex flex-row items-start justify-between gap-3">
              {props.onUpdateChapter && metaActive("title") ? (
                <Input
                  autoFocus
                  unstyled
                  accessibilityLabel="章节标题"
                  class="min-w-0 flex-1 text-2xl font-semibold leading-snug text-foreground"
                  value={metaDraft()}
                  onChange={(t) => { metaDraft.set(t); if (t.trim()) autosaveChapter({ title: t.trim() }); }}
                  onSubmit={endMetaEdit}
                  onBlur={endMetaEdit}
                />
              ) : (
                <Text
                  role={props.onUpdateChapter ? "button" : undefined}
                  accessibilityLabel={props.onUpdateChapter ? "编辑章节标题" : undefined}
                  onPress={props.onUpdateChapter ? () => startMetaEdit("title", ch().title) : undefined}
                  class={cn("min-w-0 flex-1 text-2xl font-semibold leading-snug text-foreground", props.onUpdateChapter && "cursor-pointer")}
                >
                  {ch().title}
                </Text>
              )}
              <View class="flex shrink-0 flex-row items-center gap-1 pt-1">
                {props.onDeleteChapter && chapterList().length > 1 ? (
                  <Button size="icon-xs" variant="ghost" accessibilityLabel="删除本章" onPress={deleteCurrentChapter}>
                    <Icon name="trash" size={14} color={token("destructive")} />
                  </Button>
                ) : null}
                <Button
                  size="icon-xs"
                  variant="ghost"
                  accessibilityLabel="复制本章正文"
                  onPress={() => copyText(`# ${ch().title}\n\n${ch().content}`, "章节正文")}
                >
                  <Icon name="copy" size={14} color={token("muted-foreground")} />
                </Button>
                {props.onSaveChapterIdea ? (
                  <Button
                    size="icon-xs"
                    variant="ghost"
                    accessibilityLabel="摘录本章为灵感"
                    onPress={() => props.onSaveChapterIdea?.({
                      title: ch().title,
                      content: ch().summary || ch().content.slice(0, 140),
                      sourceTitle: ch().title,
                    })}
                  >
                    <Icon name="lightbulb" size={14} color={token("muted-foreground")} />
                  </Button>
                ) : null}
              </View>
            </View>
            {props.onUpdateChapter && metaActive("summary") ? (
              <Input
                autoFocus
                unstyled
                size="sm"
                accessibilityLabel="章节简介"
                class="w-full text-xs text-muted-foreground"
                value={metaDraft()}
                onChange={(t) => { metaDraft.set(t); autosaveChapter({ summary: t.trim() }); }}
                onSubmit={endMetaEdit}
                onBlur={endMetaEdit}
              />
            ) : (
              <View class="flex flex-row items-center gap-2">
                <Text
                  role={props.onUpdateChapter ? "button" : undefined}
                  accessibilityLabel={props.onUpdateChapter ? "编辑章节简介" : undefined}
                  onPress={props.onUpdateChapter ? () => startMetaEdit("summary", ch().summary) : undefined}
                  class={cn("text-xs text-muted-foreground", props.onUpdateChapter && "cursor-pointer")}
                >
                  {ch().summary}
                </Text>
                <Text class="ml-auto text-[11px] text-muted-foreground">更新于 {ch().updatedAt}</Text>
              </View>
            )}
          </View>

          {ch().practicePrompt || (props.onUpdateChapter && metaActive("practicePrompt")) ? (
            <View class="flex flex-row items-center gap-3 rounded-2xl border border-primary/25 bg-primary/[0.04] px-4 py-3">
              <View class="min-w-0 flex-1 flex-col gap-0.5">
                <Text class="text-[11px] font-medium text-primary">本节口语示范句（点下方悬浮输入框的语音键即可开口评分）</Text>
                {props.onUpdateChapter && metaActive("practicePrompt") ? (
                  <Input
                    autoFocus
                    unstyled
                    size="sm"
                    accessibilityLabel="口语练习示范句"
                    class="w-full text-xs leading-relaxed text-foreground"
                    value={metaDraft()}
                    onChange={(t) => { metaDraft.set(t); autosaveChapter({ practicePrompt: t.trim() || undefined }); }}
                    onSubmit={endMetaEdit}
                    onBlur={endMetaEdit}
                  />
                ) : (
                  <Text
                    role={props.onUpdateChapter ? "button" : undefined}
                    accessibilityLabel={props.onUpdateChapter ? "编辑口语练习示范句" : undefined}
                    onPress={props.onUpdateChapter ? () => startMetaEdit("practicePrompt", ch().practicePrompt ?? "") : undefined}
                    class={cn("text-xs leading-relaxed text-foreground", props.onUpdateChapter && "cursor-pointer")}
                  >
                    {ch().practicePrompt}
                  </Text>
                )}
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

          <MarkdownView
            content={ch().content}
            chapterId={ch().id}
            onContentChange={props.onUpdateChapter ? (next) => autosaveChapter({ content: next }) : undefined}
          />

          {props.onSelectChapter && (prevChapter() || nextChapter()) ? (
            <View class="mt-4 flex flex-row items-center justify-between gap-3 border-t border-border pt-4">
              {prevChapter() ? (
                <Button size="sm" variant="outline" onPress={() => props.onSelectChapter?.(prevChapter()!.id)}>
                  <Icon name="chevron-left" size={14} color={token("foreground")} />
                  上一章 · {prevChapter()!.title}
                </Button>
              ) : (
                <View />
              )}
              {nextChapter() ? (
                <Button size="sm" variant="outline" onPress={() => props.onSelectChapter?.(nextChapter()!.id)}>
                  下一章 · {nextChapter()!.title}
                  <Icon name="chevron-right" size={14} color={token("foreground")} />
                </Button>
              ) : (
                <View />
              )}
            </View>
          ) : null}
        </View>
      </Scroll>
    </View>
  );
}
