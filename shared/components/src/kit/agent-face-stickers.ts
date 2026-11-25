// AgentFace 贴纸表情：10 套极简卡通五官（白眼白 + 黑瞳孔 + 粗圆头眉 / 嘴），
// 复刻自设计稿的平面贴纸。
//
// 坐标是贴纸自己的平面 UV：原点 = 贴纸圆心，半径 1 = 贴纸圆半径，u 向右、v 向下。
// 每个部件在模块加载时就离散成闭合多边形（椭圆 / 圆头粗线 / D 形嘴），
// 3D 头像再把多边形的每个点逐点包裹到头部曲面上（见 `agent-head-3d`），
// 所以贴纸会随头部曲率与视角产生真实的透视畸变，而不是整块平移缩放。

export type StickerUV = readonly [number, number];

export interface StickerPart {
	/** `true` = 墨色（瞳孔 / 眉 / 嘴），`false` = 白色（眼白 / 牙）。 */
	ink: boolean;
	/** 可选自定义填充色（如爱心红、星星金、腮红粉、泪滴蓝）。 */
	fill?: string;
	/** 是否属于眼睛：眨眼时只压扁这些部件。 */
	eye: boolean;
	/** 黑眼珠：随视线在眼白内平移。 */
	pupil?: boolean;
	/** 闭合多边形（UV）。 */
	pts: readonly StickerUV[];
	/** 多边形中心（UV），用于朝向判断与形变锚点。 */
	center: StickerUV;
}

export type AgentStickerId =
	| "neutral"
	| "skeptical"
	| "meh"
	| "raised"
	| "happy"
	| "smile"
	| "wink"
	| "sleepy"
	| "flat"
	| "angry"
	| "surprised"
	| "laugh"
	| "love"
	| "star"
	| "dizzy"
	| "cool"
	| "shy"
	| "sad"
	| "cat"
	| "thinking";

/** 双眼所在的水平线（UV v），眨眼以它为轴压扁。 */
export const STICKER_EYE_LINE = -0.075;

/**
 * 黑眼珠在眼白内可平移的最大幅度（UV，[横, 纵]）。
 * 眼白半轴 0.25 × 0.29、瞳孔半轴 0.125 × 0.165，留出一圈眼白边。
 */
export const STICKER_GAZE_RANGE = [0.11, 0.1] as const;

// ---------------------------------------------------------------------------
// 形状离散
// ---------------------------------------------------------------------------

function ellipse(cx: number, cy: number, rx: number, ry: number, n = 40): StickerUV[] {
	const out: StickerUV[] = [];
	for (let i = 0; i < n; i++) {
		const a = (2 * Math.PI * i) / n;
		out.push([cx + rx * Math.cos(a), cy + ry * Math.sin(a)]);
	}
	return out;
}

/** 二次贝塞尔曲线采样（含两端点）。 */
function bezier(p0: StickerUV, p1: StickerUV, p2: StickerUV, n = 12): StickerUV[] {
	const out: StickerUV[] = [];
	for (let i = 0; i <= n; i++) {
		const t = i / n;
		const a = (1 - t) * (1 - t);
		const b = 2 * (1 - t) * t;
		const c = t * t;
		out.push([a * p0[0] + b * p1[0] + c * p2[0], a * p0[1] + b * p1[1] + c * p2[1]]);
	}
	return out;
}

/** 在两点之间按固定步长加密，保证包裹到曲面后直线也能弯曲。 */
function densify(pts: readonly StickerUV[], step = 0.04): StickerUV[] {
	const out: StickerUV[] = [];
	for (let i = 0; i < pts.length - 1; i++) {
		const a = pts[i]!;
		const b = pts[i + 1]!;
		const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / step));
		for (let k = 0; k < n; k++) {
			const t = k / n;
			out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
		}
	}
	out.push(pts[pts.length - 1]!);
	return out;
}

/** 圆头粗线：沿中心线两侧偏移 `w / 2`，两端补半圆。 */
function stroke(line: readonly StickerUV[], w: number, cap = 8): StickerUV[] {
	const pts = densify(line);
	const h = w / 2;
	const n = pts.length;
	const normal = (i: number): StickerUV => {
		const a = pts[Math.max(0, i - 1)]!;
		const b = pts[Math.min(n - 1, i + 1)]!;
		const dx = b[0] - a[0];
		const dy = b[1] - a[1];
		const l = Math.hypot(dx, dy) || 1;
		return [-dy / l, dx / l];
	};
	const left: StickerUV[] = [];
	const right: StickerUV[] = [];
	pts.forEach((p, i) => {
		const [nx, ny] = normal(i);
		left.push([p[0] + nx * h, p[1] + ny * h]);
		right.push([p[0] - nx * h, p[1] - ny * h]);
	});
	const out: StickerUV[] = [...left];
	const end = pts[n - 1]!;
	const endN = normal(n - 1);
	const a1 = Math.atan2(endN[1], endN[0]);
	for (let k = 1; k < cap; k++) {
		const a = a1 - (Math.PI * k) / cap;
		out.push([end[0] + h * Math.cos(a), end[1] + h * Math.sin(a)]);
	}
	for (let i = right.length - 1; i >= 0; i--) out.push(right[i]!);
	const start = pts[0]!;
	const startN = normal(0);
	const a0 = Math.atan2(-startN[1], -startN[0]);
	for (let k = 1; k < cap; k++) {
		const a = a0 - (Math.PI * k) / cap;
		out.push([start[0] + h * Math.cos(a), start[1] + h * Math.sin(a)]);
	}
	return out;
}

/** D 形张嘴：上沿平直，下沿半椭圆。 */
function mouthD(cx: number, top: number, bottom: number, hw: number, n = 16): StickerUV[] {
	const out: StickerUV[] = densify([
		[cx - hw, top],
		[cx + hw, top],
	]);
	for (let i = 1; i < n; i++) {
		const a = (Math.PI * i) / n;
		out.push([cx + hw * Math.cos(a), top + (bottom - top) * Math.sin(a)]);
	}
	return out;
}

const part = (ink: boolean, eye: boolean, pts: StickerUV[], fill?: string): StickerPart => {
	let u = 0;
	let v = 0;
	for (const p of pts) {
		u += p[0] / pts.length;
		v += p[1] / pts.length;
	}
	return fill ? { ink, fill, eye, pts, center: [u, v] } : { ink, eye, pts, center: [u, v] };
};

/** 爱心多边形（UV，居中于 (cx, cy)，半径 s）。 */
function heart(cx: number, cy: number, s: number, n = 28): StickerUV[] {
	const out: StickerUV[] = [];
	for (let i = 0; i < n; i++) {
		const t = (2 * Math.PI * i) / n;
		const x = 16 * Math.sin(t) ** 3;
		const y = -(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t));
		out.push([cx + (x / 16) * s, cy + (y / 16) * s]);
	}
	return out;
}

/** 4/5 角星多边形（UV）。 */
function starPoly(cx: number, cy: number, rOut: number, rIn: number, spikes = 5): StickerUV[] {
	const out: StickerUV[] = [];
	const total = spikes * 2;
	for (let i = 0; i < total; i++) {
		const a = -Math.PI / 2 + (Math.PI * i) / spikes;
		const r = i % 2 === 0 ? rOut : rIn;
		out.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
	}
	return densify([...out, out[0]!], 0.05);
}

/** 圆角矩形（UV，用于墨镜镜片）。 */
function rrectUV(cx: number, cy: number, hw: number, hh: number, r: number): StickerUV[] {
	const rr = Math.min(r, hw, hh);
	const out: StickerUV[] = [];
	const corners: readonly [number, number, number][] = [
		[cx + hw - rr, cy - hh + rr, -Math.PI / 2],
		[cx + hw - rr, cy + hh - rr, 0],
		[cx - hw + rr, cy + hh - rr, Math.PI / 2],
		[cx - hw + rr, cy - hh + rr, Math.PI],
	];
	for (const [ox, oy, a0] of corners) {
		for (let k = 0; k <= 4; k++) {
			const a = a0 + (k / 4) * (Math.PI / 2);
			out.push([ox + rr * Math.cos(a), oy + rr * Math.sin(a)]);
		}
	}
	return densify([...out, out[0]!], 0.05);
}

// ---------------------------------------------------------------------------
// 部件（尺寸量自设计稿：贴纸圆直径 96px → UV 半径 1）
// ---------------------------------------------------------------------------

const sclera = (cx: number) => part(false, true, ellipse(cx, STICKER_EYE_LINE + 0.005, 0.25, 0.29));
const pupil = (cx: number): StickerPart => ({
	...part(true, true, ellipse(cx, STICKER_EYE_LINE, 0.125, 0.165)),
	pupil: true,
});
const L_EYE = [sclera(-0.32), pupil(-0.325)];
const R_EYE = [sclera(0.26), pupil(0.265)];
const EYES = [...L_EYE, ...R_EYE];

const brow = (line: StickerUV[], w: number) => part(true, false, stroke(line, w));
const mouth = (pts: StickerUV[], ink = true) => part(ink, false, pts);

export const AGENT_STICKERS: readonly { id: AgentStickerId; label: string; parts: readonly StickerPart[] }[] = [
	{ id: "neutral", label: "平静", parts: EYES },
	{
		id: "skeptical",
		label: "怀疑",
		parts: [
			...EYES,
			brow(
				[
					[-0.49, -0.49],
					[-0.15, -0.49],
				],
				0.16,
			),
			brow(
				[
					[0.09, -0.33],
					[0.43, -0.33],
				],
				0.16,
			),
		],
	},
	{
		id: "meh",
		label: "无语",
		parts: [
			...L_EYE,
			part(
				true,
				true,
				stroke(
					[
						[0.09, STICKER_EYE_LINE],
						[0.43, STICKER_EYE_LINE],
					],
					0.17,
				),
			),
			mouth(
				stroke(
					[
						[-0.1, 0.37],
						[0.2, 0.24],
					],
					0.13,
				),
			),
		],
	},
	{
		id: "raised",
		label: "挑眉",
		parts: [
			...EYES,
			brow(
				[
					[-0.5, -0.43],
					[-0.14, -0.31],
				],
				0.15,
			),
			brow(
				[
					[0.09, -0.49],
					[0.43, -0.49],
				],
				0.16,
			),
		],
	},
	{
		id: "happy",
		label: "开心",
		parts: [...EYES, mouth(mouthD(-0.03, 0.27, 0.45, 0.2)), mouth(ellipse(-0.02, 0.39, 0.065, 0.045, 16), false)],
	},
	{
		id: "smile",
		label: "微笑",
		parts: [...EYES, mouth(stroke(bezier([-0.17, 0.35], [-0.03, 0.49], [0.13, 0.28]), 0.15))],
	},
	{
		id: "wink",
		label: "眨眼",
		parts: [
			...L_EYE,
			part(
				true,
				false,
				stroke(
					[
						[0.38, -0.24],
						[0.08, -0.07],
						[0.38, 0.11],
					],
					0.17,
				),
			),
		],
	},
	{
		id: "sleepy",
		label: "犯困",
		parts: [...EYES, brow(bezier([-0.6, -0.3], [-0.03, -0.46], [0.53, -0.3]), 0.17)],
	},
	{
		id: "flat",
		label: "淡定",
		parts: [
			...EYES,
			mouth(
				stroke(
					[
						[-0.16, 0.345],
						[0.1, 0.345],
					],
					0.17,
				),
			),
		],
	},
	{
		id: "angry",
		label: "生气",
		parts: [
			...EYES,
			brow(
				[
					[-0.5, -0.43],
					[-0.14, -0.31],
				],
				0.15,
			),
			brow(
				[
					[0.08, -0.31],
					[0.44, -0.43],
				],
				0.15,
			),
		],
	},
	{
		id: "surprised",
		label: "惊讶",
		parts: [
			...EYES,
			brow(bezier([-0.5, -0.46], [-0.32, -0.6], [-0.14, -0.46]), 0.13),
			brow(bezier([0.08, -0.46], [0.26, -0.6], [0.44, -0.46]), 0.13),
			mouth(ellipse(-0.03, 0.4, 0.14, 0.17, 24)),
		],
	},
	{
		id: "laugh",
		label: "大笑",
		parts: [
			part(true, true, stroke(bezier([-0.52, -0.02], [-0.32, -0.26], [-0.12, -0.02]), 0.15)),
			part(true, true, stroke(bezier([0.06, -0.02], [0.26, -0.26], [0.46, -0.02]), 0.15)),
			mouth(mouthD(-0.03, 0.24, 0.52, 0.28)),
			mouth(ellipse(-0.03, 0.43, 0.11, 0.06, 18), false),
		],
	},
	{
		id: "love",
		label: "喜爱",
		parts: [
			part(true, true, heart(-0.32, STICKER_EYE_LINE + 0.02, 0.27), "#ff4d6d"),
			part(true, true, heart(0.26, STICKER_EYE_LINE + 0.02, 0.27), "#ff4d6d"),
			mouth(stroke(bezier([-0.18, 0.34], [-0.03, 0.49], [0.13, 0.31]), 0.14)),
		],
	},
	{
		id: "star",
		label: "崇拜",
		parts: [
			part(true, true, starPoly(-0.32, STICKER_EYE_LINE, 0.29, 0.12, 5), "#ffb81c"),
			part(true, true, starPoly(0.26, STICKER_EYE_LINE, 0.29, 0.12, 5), "#ffb81c"),
			mouth(mouthD(-0.03, 0.29, 0.48, 0.2)),
			mouth(ellipse(-0.03, 0.42, 0.07, 0.045, 16), false),
		],
	},
	{
		id: "dizzy",
		label: "晕了",
		parts: [
			part(true, true, stroke([[-0.47, -0.22], [-0.17, 0.08]], 0.14)),
			part(true, true, stroke([[-0.17, -0.22], [-0.47, 0.08]], 0.14)),
			part(true, true, stroke([[0.11, -0.22], [0.41, 0.08]], 0.14)),
			part(true, true, stroke([[0.41, -0.22], [0.11, 0.08]], 0.14)),
			mouth(
				stroke(
					[
						...bezier([-0.26, 0.38], [-0.14, 0.28], [-0.03, 0.38], 8),
						...bezier([-0.03, 0.38], [0.09, 0.48], [0.21, 0.38], 8).slice(1),
					],
					0.12,
				),
			),
		],
	},
	{
		id: "cool",
		label: "酷炫",
		parts: [
			part(true, false, rrectUV(-0.32, STICKER_EYE_LINE, 0.3, 0.24, 0.1)),
			part(true, false, rrectUV(0.26, STICKER_EYE_LINE, 0.3, 0.24, 0.1)),
			part(true, false, stroke([[-0.06, STICKER_EYE_LINE - 0.04], [0.02, STICKER_EYE_LINE - 0.04]], 0.1)),
			part(false, false, stroke([[-0.46, -0.18], [-0.3, -0.02]], 0.065), "rgba(255,255,255,0.65)"),
			part(false, false, stroke([[0.12, -0.18], [0.28, -0.02]], 0.065), "rgba(255,255,255,0.65)"),
			mouth(stroke(bezier([-0.14, 0.38], [0.02, 0.43], [0.18, 0.3]), 0.13)),
		],
	},
	{
		id: "shy",
		label: "害羞",
		parts: [
			...EYES,
			part(false, false, ellipse(-0.56, 0.2, 0.16, 0.095, 20), "rgba(255,112,146,0.68)"),
			part(false, false, ellipse(0.5, 0.2, 0.16, 0.095, 20), "rgba(255,112,146,0.68)"),
			mouth(stroke(bezier([-0.13, 0.34], [-0.03, 0.44], [0.09, 0.32]), 0.12)),
		],
	},
	{
		id: "sad",
		label: "委屈",
		parts: [
			...EYES,
			brow([[-0.5, -0.32], [-0.14, -0.46]], 0.14),
			brow([[0.08, -0.46], [0.44, -0.32]], 0.14),
			part(false, false, ellipse(-0.52, 0.22, 0.075, 0.11, 18), "#5ab4ff"),
			mouth(stroke(bezier([-0.18, 0.44], [-0.03, 0.31], [0.13, 0.44]), 0.13)),
		],
	},
	{
		id: "cat",
		label: "卖萌",
		parts: [
			...EYES,
			mouth(
				stroke(
					[
						...bezier([-0.24, 0.32], [-0.13, 0.46], [-0.03, 0.32], 8),
						...bezier([-0.03, 0.32], [0.07, 0.46], [0.18, 0.32], 8).slice(1),
					],
					0.12,
				),
			),
		],
	},
	{
		id: "thinking",
		label: "思考",
		parts: [
			...EYES,
			brow(bezier([-0.5, -0.42], [-0.32, -0.56], [-0.14, -0.44]), 0.13),
			brow([[0.09, -0.36], [0.43, -0.36]], 0.14),
			mouth(ellipse(0.08, 0.39, 0.095, 0.085, 20)),
		],
	},
];

export const AGENT_STICKER_IDS: readonly AgentStickerId[] = AGENT_STICKERS.map((s) => s.id);

export function stickerParts(id: AgentStickerId | undefined): readonly StickerPart[] {
	return (AGENT_STICKERS.find((s) => s.id === id) ?? AGENT_STICKERS[0]!).parts;
}
