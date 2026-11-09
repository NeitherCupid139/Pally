// GradientBackground —— 渐变背景：粉彩虹光（Pastel Iridescence）的柔和光带背景。
//
// 复刻的是网页里的全屏 WebGL fragment shader。NSH 没有 WebGL（AGENTS.md 铁律 7），
// 但这段 shader 只是一串确定性的二维颜色场，所以按**同一批公式**在 `<Canvas>` 2D
// 上重画：
//   1. 归一化坐标按原图的 1.41266 构图比例映射（宽屏两侧露底色、色带留在中间），
//      并把 t=0 的正弦错切烘进 x——原组件默认就是静止档，t=0 与它逐字一致。
//   2. 每 3pt 一条横向线性渐变：色标位置按「中点色 vs 两端线性插值」的误差自适应
//      二分，窄到 x 宽 0.009 的青色折痕也落得上色标，平坦色带只用几个。
//   3. 动画不等于逐帧重算像素：原 shader 的漂移换成整层极缓慢左右平移（原生
//      `keyframes`，平台重放、不跑 JS），系统开启「减少动态效果」时自动静止。
//   4. `preserveDrawingBuffer` / `S` 保存图片 / `SPACE` 切动画是浏览器能力：NSH 没有
//      toDataURL 与全局键盘事件，改用 `animated` 属性与 `reduceMotion()`。
//
// 原 shader 的逐像素抖动在 2D 里没有对应通道（同一色标会铺满一整行），改成逐行
// 微抖动：作用相同，把 8 位量化断层打散。

import {
	Canvas,
	Text,
	View,
	createAnimatedValue,
	reduceMotion,
	signal,
	type CanvasRenderingContext2D,
	type CanvasSize,
	type DimensionValue,
	type JSX,
	type ViewStyle,
} from "nsh";
import { StyledButton } from "./kit";

// ---------------------------------------------------------------------------
// 颜色场：fragment shader 逐行照搬
// ---------------------------------------------------------------------------

type Rgb = [number, number, number];
type Color = readonly [number, number, number];

/** 采样函数：给定画布横向 0..1 与 shader 纵向 0..1，写回 rgb。 */
type Field = (u: number, y: number, out: Rgb) => void;

/** 画面档：粉彩虹光（竖向色带）/ 柔光渐变 / 薄荷暖橙（旋转椭圆光斑）/ 柔光色散（斜向色散光带）/ 虹彩柔光（粉紫金柔光斑）。 */
export type GradientVariant = "iridescence" | "softGlow" | "mintOrange" | "spectral" | "iridescentGlow";

/** 各档的原页底色：漂移 / 裁切时露出的也是它。 */
const BASES: Record<GradientVariant, string> = {
	iridescence: "#b1aff5",
	softGlow: "#59a5fb",
	mintOrange: "#edf3dd",
	spectral: "#f6f5ef",
	iridescentGlow: "#f0f1fa",
};

/** 构图比例常数：`uResolution.x / uResolution.y / 1.41266`。 */
const FRAME_RATIO = 1.41266;

/** shader 里的全部色带颜色（顺序即叠加顺序）。 */
const C = {
	lilacWash: [0.84, 0.73, 0.9],
	milkyWhite: [0.95, 0.99, 0.95],
	rose: [0.97, 0.68, 0.78],
	skyBlue: [0.4, 0.8, 0.98],
	mintGreen: [0.65, 0.95, 0.87],
	peach: [1, 0.78, 0.62],
	violet: [0.73, 0.62, 0.95],
	periwinkle: [0.8, 0.86, 0.98],
	cyanFold: [0.17, 0.85, 0.9],
	aquaFold: [0.36, 0.78, 0.95],
	indigo: [0.57, 0.62, 0.99],
	indigoSoft: [0.61, 0.62, 0.98],
	glowMint: [0.83, 1, 0.95],
	glowPeach: [1, 0.72, 0.56],
	paleMint: [0.87, 0.99, 0.91],
	iceMint: [0.77, 1, 0.98],
	blush: [0.98, 0.76, 0.73],
	mintLight: [0.84, 1, 0.92],
	lilacRibbon: [0.63, 0.6, 0.98],
	turquoise: [0.12, 0.82, 0.91],
	blueRibbon: [0.62, 0.72, 0.98],
	blueRibbon2: [0.65, 0.78, 0.98],
	blueRibbon3: [0.65, 0.64, 0.97],
	// ---- 柔光渐变 ----
	softCyan: [0.31, 0.83, 0.83],
	softYellow: [1, 0.94, 0.27],
	softOrange: [1, 0.59, 0.47],
	softPink: [0.997, 0.235, 0.8],
	softRose: [1, 0.55, 0.66],
	softLavender: [0.73, 0.55, 0.91],
	softPeach: [1, 0.65, 0.57],
	// ---- 薄荷暖橙 ----
	mintGrass: [0.69, 0.831, 0.568],
	mintLeaf: [0.777, 0.891, 0.7],
	mintCream: [0.963, 0.974, 0.906],
	mintSoft: [0.846, 0.91, 0.753],
	peachCream: [0.981, 0.852, 0.738],
	amberSoft: [0.958, 0.698, 0.473],
	amber: [1, 0.644, 0.306],
	amberBright: [1, 0.692, 0.281],
	bandAmber: [0.965, 0.563, 0.209],
	bandGold: [1, 0.807, 0.387],
	bandGold2: [1, 0.835, 0.422],
	bandSand: [0.967, 0.667, 0.31],
	mintWhite: [0.933, 0.961, 0.866],
	// ---- 柔光色散 ----
	specSlate: [0.54, 0.64, 0.66],
	specGrayLilac: [0.66, 0.66, 0.75],
	specRoseDust: [0.85, 0.72, 0.72],
	specBlueGray: [0.65, 0.72, 0.83],
	specPeriwinkle: [0.73, 0.77, 0.87],
	specMauve: [0.86, 0.74, 0.82],
	specLavenderGray: [0.78, 0.78, 0.88],
	specIceWhite: [0.91, 0.96, 0.97],
	dispRose: [0.91, 0.64, 0.66],
	dispPeach: [1, 0.82, 0.62],
	dispLemon: [1, 0.98, 0.7],
	dispMint: [0.76, 0.91, 0.75],
	dispTeal: [0.63, 0.86, 0.88],
	dispIndigo: [0.76, 0.77, 0.89],
	leakWarm: [1, 0.97, 0.8],
	paleCream: [1, 0.985, 0.953],
	paleWarm: [0.99, 0.98, 0.91],
	// ---- 虹彩柔光 ----
	irisLilac: [0.866, 0.74, 0.973],
	irisPink: [0.982, 0.765, 0.877],
	irisViolet: [0.77, 0.484, 0.916],
	irisMagenta: [0.985, 0.578, 0.849],
	irisCoral: [0.995, 0.676, 0.752],
	irisOrange: [1, 0.614, 0.439],
	irisAmber: [1, 0.746, 0.278],
	irisFuchsia: [0.963, 0.463, 0.778],
	irisGold: [1, 0.827, 0.417],
	irisLemon: [1, 0.924, 0.658],
	irisPeach: [0.99, 0.692, 0.655],
	irisOrchid: [0.865, 0.482, 0.889],
	irisRose: [0.979, 0.562, 0.836],
	threadLemon: [1, 0.929, 0.531],
	threadGold: [1, 0.889, 0.428],
} as const satisfies Record<string, Color>;

/** 高斯色带（shader 的 `bell`）。 */
function bell(x: number, center: number, width: number): number {
	const d = (x - center) / width;
	return Math.exp(-0.5 * d * d);
}

/** shader 的 `wash`：clamp 权重后线性混合。 */
function wash(out: Rgb, color: Color, weight: number): void {
	const w = weight <= 0 ? 0 : weight >= 1 ? 1 : weight;
	out[0] += (color[0] - out[0]) * w;
	out[1] += (color[1] - out[1]) * w;
	out[2] += (color[2] - out[2]) * w;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
	const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)));
	return t * t * (3 - 2 * t);
}

/**
 * 粉彩虹光：采样一个点。`u` 是画布横向 0..1，`y` 是 shader 纵向 0..1（**0 在底部**）。
 * 逐行照搬原 fragment shader 的叠加顺序，只把 `mix` / `wash` 拆成原地混合。
 */
function sampleIridescence(u: number, y: number, frame: number, out: Rgb): void {
	// 构图映射 + t=0 的正弦错切（原组件默认静止，t=0 与它一致）。
	let x = (u - 0.5) * frame + 0.5;
	x += 0.004 * Math.sin(y * 5) + 0.003 * Math.sin(y * 9);

	out[0] = 0.65;
	out[1] = 0.64;
	out[2] = 0.97;

	wash(out, C.lilacWash, bell(x, 0.025, 0.075) * 0.72);
	wash(out, C.milkyWhite, Math.pow(1 - y, 1.3) * bell(x, 0.025, 0.16) * 0.98);
	wash(out, C.rose, bell(x, 0.119, 0.009) * (0.3 + 0.2 * y));
	wash(out, C.skyBlue, bell(x, 0.148, 0.022) * (0.45 + 0.2 * y));
	wash(out, C.mintGreen, bell(x, 0.185, 0.017) * (0.3 + 0.55 * y));
	wash(out, C.peach, bell(x, 0.21, 0.013) * (0.2 + 0.58 * y));
	wash(out, C.violet, bell(x, 0.254, 0.026) * 0.65);
	wash(out, C.periwinkle, bell(x, 0.288, 0.021) * 0.72);

	// 那道窄青色折痕：中心随高度轻微偏移。
	const fold = 0.327 + 0.012 * y;
	wash(out, C.cyanFold, bell(x, fold, 0.01) * 0.88);
	wash(out, C.aquaFold, bell(x, fold + 0.017, 0.014) * 0.55);
	wash(out, C.indigo, bell(x, 0.402, 0.047) * 0.72);
	wash(out, C.indigoSoft, bell(x, 0.46, 0.012) * 0.26);

	// 中间那道桃金暖光：随高度收窄、从薄荷过渡到桃色。
	const center = 0.556 + 0.025 * (1 - y);
	const width = 0.053 + 0.034 * (1 - y);
	const warm = bell(x, center, width) * 0.97;
	if (warm > 0.0005) {
		const t = smoothstep(0.2, 1, y);
		out[0] += (C.glowMint[0] + (C.glowPeach[0] - C.glowMint[0]) * t - out[0]) * warm;
		out[1] += (C.glowMint[1] + (C.glowPeach[1] - C.glowMint[1]) * t - out[1]) * warm;
		out[2] += (C.glowMint[2] + (C.glowPeach[2] - C.glowMint[2]) * t - out[2]) * warm;
	}
	wash(out, C.paleMint, bell(x, 0.585, 0.09) * bell(y, 0.31, 0.28) * 0.64);
	wash(out, C.iceMint, bell(x, 0.55, 0.064) * Math.pow(1 - y, 0.75) * 0.71);
	wash(out, C.blush, bell(x, 0.674, 0.04) * (0.38 + 0.31 * y));
	wash(out, C.mintLight, bell(x, 0.688, 0.038) * Math.pow(1 - y, 1.8) * 0.94);

	// 右侧冷色缎带 + 底部青绿基座。
	wash(out, C.lilacRibbon, bell(x, 0.773, 0.026) * (0.25 + 0.48 * y));
	wash(
		out,
		C.turquoise,
		bell(x, 0.765 + 0.028 * (1 - y), 0.018 + 0.025 * (1 - y)) * Math.pow(1 - y, 2.2) * 0.92,
	);
	wash(out, C.blueRibbon, bell(x, 0.859, 0.038) * 0.54);
	wash(out, C.blueRibbon2, bell(x, 0.92, 0.031) * 0.55);
	wash(out, C.blueRibbon3, bell(x, 1.015, 0.041) * 0.6);
}

// ---------------------------------------------------------------------------
// 柔光渐变：蓝底 + 旋转椭圆光斑
// ---------------------------------------------------------------------------

/** 参考构图比例（325 × 238）：屏幕比例不同时按 cover 裁切。 */
const SOFT_GLOW_RATIO = 325 / 238;

/** 旋转椭圆光斑（`ellipse(p, center, radii, angle)`），角度按 GLSL 的 mat2 语义。 */
function ellipseAt(
	px: number,
	py: number,
	centerX: number,
	centerY: number,
	radiusX: number,
	radiusY: number,
	angle: number,
): number {
	const qx = px - centerX;
	const qy = py - centerY;
	const c = Math.cos(angle);
	const s = Math.sin(angle);
	// GLSL 的 mat2(c,-s,s,c) 是列主序：q' = (c*qx + s*qy, -s*qx + c*qy)。
	const x = (c * qx + s * qy) / radiusX;
	const y = (-s * qx + c * qy) / radiusY;
	return Math.exp(-0.5 * (x * x + y * y));
}

/** 柔光渐变：蓝底上叠青绿、黄、橙、粉、玫瑰、淡紫与桃色七团柔光。 */
function sampleSoftGlow(u: number, y: number, aspect: number, out: Rgb): void {
	// 原 shader 的 p 以左上角为原点：vec2(v_uv.x, 1.-v_uv.y)。
	let px = u;
	let py = 1 - y;
	// 宽屏压 y、窄屏压 x：保持参考图的构图比例（cover）。
	if (aspect > SOFT_GLOW_RATIO) py = (py - 0.5) * (SOFT_GLOW_RATIO / aspect) + 0.5;
	else px = (px - 0.5) * (aspect / SOFT_GLOW_RATIO) + 0.5;

	out[0] = 0.345;
	out[1] = 0.65;
	out[2] = 0.988;

	// 左上方很轻的青绿晕染。
	wash(out, C.softCyan, ellipseAt(px, py, 0.22, 0.31, 0.26, 0.11, -0.36) * 0.4);
	// 黄色斜带（原 shader 对它的权重 clamp 到 1）。
	wash(out, C.softYellow, ellipseAt(px, py, 0.105, 0.49, 0.34, 0.075, -0.55) * 1.2);
	// 黄带下方的暖橙过渡。
	wash(out, C.softOrange, ellipseAt(px, py, 0.205, 0.6, 0.29, 0.135, -0.53) * 0.75);
	// 主粉色区域向左下延伸出画布，避免出现圆形边界。
	wash(out, C.softPink, ellipseAt(px, py, 0.12, 1.03, 0.32, 0.39, -0.16) * 1.62);
	// 上部浅粉光斑，衔接蓝色背景。
	wash(out, C.softRose, ellipseAt(px, py, 0.435, 0.475, 0.145, 0.205, 0.48) * 0.88);
	// 右下角桃色与淡紫的模糊交界。
	wash(out, C.softLavender, ellipseAt(px, py, 0.75, 1.05, 0.18, 0.2, 0.25) * 0.57);
	wash(out, C.softPeach, ellipseAt(px, py, 0.565, 0.86, 0.13, 0.2, -0.16) * 0.88);
}

/** 薄荷暖橙：浅草绿基底、右下奶油桃色，加一束向右下倾斜的暖橙光。 */
function sampleMintOrange(u: number, y: number, aspect: number, out: Rgb): void {
	// 原 shader 的 p 以左上角为原点：vec2(uv.x, 1.-uv.y)。
	let px = u;
	let py = 1 - y;
	// 同一套 cover：宽屏压 y、窄屏压 x。
	if (aspect > SOFT_GLOW_RATIO) py = (py - 0.5) * (SOFT_GLOW_RATIO / aspect) + 0.5;
	else px = (px - 0.5) * (aspect / SOFT_GLOW_RATIO) + 0.5;

	out[0] = 0.929;
	out[1] = 0.953;
	out[2] = 0.867;

	// 顶部偏左的浅草绿，向中间过渡到奶白。
	wash(out, C.mintGrass, ellipseAt(px, py, 0.08, -0.12, 0.47, 0.43, -0.12) * 0.76);
	wash(out, C.mintLeaf, ellipseAt(px, py, 0.52, 0.12, 0.22, 0.44, -0.27) * 0.45);
	wash(out, C.mintCream, ellipseAt(px, py, 0.93, 0.13, 0.25, 0.48, 0.1) * 0.62);
	wash(out, C.mintSoft, ellipseAt(px, py, 0.39, 0.45, 0.26, 0.25, 0) * 0.3);
	// 右下大片浅奶油桃色。
	wash(out, C.peachCream, ellipseAt(px, py, 0.99, 0.99, 0.44, 0.37, 0) * 0.8);
	// 暖色主光束：长轴向右下倾斜，边缘完全柔化。
	wash(out, C.amberSoft, ellipseAt(px, py, 0.285, 0.84, 0.105, 0.39, -0.48) * 0.52);
	wash(out, C.amber, ellipseAt(px, py, 0.365, 1.065, 0.105, 0.3, -0.4) * 0.6);
	wash(out, C.amberBright, ellipseAt(px, py, 0.48, 1.14, 0.13, 0.235, -0.36) * 0.69);
	// 几条低对比度光带：保留原图下方的纵向拖影。
	wash(out, C.bandAmber, ellipseAt(px, py, 0.397, 1.025, 0.016, 0.23, -0.43) * 0.24);
	wash(out, C.bandGold, ellipseAt(px, py, 0.462, 1.04, 0.019, 0.225, -0.43) * 0.4);
	wash(out, C.bandGold2, ellipseAt(px, py, 0.529, 1.075, 0.012, 0.22, -0.43) * 0.4);
	wash(out, C.bandSand, ellipseAt(px, py, 0.572, 1.09, 0.016, 0.22, -0.43) * 0.2);
	// 左下保留浅绿白留白。
	wash(out, C.mintWhite, ellipseAt(px, py, -0.06, 1.04, 0.21, 0.27, 0) * 0.7);
}

// ---------------------------------------------------------------------------
// 柔光色散：雾灰低频色场 + 弧形斜向色散边界
// ---------------------------------------------------------------------------

/** 色散页的 `spot`：无旋转椭圆，exp(-dot(d,d)*1.6) 权重原地混合。 */
function spotWash(
	out: Rgb,
	px: number,
	py: number,
	centerX: number,
	centerY: number,
	radiusX: number,
	radiusY: number,
	color: Color,
	strength: number,
): void {
	const dx = (px - centerX) / radiusX;
	const dy = (py - centerY) / radiusY;
	wash(out, color, Math.exp(-(dx * dx + dy * dy) * 1.6) * strength);
}

/** 色散页的 `bell`：exp(-x²/w²)，与上面的 gaussian bell（半倍方差）不同。 */
function bellCurve(x: number, width: number): number {
	return Math.exp(-(x * x) / (width * width));
}

/** 柔光色散：p 直接归一化（原 shader 不做构图比例映射），y 以顶部为 0。 */
function sampleSpectral(u: number, y: number, out: Rgb): void {
	const px = u;
	const py = 1 - y;

	out[0] = 0.966;
	out[1] = 0.96;
	out[2] = 0.936;

	// 色散边界背后的低频柔光色场。
	spotWash(out, px, py, 0.04, 0.04, 0.51, 0.6, C.specSlate, 0.76);
	spotWash(out, px, py, 0.28, 0.19, 0.26, 0.35, C.specGrayLilac, 0.45);
	spotWash(out, px, py, 0.13, 0.84, 0.53, 0.27, C.specRoseDust, 0.72);
	spotWash(out, px, py, 0.0, 0.96, 0.24, 0.15, C.specBlueGray, 0.4);
	spotWash(out, px, py, 0.66, 0.35, 0.26, 0.19, C.specPeriwinkle, 0.6);
	spotWash(out, px, py, 0.66, 0.49, 0.28, 0.19, C.specMauve, 0.58);
	spotWash(out, px, py, 0.95, 0.56, 0.24, 0.2, C.specLavenderGray, 0.63);
	spotWash(out, px, py, 0.64, 0.84, 0.18, 0.5, C.specIceWhite, 0.66);

	// 弧形斜向色散边界：六条依次错开的钟形色带，向右渐隐。
	const line = 0.675 - 0.79 * px - 0.24 * px * px * px;
	const d = py - line;
	const envelope = 1 - smoothstep(0.43, 0.72, px);
	const width = 0.053 + 0.025 * (1 - px);
	wash(out, C.dispRose, bellCurve(d + 0.071, width * 1.12) * 0.48 * envelope);
	wash(out, C.dispPeach, bellCurve(d + 0.026, width * 0.77) * 0.69 * envelope);
	wash(out, C.dispLemon, bellCurve(d - 0.008, width * 0.66) * 0.83 * envelope);
	wash(out, C.dispMint, bellCurve(d - 0.055, width * 0.69) * 0.59 * envelope);
	wash(out, C.dispTeal, bellCurve(d - 0.101, width * 0.81) * 0.48 * envelope);
	wash(out, C.dispIndigo, bellCurve(d - 0.153, width * 0.98) * 0.33 * envelope);

	// 顶部暖色光泄漏 + 右侧大片浅色留白。
	spotWash(out, px, py, 0.485, -0.035, 0.095, 0.27, C.leakWarm, 0.86);
	spotWash(out, px, py, 0.84, 0.14, 0.36, 0.42, C.paleCream, 0.75);
	spotWash(out, px, py, 0.49, 0.72, 0.12, 0.26, C.paleWarm, 0.53);
}

/** 虹彩柔光：雾白底上浅紫粉红色域 + 底部橙金柔焦光束（织纹按需求去掉）。 */
function sampleIridescentGlow(u: number, y: number, aspect: number, out: Rgb): void {
	// 原 shader 的 p 以左上角为原点，同一套 325×238 cover。
	let px = u;
	let py = 1 - y;
	if (aspect > SOFT_GLOW_RATIO) py = (py - 0.5) * (SOFT_GLOW_RATIO / aspect) + 0.5;
	else px = (px - 0.5) * (aspect / SOFT_GLOW_RATIO) + 0.5;

	out[0] = 0.941;
	out[1] = 0.947;
	out[2] = 0.979;

	// 上半部的浅紫、粉红色域。
	wash(out, C.irisLilac, ellipseAt(px, py, 0.12, 0.15, 0.23, 0.29, -0.2) * 0.54);
	wash(out, C.irisPink, ellipseAt(px, py, 0.13, 0.53, 0.32, 0.31, 0) * 0.57);
	wash(out, C.irisViolet, ellipseAt(px, py, 0.4, 0.3, 0.105, 0.19, 0.05) * 0.68);
	wash(out, C.irisMagenta, ellipseAt(px, py, 0.49, 0.54, 0.18, 0.3, 0.3) * 0.68);
	wash(out, C.irisCoral, ellipseAt(px, py, 0.65, 0.47, 0.11, 0.28, 0.3) * 0.6);
	// 底部橙金色，向上散开的柔焦光束。
	wash(out, C.irisOrange, ellipseAt(px, py, 0.12, 1.02, 0.29, 0.34, -0.2) * 0.76);
	wash(out, C.irisAmber, ellipseAt(px, py, 0.37, 1.14, 0.24, 0.26, 0) * 0.89);
	wash(out, C.irisFuchsia, ellipseAt(px, py, 0.31, 0.77, 0.075, 0.28, 0.24) * 0.63);
	wash(out, C.irisGold, ellipseAt(px, py, 0.55, 0.94, 0.055, 0.31, 0.4) * 0.81);
	wash(out, C.irisLemon, ellipseAt(px, py, 0.65, 0.76, 0.035, 0.23, 0.49) * 0.76);
	wash(out, C.irisPeach, ellipseAt(px, py, 0.89, 1.08, 0.26, 0.24, 0) * 0.75);
	// 右侧横向紫粉雾带。
	wash(out, C.irisOrchid, ellipseAt(px, py, 0.92, 0.65, 0.19, 0.078, -0.12) * 0.72);
	wash(out, C.irisRose, ellipseAt(px, py, 0.9, 0.76, 0.21, 0.095, -0.12) * 0.45);
	// 左下几条细长的金色光丝。
	wash(out, C.threadLemon, ellipseAt(px, py, 0.254, 1.02, 0.009, 0.16, 0.25) * 0.65);
	wash(out, C.threadGold, ellipseAt(px, py, 0.305, 1.06, 0.013, 0.19, 0.31) * 0.58);
}

// ---------------------------------------------------------------------------
// 绘制：逐行横向渐变 + 自适应色标
// ---------------------------------------------------------------------------

/** 行高（pt）：粉彩过渡很缓，3pt 一条足够，也把色标数量压住。 */
const ROW_STEP = 3;

/** 色标细分阈值：约 2.5 个 8 位色阶，再细只有抖动噪点。 */
const STOP_TOLERANCE = 0.01;

/** 自适应二分的最深层数（1/1024 条带，窄折痕也能落在色标上）。 */
const STOP_MAX_DEPTH = 10;

/** 确定性哈希：取代 shader 的逐像素抖动，按行加一点点偏移。 */
function rowNoise(row: number): number {
	const s = Math.sin(row * 12.9898) * 43758.5453;
	return (s - Math.floor(s) - 0.5) * (2.2 / 255);
}

function css(c: Rgb, dither: number): string {
	const r = Math.round(Math.min(1, Math.max(0, c[0] + dither)) * 255);
	const g = Math.round(Math.min(1, Math.max(0, c[1] + dither)) * 255);
	const b = Math.round(Math.min(1, Math.max(0, c[2] + dither)) * 255);
	return `rgb(${r}, ${g}, ${b})`;
}

/**
 * 一条渐变的色标：从中点开始二分，只有「中点色明显偏离两端线性插值」时才继续
 * 细分——平坦区几个色标就够，窄色带自动加密。`out` 按 u 升序收色标。
 */
function refine(
	from: number,
	fromColor: Rgb,
	to: number,
	toColor: Rgb,
	y: number,
	field: Field,
	depth: number,
	emit: (u: number, color: Rgb) => void,
): void {
	const mid = (from + to) / 2;
	const color: Rgb = [0, 0, 0];
	field(mid, y, color);
	const er = Math.abs(color[0] - (fromColor[0] + toColor[0]) / 2);
	const eg = Math.abs(color[1] - (fromColor[1] + toColor[1]) / 2);
	const eb = Math.abs(color[2] - (fromColor[2] + toColor[2]) / 2);
	if (depth < STOP_MAX_DEPTH && Math.max(er, eg, eb) > STOP_TOLERANCE) {
		refine(from, fromColor, mid, color, y, field, depth + 1, emit);
		emit(mid, color);
		refine(mid, color, to, toColor, y, field, depth + 1, emit);
	}
}

/** 按画面档建采样函数（构图映射只需要算一次）。 */
function makeField(variant: GradientVariant, w: number, h: number): Field {
	if (variant === "softGlow") {
		const aspect = w / h;
		return (u, y, out) => sampleSoftGlow(u, y, aspect, out);
	}
	if (variant === "mintOrange") {
		const aspect = w / h;
		return (u, y, out) => sampleMintOrange(u, y, aspect, out);
	}
	if (variant === "spectral") {
		return (u, y, out) => sampleSpectral(u, y, out);
	}
	if (variant === "iridescentGlow") {
		const aspect = w / h;
		return (u, y, out) => sampleIridescentGlow(u, y, aspect, out);
	}
	// 原 shader：x=(uv.x-.5)*max(aspect/1.41266,1)+.5
	const frame = Math.max(w / h / FRAME_RATIO, 1);
	return (u, y, out) => sampleIridescence(u, y, frame, out);
}

/** Canvas `draw`：一次画满（静态记录；平台重放，不跑 JS 帧循环）。 */
function paint(cx: CanvasRenderingContext2D, size: CanvasSize, variant: GradientVariant): void {
	const w = size.width;
	const h = size.height;
	if (w <= 0 || h <= 0) return;

	const field = makeField(variant, w, h);
	cx.clearRect(0, 0, w, h);

	const head: Rgb = [0, 0, 0];
	const tail: Rgb = [0, 0, 0];
	for (let py = 0; py < h; py += ROW_STEP) {
		const rowHeight = Math.min(ROW_STEP, h - py);
		// shader 的 y 轴朝上：画布顶行是 y≈1。
		const y = 1 - (py + rowHeight / 2) / h;
		const dither = rowNoise(py);
		const grad = cx.createLinearGradient(0, py, w, py);

		field(0, y, head);
		grad.addColorStop(0, css(head, dither));
		refine(0, head, 1, tail, y, field, 0, (u, color) => {
			grad.addColorStop(u, css(color, dither));
		});
		field(1, y, tail);
		grad.addColorStop(1, css(tail, dither));

		cx.fillStyle = grad;
		// 多铺 0.5pt：相邻行之间不留发丝缝。
		cx.fillRect(0, py, w, rowHeight + 0.5);
	}
}

// ---------------------------------------------------------------------------
// 组件
// ---------------------------------------------------------------------------

/** 漂移幅度（pt）：原 shader 的错切只有 0.3% 宽，整层平移取同一量级。 */
const DRIFT = 6;

/** 一轮漂移时长：慢到只是「画面在呼吸」。 */
const DRIFT_DURATION = 46000;

export interface GradientBackgroundProps {
	/** 画面档：粉彩虹光（默认）/ 柔光渐变 / 薄荷暖橙 / 柔光色散 / 虹彩柔光（挂载时求值）。 */
	variant?: GradientVariant;
	/** 高度（默认铺满父容器）。 */
	height?: number | DimensionValue;
	/** 圆角，裁切背景层。 */
	radius?: number;
	/** 让整层极缓慢左右漂移（默认静止；挂载时求值）；开启减少动态效果时自动静止。 */
	animated?: boolean | (() => boolean);
	children?: JSX.Element | JSX.Element[];
	testID?: string;
}

/** 渐变背景：垫在内容后的柔光层（装饰层，不参与命中测试）。 */
export function GradientBackground(props: GradientBackgroundProps) {
	const still = reduceMotion();
	const variant = props.variant ?? "iridescence";
	const animated = () =>
		typeof props.animated === "function" ? props.animated() : (props.animated ?? false);
	const drift = createAnimatedValue(0);
	const driftX = drift.mul(DRIFT);
	if (animated() && !still) {
		void drift.keyframes([-1, 1, -1], {
			duration: DRIFT_DURATION,
			iterations: "infinite",
			easing: "easeInOut",
		});
	}

	return (
		<View
			testID={props.testID}
			style={{
				height: props.height ?? "100%",
				borderRadius: props.radius ?? 0,
				overflow: "hidden",
				backgroundColor: BASES[variant],
				position: "relative",
			}}
		>
			{/* 背景层比容器宽 6%：漂移时两侧不会露出底色接缝。 */}
			<View
				accessibilityElementsHidden
				style={{
					pointerEvents: "none",
					position: "absolute",
					left: "-3%",
					top: 0,
					width: "106%",
					height: "100%",
					transform: [{ translateX: driftX }],
				}}
			>
				<Canvas
					style={{ width: "100%", height: "100%" }}
					draw={(cx, size) => paint(cx, size, variant)}
				/>
			</View>
			<View style={{ flex: 1 }}>{props.children}</View>
		</View>
	);
}

// ---------------------------------------------------------------------------
// 示例（画廊用）
// ---------------------------------------------------------------------------

const DEMO_STAGE = 420;

const DEMO_CARD: ViewStyle = {
	paddingHorizontal: 28,
	paddingVertical: 22,
	borderRadius: 20,
	backgroundColor: "rgba(255,255,255,0.52)",
	borderWidth: 1,
	borderColor: "rgba(255,255,255,0.72)",
	gap: 6,
	alignItems: "center",
};

/** 画廊示例：一块背景舞台 + 极缓慢漂移 / 静止两档。 */
export function GradientBackgroundDemo() {
	const moving = signal(!reduceMotion());
	const stage = (animated: boolean) => (
		<GradientBackground height={DEMO_STAGE} radius={20} animated={animated}>
			<View style={{ flex: 1, alignItems: "center", justifyContent: "center", padding: 24 }}>
				<View style={DEMO_CARD}>
					<Text style={{ fontSize: 22, fontWeight: "600", color: "#434366" }}>渐变背景</Text>
					<Text style={{ fontSize: 13, color: "rgba(67,67,102,0.72)" }}>
						Pastel Iridescence
					</Text>
				</View>
			</View>
		</GradientBackground>
	);
	return (
		<View style={{ gap: 12, alignSelf: "stretch" }}>
			<If when={moving()} else={stage(false)}>
				{stage(true)}
			</If>
			<View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
				<StyledButton
					label={moving() ? "静止" : "漂移"}
					icon={moving() ? "pause" : "play"}
					size="sm"
					variant={1}
					onPress={() => moving.update((on) => !on)}
				/>
				<Text style={{ fontSize: 12, color: "#71717a" }}>
					整层极缓慢左右漂移；系统开启「减少动态效果」时保持静止。
				</Text>
			</View>
		</View>
	);
}

/** 画廊示例：柔光渐变档（原 shader 没有时间项，这里保持静止）。 */
export function SoftGlowDemo() {
	return (
		<GradientBackground height={DEMO_STAGE} radius={20} variant="softGlow" animated={false}>
			<View style={{ flex: 1, alignItems: "center", justifyContent: "center", padding: 24 }}>
				<View style={DEMO_CARD}>
					<Text style={{ fontSize: 22, fontWeight: "600", color: "#2f3d57" }}>柔光渐变</Text>
					<Text style={{ fontSize: 13, color: "rgba(47,61,87,0.72)" }}>Soft Glow</Text>
				</View>
			</View>
		</GradientBackground>
	);
}

/** 画廊示例：薄荷暖橙档（原 shader 同样没有时间项）。 */
export function MintOrangeDemo() {
	return (
		<GradientBackground height={DEMO_STAGE} radius={20} variant="mintOrange" animated={false}>
			<View style={{ flex: 1, alignItems: "center", justifyContent: "center", padding: 24 }}>
				<View style={DEMO_CARD}>
					<Text style={{ fontSize: 22, fontWeight: "600", color: "#4a5240" }}>薄荷暖橙</Text>
					<Text style={{ fontSize: 13, color: "rgba(74,82,64,0.72)" }}>Mint & Amber</Text>
				</View>
			</View>
		</GradientBackground>
	);
}

/** 画廊示例：柔光色散档（原 shader 没有时间项；织纹与颗粒按需求去掉）。 */
export function SpectralDemo() {
	return (
		<GradientBackground height={DEMO_STAGE} radius={20} variant="spectral" animated={false}>
			<View style={{ flex: 1, alignItems: "center", justifyContent: "center", padding: 24 }}>
				<View style={DEMO_CARD}>
					<Text style={{ fontSize: 22, fontWeight: "600", color: "#4c4a52" }}>柔光色散</Text>
					<Text style={{ fontSize: 13, color: "rgba(76,74,82,0.72)" }}>Soft Dispersion</Text>
				</View>
			</View>
		</GradientBackground>
	);
}

/** 画廊示例：虹彩柔光档（原 shader 没有时间项；织纹与颗粒按需求去掉）。 */
export function IridescentGlowDemo() {
	return (
		<GradientBackground height={DEMO_STAGE} radius={20} variant="iridescentGlow" animated={false}>
			<View style={{ flex: 1, alignItems: "center", justifyContent: "center", padding: 24 }}>
				<View style={DEMO_CARD}>
					<Text style={{ fontSize: 22, fontWeight: "600", color: "#554768" }}>虹彩柔光</Text>
					<Text style={{ fontSize: 13, color: "rgba(85,71,104,0.72)" }}>Iridescent Glow</Text>
				</View>
			</View>
		</GradientBackground>
	);
}
