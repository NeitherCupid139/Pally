// 套件 · 二维码抵达 —— QrArrivalCanvas / QrArrivalDemo。
//
// 一个 QR 不是「出现」，而是**抵达**：深色模块从舞台底部（触发点）起飞，
// 落在自己的格子上；同一份时钟正着跑是入场，倒着跑就是退场。所有时间都从
// `clock` 一个信号读，因此：
//   - 退场路径严格是入场的倒放，最后落地的模块最先离开；
//   - 跑动中再按一次只是换方向，从当前时刻反推，不重启动画；
//   - 入场 1× 速度，退场 1.7×（离开不值得细看）。
//
// 时钟由 rAF 在 JS 里推进（Canvas 需要逐帧决定每个粒子的位置）。**停车场效应**：
// 没有任何 effect 在 open 变化时把 clock 拨到端点——只改方向；否则每次按下都会
// 先「瞬间完成」再被动画追上，看起来像动画没写。
//
// 两个变体：
//   beam —— 每个模块从触发点飞向格子，画成沿速度方向的拉长条，落点收成方模块；
//            起始延迟按到触发点的距离排序，近的先落，码从下往上、由内向外长出来。
//   dust —— 同样的路线，但每个模块拆成 8×8 的粒子云；每颗粒子共享模块的位移，
//            再叠自己的散布，落地时散布归零、粒子拼回实心模块。
//
// 384 / 460 一类的「设备像素」在本仓库由 NSH 原生回放承担：Canvas 坐标是点，
// 平台按屏幕密度栅格化。因此这里**从不调用 setTransform**（它会覆盖宿主的
// dpr 缩放）；只用 save / translate / rotate / restore。
//
// prefers-reduced-motion：去掉飞行、旋转和粒子，只留 200ms 的不透明度淡入淡出。

import {
	Canvas,
	Text,
	View,
	computed,
	effect,
	reduceMotion,
	signal,
	type CanvasRenderingContext2D,
	type CanvasSize,
} from "nsh"
import { DemoBlock, StyledButton, T } from "./kit"
import { space, text } from "./tokens"
import { encodeQr, type QrMatrix } from "./qr-encode"

const INK = "#141416"
const PAPER = "#FCFCFC"
/** 演示尺寸：16 点/模块（21 模块 → 336）+ 两侧各 62 的舞台余量 = 460。 */
const DEMO_CELL = 16
const MARGIN = 62
const FLIGHT = 620
const STAGGER = 700
const TOTAL = FLIGHT + STAGGER
const REDUCED_TOTAL = 200
const EXIT_SPEED = 1.7
const DUST_SUB = 8
/** 演示码：17 字节，正好 v1（21×21），八位字节模式 L 档的满格短样本。 */
const DEMO_VALUE = "pally://pair/demo"

function read<T>(value: T | (() => T)): T {
	return typeof value === "function" ? (value as () => T)() : value
}

/** 1 − (1 − t)^5：与 cubic-bezier(0.23, 1, 0.32, 1) 同族的落点感。 */
function ease(t: number): number {
	const inv = 1 - t
	return 1 - inv * inv * inv * inv * inv
}

/** 稳定伪随机（按模块 / 粒子下标取散布，不随帧变化）。 */
function noise(seed: number): number {
	let t = seed + 0x6d2b79f5
	t = Math.imul(t ^ (t >>> 15), t | 1)
	t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
	return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}

interface BeamMark {
	/** 目标模块左上角（点）。 */
	x: number
	y: number
	/** 目标中心（点）。 */
	cx: number
	cy: number
	/** 从触发点到目标中心的单位方向。 */
	ux: number
	uy: number
	delay: number
}

interface Grain {
	/** 目标粒子中心（点）。 */
	x: number
	y: number
	/** 相对触发点的散布（点），落地时归零。 */
	sx: number
	sy: number
	delay: number
}

interface Model {
	qr: QrMatrix
	cell: number
	stage: number
	origin: number
	launchX: number
	launchY: number
	dark: { x: number; y: number }[]
	marks: BeamMark[]
	grains: Grain[]
}

function buildModel(qr: QrMatrix, cell: number, variant: "beam" | "dust"): Model {
	const stage = qr.size * cell + MARGIN * 2
	const origin = (stage - qr.size * cell) / 2
	const launchX = stage / 2
	const launchY = stage - 10
	const dark: { x: number; y: number }[] = []
	let maxDistance = 1
	for (let row = 0; row < qr.size; row++) {
		for (let col = 0; col < qr.size; col++) {
			if (!qr.modules[row][col]) continue
			const x = origin + col * cell
			const y = origin + row * cell
			dark.push({ x, y })
			const distance = Math.hypot(x + cell / 2 - launchX, y + cell / 2 - launchY)
			if (distance > maxDistance) maxDistance = distance
		}
	}

	const marks: BeamMark[] = []
	const grains: Grain[] = []
	const tile = cell / DUST_SUB
	let index = 0
	for (const module of dark) {
		const cx = module.x + cell / 2
		const cy = module.y + cell / 2
		const distance = Math.hypot(cx - launchX, cy - launchY)
		const delay = (distance / maxDistance) * STAGGER
		const vx = cx - launchX
		const vy = cy - launchY
		const length = Math.hypot(vx, vy) || 1
		marks.push({ x: module.x, y: module.y, cx, cy, ux: vx / length, uy: vy / length, delay })

		if (variant === "dust") {
			for (let gy = 0; gy < DUST_SUB; gy++) {
				for (let gx = 0; gx < DUST_SUB; gx++) {
					const seed = index * 4096 + gy * DUST_SUB + gx
					const angle = noise(seed * 2) * Math.PI * 2
					const radius = cell * (0.35 + noise(seed * 2 + 1) * 1.5)
					grains.push({
						x: module.x + (gx + 0.5) * tile,
						y: module.y + (gy + 0.5) * tile,
						sx: Math.cos(angle) * radius,
						sy: Math.sin(angle) * radius,
						delay,
					})
				}
			}
		}
		index++
	}
	return { qr, cell, stage, origin, launchX, launchY, dark, marks, grains }
}

export interface QrArrivalProps {
	/** 二维码内容（配对链接等）。 */
	value: string | (() => string)
	/** 展开 / 收起。必须是访问器：组件体只跑一次。 */
	open: () => boolean
	variant?: "beam" | "dust"
	/** 每模块点数；默认 16（与演示同）。 */
	cell?: number
}

/** 单份抵达二维码。`<QrArrivalCanvas value={...} open={...} />` */
export function QrArrivalCanvas(props: QrArrivalProps) {
	const cell = () => {
		const raw = Math.max(4, Math.round(props.cell ?? DEMO_CELL))
		return raw
	}
	const qr = computed(() => {
		try {
			return encodeQr(read(props.value))
		} catch {
			return null
		}
	})
	const model = computed(() => {
		const matrix = qr()
		return matrix ? buildModel(matrix, cell(), props.variant ?? "beam") : null
	})
	const stage = computed(() => model()?.stage ?? 0)
	const clock = signal(0)
	const variant = () => props.variant ?? "beam"

	// 一个时钟、一个方向。effect 只关心「往哪跑」，不写 clock 的端点值。
	effect(() => {
		const open = props.open()
		const reduced = reduceMotion()
		const end = reduced ? REDUCED_TOTAL : TOTAL
		let raf = 0
		let last = 0
		const tick = (now: number) => {
			const dt = last === 0 ? 16 : Math.min(48, now - last)
			last = now
			const current = clock()
			const next = open ? Math.min(end, current + dt) : Math.max(0, current - dt * EXIT_SPEED)
			if (next !== current) clock.set(next)
			const moving = open ? next < end : next > 0
			raf = moving ? requestAnimationFrame(tick) : 0
		}
		const current = clock()
		if (open ? current < end : current > 0) {
			last = 0
			raf = requestAnimationFrame(tick)
		}
		return () => {
			if (raf) cancelAnimationFrame(raf)
			raf = 0
		}
	})

	const draw = (ctx: CanvasRenderingContext2D, size: CanvasSize) => {
		ctx.save()
		ctx.fillStyle = PAPER
		ctx.fillRect(0, 0, size.width, size.height)
		const m = model()
		if (!m) {
			ctx.restore()
			return
		}
		const clockMs = clock()
		const reduced = reduceMotion()
		ctx.fillStyle = INK

		if (reduced) {
			// 只留 200ms 的不透明度：事实仍在，旅程省略。
			ctx.globalAlpha = Math.min(1, Math.max(0, clockMs / REDUCED_TOTAL))
			const cellSize = m.cell
			for (const module of m.dark) ctx.fillRect(module.x, module.y, cellSize, cellSize)
			ctx.restore()
			return
		}

		if (variant() === "dust") {
			const tile = m.cell / DUST_SUB
			for (const grain of m.grains) {
				const raw = (clockMs - grain.delay) / FLIGHT
				if (raw <= 0) continue
				const t = raw >= 1 ? 1 : ease(raw)
				const leave = 1 - t
				const x = m.launchX + (grain.x - m.launchX) * t + grain.sx * leave
				const y = m.launchY + (grain.y - m.launchY) * t + grain.sy * leave
				const s = tile * (0.45 + 0.55 * t)
				ctx.fillRect(x - s / 2, y - s / 2, s, s)
			}
			ctx.restore()
			return
		}

		for (const mark of m.marks) {
			const raw = (clockMs - mark.delay) / FLIGHT
			if (raw <= 0) continue
			const t = raw >= 1 ? 1 : ease(raw)
			if (raw >= 1) {
				// 落定：轴对齐的整格，避免旋转带来的半像素毛边。
				ctx.fillRect(mark.x, mark.y, m.cell, m.cell)
				continue
			}
			const x = m.launchX + (mark.cx - m.launchX) * t
			const y = m.launchY + (mark.cy - m.launchY) * t
			const along = m.cell * (1 + 2.2 * (1 - t))
			const across = m.cell * (0.22 + 0.78 * t)
			ctx.save()
			ctx.translate(x, y)
			ctx.rotate(Math.atan2(mark.uy, mark.ux))
			ctx.fillRect(-along / 2, -across / 2, along, across)
			ctx.restore()
		}
		ctx.restore()
	}

	return (
		<Canvas
			style={{
				width: stage(),
				height: stage(),
				flexShrink: 0,
				borderRadius: 18,
				backgroundColor: PAPER,
			}}
			draw={draw}
		/>
	)
}

/** 画廊示例：Beam 与 Dust 并排，同一颗开关同时反向。 */
export function QrArrivalDemo() {
	const open = signal(true)
	return (
		<DemoBlock title="Beam / Dust">
			<View style={{ gap: space.x3 }}>
				<View style={{ flexDirection: "row", gap: space.x4, alignItems: "flex-start" }}>
					<View style={{ gap: space.x2 }}>
						<Text style={{ fontSize: text.sm.size, fontWeight: "600", color: T.foreground }}>Beam</Text>
						<QrArrivalCanvas value={DEMO_VALUE} open={open} variant="beam" />
					</View>
					<View style={{ gap: space.x2 }}>
						<Text style={{ fontSize: text.sm.size, fontWeight: "600", color: T.foreground }}>Dust</Text>
						<QrArrivalCanvas value={DEMO_VALUE} open={open} variant="dust" />
					</View>
				</View>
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