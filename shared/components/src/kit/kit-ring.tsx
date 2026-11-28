// RingCard —— 环形占比 / 目标进度原型卡：Canvas 360° 甜甜圈环 + 环心大读数 + 占比明细。
//
// 通用动态原型组件，自动支持「单段进度环」与「多段构成甜甜圈」两种形态：
// 宏量营养（MacrosCard）、饮水（WaterCard）、步数（StepsCard）、目标进度（GoalCard）、
// 预算执行（BudgetCard）、税后工资构成（SalaryCard）均作为薄适配层由此原型派生。

import {
	Canvas,
	Text,
	View,
	colorScheme,
	type CanvasRenderingContext2D,
} from "nsh";
import { T } from "./kit";
import {
	WIDGET_NUM,
	isMediumWidget,
	widgetAlpha,
	widgetSurfaceStyle,
	type WidgetSizeInput,
} from "./kit-widget";

export interface RingSlice {
	/** 名称（如「蛋白质」「已喝」「税后到手」）。 */
	label: string;
	/** 数值（用于算弧长占比）。 */
	value: number;
	/** 语义色（#rrggbb）。 */
	color: string;
	/** 右侧主展示文本（如「140 g」「¥18,200」）。 */
	display: string;
	/** 辅助说明（如「560 千卡」「25%」）。 */
	sub?: string;
}

export interface RingCardProps {
	/** 卡片标题。 */
	title: string;
	/** 顶栏右侧状态胶囊文案。 */
	badgeText?: string;
	/** 状态胶囊主色（缺省取第一段颜色）。 */
	badgeColor?: string;
	/** 环心主读数（如「2,200」「72%」「18,200」）。 */
	centerValue: string;
	/** 环心下方小字说明（如「千卡 / 天」「已达标」）。 */
	centerLabel?: string;
	/** 环的构成段（1 段且提供 total 时画单段进度环；多段时画多色甜甜圈）。 */
	slices: RingSlice[];
	/** 单段进度环的目标总额（缺省按 slices 之和 100% 铺满）。 */
	total?: number;
	/** 底部口径说明（medium 左栏底部）。 */
	note?: string;
	/** 卡片尺寸：small（300×300）/ medium（600×300）。 */
	size?: WidgetSizeInput;
	width?: number;
	testID?: string;
	accessibilityLabel?: string;
}

/** 绘制 360° 甜甜圈环或单段进度环（从 12 点钟方向顺时针起画）。 */
function drawRing(
	cx: CanvasRenderingContext2D,
	size: number,
	slices: RingSlice[],
	total: number | undefined,
	trackColor: string,
) {
	cx.clearRect(0, 0, size, size);
	const lineW = size > 156 ? 14 : 11;
	const half = size / 2;
	const r = half - lineW / 2 - 4;
	const startTop = -Math.PI / 2;

	// 底轨
	cx.beginPath();
	cx.arc(half, half, r, 0, Math.PI * 2);
	cx.lineWidth = lineW;
	cx.strokeStyle = trackColor;
	cx.stroke();

	const positive = slices.filter((s) => s.value > 0);
	if (positive.length === 0) return;

	if (total !== undefined && total > 0 && positive.length === 1) {
		// 单段进度环：封顶 100%
		const ratio = Math.min(1, positive[0]!.value / total);
		if (ratio <= 0) return;
		cx.beginPath();
		cx.arc(half, half, r, startTop, startTop + Math.PI * 2 * ratio, false);
		cx.lineWidth = lineW;
		cx.lineCap = "round";
		cx.strokeStyle = positive[0]!.color;
		cx.stroke();
		return;
	}

	// 多段甜甜圈
	const sum = total && total > 0 ? total : positive.reduce((n, s) => n + s.value, 0);
	if (!(sum > 0)) return;
	const gap = positive.length > 1 ? 0.08 : 0;
	const usable = Math.max(0.2, Math.PI * 2 - gap * positive.length);
	let cursor = startTop + gap / 2;
	for (const s of positive) {
		const span = Math.max(0.04, (s.value / sum) * usable);
		cx.beginPath();
		cx.arc(half, half, r, cursor, cursor + span, false);
		cx.lineWidth = lineW;
		cx.lineCap = "round";
		cx.strokeStyle = s.color;
		cx.stroke();
		cursor += span + gap;
	}
}

export function RingCard(props: RingCardProps) {
	const medium = isMediumWidget(props.size);
	const accentHex = props.badgeColor ?? props.slices[0]?.color ?? T.accent;
	const tintAlpha = () => (colorScheme() === "dark" ? 0.16 : 0.09);
	const badgeAlpha = () => (colorScheme() === "dark" ? 0.18 : 0.11);
	const trackColor = () =>
		colorScheme() === "dark" ? "rgba(250,250,250,0.08)" : "rgba(24,24,27,0.06)";

	const ringSize = medium ? 168 : 146;

	const topBar = (
		<View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
			<Text style={{ fontSize: 14, lineHeight: 20, fontWeight: "600", color: T.foreground, flex: 1, minWidth: 0, numberOfLines: 1 }}>
				{props.title}
			</Text>
			<If when={!!props.badgeText}>
				<View
					style={{
						paddingHorizontal: 8,
						paddingVertical: 3,
						borderRadius: 999,
						backgroundColor: widgetAlpha(accentHex, badgeAlpha()),
						flexShrink: 0,
					}}
				>
					<Text style={{ ...WIDGET_NUM, fontSize: 11, lineHeight: 14, fontWeight: "600", color: accentHex }}>
						{props.badgeText}
					</Text>
				</View>
			</If>
		</View>
	);

	const ringBlock = (
		<View style={{ width: ringSize, height: ringSize, alignSelf: "center", position: "relative", alignItems: "center", justifyContent: "center" }}>
			<Canvas
				style={{ width: ringSize, height: ringSize }}
				draw={(cx) => drawRing(cx, ringSize, props.slices, props.total, trackColor())}
			/>
			<View
				style={{
					position: "absolute",
					left: 16,
					right: 16,
					alignItems: "center",
					justifyContent: "center",
					gap: 1,
					pointerEvents: "none",
				}}
			>
				<Text
					style={{
						...WIDGET_NUM,
						fontSize: props.centerValue.length > 6 ? (medium ? 22 : 19) : (medium ? 30 : 26),
						lineHeight: medium ? 34 : 30,
						fontWeight: "600",
						letterSpacing: -1,
						color: T.foreground,
						numberOfLines: 1,
					}}
					adjustsFontSizeToFit
				>
					{props.centerValue}
				</Text>
				<If when={!!props.centerLabel}>
					<Text style={{ fontSize: 11, lineHeight: 14, color: T.muted, numberOfLines: 1 }}>
						{props.centerLabel}
					</Text>
				</If>
			</View>
		</View>
	);

	const visibleSmall = props.slices.slice(0, 3);
	const visibleMedium = props.slices.slice(0, 4);

	return (
		<View
			testID={props.testID ?? "ring-card"}
			role="group"
			accessibilityLabel={props.accessibilityLabel ?? `${props.title} ${props.centerValue}`}
			style={{
				...widgetSurfaceStyle(props.size, props.width),
				padding: medium ? 20 : 16,
				flexDirection: medium ? "row" : "column",
				gap: medium ? 20 : 0,
			}}
		>
			<If
				when={medium}
				else={
					<View style={{ flex: 1, justifyContent: "space-between" }}>
						{topBar}
						{ringBlock}

						{/* 底部三列图例指标 */}
						<View style={{ flexDirection: "row", gap: 8 }}>
							{visibleSmall.map((s) => (
								<View style={{ flex: 1, minWidth: 0 }}>
									<View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
										<View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: s.color, flexShrink: 0 }} />
										<Text style={{ fontSize: 11, lineHeight: 14, color: T.muted, numberOfLines: 1 }}>
											{s.label}
										</Text>
									</View>
									<Text style={{ ...WIDGET_NUM, fontSize: 13.5, lineHeight: 18, fontWeight: "600", color: T.foreground, numberOfLines: 1 }}>
										{s.display}
									</Text>
								</View>
							))}
						</View>
					</View>
				}
			>
				{/* Medium 左栏：标题 + 环形图 + 口径 */}
				<View style={{ width: 232, flexShrink: 0, justifyContent: "space-between" }}>
					{topBar}
					{ringBlock}
					<If when={!!props.note} else={<View style={{ height: 4 }} />}>
						<Text style={{ fontSize: 11, lineHeight: 15, color: T.muted, textAlign: "center", numberOfLines: 1 }}>
							{props.note}
						</Text>
					</If>
				</View>

				<View style={{ width: 1, backgroundColor: T.surfaceSeparator }} />

				{/* Medium 右栏：带色条的构成明细 */}
				<View style={{ flex: 1, minWidth: 0, justifyContent: "center", gap: 8 }}>
					{visibleMedium.map((s) => (
						<View
							style={{
								flexDirection: "row",
								alignItems: "center",
								gap: 12,
								paddingVertical: 10,
								paddingLeft: 10,
								paddingRight: 14,
								borderRadius: 12,
								backgroundColor: widgetAlpha(s.color, tintAlpha()),
							}}
						>
							<View style={{ width: 3, alignSelf: "stretch", borderRadius: 2, backgroundColor: s.color }} />
							<View style={{ flex: 1, minWidth: 0 }}>
								<Text style={{ fontSize: 13, lineHeight: 18, fontWeight: "600", color: T.foreground, numberOfLines: 1 }}>
									{s.label}
								</Text>
								<If when={!!s.sub}>
									<Text style={{ ...WIDGET_NUM, fontSize: 11, lineHeight: 15, color: T.muted, numberOfLines: 1 }}>
										{s.sub}
									</Text>
								</If>
							</View>
							<Text style={{ ...WIDGET_NUM, fontSize: 15, lineHeight: 20, fontWeight: "600", color: T.foreground, flexShrink: 0 }}>
								{s.display}
							</Text>
						</View>
					))}
				</View>
			</If>
		</View>
	);
}
