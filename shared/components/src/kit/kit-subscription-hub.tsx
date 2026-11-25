// SubscriptionHubCard —— 弧形应用图标轮盘订阅管理卡（small 300×300 / medium 600×300）。
//
// 视觉规格（复刻参考图）：
// - 深炭灰圆角方卡（#212123、borderRadius 32、1px 银灰细描边 rgba(255,255,255,0.22)）；
// - 右上方至右下角沿圆弧排布 6 枚倾斜的大号圆角应用图标（Framer 蓝标、Dribbble 粉篮球、
//   Netflix 红 N、Spotify 绿声波、Apple 黑苹果、几何蓝标），边缘被卡片圆角自然裁切；
// - 每枚图标带原生 UI 线程轻浮呼吸动效，点击任意图标或左下角金属质感「Get App」按钮
//   可触发沿圆弧依次传递的波浪弹跳；
// - 左下角银白标题「Manage Your Subscriptions」、灰阶副标题与拉丝银灰渐变胶囊按钮「Get App」。

import {
	Canvas,
	Path2D,
	Text,
	View,
	createAnimatedValue,
	effect,
	reduceMotion,
	type AnimatedValue,
	type CanvasRenderingContext2D,
	type CanvasSize,
} from "nsh";
import { Button } from "nsh/base";
import { isMediumWidget, widgetFrameStyle, type WidgetSizeInput } from "./kit-widget";
import { FOCUS_RING, MOTION_FEEDBACK, TEase } from "./motion";

export type HubAppBrand =
	| "framer-top"
	| "dribbble"
	| "netflix"
	| "spotify"
	| "apple"
	| "framer-bottom";

export interface SubscriptionHubCardProps {
	/** 卡片尺寸：small（300×300）或 medium（600×300）。 */
	size?: WidgetSizeInput;
	/** 左下主标题（默认 "Manage Your\nSubscriptions"）。 */
	title?: string;
	/** 左下辅助说明（默认 "Keep Track Of All Your\nSubscriptions In One\nPlace."）。 */
	description?: string;
	/** 按钮文案（默认 "Get App"）。 */
	actionLabel?: string;
	/** 点击按钮时的回调。 */
	onAction?: () => void;
	testID?: string;
}

interface ArcSlot {
	brand: HubAppBrand;
	x: number;
	y: number;
	size: number;
	angle: number;
}

/** small（300×300）圆弧上的 6 个图标槽位（严格还原参考图位置、尺寸与倾角）。 */
const SMALL_ARC_SLOTS: readonly ArcSlot[] = [
	{ brand: "framer-top", x: -20, y: 20, size: 74, angle: -18 },
	{ brand: "dribbble", x: 54, y: -4, size: 74, angle: 16 },
	{ brand: "netflix", x: 122, y: 38, size: 74, angle: 31 },
	{ brand: "spotify", x: 168, y: 100, size: 74, angle: -25 },
	{ brand: "apple", x: 194, y: 174, size: 74, angle: -5 },
	{ brand: "framer-bottom", x: 182, y: 244, size: 74, angle: 25 },
];

/** medium（600×300）右侧舞台上的 6 个图标槽位。 */
const MEDIUM_ARC_SLOTS: readonly ArcSlot[] = [
	{ brand: "framer-top", x: 6, y: 16, size: 78, angle: -18 },
	{ brand: "dribbble", x: 86, y: -6, size: 78, angle: 16 },
	{ brand: "netflix", x: 160, y: 36, size: 78, angle: 31 },
	{ brand: "spotify", x: 210, y: 102, size: 78, angle: -25 },
	{ brand: "apple", x: 238, y: 176, size: 78, angle: -5 },
	{ brand: "framer-bottom", x: 224, y: 246, size: 78, angle: 25 },
];

/** 用 quadraticCurveTo 构建平滑圆角方形路径（不依赖 roundRect）。 */
function traceSquircle(
	cx: CanvasRenderingContext2D,
	x: number,
	y: number,
	w: number,
	h: number,
	r: number,
) {
	const rad = Math.min(r, w / 2, h / 2);
	cx.beginPath();
	cx.moveTo(x + rad, y);
	cx.lineTo(x + w - rad, y);
	cx.quadraticCurveTo(x + w, y, x + w, y + rad);
	cx.lineTo(x + w, y + h - rad);
	cx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
	cx.lineTo(x + rad, y + h);
	cx.quadraticCurveTo(x, y + h, x, y + h - rad);
	cx.lineTo(x, y + rad);
	cx.quadraticCurveTo(x, y, x + rad, y);
	cx.closePath();
}

/** 在 74×74 视框内绘制 6 枚高清圆角应用图标。 */
function drawAppTile(
	brand: HubAppBrand,
	cx: CanvasRenderingContext2D,
	size: CanvasSize,
) {
	const w = size.width;
	const h = size.height;
	cx.clearRect(0, 0, w, h);
	cx.save();
	cx.scale(w / 74, h / 74);

	switch (brand) {
		case "framer-top": {
			traceSquircle(cx, 0, 0, 74, 74, 18);
			cx.fillStyle = "#2456FF";
			cx.fill();

			// 白色几何折纸 F 标志（贴左缘裁切感）
			cx.fillStyle = "#FFFFFF";
			const top = new Path2D();
			top.moveTo(0, 17);
			top.lineTo(39, 17);
			top.lineTo(39, 34);
			top.lineTo(18, 34);
			top.closePath();
			cx.fill(top);

			const mid = new Path2D();
			mid.moveTo(0, 34);
			mid.lineTo(22, 34);
			mid.lineTo(39, 50);
			mid.lineTo(19, 50);
			mid.lineTo(19, 63);
			mid.lineTo(0, 45);
			mid.closePath();
			cx.fill(mid);
			break;
		}

		case "dribbble": {
			traceSquircle(cx, 0, 0, 74, 74, 18);
			cx.fillStyle = "#F5F5F7";
			cx.fill();

			// 粉色篮球主体
			const ball = new Path2D();
			ball.arc(37, 37, 23.5, 0, Math.PI * 2);
			cx.fillStyle = "#E84C88";
			cx.fill(ball);

			// 篮球内部经纬弧线（裁剪在球体内）
			cx.save();
			cx.clip(ball);
			cx.strokeStyle = "#B2245B";
			cx.lineWidth = 3.2;
			cx.lineCap = "round";

			// 纵贯主缝线
			cx.beginPath();
			cx.moveTo(27, 11);
			cx.quadraticCurveTo(43, 36, 40, 63);
			cx.stroke();

			// 横贯弧线
			cx.beginPath();
			cx.moveTo(11, 35);
			cx.quadraticCurveTo(37, 25, 62, 38);
			cx.stroke();

			// 下部弧线
			cx.beginPath();
			cx.moveTo(16, 52);
			cx.quadraticCurveTo(38, 39, 60, 50);
			cx.stroke();
			cx.restore();

			// 外圈深粉描边
			cx.strokeStyle = "#B2245B";
			cx.lineWidth = 3.2;
			cx.stroke(ball);
			break;
		}

		case "netflix": {
			traceSquircle(cx, 0, 0, 74, 74, 18);
			cx.fillStyle = "#0E0E10";
			cx.fill();

			// 左竖暗红柱
			cx.fillStyle = "#B1060F";
			cx.fillRect(23, 17, 9, 40);

			// 右竖暗红柱
			cx.fillRect(42, 17, 9, 40);

			// 中间亮红斜向缎带
			const slash = new Path2D();
			slash.moveTo(23, 17);
			slash.lineTo(32, 17);
			slash.lineTo(51, 57);
			slash.lineTo(42, 57);
			slash.closePath();
			cx.fillStyle = "#E50914";
			cx.fill(slash);
			break;
		}

		case "spotify": {
			traceSquircle(cx, 0, 0, 74, 74, 18);
			cx.fillStyle = "#2A2A2D";
			cx.fill();

			// 翠绿圆盘
			cx.fillStyle = "#1ED760";
			cx.beginPath();
			cx.arc(37, 37, 23.5, 0, Math.PI * 2);
			cx.fill();

			// 三道弧形黑色声波纹
			cx.strokeStyle = "#18181A";
			cx.lineCap = "round";

			cx.lineWidth = 3.6;
			cx.beginPath();
			cx.moveTo(24, 30);
			cx.quadraticCurveTo(38, 25, 51, 33);
			cx.stroke();

			cx.lineWidth = 3.2;
			cx.beginPath();
			cx.moveTo(26, 38);
			cx.quadraticCurveTo(37, 34, 48, 40.5);
			cx.stroke();

			cx.lineWidth = 2.8;
			cx.beginPath();
			cx.moveTo(28.5, 45.5);
			cx.quadraticCurveTo(37, 42.5, 45, 47.5);
			cx.stroke();
			break;
		}

		case "apple": {
			traceSquircle(cx, 0, 0, 74, 74, 18);
			cx.fillStyle = "#F5F5F7";
			cx.fill();

			// 侧倾的经典黑色苹果剪影（严格对齐参考图角度）
			cx.save();
			cx.translate(36, 38);
			cx.rotate(1.18);
			cx.fillStyle = "#0B0B0C";

			const body = new Path2D();
			body.moveTo(0, -13);
			body.bezierCurveTo(5, -18, 15, -17, 17, -7);
			body.bezierCurveTo(11, -3, 11, 5, 17, 9);
			body.bezierCurveTo(15, 16, 10, 21, 5, 21);
			body.bezierCurveTo(2, 21, 1, 19, -2, 19);
			body.bezierCurveTo(-5, 19, -7, 21, -10, 21);
			body.bezierCurveTo(-16, 21, -21, 12, -21, 2);
			body.bezierCurveTo(-21, -9, -14, -17, -6, -17);
			body.bezierCurveTo(-3, -17, -1, -13, 0, -13);
			body.closePath();
			cx.fill(body);

			// 苹果叶片
			const leaf = new Path2D();
			leaf.moveTo(0, -16);
			leaf.quadraticCurveTo(1, -24, 9, -25);
			leaf.quadraticCurveTo(9, -17, 0, -16);
			leaf.closePath();
			cx.fill(leaf);
			cx.restore();
			break;
		}

		case "framer-bottom": {
			traceSquircle(cx, 0, 0, 74, 74, 18);
			cx.fillStyle = "#2456FF";
			cx.fill();

			cx.fillStyle = "#FFFFFF";
			const p1 = new Path2D();
			p1.moveTo(18, 30);
			p1.lineTo(37, 18);
			p1.lineTo(54, 18);
			p1.lineTo(37, 36);
			p1.closePath();
			cx.fill(p1);

			const p2 = new Path2D();
			p2.moveTo(37, 36);
			p2.lineTo(56, 36);
			p2.lineTo(37, 56);
			p2.lineTo(20, 56);
			p2.closePath();
			cx.fill(p2);
			break;
		}
	}

	// 图标边缘微弱高光内描边
	traceSquircle(cx, 0.5, 0.5, 73, 73, 17.5);
	cx.strokeStyle =
		brand === "dribbble" || brand === "apple"
			? "rgba(0, 0, 0, 0.06)"
			: "rgba(255, 255, 255, 0.14)";
	cx.lineWidth = 1;
	cx.stroke();

	cx.restore();
}

export function SubscriptionHubCard(props: SubscriptionHubCardProps) {
	const medium = isMediumWidget(props.size);
	const slots = medium ? MEDIUM_ARC_SLOTS : SMALL_ARC_SLOTS;
	const still = reduceMotion();

	const floats = slots.map(() => createAnimatedValue(0));
	const pops = slots.map(() => createAnimatedValue(1));
	const timers = new Set<ReturnType<typeof setTimeout>>();

	if (!still) {
		slots.forEach((_, i) => {
			void floats[i]!.keyframes([0, -3.5, 3.5, 0], {
				duration: 2800 + i * 180,
				delay: i * 220,
				iterations: "infinite",
				easing: TEase.inOut,
			});
		});
	}

	effect(() => () => {
		for (const t of timers) clearTimeout(t);
		timers.clear();
		for (const f of floats) void f.stop();
		for (const p of pops) void p.stop();
	});

	/** 沿圆弧顺序触发一道弹性波浪。 */
	const triggerArcWave = (originIdx = 0) => {
		if (still) return;
		slots.forEach((_, i) => {
			const dist = Math.abs(i - originIdx);
			const id = setTimeout(() => {
				timers.delete(id);
				void pops[i]!.keyframes([1, 1.14, 0.96, 1], {
					duration: 420,
					easing: TEase.smoothOut,
				});
			}, dist * 65);
			timers.add(id);
		});
	};

	const title = () => props.title ?? "Manage Your\nSubscriptions";
	const description = () =>
		props.description ?? "Keep Track Of All Your\nSubscriptions In One\nPlace.";
	const actionLabel = () => props.actionLabel ?? "Get App";

	const getAppButton = (
		<Button
			accessibilityLabel={actionLabel()}
			onPress={() => {
				triggerArcWave(0);
				props.onAction?.();
			}}
			style={{
				alignSelf: "flex-start",
				height: medium ? 34 : 30,
				paddingHorizontal: medium ? 16 : 14,
				borderRadius: 9,
				alignItems: "center",
				justifyContent: "center",
				backgroundColor: "#A6A6AB",
				backgroundImage: "linear-gradient(180deg, #C8C8CD 0%, #8E8E93 100%)",
				borderWidth: 1,
				borderColor: "rgba(255, 255, 255, 0.32)",
				boxShadow: "0 2px 6px rgba(0, 0, 0, 0.35), inset 0 1px 0 rgba(255, 255, 255, 0.45)",
				...MOTION_FEEDBACK,
			}}
			hoverStyle={{
				backgroundImage: "linear-gradient(180deg, #D4D4D8 0%, #9E9EA3 100%)",
			}}
			activeStyle={{
				transform: [{ scale: 0.96 }],
			}}
			focusStyle={{ boxShadow: FOCUS_RING }}
		>
			<Text
				style={{
					fontSize: medium ? 13 : 12,
					fontWeight: "700",
					letterSpacing: -0.2,
					color: "#222224",
				}}
			>
				{actionLabel()}
			</Text>
		</Button>
	);

	const renderArcIcons = () =>
		slots.map((slot, i) => (
			<View
				role="button"
				accessibilityLabel={`订阅应用 ${slot.brand}`}
				onPress={() => triggerArcWave(i)}
				style={{
					position: "absolute",
					left: slot.x,
					top: slot.y,
					width: slot.size,
					height: slot.size,
					borderRadius: 18,
					boxShadow: "0 10px 24px -6px rgba(0, 0, 0, 0.52)",
					cursor: "pointer",
					transform: [
						{ translateY: floats[i]! },
						{ rotate: `${slot.angle}deg` },
						{ scale: pops[i]! },
					],
				}}
			>
				<Canvas
					style={{ width: slot.size, height: slot.size }}
					draw={(cx, size) => drawAppTile(slot.brand, cx, size)}
				/>
			</View>
		));

	return (
		<View
			testID={props.testID}
			style={[
				widgetFrameStyle(props.size),
				{
					position: "relative",
					borderRadius: 32,
					backgroundColor: "#222224",
					backgroundImage: "linear-gradient(145deg, #262628 0%, #1D1D1F 100%)",
					borderWidth: 1,
					borderColor: "rgba(255, 255, 255, 0.20)",
					boxShadow: "0 18px 40px -16px rgba(0, 0, 0, 0.48), 0 2px 6px rgba(0, 0, 0, 0.24)",
					overflow: "hidden",
					flexDirection: medium ? "row" : "column",
				},
			]}
		>
			{medium ? (
				<>
					<View
						style={{
							width: 276,
							height: "100%",
							paddingLeft: 28,
							paddingRight: 12,
							paddingVertical: 28,
							justifyContent: "flex-end",
							gap: 14,
							zIndex: 2,
						}}
					>
						<View style={{ gap: 8 }}>
							<Text
								style={{
									fontSize: 22,
									lineHeight: 27,
									fontWeight: "600",
									letterSpacing: -0.4,
									color: "#DCDCE0",
								}}
							>
								{title()}
							</Text>
							<Text
								style={{
									fontSize: 13.5,
									lineHeight: 18.5,
									fontWeight: "500",
									color: "#8E8E93",
								}}
							>
								{description()}
							</Text>
						</View>
						<View style={{ paddingTop: 2 }}>{getAppButton}</View>
					</View>
					<View style={{ flex: 1, height: "100%", position: "relative" }}>
						{renderArcIcons()}
					</View>
				</>
			) : (
				<>
					{/* 圆弧图标层 */}
					<View
						style={{
							position: "absolute",
							top: 0,
							right: 0,
							bottom: 0,
							left: 0,
						}}
					>
						{renderArcIcons()}
					</View>

					{/* 左下角文案与金属胶囊按钮 */}
					<View
						style={{
							position: "absolute",
							left: 26,
							bottom: 24,
							width: 152,
							gap: 10,
							zIndex: 2,
						}}
					>
						<Text
							style={{
								fontSize: 15.5,
								lineHeight: 20,
								fontWeight: "600",
								letterSpacing: -0.25,
								color: "#D8D8DC",
							}}
						>
							{title()}
						</Text>
						<Text
							style={{
								fontSize: 12.5,
								lineHeight: 16.5,
								fontWeight: "500",
								color: "#8E8E93",
							}}
						>
							{description()}
						</Text>
						<View style={{ paddingTop: 4 }}>{getAppButton}</View>
					</View>
				</>
			)}
		</View>
	);
}
