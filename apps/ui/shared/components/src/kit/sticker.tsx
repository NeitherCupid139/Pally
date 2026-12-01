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
	ShaderEffect,
	Text,
	View,
	createAnimatedValue,
	createMotion,
	effect,
	reduceMotion,
	type AnimatedValue,
	type ViewRef,
} from "nsgo";
import { shadersAvailable } from "../../../../stubs/nsgo-compat";
import { Button } from "nsgo/base";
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

/** 选择器里每颗贴纸的错峰入场（0.02 + i*0.018s）：不把初始 opacity 设为 0，
 *  避免在 Overlay 浮层里动画尚未/未触发时整盘贴纸变全透明看不见。 */
function staggerIn(count: number, still: boolean, ms: number) {
	const motions = Array.from({ length: count }, () =>
		createMotion({ initial: { opacity: 1, translateY: 4, scale: 0.86 } }),
	);
	effect(() => {
		if (still) return;
		motions.forEach((m, i) =>
			void m.play({
				duration: ms,
				easing: EASE_ARRIVAL,
				delay: (0.02 + i * 0.018) * 1000,
				keyframes: { opacity: [1, 1], translateY: [4, 0], scale: [0.86, 1] },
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

/** 一颗贴纸的排版量：emoji 字号（为厚白边留出边距）、行高与刀口宽度。 */
function glyphMetrics(size: number) {
	const fontSize = size * 0.66;
	return { fontSize, lineHeight: fontSize * 1.12, cut: Math.max(2.6, size * 0.075) };
}

/**
 * 模切贴纸原生 WGSL 着色器：
 * 1. 16 方向外圈 + 8 方向中圈采样生成饱满的纯白模切描边 + 极细浅灰纸缘；
 * 2. shadow = 1 时输出同轮廓半透明阴影剪影（作为独立复制实例叠在本体下方偏移，避免被本体 UV 盒裁切）；
 * 3. 从上到下扫过的覆膜高光（uniforms.sheen 0→1）与悬浮态顶部环境高光，仅裁剪在贴纸内部。
 */
const DIE_CUT_STICKER_WGSL = /* wgsl */ `
struct Uniforms {
  lift: f32,
  sheen: f32,
  shadow: f32,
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

  let cutPx = max(2.8, min(size.x, size.y) * 0.082);
  let fg = sampleSafe(uv);

  // 16 方向外圈 + 8 方向中圈采样，生成均匀圆润的白色模切刀口轮廓
  var maxA = fg.a;
  for (var i = 0; i < 16; i = i + 1) {
    let ang = f32(i) * 0.39269908;
    let off = vec2f(cos(ang), sin(ang)) * cutPx / size;
    maxA = max(maxA, sampleSafe(uv + off).a);
  }
  for (var j = 0; j < 8; j = j + 1) {
    let ang = f32(j) * 0.78539816;
    let off = vec2f(cos(ang), sin(ang)) * (cutPx * 0.55) / size;
    maxA = max(maxA, sampleSafe(uv + off).a);
  }

  // 阴影实例模式：仅在悬浮抬起（lift > 0）时输出模切轮廓暗影，默认平贴态无阴影
  if (uniforms.shadow > 0.5) {
    let shMask = smoothstep(0.06, 0.58, maxA);
    let shA = shMask * (0.22 * lift);
    if (shA <= 0.001) {
      return vec4f(0.0, 0.0, 0.0, 0.0);
    }
    return vec4f(0.05, 0.06, 0.10, shA);
  }

  let cutA = smoothstep(0.14, 0.54, maxA);
  if (cutA <= 0.001) {
    return vec4f(0.0, 0.0, 0.0, 0.0);
  }

  // 外缘极细浅灰纸边，保证贴纸在纯白气泡背景上依然有清晰轮廓
  let rim = smoothstep(0.14, 0.40, maxA) * (1.0 - smoothstep(0.40, 0.74, maxA));
  let vinylRgb = mix(vec3f(0.996, 0.996, 0.996), vec3f(0.84, 0.86, 0.89), rim * 0.68);
  var stickerRgb = mix(vinylRgb, fg.rgb, fg.a);

  // 从上到下扫过贴纸表面的覆膜反光（严格裁剪在贴纸轮廓内）
  if (sheen > 0.001 && sheen < 0.999) {
    let sweepPos = mix(-0.32, 1.32, sheen);
    let sweepCoord = uv.y + (uv.x - 0.5) * 0.24;
    let d = sweepCoord - sweepPos;
    let coreGlow = exp(-(d * d) / 0.007);
    let softGlow = exp(-(d * d) / 0.038);
    let env = smoothstep(0.0, 0.12, sheen) * (1.0 - smoothstep(0.86, 1.0, sheen));
    let sheenAmt = clamp((coreGlow * 0.68 + softGlow * 0.26) * env, 0.0, 0.82);
    stickerRgb = mix(stickerRgb, vec3f(1.0, 1.0, 1.0), sheenAmt);
  }

  // 悬浮态轻微顶部环境高光，增强立体感
  if (lift > 0.01) {
    let topGlint = (1.0 - smoothstep(0.05, 0.52, uv.y)) * 0.08 * lift;
    stickerRgb = mix(stickerRgb, vec3f(1.0, 1.0, 1.0), topGlint);
  }

  return vec4f(clamp(stickerRgb, vec3f(0.0, 0.0, 0.0), vec3f(1.0, 1.0, 1.0)), clamp(cutA, 0.0, 1.0));
}
`;

/** 贴纸本体（或阴影复制实例）：GPU 可用时走原生 WGSL 模切白边 + 扫光；
 *  无 GPU 时退化为多方向白剪影；选择器走 `plain` 的裸 emoji 文本档。 */
function StickerArt(props: {
	e: string | (() => string);
	size: number;
	lift?: number | AnimatedValue;
	sheen?: number | AnimatedValue;
	/** true = 渲染与本体同轮廓的阴影实例（由 StickerFace 放在底层偏移）。 */
	isShadow?: boolean;
	/** 由调用方强制关闭 / 打开 ShaderEffect；缺省跟随宿主能力。 */
	shader?: () => boolean;
	/** 选择器专用：直接画裸 emoji 文本，不经 GPU / CSS filter。
	 *  聊天里的浮层叠上动画后 ShaderEffect 偶发整格空白，CSS filter 兜底又会出黑方块；
	 *  选择器必须保证 12 颗都看得见，宁可少一层模切白边。 */
	plain?: boolean;
}) {
	const readE = () => (typeof props.e === "function" ? props.e() : props.e);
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

	if (props.plain) {
		return (
			<View style={layer}>
				<Text style={{ fontSize, lineHeight }}>{readE()}</Text>
			</View>
		);
	}

	if ((props.shader?.() ?? shadersAvailable()) && shadersAvailable()) {
		return (
			<ShaderEffect
				source={DIE_CUT_STICKER_WGSL}
				paused
				uniforms={{
					lift: props.lift ?? 0,
					sheen: props.isShadow ? 0 : (props.sheen ?? 0),
					shadow: props.isShadow ? 1 : 0,
				}}
				maxSampleOffset={16}
				style={{ width: size, height: size }}
			>
				<View style={layer}>
					<Text style={{ fontSize, lineHeight }}>{readE()}</Text>
				</View>
			</ShaderEffect>
		);
	}

	if (props.isShadow) {
		return (
			<View style={{ position: "relative", width: size, height: size, opacity: 0.2 }}>
				<View style={layer}>
					<Text style={{ fontSize, lineHeight }}>{readE()}</Text>
				</View>
			</View>
		);
	}

	return (
		<View style={{ position: "relative", width: size, height: size }}>
			{CUT_DIRS_FALLBACK.map(([dx, dy]) => (
				<View style={{ ...layer, transform: [{ translateX: dx * cut }, { translateY: dy * cut }] }}>
					<Text style={{ fontSize, lineHeight, filter: WHITE_CUT }}>{readE()}</Text>
				</View>
			))}
			<View style={layer}>
				<Text style={{ fontSize, lineHeight }}>{readE()}</Text>
			</View>
		</View>
	);
}

/** 一颗模切贴纸：厚白边 + emoji + 确定性微倾 + 复制实例偏移阴影与扫光。
 *  `tilt` 缺省按 emoji 算；PeelSticker 自己管旋转，传 0 关掉这里的倾。 */
export function StickerFace(props: {
	e: string | (() => string);
	size?: number;
	tilt?: number;
	shadow?: boolean;
	lift?: number | AnimatedValue;
	sheen?: number | AnimatedValue;
	shader?: () => boolean;
	plain?: boolean;
}) {
	const readE = () => (typeof props.e === "function" ? props.e() : props.e);
	const S = props.size ?? STICKER_SIZE;
	const tilt = () => props.tilt ?? stickerTilt(readE());
	if (props.plain) {
		return (
			<View
				style={{
					width: S,
					height: S,
					position: "relative",
					pointerEvents: "none",
					transform: [{ rotate: `${tilt()}deg` }],
					transformOrigin: "50% 50%",
				}}
			>
				<StickerArt e={props.e} size={S} plain />
			</View>
		);
	}
	const showShadow = props.shadow !== false;
	const liftVal = props.lift;
	const isAnim = typeof liftVal === "object" && liftVal !== null;
	const shX = isAnim
		? liftVal.interpolate({ inputRange: [0, 1], outputRange: [0, 5] })
		: 5 * (liftVal ?? 0);
	const shY = isAnim
		? liftVal.interpolate({ inputRange: [0, 1], outputRange: [0, 8] })
		: 8 * (liftVal ?? 0);
	const shOpacity = isAnim ? liftVal : (liftVal ?? 0);
	const faceX = isAnim
		? liftVal.interpolate({ inputRange: [0, 1], outputRange: [0, -1.5] })
		: -1.5 * (liftVal ?? 0);
	const faceY = isAnim
		? liftVal.interpolate({ inputRange: [0, 1], outputRange: [0, -3] })
		: -3 * (liftVal ?? 0);

	return (
		<View
			style={{
				width: S,
				height: S,
				position: "relative",
				transform: [{ rotate: `${tilt()}deg` }],
				transformOrigin: "50% 50%",
			}}
		>
			{showShadow && (
				<View
					accessibilityElementsHidden
					style={{
						position: "absolute",
						left: 0,
						top: 0,
						width: S,
						height: S,
						opacity: shOpacity,
						pointerEvents: "none",
						transform: [{ translateX: shX }, { translateY: shY }],
					}}
				>
					<StickerArt
						e={props.e}
						size={S}
						lift={props.lift}
						isShadow
						shader={props.shader}
					/>
				</View>
			)}
			<View
				style={{
					position: "absolute",
					left: 0,
					top: 0,
					width: S,
					height: S,
					transform: [{ translateX: faceX }, { translateY: faceY }],
				}}
			>
				<StickerArt
					e={props.e}
					size={S}
					lift={props.lift}
					sheen={props.sheen}
					shader={props.shader}
				/>
			</View>
		</View>
	);
}

/** 贴在气泡角上的贴纸：入场「贴上」、悬浮「抬升 + 复制实例阴影偏移 + 从上到下扫光」；
 *  点击无反应、不消失（如需移除由贴纸选择器内再点同一颗触发）。 */
export function PeelSticker(props: {
	e: string | (() => string);
	size?: number;
	by?: "me" | "bot" | (() => "me" | "bot" | undefined);
	onRemove?: () => void;
}) {
	const readE = () => (typeof props.e === "function" ? props.e() : props.e);
	const readBy = () => (typeof props.by === "function" ? props.by() : props.by);
	const S = props.size ?? STICKER_SIZE;
	const still = reduceMotion();
	const baseTilt = stickerTilt(readE());
	const fromX = () => (readBy() === "bot" ? -10 : 10);

	// peel：0 = 贴平，1 = 完全掀起（仅用于入场压平）。hoverLift：0 = 平贴，1 = 悬浮抬高。sheen：0 → 1 顶部到底部扫光。
	const peel = createAnimatedValue(0);
	const hoverLift = createAnimatedValue(0);
	const sheen = createAnimatedValue(0);
	// 初始 opacity 必须为 1：动态挂载后若入场动画未触发或被跳过，贴纸绝不能停在全透明不可见状态。
	const enter = createMotion({ initial: { opacity: 1, scale: 1.24, translateX: fromX(), translateY: -10 } });
	let lastEmoji = "";

	const triggerSheen = () => {
		if (still) return;
		sheen.set(0);
		void sheen.timing(1, { duration: 650, easing: [0.22, 1, 0.36, 1] });
	};

	const rotX = peel.interpolate({ inputRange: [0, 1], outputRange: ["0deg", "-58deg"] });
	const rotY = peel.interpolate({ inputRange: [0, 1], outputRange: ["0deg", "12deg"] });
	const curl = peel.interpolate({ inputRange: [0, 1], outputRange: [`${baseTilt}deg`, `${baseTilt - 16}deg`] });
	const lift = peel.interpolate({ inputRange: [0, 1], outputRange: [0, -6] });
	const grow = peel.interpolate({ inputRange: [0, 1], outputRange: [1, 1.05] });
	const hoverScale = hoverLift.interpolate({ inputRange: [0, 1], outputRange: [1, 1.08] });

	// 首次挂载或切换为新贴纸时播「贴上」入场，并轻推一次 uniform 强制 paused ShaderEffect 重采样新字形纹理。
	effect(() => {
		const cur = readE();
		if (!cur || cur === lastEmoji) return;
		lastEmoji = cur;
		const refresh = setTimeout(() => {
			hoverLift.set(0.001);
			void hoverLift.timing(0, { duration: 60 });
		}, 32);
		if (still) {
			return () => clearTimeout(refresh);
		}
		const fx = fromX();
		void enter.play({
			duration: 560,
			easing: EASE_ARRIVAL,
			keyframes: { opacity: [1, 1], scale: [1.24, 1.04, 1], translateX: [fx, 0, 0], translateY: [-10, 1, 0] },
		});
		peel.set(0.6);
		void peel.keyframes([0.6, 0.76, 0.12, 0], { duration: 660, easing: EASE_ARRIVAL });
		const t = setTimeout(() => {
			triggerSheen();
		}, 320);
		// 兜底：入场中途动画帧丢失 / 被打断时把 peel 拉回 0——贴纸不能停在半掀起。
		const settle = setTimeout(() => {
			peel.set(0);
		}, 760);
		return () => {
			clearTimeout(refresh);
			clearTimeout(t);
			clearTimeout(settle);
		};
	});

	return (
		<View
			accessibilityLabel={`贴纸 ${readE()}`}
			// 点贴纸本身即撕下：角上只有这一颗时，这是唯一的移除入口（选择器里再点
			// 同一颗也能移除，但用户的第一反应是直接点贴纸）。
			onPress={() => props.onRemove?.()}
			onMouseEnter={() => {
				if (still) {
					hoverLift.set(1);
					return;
				}
				void hoverLift.spring(1, { stiffness: 310, damping: 22 });
				triggerSheen();
			}}
			onMouseLeave={() => {
				if (still) {
					hoverLift.set(0);
					return;
				}
				void hoverLift.spring(0, { stiffness: 260, damping: 22 });
			}}
			style={{
				width: S,
				height: S,
				position: "relative",
				transformOrigin: "30% 100%",
				cursor: "pointer",
			}}
		>
			<View style={[{ width: "100%", height: "100%" }, still ? {} : enter.style]}>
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
					<StickerFace e={readE} size={S} tilt={0} lift={hoverLift} sheen={sheen} />
				</View>
			</View>
		</View>
	);
}

/** 选择器里的单颗贴纸按钮：裸 emoji 文本保证可见，悬浮时仍抬高、扫光。 */
function PickerStickerTile(props: {
	emoji: StickerEmoji;
	still: boolean;
	onPick: () => void;
}) {
	const hoverLift = createAnimatedValue(0);
	const sheen = createAnimatedValue(0);
	const hoverScale = hoverLift.interpolate({ inputRange: [0, 1], outputRange: [1, 1.1] });

	return (
		<Button
			accessibilityLabel={props.emoji.label}
			onPress={props.onPick as any}
			onMouseEnter={() => {
				if (props.still) {
					hoverLift.set(1);
					return;
				}
				void hoverLift.spring(1, { stiffness: 320, damping: 22 });
				sheen.set(0);
				void sheen.timing(1, { duration: 600, easing: [0.22, 1, 0.36, 1] });
			}}
			onMouseLeave={() => {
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
			<View style={{ transform: [{ scale: hoverScale }], pointerEvents: "none" }}>
				<StickerFace
					e={props.emoji.e}
					size={STICKER_CELL * 0.86}
					plain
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

/** 贴纸选择器（浮层内容）：一张纸底上摊开贴纸按钮，直接响应点击。 */
export function StickerPicker(props: {
	emojis?: StickerEmoji[];
	onPick: (emoji: string, node: ViewRef | null) => void;
}) {
	const still = reduceMotion();
	const emojis = props.emojis ?? STICKER_CHAT_SET;
	const nodes = new Map<string, ViewRef>();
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
			{emojis.map((m) => (
				<View ref={(node) => nodes.set(m.e, node)}>
					<PickerStickerTile
						emoji={m}
						still={still}
						onPick={() => props.onPick(m.e, nodes.get(m.e) ?? null)}
					/>
				</View>
			))}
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
