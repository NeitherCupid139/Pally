// TaskRows —— 任务行清单：状态圆环 / 徽标 + 结果胶囊 + 可展开明细。
//
// 复刻自 stageshow 的 TaskRows：每行一个任务（标签 + 数量 + 状态），进行中是一圈
// 扫动的圆环（环心是步号），终态换成绿勾 / 红叉徽标并给「已完成 / 失败（重试）」胶囊；
// 整行可点开，明细行沿一条竖线落下。每行是一张独立圆角卡——原版的 `list` 档（各行
// 贴成一列、行间发丝线）按人工指示（2026-11-12）移除，不再有 `variant`。
//
// NSH（[nsh.dev](https://nsh.dev/)）适配：
// 1. 圆环是 `Canvas` 自绘（NSH 没有 SVG）：底环 + 28% 弧，弧随 `createAnimatedValue`
//    的 0→360 旋转（1.1s 线性无限，同原版 `spin`），减少动态时静止。
// 2. 明细的展开在原版是 `grid-template-rows 0fr → 1fr`；宿主 `transitionProperty`
//    白名单不含它（COMPAT C-2），改成挂载 + `LayoutAnimation.easeInEaseOut()`。
// 3. 行入场是 `fade-up 450ms` 逐行 80ms 错峰，走 `createMotion` 的 enter；徽标 / 胶囊
//    的 `pop-in` / `fade-in` 各给一条 enter。
// 4. 原版那个「序列」演示（pending → failed → completed）留在画廊；组件只认
//    `pending / running / done / failed` 四态，由调用方给（主 app 用任务状态驱动）。

import {
	Canvas,
	LayoutAnimation,
	Text,
	View,
	createAnimatedValue,
	createMotion,
	effect,
	reduceMotion,
	signal,
	type JSX,
	type ViewStyle,
} from "nsgo"
import { Button } from "nsgo/base"
import { Icons } from "../Icons"
import { DemoBlock, T } from "./kit"
import { EASE_ARRIVAL, FOCUS_RING } from "./motion"

export type TaskRowStatus = "pending" | "running" | "waiting" | "done" | "failed" | "stopped"

/** CLI 任务态 → 中文标签：给不走 `TaskRows` 状态环的地方（任务页本机任务卡等）
 * 统一口径，避免直接把 `waiting_approval` 这类英文原串亮给用户。 */
export const TASK_STATE_LABELS: Record<string, string> = {
	queued: "排队中",
	running: "运行中",
	waiting_approval: "待审批",
	succeeded: "已完成",
	failed: "失败",
	timed_out: "超时",
	rejected: "已拒绝",
	cancelled: "已取消",
	interrupted: "已中断",
}

export const taskStateLabel = (state: string): string => TASK_STATE_LABELS[state] ?? state

export interface TaskRowDetail {
	label: string
	meta: string
}

export interface TaskRowItem {
	/** 稳定键。 */
	id: string
	label: string
	/** 右侧数量 / 规模的说明；不给不画。 */
	amount?: string
	status: TaskRowStatus
	/** 进行中的步号（环心数字）。 */
	step?: number
	/** 展开后的明细；空数组 → 该行不可展开。 */
	details: TaskRowDetail[]
	/** 明细行用等宽字体。 */
	detailMono?: boolean
	/** 失败胶囊上的重试标是否转（正在重试）。 */
	retrying?: boolean
}

export interface TaskRowsLabels {
	completed: string
	failed: string
	/** 既非完成也非失败的终态（取消 / 中断）。 */
	stopped: string
	/** 需要用户审批或介入处理。 */
	waiting?: string
}

const DEFAULT_LABELS: Required<TaskRowsLabels> = {
	completed: "已完成",
	failed: "失败",
	stopped: "已停止",
	waiting: "待处理",
}

/** 圆环旋转角度：仅当该行在跑时启动（0→360，1.1s 线性无限）。 */
function useRingSpin(active: () => boolean) {
	const still = reduceMotion()
	const spin = createAnimatedValue(0)
	effect(() => {
		const on = active()
		if (!on || still) {
			spin.set(0)
			return
		}
		spin.set(0)
		void spin.keyframes([0, 360], { duration: 1100, iterations: "infinite", easing: "linear" })
	})
	return spin
}

/** 状态圆环：底环 + 28% 弧（弧随 `spin` 转），环心是步号。 */
function SpinnerRing(props: { active: () => boolean; step?: number }) {
	const spin = useRingSpin(props.active)
	const size = 24
	const stroke = 2
	const r = (size - stroke) / 2
	return (
		<View style={{ width: size, height: size, flexShrink: 0, alignItems: "center", justifyContent: "center" }}>
			<View style={{ position: "absolute", width: size, height: size, transform: [{ rotate: spin }] }}>
				<Canvas
					style={{ width: size, height: size }}
					draw={(cx) => {
						cx.lineWidth = stroke
						cx.strokeStyle = T.separator
						cx.beginPath()
						cx.arc(size / 2, size / 2, r, 0, Math.PI * 2)
						cx.stroke()
						if (props.active()) {
							cx.strokeStyle = T.muted
							cx.lineCap = "round"
							cx.beginPath()
							cx.arc(size / 2, size / 2, r, 0, Math.PI * 2 * 0.28)
							cx.stroke()
						}
					}}
				/>
			</View>
			<Text style={{ fontSize: 10.5, fontWeight: "600", fontVariant: ["tabular-nums"], color: T.foreground }}>
				{props.step ?? ""}
			</Text>
		</View>
	)
}

/** 状态徽标：绿勾 / 黄叹号（待处理）/ 红叉 / 灰横，入场弹一下。 */
function Badge(props: { tone: "red" | "green" | "amber" | "gray"; children: JSX.Element }) {
	const enter = createMotion({
		enter: { keyframes: { opacity: [0, 1], scale: [0.6, 1] }, duration: 300, easing: EASE_ARRIVAL },
	})
	const bg = () =>
		props.tone === "red"
			? T.danger
			: props.tone === "green"
				? T.success
				: props.tone === "amber"
					? T.warning
					: T.muted
	return (
		<View
			style={{
				width: 20,
				height: 20,
				flexShrink: 0,
				borderRadius: 999,
				alignItems: "center",
				justifyContent: "center",
				backgroundColor: bg(),
				...enter.style,
			}}
		>
			{props.children}
		</View>
	)
}

/** 结果胶囊：已完成（绿）/ 待处理（黄）/ 失败 + 重试（红）/ 已停止（灰）。 */
function StatusPill(props: { tone: "red" | "green" | "amber" | "gray"; label: string; retry?: () => boolean }) {
	const enter = createMotion({
		enter: { keyframes: { opacity: [0, 1] }, duration: 200, easing: "easeOut" },
	})
	const spin = useRingSpin(() => (props.retry ? props.retry() : false))
	const bg = () =>
		props.tone === "red"
			? T.dangerSoft
			: props.tone === "green"
				? T.successSoft
				: props.tone === "amber"
					? T.warningSoft
					: T.defaultBg
	const fg = () =>
		props.tone === "red"
			? T.dangerSoftFg
			: props.tone === "green"
				? T.successSoftFg
				: props.tone === "amber"
					? T.warningSoftFg
					: T.muted
	return (
		<View
			style={{
				height: 22,
				flexShrink: 0,
				flexDirection: "row",
				alignItems: "center",
				gap: 6,
				borderRadius: 999,
				paddingHorizontal: 8,
				backgroundColor: bg(),
				opacity: enter.opacity,
			}}
		>
			<Text style={{ fontSize: 11.5, fontWeight: "500", color: fg() }}>{props.label}</Text>
			<If when={props.retry ? props.retry() : false}>
				<View style={{ transform: [{ rotate: spin }] }}>
					<Icons name="rotate-ccw" size={12} color={fg()} />
				</View>
			</If>
		</View>
	)
}

/** 行首徽标位：done / waiting / failed / stopped / pending·running 五支。 */
function RowBadge(props: { row: () => TaskRowItem }) {
	const status = () => props.row().status
	return (
		<If
			when={status() === "done"}
			else={
				<If
					when={status() === "waiting"}
					else={
						<If
							when={status() === "failed"}
							else={
								<If
									when={status() === "stopped"}
									else={
										<SpinnerRing
											active={() => status() === "running"}
											step={props.row().step}
										/>
									}
								>
									<Badge tone="gray">
										<Icons name="minus" size={12} strokeWidth={3.5} color="#ffffff" />
									</Badge>
								</If>
							}
						>
							<Badge tone="red">
								<Icons name="x" size={12} strokeWidth={3.5} color="#ffffff" />
							</Badge>
						</If>
					}
				>
					<Badge tone="amber">
						<Text style={{ fontSize: 13, fontWeight: "800", lineHeight: 14, color: "#ffffff" }}>!</Text>
					</Badge>
				</If>
			}
		>
			<Badge tone="green">
				<Icons name="check" size={13} strokeWidth={3.5} color="#ffffff" />
			</Badge>
		</If>
	)
}

/** 一条明细：左说明 + 右等宽值，出现时淡入上浮。 */
function DetailLine(props: { label: () => string; meta: () => string; mono?: boolean }) {
	const enter = createMotion({
		enter: { keyframes: { opacity: [0, 1], translateY: [6, 0] }, duration: 300, easing: EASE_ARRIVAL },
	})
	return (
		<View
			style={{
				flexDirection: "row",
				alignItems: "center",
				justifyContent: "space-between",
				gap: 8,
				...enter.style,
			}}
		>
			<Text style={{ flex: 1, minWidth: 0, numberOfLines: 1, fontSize: 12, color: T.muted }}>
				{props.label()}
			</Text>
			<Text
				style={{
					flexShrink: 0,
					fontSize: 11.5,
					fontVariant: ["tabular-nums"],
					color: T.muted,
					fontFamily: props.mono ? "monospace" : undefined,
				}}
			>
				{props.meta()}
			</Text>
		</View>
	)
}

/** 单行：有明细时整行可点开 ＋ 悬停 / 按下 / 焦点反馈。 */
function TaskRowView(props: {
	row: () => TaskRowItem
	index: number
	open: () => boolean
	labels: TaskRowsLabels
	onToggle: (id: string) => void
	/** 给了就把「整行」让给这个动作（主 app 里 = 打开任务详情），
	 *  展开明细改由尾部的 chevron 单独承担。 */
	onRowPress?: (id: string) => void
}) {
	const enter =
		props.index < 10
			? createMotion({
					enter: { keyframes: { opacity: [0, 1], translateY: [8, 0] }, duration: 320, easing: EASE_ARRIVAL },
					delay: Math.min(props.index, 6) * 45,
				})
			: null
	const row = () => props.row()
	const expandable = () => row().details.length > 0
	const toggle = () => {
		if (!expandable()) return
		if (!reduceMotion()) LayoutAnimation.easeInEaseOut()
		props.onToggle(row().id)
	}
	/** 有 `onRowPress` 时整行让给它，展开只走尾部 chevron。 */
	const press = () => (props.onRowPress ? props.onRowPress(row().id) : toggle())
	const shell = (): ViewStyle => ({
		flexDirection: "column",
		alignSelf: "stretch",
		overflow: "hidden",
		borderRadius: props.open() ? 14 : 22,
		backgroundColor: T.surface,
		boxShadow: "0 1px 3px rgba(0,0,0,0.06), 0 0 0 1px rgba(0,0,0,0.04)",
		// 圆角 / 底色 300ms（原版 `transition-[border-radius,background-color]`）。
		transitionProperty: "border-radius, colors, opacity, transform, shadow",
		transitionDuration: 300,
		transitionTimingFunction: "cubic-bezier(0.23, 1, 0.32, 1)",
		...(enter?.style ?? {}),
	})

	const body = (): JSX.Element => (
		<>
			<View style={{ width: 24, flexShrink: 0, alignItems: "center", justifyContent: "center" }}>
				<RowBadge row={row} />
			</View>
			<Text
				style={{
					flex: 1,
					minWidth: 0,
					numberOfLines: 1,
					fontSize: 13,
					fontWeight: "500",
					color: T.foreground,
				}}
			>
				{row().label}
			</Text>
			<If when={!!row().amount}>
				<Text style={{ flexShrink: 0, fontSize: 12.5, fontVariant: ["tabular-nums"], color: T.muted }}>
					{row().amount ?? ""}
				</Text>
			</If>
			<If when={row().status === "done"}>
				<StatusPill tone="green" label={props.labels.completed} />
			</If>
			<If when={row().status === "waiting"}>
				<StatusPill tone="amber" label={props.labels.waiting ?? DEFAULT_LABELS.waiting} />
			</If>
			<If when={row().status === "failed"}>
				<StatusPill tone="red" label={props.labels.failed} retry={() => !!row().retrying} />
			</If>
			<If when={row().status === "stopped"}>
				<StatusPill tone="gray" label={props.labels.stopped} />
			</If>
			<If when={expandable()}>
				<If
					when={!!props.onRowPress}
					else={
						<View
							style={{
								width: 28,
								height: 28,
								flexShrink: 0,
								marginLeft: -8,
								alignItems: "center",
								justifyContent: "center",
								transform: [{ rotate: props.open() ? "180deg" : "0deg" }],
								transitionProperty: "transform",
								transitionDuration: 300,
								transitionTimingFunction: "cubic-bezier(0.23, 1, 0.32, 1)",
							}}
						>
							<Icons name="chevron-down" size={15} strokeWidth={2.2} color={T.muted} />
						</View>
					}
				>
					<Button
						onPress={toggle}
						accessibilityLabel={row().label}
						style={{ width: 28, height: 28, flexShrink: 0, marginLeft: -8, alignItems: "center", justifyContent: "center" }}
						hoverStyle={{ backgroundColor: T.hoverTint }}
						focusStyle={{ boxShadow: FOCUS_RING }}
					>
						<View
							style={{
								transform: [{ rotate: props.open() ? "180deg" : "0deg" }],
								transitionProperty: "transform",
								transitionDuration: 300,
								transitionTimingFunction: "cubic-bezier(0.23, 1, 0.32, 1)",
							}}
						>
							<Icons name="chevron-down" size={15} strokeWidth={2.2} color={T.muted} />
						</View>
					</Button>
				</If>
			</If>
		</>
	)

	return (
		<View style={shell()}>
			<Button
				onPress={press}
				accessibilityLabel={row().label}
				style={{
					height: 44,
					width: "100%",
					flexDirection: "row",
					alignItems: "center",
					gap: 10,
					paddingHorizontal: 10,
				}}
				hoverStyle={{ backgroundColor: T.hoverTint }}
				focusStyle={{ boxShadow: FOCUS_RING }}
			>
				{body()}
			</Button>

			{/* 明细：沿行首那 24 宽的中线落一条竖线，右侧列明细行。 */}
			<If when={props.open()}>
				<View
					style={{
						flexDirection: "row",
						alignItems: "stretch",
						gap: 10,
						paddingHorizontal: 10,
						paddingBottom: 10,
					}}
				>
					<View style={{ width: 24, flexShrink: 0, alignItems: "center" }}>
						<View style={{ width: 1, flex: 1, backgroundColor: T.separator }} />
					</View>
					<View style={{ flex: 1, minWidth: 0, flexDirection: "column", gap: 6, paddingTop: 2 }}>
						<Each of={row().details} key={(d) => d.label}>
							{(d) => (
								<DetailLine
									label={() => d().label}
									meta={() => d().meta}
									mono={row().detailMono}
								/>
							)}
						</Each>
					</View>
				</View>
			</If>
		</View>
	)
}

export interface TaskRowsProps {
	rows: () => TaskRowItem[]
	labels?: Partial<TaskRowsLabels>
	/** 受控展开集；不传用内部信号，初值取 `defaultOpenId`。 */
	openIds?: () => string[]
	defaultOpenId?: string
	onRowToggle?: (id: string, open: boolean) => void
	/** 整行点击的动作（给了就顶掉「整行=展开」，展开交给尾部 chevron）。 */
	onRowPress?: (id: string) => void
	/** 容器样式覆盖（如侧边栏宽屏时解除默认 maxWidth: 440 限制）。 */
	style?: ViewStyle
}

export function TaskRows(props: TaskRowsProps) {
	const labels: TaskRowsLabels = { ...DEFAULT_LABELS, ...(props.labels ?? {}) }
	const internal = signal<string[]>(props.defaultOpenId ? [props.defaultOpenId] : [])
	const openIds = () => (props.openIds ? props.openIds() : internal())
	const isOpen = (id: string) => openIds().includes(id)
	const toggle = (id: string) => {
		if (props.openIds) {
			props.onRowToggle?.(id, !isOpen(id))
			return
		}
		const next = isOpen(id) ? internal().filter((x) => x !== id) : [...internal(), id]
		internal.set(next)
		props.onRowToggle?.(id, next.includes(id))
	}
	return (
		<View
			style={[
				{
					width: "100%",
					maxWidth: 440,
					flexDirection: "column",
					gap: 8,
				},
				props.style,
			]}
		>
			<Each of={props.rows()} key={(r) => r.id}>
				{(r, i) => (
					<TaskRowView
						row={r}
						index={i()}
						open={() => isOpen(r().id)}
						labels={labels}
						onToggle={toggle}
						onRowPress={props.onRowPress}
					/>
				)}
			</Each>
		</View>
	)
}

// ---------------------------------------------------------------------------
// 画廊示例：原版的「序列」演示（pending → failed → completed）
// ---------------------------------------------------------------------------

const TICKS = [600, 900, 2400, 1400, 2400, 600]

const DEMO_ROWS: Omit<TaskRowItem, "status">[] = [
	{
		id: "verify",
		label: "核验供应商档案",
		amount: "12 家",
		details: [
			{ label: "比对税号与联系方式", meta: "12/12" },
			{ label: "标出过期记录", meta: "0" },
		],
	},
	{
		id: "index",
		label: "生成补货任务清单",
		amount: "7 个 SKU",
		step: 2,
		details: [
			{ label: "读取 POS 导出", meta: "3 个文件" },
			{ label: "评估缺货风险", meta: "68%" },
		],
	},
	{
		id: "draft",
		label: "起草供应商邮件",
		amount: "2 封",
		step: 3,
		details: [
			{ label: "蛋筒供应商跟进", meta: "草稿" },
			{ label: "开心果补货通知", meta: "草稿" },
		],
	},
]

/** 演示：第 2 行停在运行中，第 3 行走完 pending → 失败 → 已完成。 */
function TaskRowsStory() {
	const tick = signal(0)
	effect(() => {
		const t = tick()
		if (t >= TICKS.length - 1) return
		const timer = setTimeout(() => tick.update((x) => x + 1), TICKS[t])
		return () => clearTimeout(timer)
	})
	const manual = signal<string[] | null>(null)
	const seq: TaskRowStatus = tick() < 3 ? "pending" : tick() === 3 ? "failed" : "done"
	const rows = (): TaskRowItem[] => [
		{ ...DEMO_ROWS[0], status: "done" },
		{ ...DEMO_ROWS[1], status: "running" },
		{ ...DEMO_ROWS[2], status: seq, retrying: seq === "failed" },
	]
	return (
		<TaskRows
			rows={rows}
			labels={{ completed: "已完成", failed: "失败", stopped: "已停止" }}
			openIds={() => manual() ?? (tick() >= 2 && tick() < 4 ? ["index"] : [])}
			onRowToggle={(id, open) => {
				const base = manual() ?? (tick() >= 2 && tick() < 4 ? ["index"] : [])
				manual.set(open ? [...base, id] : base.filter((x) => x !== id))
			}}
		/>
	)
}

export function TaskRowsDemo() {
	return (
		<DemoBlock title="序列">
			<TaskRowsStory />
		</DemoBlock>
	)
}
