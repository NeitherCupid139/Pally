// AgentHead3D — 16 款基于 open-bot-avatar 真实体积切片引擎的精致多色 2.5D 物件 + 原版卡通贴纸表情。
//
// 核心原理：
// - 2D 轮廓经 `oba/volume.ts` 精确距离场推演真实 3D 高度场（inflate / revolve-y / revolve-x），
//   预切为 Z 轴（正面）与 X 轴（侧面）两组真实截面 Path2D；
// - 每个独立 3D 部件拥有专属配色（`partColors`），切片按真实 3D 相机深度排序，每片采用预计算的
//   左上主光 → 饱和本色 → 温润暗部 → 右下边缘反光（Rim Bounce）四段棚拍渐变，无色带、不发灰；
// - 每个部件挂载的精致表面微细节（镜头环、舷窗、书页、丝带、屏幕框、按键、叶脉、接触 AO 等）随宿主
//   3D 矩阵投影并严格裁切在宿主轮廓内，叠加随视角流动的柔和棚拍高光晕与底部悬浮投影；
// - 表情沿用 `agent-face-stickers.ts` 的 20 款卡通贴纸风格，经宿主曲面切平面投影矩阵（`eyeMatrix`）
//   真实贴合在 3D 表面上，并带轻微接触阴影，转到背面自动隐入轮廓后方。

import {
	Canvas,
	PanResponder,
	Path2D,
	View,
	effect,
	reduceMotion,
	signal,
	type CanvasRenderingContext2D,
} from "nsh";
import {
	STICKER_EYE_LINE,
	STICKER_GAZE_RANGE,
	stickerParts,
	type AgentStickerId,
	type StickerPart,
} from "./agent-face-stickers";
import {
	characterSpec,
	type AgentCharacterId,
	type CharacterSpec,
	type SurfaceDetailSpec,
} from "./agent-head-characters";
import {
	about,
	activeStack,
	eyeMatrix,
	eyeVisible,
	facingOf,
	mul,
	pivotOf,
	planeMatrix,
	sidePlaneMatrix,
	sliceDetail,
	translate,
	viewBasis,
	type Matrix,
	type ViewBasis,
} from "./oba/projection";
import { analyzeBody, validateAvatar } from "./oba/validate";
import { buildVolume, type EyePlane, type Volume } from "./oba/volume";

/** 逻辑视框（100×100 模型居中，四周留 6u 呼吸/旋转余量）。 */
const VIEW = 112;
const VIEW_PAD = (VIEW - 100) / 2;
const TAU = Math.PI * 2;

const SWAP_MS = 420;
const STICKER_WHITE = "#fffdf8";
const STICKER_INK = "#221a16";

const GAZE_LEAD = 1.1;
const GAZE_HOLD = 0.55;
const GAZE_SPAN: readonly [number, number] = [0.38, 0.26];
const GAZE_K = 260;
const GAZE_C = 30;

/** 基准姿态：自然 3/4 微侧视角，静置也能呈现立体的侧壁层次与棚拍受光。 */
const BASE_YAW = -0.32;
const BASE_PITCH = -0.06;
const BASE_ROLL = 0.04;

const FRAME_ACTIVE_MS = 1000 / 30;
const FRAME_IDLE_MS = 1000 / 12;

// 模块级共享切片排序缓冲（单线程同步 draw 复用，零每帧数组分配）
const MAX_DRAWN = 512;
const DRAW_IDX = new Int32Array(MAX_DRAWN);
const DRAW_DEPTH = new Float32Array(MAX_DRAWN);

/** 全局共享 rAF 调度器：多个头像共用同一条动画帧回调。 */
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
// 棚拍三点受光色阶（暖主光 → 饱满本色 → 色相自然暗部 → 边缘柔和反光）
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
 * - 暖色系（红/橙/黄）暗部向温润焦糖/深红微偏，不发紫、不发泥；
 * - 冷色系（绿/青/蓝/紫）暗部向清透深靛蓝微偏；
 * - 边缘加入细腻环境反光（Rim Bounce），呈现细腻丝滑的潮玩/黏土质感。
 */
function computeStudioStops(hex: string, zt: number): StudioStops {
	const [h, s, l] = hexToHsl(hex);
	const isWarm = h < 72 || h > 335;
	const shadowTarget = isWarm ? (h > 40 && h < 72 ? 26 : 12) : 246;
	const shadowHueAmt = isWarm ? 0.22 : 0.14;

	// 连续深度明暗：无离散档位，彻底消除洋葱圈色带
	const depthL = (zt - 0.56) * 0.13;
	const depthShift = Math.max(0, 0.62 - zt) * shadowHueAmt;
	const baseH = s > 0.08 ? shiftHueToward(h, shadowTarget, depthShift) : h;
	const baseS = s > 0.08 ? clamp(s + Math.max(0, 0.5 - zt) * 0.05, 0, 0.94) : s;
	const baseL = l + depthL;

	const hiH = s > 0.08 ? shiftHueToward(baseH, 48, 0.12) : baseH;
	const hiS = s > 0.08 ? clamp(baseS - 0.07, 0, 1) : baseS;
	const hiL = baseL + 0.145;

	const shH = s > 0.08 ? shiftHueToward(baseH, shadowTarget, shadowHueAmt) : baseH;
	const shS = s > 0.08 ? clamp(baseS + 0.05, 0, 0.95) : baseS;
	const shL = baseL - 0.155;

	const rimH = s > 0.08 ? shiftHueToward(baseH, 205, 0.08) : baseH;
	const rimL = baseL - 0.045;

	return {
		c0: hslToRgbCss(hiH, hiS, hiL),
		c1: hslToRgbCss(baseH, baseS, baseL + 0.02),
		c2: hslToRgbCss(shH, shS, shL),
		c3: hslToRgbCss(rimH, clamp(baseS * 0.96, 0, 0.92), rimL),
	};
}

// ---------------------------------------------------------------------------
// 预编译 3D 体积、表面细节与贴纸路径缓存
// ---------------------------------------------------------------------------

interface CompiledSlice {
	axis: "z" | "x";
	at: number;
	inset: number;
	partIdx: number;
	pcx: number;
	pcy: number;
	/** 切片所在部件的本地渐变坐标范围（minX/minY → maxX/maxY）。 */
	gx0: number;
	gy0: number;
	gx1: number;
	gy1: number;
	/** 预计算的前向棚拍四段色与背向（翻转）色。 */
	stopsFwd: StudioStops;
	stopsRev: StudioStops;
	/** 小尺寸纯色回退，避免极小图标逐片建渐变。 */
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
	attach: "front" | "core";
}

interface CompiledPartMeta {
	corePath: Path2D;
	minX: number;
	minY: number;
	maxX: number;
	maxY: number;
	depth: number;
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
	partMeta: readonly CompiledPartMeta[];
	detailsByPart: ReadonlyMap<number, readonly CompiledDetail[]>;
	zSlices: readonly CompiledSlice[];
	xSlices: readonly CompiledSlice[];
	detailCache: Map<string, boolean[]>;
}

const volumeCache = new Map<AgentCharacterId, CompiledVolume>();

function compiledVolume(id: AgentCharacterId | undefined): CompiledVolume {
	const spec = characterSpec(id);
	const hit = volumeCache.get(spec.id);
	if (hit) return hit;

	const res = validateAvatar(spec.definition);
	const def = res.ok ? res.value : spec.definition;
	const body = analyzeBody(def.body.path);
	const vol = buildVolume(def, 1, body);
	const pivot = pivotOf(vol.bounds);

	const zSlices: CompiledSlice[] = [];
	const xSlices: CompiledSlice[] = [];
	const partMeta: CompiledPartMeta[] = [];

	vol.parts.forEach((part, partIdx) => {
		const hex = spec.partColors?.[partIdx] ?? spec.color;
		const pcx = part.center[0];
		const pcy = part.center[1];
		const b = part.bounds;
		const halfD = Math.max(1, part.depth / 2);
		const zSpan = Math.max(1, part.depth);
		const xSpan = Math.max(1, b.maxX - b.minX);

		const e = 0.75;
		const frontZ = part.height(pcx, pcy);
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
			frontZ,
			frontPlane,
		});

		for (const s of part.zSlices) {
			const ztFwd = clamp((s.at + halfD) / zSpan, 0, 1);
			const stopsFwd = computeStudioStops(hex, ztFwd);
			const stopsRev = computeStudioStops(hex, 1 - ztFwd);
			zSlices.push({
				axis: "z",
				at: s.at,
				inset: s.inset,
				partIdx,
				pcx,
				pcy,
				gx0: b.minX,
				gy0: b.minY,
				gx1: b.maxX,
				gy1: b.maxY,
				stopsFwd,
				stopsRev,
				flatColor: stopsFwd.c1,
				path: new Path2D(s.d),
				rule: s.evenOdd ? "evenodd" : "nonzero",
			});
		}

		for (const s of part.xSlices) {
			const xtFwd = clamp((s.at - b.minX) / xSpan, 0, 1);
			const stopsFwd = computeStudioStops(hex, xtFwd);
			const stopsRev = computeStudioStops(hex, 1 - xtFwd);
			xSlices.push({
				axis: "x",
				at: s.at,
				inset: s.inset,
				partIdx,
				pcx,
				pcy,
				gx0: -halfD,
				gy0: b.minY,
				gx1: halfD,
				gy1: b.maxY,
				stopsFwd,
				stopsRev,
				flatColor: stopsFwd.c1,
				path: new Path2D(s.d),
				rule: s.evenOdd ? "evenodd" : "nonzero",
			});
		}
	});

	// 编译每部件表面细节
	const detailsByPart = new Map<number, CompiledDetail[]>();
	for (const d of spec.details ?? ([] as readonly SurfaceDetailSpec[])) {
		if (d.partIdx < 0 || d.partIdx >= vol.parts.length) continue;
		const list = detailsByPart.get(d.partIdx) ?? [];
		list.push({
			partIdx: d.partIdx,
			path: new Path2D(d.d),
			fill: d.fill,
			stroke: d.stroke,
			strokeWidth: d.strokeWidth ?? 1.6,
			attach: d.attach ?? "front",
		});
		detailsByPart.set(d.partIdx, list);
	}

	// 计算脸部中心在宿主部件上的真实 3D 表面切平面
	const host = vol.parts[vol.eyePart];
	const fx = def.eyes.x;
	const fy = def.eyes.y;
	let facePlane: EyePlane = { x: fx, y: fy, z: 0, dzdx: 0, dzdy: 0 };
	if (host) {
		const e = 0.75;
		facePlane = {
			x: fx,
			y: fy,
			z: host.height(fx, fy) + 0.4,
			dzdx: (host.height(fx + e, fy) - host.height(fx - e, fy)) / (2 * e),
			dzdy: (host.height(fx, fy + e) - host.height(fx, fy - e)) / (2 * e),
		};
	}
	// 加大贴纸五官比例，在 40px 列表与 236px 舞台都清晰可爱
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
		partMeta,
		detailsByPart,
		zSlices,
		xSlices,
		detailCache: new Map(),
	};
	volumeCache.set(spec.id, compiled);
	return compiled;
}

function keptMask(model: CompiledVolume, stack: "z" | "x", pxSize: number): boolean[] {
	const bucket = Math.round(pxSize / 8) * 8;
	const key = `${stack}${bucket}`;
	let mask = model.detailCache.get(key);
	if (!mask) {
		mask = sliceDetail(model.vol, stack, bucket || 64);
		if (model.detailCache.size >= 16) model.detailCache.clear();
		model.detailCache.set(key, mask);
	}
	return mask;
}

const stickerPathCache = new WeakMap<StickerPart, Path2D>();

function stickerPath(pt: StickerPart): Path2D {
	let p = stickerPathCache.get(pt);
	if (p) return p;
	const axisU = pt.center[0];
	const axisV = pt.eye ? STICKER_EYE_LINE : pt.center[1];
	let d = "";
	for (let i = 0; i < pt.pts.length; i++) {
		const uv = pt.pts[i]!;
		const u = Math.round((uv[0] - axisU) * 1000) / 1000;
		const v = Math.round((uv[1] - axisV) * 1000) / 1000;
		d += i === 0 ? `M${u} ${v}` : `L${u} ${v}`;
	}
	d += "Z";
	p = new Path2D(d);
	stickerPathCache.set(pt, p);
	return p;
}

/** 面向相机的前半切片全部保留（呈现细腻连续渐变），仅剔除被核心完全遮挡的背面切片。 */
function sliceVisibleShaded(v: ViewBasis, s: CompiledSlice): boolean {
	if (s.axis !== "z") return true;
	const frontSide = s.at * v.cY >= -0.01;
	if (frontSide || s.inset <= 0) return true;
	const sweep = Math.hypot(v.sY, v.cY * v.sP);
	const inset = Math.min(Math.abs(v.cY), Math.abs(v.cP));
	return Math.abs(s.at) * sweep > s.inset * inset;
}

// ---------------------------------------------------------------------------
// 组件
// ---------------------------------------------------------------------------

export function AgentHead3D(props: {
	size?: number;
	/** 贴图表情（默认 `"neutral"`）。 */
	sticker?: AgentStickerId;
	/** 造型（默认 `"plant"`）。 */
	character?: AgentCharacterId;
	/** 呼吸 / 环视 / 眨眼动效（默认开；reduceMotion 下强制静止）。 */
	animated?: boolean;
	/** 拖动旋转视角（默认开）。 */
	interactive?: boolean;
	/** 计数变化即眨眼一次（外部手动触发）。 */
	blinkTrigger?: () => number;
}) {
	const size = props.size ?? 220;

	const frame = signal(0);
	let frameSeq = 0;
	const bump = () => frame.set(++frameSeq);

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
		nextLook: 1.2,
		nextBlink: 2.4,
		blinkAt: -1,
		time: 0,
		dragging: false,
		dragYaw: BASE_YAW,
		dragPitch: BASE_PITCH,
		nodKick: 0,
		rollDir: 1,
		popScale: 1,
		vPop: 0,
		stickerFrom: stickerParts(props.sticker),
		stickerTo: stickerParts(props.sticker),
		swapStart: -1e9,
		gx: 0,
		gy: 0,
		vgx: 0,
		vgy: 0,
		sacX: 0,
		sacY: 0,
		nextSaccade: 0.8,
	};

	const still = () => reduceMotion() || props.animated === false;

	let firstSticker = true;
	effect(() => {
		const next = stickerParts(props.sticker);
		if (firstSticker) {
			firstSticker = false;
			return;
		}
		if (next === S.stickerTo) return;
		const swapT = (S.time * 1000 - S.swapStart) / SWAP_MS;
		S.stickerFrom = swapT < 0.34 ? S.stickerFrom : S.stickerTo;
		S.stickerTo = next;
		S.swapStart = still() ? -1e9 : S.time * 1000;
		if (!still()) {
			S.nodKick = 1.0;
			S.rollDir = -S.rollDir;
			S.vPop = -1.6;
		}
		bump();
	});

	let lastChar = props.character;
	effect(() => {
		const next = props.character;
		if (next === lastChar) return;
		lastChar = next;
		if (!still()) {
			S.popScale = 0.86;
			S.vPop = 2.6;
			S.vyaw += 2.4 * S.rollDir;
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
			S.yaw = BASE_YAW;
			S.pitch = BASE_PITCH;
			S.roll = BASE_ROLL;
			S.gx = 0;
			S.gy = 0;
			bump();
			return;
		}
		let alive = true;
		let last = performance.now();
		let lastDraw = -1e9;
		const step = (now: number) => {
			if (!alive) return;
			const dt = Math.min(0.05, (now - last) / 1000);
			last = now;
			S.time += dt;
			if (!S.dragging) {
				if (S.time > S.nextLook) {
					S.nextLook = S.time + 2.2 + Math.random() * 2.3;
					S.sacX = 0;
					S.sacY = 0;
					S.tyaw = BASE_YAW + (Math.random() - 0.5) * 0.62;
					S.tpitch = BASE_PITCH + (Math.random() - 0.5) * 0.22;
					S.troll = BASE_ROLL + (Math.random() - 0.5) * 0.09;
				}
				if (S.nodKick > 0) {
					S.vpitch += S.nodKick * 1.9;
					S.vroll += S.nodKick * 0.9 * S.rollDir;
					S.nodKick = 0;
				}
			}
			if (S.time > S.nextBlink) {
				S.nextBlink = S.time + 3.2 + Math.random() * 2.3;
				S.blinkAt = S.time;
			}
			const k = 76;
			const c = 11.5;
			const ty = S.dragging ? S.dragYaw : S.tyaw;
			const tp = S.dragging ? S.dragPitch : S.tpitch;
			S.vyaw += (k * (ty - S.yaw) - c * S.vyaw) * dt;
			S.vpitch += (k * (tp - S.pitch) - c * S.vpitch) * dt;
			S.vroll += (k * (S.troll - S.roll) - c * S.vroll) * dt;
			S.yaw += S.vyaw * dt;
			S.pitch += S.vpitch * dt;
			S.roll += S.vroll * dt;
			S.vPop += (220 * (1 - S.popScale) - 16 * S.vPop) * dt;
			S.popScale = clamp(S.popScale + S.vPop * dt, 0.78, 1.16);

			if (!S.dragging && S.time > S.nextSaccade) {
				S.nextSaccade = S.time + 1.4 + Math.random() * 2.2;
				S.sacX = (Math.random() - 0.5) * 0.5;
				S.sacY = (Math.random() - 0.5) * 0.3;
			}
			const [gtx, gty] = gazeTarget(ty, tp, S.dragging ? 0 : S.sacX, S.dragging ? 0 : S.sacY);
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
				0.04;
			const frameMs = S.dragging || swapActive || blinkActive || moving ? FRAME_ACTIVE_MS : FRAME_IDLE_MS;
			if (now - lastDraw >= frameMs - 2) {
				lastDraw = now;
				bump();
			}
		};
		const stop = registerTicker(step);
		return () => {
			alive = false;
			stop();
		};
	});

	const resetPose = () => {
		S.yaw = BASE_YAW;
		S.pitch = BASE_PITCH;
		S.gx = 0;
		S.gy = 0;
		bump();
	};

	const panHandlers =
		props.interactive === false
			? undefined
			: PanResponder.create({
					onStartShouldSetPanResponder: () => props.interactive !== false,
					onMoveShouldSetPanResponder: () => props.interactive !== false,
					onPanResponderGrant: () => {
						S.dragging = true;
						S.dragYaw = S.yaw;
						S.dragPitch = S.pitch;
					},
					onPanResponderMove: (_e, gs) => {
						S.dragYaw = clamp(BASE_YAW + (gs.dx / size) * 4.2, -1.45, 1.45);
						S.dragPitch = clamp(BASE_PITCH + (gs.dy / size) * 2.4, -0.55, 0.55);
						if (still()) {
							S.yaw = S.dragYaw;
							S.pitch = S.dragPitch;
							[S.gx, S.gy] = gazeTarget(S.yaw, S.pitch, 0, 0);
							bump();
						}
					},
					onPanResponderRelease: () => {
						S.dragging = false;
						if (still()) resetPose();
					},
					onPanResponderTerminate: () => {
						S.dragging = false;
						if (still()) resetPose();
					},
				}).panHandlers;

	/** 绘制宿主部件上的精致微细节（全部随宿主 3D 矩阵投影并严格裁切在宿主轮廓内）。 */
	const drawPartDetails = (
		cx: CanvasRenderingContext2D,
		model: CompiledVolume,
		root: Matrix,
		v: ViewBasis,
	) => {
		if (v.facing <= 0.08 || model.detailsByPart.size === 0) return;
		for (const [partIdx, list] of model.detailsByPart) {
			const meta = model.partMeta[partIdx];
			if (!meta) continue;
			const coreM = mul(root, planeMatrix(v, 0, model.pivot));
			const frontM = mul(root, eyeMatrix(v, meta.frontPlane, model.pivot));
			const frontOk = eyeVisible(v, meta.frontPlane);

			// core 贴花：裁切在核心轮廓内（腰线、接缝 AO、顶部泥土/咖啡等）
			let hasCore = false;
			for (let i = 0; i < list.length; i++) {
				if (list[i]!.attach === "core") {
					hasCore = true;
					break;
				}
			}
			if (hasCore) {
				cx.save();
				cx.transform(coreM[0], coreM[1], coreM[2], coreM[3], coreM[4], coreM[5]);
				cx.clip(meta.corePath);
				for (const d of list) {
					if (d.attach !== "core") continue;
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

			// front 贴花：沿宿主表面切面投影并严格裁切在投影后的宿主前轮廓内
			if (frontOk) {
				let hasFront = false;
				for (let i = 0; i < list.length; i++) {
					if (list[i]!.attach === "front") {
						hasFront = true;
						break;
					}
				}
				if (hasFront) {
					cx.save();
					cx.transform(frontM[0], frontM[1], frontM[2], frontM[3], frontM[4], frontM[5]);
					cx.clip(meta.corePath);
					for (const d of list) {
						if (d.attach !== "front") continue;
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
		}
	};

	/** 绘制宿主主体上的柔和流动棚拍高光晕（无硬边白椭圆，随视角轻盈滑移）。 */
	const drawSpecularBloom = (
		cx: CanvasRenderingContext2D,
		model: CompiledVolume,
		root: Matrix,
		v: ViewBasis,
	) => {
		if (v.facing <= 0.1 || model.gloss <= 0.05) return;
		const meta = model.partMeta[model.vol.eyePart];
		if (!meta) return;
		const w = meta.maxX - meta.minX;
		const h = meta.maxY - meta.minY;
		const hm = mul(root, planeMatrix(v, meta.depth * 0.14, model.pivot));
		const hx = meta.minX + w * 0.28 + v.sY * 6;
		const hy = meta.minY + h * 0.22 + v.sP * 4;
		const r = Math.max(w, h) * 0.56;
		const peakA = (0.14 + model.gloss * 0.22) * clamp(v.facing, 0.2, 1);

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
	};

	const drawStickerOnSurface = (
		cx: CanvasRenderingContext2D,
		model: CompiledVolume,
		root: Matrix,
		v: ViewBasis,
		parts: readonly StickerPart[],
		swapT: number,
		blinkP: number,
	) => {
		if (!eyeVisible(v, model.facePlane)) return;

		let blinkSy = 1;
		let blinkSx = 1;
		if (blinkP >= 0 && blinkP < 1) {
			if (blinkP < 0.36) {
				const k = easeInQuad(blinkP / 0.36);
				blinkSy = 1 - k * 0.92;
				blinkSx = 1 + k * 0.1;
			} else {
				const k = easeElasticOut((blinkP - 0.36) / 0.64);
				blinkSy = 0.08 + k * 0.92;
				blinkSx = 1.1 - k * 0.1;
			}
		}

		const swapping = swapT < 0.999;
		const fm = mul(root, eyeMatrix(v, model.facePlane, model.pivot));
		const [fx, fy] = model.faceCenter;
		const fr = model.faceRadius;

		cx.save();
		cx.transform(fm[0], fm[1], fm[2], fm[3], fm[4], fm[5]);
		cx.translate(fx, fy);
		cx.scale(fr, fr);

		for (const pt of parts) {
			let sy = 1;
			let sx = 1;
			let vShift = 0;
			if (swapping) {
				if (swapT < 0.34) {
					const k = easeInQuad(swapT / 0.34);
					sy = 1 - k * 0.94;
					sx = 1 + k * 0.22;
					vShift = k * 0.05;
				} else {
					const delay = pt.eye ? 0 : 0.1;
					const localT = clamp((swapT - 0.34 - delay) / (0.66 - delay), 0, 1);
					const e = easeElasticOut(localT);
					sy = 0.06 + e * 0.94;
					sx = 1 + (1 - sy) * 0.24;
					vShift = (1 - e) * 0.04;
				}
			}
			if (pt.eye) {
				sy *= blinkSy;
				sx *= blinkSx;
			}
			if (sy <= 0.015) continue;

			const axisU = pt.center[0];
			const axisV = pt.eye ? STICKER_EYE_LINE : pt.center[1];
			const du = pt.pupil ? S.gx * STICKER_GAZE_RANGE[0] : 0;
			const dv = pt.pupil ? S.gy * STICKER_GAZE_RANGE[1] : 0;
			const path = stickerPath(pt);

			// 眼白/浅色贴片底部垫一层极轻的接触投影，让五官真正“坐”在立体表面上
			if (!pt.ink && !pt.pupil) {
				cx.save();
				cx.translate(axisU + du * sx, axisV + vShift + dv * sy + 0.045);
				if (sx !== 1 || sy !== 1) cx.scale(sx, sy);
				cx.fillStyle = "rgba(32,20,14,0.16)";
				cx.fill(path);
				cx.restore();
			}

			cx.save();
			cx.translate(axisU + du * sx, axisV + vShift + dv * sy);
			if (sx !== 1 || sy !== 1) cx.scale(sx, sy);
			cx.fillStyle = pt.fill ?? (pt.ink ? STICKER_INK : STICKER_WHITE);
			cx.fill(path);
			cx.restore();
		}

		cx.restore();
	};

	const draw = (cx: CanvasRenderingContext2D, box: { width: number; height: number }) => {
		void frame();
		const model = compiledVolume(props.character);
		const isStill = still();
		const pop = isStill ? 1 : S.popScale;
		const breath = isStill ? 0 : Math.sin(S.time * 1.6);
		const lift = breath * 1.1 + (1 - pop) * 4.5;
		const sx = pop * (1 + breath * 0.008);
		const sy = pop * (1 - breath * 0.01);
		const minDim = Math.min(box.width, box.height);
		const isTiny = minDim <= 48;

		const v = viewBasis(S.yaw, S.pitch);
		const stack = activeStack(v);
		const slices = stack === "z" ? model.zSlices : model.xSlices;
		const kept = keptMask(model, stack, minDim);

		const cr = Math.cos(S.roll);
		const sr = Math.sin(S.roll);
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

		// 1. 柔和多层悬浮投影（随呼吸轻盈缩放）
		const shRx = model.shadowRx * (1 - breath * 0.03) * (0.86 + 0.14 * pop);
		const shRy = 5.4 - breath * 0.35;
		const shCy = Math.min(97, model.baseY + 4.2);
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

		// 2. 收集可见切片并按真实 3D 相机深度从远到近排序
		const [px, py] = model.pivot;
		let count = 0;
		for (let i = 0; i < slices.length && count < MAX_DRAWN; i++) {
			if (!kept[i]) continue;
			const s = slices[i]!;
			if (!sliceVisibleShaded(v, s)) continue;
			const depth =
				stack === "z"
					? facingOf(v, [s.pcx - px, s.pcy - py, s.at])
					: facingOf(v, [s.at - px, s.pcy - py, 0]);
			DRAW_IDX[count] = i;
			DRAW_DEPTH[count] = depth + s.partIdx * 1e-4;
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

		// 3. 按深度绘制每个多色切片（四段棚拍方向渐变，无洋葱圈色带）
		const useFwd = stack === "z" ? v.cY >= 0 : v.sY < 0;
		for (let k = 0; k < count; k++) {
			const s = slices[DRAW_IDX[k]!]!;
			const proj =
				stack === "z"
					? planeMatrix(v, s.at, model.pivot)
					: sidePlaneMatrix(v, s.at, model.pivot);
			const m = mul(root, proj);

			cx.save();
			cx.transform(m[0], m[1], m[2], m[3], m[4], m[5]);
			if (isTiny) {
				cx.fillStyle = s.flatColor;
			} else {
				const st = useFwd ? s.stopsFwd : s.stopsRev;
				const g = cx.createLinearGradient(s.gx0, s.gy0, s.gx1, s.gy1);
				g.addColorStop(0, st.c0);
				g.addColorStop(0.48, st.c1);
				g.addColorStop(0.86, st.c2);
				g.addColorStop(1, st.c3);
				cx.fillStyle = g;
			}
			cx.fill(s.path, s.rule);
			cx.restore();
		}

		// 4. 宿主微细节（镜头环、舷窗、书页、丝带、屏幕、接触阴影等）+ 柔和流动高光晕
		drawPartDetails(cx, model, root, v);
		if (!isTiny) {
			drawSpecularBloom(cx, model, root, v);
		}

		// 5. 原版卡通贴纸表情（投影到宿主真实 3D 表面切平面）
		const blinkP = S.blinkAt >= 0 ? (S.time - S.blinkAt) / 0.2 : 1;
		const swapT = clamp((S.time * 1000 - S.swapStart) / SWAP_MS, 0, 1);
		const stickers = swapT < 0.34 ? S.stickerFrom : S.stickerTo;
		drawStickerOnSurface(cx, model, root, v, stickers, swapT, blinkP);

		cx.restore();
	};

	return (
		<View style={{ width: size, height: size }} {...panHandlers}>
			<Canvas style={{ width: size, height: size }} draw={draw} />
		</View>
	);
}
