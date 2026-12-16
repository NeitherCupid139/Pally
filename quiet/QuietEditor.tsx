// [INPUT]: 依赖 nsgo 的 effect/signal/Text/View，依赖 nsgo/base 的 RichEditor 命令，依赖 pally/mdx 的 MdxEditor/setNodeAttrs/deleteNodeAt，依赖 ../components/ui 的 Button/Icon/Menu，依赖 ./quietTheme、./quietExtensions
// [OUTPUT]: 导出 QuietEditor 组件（纸面正文编辑器、斜杠菜单、块手柄菜单、选区气泡工具条、图版与公式 NodeView）
// [POS]: quiet/ 复刻页的编辑核心。以 NSGo RichEditor 承接 ProseMirror 文档流，视觉对齐 quiet-md 的 Feishu 纸面比例，并补齐块转换、任务清单、表格、高亮块与行内公式。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { effect, signal, Text, View } from "nsgo";
import {
  chain,
  command,
  createRichEditor,
  deleteSelection,
  insertContent,
  setBlockType,
  setNodeSelection,
  setTextSelection,
  toggleMark,
  wrapIn,
} from "nsgo/base";
import { deleteNodeAt, MdxEditor, type Styles } from "pally/mdx";
import { Button } from "../components/ui/button";
import { Icon } from "../components/ui/icon";
import { Menu, MenuItem, MenuSeparator } from "../components/ui/menu";
import {
  countQuietChars,
  createQuietExtensions,
  decorateMathInDoc,
  locateTopBlock,
  QUIET_SLASH_ALL,
  QUIET_SLASH_BASIC,
  QUIET_SLASH_COMMON,
  restoreCustomBlocks,
  type QuietBlockLocation,
  type QuietSlashItem,
} from "./quietExtensions";
import {
  QUIET_FONT,
  QUIET_MONO,
  QUIET_SERIF,
  quietPalette,
  type QuietPalette,
} from "./quietTheme";

const SESSION_ID = "quiet-main";

const PLACEHOLDER_IMAGE =
  "data:image/svg+xml," +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="960" height="360" viewBox="0 0 960 360">
<rect width="960" height="360" fill="#f7f2e7"/>
<rect x="24" y="24" width="280" height="312" fill="#fffdf8" stroke="#d9d0be"/>
<rect x="328" y="24" width="304" height="312" fill="#fffdf8" stroke="#d9d0be"/>
<rect x="656" y="24" width="280" height="312" fill="#fffdf8" stroke="#d9d0be"/>
<g stroke="#b7aa92" stroke-width="2" fill="none">
<path d="M60 280 H268"/><path d="M60 280 V60"/>
</g>
<g fill="#7b6a4d"><rect x="92" y="210" width="10" height="70"/><rect x="126" y="170" width="10" height="110"/><rect x="160" y="120" width="10" height="160"/><rect x="194" y="156" width="10" height="124"/><rect x="228" y="204" width="10" height="76"/></g>
<g fill="#c9b99a" stroke="#9a8a6c"><rect x="360" y="100" width="44" height="150" rx="12"/><rect x="444" y="100" width="44" height="150" rx="12"/><rect x="528" y="100" width="44" height="150" rx="12"/></g>
<g fill="#fffdf8"><circle cx="382" cy="160" r="14"/><circle cx="466" cy="160" r="14"/><circle cx="550" cy="160" r="14"/></g>
<g fill="#8a7f6d"><ellipse cx="796" cy="146" rx="42" ry="70"/><rect x="778" y="196" width="10" height="86" rx="5"/><rect x="800" y="196" width="10" height="92" rx="5"/><rect x="822" y="196" width="10" height="82" rx="5"/></g>
<circle cx="782" cy="128" r="6" fill="#f7f2e7"/><circle cx="810" cy="128" r="6" fill="#f7f2e7"/>
<text x="796" y="318" text-anchor="middle" font-family="Georgia" font-size="22" font-style="italic" fill="#8a7f6d">Loligo</text>
</svg>`,
  );

function detectSlashQuery(doc: Record<string, unknown>, head: number): { from: number; to: number; query: string } | null {
  const blocks = Array.isArray(doc.content) ? (doc.content as Record<string, unknown>[]) : [];
  let pos = 0;
  const scanInline = (node: Record<string, unknown>, start: number): { from: number; to: number; query: string } | null => {
    const type = String(node.type ?? "");
    if (type === "text") {
      const text = String(node.text ?? "");
      if (head >= start && head <= start + text.length) {
        const before = text.slice(0, head - start);
        const m = /(?:^|\s)\/([^\s/]{0,20})$/.exec(before);
        if (!m) return null;
        const slashOffset = before.lastIndexOf("/");
        if (slashOffset < 0) return null;
        return { from: start + slashOffset, to: head, query: m[1] ?? "" };
      }
      return null;
    }
    const content = Array.isArray(node.content) ? (node.content as Record<string, unknown>[]) : [];
    let p = start + 1;
    for (const child of content) {
      const hit = scanInline(child, p);
      if (hit) return hit;
      p += inlineSize(child);
    }
    return null;
  };
  for (const block of blocks) {
    const hit = scanInline(block, pos);
    if (hit) return hit;
    pos += blockSize(block);
  }
  return null;
}

function inlineSize(node: Record<string, unknown>): number {
  const type = String(node.type ?? "");
  if (type === "text") return String(node.text ?? "").length;
  if (type === "hardBreak") return 1;
  const content = Array.isArray(node.content) ? (node.content as Record<string, unknown>[]) : [];
  if (content.length === 0) return 1;
  let n = 0;
  for (const child of content) n += inlineSize(child);
  return n + 2;
}

function blockSize(node: Record<string, unknown>): number {
  const type = String(node.type ?? "");
  if (type === "text") return String(node.text ?? "").length;
  if (type === "hardBreak") return 1;
  const content = Array.isArray(node.content) ? (node.content as Record<string, unknown>[]) : [];
  if (content.length === 0) return 1;
  let n = 0;
  for (const child of content) n += inlineSize(child);
  return n + 2;
}

const SUB: Record<string, string> = { "0": "₀", "1": "₁", "2": "₂", "3": "₃", "4": "₄", "5": "₅", "6": "₆", "7": "₇", "8": "₈", "9": "₉", "+": "₊", "-": "₋", "o": "ₒ", "i": "ᵢ", "n": "ₙ", "x": "ₓ" };
const SUP: Record<string, string> = { "0": "⁰", "1": "¹", "2": "²", "3": "³", "4": "⁴", "5": "⁵", "6": "⁶", "7": "⁷", "8": "⁸", "9": "⁹", "+": "⁺", "-": "⁻" };

function prettyTex(tex: string): string {
  return tex
    .replace(/\\frac\{([^{}]+)\}\{([^{}]+)\}/g, "($1)/($2)")
    .replace(/\\sqrt\{([^{}]+)\}/g, "√($1)")
    .replace(/\\ln/g, "ln")
    .replace(/\\log/g, "log")
    .replace(/\\approx/g, "≈")
    .replace(/\\times/g, "×")
    .replace(/\\cdot/g, "·")
    .replace(/\\left/g, "")
    .replace(/\\right/g, "")
    .replace(/\^\{([^{}]+)\}/g, "^($1)")
    .replace(/_\{([^{}]+)\}/g, "₍$1₎")
    .replace(/_([0-9a-zA-Z+-])/g, (_m, c: string) => SUB[c] ?? "_" + c)
    .replace(/\^([0-9+-])/g, (_m, c: string) => SUP[c] ?? "^" + c);
}

function QuietBubbleBar(props: {
  editor: ReturnType<typeof createRichEditor>;
  q: () => QuietPalette;
}) {
  const btn = (icon: string, label: string, run: () => void) => (
    <Button size="icon-xs" variant="ghost" accessibilityLabel={label} onPress={run}>
      <Icon name={icon} size={13} color={props.q().ink} />
    </Button>
  );
  return (
    <View
      class="flex flex-row items-center gap-0.5 rounded-lg border p-1"
      style={{ backgroundColor: props.q().popover, borderColor: props.q().line, boxShadow: props.q().shadow }}
    >
      {btn("bold", "加粗", () => props.editor.run(toggleMark("bold", {})))}
      {btn("italic", "斜体", () => props.editor.run(toggleMark("italic", {})))}
      {btn("underline", "下划线", () => props.editor.run(toggleMark("underline", {})))}
      {btn("strikethrough", "删除线", () => props.editor.run(toggleMark("strike", {})))}
      <View style={{ width: 1, height: 16, backgroundColor: props.q().line, marginLeft: 3, marginRight: 3 }} />
      {btn("code", "行内代码", () => props.editor.run(toggleMark("code", {})))}
      {btn("highlighter", "高亮", () => props.editor.run(toggleMark("highlight", {})))}
      <Button
        size="icon-xs"
        variant="ghost"
        accessibilityLabel="行内公式"
        onPress={() => props.editor.run(toggleMark("math", {}))}
      >
        <Text style={{ fontFamily: QUIET_SERIF, fontStyle: "italic", fontSize: 14, color: props.q().ink }}>∑</Text>
      </Button>
    </View>
  );
}

function QuietFigure(props: {
  attrs: Partial<Record<string, unknown>>;
  q: () => QuietPalette;
  onDelete: () => void;
}) {
  const q = () => props.q();
  const caption = String(props.attrs.caption ?? "Hodgkin–Huxley equivalent circuit and gating variables, engraved plate");
  const bars = [30, 52, 76, 62, 44, 28];
  const barColors = ["#8d7a5c", "#a18a64", "#c0a877", "#a18a64", "#8d7a5c", "#75684f"];
  return (
    <View class="relative flex flex-col gap-2" style={{ marginTop: 10, marginBottom: 14 }}>
      <View class="absolute z-10" style={{ top: 14, right: 14 }}>
        <Button size="icon-xs" variant="ghost" accessibilityLabel="删除图版" onPress={props.onDelete}>
          <Icon name="trash" size={12} color={q().caption} />
        </Button>
      </View>
      <View
        class="flex flex-row gap-2"
        style={{
          backgroundColor: q().figureBg,
          borderWidth: 1,
          borderColor: q().figureBorder,
          borderRadius: 4,
          padding: 10,
        }}
      >
        <View
          class="flex flex-col justify-between"
          style={{ flex: 1, height: 188, backgroundColor: q().page, borderWidth: 1, borderColor: q().figureBorder, padding: 10 }}
        >
          <Text style={{ fontFamily: QUIET_SERIF, fontSize: 12, color: q().figureMuted }}>τ (ms)</Text>
          <View class="flex flex-row items-end justify-center gap-1.5" style={{ height: 120 }}>
            {bars.map((h, i) => (
              <View style={{ width: 8, height: h, borderRadius: 2, backgroundColor: barColors[i] }} />
            ))}
          </View>
          <Text style={{ fontFamily: QUIET_SERIF, fontSize: 11, color: q().figureMuted, textAlign: "center" }}>V (mV)</Text>
        </View>

        <View
          class="flex flex-col items-center justify-center gap-3"
          style={{ flex: 1.15, height: 188, backgroundColor: q().page, borderWidth: 1, borderColor: q().figureBorder, padding: 10 }}
        >
          <Text style={{ fontFamily: QUIET_SERIF, fontSize: 12, color: q().figureMuted }}>g_Na · g_K · g_L</Text>
          <View class="flex flex-row items-center gap-2">
            {["Na⁺", "K⁺", "L"].map((label, i) => (
              <View
                class="items-center justify-center"
                style={{
                  width: 40,
                  height: 78,
                  borderRadius: 12,
                  borderWidth: 1,
                  borderColor: q().figureBorder,
                  backgroundColor: i === 0 ? "#e9d9c4" : i === 1 ? "#d9e3d2" : "#e4e0d7",
                }}
              >
                <Text style={{ fontFamily: QUIET_SERIF, fontSize: 12, color: q().figureInk }}>{label}</Text>
              </View>
            ))}
          </View>
          <View class="flex flex-row gap-1">
            {[0, 1, 2, 3, 4, 5, 6, 7].map(() => (
              <View style={{ width: 7, height: 16, borderRadius: 3, backgroundColor: "#c9b99a" }} />
            ))}
          </View>
        </View>

        <View
          class="flex flex-col items-center justify-between"
          style={{ flex: 0.9, height: 188, backgroundColor: q().page, borderWidth: 1, borderColor: q().figureBorder, padding: 10 }}
        >
          <View style={{ width: 46, height: 78, borderRadius: 23, backgroundColor: "#b7a88c" }} />
          <View class="flex flex-row gap-1">
            {[0, 1, 2, 3, 4].map((i) => (
              <View style={{ width: 4, height: 34 + (i % 2) * 10, borderRadius: 2, backgroundColor: "#a39478" }} />
            ))}
          </View>
          <Text style={{ fontFamily: QUIET_SERIF, fontSize: 15, fontStyle: "italic", color: q().figureMuted }}>Loligo</Text>
        </View>
      </View>
      <Text style={{ fontSize: 13, lineHeight: 20, color: q().caption, textAlign: "center" }}>{caption}</Text>
    </View>
  );
}

function QuietMathBlock(props: { attrs: Partial<Record<string, unknown>>; q: () => QuietPalette }) {
  const tex = String(props.attrs.tex ?? "E = mc²");
  return (
    <View class="items-center" style={{ paddingTop: 10, paddingBottom: 14 }}>
      <Text style={{ fontFamily: QUIET_SERIF, fontSize: 22, lineHeight: 32, color: props.q().ink, textAlign: "center" }}>
        {prettyTex(tex)}
      </Text>
    </View>
  );
}

function quietStyles(q: QuietPalette): Styles {
  const cell = {
    borderRightWidth: 1,
    borderBottomWidth: 1,
    borderColor: q.line,
    paddingTop: 6,
    paddingBottom: 6,
    paddingLeft: 10,
    paddingRight: 10,
    gap: 6,
    minWidth: 0,
    fontSize: 14,
    lineHeight: 22,
  };
  return {
    content: {
      paddingTop: 4,
      paddingBottom: 180,
      paddingLeft: 0,
      paddingRight: 0,
      fontSize: 16,
      lineHeight: 26,
      color: q.ink,
      fontFamily: QUIET_FONT,
      caretColor: q.accent,
      gap: 0,
    },
    nodes: {
      paragraph: { marginBottom: 8 },
      "heading[level=1]": { fontSize: 26, lineHeight: 36.4, fontWeight: "500", marginTop: 26, marginBottom: 10, color: q.ink },
      "heading[level=2]": { fontSize: 22, lineHeight: 30.8, fontWeight: "500", marginTop: 22, marginBottom: 8, color: q.ink },
      "heading[level=3]": { fontSize: 20, lineHeight: 28, fontWeight: "500", marginTop: 20, marginBottom: 8, color: q.ink },
      "heading[level=4]": { fontSize: 18, lineHeight: 25.2, fontWeight: "500", marginTop: 18, marginBottom: 8, color: q.ink },
      "heading[level=5]": { fontSize: 16, lineHeight: 26, fontWeight: "500", marginTop: 18, marginBottom: 8, color: q.ink },
      "heading[level=6]": { fontSize: 16, lineHeight: 26, fontWeight: "500", marginTop: 16, marginBottom: 8, color: q.ink },
      blockquote: {
        borderLeftWidth: 3,
        borderLeftColor: q.quoteBar,
        paddingLeft: 14,
        marginTop: 4,
        marginBottom: 12,
        gap: 4,
        color: q.caption,
      },
      callout: {
        backgroundColor: q.calloutBg,
        borderWidth: 1,
        borderColor: q.calloutBorder,
        borderRadius: 8,
        paddingTop: 12,
        paddingBottom: 12,
        paddingLeft: 14,
        paddingRight: 14,
        marginTop: 6,
        marginBottom: 12,
        gap: 4,
      },
      "callout[tone=yellow]": { backgroundColor: q.calloutBg, borderColor: q.calloutBorder },
      codeBlock: {
        backgroundColor: q.codeBg,
        borderWidth: 1,
        borderColor: q.codeBorder,
        borderRadius: 8,
        paddingTop: 12,
        paddingBottom: 12,
        paddingLeft: 14,
        paddingRight: 14,
        marginTop: 8,
        marginBottom: 14,
        fontFamily: QUIET_MONO,
        fontSize: 13,
        lineHeight: 20,
        color: q.codeText,
        gap: 0,
      },
      bulletList: { paddingLeft: 24, gap: 4, marginBottom: 8 },
      orderedList: { paddingLeft: 24, gap: 4, marginBottom: 8 },
      taskList: { paddingLeft: 24, gap: 4, marginBottom: 8 },
      listItem: { gap: 4 },
      taskItem: { gap: 4 },
      horizontalRule: { height: 1, backgroundColor: q.line, marginTop: 16, marginBottom: 16 },
      table: { borderTopWidth: 1, borderLeftWidth: 1, borderColor: q.line, marginTop: 8, marginBottom: 14 },
      tableCell: cell,
      tableHeader: { ...cell, backgroundColor: q.tableHead, fontWeight: "600" },
      image: { marginTop: 10, marginBottom: 10 },
    },
    marks: {
      bold: { fontWeight: "600" },
      italic: { fontStyle: "italic" },
      strike: { textDecorationLine: "line-through" },
      underline: { textDecorationLine: "underline" },
      code: { fontFamily: QUIET_MONO, fontSize: 14, color: q.codeText, backgroundColor: q.codeBg, borderRadius: 4 },
      highlight: { backgroundColor: q.markBg, borderRadius: 3 },
      link: { color: q.accent, textDecorationLine: "underline" },
      math: { fontFamily: QUIET_SERIF, fontStyle: "italic", color: q.ink },
    },
    placeholder: { color: q.placeholder },
    caret: { backgroundColor: q.accent, width: 2 },
    selection: { backgroundColor: q.selection },
    listMarker: { color: q.caption },
    taskCheckbox: {
      width: 15,
      height: 15,
      top: 5,
      left: -22,
      borderWidth: 1.5,
      borderColor: q.caption,
      borderRadius: 4,
    },
  };
}

export function QuietEditor(props: {
  noteId: string;
  markdown: string;
  doc?: Record<string, unknown> | null;
  dark: boolean;
  onChange: (markdown: string, doc: Record<string, unknown>) => void;
  onDoc?: (doc: Record<string, unknown>) => void;
  onStats?: (stats: { chars: number; blocks: number }) => void;
}) {
  const q = () => quietPalette(props.dark);
  const slashMenu = signal<{ from: number; to: number; query: string; x: number; y: number } | null>(null);
  const slashIndex = signal(0);
  const handlePos = signal<{ x: number; y: number; block: QuietBlockLocation } | null>(null);
  let lastNoteId = "";
  let suppress = false;
  let lastQuery = "";

  const filteredSlash = () => {
    const raw = (slashMenu()?.query ?? "").trim().toLowerCase();
    if (!raw) return QUIET_SLASH_ALL;
    return QUIET_SLASH_ALL.filter((item) => {
      if (item.label.toLowerCase().includes(raw)) return true;
      if (item.desc.toLowerCase().includes(raw)) return true;
      if (item.kind.includes(raw)) return true;
      return item.keywords.some((k) => k.toLowerCase().includes(raw));
    });
  };

  function applySlash(item: QuietSlashItem) {
    const cur = slashMenu();
    slashMenu.set(null);
    if (cur) {
      editor.run(chain(setTextSelection(cur.from, cur.to), deleteSelection()));
    }
    switch (item.kind) {
      case "text":
        editor.run(setBlockType("paragraph", {}));
        break;
      case "h1":
      case "h2":
      case "h3":
      case "h4":
      case "h5":
        editor.run(setBlockType("heading", { level: Number(item.kind.slice(1)) }));
        break;
      case "ordered":
        editor.run(command("toggleOrderedList", {}));
        break;
      case "bullet":
        editor.run(command("toggleBulletList", {}));
        break;
      case "todo":
        editor.run(command("toggleTaskList", {}));
        break;
      case "code":
        editor.run(command("toggleCodeBlock", {}));
        break;
      case "quote":
        editor.run(command("toggleBlockquote", {}));
        break;
      case "callout":
        editor.run(chain(setBlockType("paragraph", {}), wrapIn("callout", { tone: "yellow" })));
        break;
      case "divider":
        editor.run(command("setHorizontalRule", {}));
        break;
      case "image":
        editor.run(insertContent({ type: "image", attrs: { src: PLACEHOLDER_IMAGE, alt: "插图" } }));
        break;
      case "figure":
        editor.run(
          insertContent({
            type: "figure",
            attrs: {
              title: "Hodgkin–Huxley equivalent circuit",
              caption: "Hodgkin–Huxley equivalent circuit and gating variables, engraved plate",
            },
          }),
        );
        break;
      case "table":
        editor.run(command("insertTable", { rows: 3, cols: 3, withHeaderRow: true }));
        break;
      case "formula":
        editor.run(insertContent({ type: "mathBlock", attrs: { tex: "E_X = (RT/zF) ln([X]_o/[X]_i)" } }));
        break;
    }
    editor.focus();
  }

  function convertBlock(kind: string) {
    const hp = handlePos();
    if (!hp) return;
    const b = hp.block;
    editor.run(setTextSelection(b.innerStart, b.innerStart));
    if (kind === "delete") {
      editor.run(chain(setNodeSelection(b.pos), deleteSelection()));
      handlePos.set(null);
      return;
    }
    if (kind === "text") {
      if (b.type === "callout") editor.run(command("lift", {}));
      else editor.run(setBlockType("paragraph", {}));
    } else if (kind === "h1" || kind === "h2" || kind === "h3" || kind === "h4" || kind === "h5") {
      editor.run(setBlockType("heading", { level: Number(kind.slice(1)) }));
    } else if (kind === "ordered") {
      editor.run(command("toggleOrderedList", {}));
    } else if (kind === "bullet") {
      editor.run(command("toggleBulletList", {}));
    } else if (kind === "todo") {
      editor.run(command("toggleTaskList", {}));
    } else if (kind === "quote") {
      editor.run(command("toggleBlockquote", {}));
    } else if (kind === "callout") {
      editor.run(chain(setBlockType("paragraph", {}), wrapIn("callout", { tone: "yellow" })));
    } else if (kind === "code") {
      editor.run(command("toggleCodeBlock", {}));
    } else if (kind === "divider") {
      editor.run(command("setHorizontalRule", {}));
    }
    editor.focus();
  }

  const editor = createRichEditor({
    extensions: createQuietExtensions(),
    markdown: props.markdown,
    plugins: [
      {
        key: "quiet-slash-keys",
        handleKeyDown: (_ed, key) => {
          if (key === "Escape" && slashMenu()) {
            slashMenu.set(null);
            return true;
          }
          if (!slashMenu()) return false;
          const items = filteredSlash();
          if (items.length === 0) return false;
          if (key === "ArrowDown") {
            slashIndex.set((slashIndex() + 1) % items.length);
            return true;
          }
          if (key === "ArrowUp") {
            slashIndex.set((slashIndex() - 1 + items.length) % items.length);
            return true;
          }
          if (key === "Enter") {
            applySlash(items[slashIndex() % items.length]);
            return true;
          }
          return false;
        },
      },
    ],
  });

  const refreshSuggestions = () => {
    const sel = editor.selection;
    if (sel.empty) {
      const slash = detectSlashQuery(editor.docJSON(), sel.head);
      if (slash) {
        const rect = editor.coordsAtPos(slash.from);
        if (slash.query !== lastQuery) {
          lastQuery = slash.query;
          slashIndex.set(0);
        }
        slashMenu.set({
          ...slash,
          x: Math.min(560, Math.max(16, rect?.x ?? 48)),
          y: Math.min(520, Math.max(24, (rect?.y ?? 48) + 28)),
        });
        return;
      }
    }
    lastQuery = "";
    slashMenu.set(null);
  };

  const refreshHandle = () => {
    const sel = editor.selection;
    const block = locateTopBlock(editor.docJSON(), sel.head);
    if (!block || block.type === "figure" || block.type === "mathBlock" || block.type === "horizontalRule" || block.type === "image" || block.type === "table") {
      handlePos.set(null);
      return;
    }
    try {
      const rect = editor.coordsAtPos(block.innerStart);
      if (!rect) {
        handlePos.set(null);
        return;
      }
      handlePos.set({ x: rect.x - 34, y: rect.y + 1, block });
    } catch {
      handlePos.set(null);
    }
  };

  effect(() => {
    const id = props.noteId;
    const md = props.markdown;
    const savedDoc = props.doc;
    if (id === lastNoteId) return;
    lastNoteId = id;
    suppress = true;
    try {
      if (savedDoc && Array.isArray(savedDoc.content)) {
        editor.setContent(savedDoc);
      } else {
        editor.setContent(md || "");
        const doc = editor.docJSON();
        const restored = restoreCustomBlocks(doc);
        const decorated = decorateMathInDoc(restored);
        if (JSON.stringify(decorated) !== JSON.stringify(doc)) {
          editor.setContent(decorated);
        }
      }
      props.onDoc?.(editor.docJSON());
    } finally {
      suppress = false;
    }
    slashMenu.set(null);
    handlePos.set(null);
    props.onStats?.({ chars: countQuietChars(md), blocks: (editor.docJSON().content as unknown[])?.length ?? 0 });
  });

  const handleChange = () => {
    refreshSuggestions();
    if (suppress) return;
    const md = editor.markdown();
    const doc = editor.docJSON();
    props.onChange(md, doc);
    props.onStats?.({
      chars: countQuietChars(md),
      blocks: (doc.content as unknown[])?.length ?? 0,
    });
  };

  const handleSelection = () => {
    refreshSuggestions();
    refreshHandle();
  };

  const palette = () => q();

  const tile = (item: QuietSlashItem, selected: boolean) => (
    <View
      role="button"
      accessibilityLabel={`插入 ${item.label}`}
      onPress={() => applySlash(item)}
      class="flex flex-col items-center gap-1 rounded-lg"
      style={{
        width: 56,
        paddingTop: 6,
        paddingBottom: 6,
        backgroundColor: selected ? palette().accentSoft : "transparent",
      }}
      hoverStyle={{ backgroundColor: palette().hover }}
    >
      <View
        class="items-center justify-center"
        style={{
          width: 28,
          height: 28,
          borderRadius: 7,
          backgroundColor: item.color + "1a",
        }}
      >
        {item.glyph ? (
          <Text style={{ fontSize: 11, fontWeight: "700", color: item.color }}>{item.glyph}</Text>
        ) : (
          <Icon name={item.icon} size={15} color={item.color} />
        )}
      </View>
      <Text style={{ fontSize: 11, lineHeight: 15, color: palette().ink, numberOfLines: 1 }}>{item.label}</Text>
    </View>
  );

  const row = (item: QuietSlashItem, selected: boolean) => (
    <View
      role="button"
      accessibilityLabel={`插入 ${item.label}`}
      onPress={() => applySlash(item)}
      class="flex flex-row items-center gap-2.5 rounded-lg"
      style={{
        paddingTop: 7,
        paddingBottom: 7,
        paddingLeft: 8,
        paddingRight: 8,
        backgroundColor: selected ? palette().accentSoft : "transparent",
      }}
      hoverStyle={{ backgroundColor: palette().hover }}
    >
      <View class="items-center justify-center" style={{ width: 26, height: 26, borderRadius: 7, backgroundColor: item.color + "1a" }}>
        <Icon name={item.icon} size={14} color={item.color} />
      </View>
      <View class="min-w-0 flex-1 flex-col">
        <Text style={{ fontSize: 13, lineHeight: 18, fontWeight: "500", color: palette().ink }}>{item.label}</Text>
        <Text style={{ fontSize: 11, lineHeight: 15, color: palette().caption }}>{item.desc}</Text>
      </View>
    </View>
  );

  return (
    <View class="relative min-h-0 min-w-0 flex-1">
      <MdxEditor
        sessionID={SESSION_ID}
        editor={editor}
        class="min-h-0 flex-1"
        placeholder="开始书写，或输入 / 插入一个块…"
        styles={quietStyles(palette())}
        onChange={handleChange}
        onSelectionChange={handleSelection}
        onBlur={() => handlePos.set(null)}
        nodeNames={["figure", "mathBlock"]}
        bubbleMenuPlacement="top"
        bubbleMenuOffset={10}
        renderNode={(name, attrs, pos) => {
          if (name === "figure") {
            return (
              <QuietFigure
                attrs={attrs}
                q={palette}
                onDelete={() => {
                  deleteNodeAt(SESSION_ID, pos);
                  handleChange();
                }}
              />
            );
          }
          if (name === "mathBlock") {
            return <QuietMathBlock attrs={attrs} q={palette} />;
          }
          return <View />;
        }}
        bubbleMenu={() => <QuietBubbleBar editor={editor} q={palette} />}
      />

      {handlePos() && !slashMenu() ? (
        <View class="absolute z-30" style={{ left: handlePos()!.x, top: handlePos()!.y }}>
          <Menu
            placement="right"
            align="start"
            popupClass="w-48"
            trigger={
              <Button size="icon-xs" variant="ghost" accessibilityLabel="块操作">
                <Icon name="grip" size={14} color={palette().placeholder} />
              </Button>
            }
          >
            <MenuItem onSelect={() => convertBlock("text")}>正文</MenuItem>
            <MenuItem onSelect={() => convertBlock("h1")}>一级标题</MenuItem>
            <MenuItem onSelect={() => convertBlock("h2")}>二级标题</MenuItem>
            <MenuItem onSelect={() => convertBlock("h3")}>三级标题</MenuItem>
            <MenuItem onSelect={() => convertBlock("bullet")}>无序列表</MenuItem>
            <MenuItem onSelect={() => convertBlock("ordered")}>有序列表</MenuItem>
            <MenuItem onSelect={() => convertBlock("todo")}>任务</MenuItem>
            <MenuItem onSelect={() => convertBlock("quote")}>引用</MenuItem>
            <MenuItem onSelect={() => convertBlock("callout")}>高亮块</MenuItem>
            <MenuItem onSelect={() => convertBlock("code")}>代码块</MenuItem>
            <MenuItem onSelect={() => convertBlock("divider")}>分隔线</MenuItem>
            <MenuSeparator />
            <MenuItem onSelect={() => convertBlock("delete")}>删除块</MenuItem>
          </Menu>
        </View>
      ) : null}

      {slashMenu() ? (
        <View
          class="absolute z-40 flex flex-col rounded-xl border p-2"
          style={{
            left: slashMenu()!.x,
            top: slashMenu()!.y,
            width: slashMenu()!.query ? 288 : 388,
            backgroundColor: palette().popover,
            borderColor: palette().line,
            boxShadow: palette().shadow,
          }}
        >
          {slashMenu()!.query ? (
            filteredSlash().length > 0 ? (
              filteredSlash().map((item, i) => row(item, i === slashIndex()))
            ) : (
              <Text style={{ fontSize: 12, color: palette().caption, padding: 10 }}>没有匹配的块</Text>
            )
          ) : (
            <View class="flex flex-col gap-2">
              <Text style={{ fontSize: 11, fontWeight: "600", color: palette().caption, paddingLeft: 6 }}>基础</Text>
              <View class="flex flex-row flex-wrap" style={{ gap: 2 }}>
                {QUIET_SLASH_BASIC.map((item, i) => tile(item, i === slashIndex()))}
              </View>
              <View style={{ height: 1, backgroundColor: palette().divider }} />
              <Text style={{ fontSize: 11, fontWeight: "600", color: palette().caption, paddingLeft: 6 }}>常用</Text>
              <View class="flex flex-col" style={{ gap: 1 }}>
                {QUIET_SLASH_COMMON.map((item, i) => row(item, QUIET_SLASH_BASIC.length + i === slashIndex()))}
              </View>
            </View>
          )}
        </View>
      ) : null}
    </View>
  );
}
