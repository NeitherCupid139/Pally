// ThinkingTrace —— 可展开的 agent 轨迹（表头状态 + 可折叠的步骤流）。
//
// 复刻自 stageshow 的 ThinkingState：一行状态头（工作态在流式呼吸、收敛后
// 定格成一句话）+ 一条可折叠的轨迹（左侧连接线 + 逐行淡入），点表头手动开合。
// 四种档位决定行首标记：
//   steps      步骤清单：进行中转圈、完成打勾
//   reasoning  推理散文：整行正文、灰色、可换行
//   search     联网检索：查询词 + 彩色站点圆点 + 「+N 条」
//   coding     工具轨迹：读文件 / 改文件（带 +/− 行数）/ 跑命令，行可选
//
// 移植到 Pally 的 NSH（[nsh.dev](https://nsh.dev/)）TSX 时的适配：
// 1. 表头的流式文案在原版是 `linear-gradient` 裁字扫描（`bg-clip-text`），NSH
//    没有这个能力；这里换成同周期的透明度呼吸（`loopValue`，1.4s 同档）——观感
//    从「一道亮带扫过」变成「整行一亮一暗」，是同一件事的降级画法。
// 2. 行的入场是 CSS `fade-up 320ms`（逐行 120ms 错峰），这里走 `createMotion` 的
//    enter（opacity + translateY，曲线用 `EASE_ARRIVAL`）。
// 3. 折叠在原版是 `grid-template-rows 0fr → 1fr`；宿主的 `transitionProperty`
//    白名单只有 colors / opacity / transform / shadow / border-radius·border-width
//    （COMPAT C-2），不含 grid-template-rows 与 height。所以这里改成「展开才挂载」
//    ＋ `LayoutAnimation.easeInEaseOut()`（宿主布局动画），折叠没有原版那 400ms 的
//    高度插值。
// 4. 连接线高度用 `onLayout` 量内容高（原版读 `offsetHeight`）；原版那 500ms 的
//    高度过渡同样因白名单不可用，这里直接落值。
//
// 数据面：`rows` 是访问器，调用方给什么画什么——画廊的四个故事自播放示例序列，
// 主 app 用真实的 CLI 审计事件驱动（见 `shared/ui/src/components/ThoughtTrace.tsx`）。

import {
	LayoutAnimation,
	Text,
	View,
	createMotion,
	effect,
	reduceMotion,
	signal,
	type JSX,
	type ViewStyle,
} from "nsh"
import { Button } from "nsh/base"
import { Icons } from "../Icons"
import { DemoBlock, Spinner, T } from "./kit"
import { EASE_ARRIVAL, FOCUS_RING, loopValue, MOTION_FEEDBACK } from "./motion"

export type ThinkingVariant = "steps" | "reasoning" | "search" | "coding"

/** 行的运行态：进行中 / 成功 / 失败。 */
export type ThinkingRowState = "running" | "ok" | "error"

export interface ThinkingRow {
	/** 稳定键（`Each` 去重与入场动画的挂点）。 */
	id: string
	/** 主文案。 */
	primary: string
	/** 右侧次要说明（文件名 / 命令 / 站点域名）。 */
	secondary?: string
	/** 次要说明用等宽字体。 */
	mono?: boolean
	/** 增删行数（coding 档的 diff 角标）。 */
	add?: number
	del?: number
	/** 运行态；决定行首标记。 */
	state?: ThinkingRowState
	/** 行首色点档（0/1/2 → accent / warning / success）；search 档不给则按序轮转。 */
	dot?: number
	/** 正文式：多行、灰色、可换行（reasoning 档 / 助理发言）。 */
	prose?: boolean
	/** 跳转地址（search 档的站点链接）。 */
	href?: string
}

const EASE = "cubic-bezier(0.23, 1, 0.32, 1)"

/** 行首色点：14 圆 + 9 白色地球（原版的 `Dot`）。 */
function Dot(props: { tone: number }) {
	const tones = [T.accent, T.warning, T.success]
	return (
		<View
			style={{
				width: 14,
				height: 14,
				flexShrink: 0,
				borderRadius: 999,
				alignItems: "center",
				justifyContent: "center",
				backgroundColor: tones[((props.tone % 3) + 3) % 3],
			}}
		>
			<Icons name="globe" size={9} color="#ffffff" weight={2.5} />
		</View>
	)
}

/** 行首标记：显式状态优先，其次按档位给默认（steps 打勾 / search 色点）。 */
function leadingOf(row: ThinkingRow, variant: ThinkingVariant, index: number): JSX.Element | null {
	if (row.prose) return null
	if (row.state === "running") return <Spinner size={14} color={T.muted} />
	if (row.state === "error") return <Icons name="x" size={14} strokeWidth={2.5} color={T.danger} />
	if (row.dot !== undefined) return <Dot tone={row.dot} />
	if (variant === "search") return <Dot tone={index} />
	if (variant === "steps") return <Icons name="check" size={14} strokeWidth={2.5} color={T.muted} />
	return null
}

/** 单行：入场淡入上浮（逐行 120ms 错峰）＋ 可点时的悬停 / 按下 / 焦点反馈。 */
function ThinkingRowView(props: {
	row: () => ThinkingRow
	index: number
	variant: () => ThinkingVariant
	selectedId: () => string | null
	onSelect: (id: string) => void
	onRowPress?: (row: ThinkingRow) => void
}) {
	const enter = createMotion({
		enter: {
			keyframes: { opacity: [0, 1], translateY: [8, 0] },
			duration: 320,
			easing: EASE_ARRIVAL,
		},
		delay: props.index * 120,
	})
	const row = () => props.row()
	const clickable = () => !!props.onRowPress || !!row().href || props.variant() === "coding"
	const selected = () => props.variant() === "coding" && props.selectedId() === row().id
	const press = () => {
		if (props.onRowPress) props.onRowPress(row())
		else if (props.variant() === "coding") props.onSelect(selected() ? "" : row().id)
	}

	const content = (): JSX.Element => {
		const r = row()
		const lead = leadingOf(r, props.variant(), props.index)
		return (
			<>
				<If when={!!lead}>{lead ?? <View />}</If>
				<Text
					style={{
						flex: 1,
						minWidth: 0,
						numberOfLines: r.prose ? 4 : 1,
						fontSize: 12.5,
						lineHeight: r.prose ? 18 : undefined,
						fontWeight: r.prose ? "400" : "500",
						color: r.prose ? T.muted : T.foreground,
					}}
				>
					{r.primary}
				</Text>
				<If when={!!r.secondary}>
					<Text
						style={{
							flexShrink: 0,
							numberOfLines: 1,
							fontSize: 11.5,
							color: T.muted,
							fontFamily: r.mono ? "monospace" : undefined,
						}}
					>
						{r.secondary ?? ""}
					</Text>
				</If>
				<If when={r.add !== undefined}>
					<View style={{ flexShrink: 0, flexDirection: "row", gap: 3 }}>
						<Text style={{ fontSize: 11, fontFamily: "monospace", color: T.success }}>
							{`+${r.add ?? 0}`}
						</Text>
						<Text style={{ fontSize: 11, fontFamily: "monospace", color: T.danger }}>
							{`−${r.del ?? 0}`}
						</Text>
					</View>
				</If>
			</>
		)
	}

	const rowStyle = (): ViewStyle => ({
		flexDirection: "row",
		alignItems: "center",
		minHeight: 28,
		width: "100%",
		gap: 8,
		borderRadius: 6,
		paddingHorizontal: 6,
		paddingVertical: 2,
		...MOTION_FEEDBACK,
		...(selected() ? { backgroundColor: T.defaultBg } : {}),
		...enter.style,
	})

	return (
		<If when={clickable()} else={<View style={rowStyle()}>{content()}</View>}>
			<Button
				onPress={press}
				accessibilityLabel={row().primary}
				style={rowStyle()}
				hoverStyle={{ backgroundColor: selected() ? T.defaultBg : T.hoverTint }}
				activeStyle={{ transform: [{ scale: 0.99 }] }}
				focusStyle={{ boxShadow: FOCUS_RING }}
			>
				{content()}
			</Button>
		</If>
	)
}

/** 收敛后的表头文案：淡入定格（原版 `fade-in 350ms`）。 */
function SettledLabel(props: { text: () => string }) {
	const enter = createMotion({
		enter: { keyframes: { opacity: [0, 1] }, duration: 350, easing: "easeOut" },
	})
	return (
		<Text style={{ fontSize: 13, fontWeight: "500", color: T.muted, opacity: enter.opacity }}>
			{props.text()}
		</Text>
	)
}

export interface ThinkingTraceProps {
	/** 档位；决定行首默认标记与行内排版。 */
	variant?: ThinkingVariant
	/** 轨迹行；调用方给什么画什么。 */
	rows: () => ThinkingRow[]
	/** 工作态：表头走流式呼吸，行内进行中的一圈转。 */
	working: () => boolean
	/** 工作态表头文案。 */
	activeLabel?: string | (() => string)
	/** 收敛后表头文案。 */
	doneLabel?: string | (() => string)
	/** 展开态（受控）；不传用内部信号，初值取 `defaultExpanded`。 */
	expanded?: () => boolean
	defaultExpanded?: boolean
	onExpandedChange?: (v: boolean) => void
	/** search 档的查询词；给了才画查询行。 */
	query?: () => string | undefined
	/** search 档的「+N 条」尾巴；返回 0 不画。 */
	moreCount?: () => number
	/** 覆盖表头字形（默认四角星）。 */
	icon?: JSX.Element
	/** 整行可点（search 站点链接 / 主 app 里跳工具详情）。 */
	onRowPress?: (row: ThinkingRow) => void
	style?: ViewStyle
}

export function ThinkingTrace(props: ThinkingTraceProps) {
	const variant = () => props.variant ?? "steps"
	const activeLabel = () =>
		typeof props.activeLabel === "function" ? props.activeLabel() : (props.activeLabel ?? "思考中")
	const doneLabel = () =>
		typeof props.doneLabel === "function" ? props.doneLabel() : (props.doneLabel ?? "已完成")

	const internal = signal(props.defaultExpanded ?? true)
	const expanded = () => (props.expanded ? props.expanded() : internal())
	const toggle = () => {
		const next = !expanded()
		// 折叠是挂载 / 卸载，容器高度交给宿主布局动画（transitionProperty 白名单不含
		// `height` / `grid-template-rows`，见 COMPAT C-2）。
		if (!reduceMotion()) LayoutAnimation.easeInEaseOut()
		if (props.expanded) props.onExpandedChange?.(next)
		else internal.set(next)
	}

	const selectedId = signal<string | null>(null)
	const lineH = signal(0)
	// 表头「流式」呼吸：同周期（1.4s）的透明度往返，替代原版的亮带扫描。
	const shimmer = loopValue(0, { from: 0.5, to: 1, duration: 1400 })

	return (
		<View
			style={{
				width: "100%",
				maxWidth: 380,
				flexDirection: "column",
				...props.style,
			}}
		>
			<Button
				onPress={toggle}
				accessibilityLabel={props.working() ? activeLabel() : doneLabel()}
				style={{
					flexDirection: "row",
					alignItems: "center",
					alignSelf: "flex-start",
					gap: 8,
					marginHorizontal: -6,
					paddingHorizontal: 6,
					paddingVertical: 4,
					borderRadius: 8,
					...MOTION_FEEDBACK,
				}}
				hoverStyle={{ backgroundColor: T.hoverTint }}
				activeStyle={{ transform: [{ scale: 0.98 }] }}
				focusStyle={{ boxShadow: FOCUS_RING }}
			>
				<>
					<If
						when={!!props.icon}
						else={
							<Icons
								name="sparkles"
								size={16}
								color={props.working() ? T.foreground : T.muted}
							/>
						}
					>
						{props.icon ?? <View />}
					</If>
					<If when={props.working()} else={<SettledLabel text={doneLabel} />}>
						<Text
							style={{
								fontSize: 13,
								fontWeight: "500",
								color: T.foreground,
								opacity: shimmer,
							}}
						>
							{activeLabel()}
						</Text>
					</If>
					<View
						style={{
							transform: [{ rotate: expanded() ? "180deg" : "0deg" }],
							transitionProperty: "transform",
							transitionDuration: 300,
							transitionTimingFunction: EASE,
						}}
					>
						<Icons name="chevron-down" size={14} strokeWidth={2.2} color={T.muted} />
					</View>
				</>
			</Button>

			{/* 轨迹：展开才挂载（原版的 `grid-template-rows 0fr→1fr` 折叠；宿主的
			    transitionProperty 白名单不含 grid-template-rows，改用挂载 + 布局动画）。 */}
			<If when={expanded()}>
				<View style={{ overflow: "hidden" }}>
					<View style={{ position: "relative", marginTop: 4, marginLeft: 5, paddingLeft: 16 }}>
						<View
							style={{
								position: "absolute",
								left: 3,
								top: -8,
								width: 1,
								height: lineH() > 0 ? lineH() - 2 : 0,
								backgroundColor: T.separator,
							}}
						/>
						<View
							onLayout={({ bounds }) => lineH.set(bounds.size.height)}
							style={{ flexDirection: "column", gap: 4, paddingVertical: 4 }}
						>
							<If when={!!props.query?.()}>
								<View
									style={{
										flexDirection: "row",
										alignItems: "center",
										height: 24,
										gap: 8,
										paddingHorizontal: 6,
									}}
								>
									<Icons name="search" size={14} weight={2} color={T.muted} />
									<Text style={{ fontSize: 12.5, color: T.muted }}>{props.query?.() ?? ""}</Text>
								</View>
							</If>

							<Each of={props.rows()} key={(r) => r.id}>
								{(r, i) => (
									<ThinkingRowView
										row={r}
										index={i()}
										variant={variant}
										selectedId={() => selectedId()}
										onSelect={(id) => selectedId.set(id || null)}
										onRowPress={props.onRowPress}
									/>
								)}
							</Each>

							<If when={(props.moreCount?.() ?? 0) > 0}>
								<Text style={{ fontSize: 12, color: T.muted }}>
									{`+${props.moreCount?.() ?? 0} 条`}
								</Text>
							</If>
						</View>
					</View>
				</View>
			</If>
		</View>
	)
}

// ---------------------------------------------------------------------------
// 画廊示例：四个故事各自自播放一遍序列（同原版的 STAGES 计时）
// ---------------------------------------------------------------------------

const STAGES = [800, 600, 1800, 2600, 1600]

interface Story {
	active: string
	done: string
	query?: string
	rows: ThinkingRow[]
}

const STORIES: Record<ThinkingVariant, Story> = {
	steps: {
		active: "思考中",
		done: "已思考 4 秒",
		rows: [
			{ id: "s1", primary: "阅读口味简报" },
			{ id: "s2", primary: "检索供应商清单" },
			{ id: "s3", primary: "比对风味笔记", secondary: "6 种" },
			{ id: "s4", primary: "撰写冰淇淋报告" },
		],
	},
	reasoning: {
		active: "思考中",
		done: "已思考 4 秒",
		rows: [
			{ id: "r1", primary: "夏季对核果风味的需求走高——桃子与杏子领先。", prose: true },
			{ id: "r2", primary: "在推华夫碗特调之前，我应该先清点蛋筒库存。", prose: true },
		],
	},
	search: {
		active: "正在搜索网页",
		done: "已搜索网页",
		query: "最好的华夫蛋筒供应商",
		rows: [
			{ id: "q1", primary: "Joy Cone", secondary: "joycone.com" },
			{ id: "q2", primary: "WebstaurantStore", secondary: "webstaurantstore.com" },
			{ id: "q3", primary: "The Konery", secondary: "thekonery.com" },
		],
	},
	coding: {
		active: "正在调用工具",
		done: "已运行 3 个工具",
		rows: [
			{ id: "c1", primary: "Read", secondary: "flavors.ts", mono: true },
			{ id: "c2", primary: "Edit", secondary: "ChurnSchedule.tsx", mono: true, add: 74, del: 41 },
			{ id: "c3", primary: "Run", secondary: "npm run freeze", mono: true },
		],
	},
}

/** 一个自播放故事：走一遍 STAGES，中途自动展开、临近收敛时收起。 */
function ThinkingStory(props: { variant: ThinkingVariant }) {
	const story = STORIES[props.variant]
	const stage = signal(0)
	effect(() => {
		if (stage() >= STAGES.length - 1) return
		const t = setTimeout(() => {
			if (!reduceMotion()) LayoutAnimation.easeInEaseOut()
			stage.update((s) => s + 1)
		}, STAGES[stage()])
		return () => clearTimeout(t)
	})
	const manual = signal<boolean | null>(null)
	const working = () => stage() < 3
	const autoExpanded = () => stage() >= 1 && stage() < 4
	const expanded = () => manual() ?? autoExpanded()
	const visible = () =>
		stage() < 2 ? 0 : stage() === 2 ? Math.min(2, story.rows.length) : story.rows.length
	return (
		<ThinkingTrace
			variant={props.variant}
			rows={() => story.rows.slice(0, visible())}
			working={working}
			activeLabel={story.active}
			doneLabel={story.done}
			expanded={expanded}
			onExpandedChange={(v) => manual.set(v)}
			query={() => story.query}
			moreCount={() => (props.variant === "search" && stage() >= 3 ? 7 : 0)}
			onRowPress={props.variant === "search" ? () => {} : undefined}
		/>
	)
}

/** 画廊示例：四档各一条，自播放一遍后停在可手动开合的终态。 */
export function ThinkingTraceDemo() {
	return (
		<View style={{ gap: 32 }}>
			<DemoBlock title="步骤">
				<ThinkingStory variant="steps" />
			</DemoBlock>
			<DemoBlock title="推理">
				<ThinkingStory variant="reasoning" />
			</DemoBlock>
			<DemoBlock title="检索">
				<ThinkingStory variant="search" />
			</DemoBlock>
			<DemoBlock title="工具">
				<ThinkingStory variant="coding" />
			</DemoBlock>
		</View>
	)
}
