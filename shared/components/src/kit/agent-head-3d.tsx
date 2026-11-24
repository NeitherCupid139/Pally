// AgentHead3D — 2D `AgentFace` 空白脸的 3D 复刻：头、脸与可选人物造型（`character`）。
//
// 头部是一张参数化网格（经纬 26×48）：单位球先做超椭球「软化」，再按高度塑形——
// 额头略收、下脸颊鼓起、下巴平滑压扁、正脸微平，得到与肖像空白脸一致的「麻薯脸」轮廓。
// 网格只在模块加载时生成一次；每帧只做旋转 + 透视投影 + 背面剔除 + 视空间打光，
// 按量化后的明暗色阶把四边形合并进少量 Path2D 一次填充（每帧 ≤ SHADES 次 fill）。
//
// 眼睛与 2D 版共用同一份表情数据（`agent-face-data`）：每套 2×48 点眼廓先按 2D 版的
// 规则水平镜像（朝左看）、居中、去倾斜，再按经纬贴到同一个头部曲面上，所以转头时
// 眼睛随脸面自然收窄、变形。
//
// 人物造型（`character`，数据见 `agent-head-characters`）只用三种简单体素：贴头的发壳、
// 超椭球（蓬发 / 帽子 / 耳环）、贴在脸上的胡子片，统一四阶卡通着色，不画细节，
// 只抓「一眼认出」的特征。绘制顺序：发壳内壁 → 头后体素（远到近）→ 头 → 五官 →
// 胡子片 → 发壳外壁 → 头前体素（远到近）。每个体素都是凸的或贴头的壳，按体素
// 排序即可，无需逐面深度排序，仍按色阶合批。
//
// 五官有两套（`face`）：
// - `"sticker"`（默认）：`agent-face-stickers` 的 10 套卡通贴纸。贴纸是平面 UV 多边形，
//   按「弧长」逐点包裹到头部曲面（u, v → 经度, 纬度），再与头部同一套旋转 + 透视投影，
//   所以侧转时近侧变宽、远侧被压扁，低头 / 抬头时上下也随之畸变——和真贴纸贴在球面上一致。
//   切换贴纸走一次「闭眼 → 睁眼」过渡（旧贴纸纵向收拢、新贴纸展开）。
// - `"contour"`：与 2D 版共用的 20 套眼廓，逐点插值变形。
//
// 动效（`animated`，默认开；reduceMotion 下自动静止）：呼吸浮动、自主环视、自然眨眼、
// 表情切换时的轻微点头；`interactive` 时可拖动旋转，松手弹回。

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
import { AGENT_EXPRESSIONS, AGENT_FACE_IDS, type AgentRing } from "./agent-face-data";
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
const INK = "#2a1a12";

/** 眼廓 229 视口里 1 弧度对应的像素数（与 2D 版 R 一致）。 */
const EYE_R = 105;
/** 眼廓整体缩放：对齐 2D 肖像里眼距 ≈ 脸宽 40% 的比例。 */
const EYE_SCALE = 0.82;
/** 眼线所在纬度（略高于脸中线，与 2D 版锚点 0.42 一致）。 */
const EYE_LAT = -0.1;
const MORPH_MS = 380;

/** 贴纸 UV 半径 1 对应的曲面弧长（头部半径为 1）。 */
const STICKER_SCALE = 0.74;
/** 贴纸圆心所在纬度（略低于球心：眼睛在中线上方、嘴在下方）。 */
const STICKER_LAT = 0.14;
/** 贴纸切换（闭眼 → 睁眼）总时长。 */
const SWAP_MS = 260;
const STICKER_WHITE = "#fffdf8";
const STICKER_INK = "#221a16";
/** 腮红：贴纸 UV 中心 [±u, v] 与半轴，叠加在脸上。 */
const BLUSH_UV: readonly [number, number] = [0.58, 0.26];
const BLUSH_R: readonly [number, number] = [0.15, 0.075];
const BLUSH_COLOR = "rgba(240,140,130,0.35)";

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

/** 头部横向加宽（Q 版公仔比例）。 */
const HEAD_W = 1.06;

const NLAT = 26;
const NLON = 48;
/** 量化色阶数：每帧最多这么多次 fill。 */
const SHADES = 40;
/** 四边形向中心外扩比例，盖住相邻面之间的抗锯齿细缝。 */
const QUAD_GROW = 1.1;

const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
const easeOut = (t: number) => 1 - Math.pow(1 - t, 3);
const spow = (v: number, p: number) => (v < 0 ? -Math.pow(-v, p) : Math.pow(v, p));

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
	y *= 1.04;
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
	return {
		verts,
		quads: new Uint16Array(quads),
		rows: new Uint16Array(qRows),
		cols: new Uint16Array(qCols),
		normals: new Float64Array(normals),
		centers: new Float64Array(centers),
	};
}

const MESH = buildMesh(NLAT, NLON, (i, j) =>
	headPoint(-Math.PI + (2 * Math.PI * j) / NLON, -Math.PI / 2 + (Math.PI * i) / NLAT),
);

// ---------------------------------------------------------------------------
// 人物造型：发壳 / 超椭球 / 脸部贴片 → 网格（数据见 `agent-head-characters`）
// ---------------------------------------------------------------------------

const SHELL_NU = 64;
const SHELL_NV = 24;
const BLOB_RES: readonly [number, number] = [14, 24];
const PATCH_NU = 36;
const PATCH_NV = 10;
/** 每个部件的搪胶色阶数。 */
const VINYL_SHADES = 20;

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
function buildShellBand(h: ShellSpec): Part | undefined {
	const b = h.band;
	if (!b) return undefined;
	const rows = 4;
	const cols = SHELL_NU;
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

/** 沿 3D 样条曲线扫掠变截面管道，用平行输运标架防扭转，保证外法线朝外。 */
function buildTubeMesh(spec: TubeSpec): { mesh: Mesh; center: Vec3 } {
	const pts = spec.pts;
	const nCtrl = pts.length;
	const segs = spec.segs ?? 16;
	const ring = spec.ring ?? 10;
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

	const samples = Array.from({ length: segs + 1 }, (_, i) => sampleAt(i / segs));
	const tangents: Vec3[] = [];
	for (let i = 0; i <= segs; i++) {
		const a = samples[Math.max(0, i - 1)]!;
		const b = samples[Math.min(segs, i + 1)]!;
		const tx = b[0] - a[0];
		const ty = b[1] - a[1];
		const tz = b[2] - a[2];
		const tl = Math.hypot(tx, ty, tz) || 1;
		tangents.push([tx / tl, ty / tl, tz / tl]);
	}

	// 右手系 (T, B, N)：B = normalize(T × ref), N = T × B，确保网格外法线严格朝外。
	const framesB: Vec3[] = [];
	const framesN: Vec3[] = [];
	const ref0 = spec.flatAxis ?? [0, 0, 1];
	for (let i = 0; i <= segs; i++) {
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
			const prev = framesB[i - 1]!;
			const d = prev[0] * T[0] + prev[1] * T[1] + prev[2] * T[2];
			const bx = prev[0] - d * T[0];
			const by = prev[1] - d * T[1];
			const bz = prev[2] - d * T[2];
			const bl = Math.hypot(bx, by, bz) || 1;
			B = [bx / bl, by / bl, bz / bl];
		}
		const nx = T[1] * B[2] - T[2] * B[1];
		const ny = T[2] * B[0] - T[0] * B[2];
		const nz = T[0] * B[1] - T[1] * B[0];
		const nl = Math.hypot(nx, ny, nz) || 1;
		framesB.push(B);
		framesN.push([nx / nl, ny / nl, nz / nl]);
	}

	const totalRows = cap ? segs + 2 : segs;
	const mesh = buildMesh(totalRows, ring, (row, col) => {
		const ang = (2 * Math.PI * col) / ring;
		const ca = Math.cos(ang);
		const sa = Math.sin(ang);
		if (cap && row === 0) {
			const s = samples[0]!;
			const T = tangents[0]!;
			const ext = Math.min(s[3], s[4]) * 0.25;
			return [s[0] - T[0] * ext, s[1] - T[1] * ext, s[2] - T[2] * ext];
		}
		if (cap && row === totalRows) {
			const s = samples[segs]!;
			const T = tangents[segs]!;
			const ext = Math.min(s[3], s[4]) * 0.25;
			return [s[0] + T[0] * ext, s[1] + T[1] * ext, s[2] + T[2] * ext];
		}
		const si = cap ? row - 1 : row;
		const s = samples[si]!;
		const B = framesB[si]!;
		const N = framesN[si]!;
		return [
			s[0] + s[3] * ca * B[0] + s[4] * sa * N[0],
			s[1] + s[3] * ca * B[1] + s[4] * sa * N[1],
			s[2] + s[3] * ca * B[2] + s[4] * sa * N[2],
		];
	});

	let cx = 0;
	let cy = 0;
	let cz = 0;
	for (const s of samples) {
		cx += s[0];
		cy += s[1];
		cz += s[2];
	}
	const inv = 1 / samples.length;
	return { mesh, center: [cx * inv, cy * inv, cz * inv] };
}

/** 拿破仑双角帽：前后双钟形翼瓣 + 内衬帽顶 + 贯穿全上沿的立体编织金边。 */
function buildBicorneParts(spec: BicorneSpec): LayerPart[] {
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
		const rows = 14;
		const cols = 40;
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
			layer: "front",
			order: side > 0 ? order + 1 : order,
			doubleSided: true,
		};
	};

	const makeTrim = (side: 1 | -1, peakScale: number, xShift: number, radius: number, color: string): LayerPart => {
		const n = 20;
		const pts: [number, number, number, number, number][] = [];
		for (let k = 0; k <= n; k++) {
			const u = -1 + (2 * k) / n;
			const b = bell(u);
			const x = spec.c[0] + xShift * b + u * spec.halfW;
			const y = spec.c[1] - spec.peakH * peakScale * b + spec.tipDrop * u * u;
			const arch = Math.pow(Math.max(0, 1 - u * u), 0.65);
			const z = spec.c[2] + side * spec.depth * 0.32 * arch;
			const p = applyTilt(x, y, z);
			const r = radius * (0.7 + 0.3 * b);
			pts.push([p[0], p[1], p[2], r, r]);
		}
		const built = buildTubeMesh({ color, pts, segs: 36, ring: 10, cap: true });
		return {
			mesh: built.mesh,
			palette: vinylPalette(color),
			center: built.center,
			layer: "front",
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
	const crown: LayerPart = {
		mesh: buildMesh(
			10,
			28,
			(i, j) => blobPoint(crownSpec, crownCenter, -Math.PI / 2 + ((Math.PI / 2) * i) / 10, -Math.PI + (2 * Math.PI * j) / 28),
			crownCenter,
		),
		palette: vinylPalette(spec.color),
		center: crownCenter,
		layer: "front",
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
interface LayerPart extends Part {
	center: Vec3;
	layer: "auto" | "front" | "back";
	order: number;
	doubleSided?: boolean;
	rim?: string;
	rimPts?: Float64Array;
	pattern?: "straw";
	patternHalf?: boolean;
	glossy?: number;
}
interface CharacterModel {
	spec: CharacterSpec;
	shell?: Part & { part?: string; partRows: number; band?: Part };
	parts: LayerPart[];
	patches: Part[];
}

const characterCache = new Map<AgentCharacterId, CharacterModel>();
function characterModel(id: AgentCharacterId): CharacterModel {
	const hit = characterCache.get(id);
	if (hit) return hit;
	const spec = characterSpec(id);
	const sh = spec.shell;
	const parts: LayerPart[] = [];
	for (const b of spec.blobs ?? []) {
		const center = blobCenter(b);
		const u0 = -Math.PI / 2;
		const u1 = b.half ? 0 : Math.PI / 2;
		const [rows, cols] = b.res ?? BLOB_RES;
		let rimPts: Float64Array | undefined;
		if (b.rim) {
			const n = 48;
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
		const built = buildTubeMesh(tb);
		parts.push({
			mesh: built.mesh,
			palette: vinylPalette(tb.color),
			center: built.center,
			layer: tb.layer ?? "auto",
			order: tb.order ?? 0,
		});
	}
	if (spec.bicorne) {
		parts.push(...buildBicorneParts(spec.bicorne));
	}
	const model: CharacterModel = {
		spec,
		shell: sh
			? {
					mesh: buildMesh(SHELL_NV, SHELL_NU, (i, j) =>
						shellPoint(sh, -Math.PI + (2 * Math.PI * j) / SHELL_NU, i / SHELL_NV),
					),
					palette: vinylPalette(sh.color),
					part: sh.part,
					partRows: Math.round((sh.partEnd ?? 0.45) * SHELL_NV),
					band: buildShellBand(sh),
				}
			: undefined,
		parts,
		patches: (spec.patches ?? []).map((pt) => {
			const [rows, cols] = pt.res ?? [PATCH_NV, PATCH_NU];
			return {
				palette: vinylPalette(pt.color),
				mesh: buildMesh(rows, cols, (i, j) => patchPoint(pt, -1 + (2 * j) / cols, i / rows)),
			};
		}),
	};
	characterCache.set(id, model);
	return model;
}

// ---------------------------------------------------------------------------
// 打光：视空间固定主光（左上前），包裹漫反射 + 边缘压暗，映射到暖肤色色阶
// ---------------------------------------------------------------------------

const LIGHT: Vec3 = (() => {
	const l: Vec3 = [-0.42, -0.55, 0.72];
	const n = Math.hypot(l[0], l[1], l[2]);
	return [l[0] / n, l[1] / n, l[2] / n];
})();

/** 肤色色阶（取自肖像空白脸：亮部 #FFE8B2 → 中间 #FCD99E → 暗部 #F0B47C → 最暗 #D48F5C）。 */
const RAMP: readonly (readonly [number, number, number, number])[] = [
	[0, 0xd4, 0x8f, 0x5c],
	[0.3, 0xf0, 0xb4, 0x7c],
	[0.62, 0xfc, 0xd9, 0x9e],
	[1, 0xff, 0xe8, 0xb2],
];

function hexRgb(hex: string): [number, number, number] {
	const n = parseInt(hex.slice(1), 16);
	return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** 把色阶插值成 `count` 个离散颜色（索引 0 = 最暗）。 */
function buildPalette(
	ramp: readonly (readonly [number, number, number, number])[],
	count: number,
): string[] {
	return Array.from({ length: count }, (_, i) => {
		const t = i / (count - 1);
		let k = 0;
		while (k < ramp.length - 2 && t > ramp[k + 1]![0]) k++;
		const a = ramp[k]!;
		const b = ramp[k + 1]!;
		const u = clamp((t - a[0]) / (b[0] - a[0]), 0, 1);
		const ch = (m: 1 | 2 | 3) => Math.round(a[m] + (b[m] - a[m]) * u);
		return `rgb(${ch(1)},${ch(2)},${ch(3)})`;
	});
}

const PALETTE: string[] = buildPalette(RAMP, SHADES);

// ---------------------------------------------------------------------------
// 眼廓：与 2D 版一致地水平镜像（朝左看），再居中、去倾斜
// ---------------------------------------------------------------------------

/** 2D 版视口中心 x（镜像轴）。 */
const MIRROR_CX = 114.2705;

type NormRing = readonly (readonly [number, number])[];
type NormExpr = readonly [NormRing, NormRing];

function normalize(ids: readonly number[]): NormExpr[] {
	return ids.map((id) => {
		const raw = AGENT_EXPRESSIONS[id]!;
		const rings = raw.map((r) => r.map(([x, y]) => [2 * MIRROR_CX - x, y] as [number, number]));
		const cen = (r: AgentRing) => {
			let x = 0;
			let y = 0;
			for (const p of r) {
				x += p[0] / r.length;
				y += p[1] / r.length;
			}
			return [x, y] as const;
		};
		const a = cen(rings[0]!);
		const b = cen(rings[1]!);
		const mx = (a[0] + b[0]) / 2;
		const my = (a[1] + b[1]) / 2;
		const tilt = Math.atan2(b[1] - a[1], Math.abs(b[0] - a[0])) * (b[0] >= a[0] ? 1 : -1);
		const cos = Math.cos(-tilt);
		const sin = Math.sin(-tilt);
		const fix = (r: AgentRing): NormRing =>
			r.map(([x, y]) => {
				const dx = x - mx;
				const dy = y - my;
				return [dx * cos - dy * sin, dx * sin + dy * cos] as const;
			});
		const left = a[0] <= b[0] ? rings[0]! : rings[1]!;
		const right = a[0] <= b[0] ? rings[1]! : rings[0]!;
		return [fix(left), fix(right)] as const;
	});
}

const NORM: NormExpr[] = normalize(AGENT_FACE_IDS);

// ---------------------------------------------------------------------------
// 姿态与投影
// ---------------------------------------------------------------------------

interface Pose {
	yaw: number;
	pitch: number;
	roll: number;
}

/** 返回把模型空间向量旋到视空间的函数（yaw → pitch → roll）。 */
function makeRotator(pose: Pose) {
	const cy = Math.cos(pose.yaw);
	const sy = Math.sin(pose.yaw);
	const cp = Math.cos(pose.pitch);
	const sp = Math.sin(pose.pitch);
	const cr = Math.cos(pose.roll);
	const sr = Math.sin(pose.roll);
	return (x0: number, y0: number, z0: number, out: Vec3): Vec3 => {
		let x = x0 * cy + z0 * sy;
		let z = -x0 * sy + z0 * cy;
		const y = y0 * cp - z * sp;
		z = y0 * sp + z * cp;
		const rx = x * cr - y * sr;
		const ry = x * sr + y * cr;
		out[0] = rx;
		out[1] = ry;
		out[2] = z;
		return out;
	};
}

export function AgentHead3D(props: {
	size?: number;
	/** 表情 ID（`AGENT_FACE_IDS` 之一）；非法值回落到第一套。 */
	expression?: number;
	/** 五官：`"sticker"`（默认，卡通贴纸）或 `"contour"`（2D 版眼廓）。 */
	face?: "sticker" | "contour";
	/** 贴纸表情（`face="sticker"` 时生效；默认 `"neutral"`）。 */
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
	const idxOf = (id: number | undefined) =>
		Math.max(0, AGENT_FACE_IDS.indexOf(Math.trunc(id ?? AGENT_FACE_IDS[0]!)));

	const frame = signal(0);
	const bump = () => frame.set(frame() + 1);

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
		from: NORM[idxOf(props.expression)]!,
		to: NORM[idxOf(props.expression)]!,
		morphStart: -1e9,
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

	const morphT = () => clamp((S.time * 1000 - S.morphStart) / MORPH_MS, 0, 1);
	const blendRings = (): NormExpr => {
		const t = easeOut(morphT());
		if (t >= 1) return S.to;
		const mix = (a: NormRing, b: NormRing): NormRing =>
			a.map((p, i) => [p[0] + (b[i]![0] - p[0]) * t, p[1] + (b[i]![1] - p[1]) * t] as const);
		return [mix(S.from[0], S.to[0]), mix(S.from[1], S.to[1])];
	};

	let firstExpr = true;
	effect(() => {
		const next = NORM[idxOf(props.expression)]!;
		if (firstExpr) {
			firstExpr = false;
			return;
		}
		S.from = blendRings();
		S.to = next;
		// 静止模式下时间不走，直接落到终态。
		S.morphStart = still() ? -1e9 : S.time * 1000;
		if (!still()) S.nodKick = 1;
		bump();
	});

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

	let lastBlink = props.blinkTrigger?.() ?? 0;
	effect(() => {
		const n = props.blinkTrigger?.();
		if (n === undefined || n === lastBlink) return;
		lastBlink = n;
		S.blinkAt = S.time;
		bump();
	});

	// rAF 主循环：弹簧姿态 + 呼吸 + 环视 + 眨眼。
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
		let raf = 0;
		let last = performance.now();
		const step = (now: number) => {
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
			bump();
			raf = requestAnimationFrame(step);
		};
		raf = requestAnimationFrame(step);
		return () => cancelAnimationFrame(raf);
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

	// 每帧复用的缓冲区（避免逐帧分配）。
	const headSX = new Float64Array(MESH.verts.length / 3);
	const headSY = new Float64Array(MESH.verts.length / 3);
	/** 造型各部件的屏幕坐标缓冲，按网格复用。 */
	const screenBufs = new Map<Mesh, { sx: Float64Array; sy: Float64Array }>();
	const bufsOf = (mesh: Mesh) => {
		let b = screenBufs.get(mesh);
		if (!b) {
			const n = mesh.verts.length / 3;
			b = { sx: new Float64Array(n), sy: new Float64Array(n) };
			screenBufs.set(mesh, b);
		}
		return b;
	};
	const tmp: Vec3 = [0, 0, 0];

	const draw = (cx: CanvasRenderingContext2D, box: { width: number; height: number }) => {
		void frame();
		const pose: Pose = { yaw: S.yaw, pitch: S.pitch, roll: S.roll };
		const look = characterModel(props.character ?? "monalisa");
		const dressed = look.spec.id !== "none";
		// 有造型时头略小，高帽 / 宽发按角色 headScale 再微调，确保完整入画不裁切。
		const headR = dressed ? DRESSED_HEAD_R * (look.spec.headScale ?? 1) : HEAD_R;
		const breath = still() ? 0 : Math.sin(S.time * 1.6);
		const cxs = LOGICAL / 2;
		const cys = LOGICAL / 2 - (dressed ? 6 : 4) + (look.spec.offsetY ?? 0) + breath * 2.5;
		const rot = makeRotator(pose);
		const project = (x: number, y: number, z: number) => {
			rot(x, y, z, tmp);
			const k = CAM / (CAM - tmp[2]);
			return [cxs + tmp[0] * headR * k, cys + tmp[1] * headR * k, tmp[2]] as const;
		};
		const projectMesh = (mesh: Mesh, sx: Float64Array, sy: Float64Array) => {
			const V = mesh.verts;
			const n = V.length / 3;
			for (let i = 0; i < n; i++) {
				const [x, y] = project(V[i * 3]!, V[i * 3 + 1]!, V[i * 3 + 2]!);
				sx[i] = x;
				sy[i] = y;
			}
		};
		/** 逐面算朝向（视线·法线，透视正确）与漫反射，交给 `visit`。 */
		const eachQuad = (
			mesh: Mesh,
			visit: (q: number, facing: number, diffuse: number) => void,
		) => {
			const N = mesh.normals;
			const C = mesh.centers;
			const count = mesh.quads.length / 4;
			for (let q = 0; q < count; q++) {
				rot(N[q * 3]!, N[q * 3 + 1]!, N[q * 3 + 2]!, tmp);
				const nx = tmp[0];
				const ny = tmp[1];
				const nz = tmp[2];
				rot(C[q * 3]!, C[q * 3 + 1]!, C[q * 3 + 2]!, tmp);
				// 透视下的视线方向：中心 → 相机 (0,0,CAM)
				const vx = -tmp[0];
				const vy = -tmp[1];
				const vz = CAM - tmp[2];
				const vl = Math.hypot(vx, vy, vz);
				const facing = (nx * vx + ny * vy + nz * vz) / vl;
				visit(q, facing, nx * LIGHT[0] + ny * LIGHT[1] + nz * LIGHT[2]);
			}
		};
		const addQuad = (path: Path2D, mesh: Mesh, q: number, sx: Float64Array, sy: Float64Array) => {
			const Q = mesh.quads;
			const a = Q[q * 4]!;
			const b = Q[q * 4 + 1]!;
			const c = Q[q * 4 + 2]!;
			const d = Q[q * 4 + 3]!;
			const mx = (sx[a]! + sx[b]! + sx[c]! + sx[d]!) / 4;
			const my = (sy[a]! + sy[b]! + sy[c]! + sy[d]!) / 4;
			path.moveTo(mx + (sx[a]! - mx) * QUAD_GROW, my + (sy[a]! - my) * QUAD_GROW);
			path.lineTo(mx + (sx[b]! - mx) * QUAD_GROW, my + (sy[b]! - my) * QUAD_GROW);
			path.lineTo(mx + (sx[c]! - mx) * QUAD_GROW, my + (sy[c]! - my) * QUAD_GROW);
			path.lineTo(mx + (sx[d]! - mx) * QUAD_GROW, my + (sy[d]! - my) * QUAD_GROW);
			path.closePath();
		};
		const flush = (buckets: (Path2D | undefined)[], palette: readonly string[]) => {
			for (let i = 0; i < buckets.length; i++) {
				const path = buckets[i];
				if (!path) continue;
				cx.fillStyle = palette[i]!;
				cx.fill(path);
			}
		};

		/** 曲面 (lon, lat) 处外法线在视空间里的 z 分量（朝镜头程度）。 */
		const surfaceFacing = (lon: number, lat: number) => {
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
			rot(nx / l, ny / l, nz / l, tmp);
			return tmp[2];
		};
		/**
		 * 贴纸：每个部件的 UV 多边形逐点按弧长包裹到曲面（u → 经度、v → 纬度），
		 * 再投影；`open` 0..1 为切换过渡的纵向展开度，`blink` 只压扁眼睛部件。
		 */
		const drawSticker = (parts: readonly StickerPart[], open: number, blink: number) => {
			if (open <= 0.01) return;
			for (const pt of parts) {
				const [cu, cv] = pt.center;
				const facing = surfaceFacing(cu * STICKER_SCALE, STICKER_LAT + cv * STICKER_SCALE);
				if (facing < 0.05) continue;
				// 眼睛以共同的眼线为轴压扁（两眼同步闭合），其余部件以自身中心为轴。
				const axis = pt.eye ? STICKER_EYE_LINE : cv;
				const squash = open * (pt.eye ? 1 - blink * 0.9 : 1);
				// 黑眼珠先在贴纸平面里平移，再一起包裹到曲面上，所以视线偏移同样带透视畸变。
				const du = pt.pupil ? S.gx * STICKER_GAZE_RANGE[0] : 0;
				const dv = pt.pupil ? S.gy * STICKER_GAZE_RANGE[1] : 0;
				cx.globalAlpha = clamp((facing - 0.05) * 4, 0, 1);
				cx.fillStyle = pt.ink ? STICKER_INK : STICKER_WHITE;
				cx.beginPath();
				pt.pts.forEach(([u0, v0], i) => {
					const u = u0 + du;
					const vv = axis + (v0 + dv - axis) * squash;
					const h = headPoint(u * STICKER_SCALE, STICKER_LAT + vv * STICKER_SCALE, 1.006);
					const [x, y] = project(h[0], h[1], h[2]);
					if (i === 0) cx.moveTo(x, y);
					else cx.lineTo(x, y);
				});
				cx.closePath();
				cx.fill();
			}
			cx.globalAlpha = 1;
		};

		cx.clearRect(0, 0, box.width, box.height);
		cx.save();
		cx.scale(box.width / LOGICAL, box.height / LOGICAL);

		// 悬浮投影
		cx.fillStyle = "rgba(60,40,30,0.13)";
		cx.beginPath();
		cx.ellipse(
			cxs,
			LOGICAL - (dressed ? 16 : 20),
			headR * (0.8 - breath * 0.03),
			8 - breath * 0.6,
			0,
			0,
			Math.PI * 2,
		);
		cx.fill();

		/**
		 * 搪胶着色一个部件。`mode`：`outer` 只画朝向镜头的面；`inner` 只画背向镜头的内壁
		 * （固定暗色，发壳里侧）；`both` 两面都画（平底的帽子能看到内侧）。
		 */
		const drawVinyl = (part: Part, mode: "outer" | "inner" | "both" = "outer") => {
			const { sx, sy } = bufsOf(part.mesh);
			projectMesh(part.mesh, sx, sy);
			const shades: (Path2D | undefined)[] = new Array(VINYL_SHADES);
			eachQuad(part.mesh, (q, facing, diffuse) => {
				let bi: number;
				if (facing > 0) {
					if (mode === "inner") return;
					bi = vinylShade(diffuse, facing);
				} else {
					if (mode === "outer") return;
					bi = mode === "inner" ? VINYL_INNER : VINYL_UNDERSIDE;
				}
				addQuad(shades[bi] ?? (shades[bi] = new Path2D()), part.mesh, q, sx, sy);
			});
			flush(shades, part.palette);
		};
		const drawLayerPart = (part: LayerPart) => {
			drawVinyl(part, part.doubleSided ? "both" : "outer");
			// 草帽编织纹理：直接在已投影的可见网格四边形上叠画菱形/条纹草编线
			if (part.pattern === "straw") {
				const { sx, sy } = bufsOf(part.mesh);
				const Q = part.mesh.quads;
				const weave = new Path2D();
				eachQuad(part.mesh, (q, facing) => {
					if (facing <= 0.08) return;
					const row = part.mesh.rows[q]!;
					const col = part.mesh.cols[q]!;
					const a = Q[q * 4]!;
					const b = Q[q * 4 + 1]!;
					const c = Q[q * 4 + 2]!;
					const d = Q[q * 4 + 3]!;
					if (part.patternHalf) {
						if (row >= 3 && row % 2 === 1 && col % 2 === 0) {
							weave.moveTo(sx[a]!, sy[a]!);
							weave.lineTo(sx[b]!, sy[b]!);
						}
					} else if (row >= 2 && row <= 11) {
						if ((row + col) % 2 === 0) {
							weave.moveTo(sx[a]!, sy[a]!);
							weave.lineTo(sx[c]!, sy[c]!);
						} else {
							weave.moveTo(sx[b]!, sy[b]!);
							weave.lineTo(sx[d]!, sy[d]!);
						}
					}
				});
				cx.lineCap = "round";
				cx.strokeStyle = "rgba(168,116,22,0.38)";
				cx.lineWidth = 1.25;
				cx.stroke(weave);
			}
			// 珠光高光（珍珠耳环）
			if (part.glossy) {
				const [px, py, pz] = project(part.center[0], part.center[1], part.center[2]);
				const rPx = part.glossy * headR * (CAM / (CAM - pz));
				cx.fillStyle = "rgba(255,255,255,0.88)";
				cx.beginPath();
				cx.ellipse(px - rPx * 0.3, py - rPx * 0.32, rPx * 0.28, rPx * 0.2, -0.5, 0, Math.PI * 2);
				cx.fill();
			}
			const rim = part.rimPts;
			if (!rim || !part.rim) return;
			const path = new Path2D();
			let open = false;
			for (let j = 0; j < rim.length / 3; j++) {
				const [x, y, z] = project(rim[j * 3]!, rim[j * 3 + 1]!, rim[j * 3 + 2]!);
				if (z < -0.3) {
					open = false;
					continue;
				}
				if (open) path.lineTo(x, y);
				else path.moveTo(x, y);
				open = true;
			}
			cx.lineCap = "round";
			cx.strokeStyle = part.rim;
			cx.lineWidth = 1.8;
			cx.stroke(path);
		};
		// 体素按视角分到头前 / 头后；同层先按 `order`、再按深度远到近。
		type Layered = { order: number; z: number; part: LayerPart };
		const back: Layered[] = [];
		const front: Layered[] = [];
		for (const part of look.parts) {
			const c = part.center;
			rot(c[0], c[1], c[2], tmp);
			const z = tmp[2];
			const inFront = part.layer === "front" || (part.layer === "auto" && z > -0.05);
			(inFront ? front : back).push({ order: part.order, z, part });
		}
		const byLayer = (a: Layered, b: Layered) => a.order - b.order || a.z - b.z;
		back.sort(byLayer);
		front.sort(byLayer);

		// 1) 发壳内壁 + 头后体素
		if (look.shell) drawVinyl(look.shell, "inner");
		for (const b of back) drawLayerPart(b.part);

		// 2) 头：剔除背面、打光、按色阶合批
		projectMesh(MESH, headSX, headSY);
		const skin: (Path2D | undefined)[] = new Array(SHADES);
		eachQuad(MESH, (q, facing, diffuse) => {
			if (facing <= 0) return;
			let shade = clamp((diffuse + 0.35) / 1.35, 0, 1);
			shade -= 0.35 * shade * (1 - facing) ** 3; // 轮廓处略压暗，增强体积感
			const bi = Math.round(clamp(shade, 0, 1) * (SHADES - 1));
			addQuad(skin[bi] ?? (skin[bi] = new Path2D()), MESH, q, headSX, headSY);
		});
		flush(skin, PALETTE);

		// 3) 五官：贴在头部曲面上；眨眼时纵向压扁，转到侧面时淡出。
		const blinkP = S.blinkAt >= 0 ? (S.time - S.blinkAt) / 0.16 : 1;
		const blink = blinkP >= 0 && blinkP <= 1 ? Math.sin(blinkP * Math.PI) : 0;
		if ((props.face ?? "sticker") === "sticker") {
			// 腮红（Q 版公仔的标志）：同样包裹在曲面上。
			cx.fillStyle = BLUSH_COLOR;
			for (const side of [-1, 1]) {
				const bu = side * BLUSH_UV[0];
				const bv = BLUSH_UV[1];
				if (surfaceFacing(bu * STICKER_SCALE, STICKER_LAT + bv * STICKER_SCALE) < 0.1) continue;
				cx.beginPath();
				for (let i = 0; i < 28; i++) {
					const ang = (2 * Math.PI * i) / 28;
					const u = bu + BLUSH_R[0] * Math.cos(ang);
					const v = bv + BLUSH_R[1] * Math.sin(ang);
					const h = headPoint(u * STICKER_SCALE, STICKER_LAT + v * STICKER_SCALE, 1.003);
					const [x, y] = project(h[0], h[1], h[2]);
					if (i === 0) cx.moveTo(x, y);
					else cx.lineTo(x, y);
				}
				cx.closePath();
				cx.fill();
			}
			const swapT = clamp((S.time * 1000 - S.swapStart) / SWAP_MS, 0, 1);
			// 前半程旧贴纸收拢，后半程新贴纸展开。
			const parts = swapT < 0.5 ? S.stickerFrom : S.stickerTo;
			const open = swapT < 0.5 ? 1 - easeOut(swapT * 2) : easeOut((swapT - 0.5) * 2);
			drawSticker(parts, open, blink);
		} else {
			const rings = blendRings();
			cx.fillStyle = INK;
			for (const ring of rings) {
				let midX = 0;
				let midY = 0;
				for (const p of ring) {
					midX += p[0] / ring.length;
					midY += p[1] / ring.length;
				}
				const facing = surfaceFacing(
					(midX / EYE_R) * EYE_SCALE,
					EYE_LAT + (midY / EYE_R) * EYE_SCALE,
				);
				if (facing < 0.05) continue;
				cx.globalAlpha = clamp((facing - 0.05) * 4, 0, 1);
				cx.beginPath();
				ring.forEach((p, i) => {
					const dy = midY + (p[1] - midY) * (1 - blink * 0.93);
					const lon = (p[0] / EYE_R) * EYE_SCALE;
					const lat = EYE_LAT + (dy / EYE_R) * EYE_SCALE;
					const h = headPoint(lon, lat, 1.006);
					const [x, y] = project(h[0], h[1], h[2]);
					if (i === 0) cx.moveTo(x, y);
					else cx.lineTo(x, y);
				});
				cx.closePath();
				cx.fill();
			}
			cx.globalAlpha = 1;
		}

		// 4) 胡子片 → 发壳外壁（+ 中分发缝 + 贴面发带）→ 头前体素（帽子 / 蓬发 / 耳环 / 发束）
		for (const pt of look.patches) drawVinyl(pt);
		if (look.shell) {
			drawVinyl(look.shell);
			if (look.shell.part) {
				// 正中一列的发丝方向边：a → d（同列，相邻两行）
				const { sx, sy } = bufsOf(look.shell.mesh);
				const stride = SHELL_NU + 1;
				const col = SHELL_NU / 2;
				const seam = new Path2D();
				for (let row = 0; row < look.shell.partRows; row++) {
					const a = row * stride + col;
					const v = look.shell.mesh.verts;
					rot(v[a * 3]!, v[a * 3 + 1]!, v[a * 3 + 2]!, tmp);
					if (tmp[2] < 0.15) continue;
					seam.moveTo(sx[a]!, sy[a]!);
					seam.lineTo(sx[a + stride]!, sy[a + stride]!);
				}
				cx.lineCap = "round";
				cx.strokeStyle = look.shell.part;
				cx.lineWidth = 1.6;
				cx.stroke(seam);
			}
			if (look.shell.band) drawVinyl(look.shell.band);
		}
		for (const f of front) drawLayerPart(f.part);

		cx.restore();
	};

	return (
		<View style={{ width: size, height: size }} {...pan.panHandlers}>
			<Canvas style={{ width: size, height: size }} draw={draw} />
		</View>
	);
}
