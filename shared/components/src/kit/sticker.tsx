// sticker —— 模切贴纸（die-cut sticker）：贴纸外观 + 「贴上 / 撕下」动效。
//
// 复刻 sticker.oooo.so（CatsJuice/sticker-forge）：白色**模切白边**贴着字形轮廓
// （不是一个白方块），斜着一贴，落在纸面上有落差，撕的时候绕底边掀起、影子跟着
// 变大变软。NSH 没有 WebGL，白边用渲染器的 `filter` 等价落地：
//   · 白边 = 8 份「白剪影」按 8 等分方向摊开：`brightness(0) invert(1)` 把彩色
//     emoji 抹成纯白剪影（颜色归零再翻白，alpha 不动），每份 `translate` 一个方向，
//     并集就是一圈均匀的刀口。**别改成一串 `drop-shadow`**——滤镜链是累加的，
//     每一步复制上一步的全部结果，8 步的并集成了子集和，会在 45° 上长出 1.4 倍
//     的角，白边随方向变宽（见 StickerArt 的注释）；
//   · 影 = 同一颗 emoji 压成黑剪影再 `blur()`：静态档（选择器 / 飞行）用一层
//     `drop-shadow()` 就够，可撕的那张随掀起变大变软，由 PeelSticker 自己画；
//   · 贴上 = 先 lifted（角翘起、带影），再「啪」地压平（peel 走 keyframes 落 0）；
//   · 撕下 = 抓住拖拽，peel 0→1 驱动绕底边 3D 掀起（rotateX/rotateY + perspective）
//     + 影子随之变大变软；拖过阈值或甩出即飞走移除，没拖够 spring 归位；
//     轻点 / 键盘回车也撕下。减弱动效（reduceMotion）直接落到静止态。
//
// 白边依赖宿主认 `filter`（`brightness` / `invert` / `blur` / `drop-shadow` 都在
// 官方文档与宿主二进制的滤镜清单里）；某平台若不认，贴纸会退回「emoji + 影」，
// 视觉上还是贴纸，只是没有刀口。
//
// 业务状态（贴在哪条消息、谁贴的）在调用方；这里只画与回调。错峰入场与两个类型
// 也都在这一份里，聊天页与画廊共用这一份。

import {
	PanResponder,
	ShaderEffect,
	Text,
	View,
	createAnimatedValue,
	createMotion,
	effect,
	reduceMotion,
	shadersAvailable,
	signal,
	type AnimatedValue,
	type ViewRef,
} from "nsh";
import { Button } from "nsh/base";
import { EASE_ARRIVAL, FOCUS_RING, MOTION_FEEDBACK } from "./motion";
import { TShadow } from "./kit";

/** 气泡角上的默认贴纸边长。 */
export const STICKER_SIZE = 44;

/** 选择器纸底：贴纸是白边的，底子要偏灰一点的纸色，刀口才看得出来。 */
const PAPER = "#f2f2ee";

/** 选择器里的一颗贴纸：emoji + 无障碍名字。 */
export type StickerEmoji = { e: string; label: string };

/** 从选择器飞向气泡角的那一颗：坐标是宿主容器的相对坐标，调用方用 pagePosition
 *  差值算（起点 = 选择器那颗的中心，终点 = 角容器中心）。 */
export type StickerFlight = { e: string; fx: number; fy: number; tx: number; ty: number };

/** 选择器里每颗贴纸的错峰入场（0.02 + i*0.018s）：返回一组 motion，调用方把
 *  `motions[i].style` 挂到各自的包壳上。减弱动效时不挂（否则 reset 会停在 initial
 *  的 opacity 0，选择器看起来是空的）。浮层每次打开都是新挂载，不用复位重播。 */
function staggerIn(count: number, still: boolean, ms: number) {
	const motions = Array.from({ length: count }, () =>
		createMotion({ initial: { opacity: 0, translateY: 8, scale: 0.5 } }),
	);
	effect(() => {
		if (still) return;
		motions.forEach((m, i) =>
			void m.play({
				duration: ms,
				easing: EASE_ARRIVAL,
				delay: (0.02 + i * 0.018) * 1000,
				keyframes: { opacity: [0, 1], translateY: [8, 0], scale: [0.5, 1] },
			}),
		);
	});
	return motions;
}

/** 聊天页选择器的一套贴纸（12 颗，6 列 × 2 行）。 */
export const STICKER_CHAT_SET: StickerEmoji[] = [
	{ e: "👍", label: "赞" }, { e: "❤️", label: "爱心" }, { e: "🎉", label: "庆祝" },
	{ e: "🔥", label: "火" }, { e: "👀", label: "围观" }, { e: "✅", label: "完成" },
	{ e: "🚀", label: "发布" }, { e: "😂", label: "哈哈" }, { e: "🙏", label: "谢谢" },
	{ e: "💯", label: "满分" }, { e: "🤔", label: "思考" }, { e: "✨", label: "亮点" },
];

/** 由 emoji 码点算一个确定性微倾（-7..7°）：同一颗贴纸每次贴都一样，
 *  不同颗各有歪斜，像手贴上去的，不是排版排出来的。 */
export function stickerTilt(e: string): number {
	let h = 0;
	for (let i = 0; i < e.length; i++) h = (h * 31 + e.charCodeAt(i)) | 0;
	return (Math.abs(h) % 15) - 7;
}

/** 兜底白边的 12 个方向（无 GPU Shader 时的退化路径）。 */
const CUT_DIRS_FALLBACK: readonly (readonly [number, number])[] = Array.from({ length: 12 }, (_, i) => {
	const a = (i * Math.PI * 2) / 12;
	return [Math.cos(a), Math.sin(a)] as const;
});

const WHITE_CUT = "brightness(0) invert(1)";
const FACE_SHADOW = "drop-shadow(1.5px 2.5px 3px #00000048)";

/** 一颗贴纸的排版量：emoji 字号（为厚白边留出边距）、行高与刀口宽度。 */
function glyphMetrics(size: number) {
	const fontSize = size * 0.66;
	return { fontSize, lineHeight: fontSize * 1.12, cut: Math.max(2.6, size * 0.075) };
}

/**
 * 模切贴纸原生 WGSL 着色器：
 * 1. 16 方向平滑扩张生成饱满的纯白模切描边 + 极细浅灰纸缘（在纯白背景上也清晰）；
 * 2. 悬浮抬升（uniforms.lift 0→1）：贴纸本体向左上轻抬，右下角投射出明显偏移且变大变柔的阴影，
 *    在二维平面上营造出真实的浮空高度感；
 * 3. 从上到下扫过的覆膜高光（uniforms.sheen 0→1）：仅裁剪在贴纸白边与图案内部。
 */
const DIE_CUT_STICKER_WGSL = /* wgsl */ `
struct Uniforms {
  lift: f32,
  sheen: f32,
};

fn sampleSafe(uv: vec2f) -> vec4f {
  if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) {
    return vec4f(0.0, 0.0, 0.0, 0.0);
  }
  return sample_content(uv);
}

fn shade(uv: vec2f) -> vec4f {
  let size = max(nsh.size, vec2f(1.0, 1.0));
  let lift = clamp(uniforms.lift, 0.0, 1.0);
  let sheen = clamp(uniforms.sheen, 0.0, 1.0);

  // 悬浮抬升时，贴纸本体向左上微移，与右下角投影拉开层次感
  let faceShift = vec2f(-1.6, -3.4) * lift;
  let faceUv = uv - faceShift / size;

  let cutPx = max(2.8, min(size.x, size.y) * 0.082);
  let fg = sampleSafe(faceUv);

  // 16 方向外圈 + 8 方向中圈采样，生成均匀圆润的白色模切刀口
  var maxA = fg.a;
  for (var i = 0; i < 16; i = i + 1) {
    let ang = f32(i) * 0.39269908;
    let off = vec2f(cos(ang), sin(ang)) * cutPx / size;
    maxA = max(maxA, sampleSafe(faceUv + off).a);
  }
  for (var j = 0; j < 8; j = j + 1) {
    let ang = f32(j) * 0.78539816;
    let off = vec2f(cos(ang), sin(ang)) * (cutPx * 0.55) / size;
    maxA = max(maxA, sampleSafe(faceUv + off).a);
  }

  let cutA = smoothstep(0.14, 0.54, maxA);
  // 外缘极细浅灰纸边，保证贴纸在纯白气泡背景上依然有清晰轮廓
  let rim = smoothstep(0.14, 0.40, maxA) * (1.0 - smoothstep(0.40, 0.74, maxA));
  let vinylRgb = mix(vec3f(0.996, 0.996, 0.996), vec3f(0.84, 0.86, 0.89), rim * 0.68);
  var stickerRgb = mix(vinylRgb, fg.rgb, fg.a);

  // 从上到下扫过贴纸表面的覆膜反光（严格裁剪在贴纸轮廓内）
  if (sheen > 0.001 && sheen < 0.999 && cutA > 0.01) {
    let sweepPos = mix(-0.32, 1.32, sheen);
    let sweepCoord = faceUv.y + (faceUv.x - 0.5) * 0.24;
    let d = sweepCoord - sweepPos;
    let coreGlow = exp(-(d * d) / 0.007);
    let softGlow = exp(-(d * d) / 0.038);
    let env = smoothstep(0.0, 0.12, sheen) * (1.0 - smoothstep(0.86, 1.0, sheen));
    let sheenAmt = clamp((coreGlow * 0.68 + softGlow * 0.26) * env, 0.0, 0.82);
    stickerRgb = mix(stickerRgb, vec3f(1.0, 1.0, 1.0), sheenAmt);
  }

  // 悬浮态轻微顶部环境高光，增强立体感
  if (lift > 0.01 && cutA > 0.01) {
    let topGlint = (1.0 - smoothstep(0.05, 0.52, faceUv.y)) * 0.08 * lift;
    stickerRgb = mix(stickerRgb, vec3f(1.0, 1.0, 1.0), topGlint);
  }

  // 动态右下角阴影：平贴时紧实靠近；悬浮时大幅向右下偏移并柔和扩散
  let shOff = mix(vec2f(1.8, 2.6), vec2f(7.8, 10.6), lift);
  let shBlur = mix(2.2, 6.2, lift);
  let shUv = uv - shOff / size;

  var shAcc = sampleSafe(shUv).a * 1.4;
  var shWeight = 1.4;
  for (var k = 0; k < 8; k = k + 1) {
    let ang = f32(k) * 0.78539816;
    let dir = vec2f(cos(ang), sin(ang));
    shAcc = shAcc + sampleSafe(shUv + dir * (cutPx * 0.72) / size).a * 1.1;
    shAcc = shAcc + sampleSafe(shUv + dir * (cutPx + shBlur * 0.78) / size).a * 0.75;
    shWeight = shWeight + 1.85;
  }
  let shMask = smoothstep(0.02, 0.55, shAcc / shWeight);
  let shA = clamp(shMask * mix(0.32, 0.27, lift), 0.0, 0.42);
  let shRgb = vec3f(0.06, 0.07, 0.11);

  // Straight-alpha 合成：贴纸本体叠在右下阴影之上
  let outA = cutA + shA * (1.0 - cutA);
  if (outA <= 0.001) {
    return vec4f(0.0, 0.0, 0.0, 0.0);
  }
  let outRgb = (stickerRgb * cutA + shRgb * shA * (1.0 - cutA)) / outA;
  return vec4f(clamp(outRgb, vec3f(0.0, 0.0, 0.0), vec3f(1.0, 1.0, 1.0)), clamp(outA, 0.0, 1.0));
}
`;

/** 贴纸本体：GPU 可用时走原生 WGSL 模切白边 + 动态右下投影 + 扫光；无 GPU 时退化为多方向白剪影。 */
function StickerArt(props: {
	e: string;
	size: number;
	lift?: number | AnimatedValue;
	sheen?: number | AnimatedValue;
	/** 由调用方决定是否启用 ShaderEffect（选择器只给当前悬停的一颗开）。 */
	shader?: () => boolean;
}) {
	const size = props.size;
	const { fontSize, lineHeight, cut } = glyphMetrics(size);
	const layer = {
		position: "absolute",
		left: 0,
		top: 0,
		width: size,
		height: size,
		alignItems: "center",
		justifyContent: "center",
	} as const;

	if ((props.shader?.() ?? shadersAvailable()) && shadersAvailable()) {
		return (
			<ShaderEffect
				source={DIE_CUT_STICKER_WGSL}
				paused
				uniforms={{
					lift: props.lift ?? 0,
					sheen: props.sheen ?? 0,
				}}
				maxSampleOffset={24}
				style={{ width: size, height: size }}
			>
				<View style={layer}>
					<Text style={{ fontSize, lineHeight }}>{props.e}</Text>
				</View>
			</ShaderEffect>
		);
	}

	return (
		<View style={{ position: "relative", width: size, height: size, filter: FACE_SHADOW }}>
			{CUT_DIRS_FALLBACK.map(([dx, dy]) => (
				<View style={{ ...layer, transform: [{ translateX: dx * cut }, { translateY: dy * cut }] }}>
					<Text style={{ fontSize, lineHeight, filter: WHITE_CUT }}>{props.e}</Text>
				</View>
			))}
			<View style={layer}>
				<Text style={{ fontSize, lineHeight }}>{props.e}</Text>
			</View>
		</View>
	);
}

/** 一颗模切贴纸：厚白边 + emoji + 确定性微倾 + 动态右下阴影与扫光。
 *  `tilt` 缺省按 emoji 算；PeelSticker 自己管旋转，传 0 关掉这里的倾。 */
export function StickerFace(props: {
	e: string;
	size?: number;
	tilt?: number;
	shadow?: boolean;
	lift?: number | AnimatedValue;
	sheen?: number | AnimatedValue;
	shader?: () => boolean;
}) {
	const S = props.size ?? STICKER_SIZE;
	const tilt = props.tilt ?? stickerTilt(props.e);
	return (
		<View
			style={{
				width: S,
				height: S,
				position: "relative",
				transform: [{ rotate: `${tilt}deg` }],
				transformOrigin: "50% 50%",
			}}
		>
			<StickerArt e={props.e} size={S} lift={props.lift} sheen={props.sheen} shader={props.shader} />
		</View>
	);
}

/** 贴在气泡角上的可撕贴纸：入场「贴上」、悬浮「抬升 + 右下阴影偏移 + 从上到下扫光」、拖拽 / 轻点「撕下」。 */
export function PeelSticker(props: {
	e: string;
	size?: number;
	by?: "me" | "bot";
	onRemove: () => void;
}) {
	const S = props.size ?? STICKER_SIZE;
	const still = reduceMotion();
	const baseTilt = stickerTilt(props.e);
	const fromX = props.by === "bot" ? -10 : 10;

	// peel：0 = 贴平，1 = 完全掀起。hoverLift：0 = 平贴，1 = 悬浮抬高。sheen：0 → 1 顶部到底部扫光。
	const peel = createAnimatedValue(0);
	const hoverLift = createAnimatedValue(0);
	const sheen = createAnimatedValue(0);
	const enter = createMotion({ initial: { opacity: 0, scale: 1.3, translateX: fromX, translateY: -12 } });
	const fly = createMotion();
	const dragging = signal(false);
	let hovered = false;
	let removing = false;
	let peelNow = 0;
	let entered = false;

	const triggerSheen = () => {
		if (still) return;
		sheen.set(0);
		void sheen.timing(1, { duration: 650, easing: [0.22, 1, 0.36, 1] });
	};

	// 掀起 → 绕底边 3D 翻起 + 微卷 + 抬升。
	const rotX = peel.interpolate({ inputRange: [0, 1], outputRange: ["0deg", "-58deg"] });
	const rotY = peel.interpolate({ inputRange: [0, 1], outputRange: ["0deg", "12deg"] });
	const curl = peel.interpolate({ inputRange: [0, 1], outputRange: [`${baseTilt}deg`, `${baseTilt - 16}deg`] });
	const lift = peel.interpolate({ inputRange: [0, 1], outputRange: [0, -6] });
	const grow = peel.interpolate({ inputRange: [0, 1], outputRange: [1, 1.05] });
	const hoverScale = hoverLift.interpolate({ inputRange: [0, 1], outputRange: [1, 1.08] });

	// 入场：先 lifted 翘角，再压平，落定后轻扫一道高光。
	effect(() => {
		if (entered) return;
		entered = true;
		if (still) return;
		void enter.play({
			duration: 560,
			easing: EASE_ARRIVAL,
			keyframes: { opacity: [0, 1, 1], scale: [1.3, 1.05, 1], translateX: [fromX, 0, 0], translateY: [-12, 1, 0] },
		});
		peel.set(0.6);
		void peel.keyframes([0.6, 0.76, 0.12, 0], { duration: 660, easing: EASE_ARRIVAL });
		const t = setTimeout(() => {
			if (!removing) triggerSheen();
		}, 380);
		return () => clearTimeout(t);
	});

	const peelOff = () => {
		if (removing) return;
		removing = true;
		if (still) {
			props.onRemove();
			return;
		}
		peel.set(Math.max(peelNow, 0.3));
		void peel.timing(1, { duration: 200, easing: "easeIn" });
		void hoverLift.timing(1, { duration: 180, easing: "easeOut" });
		void fly
			.play({
				duration: 340,
				easing: [0.4, 0, 0.7, 0.2],
				keyframes: { translateX: [0, 46], translateY: [0, -70], rotate: [0, 26], scale: [1, 0.7], opacity: [1, 0] },
			})
			.then(() => props.onRemove());
	};

	const settle = () => {
		peelNow = 0;
		void peel.spring(0, { stiffness: 220, damping: 18 });
		void hoverLift.spring(hovered ? 1 : 0, { stiffness: 260, damping: 22 });
	};

	const pan = PanResponder.create({
		onStartShouldSetPanResponder: () => false,
		onMoveShouldSetPanResponder: () => !removing,
		onPanResponderGrant: () => dragging.set(true),
		onPanResponderMove: (_e, g) => {
			if (removing) return;
			peelNow = Math.min(1, Math.hypot(g.dx, g.dy) / (S * 1.6));
			peel.set(peelNow);
			hoverLift.set(Math.max(hovered ? 1 : 0, peelNow));
		},
		onPanResponderRelease: (_e, g) => {
			dragging.set(false);
			if (removing) return;
			if (peelNow > 0.5 || Math.hypot(g.vx, g.vy) > 0.9) peelOff();
			else settle();
		},
		onPanResponderTerminate: () => {
			dragging.set(false);
			if (!removing) settle();
		},
	});

	return (
		<View
			{...pan.panHandlers}
			role="button"
			accessibilityLabel={`贴纸 ${props.e}，点按或拖拽撕下`}
			onPress={peelOff}
			onMouseEnter={() => {
				hovered = true;
				if (removing) return;
				if (still) {
					hoverLift.set(1);
					return;
				}
				void hoverLift.spring(1, { stiffness: 310, damping: 22 });
				triggerSheen();
			}}
			onMouseLeave={() => {
				hovered = false;
				if (removing || dragging()) return;
				if (still) {
					hoverLift.set(0);
					return;
				}
				void hoverLift.spring(0, { stiffness: 260, damping: 22 });
			}}
			style={[
				{
					width: S,
					height: S,
					position: "relative",
					transformOrigin: "30% 100%",
					...MOTION_FEEDBACK,
				},
				dragging() ? { cursor: "grabbing" as const } : { cursor: "grab" as const },
			]}
			activeStyle={{ scale: 0.96 }}
			focusStyle={{ boxShadow: FOCUS_RING }}
		>
			<View style={[{ width: "100%", height: "100%" }, still ? {} : enter.style, fly.style]}>
				<View
					style={{
						width: "100%",
						height: "100%",
						transformOrigin: "30% 100%",
						transform: [
							{ perspective: 500 },
							{ rotateX: rotX },
							{ rotateY: rotY },
							{ rotate: curl },
							{ translateY: lift },
							{ scale: grow },
							{ scale: hoverScale },
						],
					}}
				>
					<StickerFace e={props.e} size={S} tilt={0} lift={hoverLift} sheen={sheen} />
				</View>
			</View>
		</View>
	);
}

/** 选择器里的单颗贴纸按钮：悬浮时同样抬高、投射右下偏移阴影并从上到下扫光。 */
function PickerStickerTile(props: {
	emoji: StickerEmoji;
	still: boolean;
	onPick: () => void;
}) {
	const hoverLift = createAnimatedValue(0);
	const sheen = createAnimatedValue(0);
	const shaderOn = signal(false);
	const hoverScale = hoverLift.interpolate({ inputRange: [0, 1], outputRange: [1, 1.1] });

	return (
		<Button
			accessibilityLabel={props.emoji.label}
			onPress={props.onPick}
			onMouseEnter={() => {
				shaderOn.set(true);
				if (props.still) {
					hoverLift.set(1);
					return;
				}
				void hoverLift.spring(1, { stiffness: 320, damping: 22 });
				sheen.set(0);
				void sheen.timing(1, { duration: 600, easing: [0.22, 1, 0.36, 1] });
			}}
			onMouseLeave={() => {
				shaderOn.set(false);
				if (props.still) {
					hoverLift.set(0);
					return;
				}
				void hoverLift.spring(0, { stiffness: 260, damping: 22 });
			}}
			style={{
				width: STICKER_CELL,
				height: STICKER_CELL,
				alignItems: "center",
				justifyContent: "center",
				borderRadius: 12,
				backgroundColor: "transparent",
				...MOTION_FEEDBACK,
			}}
			hoverStyle={{ backgroundColor: "rgba(0,0,0,0.04)" }}
			activeStyle={{ scale: 0.92 }}
			focusStyle={{ boxShadow: FOCUS_RING }}
		>
			<View style={{ transform: [{ scale: hoverScale }] }}>
				<StickerFace
					e={props.emoji.e}
					size={STICKER_CELL * 0.86}
					lift={hoverLift}
					sheen={sheen}
					shader={shaderOn}
				/>
			</View>
		</Button>
	);
}

/** 选择器格子常量（border-box：宽 = 列×格 + 间距 + 内边距与描边）。 */
export const STICKER_CELL = 46;
export const STICKER_GAP = 6;
export const STICKER_PAD = 10;
export const STICKER_BORDER = 1;
export const STICKER_COLS = 6;

export function stickerPickerWidth(cols = STICKER_COLS): number {
	return cols * STICKER_CELL + (cols - 1) * STICKER_GAP + (STICKER_PAD + STICKER_BORDER) * 2;
}

/** 贴纸选择器（浮层内容）：一张纸底上摊开模切贴纸，逐颗错峰入场，悬停抬升并扫光。 */
export function StickerPicker(props: {
	emojis?: StickerEmoji[];
	onPick: (emoji: string, node: ViewRef | null) => void;
}) {
	const still = reduceMotion();
	const emojis = props.emojis ?? STICKER_CHAT_SET;
	const nodes = new Map<string, ViewRef>();
	const entrances = staggerIn(emojis.length, still, 220);
	const cols = Math.min(STICKER_COLS, emojis.length);
	return (
		<View
			style={{
				width: stickerPickerWidth(cols),
				boxSizing: "border-box",
				flexDirection: "row",
				flexWrap: "wrap",
				alignItems: "center",
				justifyContent: "center",
				gap: STICKER_GAP,
				padding: STICKER_PAD,
				borderRadius: 18,
				backgroundColor: PAPER,
				borderWidth: STICKER_BORDER,
				borderColor: "rgba(0,0,0,0.06)",
				boxShadow: TShadow.overlay,
			}}
		>
			<Each of={emojis} key={(m) => m.e}>
				{(m, index) => (
					<View
						ref={(node) => nodes.set(m().e, node)}
						style={still ? {} : entrances[index()].style}
					>
						<PickerStickerTile
							emoji={m()}
							still={still}
							onPick={() => props.onPick(m().e, nodes.get(m().e) ?? null)}
						/>
					</View>
				)}
			</Each>
		</View>
	);
}

/** 从选择器沿弧线飞向气泡角的那一颗（坐标是宿主容器相对坐标，调用方用
 *  pagePosition 差值算）。落定回调 onLand，调用方再让角上的贴纸播「贴上」。 */
export function FlyingSticker(props: { f: StickerFlight; onLand: () => void; still: boolean }) {
	const f = props.f;
	const m = createMotion({ initial: { translateX: f.fx, translateY: f.fy, scale: 1.3, rotate: 0 } });
	effect(() => {
		if (props.still) {
			props.onLand();
			return;
		}
		void m
			.play({
				duration: 600,
				easing: [0.35, 0, 0.3, 1],
				keyframes: [
					{ offset: 0, translateX: f.fx, translateY: f.fy, scale: 1.3, rotate: 0 },
					{ offset: 0.45, translateX: (f.fx + f.tx) / 2, translateY: Math.min(f.fy, f.ty) - 46, scale: 1.15, rotate: -14 },
					{ offset: 1, translateX: f.tx, translateY: f.ty, scale: 1, rotate: 0 },
				],
			})
			.then(() => props.onLand());
	});
	return (
		<View
			accessibilityElementsHidden
			style={[
				{
					position: "absolute",
					zIndex: 6,
					left: 0,
					top: 0,
					width: 36,
					height: 36,
					marginTop: -18,
					marginLeft: -18,
					alignItems: "center",
					justifyContent: "center",
					pointerEvents: "none",
				},
				m.style,
			]}
		>
			<StickerFace e={f.e} size={STICKER_SIZE} />
		</View>
	);
}
