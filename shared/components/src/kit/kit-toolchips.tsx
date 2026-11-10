// ToolChips —— 一次 agent 运行的紧凑行：工具调用（行内 chip）＋ 文件差异 chips。
//
// 复刻自 stageshow 的 ToolChips：折叠头是一句「4 次工具调用，2 条消息」；展开后每
// 行一次工具调用（图标 → 悬停换成 chevron、动作名、行内 chip），点行落下它到底做了
// 什么的明细；末尾一排文件差异 chips，悬停给出增删 diff 预览。
//
// NSH（[nsh.dev](https://nsh.dev/)）适配：
// 1. 悬停换图标 / 显出 chevron 在原版是 `group-hover`（父悬停改子样式）；NSH 的
//    `hoverStyle` 只作用于元素自身，所以行内用一个 `hovered` 信号：行 `onMouseEnter`
//    / `onMouseLeave` 置位，子元素按它给不透明度的过渡。
// 2. 折叠（整体与单行）在原版是 `grid-template-rows 0fr → 1fr`；宿主
//    `transitionProperty` 白名单不含它（COMPAT C-2），改成挂载 + `LayoutAnimation`。
// 3. 悬停 diff 预览在原版是 `createPortal` 的 fixed 浮层；NSH 里用宿主 `tooltip`
//    属性承载（`KitTooltip`，随触发器定位、自动翻转），内容仍是那张 diff 卡。
// 4. 行的入场 `fade-up 300ms`、chips 的 `pop-in 250ms`（逐枚 80ms 错峰）各给一条
//    `createMotion` 的 enter。
//
// 数据面：`rows` / `diffs` 都是访问器。主 app 里工具行的 chip 放工具名，明细拿不到
// （CLI 审计只存 `params_hash`，不落参数与正文，NFR-PRIV-1）；文件差异 chips 只有
// 画廊演示有数据。

import {
	LayoutAnimation,
	Text,
	View,
	createMotion,
	effect,
	reduceMotion,
	signal,
	type ViewStyle,
} from "nsh"
import { Button } from "nsh/base"
import { Icons, type IconsName } from "../Icons"
import { DemoBlock, KitTooltip, T, TShadow } from "./kit"
import { EASE_ARRIVAL, FOCUS_RING, MOTION_FEEDBACK } from "./motion"

export type ToolChipTone = "add" | "del" | "ctx"

export interface ToolChipDetail {
	text: string
	/** `add` 绿 / `del` 红 / 缺省为上下文灰。 */
	tone?: ToolChipTone
}

export interface ToolChipRow {
	/** 稳定键。 */
	id: string
	icon: IconsName
	label: string
	/** 行内 chip 的文案（文件名 / 命令 / 工具名）。 */
	chip: string
	mono?: boolean
	/** 展开后的明细；空数组 → 该行不可展开。 */
	detail: ToolChipDetail[]
}

export interface ToolDiffChip {
	file: string
	add: number
	del: number
}

const toneColor = (tone?: ToolChipTone) =>
	tone === "add" ? T.success : tone === "del" ? T.danger : T.muted
const toneBg = (tone?: ToolChipTone) =>
	tone === "add" ? T.successSoft : tone === "del" ? T.dangerSoft : "transparent"

/** 悬停 diff 预览：文件名 + 增删 + 逐行 diff（原版的 fixed 浮层卡）。 */
function DiffCard(props: { file: string; add: number; del: number; lines: ToolChipDetail[] }) {
	return (
		<View
			style={{
				width: 288,
				overflow: "hidden",
				borderRadius: 10,
				backgroundColor: T.surface,
				boxShadow: TShadow.overlay,
			}}
		>
			<View
				style={{
					flexDirection: "row",
					alignItems: "center",
					justifyContent: "space-between",
					gap: 8,
					paddingHorizontal: 10,
					paddingVertical: 6,
					borderBottomWidth: 1,
					borderBottomColor: T.separator,
				}}
			>
				<Text
					style={{
						flex: 1,
						minWidth: 0,
						numberOfLines: 1,
						fontSize: 11,
						fontFamily: "monospace",
						color: T.muted,
					}}
				>
					{props.file}
				</Text>
				<View style={{ flexDirection: "row", gap: 4, flexShrink: 0 }}>
					<Text style={{ fontSize: 11, fontFamily: "monospace", fontVariant: ["tabular-nums"], color: T.success }}>
						{`+${props.add}`}
					</Text>
					<If when={props.del > 0}>
						<Text
							style={{
								fontSize: 11,
								fontFamily: "monospace",
								fontVariant: ["tabular-nums"],
								color: T.danger,
							}}
						>
							{`−${props.del}`}
						</Text>
					</If>
				</View>
			</View>
			<View style={{ paddingVertical: 4 }}>
				<Each of={props.lines} key={(l) => l.text}>
					{(l) => (
						<View
							style={{
								flexDirection: "row",
								gap: 8,
								paddingHorizontal: 10,
								backgroundColor: toneBg(l().tone),
							}}
						>
							<Text
								style={{
									width: 12,
									flexShrink: 0,
									fontSize: 11,
									fontFamily: "monospace",
									color: toneColor(l().tone),
								}}
							>
								{l().tone === "add" ? "+" : l().tone === "del" ? "−" : " "}
							</Text>
							<Text
								style={{
									flex: 1,
									minWidth: 0,
									numberOfLines: 1,
									fontSize: 11,
									lineHeight: 19,
									fontFamily: "monospace",
									color: toneColor(l().tone),
								}}
							>
								{l().text}
							</Text>
						</View>
					)}
				</Each>
			</View>
		</View>
	)
}

/** 一枚文件差异 chip：文件名 + `+N` / `−N`，悬停给 diff 预览。 */
function DiffChip(props: {
	diff: () => ToolDiffChip
	index: number
	lines: () => ToolChipDetail[]
}) {
	const enter = createMotion({
		enter: {
			keyframes: { opacity: [0, 1], translateY: [6, 0] },
			duration: 250,
			easing: EASE_ARRIVAL,
		},
		delay: props.index * 80,
	})
	const d = () => props.diff()
	return (
		<KitTooltip
			placement="top"
			arrow
			style={{ padding: 0, maxWidth: 400 }}
			content={
				<DiffCard file={d().file} add={d().add} del={d().del} lines={props.lines()} />
			}
		>
			<View
				style={{
					height: 28,
					maxWidth: "100%",
					flexDirection: "row",
					alignItems: "center",
					gap: 8,
					borderRadius: 6,
					backgroundColor: T.surface,
					paddingHorizontal: 8,
					boxShadow: TShadow.surface,
					...MOTION_FEEDBACK,
					...enter.style,
				}}
				hoverStyle={{ backgroundColor: T.defaultBg }}
			>
				<Text
					style={{
						minWidth: 0,
						numberOfLines: 1,
						fontSize: 11.5,
						fontFamily: "monospace",
						color: T.foreground,
					}}
				>
					{d().file}
				</Text>
				<Text
					style={{
						flexShrink: 0,
						fontSize: 11.5,
						fontFamily: "monospace",
						fontVariant: ["tabular-nums"],
						color: T.success,
					}}
				>
					{`+${d().add}`}
				</Text>
				<If when={d().del > 0}>
					<Text
						style={{
							flexShrink: 0,
							fontSize: 11.5,
							fontFamily: "monospace",
							fontVariant: ["tabular-nums"],
							color: T.danger,
						}}
					>
						{`−${d().del}`}
					</Text>
				</If>
			</View>
		</KitTooltip>
	)
}

/** 一次工具调用：动作名 + 行内 chip，点行落下明细；悬停时行首图标换成 chevron。 */
function ToolChipRowView(props: { row: () => ToolChipRow; onToggle: (id: string) => void }) {
	const hovered = signal(false)
	const openRow = signal(false)
	const enter = createMotion({
		enter: { keyframes: { opacity: [0, 1], translateY: [6, 0] }, duration: 300, easing: EASE_ARRIVAL },
	})
	const row = () => props.row()
	const expandable = () => row().detail.length > 0
	const showsChevron = () => hovered() || openRow()
	const toggle = () => {
		if (!expandable()) return
		if (!reduceMotion()) LayoutAnimation.easeInEaseOut()
		const next = !openRow()
		openRow.set(next)
		props.onToggle(row().id)
	}
	return (
		<View
			onMouseEnter={() => hovered.set(true)}
			onMouseLeave={() => hovered.set(false)}
			style={enter.style}
		>
			<Button
				onPress={toggle}
				accessibilityLabel={row().label}
				style={{
					height: 28,
					width: "100%",
					flexDirection: "row",
					alignItems: "center",
					gap: 8,
					borderRadius: 8,
					paddingHorizontal: 3,
					...MOTION_FEEDBACK,
				}}
				hoverStyle={{ backgroundColor: T.hoverTint }}
				focusStyle={{ boxShadow: FOCUS_RING }}
			>
				<>
					{/* 行首：默认图标，悬停 / 展开时让位给 chevron */}
					<View
						style={{
							width: 16,
							height: 16,
							flexShrink: 0,
							alignItems: "center",
							justifyContent: "center",
							position: "relative",
						}}
					>
						<View
							style={{
								opacity: showsChevron() ? 0 : 1,
								transitionProperty: "opacity",
								transitionDuration: 100,
							}}
						>
							<Icons name={row().icon} size={13} color={T.muted} />
						</View>
						<If when={expandable()}>
							<View
								style={{
									position: "absolute",
									opacity: showsChevron() ? 1 : 0,
									transform: [{ rotate: openRow() ? "0deg" : "-90deg" }],
									transitionProperty: "opacity, transform",
									transitionDuration: 150,
								}}
							>
								<Icons name="chevron-down" size={12} strokeWidth={2.2} color={T.muted} />
							</View>
						</If>
					</View>
					<Text
						style={{
							flexShrink: 0,
							numberOfLines: 1,
							fontSize: 12.5,
							fontWeight: "600",
							color: T.foreground,
						}}
					>
						{row().label}
					</Text>
					<View
						style={{
							height: 22,
							flex: 1,
							minWidth: 0,
							flexDirection: "row",
							alignItems: "center",
							borderRadius: 6,
							backgroundColor: T.defaultBg,
							paddingHorizontal: 6,
							...MOTION_FEEDBACK,
						}}
						hoverStyle={{ backgroundColor: T.defaultHover }}
					>
						<Text
							style={{
								minWidth: 0,
								numberOfLines: 1,
								fontSize: 11.5,
								color: T.muted,
								fontFamily: row().mono ? "monospace" : undefined,
							}}
						>
							{row().chip}
						</Text>
					</View>
				</>
			</Button>

			{/* 展开明细：一条竖线 + 逐行文本 */}
			<If when={openRow()}>
				<View
					style={{
						marginTop: 2,
						marginBottom: 4,
						marginLeft: 8,
						paddingLeft: 14,
						paddingVertical: 2,
						borderLeftWidth: 1,
						borderLeftColor: T.separator,
						flexDirection: "column",
						gap: 2,
					}}
				>
					<Each of={row().detail} key={(l) => l.text}>
						{(l) => (
							<Text
								style={{
									numberOfLines: 1,
									fontSize: 11.5,
									lineHeight: 18,
									fontFamily: row().mono ? "monospace" : undefined,
									color: l().tone === "add" ? T.success : T.muted,
								}}
							>
								{l().text}
							</Text>
						)}
					</Each>
				</View>
			</If>
		</View>
	)
}

export interface ToolChipsProps {
	/** 折叠头文案（「4 次工具调用，2 条消息」）。 */
	header: string | (() => string)
	rows: () => ToolChipRow[]
	/** 文件差异 chips；不给 / 空数组就不画这一条。 */
	diffs?: () => ToolDiffChip[]
	/** 某文件的 diff 正文。 */
	diffLines?: (file: string) => ToolChipDetail[]
	/** chips 末尾的「+N 条」文案。 */
	moreLabel?: string
	defaultOpen?: boolean
	onRowToggle?: (id: string) => void
	style?: ViewStyle
}

export function ToolChips(props: ToolChipsProps) {
	const header = () => (typeof props.header === "function" ? props.header() : props.header)
	const open = signal(props.defaultOpen ?? true)
	const diffs = () => props.diffs?.() ?? []
	return (
		<View
			style={{
				width: "100%",
				maxWidth: 320,
				flexDirection: "column",
				paddingBottom: 4,
				...props.style,
			}}
		>
			{/* 折叠头 */}
			<Button
				onPress={() => {
					if (!reduceMotion()) LayoutAnimation.easeInEaseOut()
					open.update((v) => !v)
				}}
				accessibilityLabel={header()}
				style={{
					flexDirection: "row",
					alignItems: "center",
					alignSelf: "flex-start",
					gap: 6,
					marginHorizontal: -6,
					paddingHorizontal: 6,
					paddingVertical: 4,
					borderRadius: 8,
					...MOTION_FEEDBACK,
				}}
				hoverStyle={{ backgroundColor: T.hoverTint }}
				focusStyle={{ boxShadow: FOCUS_RING }}
			>
				<>
					<View
						style={{
							transform: [{ rotate: open() ? "0deg" : "-90deg" }],
							transitionProperty: "transform",
							transitionDuration: 200,
						}}
					>
						<Icons name="chevron-down" size={12} strokeWidth={2.2} color={T.muted} />
					</View>
					<Text
						style={{
							fontSize: 12.5,
							fontVariant: ["tabular-nums"],
							color: T.muted,
						}}
					>
						{header()}
					</Text>
				</>
			</Button>

			<If when={open()}>
				<View style={{ overflow: "hidden", paddingHorizontal: 6, paddingBottom: 4 }}>
					<View style={{ marginTop: 6, flexDirection: "column", gap: 4 }}>
						<Each of={props.rows()} key={(r) => r.id}>
							{(r) => (
								<ToolChipRowView row={r} onToggle={(id) => props.onRowToggle?.(id)} />
							)}
						</Each>
					</View>

					<If when={diffs().length > 0}>
						<View
							style={{
								marginTop: 10,
								flexDirection: "row",
								flexWrap: "wrap",
								gap: 6,
								borderTopWidth: 1,
								borderTopColor: T.separator,
								paddingTop: 10,
							}}
						>
							<Each of={diffs()} key={(d) => d.file}>
								{(d, i) => (
									<DiffChip
										diff={d}
										index={i()}
										lines={() => props.diffLines?.(d().file) ?? []}
									/>
								)}
							</Each>
							<If when={!!props.moreLabel}>
								<Button
									accessibilityLabel={props.moreLabel ?? ""}
									style={{ height: 28, flexDirection: "row", alignItems: "center", paddingHorizontal: 6 }}
									hoverStyle={{}}
								>
									<Text
										style={{
											fontSize: 11.5,
											fontFamily: "monospace",
											color: T.muted,
											textDecorationLine: "underline",
										}}
									>
										{props.moreLabel ?? ""}
									</Text>
								</Button>
							</If>
						</View>
					</If>
				</View>
			</If>
		</View>
	)
}

// ---------------------------------------------------------------------------
// 画廊示例：原版的 4 次工具调用 + 3 份文件差异（逐步落下）
// ---------------------------------------------------------------------------

const STEP_MS = 700

const DEMO_ROWS: ToolChipRow[] = [
	{
		id: "think",
		icon: "sparkles",
		label: "思考",
		chip: "规划 Churn 排期…",
		detail: [
			{ text: "周末需求集中在开心果，它先排。" },
			{ text: "批次容量还剩下两个晚间冷冻窗口。" },
		],
	},
	{
		id: "write",
		icon: "pencil",
		label: "写入 204 行",
		chip: "ChurnSchedule.tsx",
		mono: true,
		detail: [
			{ text: "+ const windows = slots.filter((s) => s.temp <= -12)", tone: "add" },
			{ text: "+ return schedule(windows, { hero: \"开心果\" })", tone: "add" },
		],
	},
	{
		id: "run",
		icon: "terminal",
		label: "重新构建并校验",
		chip: "npm run freeze",
		mono: true,
		detail: [
			{ text: "✓ 1.2 秒构建完成" },
			{ text: "✓ 34 项检查通过" },
		],
	},
	{
		id: "read",
		icon: "file",
		label: "读取图片",
		chip: "flavor-chart.png",
		mono: true,
		detail: [
			{ text: "1280 × 720 · 折线图，三个夏天。" },
			{ text: "薄荷脆在 7 月前上涨 12%。" },
		],
	},
]

const DEMO_DIFFS: ToolDiffChip[] = [
	{ file: "flavors.css", add: 13, del: 0 },
	{ file: "ChurnSchedule.tsx", add: 74, del: 41 },
	{ file: "menu.ts", add: 8, del: 2 },
]

const DEMO_DIFF_LINES: Record<string, ToolChipDetail[]> = {
	"flavors.css": [
		{ text: ".scoop-card {", tone: "ctx" },
		{ text: "  gap: 14px;", tone: "del" },
		{ text: "  gap: 12px;", tone: "add" },
		{ text: "  container-type: inline-size;", tone: "add" },
		{ text: "}", tone: "ctx" },
	],
	"ChurnSchedule.tsx": [
		{ text: "const slots = coldSlots(week);", tone: "ctx" },
		{ text: "const windows = slots;", tone: "del" },
		{ text: "const windows = slots.filter(", tone: "add" },
		{ text: "  (s) => s.temp <= -12,", tone: "add" },
		{ text: ");", tone: "add" },
	],
	"menu.ts": [
		{ text: "export const hero = \"mint-chip\";", tone: "del" },
		{ text: "export const hero = \"pistachio\";", tone: "add" },
	],
}

/** 演示：每 700ms 落下一行工具调用，走满后浮出文件差异 chips。 */
function ToolChipsStory() {
	const step = signal(0)
	const total = DEMO_ROWS.length + 1
	effect(() => {
		if (step() >= total) return
		const t = setTimeout(() => {
			if (!reduceMotion()) LayoutAnimation.easeInEaseOut()
			step.update((s) => s + 1)
		}, STEP_MS)
		return () => clearTimeout(t)
	})
	return (
		<ToolChips
			header={`${DEMO_ROWS.length} 次工具调用，2 条消息`}
			rows={() => DEMO_ROWS.slice(0, step())}
			diffs={() => (step() >= total ? DEMO_DIFFS : [])}
			diffLines={(file) => DEMO_DIFF_LINES[file] ?? []}
			moreLabel="+2 条"
		/>
	)
}

export function ToolChipsDemo() {
	return (
		<DemoBlock title="工具调用">
			<ToolChipsStory />
		</DemoBlock>
	)
}
