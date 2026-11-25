// 套件 · 图表 —— Mermaid 原生绘制引擎（解析 + 布局）。
//
// NSH 没有 SVG，只有 `<Canvas>` 与 `Path2D`（铁律 7）；但常见 Mermaid 图不需要
// 浏览器布局引擎：把源码解析成图模型，再算出一串绘制图元（矩形 / 折线 / 贝塞尔 /
// 文本 / 箭头），由 `kit-diagram.tsx` 的 Canvas 逐条重放即可。
//
// 覆盖范围（其余图类型返回 null，调用方回落源码）：
// - `flowchart` / `graph`：方向 TB/TD/BT/LR/RL、节点形状、带标签/虚线/粗线连线、
//   `subgraph` 分组框；
// - `sequenceDiagram`：参与者、消息（实线/虚线、实心/空心箭头、叉号）、Note、
//   `loop` / `alt` / `opt` 等块框、`autonumber`；
// - `pie`：扇区 + 图例。
//
// 模块不依赖 `nsh`：文本宽度由调用方注入 `Measure`（画布里就是 `ctx.measureText`），
// 所以解析与布局可以在 headless 测试里直接跑。坐标是「自然尺寸」，渲染方按容器
// 等比缩放到画布。

export type FlowDirection = "TB" | "BT" | "LR" | "RL";

export type NodeShape =
	| "rect"
	| "round"
	| "stadium"
	| "circle"
	| "diamond"
	| "hexagon"
	| "subroutine"
	| "database";

export type EdgeStyle = "solid" | "dashed" | "thick";

export interface NodeStyle {
	fill?: string;
	stroke?: string;
	color?: string;
	strokeWidth?: number;
	dash?: number[];
}

export interface FlowNode {
	id: string;
	label: string;
	shape: NodeShape;
	className?: string;
}

export interface FlowEdge {
	from: string;
	to: string;
	label: string;
	style: EdgeStyle;
	arrow: boolean;
}

export interface FlowGroup {
	id: string;
	title: string;
	members: string[];
}

export interface FlowModel {
	kind: "flow";
	direction: FlowDirection;
	nodes: FlowNode[];
	edges: FlowEdge[];
	groups: FlowGroup[];
	classes?: Record<string, NodeStyle>;
	styles?: Record<string, NodeStyle>;
}

export interface SequenceActor {
	id: string;
	label: string;
}

export type SequenceArrow = "filled" | "open" | "cross";

export type SequenceItem =
	| {
			kind: "message";
			from: string;
			to: string;
			text: string;
			dashed: boolean;
			arrow: SequenceArrow;
			number: number | null;
	  }
	| {
			kind: "note";
			side: "over" | "left" | "right";
			actors: string[];
			text: string;
	  };

export interface SequenceBlock {
	label: string;
	/** 块内首条 item 的下标。 */
	start: number;
	/** 块内末条 item 的下标（空块为 -1）。 */
	end: number;
}

export interface SequenceModel {
	kind: "sequence";
	title: string;
	actors: SequenceActor[];
	items: SequenceItem[];
	blocks: SequenceBlock[];
}

export interface PieSlice {
	label: string;
	value: number;
}

export interface PieModel {
	kind: "pie";
	title: string;
	showData: boolean;
	slices: PieSlice[];
}

export type MermaidModel = FlowModel | SequenceModel | PieModel;

/** 文本宽度（点）：由调用方按当前字体测量。 */
export type Measure = (text: string, size: number, weight: string) => number;

export interface DiagramPalette {
	fg: string;
	muted: string;
	border: string;
	surface: string;
	surfaceAlt: string;
	accent: string;
	accentSoft: string;
	onAccent: string;
	groupFill: string;
	groupBorder: string;
	series: string[];
}

export type DiagramPrim =
	| {
			k: "rect";
			x: number;
			y: number;
			w: number;
			h: number;
			r: number;
			fill?: string;
			stroke?: string;
			lw?: number;
			dash?: number[];
	  }
	| {
			k: "ellipse";
			x: number;
			y: number;
			rx: number;
			ry: number;
			fill?: string;
			stroke?: string;
			lw?: number;
	  }
	| {
			k: "poly";
			points: [number, number][];
			fill?: string;
			stroke?: string;
			lw?: number;
			closed?: boolean;
	  }
	| {
			k: "path";
			d: string;
			fill?: string;
			stroke?: string;
			lw?: number;
			dash?: number[];
	  }
	| {
			k: "line";
			x1: number;
			y1: number;
			x2: number;
			y2: number;
			stroke: string;
			lw?: number;
			dash?: number[];
	  }
	| {
			k: "text";
			x: number;
			y: number;
			text: string;
			size: number;
			weight: string;
			color: string;
			align: "left" | "center" | "right";
	  }
	| { k: "arrow"; x: number; y: number; angle: number; size: number; color: string }
	| { k: "slice"; x: number; y: number; r: number; a0: number; a1: number; fill: string };

export interface DiagramLayout {
	width: number;
	height: number;
	prims: DiagramPrim[];
}

// ---------------------------------------------------------------------------
// 解析
// ---------------------------------------------------------------------------

const ID_RE = /^[A-Za-z_\u4e00-\u9fff][\w\u4e00-\u9fff.-]*/;

/** 去掉行尾 `%%` 注释（Mermaid 的注释是整行，这里宽容处理行尾）。 */
function stripComment(line: string): string {
	const index = line.indexOf("%%");
	return index >= 0 ? line.slice(0, index) : line;
}

function cleanLabel(raw: string): string {
	let text = raw.trim();
	if (text.startsWith('"') && text.endsWith('"') && text.length >= 2) text = text.slice(1, -1);
	return text.trim();
}

/**
 * Mermaid 源码 → 图模型。不认识的图类型（classDiagram / gantt / …）返回 null，
 * 由调用方回落源码显示，不猜、不硬画。
 */
export function parseMermaidSource(code: string): MermaidModel | null {
	const lines = code.replace(/\r\n?/g, "\n").split("\n");
	const headIndex = lines.findIndex((line) => {
		const trimmed = line.trim();
		return trimmed !== "" && !trimmed.startsWith("%%");
	});
	if (headIndex < 0) return null;
	const head = lines[headIndex].trim();
	if (/^(?:flowchart|graph)\b/i.test(head)) return parseFlow(lines, headIndex);
	if (/^sequenceDiagram\b/i.test(head)) return parseSequence(lines, headIndex);
	if (/^pie\b/i.test(head)) return parsePie(lines, headIndex);
	return null;
}

interface Endpoint {
	id: string;
	label: string | null;
	shape: NodeShape | null;
	className: string | null;
	end: number;
}

const SHAPE_OPENERS: { open: string; close: string; shape: NodeShape }[] = [
	{ open: "((", close: "))", shape: "circle" },
	{ open: "[[", close: "]]", shape: "subroutine" },
	{ open: "([", close: "])", shape: "stadium" },
	{ open: "[(", close: ")]", shape: "database" },
	{ open: "{{", close: "}}", shape: "hexagon" },
	{ open: "[", close: "]", shape: "rect" },
	{ open: "(", close: ")", shape: "round" },
	{ open: "{", close: "}", shape: "diamond" },
	{ open: ">", close: "]", shape: "rect" },
];

function readShape(source: string, start: number): { label: string; shape: NodeShape; end: number } | null {
	for (const opener of SHAPE_OPENERS) {
		if (!source.startsWith(opener.open, start)) continue;
		const closeAt = source.indexOf(opener.close, start + opener.open.length);
		if (closeAt < 0) continue;
		const label = source.slice(start + opener.open.length, closeAt);
		return { label: cleanLabel(label), shape: opener.shape, end: closeAt + opener.close.length };
	}
	return null;
}

function readEndpoint(source: string, start: number): Endpoint | null {
	let i = start;
	while (i < source.length && /\s/.test(source[i])) i++;
	const match = ID_RE.exec(source.slice(i));
	if (!match) return null;
	const id = match[0];
	i += id.length;
	let className: string | null = null;
	const preClass = /^:::([\w-]+)/.exec(source.slice(i));
	if (preClass) {
		className = preClass[1];
		i += preClass[0].length;
	}
	let j = i;
	while (j < source.length && /\s/.test(source[j])) j++;
	const shape = readShape(source, j);
	if (!shape) return { id, label: null, shape: null, className, end: i };
	let end = shape.end;
	const postClass = /^:::([\w-]+)/.exec(source.slice(end));
	if (postClass) {
		className = postClass[1];
		end += postClass[0].length;
	}
	return { id, label: shape.label, shape: shape.shape, className, end };
}

function parseStyleProps(raw: string): NodeStyle {
	const style: NodeStyle = {};
	for (const part of raw.split(",")) {
		const colon = part.indexOf(":");
		if (colon < 0) continue;
		const key = part.slice(0, colon).trim().toLowerCase();
		const value = part.slice(colon + 1).trim();
		if (value === "") continue;
		if (key === "fill") style.fill = value;
		else if (key === "stroke") style.stroke = value;
		else if (key === "color") style.color = value;
		else if (key === "stroke-width") {
			const parsed = Number.parseFloat(value.replace(/px$/i, ""));
			if (Number.isFinite(parsed) && parsed > 0) style.strokeWidth = parsed;
		} else if (key === "stroke-dasharray") {
			const nums = value
				.split(/[\s,]+/)
				.map((n) => Number.parseFloat(n))
				.filter((n) => Number.isFinite(n) && n > 0);
			if (nums.length > 0) style.dash = nums;
		}
	}
	return style;
}

interface EdgeToken {
	style: EdgeStyle;
	arrow: boolean;
	label: string;
	end: number;
}

const EDGE_OPS: [string, EdgeStyle, boolean][] = [
	["<-->", "solid", true],
	["-.->", "dashed", true],
	["-.-", "dashed", false],
	["==>", "thick", true],
	["===", "thick", false],
	["-->", "solid", true],
	["---", "solid", false],
	["--x", "solid", true],
	["--o", "solid", true],
	["~~~", "solid", false],
];

function readEdge(source: string, start: number): EdgeToken | null {
	let i = start;
	while (i < source.length && /\s/.test(source[i])) i++;
	// `A -- 文字 --> B`：标签写在箭头中间。
	const labelFirst = /^--\s+([^>\n]+?)\s+(-->|---)/.exec(source.slice(i));
	if (labelFirst) {
		return {
			style: "solid",
			arrow: labelFirst[2] === "-->",
			label: cleanLabel(labelFirst[1]),
			end: i + labelFirst[0].length,
		};
	}
	for (const [op, style, arrow] of EDGE_OPS) {
		if (!source.startsWith(op, i)) continue;
		let end = i + op.length;
		const label = /^\s*\|([^|]*)\|/.exec(source.slice(end));
		if (label) end += label[0].length;
		return { style, arrow, label: label ? cleanLabel(label[1]) : "", end };
	}
	return null;
}

function parseFlow(lines: string[], headIndex: number): FlowModel | null {
	const head = lines[headIndex].trim();
	const directionMatch = /^(?:flowchart|graph)\s*(TB|TD|BT|LR|RL)?/i.exec(head);
	const rawDirection = (directionMatch?.[1] ?? "TB").toUpperCase();
	const direction: FlowDirection =
		rawDirection === "TD" ? "TB" : rawDirection === "BT" || rawDirection === "LR" || rawDirection === "RL" ? rawDirection : "TB";

	const nodes = new Map<string, FlowNode>();
	const order: string[] = [];
	const edges: FlowEdge[] = [];
	const groups: FlowGroup[] = [];
	const groupStack: FlowGroup[] = [];
	const classes: Record<string, NodeStyle> = {};
	const styles: Record<string, NodeStyle> = {};
	const pendingClasses = new Map<string, string>();

	const ensureNode = (endpoint: Endpoint, group: FlowGroup | null) => {
		const existing = nodes.get(endpoint.id);
		if (!existing) {
			const node: FlowNode = {
				id: endpoint.id,
				label: endpoint.label ?? endpoint.id,
				shape: endpoint.shape ?? "rect",
				...(endpoint.className ? { className: endpoint.className } : {}),
			};
			nodes.set(node.id, node);
			order.push(node.id);
			if (group && !group.members.includes(node.id)) group.members.push(node.id);
			return;
		}
		if (endpoint.label !== null && endpoint.label !== "") existing.label = endpoint.label;
		if (endpoint.shape !== null) existing.shape = endpoint.shape;
		if (endpoint.className !== null) existing.className = endpoint.className;
		if (group && !group.members.includes(existing.id)) group.members.push(existing.id);
	};

	const parseStatement = (statement: string, group: FlowGroup | null) => {
		const first = readEndpoint(statement, 0);
		if (!first) return;
		ensureNode(first, group);
		let previous = first;
		let cursor = first.end;
		while (cursor < statement.length) {
			const edge = readEdge(statement, cursor);
			if (!edge) break;
			cursor = edge.end;
			const next = readEndpoint(statement, cursor);
			if (!next) break;
			ensureNode(next, group);
			edges.push({
				from: previous.id,
				to: next.id,
				label: edge.label,
				style: edge.style,
				arrow: edge.arrow,
			});
			previous = next;
			cursor = next.end;
		}
	};

	for (let index = headIndex + 1; index < lines.length; index++) {
		const line = stripComment(lines[index]).trim();
		if (line === "") continue;
		const group = groupStack.length > 0 ? groupStack[groupStack.length - 1] : null;
		if (/^end$/i.test(line)) {
			groupStack.pop();
			continue;
		}
		const subgraph = /^subgraph\s+(.+)$/i.exec(line);
		if (subgraph) {
			const spec = subgraph[1].trim();
			const named = /^([\w\u4e00-\u9fff.-]+)\s*\[(.*)\]$/.exec(spec);
			const groupId = named ? named[1] : cleanLabel(spec);
			const title = named ? cleanLabel(named[2]) : groupId;
			const next: FlowGroup = { id: groupId, title, members: [] };
			groups.push(next);
			groupStack.push(next);
			continue;
		}
		const classDef = /^classDef\s+([\w-]+)\s+(.+)$/i.exec(line);
		if (classDef) {
			classes[classDef[1]] = { ...(classes[classDef[1]] ?? {}), ...parseStyleProps(classDef[2].replace(/;$/, "")) };
			continue;
		}
		const classAssign = /^class\s+([^\s]+)\s+([\w-]+)\s*;?$/i.exec(line);
		if (classAssign) {
			for (const id of classAssign[1].split(",").map((s) => s.trim()).filter(Boolean)) {
				pendingClasses.set(id, classAssign[2]);
			}
			continue;
		}
		const nodeStyle = /^style\s+([\w\u4e00-\u9fff.-]+)\s+(.+)$/i.exec(line);
		if (nodeStyle) {
			styles[nodeStyle[1]] = { ...(styles[nodeStyle[1]] ?? {}), ...parseStyleProps(nodeStyle[2].replace(/;$/, "")) };
			continue;
		}
		if (/^(?:linkStyle|click|direction|accTitle|accDescr)\b/i.test(line)) continue;
		for (const statement of line.split(";")) {
			const text = statement.trim();
			if (text !== "") parseStatement(text, group);
		}
	}

	if (nodes.size === 0) return null;
	for (const [id, className] of pendingClasses) {
		const node = nodes.get(id);
		if (node && !node.className) node.className = className;
	}
	return {
		kind: "flow",
		direction,
		nodes: order.map((id) => nodes.get(id) as FlowNode),
		edges,
		groups: groups.filter((group) => group.members.length > 0),
		classes,
		styles,
	};
}

function parseSequence(lines: string[], headIndex: number): SequenceModel | null {
	const actors: SequenceActor[] = [];
	const actorIndex = new Map<string, SequenceActor>();
	const items: SequenceItem[] = [];
	const blocks: SequenceBlock[] = [];
	const stack: { kind: string; label: string; start: number }[] = [];
	let title = "";
	let autonumber = false;
	let counter = 0;

	const ensureActor = (id: string, label?: string) => {
		let actor = actorIndex.get(id);
		if (!actor) {
			actor = { id, label: label ?? id };
			actorIndex.set(id, actor);
			actors.push(actor);
			return actor;
		}
		if (label && actor.label === actor.id) actor.label = label;
		return actor;
	};

	for (let index = headIndex + 1; index < lines.length; index++) {
		const line = stripComment(lines[index]).trim();
		if (line === "") continue;
		if (/^autonumber\b/i.test(line)) {
			autonumber = true;
			continue;
		}
		if (/^title\s+/i.test(line)) {
			title = line.replace(/^title\s+/i, "").trim();
			continue;
		}
		if (/^(?:accTitle|accDescr|activate|deactivate|destroy|create|box|end box)\b/i.test(line)) continue;

		const participant = /^(participant|actor)\s+(\S+)(?:\s+as\s+(.+))?$/i.exec(line);
		if (participant) {
			ensureActor(participant[2], participant[3]?.trim());
			continue;
		}
		const note = /^note\s+(left of|right of|over)\s+([^:]+):\s*(.+)$/i.exec(line);
		if (note) {
			const side = note[1].toLowerCase();
			const ids = note[2]
				.split(",")
				.map((entry) => entry.trim())
				.filter(Boolean);
			for (const id of ids) ensureActor(id);
			items.push({
				kind: "note",
				side: side === "over" ? "over" : side === "left of" ? "left" : "right",
				actors: ids,
				text: note[3].trim(),
			});
			continue;
		}
		const block = /^(loop|alt|opt|par|critical|break|rect)\b\s*(.*)$/i.exec(line);
		if (block) {
			stack.push({ kind: block[1].toLowerCase(), label: block[2].trim(), start: items.length });
			continue;
		}
		if (/^end$/i.test(line)) {
			const open = stack.pop();
			if (open) {
				blocks.push({
					label: open.label === "" ? open.kind : `${open.kind} ${open.label}`,
					start: open.start,
					end: items.length - 1,
				});
			}
			continue;
		}
		if (/^(else|and)\b/i.test(line)) continue;

		const message =
			/^([\w.\u4e00-\u9fff-]+)\s*(-->>|->>|->|-->|--x|-x|--\)|-\))\s*(?:[+-]\s*)?([\w.\u4e00-\u9fff-]+)\s*:\s*(.*)$/.exec(
				line,
			);
		if (message) {
			ensureActor(message[1]);
			ensureActor(message[3]);
			if (autonumber) counter += 1;
			const arrow: SequenceArrow = message[2].endsWith("x") ? "cross" : message[2].endsWith(")") ? "open" : message[2].endsWith(">>") ? "filled" : "open";
			items.push({
				kind: "message",
				from: message[1],
				to: message[3],
				text: message[4].trim(),
				dashed: message[2].startsWith("--"),
				arrow,
				number: autonumber ? counter : null,
			});
		}
	}

	if (items.length === 0) return null;
	return { kind: "sequence", title, actors, items, blocks };
}

function parsePie(lines: string[], headIndex: number): PieModel | null {
	const head = lines[headIndex].trim();
	let title = /title\s+(.+)$/i.exec(head)?.[1]?.trim() ?? "";
	const showData = /\bshowData\b/.test(head);
	const slices: PieSlice[] = [];
	for (let index = headIndex + 1; index < lines.length; index++) {
		const line = stripComment(lines[index]).trim();
		if (line === "") continue;
		if (title === "") {
			const ownTitle = /^title\s+(.+)$/i.exec(line);
			if (ownTitle) {
				title = ownTitle[1].trim();
				continue;
			}
		}
		const slice = /^(?:"([^"]*)"|([^:\s][^:]*?))\s*:\s*([+-]?\d+(?:\.\d+)?)\s*$/.exec(line);
		if (!slice) continue;
		const value = Number(slice[3]);
		if (!Number.isFinite(value) || value < 0) continue;
		slices.push({ label: cleanLabel(slice[1] ?? slice[2] ?? ""), value });
	}
	if (slices.length === 0) return null;
	return { kind: "pie", title, showData, slices };
}

// ---------------------------------------------------------------------------
// 文本折行
// ---------------------------------------------------------------------------

/** 按宽度折行（CJK / 拉丁都按字符推进，优先在空格处断开）。 */
export function wrapDiagramText(text: string, maxWidth: number, size: number, weight: string, measure: Measure): string[] {
	const limit = Math.max(24, maxWidth);
	const source = text.length > 600 ? `${text.slice(0, 600)}…` : text;
	const out: string[] = [];
	for (const rawLine of source.replace(/<br\s*\/?>/gi, "\n").split("\n")) {
		const line = rawLine.trim();
		if (line === "") {
			out.push("");
			continue;
		}
		if (measure(line, size, weight) <= limit) {
			out.push(line);
			continue;
		}
		let rest = line;
		while (rest !== "" && out.length < 12) {
			if (measure(rest, size, weight) <= limit) {
				out.push(rest);
				break;
			}
			let cut = 1;
			let lastSpace = -1;
			for (let i = 1; i <= rest.length; i++) {
				if (measure(rest.slice(0, i), size, weight) > limit) break;
				cut = i;
				if (rest[i - 1] === " ") lastSpace = i;
			}
			if (lastSpace > 0) cut = lastSpace;
			out.push(rest.slice(0, cut).trimEnd());
			rest = rest.slice(cut).trimStart();
		}
	}
	return out.length > 0 ? out : [""];
}

// ---------------------------------------------------------------------------
// 布局：flowchart
// ---------------------------------------------------------------------------

const NODE_FONT = 13;
const NODE_LINE = 19;
const NODE_PAD_X = 14;
const NODE_PAD_Y = 10;
const LABEL_MAX = 220;
const DIAGRAM_PAD = 28;

interface GroupTheme {
	groupFill: string;
	groupBorder: string;
	titleColor: string;
	nodeFill: string;
	nodeStroke: string;
}

/** 分组与节点配色：高辨识度柔和色系，浅色/深色主题均清晰可读。 */
const GROUP_THEMES: GroupTheme[] = [
	{ groupFill: "rgba(59, 130, 246, 0.08)", groupBorder: "rgba(59, 130, 246, 0.38)", titleColor: "#2563eb", nodeFill: "rgba(59, 130, 246, 0.12)", nodeStroke: "#3b82f6" },
	{ groupFill: "rgba(16, 185, 129, 0.08)", groupBorder: "rgba(16, 185, 129, 0.38)", titleColor: "#059669", nodeFill: "rgba(16, 185, 129, 0.12)", nodeStroke: "#10b981" },
	{ groupFill: "rgba(139, 92, 246, 0.08)", groupBorder: "rgba(139, 92, 246, 0.38)", titleColor: "#7c3aed", nodeFill: "rgba(139, 92, 246, 0.12)", nodeStroke: "#8b5cf6" },
	{ groupFill: "rgba(245, 158, 11, 0.08)", groupBorder: "rgba(245, 158, 11, 0.42)", titleColor: "#d97706", nodeFill: "rgba(245, 158, 11, 0.13)", nodeStroke: "#f59e0b" },
	{ groupFill: "rgba(244, 63, 94, 0.08)", groupBorder: "rgba(244, 63, 94, 0.38)", titleColor: "#e11d48", nodeFill: "rgba(244, 63, 94, 0.12)", nodeStroke: "#f43f5e" },
	{ groupFill: "rgba(6, 182, 212, 0.08)", groupBorder: "rgba(6, 182, 212, 0.38)", titleColor: "#0891b2", nodeFill: "rgba(6, 182, 212, 0.12)", nodeStroke: "#06b6d4" },
];

const SHAPE_STYLES: Partial<Record<NodeShape, { fill: string; stroke: string }>> = {
	diamond: { fill: "rgba(245, 158, 11, 0.14)", stroke: "#f59e0b" },
	database: { fill: "rgba(6, 182, 212, 0.14)", stroke: "#06b6d4" },
	stadium: { fill: "rgba(59, 130, 246, 0.14)", stroke: "#3b82f6" },
	hexagon: { fill: "rgba(139, 92, 246, 0.14)", stroke: "#8b5cf6" },
	circle: { fill: "rgba(244, 63, 94, 0.14)", stroke: "#f43f5e" },
	subroutine: { fill: "rgba(99, 102, 241, 0.12)", stroke: "#6366f1" },
};

interface MeasuredNode extends FlowNode {
	lines: string[];
	w: number;
	h: number;
}

function layoutFlow(model: FlowModel, measure: Measure, palette: DiagramPalette): DiagramLayout {
	const PAD = DIAGRAM_PAD;
	const nodes: MeasuredNode[] = model.nodes.map((node) => {
		const lines = wrapDiagramText(node.label === "" ? node.id : node.label, LABEL_MAX, NODE_FONT, "500", measure);
		let w = 0;
		for (const line of lines) w = Math.max(w, measure(line, NODE_FONT, "500"));
		w += NODE_PAD_X * 2;
		let h = lines.length * NODE_LINE + NODE_PAD_Y * 2;
		if (node.shape === "diamond") {
			w += 34;
			h += 20;
		}
		if (node.shape === "circle") {
			const side = Math.max(w, h) + 12;
			w = side;
			h = side;
		}
		if (node.shape === "hexagon") w += 22;
		if (node.shape === "database") h += 10;
		return { ...node, lines, w: Math.max(66, w), h: Math.max(38, h) };
	});

	const indexOf = new Map<string, number>();
	nodes.forEach((node, index) => indexOf.set(node.id, index));

	const edges = model.edges.filter((edge) => indexOf.has(edge.from) && indexOf.has(edge.to));

	// 反向边（DFS 回边）不参与分层，避免环把层级推到天上。
	const colors = new Array<number>(nodes.length).fill(0);
	const backEdges = new Set<FlowEdge>();
	const edgeFrom: FlowEdge[][] = nodes.map(() => []);
	for (const edge of edges) edgeFrom[indexOf.get(edge.from) as number].push(edge);
	const visit = (node: number) => {
		colors[node] = 1;
		for (const edge of edgeFrom[node]) {
			const next = indexOf.get(edge.to) as number;
			if (next === node) continue;
			if (colors[next] === 1) backEdges.add(edge);
			else if (colors[next] === 0) visit(next);
		}
		colors[node] = 2;
	};
	nodes.forEach((_, node) => {
		if (colors[node] === 0) visit(node);
	});

	// 最长路径分层（Kahn 拓扑序）。
	const rank = new Array<number>(nodes.length).fill(0);
	const indegree = new Array<number>(nodes.length).fill(0);
	const outgoing: number[][] = nodes.map(() => []);
	for (const edge of edges) {
		if (backEdges.has(edge)) continue;
		const from = indexOf.get(edge.from) as number;
		const to = indexOf.get(edge.to) as number;
		if (from === to) continue;
		outgoing[from].push(to);
		indegree[to] += 1;
	}
	const queue: number[] = [];
	nodes.forEach((_, node) => {
		if (indegree[node] === 0) queue.push(node);
	});
	while (queue.length > 0) {
		const node = queue.shift() as number;
		for (const next of outgoing[node]) {
			rank[next] = Math.max(rank[next], rank[node] + 1);
			indegree[next] -= 1;
			if (indegree[next] === 0) queue.push(next);
		}
	}

	// 每层内的顺序：按声明序起步，再用相邻层重心做几轮排序减少交叉。
	const rows: number[][] = [];
	nodes.forEach((_, node) => {
		const row = rows[rank[node]] ?? (rows[rank[node]] = []);
		row.push(node);
	});
	// 层级可能跳号（如只存在 0 → 2），补空行避免稀疏数组出现洞。
	for (let index = 0; index < rows.length; index++) {
		if (!rows[index]) rows[index] = [];
	}
	const neighboursIn = (node: number, row: number) => {
		const result: number[] = [];
		for (const edge of edges) {
			if (backEdges.has(edge)) continue;
			const from = indexOf.get(edge.from) as number;
			const to = indexOf.get(edge.to) as number;
			if (rank[from] === row && rank[to] === row + 1 && to === node) result.push(from);
			if (rank[to] === row && rank[from] === row - 1 && from === node) result.push(to);
		}
		return result;
	};
	const sortByBarycenter = (row: number, reference: number[]) => {
		const positions = new Map<number, number>();
		reference.forEach((id, position) => positions.set(id, position));
		const before = rows[row].slice();
		const weight = new Map<number, number>();
		for (const node of before) {
			const near = neighboursIn(node, row).filter((id) => positions.has(id));
			weight.set(node, near.length > 0 ? near.reduce((sum, id) => sum + (positions.get(id) as number), 0) / near.length : before.indexOf(node));
		}
		rows[row].sort((a, b) => (weight.get(a) as number) - (weight.get(b) as number));
	};
	for (let pass = 0; pass < 3; pass++) {
		for (let row = 1; row < rows.length; row++) sortByBarycenter(row, rows[row - 1]);
		for (let row = rows.length - 2; row >= 0; row--) sortByBarycenter(row, rows[row + 1]);
	}

	const vertical = model.direction === "TB" || model.direction === "BT";
	const alongSize = (node: MeasuredNode) => (vertical ? node.h : node.w);
	const acrossSize = (node: MeasuredNode) => (vertical ? node.w : node.h);

	const rankGap = 62;
	const nodeGap = 28;
	const posA = new Map<number, number>();
	const posB = new Map<number, number>();
	let acrossTotal = 0;
	let alongCursor = 0;
	for (const row of rows) {
		let rowAcross = 0;
		let rowAlong = 0;
		for (const node of row) {
			rowAcross += acrossSize(nodes[node]);
			rowAlong = Math.max(rowAlong, alongSize(nodes[node]));
		}
		rowAcross += nodeGap * (row.length - 1);
		acrossTotal = Math.max(acrossTotal, rowAcross);
		let across = -rowAcross / 2;
		for (const node of row) {
			posA.set(node, alongCursor + (rowAlong - alongSize(nodes[node])) / 2);
			posB.set(node, across);
			across += acrossSize(nodes[node]) + nodeGap;
		}
		alongCursor += rowAlong + rankGap;
	}
	const totalA = Math.max(0, alongCursor - rankGap);
	for (const [node, value] of posB) posB.set(node, value + acrossTotal / 2);

	const width = (vertical ? acrossTotal : totalA) + PAD * 2;
	const height = (vertical ? totalA : acrossTotal) + PAD * 2;

	const point = (a: number, b: number): [number, number] => {
		switch (model.direction) {
			case "BT":
				return [b + PAD, totalA - a + PAD];
			case "LR":
				return [a + PAD, b + PAD];
			case "RL":
				return [totalA - a + PAD, b + PAD];
			default:
				return [b + PAD, a + PAD];
		}
	};
	const rectAt = (a: number, b: number, along: number, across: number) => {
		const [x0, y0] = point(a, b);
		const [x1, y1] = point(a + along, b + across);
		return { x: Math.min(x0, x1), y: Math.min(y0, y1), w: Math.abs(x1 - x0), h: Math.abs(y1 - y0) };
	};
	const nodeRect = (node: number) => {
		const measured = nodes[node];
		return rectAt(posA.get(node) as number, posB.get(node) as number, alongSize(measured), acrossSize(measured));
	};

	const prims: DiagramPrim[] = [];
	const nodeGroupTheme = new Map<number, GroupTheme>();

	// 1. 分组框（按组分配多色主题，在连线与节点之下）
	model.groups.forEach((group, groupIndex) => {
		const members = group.members.map((id) => indexOf.get(id)).filter((value): value is number => value !== undefined);
		if (members.length === 0) return;
		const theme = GROUP_THEMES[groupIndex % GROUP_THEMES.length];
		for (const member of members) {
			if (!nodeGroupTheme.has(member)) nodeGroupTheme.set(member, theme);
		}
		let a0 = Number.POSITIVE_INFINITY;
		let a1 = Number.NEGATIVE_INFINITY;
		let b0 = Number.POSITIVE_INFINITY;
		let b1 = Number.NEGATIVE_INFINITY;
		for (const node of members) {
			const a = posA.get(node) as number;
			const b = posB.get(node) as number;
			a0 = Math.min(a0, a);
			a1 = Math.max(a1, a + alongSize(nodes[node]));
			b0 = Math.min(b0, b);
			b1 = Math.max(b1, b + acrossSize(nodes[node]));
		}
		const frame = rectAt(a0 - 16, b0 - 16, a1 - a0 + 32, b1 - b0 + 32);
		const headerExtra = 14;
		const boxY = Math.max(4, frame.y - headerExtra);
		const boxH = frame.h + (frame.y - boxY);
		prims.push({
			k: "rect",
			x: frame.x,
			y: boxY,
			w: frame.w,
			h: boxH,
			r: 12,
			fill: theme.groupFill,
			stroke: theme.groupBorder,
			lw: 1.2,
		});
		prims.push({
			k: "text",
			x: frame.x + 12,
			y: boxY + 13,
			text: group.title,
			size: 11,
			weight: "600",
			color: theme.titleColor,
			align: "left",
		});
	});

	// 2. 连线（统一使用直线 / 正交 90° 折线，清晰利落）
	const arrowSize = 9;
	const pushEdgeLabel = (text: string, x: number, y: number) => {
		if (text === "") return;
		const w = measure(text, 11, "500") + 12;
		const h = 18;
		prims.push({
			k: "rect",
			x: x - w / 2,
			y: y - h / 2,
			w,
			h,
			r: 6,
			fill: palette.surface,
			stroke: palette.border,
			lw: 1,
		});
		prims.push({
			k: "text",
			x,
			y,
			text,
			size: 11,
			weight: "500",
			color: palette.fg,
			align: "center",
		});
	};

	for (const edge of edges) {
		const from = indexOf.get(edge.from) as number;
		const to = indexOf.get(edge.to) as number;
		const dash = edge.style === "dashed" ? [5, 4] : undefined;
		const lw = edge.style === "thick" ? 2.4 : 1.5;
		const strokeColor = edge.style === "thick" ? palette.accent : palette.muted;

		if (from === to) {
			// 自环：直角矩形折线绕出再回到节点。
			const a = posA.get(from) as number;
			const b = posB.get(from) as number;
			const along = alongSize(nodes[from]);
			const across = acrossSize(nodes[from]);
			const p0 = point(a + along, b + across * 0.3);
			const p1 = point(a + along + 26, b + across * 0.3);
			const p2 = point(a + along + 26, b + across * 0.7);
			const p3 = point(a + along, b + across * 0.7);
			prims.push({
				k: "path",
				d: `M ${p0[0]} ${p0[1]} L ${p1[0]} ${p1[1]} L ${p2[0]} ${p2[1]} L ${p3[0]} ${p3[1]}`,
				stroke: strokeColor,
				lw,
				dash,
			});
			if (edge.arrow) {
				prims.push({
					k: "arrow",
					x: p3[0],
					y: p3[1],
					angle: Math.atan2(p3[1] - p2[1], p3[0] - p2[0]),
					size: arrowSize,
					color: strokeColor,
				});
			}
			pushEdgeLabel(edge.label, (p1[0] + p2[0]) / 2, (p1[1] + p2[1]) / 2);
			continue;
		}

		const rowFrom = rank[from];
		const rowTo = rank[to];
		const aFrom = posA.get(from) as number;
		const bFrom = posB.get(from) as number;
		const aTo = posA.get(to) as number;
		const bTo = posB.get(to) as number;
		const alongFrom = alongSize(nodes[from]);
		const alongTo = alongSize(nodes[to]);
		const acrossFrom = acrossSize(nodes[from]);
		const acrossTo = acrossSize(nodes[to]);

		if (rowFrom === rowTo) {
			// 同层：相邻直接水平直线连接；跨节点走正交 90° 桥接线。
			const row = rows[rowFrom];
			const idxFrom = row.indexOf(from);
			const idxTo = row.indexOf(to);
			const goingRight = bTo >= bFrom;
			if (Math.abs(idxFrom - idxTo) === 1) {
				const p0 = point(aFrom + alongFrom / 2, goingRight ? bFrom + acrossFrom : bFrom);
				const p1 = point(aTo + alongTo / 2, goingRight ? bTo : bTo + acrossTo);
				prims.push({
					k: "path",
					d: `M ${p0[0]} ${p0[1]} L ${p1[0]} ${p1[1]}`,
					stroke: strokeColor,
					lw,
					dash,
				});
				if (edge.arrow) {
					prims.push({
						k: "arrow",
						x: p1[0],
						y: p1[1],
						angle: Math.atan2(p1[1] - p0[1], p1[0] - p0[0]),
						size: arrowSize,
						color: strokeColor,
					});
				}
				pushEdgeLabel(edge.label, (p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2);
			} else {
				const bridgeA = Math.max(aFrom + alongFrom, aTo + alongTo) + 18;
				const p0 = point(aFrom + alongFrom, bFrom + acrossFrom / 2);
				const p1 = point(bridgeA, bFrom + acrossFrom / 2);
				const p2 = point(bridgeA, bTo + acrossTo / 2);
				const p3 = point(aTo + alongTo, bTo + acrossTo / 2);
				prims.push({
					k: "path",
					d: `M ${p0[0]} ${p0[1]} L ${p1[0]} ${p1[1]} L ${p2[0]} ${p2[1]} L ${p3[0]} ${p3[1]}`,
					stroke: strokeColor,
					lw,
					dash,
				});
				if (edge.arrow) {
					prims.push({
						k: "arrow",
						x: p3[0],
						y: p3[1],
						angle: Math.atan2(p3[1] - p2[1], p3[0] - p2[0]),
						size: arrowSize,
						color: strokeColor,
					});
				}
				pushEdgeLabel(edge.label, (p1[0] + p2[0]) / 2, (p1[1] + p2[1]) / 2);
			}
			continue;
		}

		const forward = rowFrom < rowTo;
		const startA = forward ? aFrom + alongFrom : aFrom;
		const startB = bFrom + acrossFrom / 2;
		const endA = forward ? aTo : aTo + alongTo;
		const endB = bTo + acrossTo / 2;

		if (Math.abs(endB - startB) < 2) {
			// 垂直/水平对齐：单段纯直线。
			const p0 = point(startA, startB);
			const p1 = point(endA, endB);
			prims.push({
				k: "path",
				d: `M ${p0[0]} ${p0[1]} L ${p1[0]} ${p1[1]}`,
				stroke: strokeColor,
				lw,
				dash,
			});
			if (edge.arrow) {
				prims.push({
					k: "arrow",
					x: p1[0],
					y: p1[1],
					angle: Math.atan2(p1[1] - p0[1], p1[0] - p0[0]),
					size: arrowSize,
					color: strokeColor,
				});
			}
			pushEdgeLabel(edge.label, (p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2);
		} else {
			// 跨列：三段正交 90° 直线折线。
			const midA = (startA + endA) / 2;
			const p0 = point(startA, startB);
			const p1 = point(midA, startB);
			const p2 = point(midA, endB);
			const p3 = point(endA, endB);
			prims.push({
				k: "path",
				d: `M ${p0[0]} ${p0[1]} L ${p1[0]} ${p1[1]} L ${p2[0]} ${p2[1]} L ${p3[0]} ${p3[1]}`,
				stroke: strokeColor,
				lw,
				dash,
			});
			if (edge.arrow) {
				prims.push({
					k: "arrow",
					x: p3[0],
					y: p3[1],
					angle: Math.atan2(p3[1] - p2[1], p3[0] - p2[0]),
					size: arrowSize,
					color: strokeColor,
				});
			}
			pushEdgeLabel(edge.label, (p1[0] + p2[0]) / 2, (p1[1] + p2[1]) / 2);
		}
	}

	// 3. 节点（样式优先级：style > classDef > 分组色 > 形状默认色 > 主题默认）
	for (let node = 0; node < nodes.length; node++) {
		const measured = nodes[node];
		const rect = nodeRect(node);
		const cx = rect.x + rect.w / 2;
		const cy = rect.y + rect.h / 2;

		const groupTheme = nodeGroupTheme.get(node);
		const shapeTheme = SHAPE_STYLES[measured.shape];
		const classStyle = measured.className ? model.classes?.[measured.className] : undefined;
		const directStyle = model.styles?.[measured.id];

		const nodeFill = directStyle?.fill ?? classStyle?.fill ?? groupTheme?.nodeFill ?? shapeTheme?.fill ?? palette.surfaceAlt;
		const nodeStroke = directStyle?.stroke ?? classStyle?.stroke ?? groupTheme?.nodeStroke ?? shapeTheme?.stroke ?? palette.border;
		const nodeTextColor = directStyle?.color ?? classStyle?.color ?? palette.fg;
		const nodeLw = directStyle?.strokeWidth ?? classStyle?.strokeWidth ?? 1.5;
		const nodeDash = directStyle?.dash ?? classStyle?.dash;

		if (measured.shape === "circle") {
			prims.push({
				k: "ellipse",
				x: cx,
				y: cy,
				rx: rect.w / 2,
				ry: rect.h / 2,
				fill: nodeFill,
				stroke: nodeStroke,
				lw: nodeLw,
			});
		} else if (measured.shape === "diamond") {
			prims.push({
				k: "poly",
				points: [
					[cx, rect.y],
					[rect.x + rect.w, cy],
					[cx, rect.y + rect.h],
					[rect.x, cy],
				],
				fill: nodeFill,
				stroke: nodeStroke,
				lw: nodeLw,
			});
		} else if (measured.shape === "hexagon") {
			const cut = 14;
			prims.push({
				k: "poly",
				points: [
					[rect.x + cut, rect.y],
					[rect.x + rect.w - cut, rect.y],
					[rect.x + rect.w, cy],
					[rect.x + rect.w - cut, rect.y + rect.h],
					[rect.x + cut, rect.y + rect.h],
					[rect.x, cy],
				],
				fill: nodeFill,
				stroke: nodeStroke,
				lw: nodeLw,
			});
		} else {
			const radius = measured.shape === "round" ? 12 : measured.shape === "stadium" ? rect.h / 2 : measured.shape === "subroutine" ? 4 : 8;
			prims.push({
				k: "rect",
				x: rect.x,
				y: rect.y,
				w: rect.w,
				h: rect.h,
				r: radius,
				fill: nodeFill,
				stroke: nodeStroke,
				lw: nodeLw,
				dash: nodeDash,
			});
			if (measured.shape === "subroutine") {
				prims.push({
					k: "line",
					x1: rect.x + 8,
					y1: rect.y,
					x2: rect.x + 8,
					y2: rect.y + rect.h,
					stroke: nodeStroke,
					lw: 1.2,
				});
				prims.push({
					k: "line",
					x1: rect.x + rect.w - 8,
					y1: rect.y,
					x2: rect.x + rect.w - 8,
					y2: rect.y + rect.h,
					stroke: nodeStroke,
					lw: 1.2,
				});
			}
			if (measured.shape === "database") {
				prims.push({
					k: "ellipse",
					x: cx,
					y: rect.y + 7,
					rx: rect.w / 2 - 0.6,
					ry: 7,
					fill: nodeFill,
					stroke: nodeStroke,
					lw: nodeLw,
				});
			}
		}
		const textOffsetY = measured.shape === "database" ? 4 : 0;
		for (let line = 0; line < measured.lines.length; line++) {
			prims.push({
				k: "text",
				x: cx,
				y: cy + textOffsetY - ((measured.lines.length - 1) * NODE_LINE) / 2 + line * NODE_LINE,
				text: measured.lines[line],
				size: NODE_FONT,
				weight: "500",
				color: nodeTextColor,
				align: "center",
			});
		}
	}

	return { width, height, prims };
}

// ---------------------------------------------------------------------------
// 布局：sequenceDiagram
// ---------------------------------------------------------------------------

function layoutSequence(model: SequenceModel, measure: Measure, palette: DiagramPalette): DiagramLayout {
	const PAD = DIAGRAM_PAD;
	const BOX_H = 32;
	const ROW = 46;
	const NOTE_LINE = 16;
	const ACTOR_GAP = 34;
	const prims: DiagramPrim[] = [];

	const widths = model.actors.map((actor) => Math.max(96, measure(actor.label, 12, "600") + 30));
	const centers: number[] = [];
	let cursor = PAD;
	for (let index = 0; index < model.actors.length; index++) {
		centers.push(cursor + widths[index] / 2);
		cursor += widths[index] + ACTOR_GAP;
	}
	const width = cursor - ACTOR_GAP + PAD;

	const titleHeight = model.title === "" ? 0 : 26;
	if (model.title !== "") {
		prims.push({
			k: "text",
			x: width / 2,
			y: PAD + 10,
			text: model.title,
			size: 13,
			weight: "600",
			color: palette.fg,
			align: "center",
		});
	}
	const top = PAD + titleHeight;

	const actorBox = (actorIndex: number, y: number) => {
		const w = widths[actorIndex];
		const x = centers[actorIndex] - w / 2;
		prims.push({
			k: "rect",
			x,
			y,
			w,
			h: BOX_H,
			r: 6,
			fill: palette.surfaceAlt,
			stroke: palette.border,
			lw: 1.2,
		});
		prims.push({
			k: "text",
			x: centers[actorIndex],
			y: y + BOX_H / 2,
			text: model.actors[actorIndex].label,
			size: 12,
			weight: "600",
			color: palette.fg,
			align: "center",
		});
	};
	model.actors.forEach((_, index) => actorBox(index, top));

	const actorIndex = new Map<string, number>();
	model.actors.forEach((actor, index) => actorIndex.set(actor.id, index));

	const lifelineTop = top + BOX_H;
	const itemY: number[] = [];
	const noteLines: string[][] = [];
	let y = lifelineTop + 30;
	for (const item of model.items) {
		if (item.kind === "message") {
			itemY.push(y);
			y += ROW;
			continue;
		}
		const first = actorIndex.get(item.actors[0]) ?? 0;
		const last = actorIndex.get(item.actors[item.actors.length - 1]) ?? first;
		const available = item.side === "over" ? Math.abs(centers[last] - centers[first]) + widths[first] : 170;
		const lines = wrapDiagramText(item.text, Math.min(260, Math.max(120, available)), 12, "400", measure);
		noteLines.push(lines);
		itemY.push(y);
		y += lines.length * NOTE_LINE + 28;
	}
	const footerY = y + 10;
	const height = footerY + BOX_H + PAD;

	// 生命线（虚线）在消息之前画。
	for (let index = 0; index < model.actors.length; index++) {
		prims.push({
			k: "line",
			x1: centers[index],
			y1: lifelineTop,
			x2: centers[index],
			y2: footerY,
			stroke: palette.border,
			lw: 1,
			dash: [4, 5],
		});
	}

	// 块框（loop / alt / opt …）：垫在消息下面。
	for (const block of model.blocks) {
		if (block.end < block.start) continue;
		const y0 = (itemY[block.start] ?? lifelineTop) - 18;
		const y1 = (itemY[block.end] ?? y0) + 22;
		prims.push({
			k: "rect",
			x: PAD - 8,
			y: y0,
			w: width - (PAD - 8) * 2,
			h: y1 - y0,
			r: 8,
			fill: palette.groupFill,
			stroke: palette.groupBorder,
			lw: 1,
			dash: [4, 4],
		});
		prims.push({
			k: "text",
			x: PAD + 2,
			y: y0 + 11,
			text: block.label,
			size: 11,
			weight: "600",
			color: palette.muted,
			align: "left",
		});
	}

	const arrowHead = (x: number, yPos: number, direction: number, kind: SequenceArrow, dashed: boolean) => {
		const color = dashed ? palette.muted : palette.accent;
		if (kind === "cross") {
			const s = 5;
			prims.push({ k: "line", x1: x - s, y1: yPos - s, x2: x + s, y2: yPos + s, stroke: color, lw: 1.6 });
			prims.push({ k: "line", x1: x - s, y1: yPos + s, x2: x + s, y2: yPos - s, stroke: color, lw: 1.6 });
			return;
		}
		if (kind === "open") {
			prims.push({ k: "line", x1: x, y1: yPos, x2: x - direction * 8, y2: yPos - 5, stroke: color, lw: 1.4 });
			prims.push({ k: "line", x1: x, y1: yPos, x2: x - direction * 8, y2: yPos + 5, stroke: color, lw: 1.4 });
			return;
		}
		prims.push({ k: "arrow", x, y: yPos, angle: direction > 0 ? 0 : Math.PI, size: 8, color });
	};

	for (let index = 0; index < model.items.length; index++) {
		const item = model.items[index];
		const yPos = itemY[index];
		if (item.kind === "note") {
			const lines = noteLines[index] ?? [item.text];
			const first = actorIndex.get(item.actors[0]) ?? 0;
			const last = actorIndex.get(item.actors[item.actors.length - 1]) ?? first;
			const boxWidth = Math.max(120, ...lines.map((line) => measure(line, 12, "400"))) + 22;
			let left: number;
			if (item.side === "left") left = centers[first] - 24 - boxWidth;
			else if (item.side === "right") left = centers[first] + 24;
			else left = (centers[first] + centers[last]) / 2 - boxWidth / 2;
			const boxHeight = lines.length * NOTE_LINE + 16;
			prims.push({
				k: "rect",
				x: left,
				y: yPos,
				w: boxWidth,
				h: boxHeight,
				r: 6,
				fill: palette.accentSoft,
				stroke: palette.accent,
				lw: 1,
			});
			lines.forEach((line, lineIndex) => {
				prims.push({
					k: "text",
					x: left + boxWidth / 2,
					y: yPos + 8 + NOTE_LINE / 2 + lineIndex * NOTE_LINE,
					text: line,
					size: 12,
					weight: "400",
					color: palette.fg,
					align: "center",
				});
			});
			continue;
		}

		const from = actorIndex.get(item.from) ?? 0;
		const to = actorIndex.get(item.to) ?? from;
		const text = item.number === null ? item.text : `${item.number}. ${item.text}`;
		const color = item.dashed ? palette.muted : palette.accent;
		if (from === to) {
			const x0 = centers[from] + 2;
			const loop = 38;
			prims.push({
				k: "path",
				d: `M ${x0} ${yPos} C ${x0 + loop} ${yPos + 4}, ${x0 + loop} ${yPos + 20}, ${x0 + 4} ${yPos + 20}`,
				stroke: color,
				lw: 1.4,
				dash: item.dashed ? [5, 4] : undefined,
			});
			arrowHead(x0 + 4, yPos + 20, -1, item.arrow, item.dashed);
			prims.push({
				k: "text",
				x: x0 + loop + 10,
				y: yPos + 11,
				text,
				size: 12,
				weight: "400",
				color: palette.fg,
				align: "left",
			});
			continue;
		}

		const direction = to > from ? 1 : -1;
		const start = centers[from] + direction * 2;
		const end = centers[to] - direction * 8;
		prims.push({
			k: "line",
			x1: start,
			y1: yPos,
			x2: end,
			y2: yPos,
			stroke: color,
			lw: 1.4,
			dash: item.dashed ? [5, 4] : undefined,
		});
		arrowHead(end, yPos, direction, item.arrow, item.dashed);

		const mid = (centers[from] + centers[to]) / 2;
		const lines = wrapDiagramText(text, Math.max(80, Math.abs(centers[to] - centers[from]) - 20), 12, "400", measure);
		lines.forEach((line, lineIndex) => {
			const lineY = yPos - 10 - (lines.length - 1 - lineIndex) * NOTE_LINE;
			const lineWidth = measure(line, 12, "400") + 8;
			prims.push({
				k: "rect",
				x: mid - lineWidth / 2,
				y: lineY - NOTE_LINE / 2,
				w: lineWidth,
				h: NOTE_LINE,
				r: 4,
				fill: palette.surface,
			});
			prims.push({
				k: "text",
				x: mid,
				y: lineY,
				text: line,
				size: 12,
				weight: "400",
				color: palette.fg,
				align: "center",
			});
		});
	}

	model.actors.forEach((_, index) => actorBox(index, footerY));

	return { width, height, prims };
}

// ---------------------------------------------------------------------------
// 布局：pie
// ---------------------------------------------------------------------------

function layoutPie(model: PieModel, measure: Measure, palette: DiagramPalette): DiagramLayout {
	const PAD = DIAGRAM_PAD;
	const radius = 86;
	const rowHeight = 22;
	const total = model.slices.reduce((sum, slice) => sum + slice.value, 0);
	if (!(total > 0)) return { width: 0, height: 0, prims: [] };

	const titleHeight = model.title === "" ? 0 : 26;
	const legendWidth = Math.max(90, ...model.slices.map((slice) => measure(slice.label, 12, "400"))) + 64;
	const width = PAD * 2 + radius * 2 + 28 + legendWidth;
	const height = PAD * 2 + titleHeight + Math.max(radius * 2 + 8, model.slices.length * rowHeight);
	const prims: DiagramPrim[] = [];

	if (model.title !== "") {
		prims.push({
			k: "text",
			x: PAD,
			y: PAD + 10,
			text: model.title,
			size: 13,
			weight: "600",
			color: palette.fg,
			align: "left",
		});
	}

	const cx = PAD + radius;
	const cy = PAD + titleHeight + (height - PAD * 2 - titleHeight) / 2;
	let angle = -Math.PI / 2;
	for (let index = 0; index < model.slices.length; index++) {
		const slice = model.slices[index];
		const sweep = (slice.value / total) * Math.PI * 2;
		prims.push({
			k: "slice",
			x: cx,
			y: cy,
			r: radius,
			a0: angle,
			a1: angle + sweep,
			fill: palette.series[index % palette.series.length],
		});
		if (sweep >= Math.PI * 2 * 0.08) {
			const mid = angle + sweep / 2;
			const percent = ((slice.value / total) * 100).toFixed(0);
			prims.push({
				k: "text",
				x: cx + Math.cos(mid) * radius * 0.62,
				y: cy + Math.sin(mid) * radius * 0.62,
				text: `${percent}%`,
				size: 12,
				weight: "600",
				color: "#ffffff",
				align: "center",
			});
		}
		angle += sweep;
	}

	const legendX = PAD + radius * 2 + 28;
	const legendTop = PAD + titleHeight + Math.max(0, (height - PAD * 2 - titleHeight - model.slices.length * rowHeight) / 2);
	model.slices.forEach((slice, index) => {
		const rowY = legendTop + index * rowHeight;
		prims.push({
			k: "rect",
			x: legendX,
			y: rowY + rowHeight / 2 - 5,
			w: 10,
			h: 10,
			r: 3,
			fill: palette.series[index % palette.series.length],
		});
		prims.push({
			k: "text",
			x: legendX + 18,
			y: rowY + rowHeight / 2,
			text: slice.label,
			size: 12,
			weight: "400",
			color: palette.fg,
			align: "left",
		});
		const percent = ((slice.value / total) * 100).toFixed(1).replace(/\.0$/, "");
		prims.push({
			k: "text",
			x: width - PAD,
			y: rowY + rowHeight / 2,
			text: model.showData ? `${slice.value} · ${percent}%` : `${percent}%`,
			size: 12,
			weight: "400",
			color: palette.muted,
			align: "right",
		});
	});

	return { width, height, prims };
}

/** 图模型 → 自然尺寸下的绘制图元。 */
export function layoutMermaid(model: MermaidModel, measure: Measure, palette: DiagramPalette): DiagramLayout {
	if (model.kind === "flow") return layoutFlow(model, measure, palette);
	if (model.kind === "sequence") return layoutSequence(model, measure, palette);
	return layoutPie(model, measure, palette);
}
