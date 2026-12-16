// [INPUT]: 依赖 nsgo/base 的 defineExtension/Mention/StarterKit/TableKit 与 ./types 的 BookChapter/AnnotationAnchor/QuizKind
// [OUTPUT]: 导出 MDX_NODE_NAMES、createMdxExtensions、chapterToMdx、chapterToFullMdx、splitTitleAndBodyMdx、parseMdxTagLine、mdxToDocJSON、docJSONToMdx、locateAnchorInDoc、detectSlashQuery、buildMdxTag、MDX_SLASH_BLOCKS
// [POS]: 受控 MDX 双轨编解码器与 RichEditor 扩展定义。把白名单声明式 JSX 标签与 ProseMirror DocJSON 无损互转，统一章节 H1 标题与正文为单画布 WYSIWYG 文档，并提供抗编辑偏移锚点定位与实时标签解析。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import { defineExtension, Mention, StarterKit, TableKit } from "nsgo/base";
import type { AnnotationAnchor, BookChapter, QuizKind } from "./types";

export const MDX_NODE_NAMES = [
  "voicePractice",
  "audioCard",
  "videoCard",
  "illustrationCard",
  "quizCard",
  "sourceRef",
  "calloutCard",
] as const;

export type MdxNodeName = (typeof MDX_NODE_NAMES)[number];

const TAG_TO_NODE: Record<string, MdxNodeName> = {
  VoicePractice: "voicePractice",
  AudioCard: "audioCard",
  VideoCard: "videoCard",
  Illustration: "illustrationCard",
  QuizCard: "quizCard",
  SourceRef: "sourceRef",
  Callout: "calloutCard",
};

const NODE_TO_TAG: Record<MdxNodeName, string> = {
  voicePractice: "VoicePractice",
  audioCard: "AudioCard",
  videoCard: "VideoCard",
  illustrationCard: "Illustration",
  quizCard: "QuizCard",
  sourceRef: "SourceRef",
  calloutCard: "Callout",
};

export interface MdxSlashItem {
  id: string;
  nodeType: MdxNodeName;
  label: string;
  icon: string;
  defaultAttrs: Record<string, string>;
}

export const MDX_SLASH_BLOCKS: MdxSlashItem[] = [
  {
    id: "voice",
    nodeType: "voicePractice",
    label: "口语跟读卡",
    icon: "mic",
    defaultAttrs: {
      prompt: "Could you walk me through the key takeaway of this section?",
      label: "口语跟读",
    },
  },
  {
    id: "audio",
    nodeType: "audioCard",
    label: "录音 / 音频卡",
    icon: "headphones",
    defaultAttrs: {
      title: "课堂精听录音",
      caption: "点击播放核心片段",
      duration: "01:30",
    },
  },
  {
    id: "video",
    nodeType: "videoCard",
    label: "视频片段卡",
    icon: "video",
    defaultAttrs: {
      title: "核心演示视频",
      caption: "关键机制可视化拆解",
      duration: "02:15",
    },
  },
  {
    id: "quiz",
    nodeType: "quizCard",
    label: "随堂测验卡",
    icon: "sparkles",
    defaultAttrs: {
      id: "qz-new",
      kind: "qa",
      question: "用一句话总结本节最关键的核心机制？",
      options: "",
      answer: "请结合原文关键结论作答",
      explanation: "主动回忆能显著提升 FSRS 记忆稳定性。",
    },
  },
  {
    id: "illustration",
    nodeType: "illustrationCard",
    label: "插画图板",
    icon: "image",
    defaultAttrs: {
      title: "概念结构图",
      caption: "辅助理解本节空间关系",
      colors: "#E7E9F5,#A8B4F0,#5566C9",
    },
  },
  {
    id: "callout",
    nodeType: "calloutCard",
    label: "要点提示框",
    icon: "lightbulb",
    defaultAttrs: {
      tone: "tip",
      title: "核心笔记",
      body: "记录这段内容里最值得复盘的洞察。",
    },
  },
];

function escapeAttr(val: unknown): string {
  return String(val ?? "")
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/\r?\n/g, " ");
}

function unescapeAttr(val: string): string {
  return val
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">");
}

export function buildMdxTag(tag: string, attrs: Record<string, unknown>): string {
  const parts: string[] = [];
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === null || v === "") continue;
    parts.push(`${k}="${escapeAttr(v)}"`);
  }
  return parts.length > 0 ? `<${tag} ${parts.join(" ")} />` : `<${tag} />`;
}

export function parseMdxTagLine(raw: string): { nodeType: MdxNodeName; attrs: Record<string, string> } | null {
  const trimmed = raw.trim();
  const m = /^<([A-Z][A-Za-z0-9]*)(\s+[\s\S]*?)?\s*\/>$/.exec(trimmed);
  if (!m) return null;
  const nodeType = TAG_TO_NODE[m[1]];
  if (!nodeType) return null;
  const attrs: Record<string, string> = {};
  const attrSrc = m[2] ?? "";
  const attrRe = /([a-zA-Z0-9_]+)="([^"]*)"/g;
  let am: RegExpExecArray | null;
  while ((am = attrRe.exec(attrSrc)) !== null) {
    attrs[am[1]] = unescapeAttr(am[2]);
  }
  return { nodeType, attrs };
}

export function hasMdxTags(content: string): boolean {
  return /<(VoicePractice|AudioCard|VideoCard|Illustration|QuizCard|SourceRef|Callout)\b/.test(content);
}

/** 将历史章节的 practicePrompt / media 无缝折叠为标准 MDX 文档源 */
export function chapterToMdx(chapter: BookChapter): string {
  const raw = chapter.content ?? "";
  if (hasMdxTags(raw)) return raw;
  const prefixBlocks: string[] = [];
  if (chapter.practicePrompt?.trim()) {
    prefixBlocks.push(buildMdxTag("VoicePractice", { prompt: chapter.practicePrompt.trim(), label: "口语跟读" }));
  }
  if (chapter.media && chapter.media.length > 0) {
    for (const m of chapter.media) {
      if (m.kind === "illustration") {
        prefixBlocks.push(
          buildMdxTag("Illustration", {
            title: m.title,
            caption: m.caption,
            colors: (m.colors ?? ["#E7E9F5", "#A8B4F0", "#5566C9"]).join(","),
          }),
        );
      } else if (m.kind === "video") {
        prefixBlocks.push(
          buildMdxTag("VideoCard", {
            title: m.title,
            caption: m.caption,
            duration: m.duration ?? "01:30",
          }),
        );
      } else {
        prefixBlocks.push(
          buildMdxTag("AudioCard", {
            title: m.title,
            caption: m.caption,
            duration: m.duration ?? "01:20",
          }),
        );
      }
    }
  }
  if (prefixBlocks.length === 0) return raw;
  return `${prefixBlocks.join("\n\n")}\n\n${raw}`.trim();
}

/** 将章节标题（H1）与正文合为一份完整单画布 MDX 文档 */
export function chapterToFullMdx(chapter: BookChapter): string {
  const body = chapterToMdx(chapter).trim();
  if (/^#\s+/.test(body)) return body;
  const title = chapter.title.trim() || "未命名章节";
  return body ? `# ${title}\n\n${body}` : `# ${title}`;
}

/** 从完整单画布 MDX 文档中拆出首行 H1 标题与正文，保持目录与正真实同步 */
export function splitTitleAndBodyMdx(
  fullMdx: string,
  fallbackTitle: string,
): { title: string; content: string } {
  const normalized = fullMdx.replace(/\r\n/g, "\n").trim();
  const match = /^#\s+([^\n]+)(?:\n+([\s\S]*))?$/.exec(normalized);
  if (match) {
    return {
      title: match[1].trim() || fallbackTitle,
      content: (match[2] ?? "").trim(),
    };
  }
  return { title: fallbackTitle, content: normalized };
}

export function createMdxExtensions() {
  const atomNode = (name: MdxNodeName, attrDefaults: Record<string, string>) => {
    const attrs: Record<string, { default: string }> = {};
    for (const [k, v] of Object.entries(attrDefaults)) {
      attrs[k] = { default: v };
    }
    return defineExtension({
      name,
      node: {
        group: "block",
        atom: true,
        attrs,
        leafText: (a: Record<string, unknown>) => String(a.title ?? a.question ?? a.prompt ?? name),
      },
    });
  };

  return [
    StarterKit({ levels: [1, 2, 3] }),
    TableKit({}),
    Mention({ char: "@", key: "cite" }),
    atomNode("voicePractice", { prompt: "", label: "口语跟读" }),
    atomNode("audioCard", { title: "", caption: "", duration: "01:30" }),
    atomNode("videoCard", { title: "", caption: "", duration: "02:00" }),
    atomNode("illustrationCard", { title: "", caption: "", colors: "#E7E9F5,#A8B4F0,#5566C9" }),
    atomNode("quizCard", { id: "", kind: "qa", question: "", options: "", answer: "", explanation: "" }),
    atomNode("sourceRef", { sourceId: "", title: "", excerpt: "" }),
    atomNode("calloutCard", { tone: "tip", title: "", body: "" }),
  ];
}

interface InlineNode {
  type: "text";
  text: string;
  marks?: { type: string }[];
}

function parseInlineMarkdown(line: string): InlineNode[] {
  const nodes: InlineNode[] = [];
  const tokenRe = /(\*\*[^*]+\*\*|==[^=]+==|`[^`]+`|\*[^*]+\*)/g;
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = tokenRe.exec(line)) !== null) {
    if (m.index > last) {
      nodes.push({ type: "text", text: line.slice(last, m.index) });
    }
    const tok = m[0];
    if (tok.startsWith("**") && tok.endsWith("**")) {
      nodes.push({ type: "text", text: tok.slice(2, -2), marks: [{ type: "bold" }] });
    } else if (tok.startsWith("==") && tok.endsWith("==")) {
      nodes.push({ type: "text", text: tok.slice(2, -2), marks: [{ type: "highlight" }] });
    } else if (tok.startsWith("`") && tok.endsWith("`")) {
      nodes.push({ type: "text", text: tok.slice(1, -1), marks: [{ type: "code" }] });
    } else if (tok.startsWith("*") && tok.endsWith("*")) {
      nodes.push({ type: "text", text: tok.slice(1, -1), marks: [{ type: "italic" }] });
    }
    last = m.index + tok.length;
  }
  if (last < line.length) {
    nodes.push({ type: "text", text: line.slice(last) });
  }
  return nodes;
}

function serializeInline(content?: Record<string, unknown>[]): string {
  if (!Array.isArray(content)) return "";
  return content
    .map((node) => {
      if (node.type === "hardBreak") return "\n";
      if (node.type === "mention") {
        const attrs = (node.attrs ?? {}) as Record<string, unknown>;
        return `@${String(attrs.label ?? attrs.id ?? "")}`;
      }
      if (node.type !== "text") return "";
      let text = String(node.text ?? "");
      const marks = Array.isArray(node.marks) ? (node.marks as { type: string }[]) : [];
      for (const mk of marks) {
        if (mk.type === "code") text = `\`${text}\``;
        else if (mk.type === "bold") text = `**${text}**`;
        else if (mk.type === "italic") text = `*${text}*`;
        else if (mk.type === "highlight") text = `==${text}==`;
      }
      return text;
    })
    .join("");
}

/** 受控 MDX 文本 -> ProseMirror/Tiptap DocJSON */
export function mdxToDocJSON(mdx: string): Record<string, unknown> {
  const lines = mdx.replace(/\r\n/g, "\n").split("\n");
  const blocks: Record<string, unknown>[] = [];
  let i = 0;

  while (i < lines.length) {
    const raw = lines[i];
    const trimmed = raw.trim();
    if (!trimmed) {
      i++;
      continue;
    }

    const jsxTag = parseMdxTagLine(trimmed);
    if (jsxTag) {
      blocks.push({ type: jsxTag.nodeType, attrs: jsxTag.attrs });
      i++;
      continue;
    }

    if (trimmed.startsWith("```")) {
      const lang = trimmed.slice(3).trim();
      const codeLines: string[] = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith("```")) {
        codeLines.push(lines[i]);
        i++;
      }
      i++;
      const codeText = codeLines.join("\n");
      blocks.push({
        type: "codeBlock",
        attrs: { language: lang || null },
        content: codeText ? [{ type: "text", text: codeText }] : [],
      });
      continue;
    }

    if (/^---+$/.test(trimmed)) {
      blocks.push({ type: "horizontalRule" });
      i++;
      continue;
    }

    const headingMatch = /^(#{1,3})\s+(.*)$/.exec(trimmed);
    if (headingMatch) {
      const level = headingMatch[1].length;
      const inline = parseInlineMarkdown(headingMatch[2]);
      blocks.push({ type: "heading", attrs: { level }, content: inline });
      i++;
      continue;
    }

    if (trimmed.startsWith("> ")) {
      const quoteParas: Record<string, unknown>[] = [];
      while (i < lines.length && lines[i].trim().startsWith("> ")) {
        const text = lines[i].trim().slice(2);
        quoteParas.push({ type: "paragraph", content: parseInlineMarkdown(text) });
        i++;
      }
      blocks.push({ type: "blockquote", content: quoteParas });
      continue;
    }

    if (trimmed.startsWith("- ") || trimmed.startsWith("* ")) {
      const items: Record<string, unknown>[] = [];
      while (i < lines.length && (lines[i].trim().startsWith("- ") || lines[i].trim().startsWith("* "))) {
        const text = lines[i].trim().slice(2);
        items.push({
          type: "listItem",
          content: [{ type: "paragraph", content: parseInlineMarkdown(text) }],
        });
        i++;
      }
      blocks.push({ type: "bulletList", content: items });
      continue;
    }

    if (/^\d+\.\s+/.test(trimmed)) {
      const items: Record<string, unknown>[] = [];
      while (i < lines.length && /^\d+\.\s+/.test(lines[i].trim())) {
        const text = lines[i].trim().replace(/^\d+\.\s+/, "");
        items.push({
          type: "listItem",
          content: [{ type: "paragraph", content: parseInlineMarkdown(text) }],
        });
        i++;
      }
      blocks.push({ type: "orderedList", attrs: { start: 1 }, content: items });
      continue;
    }

    const inline = parseInlineMarkdown(raw);
    blocks.push({ type: "paragraph", content: inline });
    i++;
  }

  if (blocks.length === 0) {
    blocks.push({ type: "paragraph" });
  }
  return { type: "doc", content: blocks };
}

function serializeBlock(node: Record<string, unknown>): string {
  const type = String(node.type ?? "");
  const attrs = (node.attrs ?? {}) as Record<string, unknown>;
  const content = (node.content ?? []) as Record<string, unknown>[];

  if (type in NODE_TO_TAG) {
    return buildMdxTag(NODE_TO_TAG[type as MdxNodeName], attrs);
  }
  if (type === "heading") {
    const level = Math.min(3, Math.max(1, Number(attrs.level ?? 2)));
    return `${"#".repeat(level)} ${serializeInline(content)}`;
  }
  if (type === "paragraph") {
    return serializeInline(content);
  }
  if (type === "blockquote") {
    return content
      .map((child) => serializeBlock(child))
      .filter(Boolean)
      .map((line) => `> ${line}`)
      .join("\n");
  }
  if (type === "bulletList") {
    return content
      .map((item) => {
        const inner = ((item.content ?? []) as Record<string, unknown>[])
          .map((c) => serializeBlock(c))
          .join(" ");
        return `- ${inner}`;
      })
      .join("\n");
  }
  if (type === "orderedList") {
    return content
      .map((item, idx) => {
        const inner = ((item.content ?? []) as Record<string, unknown>[])
          .map((c) => serializeBlock(c))
          .join(" ");
        return `${idx + 1}. ${inner}`;
      })
      .join("\n");
  }
  if (type === "codeBlock") {
    const lang = attrs.language ? String(attrs.language) : "";
    return `\`\`\`${lang}\n${serializeInline(content)}\n\`\`\``;
  }
  if (type === "horizontalRule") {
    return "---";
  }
  return serializeInline(content);
}

/** ProseMirror/Tiptap DocJSON -> 标准受控 MDX 文本 */
export function docJSONToMdx(doc: Record<string, unknown>): string {
  const blocks = Array.isArray(doc?.content) ? (doc.content as Record<string, unknown>[]) : [];
  return blocks
    .map((b) => serializeBlock(b))
    .filter((s, idx, arr) => s.length > 0 || (idx > 0 && idx < arr.length - 1))
    .join("\n\n");
}

interface TextSegment {
  text: string;
  startPos: number;
}

function collectTextSegments(node: Record<string, unknown>, basePos: number, out: TextSegment[]): number {
  const type = String(node.type ?? "");
  if (type === "text") {
    const t = String(node.text ?? "");
    out.push({ text: t, startPos: basePos });
    return basePos + t.length;
  }
  if (type === "hardBreak" || type === "horizontalRule" || type in NODE_TO_TAG) {
    return basePos + 1;
  }
  let pos = type === "doc" ? basePos : basePos + 1;
  const children = Array.isArray(node.content) ? (node.content as Record<string, unknown>[]) : [];
  for (const child of children) {
    pos = collectTextSegments(child, pos, out);
  }
  return type === "doc" ? pos : pos + 1;
}

/** 在 ProseMirror 文档中用 TextQuoteSelector（prefix+quote+suffix）精确定位批注范围 */
export function locateAnchorInDoc(
  doc: Record<string, unknown>,
  anchor: AnnotationAnchor,
): { from: number; to: number } | null {
  const segments: TextSegment[] = [];
  collectTextSegments(doc, 0, segments);
  if (segments.length === 0) return null;

  let full = "";
  const charToPos: number[] = [];
  for (const seg of segments) {
    for (let k = 0; k < seg.text.length; k++) {
      full += seg.text[k];
      charToPos.push(seg.startPos + k);
    }
    full += "\n";
    charToPos.push(seg.startPos + seg.text.length);
  }

  const quote = anchor.quote.trim();
  if (!quote) return null;

  let matchIdx = -1;
  if (anchor.prefix || anchor.suffix) {
    const needle = `${anchor.prefix ?? ""}${quote}${anchor.suffix ?? ""}`;
    const compositeIdx = full.indexOf(needle);
    if (compositeIdx >= 0) {
      matchIdx = compositeIdx + (anchor.prefix?.length ?? 0);
    }
  }
  if (matchIdx < 0) {
    matchIdx = full.indexOf(quote);
  }
  if (matchIdx < 0 && quote.length > 12) {
    matchIdx = full.indexOf(quote.slice(0, 12));
  }
  if (matchIdx < 0) return null;

  const endCharIdx = Math.min(charToPos.length - 1, matchIdx + quote.length - 1);
  const from = charToPos[matchIdx];
  const to = charToPos[endCharIdx] + 1;
  if (from >= to) return null;
  return { from, to };
}

/** 根据 ProseMirror 起止位置提取选区原文与前后指纹 */
export function extractSelectionAnchor(
  doc: Record<string, unknown>,
  from: number,
  to: number,
): AnnotationAnchor | null {
  if (to <= from) return null;
  const segments: TextSegment[] = [];
  collectTextSegments(doc, 0, segments);
  let full = "";
  let startChar = -1;
  let endChar = -1;

  for (const seg of segments) {
    for (let k = 0; k < seg.text.length; k++) {
      const p = seg.startPos + k;
      if (p >= from && startChar < 0) startChar = full.length;
      full += seg.text[k];
      if (p < to) endChar = full.length;
    }
    full += " ";
  }

  if (startChar < 0 || endChar <= startChar) return null;
  const quote = full.slice(startChar, endChar).trim();
  if (!quote) return null;
  const prefix = full.slice(Math.max(0, startChar - 16), startChar).trim();
  const suffix = full.slice(endChar, Math.min(full.length, endChar + 16)).trim();
  return { quote, prefix, suffix, from, to };
}

/** 检测光标前是否处于行内斜杠指令（/xxx）状态，返回区间与查询词 */
export function detectSlashQuery(
  doc: Record<string, unknown>,
  head: number,
): { from: number; to: number; query: string } | null {
  const segments: TextSegment[] = [];
  collectTextSegments(doc, 0, segments);
  for (const seg of segments) {
    const segEnd = seg.startPos + seg.text.length;
    if (head >= seg.startPos && head <= segEnd) {
      const before = seg.text.slice(0, head - seg.startPos);
      const m = /(?:^|\s)\/([^\s/]{0,20})$/.exec(before);
      if (!m) return null;
      const query = m[1] ?? "";
      const slashOffset = before.lastIndexOf("/");
      if (slashOffset < 0) return null;
      return { from: seg.startPos + slashOffset, to: head, query };
    }
  }
  return null;
}

/** 构造测验 MDX 卡片节点 */
export function quizToMdxNode(input: {
  id: string;
  kind: QuizKind;
  question: string;
  options?: string[];
  answer: string;
  explanation?: string;
}): Record<string, unknown> {
  return {
    type: "quizCard",
    attrs: {
      id: input.id,
      kind: input.kind,
      question: input.question,
      options: (input.options ?? []).join("|"),
      answer: input.answer,
      explanation: input.explanation ?? "",
    },
  };
}
