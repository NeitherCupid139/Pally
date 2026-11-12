// sticker —— 模切贴纸（die-cut sticker）：贴纸外观 + 「贴上 / 撕下」动效。
//
// 复刻 sticker.oooo.so（CatsJuice/sticker-forge）的撕贴手感。NSH 没有 WebGL，
// 用原生通道等价落地（与挂绳工牌 kit-lanyard 同一套 PanResponder + 动画值 idioms）：
//   外观 = 白色模切圆角方 + 居中 emoji + 确定性微倾 + 乙烯基高光 + 软阴影；
//   贴上 = 入场先 lifted（角翘起），再「啪」地压平——peel 动画值走 keyframes
//          落 0，外层 createMotion 负责淡入 / 落位，那一下必须有回弹；
//   撕下 = 抓住拖拽，peel 0→1 驱动绕底边的 3D 掀起（rotateX/rotateY + perspective）
//          + 右上角 Canvas 卷角（露白背、带折痕高光）+ 阴影随之变大变软；
//          拖过阈值或甩出即飞走移除，没拖够 spring 归位；轻点 / 键盘回车也撕下。
// 减弱动效（reduceMotion）时直接落到静止态，不播入场与飞行。
//
// 业务状态（贴在哪条消息、谁贴的）在调用方；这里只画与回调。选择器与飞行体
// 复用 reaction-motion 的错峰入场 / 弧线飞行口径，聊天页与画廊共用这一份。

import {
	Canvas,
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
import {
	useEntrances,
	type ReactionEmoji,
	type ReactionFlight,
} from "./reaction-motion";

/** 气泡角上的默认贴纸边长。 */
export const STICKER_SIZE = 40;

/** 聊天页选择器的一套贴纸（12 颗，6 列 × 2 行）。 */
export const STICKER_CHAT_SET: ReactionEmoji[] = [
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

/** 一颗静态模切贴纸：白色圆角方 + emoji + 高光 + 软阴影 + 微倾。
 *  `tilt` 缺省按 emoji 算；PeelSticker 自己管旋转，传 0 关掉这里的倾。
 *  `shadow` 关掉时由调用方画可动阴影（PeelSticker 的阴影随掀起变化）。 */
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
				transform: [{ rotate: `${tilt}deg` }],
				transformOrigin: "50% 50%",
			}}
		>
			<View
				style={{
					width: S,
					height: S,
					borderRadius: S * 0.3,
					backgroundColor: "#ffffff",
					borderWidth: 1,
					borderColor: "rgba(0,0,0,0.07)",
					alignItems: "center",
					justifyContent: "center",
					overflow: "hidden",
					...(shadow
						? { boxShadow: "0 2px 6px rgba(0,0,0,0.18), 0 1px 2px rgba(0,0,0,0.12)" }
						: {}),
				}}
			>
				{/* 乙烯基高光：左上亮、右下极淡暗，给贴纸一点厚度 */}
				<View
					style={{
						position: "absolute",
						left: 0,
						top: 0,
						right: 0,
						bottom: 0,
						pointerEvents: "none",
						backgroundImage:
							"linear-gradient(135deg, rgba(255,255,255,0.95) 0%, rgba(255,255,255,0) 44%, rgba(0,0,0,0.04) 100%)",
					}}
				/>
				<Text style={{ fontSize: S * 0.56, lineHeight: S * 0.62 }}>{props.e}</Text>
			</View>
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

	// 掀起 → 3D 绕底边翻起 + 微卷 + 抬升；阴影随之变大、变软、下沉。
	const rotX = peel.interpolate({ inputRange: [0, 1], outputRange: ["0deg", "-62deg"] });
	const rotY = peel.interpolate({ inputRange: [0, 1], outputRange: ["0deg", "12deg"] });
	const curl = peel.interpolate({ inputRange: [0, 1], outputRange: [`${baseTilt}deg`, `${baseTilt - 18}deg`] });
	const lift = peel.interpolate({ inputRange: [0, 1], outputRange: [0, -7] });
	const grow = peel.interpolate({ inputRange: [0, 1], outputRange: [1, 1.06] });
	const shOpacity = peel.interpolate({ inputRange: [0, 1], outputRange: [0.3, 0.16] });
	const shScale = peel.interpolate({ inputRange: [0, 1], outputRange: [1, 1.22] });
	const shDrop = peel.interpolate({ inputRange: [0, 1], outputRange: [3, 11] });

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
		peel.set(0.55);
		void peel.keyframes([0.55, 0.68, 0.12, 0], { duration: 660, easing: EASE_ARRIVAL });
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
					transformOrigin: "50% 100%",
					...MOTION_FEEDBACK,
				},
				dragging() ? { cursor: "grabbing" as const } : { cursor: "grab" as const },
			]}
			hoverStyle={{ scale: 1.07 }}
			activeStyle={{ scale: 0.96 }}
			focusStyle={{ boxShadow: FOCUS_RING }}
		>
			<View style={[{ width: "100%", height: "100%" }, still ? {} : enter.style, fly.style]}>
				{/* 软阴影：贴平时小而实，掀起时大而软 */}
				<View
					style={{
						position: "absolute",
						left: 2,
						top: 0,
						width: S - 4,
						height: S - 4,
						borderRadius: S * 0.3,
						backgroundColor: "#000000",
						filter: "blur(5px)",
						pointerEvents: "none",
						opacity: shOpacity,
						transform: [{ translateY: shDrop }, { scale: shScale }],
					}}
				/>
				{/* 贴纸本体：绕底边 3D 掀起 */}
				<View
					style={{
						width: "100%",
						height: "100%",
						transformOrigin: "28% 100%",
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
					{/* 卷角：右上角露出的白背，随掀起长大，带折痕与高光 */}
					<Canvas
						style={{ position: "absolute", left: 0, top: 0, width: S, height: S, pointerEvents: "none" }}
						draw={(cx) => {
							const f = peel.mul(S * 0.74);
							const ax = f.mul(-1).add(S);
							const ctrlX = f.mul(-0.12).add(S);
							const ctrlY = f.mul(0.12);
							const tipX = f.mul(-0.46).add(S);
							const tipY = f.mul(0.46);
							const grad = cx.createLinearGradient(0, 0, S, S);
							grad.addColorStop(0, "rgba(226,226,230,1)");
							grad.addColorStop(0.55, "rgba(250,250,251,1)");
							grad.addColorStop(1, "rgba(255,255,255,1)");
							cx.beginPath();
							cx.moveTo(ax, 0);
							cx.quadraticCurveTo(ctrlX, ctrlY, S, f);
							cx.lineTo(tipX, tipY);
							cx.closePath();
							cx.fillStyle = grad;
							cx.shadowColor = "rgba(0,0,0,0.22)";
							cx.shadowBlur = 4;
							cx.shadowOffsetY = 1;
							cx.fill();
							cx.shadowColor = "transparent";
							cx.beginPath();
							cx.moveTo(ax, 0);
							cx.quadraticCurveTo(ctrlX, ctrlY, S, f);
							cx.strokeStyle = "rgba(0,0,0,0.1)";
							cx.lineWidth = 1;
							cx.stroke();
						}}
					/>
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

/** 贴纸选择器（浮层内容）：模切贴纸网格，逐颗错峰入场，悬停放大、按下缩回、
 *  键盘焦点有环。onPick 带上那颗的节点，调用方赶在浮层卸载前量飞行起点。 */
export function StickerPicker(props: {
	emojis?: ReactionEmoji[];
	onPick: (emoji: string, node: ViewRef | null) => void;
}) {
	const still = reduceMotion();
	const emojis = props.emojis ?? STICKER_CHAT_SET;
	const nodes = new Map<string, ViewRef>();
	const entrances = useEntrances(emojis.length, () => true, still, 220);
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
				backgroundColor: "#FFFFFF",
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
							hoverStyle={{ backgroundColor: "rgba(0,0,0,0.05)", scale: 1.12 }}
							activeStyle={{ scale: 0.9 }}
							focusStyle={{ boxShadow: FOCUS_RING }}
						>
							<StickerFace e={m().e} size={STICKER_CELL * 0.8} />
						</Button>
					</View>
				)}
			</Each>
		</View>
	);
}

/** 从选择器沿弧线飞向气泡角的那一颗（坐标是宿主容器相对坐标，调用方用
 *  pagePosition 差值算）。落定回调 onLand，调用方再让角上的贴纸播「贴上」。 */
export function FlyingSticker(props: { f: ReactionFlight; onLand: () => void; still: boolean }) {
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
			<StickerFace e={f.e} size={34} />
		</View>
	);
}