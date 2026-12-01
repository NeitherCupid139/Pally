// GaugeCard —— 精密弧形仪表盘原型卡：Canvas 200° 分段弧尺 + 游标圆点 + 居中主读数 + 语义分档。
//
// 通用动态原型组件，支持任意「区间分档读数」场景派生：
// 健康指标（BmiCard）、体脂率（BodyFatCard）、空气质量（AqiCard）、
// 颜色对比度（ContrastCard）、热量缺口（DeficitCard）均作为薄适配层由此原型派生。

import {
	Canvas,
	Text,
	View,
	colorScheme,
	signal,
	type CanvasRenderingContext2D,
	type JSX,
} from "nsgo";
import { Button } from "nsgo/base";
import { T } from "./kit";
import {
	WIDGET_NUM,
	isMediumWidget,
	widgetAlpha,
	widgetPalette,
	widgetSurfaceStyle,
	type WidgetSizeInput,
	type WidgetSurface,
} from "./kit-widget";

export interface GaugeSegment {
	/** 该段权重（决定在弧线上的占比）。 */
	weight: number;
	/** 语义色（#rrggbb）。 */
	color: string;
	/** 档位名称（如「正常」「良」「AA」）。 */
	label: string;
	/** 档位区间文案（如「18.5–24」）。 */
	range?: string;
}

export interface GaugeMetric {
	label: string;
	value: string;
	unit?: string;
	accent?: string;
}

export interface GaugeCardProps {
	/** 卡片标题。 */
	title: string;
	/** 主读数字符串（如「22.5」「72」「4.54」）。 */
	valueText: string;
	/** 读数单位或后缀（如「BMI」「%」「: 1」「周」）。 */
	unit?: string;
	/** 读数下方的一句话副标题。 */
	subtitle?: string;
	/** 当前归一化位置（0–1），决定游标落点。 */
	position: number;
	/** 分段定义（至少 2 段）。 */
	segments: GaugeSegment[];
	/** 当前命中的分段下标（0 起，决定高亮段与徽章色）。 */
	activeIndex: number;
	/** 顶栏右侧分档徽章文案（缺省取命中段的 label）。 */
	badgeText?: string;
	/** 弧线左/右端刻度标签（如「15」「35」或「0」「500」）。 */
	minLabel?: string;
	maxLabel?: string;
	/** 底部指标（最多 3 项，small 底部三列展示，medium 右栏下方展示）。 */
	metrics: GaugeMetric[];
	/** Medium 右栏上方可选扩展区（如对比度实色预览、空气建议、交互切档）。 */
	aside?: () => JSX.Element;
	/** 底部口径说明（medium 左栏底部）。 */
	note?: string;
	/** 卡面材质（light / dark / paper / tinted）。 */
	surface?: WidgetSurface;
	/** 仪表盘视觉变体：arc（200° 弧尺）/ dial（带精密刻度的深色/机械仪表）/ linear（线性分段游标尺）。 */
	variant?: "arc" | "dial" | "linear";
	/** 卡片尺寸：small（300×300）/ medium（600×300）。 */
	size?: WidgetSizeInput;
	width?: number;
	testID?: string;
	accessibilityLabel?: string;
}

/** 绘制 200° 分段弧形仪表盘与游标圆点。 */
function drawGaugeArc(
	cx: CanvasRenderingContext2D,
	w: number,
	h: number,
	segments: GaugeSegment[],
	activeIndex: number,
	position: number,
	surfaceBg: string,
	variant: "arc" | "dial" | "linear" = "arc",
	tickColor = "rgba(128,128,128,0.28)",
) {
	cx.clearRect(0, 0, w, h);
	const totalWeight = segments.reduce((s, seg) => s + seg.weight, 0);
	if (!(totalWeight > 0)) return;

	if (variant === "linear") {
		const barH = 10;
		const padX = 10;
		const barW = Math.max(20, w - padX * 2);
		const barY = h - 22;
		const gap = 4;
		const usableW = Math.max(20, barW - gap * Math.max(0, segments.length - 1));
		let curX = padX;
		segments.forEach((seg, idx) => {
			const sw = (seg.weight / totalWeight) * usableW;
			cx.fillStyle = idx === activeIndex ? seg.color : widgetAlpha(seg.color, 0.25);
			cx.beginPath();
			cx.roundRect(curX, barY, sw, barH, barH / 2);
			cx.fill();
			curX += sw + gap;
		});
		const clamped = Math.min(1, Math.max(0, position));
		const kx = padX + clamped * barW;
		const activeColor = segments[activeIndex]?.color ?? "#18181B";
		cx.beginPath();
		cx.arc(kx, barY + barH / 2, 8.5, 0, Math.PI * 2);
		cx.fillStyle = surfaceBg;
		cx.fill();
		cx.beginPath();
		cx.arc(kx, barY + barH / 2, 5.5, 0, Math.PI * 2);
		cx.fillStyle = activeColor;
		cx.fill();
		return;
	}

	const lineW = w > 224 ? 11 : 9.5;
	const centerX = w / 2;
	const radius = Math.min(w / 2 - lineW - 6, h - lineW - 14);
	const centerY = radius + lineW / 2 + 8;

	// 200° 弧线：从 170° 到 370°（以 270° 正上方对称）
	const startA = Math.PI - 0.18;
	const endA = Math.PI * 2 + 0.18;
	const sweep = endA - startA;

	// dial 变体：外圈 21 道精密刻度线
	if (variant === "dial") {
		const tickCount = 20;
		const innerR = radius - lineW * 0.95;
		const outerR = radius - lineW * 0.55;
		cx.lineWidth = 1.2;
		cx.strokeStyle = tickColor;
		for (let i = 0; i <= tickCount; i++) {
			const a = startA + (i / tickCount) * sweep;
			const lenBoost = i % 5 === 0 ? 3 : 0;
			cx.beginPath();
			cx.moveTo(centerX + Math.cos(a) * (innerR - lenBoost), centerY + Math.sin(a) * (innerR - lenBoost));
			cx.lineTo(centerX + Math.cos(a) * outerR, centerY + Math.sin(a) * outerR);
			cx.stroke();
		}
	}

	const gap = 0.06;
	const usable = Math.max(0.2, sweep - gap * Math.max(0, segments.length - 1));

	let cursor = startA;
	segments.forEach((seg, idx) => {
		const span = (seg.weight / totalWeight) * usable;
		cx.beginPath();
		cx.arc(centerX, centerY, radius, cursor, cursor + span, false);
		cx.lineWidth = lineW;
		cx.lineCap = "round";
		cx.strokeStyle =
			idx === activeIndex ? seg.color : widgetAlpha(seg.color, 0.24);
		cx.stroke();
		cursor += span + gap;
	});

	// 游标圆点：精准落在 position ∈ [0, 1] 对应的弧角上
	const clamped = Math.min(1, Math.max(0, position));
	const angle = startA + clamped * sweep;
	const kx = centerX + Math.cos(angle) * radius;
	const ky = centerY + Math.sin(angle) * radius;
	const activeColor = segments[activeIndex]?.color ?? "#18181B";

	// 白色外圈（与白卡融合做出镂空环感）
	cx.beginPath();
	cx.arc(kx, ky, lineW * 0.72, 0, Math.PI * 2);
	cx.fillStyle = surfaceBg;
	cx.fill();

	// 语义色实心圆点
	cx.beginPath();
	cx.arc(kx, ky, lineW * 0.48, 0, Math.PI * 2);
	cx.fillStyle = activeColor;
	cx.fill();
}

export function GaugeCard(props: GaugeCardProps) {
	const medium = isMediumWidget(props.size);
	/** 分级图例支持单选与方向键漫游：默认高亮 activeIndex，用户可点选其他档位对比区间。 */
	const selectedIdx = signal<number | null>(props.segments[props.activeIndex] ? props.activeIndex : null);
	const focusedIndex = () => {
		const idx = selectedIdx();
		return idx !== null && props.segments[idx] ? idx : props.activeIndex;
	};
	const moveSeg = (delta: number) => {
		const n = props.segments.length;
		if (n === 0) return;
		const cur = focusedIndex();
		selectedIdx.set(((cur + delta) % n + n) % n);
	};
	const activeSeg = () => props.segments[focusedIndex()] ?? props.segments[0];
	const accentHex = () => activeSeg()?.color ?? T.accent;
	const effectiveSurface: WidgetSurface = props.surface ?? (props.variant === "dial" ? "dark" : "light");
	const palette = () => widgetPalette(effectiveSurface, accentHex());
	const tintAlpha = () => (palette().isDark ? 0.22 : 0.12);

	const dialW = medium ? 228 : 220;
	const dialH = medium ? 132 : 124;

	const topBar = (
		<View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
			<Text style={{ fontSize: 14, lineHeight: 20, fontWeight: "600", color: palette().fg, flex: 1, minWidth: 0, numberOfLines: 1 }}>
				{props.title}
			</Text>
			<View
				style={{
					paddingHorizontal: 8,
					paddingVertical: 3,
					borderRadius: 999,
					backgroundColor: widgetAlpha(accentHex(), tintAlpha()),
					flexShrink: 0,
				}}
			>
				<Text style={{ fontSize: 11, lineHeight: 14, fontWeight: "600", color: accentHex() }}>
					{props.badgeText ?? activeSeg()?.label ?? ""}
				</Text>
			</View>
		</View>
	);

	const dialBlock = (
		<View style={{ alignItems: "center", position: "relative" }}>
			<Canvas
				style={{ width: dialW, height: dialH }}
				draw={(cx) =>
					drawGaugeArc(
						cx,
						dialW,
						dialH,
						props.segments,
						focusedIndex(),
						props.position,
						palette().bg,
						props.variant ?? "arc",
						palette().gridLine,
					)
				}
			/>
			{/* 拱内居中大读数 */}
			<View
				style={{
					position: "absolute",
					left: 0,
					right: 0,
					top: props.variant === "linear" ? 20 : medium ? 42 : 38,
					alignItems: "center",
					gap: 2,
					pointerEvents: "none",
				}}
			>
				<View style={{ flexDirection: "row", alignItems: "baseline", gap: 3 }}>
					<Text
						style={{
							...WIDGET_NUM,
							...(palette().mono ? { fontFamily: "monospace" } : {}),
							fontSize: medium ? 40 : 36,
							lineHeight: medium ? 44 : 40,
							fontWeight: "600",
							letterSpacing: -1.6,
							color: palette().fg,
						}}
					>
						{props.valueText}
					</Text>
					<If when={!!props.unit}>
						<Text style={{ fontSize: 13, lineHeight: 18, fontWeight: "500", color: palette().muted }}>
							{props.unit}
						</Text>
					</If>
				</View>
				<If when={!!props.subtitle}>
					<Text style={{ ...WIDGET_NUM, fontSize: 11, lineHeight: 15, color: palette().muted, numberOfLines: 1 }}>
						{props.subtitle}
					</Text>
				</If>
			</View>

			{/* 左右端点刻度 */}
			<If when={!!props.minLabel || !!props.maxLabel}>
				<View
					style={{
						width: dialW - 14,
						flexDirection: "row",
						justifyContent: "space-between",
						marginTop: -12,
					}}
				>
					<Text style={{ ...WIDGET_NUM, fontSize: 10, lineHeight: 13, color: palette().muted }}>
						{props.minLabel ?? ""}
					</Text>
					<Text style={{ ...WIDGET_NUM, fontSize: 10, lineHeight: 13, color: palette().muted }}>
						{props.maxLabel ?? ""}
					</Text>
				</View>
			</If>
		</View>
	);

	const metricsRow = (
		<View style={{ flexDirection: "row", gap: 8 }}>
			{props.metrics.slice(0, 3).map((m) => (
				<View style={{ flex: 1, minWidth: 0 }}>
					<Text style={{ fontSize: 11, lineHeight: 14, color: palette().muted, numberOfLines: 1 }}>
						{m.label}
					</Text>
					<View style={{ flexDirection: "row", alignItems: "baseline", gap: 2 }}>
						<Text
							style={{
								...WIDGET_NUM,
								fontSize: 14,
								lineHeight: 19,
								fontWeight: "600",
								color: m.accent ?? palette().fg,
								numberOfLines: 1,
							}}
						>
							{m.value}
						</Text>
						<If when={!!m.unit}>
							<Text style={{ fontSize: 10.5, lineHeight: 16, color: palette().muted }}>
								{m.unit}
							</Text>
						</If>
					</View>
				</View>
			))}
		</View>
	);

	const defaultLegend = (
		<View style={{ gap: 6 }}>
			<Text style={{ fontSize: 11.5, lineHeight: 15, fontWeight: "600", color: palette().muted }}>
				分级参考
			</Text>
			<View
				focusable
				onKeyDown={(e: any) => {
					if (e.key === "ArrowRight" || e.key === "Right") moveSeg(1);
					else if (e.key === "ArrowLeft" || e.key === "Left") moveSeg(-1);
					else if (e.key === "Home" && props.segments.length > 0) selectedIdx.set(0);
					else if (e.key === "End" && props.segments.length > 0) selectedIdx.set(props.segments.length - 1);
				}}
				style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}
			>
				{props.segments.map((seg, idx) => {
					const isHit = () => focusedIndex() === idx;
					return (
						<Button
							role="option"
							accessibilityLabel={`${seg.label}${seg.range ? ` ${seg.range}` : ""}`}
							selected={isHit()}
							onPress={() => selectedIdx.set(idx)}
							style={{
								paddingHorizontal: 10,
								paddingVertical: 6,
								borderRadius: 10,
								backgroundColor: isHit() ? widgetAlpha(seg.color, tintAlpha()) : palette().hoverTint,
								flexDirection: "row",
								alignItems: "center",
								gap: 6,
							}}
						>
							<View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: seg.color }} />
							<Text style={{ fontSize: 11.5, lineHeight: 15, fontWeight: isHit() ? "600" : "500", color: isHit() ? seg.color : palette().fg }}>
								{seg.label}
							</Text>
							<If when={!!seg.range}>
								<Text style={{ ...WIDGET_NUM, fontSize: 10.5, lineHeight: 14, color: palette().muted }}>
									{seg.range}
								</Text>
							</If>
						</Button>
					);
				})}
			</View>
		</View>
	);

	return (
		<View
			testID={props.testID ?? "gauge-card"}
			role="group"
			accessibilityLabel={props.accessibilityLabel ?? `${props.title} ${props.valueText}${props.unit ?? ""}`}
			style={{
				...widgetSurfaceStyle(props.size, props.width, effectiveSurface, accentHex()),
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
						{dialBlock}
						{metricsRow}
					</View>
				}
			>
				{/* Medium 左栏：标题 + 精密弧形表盘 + 口径 */}
				<View style={{ width: 244, flexShrink: 0, justifyContent: "space-between" }}>
					{topBar}
					{dialBlock}
					<If when={!!props.note} else={<View style={{ height: 4 }} />}>
						<Text style={{ fontSize: 11, lineHeight: 15, color: palette().muted, textAlign: "center", numberOfLines: 1 }}>
							{props.note}
						</Text>
					</If>
				</View>

				<View style={{ width: 1, backgroundColor: palette().separator }} />

				{/* Medium 右栏：自定义内容或分级图例 + 底部三列指标 */}
				<View style={{ flex: 1, minWidth: 0, justifyContent: "space-between" }}>
					<View style={{ flex: 1, justifyContent: "center" }}>
						{props.aside ? props.aside() : defaultLegend}
					</View>
					{metricsRow}
				</View>
			</If>
		</View>
	);
}
