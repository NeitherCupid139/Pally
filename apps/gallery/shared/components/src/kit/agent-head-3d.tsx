// AgentHead3D — 13 款基于 open-bot-avatar 真实体积切片引擎的多色 3D 物件 + 原版卡通贴纸表情。
//
// 核心原理与性能：
// - 2D 轮廓经 `oba/volume.ts` 精确距离场推演真实 3D 高度场（inflate / revolve-y），预切为平滑无碎片的
//   Z 轴真实截面 Path2D；独立部件支持专属配色（`partColors`）与 3D Z 轴前后错落（`partZOffsets`）；
// - 切片按真实 3D 深度排序并采用余弦平滑棚拍四段渐变（左上主光 → 饱和本色 → 温润暗部 → 右下边缘反光），
//   彻底消除洋葱圈色块与锯齿感；中空容器（盆栽/咖啡杯/奖杯）通过精确 3D 水平圆面投影渲染立体开口与内容物；
// - 静态头像（`animated={false}`）走单次录制原生 `<Canvas>` 快速路径，跳过未使用的 X 轴切片与眼距网格扫描，
//   切页瞬间响应无卡顿；动态头像固定居中立体视角（禁止拖动旋转），首帧让路页面切换后再启动共享 rAF 呼吸微动。

import {
	Canvas,
	Path2D,
	View,
	effect,
	lifecycle,
	reduceMotion,
	signal,
	type CanvasRenderingContext2D,
} from "nsgo";
import {
	AGENT_FACE_EXPRESSIONS,
	AGENT_FACE_INK,
	FACE_MORPH_MS,
	computeDynamicPose,
	expressionForState,
	faceSeed,
	paintAgentFace,
	type AgentFaceExpression,
	type AgentFaceState,
} from "./agent-face-eyes";

/** 3D 助理头像的状态：6 个任务态（idle 在非专属表情间随机切换；其余 5 态对应专属表情），同时兼容直接传入 10 款表情。 */
export type AgentHeadState = AgentFaceState | AgentFaceExpression;

const EXPRESSION_SET: ReadonlySet<string> = new Set(AGENT_FACE_EXPRESSIONS);

/** 空闲（`idle`）时随机轮换的 5 款日常表情（排除 thinking / working / waiting / blocked / done 各自专属表情）。 */
const IDLE_EXPRESSIONS: readonly AgentFaceExpression[] = [
	"neutral",
	"smile",
	"curious",
	"wink",
	"playful",
];

function isIdleState(state: AgentHeadState | undefined): boolean {
	return state === undefined || state === "idle";
}

function pickNextIdleExpr(current: AgentFaceExpression): AgentFaceExpression {
	const pool = IDLE_EXPRESSIONS.filter((e) => e !== current);
	return pool[Math.floor(Math.random() * pool.length)] ?? "neutral";
}

function idleHoldDuration(expr: AgentFaceExpression): number {
	// 偏态随机间隔：避免等距节拍感，平静停留最长、偶发俏皮表情稍短
	const r = Math.random();
	const skew = r * r;
	if (expr === "wink" || expr === "playful") {
		return 2.2 + skew * 3.2; // ~2.2–5.4s
	}
	if (expr === "neutral") {
		return 6.0 + skew * 12.0; // ~6.0–18.0s
	}
	return 4.5 + skew * 7.5; // ~4.5–12.0s（smile / curious）
}

function resolveHeadExpression(state: AgentHeadState | undefined): AgentFaceExpression {
	if (state && EXPRESSION_SET.has(state)) return state as AgentFaceExpression;
	return expressionForState(state as AgentFaceState | undefined, undefined);
}
import {
	characterSpec,
	type AgentCharacterId,
	type CharacterSpec,
	type SurfaceDetailSpec,
	type TopOpeningSpec,
} from "./agent-head-characters";
import {
	about,
	eyeMatrix,
	eyeVisible,
	mul,
	mulInto,
	pivotOf,
	planeMatrix,
	planeMatrixInto,
	sliceDetail,
	translate,
	viewBasis,
	type Matrix,
	type ViewBasis,
} from "./oba/projection";
import { analyzeBody, validateAvatar } from "./oba/validate";
import { buildVolume, type EyePlane, type Volume } from "./oba/volume";

/** 逻辑视框（100×100 模型居中，四周留 6u 呼吸余量）。 */
const VIEW = 112;
const VIEW_PAD = (VIEW - 100) / 2;
const TAU = Math.PI * 2;

const SWAP_MS = FACE_MORPH_MS;

const GAZE_LEAD = 1.05;
const GAZE_HOLD = 0.5;
const GAZE_SPAN: readonly [number, number] = [0.36, 0.24];
const GAZE_K = 240;
const GAZE_C = 28;

/** 基准姿态：居中微侧 3D 视角（轻微俯角以自然呈现花盆泥土、咖啡杯口与奖杯立体开口）。 */
const BASE_YAW = -0.14;
const BASE_PITCH = -0.2;
const BASE_ROLL = 0.02;

const FRAME_ACTIVE_MS = 1000 / 24;
const FRAME_IDLE_MS = 1000 / 10;

// 模块级共享切片排序缓冲与临时矩阵（单线程同步 draw 复用，零每帧数组分配）
const MAX_DRAWN = 512;
const DRAW_IDX = new Int32Array(MAX_DRAWN);
const DRAW_DEPTH = new Float32Array(MAX_DRAWN);
const TMP_PROJ: Matrix = [1, 0, 0, 1, 0, 0];
const TMP_MAT: Matrix = [1, 0, 0, 1, 0, 0];

/** 全局共享 rAF 调度器：多个动态头像共用同一条动画帧回调。 */
const activeTickers = new Set<(now: number) => void>();
let sharedRaf = 0;
function runSharedRaf(now: number) {
	sharedRaf = 0;
	for (const fn of activeTickers) fn(now);
	if (activeTickers.size > 0) sharedRaf = requestAnimationFrame(runSharedRaf);
}
function registerTicker(fn: (now: number) => void): () => void {
	activeTickers.add(fn);
	if (sharedRaf === 0) sharedRaf = requestAnimationFrame(runSharedRaf);
	return () => {
		activeTickers.delete(fn);
		if (activeTickers.size === 0 && sharedRaf !== 0) {
			cancelAnimationFrame(sharedRaf);
			sharedRaf = 0;
		}
	};
}

const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
const easeElasticOut = (t: number) => {
	if (t <= 0) return 0;
	if (t >= 1) return 1;
	return 1 - Math.exp(-6.2 * t) * Math.cos(t * Math.PI * 2.15);
};
const easeInQuad = (t: number) => t * t;

// ---------------------------------------------------------------------------
// 平滑棚拍三点受光色阶（余弦柔化深度曲线，消除洋葱圈色块，保留真实 3D 体积感）
// ---------------------------------------------------------------------------

interface StudioStops {
	c0: string;
	c1: string;
	c2: string;
	c3: string;
}

function hexToHsl(hex: string): [number, number, number] {
	if (!hex.startsWith("#") || hex.length !== 7) return [0, 0, 0.5];
	const n = parseInt(hex.slice(1), 16);
	const r = ((n >> 16) & 255) / 255;
	const g = ((n >> 8) & 255) / 255;
	const b = (n & 255) / 255;
	const max = Math.max(r, g, b);
	const min = Math.min(r, g, b);
	const l = (max + min) / 2;
	if (max === min) return [0, 0, l];
	const d = max - min;
	const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
	let h = 0;
	if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
	else if (max === g) h = (b - r) / d + 2;
	else h = (r - g) / d + 4;
	return [h * 60, s, l];
}

function hslToRgbCss(h: number, s: number, l: number): string {
	const hh = ((h % 360) + 360) % 360;
	const ss = clamp(s, 0, 1);
	const ll = clamp(l, 0.04, 0.96);
	const c = (1 - Math.abs(2 * ll - 1)) * ss;
	const x = c * (1 - Math.abs(((hh / 60) % 2) - 1));
	const m = ll - c / 2;
	let r = 0;
	let g = 0;
	let b = 0;
	if (hh < 60) [r, g, b] = [c, x, 0];
	else if (hh < 120) [r, g, b] = [x, c, 0];
	else if (hh < 180) [r, g, b] = [0, c, x];
	else if (hh < 240) [r, g, b] = [0, x, c];
	else if (hh < 300) [r, g, b] = [x, 0, c];
	else [r, g, b] = [c, 0, x];
	return `rgb(${Math.round((r + m) * 255)},${Math.round((g + m) * 255)},${Math.round((b + m) * 255)})`;
}

function shiftHueToward(h: number, target: number, amount: number): number {
	const diff = ((((target - h) % 360) + 540) % 360) - 180;
	return h + diff * amount;
}

/**
 * 为单个切片预计算连续四段棚拍渐变色：
 * - 前半受光面采用柔化幂次曲线，切片过渡丝滑无洋葱圈色块；
 * - 侧壁与背光面自然加深并微偏暖焦糖/冷靛蓝，底部保留柔和菲涅尔边缘反光。
 */
function computeStudioStops(hex: string, zt: number): StudioStops {
	const [h, s, l] = hexToHsl(hex);
	const isWarm = h < 72 || h > 335;
	const shadowTarget = isWarm ? (h > 40 && h < 72 ? 26 : 12) : 246;
	const shadowHueAmt = isWarm ? 0.2 : 0.13;

	const smoothZt = Math.pow(clamp(zt, 0, 1), 0.58);
	const depthL = (smoothZt - 0.68) * 0.115;
	const depthShift = Math.max(0, 0.58 - smoothZt) * shadowHueAmt;
	const baseH = s > 0.08 ? shiftHueToward(h, shadowTarget, depthShift) : h;
	const baseS = s > 0.08 ? clamp(s + Math.max(0, 0.5 - smoothZt) * 0.04, 0, 0.94) : s;
	const baseL = l + depthL;

	const hiH = s > 0.08 ? shiftHueToward(baseH, 48, 0.1) : baseH;
	const hiS = s > 0.08 ? clamp(baseS - 0.06, 0, 1) : baseS;
	const hiL = baseL + 0.135;

	const shH = s > 0.08 ? shiftHueToward(baseH, shadowTarget, shadowHueAmt) : baseH;
	const shS = s > 0.08 ? clamp(baseS + 0.04, 0, 0.95) : baseS;
	const shL = baseL - 0.145;

	const rimH = s > 0.08 ? shiftHueToward(baseH, 205, 0.08) : baseH;
	const rimL = baseL - 0.04;

	return {
		c0: hslToRgbCss(hiH, hiS, hiL),
		c1: hslToRgbCss(baseH, baseS, baseL + 0.015),
		c2: hslToRgbCss(shH, shS, shL),
		c3: hslToRgbCss(rimH, clamp(baseS * 0.96, 0, 0.92), rimL),
	};
}

// ---------------------------------------------------------------------------
// 预编译 3D 体积、表面细节与贴纸路径缓存
// ---------------------------------------------------------------------------

interface CompiledSlice {
	axis: "z";
	/** 部件局部切片深度。 */
	localAt: number;
	/** 含 `partZOffsets` 后的真实 3D Z 坐标。 */
	at: number;
	inset: number;
	partIdx: number;
	pcx: number;
	pcy: number;
	/** 切片所在部件的本地渐变坐标范围。 */
	gx0: number;
	gy0: number;
	gx1: number;
	gy1: number;
	stopsFwd: StudioStops;
	flatColor: string;
	path: Path2D;
	rule: "evenodd" | "nonzero";
}

interface CompiledDetail {
	partIdx: number;
	path: Path2D;
	fill?: string;
	stroke?: string;
	strokeWidth: number;
	attach: "front" | "wrap";
	plane?: EyePlane;
}

interface CompiledPartMeta {
	corePath: Path2D;
	minX: number;
	minY: number;
	maxX: number;
	maxY: number;
	depth: number;
	zOffset: number;
	frontZ: number;
	frontPlane: EyePlane;
}

interface CompiledVolume {
	spec: CharacterSpec;
	vol: Volume;
	pivot: [number, number];
	baseY: number;
	shadowRx: number;
	gloss: number;
	faceCenter: [number, number];
	faceRadius: number;
	facePlane: EyePlane;
	eyePartIdx: number;
	partMeta: readonly CompiledPartMeta[];
	wrapDetailsByPart: ReadonlyMap<number, readonly CompiledDetail[]>;
	frontDetailsByPart: ReadonlyMap<number, readonly CompiledDetail[]>;
	topOpenings: readonly TopOpeningSpec[];
	abovePartSet: ReadonlySet<number>;
	zSlices: readonly CompiledSlice[];
	detailCache: Map<number, boolean[]>;
}

const volumeCache = new Map<AgentCharacterId, CompiledVolume>();

function compiledVolume(id: AgentCharacterId | undefined): CompiledVolume {
	const spec = characterSpec(id);
	const hit = volumeCache.get(spec.id);
	if (hit) return hit;

	const res = validateAvatar(spec.definition);
	const def = res.ok ? res.value : spec.definition;
	const body = analyzeBody(def.body.path);
	const vol = buildVolume(def, 1, body, {
		includeX: false,
		includeEyes: false,
		stepScale: 1.05,
		sliceDensity: 0.92,
		forceInflate: spec.forceInflate,
		partForceInflate: spec.partForceInflate,
	});
	const pivot = pivotOf(vol.bounds);

	const zSlices: CompiledSlice[] = [];
	const partMeta: CompiledPartMeta[] = [];

	vol.parts.forEach((part, partIdx) => {
		const hex = spec.partColors?.[partIdx] ?? spec.color;
		const zOffset = spec.partZOffsets?.[partIdx] ?? 0;
		const pcx = part.center[0];
		const pcy = part.center[1];
		const b = part.bounds;
		const halfD = Math.max(1, part.depth / 2);
		const zSpan = Math.max(1, part.depth);

		const e = 0.75;
		const frontZ = part.height(pcx, pcy) + zOffset;
		const frontPlane: EyePlane = {
			x: pcx,
			y: pcy,
			z: frontZ + 0.15,
			dzdx: (part.height(pcx + e, pcy) - part.height(pcx - e, pcy)) / (2 * e),
			dzdy: (part.height(pcx, pcy + e) - part.height(pcx, pcy - e)) / (2 * e),
		};

		partMeta.push({
			corePath: new Path2D(part.d),
			minX: b.minX,
			minY: b.minY,
			maxX: b.maxX,
			maxY: b.maxY,
			depth: part.depth,
			zOffset,
			frontZ,
			frontPlane,
		});

		for (const s of part.zSlices) {
			const ztFwd = clamp((s.at + halfD) / zSpan, 0, 1);
			const stopsFwd = computeStudioStops(hex, ztFwd);
			zSlices.push({
				axis: "z",
				localAt: s.at,
				at: s.at + zOffset,
				inset: s.inset,
				partIdx,
				pcx,
				pcy,
				gx0: b.minX,
				gy0: b.minY,
				gx1: b.maxX,
				gy1: b.maxY,
				stopsFwd,
				flatColor: stopsFwd.c1,
				path: new Path2D(s.d),
				rule: s.evenOdd ? "evenodd" : "nonzero",
			});
		}
	});

	// 编译每部件表面细节（区分 wrap 曲面包裹与 front 前表面贴花）
	const wrapDetailsByPart = new Map<number, CompiledDetail[]>();
	const frontDetailsByPart = new Map<number, CompiledDetail[]>();
	for (const d of spec.details ?? ([] as readonly SurfaceDetailSpec[])) {
		if (d.partIdx < 0 || d.partIdx >= vol.parts.length) continue;
		const part = vol.parts[d.partIdx]!;
		const zOffset = spec.partZOffsets?.[d.partIdx] ?? 0;
		const attach = d.attach ?? "front";
		let plane: EyePlane | undefined;
		if (attach === "front" && d.anchor) {
			const [ax, ay] = d.anchor;
			const e = 0.75;
			plane = {
				x: ax,
				y: ay,
				z: part.height(ax, ay) + zOffset + 0.18,
				dzdx: (part.height(ax + e, ay) - part.height(ax - e, ay)) / (2 * e),
				dzdy: (part.height(ax, ay + e) - part.height(ax, ay - e)) / (2 * e),
			};
		}
		const item: CompiledDetail = {
			partIdx: d.partIdx,
			path: new Path2D(d.d),
			fill: d.fill,
			stroke: d.stroke,
			strokeWidth: d.strokeWidth ?? 1.6,
			attach,
			plane,
		};
		const map = attach === "wrap" ? wrapDetailsByPart : frontDetailsByPart;
		const list = map.get(d.partIdx) ?? [];
		list.push(item);
		map.set(d.partIdx, list);
	}

	const topOpenings = spec.topOpenings ?? [];
	const abovePartSet = new Set<number>();
	for (const op of topOpenings) {
		if (op.aboveParts) {
			for (const pIdx of op.aboveParts) abovePartSet.add(pIdx);
		}
	}

	// 计算脸部中心在最前宿主部件上的真实 3D 表面切平面（计入 partZOffsets，确保相机表情贴在凸出镜头表面）
	const fx = def.eyes.x;
	const fy = def.eyes.y;
	let eyePartIdx = vol.eyePart;
	let bestFrontZ = -Infinity;
	vol.parts.forEach((part, idx) => {
		const h = part.height(fx, fy);
		if (h <= 0) return;
		const totalZ = h + (spec.partZOffsets?.[idx] ?? 0);
		if (totalZ > bestFrontZ) {
			bestFrontZ = totalZ;
			eyePartIdx = idx;
		}
	});
	const host = vol.parts[eyePartIdx];
	const hostZOffset = spec.partZOffsets?.[eyePartIdx] ?? 0;
	let facePlane: EyePlane = { x: fx, y: fy, z: hostZOffset, dzdx: 0, dzdy: 0 };
	if (host) {
		const e = 0.75;
		facePlane = {
			x: fx,
			y: fy,
			z: host.height(fx, fy) + hostZOffset + 0.42,
			dzdx: (host.height(fx + e, fy) - host.height(fx - e, fy)) / (2 * e),
			dzdy: (host.height(fx, fy + e) - host.height(fx, fy - e)) / (2 * e),
		};
	}

	const faceRadius = (def.eyes.spacing / 0.7) * 0.94 * (spec.faceScale ?? 1);
	const shadowRx = clamp((vol.bounds.maxX - vol.bounds.minX) * 0.42, 22, 36);

	const compiled: CompiledVolume = {
		spec,
		vol,
		pivot,
		baseY: vol.bounds.maxY,
		shadowRx,
		gloss: spec.gloss ?? 0.55,
		faceCenter: [fx, fy],
		faceRadius,
		facePlane,
		eyePartIdx,
		partMeta,
		wrapDetailsByPart,
		frontDetailsByPart,
		topOpenings,
		abovePartSet,
		zSlices,
		detailCache: new Map(),
	};
	volumeCache.set(spec.id, compiled);
	return compiled;
}

function keptMask(model: CompiledVolume, pxSize: number): boolean[] {
	const bucket = Math.round(pxSize / 12) * 12 || 64;
	let mask = model.detailCache.get(bucket);
	if (!mask) {
		const gapPx = bucket <= 48 ? 1.35 : 0.48;
		mask = sliceDetail(model.vol, "z", bucket, gapPx);
		if (model.detailCache.size >= 12) model.detailCache.clear();
		model.detailCache.set(bucket, mask);
	}
	return mask;
}

/** 面向相机的前半切片全部保留（呈现丝滑连续渐变），仅剔除被核心完全遮挡的背面切片。 */
function sliceVisibleShaded(v: ViewBasis, s: CompiledSlice): boolean {
	const frontSide = s.localAt * v.cY >= -0.01;
	if (frontSide || s.inset <= 0) return true;
	const sweep = Math.hypot(v.sY, v.cY * v.sP);
	const inset = Math.min(Math.abs(v.cY), Math.abs(v.cP));
	return Math.abs(s.localAt) * sweep > s.inset * inset;
}

// ---------------------------------------------------------------------------
// 共享 3D 渲染管线（供静态快速路径与动态动画路径复用）
// ---------------------------------------------------------------------------

interface DrawPose {
	yaw: number;
	pitch: number;
	roll: number;
	pop: number;
	breath: number;
	face: FaceDraw;
	eyeColor?: string;
}

/** 一帧圆脸表情的绘制参数（由 `AgentFaceEyes` 的 10 款表情与动态姿态组成）。 */
interface FaceDraw {
	expression: AgentFaceExpression;
	gazeX: number;
	gazeY: number;
	blink: number;
	squint: number;
}

/** 当前表情的静态 / 动态姿态（`still` 时无眨眼与视线游移）。 */
function faceDraw(
	state: AgentHeadState | undefined,
	t: number,
	seed: number,
	still: boolean,
): FaceDraw {
	const expression = resolveHeadExpression(state);
	const taskState = state && !EXPRESSION_SET.has(state) ? (state as AgentFaceState) : undefined;
	const dyn = computeDynamicPose(expression, taskState, t, seed, still);
	return { expression, gazeX: dyn.gazeX, gazeY: dyn.gazeY, blink: dyn.blink, squint: dyn.squint };
}

/** 浅色 `eyeColor`（深色身体上的白色五官）：瞳孔保持深色，眉嘴改用浅色。 */
function isLightInk(c: string): boolean {
	const m = /^#([0-9a-f]{6})$/i.exec(c.trim());
	if (!m) return false;
	const n = parseInt(m[1], 16);
	return ((n >> 16) * 299 + ((n >> 8) & 255) * 587 + (n & 255) * 114) / 1000 > 160;
}

/**
 * 绘制中空容器（花盆泥土、咖啡杯液面、奖杯杯口）的真实 3D 水平圆面投影：
 * 直接使用当前相机 `viewBasis(yaw, pitch)` 将水平圆 (cx + rx*cos t, y, rz*sin t) 映射到屏幕，
 * 先画外壁厚度、再裁切内腔画内壁阴影与下沉液面/泥土，绝不透视穿墙且永远圆润无锯齿。
 */
function drawTopOpening(
	cx: CanvasRenderingContext2D,
	model: CompiledVolume,
	root: Matrix,
	v: ViewBasis,
	op: TopOpeningSpec,
) {
	// 仅在俯视角度（可见容器顶部）时绘制
	if (v.sP >= -0.01) return;
	const [px, py] = model.pivot;
	const zOff = model.partMeta[op.partIdx]?.zOffset ?? 0;

	const dx0 = op.cx - px;
	const dy0 = op.y - py;
	const ox = px + v.cY * dx0 + v.sY * zOff;
	const oy = py + v.cP * dy0 + v.sY * v.sP * dx0 - v.cY * v.sP * zOff;

	const ux = v.cY * op.rx;
	const uy = v.sY * v.sP * op.rx;
	const vx = v.sY * op.rz;
	const vy = -v.cY * v.sP * op.rz;

	// 将水平圆映射矩阵与 root 合成
	const circleM: Matrix = [ux, uy, vx, vy, ox, oy];
	const m = mul(root, circleM);

	cx.save();
	cx.transform(m[0], m[1], m[2], m[3], m[4], m[5]);

	// 1. 容器顶部实体厚壁沿
	const rimG = cx.createLinearGradient(-1, -1, 1, 1);
	rimG.addColorStop(0, op.rimColor);
	rimG.addColorStop(1, op.innerWallColor);
	cx.fillStyle = rimG;
	cx.beginPath();
	cx.arc(0, 0, 1, 0, TAU);
	cx.fill();

	// 2. 内腔开口裁切区（内缩 rimThickness）
	const innerScale = clamp(1 - op.rimThickness / Math.max(op.rx, 1), 0.55, 0.94);
	cx.save();
	cx.beginPath();
	cx.arc(0, 0, innerScale, 0, TAU);
	cx.clip();

	// 2a. 内壁暗部空腔（左侧背光深、右侧受光略浅）
	const wallG = cx.createLinearGradient(-innerScale, -innerScale, innerScale, innerScale);
	wallG.addColorStop(0, op.innerWallColor);
	wallG.addColorStop(0.7, op.fillColor);
	wallG.addColorStop(1, op.rimColor);
	cx.fillStyle = wallG;
	cx.fillRect(-1.2, -1.2, 2.4, 2.4);

	// 2b. 下沉的液面/泥土层（沿容器纵轴向下偏移 recessY，自动露出后内壁新月形深度）
	const recessNorm = (op.recessY ?? 1.8) / Math.max(op.rz * Math.abs(v.sP), 1.2);
	const shiftV = clamp(recessNorm, 0.08, 0.72);
	const fillG = cx.createRadialGradient(
		-innerScale * 0.22,
		shiftV - innerScale * 0.15,
		innerScale * 0.06,
		0,
		shiftV,
		innerScale * 1.05,
	);
	fillG.addColorStop(0, op.fillHighlight ?? op.fillColor);
	fillG.addColorStop(0.65, op.fillColor);
	fillG.addColorStop(1, op.innerWallColor);
	cx.fillStyle = fillG;
	cx.beginPath();
	cx.arc(0, shiftV, innerScale * 0.98, 0, TAU);
	cx.fill();

	// 2c. 液面/泥土与内壁交界处的柔和反光月牙
	if (op.fillHighlight) {
		cx.strokeStyle = op.fillHighlight;
		cx.lineWidth = 0.08;
		cx.beginPath();
		cx.arc(0, shiftV, innerScale * 0.86, 0.2, Math.PI - 0.2);
		cx.stroke();
	}

	cx.restore();
	cx.restore();
}

/** 绘制一批排好序的切片，并在宿主朝前切片内绘制包裹细节（`attach: "wrap"`）。 */
function drawSlicePass(
	cx: CanvasRenderingContext2D,
	model: CompiledVolume,
	root: Matrix,
	v: ViewBasis,
	kept: readonly boolean[],
	isTiny: boolean,
	filterAbove: boolean,
) {
	const slices = model.zSlices;
	const [px] = model.pivot;
	let count = 0;

	for (let i = 0; i < slices.length && count < MAX_DRAWN; i++) {
		if (!kept[i]) continue;
		const s = slices[i]!;
		const isAbove = model.abovePartSet.has(s.partIdx);
		if (isAbove !== filterAbove) continue;
		if (!sliceVisibleShaded(v, s)) continue;

		// 严格按真实 3D Z 坐标排序（消除 pcy*sP 偏差导致的邻接部件切片交错色块）
		const depth =
			s.at * v.cY * v.cP + (s.pcx - px) * (-v.sY * v.cP) * 0.08 + s.partIdx * 1e-4;
		DRAW_IDX[count] = i;
		DRAW_DEPTH[count] = depth;
		count++;
	}

	for (let i = 1; i < count; i++) {
		const id = DRAW_IDX[i]!;
		const d = DRAW_DEPTH[i]!;
		let j = i - 1;
		while (j >= 0 && DRAW_DEPTH[j]! > d) {
			DRAW_IDX[j + 1] = DRAW_IDX[j]!;
			DRAW_DEPTH[j + 1] = DRAW_DEPTH[j]!;
			j--;
		}
		DRAW_IDX[j + 1] = id;
		DRAW_DEPTH[j + 1] = d;
	}

	for (let k = 0; k < count; k++) {
		const s = slices[DRAW_IDX[k]!]!;
		planeMatrixInto(v, s.at, model.pivot, TMP_PROJ);
		mulInto(root, TMP_PROJ, TMP_MAT);

		cx.save();
		cx.transform(TMP_MAT[0], TMP_MAT[1], TMP_MAT[2], TMP_MAT[3], TMP_MAT[4], TMP_MAT[5]);
		if (isTiny) {
			cx.fillStyle = s.flatColor;
		} else {
			const st = s.stopsFwd;
			const g = cx.createLinearGradient(s.gx0, s.gy0, s.gx1, s.gy1);
			g.addColorStop(0, st.c0);
			g.addColorStop(0.46, st.c1);
			g.addColorStop(0.85, st.c2);
			g.addColorStop(1, st.c3);
			cx.fillStyle = g;
		}
		cx.fill(s.path, s.rule);

		// 包裹型曲面细节仅在朝前切片轮廓内裁切绘制，零溢出零穿帮
		if (!isTiny && s.localAt >= -0.01) {
			const wraps = model.wrapDetailsByPart.get(s.partIdx);
			if (wraps) {
				cx.clip(s.path, s.rule);
				for (const d of wraps) {
					if (d.fill) {
						cx.fillStyle = d.fill;
						cx.fill(d.path);
					}
					if (d.stroke) {
						cx.strokeStyle = d.stroke;
						cx.lineWidth = d.strokeWidth;
						cx.lineCap = "round";
						cx.lineJoin = "round";
						cx.stroke(d.path);
					}
				}
			}
		}

		cx.restore();
	}
}

/** 按部件前后深度序绘制宿主前表面细节（镜头环、表盘、书脊压痕、舷窗、屏幕框、按键等）。 */
function drawFrontDetails(
	cx: CanvasRenderingContext2D,
	model: CompiledVolume,
	root: Matrix,
	v: ViewBasis,
) {
	if (v.facing <= 0.08 || model.frontDetailsByPart.size === 0) return;

	// 按部件前表面 Z 深度从远到近排序，避免后方部件贴花盖住前方部件
	const partIds = Array.from(model.frontDetailsByPart.keys()).sort((a, b) => {
		const za = model.partMeta[a]?.frontZ ?? 0;
		const zb = model.partMeta[b]?.frontZ ?? 0;
		return za - zb || a - b;
	});

	for (const partIdx of partIds) {
		const list = model.frontDetailsByPart.get(partIdx);
		const meta = model.partMeta[partIdx];
		if (!list || !meta) continue;

		// 先绘制共享宿主 frontPlane 的贴花
		if (eyeVisible(v, meta.frontPlane)) {
			let hasDefault = false;
			for (let i = 0; i < list.length; i++) {
				if (!list[i]!.plane) {
					hasDefault = true;
					break;
				}
			}
			if (hasDefault) {
				const frontM = mul(root, eyeMatrix(v, meta.frontPlane, model.pivot));
				cx.save();
				cx.transform(frontM[0], frontM[1], frontM[2], frontM[3], frontM[4], frontM[5]);
				cx.clip(meta.corePath);
				for (const d of list) {
					if (d.plane) continue;
					if (d.fill) {
						cx.fillStyle = d.fill;
						cx.fill(d.path);
					}
					if (d.stroke) {
						cx.strokeStyle = d.stroke;
						cx.lineWidth = d.strokeWidth;
						cx.lineCap = "round";
						cx.lineJoin = "round";
						cx.stroke(d.path);
					}
				}
				cx.restore();
			}
		}

		// 再绘制带自定义 anchor 曲面的局部贴花
		for (const d of list) {
			if (!d.plane || !eyeVisible(v, d.plane)) continue;
			const localM = mul(root, eyeMatrix(v, d.plane, model.pivot));
			cx.save();
			cx.transform(localM[0], localM[1], localM[2], localM[3], localM[4], localM[5]);
			cx.clip(meta.corePath);
			if (d.fill) {
				cx.fillStyle = d.fill;
				cx.fill(d.path);
			}
			if (d.stroke) {
				cx.strokeStyle = d.stroke;
				cx.lineWidth = d.strokeWidth;
				cx.lineCap = "round";
				cx.lineJoin = "round";
				cx.stroke(d.path);
			}
			cx.restore();
		}
	}
}

/** 绘制宿主主体上的柔和流动棚拍高光晕（随视角轻盈滑移）。 */
function drawSpecularBloom(
	cx: CanvasRenderingContext2D,
	model: CompiledVolume,
	root: Matrix,
	v: ViewBasis,
) {
	if (v.facing <= 0.1 || model.gloss <= 0.05) return;
	const meta = model.partMeta[model.eyePartIdx];
	if (!meta) return;
	const w = meta.maxX - meta.minX;
	const h = meta.maxY - meta.minY;
	const hm = mul(root, planeMatrix(v, meta.zOffset + meta.depth * 0.16, model.pivot));
	const hx = meta.minX + w * 0.28 + v.sY * 6;
	const hy = meta.minY + h * 0.22 + v.sP * 4;
	const r = Math.max(w, h) * 0.54;
	const peakA = (0.12 + model.gloss * 0.2) * clamp(v.facing, 0.2, 1);

	cx.save();
	cx.transform(hm[0], hm[1], hm[2], hm[3], hm[4], hm[5]);
	cx.clip(meta.corePath);
	const g = cx.createRadialGradient(hx, hy, r * 0.04, hx, hy, r);
	g.addColorStop(0, `rgba(255,252,245,${peakA.toFixed(3)})`);
	g.addColorStop(0.55, `rgba(255,252,245,${(peakA * 0.22).toFixed(3)})`);
	g.addColorStop(1, "rgba(255,252,245,0)");
	cx.fillStyle = g;
	cx.fillRect(meta.minX - 6, meta.minY - 6, w + 12, h + 12);
	cx.restore();
}

function drawStickerOnSurface(
	cx: CanvasRenderingContext2D,
	model: CompiledVolume,
	root: Matrix,
	v: ViewBasis,
	pose: DrawPose,
) {
	if (!eyeVisible(v, model.facePlane)) return;
	const fm = mul(root, eyeMatrix(v, model.facePlane, model.pivot));
	const eyes = model.spec.definition.eyes;
	// 圆脸坐标系含眼白 + 眉 / 嘴（纵向约占 50u），按眼距映射后略收 0.78 倍避免撑出窄宿主（盆栽 / 镜头 / 舷窗 / 屏幕）。
	const u = (eyes.spacing / 25) * 0.78 * (model.spec.faceScale ?? 1);
	const custom = pose.eyeColor ?? model.spec.eyeColor;
	const light = custom !== undefined && isLightInk(custom);
	const pupil = custom !== undefined && !light ? custom : AGENT_FACE_INK;
	const feature = light ? custom : pupil;

	cx.save();
	cx.transform(fm[0], fm[1], fm[2], fm[3], fm[4], fm[5]);
	cx.translate(eyes.x, eyes.y);
	cx.scale(u, u);
	cx.translate(-50, -50);
	paintAgentFace(cx, {
		expression: pose.face.expression,
		spacing: 25,
		scale: 1,
		gazeX: pose.face.gazeX,
		gazeY: pose.face.gazeY,
		blink: pose.face.blink,
		squint: pose.face.squint,
		ink: pupil,
		featureInk: feature,
		sclera: "#FFFFFF",
		faceColor: "transparent",
	});
	cx.restore();
}

function drawAvatar3D(
	cx: CanvasRenderingContext2D,
	box: { width: number; height: number },
	character: AgentCharacterId | undefined,
	pose: DrawPose,
) {
	const model = compiledVolume(character);
	const minDim = Math.min(box.width, box.height);
	const isTiny = minDim <= 48;

	const lift = pose.breath * 1.1 + (1 - pose.pop) * 4.2;
	const sx = pose.pop * (1 + pose.breath * 0.008);
	const sy = pose.pop * (1 - pose.breath * 0.01);

	const v = viewBasis(pose.yaw, pose.pitch);
	const kept = keptMask(model, minDim);

	const cr = Math.cos(pose.roll);
	const sr = Math.sin(pose.roll);
	const rot: Matrix = [cr, sr, -sr, cr, 0, 0];
	const bx = model.pivot[0];
	const by = model.baseY;
	const root = mul(translate(0, lift), about(bx, by, mul(rot, [sx, 0, 0, sy, 0, 0])));

	const scaleX = box.width / VIEW;
	const scaleY = box.height / VIEW;

	cx.clearRect(0, 0, box.width, box.height);
	cx.save();
	cx.scale(scaleX, scaleY);
	cx.translate(VIEW_PAD, VIEW_PAD);

	// 1. 柔和悬浮投影
	const shRx = model.shadowRx * (1 - pose.breath * 0.03) * (0.86 + 0.14 * pose.pop);
	const shRy = 5.2 - pose.breath * 0.3;
	const shCy = Math.min(97, model.baseY + 4.0);
	if (!isTiny) {
		const sg = cx.createRadialGradient(bx, shCy, shRx * 0.08, bx, shCy, shRx);
		sg.addColorStop(0, "rgba(48,30,18,0.22)");
		sg.addColorStop(0.62, "rgba(48,30,18,0.08)");
		sg.addColorStop(1, "rgba(48,30,18,0)");
		cx.save();
		cx.translate(bx, shCy);
		cx.scale(1, shRy / shRx);
		cx.fillStyle = sg;
		cx.beginPath();
		cx.arc(0, 0, shRx, 0, TAU);
		cx.fill();
		cx.restore();
	} else {
		cx.fillStyle = "rgba(48,30,18,0.14)";
		cx.beginPath();
		cx.ellipse(bx, shCy, shRx * 0.85, shRy * 0.85, 0, 0, TAU);
		cx.fill();
	}

	// 2. 主体 3D 体积切片（容器与主体部件）
	drawSlicePass(cx, model, root, v, kept, isTiny, false);

	// 3. 中空容器真实 3D 水平开口（花盆泥土 / 咖啡液面 / 奖杯杯腔）
	for (const op of model.topOpenings) {
		drawTopOpening(cx, model, root, v, op);
	}

	// 4. 从开口上方长出的立体部件（如盆栽茎与叶片，自然遮挡泥土中心）
	if (model.abovePartSet.size > 0) {
		drawSlicePass(cx, model, root, v, kept, isTiny, true);
	}

	// 5. 宿主前表面精致细节 + 柔和流动棚拍高光晕
	drawFrontDetails(cx, model, root, v);
	if (!isTiny) {
		drawSpecularBloom(cx, model, root, v);
	}

	// 6. 原版卡通贴纸表情（贴合宿主 3D 曲面切平面）
	drawStickerOnSurface(cx, model, root, v, pose);

	cx.restore();
}

// ---------------------------------------------------------------------------
// 组件
// ---------------------------------------------------------------------------

/** 静态极简快速路径：单次原生 Canvas 录制，无离屏 PNG 编解码与切页卡顿。 */
function StaticAgentHead3D(props: {
	size?: number;
	state?: AgentHeadState;
	eyeColor?: string;
	character?: AgentCharacterId;
}) {
	const size = () => props.size ?? 220;
	const drawStatic = (cx: CanvasRenderingContext2D, box: { width: number; height: number }) => {
		const spec = characterSpec(props.character);
		drawAvatar3D(cx, box, props.character, {
			yaw: BASE_YAW,
			pitch: BASE_PITCH,
			roll: BASE_ROLL,
			pop: 1,
			breath: 0,
			face: faceDraw(props.state, 0, faceSeed(spec.id), true),
			eyeColor: props.eyeColor,
		});
	};

	return (
		<View style={{ width: size(), height: size() }}>
			<Canvas style={{ width: size(), height: size() }} draw={drawStatic} />
		</View>
	);
}

export function AgentHead3D(props: {
	size?: number;
	/** 状态（10 款表情或任务态 idle / thinking / working / waiting / blocked / done）。 */
	state?: AgentHeadState;
	/** 造型（默认 `"plant"`）。 */
	character?: AgentCharacterId;
	/** 可选眼睛颜色覆盖。 */
	eyeColor?: string;
	/** 呼吸 / 轻微立体微摆 / 眨眼动效（默认开；reduceMotion 下强制静止）。 */
	animated?: boolean;
	/** @deprecated 已禁用 360° 自由拖动旋转视角，仅保留轻微上下左右微动。 */
	interactive?: boolean;
	/** 计数变化即眨眼一次（外部手动触发）。 */
	blinkTrigger?: () => number;
}) {
	if (props.animated === false && !props.blinkTrigger) {
		return (
			<StaticAgentHead3D
				size={props.size}
				character={props.character}
				state={props.state}
				eyeColor={props.eyeColor}
			/>
		);
	}

	const size = props.size ?? 220;

	const frame = signal(0);
	let frameSeq = 0;
	const bump = () => frame.set(++frameSeq);

	const initialExpr = resolveHeadExpression(props.state);
	const S = {
		yaw: BASE_YAW,
		pitch: BASE_PITCH,
		roll: BASE_ROLL,
		vyaw: 0,
		vpitch: 0,
		vroll: 0,
		tyaw: BASE_YAW,
		tpitch: BASE_PITCH,
		troll: BASE_ROLL,
		nextLook: 1.8,
		nextBlink: 2.4,
		blinkAt: -1,
		time: 0,
		nodKick: 0,
		rollDir: 1,
		popScale: 1,
		vPop: 0,
		exprFrom: initialExpr,
		exprTo: initialExpr,
		swapStart: -1e9,
		nextIdleExpr: idleHoldDuration(initialExpr),
		gx: 0,
		gy: 0,
		vgx: 0,
		vgy: 0,
		sacX: 0,
		sacY: 0,
		nextSaccade: 1.0,
	};

	const still = () => reduceMotion() || props.animated === false;

	let firstFace = true;
	let lastState = props.state;
	effect(() => {
		const st = props.state;
		const next = resolveHeadExpression(st);
		if (firstFace) {
			firstFace = false;
			S.exprFrom = next;
			S.exprTo = next;
			lastState = st;
			return;
		}
		if (st === lastState) return;
		lastState = st;
		S.exprFrom = S.exprTo;
		S.exprTo = next;
		S.swapStart = still() ? -1e9 : S.time * 1000;
		if (isIdleState(st)) {
			S.nextIdleExpr = S.time + idleHoldDuration(next);
		}
		if (!still()) {
			S.nodKick = 0.85;
			S.rollDir = -S.rollDir;
			S.vPop = -1.5;
		}
		bump();
	});

	let lastChar = props.character;
	effect(() => {
		const next = props.character;
		if (next === lastChar) return;
		lastChar = next;
		if (!still()) {
			S.popScale = 0.88;
			S.vPop = 2.6;
			S.vyaw += 1.4 * S.rollDir;
			S.rollDir = -S.rollDir;
		}
		bump();
	});

	let lastBlink = props.blinkTrigger?.() ?? 0;
	effect(() => {
		const n = props.blinkTrigger?.();
		if (n === undefined || n === lastBlink) return;
		lastBlink = n;
		S.blinkAt = S.time;
		bump();
	});

	function gazeTarget(ty: number, tp: number, sx: number, sy: number): [number, number] {
		let x = (GAZE_LEAD * (ty - S.yaw) + GAZE_HOLD * (S.yaw - BASE_YAW)) / GAZE_SPAN[0] + sx;
		let y = -(GAZE_LEAD * (tp - S.pitch) + GAZE_HOLD * (S.pitch - BASE_PITCH)) / GAZE_SPAN[1] + sy;
		const r = Math.hypot(x, y);
		if (r > 1) {
			x /= r;
			y /= r;
		}
		return [x, y];
	}

	effect(() => {
		if (still()) {
			const changed =
				S.yaw !== BASE_YAW || S.pitch !== BASE_PITCH || S.roll !== BASE_ROLL || S.gx !== 0 || S.gy !== 0;
			S.yaw = BASE_YAW;
			S.pitch = BASE_PITCH;
			S.roll = BASE_ROLL;
			S.gx = 0;
			S.gy = 0;
			if (changed) bump();
			return;
		}
		if (lifecycle() !== "active") return;
		let alive = true;
		let stopTicker: (() => void) | null = null;
		// 延后 120ms 启动动画循环，避免切入页面首帧与转场动画抢占主线程
		const startTimer = setTimeout(() => {
			if (!alive) return;
			let last = performance.now();
			let lastDraw = -1e9;
			const step = (now: number) => {
				if (!alive) return;
				const dt = Math.min(0.05, (now - last) / 1000);
				last = now;
				S.time += dt;

				if (S.time > S.nextLook) {
					S.nextLook = S.time + 2.4 + Math.random() * 2.4;
					S.sacX = 0;
					S.sacY = 0;
					// 温柔的居中微摆范围，保持立体灵动且绝不乱线
					S.tyaw = BASE_YAW + (Math.random() - 0.5) * 0.28;
					S.tpitch = BASE_PITCH + (Math.random() - 0.5) * 0.1;
					S.troll = BASE_ROLL + (Math.random() - 0.5) * 0.06;
				}
				if (S.nodKick > 0) {
					S.vpitch += S.nodKick * 1.4;
					S.vroll += S.nodKick * 0.7 * S.rollDir;
					S.nodKick = 0;
				}
				if (S.time > S.nextBlink) {
					S.nextBlink = S.time + 3.2 + Math.random() * 2.3;
					S.blinkAt = S.time;
				}
				if (isIdleState(props.state) && S.time > S.nextIdleExpr) {
					const next = pickNextIdleExpr(S.exprTo);
					S.exprFrom = S.exprTo;
					S.exprTo = next;
					S.swapStart = S.time * 1000;
					S.nextIdleExpr = S.time + idleHoldDuration(next);
					S.nodKick = 0.45;
					S.rollDir = -S.rollDir;
				}
				if (S.time > S.nextSaccade) {
					S.nextSaccade = S.time + 1.5 + Math.random() * 2.2;
					S.sacX = (Math.random() - 0.5) * 0.45;
					S.sacY = (Math.random() - 0.5) * 0.28;
				}

				const k = 74;
				const c = 11.5;
				S.vyaw += (k * (S.tyaw - S.yaw) - c * S.vyaw) * dt;
				S.vpitch += (k * (S.tpitch - S.pitch) - c * S.vpitch) * dt;
				S.vroll += (k * (S.troll - S.roll) - c * S.vroll) * dt;
				S.yaw = clamp(S.yaw + S.vyaw * dt, BASE_YAW - 0.26, BASE_YAW + 0.26);
				S.pitch = clamp(S.pitch + S.vpitch * dt, BASE_PITCH - 0.12, BASE_PITCH + 0.12);
				S.roll = clamp(S.roll + S.vroll * dt, -0.08, 0.08);
				S.vPop += (220 * (1 - S.popScale) - 16 * S.vPop) * dt;
				S.popScale = clamp(S.popScale + S.vPop * dt, 0.78, 1.16);

				const [gtx, gty] = gazeTarget(S.tyaw, S.tpitch, S.sacX, S.sacY);
				S.vgx += (GAZE_K * (gtx - S.gx) - GAZE_C * S.vgx) * dt;
				S.vgy += (GAZE_K * (gty - S.gy) - GAZE_C * S.vgy) * dt;
				S.gx += S.vgx * dt;
				S.gy += S.vgy * dt;

				const swapActive = S.time * 1000 - S.swapStart < SWAP_MS + 40;
				const blinkActive = S.blinkAt >= 0 && S.time - S.blinkAt < 0.24;
				const moving =
					Math.abs(S.vyaw) +
						Math.abs(S.vpitch) +
						Math.abs(S.vroll) +
						Math.abs(S.vPop) +
						Math.abs(S.vgx) +
						Math.abs(S.vgy) >
					0.035;
				const frameMs = swapActive || blinkActive || moving ? FRAME_ACTIVE_MS : FRAME_IDLE_MS;
				if (now - lastDraw >= frameMs - 2) {
					lastDraw = now;
					bump();
				}
			};
			stopTicker = registerTicker(step);
		}, 120);
		return () => {
			alive = false;
			clearTimeout(startTimer);
			stopTicker?.();
		};
	});

	const draw = (cx: CanvasRenderingContext2D, box: { width: number; height: number }) => {
		void frame();
		const isStill = still();
		const spec = characterSpec(props.character);
		const seed = faceSeed(spec.id);
		const manualBlink =
			S.blinkAt >= 0 && S.time - S.blinkAt < 0.2
				? Math.sin((Math.PI * (S.time - S.blinkAt)) / 0.2)
				: 0;
		// 表情切换：先闭眼再睁开，闭合最深处（过半）换表情，过渡时长 SWAP_MS。
		const swapK = isStill ? 1 : clamp((S.time * 1000 - S.swapStart) / SWAP_MS, 0, 1);
		const expression = isStill
			? resolveHeadExpression(props.state)
			: swapK < 0.5
				? S.exprFrom
				: S.exprTo;
		const swapBlink = swapK < 1 ? Math.sin(Math.PI * swapK) : 0;
		const taskState =
			props.state && !EXPRESSION_SET.has(props.state) ? (props.state as AgentFaceState) : undefined;
		const dyn = computeDynamicPose(expression, taskState, isStill ? 0 : S.time, seed, isStill);
		const face: FaceDraw = isStill
			? { expression, gazeX: dyn.gazeX, gazeY: dyn.gazeY, blink: dyn.blink, squint: dyn.squint }
			: {
					expression,
					gazeX: clamp(dyn.gazeX * 0.7 + S.gx * 0.55, -1, 1),
					gazeY: clamp(dyn.gazeY * 0.7 + S.gy * 0.55, -1, 1),
					blink: Math.max(dyn.blink, manualBlink, swapBlink),
					squint: dyn.squint,
				};
		drawAvatar3D(cx, box, props.character, {
			yaw: isStill ? BASE_YAW : S.yaw,
			pitch: isStill ? BASE_PITCH : S.pitch,
			roll: isStill ? BASE_ROLL : S.roll,
			pop: isStill ? 1 : S.popScale,
			breath: isStill ? 0 : Math.sin(S.time * 1.6),
			face,
			eyeColor: props.eyeColor,
		});
	};

	return (
		<View style={{ width: size, height: size }}>
			<Canvas style={{ width: size, height: size }} draw={draw} />
		</View>
	);
}
