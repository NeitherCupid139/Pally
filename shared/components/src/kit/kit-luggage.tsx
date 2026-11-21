// LuggageCard —— 行李箱尺寸选择卡。
//
// 复刻自人工提供的 HTML 原型（Luggage Size Selector）：浅色卡面上一只等轴测
// 行李箱，三条尺寸标注线配白色读数药丸，下方 Volume / Max Weight / Good For
// 三格规格，底部四档分段选择器（Cabin / Medium / Large / Trunk）驱动整卡。
//
// NSH（[nsh.dev](https://nsh.dev/)）TSX 适配：
// 1. 原型的 SVG 行李箱与标注线：`<Canvas>` 2D 自绘（面用 `createLinearGradient`，
//    同 kit-stock；radial 地面阴影近似为三层同心椭圆逐层减淡）。
// 2. 读数药丸：绝对定位 View 叠在画布上（原型的 .dim-badge），随档位换字。
// 3. 规格换字：先 120ms 透明度下沉再换字（原型的 .updating）；reduceMotion() 直换。
// 4. 分段白药丸：轨道 onLayout 实测 + translateX / width 过渡（同 C-91 周条药丸，
//    首帧不播）。
// 5. 行李箱缩放：transform: scale 过渡（宿主 transitionProperty 白名单内，C-2 / C-22）。

import {
	Canvas,
	Text,
	View,
	reduceMotion,
	signal,
	type CanvasRenderingContext2D,
	type JSX,
	type ViewStyle,
} from "nsh";
import { Button } from "nsh/base";
import { T } from "./kit";
import { isMediumWidget, widgetFrameStyle, type WidgetSizeInput } from "./kit-widget";

const STAGE_W = 300;
const STAGE_H = 260;
const INK = "#1a1a1a";
const MUTED = "#8c8b88";
const LINE = "#b8b6b2";
const EASE_OUT = "cubic-bezier(0.22, 1, 0.36, 1)";

interface LuggageSize {
	label: string;
	/** 三维读数（cm）。 */
	h: number;
	w: number;
	d: number;
	volume: string;
	weight: string;
	goodFor: string;
	/** 舞台缩放（Medium 为 1）。 */
	scale: number;
}

const SIZES: LuggageSize[] = [
	{ label: "Cabin", h: 55, w: 40, d: 20, volume: "38 L", weight: "10 kg", goodFor: "2–3 days", scale: 0.86 },
	{ label: "Medium", h: 67, w: 45, d: 28, volume: "72 L", weight: "23 kg", goodFor: "1 week", scale: 1 },
	{ label: "Large", h: 76, w: 52, d: 31, volume: "102 L", weight: "28 kg", goodFor: "2 weeks", scale: 1.09 },
	{ label: "Trunk", h: 80, w: 42, d: 38, volume: "115 L", weight: "32 kg", goodFor: "2+ weeks", scale: 1.13 },
];

/** 等轴测行李箱：按原 SVG 逐路径搬进 Canvas（坐标即原 viewBox 300 × 260）。 */
function drawScene(cx: CanvasRenderingContext2D) {
	const TAU = Math.PI * 2;
	cx.clearRect(0, 0, STAGE_W, STAGE_H);

	// 地面软阴影
	cx.save();
	cx.translate(178, 216);
	cx.rotate((-8 * Math.PI) / 180);
	for (const [rx, alpha] of [[76, 0.12], [52, 0.07], [30, 0.03]] as const) {
		cx.beginPath();
		cx.ellipse(0, 0, rx, (rx * 18) / 76, 0, 0, TAU);
		cx.fillStyle = `rgba(0, 0, 0, ${alpha})`;
		cx.fill();
	}
	cx.restore();

	// 三条尺寸标注线与端点刻度（高 / 宽 / 深）
	cx.strokeStyle = LINE;
	cx.lineWidth = 1;
	cx.beginPath();
	cx.moveTo(68, 46); cx.lineTo(68, 196);
	cx.moveTo(63, 46); cx.lineTo(73, 46);
	cx.moveTo(63, 196); cx.lineTo(73, 196);
	cx.moveTo(92, 206); cx.lineTo(152, 226);
	cx.moveTo(89, 210); cx.lineTo(95, 202);
	cx.moveTo(149, 230); cx.lineTo(155, 222);
	cx.moveTo(172, 226); cx.lineTo(210, 212);
	cx.moveTo(170, 221); cx.lineTo(174, 231);
	cx.moveTo(208, 207); cx.lineTo(212, 217);
	cx.stroke();

	// 滚轮 ×3（先画，压在箱体后面）
	const wheel = (x: number, y: number, r: number, back: string, front: string) => {
		cx.fillStyle = "#c9c8c4";
		cx.beginPath();
		cx.roundRect(x - 4, y, 8, 7, 2);
		cx.fill();
		cx.lineWidth = 0.6;
		cx.beginPath();
		cx.ellipse(x - 2, y + 9, r, r + 1, 0, 0, TAU);
		cx.fillStyle = back;
		cx.fill();
		cx.strokeStyle = "#bdbcb8";
		cx.stroke();
		cx.beginPath();
		cx.ellipse(x + 3, y + 9, r, r + 1, 0, 0, TAU);
		cx.fillStyle = front;
		cx.fill();
		cx.strokeStyle = "#c5c4c0";
		cx.stroke();
	};
	wheel(104, 186, 5, "#d9d8d4", "#e8e7e3");
	wheel(194, 184, 5, "#d9d8d4", "#e8e7e3");
	wheel(158, 201, 5.5, "#d4d3cf", "#ecebe7");

	// 伸缩拉杆（背面）
	cx.fillStyle = "#d3d2ce";
	cx.beginPath();
	cx.roundRect(142, 25, 4, 16, 1.5);
	cx.fill();
	cx.beginPath();
	cx.roundRect(172, 30, 4, 16, 1.5);
	cx.fill();
	cx.beginPath();
	cx.moveTo(138, 25);
	cx.bezierCurveTo(138, 22, 141, 21, 145, 22);
	cx.lineTo(175, 28);
	cx.bezierCurveTo(178, 29, 179, 31, 178, 33);
	cx.lineTo(175, 34);
	cx.lineTo(140, 27);
	cx.closePath();
	cx.fillStyle = "#eae9e5";
	cx.fill();
	cx.lineWidth = 0.7;
	cx.strokeStyle = "#cfceca";
	cx.stroke();

	// 箱体侧面（右）
	const side = cx.createLinearGradient(162, 39, 204, 195);
	side.addColorStop(0, "#e2e1de");
	side.addColorStop(1, "#cac9c5");
	cx.beginPath();
	cx.moveTo(162, 48);
	cx.lineTo(194, 40);
	cx.bezierCurveTo(200, 39, 204, 43, 204, 50);
	cx.lineTo(204, 180);
	cx.bezierCurveTo(204, 187, 199, 193, 192, 195);
	cx.lineTo(162, 204);
	cx.closePath();
	cx.fillStyle = side;
	cx.fill();

	// 箱体顶面
	const top = cx.createLinearGradient(94, 32, 204, 58);
	top.addColorStop(0, "#ffffff");
	top.addColorStop(1, "#eae9e6");
	cx.beginPath();
	cx.moveTo(98, 44);
	cx.lineTo(132, 34);
	cx.bezierCurveTo(138, 32, 146, 32, 152, 33);
	cx.lineTo(194, 40);
	cx.bezierCurveTo(201, 41, 203, 46, 196, 48);
	cx.lineTo(162, 56);
	cx.bezierCurveTo(155, 58, 146, 58, 139, 56);
	cx.lineTo(100, 49);
	cx.bezierCurveTo(94, 47, 94, 45, 98, 44);
	cx.closePath();
	cx.fillStyle = top;
	cx.fill();

	// 箱体正面
	const front = cx.createLinearGradient(96, 42, 162, 205);
	front.addColorStop(0, "#f7f7f6");
	front.addColorStop(0.55, "#ececea");
	front.addColorStop(1, "#ddddda");
	cx.beginPath();
	cx.moveTo(96, 49);
	cx.bezierCurveTo(96, 44, 100, 42, 106, 43);
	cx.lineTo(152, 53);
	cx.bezierCurveTo(158, 54, 162, 58, 162, 64);
	cx.lineTo(162, 196);
	cx.bezierCurveTo(162, 202, 157, 205, 151, 203);
	cx.lineTo(105, 190);
	cx.bezierCurveTo(99, 188, 96, 184, 96, 178);
	cx.closePath();
	cx.fillStyle = front;
	cx.fill();

	// 拉链缝线
	cx.save();
	cx.setLineDash([2, 1]);
	cx.lineWidth = 1.2;
	cx.strokeStyle = "#bab9b5";
	cx.beginPath();
	cx.moveTo(180, 43);
	cx.lineTo(180, 198);
	cx.stroke();
	cx.restore();

	// 正面竖棱（原型的 skewY(11) 圆角竖条，逐条横向渐变）
	for (const x of [106, 119, 132, 145]) {
		cx.save();
		cx.transform(1, Math.tan((11 * Math.PI) / 180), 0, 1, 0, 0);
		const rib = cx.createLinearGradient(x, 0, x + 6, 0);
		rib.addColorStop(0, "#d5d4d0");
		rib.addColorStop(0.5, "#f4f4f2");
		rib.addColorStop(1, "#e0dfdc");
		cx.beginPath();
		cx.roundRect(x, 64, 6, 114, 3);
		cx.globalAlpha = 0.85;
		cx.fillStyle = rib;
		cx.fill();
		cx.restore();
	}

	// 顶部提手
	cx.beginPath();
	cx.moveTo(126, 39);
	cx.bezierCurveTo(126, 35, 130, 34, 134, 35);
	cx.lineTo(156, 39);
	cx.bezierCurveTo(160, 40, 161, 43, 159, 45);
	cx.lineTo(128, 40);
	cx.closePath();
	cx.fillStyle = "#e6e5e1";
	cx.fill();
	cx.lineWidth = 0.7;
	cx.strokeStyle = "#c8c7c3";
	cx.stroke();
}

/** 尺寸读数药丸（原型的 .dim-badge）：绝对定位叠在画布标注线旁。 */
function Reading(props: { x: number; y: number; value: string; compact?: boolean }) {
	return (
		<View
			style={{
				position: "absolute",
				left: props.x,
				top: props.y,
				backgroundColor: "#ffffff",
				borderRadius: 999,
				paddingHorizontal: props.compact ? 10 : 9,
				paddingVertical: 4,
				boxShadow: "0 2px 8px rgba(0, 0, 0, 0.06)",
			}}
		>
			<Text
				style={{
					fontSize: props.compact ? 13.5 : 11.5,
					lineHeight: props.compact ? 16 : 14,
					fontWeight: "500",
					color: "#4a4a48",
					numberOfLines: 1,
				}}
			>
				{props.value}
			</Text>
		</View>
	);
}

/** 规格格：小标签 + 大数值；换字时透明度下沉 120ms 再落新值。 */
function Spec(props: {
	label: string;
	value: string;
	updating: () => boolean;
	compact?: boolean;
	flex?: number;
}) {
	return (
		<View style={{ flex: props.flex ?? 1, minWidth: 0, gap: props.compact ? 2 : 4 }}>
			<Text
				style={{
					fontSize: props.compact ? 9 : 10,
					lineHeight: props.compact ? 12 : 13,
					fontWeight: "600",
					color: MUTED,
					numberOfLines: 1,
				}}
			>
				{props.label}
			</Text>
			<Text
				accessibilityLabel={props.value}
				style={{
					fontSize: props.compact ? 15 : 19,
					lineHeight: props.compact ? 19 : 24,
					fontWeight: "600",
					color: INK,
					numberOfLines: 1,
					opacity: props.updating() ? 0.35 : 1,
					transform: [{ translateY: props.updating() ? 2 : 0 }],
					transitionProperty: "opacity, transform",
					transitionDuration: 200,
				}}
			>
				{props.value}
			</Text>
		</View>
	);
}

export function LuggageCard(props: { size?: WidgetSizeInput; width?: number; style?: ViewStyle }) {
	const medium = isMediumWidget(props.size);
	const active = signal(1); // 选中档位（Medium）
	const shown = signal(1); // 展示数据的档位：慢 120ms 换字，让透明度下沉盖住跳变
	const updating = signal(false);
	const ready = signal(false); // 药丸测宽完成前不播过渡（首帧不播，同 C-91）
	const trackW = signal(0);
	let swapTimer: ReturnType<typeof setTimeout> | undefined;
	let readyScheduled = false;

	const select = (i: number) => {
		if (i === active()) return;
		if (reduceMotion()) {
			if (swapTimer !== undefined) clearTimeout(swapTimer);
			updating.set(false);
			active.set(i);
			shown.set(i);
			return;
		}
		active.set(i);
		updating.set(true);
		if (swapTimer !== undefined) clearTimeout(swapTimer);
		swapTimer = setTimeout(() => {
			shown.set(i);
			updating.set(false);
		}, 120);
	};

	const measureTrack = (w: number) => {
		trackW.set(w);
		if (!readyScheduled && w > 0) {
			readyScheduled = true;
			requestAnimationFrame(() => ready.set(true));
		}
	};

	const shownSize = () => SIZES[shown()];
	const segPad = medium ? 4 : 3;
	const segH = medium ? 34 : 28;
	const segW = () => Math.max(0, (trackW() - segPad * 2) / 4);
	const stageBaseScale = medium ? 0.8 : 0.56;

	const renderHeader = () => (
		<View style={{ flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", gap: 8 }}>
			<Text
				style={{
					fontSize: medium ? 20 : 15,
					lineHeight: medium ? 24 : 20,
					fontWeight: "600",
					color: INK,
				}}
			>
				Luggage
			</Text>
			<Text
				style={{
					fontSize: medium ? 12 : 10.5,
					lineHeight: medium ? 16 : 14,
					fontWeight: "500",
					color: MUTED,
					numberOfLines: 1,
					opacity: updating() ? 0.35 : 1,
					transitionProperty: "opacity",
					transitionDuration: 200,
				}}
			>
				{`${shownSize().h} × ${shownSize().w} × ${shownSize().d} cm`}
			</Text>
		</View>
	);

	const renderStage = () => (
		<View
			style={{
				width: STAGE_W,
				height: STAGE_H,
				marginTop: medium ? -6 : -4,
				transform: [{ scale: stageBaseScale * SIZES[active()].scale }],
				transitionProperty: "transform",
				transitionDuration: 450,
				transitionTimingFunction: EASE_OUT,
			}}
		>
			<Canvas style={{ width: STAGE_W, height: STAGE_H }} draw={(cx) => drawScene(cx)} />
			<Reading x={medium ? 24 : 8} y={103} value={`${shownSize().h} cm`} compact={!medium} />
			<Reading x={medium ? 90 : 82} y={medium ? 230 : 229} value={`${shownSize().w} cm`} compact={!medium} />
			<Reading x={medium ? 218 : 215} y={medium ? 214 : 213} value={`${shownSize().d} cm`} compact={!medium} />
		</View>
	);

	const renderSpecs = () => (
		<View style={{ flexDirection: "row", gap: medium ? 10 : 6, paddingHorizontal: 2 }}>
			<Spec label="VOLUME" value={shownSize().volume} updating={updating} compact={!medium} flex={1} />
			<Spec label="MAX WEIGHT" value={shownSize().weight} updating={updating} compact={!medium} flex={1.05} />
			<Spec label="GOOD FOR" value={shownSize().goodFor} updating={updating} compact={!medium} flex={1.25} />
		</View>
	);

	const renderSegments = () => (
		<View
			onLayout={({ bounds }) => measureTrack(bounds.size.width)}
			style={{
				position: "relative",
				flexDirection: "row",
				padding: segPad,
				borderRadius: 999,
				backgroundColor: "rgba(215, 213, 208, 0.45)",
				boxShadow: "inset 0 1px 3px rgba(0, 0, 0, 0.05)",
			}}
		>
			<View
				style={{
					position: "absolute",
					top: segPad,
					left: segPad,
					width: segW(),
					height: segH,
					borderRadius: 999,
					backgroundColor: "#ffffff",
					boxShadow: "0 4px 12px rgba(0, 0, 0, 0.08), 0 1px 3px rgba(0, 0, 0, 0.04)",
					transform: [{ translateX: segW() * active() }],
					zIndex: 0,
					pointerEvents: "none",
					...(ready() && !reduceMotion()
						? {
								transitionProperty: "transform, width",
								transitionDuration: 350,
								transitionTimingFunction: EASE_OUT,
							}
						: {}),
				}}
			/>
			{SIZES.map((s, i) => (
				<Button
					onPress={() => select(i)}
					selected={active() === i}
					accessibilityLabel={`切换到 ${s.label} 档`}
					style={{
						flex: 1,
						height: segH,
						borderRadius: 999,
						alignItems: "center",
						justifyContent: "center",
						backgroundColor: "transparent",
						zIndex: 1,
					}}
				>
					<Text
						style={{
							fontSize: medium ? 12.5 : 11.5,
							lineHeight: medium ? 17 : 15,
							fontWeight: active() === i ? "600" : "500",
							color: active() === i ? INK : "#6e6d6a",
							numberOfLines: 1,
							transitionProperty: "color",
							transitionDuration: 250,
						}}
					>
						{s.label}
					</Text>
				</Button>
			))}
		</View>
	);

	return (
		<View
			role="group"
			accessibilityLabel="行李箱尺寸选择"
			style={{
				...widgetFrameStyle(props.size, props.width),
				alignSelf: "flex-start",
				borderRadius: 28,
				borderWidth: 1,
				borderColor: "rgba(255, 255, 255, 0.7)",
				paddingHorizontal: medium ? 22 : 14,
				paddingTop: medium ? 18 : 12,
				paddingBottom: medium ? 18 : 12,
				...(medium
					? { flexDirection: "row", alignItems: "stretch", gap: 16 }
					: { gap: 6 }),
				backgroundImage: "linear-gradient(180deg, #faf9f7 0%, #f3f2ef 100%)",
				boxShadow:
					"0 24px 60px rgba(0, 0, 0, 0.08), 0 4px 16px rgba(0, 0, 0, 0.03), inset 0 1px 0 rgba(255, 255, 255, 0.9)",
				...props.style,
			}}
		>
			{medium ? (
				<>
					{/* 左侧舞台：画布 + 读数药丸，随档位整体缩放 */}
					<View style={{ width: 248, alignItems: "center", justifyContent: "center" }}>
						{renderStage()}
					</View>
					{/* 右侧信息区：标题 + 三格规格 + 四档分段选择器 */}
					<View style={{ flex: 1, minWidth: 0, justifyContent: "space-between", paddingVertical: 4 }}>
						{renderHeader()}
						{renderSpecs()}
						{renderSegments()}
					</View>
				</>
			) : (
				<>
					{renderHeader()}
					{/* 舞台：按小卡剩余高度等比缩放，确保四档都不裁切 */}
					<View style={{ flex: 1, minHeight: 0, alignItems: "center", justifyContent: "center" }}>
						{renderStage()}
					</View>
					{renderSpecs()}
					{renderSegments()}
				</>
			)}
		</View>
	);
}

/** 画廊示例：同屏展示 small（300×300）与 medium（600×300）。 */
export function LuggageDemo() {
	return (
		<View style={{ flexDirection: "row", flexWrap: "wrap", gap: 24, alignItems: "flex-start" }}>
			<View style={{ gap: 8 }}>
				<Text style={{ fontSize: 11, fontWeight: "600", letterSpacing: 0.6, color: T.muted }}>Small · 300 × 300</Text>
				<LuggageCard size="small" />
			</View>
			<View style={{ gap: 8 }}>
				<Text style={{ fontSize: 11, fontWeight: "600", letterSpacing: 0.6, color: T.muted }}>Medium · 600 × 300</Text>
				<LuggageCard size="medium" />
			</View>
		</View>
	);
}
