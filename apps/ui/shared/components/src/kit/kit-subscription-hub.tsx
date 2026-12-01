// ConnectAppsCard —— 旋转圆环连接应用引导卡（small 300×300 / medium 600×300）。
//
// 视觉规格：
// - 纯白圆角方卡（#FFFFFF、borderRadius 32、1px 轻描边 rgba(0,0,0,0.06)）；
// - 排布一整圈 12 枚圆角应用图标（邮件 / 日历 / GitHub / 提醒事项 / Slack / Notion
//   交错两轮，沿圆环匀速顺时针旋转，原生 keyframes 在 UI 线程循环，零 JS 帧回调）；
// - 点击任意图标或左下角「连接应用」主按钮（复用套件 `StyledButton`）可触发沿圆环双向扩散的弹性波浪；
// - 左下角深色标题「连接你的常用应用」、灰阶副标题与套件主按钮「连接应用」。

import {
	Canvas,
	Text,
	View,
	createAnimatedValue,
	effect,
	reduceMotion,
	type CanvasRenderingContext2D,
	type CanvasSize,
} from "nsgo";
import { StyledButton } from "./kit";
import { isMediumWidget, widgetFrameStyle, type WidgetSizeInput } from "./kit-widget";
import { TEase } from "./motion";

export type ConnectAppId =
	| "mail"
	| "calendar"
	| "github"
	| "reminders"
	| "slack"
	| "notion";

export type HubAppBrand = ConnectAppId;

export interface ConnectAppsCardProps {
	/** 卡片尺寸：small（300×300）或 medium（600×300）。 */
	size?: WidgetSizeInput;
	/** 左下主标题（默认 "连接你的\n常用应用"）。 */
	title?: string;
	/** 左下辅助说明（默认 "一键接入邮件、日程与待办，让助理帮你高效处理。"）。 */
	description?: string;
	/** 按钮文案（默认 "连接应用"）。 */
	actionLabel?: string;
	/** 点击按钮时的回调。 */
	onAction?: () => void;
	/** 可选次要按钮文案（如引导流的 "跳过，不连应用"）。 */
	secondaryActionLabel?: string;
	/** 点击次要按钮时的回调。 */
	onSecondaryAction?: () => void;
	testID?: string;
}

export type SubscriptionHubCardProps = ConnectAppsCardProps;

const APP_LABELS: Record<ConnectAppId, string> = {
	mail: "邮件",
	calendar: "日历",
	github: "GitHub",
	reminders: "提醒事项",
	slack: "Slack",
	notion: "Notion",
};

/** 圆环上的 12 枚应用（6 个常用应用深浅交错两轮，360° 连续无断层）。 */
const RING_APPS: readonly ConnectAppId[] = [
	"mail",
	"calendar",
	"github",
	"reminders",
	"slack",
	"notion",
	"mail",
	"calendar",
	"github",
	"reminders",
	"slack",
	"notion",
];

/** 每枚图标在切线角度基础上的轻微个性偏角（保持手摆错落感）。 */
const RING_TILT_OFFSETS: readonly number[] = [
	-10, 12, 8, -14, -6, 10, -8, 14, 6, -12, -8, 10,
];

interface RingSpec {
	cx: number;
	cy: number;
	radius: number;
	iconSize: number;
}

const SMALL_RING: RingSpec = {
	cx: 56,
	cy: 232,
	radius: 192,
	iconSize: 72,
};

const MEDIUM_RING: RingSpec = {
	cx: 256,
	cy: 232,
	radius: 198,
	iconSize: 76,
};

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

/** 在 74×74 视框内绘制 6 枚高清圆角连接应用图标。 */
function drawAppTile(
	app: ConnectAppId,
	cx: CanvasRenderingContext2D,
	size: CanvasSize,
) {
	const w = size.width;
	const h = size.height;
	cx.clearRect(0, 0, w, h);
	cx.save();
	cx.scale(w / 74, h / 74);

	switch (app) {
		case "mail": {
			// 亮蓝底 + 白色信封
			traceSquircle(cx, 0, 0, 74, 74, 18);
			const g = cx.createLinearGradient(0, 0, 0, 74);
			g.addColorStop(0, "#3898FF");
			g.addColorStop(1, "#1668E8");
			cx.fillStyle = g;
			cx.fill();

			traceSquircle(cx, 15, 22, 44, 30, 5);
			cx.fillStyle = "#FFFFFF";
			cx.fill();

			cx.strokeStyle = "#1D74F0";
			cx.lineWidth = 3;
			cx.lineCap = "round";
			cx.lineJoin = "round";
			cx.beginPath();
			cx.moveTo(17.5, 25);
			cx.lineTo(37, 40.5);
			cx.lineTo(56.5, 25);
			cx.stroke();
			break;
		}

		case "calendar": {
			// 纯白底 + 顶部红栏 + 日期圆点矩阵
			traceSquircle(cx, 0, 0, 74, 74, 18);
			cx.fillStyle = "#F7F7F9";
			cx.fill();

			cx.save();
			traceSquircle(cx, 0, 0, 74, 74, 18);
			cx.clip();
			cx.fillStyle = "#FF3B30";
			cx.fillRect(0, 0, 74, 24);
			cx.restore();

			// 顶部挂环小点
			cx.fillStyle = "rgba(255,255,255,0.85)";
			cx.beginPath();
			cx.arc(24, 12, 3, 0, Math.PI * 2);
			cx.arc(50, 12, 3, 0, Math.PI * 2);
			cx.fill();

			// 日历日期圆点矩阵（突出高亮当日）
			const cols = [21, 37, 53];
			const rows = [38, 53];
			for (let r = 0; r < rows.length; r++) {
				for (let c = 0; c < cols.length; c++) {
					const active = r === 0 && c === 1;
					cx.fillStyle = active ? "#FF3B30" : "#D1D1D6";
					cx.beginPath();
					cx.arc(cols[c]!, rows[r]!, active ? 6.2 : 4.2, 0, Math.PI * 2);
					cx.fill();
				}
			}
			break;
		}

		case "github": {
			// 深墨黑底 + 白色 Git 分支图标志
			traceSquircle(cx, 0, 0, 74, 74, 18);
			cx.fillStyle = "#141417";
			cx.fill();

			cx.strokeStyle = "#FFFFFF";
			cx.lineWidth = 4.4;
			cx.lineCap = "round";
			cx.lineJoin = "round";

			// 主干线
			cx.beginPath();
			cx.moveTo(26, 22);
			cx.lineTo(26, 52);
			cx.stroke();

			// 分支弧线
			cx.beginPath();
			cx.moveTo(48, 26);
			cx.bezierCurveTo(48, 39, 26, 36, 26, 48);
			cx.stroke();

			// 三个节点圆环
			const nodes: [number, number][] = [
				[26, 20],
				[26, 54],
				[48, 24],
			];
			for (const [nx, ny] of nodes) {
				cx.fillStyle = "#141417";
				cx.beginPath();
				cx.arc(nx, ny, 6.2, 0, Math.PI * 2);
				cx.fill();
				cx.strokeStyle = "#FFFFFF";
				cx.lineWidth = 3.6;
				cx.stroke();
			}
			break;
		}

		case "reminders": {
			// 纯白底 + 蓝/红/橙三色圆点与清单横条
			traceSquircle(cx, 0, 0, 74, 74, 18);
			cx.fillStyle = "#F7F7F9";
			cx.fill();

			const items: [number, string][] = [
				[23, "#0A84FF"],
				[37, "#FF3B30"],
				[51, "#FF9500"],
			];
			for (const [y, dotColor] of items) {
				cx.fillStyle = dotColor;
				cx.beginPath();
				cx.arc(21, y, 4.6, 0, Math.PI * 2);
				cx.fill();

				traceSquircle(cx, 31, y - 2.6, 27, 5.2, 2.6);
				cx.fillStyle = "#C7C7CC";
				cx.fill();
			}
			break;
		}

		case "slack": {
			// 深紫底 + 四色协作井字胶囊
			traceSquircle(cx, 0, 0, 74, 74, 18);
			cx.fillStyle = "#3F1142";
			cx.fill();

			const bars: [number, number, number, number, string][] = [
				[18, 27, 17, 7, "#36C5F0"],
				[39, 18, 7, 17, "#2EB67D"],
				[39, 40, 17, 7, "#ECB22E"],
				[28, 39, 7, 17, "#E01E5A"],
			];
			for (const [x, y, bw, bh, fill] of bars) {
				traceSquircle(cx, x, y, bw, bh, 3.5);
				cx.fillStyle = fill;
				cx.fill();
			}
			const dots: [number, number, string][] = [
				[31.5, 21.5, "#36C5F0"],
				[52.5, 31.5, "#2EB67D"],
				[42.5, 52.5, "#ECB22E"],
				[21.5, 42.5, "#E01E5A"],
			];
			for (const [dx, dy, fill] of dots) {
				cx.fillStyle = fill;
				cx.beginPath();
				cx.arc(dx, dy, 3.6, 0, Math.PI * 2);
				cx.fill();
			}
			break;
		}

		case "notion": {
			// 纯白底 + 墨黑圆角书页框 + 几何 N
			traceSquircle(cx, 0, 0, 74, 74, 18);
			cx.fillStyle = "#F5F5F7";
			cx.fill();

			traceSquircle(cx, 16, 16, 42, 42, 8);
			cx.strokeStyle = "#141416";
			cx.lineWidth = 3.2;
			cx.stroke();

			cx.strokeStyle = "#141416";
			cx.lineWidth = 4.2;
			cx.lineCap = "round";
			cx.lineJoin = "round";
			cx.beginPath();
			cx.moveTo(27, 48);
			cx.lineTo(27, 26);
			cx.lineTo(47, 48);
			cx.lineTo(47, 26);
			cx.stroke();
			break;
		}
	}

	// 图标边缘微弱高光内描边
	traceSquircle(cx, 0.5, 0.5, 73, 73, 17.5);
	cx.strokeStyle =
		app === "calendar" || app === "reminders" || app === "notion"
			? "rgba(0, 0, 0, 0.08)"
			: "rgba(255, 255, 255, 0.14)";
	cx.lineWidth = 1;
	cx.stroke();

	cx.restore();
}

export function ConnectAppsCard(props: ConnectAppsCardProps) {
	const medium = isMediumWidget(props.size);
	const ring = medium ? MEDIUM_RING : SMALL_RING;
	const still = reduceMotion();
	const count = RING_APPS.length;
	const wheelSize = ring.radius * 2 + ring.iconSize;
	const halfWheel = wheelSize / 2;
	const halfIcon = ring.iconSize / 2;

	const spin = createAnimatedValue(0);
	const spinDeg = spin.interpolate({
		inputRange: [0, 1],
		outputRange: ["0deg", "360deg"],
	});
	const pops = RING_APPS.map(() => createAnimatedValue(1));
	const timers = new Set<ReturnType<typeof setTimeout>>();

	if (!still) {
		void spin.keyframes([0, 1], {
			duration: 28000,
			iterations: "infinite",
			easing: "linear",
		});
	}

	effect(() => () => {
		for (const t of timers) clearTimeout(t);
		timers.clear();
		void spin.stop();
		for (const p of pops) void p.stop();
	});

	/** 沿圆环双向扩散触发弹性波浪。 */
	const triggerArcWave = (originIdx = 0) => {
		if (still) return;
		RING_APPS.forEach((_, i) => {
			const raw = Math.abs(i - originIdx);
			const dist = Math.min(raw, count - raw);
			const id = setTimeout(() => {
				timers.delete(id);
				void pops[i]!.keyframes([1, 1.14, 0.96, 1], {
					duration: 420,
					easing: TEase.smoothOut,
				});
			}, dist * 55);
			timers.add(id);
		});
	};

	const title = () => props.title ?? (medium ? "连接你的常用应用" : "连接你的\n常用应用");
	const description = () =>
		props.description ??
		(medium
			? "一键接入邮件、日程、待办与协作工具，让助理帮你高效处理。"
			: "一键接入邮件、日程与待办，让助理帮你高效处理。");
	const actionLabel = () => props.actionLabel ?? "连接应用";

	const actionButton = (
		<View style={{ flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
			<StyledButton
				label={actionLabel}
				variant={0}
				size={medium ? "md" : "sm"}
				onPress={() => {
					triggerArcWave(0);
					props.onAction?.();
				}}
			/>
			{props.secondaryActionLabel && props.onSecondaryAction ? (
				<StyledButton
					label={props.secondaryActionLabel}
					variant={4}
					size="sm"
					onPress={props.onSecondaryAction}
				/>
			) : null}
		</View>
	);

	const renderRingIcons = () => (
		<View
			style={{
				position: "absolute",
				left: ring.cx - halfWheel,
				top: ring.cy - halfWheel,
				width: wheelSize,
				height: wheelSize,
				transform: [{ rotate: spinDeg }],
			}}
		>
			{RING_APPS.map((app, i) => {
				const angleDeg = (i * 360) / count - 120;
				const rad = (angleDeg * Math.PI) / 180;
				const x = halfWheel + ring.radius * Math.cos(rad) - halfIcon;
				const y = halfWheel + ring.radius * Math.sin(rad) - halfIcon;
				const tileAngle = angleDeg + 90 + (RING_TILT_OFFSETS[i] ?? 0);
				return (
					<View
						role="button"
						accessibilityLabel={`连接应用 ${APP_LABELS[app]}`}
						onPress={() => triggerArcWave(i)}
						style={{
							position: "absolute",
							left: x,
							top: y,
							width: ring.iconSize,
							height: ring.iconSize,
							borderRadius: 18,
							boxShadow: "0 8px 20px -6px rgba(0, 0, 0, 0.16), 0 2px 6px rgba(0, 0, 0, 0.08)",
							cursor: "pointer",
							transform: [
								{ rotate: `${tileAngle}deg` },
								{ scale: pops[i]! },
							],
						}}
					>
						<Canvas
							style={{ width: ring.iconSize, height: ring.iconSize }}
							draw={(cx, size) => drawAppTile(app, cx, size)}
						/>
					</View>
				);
			})}
		</View>
	);

	return (
		<View
			testID={props.testID}
			style={[
				widgetFrameStyle(props.size),
				{
					position: "relative",
					borderRadius: 32,
					backgroundColor: "#FFFFFF",
					borderWidth: 1,
					borderColor: "rgba(0, 0, 0, 0.06)",
					boxShadow: "0 12px 36px -14px rgba(0, 0, 0, 0.14), 0 1px 4px rgba(0, 0, 0, 0.04)",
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
									lineHeight: 28,
									fontWeight: "600",
									letterSpacing: -0.4,
									color: "#18181B",
								}}
							>
								{title()}
							</Text>
							<Text
								style={{
									fontSize: 13.5,
									lineHeight: 19,
									fontWeight: "500",
									color: "rgba(0, 0, 0, 0.52)",
								}}
							>
								{description()}
							</Text>
						</View>
						<View style={{ paddingTop: 2 }}>{actionButton}</View>
					</View>
					<View style={{ flex: 1, height: "100%", position: "relative" }}>
						{renderRingIcons()}
					</View>
				</>
			) : (
				<>
					{/* 旋转圆环图标层 */}
					<View
						style={{
							position: "absolute",
							top: 0,
							right: 0,
							bottom: 0,
							left: 0,
						}}
					>
						{renderRingIcons()}
					</View>

					{/* 左下角文案与连接按钮 */}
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
								fontSize: 16,
								lineHeight: 21,
								fontWeight: "600",
								letterSpacing: -0.25,
								color: "#18181B",
							}}
						>
							{title()}
						</Text>
						<Text
							style={{
								fontSize: 12.5,
								lineHeight: 17.5,
								fontWeight: "500",
								color: "rgba(0, 0, 0, 0.52)",
							}}
						>
							{description()}
						</Text>
						<View style={{ paddingTop: 4 }}>{actionButton}</View>
					</View>
				</>
			)}
		</View>
	);
}

/** @deprecated 已更名为 `ConnectAppsCard`，保留导出以兼容旧引用。 */
export const SubscriptionHubCard = ConnectAppsCard;
