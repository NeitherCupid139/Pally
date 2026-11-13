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
	Text,
	View,
	createAnimatedValue,
	createMotion,
	effect,
	reduceMotion,
	signal,
	type ViewRef,
} from "nsh";
import { Button } from "nsh/base";
import { EASE_ARRIVAL, FOCUS_RING, MOTION_FEEDBACK } from "./motion";
import { TShadow } from "./kit";

/** 气泡角上的默认贴纸边长。 */
export const STICKER_SIZE = 40;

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

/** 白边的 8 个方向（8 等分圆周，半径 1，用前乘刀口宽度）。 */
const U = Math.SQRT1_2;
const CUT_DIRS: readonly (readonly [number, number])[] = [
	[1, 0], [-1, 0], [0, 1], [0, -1],
	[U, U], [-U, -U], [U, -U], [-U, U],
];

/** 把一张 emoji 压成纯白剪影：`brightness(0)` 把颜色抹平（alpha 不动），`invert(1)`
 *  再翻成纯白。白边就是这份剪影的一份份副本摊出来的。 */
const WHITE_CUT = "brightness(0) invert(1)";

/** 静态档的软影（选择器里的贴纸、飞行中的那一颗）：贴着纸面淡淡的落差。
 *  可撕的那张不用它——它的影要随掀起变大变软，由 PeelSticker 自己画。 */
const FACE_SHADOW = "drop-shadow(0px 1.3px 2.2px #00000052)";

/** 一颗贴纸的排版量：emoji 字号（留出刀口与影的边距）、行高（1.1 倍，emoji 的行盒
 *  要比字形略高才不裁顶）与刀口宽度（随尺寸线性，最小 1.4pt）。 */
function glyphMetrics(size: number) {
	const fontSize = size * 0.74;
	return { fontSize, lineHeight: fontSize * 1.1, cut: Math.max(1.4, size * 0.055) };
}

/** 贴纸本体：白边剪影 + 居中 emoji。旋转 / 影 / 缩放都归调用方（PeelSticker 自己管
 *  掀起），这里只管「一颗贴纸长什么样」。
 *
 *  白边是 8 份白剪影按 8 等分方向摊开的并集——每份只挪一个方向，并集因此是贴着
 *  字形轮廓均匀宽一刀的刀口。**不要改成一串 `drop-shadow`**：滤镜链是累加的（每步
 *  复制的是上一步的全部结果），8 步的并集变成这 8 个偏移的全部子集和，45° 方向上
 *  会长出 1.4 倍半径的角，白边就随方向宽窄不一了。 */
function StickerArt(props: { e: string; size: number }) {
	const size = props.size;
	const { fontSize, lineHeight, cut } = glyphMetrics(size);
	/** 居中一份 emoji 的整块盒子；白边副本都在这块盒子上挪位置。 */
	const layer = {
		position: "absolute",
		left: 0,
		top: 0,
		width: size,
		height: size,
		alignItems: "center",
		justifyContent: "center",
	} as const;
	return (
		<View style={{ position: "relative", width: size, height: size }}>
			{CUT_DIRS.map(([dx, dy]) => (
				<View style={{ ...layer, transform: [{ translateX: dx * cut }, { translateY: dy * cut }] }}>
					<Text style={{ fontSize, lineHeight, filter: WHITE_CUT }}>{props.e}</Text>
				</View>
			))}
			{/* 正文：彩色 emoji，压在白边上（先画 = 在下） */}
			<View style={layer}>
				<Text style={{ fontSize, lineHeight }}>{props.e}</Text>
			</View>
		</View>
	);
}

/** 一颗静态模切贴纸：白边 + emoji + 确定性微倾 + 软影。
 *  `tilt` 缺省按 emoji 算；PeelSticker 自己管旋转，传 0 关掉这里的倾。
 *  `shadow` 关掉时由调用方画可动影（PeelSticker 的影随掀起变化）。 */
export function StickerFace(props: {
	e: string;
	size?: number;
	tilt?: number;
	shadow?: boolean;
}) {
	const S = props.size ?? STICKER_SIZE;
	const tilt = props.tilt ?? stickerTilt(props.e);
	const shadow = props.shadow ?? true;
	return (
		<View
			style={{
				width: S,
				height: S,
				position: "relative",
				transform: [{ rotate: `${tilt}deg` }],
				transformOrigin: "50% 50%",
				...(shadow ? { filter: FACE_SHADOW } : {}),
			}}
		>
			<StickerArt e={props.e} size={S} />
		</View>
	);
}

/** 贴在气泡角上的可撕贴纸：入场「贴上」、拖拽 / 轻点「撕下」。
 *  `by` 决定入场从哪侧落位（助理从左、用户从右），贴纸外观两者一致。
 *  移除（拖过阈值 / 甩出 / 轻点 / 回车）回调 `onRemove`，由调用方改数据。 */
export function PeelSticker(props: {
	e: string;
	size?: number;
	by?: "me" | "bot";
	onRemove: () => void;
}) {
	const S = props.size ?? STICKER_SIZE;
	// 影那份剪影用同一套排版量：同一个字形、同一个位置，只是压黑 + 模糊。
	const { fontSize, lineHeight } = glyphMetrics(S);
	const still = reduceMotion();
	const baseTilt = stickerTilt(props.e);
	const fromX = props.by === "bot" ? -10 : 10;

	// peel：0 = 贴平，1 = 完全掀起。拖拽时 .set 直驱，松手 spring / timing。
	const peel = createAnimatedValue(0);
	const enter = createMotion({ initial: { opacity: 0, scale: 1.3, translateX: fromX, translateY: -12 } });
	const fly = createMotion();
	const dragging = signal(false);
	let removing = false;
	let peelNow = 0;
	let entered = false;

	// 掀起 → 绕底边 3D 翻起 + 微卷 + 抬升。
	const rotX = peel.interpolate({ inputRange: [0, 1], outputRange: ["0deg", "-58deg"] });
	const rotY = peel.interpolate({ inputRange: [0, 1], outputRange: ["0deg", "12deg"] });
	const curl = peel.interpolate({ inputRange: [0, 1], outputRange: [`${baseTilt}deg`, `${baseTilt - 16}deg`] });
	const lift = peel.interpolate({ inputRange: [0, 1], outputRange: [0, -6] });
	const grow = peel.interpolate({ inputRange: [0, 1], outputRange: [1, 1.05] });
	// 影：贴平时小而实，掀起时大而软、沉下去。
	const shOpacity = peel.interpolate({ inputRange: [0, 1], outputRange: [0.32, 0.16] });
	const shScale = peel.interpolate({ inputRange: [0, 1], outputRange: [1, 1.12] });
	const shDrop = peel.interpolate({ inputRange: [0, 1], outputRange: [1.5, 8] });

	// 入场：先 lifted 翘角，再压平——keyframes 在落 0 前留一档回弹。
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
	};

	// 轻点 / 回车走 onPress（onStartShouldSet 不接管， stationary 触摸留给按钮）；
	// 一旦移动超过阈值，PanResponder 接管做撕扯。
	const pan = PanResponder.create({
		onStartShouldSetPanResponder: () => false,
		onMoveShouldSetPanResponder: () => !removing,
		onPanResponderGrant: () => dragging.set(true),
		onPanResponderMove: (_e, g) => {
			if (removing) return;
			peelNow = Math.min(1, Math.hypot(g.dx, g.dy) / (S * 1.6));
			peel.set(peelNow);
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
			hoverStyle={{ scale: 1.06 }}
			activeStyle={{ scale: 0.96 }}
			focusStyle={{ boxShadow: FOCUS_RING }}
		>
			<View style={[{ width: "100%", height: "100%" }, still ? {} : enter.style, fly.style]}>
				{/* 影：emoji 压成黑剪影再模糊——白边那圈不另画，模糊本身就漫得过去。
				    贴平时小而实，掀起时随 peel 变大、下沉、变淡。 */}
				<View
					style={{
						position: "absolute",
						left: 0,
						top: 0,
						width: S,
						height: S,
						alignItems: "center",
						justifyContent: "center",
						opacity: shOpacity,
						transform: [{ translateY: shDrop }, { scale: shScale }],
					}}
				>
					<Text style={{ fontSize, lineHeight, filter: "brightness(0) blur(3px)" }}>
						{props.e}
					</Text>
				</View>
				{/* 贴纸本体：绕底边 3D 掀起 */}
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
						],
					}}
				>
					<StickerFace e={props.e} size={S} tilt={0} shadow={false} />
				</View>
			</View>
		</View>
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

/** 贴纸选择器（浮层内容）：一张纸底上摊开模切贴纸，逐颗错峰入场，悬停放大、
 *  按下缩回、键盘焦点有环。onPick 带上那颗的节点，调用方赶在浮层卸载前量飞行起点。 */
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
						<Button
							accessibilityLabel={m().label}
							onPress={() => props.onPick(m().e, nodes.get(m().e) ?? null)}
							style={{
								width: STICKER_CELL,
								height: STICKER_CELL,
								alignItems: "center",
								justifyContent: "center",
								borderRadius: 12,
								backgroundColor: "transparent",
								...MOTION_FEEDBACK,
							}}
							hoverStyle={{ backgroundColor: "rgba(0,0,0,0.05)", scale: 1.1 }}
							activeStyle={{ scale: 0.9 }}
							focusStyle={{ boxShadow: FOCUS_RING }}
						>
							<StickerFace e={m().e} size={STICKER_CELL * 0.86} />
						</Button>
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
