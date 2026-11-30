// AgentFaceEyes — 助理的「圆脸表情」组件：
// 柔和浅灰圆盘 + 纯白椭圆眼白 + 墨色椭圆瞳孔 + 粗圆头几何眉眼嘴，
// 内置 10 款独立表情（平静 / 思考 / 眨眼 / 好奇 / 开心 / 微笑 / 挤眼 / 专注 / 呆住 / 生气），
// 并完整兼容 `state` / `mood` 状态驱动、自动眨眼、视线游移与平滑微动。

import {
	Canvas,
	View,
	effect,
	lifecycle,
	reduceMotion,
	signal,
	type CanvasRenderingContext2D,
} from "nsgo";
import type { AvatarEyes } from "./oba/types";

/** 助理的六个状态（与 AgentHead3D / Avatar 共用）。 */
export type AgentFaceState = "idle" | "thinking" | "working" | "waiting" | "blocked" | "done";

/** 两种基础心情（与 AgentHead3D / Avatar 共用）。 */
export type AgentFaceMood = "neutral" | "happy";

/** 10 款圆脸几何表情（2×5 表情体系）。 */
export type AgentFaceExpression =
	| "neutral"
	| "skeptical"
	| "wink"
	| "curious"
	| "happy"
	| "smile"
	| "playful"
	| "focused"
	| "surprised"
	| "angry";

export const AGENT_FACE_STATES: readonly AgentFaceState[] = [
	"idle",
	"thinking",
	"working",
	"waiting",
	"blocked",
	"done",
];

export const AGENT_FACE_MOODS: readonly AgentFaceMood[] = ["neutral", "happy"];

export const AGENT_FACE_EXPRESSIONS: readonly AgentFaceExpression[] = [
	"neutral",
	"skeptical",
	"wink",
	"curious",
	"happy",
	"smile",
	"playful",
	"focused",
	"surprised",
	"angry",
];

/** 状态的中文标签（画廊选择器与无障碍名字用）。 */
export const AGENT_FACE_STATE_LABELS: Readonly<Record<AgentFaceState, string>> = {
	idle: "空闲",
	thinking: "思考",
	working: "干活",
	waiting: "等待",
	blocked: "受阻",
	done: "完成",
};

export const AGENT_FACE_MOOD_LABELS: Readonly<Record<AgentFaceMood, string>> = {
	neutral: "平静",
	happy: "开心",
};

/** 10 款表情的中文标签。 */
export const AGENT_FACE_EXPRESSION_LABELS: Readonly<Record<AgentFaceExpression, string>> = {
	neutral: "平静",
	skeptical: "思考",
	wink: "眨眼",
	curious: "好奇",
	happy: "开心",
	smile: "微笑",
	playful: "挤眼",
	focused: "专注",
	surprised: "呆住",
	angry: "生气",
};

/** 默认瞳孔与眉嘴墨色。 */
export const AGENT_FACE_INK = "#1C1C1E";
/** 默认圆脸底盘浅灰色。 */
export const AGENT_FACE_SURFACE = "#F2F2F2";
/** 默认纯白眼白颜色。 */
export const AGENT_FACE_SCLERA = "#FFFFFF";

/** 表情切换时的过渡时长（ms）。 */
export const FACE_MORPH_MS = 240;

const TAU = Math.PI * 2;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const mix = (a: number, b: number, k: number) => a + (b - a) * k;
const smooth = (u: number) => {
	const x = clamp(u, 0, 1);
	return x * x * (3 - 2 * x);
};

/** 由造型 id 得到稳定种子，同一张脸每次的眨眼 / 游移节奏一致。 */
export function faceSeed(id: string): number {
	let h = 2166136261;
	for (let i = 0; i < id.length; i++) {
		h ^= id.charCodeAt(i);
		h = Math.imul(h, 16777619);
	}
	return h >>> 0;
}

/** Stateless hash noise in [0, 1). */
function noise(seed: number, n: number): number {
	let h = (seed ^ Math.imul(n | 0, 0x9e3779b1)) >>> 0;
	h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
	h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
	h ^= h >>> 16;
	return (h >>> 0) / 4294967296;
}

/** 眨眼闭合 0..1：每 ~4.2 s 一次（带随机偏移，偶尔连眨两下）。 */
export function blinkAt(seed: number, t: number): number {
	const SLOT = 4.2;
	const DUR = 0.18;
	const slot = Math.floor(t / SLOT);
	let closure = 0;
	for (const s of [slot - 1, slot]) {
		const start = s * SLOT + 0.5 + noise(seed, s * 2) * 2.9;
		const starts = noise(seed, s * 2 + 1) > 0.8 ? [start, start + 0.34] : [start];
		for (const b of starts) {
			const u = (t - b) / DUR;
			if (u > 0 && u < 1) closure = Math.max(closure, Math.sin(Math.PI * u));
		}
	}
	return closure;
}

/** 空闲时的游移视线：短停留 + 快速跳视，多数时候居中。 */
export function wanderAt(seed: number, t: number): [number, number] {
	const SLOT = 1.9;
	const s = Math.floor(t / SLOT);
	const target = (k: number): [number, number] => {
		if (noise(seed, 1000 + k * 3) < 0.42) return [0, 0];
		return [(noise(seed, 1001 + k * 3) * 2 - 1) * 0.65, (noise(seed, 1002 + k * 3) * 2 - 1) * 0.38];
	};
	const a = target(s - 1);
	const b = target(s);
	const e = smooth((t - s * SLOT) / 0.16);
	return [mix(a[0], b[0], e), mix(a[1], b[1], e)];
}

/** 干活时的视线：从一件事跳到下一件，略微朝下。 */
export function dartAt(seed: number, t: number): [number, number] {
	const SLOT = 0.65;
	const s = Math.floor(t / SLOT);
	const target = (k: number): [number, number] => [
		(noise(seed, 2001 + k * 3) * 2 - 1) * 0.78,
		0.08 + noise(seed, 2002 + k * 3) * 0.45,
	];
	const a = target(s - 1);
	const b = target(s);
	const e = smooth((t - s * SLOT) / 0.12);
	return [mix(a[0], b[0], e), mix(a[1], b[1], e)];
}

/** 将 (state, mood) 映射到最贴合的圆脸表情。 */
export function expressionForState(
	state: AgentFaceState | undefined,
	mood: AgentFaceMood | undefined,
): AgentFaceExpression {
	if (mood === "happy") {
		return state === "idle" ? "smile" : "happy";
	}
	switch (state ?? "idle") {
		case "idle":
			return "neutral";
		case "thinking":
			return "skeptical";
		case "working":
			return "focused";
		case "waiting":
			return "surprised";
		case "blocked":
			return "angry";
		case "done":
			return "happy";
	}
}

export interface DynamicPose {
	gazeX: number;
	gazeY: number;
	blink: number;
	squint: number;
}

export function computeDynamicPose(
	expression: AgentFaceExpression,
	state: AgentFaceState | undefined,
	t: number,
	seed: number,
	reducedMotion: boolean,
): DynamicPose {
	if (reducedMotion) {
		return { gazeX: 0, gazeY: 0, blink: 0, squint: 0 };
	}
	const wave = (period: number, phase = 0) => Math.sin((TAU * t) / period + phase);

	if (expression === "skeptical" || expression === "curious" || state === "thinking") {
		return {
			gazeX: 0.45 * wave(4.8),
			gazeY: -0.35 + 0.15 * wave(3.3, 1.1),
			blink: blinkAt(seed, t * 0.75),
			squint: 0.08,
		};
	}
	if (expression === "focused" || state === "working") {
		const [gx, gy] = dartAt(seed, t);
		return {
			gazeX: gx * 0.8,
			gazeY: gy * 0.7,
			blink: blinkAt(seed, t * 1.15),
			squint: 0.12,
		};
	}
	if (expression === "angry" || state === "blocked") {
		return {
			gazeX: 0.25 * wave(3.6),
			gazeY: 0.1,
			blink: blinkAt(seed, t * 0.6),
			squint: 0.16,
		};
	}
	const [gx, gy] = wanderAt(seed, t);
	return {
		gazeX: gx,
		gazeY: gy,
		blink: blinkAt(seed, t),
		squint: 0,
	};
}

/** 100×100 圆脸坐标系下的特征绘制参数。 */
export interface FacePaintOptions {
	expression: AgentFaceExpression;
	/** 眼距（100×100 圆脸单位，默认 25）。 */
	spacing: number;
	/** 表情五官整体缩放（默认 1.0）。 */
	scale: number;
	/** 视线方向 -1..1。 */
	gazeX: number;
	gazeY: number;
	/** 眨眼闭合 0..1。 */
	blink: number;
	/** 眯眼程度 0..1。 */
	squint: number;
	/** 瞳孔颜色（默认同时用于眉毛 / 嘴巴 / 闭眼线条）。 */
	ink: string;
	/** 眉毛 / 嘴巴 / 闭眼与眨眼线条颜色；省略时同 `ink`（深色底盘上用浅色，瞳孔仍保持深色）。 */
	featureInk?: string;
	/** 为 true 时把眼睛基线固定在 (50,50)：不同表情的眉 / 嘴只在眼睛上下展开，眼睛位置不随表情上下跳（贴在 3D 宿主上用）。 */
	anchorEyes?: boolean;
	/** 眼白颜色。 */
	sclera: string;
	/** 圆脸底盘颜色（传 `"transparent"` 或 `""` 时不画圆盘）。 */
	faceColor: string;
}

function drawOpenEye(
	cx: CanvasRenderingContext2D,
	x: number,
	y: number,
	gazeX: number,
	gazeY: number,
	blink: number,
	squint: number,
	ink: string,
	sclera: string,
	lineInk: string = ink,
) {
	// 眼白椭圆尺寸（100×100 坐标系）
	const scleraRx = 10.6;
	const scleraRy = 14.4;
	const pupilRx = 5.6;
	const pupilRy = 8.4;

	const openRatio = clamp((1 - blink) * (1 - squint * 0.36), 0.08, 1);

	// 接近完全闭合时画一条圆润的墨色横线
	if (blink >= 0.86) {
		cx.strokeStyle = lineInk;
		cx.lineWidth = 6.2;
		cx.lineCap = "round";
		cx.beginPath();
		cx.moveTo(x - 8.5, y + 1);
		cx.lineTo(x + 8.5, y + 1);
		cx.stroke();
		return;
	}

	const curScleraRy = Math.max(3.2, scleraRy * openRatio);
	const curPupilRy = Math.max(2.2, pupilRy * openRatio);

	// 眼白（纯白竖椭圆）
	cx.fillStyle = sclera;
	cx.beginPath();
	cx.ellipse(x, y, scleraRx, curScleraRy, 0, 0, TAU);
	cx.fill();

	// 瞳孔在眼白内平滑跟随视线移动，始终保留白边
	const maxDx = (scleraRx - pupilRx) * 0.62;
	const maxDy = Math.max(0, (curScleraRy - curPupilRy) * 0.62);
	const px = x + gazeX * maxDx;
	const py = y + gazeY * maxDy;

	cx.fillStyle = ink;
	cx.beginPath();
	cx.ellipse(px, py, pupilRx, curPupilRy, 0, 0, TAU);
	cx.fill();
}

function drawStrokeLine(
	cx: CanvasRenderingContext2D,
	x1: number,
	y1: number,
	x2: number,
	y2: number,
	width: number,
	ink: string,
) {
	cx.strokeStyle = ink;
	cx.lineWidth = width;
	cx.lineCap = "round";
	cx.lineJoin = "round";
	cx.beginPath();
	cx.moveTo(x1, y1);
	cx.lineTo(x2, y2);
	cx.stroke();
}

/** 在 100×100 坐标系中绘制完整的圆脸表情。 */
export function paintAgentFace(cx: CanvasRenderingContext2D, opts: FacePaintOptions) {
	const { expression, spacing, scale, gazeX, gazeY, blink, squint, ink, sclera, faceColor } = opts;
	const fi = opts.featureInk ?? ink;

	// 1. 圆脸底盘
	if (faceColor && faceColor !== "transparent") {
		cx.fillStyle = faceColor;
		cx.beginPath();
		cx.arc(50, 50, 48, 0, TAU);
		cx.fill();
	}

	// 2. 五官整体随视线产生轻微视差位移
	const parallaxX = gazeX * 2.0;
	const parallaxY = gazeY * 1.6;

	// 根据是否有眉 / 嘴微调眼睛垂直基线，保证视觉重心居中
	const eyeBaseY =
		expression === "skeptical" ||
		expression === "curious" ||
		expression === "focused" ||
		expression === "angry"
			? 55.5
			: expression === "happy" || expression === "smile" || expression === "surprised"
				? 44.5
				: expression === "wink"
					? 46.5
					: 50;

	const halfSpan = spacing / 2;
	const lx = 50 - halfSpan;
	const rx = 50 + halfSpan;
	const strokeW = 6.8;

	cx.save();
	const anchorY = opts.anchorEyes ? (50 - eyeBaseY) * scale : 0;
	cx.translate(50 + parallaxX, 50 + parallaxY + anchorY);
	cx.scale(scale, scale);
	cx.translate(-50, -50);

	// 3. 左眼（所有 10 款表情左眼均为白底黑瞳）
	drawOpenEye(cx, lx, eyeBaseY, gazeX, gazeY, blink, squint, ink, sclera, fi);

	// 4. 右眼
	if (expression === "wink") {
		// 横杠眨眼 `-`
		drawStrokeLine(cx, rx - 8.8, eyeBaseY, rx + 8.8, eyeBaseY, strokeW, fi);
	} else if (expression === "playful") {
		// 挤眼 `<`
		cx.strokeStyle = fi;
		cx.lineWidth = strokeW;
		cx.lineCap = "round";
		cx.lineJoin = "round";
		cx.beginPath();
		cx.moveTo(rx + 6.8, eyeBaseY - 7.4);
		cx.lineTo(rx - 6.4, eyeBaseY);
		cx.lineTo(rx + 6.8, eyeBaseY + 7.4);
		cx.stroke();
	} else {
		drawOpenEye(cx, rx, eyeBaseY, gazeX, gazeY, blink, squint, ink, sclera, fi);
	}

	// 5. 眉毛
	if (expression === "skeptical") {
		// 左眉高平、右眉低平
		drawStrokeLine(cx, lx - 9.2, 29.5, lx + 8.4, 29.5, strokeW, fi);
		drawStrokeLine(cx, rx - 8.4, 38.2, rx + 9.2, 38.2, strokeW, fi);
	} else if (expression === "curious") {
		// 左眉向内微压、右眉高平
		drawStrokeLine(cx, lx - 9.2, 33.2, lx + 8.4, 37.6, strokeW, fi);
		drawStrokeLine(cx, rx - 8.4, 29.5, rx + 9.2, 29.5, strokeW, fi);
	} else if (expression === "focused") {
		// 贯通双眼的微弧一字浓眉
		cx.strokeStyle = fi;
		cx.lineWidth = 7.0;
		cx.lineCap = "round";
		cx.beginPath();
		cx.moveTo(lx - 11.4, 36.2);
		cx.quadraticCurveTo(50, 42.6, rx + 11.4, 36.2);
		cx.stroke();
	} else if (expression === "angry") {
		// 对称 `\ /` 怒眉
		drawStrokeLine(cx, lx - 9.8, 32.0, lx + 8.2, 37.4, strokeW, fi);
		drawStrokeLine(cx, rx - 8.2, 37.4, rx + 9.8, 32.0, strokeW, fi);
	}

	// 6. 嘴巴
	if (expression === "wink") {
		// 俏皮微斜短杠 `/`
		drawStrokeLine(cx, 44.2, 68.8, 55.8, 65.2, strokeW, fi);
	} else if (expression === "happy") {
		// 开口大笑 D 形嘴 + 底部白色小舌头
		const mx = 50;
		const topY = 63.4;
		const hw = 9.4;
		const depth = 11.8;

		cx.save();
		cx.beginPath();
		cx.moveTo(mx - hw + 1.8, topY);
		cx.lineTo(mx + hw - 1.8, topY);
		cx.quadraticCurveTo(mx + hw, topY, mx + hw, topY + 2.0);
		cx.bezierCurveTo(
			mx + hw,
			topY + depth * 0.96,
			mx + hw * 0.52,
			topY + depth,
			mx,
			topY + depth,
		);
		cx.bezierCurveTo(
			mx - hw * 0.52,
			topY + depth,
			mx - hw,
			topY + depth * 0.96,
			mx - hw,
			topY + 2.0,
		);
		cx.quadraticCurveTo(mx - hw, topY, mx - hw + 1.8, topY);
		cx.closePath();

		cx.fillStyle = fi;
		cx.fill();

		// 裁切在嘴内绘制底部小白舌头
		cx.clip();
		cx.fillStyle = sclera;
		cx.beginPath();
		cx.ellipse(mx, topY + depth - 1.2, 4.4, 3.0, 0, 0, TAU);
		cx.fill();
		cx.restore();
	} else if (expression === "smile") {
		// 俏皮略微上扬的弧形微笑
		cx.strokeStyle = fi;
		cx.lineWidth = strokeW;
		cx.lineCap = "round";
		cx.lineJoin = "round";
		cx.beginPath();
		cx.moveTo(43.8, 68.2);
		cx.quadraticCurveTo(50.2, 72.4, 56.2, 65.0);
		cx.stroke();
	} else if (expression === "surprised") {
		// 居中短横胶囊嘴
		drawStrokeLine(cx, 43.8, 68.2, 56.2, 68.2, strokeW, fi);
	}

	cx.restore();
}

// 多个动态表情共用一条 rAF 回调，避免平铺多张时创建多条动画循环。
const tickers = new Set<(now: number) => void>();
let sharedRaf = 0;
function runSharedRaf(now: number) {
	sharedRaf = 0;
	for (const fn of tickers) fn(now);
	if (tickers.size > 0) sharedRaf = requestAnimationFrame(runSharedRaf);
}
function registerTicker(fn: (now: number) => void): () => void {
	tickers.add(fn);
	if (sharedRaf === 0) sharedRaf = requestAnimationFrame(runSharedRaf);
	return () => {
		tickers.delete(fn);
		if (tickers.size === 0 && sharedRaf !== 0) {
			cancelAnimationFrame(sharedRaf);
			sharedRaf = 0;
		}
	};
}

/**
 * 独立圆脸表情组件：
 * - `expression`：直接指定 10 款表情之一；省略时由 `state` / `mood` 自动映射；
 * - `animated`：开启自动眨眼与瞳孔游移（默认静止，平铺多张时不占帧）；
 * - `faceColor` / `scleraColor` / `ink`：自定义圆盘底色、眼白与墨色（传 `faceColor="transparent"` 可隐藏圆盘）；
 * - `spacing` / `scale`（或兼容 `eyes`）：微调眼距与五官比例；
 * - `lookAt` / `blink` / `squint`：可选手动覆盖。
 */
export function AgentFaceEyes(props: {
	size?: number;
	/** 直接指定 10 款表情之一；省略时由 state / mood 自动映射。 */
	expression?: AgentFaceExpression;
	state?: AgentFaceState;
	mood?: AgentFaceMood;
	animated?: boolean;
	/** 眼距（100×100 圆脸单位，默认 25）。 */
	spacing?: number;
	/** 五官缩放（默认 1.0）。 */
	scale?: number;
	/** 兼容旧版 eyes 规格参数。 */
	eyes?: AvatarEyes;
	/** 瞳孔、眉毛与嘴巴墨色（默认 #1C1C1E）。 */
	ink?: string;
	/** 眼白颜色（默认 #FFFFFF）。 */
	scleraColor?: string;
	/** 圆脸底盘颜色（默认 #F2F2F2，传 `"transparent"` 不画底盘）。 */
	faceColor?: string;
	seed?: number;
	/** 可选视线覆盖（-1..1 每轴）；省略或 null 时随状态自动变化。 */
	lookAt?: { x: number; y: number } | null;
	/** 可选眨眼闭合覆盖（0..1）；省略时随状态自动变化。 */
	blink?: number;
	/** 可选眯眼覆盖（0..1）；省略时随状态自动变化。 */
	squint?: number;
}) {
	const size = () => props.size ?? 96;
	const still = () => props.animated !== true || reduceMotion();
	const seed = () => props.seed ?? 7;

	const resolvedExpression = (): AgentFaceExpression =>
		props.expression ?? expressionForState(props.state, props.mood);

	const resolvedSpacing = () => {
		if (props.spacing !== undefined) return clamp(props.spacing, 16, 36);
		if (props.eyes) return clamp(props.eyes.spacing * 1.56, 16, 36);
		return 25;
	};

	const resolvedScale = () => {
		if (props.scale !== undefined) return clamp(props.scale, 0.6, 1.35);
		if (props.eyes) return clamp(props.eyes.scale / 1.4, 0.6, 1.35);
		return 1.0;
	};

	const frame = signal(0);
	let seq = 0;
	let time = 0;
	let startedAt = 0;

	// 任意外观或微调参数变化时立即重绘。
	effect(() => {
		void props.expression;
		void props.state;
		void props.mood;
		void props.animated;
		void props.spacing;
		void props.scale;
		void props.eyes;
		void props.ink;
		void props.scleraColor;
		void props.faceColor;
		void props.seed;
		void props.lookAt;
		void props.blink;
		void props.squint;
		void props.size;
		frame.set(++seq);
	});

	effect(() => {
		if (still()) {
			frame.set(++seq);
			return;
		}
		if (lifecycle() !== "active") return;
		let alive = true;
		let stop: (() => void) | null = null;
		const startTimer = setTimeout(() => {
			if (!alive) return;
			startedAt = performance.now();
			let lastDraw = -1e9;
			stop = registerTicker((now) => {
				if (!alive) return;
				time = (now - startedAt) / 1000;
				if (now - lastDraw >= 1000 / 24 - 2) {
					lastDraw = now;
					frame.set(++seq);
				}
			});
		}, 90);
		return () => {
			alive = false;
			clearTimeout(startTimer);
			stop?.();
		};
	});

	const draw = (cx: CanvasRenderingContext2D, box: { width: number; height: number }) => {
		void frame();
		const s = Math.min(box.width, box.height);
		cx.clearRect(0, 0, box.width, box.height);
		cx.save();
		cx.translate((box.width - s) / 2, (box.height - s) / 2);
		cx.scale(s / 100, s / 100);

		const expr = resolvedExpression();
		const dyn = computeDynamicPose(expr, props.state, time, seed(), still());

		paintAgentFace(cx, {
			expression: expr,
			spacing: resolvedSpacing(),
			scale: resolvedScale(),
			gazeX: props.lookAt ? clamp(props.lookAt.x, -1, 1) : dyn.gazeX,
			gazeY: props.lookAt ? clamp(props.lookAt.y, -1, 1) : dyn.gazeY,
			blink: props.blink !== undefined ? clamp(props.blink, 0, 1) : dyn.blink,
			squint: props.squint !== undefined ? clamp(props.squint, 0, 1) : dyn.squint,
			ink: props.ink ?? AGENT_FACE_INK,
			sclera: props.scleraColor ?? AGENT_FACE_SCLERA,
			faceColor: props.faceColor ?? AGENT_FACE_SURFACE,
		});

		cx.restore();
	};

	return (
		<View style={{ width: size(), height: size() }}>
			<Canvas style={{ width: size(), height: size() }} draw={draw} />
		</View>
	);
}
