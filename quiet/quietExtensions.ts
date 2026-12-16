// [INPUT]: 依赖 nsgo/base 的 StarterKit/TableKit/defineExtension，依赖 ./quietTheme 的斜杠图标色
// [OUTPUT]: 导出 createQuietExtensions、decorateMathInDoc、locateTopBlock、headingsFromMarkdown、countQuietChars、QUIET_SLASH_BASIC/QUIET_SLASH_COMMON/QUIET_SLASH_ALL
// [POS]: quiet/ 复刻页的编辑内核扩展层。补齐 callout 块、math 行内标记、mathBlock 与 figure 原子块，并提供块定位、目录与字数的纯函数。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { defineExtension, StarterKit, TableKit } from "nsgo/base";
import {
  QUIET_BLUE,
  QUIET_GREEN,
  QUIET_INDIGO,
  QUIET_NEUTRAL,
  QUIET_ORANGE,
  QUIET_TEAL,
  QUIET_YELLOW,
} from "./quietTheme";

export interface QuietSlashItem {
  kind: string;
  label: string;
  desc: string;
  keywords: string[];
  icon: string;
  glyph?: string;
  color: string;
  group: "basic" | "common";
}

export const QUIET_SLASH_BASIC: QuietSlashItem[] = [
  { kind: "text", label: "文本", desc: "正文段落", keywords: ["正文", "文字", "text", "zhengwen", "wenben"], icon: "type", color: QUIET_BLUE, group: "basic" },
  { kind: "h1", label: "一级标题", desc: "大标题", keywords: ["标题1", "heading1", "h1", "yijibiaoti", "yjbt"], icon: "heading", glyph: "H1", color: QUIET_BLUE, group: "basic" },
  { kind: "h2", label: "二级标题", desc: "中标题", keywords: ["标题2", "heading2", "h2", "erjibiaoti", "ejbt"], icon: "heading", glyph: "H2", color: QUIET_BLUE, group: "basic" },
  { kind: "h3", label: "三级标题", desc: "小标题", keywords: ["标题3", "heading3", "h3", "sanjibiaoti", "sjbt"], icon: "heading", glyph: "H3", color: QUIET_BLUE, group: "basic" },
  { kind: "h4", label: "四级标题", desc: "小节标题", keywords: ["标题4", "heading4", "h4"], icon: "heading", glyph: "H4", color: QUIET_BLUE, group: "basic" },
  { kind: "h5", label: "五级标题", desc: "细目标题", keywords: ["标题5", "heading5", "h5"], icon: "heading", glyph: "H5", color: QUIET_BLUE, group: "basic" },
  { kind: "ordered", label: "有序列表", desc: "编号列表", keywords: ["numbered", "ordered", "list", "youxuliebiao", "yxlb"], icon: "list-ordered", color: QUIET_INDIGO, group: "basic" },
  { kind: "bullet", label: "无序列表", desc: "圆点列表", keywords: ["bullet", "unordered", "list", "wuxuliebiao", "wxlb"], icon: "list", color: QUIET_INDIGO, group: "basic" },
  { kind: "todo", label: "任务", desc: "待办清单", keywords: ["todo", "renwu", "rw", "task"], icon: "list-checks", color: QUIET_INDIGO, group: "basic" },
  { kind: "code", label: "代码块", desc: "等宽代码", keywords: ["code", "daimakuai", "dmk"], icon: "braces", color: QUIET_GREEN, group: "basic" },
  { kind: "quote", label: "引用", desc: "左侧竖线", keywords: ["quote", "yinyong", "yy", "cite"], icon: "quote", color: QUIET_BLUE, group: "basic" },
  { kind: "callout", label: "高亮块", desc: "浅色提示框", keywords: ["callout", "gaoliangkuai", "glk", "highlight"], icon: "lightbulb", color: QUIET_ORANGE, group: "basic" },
  { kind: "divider", label: "分隔线", desc: "水平分隔", keywords: ["divider", "fengexian", "fgx", "line"], icon: "separator-horizontal", color: QUIET_ORANGE, group: "basic" },
];

export const QUIET_SLASH_COMMON: QuietSlashItem[] = [
  { kind: "image", label: "图片", desc: "插图占位", keywords: ["image", "tupian", "tp"], icon: "image", color: QUIET_YELLOW, group: "common" },
  { kind: "figure", label: "图版", desc: "论文式图版", keywords: ["figure", "plate", "tuban", "tb"], icon: "presentation", color: QUIET_ORANGE, group: "common" },
  { kind: "table", label: "表格", desc: "三行三列表格", keywords: ["table", "biaoge", "bg"], icon: "table", color: QUIET_TEAL, group: "common" },
  { kind: "formula", label: "公式", desc: "居中公式块", keywords: ["formula", "equation", "math", "gongshi", "gs", "latex"], icon: "sigma", color: QUIET_NEUTRAL, group: "common" },
];

export const QUIET_SLASH_ALL: QuietSlashItem[] = [...QUIET_SLASH_BASIC, ...QUIET_SLASH_COMMON];

export function createQuietExtensions() {
  return [
    StarterKit({
      levels: [1, 2, 3, 4, 5, 6],
      history: { depth: 300 },
    }),
    TableKit({ cellMinWidth: 80 }),
    defineExtension({
      name: "math",
      mark: {},
      addInputRules: () => [{ find: /\$([^$\n]+)\$$/, type: "mark" }],
    }),
    defineExtension({
      name: "callout",
      node: {
        content: "paragraph+",
        group: "block",
        defining: true,
        attrs: { tone: { default: "yellow" } },
      },
    }),
    defineExtension({
      name: "mathBlock",
      node: {
        group: "block",
        atom: true,
        attrs: { tex: { default: "E = mc²" } },
        leafText: (attrs: Record<string, unknown>) => `$$${String(attrs.tex ?? "")}$$`,
      },
    }),
    defineExtension({
      name: "figure",
      node: {
        group: "block",
        atom: true,
        attrs: {
          title: { default: "Hodgkin–Huxley equivalent circuit" },
          caption: { default: "Hodgkin–Huxley equivalent circuit and gating variables, engraved plate" },
        },
        leafText: (attrs: Record<string, unknown>) => `[figure] ${String(attrs.title ?? "")} | ${String(attrs.caption ?? "")}`,
      },
    }),
  ];
}

function splitMathText(text: string, marks: { type: string }[] | undefined, out: Record<string, unknown>[]): boolean {
  const hasMath = Array.isArray(marks) && marks.some((m) => m.type === "math");
  if (hasMath) {
    out.push({ type: "text", text, ...(marks ? { marks } : {}) });
    return false;
  }
  const re = /\$([^$\n]+)\$/g;
  let last = 0;
  let changed = false;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    if (m.index > last) {
      out.push({ type: "text", text: text.slice(last, m.index), ...(marks ? { marks } : {}) });
    }
    const nextMarks = [...(marks ?? []), { type: "math" }];
    out.push({ type: "text", text: m[1], marks: nextMarks });
    last = m.index + m[0].length;
    changed = true;
  }
  if (!changed) {
    out.push({ type: "text", text, ...(marks ? { marks } : {}) });
    return false;
  }
  if (last < text.length) {
    out.push({ type: "text", text: text.slice(last), ...(marks ? { marks } : {}) });
  }
  return true;
}

function decorateNode(node: Record<string, unknown>): boolean {
  const content = Array.isArray(node.content) ? (node.content as Record<string, unknown>[]) : null;
  if (!content) return false;
  let changed = false;
  const next: Record<string, unknown>[] = [];
  for (const child of content) {
    if (child.type === "text" && typeof child.text === "string" && child.text.includes("$")) {
      const marks = Array.isArray(child.marks) ? (child.marks as { type: string }[]) : undefined;
      if (splitMathText(child.text, marks, next)) changed = true;
      continue;
    }
    if (decorateNode(child)) changed = true;
    next.push(child);
  }
  if (changed) node.content = next;
  return changed;
}

/** 把 GFM 文本里的 $...$ 片段标成 math 行内标记，供初始文档加载时使用 */
export function decorateMathInDoc(doc: Record<string, unknown>): Record<string, unknown> {
  const copy = JSON.parse(JSON.stringify(doc)) as Record<string, unknown>;
  decorateNode(copy);
  return copy;
}

/** 把 Markdown 往返用的 [figure] 与 $$…$$ 段落还原成 figure / mathBlock 原子块 */
export function restoreCustomBlocks(doc: Record<string, unknown>): Record<string, unknown> {
  const copy = JSON.parse(JSON.stringify(doc)) as Record<string, unknown>;
  const blocks = Array.isArray(copy.content) ? (copy.content as Record<string, unknown>[]) : [];
  let changed = false;
  const next: Record<string, unknown>[] = [];
  for (const block of blocks) {
    if (block.type === "paragraph" && Array.isArray(block.content) && block.content.length === 1) {
      const only = block.content[0] as Record<string, unknown>;
      if (only.type === "text" && typeof only.text === "string") {
        const text = only.text.trim();
        const fig = /^\[figure\]\s*(.*?)(?:\s*\|\s*(.*))?$/.exec(text);
        if (fig) {
          changed = true;
          next.push({
            type: "figure",
            attrs: { title: fig[1] || "Figure", caption: fig[2] || fig[1] || "Figure" },
          });
          continue;
        }
        const callout = /^\[callout\]\s*([\s\S]+)$/.exec(text);
        if (callout) {
          changed = true;
          next.push({
            type: "callout",
            attrs: { tone: "yellow" },
            content: [{ type: "paragraph", content: [{ type: "text", text: callout[1].trim() }] }],
          });
          continue;
        }
        const math = /^\$\$([\s\S]+)\$\$$/.exec(text);
        if (math) {
          changed = true;
          next.push({ type: "mathBlock", attrs: { tex: math[1].trim() } });
          continue;
        }
      }
    }
    next.push(block);
  }
  if (changed) copy.content = next;
  return copy;
}

function nodeSize(node: Record<string, unknown>): number {
  const type = String(node.type ?? "");
  if (type === "text") return String(node.text ?? "").length;
  if (type === "hardBreak") return 1;
  const content = Array.isArray(node.content) ? (node.content as Record<string, unknown>[]) : [];
  if (content.length === 0) return 1;
  let inner = 0;
  for (const child of content) inner += nodeSize(child);
  return inner + 2;
}

export interface QuietBlockLocation {
  index: number;
  type: string;
  attrs: Record<string, unknown>;
  pos: number;
  innerStart: number;
  innerEnd: number;
  size: number;
}

/** 在 ProseMirror 文档中定位光标所在的顶层块及其起止位置 */
export function locateTopBlock(doc: Record<string, unknown>, head: number): QuietBlockLocation | null {
  const blocks = Array.isArray(doc.content) ? (doc.content as Record<string, unknown>[]) : [];
  let pos = 0;
  for (let i = 0; i < blocks.length; i++) {
    const block = blocks[i];
    const size = nodeSize(block);
    const innerSize = Math.max(0, size - 2);
    if (head >= pos && head < pos + size) {
      return {
        index: i,
        type: String(block.type ?? "paragraph"),
        attrs: (block.attrs ?? {}) as Record<string, unknown>,
        pos,
        innerStart: pos + 1,
        innerEnd: pos + 1 + innerSize,
        size,
      };
    }
    pos += size;
  }
  const last = blocks.length - 1;
  if (last >= 0) {
    let start = 0;
    for (let i = 0; i < last; i++) start += nodeSize(blocks[i]);
    const size = nodeSize(blocks[last]);
    return {
      index: last,
      type: String(blocks[last].type ?? "paragraph"),
      attrs: (blocks[last].attrs ?? {}) as Record<string, unknown>,
      pos: start,
      innerStart: start + 1,
      innerEnd: start + 1 + Math.max(0, size - 2),
      size,
    };
  }
  return null;
}

export interface QuietHeading {
  level: number;
  text: string;
  line: number;
}

export function headingsFromMarkdown(markdown: string): QuietHeading[] {
  const out: QuietHeading[] = [];
  const lines = markdown.replace(/\r\n/g, "\n").split("\n");
  let inCode = false;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (line.startsWith("```")) {
      inCode = !inCode;
      continue;
    }
    if (inCode) continue;
    const m = /^(#{1,6})\s+(.+)$/.exec(line);
    if (m) out.push({ level: m[1].length, text: m[2].trim(), line: i });
  }
  return out;
}

export function countQuietChars(markdown: string): number {
  const plain = markdown
    .replace(/```[\s\S]*?```/g, "")
    .replace(/\$[^$\n]+\$/g, "")
    .replace(/[#>*`\-\[\]\(\)|]/g, "")
    .replace(/\s+/g, "");
  return plain.length;
}
