// 套件 · Markdown —— 基于 `nsh/base` 的 `TextView` 统一封装。
//
// 通过 `(TextView as any).parse()` 解析 CommonMark + GFM 文档，将告警（Alert）、普通引用、
// 表格（Table）、任务列表（Task List）与代码块（CodeBlock）接回套件自有组件与视觉规格：
// - 告警（`> [!NOTE|TIP|IMPORTANT|WARNING|CAUTION]`）与普通引用（`>`）：都复用
//   `kit-feedback` 的 `Alert`（普通引用用 default 档 + 引用图标 + 「引用」标题）
// - 表格（GFM Table）：复用 `kit-display` 的 `Table` 视觉结构（灰底 20 圆角 + 表头 1×16 竖线
//   + 白卡表体首末行 16 圆角、末行无底边线、行悬停与宽表横向滚动）
// - 任务列表（`- [x]` / `- [ ]`）：复用 `kit-forms` 的 `Checkbox`（16×16 圆角 6 + 勾选动画）
// - 代码块（Fenced Code）：复用 `kit-snippet` 的 `SnippetCard`（深色底、行号、语言角标、
//   常显复制钮），与任务结果的 ```snippet 围栏同一颗组件

import {
	Text,
	View,
	computed,
	effect,
	signal,
	type JSX,
	type TextStyle,
	type ViewStyle,
} from "nsgo";
import {
	TextView,
	type MarkdownOptions,
	type TextViewAlert,
	type TextViewBlock,
	type TextViewCodeBlock,
	type TextViewCustomNode,
	type TextViewDocument,
	type TextViewInline,
	type TextViewLinks,
	type TextViewListItem,
	type TextViewStyles,
	type TextViewTable,
} from "nsgo/base";
import { Icons, type IconsName } from "../Icons";
import { T } from "./kit";
import {
	TableCell,
	TableHeader,
	TableRoot,
	TableRow,
	type TableColumnSpec,
} from "./kit-display";
import { Alert, type AlertStatus } from "./kit-feedback";
import { Checkbox } from "./kit-forms";
import { SnippetCard } from "./kit-snippet";
import { space, text } from "./tokens";

export interface MarkdownProps {
	markdown: string;
	selectable?: boolean;
	links?: TextViewLinks;
	options?: MarkdownOptions;
	fontSize?: number;
	lineHeight?: number;
	color?: string;
	style?: ViewStyle;
	styles?: TextViewStyles;
	/** 任务列表复选框切换回调（缺省时仅在组件内切换演示态）。 */
	onTaskToggle?: (index: number, checked: boolean) => void;
}


const ALERT_MAP: Record<
	TextViewAlert,
	{ status: AlertStatus; indicator: IconsName; title: string }
> = {
	none: { status: "accent", indicator: "info", title: "说明" },
	note: { status: "accent", indicator: "info", title: "说明" },
	tip: { status: "success", indicator: "circle-check", title: "提示" },
	important: { status: "accent", indicator: "sparkles", title: "重要" },
	warning: { status: "warning", indicator: "triangle-alert", title: "警告" },
	caution: { status: "danger", indicator: "circle-x", title: "注意" },
};

type CustomPayload =
	| { kind: "alert"; alert: TextViewAlert; children: TextViewBlock[] }
	| { kind: "quote"; children: TextViewBlock[] }
	| { kind: "table"; table: TextViewTable }
	| {
			kind: "task-list";
			items: { checked?: boolean; taskIndex: number; children: TextViewBlock[] }[];
	  };

interface TransformState {
	taskCounter: number;
	payloads: Map<string, CustomPayload>;
	nextId: number;
}

function registerPayload(state: TransformState, payload: CustomPayload): string {
	const id = String(state.nextId++);
	state.payloads.set(id, payload);
	return id;
}

function transformBlocks(blocks: TextViewBlock[], state: TransformState): TextViewBlock[] {
	return blocks.map((block): TextViewBlock => {
		if (block.type === "blockquote") {
			const children = transformBlocks(block.children!, state);
			if (block.alert) {
				const id = registerPayload(state, {
					kind: "alert",
					alert: block.alert,
					children,
				});
				return {
					type: "custom",
					name: "kit-alert",
					attributes: { id },
				};
			}
			// 普通引用（无 `[!NOTE]` 标记）也走套件的 Alert 卡，不再用 TextView 的
			// 默认竖线：引用与告警在回复里长得是同一族（人工指示 2026-11-26）。
			const id = registerPayload(state, { kind: "quote", children });
			return {
				type: "custom",
				name: "kit-quote",
				attributes: { id },
			};
		}

		if (block.type === "table") {
			const id = registerPayload(state, {
				kind: "table",
				table: block,
			});
			return {
				type: "custom",
				name: "kit-table",
				attributes: { id },
			};
		}

		if (block.type === "list") {
			const hasTask = block.items!.some!((item) => item.checked !== undefined);
			if (hasTask) {
				const items = block.items!.map!((item: TextViewListItem) => {
					const taskIndex = item.checked !== undefined ? state.taskCounter++ : -1;
					return {
						checked: item.checked,
						taskIndex,
						children: transformBlocks(item.children!, state),
					};
				});
				const id = registerPayload(state, {
					kind: "task-list",
					items,
				});
				return {
					type: "custom",
					name: "kit-task-list",
					attributes: { id },
				};
			}
			return {
				...block,
				items: block.items!.map!((item) => ({
					...item,
					children: transformBlocks(item.children!, state),
				})),
			};
		}

		if (block.type === "details") {
			return {
				...block,
				children: transformBlocks(block.children!, state),
			};
		}

		return block;
	});
}

function transformDocument(doc: TextViewDocument): {
	document: TextViewDocument;
	payloads: Map<string, CustomPayload>;
} {
	const state: TransformState = {
		taskCounter: 0,
		payloads: new Map(),
		nextId: 0,
	};
	const blocks = transformBlocks(doc.blocks!, state);
	const footnotes = doc.footnotes?.map((fn) => ({
		...fn,
		children: transformBlocks(fn.children!, state),
	}));
	return {
		document: { blocks, footnotes },
		payloads: state.payloads,
	};
}

/** 统计字符串视觉宽度单位（非 ASCII 计 2，ASCII 计 1）。 */
function visualUnits(value: string): number {
	let len = 0;
	for (const ch of value) {
		len += ch.charCodeAt(0) > 0x7f ? 2 : 1;
	}
	return len;
}

/** 估算内联节点纯文本宽度（用于宽表横向滚动的最小列宽计算）。 */
function inlineTextLength(nodes: TextViewInline[]): number {
	let len = 0;
	for (const node of nodes) {
		if (node.type === "text" || node.type === "keyboard") {
			len += visualUnits(node.text!);
		} else if (node.type === "code") {
			len += visualUnits(node.code!) + 2;
		} else if (node.type === "math") {
			len += visualUnits(node.tex);
		} else if (node.type === "footnoteReference") {
			len += visualUnits(node.label!) + 2;
		} else if (node.type === "image") {
			len += Math.max(4, visualUnits(node.alt ?? ""));
		} else if ("content" in node && Array.isArray(node.content)) {
			len += inlineTextLength(node.content);
		}
	}
	return len;
}

/** 若单元格全是纯文本节点则直接提取文本，避免每个单元格套一层 TextView。 */
function plainInlineText(nodes: TextViewInline[]): string | null {
	if (nodes.length === 0) return "";
	let out = "";
	for (const node of nodes) {
		if (node.type !== "text") return null;
		out += node.text;
	}
	return out;
}

/** Markdown 表格：直接复用 `kit-display` 的 `TableRoot / TableHeader / TableRow / TableCell`。 */
function MarkdownTable(props: {
	table: TextViewTable;
	selectable?: boolean;
	links?: TextViewLinks;
	fontSize: number;
	lineHeight: number;
	color: string;
}) {
	const rows = props.table.rows ?? [];
	const aligns = props.table.align ?? [];
	const totalCols = Math.max(
		props.table.head!.reduce!((sum, cell) => sum + Math.max(1, cell.colSpan ?? 1), 0),
		1,
	);

	// 按每列最长内容估算最小宽：窄表自然撑满容器，宽表在卡内横向滚动。
	const colUnits = new Array<number>(totalCols).fill(0);
	let headCursor = 0;
	for (const headCell of props.table.head!) {
		const span = Math.max(1, headCell.colSpan ?? 1);
		const perCol = inlineTextLength(headCell.content!) / span;
		for (let s = 0; s < span && headCursor + s < totalCols; s++) {
			colUnits[headCursor + s] = Math.max(colUnits[headCursor + s], perCol);
		}
		headCursor += span;
	}
	for (const row of rows) {
		let cursor = 0;
		for (const cell of row) {
			const span = Math.max(1, cell.colSpan ?? 1);
			const perCol = inlineTextLength(cell.content!) / span;
			for (let s = 0; s < span && cursor + s < totalCols; s++) {
				colUnits[cursor + s] = Math.max(colUnits[cursor + s], perCol);
			}
			cursor += span;
		}
	}
	const colWidths = colUnits.map((units) => Math.min(220, Math.max(84, Math.ceil(units * 8 + 36))));
	const totalMinWidth = colWidths.reduce((sum, w) => sum + w, 0);

	const spanWidth = (start: number, span: number) => {
		let sum = 0;
		for (let s = 0; s < span && start + s < colWidths.length; s++) {
			sum += colWidths[start + s];
		}
		return sum || 84;
	};

	const cellAlignFor = (colIdx: number): "start" | "center" | "end" => {
		const a = aligns[colIdx];
		if (a === "right") return "end";
		if (a === "center") return "center";
		return "start";
	};

	const textAlignFor = (colIdx: number): "left" | "center" | "right" => {
		const a = aligns[colIdx];
		if (a === "right") return "right";
		if (a === "center") return "center";
		return "left";
	};

	const renderInline = (content: TextViewInline[], style: TextStyle) => {
		const plain = plainInlineText(content);
		if (plain !== null) {
			return <Text style={{ flexShrink: 1, ...style }}>{plain}</Text>;
		}
		return (
			<TextView
				document={{ blocks: [{ type: "paragraph", content }] }}
				selectable={props.selectable}
				links={props.links}
				style={{ maxWidth: "100%", minWidth: 0, flexShrink: 1 }}
				styles={{
					root: { ...style, maxWidth: "100%", minWidth: 0 },
					paragraph: { ...style, marginTop: 0, marginBottom: 0 },
				}}
			/>
		);
	};

	const columns: TableColumnSpec[] = [];
	let colCursor = 0;
	for (let idx = 0; idx < props.table.head!.length!; idx++) {
		const headCell = props.table.head![idx];
		const span = Math.max(1, headCell.colSpan ?? 1);
		const width = spanWidth(colCursor, span);
		const align = cellAlignFor(colCursor);
		const plain = plainInlineText(headCell.content!);
		columns.push({
			id: `col-${idx}`,
			flex: width,
			minWidth: width,
			align,
			label: plain !== null ? plain : undefined,
			header:
				plain !== null
					? undefined
					: renderInline(headCell.content!, {
							fontSize: text.xs.size,
							lineHeight: 16,
							fontWeight: "500",
							color: T.muted,
							textAlign: textAlignFor(colCursor),
						}),
		});
		colCursor += span;
	}

	return (
		<TableRoot minWidth={totalMinWidth}>
			<TableHeader columns={columns} />
			<If
				when={rows.length > 0}
				else={
					<View
						style={{
							minHeight: 108,
							alignItems: "center",
							justifyContent: "center",
							gap: space.x2,
							borderRadius: 16,
							backgroundColor: T.surface,
						}}
					>
						<Icons name="inbox" size={20} color={T.muted} />
						<Text style={{ fontSize: text.sm.size, color: T.muted }}>暂无数据</Text>
					</View>
				}
			>
				{rows.map((row, rowIdx) => {
					const renderedCells: JSX.Element[] = [];
					let cursor = 0;
					for (let i = 0; i < row.length && cursor < totalCols; i++) {
						const cell = row[i];
						const span = Math.max(1, cell.colSpan ?? 1);
						const width = spanWidth(cursor, span);
						const align = cellAlignFor(cursor);
						const textAlign = textAlignFor(cursor);
						renderedCells.push(
							<TableCell flex={width} minWidth={width} align={align}>
								<If when={cell.content!.length! > 0}>
									{renderInline(cell.content!, {
										fontSize: props.fontSize,
										lineHeight: props.lineHeight,
										color: props.color,
										textAlign,
									})}
								</If>
							</TableCell>,
						);
						cursor += span;
					}
					while (cursor < totalCols) {
						const width = colWidths[cursor] ?? 84;
						renderedCells.push(
							<TableCell flex={width} minWidth={width} align={cellAlignFor(cursor)} />,
						);
						cursor += 1;
					}
					return (
						<TableRow first={rowIdx === 0} last={rowIdx === rows.length - 1}>
							{renderedCells}
						</TableRow>
					);
				})}
			</If>
		</TableRoot>
	);
}

/** Markdown 任务列表项：复用套件 `Checkbox`。 */
function MarkdownTaskItem(props: {
	initialChecked: boolean;
	taskIndex: number;
	children: TextViewBlock[];
	onTaskToggle?: (index: number, checked: boolean) => void;
	renderSubBlocks: (blocks: TextViewBlock[]) => JSX.Element;
	lineHeight: number;
}) {
	const checked = signal(props.initialChecked);
	const toggle = () => {
		const next = !checked();
		checked.set(next);
		props.onTaskToggle?.(props.taskIndex, next);
	};
	const topOffset = Math.max(0, Math.round((props.lineHeight - 16) / 2));

	return (
		<View style={{ flexDirection: "row", alignItems: "flex-start", gap: space.x2_5 }}>
			<View style={{ paddingTop: topOffset }}>
				<Checkbox selected={() => checked()} onToggle={toggle} />
			</View>
			<View style={{ flex: 1, minWidth: 0 }}>{props.renderSubBlocks(props.children)}</View>
		</View>
	);
}

/** Markdown 代码块：直接复用套件的 `SnippetCard`（深底、行号、语言角标、复制钮），
 *  与任务结果里的 ```snippet 围栏是同一颗组件（人工指示 2026-11-26）。 */
function MarkdownCodeBlock(props: { block: TextViewCodeBlock }) {
	return (
		<SnippetCard
			testID="markdown-snippet"
			size="medium"
			title="代码"
			lang={props.block.language?.trim() || undefined}
			code={props.block.code}
		/>
	);
}

/** Markdown 解析结果 LRU 缓存（默认选项）：原生 List 滚动复用 cell 或切会话回来时
 *  直接命中缓存，不再重复跑 CommonMark + GFM 解析与节点变换。 */
const MARKDOWN_PARSE_CACHE_LIMIT = 160;
const markdownParseCache = new Map<
	string,
	{ document: TextViewDocument; payloads: Map<string, CustomPayload> }
>();

function parseMarkdownCached(markdown: string, options?: MarkdownOptions) {
	if (options !== undefined) {
		return transformDocument((TextView as any).parse(markdown, options));
	}
	const hit = markdownParseCache.get(markdown);
	if (hit) {
		markdownParseCache.delete(markdown);
		markdownParseCache.set(markdown, hit);
		return hit;
	}
	const result = transformDocument((TextView as any).parse(markdown));
	markdownParseCache.set(markdown, result);
	if (markdownParseCache.size > MARKDOWN_PARSE_CACHE_LIMIT) {
		const oldest = markdownParseCache.keys().next().value;
		if (oldest !== undefined) markdownParseCache.delete(oldest);
	}
	return result;
}

export function Markdown(props: MarkdownProps) {
	const fontSize = () => props.fontSize ?? 14;
	const lineHeight = () => props.lineHeight ?? 21;
	const fgColor = () => props.color ?? T.foreground;

	/** 流式涨字时把解析合并到 ~40ms 一次：逐 token 更新时没必要每帧重建整份
	 *  document（长回复的 CommonMark 解析与原生文本排版都按整段走）。最后一段
	 *  文字仍会在安静 40ms 后落到界面上，不做节流丢失。 */
	const committed = signal(props.markdown);
	let latest = props.markdown;
	let settleTimer: ReturnType<typeof setTimeout> | null = null;
	effect(() => {
		latest = props.markdown;
		if (latest === committed()) return;
		if (settleTimer !== null) return;
		settleTimer = setTimeout(() => {
			settleTimer = null;
			if (latest !== committed()) committed.set(latest);
		}, 40);
	});
	effect(() => () => {
		if (settleTimer !== null) clearTimeout(settleTimer);
		settleTimer = null;
	});

	const parsed = computed(() => parseMarkdownCached(committed(), props.options));

	const renderCustomNode = (
		node: TextViewCustomNode,
		payloads: Map<string, CustomPayload>,
		fs: number,
		lh: number,
		color: string,
	): JSX.Element => {
		const id = node.attributes?.id;
		const payload = id !== undefined ? payloads.get(id) : undefined;
		if (!payload) return <View />;

		if (payload.kind === "alert") {
			const spec = ALERT_MAP[payload.alert] ?? ALERT_MAP.note;
			return (
				<Alert
					status={spec.status}
					indicator={spec.indicator}
					title={spec.title}
					width="100%"
				>
					<View style={{ width: "100%", minWidth: 0 }}>
						{renderSubDocument({ blocks: payload.children }, payloads, {
							fontSize: text.sm.size,
							lineHeight: 20,
							color: T.muted,
							compactParagraph: true,
						})}
					</View>
				</Alert>
			);
		}

		if (payload.kind === "quote") {
			return (
				<Alert status="default" indicator="quote" title="引用" width="100%">
					<View style={{ width: "100%", minWidth: 0 }}>
						{renderSubDocument({ blocks: payload.children }, payloads, {
							fontSize: fs,
							lineHeight: lh,
							color,
							compactParagraph: true,
						})}
					</View>
				</Alert>
			);
		}

		if (payload.kind === "table") {
			return (
				<MarkdownTable
					table={payload.table}
					selectable={props.selectable}
					links={props.links}
					fontSize={fs}
					lineHeight={lh}
					color={color}
				/>
			);
		}

		// task-list
		return (
			<View style={{ gap: space.x2, alignSelf: "stretch", minWidth: 0 }}>
				{payload.items.map((item) => {
					if (item.checked !== undefined) {
						return (
							<MarkdownTaskItem
								initialChecked={item.checked}
								taskIndex={item.taskIndex}
								children={item.children}
								onTaskToggle={props.onTaskToggle}
								lineHeight={lh}
								renderSubBlocks={(blocks) =>
									renderSubDocument({ blocks }, payloads, {
										fontSize: fs,
										lineHeight: lh,
										color,
										compactParagraph: true,
									})
								}
							/>
						);
					}
					return (
						<View style={{ paddingLeft: 26, minWidth: 0 }}>
							{renderSubDocument({ blocks: item.children }, payloads, {
								fontSize: fs,
								lineHeight: lh,
								color,
								compactParagraph: true,
							})}
						</View>
					);
				})}
			</View>
		);
	};

	const renderSubDocument = (
		doc: TextViewDocument,
		payloads: Map<string, CustomPayload>,
		overrides: {
			fontSize: number;
			lineHeight: number;
			color: string;
			compactParagraph?: boolean;
		},
	): JSX.Element => (
		<TextView
			document={doc}
			selectable={props.selectable}
			links={props.links}
			renderCustom={(node) =>
				renderCustomNode(node, payloads, overrides.fontSize, overrides.lineHeight, overrides.color)
			}
			renderCodeBlock={(block) => (
				<MarkdownCodeBlock block={block} />
			)}
			style={{ maxWidth: "100%", minWidth: 0 }}
			styles={{
				root: {
					fontSize: overrides.fontSize,
					lineHeight: overrides.lineHeight,
					color: overrides.color,
					maxWidth: "100%",
					minWidth: 0,
				},
				...(overrides.compactParagraph
					? { paragraph: { marginTop: 0, marginBottom: 0 } }
					: undefined),
				codeBlock: { maxWidth: "100%", minWidth: 0 },
				codeBlockScroll: { maxWidth: "100%", minWidth: 0 },
			}}
		/>
	);

	return (
		<TextView
			document={parsed().document}
			selectable={props.selectable}
			links={props.links}
			renderCustom={(node) =>
				renderCustomNode(node, parsed().payloads, fontSize(), lineHeight(), fgColor())
			}
			renderCodeBlock={(block) => (
				<MarkdownCodeBlock block={block} />
			)}
			style={{ maxWidth: "100%", minWidth: 0, ...props.style }}
			styles={{
				...props.styles,
				root: {
					fontSize: fontSize(),
					lineHeight: lineHeight(),
					color: fgColor(),
					maxWidth: "100%",
					minWidth: 0,
					...(props.styles?.root as TextStyle | undefined),
				},
				codeBlock: { maxWidth: "100%", minWidth: 0 },
				codeBlockScroll: { maxWidth: "100%", minWidth: 0 },
			}}
		/>
	);
}
