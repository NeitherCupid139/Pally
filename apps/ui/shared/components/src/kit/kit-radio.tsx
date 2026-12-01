// RadioWidget —— 复古收音机卡。
//
// 复刻自人工提供的 HTML 原型（复古电台组件）：浅色圆角机身 + 顶部扬声器网格
// （喇叭锥藏在网格后，播放时微微震动）+ 底部深色调频面板（台号 / 台名 /
// 播放钮 / 分隔线 / 五档刻度）+ 标志性红色调频指针；点刻度换台，指针滑到
// 对应刻度。
//
// NSH（[nsh.dev](https://nsh.dev/)）TSX 适配：
// 1. 网格遮罩（repeating linear-gradient）与喇叭锥（radial-gradient 圆）：
//    一张 `<Canvas>` 自绘，锥用 `createRadialGradient`，draw 读 `phase` 信号
//    逐 tick 重绘（Canvas 的 draw 追踪信号，同 kit-stock）。
// 2. 喇叭震动（原型的 CSS animation alternate）：60ms tick 推相位（0→1 对应
//    scale 1→1.03→1 的完整呼吸），暂停即归零（原型移除动画类同样直接回弹）；
//    reduceMotion 时不起 tick，锥保持静止。
// 3. 指针位移：原型过渡 `left`，NSH 走 translateX + transform 过渡
//    （350ms 同一条 cubic-bezier）；reduceMotion 时直落。
// 4. 原型本就无音源，播放是纯状态演示，不做「模拟播放」标注。

import {
	Canvas,
	Text,
	View,
	effect,
	reduceMotion,
	signal,
	type CanvasRenderingContext2D,
	type ViewStyle,
} from "nsgo";
import { Button } from "nsgo/base";
import { Icons } from "../Icons";

const BODY_BG = "#f2f3f5";
const BODY_SIZE = 340;
const GRILLE_H = 186;
const PANEL_H = 120;
const PANEL_W = BODY_SIZE - 24; // 机身 padding 12 × 2
const CONE_R = 87.5;
const TAU = Math.PI * 2;
const EASE_OUT = "cubic-bezier(0.22, 1, 0.36, 1)";

/** 喇叭震动的完整呼吸周期（原型 1.2s alternate × 2）与推进步长。 */
const PULSE_MS = 2400;
const TICK_MS = 60;

const STATIONS = [
	{ freq: "FM 88.7", label: "88.7", name: "经典音乐广播", pos: 0.14 },
	{ freq: "FM 93.4", label: "93.4", name: "清晨新闻资讯", pos: 0.32 },
	{ freq: "FM 97.2", label: "97.2", name: "深夜情感电台", pos: 0.51 },
	{ freq: "FM 102.5", label: "102.5", name: "城市怀旧金曲台", pos: 0.71 },
	{ freq: "FM 107.3", label: "107.3", name: "爵士与蓝调", pos: 0.88 },
];

/** 扬声器区：喇叭锥（播放时呼吸震动）+ 网格遮罩压在上面。 */
function drawGrille(cx: CanvasRenderingContext2D, w: number, h: number, phase: number) {
	cx.clearRect(0, 0, w, h);
	const scale = 1 + 0.03 * ((1 - Math.cos(phase * TAU)) / 2);

	// 喇叭锥：radial-gradient 圆，整体按 scale 缩放
	cx.save();
	cx.translate(w / 2, h / 2);
	cx.scale(scale, scale);
	const cone = cx.createRadialGradient(0, 0, 0, 0, 0, CONE_R);
	cone.addColorStop(0, "rgba(90, 95, 105, 0.45)");
	cone.addColorStop(0.36, "rgba(90, 95, 105, 0.35)");
	cone.addColorStop(0.38, "rgba(120, 125, 135, 0.22)");
	cone.addColorStop(0.68, "rgba(120, 125, 135, 0.12)");
	cone.addColorStop(0.7, "rgba(90, 95, 105, 0.28)");
	cone.addColorStop(0.74, "rgba(90, 95, 105, 0)");
	cx.beginPath();
	cx.arc(0, 0, CONE_R, 0, TAU);
	cx.fillStyle = cone;
	cx.fill();
	cx.restore();

	// 网格遮罩：11px 格 + 3px 亮线，偏移 2px（原型的 repeating linear-gradient）
	cx.fillStyle = "rgba(242, 243, 245, 0.85)";
	for (let x = 2; x < w; x += 11) cx.fillRect(x, 0, 3, h);
	for (let y = 2; y < h; y += 11) cx.fillRect(0, y, w, 3);
}

export function RadioWidget(props: { style?: ViewStyle }) {
	const station = signal(3); // 原型默认 102.5
	const playing = signal(false);
	const phase = signal(0); // 震动相位 0→1；暂停归零 = 回弹到 scale 1
	let tickTimer: ReturnType<typeof setTimeout> | undefined;

	// 播放中推震动相位（effect 清理挂起定时器；reduceMotion 不起 tick）
	effect(() => {
		if (!playing() || reduceMotion()) return;
		const tick = () => {
			phase.set((phase() + TICK_MS / PULSE_MS) % 1);
			tickTimer = setTimeout(tick, TICK_MS);
		};
		tickTimer = setTimeout(tick, TICK_MS);
		return () => {
			if (tickTimer !== undefined) {
				clearTimeout(tickTimer);
				tickTimer = undefined;
			}
		};
	});

	const togglePlayback = () => {
		const next = !playing();
		playing.set(next);
		if (!next) phase.set(0);
	};

	const needleX = () => STATIONS[station()].pos * PANEL_W - 3;

	return (
		<View
			role="group"
			accessibilityLabel="复古收音机"
			style={{
				width: BODY_SIZE,
				height: BODY_SIZE,
				borderRadius: 56,
				backgroundColor: BODY_BG,
				padding: 12,
				gap: 10,
				boxShadow:
					"0 20px 40px rgba(0, 0, 0, 0.5), inset 0 2px 4px rgba(255, 255, 255, 0.9), inset 0 -3px 6px rgba(0, 0, 0, 0.12)",
				...props.style,
			}}
		>
			{/* 顶部扬声器区 */}
			<View
				aria-hidden
				style={{
					height: GRILLE_H,
					borderTopLeftRadius: 44,
					borderTopRightRadius: 44,
					borderBottomLeftRadius: 12,
					borderBottomRightRadius: 12,
					backgroundColor: "#d6d9de",
					overflow: "hidden",
					boxShadow: "inset 0 2px 6px rgba(0, 0, 0, 0.15), 0 1px 0 rgba(255, 255, 255, 0.8)",
				}}
			>
				<Canvas
					style={{ width: PANEL_W, height: GRILLE_H }}
					draw={(cx) => drawGrille(cx, PANEL_W, GRILLE_H, phase())}
				/>
			</View>

			{/* 底部调频面板 */}
			<View
				style={{
					height: PANEL_H,
					borderTopLeftRadius: 12,
					borderTopRightRadius: 12,
					borderBottomLeftRadius: 44,
					borderBottomRightRadius: 44,
					backgroundImage: "linear-gradient(180deg, #2b2c30 0%, #1b1c1f 52%, #111214 100%)",
					boxShadow: "inset 0 2px 5px rgba(0, 0, 0, 0.8), inset 0 -1px 2px rgba(255, 255, 255, 0.15)",
					paddingHorizontal: 20,
					paddingTop: 14,
					paddingBottom: 18,
					justifyContent: "space-between",
					overflow: "hidden",
				}}
			>
				{/* 玻璃反光（原型的 ::before） */}
				<View
					aria-hidden
					style={{
						position: "absolute",
						top: 0,
						left: 0,
						width: PANEL_W,
						height: 54,
						pointerEvents: "none",
						backgroundImage: "linear-gradient(180deg, rgba(255, 255, 255, 0.08) 0%, rgba(255, 255, 255, 0) 100%)",
					}}
				/>

				{/* 红色调频指针 */}
				<View
					aria-hidden
					style={{
						position: "absolute",
						top: 0,
						left: 0,
						height: PANEL_H,
						pointerEvents: "none",
						width: 6,
						zIndex: 1,
						backgroundImage: "linear-gradient(90deg, #b30000 0%, #ff2d20 50%, #990000 100%)",
						boxShadow: "0 0 8px rgba(255, 45, 32, 0.65)",
						transform: [{ translateX: needleX() }],
						...(reduceMotion()
							? {}
							: {
									transitionProperty: "transform",
									transitionDuration: 350,
									transitionTimingFunction: EASE_OUT,
								}),
					}}
				/>

				{/* 台号 / 台名 + 播放钮 */}
				<View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", zIndex: 2 }}>
					<View style={{ gap: 2 }}>
						<Text
							accessibilityLabel={STATIONS[station()].freq}
							style={{ fontSize: 12, lineHeight: 16, fontWeight: "600", letterSpacing: 0.8, color: "#ff453a" }}
						>
							{STATIONS[station()].freq}
						</Text>
						<Text
							style={{ fontSize: 16, lineHeight: 20, fontWeight: "600", letterSpacing: 0.3, color: "#f5f5f7", numberOfLines: 1 }}
						>
							{STATIONS[station()].name}
						</Text>
					</View>
					<Button
						onPress={togglePlayback}
						accessibilityLabel={`${playing() ? "暂停" : "播放"} ${STATIONS[station()].name}`}
						style={{
							width: 34,
							height: 34,
							borderRadius: 999,
							borderWidth: 1,
							borderColor: "rgba(255, 255, 255, 0.2)",
							backgroundColor: "rgba(255, 255, 255, 0.1)",
							alignItems: "center",
							justifyContent: "center",
							...(reduceMotion()
								? {}
								: {
										transitionProperty: "background-color, transform",
										transitionDuration: 150,
										transitionTimingFunction: "ease-out",
									}),
						}}
						hoverStyle={{ backgroundColor: "rgba(255, 255, 255, 0.2)" }}
						activeStyle={{ transform: [{ scale: 0.94 }] }}
					>
						<Icons name={playing() ? "pause" : "play"} size={14} color="#ffffff" />
					</Button>
				</View>

				{/* 分隔线 */}
				<View aria-hidden style={{ height: 1, backgroundColor: "rgba(255, 255, 255, 0.1)", marginVertical: 4, zIndex: 2 }} />

				{/* 电台刻度尺 */}
				<View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingVertical: 4, zIndex: 2 }}>
					{STATIONS.map((item, index) => (
					<Button
						onPress={() => station.set(index)}
						accessibilityLabel={`调到 ${item.label}`}
							style={{
								paddingHorizontal: 4,
								paddingVertical: 2,
								borderRadius: 6,
								backgroundColor: "transparent",
								transitionProperty: "background-color, color",
								transitionDuration: 200,
								transitionTimingFunction: "ease",
							}}
						>
							<Text
								style={{
									fontSize: 12,
									lineHeight: 16,
									fontWeight: station() === index ? "600" : "500",
									color: station() === index ? "#ffffff" : "#8e8e93",
								}}
							>
								{item.label}
							</Text>
						</Button>
					))}
				</View>
			</View>
		</View>
	);
}

/** 画廊示例：整卡自带交互，直接挂载。 */
export function RadioDemo() {
	return <RadioWidget />;
}
