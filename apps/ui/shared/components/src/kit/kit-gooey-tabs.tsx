// GooeyTabs —— 液态融球（Metaball / Gooey）胶囊圆点切换器。
//
// 复刻参考视频交互：
// - 选中项展开为圆角胶囊（图标 + 文案），其余项收拢为紧凑圆点；
// - 指针悬停邻近圆点时，圆点微胀并向选中胶囊磁吸拉近，中间实时生成液态内凹融桥；
// - 点击切换时，旧胶囊弹簧收拢、新圆点弹簧展开，相邻形状在接近/掠过时自然粘连融合并拉断回弹；
// - 纯展示与交互组件（零业务逻辑），空闲收敛后自动停掉 rAF（静止 0 CPU），尊重 reduceMotion。

import {
	Canvas,
	View,
	effect,
	reduceMotion,
	signal,
	type CanvasRenderingContext2D,
	type CanvasSize,
} from "nsgo";
import { DemoBlock } from "./kit";

export type GooeyDeviceIcon = "watch" | "mobile" | "tablet" | "desktop";

export interface GooeyTabItem {
	id: string;
	label: string;
	icon: GooeyDeviceIcon;
	/** 展开后的胶囊宽度（不传按文案长度估算）。 */
	pillWidth?: number;
}

export const DEFAULT_GOOEY_TABS: GooeyTabItem[] = [
	{ id: "watch", label: "Watch", icon: "watch", pillWidth: 134 },
	{ id: "mobile", label: "Mobile", icon: "mobile", pillWidth: 138 },
	{ id: "tablet", label: "Tablet", icon: "tablet", pillWidth: 132 },
	{ id: "desktop", label: "Desktop", icon: "desktop", pillWidth: 150 },
];

export interface GooeyTabsProps {
	items?: GooeyTabItem[];
	/** 受控当前索引；不传则组件内部自持。 */
	active?: number | (() => number);
	onChange?: (index: number, item: GooeyTabItem) => void;
	/** 胶囊与圆点底色（默认暖石浅灰 `#E7E6E2`）。 */
	fillColor?: string;
	/** 图标与文字前景色（默认深炭 `#2B2B2B`）。 */
	inkColor?: string;
}

interface ItemAnim {
	x: number;
	vx: number;
	w: number;
	vw: number;
	r: number;
	vr: number;
	alpha: number;
	valpha: number;
	scale: number;
	vscale: number;
}

const PILL_H = 50;
const PILL_R = PILL_H / 2;
const DOT_R = 11;
const DOT_HOVER_R = 13.8;
const ITEM_GAP = 12;
const HOVER_PULL = 7.5;
const BRIDGE_MAX_GAP = 11.2;
const CANVAS_PAD_X = 28;
const CANVAS_H = 84;
const FONT_STACK = "-apple-system, BlinkMacSystemFont, 'SF Pro Text', 'Helvetica Neue', sans-serif";

function clamp(v: number, lo: number, hi: number): number {
	return v < lo ? lo : v > hi ? hi : v;
}

function smoothstep(t: number): number {
	const c = clamp(t, 0, 1);
	return c * c * (3 - 2 * c);
}

function pillWidthOf(item: GooeyTabItem): number {
	if (item.pillWidth) return item.pillWidth;
	return Math.max(118, Math.round(62 + item.label.length * 10.5));
}

/** 计算给定选中项与悬停项下，每一项的目标几何（水平居中在总宽内）。 */
function computeTargets(
	items: GooeyTabItem[],
	activeIdx: number,
	hoveredIdx: number,
	canvasW: number,
): { x: number; w: number; r: number; alpha: number; scale: number }[] {
	const widths = items.map((item, i) => {
		if (i === activeIdx) return pillWidthOf(item);
		if (i === hoveredIdx) return DOT_HOVER_R * 2;
		return DOT_R * 2;
	});
	const radii = items.map((_, i) => {
		if (i === activeIdx) return PILL_R;
		if (i === hoveredIdx) return DOT_HOVER_R;
		return DOT_R;
	});
	const totalW =
		widths.reduce((sum, w) => sum + w, 0) + Math.max(0, items.length - 1) * ITEM_GAP;
	let cursor = (canvasW - totalW) / 2;
	const centers = widths.map((w) => {
		const cx = cursor + w / 2;
		cursor += w + ITEM_GAP;
		return cx;
	});

	// 悬停非选中圆点时，朝选中胶囊方向产生磁吸位移，触发液态融桥连接
	if (hoveredIdx >= 0 && hoveredIdx !== activeIdx && hoveredIdx < items.length) {
		const dir = activeIdx > hoveredIdx ? 1 : -1;
		const dist = Math.abs(activeIdx - hoveredIdx);
		const pull = dist === 1 ? HOVER_PULL : HOVER_PULL * 0.55;
		centers[hoveredIdx] = centers[hoveredIdx]! + dir * pull;
	}

	return items.map((_, i) => ({
		x: centers[i]!,
		w: widths[i]!,
		r: radii[i]!,
		alpha: i === activeIdx ? 1 : 0,
		scale: i === activeIdx ? 1 : 0.72,
	}));
}

/** 绘制水平圆角胶囊（当 `w <= 2*r` 时退化为正圆）。 */
function drawCapsule(
	cx: CanvasRenderingContext2D,
	centerX: number,
	centerY: number,
	w: number,
	r: number,
) {
	const halfW = Math.max(r, w / 2);
	const left = centerX - halfW;
	const right = centerX + halfW;
	const top = centerY - r;
	const bottom = centerY + r;

	cx.beginPath();
	if (halfW - r <= 0.5) {
		cx.arc(centerX, centerY, r, 0, Math.PI * 2);
	} else {
		cx.moveTo(left + r, top);
		cx.lineTo(right - r, top);
		cx.arc(right - r, centerY, r, -Math.PI / 2, Math.PI / 2);
		cx.lineTo(left + r, bottom);
		cx.arc(left + r, centerY, r, Math.PI / 2, (Math.PI * 3) / 2);
		cx.closePath();
	}
	cx.fill();
}

/** 绘制两个相邻形状之间的解析式液态融球（Metaball）内凹颈桥。 */
function drawMetaballBridge(
	cx: CanvasRenderingContext2D,
	leftItem: ItemAnim,
	rightItem: ItemAnim,
	centerY: number,
) {
	const r1 = leftItem.r;
	const r2 = rightItem.r;
	const halfW1 = Math.max(r1, leftItem.w / 2);
	const halfW2 = Math.max(r2, rightItem.w / 2);
	// 两端圆心坐标
	const c1 = leftItem.x + (halfW1 - r1);
	const c2 = rightItem.x - (halfW2 - r2);
	const centerDist = c2 - c1;
	if (centerDist <= Math.abs(r1 - r2) + 0.5) return;

	const gap = centerDist - (r1 + r2);
	if (gap >= BRIDGE_MAX_GAP) return;

	const rawT = 1 - Math.max(-4, gap) / BRIDGE_MAX_GAP;
	const t = smoothstep(clamp(rawT, 0, 1.15) / 1.15);
	if (t <= 0.01) return;

	// 在两个端圆上的切点角（随接近程度张开）
	const angle1 = 0.28 + 0.62 * t;
	const angle2 = 0.28 + 0.62 * t;

	const p1x = c1 + r1 * Math.cos(angle1);
	const p1yTop = centerY - r1 * Math.sin(angle1);
	const p1yBot = centerY + r1 * Math.sin(angle1);

	const p2x = c2 - r2 * Math.cos(angle2);
	const p2yTop = centerY - r2 * Math.sin(angle2);
	const p2yBot = centerY + r2 * Math.sin(angle2);

	// 桥颈中心 X 与内凹腰部半高（模拟液滴拉丝的凹面半月形）
	const midX = (c1 + r1 + (c2 - r2)) * 0.5;
	const minR = Math.min(r1, r2);
	const waistHalfH = minR * (0.14 + 0.64 * t * t);

	cx.beginPath();
	cx.moveTo(p1x, p1yTop);
	cx.quadraticCurveTo(midX, centerY - waistHalfH, p2x, p2yTop);
	cx.lineTo(p2x, p2yBot);
	cx.quadraticCurveTo(midX, centerY + waistHalfH, p1x, p1yBot);
	cx.closePath();
	cx.fill();
}

/** 绘制 18×18 逻辑视框内的极简设备图标（Watch / Mobile / Tablet / Desktop）。 */
function drawDeviceIcon(
	cx: CanvasRenderingContext2D,
	kind: GooeyDeviceIcon,
	x: number,
	y: number,
	size: number,
	ink: string,
) {
	cx.save();
	cx.translate(x, y);
	cx.scale(size / 20, size / 20);
	cx.strokeStyle = ink;
	cx.fillStyle = ink;
	cx.lineWidth = 1.65;
	cx.lineCap = "round";
	cx.lineJoin = "round";

	const roundRect = (rx: number, ry: number, rw: number, rh: number, rad: number) => {
		cx.beginPath();
		cx.moveTo(rx + rad, ry);
		cx.lineTo(rx + rw - rad, ry);
		cx.quadraticCurveTo(rx + rw, ry, rx + rw, ry + rad);
		cx.lineTo(rx + rw, ry + rh - rad);
		cx.quadraticCurveTo(rx + rw, ry + rh, rx + rw - rad, ry + rh);
		cx.lineTo(rx + rad, ry + rh);
		cx.quadraticCurveTo(rx, ry + rh, rx, ry + rh - rad);
		cx.lineTo(rx, ry + rad);
		cx.quadraticCurveTo(rx, ry, rx + rad, ry);
		cx.closePath();
	};

	if (kind === "watch") {
		// 上下表带
		cx.beginPath();
		cx.moveTo(7.4, 4.4);
		cx.lineTo(8.1, 2.2);
		cx.lineTo(11.9, 2.2);
		cx.lineTo(12.6, 4.4);
		cx.moveTo(7.4, 15.6);
		cx.lineTo(8.1, 17.8);
		cx.lineTo(11.9, 17.8);
		cx.lineTo(12.6, 15.6);
		cx.stroke();
		// 表盘
		roundRect(5.6, 4.5, 8.8, 11, 2.6);
		cx.fillStyle = "rgba(43, 43, 43, 0.10)";
		cx.fill();
		cx.stroke();
		// 表冠与指针
		cx.beginPath();
		cx.moveTo(15.2, 8.2);
		cx.lineTo(15.2, 10.6);
		cx.moveTo(10, 7.6);
		cx.lineTo(10, 10.2);
		cx.lineTo(11.8, 11.2);
		cx.stroke();
	} else if (kind === "mobile") {
		roundRect(5.6, 2.4, 8.8, 15.2, 2.2);
		cx.fillStyle = "rgba(43, 43, 43, 0.10)";
		cx.fill();
		cx.stroke();
		// 听筒与底部圆点
		cx.beginPath();
		cx.moveTo(8.8, 4.6);
		cx.lineTo(11.2, 4.6);
		cx.stroke();
		cx.beginPath();
		cx.arc(10, 15.1, 0.85, 0, Math.PI * 2);
		cx.fillStyle = ink;
		cx.fill();
	} else if (kind === "tablet") {
		roundRect(3.8, 3.0, 12.4, 14.0, 2.2);
		cx.fillStyle = "rgba(43, 43, 43, 0.12)";
		cx.fill();
		cx.stroke();
		cx.beginPath();
		cx.moveTo(8.6, 5.1);
		cx.lineTo(11.4, 5.1);
		cx.stroke();
	} else {
		// Desktop 显示器与底座
		roundRect(2.4, 3.2, 15.2, 10.4, 1.8);
		cx.fillStyle = "rgba(43, 43, 43, 0.12)";
		cx.fill();
		cx.stroke();
		cx.beginPath();
		cx.moveTo(8.4, 13.6);
		cx.lineTo(7.6, 16.8);
		cx.moveTo(11.6, 13.6);
		cx.lineTo(12.4, 16.8);
		cx.moveTo(6.2, 16.8);
		cx.lineTo(13.8, 16.8);
		cx.stroke();
	}
	cx.restore();
}

export function GooeyTabs(props: GooeyTabsProps) {
	const items = props.items ?? DEFAULT_GOOEY_TABS;
	const fillColor = props.fillColor ?? "#E7E6E2";
	const inkColor = props.inkColor ?? "#2B2B2B";

	const isControlled = props.active !== undefined;
	const internalActive = signal(0);
	const getActive = () => {
		const raw =
			typeof props.active === "function"
				? props.active()
				: typeof props.active === "number"
					? props.active
					: internalActive();
		return clamp(raw, 0, Math.max(0, items.length - 1));
	};

	const hovered = signal(-1);
	const tick = signal(0);
	let tickSeq = 0;

	// 计算画布总宽（以最宽的胶囊展开态为基准，保证切换时整体平稳居中不溢出）
	const maxPillW = items.reduce((m, it) => Math.max(m, pillWidthOf(it)), 140);
	const totalRestW =
		maxPillW + Math.max(0, items.length - 1) * (DOT_R * 2 + ITEM_GAP);
	const canvasW = Math.ceil(totalRestW + CANVAS_PAD_X * 2);

	const initTargets = computeTargets(items, getActive(), -1, canvasW);
	const anims: ItemAnim[] = initTargets.map((t) => ({
		x: t.x,
		vx: 0,
		w: t.w,
		vw: 0,
		r: t.r,
		vr: 0,
		alpha: t.alpha,
		valpha: 0,
		scale: t.scale,
		vscale: 0,
	}));

	let raf = 0;
	let lastMs = 0;

	const stepSpring = (
		val: number,
		vel: number,
		target: number,
		k: number,
		c: number,
		dt: number,
	): [number, number] => {
		const a = k * (target - val) - c * vel;
		const nextVel = vel + a * dt;
		const nextVal = val + nextVel * dt;
		return [nextVal, nextVel];
	};

	const startLoop = () => {
		if (raf !== 0) return;
		lastMs = performance.now();
		const frame = (now: number) => {
			raf = 0;
			const dt = Math.min(0.032, Math.max(0.004, (now - lastMs) / 1000));
			lastMs = now;

			const targets = computeTargets(items, getActive(), hovered(), canvasW);
			let busy = false;

			for (let i = 0; i < anims.length; i++) {
				const a = anims[i]!;
				const tg = targets[i]!;
				// 位置略柔于宽/半径，让相邻圆点与胶囊在切换中途自然吻合拉出液态颈桥
				[a.x, a.vx] = stepSpring(a.x, a.vx, tg.x, 225, 21.5, dt);
				[a.w, a.vw] = stepSpring(a.w, a.vw, tg.w, 265, 22.5, dt);
				[a.r, a.vr] = stepSpring(a.r, a.vr, tg.r, 275, 23, dt);
				[a.alpha, a.valpha] = stepSpring(a.alpha, a.valpha, tg.alpha, 340, 28, dt);
				[a.scale, a.vscale] = stepSpring(a.scale, a.vscale, tg.scale, 280, 23, dt);
				a.alpha = clamp(a.alpha, 0, 1);

				const delta =
					Math.abs(tg.x - a.x) +
					Math.abs(tg.w - a.w) +
					Math.abs(tg.r - a.r) +
					Math.abs(tg.alpha - a.alpha) * 20;
				const speed =
					Math.abs(a.vx) + Math.abs(a.vw) + Math.abs(a.vr) + Math.abs(a.valpha) * 10;
				if (delta > 0.08 || speed > 0.35) {
					busy = true;
				} else {
					a.x = tg.x;
					a.vx = 0;
					a.w = tg.w;
					a.vw = 0;
					a.r = tg.r;
					a.vr = 0;
					a.alpha = tg.alpha;
					a.valpha = 0;
					a.scale = tg.scale;
					a.vscale = 0;
				}
			}

			tick.set(++tickSeq);
			if (busy) {
				raf = requestAnimationFrame(frame);
			}
		};
		raf = requestAnimationFrame(frame);
	};

	effect(() => {
		const activeIdx = getActive();
		const hoveredIdx = hovered();
		if (reduceMotion()) {
			if (raf !== 0) {
				cancelAnimationFrame(raf);
				raf = 0;
			}
			const targets = computeTargets(items, activeIdx, hoveredIdx, canvasW);
			for (let i = 0; i < anims.length; i++) {
				const a = anims[i]!;
				const tg = targets[i]!;
				a.x = tg.x;
				a.vx = 0;
				a.w = tg.w;
				a.vw = 0;
				a.r = tg.r;
				a.vr = 0;
				a.alpha = tg.alpha;
				a.valpha = 0;
				a.scale = tg.scale;
				a.vscale = 0;
			}
			tick.set(++tickSeq);
			return;
		}
		startLoop();
	});

	effect(() => () => {
		if (raf !== 0) {
			cancelAnimationFrame(raf);
			raf = 0;
		}
	});

	const select = (index: number) => {
		if (index < 0 || index >= items.length) return;
		if (!isControlled) internalActive.set(index);
		props.onChange?.(index, items[index]!);
	};

	const draw = (cx: CanvasRenderingContext2D, size: CanvasSize) => {
		void tick();
		cx.clearRect(0, 0, size.width, size.height);
		const centerY = size.height / 2;

		// 1. 先绘制相邻形状间的液态融球颈桥，再绘制各胶囊/圆点实体（同色无缝融合）
		cx.fillStyle = fillColor;
		for (let i = 0; i < anims.length - 1; i++) {
			drawMetaballBridge(cx, anims[i]!, anims[i + 1]!, centerY);
		}
		for (let i = 0; i < anims.length; i++) {
			const a = anims[i]!;
			drawCapsule(cx, a.x, centerY, a.w, a.r);
		}

		// 2. 绘制胶囊内部图标与文案（随展开/收拢同步缩放淡入淡出）
		for (let i = 0; i < anims.length; i++) {
			const a = anims[i]!;
			if (a.alpha <= 0.02) continue;
			const item = items[i]!;
			cx.save();
			cx.globalAlpha = clamp(a.alpha, 0, 1);
			cx.translate(a.x, centerY);
			cx.scale(a.scale, a.scale);

			const iconSize = 19;
			const gap = 8;
			cx.font = `500 17px ${FONT_STACK}`;
			const textW = cx.measureText(item.label).width;
			const contentW = iconSize + gap + textW;
			const startX = -contentW / 2;

			drawDeviceIcon(cx, item.icon, startX, -iconSize / 2, iconSize, inkColor);

			cx.fillStyle = inkColor;
			cx.textAlign = "left";
			cx.textBaseline = "middle";
			cx.fillText(item.label, startX + iconSize + gap, 0.5);
			cx.restore();
		}
	};

	// 为每个条目维护透明命中热区（跟随当前目标位置，支持点击与悬停磁吸）
	const hitTargets = () => computeTargets(items, getActive(), -1, canvasW);

	return (
		<View
			role="tablist"
			accessibilityLabel="液态融球切换器"
			style={{
				position: "relative",
				width: canvasW,
				height: CANVAS_H,
				alignSelf: "center",
			}}
		>
			<Canvas style={{ width: canvasW, height: CANVAS_H, pointerEvents: "none" }} draw={draw} />
			{items.map((item, index) => {
				const box = () => {
					const t = hitTargets()[index]!;
					const hitW = Math.max(30, t.w + 4);
					const hitH = Math.max(44, t.r * 2 + 6);
					return {
						left: t.x - hitW / 2,
						top: (CANVAS_H - hitH) / 2,
						width: hitW,
						height: hitH,
					};
				};
				return (
					<View
						role="tab"
						accessibilityLabel={item.label}
						onPress={() => select(index)}
						onMouseEnter={() => hovered.set(index)}
						onMouseLeave={() => {
							if (hovered() === index) hovered.set(-1);
						}}
						style={{
							position: "absolute",
							left: box().left,
							top: box().top,
							width: box().width,
							height: box().height,
							cursor: "pointer",
						}}
					/>
				);
			})}
		</View>
	);
}

export function GooeyTabsDemo() {
	const active = signal(0);
	return (
		<DemoBlock title="GooeyTabs 液态融球切换">
			<View
				style={{
					alignItems: "center",
					justifyContent: "center",
					paddingVertical: 48,
					paddingHorizontal: 28,
					borderRadius: 20,
					backgroundColor: "#FAFAFA",
					borderWidth: 1,
					borderColor: "rgba(0,0,0,0.06)",
				}}
			>
				<GooeyTabs active={active} onChange={(idx) => active.set(idx)} />
			</View>
		</DemoBlock>
	);
}
