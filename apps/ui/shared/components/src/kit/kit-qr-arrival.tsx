// 套件 · 二维码抵达 —— QrArrivalCanvas（静态 Canvas + 原生 UI 线程动效）。
//
// 静态 `<Canvas>` 仅在二维码内容或尺寸变化时绘制一次，并按行合并连续深色模块以
// 减少原生 `fillRect` 指令数；展开 / 收起由 `createMotion` 在 UI 线程驱动
// （opacity + scale + translateY），零 JS 逐帧重绘，并自动遵循系统「减少动态效果」。

import {
	Canvas,
	View,
	computed,
	createMotion,
	effect,
	signal,
	type CanvasRenderingContext2D,
} from "nsgo"
import { DemoBlock, StyledButton } from "./kit"
import { TDistance, TDuration, TEase, TScale } from "./motion"
import { space } from "./tokens"
import { encodeQr, type QrMatrix } from "./qr-encode"

const INK = "#141416"
const PAPER = "#FCFCFC"
/** 演示尺寸：16 点/模块（21 模块 → 336）+ 两侧各 62 的舞台余量 = 460。 */
const DEMO_CELL = 16
const MARGIN = 62
/** 演示码：17 字节，正好 v1（21×21）。 */
const DEMO_VALUE = "pally://pair/afyw"

function read<T>(value: T | (() => T)): T {
	return typeof value === "function" ? (value as () => T)() : value
}

/** 演示尺寸按 1:1；弹窗里缩小 cell 时余量等比缩，QR 仍居中。 */
function marginFor(cell: number): number {
	return Math.max(8, Math.round((MARGIN * cell) / DEMO_CELL))
}

interface DarkRun {
	x: number
	y: number
	w: number
}

interface Model {
	cell: number
	stage: number
	runs: DarkRun[]
}

/** 按行合并相邻深色模块，把几百至上千次 `fillRect` 压缩到最小指令数。 */
function buildModel(qr: QrMatrix, cell: number): Model {
	const stage = qr.size * cell + marginFor(cell) * 2
	const origin = (stage - qr.size * cell) / 2
	const runs: DarkRun[] = []
	for (let row = 0; row < qr.size; row++) {
		const line = qr.modules[row]
		const y = origin + row * cell
		let col = 0
		while (col < qr.size) {
			if (!line[col]) {
				col++
				continue
			}
			const start = col
			while (col < qr.size && line[col]) col++
			runs.push({
				x: origin + start * cell,
				y,
				w: (col - start) * cell,
			})
		}
	}
	return { cell, stage, runs }
}

function drawStaticQr(ctx: CanvasRenderingContext2D, model: Model) {
	ctx.save()
	ctx.fillStyle = PAPER
	ctx.fillRect(0, 0, model.stage, model.stage)
	ctx.fillStyle = INK
	for (const run of model.runs) {
		ctx.fillRect(run.x, run.y, run.w, model.cell)
	}
	ctx.restore()
}

export interface QrArrivalProps {
	/** 二维码内容（配对链接等）。 */
	value: string | (() => string)
	/** 展开 / 收起。必须是访问器：组件体只跑一次。 */
	open: () => boolean
	/** 兼容保留字段。 */
	variant?: "dust"
	/** 每模块点数；默认 16（与演示同）。 */
	cell?: number
	/** 入场速率，1 = 默认；<1 放慢，>1 加快。 */
	speed?: number
}

/** 抵达二维码：静态 Canvas 自绘 + 原生 UI 线程入场/退场动效。 */
export function QrArrivalCanvas(props: QrArrivalProps) {
	const cellValue = () => Math.max(4, Math.round(props.cell ?? DEMO_CELL))
	const qr = computed(() => {
		try {
			return encodeQr(read(props.value))
		} catch {
			return null
		}
	})
	const model = computed(() => {
		const matrix = qr()
		return matrix ? buildModel(matrix, cellValue()) : null
	})
	const stage = computed(() => model()?.stage ?? 0)

	const speed = Math.max(0.25, Math.min(4, props.speed ?? 1))
	const enterDuration = Math.round(TDuration.fast / speed)
	const motion = createMotion({
		initial: { opacity: 0, scale: TScale.large, translateY: TDistance.base },
	})

	let initialized = false
	effect(() => {
		const expand = props.open()
		if (!initialized) {
			initialized = true
			if (!expand) return
		}
		if (expand) {
			void motion.play({
				keyframes: {
					opacity: [0, 1],
					scale: [TScale.large, 1],
					translateY: [TDistance.base, 0],
				},
				duration: enterDuration,
				easing: TEase.smoothOut,
			})
		} else {
			void motion.play({
				keyframes: {
					opacity: [1, 0],
					scale: [1, TScale.large],
					translateY: [0, TDistance.micro],
				},
				duration: TDuration.quick,
				easing: TEase.close,
			})
		}
	})

	const draw = (ctx: CanvasRenderingContext2D) => {
		const m = model()
		if (!m) return
		drawStaticQr(ctx, m)
	}

	return (
		<View
			style={[
				{
					width: stage(),
					height: stage(),
					flexShrink: 0,
					borderRadius: 18,
					overflow: "hidden",
					backgroundColor: PAPER,
				},
				motion.style,
			]}
		>
			<Canvas
				style={{
					width: stage(),
					height: stage(),
				}}
				draw={draw}
			/>
		</View>
	)
}

/** 画廊示例：二维码抵达。 */
export function QrArrivalDemo() {
	const open = signal(true)
	return (
		<DemoBlock title="QR Arrival">
			<View style={{ gap: space.x3, alignItems: "flex-start" }}>
				<QrArrivalCanvas value={DEMO_VALUE} open={open} />
				<View style={{ flexDirection: "row", gap: space.x2 }}>
					<StyledButton
						label={open() ? "收起" : "播放"}
						variant={2}
						size="sm"
						onPress={() => open.update((value) => !value)}
					/>
				</View>
			</View>
		</DemoBlock>
	)
}
