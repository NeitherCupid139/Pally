// [INPUT]: 依赖 nsgo 的 Clipboard/effect/Scroll/signal/Text/token/View，依赖 nsgo/base 的 RichEditor 扩展与命令，依赖 pally/mdx 的 MdxEditor/setNodeAttrs/deleteNodeAt，依赖 ../../components/ui 与 ./mdx、./MdxCards、./MarginAnnotations、./data、./types
// [OUTPUT]: 导出 ArtifactStage 统一单画布 WYSIWYG 书籍舞台与生成物 WYSIWYG 预览舞台
// [POS]: 书籍正面主舞台。所见即所得：章节 H1 标题、正文、Markdown 排版与全部 MDX 交互卡片共用同一块连续纸面画布，阅读态与编辑态零差异；支持键入 Markdown/MDX 标签即时渲染、`/` 与 `@` 光标浮层、划词飞书式 BubbleMenu、右侧页边批注与一键查看底层 MDX 源码。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { Clipboard, effect, Scroll, signal, Text, token, View } from "nsgo";
import { chain, command, createRichEditor, deleteSelection, insertContent, setTextSelection, toggleMark } from "nsgo/base";
import { deleteNodeAt, MdxEditor, setNodeAttrs } from "pally/mdx";
import { Badge } from "../../components/ui/badge";
import { Button, ButtonFace } from "../../components/ui/button";
import { Icon } from "../../components/ui/icon";
import { Menu, MenuItem } from "../../components/ui/menu";
import { Textarea } from "../../components/ui/textarea";
import { toastManager } from "../../components/ui/toast";
import { cn } from "../../components/ui/utils";
import { nowTime } from "./data";
import { MarginAnnotations } from "./MarginAnnotations";
import {
  chapterToFullMdx,
  createMdxExtensions,
  detectSlashQuery,
  docJSONToMdx,
  extractSelectionAnchor,
  locateAnchorInDoc,
  MDX_NODE_NAMES,
  MDX_SLASH_BLOCKS,
  mdxToDocJSON,
  parseMdxTagLine,
  quizToMdxNode,
  splitTitleAndBodyMdx,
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

const WYSIWYG_STYLES = {
  content: {
    paddingTop: 28,
    paddingBottom: 196,
    paddingLeft: 40,
    paddingRight: 40,
    fontSize: 15,
    lineHeight: 26,
    gap: 12,
  },
  nodes: {
    "heading[level=1]": { fontSize: 28, lineHeight: 36, fontWeight: "700" as const, marginTop: 0, marginBottom: 6 },
    "heading[level=2]": { fontSize: 20, lineHeight: 28, fontWeight: "600" as const, marginTop: 14, marginBottom: 2 },
    "heading[level=3]": { fontSize: 16, lineHeight: 24, fontWeight: "600" as const, marginTop: 10 },
  },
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

/** 生成物正文也采用同一套 WYSIWYG RichEditor，读即改、外观与章节完全一致 */
function ArtifactWysiwygBody(props: {
  artifact: StudioArtifact;
  onUpdate?: (next: StudioArtifact) => void;
}) {
  const sessionID = `art-${props.artifact.id}`;
  let suppress = false;
  let lastKey = "";

  const ed = createRichEditor({
    extensions: createMdxExtensions(),
    json: mdxToDocJSON(props.artifact.content),
  });

  effect(() => {
    const art = props.artifact;
    const key = `${art.id}:${art.content}`;
    if (key !== lastKey) {
      lastKey = key;
      suppress = true;
      try {
        ed.setContent(mdxToDocJSON(art.content));
      } finally {
        suppress = false;
      }
    }
  });

  const syncOut = () => {
    if (suppress || !props.onUpdate) return;
    const nextMdx = docJSONToMdx(ed.docJSON());
    lastKey = `${props.artifact.id}:${nextMdx}`;
    props.onUpdate({ ...props.artifact, content: nextMdx, updatedAt: nowTime() });
  };

  return (
    <View class="flex min-h-[380px] flex-1 flex-col">
      <MdxEditor
        sessionID={sessionID}
        editor={ed}
        class="min-h-[380px] flex-1"
        styles={{
          ...WYSIWYG_STYLES,
          content: { ...WYSIWYG_STYLES.content, paddingTop: 12, paddingBottom: 120, paddingLeft: 4, paddingRight: 4 },
        }}
        onChange={syncOut}
        nodeNames={[...MDX_NODE_NAMES]}
        renderNode={(name, attrs, pos) =>
          renderMdxNodeCard(name, attrs, {
            onPatchAttrs: (patch) => {
              setNodeAttrs(sessionID, pos, patch);
              syncOut();
            },
            onDeleteBlock: () => {
              deleteNodeAt(sessionID, pos);
              syncOut();
            },
          })
        }
      />
    </View>
  );
}

function PodcastPlayerView(props: {
  artifact: StudioArtifact;
  onUpdate?: (next: StudioArtifact) => void;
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
    <View class="flex flex-1 flex-col gap-4">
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
      <ArtifactWysiwygBody artifact={props.artifact} onUpdate={props.onUpdate} />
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

function PreviewView(props: { artifact: StudioArtifact; onUpdate?: (next: StudioArtifact) => void }) {
  const colors = () => (props.artifact.colors.length >= 3 ? props.artifact.colors : ["#E7E9F5", "#A8B4F0", "#5566C9"]);
  return (
    <View class="flex flex-1 flex-col gap-3">
      <View class="flex h-44 flex-col justify-end gap-2 rounded-xl p-4" style={{ backgroundColor: colors()[0] }}>
        <View class="h-3 w-2/3 rounded-full bg-background/70" />
        <View class="h-2 w-1/2 rounded-full bg-background/50" />
        <View class="h-8 w-24 rounded-md" style={{ backgroundColor: colors()[2] }} />
      </View>
      <View class="flex flex-row gap-2">
        <View class="h-10 flex-1 rounded-lg" style={{ backgroundColor: colors()[1] }} />
        <View class="h-10 flex-1 rounded-lg" style={{ backgroundColor: colors()[2] }} />
        <View class="h-10 flex-1 rounded-lg border border-border" style={{ backgroundColor: colors()[1] }} />
      </View>
      <ArtifactWysiwygBody artifact={props.artifact} onUpdate={props.onUpdate} />
    </View>
  );
}

/** 扫描文档，如果某纯文本段落已经是完整的受控 MDX 标签，自动原地变身为交互卡片 */
function morphTypedMdxTagBlocks(doc: Record<string, unknown>): { changed: boolean; nextDoc: Record<string, unknown> } {
  const blocks = Array.isArray(doc.content) ? (doc.content as Record<string, unknown>[]) : [];
  let changed = false;
  const nextBlocks = blocks.map((blk) => {
    if (blk.type !== "paragraph" || !Array.isArray(blk.content) || blk.content.length !== 1) return blk;
    const only = blk.content[0] as Record<string, unknown>;
    if (only.type !== "text") return blk;
    const parsed = parseMdxTagLine(String(only.text ?? ""));
    if (!parsed) return blk;
    changed = true;
    return { type: parsed.nodeType, attrs: parsed.attrs };
  });
  return changed ? { changed: true, nextDoc: { ...doc, content: nextBlocks } } : { changed: false, nextDoc: doc };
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
  onUpdateArtifact?: (artifact: StudioArtifact) => void;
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
  const SESSION_ID = "chapter-main";
  const editMode = signal<"wysiwyg" | "source">("wysiwyg");
  const marginOpen = signal(true);
  const sourceDraft = signal("");
  const generatingQuiz = signal(false);
  const slashMenu = signal<{ from: number; to: number; query: string; x: number; y: number } | null>(null);
  const citeMenu = signal<{ from: number; to: number; query: string; x: number; y: number } | null>(null);

  let suppressEditorSync = false;
  let loadedChapterKey = "";

  const editor = createRichEditor({
    extensions: createMdxExtensions(),
    json: props.chapter ? mdxToDocJSON(chapterToFullMdx(props.chapter)) : mdxToDocJSON(""),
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

  const loadIntoEditor = (fullMdx: string) => {
    suppressEditorSync = true;
    try {
      editor.setContent(mdxToDocJSON(fullMdx));
    } finally {
      suppressEditorSync = false;
    }
  };

  effect(() => {
    const ch = props.chapter;
    if (!ch) return;
    const fullMdx = chapterToFullMdx(ch);
    const key = `${ch.id}:${fullMdx}`;
    if (key !== loadedChapterKey) {
      loadedChapterKey = key;
      sourceDraft.set(fullMdx);
      if (editMode() === "wysiwyg") {
        loadIntoEditor(fullMdx);
      }
    }
  });

  const copyText = (text: string, label: string) => {
    Clipboard.writeText(text)
      .then(() => toastManager.success(`已复制${label}`, "可直接粘贴使用"))
      .catch(() => toastManager.error("复制失败", label));
  };

  const commitFullMdx = (fullMdx: string) => {
    const current = props.chapter;
    if (!current || !props.onUpdateChapter) return;
    const { title, content } = splitTitleAndBodyMdx(fullMdx, current.title);
    const next: BookChapter = {
      ...current,
      title,
      content,
      media: undefined,
      practicePrompt: undefined,
      updatedAt: nowTime(),
    };
    const canonical = chapterToFullMdx(next);
    loadedChapterKey = `${current.id}:${canonical}`;
    sourceDraft.set(canonical);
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
        x: Math.min(340, Math.max(24, rect?.x ?? 48)),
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
          x: Math.min(340, Math.max(24, rect?.x ?? 48)),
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
    const rawDoc = editor.docJSON();
    const morphed = morphTypedMdxTagBlocks(rawDoc);
    if (morphed.changed) {
      suppressEditorSync = true;
      try {
        editor.setContent(morphed.nextDoc);
      } finally {
        suppressEditorSync = false;
      }
      commitFullMdx(docJSONToMdx(morphed.nextDoc));
      return;
    }
    commitFullMdx(docJSONToMdx(rawDoc));
  };

  const switchEditMode = (nextMode: "wysiwyg" | "source") => {
    if (editMode() === nextMode) return;
    if (nextMode === "source") {
      sourceDraft.set(docJSONToMdx(editor.docJSON()));
      editMode.set("source");
    } else {
      loadIntoEditor(sourceDraft());
      editMode.set("wysiwyg");
    }
  };

  const insertMdxBlock = (nodeType: string, attrs: Record<string, string>) => {
    if (editMode() === "source") switchEditMode("wysiwyg");
    editor.run(insertContent({ type: nodeType, attrs }));
    handleWysiwygChange();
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

  const insertSourceRef = (src: NotebookSource) => {
    insertMdxBlock("sourceRef", { sourceId: src.id, title: src.title, excerpt: src.excerpt.slice(0, 72) });
    toastManager.success("已插入资料引用", `@${src.title}`);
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
    if (loc) editor.run(setTextSelection(loc.from, loc.to));
  };

  const handleApplyRewrite = (annotationId: string, replyId: string, rewrite: string) => {
    const ch = props.chapter;
    const ann = (props.annotations ?? []).find((a) => a.id === annotationId);
    if (ch && ann) {
      const fullMdx = chapterToFullMdx(ch);
      if (fullMdx.includes(ann.anchor.quote)) {
        const nextMdx = fullMdx.replace(ann.anchor.quote, rewrite);
        commitFullMdx(nextMdx);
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

  if (props.previewArtifact) {
    const artifact = () => props.previewArtifact!;
    return (
      <Scroll class="min-h-0 flex-1" contentClass="mx-auto flex w-full max-w-3xl flex-col px-8 py-6 pb-36">
        <View class="flex flex-1 flex-col gap-4 rounded-2xl border border-border bg-popover p-6 shadow-xs">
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
            <PodcastPlayerView artifact={artifact()} onUpdate={props.onUpdateArtifact} onPinPodcast={props.onPinPodcast} />
          ) : null}
          {artifact().kind === "slides" ? (
            <SlidesDeckView content={artifact().content} colors={artifact().colors} />
          ) : null}
          {artifact().kind === "paper" || artifact().kind === "video" ? (
            <ArtifactWysiwygBody artifact={artifact()} onUpdate={props.onUpdateArtifact} />
          ) : null}
          {artifact().kind === "image" || artifact().kind === "board" ? (
            <PreviewView artifact={artifact()} onUpdate={props.onUpdateArtifact} />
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
  const chapterList = () => props.chapters ?? [];
  const currentIdx = () => chapterList().findIndex((c) => c.id === ch().id);
  const prevChapter = () => (currentIdx() > 0 ? chapterList()[currentIdx() - 1] : null);
  const nextChapter = () => (currentIdx() >= 0 && currentIdx() < chapterList().length - 1 ? chapterList()[currentIdx() + 1] : null);
  const openAnnCount = () => (props.annotations ?? []).filter((a) => !a.resolved).length;

  return (
    <View class="flex min-h-0 min-w-0 flex-1 flex-row">
      <View class="flex min-h-0 min-w-0 flex-1 flex-col">
        <View class="mx-auto flex w-full max-w-3xl shrink-0 flex-row items-center gap-1.5 px-10 pb-1 pt-2.5">
          <Menu
            placement="bottom"
            align="start"
            popupClass="w-44"
            accessibilityLabel="插入 MDX 组件卡片"
            trigger={
              <ButtonFace size="xs" variant="ghost" class="gap-1">
                <Icon name="plus" size={12} color={token("muted-foreground")} />
                <Text class="text-xs text-muted-foreground">插入</Text>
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
                  <Text class="text-xs text-muted-foreground">引用</Text>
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
              {generatingQuiz() ? "出题中…" : "出题"}
            </Button>
          ) : null}

          <View class="ml-auto flex flex-row items-center gap-0.5">
            {prevChapter() ? (
              <Button size="icon-xs" variant="ghost" accessibilityLabel="上一章" onPress={() => props.onSelectChapter?.(prevChapter()!.id)}>
                <Icon name="chevron-left" size={13} color={token("muted-foreground")} />
              </Button>
            ) : null}
            {nextChapter() ? (
              <Button size="icon-xs" variant="ghost" accessibilityLabel="下一章" onPress={() => props.onSelectChapter?.(nextChapter()!.id)}>
                <Icon name="chevron-right" size={13} color={token("muted-foreground")} />
              </Button>
            ) : null}
            <Button
              size="xs"
              variant={editMode() === "source" ? "secondary" : "ghost"}
              accessibilityLabel={editMode() === "source" ? "回到所见即所得画布" : "查看或手写 MDX 源码"}
              onPress={() => switchEditMode(editMode() === "source" ? "wysiwyg" : "source")}
            >
              <Icon name="code" size={12} color={token("muted-foreground")} />
              {editMode() === "source" ? "返回画布" : "MDX"}
            </Button>
            <Button
              size="xs"
              variant={marginOpen() ? "secondary" : "ghost"}
              onPress={() => marginOpen.set(!marginOpen())}
            >
              <Icon name="message-square" size={12} color={token("foreground")} />
              {openAnnCount() > 0 ? String(openAnnCount()) : "批注"}
            </Button>
            <Button
              size="icon-xs"
              variant="ghost"
              accessibilityLabel="复制本章 MDX"
              onPress={() => copyText(chapterToFullMdx(ch()), "章节 MDX")}
            >
              <Icon name="copy" size={13} color={token("muted-foreground")} />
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
                <Icon name="lightbulb" size={13} color={token("muted-foreground")} />
              </Button>
            ) : null}
            {props.onDeleteChapter && chapterList().length > 1 ? (
              <Button
                size="icon-xs"
                variant="ghost"
                accessibilityLabel="删除本章"
                onPress={() => props.onDeleteChapter?.(ch().id)}
              >
                <Icon name="trash" size={13} color={token("muted-foreground")} />
              </Button>
            ) : null}
          </View>
        </View>

        {editMode() === "wysiwyg" ? (
          <View class="relative mx-auto flex min-h-0 w-full max-w-3xl flex-1 flex-col">
            <MdxEditor
              sessionID={SESSION_ID}
              editor={editor}
              class="min-h-0 flex-1"
              styles={WYSIWYG_STYLES}
              placeholder="直接撰写正文，输入 / 插入卡片，输入 @ 引用资料…"
              onChange={handleWysiwygChange}
              onSelectionChange={() => refreshInlineSuggestions()}
              nodeNames={[...MDX_NODE_NAMES]}
              renderNode={(name, attrs, pos) =>
                renderMdxNodeCard(name, attrs, {
                  onPatchAttrs: (patch) => {
                    setNodeAttrs(SESSION_ID, pos, patch);
                    handleWysiwygChange();
                  },
                  onDeleteBlock: () => {
                    deleteNodeAt(SESSION_ID, pos);
                    handleWysiwygChange();
                  },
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
          <Scroll class="min-h-0 flex-1" contentClass="mx-auto flex w-full max-w-3xl flex-col gap-3 px-10 py-6 pb-40">
            <Textarea
              class="min-h-[520px] font-mono text-xs leading-relaxed"
              accessibilityLabel="MDX 源码编辑器"
              value={sourceDraft()}
              onChange={(t) => {
                sourceDraft.set(t);
                commitFullMdx(t);
              }}
            />
          </Scroll>
        )}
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
