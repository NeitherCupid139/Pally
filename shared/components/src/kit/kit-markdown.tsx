// 套件 · Markdown —— 基于 `nsh/base` 的 `TextView` 统一封装。
//
// 通过 `TextView.parse()` 解析 CommonMark + GFM 文档，将告警（Alert）、普通引用、
// 表格（Table）、任务列表（Task List）与代码块（CodeBlock）接回套件自有组件与视觉规格：
// - 告警（`> [!NOTE|TIP|IMPORTANT|WARNING|CAUTION]`）与普通引用（`>`）：都复用
//   `kit-feedback` 的 `Alert`（普通引用用 default 档 + 引用图标 + 「引用」标题）
// - 表格（GFM Table）：复用 `kit-display` 的 `Table` 视觉结构（灰底 20 圆角 + 表头 1×16 竖线
//   + 白卡表体首末行 16 圆角、末行无底边线、行悬停与宽表横向滚动）
// - 任务列表（`- [x]` / `- [ ]`）：复用 `kit-forms` 的 `Checkbox`（16×16 圆角 6 + 勾选动画）
// - 代码块（Fenced Code）：复用 `kit-snippet` 的 `SnippetCard`（深色底、行号、语言角标、
//   常显复制钮），与任务结果的 ```snippet 围栏同一颗组件

import {
	Scroll,
	Text,
	View,
	computed,
	signal,
	type JSX,
	type TextStyle,
	type ViewStyle,
} from "nsh";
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
} from "nsh/base";
import { type IconsName } from "../Icons";
import { T } from "./kit";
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

const TABLE_ROOT_RADIUS = 20;
const TABLE_CARD_RADIUS = 16;

const ALERT_MAP: Record<
	TextViewAlert,
	{ status: AlertStatus; indicator: IconsName; title: string }
> = {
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
			const children = transformBlocks(block.children, state);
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
			const hasTask = block.items.some((item) => item.checked !== undefined);
			if (hasTask) {
				const items = block.items.map((item: TextViewListItem) => {
					const taskIndex = item.checked !== undefined ? state.taskCounter++ : -1;
					return {
						checked: item.checked,
						taskIndex,
						children: transformBlocks(item.children, state),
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
				items: block.items.map((item) => ({
					...item,
					children: transformBlocks(item.children, state),
				})),
			};
		}

		if (block.type === "details") {
			return {
				...block,
				children: transformBlocks(block.children, state),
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
	const blocks = transformBlocks(doc.blocks, state);
	const footnotes = doc.footnotes?.map((fn) => ({
		...fn,
		children: transformBlocks(fn.children, state),
	}));
	return {
		document: { blocks, footnotes },
		payloads: state.payloads,
	};
}

/** 估算内联节点纯文本宽度（用于宽表横向滚动的最小列宽计算）。 */
function inlineTextLength(nodes: TextViewInline[]): number {
	let len = 0;
	for (const node of nodes) {
		if ("text" in node && typeof node.text === "string") {
			for (const ch of node.text) {
				len += ch.charCodeAt(0) > 0x7f ? 2 : 1;
			}
		} else if ("content" in node && Array.isArray(node.content)) {
			len += inlineTextLength(node.content);
		}
	}
	return len;
}

/** Markdown 表格：对齐套件 `Table`（primary）视觉规格。 */
function MarkdownTable(props: {
	table: TextViewTable;
	selectable?: boolean;
	links?: TextViewLinks;
	fontSize: number;
	lineHeight: number;
	color: string;
}) {
	const colCount = props.table.head.length;
	const rows = props.table.rows ?? [];
	const aligns = props.table.align ?? [];

	// 按每列最长文本估算合理最小宽，窄表自然撑满容器，宽表在卡内横向滚动。
	const colWidths = props.table.head.map((headCell, colIdx) => {
		let maxUnits = inlineTextLength(headCell.content);
		for (const row of rows) {
			const cell = row[colIdx];
			if (cell) {
				maxUnits = Math.max(maxUnits, inlineTextLength(cell.content));
			}
		}
		return Math.min(200, Math.max(84, maxUnits * 8 + 36));
	});
	const totalMinWidth = colWidths.reduce((sum, w) => sum + w, 0);

	const justifyFor = (colIdx: number): "flex-start" | "center" | "flex-end" => {
		const a = aligns[colIdx];
		if (a === "right") return "flex-end";
		if (a === "center") return "center";
		return "flex-start";
	};

	const textAlignFor = (colIdx: number): "left" | "center" | "right" => {
		const a = aligns[colIdx];
		if (a === "right") return "right";
		if (a === "center") return "center";
		return "left";
	};

	const renderInline = (content: TextViewInline[], style: TextStyle) => (
		<TextView
			document={{ blocks: [{ type: "paragraph", content }] }}
			selectable={props.selectable}
			links={props.links}
			style={{ maxWidth: "100%", minWidth: 0, flexShrink: 1 }}
			styles={{
				root: { ...style, maxWidth: "100%", minWidth: 0 },
				paragraph: { marginTop: 0, marginBottom: 0, textAlign: style.textAlign },
			}}
		/>
	);

	return (
		<View
			style={{
				alignSelf: "stretch",
				maxWidth: "100%",
				minWidth: 0,
				overflow: "hidden",
				backgroundColor: T.surfaceSecondary,
				borderRadius: TABLE_ROOT_RADIUS,
				paddingHorizontal: space.x1,
				paddingBottom: space.x1,
			}}
		>
			<Scroll horizontal contentStyle={{ flexGrow: 1 }}>
				<View style={{ flexGrow: 1, minWidth: totalMinWidth }}>
					{/* 表头：坐落于灰底上，列间 1×16 竖线分隔，无底边线 */}
					<View style={{ flexDirection: "row", alignItems: "stretch" }}>
						{props.table.head.map((cell, colIdx) => {
							const isLast = colIdx === colCount - 1;
							return (
								<View
									style={{
										flexDirection: "row",
										alignItems: "center",
										justifyContent: justifyFor(colIdx),
										flex: colWidths[colIdx],
										minWidth: colWidths[colIdx],
										paddingHorizontal: space.x4,
										paddingVertical: space.x2_5,
									}}
								>
									{renderInline(cell.content, {
										fontSize: text.xs.size,
										lineHeight: 16,
										fontWeight: "500",
										color: T.muted,
										textAlign: textAlignFor(colIdx),
									})}
									<If when={!isLast}>
										<View
											style={{
												position: "absolute",
												right: 0,
												top: 10,
												width: 1,
												height: 16,
												borderRadius: 2,
												backgroundColor: T.separator,
											}}
										/>
									</If>
								</View>
							);
						})}
					</View>

					{/* 表体白卡：首行上圆角 16、末行下圆角 16 且无底边线、悬停浅灰 */}
					<If when={rows.length > 0}>
						<View style={{ borderRadius: TABLE_CARD_RADIUS, overflow: "hidden" }}>
							{rows.map((row, rowIdx) => {
								const isFirst = rowIdx === 0;
								const isLast = rowIdx === rows.length - 1;
								return (
									<View
										style={{
											flexDirection: "row",
											alignItems: "stretch",
											backgroundColor: T.surface,
											borderBottomWidth: isLast ? 0 : 1,
											borderBottomColor: T.separatorTertiary,
											borderTopLeftRadius: isFirst ? TABLE_CARD_RADIUS : 0,
											borderTopRightRadius: isFirst ? TABLE_CARD_RADIUS : 0,
											borderBottomLeftRadius: isLast ? TABLE_CARD_RADIUS : 0,
											borderBottomRightRadius: isLast ? TABLE_CARD_RADIUS : 0,
										}}
										hoverStyle={{ backgroundColor: T.hoverTint }}
									>
										{props.table.head.map((_, colIdx) => {
											const cell = row[colIdx];
											return (
												<View
													style={{
														flexDirection: "row",
														alignItems: "center",
														justifyContent: justifyFor(colIdx),
														flex: colWidths[colIdx],
														minWidth: colWidths[colIdx],
														paddingHorizontal: space.x4,
														paddingVertical: space.x3,
													}}
												>
													<If when={cell !== undefined && cell.content.length > 0}>
														{renderInline(cell?.content ?? [], {
															fontSize: props.fontSize,
															lineHeight: props.lineHeight,
															color: props.color,
															textAlign: textAlignFor(colIdx),
														})}
													</If>
												</View>
											);
										})}
									</View>
								);
							})}
						</View>
					</If>
				</View>
			</Scroll>
		</View>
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

export function Markdown(props: MarkdownProps) {
	const fontSize = () => props.fontSize ?? 14;
	const lineHeight = () => props.lineHeight ?? 21;
	const fgColor = () => props.color ?? T.foreground;

	const parsed = computed(() => {
		const doc = TextView.parse(props.markdown, props.options);
		return transformDocument(doc);
	});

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
