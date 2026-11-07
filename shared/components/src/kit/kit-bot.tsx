// 套件 · Bot —— 组件画廊的 Bot 形象组件（第一颗形象：蒙娜）。
//
// 形象来自「极简萌版蒙娜丽莎头像」：把它**转成矢量路径**画在 `<Canvas>` 上
// （`Path2D` 直接吃 SVG path data，原生解析；坐标写在 320×322 的逻辑画布里，
// draw 里再按实际尺寸 scale）。不是位图——放大不糊，而且每一层都能单独动：
//
//   待机（idle，默认开）：整幅画缓慢浮动、发丝左右轻摆、头部微倾、视线游移、
//     随机眨眼（含一次连眨）。这些全走动画值（`createAnimatedValue` +
//     keyframes），平台逐帧重放，`draw` 不会重跑 JS；
//   表情（expression）：十档**固定表情**（平静 / 开心 / 惊讶 / 思考 / 狐疑 /
//     生气 / 困倦 / 俏皮 / 心动 / 发晕）。本体的脸不带任何表情——表情只改
//     「眉 / 眼开合 / 瞳孔样式 / 嘴 / 腮红」这几组参数（`FACES` 查表），
//     Canvas 读到表达式信号变化就重录一次绘制；
//   眨眼：眼白高度 = 表情给的基线 × 眨眼动画值（连续量），所以任何「睁眼」
//     表情都会自动眨眼；「心动」把瞳孔换成心形、「发晕」换成叉叉。
//
// 点画像本身在十档表情里轮播（`cycling={false}` 关）；受控用法传访问器
// （`expression={() => mood()}` + `onExpressionChange`），非受控时组件内部自管。
//
// 结构约定（给后续 bot 照着接）：**一份形状表 + 一份表情表**——形状是固定的
// 矢量图层，表情只从中挑参数，绝不把「表情画进本体」。

import { Button } from "nsh/base";
import {
	Canvas,
	Text,
	View,
	createAnimatedValue,
	effect,
	signal,
	type CanvasRenderingContext2D,
	type CanvasSize,
	type JSX,
} from "nsh";
import { space, text } from "./tokens";
import { DemoBlock, StyledButton } from "./kit";

// ---------------------------------------------------------------------------
// 形状表（固定矢量图层，只画一次几何）
// ---------------------------------------------------------------------------

/** 逻辑画布（draw 里的坐标空间）。 */
const W = 320;
const H = 322;
const TAU = Math.PI * 2;

/** 画面区（油画画框内沿）。 */
const ART_X = 16;
const ART_Y = 16;
const ART_W = 288;
const ART_H = 240;
const ART_R = ART_X + ART_W;
const ART_B = ART_Y + ART_H;

/** 脸（椭圆）与五官基准位。 */
const FACE_CX = 160;
const FACE_CY = 150;
const FACE_RX = 54;
const FACE_RY = 58;
const EYE_L = 140;
const EYE_R = 180;
const EYE_Y = 140;
const EYE_RX = 9.5;
const BROW_Y = 122;
const MOUTH_Y = 183;

/** 颜色：取自原图取色（深棕发、暖肤色、橄榄礼服、雾青天地、鎏金画框）。 */
const SKIN = "#ecb98a";
const SKIN_D = "#d8a273";
const SKIN_S = "#c98d58";
const HAIR = "#4a2e1b";
const HAIR_D = "#33200f";
const HAIR_L = "#6d4726";
const DRESS = "#43321f";
const SLEEVE = "#2f2318";
const TRIM = "#a5824c";
const FRAME = "#7a5a38";
const FRAME_L = "#b08d55";
const INK = "#3a2314";
const LIP = "#8a4630";
const MOUTH_IN = "#5f2c22";
const EYE_WHITE = "#f8f2e6";
const IRIS = "#6b452a";
const PUPIL = "#241407";

/** 圆角矩形（ctx 的 `roundRect` 不在老平台的通路里，用 arcTo 自己拼）。 */
function roundedRect(
	cx: CanvasRenderingContext2D,
	x: number,
	y: number,
	w: number,
	h: number,
	r: number,
) {
	cx.beginPath();
	cx.moveTo(x + r, y);
	cx.lineTo(x + w - r, y);
	cx.arcTo(x + w, y, x + w, y + r, r);
	cx.lineTo(x + w, y + h - r);
	cx.arcTo(x + w, y + h, x + w - r, y + h, r);
	cx.lineTo(x + r, y + h);
	cx.arcTo(x, y + h, x, y + h - r, r);
	cx.lineTo(x, y + r);
	cx.arcTo(x, y, x + r, y, r);
	cx.closePath();
}

/** 画面底：雾青天地、两层远山、地平雾带、蜿蜒河与那座小桥。 */
function drawBackdrop(cx: CanvasRenderingContext2D) {
	const sky = cx.createLinearGradient(0, ART_Y, 0, ART_B);
	sky.addColorStop(0, "#c2cdb8");
	sky.addColorStop(0.55, "#dde2ce");
	sky.addColorStop(1, "#e9e3cd");
	cx.fillStyle = sky;
	cx.fillRect(ART_X, ART_Y, ART_W, ART_H);

	// 左远山
	cx.fillStyle = "rgba(146,162,138,0.9)";
	cx.beginPath();
	cx.moveTo(ART_X, 206);
	cx.bezierCurveTo(40, 168, 74, 164, 100, 186);
	cx.bezierCurveTo(118, 200, 134, 204, 152, 199);
	cx.lineTo(152, ART_B);
	cx.lineTo(ART_X, ART_B);
	cx.closePath();
	cx.fill();

	// 右远山（更青灰一点，空气透视）
	cx.fillStyle = "rgba(126,143,120,0.85)";
	cx.beginPath();
	cx.moveTo(168, 199);
	cx.bezierCurveTo(190, 168, 218, 160, 244, 176);
	cx.bezierCurveTo(266, 188, 286, 192, ART_R, 186);
	cx.lineTo(ART_R, ART_B);
	cx.lineTo(168, ART_B);
	cx.closePath();
	cx.fill();

	// 地平雾带（两层山之间的留白）
	cx.fillStyle = "rgba(233,231,214,0.55)";
	cx.fillRect(ART_X, 194, ART_W, 26);

	// 蜿蜒河
	cx.strokeStyle = "rgba(176,190,168,0.95)";
	cx.lineWidth = 7;
	cx.lineCap = "round";
	cx.beginPath();
	cx.moveTo(150, ART_B);
	cx.bezierCurveTo(146, 236, 168, 228, 182, 218);
	cx.bezierCurveTo(194, 209, 206, 206, 220, 200);
	cx.stroke();

	// 著名小桥：一道拱
	cx.strokeStyle = "rgba(140,120,96,0.85)";
	cx.lineWidth = 3;
	cx.beginPath();
	cx.arc(206, 212, 10, Math.PI, TAU);
	cx.stroke();
}

/** 鎏金画框（人物画完之后压上去，下沿裁住肩膀）。 */
function drawFrame(cx: CanvasRenderingContext2D) {
	cx.strokeStyle = FRAME;
	cx.lineWidth = 5;
	cx.strokeRect(ART_X - 1, ART_Y - 1, ART_W + 2, ART_H + 2);
	cx.strokeStyle = FRAME_L;
	cx.lineWidth = 1.4;
	cx.strokeRect(ART_X + 4, ART_Y + 4, ART_W - 8, ART_H - 8);

	// 四角花饰（小菱形 + 深芯）
	for (const [cx0, cy0] of [
		[ART_X - 1, ART_Y - 1],
		[ART_R + 1, ART_Y - 1],
		[ART_X - 1, ART_B + 1],
		[ART_R + 1, ART_B + 1],
	]) {
		cx.fillStyle = TRIM;
		cx.beginPath();
		cx.moveTo(cx0, cy0 - 7);
		cx.lineTo(cx0 + 7, cy0);
		cx.lineTo(cx0, cy0 + 7);
		cx.lineTo(cx0 - 7, cy0);
		cx.closePath();
		cx.fill();
		cx.fillStyle = "rgba(58,35,20,0.55)";
		cx.beginPath();
		cx.arc(cx0, cy0, 1.8, 0, TAU);
		cx.fill();
	}
}

/** 底部铭牌（画在画面区之外；文字由外层 NSH `<Text>` 叠上去）。 */
function drawPlaque(cx: CanvasRenderingContext2D) {
	roundedRect(cx, 102, 272, 116, 26, 6);
	cx.fillStyle = "#e9dfc8";
	cx.fill();
	cx.strokeStyle = TRIM;
	cx.lineWidth = 1.5;
	cx.stroke();
	roundedRect(cx, 106, 275, 108, 20, 4);
	cx.strokeStyle = "rgba(138,109,67,0.5)";
	cx.lineWidth = 1;
	cx.stroke();
}

// ---------------------------------------------------------------------------
// 表情表（固定档位：只调参数，不给本体画表情）
// ---------------------------------------------------------------------------

/** 十档固定表情。 */
export type BotExpression =
	| "calm"
	| "happy"
	| "surprised"
	| "thinking"
	| "suspicious"
	| "angry"
	| "sleepy"
	| "wink"
	| "loved"
	| "dizzy";

/** 瞳孔样式（跨表情复用）。 */
type BotPupil = "dot" | "small" | "heart" | "cross";

interface BotFace {
	/** 眼睛开合基线（左 / 右），会被眨眼动画再乘一遍。 */
	eyeL: number;
	eyeR: number;
	/** 上眼睑下压量（困 / 狐疑的半闭）。 */
	lid: number;
	/** 嘴角上扬：−1 撇嘴 … 1 大笑。 */
	smile: number;
	/** 张嘴程度 0..1。 */
	mouthOpen: number;
	/** 眉毛整体抬升（+ 挑 / − 皱）。 */
	browY: number;
	/** 眉形倾斜：内端下压为负（怒），内端上挑为正（愁）。 */
	browTilt: number;
	/** 单侧挑眉：−1 左、1 右、0 无。 */
	browAsym: number;
	/** 视线偏移覆盖（不设则跟待机游移走）。 */
	gaze?: [number, number];
	/** 腮红强度 0..1。 */
	blush: number;
	pupils: BotPupil;
}

const FACES: Record<BotExpression, BotFace> = {
	calm: {
		eyeL: 7.6,
		eyeR: 7.6,
		lid: 0,
		smile: 0.35,
		mouthOpen: 0,
		browY: 0,
		browTilt: 0.2,
		browAsym: 0,
		blush: 0.16,
		pupils: "dot",
	},
	happy: {
		eyeL: 6.2,
		eyeR: 6.2,
		lid: 0,
		smile: 1,
		mouthOpen: 0.34,
		browY: 0.9,
		browTilt: 0.3,
		browAsym: 0,
		blush: 0.55,
		pupils: "dot",
	},
	surprised: {
		eyeL: 8.8,
		eyeR: 8.8,
		lid: 0,
		smile: 0.1,
		mouthOpen: 0.85,
		browY: 3.2,
		browTilt: 0.4,
		browAsym: 0,
		gaze: [0, 0.6],
		blush: 0.12,
		pupils: "small",
	},
	thinking: {
		eyeL: 7.2,
		eyeR: 7.2,
		lid: 0.8,
		smile: 0.05,
		mouthOpen: 0,
		browY: 0.6,
		browTilt: -0.3,
		browAsym: -1,
		gaze: [2.8, -1.8],
		blush: 0.1,
		pupils: "dot",
	},
	suspicious: {
		eyeL: 6.2,
		eyeR: 6.6,
		lid: 2.2,
		smile: -0.12,
		mouthOpen: 0,
		browY: -0.4,
		browTilt: -0.5,
		browAsym: 0,
		gaze: [-3.4, 0.4],
		blush: 0.08,
		pupils: "dot",
	},
	angry: {
		eyeL: 6.4,
		eyeR: 6.4,
		lid: 1.2,
		smile: -0.55,
		mouthOpen: 0.18,
		browY: -1.8,
		browTilt: -1.5,
		browAsym: 0,
		blush: 0.1,
		pupils: "small",
	},
	sleepy: {
		eyeL: 3.6,
		eyeR: 3.6,
		lid: 2.8,
		smile: 0.18,
		mouthOpen: 0.3,
		browY: -0.6,
		browTilt: 0.2,
		browAsym: 0,
		blush: 0.25,
		pupils: "dot",
	},
	wink: {
		eyeL: 0.8,
		eyeR: 7.6,
		lid: 0,
		smile: 0.85,
		mouthOpen: 0.12,
		browY: 0.8,
		browTilt: 0.2,
		browAsym: -0.8,
		blush: 0.4,
		pupils: "dot",
	},
	loved: {
		eyeL: 7.8,
		eyeR: 7.8,
		lid: 0,
		smile: 1,
		mouthOpen: 0.2,
		browY: 1.2,
		browTilt: 0.4,
		browAsym: 0,
		blush: 0.8,
		pupils: "heart",
	},
	dizzy: {
		eyeL: 7.8,
		eyeR: 7.8,
		lid: 0,
		smile: 0.08,
		mouthOpen: 0.42,
		browY: 1.4,
		browTilt: 0.6,
		browAsym: 0,
		blush: 0.2,
		pupils: "cross",
	},
};

/** 表情档位表（标签给示例区的切换钮用）。 */
export const BOT_EXPRESSIONS: { id: BotExpression; label: string }[] = [
	{ id: "calm", label: "平静" },
	{ id: "happy", label: "开心" },
	{ id: "surprised", label: "惊讶" },
	{ id: "thinking", label: "思考" },
	{ id: "suspicious", label: "狐疑" },
	{ id: "angry", label: "生气" },
	{ id: "sleepy", label: "困倦" },
	{ id: "wink", label: "俏皮" },
	{ id: "loved", label: "心动" },
	{ id: "dizzy", label: "发晕" },
];

// ---------------------------------------------------------------------------
// 组件
// ---------------------------------------------------------------------------

/** Bot：矢量路径画的蒙娜丽莎形象。
 *
 *  自带待机动画（浮动 / 飘发 / 微倾 / 眨眼 / 视线游移）与十档固定表情；
 *  点画像本身在表情档里轮播。 */
export function Bot(props: {
	/** 显示宽（高按 320×322 等比）；默认 300。 */
	size?: number;
	/** 受控表情（传访问器保持响应式）；不传则内部自管。 */
	expression?: BotExpression | (() => BotExpression);
	/** 点画像是否轮播表情（默认 true）。 */
	cycling?: boolean;
	/** 待机动画总开关（默认 true）。 */
	idle?: boolean;
	/** 轮播 / 点选后回调。 */
	onExpressionChange?: (next: BotExpression) => void;
	accessibilityLabel?: string;
}): JSX.Element {
	const size = props.size ?? 300;
	const idle = props.idle !== false;
	const own = signal<BotExpression>("calm");
	/** 每次读都现算（受控时读调用方的信号，非受控读内部信号）。 */
	const read = (): BotExpression =>
		typeof props.expression === "function"
			? props.expression()
			: (props.expression ?? own());

	// ---- 待机动画值（native 通道：平台逐帧重放，draw 不重跑） ----
	const blink = createAnimatedValue(1); // 1 = 睁眼
	const floatY = createAnimatedValue(0); // 整幅浮动
	const sway = createAnimatedValue(0); // 发丝摆动 −1..1
	const tilt = createAnimatedValue(0); // 头部微倾 −1..1（面部横移）
	const browLift = createAnimatedValue(0); // 眉毛起伏 0..1
	const gazeX = createAnimatedValue(0); // 视线游移
	const gazeY = createAnimatedValue(0);

	if (idle) {
		// 眨眼：一轮 5.2s，只在末段快速闭合——一次单眨、一次连眨。
		void blink.keyframes(
			[
				{ value: 1 },
				{ offset: 0.52, value: 1 },
				{ offset: 0.56, value: 0.06 },
				{ offset: 0.6, value: 1 },
				{ offset: 0.68, value: 1 },
				{ offset: 0.71, value: 0.06 },
				{ offset: 0.75, value: 1 },
				{ value: 1 },
			],
			{ duration: 5200, iterations: "infinite" },
		);
		void floatY.keyframes([0, -4.5, 0], {
			duration: 6200,
			iterations: "infinite",
			easing: "easeInOut",
		});
		void sway.keyframes([0, 1, 0, -1, 0], {
			duration: 8600,
			iterations: "infinite",
			easing: "easeInOut",
		});
		void tilt.keyframes([0, 1, 0, -1, 0], {
			duration: 11200,
			iterations: "infinite",
			easing: "easeInOut",
		});
		// 眉毛偶尔挑一下，再回落
		void browLift.keyframes([0, 0, 1, 1, 0, 1, 0, 0], {
			duration: 7400,
			iterations: "infinite",
			easing: "easeInOut",
		});
		void gazeX.keyframes([0, 0, 2.4, 2.4, 0, -2.6, -2.6, 0, 0], {
			duration: 9600,
			iterations: "infinite",
			easing: "easeInOut",
		});
		void gazeY.keyframes([0, 0.8, -1.4, 0, 0, 1, 0, 0], {
			duration: 12400,
			iterations: "infinite",
			easing: "easeInOut",
		});
	}

	const cycle = () => {
		const index = BOT_EXPRESSIONS.findIndex((entry) => entry.id === read());
		const next = BOT_EXPRESSIONS[(index + 1) % BOT_EXPRESSIONS.length]?.id ?? "calm";
		own.set(next);
		props.onExpressionChange?.(next);
	};

	// ---- 绘制（表情信号变一次，重录一次；动画值由平台连续重放） ----
	const draw = (cx: CanvasRenderingContext2D, canvas: CanvasSize) => {
		const scale = canvas.width / W;
		cx.save();
		cx.scale(scale, scale);

		// 油画底色（画布不透明白，人物浮动时不露背景）
		cx.fillStyle = "#f3efe3";
		cx.fillRect(ART_X, ART_Y, ART_W, ART_H);

		const face = FACES[read()];
		// 待机动画值：idle=false 时从未起过动画，停在初值（0 / 1），直接读即可
		const fy = floatY;
		const sw = sway;
		const ti = tilt;
		const lift = browLift;
		/** 发丝摆动的斜切系数（绕 y=100 斜切，发梢摆幅最大）；sway ±1 → 剪切 ±0.044（发梢 ±9.6px）。 */
		const skew = sw.mul(0.044).div(100);
		/** 面部横移（头部微倾的近似）。 */
		const dx = ti.mul(2.2);
		const gx = face.gaze ? face.gaze[0] : gazeX;
		const gy = face.gaze ? face.gaze[1] : gazeY;
		/** 眉毛整体纵移（含待机起伏）。 */
		const browTop = lift.mul(-1.6).add(BROW_Y - face.browY);
		/** 内端偏移：怒（负倾）内端下压，愁（正倾）内端上挑。 */
		const innerOff = -face.browTilt * 2.4;
		const asymL = face.browAsym < 0 ? -face.browAsym * 2.6 : 0;
		const asymR = face.browAsym > 0 ? face.browAsym * 2.6 : 0;

		drawBackdrop(cx);

		// ---- 画面区裁切：人物不出画框 ----
		cx.save();
		cx.rect(ART_X, ART_Y, ART_W, ART_H);
		cx.clip();

		cx.save();
		cx.translate(0, fy);

		// 身后石栏（地平线以下）
		cx.fillStyle = "#5f5142";
		cx.fillRect(ART_X, 238, ART_W, 18);
		cx.fillStyle = "rgba(255,255,255,0.06)";
		cx.fillRect(ART_X, 238, ART_W, 3);

		// ---- 后层头发（摆动：绕 y=100 斜切） ----
		cx.save();
		cx.transform(1, 0, skew, 1, skew.mul(-100), 0);

		cx.fillStyle = HAIR_D;
		cx.beginPath();
		cx.ellipse(FACE_CX, 150, 70, 84, 0, 0, TAU);
		cx.fill();
		// 两侧垂发（落到肩头）
		cx.beginPath();
		roundedRect(cx, 84, 148, 30, 100, 15);
		cx.fill();
		cx.beginPath();
		roundedRect(cx, 206, 148, 30, 100, 15);
		cx.fill();

		// 发丝走向（几道浅棕长弧）
		cx.strokeStyle = "rgba(109,71,38,0.55)";
		cx.lineWidth = 3;
		cx.lineCap = "round";
		for (const side of [-1, 1]) {
			for (let i = 0; i < 3; i += 1) {
				const x = FACE_CX + side * (30 + i * 13);
				cx.beginPath();
				cx.moveTo(x, 88 + i * 6);
				cx.bezierCurveTo(
					x + side * (7 + i),
					132,
					x + side * (2 + i * 2),
					176,
					x + side * (10 + i * 2),
					228,
				);
				cx.stroke();
			}
		}
		cx.restore();

		// ---- 身体：颈、胸、礼服、交叠的手臂与手 ----
		// 颈（含下颌投影）
		cx.fillStyle = SKIN_D;
		cx.beginPath();
		roundedRect(cx, FACE_CX - 20, 168, 40, 44, 10);
		cx.fill();
		cx.fillStyle = "rgba(90,55,30,0.18)";
		cx.beginPath();
		cx.ellipse(FACE_CX, 172, 22, 9, 0, 0, TAU);
		cx.fill();

		// ---- 胸前肤色（礼服的方领里露出来的那一块） ----
		cx.fillStyle = SKIN;
		cx.beginPath();
		cx.moveTo(114, ART_B);
		cx.bezierCurveTo(116, 224, 132, 204, FACE_CX, 200);
		cx.bezierCurveTo(188, 204, 204, 224, 206, ART_B);
		cx.closePath();
		cx.fill();
		cx.strokeStyle = "rgba(90,55,30,0.10)";
		cx.lineWidth = 1;
		cx.beginPath();
		cx.moveTo(FACE_CX - 1, 202);
		cx.bezierCurveTo(FACE_CX - 3, 214, FACE_CX - 3, 224, FACE_CX + 1, 236);
		cx.stroke();

		// 礼服（橄榄棕，方领 + 鎏金滚边）
		cx.fillStyle = DRESS;
		cx.beginPath();
		cx.moveTo(56, ART_B);
		cx.bezierCurveTo(62, 216, 92, 194, 126, 188);
		cx.lineTo(136, 216);
		cx.bezierCurveTo(150, 226, 170, 226, 184, 216);
		cx.lineTo(194, 188);
		cx.bezierCurveTo(228, 194, 258, 216, 264, ART_B);
		cx.closePath();
		cx.fill();
		cx.strokeStyle = TRIM;
		cx.lineWidth = 2.4;
		cx.beginPath();
		cx.moveTo(126, 188);
		cx.lineTo(136, 216);
		cx.bezierCurveTo(150, 226, 170, 226, 184, 216);
		cx.lineTo(194, 188);
		cx.stroke();

		// 袖与交叠的小臂
		cx.fillStyle = SLEEVE;
		cx.beginPath();
		cx.moveTo(56, ART_B);
		cx.bezierCurveTo(58, 234, 78, 224, 104, 226);
		cx.bezierCurveTo(128, 228, 146, 238, 158, ART_B);
		cx.closePath();
		cx.fill();
		cx.beginPath();
		cx.moveTo(264, ART_B);
		cx.bezierCurveTo(262, 234, 242, 224, 216, 226);
		cx.bezierCurveTo(192, 228, 174, 238, 162, ART_B);
		cx.closePath();
		cx.fill();

		// 手（交叠在腹前）
		cx.fillStyle = SKIN_D;
		cx.beginPath();
		cx.ellipse(146, 246, 14, 9, -0.12, 0, TAU);
		cx.fill();
		cx.beginPath();
		cx.ellipse(174, 246, 14, 9, 0.12, 0, TAU);
		cx.fill();
		cx.strokeStyle = "rgba(90,55,30,0.25)";
		cx.lineWidth = 1;
		for (const [hx, dir] of [
			[146, 1],
			[174, -1],
		]) {
			for (let i = 0; i < 2; i += 1) {
				cx.beginPath();
				cx.moveTo(hx + dir * (4 + i * 5), 242);
				cx.lineTo(hx + dir * (3 + i * 5), 250);
				cx.stroke();
			}
		}

		// ---- 脸部（微倾：横移 dx） ----
		cx.fillStyle = SKIN;
		cx.beginPath();
		cx.ellipse(dx.add(FACE_CX), FACE_CY, FACE_RX, FACE_RY, 0, 0, TAU);
		cx.fill();
		// 脸缘投影（右侧收一点暗，有点体积）
		cx.fillStyle = "rgba(120,72,38,0.10)";
		cx.beginPath();
		cx.ellipse(dx.add(FACE_CX + 26), FACE_CY + 6, 30, 48, 0.18, 0, TAU);
		cx.fill();
		// 腮红
		cx.fillStyle = `rgba(224,132,92,${(0.34 * face.blush).toFixed(3)})`;
		cx.beginPath();
		cx.ellipse(dx.add(FACE_CX - 30), 172, 11, 6.5, 0, 0, TAU);
		cx.fill();
		cx.beginPath();
		cx.ellipse(dx.add(FACE_CX + 30), 172, 11, 6.5, 0, 0, TAU);
		cx.fill();

		// ---- 眼（白 + 虹膜/瞳孔 + 高光；clip 保证眨到闭合时眼仁不越界） ----
		for (const ex of [EYE_L, EYE_R]) {
			const ecx = dx.add(ex);
			const ery = blink.mul(ex === EYE_L ? face.eyeL : face.eyeR);
			// 眼白
			cx.fillStyle = EYE_WHITE;
			cx.beginPath();
			cx.ellipse(ecx, EYE_Y, EYE_RX, ery, 0, 0, TAU);
			cx.fill();
			// 眼仁（裁在眼白里，跟随视线与面部横移）
			cx.save();
			cx.beginPath();
			cx.ellipse(ecx, EYE_Y, EYE_RX, ery, 0, 0, TAU);
			cx.clip();
			cx.translate(ecx, EYE_Y);
			cx.translate(dx.mul(0.6).add(gx), gy);
			if (face.pupils === "heart") {
				// 心形瞳孔（心动）
				cx.fillStyle = "#d94f6a";
				cx.beginPath();
				cx.moveTo(0, 6.4);
				cx.bezierCurveTo(-9.6, -2, -6, -9.6, 0, -4.4);
				cx.bezierCurveTo(6, -9.6, 9.6, -2, 0, 6.4);
				cx.closePath();
				cx.fill();
			} else if (face.pupils === "cross") {
				// 叉叉瞳孔（发晕）
				cx.strokeStyle = INK;
				cx.lineWidth = 1.8;
				cx.lineCap = "round";
				cx.beginPath();
				cx.moveTo(-4.5, -4.5);
				cx.lineTo(4.5, 4.5);
				cx.moveTo(4.5, -4.5);
				cx.lineTo(-4.5, 4.5);
				cx.stroke();
			} else {
				cx.fillStyle = IRIS;
				cx.beginPath();
				cx.arc(0, 0, 5.2, 0, TAU);
				cx.fill();
				cx.fillStyle = PUPIL;
				cx.beginPath();
				cx.arc(0, 0, face.pupils === "small" ? 1.6 : 2.4, 0, TAU);
				cx.fill();
				cx.fillStyle = "rgba(255,255,255,0.9)";
				cx.beginPath();
				cx.arc(-1.7, -1.9, 1.3, 0, TAU);
				cx.fill();
			}
			cx.restore();

			// 上眼睑线：睫毛压住眼白上缘（眨到闭合时自然变成一条线）
			cx.strokeStyle = "rgba(58,35,20,0.6)";
			cx.lineWidth = 1.7;
			cx.lineCap = "round";
			cx.beginPath();
			cx.moveTo(dx.add(ex - EYE_RX), EYE_Y - 0.5);
			cx.quadraticCurveTo(ecx, ery.mul(-1).add(EYE_Y - 3.2), dx.add(ex + EYE_RX), EYE_Y - 0.5);
			cx.stroke();
		}

		// ---- 眉（固定形状，按表情抬 / 皱 / 单挑） ----
		const brows: { xo: number; xm: number; xi: number; off: number; asym: number }[] = [
			{ xo: 126, xm: 140, xi: 154, off: innerOff, asym: asymL },
			{ xo: 194, xm: 180, xi: 166, off: innerOff, asym: asymR },
		];
		for (const brow of brows) {
			cx.strokeStyle = INK;
			cx.lineWidth = 3;
			cx.lineCap = "round";
			cx.beginPath();
			cx.moveTo(dx.add(brow.xo), browTop.add(brow.asym));
			cx.quadraticCurveTo(
				dx.add(brow.xm),
				browTop.add(-2 + brow.asym * 0.6),
				dx.add(brow.xi),
				browTop.add(brow.off + brow.asym * 0.4),
			);
			cx.stroke();
		}

		// ---- 鼻（一道软化的小钩） ----
		cx.strokeStyle = "rgba(122,74,46,0.55)";
		cx.lineWidth = 2;
		cx.lineCap = "round";
		cx.beginPath();
		cx.moveTo(dx.add(FACE_CX - 4), 152);
		cx.bezierCurveTo(dx.add(FACE_CX - 6), 160, dx.add(FACE_CX - 9), 166, dx.add(FACE_CX - 4), 170);
		cx.bezierCurveTo(dx.add(FACE_CX), 172.5, dx.add(FACE_CX + 5), 171.5, dx.add(FACE_CX + 7), 168);
		cx.stroke();

		// ---- 嘴（名画的微笑：嘴角上扬 / 撇嘴，张嘴时填出内唇） ----
		const cornerY = MOUTH_Y - face.smile * 2.5;
		const ctrlY = cornerY - (5.5 + face.smile * 1.5);
		if (face.mouthOpen > 0.02) {
			const open = 2 + 9 * face.mouthOpen;
			cx.fillStyle = MOUTH_IN;
			cx.beginPath();
			cx.moveTo(dx.add(FACE_CX - 22), cornerY);
			cx.bezierCurveTo(dx.add(FACE_CX - 10), ctrlY, dx.add(FACE_CX + 10), ctrlY, dx.add(FACE_CX + 22), cornerY);
			cx.bezierCurveTo(dx.add(FACE_CX + 10), ctrlY + open, dx.add(FACE_CX - 10), ctrlY + open, dx.add(FACE_CX - 22), cornerY);
			cx.closePath();
			cx.fill();
		}
		cx.strokeStyle = LIP;
		cx.lineWidth = 3.2;
		cx.lineCap = "round";
		cx.beginPath();
		cx.moveTo(dx.add(FACE_CX - 22), cornerY);
		cx.bezierCurveTo(dx.add(FACE_CX - 10), ctrlY, dx.add(FACE_CX + 10), ctrlY, dx.add(FACE_CX + 22), cornerY);
		cx.stroke();
		// 嘴角小褶（笑起来才有）
		if (face.smile > 0.5) {
			cx.strokeStyle = "rgba(122,74,46,0.35)";
			cx.lineWidth = 1.6;
			for (const side of [-1, 1]) {
				cx.beginPath();
				cx.moveTo(dx.add(FACE_CX + side * 22), cornerY - 1);
				cx.quadraticCurveTo(
					dx.add(FACE_CX + side * 27),
					cornerY - 3,
					dx.add(FACE_CX + side * 29),
					cornerY - 6,
				);
				cx.stroke();
			}
		}

		// ---- 前层头发（刘海 + 鬓发；和后层同一斜切，摆幅略小） ----
		cx.save();
		cx.transform(1, 0, skew, 1, skew.mul(-100), 0);
		// 额头刘海：中分那道弧
		cx.fillStyle = HAIR;
		cx.beginPath();
		cx.moveTo(104, 132);
		cx.bezierCurveTo(110, 104, 132, 88, 160, 87);
		cx.bezierCurveTo(188, 88, 210, 104, 216, 132);
		cx.bezierCurveTo(206, 118, 196, 106, 178, 100);
		cx.bezierCurveTo(166, 96, 152, 96, 142, 100);
		cx.bezierCurveTo(124, 106, 114, 118, 104, 132);
		cx.closePath();
		cx.fill();
		// 两侧鬓发（压着脸缘向下）
		cx.beginPath();
		cx.moveTo(112, 108);
		cx.bezierCurveTo(102, 142, 104, 186, 118, 214);
		cx.bezierCurveTo(128, 188, 124, 146, 118, 112);
		cx.closePath();
		cx.fill();
		cx.beginPath();
		cx.moveTo(208, 108);
		cx.bezierCurveTo(218, 142, 216, 186, 202, 214);
		cx.bezierCurveTo(192, 188, 196, 146, 202, 112);
		cx.closePath();
		cx.fill();
		// 中分线
		cx.strokeStyle = "rgba(51,32,15,0.6)";
		cx.lineWidth = 2;
		cx.lineCap = "round";
		cx.beginPath();
		cx.moveTo(160, 88);
		cx.quadraticCurveTo(160, 96, 160, 104);
		cx.stroke();
		// 高光（发丝的亮面）
		cx.strokeStyle = "rgba(150,102,52,0.5)";
		cx.lineWidth = 2.4;
		cx.beginPath();
		cx.moveTo(126, 100);
		cx.quadraticCurveTo(160, 84, 194, 100);
		cx.stroke();
		cx.beginPath();
		cx.moveTo(110, 128);
		cx.quadraticCurveTo(100, 168, 112, 206);
		cx.stroke();
		cx.beginPath();
		cx.moveTo(210, 128);
		cx.quadraticCurveTo(220, 168, 208, 206);
		cx.stroke();
		cx.restore();

		// 面纱（薄纱罩在发上：一道半透明亮弧）
		cx.strokeStyle = "rgba(240,238,228,0.4)";
		cx.lineWidth = 4;
		cx.beginPath();
		cx.moveTo(108, 126);
		cx.bezierCurveTo(122, 84, 152, 68, 182, 74);
		cx.stroke();
		cx.strokeStyle = "rgba(240,238,228,0.22)";
		cx.lineWidth = 3;
		cx.beginPath();
		cx.moveTo(114, 140);
		cx.bezierCurveTo(120, 96, 150, 78, 186, 86);
		cx.stroke();

		cx.restore();
		cx.restore();

		// ---- 画框（压住人物下沿）与铭牌 ----
		drawFrame(cx);

		// 旧画清漆的高光斜带
		cx.save();
		cx.rect(ART_X, ART_Y, ART_W, ART_H);
		cx.clip();
		cx.fillStyle = "rgba(255,255,255,0.05)";
		cx.beginPath();
		cx.moveTo(70, ART_Y);
		cx.lineTo(150, ART_Y);
		cx.lineTo(60, ART_B);
		cx.lineTo(ART_X, ART_B);
		cx.closePath();
		cx.fill();
		cx.fillStyle = "rgba(255,255,255,0.03)";
		cx.beginPath();
		cx.moveTo(180, ART_Y);
		cx.lineTo(206, ART_Y);
		cx.lineTo(120, ART_B);
		cx.lineTo(100, ART_B);
		cx.closePath();
		cx.fill();
		cx.restore();

		drawPlaque(cx);

		cx.restore();
	};

	return (
		<View style={{ alignItems: "center" }}>
			<Button
				onPress={props.cycling === false ? undefined : cycle}
				accessibilityLabel={props.accessibilityLabel ?? "蒙娜丽莎风 Bot 画像，点按切换表情"}
				style={{
					width: size,
					height: Math.round((size * H) / W),
					borderRadius: 14,
					boxShadow: "0 30px 60px -34px rgba(23,16,8,0.55)",
				}}
			>
				<Canvas style={{ width: size, height: Math.round((size * H) / W) }} draw={draw} />
				{/* 铭牌文字：字体交给平台，比在 Canvas 里写 font 稳 */}
				<View
					style={{
						pointerEvents: "none",
						position: "absolute",
						left: "31.875%",
						top: "84.47%",
						width: "36.25%",
						height: "8.07%",
						alignItems: "center",
						justifyContent: "center",
					}}
				>
					<Text
						style={{
							fontSize: text.xs.size,
							fontWeight: "700",
							letterSpacing: 2.4,
							color: "#6b5232",
						}}
					>
						蒙娜丽莎 · Bot
					</Text>
				</View>
			</Button>
		</View>
	);
}

// ---------------------------------------------------------------------------
// 示例
// ---------------------------------------------------------------------------

export function BotDemo() {
	const mood = signal<BotExpression>("calm");
	const auto = signal(false);

	// 自动轮播：开着时每 2.6s 换下一档（effect 的清理函数负责停表）。
	effect(() => {
		if (!auto()) return;
		const timer = setInterval(() => {
			const index = BOT_EXPRESSIONS.findIndex((entry) => entry.id === mood());
			mood.set(BOT_EXPRESSIONS[(index + 1) % BOT_EXPRESSIONS.length]?.id ?? "calm");
		}, 2600);
		return () => clearInterval(timer);
	});

	return (
		<View style={{ gap: space.x5 }}>
			<DemoBlock title="基本用法">
				<View style={{ alignItems: "center", paddingVertical: space.x4 }}>
					<Bot expression={() => mood()} onExpressionChange={(next) => mood.set(next)} />
				</View>
			</DemoBlock>

			<DemoBlock title="表情档位">
				<View style={{ flexDirection: "row", flexWrap: "wrap", gap: space.x2 }}>
					{BOT_EXPRESSIONS.map((entry) => (
						<StyledButton
							label={entry.label}
							size="sm"
							variant={mood() === entry.id ? 0 : 2}
							onPress={() => {
								auto.set(false);
								mood.set(entry.id);
							}}
						/>
					))}
					<StyledButton
						label={auto() ? "停止轮播" : "自动轮播"}
						size="sm"
						variant={auto() ? 1 : 3}
						icon={auto() ? "pause" : "play"}
						onPress={() => auto.update((on) => !on)}
					/>
				</View>
			</DemoBlock>

			<DemoBlock title="小尺寸">
				<View
					style={{
						flexDirection: "row",
						flexWrap: "wrap",
						gap: space.x4,
						alignItems: "flex-end",
					}}
				>
					<Bot size={150} expression="calm" />
					<Bot size={150} expression="happy" />
					<Bot size={150} expression="wink" />
					<Bot size={150} expression="thinking" />
				</View>
			</DemoBlock>
		</View>
	);
}