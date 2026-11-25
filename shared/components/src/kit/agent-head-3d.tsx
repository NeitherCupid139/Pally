// AgentHead3D — 2D `AgentFace` 空白脸的 3D 复刻：头、贴图表情与可选人物造型（`character`）。
//
// 头部：参数化「麻薯脸」曲面（超椭球软化 + 下脸颊鼓起 + 下巴压扁），比例与 2D 肖像一致
// （略高于宽）。皮肤不再逐面着色：每帧只把低分辨率顶点投影一遍，按角度分桶取外轮廓，
// 用二次曲线连成光滑剪影，再用一次径向渐变填充——没有面片棱角、没有色阶断层，
// 每帧只 1 次 fill。不画腮红、不画高光。
//
// 表情：`agent-face-stickers` 的平面贴图（白眼白 + 黑瞳孔 + 眉 / 嘴）。贴图多边形逐点按
// 「弧长」包裹到头部曲面再投影，转头时随曲率自然透视；静止部件的包裹结果按部件缓存，
// 只有瞳孔（随视线平移）与眨眼 / 切换时的压扁需要逐帧重算。
//
// 人物造型（数据见 `agent-head-characters`）：贴头的发壳、超椭球（帽子 / 发团 / 珍珠）、
// 样条管道（发束 / 布褶 / 金边）与脸上的软垫（胡子）。`soft` 超椭球（蓬松发团、珍珠等）
// 与皮肤一样走「剪影 + 径向渐变」；其余部件按哑光搪胶色阶合批填充。网格分辨率整体
// 乘 `DETAIL`，小尺寸（< `LOD_SIZE`）再降一档。绘制顺序：发壳内壁 → 头后部件（远到近）→
// 头 → 贴图表情 → 胡子 → 发壳外壁 → 头前部件（远到近）。
//
// 动效（`animated`，默认开；reduceMotion 下自动静止）：呼吸浮动、自主环视、自然眨眼、
// 切换贴图时的轻微点头；`interactive` 时可拖动旋转，松手弹回。物理每帧积分，重绘限制在
// `FRAME_MS`（约 30 fps）。

import {
	Canvas,
	PanResponder,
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
	type BicorneSpec,
	type BlobSpec,
	type Vec3 as SpecVec3,
	type CharacterSpec,
	type PatchSpec,
	type ShellSpec,
	type TubeSpec,
} from "./agent-head-characters";

const LOGICAL = 256;
/** 头部半径（逻辑像素）。 */
const HEAD_R = 80;
/** 带人物造型时的头部半径。 */
const DRESSED_HEAD_R = 72;
const CAM = 4.2;

/** 贴纸 UV 半径 1 对应的曲面弧长（头部半径为 1）。 */
const STICKER_SCALE = 0.74;
/** 贴纸圆心所在纬度（略低于球心：眼睛在中线上方、嘴在下方）。 */
const STICKER_LAT = 0.14;
/** 贴纸切换（闭眼 → 睁眼）总时长。 */
const SWAP_MS = 260;
const STICKER_WHITE = "#fffdf8";
const STICKER_INK = "#221a16";

/**
 * 视线：黑眼珠领先于头部转向（眼睛先到、头后到），归一化到 -1..1 后乘
 * `STICKER_GAZE_RANGE`。`GAZE_LEAD` 是「目标 − 当前姿态」的权重（领先量），
 * `GAZE_HOLD` 是「当前姿态 − 基准」的权重（转到一侧后仍保持朝那边看），
 * `GAZE_SPAN` 是把弧度换算成满幅的分母。眼球弹簧比头部硬得多，视线跳得快、稳得快。
 */
const GAZE_LEAD = 1.1;
const GAZE_HOLD = 0.55;
const GAZE_SPAN: readonly [number, number] = [0.32, 0.22];
const GAZE_K = 260;
const GAZE_C = 30;

/** 基准姿态：略向左望、轻微顺时针歪头，与 2D 头像（LOOK_YAW / -6° roll）一致。 */
const BASE_YAW = -0.22;
const BASE_PITCH = -0.03;
const BASE_ROLL = 0.1;

/** 头部宽 / 高比例：2D 肖像里的脸略高于宽。 */
const HEAD_W = 0.93;
const HEAD_H = 1.08;

/** 头部剪影采样网格（只取顶点，不再逐面着色）。 */
const NLAT = 22;
const NLON = 32;
/** 剪影角度分桶数（= 轮廓控制点数）。 */
const BINS = 36;
/** 四边形向中心外扩比例，盖住相邻面之间的抗锯齿细缝。 */
const QUAD_GROW = 1.08;

/** 网格分辨率整体系数（相对造型数据里写的分辨率）。 */
const DETAIL = 0.85;
/** 小于这个尺寸（逻辑 px）再降一档细节。 */
const LOD_SIZE = 120;
const LOD_SMALL = 0.58;
/** 动画重绘间隔（ms）：物理仍逐帧积分，画面约 24 fps（兼顾顺滑与低功耗）。 */
const FRAME_MS = 1000 / 24;

/** 全局共享 rAF 调度器：多个 3D 头像共用同一条动画帧回调，避免同时挂多条 rAF。 */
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

/** 皮肤径向渐变：受光中心 → 边缘（哑光、低对比，无高光）。 */
const SKIN_STOPS: readonly (readonly [number, string])[] = [
	[0, "#ffe6b6"],
	[0.42, "#fddaa2"],
	[0.78, "#f6c891"],
	[1, "#eab27f"],
];

const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
const easeOut = (t: number) => 1 - Math.pow(1 - t, 3);
const spow = (v: number, p: number) => (v < 0 ? -Math.pow(-v, p) : Math.pow(v, p));
/** 分辨率乘细节系数后取整（不低于 `min`）。 */
const res = (n: number, lod: number, min = 3) => Math.max(min, Math.round(n * lod));

// ---------------------------------------------------------------------------
// 头部曲面（模型空间：x 向右、y 向下、z 朝镜头）
// ---------------------------------------------------------------------------

type Vec3 = [number, number, number];

/** 经纬 → 头部曲面点。`lift` > 1 时沿径向略微抬起（贴眼睛用）。 */
function headPoint(lon: number, lat: number, lift = 1): Vec3 {
	const cl = Math.cos(lat);
	// 超椭球软化：比球更「软垫」。
	let x = spow(Math.sin(lon) * cl, 0.92);
	let y = spow(Math.sin(lat), 0.9);
	let z = spow(Math.cos(lon) * cl, 0.9);
	// 下脸颊最宽、额头略收。
	const cheek = Math.exp(-(((y - 0.45) / 0.4) ** 2));
	x *= 0.96 + 0.13 * cheek - 0.16 * Math.max(0, -y) ** 2;
	// 正脸微平，脸颊向前鼓；后脑稍扁。
	if (z > 0) z = z * 0.84 + 0.1 * cheek * z * (1 - x * x);
	else z *= 0.95;
	// 下巴平滑压扁（导数连续，无折痕）。
	const t = y - 0.6;
	if (t > 0) y -= (0.4 * t * t) / (t + 0.12);
	y *= HEAD_H;
	// Q 版公仔头：整体略宽。
	x *= HEAD_W;
	return [x * lift, y * lift, z * lift];
}

interface Mesh {
	/** 顶点（模型空间），按 [x,y,z] 平铺。 */
	verts: Float64Array;
	/** 每个四边形的 4 个顶点索引。 */
	quads: Uint16Array;
	/** 每个四边形所在的行 / 列（画发丝与发缝用）。 */
	rows: Uint16Array;
	cols: Uint16Array;
	/** 每个四边形的外法线与中心（模型空间），各 3 个分量平铺。 */
	normals: Float64Array;
	centers: Float64Array;
	/** 顶点法线（相邻面法线平均，模型空间），用于平滑着色。 */
	vnormals: Float64Array;
}

/** 规则网格：`rows × cols` 个四边形，顶点由 `at(row, col)` 给出（行 = 由上到下，列 = 由左到右）。 */
function buildMesh(
	rows: number,
	cols: number,
	at: (row: number, col: number) => Vec3,
	/** 给定时把法线统一翻成背离该点（闭合凸体用）。 */
	outward?: Vec3 | SpecVec3,
): Mesh {
	const stride = cols + 1;
	const verts = new Float64Array((rows + 1) * stride * 3);
	for (let i = 0; i <= rows; i++) {
		for (let j = 0; j <= cols; j++) {
			const p = at(i, j);
			const k = (i * stride + j) * 3;
			verts[k] = p[0];
			verts[k + 1] = p[1];
			verts[k + 2] = p[2];
		}
	}
	const quads: number[] = [];
	const qRows: number[] = [];
	const qCols: number[] = [];
	const normals: number[] = [];
	const centers: number[] = [];
	const v = (idx: number): Vec3 => [verts[idx * 3]!, verts[idx * 3 + 1]!, verts[idx * 3 + 2]!];
	for (let i = 0; i < rows; i++) {
		for (let j = 0; j < cols; j++) {
			const a = i * stride + j;
			const b = a + 1;
			const c = a + stride + 1;
			const d = a + stride;
			const pa = v(a);
			const pb = v(b);
			const pc = v(c);
			const pd = v(d);
			// 外法线 = (pb - pd) × (pc - pa)
			const e1: Vec3 = [pb[0] - pd[0], pb[1] - pd[1], pb[2] - pd[2]];
			const e2: Vec3 = [pc[0] - pa[0], pc[1] - pa[1], pc[2] - pa[2]];
			let nx = e1[1] * e2[2] - e1[2] * e2[1];
			let ny = e1[2] * e2[0] - e1[0] * e2[2];
			let nz = e1[0] * e2[1] - e1[1] * e2[0];
			const len = Math.hypot(nx, ny, nz);
			if (len < 1e-12) continue;
			nx /= len;
			ny /= len;
			nz /= len;
			const qx = (pa[0] + pb[0] + pc[0] + pd[0]) / 4;
			const qy = (pa[1] + pb[1] + pc[1] + pd[1]) / 4;
			const qz = (pa[2] + pb[2] + pc[2] + pd[2]) / 4;
			if (outward && nx * (qx - outward[0]) + ny * (qy - outward[1]) + nz * (qz - outward[2]) < 0) {
				nx = -nx;
				ny = -ny;
				nz = -nz;
			}
			quads.push(a, b, c, d);
			qRows.push(i);
			qCols.push(j);
			normals.push(nx, ny, nz);
			centers.push(qx, qy, qz);
		}
	}
	// 顶点法线：把每个面的法线累加到它的 4 个顶点上再归一化（Gouraud 式平滑）。
	const vnormals = new Float64Array(verts.length);
	for (let q = 0; q < quads.length / 4; q++) {
		for (let k = 0; k < 4; k++) {
			const vi = quads[q * 4 + k]! * 3;
			vnormals[vi] += normals[q * 3]!;
			vnormals[vi + 1] += normals[q * 3 + 1]!;
			vnormals[vi + 2] += normals[q * 3 + 2]!;
		}
	}
	for (let i = 0; i < vnormals.length; i += 3) {
		const l = Math.hypot(vnormals[i]!, vnormals[i + 1]!, vnormals[i + 2]!) || 1;
		vnormals[i] /= l;
		vnormals[i + 1] /= l;
		vnormals[i + 2] /= l;
	}
	return {
		verts,
		vnormals,
		quads: new Uint16Array(quads),
		rows: new Uint16Array(qRows),
		cols: new Uint16Array(qCols),
		normals: new Float64Array(normals),
		centers: new Float64Array(centers),
	};
}


/** 头部剪影采样点（模型空间，按 [x,y,z] 平铺）。 */
const HEAD_VERTS: Float64Array = (() => {
	const out = new Float64Array((NLAT + 1) * NLON * 3);
	let k = 0;
	for (let i = 0; i <= NLAT; i++) {
		const lat = -Math.PI / 2 + (Math.PI * i) / NLAT;
		for (let j = 0; j < NLON; j++) {
			const p = headPoint(-Math.PI + (2 * Math.PI * j) / NLON, lat);
			out[k++] = p[0];
			out[k++] = p[1];
			out[k++] = p[2];
		}
	}
	return out;
})();

/** 曲面 (lon, lat) 处的外法线（模型空间）。 */
function surfaceNormal(lon: number, lat: number): Vec3 {
	const p0 = headPoint(lon, lat);
	const pl = headPoint(lon + 0.01, lat);
	const pt = headPoint(lon, lat + 0.01);
	const ux = pl[0] - p0[0];
	const uy = pl[1] - p0[1];
	const uz = pl[2] - p0[2];
	const wx = pt[0] - p0[0];
	const wy = pt[1] - p0[1];
	const wz = pt[2] - p0[2];
	// 外法线 = (∂/∂lon) × (∂/∂lat)（x 右 × y 下 = z 朝镜头）
	const nx = uy * wz - uz * wy;
	const ny = uz * wx - ux * wz;
	const nz = ux * wy - uy * wx;
	const l = Math.hypot(nx, ny, nz) || 1;
	return [nx / l, ny / l, nz / l];
}

// ---------------------------------------------------------------------------
// 人物造型：发壳 / 超椭球 / 管道 / 脸部软垫 → 网格（数据见 `agent-head-characters`）
// ---------------------------------------------------------------------------

const SHELL_NU = 44;
const SHELL_NV = 16;
const BLOB_RES: readonly [number, number] = [10, 18];
/** `soft` 超椭球只用来求剪影，分辨率可以很低。 */
const SOFT_RES: readonly [number, number] = [7, 12];
const PATCH_NU = 26;
const PATCH_NV = 7;
/** 每个部件的搪胶色阶数（高色阶避免低多边形色带）。 */
const VINYL_SHADES = 36;

const smooth = (a: number, b: number, x: number) => {
	const t = clamp((x - a) / (b - a), 0, 1);
	return t * t * (3 - 2 * t);
};

/** 发壳上的点：`th` 绕头角度（0 = 正前方），`t` 0 = 头顶、1 = 发梢 / 发际线。 */
function shellPoint(h: ShellSpec, th: number, t: number): Vec3 {
	const a = Math.abs(th);
	const L = h.long;
	const latTurn = L?.latTurn ?? 0.4;
	const sTurn = Math.PI / 2 + latTurn;
	const partNotch = h.partV ? h.partV * Math.exp(-((th / 0.28) ** 2)) : 0;
	const sFront = h.front - partNotch + h.temple * smooth(0.15, 0.85, a);
	let sEnd = sFront;
	if (L) {
		const sLong = sTurn + L.drop * (1 - L.backShort * smooth(1.7, Math.PI, a));
		sEnd = sFront + smooth(L.w0, L.w1, a) * (sLong - sFront);
	}
	const s = t * sEnd;
	if (!L || s <= sTurn) {
		// 发际线处圆润收边：厚度在最后 `rim` 弧长内平滑降回贴头。
		const fall = smooth(sEnd - (h.rim ?? 0.18), sEnd + 0.02, s) * 0.92;
		const lift = 1 + h.thick * Math.sqrt(Math.max(0, 1 - fall));
		if (s <= sTurn) return headPoint(th, -Math.PI / 2 + s, lift);
	}
	const p = headPoint(th, latTurn, 1 + h.thick);
	const d = s - sTurn;
	const r = Math.hypot(p[0], p[2]) || 1;
	let f = (L?.flare ?? 0) * d * d;
	if (L?.wave) {
		const [amp, freq] = L.wave;
		f += amp * Math.sin(d * freq) * smooth(0.55, 1.05, a);
	}
	return [p[0] + (p[0] / r) * f, p[1] + d * 1.05, p[2] + (p[2] / r) * f];
}

/** 贴合发壳表面的发带网格（如蒙娜丽莎额前薄纱发带）。 */
function buildShellBand(h: ShellSpec, cols: number): Part | undefined {
	const b = h.band;
	if (!b) return undefined;
	const rows = 3;
	const mesh = buildMesh(rows, cols, (i, j) => {
		const th = -Math.PI + (2 * Math.PI * j) / cols;
		const a = Math.abs(th);
		const u = (i / rows) * 2 - 1;
		const s = b.s0 + b.sSide * smooth(0.08, 1.35, a) + u * b.halfWidth;
		const edge = Math.sqrt(Math.max(0, 1 - u * u * 0.55));
		return headPoint(th, -Math.PI / 2 + s, 1 + h.thick + b.lift * edge);
	});
	return { mesh, palette: vinylPalette(b.color) };
}

/** 头表面 (lon, lat) 处的局部坐标系：x 沿表面水平、y 沿表面向下、z 为法线。 */
function surfaceFrame(lon: number, lat: number, x: number, y: number, z: number): Vec3 {
	const cl = Math.cos(lat);
	const sl = Math.sin(lat);
	const y2 = y * cl + z * sl;
	const z2 = -y * sl + z * cl;
	return [x * Math.cos(lon) + z2 * Math.sin(lon), y2, -x * Math.sin(lon) + z2 * Math.cos(lon)];
}

function blobCenter(b: BlobSpec): Vec3 {
	if (b.at) return headPoint(b.at[0], b.at[1], b.at[2]);
	const c = b.c ?? [0, 0, 0];
	return [c[0], c[1], c[2]];
}

/** 超椭球上的点：`u` 纬度（-π/2 顶 → π/2 底），`v` 经度。 */
function blobPoint(b: BlobSpec, center: Vec3, u: number, v: number): Vec3 {
	const [e1, e2] = b.e ?? [1, 1];
	const [rx, ry, rz] = b.r;
	const cu = spow(Math.cos(u), e1);
	let x = rx * cu * spow(Math.cos(v), e2);
	let y = ry * spow(Math.sin(u), e1);
	let z = rz * cu * spow(Math.sin(v), e2);
	if (b.taper) {
		const k = 1 - b.taper * smooth(-1, 1, -y / ry);
		x *= k;
		z *= k;
	}
	if (b.bend) y -= b.bend * (x / rx) ** 2;
	if (b.droop) y += b.droop * ((x / rx) ** 2 + (z / rz) ** 2);
	if (b.tilt) {
		const c = Math.cos(b.tilt);
		const s = Math.sin(b.tilt);
		const ny = y * c - z * s;
		z = y * s + z * c;
		y = ny;
	}
	if (b.roll) {
		const c = Math.cos(b.roll);
		const s = Math.sin(b.roll);
		const nx = x * c - y * s;
		y = x * s + y * c;
		x = nx;
	}
	if (b.at) [x, y, z] = surfaceFrame(b.at[0], b.at[1], x, y, z);
	return [x + center[0], y + center[1], z + center[2]];
}

/** Catmull-Rom 样条单分量插值。 */
function catmullRom(p0: number, p1: number, p2: number, p3: number, t: number): number {
	const t2 = t * t;
	const t3 = t2 * t;
	return (
		0.5 *
		(2 * p1 +
			(-p0 + p2) * t +
			(2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
			(-p0 + 3 * p1 - 3 * p2 + p3) * t3)
	);
}

/** 预计算纯椭球在模型空间中的三个正交半轴向量（用于解析投影，免建网格、绝对光滑）。 */
function blobAxes(b: BlobSpec): [Vec3, Vec3, Vec3] {
	const [rx, ry, rz] = b.r;
	const xf = (x: number, y: number, z: number): Vec3 => {
		if (b.tilt) {
			const c = Math.cos(b.tilt);
			const s = Math.sin(b.tilt);
			const ny = y * c - z * s;
			z = y * s + z * c;
			y = ny;
		}
		if (b.roll) {
			const c = Math.cos(b.roll);
			const s = Math.sin(b.roll);
			const nx = x * c - y * s;
			y = x * s + y * c;
			x = nx;
		}
		if (b.at) return surfaceFrame(b.at[0], b.at[1], x, y, z);
		return [x, y, z];
	};
	return [xf(rx, 0, 0), xf(0, ry, 0), xf(0, 0, rz)];
}

/** 3D 样条丝带数据：只存脊线点与双截面轴向量，绘制时用二次贝塞尔直画光滑丝带（零低多边形棱角）。 */
interface RibbonData {
	/** 脊线点 [x,y,z] 平铺，长度 = n * 3。 */
	pts: Float64Array;
	/** 截面主轴 rx*B [x,y,z] 平铺，长度 = n * 3。 */
	axisB: Float64Array;
	/** 截面次轴 ry*N [x,y,z] 平铺，长度 = n * 3。 */
	axisN: Float64Array;
	/** 亮 / 本色 / 暗三色渐变。 */
	colors: readonly [string, string, string];
	/** 两端是否画圆头。 */
	cap: boolean;
}

/** 沿 3D 样条曲线采样光滑丝带（仅 segs+1 个脊线点，零网格棱面、极省性能）。 */
function buildTubeRibbon(spec: TubeSpec, lod: number): { ribbon: RibbonData; center: Vec3 } {
	const pts = spec.pts;
	const nCtrl = pts.length;
	const segs = res(spec.segs ?? 18, lod, 6);
	const cap = spec.cap !== false;

	const sampleAt = (u: number): [number, number, number, number, number] => {
		const scaled = clamp(u, 0, 1) * (nCtrl - 1);
		const idx = Math.min(nCtrl - 2, Math.floor(scaled));
		const t = scaled - idx;
		const p0 = pts[Math.max(0, idx - 1)]!;
		const p1 = pts[idx]!;
		const p2 = pts[idx + 1]!;
		const p3 = pts[Math.min(nCtrl - 1, idx + 2)]!;
		const rx = Math.max(0.004, catmullRom(p0[3], p1[3], p2[3], p3[3], t));
		const ry = Math.max(
			0.004,
			catmullRom(p0[4] ?? p0[3], p1[4] ?? p1[3], p2[4] ?? p2[3], p3[4] ?? p3[3], t),
		);
		return [
			catmullRom(p0[0], p1[0], p2[0], p3[0], t),
			catmullRom(p0[1], p1[1], p2[1], p3[1], t),
			catmullRom(p0[2], p1[2], p2[2], p3[2], t),
			rx,
			ry,
		];
	};

	const n = segs + 1;
	const samples = Array.from({ length: n }, (_, i) => sampleAt(i / segs));
	const tangents: Vec3[] = [];
	for (let i = 0; i < n; i++) {
		const a = samples[Math.max(0, i - 1)]!;
		const b = samples[Math.min(segs, i + 1)]!;
		const tx = b[0] - a[0];
		const ty = b[1] - a[1];
		const tz = b[2] - a[2];
		const tl = Math.hypot(tx, ty, tz) || 1;
		tangents.push([tx / tl, ty / tl, tz / tl]);
	}

	const outPts = new Float64Array(n * 3);
	const axisB = new Float64Array(n * 3);
	const axisN = new Float64Array(n * 3);
	const ref0 = spec.flatAxis ?? [0, 0, 1];
	let prevB: Vec3 = [1, 0, 0];
	let cx = 0;
	let cy = 0;
	let cz = 0;
	for (let i = 0; i < n; i++) {
		const s = samples[i]!;
		const T = tangents[i]!;
		let B: Vec3;
		if (i === 0) {
			const dot = Math.abs(T[0] * ref0[0] + T[1] * ref0[1] + T[2] * ref0[2]);
			const ref: Vec3 = dot > 0.92 ? [0, 1, 0] : [ref0[0], ref0[1], ref0[2]];
			const bx = T[1] * ref[2] - T[2] * ref[1];
			const by = T[2] * ref[0] - T[0] * ref[2];
			const bz = T[0] * ref[1] - T[1] * ref[0];
			const bl = Math.hypot(bx, by, bz) || 1;
			B = [bx / bl, by / bl, bz / bl];
		} else {
			const d = prevB[0] * T[0] + prevB[1] * T[1] + prevB[2] * T[2];
			const bx = prevB[0] - d * T[0];
			const by = prevB[1] - d * T[1];
			const bz = prevB[2] - d * T[2];
			const bl = Math.hypot(bx, by, bz) || 1;
			B = [bx / bl, by / bl, bz / bl];
		}
		prevB = B;
		const nx = T[1] * B[2] - T[2] * B[1];
		const ny = T[2] * B[0] - T[0] * B[2];
		const nz = T[0] * B[1] - T[1] * B[0];
		const nl = Math.hypot(nx, ny, nz) || 1;
		const N: Vec3 = [nx / nl, ny / nl, nz / nl];
		const k = i * 3;
		outPts[k] = s[0];
		outPts[k + 1] = s[1];
		outPts[k + 2] = s[2];
		axisB[k] = B[0] * s[3];
		axisB[k + 1] = B[1] * s[3];
		axisB[k + 2] = B[2] * s[3];
		axisN[k] = N[0] * s[4];
		axisN[k + 1] = N[1] * s[4];
		axisN[k + 2] = N[2] * s[4];
		cx += s[0];
		cy += s[1];
		cz += s[2];
	}
	const inv = 1 / n;
	return {
		ribbon: { pts: outPts, axisB, axisN, colors: ribbonColors(spec.color), cap },
		center: [cx * inv, cy * inv, cz * inv],
	};
}

/** 丝带渐变三色：受光侧提亮 20%，暗侧压暗至 0.68，营造圆润立体管感。 */
function ribbonColors(hex: string): readonly [string, string, string] {
	const base = hexRgb(hex);
	const f = (c: readonly number[]) => `rgb(${Math.round(c[0]!)},${Math.round(c[1]!)},${Math.round(c[2]!)})`;
	return [f(base.map((c) => c + (255 - c) * 0.2)), hex, f(base.map((c) => c * 0.68))];
}

/** 拿破仑双角帽：前后双钟形翼瓣 + 内衬帽顶 + 贯穿全上沿的立体编织金边。 */
function buildBicorneParts(spec: BicorneSpec, lod: number): LayerPart[] {
	const order = spec.order ?? 10;
	const tilt = spec.tilt ?? 0;
	const ct = Math.cos(tilt);
	const st = Math.sin(tilt);
	const applyTilt = (x: number, y: number, z: number): Vec3 => {
		const dy = y - spec.c[1];
		const dz = z - spec.c[2];
		return [x, spec.c[1] + dy * ct - dz * st, spec.c[2] + dy * st + dz * ct];
	};
	// 钟形曲线：中央圆润饱满的拱顶，向两侧平滑内凹收成尖翼
	const bell = (u: number) => {
		const c = Math.max(0, Math.cos((u * Math.PI) / 2));
		return Math.pow(c, 1.35) * (0.85 + 0.15 * Math.cos(u * Math.PI));
	};

	const makeFlap = (side: 1 | -1, peakScale: number, xShift: number): LayerPart => {
		const rows = res(12, lod, 5);
		const cols = res(40, lod, 14);
		const mesh = buildMesh(
			rows,
			cols,
			(i, j) => {
				const v = i / rows;
				const u = -1 + (2 * j) / cols;
				const b = bell(u);
				const x = spec.c[0] + xShift * b + u * spec.halfW;
				const yTop = spec.c[1] - spec.peakH * peakScale * b + spec.tipDrop * u * u;
				const yBot = spec.c[1] + spec.tipDrop * u * u - 0.16 * (1 - u * u) + 0.08;
				const y = yTop + (yBot - yTop) * v;
				const arch = Math.pow(Math.max(0, 1 - u * u), 0.65);
				const zProfile = (0.32 + 0.68 * Math.sin(v * Math.PI * 0.58)) * arch;
				const z = spec.c[2] + side * spec.depth * zProfile;
				return applyTilt(x, y, z);
			},
			applyTilt(spec.c[0], spec.c[1] - 0.15, spec.c[2] - side * 0.25),
		);
		return {
			mesh,
			palette: vinylPalette(spec.color),
			center: applyTilt(spec.c[0], spec.c[1] - 0.4, spec.c[2] + side * spec.depth * 0.5),
			layer: "wrap",
			order: side > 0 ? order + 1 : order,
			doubleSided: true,
		};
	};

	const makeTrim = (side: 1 | -1, peakScale: number, xShift: number, radius: number, color: string): LayerPart => {
		const n = 16;
		const pts: [number, number, number, number, number][] = [];
		for (let k = 0; k <= n; k++) {
			const u = -1 + (2 * k) / n;
			const b = bell(u);
			const x = spec.c[0] + xShift * b + u * spec.halfW;
			const y = spec.c[1] - spec.peakH * peakScale * b + spec.tipDrop * u * u;
			const arch = Math.pow(Math.max(0, 1 - u * u), 0.65);
			const z = spec.c[2] + side * spec.depth * 0.32 * arch;
			const p = applyTilt(x, y, z);
			const r = radius * (0.72 + 0.28 * b);
			pts.push([p[0], p[1], p[2], r, r]);
		}
		const built = buildTubeRibbon({ color, pts, segs: 28, cap: true }, lod);
		return {
			ribbon: built.ribbon,
			palette: vinylPalette(color),
			center: built.center,
			layer: "wrap",
			order: side > 0 ? order + 3 : order + 2,
		};
	};

	const crownCenter = applyTilt(spec.c[0], spec.c[1] - 0.2, spec.c[2]);
	const crownSpec: BlobSpec = {
		color: spec.color,
		c: crownCenter,
		r: [1.08, 0.88, 0.86],
		e: [0.85, 1],
		half: true,
		tilt,
	};
	const crownRows = res(10, lod, 4);
	const crownCols = res(28, lod, 12);
	const crown: LayerPart = {
		mesh: buildMesh(
			crownRows,
			crownCols,
			(i, j) =>
				blobPoint(
					crownSpec,
					crownCenter,
					-Math.PI / 2 + ((Math.PI / 2) * i) / crownRows,
					-Math.PI + (2 * Math.PI * j) / crownCols,
				),
			crownCenter,
		),
		palette: vinylPalette(spec.color),
		center: crownCenter,
		layer: "wrap",
		order: order - 1,
		doubleSided: true,
	};

	return [
		crown,
		makeFlap(-1, 1.03, 0.14),
		makeFlap(1, 1.0, 0),
		makeTrim(-1, 1.03, 0.14, 0.052, "#c29228"),
		makeTrim(1, 1.0, 0, 0.068, spec.trimColor),
	];
}

/** 脸上软垫的点：`n` 经度归一化 -1..1，`t` 0 = 上沿、1 = 下沿；中间鼓、四边贴回脸面。 */
function patchPoint(pt: PatchSpec, n: number, t: number): Vec3 {
	let top = pt.top[0] + pt.top[1] * n * n;
	let bottom = pt.bottom[0] + pt.bottom[1] * n * n;
	if (pt.centerDip) top += pt.centerDip * Math.exp(-((n / 0.22) ** 2));
	const edgeFade = Math.sqrt(Math.max(0, 1 - n * n));
	if (pt.topScallop) {
		const [amp, freq] = pt.topScallop;
		top += amp * Math.sin(n * Math.PI * freq) * edgeFade;
	}
	if (pt.bottomScallop) {
		const [amp, freq] = pt.bottomScallop;
		bottom += amp * Math.cos(n * Math.PI * freq) * edgeFade;
	}
	const bump = (4 * t * (1 - t)) ** 0.45 * Math.sqrt(Math.max(0, 1 - Math.abs(n) ** 6));
	return headPoint(pt.lon * n, top + (bottom - top) * t, 1.01 + pt.thick * bump);
}

/** 哑光搪胶色阶：暗部 = 本色 × 0.58，0.6 处为本色，亮部提白 30%（索引 0 = 最暗）。 */
function vinylPalette(hex: string): string[] {
	const base = hexRgb(hex);
	const dark = base.map((c) => c * 0.58);
	const hi = base.map((c) => c + (255 - c) * 0.3);
	return Array.from({ length: VINYL_SHADES }, (_, i) => {
		const t = i / (VINYL_SHADES - 1);
		const mix = (m: 0 | 1 | 2) =>
			Math.round(
				t < 0.6 ? dark[m]! + (base[m]! - dark[m]!) * (t / 0.6) : base[m]! + (hi[m]! - base[m]!) * ((t - 0.6) / 0.4),
			);
		return `rgb(${mix(0)},${mix(1)},${mix(2)})`;
	});
}

/** 漫反射 + 朝向 → 搪胶色阶索引（与皮肤同一套包裹光照与轮廓压暗）。 */
const vinylShade = (diffuse: number, facing: number) => {
	let lit = clamp((diffuse + 0.35) / 1.35, 0, 1);
	lit -= 0.3 * lit * (1 - facing) ** 3;
	return Math.round(clamp(lit, 0, 1) * (VINYL_SHADES - 1));
};
/** 内壁 / 帽子内侧固定用的暗色阶。 */
const VINYL_INNER = Math.round(0.05 * (VINYL_SHADES - 1));
const VINYL_UNDERSIDE = Math.round(0.15 * (VINYL_SHADES - 1));


interface Part {
	mesh: Mesh;
	palette: string[];
}
interface LayerPart {
	mesh?: Mesh;
	palette: string[];
	center: Vec3;
	layer: "auto" | "front" | "back" | "wrap";
	order: number;
	doubleSided?: boolean;
	rim?: string;
	rimPts?: Float64Array;
	pattern?: "straw";
	patternHalf?: boolean;
	glossy?: number;
	/** 光滑软体（解析椭圆投影，零网格）：[亮, 本色, 暗]。 */
	soft?: readonly [string, string, string];
	/** 纯椭球三个正交半轴向量（模型空间），供解析椭圆投影用。 */
	softAxes?: [Vec3, Vec3, Vec3];
	/** 剪影近似半径（头部半径为 1），用于渐变尺寸。 */
	softR?: number;
	/** 光滑 3D 样条丝带（替代低多边形管网格）。 */
	ribbon?: RibbonData;
}
interface CharacterModel {
	spec: CharacterSpec;
	shell?: Part & { part?: string; partRows: number; cols: number; band?: Part };
	parts: LayerPart[];
	patches: Part[];
}

/**
 * 软体渐变三色：亮部提白 16%，暗部 = 本色 × 0.8。对比刻意压低：相邻软团同色重叠时
 * 融成一整团蓬松的发 / 胡子，而不是一颗颗分开的珠子。
 */
function softColors(hex: string): readonly [string, string, string] {
	const base = hexRgb(hex);
	const f = (c: readonly number[]) => `rgb(${Math.round(c[0]!)},${Math.round(c[1]!)},${Math.round(c[2]!)})`;
	return [f(base.map((c) => c + (255 - c) * 0.16)), hex, f(base.map((c) => c * 0.8))];
}

const characterCache = new Map<string, CharacterModel>();
function characterModel(id: AgentCharacterId, lodIn: number): CharacterModel {
	const key = `${id}:${lodIn}`;
	const hit = characterCache.get(key);
	if (hit) return hit;
	const lod = DETAIL * lodIn;
	const spec = characterSpec(id);
	const sh = spec.shell;
	const parts: LayerPart[] = [];
	for (const b of spec.blobs ?? []) {
		const center = blobCenter(b);
		const analyticSoft =
			!!b.soft && !b.half && !b.taper && !b.bend && !b.droop && (!b.e || (b.e[0] === 1 && b.e[1] === 1));
		if (analyticSoft) {
			parts.push({
				center,
				layer: b.layer ?? "auto",
				order: b.order ?? 0,
				glossy: b.glossy ? b.r[0] : undefined,
				soft: softColors(b.color),
				softAxes: blobAxes(b),
				softR: Math.max(b.r[0], b.r[1], b.r[2]),
				palette: vinylPalette(b.color),
			});
			continue;
		}
		const u0 = -Math.PI / 2;
		const u1 = b.half ? 0 : Math.PI / 2;
		const [r0, c0] = b.soft ? SOFT_RES : (b.res ?? BLOB_RES);
		const rows = b.soft ? r0 : res(r0, lod, 4);
		const cols = b.soft ? c0 : res(c0, lod, 8);
		let rimPts: Float64Array | undefined;
		if (b.rim) {
			const n = 32;
			rimPts = new Float64Array((n + 1) * 3);
			for (let j = 0; j <= n; j++) {
				const p = blobPoint(b, center, 0, -Math.PI + (2 * Math.PI * j) / n);
				rimPts[j * 3] = p[0];
				rimPts[j * 3 + 1] = p[1];
				rimPts[j * 3 + 2] = p[2];
			}
		}
		parts.push({
			center,
			layer: b.layer ?? "auto",
			order: b.order ?? 0,
			doubleSided: b.half,
			rim: b.rim,
			rimPts,
			pattern: b.pattern,
			patternHalf: b.half,
			glossy: b.glossy ? b.r[0] : undefined,
			soft: b.soft ? softColors(b.color) : undefined,
			softR: Math.max(b.r[0], b.r[1], b.r[2]),
			palette: vinylPalette(b.color),
			mesh: buildMesh(
				rows,
				cols,
				(i, j) => blobPoint(b, center, u0 + ((u1 - u0) * i) / rows, -Math.PI + (2 * Math.PI * j) / cols),
				center,
			),
		});
	}
	for (const tb of spec.tubes ?? []) {
		const built = buildTubeRibbon(tb, lod);
		parts.push({
			ribbon: built.ribbon,
			palette: vinylPalette(tb.color),
			center: built.center,
			layer: tb.layer ?? "auto",
			order: tb.order ?? 0,
		});
	}
	if (spec.bicorne) {
		parts.push(...buildBicorneParts(spec.bicorne, lod));
	}
	const shellRows = res(SHELL_NV, lod / DETAIL, 6);
	// 列数取偶数：正中一列画中分发缝。
	const shellCols = 2 * res(SHELL_NU / 2, lod / DETAIL, 8);
	const model: CharacterModel = {
		spec,
		shell: sh
			? {
					mesh: buildMesh(shellRows, shellCols, (i, j) =>
						shellPoint(sh, -Math.PI + (2 * Math.PI * j) / shellCols, i / shellRows),
					),
					palette: vinylPalette(sh.color),
					part: sh.part,
					partRows: Math.round((sh.partEnd ?? 0.45) * shellRows),
					cols: shellCols,
					band: buildShellBand(sh, shellCols),
				}
			: undefined,
		parts,
		patches: (spec.patches ?? []).map((pt) => {
			const [rows, cols] = pt.res ?? [PATCH_NV / DETAIL, PATCH_NU / DETAIL];
			const r = res(rows, lod, 4);
			const c = res(cols, lod, 10);
			return {
				palette: vinylPalette(pt.color),
				mesh: buildMesh(r, c, (i, j) => patchPoint(pt, -1 + (2 * j) / c, i / r)),
			};
		}),
	};
	characterCache.set(key, model);
	return model;
}

// ---------------------------------------------------------------------------
// 打光：视空间固定主光（左上前），包裹漫反射 + 边缘压暗
// ---------------------------------------------------------------------------

const LIGHT: Vec3 = (() => {
	const l: Vec3 = [-0.42, -0.55, 0.72];
	const n = Math.hypot(l[0], l[1], l[2]);
	return [l[0] / n, l[1] / n, l[2] / n];
})();

function hexRgb(hex: string): [number, number, number] {
	const n = parseInt(hex.slice(1), 16);
	return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}


// ---------------------------------------------------------------------------
// 姿态与投影
// ---------------------------------------------------------------------------

interface Pose {
	yaw: number;
	pitch: number;
	roll: number;
}

/** 把姿态（yaw → pitch → roll）写成 3×3 旋转矩阵（行优先）。 */
function setRotation(pose: Pose, m: Float64Array) {
	const cy = Math.cos(pose.yaw);
	const sy = Math.sin(pose.yaw);
	const cp = Math.cos(pose.pitch);
	const sp = Math.sin(pose.pitch);
	const cr = Math.cos(pose.roll);
	const sr = Math.sin(pose.roll);
	// 依次作用到三个基向量上得到矩阵的三列。
	for (let c = 0; c < 3; c++) {
		const x0 = c === 0 ? 1 : 0;
		const y0 = c === 1 ? 1 : 0;
		const z0 = c === 2 ? 1 : 0;
		const x = x0 * cy + z0 * sy;
		let z = -x0 * sy + z0 * cy;
		const y = y0 * cp - z * sp;
		z = y0 * sp + z * cp;
		m[c] = x * cr - y * sr;
		m[3 + c] = x * sr + y * cr;
		m[6 + c] = z;
	}
}

/** 贴纸部件包裹到曲面后的模型空间点（未压扁、无视线偏移时可复用）。 */
const stickerRest = new WeakMap<StickerPart, Float64Array>();
/** 贴纸部件中心处的曲面外法线（模型空间）。 */
const stickerNormal = new WeakMap<StickerPart, Vec3>();

function stickerPoint(u: number, v: number): Vec3 {
	return headPoint(u * STICKER_SCALE, STICKER_LAT + v * STICKER_SCALE, 1.006);
}
function restPoints(pt: StickerPart): Float64Array {
	let out = stickerRest.get(pt);
	if (out) return out;
	out = new Float64Array(pt.pts.length * 3);
	pt.pts.forEach(([u, v], i) => {
		const h = stickerPoint(u, v);
		out![i * 3] = h[0];
		out![i * 3 + 1] = h[1];
		out![i * 3 + 2] = h[2];
	});
	stickerRest.set(pt, out);
	return out;
}
function partNormal(pt: StickerPart): Vec3 {
	let n = stickerNormal.get(pt);
	if (!n) {
		n = surfaceNormal(pt.center[0] * STICKER_SCALE, STICKER_LAT + pt.center[1] * STICKER_SCALE);
		stickerNormal.set(pt, n);
	}
	return n;
}

export function AgentHead3D(props: {
	size?: number;
	/** 贴图表情（默认 `"neutral"`）。 */
	sticker?: AgentStickerId;
	/** 人物造型（默认 `"monalisa"`；`"none"` 只画头与脸）。 */
	character?: AgentCharacterId;
	/** 呼吸 / 环视 / 眨眼动效（默认开；reduceMotion 下强制静止）。 */
	animated?: boolean;
	/** 拖动旋转视角（默认开）。 */
	interactive?: boolean;
	/** 计数变化即眨眼一次（外部手动触发）。 */
	blinkTrigger?: () => number;
}) {
	const size = props.size ?? 220;
	const lodLevel = size < LOD_SIZE ? LOD_SMALL : 1;

	const frame = signal(0);
	// 用独立计数递增写 signal，绝不在 bump() 里读 frame()：
	// 否则在 effect() 内调用 bump() 会把该 effect 订阅到 frame 自身，切表情或静止态下直接触发同步死循环卡死。
	let frameSeq = 0;
	const bump = () => frame.set(++frameSeq);

	// 可变动画状态（非响应式，rAF 与 draw 共读）。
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
		stickerFrom: stickerParts(props.sticker),
		stickerTo: stickerParts(props.sticker),
		swapStart: -1e9,
		/** 视线（-1..1，x 右 / y 下）与速度；sac* 为待机时的小幅扫视。 */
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
		// 过渡途中再切：从当前显示的那一套继续收拢。
		const swapT = (S.time * 1000 - S.swapStart) / SWAP_MS;
		S.stickerFrom = swapT < 0.5 ? S.stickerFrom : S.stickerTo;
		S.stickerTo = next;
		S.swapStart = still() ? -1e9 : S.time * 1000;
		if (!still()) S.nodKick = 0.6;
		bump();
	});

	// 切换人物造型时（含静态模式下）主动触发重绘。
	let lastChar = props.character;
	effect(() => {
		const next = props.character;
		if (next === lastChar) return;
		lastChar = next;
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

	// rAF 主循环：弹簧姿态 + 呼吸 + 环视 + 眨眼；物理逐帧积分，重绘按 FRAME_MS 节流。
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
					// 换看的方向时扫视归零，由「领先量」带着眼睛先看过去。
					S.sacX = 0;
					S.sacY = 0;
					S.tyaw = BASE_YAW + (Math.random() - 0.5) * 0.5;
					S.tpitch = BASE_PITCH + (Math.random() - 0.5) * 0.2;
					S.troll = BASE_ROLL + (Math.random() - 0.5) * 0.12;
				}
				if (S.nodKick > 0) {
					S.vpitch += S.nodKick * 1.6;
					S.nodKick = 0;
				}
			}
			if (S.time > S.nextBlink) {
				S.nextBlink = S.time + 3.2 + Math.random() * 2.3;
				S.blinkAt = S.time;
			}
			const k = 70;
			const c = 12;
			const ty = S.dragging ? S.dragYaw : S.tyaw;
			const tp = S.dragging ? S.dragPitch : S.tpitch;
			S.vyaw += (k * (ty - S.yaw) - c * S.vyaw) * dt;
			S.vpitch += (k * (tp - S.pitch) - c * S.vpitch) * dt;
			S.vroll += (k * (S.troll - S.roll) - c * S.vroll) * dt;
			S.yaw += S.vyaw * dt;
			S.pitch += S.vpitch * dt;
			S.roll += S.vroll * dt;

			// 视线：头静下来后偶尔小幅扫视；拖动时由手指方向带着看。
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
			if (now - lastDraw >= FRAME_MS - 2) {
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

	/**
	 * 视线目标（-1..1）。yaw 为正 = 脸转向画面右侧，pitch 为正 = 抬头（画面上方），
	 * 所以 x 跟 yaw 同号、y 跟 pitch 反号；超出单位圆时按方向收回圆内。
	 */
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

	const resetPose = () => {
		S.yaw = BASE_YAW;
		S.pitch = BASE_PITCH;
		S.gx = 0;
		S.gy = 0;
		bump();
	};
	const pan = PanResponder.create({
		onStartShouldSetPanResponder: () => props.interactive !== false,
		onMoveShouldSetPanResponder: () => props.interactive !== false,
		onPanResponderGrant: () => {
			S.dragging = true;
			S.dragYaw = S.yaw;
			S.dragPitch = S.pitch;
		},
		onPanResponderMove: (_e, gs) => {
			S.dragYaw = clamp(BASE_YAW + (gs.dx / size) * 3.4, -1.1, 1.1);
			S.dragPitch = clamp(BASE_PITCH + (gs.dy / size) * 2.2, -0.5, 0.5);
			if (still()) {
				// 静止模式没有弹簧：头直接到位，眼睛按到位后的「保持量」看向那边。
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
	});

	// ---- 每帧复用的状态与缓冲区（draw 内不分配数组 / 闭包） ----
	const M = new Float64Array(9);
	let cxs = 0;
	let cys = 0;
	let headR = HEAD_R;
	let ctx!: CanvasRenderingContext2D;
	/** 最近一次 `project` 的结果。 */
	let px = 0;
	let py = 0;
	let pz = 0;
	const project = (x: number, y: number, z: number) => {
		const vx = M[0]! * x + M[1]! * y + M[2]! * z;
		const vy = M[3]! * x + M[4]! * y + M[5]! * z;
		const vz = M[6]! * x + M[7]! * y + M[8]! * z;
		const k = (CAM / (CAM - vz)) * headR;
		px = cxs + vx * k;
		py = cys + vy * k;
		pz = vz;
	};
	/** 只求视空间 z（朝镜头程度 / 深度）。 */
	const viewZ = (x: number, y: number, z: number) => M[6]! * x + M[7]! * y + M[8]! * z;

	const headSX = new Float64Array(HEAD_VERTS.length / 3);
	const headSY = new Float64Array(HEAD_VERTS.length / 3);
	let drawTick = 0;
	const screenBufs = new Map<
		Float64Array,
		{ sx: Float64Array; sy: Float64Array; lit: Float64Array; projTick: number; litTick: number }
	>();
	const bufsOf = (verts: Float64Array) => {
		let b = screenBufs.get(verts);
		if (!b) {
			const n = verts.length / 3;
			b = { sx: new Float64Array(n), sy: new Float64Array(n), lit: new Float64Array(n), projTick: -1, litTick: -1 };
			screenBufs.set(verts, b);
		}
		return b;
	};
	const projectVerts = (V: Float64Array, sx: Float64Array, sy: Float64Array) => {
		const n = V.length / 3;
		for (let i = 0; i < n; i++) {
			project(V[i * 3]!, V[i * 3 + 1]!, V[i * 3 + 2]!);
			sx[i] = px;
			sy[i] = py;
		}
	};

	// 丝带每帧复用的投影缓冲（零 GC）。
	let ribCap = 48;
	let ribSX = new Float64Array(ribCap);
	let ribSY = new Float64Array(ribCap);
	let ribSZ = new Float64Array(ribCap);
	let ribHW = new Float64Array(ribCap);
	let ribLX = new Float64Array(ribCap);
	let ribLY = new Float64Array(ribCap);
	let ribRX = new Float64Array(ribCap);
	let ribRY = new Float64Array(ribCap);
	const ensureRibCap = (n: number) => {
		if (n <= ribCap) return;
		ribCap = n + 16;
		ribSX = new Float64Array(ribCap);
		ribSY = new Float64Array(ribCap);
		ribSZ = new Float64Array(ribCap);
		ribHW = new Float64Array(ribCap);
		ribLX = new Float64Array(ribCap);
		ribLY = new Float64Array(ribCap);
		ribRX = new Float64Array(ribCap);
		ribRY = new Float64Array(ribCap);
	};

	/** 光滑 3D 样条丝带绘制：只投影脊线点，按 zPass 拆分头后/头前段，二次贝塞尔描出零棱角轮廓 + 方向渐变。 */
	const drawRibbon = (rib: RibbonData, zPass: "all" | "back" | "front") => {
		const P = rib.pts;
		const AB = rib.axisB;
		const AN = rib.axisN;
		const n = P.length / 3;
		if (n < 2) return;
		ensureRibCap(n);
		for (let i = 0; i < n; i++) {
			const k = i * 3;
			const x = P[k]!;
			const y = P[k + 1]!;
			const z = P[k + 2]!;
			const vx = M[0]! * x + M[1]! * y + M[2]! * z;
			const vy = M[3]! * x + M[4]! * y + M[5]! * z;
			const vz = M[6]! * x + M[7]! * y + M[8]! * z;
			const s = (CAM / (CAM - vz)) * headR;
			ribSX[i] = cxs + vx * s;
			ribSY[i] = cys + vy * s;
			ribSZ[i] = vz;
			// 截面两个正交半轴投影到屏幕平面，取包络半宽（保留扁带转头时的透视宽窄变化）。
			const bx = (M[0]! * AB[k]! + M[1]! * AB[k + 1]! + M[2]! * AB[k + 2]!) * s;
			const by = (M[3]! * AB[k]! + M[4]! * AB[k + 1]! + M[5]! * AB[k + 2]!) * s;
			const nx = (M[0]! * AN[k]! + M[1]! * AN[k + 1]! + M[2]! * AN[k + 2]!) * s;
			const ny = (M[3]! * AN[k]! + M[4]! * AN[k + 1]! + M[5]! * AN[k + 2]!) * s;
			ribHW[i] = Math.max(0.8, Math.hypot(bx, by, nx, ny) * 0.78);
		}

		const inPass = (i: number) =>
			zPass === "all" ? true : zPass === "back" ? ribSZ[i]! < 0.06 : ribSZ[i]! >= -0.04;

		let segStart = 0;
		while (segStart < n) {
			while (segStart < n && !inPass(segStart)) segStart++;
			if (segStart >= n) break;
			let segEnd = segStart;
			while (segEnd + 1 < n && inPass(segEnd + 1)) segEnd++;
			// 至少需要 2 个点才能成段；单点时向邻点借 1 格防接缝。
			const i0 = segStart === segEnd && segStart > 0 ? segStart - 1 : segStart;
			const i1 = segStart === segEnd && segEnd + 1 < n ? segEnd + 1 : segEnd;
			segStart = segEnd + 1;
			if (i1 <= i0) continue;

			let minX = 1e9;
			let minY = 1e9;
			let maxX = -1e9;
			let maxY = -1e9;
			for (let i = i0; i <= i1; i++) {
				const prev = Math.max(i0, i - 1);
				const next = Math.min(i1, i + 1);
				const tx = ribSX[next]! - ribSX[prev]!;
				const ty = ribSY[next]! - ribSY[prev]!;
				const tl = Math.hypot(tx, ty) || 1;
				const pxn = -ty / tl;
				const pyn = tx / tl;
				const hw = ribHW[i]!;
				const lx = ribSX[i]! + pxn * hw;
				const ly = ribSY[i]! + pyn * hw;
				const rx = ribSX[i]! - pxn * hw;
				const ry = ribSY[i]! - pyn * hw;
				ribLX[i] = lx;
				ribLY[i] = ly;
				ribRX[i] = rx;
				ribRY[i] = ry;
				if (lx < minX) minX = lx;
				if (rx < minX) minX = rx;
				if (lx > maxX) maxX = lx;
				if (rx > maxX) maxX = rx;
				if (ly < minY) minY = ly;
				if (ry < minY) minY = ry;
				if (ly > maxY) maxY = ly;
				if (ry > maxY) maxY = ry;
			}

			ctx.beginPath();
			ctx.moveTo(ribLX[i0]!, ribLY[i0]!);
			for (let i = i0 + 1; i < i1; i++) {
				ctx.quadraticCurveTo(
					ribLX[i]!,
					ribLY[i]!,
					(ribLX[i]! + ribLX[i + 1]!) * 0.5,
					(ribLY[i]! + ribLY[i + 1]!) * 0.5,
				);
			}
			ctx.lineTo(ribLX[i1]!, ribLY[i1]!);
			// 末端圆帽
			if (rib.cap) {
				const tx = ribSX[i1]! - ribSX[i1 - 1]!;
				const ty = ribSY[i1]! - ribSY[i1 - 1]!;
				const tl = Math.hypot(tx, ty) || 1;
				const ext = ribHW[i1]! * 0.85;
				ctx.quadraticCurveTo(ribSX[i1]! + (tx / tl) * ext, ribSY[i1]! + (ty / tl) * ext, ribRX[i1]!, ribRY[i1]!);
			} else {
				ctx.lineTo(ribRX[i1]!, ribRY[i1]!);
			}
			for (let i = i1 - 1; i > i0; i--) {
				ctx.quadraticCurveTo(
					ribRX[i]!,
					ribRY[i]!,
					(ribRX[i]! + ribRX[i - 1]!) * 0.5,
					(ribRY[i]! + ribRY[i - 1]!) * 0.5,
				);
			}
			ctx.lineTo(ribRX[i0]!, ribRY[i0]!);
			// 起点圆帽
			if (rib.cap) {
				const tx = ribSX[i0]! - ribSX[i0 + 1]!;
				const ty = ribSY[i0]! - ribSY[i0 + 1]!;
				const tl = Math.hypot(tx, ty) || 1;
				const ext = ribHW[i0]! * 0.85;
				ctx.quadraticCurveTo(ribSX[i0]! + (tx / tl) * ext, ribSY[i0]! + (ty / tl) * ext, ribLX[i0]!, ribLY[i0]!);
			}
			ctx.closePath();

			const cxm = (minX + maxX) * 0.5;
			const cym = (minY + maxY) * 0.5;
			const span = Math.max(8, Math.hypot(maxX - minX, maxY - minY) * 0.55);
			const g = ctx.createLinearGradient(
				cxm + LIGHT[0] * span,
				cym + LIGHT[1] * span,
				cxm - LIGHT[0] * span,
				cym - LIGHT[1] * span,
			);
			g.addColorStop(0, rib.colors[0]);
			g.addColorStop(0.52, rib.colors[1]);
			g.addColorStop(1, rib.colors[2]);
			ctx.fillStyle = g;
			ctx.fill();
		}
	};

	/** 解析椭球投影：3 次矩阵乘算出精确 2D 椭圆（比 84 顶点剪影快 ~25x，且 100% 光滑）。 */
	const drawSoftEllipsoid = (
		center: Vec3,
		axes: [Vec3, Vec3, Vec3],
		colors: readonly [string, string, string],
	) => {
		const vcx = M[0]! * center[0] + M[1]! * center[1] + M[2]! * center[2];
		const vcy = M[3]! * center[0] + M[4]! * center[1] + M[5]! * center[2];
		const vcz = M[6]! * center[0] + M[7]! * center[1] + M[8]! * center[2];
		const k = (CAM / (CAM - vcz)) * headR;
		const ox = cxs + vcx * k;
		const oy = cys + vcy * k;
		const a0 = axes[0];
		const a1 = axes[1];
		const a2 = axes[2];
		const u0x = (M[0]! * a0[0] + M[1]! * a0[1] + M[2]! * a0[2]) * k;
		const u0y = (M[3]! * a0[0] + M[4]! * a0[1] + M[5]! * a0[2]) * k;
		const u1x = (M[0]! * a1[0] + M[1]! * a1[1] + M[2]! * a1[2]) * k;
		const u1y = (M[3]! * a1[0] + M[4]! * a1[1] + M[5]! * a1[2]) * k;
		const u2x = (M[0]! * a2[0] + M[1]! * a2[1] + M[2]! * a2[2]) * k;
		const u2y = (M[3]! * a2[0] + M[4]! * a2[1] + M[5]! * a2[2]) * k;
		const A = u0x * u0x + u1x * u1x + u2x * u2x;
		const B = u0x * u0y + u1x * u1y + u2x * u2y;
		const C = u0y * u0y + u1y * u1y + u2y * u2y;
		const tr = (A + C) * 0.5;
		const disc = Math.hypot((A - C) * 0.5, B);
		const rx = Math.sqrt(Math.max(0.25, tr + disc));
		const ry = Math.sqrt(Math.max(0.25, tr - disc));
		const rot = 0.5 * Math.atan2(2 * B, A - C);
		ctx.beginPath();
		ctx.ellipse(ox, oy, rx, ry, rot, 0, Math.PI * 2);
		softStops[0]![1] = colors[0];
		softStops[1]![1] = colors[1];
		softStops[2]![1] = colors[2];
		fillSoft(ox, oy, Math.max(rx, ry), softStops);
	};

	// 剪影：按角度分桶取最远点，再用中点二次曲线连成光滑闭合轮廓。
	const binD = new Float64Array(BINS);
	const binX = new Float64Array(BINS);
	const binY = new Float64Array(BINS);
	const outX = new Float64Array(BINS);
	const outY = new Float64Array(BINS);
	/** 在 ctx 上建好剪影路径，返回轮廓平均半径（屏幕 px）。 */
	const silhouette = (sx: Float64Array, sy: Float64Array, n: number, ox: number, oy: number) => {
		binD.fill(-1);
		const scale = BINS / (2 * Math.PI);
		for (let i = 0; i < n; i++) {
			const dx = sx[i]! - ox;
			const dy = sy[i]! - oy;
			const d = dx * dx + dy * dy;
			let b = Math.floor((Math.atan2(dy, dx) + Math.PI) * scale);
			if (b >= BINS) b = 0;
			if (d > binD[b]!) {
				binD[b] = d;
				binX[b] = sx[i]!;
				binY[b] = sy[i]!;
			}
		}
		let m = 0;
		for (let b = 0; b < BINS; b++) {
			if (binD[b]! < 0) continue;
			outX[m] = binX[b]!;
			outY[m] = binY[b]!;
			m++;
		}
		// 凸化：点已按角度排好，反复去掉向内凹的点（某些桶只落到内部点时会出缺口）。
		let removed = true;
		while (removed && m > 3) {
			removed = false;
			for (let i = 0; i < m && m > 3; i++) {
				const a = i === 0 ? m - 1 : i - 1;
				const c = i + 1 === m ? 0 : i + 1;
				const cross =
					(outX[i]! - outX[a]!) * (outY[c]! - outY[i]!) - (outY[i]! - outY[a]!) * (outX[c]! - outX[i]!);
				if (cross <= 0) {
					for (let k = i; k < m - 1; k++) {
						outX[k] = outX[k + 1]!;
						outY[k] = outY[k + 1]!;
					}
					m--;
					removed = true;
				}
			}
		}
		let rSum = 0;
		for (let i = 0; i < m; i++) rSum += Math.hypot(outX[i]! - ox, outY[i]! - oy);
		ctx.beginPath();
		if (m < 3) return 0;
		ctx.moveTo((outX[m - 1]! + outX[0]!) / 2, (outY[m - 1]! + outY[0]!) / 2);
		for (let i = 0; i < m; i++) {
			const j = i + 1 === m ? 0 : i + 1;
			ctx.quadraticCurveTo(outX[i]!, outY[i]!, (outX[i]! + outX[j]!) / 2, (outY[i]! + outY[j]!) / 2);
		}
		ctx.closePath();
		return rSum / m;
	};
	/** 按固定主光填一个剪影：受光中心偏向左上，外圈压暗。 */
	const fillSoft = (ox: number, oy: number, r: number, stops: readonly (readonly [number, string])[]) => {
		const g = ctx.createRadialGradient(
			ox + LIGHT[0] * r * 0.55,
			oy + LIGHT[1] * r * 0.55,
			r * 0.05,
			ox + LIGHT[0] * r * 0.12,
			oy + LIGHT[1] * r * 0.12,
			r * 1.22,
		);
		for (const [t, c] of stops) g.addColorStop(t, c);
		ctx.fillStyle = g;
		ctx.fill();
	};

	// 搪胶部件：零 GC 色阶分桶（扁平 Int32Array 链表，彻底消除每帧上百次 new Path2D 分配）。
	const bucketHead = new Int32Array(VINYL_SHADES);
	let quadNext = new Int32Array(1024);
	const ensureQuadNext = (n: number) => {
		if (n > quadNext.length) quadNext = new Int32Array(n + 256);
	};
	/**
	 * `mode`：`outer` 只画朝向镜头的面；`inner` 只画背向镜头的内壁（固定暗色，发壳里侧）；
	 * `both` 两面都画（平底的帽子能看到内侧）。
	 * `zPass`：按面中心视空间 z 拆成头后（`back`）与头前（`front`）两遍，彻底防止帽檐/发壳穿模。
	 * `horizonTol`：外表面地平线容差（发壳顶部略放宽，抬头/微仰时绝不露头皮秃顶）。
	 */
	const drawVinyl = (
		part: Part,
		mode: "outer" | "inner" | "both" = "outer",
		zPass: "all" | "back" | "front" = "all",
		horizonTol = 0,
	) => {
		const mesh = part.mesh;
		const buf = bufsOf(mesh.verts);
		const { sx, sy, lit } = buf;
		if (buf.projTick !== drawTick) {
			projectVerts(mesh.verts, sx, sy);
			buf.projTick = drawTick;
		}
		// 逐顶点漫反射（顶点法线），同一帧复用计算结果。
		if (mode !== "inner" && buf.litTick !== drawTick) {
			const VN = mesh.vnormals;
			const L0 = LIGHT[0] * M[0]! + LIGHT[1] * M[3]! + LIGHT[2] * M[6]!;
			const L1 = LIGHT[0] * M[1]! + LIGHT[1] * M[4]! + LIGHT[2] * M[7]!;
			const L2 = LIGHT[0] * M[2]! + LIGHT[1] * M[5]! + LIGHT[2] * M[8]!;
			for (let i = 0; i < lit.length; i++) {
				lit[i] = VN[i * 3]! * L0 + VN[i * 3 + 1]! * L1 + VN[i * 3 + 2]! * L2;
			}
			buf.litTick = drawTick;
		}
		bucketHead.fill(-1);
		const N = mesh.normals;
		const C = mesh.centers;
		const Q = mesh.quads;
		const count = Q.length / 4;
		ensureQuadNext(count);
		for (let q = 0; q < count; q++) {
			const c0 = C[q * 3]!;
			const c1 = C[q * 3 + 1]!;
			const c2 = C[q * 3 + 2]!;
			const cz = M[6]! * c0 + M[7]! * c1 + M[8]! * c2;
			if (zPass === "back" && cz >= 0.04) continue;
			if (zPass === "front" && cz < -0.04) continue;
			const n0 = N[q * 3]!;
			const n1 = N[q * 3 + 1]!;
			const n2 = N[q * 3 + 2]!;
			const nx = M[0]! * n0 + M[1]! * n1 + M[2]! * n2;
			const ny = M[3]! * n0 + M[4]! * n1 + M[5]! * n2;
			const nz = M[6]! * n0 + M[7]! * n1 + M[8]! * n2;
			// 透视下的视线方向：中心 → 相机 (0,0,CAM)
			const vx = -(M[0]! * c0 + M[1]! * c1 + M[2]! * c2);
			const vy = -(M[3]! * c0 + M[4]! * c1 + M[5]! * c2);
			const vz = CAM - cz;
			const facing = (nx * vx + ny * vy + nz * vz) / Math.hypot(vx, vy, vz);
			let bi: number;
			if (facing > -horizonTol) {
				if (mode === "inner") continue;
				const diffuse = (lit[Q[q * 4]!]! + lit[Q[q * 4 + 1]!]! + lit[Q[q * 4 + 2]!]! + lit[Q[q * 4 + 3]!]!) / 4;
				bi = vinylShade(diffuse, Math.max(0, facing));
			} else {
				if (mode === "outer") continue;
				bi = mode === "inner" ? VINYL_INNER : VINYL_UNDERSIDE;
			}
			quadNext[q] = bucketHead[bi]!;
			bucketHead[bi] = q;
		}
		for (let i = 0; i < VINYL_SHADES; i++) {
			let q = bucketHead[i]!;
			if (q < 0) continue;
			ctx.beginPath();
			while (q >= 0) {
				const a = Q[q * 4]!;
				const b = Q[q * 4 + 1]!;
				const c = Q[q * 4 + 2]!;
				const d = Q[q * 4 + 3]!;
				const mx = (sx[a]! + sx[b]! + sx[c]! + sx[d]!) * 0.25;
				const my = (sy[a]! + sy[b]! + sy[c]! + sy[d]!) * 0.25;
				ctx.moveTo(mx + (sx[a]! - mx) * QUAD_GROW, my + (sy[a]! - my) * QUAD_GROW);
				ctx.lineTo(mx + (sx[b]! - mx) * QUAD_GROW, my + (sy[b]! - my) * QUAD_GROW);
				ctx.lineTo(mx + (sx[c]! - mx) * QUAD_GROW, my + (sy[c]! - my) * QUAD_GROW);
				ctx.lineTo(mx + (sx[d]! - mx) * QUAD_GROW, my + (sy[d]! - my) * QUAD_GROW);
				ctx.closePath();
				q = quadNext[q]!;
			}
			ctx.fillStyle = part.palette[i]!;
			ctx.fill();
		}
	};

	const softStops: [number, string][] = [
		[0, ""],
		[0.55, ""],
		[1, ""],
	];
	const drawLayerPart = (part: LayerPart, zPass: "all" | "back" | "front" = "all") => {
		if (part.ribbon) {
			drawRibbon(part.ribbon, zPass);
			return;
		}
		if (part.soft && part.softAxes) {
			drawSoftEllipsoid(part.center, part.softAxes, part.soft);
		} else if (part.soft && part.mesh) {
			const buf = bufsOf(part.mesh.verts);
			if (buf.projTick !== drawTick) {
				projectVerts(part.mesh.verts, buf.sx, buf.sy);
				buf.projTick = drawTick;
			}
			project(part.center[0], part.center[1], part.center[2]);
			const ox = px;
			const oy = py;
			const r = silhouette(buf.sx, buf.sy, buf.sx.length, ox, oy);
			if (r <= 0) return;
			softStops[0]![1] = part.soft[0];
			softStops[1]![1] = part.soft[1];
			softStops[2]![1] = part.soft[2];
			fillSoft(ox, oy, r, softStops);
		} else if (part.mesh) {
			drawVinyl(part as Part, part.doubleSided ? "both" : "outer", zPass);
		}
		// 草帽编织纹理：直接在 ctx 上描菱形/条纹草编线（零 Path2D 分配）
		if (part.pattern === "straw" && part.mesh) {
			const mesh = part.mesh;
			const { sx, sy } = bufsOf(mesh.verts);
			const Q = mesh.quads;
			const N = mesh.normals;
			const C = mesh.centers;
			const count = Q.length / 4;
			ctx.beginPath();
			for (let q = 0; q < count; q++) {
				if (zPass !== "all") {
					const cz = M[6]! * C[q * 3]! + M[7]! * C[q * 3 + 1]! + M[8]! * C[q * 3 + 2]!;
					if (zPass === "back" && cz >= 0.04) continue;
					if (zPass === "front" && cz < -0.04) continue;
				}
				if (viewZ(N[q * 3]!, N[q * 3 + 1]!, N[q * 3 + 2]!) <= 0.08) continue;
				const row = mesh.rows[q]!;
				const col = mesh.cols[q]!;
				const a = Q[q * 4]!;
				const b = Q[q * 4 + 1]!;
				const c = Q[q * 4 + 2]!;
				const d = Q[q * 4 + 3]!;
				if (part.patternHalf) {
					if (row >= 2 && row % 2 === 1 && col % 2 === 0) {
						ctx.moveTo(sx[a]!, sy[a]!);
						ctx.lineTo(sx[b]!, sy[b]!);
					}
				} else if (row >= 1 && row <= mesh.rows[count - 1]! - 1) {
					if ((row + col) % 2 === 0) {
						ctx.moveTo(sx[a]!, sy[a]!);
						ctx.lineTo(sx[c]!, sy[c]!);
					} else {
						ctx.moveTo(sx[b]!, sy[b]!);
						ctx.lineTo(sx[d]!, sy[d]!);
					}
				}
			}
			ctx.lineCap = "round";
			ctx.strokeStyle = "rgba(168,116,22,0.34)";
			ctx.lineWidth = 1.2;
			ctx.stroke();
		}
		// 珠光高光（珍珠耳环）
		if (part.glossy) {
			project(part.center[0], part.center[1], part.center[2]);
			const rPx = part.glossy * headR * (CAM / (CAM - pz));
			ctx.fillStyle = "rgba(255,255,255,0.85)";
			ctx.beginPath();
			ctx.ellipse(px - rPx * 0.3, py - rPx * 0.32, rPx * 0.26, rPx * 0.18, -0.5, 0, Math.PI * 2);
			ctx.fill();
		}
		const rim = part.rimPts;
		if (!rim || !part.rim) return;
		ctx.beginPath();
		let open = false;
		for (let j = 0; j < rim.length / 3; j++) {
			project(rim[j * 3]!, rim[j * 3 + 1]!, rim[j * 3 + 2]!);
			if (pz < -0.3) {
				open = false;
				continue;
			}
			if (open) ctx.lineTo(px, py);
			else ctx.moveTo(px, py);
			open = true;
		}
		ctx.lineCap = "round";
		ctx.strokeStyle = part.rim;
		ctx.lineWidth = 1.8;
		ctx.stroke();
	};

	/**
	 * 贴图表情：每个部件的 UV 多边形按弧长包裹到曲面再投影；`open` 0..1 为切换过渡的
	 * 纵向展开度，`blink` 只压扁眼睛部件。无形变的部件直接用缓存的包裹点。
	 */
	const drawSticker = (parts: readonly StickerPart[], open: number, blink: number) => {
		if (open <= 0.01) return;
		for (const pt of parts) {
			const nrm = partNormal(pt);
			const facing = viewZ(nrm[0], nrm[1], nrm[2]);
			if (facing < 0.05) continue;
			// 眼睛以共同的眼线为轴压扁（两眼同步闭合），其余部件以自身中心为轴。
			const axis = pt.eye ? STICKER_EYE_LINE : pt.center[1];
			const squash = open * (pt.eye ? 1 - blink * 0.9 : 1);
			// 黑眼珠先在贴纸平面里平移，再一起包裹到曲面上，所以视线偏移同样带透视畸变。
			const du = pt.pupil ? S.gx * STICKER_GAZE_RANGE[0] : 0;
			const dv = pt.pupil ? S.gy * STICKER_GAZE_RANGE[1] : 0;
			ctx.globalAlpha = clamp((facing - 0.05) * 4, 0, 1);
			ctx.fillStyle = pt.ink ? STICKER_INK : STICKER_WHITE;
			ctx.beginPath();
			const n = pt.pts.length;
			if (squash > 0.999 && du === 0 && dv === 0) {
				const rest = restPoints(pt);
				for (let i = 0; i < n; i++) {
					project(rest[i * 3]!, rest[i * 3 + 1]!, rest[i * 3 + 2]!);
					if (i === 0) ctx.moveTo(px, py);
					else ctx.lineTo(px, py);
				}
			} else {
				for (let i = 0; i < n; i++) {
					const uv = pt.pts[i]!;
					const h = stickerPoint(uv[0] + du, axis + (uv[1] + dv - axis) * squash);
					project(h[0], h[1], h[2]);
					if (i === 0) ctx.moveTo(px, py);
					else ctx.lineTo(px, py);
				}
			}
			ctx.closePath();
			ctx.fill();
		}
		ctx.globalAlpha = 1;
	};

	type Layered = { order: number; z: number; part: LayerPart; zPass: "all" | "back" | "front" };
	const back: Layered[] = [];
	const front: Layered[] = [];
	const pool: Layered[] = [];
	let poolIdx = 0;
	const allocLayered = (order: number, z: number, part: LayerPart, zPass: "all" | "back" | "front"): Layered => {
		let slot = pool[poolIdx];
		if (!slot) {
			slot = { order, z, part, zPass };
			pool[poolIdx] = slot;
		} else {
			slot.order = order;
			slot.z = z;
			slot.part = part;
			slot.zPass = zPass;
		}
		poolIdx++;
		return slot;
	};
	const byLayer = (a: Layered, b: Layered) => a.order - b.order || a.z - b.z;

	const draw = (cx: CanvasRenderingContext2D, box: { width: number; height: number }) => {
		void frame();
		drawTick++;
		ctx = cx;
		setRotation(S, M);
		const look = characterModel(props.character ?? "monalisa", lodLevel);
		const dressed = look.spec.id !== "none";
		// 有造型时头略小，高帽 / 宽发按角色 headScale 再微调，确保完整入画不裁切。
		headR = dressed ? DRESSED_HEAD_R * (look.spec.headScale ?? 1) : HEAD_R;
		const breath = still() ? 0 : Math.sin(S.time * 1.6);
		cxs = LOGICAL / 2;
		cys = LOGICAL / 2 - (dressed ? 6 : 4) + (look.spec.offsetY ?? 0) + breath * 2.5;

		cx.clearRect(0, 0, box.width, box.height);
		cx.save();
		cx.scale(box.width / LOGICAL, box.height / LOGICAL);

		// 悬浮投影
		cx.fillStyle = "rgba(60,40,30,0.12)";
		cx.beginPath();
		cx.ellipse(cxs, LOGICAL - (dressed ? 16 : 20), headR * (0.74 - breath * 0.03), 8 - breath * 0.6, 0, 0, Math.PI * 2);
		cx.fill();

		// 部件按视角分到头前 / 头后；`"wrap"` 部件自动拆成头后与头前两段，彻底消除穿模。
		back.length = 0;
		front.length = 0;
		poolIdx = 0;
		for (const part of look.parts) {
			const c = part.center;
			const z = viewZ(c[0], c[1], c[2]);
			if (part.layer === "wrap") {
				back.push(allocLayered(part.order, z, part, "back"));
				front.push(allocLayered(part.order, z, part, "front"));
			} else {
				const inFront = part.layer === "front" || (part.layer === "auto" && z > -0.05);
				(inFront ? front : back).push(allocLayered(part.order, z, part, "all"));
			}
		}
		back.sort(byLayer);
		front.sort(byLayer);

		// 1) 发壳内壁 + 发壳后半 + 头后部件
		const shell = look.shell;
		if (shell) {
			drawVinyl(shell, "inner");
			drawVinyl(shell, "outer", "back", 0.16);
		}
		for (const b of back) drawLayerPart(b.part, b.zPass);

		// 2) 头：光滑剪影 + 一次径向渐变（无面片、无高光、无腮红）
		projectVerts(HEAD_VERTS, headSX, headSY);
		project(0, 0.04, 0);
		const hx = px;
		const hy = py;
		const hr = silhouette(headSX, headSY, headSX.length, hx, hy);
		if (hr > 0) fillSoft(hx, hy, hr, SKIN_STOPS);

		// 3) 贴图表情：眨眼时纵向压扁，转到侧面时淡出。
		const blinkP = S.blinkAt >= 0 ? (S.time - S.blinkAt) / 0.16 : 1;
		const blink = blinkP >= 0 && blinkP <= 1 ? Math.sin(blinkP * Math.PI) : 0;
		const swapT = clamp((S.time * 1000 - S.swapStart) / SWAP_MS, 0, 1);
		// 前半程旧贴纸收拢，后半程新贴纸展开。
		const stickers = swapT < 0.5 ? S.stickerFrom : S.stickerTo;
		const open = swapT < 0.5 ? 1 - easeOut(swapT * 2) : easeOut((swapT - 0.5) * 2);
		drawSticker(stickers, open, blink);

		// 4) 胡子 → 发壳前半（放宽地平线容差保证头顶绝不秃顶 + 中分发缝 + 贴面发带）→ 头前部件
		for (const pt of look.patches) drawVinyl(pt, "outer", "front");
		if (shell) {
			drawVinyl(shell, "outer", "front", 0.22);
			if (shell.part) {
				// 正中一列的发丝方向边：a → d（同列，相邻两行，零 Path2D 分配）
				const { sx, sy } = bufsOf(shell.mesh.verts);
				const stride = shell.cols + 1;
				const col = shell.cols / 2;
				const v = shell.mesh.verts;
				cx.beginPath();
				for (let row = 0; row < shell.partRows; row++) {
					const a = row * stride + col;
					if (viewZ(v[a * 3]!, v[a * 3 + 1]!, v[a * 3 + 2]!) < 0.15) continue;
					cx.moveTo(sx[a]!, sy[a]!);
					cx.lineTo(sx[a + stride]!, sy[a + stride]!);
				}
				cx.lineCap = "round";
				cx.strokeStyle = shell.part;
				cx.lineWidth = 1.6;
				cx.stroke();
			}
			if (shell.band) drawVinyl(shell.band, "outer", "front", 0.16);
		}
		for (const f of front) drawLayerPart(f.part, f.zPass);

		cx.restore();
	};

	return (
		<View style={{ width: size, height: size }} {...pan.panHandlers}>
			<Canvas style={{ width: size, height: size }} draw={draw} />
		</View>
	);
}
