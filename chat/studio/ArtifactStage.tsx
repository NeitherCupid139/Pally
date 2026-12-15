// [INPUT]: 依赖 nsgo 的 Clipboard/effect/Scroll/signal/Text/token/View，依赖 nsgo/base 的 createRichEditor/command/insertContent/toggleMark/setTextSelection，依赖 pally/mdx 的 MdxEditor，依赖 ../../components/ui 的 Badge/Button/ButtonFace/Icon/Input/Menu/Textarea/toast/cn，依赖 ./data、./mdx、./MdxCards、./MarginAnnotations、./types
// [OUTPUT]: 导出 ArtifactStage 书籍正面 MDX 双轨舞台（所见即所得 RichEditor + MDX 源码切换 + 右侧页边批注）与生成物预览舞台
// [POS]: 书籍正面主舞台。默认以受控 MDX 所见即所得态呈现（正文可划词弹飞书式 BubbleMenu 批注/问AI/高亮/转复习卡，文内原生嵌入录音/口语评分/测验/插画/引用卡片），一键切换 MDX 源码直写；正文右侧常驻页边批注栏。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { Clipboard, effect, Scroll, signal, Text, token, View } from "nsgo";
import { chain, command, createRichEditor, deleteSelection, insertContent, setTextSelection, toggleMark } from "nsgo/base";
import { MdxEditor } from "pally/mdx";
import { Badge } from "../../components/ui/badge";
import { Button, ButtonFace } from "../../components/ui/button";
import { Icon } from "../../components/ui/icon";
import { Input } from "../../components/ui/input";
import { Menu, MenuItem } from "../../components/ui/menu";
import { Textarea } from "../../components/ui/textarea";
import { toastManager } from "../../components/ui/toast";
import { cn } from "../../components/ui/utils";
import { nowTime } from "./data";
import { MarginAnnotations } from "./MarginAnnotations";
import {
  chapterToMdx,
  createMdxExtensions,
  detectSlashQuery,
  docJSONToMdx,
  extractSelectionAnchor,
  locateAnchorInDoc,
  MDX_NODE_NAMES,
  MDX_SLASH_BLOCKS,
  mdxToDocJSON,
  quizToMdxNode,
} from "./mdx";
import { renderMdxNodeCard } from "./MdxCards";
import type {
  AnnotationAnchor,
  BookChapter,
  MarginAnnotation,
  NotebookSource,
  QuizKind,
  StudioArtifact,
} from "./types";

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

function formatSec(sec: number): string {
  const clamped = Math.max(0, Math.floor(sec));
  const m = Math.floor(clamped / 60);
  const s = clamped % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

function ReadOnlyMarkdown(props: { content: string }) {
  const lines = () => props.content.split("\n");
  return (
    <View class="flex flex-col gap-2">
      {lines().map((raw) => {
        const line = raw.trim();
        if (!line) return null;
        if (line.startsWith("### ")) return <Text class="pt-2 text-sm font-semibold text-foreground">{line.slice(4)}</Text>;
        if (line.startsWith("## ")) return <Text class="pt-3 text-base font-semibold text-foreground">{line.slice(3)}</Text>;
        if (line.startsWith("> ")) {
          return (
            <View class="border-l-2 border-primary/50 bg-muted/28 py-1.5 pl-3 pr-2">
              <Text class="text-sm leading-relaxed text-foreground/85">{line.slice(2)}</Text>
            </View>
          );
        }
        if (line.startsWith("- ")) {
          return (
            <View class="flex flex-row items-start gap-2 pl-3">
              <Text class="text-sm leading-relaxed text-foreground/90">•</Text>
              <Text class="min-w-0 flex-1 text-sm leading-relaxed text-foreground/90">{line.slice(2)}</Text>
            </View>
          );
        }
        return <Text class="text-sm leading-relaxed text-foreground/88">{raw}</Text>;
      })}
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
      <ReadOnlyMarkdown content={props.artifact.content} />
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
      <ReadOnlyMarkdown content={props.artifact.content} />
    </View>
  );
}

export function ArtifactStage(props: {
  chapter: BookChapter | null;
  chapters?: BookChapter[];
  sources?: NotebookSource[];
  annotations?: MarginAnnotation[];
  activeAnnotationId?: string | null;
  busyAnnotationId?: string | null;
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
  onStartVoicePractice?: (prompt?: string) => void;
  onSelectAnnotation?: (id: string | null) => void;
  onCreateAnnotation?: (anchor: AnnotationAnchor, askImmediately?: boolean) => void;
  onAddAnnotationReply?: (annotationId: string, text: string, citations?: string[]) => void;
  onAskAnnotationAI?: (annotationId: string, question: string, citations?: string[]) => void;
  onApplyAnnotationRewrite?: (annotationId: string, replyId: string, rewrite: string) => void;
  onConvertAnnotationToCard?: (annotation: MarginAnnotation) => void;
  onResolveAnnotation?: (annotationId: string) => void;
  onDeleteAnnotation?: (annotationId: string) => void;
  onCreateReviewCard?: (input: {
    kind: QuizKind;
    front: string;
    back: string;
    options?: string[];
    explanation?: string;
    sourceQuote?: string;
  }) => void;
  onGenerateChapterQuiz?: () => Promise<{
    id: string;
    kind: QuizKind;
    front: string;
    back: string;
    options?: string[];
    explanation?: string;
  } | null>;
  onOpenSources?: () => void;
}) {
  const editMode = signal<"wysiwyg" | "source">("wysiwyg");
  const marginOpen = signal(true);
  const activeMeta = signal<string | null>(null);
  const metaDraft = signal("");
  const sourceDraft = signal("");
  const generatingQuiz = signal(false);
  const slashMenu = signal<{ from: number; to: number; query: string; x: number; y: number } | null>(null);
  const citeMenu = signal<{ from: number; to: number; query: string; x: number; y: number } | null>(null);

  let suppressEditorSync = false;
  let loadedChapterKey = "";

  const editor = createRichEditor({
    extensions: createMdxExtensions(),
    json: props.chapter ? mdxToDocJSON(chapterToMdx(props.chapter)) : mdxToDocJSON(""),
    plugins: [
      {
        key: "margin-highlights",
        handleKeyDown: (_ed, key) => {
          if (key === "Mod-Shift-m" || key === "Mod-Shift-M") {
            triggerSelectionAnnotation(false);
            return true;
          }
          if (key === "Escape" && (slashMenu() || citeMenu())) {
            slashMenu.set(null);
            citeMenu.set(null);
            return true;
          }
          return false;
        },
        decorations: (ed) => {
          const list = (props.annotations ?? []).filter((a) => !a.resolved);
          if (list.length === 0) return [];
          const doc = ed.docJSON();
          const decos: { from: number; to: number; class: string }[] = [];
          for (const ann of list) {
            const loc = locateAnchorInDoc(doc, ann.anchor);
            if (!loc) continue;
            decos.push({
              from: loc.from,
              to: loc.to,
              class: props.activeAnnotationId === ann.id
                ? "bg-primary/20 underline"
                : "bg-primary/10 underline",
            });
          }
          return decos;
        },
      },
    ],
  });

  const loadIntoEditor = (mdx: string) => {
    suppressEditorSync = true;
    try {
      editor.setContent(mdxToDocJSON(mdx));
    } finally {
      suppressEditorSync = false;
    }
  };

  effect(() => {
    const ch = props.chapter;
    if (!ch) return;
    const mdx = chapterToMdx(ch);
    const key = `${ch.id}:${mdx}`;
    if (key !== loadedChapterKey) {
      loadedChapterKey = key;
      sourceDraft.set(mdx);
      if (editMode() === "wysiwyg") {
        loadIntoEditor(mdx);
      }
    }
  });

  const copyText = (text: string, label: string) => {
    Clipboard.writeText(text)
      .then(() => toastManager.success(`已复制${label}`, "可直接粘贴使用"))
      .catch(() => toastManager.error("复制失败", label));
  };

  const autosaveChapter = (patch: Partial<BookChapter>) => {
    const current = props.chapter;
    if (!current || !props.onUpdateChapter) return;
    const next: BookChapter = { ...current, ...patch, updatedAt: nowTime() };
    if (patch.content !== undefined) {
      loadedChapterKey = `${current.id}:${patch.content}`;
      sourceDraft.set(patch.content);
    }
    props.onUpdateChapter(next);
  };

  const refreshInlineSuggestions = () => {
    if (editMode() !== "wysiwyg") {
      slashMenu.set(null);
      citeMenu.set(null);
      return;
    }
    const cite = editor.suggestion("cite");
    if (cite && cite.active) {
      const rect = editor.coordsAtPos(cite.from);
      citeMenu.set({
        from: cite.from,
        to: cite.to,
        query: cite.query ?? "",
        x: Math.min(340, Math.max(24, (rect?.x ?? 48))),
        y: Math.min(420, Math.max(16, (rect?.y ?? 48) + 26)),
      });
      slashMenu.set(null);
      return;
    }
    citeMenu.set(null);

    const sel = editor.selection;
    if (sel.empty) {
      const slash = detectSlashQuery(editor.docJSON(), sel.head);
      if (slash) {
        const rect = editor.coordsAtPos(slash.from);
        slashMenu.set({
          ...slash,
          x: Math.min(340, Math.max(24, (rect?.x ?? 48))),
          y: Math.min(420, Math.max(16, (rect?.y ?? 48) + 26)),
        });
        return;
      }
    }
    slashMenu.set(null);
  };

  const handleWysiwygChange = () => {
    refreshInlineSuggestions();
    if (suppressEditorSync || !props.chapter || editMode() !== "wysiwyg") return;
    const nextMdx = docJSONToMdx(editor.docJSON());
    autosaveChapter({ content: nextMdx, media: undefined, practicePrompt: undefined });
  };

  const pickSlashItem = (nodeType: string, attrs: Record<string, string>) => {
    const cur = slashMenu();
    slashMenu.set(null);
    if (cur) {
      editor.run(chain(setTextSelection(cur.from, cur.to), deleteSelection(), insertContent({ type: nodeType, attrs })));
    } else {
      editor.run(insertContent({ type: nodeType, attrs }));
    }
    handleWysiwygChange();
  };

  const pickCiteItem = (item: { id: string; title: string; excerpt: string }) => {
    const cur = citeMenu();
    citeMenu.set(null);
    const node = { type: "sourceRef", attrs: { sourceId: item.id, title: item.title, excerpt: item.excerpt.slice(0, 72) } };
    if (cur) {
      editor.run(chain(setTextSelection(cur.from, cur.to), deleteSelection(), insertContent(node)));
    } else {
      editor.run(insertContent(node));
    }
    handleWysiwygChange();
    toastManager.success("已插入引用卡片", `@${item.title}`);
  };

  const matchedSlashBlocks = () => {
    const q = (slashMenu()?.query ?? "").trim().toLowerCase();
    if (!q) return MDX_SLASH_BLOCKS;
    return MDX_SLASH_BLOCKS.filter((b) => b.id.includes(q) || b.label.toLowerCase().includes(q));
  };

  const matchedCitations = () => {
    const q = (citeMenu()?.query ?? "").trim().toLowerCase();
    const all = [
      ...(props.sources ?? []).map((s) => ({ id: s.id, title: s.title, excerpt: s.excerpt, kind: "资料" })),
      ...(props.chapters ?? []).map((c) => ({ id: c.id, title: c.title, excerpt: c.summary, kind: "章节" })),
    ];
    if (!q) return all.slice(0, 6);
    return all.filter((x) => x.title.toLowerCase().includes(q) || x.excerpt.toLowerCase().includes(q)).slice(0, 6);
  };

  const switchEditMode = (nextMode: "wysiwyg" | "source") => {
    if (editMode() === nextMode) return;
    if (nextMode === "source") {
      const mdx = docJSONToMdx(editor.docJSON());
      sourceDraft.set(mdx);
      editMode.set("source");
    } else {
      loadIntoEditor(sourceDraft());
      editMode.set("wysiwyg");
    }
  };

  const insertMdxBlock = (nodeType: string, attrs: Record<string, string>) => {
    if (editMode() === "source") {
      switchEditMode("wysiwyg");
    }
    editor.run(insertContent({ type: nodeType, attrs }));
    handleWysiwygChange();
  };

  const insertSourceRef = (src: NotebookSource) => {
    insertMdxBlock("sourceRef", {
      sourceId: src.id,
      title: src.title,
      excerpt: src.excerpt.slice(0, 72),
    });
    toastManager.success("已插入资料引用", `@${src.title}`);
  };

  const triggerSelectionAnnotation = (askAI: boolean) => {
    const sel = editor.selection;
    if (sel.empty) {
      toastManager.info("请先划选一段文字", "选中正文后可实时批注或问 AI");
      return;
    }
    const anchor = extractSelectionAnchor(editor.docJSON(), sel.from, sel.to);
    if (!anchor) return;
    marginOpen.set(true);
    props.onCreateAnnotation?.(anchor, askAI);
  };

  const triggerSelectionCard = () => {
    const sel = editor.selection;
    const anchor = sel.empty ? null : extractSelectionAnchor(editor.docJSON(), sel.from, sel.to);
    if (!anchor) return;
    props.onCreateReviewCard?.({
      kind: "qa",
      front: `解释并复述要点：「${anchor.quote.slice(0, 36)}」`,
      back: anchor.quote,
      sourceQuote: anchor.quote,
      explanation: `源自《${props.chapter?.title ?? "本章"}》划选摘录`,
    });
  };

  const focusAnnotationInDoc = (annId: string) => {
    props.onSelectAnnotation?.(annId);
    const hit = (props.annotations ?? []).find((a) => a.id === annId);
    if (!hit || editMode() !== "wysiwyg") return;
    const loc = locateAnchorInDoc(editor.docJSON(), hit.anchor);
    if (loc) {
      editor.run(setTextSelection(loc.from, loc.to));
    }
  };

  const handleApplyRewrite = (annotationId: string, replyId: string, rewrite: string) => {
    const ch = props.chapter;
    const ann = (props.annotations ?? []).find((a) => a.id === annotationId);
    if (ch && ann) {
      const curMdx = chapterToMdx(ch);
      if (curMdx.includes(ann.anchor.quote)) {
        const nextMdx = curMdx.replace(ann.anchor.quote, rewrite);
        autosaveChapter({ content: nextMdx, media: undefined, practicePrompt: undefined });
        loadIntoEditor(nextMdx);
      }
    }
    props.onApplyAnnotationRewrite?.(annotationId, replyId, rewrite);
  };

  const handleGenerateQuiz = () => {
    if (!props.onGenerateChapterQuiz || generatingQuiz()) return;
    generatingQuiz.set(true);
    props
      .onGenerateChapterQuiz()
      .then((card) => {
        if (!card) return;
        const node = quizToMdxNode({
          id: card.id,
          kind: card.kind,
          question: card.front,
          options: card.options,
          answer: card.back,
          explanation: card.explanation,
        });
        if (editMode() === "source") switchEditMode("wysiwyg");
        editor.run(insertContent(node));
        handleWysiwygChange();
      })
      .finally(() => generatingQuiz.set(false));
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
              <Button size="xs" variant="outline" onPress={() => props.onPromoteArtifactToChapter?.(artifact())}>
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
            <ReadOnlyMarkdown content={artifact().content} />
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
        <Text class="text-sm font-medium text-foreground">从左侧目录选择一章开始阅读</Text>
      </View>
    );
  }

  const ch = () => props.chapter!;
  const metaActive = (field: string) => activeMeta() === `${ch().id}:${field}`;
  const chapterList = () => props.chapters ?? [];
  const currentIdx = () => chapterList().findIndex((c) => c.id === ch().id);
  const prevChapter = () => (currentIdx() > 0 ? chapterList()[currentIdx() - 1] : null);
  const nextChapter = () => (currentIdx() >= 0 && currentIdx() < chapterList().length - 1 ? chapterList()[currentIdx() + 1] : null);
  const openAnnCount = () => (props.annotations ?? []).filter((a) => !a.resolved).length;

  return (
    <View class="flex min-h-0 min-w-0 flex-1 flex-row">
      <View class="flex min-h-0 min-w-0 flex-1 flex-col">
        <View class="mx-auto flex w-full max-w-3xl shrink-0 flex-col gap-2.5 border-b border-border/70 px-8 pb-3 pt-5">
          <View class="flex flex-row items-start justify-between gap-3">
            {props.onUpdateChapter && metaActive("title") ? (
              <Input
                autoFocus
                unstyled
                accessibilityLabel="章节标题"
                class="min-w-0 flex-1 text-2xl font-semibold leading-snug text-foreground"
                value={metaDraft()}
                onChange={(t) => {
                  metaDraft.set(t);
                  if (t.trim()) autosaveChapter({ title: t.trim() });
                }}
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
                accessibilityLabel="复制本章 MDX"
                onPress={() => copyText(`# ${ch().title}\n\n${chapterToMdx(ch())}`, "章节 MDX")}
              >
                <Icon name="copy" size={14} color={token("muted-foreground")} />
              </Button>
              {props.onSaveChapterIdea ? (
                <Button
                  size="icon-xs"
                  variant="ghost"
                  accessibilityLabel="摘录本章为灵感"
                  onPress={() =>
                    props.onSaveChapterIdea?.({
                      title: ch().title,
                      content: ch().summary || ch().content.slice(0, 140),
                      sourceTitle: ch().title,
                    })
                  }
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
              onChange={(t) => {
                metaDraft.set(t);
                autosaveChapter({ summary: t.trim() });
              }}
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
              <Text class="ml-auto text-[11px] text-muted-foreground">{ch().updatedAt}</Text>
            </View>
          )}

          <View class="flex flex-row flex-wrap items-center gap-1.5 pt-1">
            <Menu
              placement="bottom"
              align="start"
              popupClass="w-44"
              accessibilityLabel="插入 MDX 组件卡片"
              trigger={
                <ButtonFace size="xs" variant="outline" class="gap-1">
                  <Icon name="plus" size={12} color={token("foreground")} />
                  <Text class="text-xs text-foreground">插入卡片</Text>
                </ButtonFace>
              }
            >
              {MDX_SLASH_BLOCKS.map((item) => (
                <MenuItem icon={item.icon} onSelect={() => insertMdxBlock(item.nodeType, item.defaultAttrs)}>
                  {item.label}
                </MenuItem>
              ))}
            </Menu>

            {(props.sources ?? []).length > 0 ? (
              <Menu
                placement="bottom"
                align="start"
                popupClass="w-52"
                accessibilityLabel="引用资料到正文"
                trigger={
                  <ButtonFace size="xs" variant="ghost" class="gap-1">
                    <Icon name="at-sign" size={12} color={token("muted-foreground")} />
                    <Text class="text-xs text-muted-foreground">引用资料</Text>
                  </ButtonFace>
                }
              >
                {(props.sources ?? []).map((src) => (
                  <MenuItem icon="file-text" onSelect={() => insertSourceRef(src)}>
                    {src.title}
                  </MenuItem>
                ))}
              </Menu>
            ) : null}

            {props.onGenerateChapterQuiz ? (
              <Button size="xs" variant="ghost" disabled={generatingQuiz()} onPress={handleGenerateQuiz}>
                <Icon name="sparkles" size={12} color={token("primary")} />
                {generatingQuiz() ? "出题中…" : "AI 出题"}
              </Button>
            ) : null}

            <View class="ml-auto flex flex-row items-center gap-1">
              <View class="flex flex-row items-center gap-0.5 rounded-lg border border-border bg-muted/36 p-0.5">
                <Button
                  size="xs"
                  variant={editMode() === "wysiwyg" ? "default" : "ghost"}
                  onPress={() => switchEditMode("wysiwyg")}
                >
                  视图
                </Button>
                <Button
                  size="xs"
                  variant={editMode() === "source" ? "default" : "ghost"}
                  onPress={() => switchEditMode("source")}
                >
                  MDX
                </Button>
              </View>
              <Button
                size="xs"
                variant={marginOpen() ? "secondary" : "ghost"}
                onPress={() => marginOpen.set(!marginOpen())}
              >
                <Icon name="message-square" size={12} color={token("foreground")} />
                批注 {openAnnCount()}
              </Button>
            </View>
          </View>
        </View>

        {editMode() === "wysiwyg" ? (
          <View class="relative flex min-h-0 flex-1 flex-col">
            <MdxEditor
              editor={editor}
              class="min-h-0 flex-1"
              classes={{ content: "mx-auto w-full max-w-3xl px-8 py-5 pb-40" }}
              placeholder="直接输入正文，输入 / 插入 MDX 卡片，输入 @ 引用资料，划选文字即可批注或问 AI…"
              onChange={handleWysiwygChange}
              onSelectionChange={() => refreshInlineSuggestions()}
              nodeNames={[...MDX_NODE_NAMES]}
              renderNode={(name, attrs, selected) =>
                renderMdxNodeCard(name, attrs, selected, {
                  onStartVoicePractice: props.onStartVoicePractice,
                  onAnnotateBlock: (quote) => {
                    marginOpen.set(true);
                    props.onCreateAnnotation?.({ quote, prefix: "", suffix: "" }, false);
                  },
                  onSaveQuizCard: props.onCreateReviewCard,
                  onOpenSourceRef: () => props.onOpenSources?.(),
                })
              }
              bubbleMenu={() => (
                <View class="flex flex-row items-center gap-0.5 rounded-xl border border-border bg-popover p-1 shadow-md">
                  <Button size="icon-xs" variant="ghost" accessibilityLabel="加粗" onPress={() => editor.run(command("toggleBold", {}))}>
                    <Icon name="bold" size={12} color={token("foreground")} />
                  </Button>
                  <Button size="icon-xs" variant="ghost" accessibilityLabel="斜体" onPress={() => editor.run(command("toggleItalic", {}))}>
                    <Icon name="italic" size={12} color={token("foreground")} />
                  </Button>
                  <Button size="icon-xs" variant="ghost" accessibilityLabel="高亮" onPress={() => editor.run(toggleMark("highlight", {}))}>
                    <Icon name="highlighter" size={12} color={token("foreground")} />
                  </Button>
                  <Button size="icon-xs" variant="ghost" accessibilityLabel="行内代码" onPress={() => editor.run(command("toggleCode", {}))}>
                    <Icon name="code" size={12} color={token("foreground")} />
                  </Button>
                  <View class="mx-1 h-4 w-px bg-border" />
                  <Button size="xs" variant="ghost" onPress={() => triggerSelectionAnnotation(false)}>
                    <Icon name="message-square" size={12} color={token("foreground")} />
                    批注
                  </Button>
                  <Button size="xs" variant="default" onPress={() => triggerSelectionAnnotation(true)}>
                    <Icon name="sparkles" size={12} color={token("primary-foreground")} />
                    问 AI
                  </Button>
                  {props.onCreateReviewCard ? (
                    <Button size="xs" variant="ghost" onPress={triggerSelectionCard}>
                      转卡
                    </Button>
                  ) : null}
                </View>
              )}
            />

            {slashMenu() && matchedSlashBlocks().length > 0 ? (
              <View
                class="absolute z-30 flex w-56 flex-col gap-0.5 rounded-xl border border-border bg-popover p-1.5 shadow-lg"
                style={{ left: slashMenu()!.x, top: slashMenu()!.y }}
              >
                {matchedSlashBlocks().map((item) => (
                  <View
                    role="button"
                    accessibilityLabel={`斜杠插入 ${item.label}`}
                    onPress={() => pickSlashItem(item.nodeType, item.defaultAttrs)}
                    class="flex cursor-pointer flex-row items-center gap-2 rounded-lg px-2.5 py-1.5 hover:bg-accent"
                  >
                    <Icon name={item.icon} size={13} color={token("primary")} />
                    <Text class="text-xs font-medium text-foreground">{item.label}</Text>
                    <Text class="ml-auto text-[10px] text-muted-foreground">/{item.id}</Text>
                  </View>
                ))}
              </View>
            ) : null}

            {citeMenu() && matchedCitations().length > 0 ? (
              <View
                class="absolute z-30 flex w-64 flex-col gap-0.5 rounded-xl border border-border bg-popover p-1.5 shadow-lg"
                style={{ left: citeMenu()!.x, top: citeMenu()!.y }}
              >
                {matchedCitations().map((item) => (
                  <View
                    role="button"
                    accessibilityLabel={`引用 ${item.title}`}
                    onPress={() => pickCiteItem(item)}
                    class="flex cursor-pointer flex-row items-center gap-2 rounded-lg px-2.5 py-1.5 hover:bg-accent"
                  >
                    <Icon name={item.kind === "资料" ? "file-text" : "book-open"} size={13} color={token("primary")} />
                    <Text class="min-w-0 flex-1 text-xs font-medium text-foreground" style={{ numberOfLines: 1 }}>
                      {item.title}
                    </Text>
                    <Badge variant="outline" size="sm">{item.kind}</Badge>
                  </View>
                ))}
              </View>
            ) : null}
          </View>
        ) : (
          <Scroll class="min-h-0 flex-1" contentClass="mx-auto flex w-full max-w-3xl flex-col gap-3 px-8 py-5 pb-40">
            <Textarea
              class="min-h-[460px] font-mono text-xs leading-relaxed"
              accessibilityLabel="MDX 源码编辑器"
              value={sourceDraft()}
              onChange={(t) => {
                sourceDraft.set(t);
                autosaveChapter({ content: t, media: undefined, practicePrompt: undefined });
              }}
            />
          </Scroll>
        )}

        {props.onSelectChapter && (prevChapter() || nextChapter()) ? (
          <View class="mx-auto flex w-full max-w-3xl shrink-0 flex-row items-center justify-between gap-2 px-8 pb-24 pt-1">
            {prevChapter() ? (
              <Button size="xs" variant="ghost" onPress={() => props.onSelectChapter?.(prevChapter()!.id)}>
                <Icon name="chevron-left" size={13} color={token("muted-foreground")} />
                {prevChapter()!.title}
              </Button>
            ) : (
              <View />
            )}
            {nextChapter() ? (
              <Button size="xs" variant="ghost" onPress={() => props.onSelectChapter?.(nextChapter()!.id)}>
                {nextChapter()!.title}
                <Icon name="chevron-right" size={13} color={token("muted-foreground")} />
              </Button>
            ) : (
              <View />
            )}
          </View>
        ) : null}
      </View>

      {marginOpen() ? (
        <MarginAnnotations
          annotations={props.annotations ?? []}
          activeId={props.activeAnnotationId ?? null}
          sources={props.sources ?? []}
          chapters={chapterList()}
          busyAnnotationId={props.busyAnnotationId}
          onSelect={focusAnnotationInDoc}
          onAddNoteReply={(id, text, cits) => props.onAddAnnotationReply?.(id, text, cits)}
          onAskAI={(id, q, cits) => props.onAskAnnotationAI?.(id, q, cits)}
          onApplyRewrite={handleApplyRewrite}
          onConvertToCard={(ann) => props.onConvertAnnotationToCard?.(ann)}
          onResolve={(id) => props.onResolveAnnotation?.(id)}
          onDelete={(id) => props.onDeleteAnnotation?.(id)}
          onQuickChapterNote={() =>
            props.onCreateAnnotation?.({ quote: ch().title, prefix: "", suffix: "" }, false)
          }
        />
      ) : null}
    </View>
  );
}
