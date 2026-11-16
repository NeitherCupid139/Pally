// ThinkingTrace —— 可展开的 agent 轨迹（表头状态 + 可折叠步骤流 + 工具调用紧凑行与文件差异 chips）。
//
// 复刻自 stageshow 的 ThinkingState 与 ToolChips（两组件现已合并统一）：
// 一行状态头（工作态在流式呼吸、收敛后定格成一句话）+ 一条可折叠的轨迹（左侧连接线 + 逐行淡入），
// 点表头手动开合。四种档位决定行首标记与行内排版：
//   steps      步骤清单：进行中转圈、完成打勾
//   reasoning  推理散文：整行正文、灰色、可换行
//   search     联网检索：查询词 + 彩色站点圆点 + 「+N 条」
//   coding     工具轨迹：动作名 + 行内 chip 胶囊 + 文件差异 chips，带执行步骤明细展开与 diff 预览
//
// NSH（[nsh.dev](https://nsh.dev/)）TSX 适配：
// 1. 表头流式文案：透明度呼吸（`loopValue`，1.4s 同档），替代原版 `linear-gradient` / `bg-clip-text`。
// 2. 行的入场：`createMotion` 的 enter（opacity + translateY，曲线用 `EASE_ARRIVAL`）。
// 3. 折叠：宿主 `transitionProperty` 白名单不含 height / grid-template-rows，走「展开才挂载」
//    ＋ `LayoutAnimation.easeInEaseOut()`。
// 4. 悬停换图标：行内 `hovered` 信号配合绝对定位 chevron，悬停/展开时图标淡出换 chevron。
// 5. 悬停 diff 预览：宿主 `tooltip` 属性（`KitTooltip`），浮层卡片包含文件名、增删行与语法 diff。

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
import { Icons, type IconsName } from "../Icons"
import { DemoBlock, KitTooltip, Spinner, T, TShadow } from "./kit"
import { EASE_ARRIVAL, FOCUS_RING, loopValue, MOTION_FEEDBACK } from "./motion"

export type ThinkingVariant = "steps" | "reasoning" | "search" | "coding"

/** 行的运行态：进行中 / 成功 / 失败。 */
export type ThinkingRowState = "running" | "ok" | "error"

export type ToolChipTone = "add" | "del" | "ctx"

export interface ToolChipDetail {
	text: string
	/** `add` 绿 / `del` 红 / 缺省为上下文灰。 */
	tone?: ToolChipTone
}

export interface ToolDiffChip {
	file: string
	add: number
	del: number
}

export interface ThinkingRow {
	/** 稳定键（`Each` 去重与入场动画的挂点）。 */
	id: string
	/** 主文案 / 动作名。 */
	primary: string
	/** 行首图标（工具名对应图标，如 terminal / file / pencil / globe / sparkles / wrench）。 */
	icon?: IconsName
	/** 行内 chip 的文案（文件名 / 命令 / 工具名）。 */
	chip?: string
	/** 右侧次要说明（文件名 / 命令 / 站点域名）。 */
	secondary?: string
	/** 次要说明 / chip 用等宽字体。 */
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
	/** 展开后的明细行（工具执行步骤、diff、输出日志）；空或未提供则不可展开。 */
	detail?: ToolChipDetail[]
	/** 跳转地址（search 档的站点链接）。 */
	href?: string
}

/** 兼容原 ToolChips 的数据结构 */
export interface ToolChipRow {
	id: string
	icon: IconsName
	label: string
	chip: string
	mono?: boolean
	detail: ToolChipDetail[]
}

const EASE = "cubic-bezier(0.23, 1, 0.32, 1)"

const toneColor = (tone?: ToolChipTone) =>
	tone === "add" ? T.success : tone === "del" ? T.danger : T.muted
const toneBg = (tone?: ToolChipTone) =>
	tone === "add" ? T.successSoft : tone === "del" ? T.dangerSoft : "transparent"

/** 悬停 diff 预览：文件名 + 增删 + 逐行 diff（原版的 fixed 浮层卡）。 */
export function DiffCard(props: { file: string; add: number; del: number; lines: ToolChipDetail[] }) {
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
					<Text
						style={{
							fontSize: 11,
							fontFamily: "monospace",
							fontVariant: ["tabular-nums"],
							color: T.success,
						}}
					>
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
export function DiffChip(props: {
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

/** 行首标记：显式状态优先，其次按档位给默认（steps 打勾 / search 色点 / 工具图标）。 */
function leadingOf(row: ThinkingRow, variant: ThinkingVariant, index: number): JSX.Element | null {
	if (row.prose) return null
	if (row.state === "running") return <Spinner size={14} color={T.muted} />
	if (row.state === "error") return <Icons name="x" size={14} strokeWidth={2.5} color={T.danger} />
	if (row.dot !== undefined) return <Dot tone={row.dot} />
	if (variant === "search") return <Dot tone={index} />
	if (row.icon) return <Icons name={row.icon} size={13} color={T.muted} />
	if (variant === "steps" || row.state === "ok") return <Icons name="check" size={14} strokeWidth={2.5} color={T.muted} />
	return null
}

/** 单行：入场淡入上浮（逐行 120ms 错峰）＋ 可点时的悬停 / 按下 / 焦点反馈 + 行内 chip 与展开明细。 */
function ThinkingRowView(props: {
	row: () => ThinkingRow
	index: number
	variant: () => ThinkingVariant
	selectedId: () => string | null
	onSelect: (id: string) => void
	onRowPress?: (row: ThinkingRow) => void
	onRowToggle?: (id: string) => void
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
	const hovered = signal(false)
	const openRow = signal(false)

	const expandable = () => (row().detail?.length ?? 0) > 0
	const showsChevron = () => expandable() && (hovered() || openRow())
	const clickable = () => !!props.onRowPress || !!row().href || props.variant() === "coding" || expandable()
	const selected = () => props.variant() === "coding" && props.selectedId() === row().id

	const toggleDetail = () => {
		if (!expandable()) return
		if (!reduceMotion()) LayoutAnimation.easeInEaseOut()
		const next = !openRow()
		openRow.set(next)
		props.onRowToggle?.(row().id)
	}

	const press = () => {
		if (expandable()) toggleDetail()
		if (props.onRowPress) props.onRowPress(row())
		else if (props.variant() === "coding") props.onSelect(selected() ? "" : row().id)
	}

	const content = (): JSX.Element => {
		const r = row()
		const lead = leadingOf(r, props.variant(), props.index)
		return (
			<>
				<If when={expandable()}>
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
							{lead ?? <Icons name={r.icon ?? "wrench"} size={13} color={T.muted} />}
						</View>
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
					</View>
				</If>
				<If when={!expandable() && !!lead}>
					{lead ?? <View />}
				</If>
				<Text
					style={{
						flex: r.chip ? undefined : 1,
						flexShrink: r.chip ? 0 : 1,
						minWidth: 0,
						numberOfLines: r.prose ? 4 : 1,
						fontSize: 12.5,
						lineHeight: r.prose ? 18 : undefined,
						fontWeight: r.prose ? "400" : r.chip ? "600" : "500",
						color: r.prose ? T.muted : T.foreground,
					}}
				>
					{r.primary}
				</Text>
				<If when={!!r.chip}>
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
								fontFamily: r.mono ? "monospace" : undefined,
							}}
						>
							{r.chip ?? ""}
						</Text>
					</View>
				</If>
				<If when={!r.chip && !!r.secondary}>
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
						<Text
							style={{
								fontSize: 11,
								fontFamily: "monospace",
								fontVariant: ["tabular-nums"],
								color: T.success,
							}}
						>
							{`+${r.add ?? 0}`}
						</Text>
						<If when={(r.del ?? 0) > 0}>
							<Text
								style={{
									fontSize: 11,
									fontFamily: "monospace",
									fontVariant: ["tabular-nums"],
									color: T.danger,
								}}
							>
								{`−${r.del ?? 0}`}
							</Text>
						</If>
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
	})

	return (
		<View
			onMouseEnter={() => hovered.set(true)}
			onMouseLeave={() => hovered.set(false)}
			style={{ width: "100%", ...enter.style }}
		>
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

			{/* 展开明细：一条竖线 + 逐行文本（支持 add / del / ctx 高亮） */}
			<If when={openRow() && expandable()}>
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
					<Each of={row().detail ?? []} key={(l) => l.text}>
						{(l) => (
							<View style={{ flexDirection: "row", gap: 6, alignItems: "center" }}>
								<If when={l().tone === "add" || l().tone === "del"}>
									<Text
										style={{
											width: 10,
											fontSize: 11,
											fontFamily: "monospace",
											color: toneColor(l().tone),
										}}
									>
										{l().tone === "add" ? "+" : "−"}
									</Text>
								</If>
								<Text
									style={{
										flex: 1,
										numberOfLines: 1,
										fontSize: 11.5,
										lineHeight: 18,
										fontFamily: row().mono ? "monospace" : undefined,
										color: toneColor(l().tone),
									}}
								>
									{l().text}
								</Text>
							</View>
						)}
					</Each>
				</View>
			</If>
		</View>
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
	/** 自定义静态/折叠头文案（如「4 次工具调用，2 条消息」）；若给定则在非 working 态优先显示。 */
	header?: string | (() => string)
	/** 展开态（受控）；不传用内部信号，初值取 `defaultExpanded`。 */
	expanded?: () => boolean
	defaultExpanded?: boolean
	onExpandedChange?: (v: boolean) => void
	/** search 档的查询词；给了才画查询行。 */
	query?: () => string | undefined
	/** search 档的「+N 条」尾巴；返回 0 不画。 */
	moreCount?: () => number
	/** 文件差异 chips；不给或空数组不画。 */
	diffs?: () => ToolDiffChip[]
	/** 某文件的 diff 正文（用于悬停 diff 预览卡）。 */
	diffLines?: (file: string) => ToolChipDetail[]
	/** diff chips 末尾的「+N 条」说明文案。 */
	diffsMoreLabel?: string
	/** 某行展开/收起明细回调。 */
	onRowToggle?: (id: string) => void
	/** 覆盖表头字形（默认四角星）。 */
	icon?: JSX.Element
	/** 整行可点（search 站点链接 / 主 app 里跳工具详情）。 */
	onRowPress?: (row: ThinkingRow) => void
	style?: ViewStyle
}

export function ThinkingTrace(props: ThinkingTraceProps) {
	const variant = () => props.variant ?? "steps"
	const customHeader = () => (typeof props.header === "function" ? props.header() : props.header)
	const activeLabel = () =>
		customHeader() ??
		(typeof props.activeLabel === "function" ? props.activeLabel() : (props.activeLabel ?? "思考中"))
	const doneLabel = () =>
		customHeader() ??
		(typeof props.doneLabel === "function" ? props.doneLabel() : (props.doneLabel ?? "已完成"))

	const internal = signal(props.defaultExpanded ?? true)
	const expanded = () => (props.expanded ? props.expanded() : internal())
	const toggle = () => {
		const next = !expanded()
		if (!reduceMotion()) LayoutAnimation.easeInEaseOut()
		if (props.expanded) props.onExpandedChange?.(next)
		else internal.set(next)
	}

	const selectedId = signal<string | null>(null)
	const lineH = signal(0)
	const shimmer = loopValue(0, { from: 0.5, to: 1, duration: 1400 })
	const diffs = () => props.diffs?.() ?? []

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
										onRowToggle={props.onRowToggle}
									/>
								)}
							</Each>

							<If when={(props.moreCount?.() ?? 0) > 0}>
								<Text style={{ fontSize: 12, color: T.muted }}>
									{`+${props.moreCount?.() ?? 0} 条`}
								</Text>
							</If>

							{/* 文件差异 chips */}
							<If when={diffs().length > 0}>
								<View
									style={{
										marginTop: 8,
										flexDirection: "row",
										flexWrap: "wrap",
										gap: 6,
										borderTopWidth: 1,
										borderTopColor: T.separator,
										paddingTop: 8,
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
									<If when={!!props.diffsMoreLabel}>
										<Button
											accessibilityLabel={props.diffsMoreLabel ?? ""}
											style={{
												height: 28,
												flexDirection: "row",
												alignItems: "center",
												paddingHorizontal: 6,
											}}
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
												{props.diffsMoreLabel ?? ""}
											</Text>
										</Button>
									</If>
								</View>
							</If>
						</View>
					</View>
				</View>
			</If>
		</View>
	)
}

export interface ToolChipsProps {
	/** 折叠头文案（如「4 次工具调用，2 条消息」）。 */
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

/** ToolChips —— 现已并入 ThinkingTrace 的工具调用紧凑视图封装。 */
export function ToolChips(props: ToolChipsProps) {
	const header = () => (typeof props.header === "function" ? props.header() : props.header)
	const thinkingRows = () =>
		props.rows().map((r) => ({
			id: r.id,
			icon: r.icon,
			primary: r.label,
			chip: r.chip,
			mono: r.mono,
			detail: r.detail,
		}))
	return (
		<ThinkingTrace
			variant="coding"
			header={header}
			rows={thinkingRows}
			working={() => false}
			defaultExpanded={props.defaultOpen ?? true}
			diffs={props.diffs}
			diffLines={props.diffLines}
			diffsMoreLabel={props.moreLabel}
			onRowToggle={props.onRowToggle}
			style={{ maxWidth: 320, ...props.style }}
		/>
	)
}

// ---------------------------------------------------------------------------
// 画廊示例：四个故事各自自播放一遍序列
// ---------------------------------------------------------------------------

const STAGES = [800, 600, 1800, 2600, 1600]

interface Story {
	active: string
	done: string
	query?: string
	rows: ThinkingRow[]
}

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
		done: "已运行 4 个工具",
		rows: [
			{
				id: "c1",
				icon: "file",
				primary: "读取配置",
				chip: "flavors.ts",
				mono: true,
				detail: [{ text: "export const flavors = ['matcha', 'peach'];", tone: "ctx" }],
			},
			{
				id: "c2",
				icon: "pencil",
				primary: "更新排期",
				chip: "ChurnSchedule.tsx",
				mono: true,
				add: 74,
				del: 41,
				detail: [
					{ text: "+ const windows = slots.filter((s) => s.temp <= -12)", tone: "add" },
					{ text: "+ return schedule(windows, { hero: \"开心果\" })", tone: "add" },
				],
			},
			{
				id: "c3",
				icon: "terminal",
				primary: "构建校验",
				chip: "npm run freeze",
				mono: true,
				detail: [{ text: "✓ 1.2 秒构建完成" }, { text: "✓ 34 项检查通过" }],
			},
			{
				id: "c4",
				icon: "sparkles",
				primary: "读取图表",
				chip: "flavor-chart.png",
				mono: true,
				detail: [
					{ text: "1280 × 720 · 折线图，三个夏天。" },
					{ text: "薄荷脆在 7 月前上涨 12%。" },
				],
			},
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
			diffs={() => (props.variant === "coding" && stage() >= 3 ? DEMO_DIFFS : [])}
			diffLines={(file) => DEMO_DIFF_LINES[file] ?? []}
			diffsMoreLabel={props.variant === "coding" && stage() >= 3 ? "+2 条" : undefined}
			onRowPress={props.variant === "search" ? () => {} : undefined}
		/>
	)
}

/** 画廊示例：四档各一条，自播放一遍后停在可手动开合的终态。 */
export function ThinkingTraceDemo() {
	return (
		<View style={{ gap: 32 }}>
			<DemoBlock title="步骤（Steps）">
				<ThinkingStory variant="steps" />
			</DemoBlock>
			<DemoBlock title="推理（Reasoning）">
				<ThinkingStory variant="reasoning" />
			</DemoBlock>
			<DemoBlock title="检索（Search）">
				<ThinkingStory variant="search" />
			</DemoBlock>
			<DemoBlock title="工具与文件差异（Coding / ToolChips 合并）">
				<ThinkingStory variant="coding" />
			</DemoBlock>
		</View>
	)
}

const TOOL_CHIPS_DEMO_ROWS: ToolChipRow[] = [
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
		detail: [{ text: "✓ 1.2 秒构建完成" }, { text: "✓ 34 项检查通过" }],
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

function ToolChipsStory() {
	const step = signal(0)
	const total = TOOL_CHIPS_DEMO_ROWS.length + 1
	effect(() => {
		if (step() >= total) return
		const t = setTimeout(() => {
			if (!reduceMotion()) LayoutAnimation.easeInEaseOut()
			step.update((s) => s + 1)
		}, 700)
		return () => clearTimeout(t)
	})
	return (
		<ToolChips
			header={`${TOOL_CHIPS_DEMO_ROWS.length} 次工具调用，2 条消息`}
			rows={() => TOOL_CHIPS_DEMO_ROWS.slice(0, step())}
			diffs={() => (step() >= total ? DEMO_DIFFS : [])}
			diffLines={(file) => DEMO_DIFF_LINES[file] ?? []}
			moreLabel="+2 条"
		/>
	)
}

export function ToolChipsDemo() {
	return (
		<DemoBlock title="工具调用（ToolChips 预设）">
			<ToolChipsStory />
		</DemoBlock>
	)
}
