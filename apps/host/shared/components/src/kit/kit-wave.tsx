// WaveCard —— 波形 / 趋势画布原型卡（HeartRateCard 视觉基因通用化）：
// 顶栏标题/分段 Tabs + 超大数字读数 + Canvas 网格曲线槽（含参考虚线与高亮节点）+ 底部三列指标。
//
// 通用动态原型组件，支持任意「随时间变化的曲线/波形」场景派生：
// 咖啡因衰减（CaffeineCard）、睡眠周期波（SleepCard）、日出日落弧（SunCard）、
// 复利储蓄（SavingsCard）、通胀购买力（InflateCard）、回本曲线（RoiCard）均由此派生。

import {
	Canvas,
	Text,
	View,
	colorScheme,
	type CanvasRenderingContext2D,
} from "nsgo";
import { T } from "./kit";
import { Tabs } from "./kit-navigation";
import {
	WIDGET_NUM,
	isMediumWidget,
	widgetAlpha,
	widgetPalette,
	widgetSurfaceStyle,
	widgetWellStyle,
	type WidgetSizeInput,
	type WidgetSurface,
} from "./kit-widget";

export interface WaveMetric {
	label: string;
	value: string;
	unit?: string;
}

export interface WaveCardProps {
	/** 卡片标题。 */
	title: string;
	/** 顶栏右侧可选状态胶囊（与 tabs 二选一）。 */
	badgeText?: string;
	/** 顶栏右侧可选交互分段 Tabs（如「6 / 5 / 4 周期」）。 */
	tabs?: string[];
	activeTab?: () => number;
	onTabChange?: (index: number) => void;
	/** 主读数（如「23:16」「48」「¥186,000」）。 */
	valueText: string;
	/** 主读数单位（如「mg」「个月」）。 */
	unit?: string;
	/** 主读数下方简短说明。 */
	subtitle?: string;
	/** 归一化曲线采样点（每项 0..1，至少 2 个点）。 */
	points: number[];
	/** 曲线主色（#rrggbb）。 */
	color: string;
	/** 可选水平参考虚线（0..1，如 50mg 警戒线、地平线、回本线）。 */
	refLine?: number;
	/** 可选高亮圆点下标（默认末点；传 -1 不画）。 */
	highlightIndex?: number;
	/** 底部三列指标。 */
	metrics: WaveMetric[];
	/** 底部备注说明（可选）。 */
	note?: string;
	/** 卡面材质（light / dark / paper / tinted）。 */
	surface?: WidgetSurface;
	/** 曲线图视觉变体：grid（医疗仪器网格）/ area（无网格金融面积图）/ bars（柱状频谱）。 */
	variant?: "grid" | "area" | "bars";
	/** 卡片尺寸：small（300×300）/ medium（600×300）。 */
	size?: WidgetSizeInput;
	width?: number;
	testID?: string;
	accessibilityLabel?: string;
}

/** 绘制 HeartRateCard 同款网格 + 平滑折线 + 柔和填底 + 参考虚线 + 亮点。 */
function drawWaveCanvas(
	cx: CanvasRenderingContext2D,
	w: number,
	h: number,
	points: number[],
	color: string,
	refLine: number | undefined,
	highlightIndex: number | undefined,
	variant: "grid" | "area" | "bars" = "grid",
	gridColor = T.border,
	refColor = T.muted,
) {
	cx.clearRect(0, 0, w, h);

	if (variant === "grid") {
		// 医疗/仪器网格
		cx.lineWidth = 1;
		cx.strokeStyle = gridColor;
		const cols = w > 280 ? 10 : 8;
		const rows = h > 120 ? 5 : 3;
		for (let i = 1; i < cols; i++) {
			cx.beginPath();
			cx.moveTo((i * w) / cols, 0);
			cx.lineTo((i * w) / cols, h);
			cx.stroke();
		}
		for (let j = 1; j < rows; j++) {
			cx.beginPath();
			cx.moveTo(0, (j * h) / rows);
			cx.lineTo(w, (j * h) / rows);
			cx.stroke();
		}
	}

	if (points.length < 2) return;
	const padX = 12;
	const padY = h > 120 ? 18 : 10;
	const plotW = Math.max(1, w - padX * 2);
	const plotH = Math.max(1, h - padY * 2);
	const yOf = (v: number) => padY + plotH * (1 - Math.min(1, Math.max(0, v)));
	const xOf = (i: number) => padX + (i / (points.length - 1)) * plotW;

	// 参考虚线
	if (refLine !== undefined && refLine >= 0 && refLine <= 1) {
		const ry = yOf(refLine);
		cx.save();
		cx.setLineDash([4, 4]);
		cx.lineWidth = 1;
		cx.strokeStyle = refColor;
		cx.beginPath();
		cx.moveTo(padX, ry);
		cx.lineTo(w - padX, ry);
		cx.stroke();
		cx.restore();
	}

	const hi = highlightIndex === undefined ? points.length - 1 : highlightIndex;

	if (variant === "bars") {
		const gap = Math.max(3, Math.min(7, plotW / (points.length * 3)));
		const barW = Math.max(4, (plotW - gap * (points.length - 1)) / points.length);
		points.forEach((v, i) => {
			const clamped = Math.min(1, Math.max(0.06, v));
			const bh = Math.max(4, plotH * clamped);
			const bx = padX + i * (barW + gap);
			const by = h - padY - bh;
			cx.fillStyle = i === hi ? color : widgetAlpha(color, 0.34);
			cx.beginPath();
			cx.roundRect(bx, by, barW, bh, Math.min(4, barW / 2));
			cx.fill();
		});
		return;
	}

	// 主曲线
	cx.beginPath();
	points.forEach((v, i) => {
		const x = xOf(i);
		const y = yOf(v);
		if (i === 0) cx.moveTo(x, y);
		else cx.lineTo(x, y);
	});
	cx.lineWidth = variant === "area" ? 2.6 : 2.2;
	cx.lineCap = "round";
	cx.lineJoin = "round";
	cx.strokeStyle = color;
	cx.stroke();

	// 曲线下柔光填充
	cx.lineTo(xOf(points.length - 1), h - padY);
	cx.lineTo(xOf(0), h - padY);
	cx.closePath();
	cx.fillStyle = widgetAlpha(color, variant === "area" ? 0.2 : 0.12);
	cx.fill();

	// 高亮节点
	if (hi >= 0 && hi < points.length) {
		const hx = xOf(hi);
		const hy = yOf(points[hi]!);
		cx.beginPath();
		cx.arc(hx, hy, 5.5, 0, Math.PI * 2);
		cx.fillStyle = widgetAlpha(color, 0.28);
		cx.fill();
		cx.beginPath();
		cx.arc(hx, hy, 3.2, 0, Math.PI * 2);
		cx.fillStyle = color;
		cx.fill();
	}
}

export function WaveCard(props: WaveCardProps) {
	const medium = isMediumWidget(props.size);
	const effectiveSurface: WidgetSurface = props.surface ?? "light";
	const palette = () => widgetPalette(effectiveSurface, props.color);
	const tintAlpha = () => (palette().isDark ? 0.22 : 0.11);
	const canvasW = medium ? 316 : 260;
	const canvasH = medium ? 228 : 74;

	const topBar = (
		<View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
			<Text style={{ fontSize: 14, lineHeight: 20, fontWeight: "600", color: palette().fg, flex: 1, minWidth: 0, numberOfLines: 1 }}>
				{props.title}
			</Text>
			<If when={!!props.tabs && props.tabs.length > 0 && !!props.activeTab && !!props.onTabChange}>
				<Tabs
					size="sm"
					tone={palette().isDark ? "dark" : "light"}
					width={props.tabs && props.tabs.length >= 3 ? 128 : 108}
					tabs={props.tabs ?? []}
					active={props.activeTab ?? (() => 0)}
					onChange={props.onTabChange ?? (() => {})}
					label={props.title}
				/>
			</If>
			<If when={!props.tabs && !!props.badgeText}>
				<View
					style={{
						paddingHorizontal: 8,
						paddingVertical: 3,
						borderRadius: 999,
						backgroundColor: widgetAlpha(props.color, tintAlpha()),
						flexShrink: 0,
					}}
				>
					<Text style={{ ...WIDGET_NUM, fontSize: 11, lineHeight: 14, fontWeight: "600", color: props.color }}>
						{props.badgeText}
					</Text>
				</View>
			</If>
		</View>
	);

	const heroBlock = (
		<View style={{ gap: 2 }}>
			<View style={{ flexDirection: "row", alignItems: "baseline", gap: 5 }}>
				<Text
					style={{
						...WIDGET_NUM,
						...(palette().mono ? { fontFamily: "monospace" } : {}),
						fontSize: props.valueText.length > 7 ? (medium ? 32 : 28) : (medium ? 44 : 40),
						lineHeight: medium ? 48 : 44,
						fontWeight: "600",
						letterSpacing: -1.6,
						color: palette().fg,
						numberOfLines: 1,
					}}
					adjustsFontSizeToFit
				>
					{props.valueText}
				</Text>
				<If when={!!props.unit}>
					<Text style={{ fontSize: 14, lineHeight: 20, color: palette().muted }}>
						{props.unit}
					</Text>
				</If>
			</View>
			<If when={!!props.subtitle}>
				<Text style={{ ...WIDGET_NUM, fontSize: 11.5, lineHeight: 15, color: palette().muted, numberOfLines: 1 }}>
					{props.subtitle}
				</Text>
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
						<Text style={{ ...WIDGET_NUM, fontSize: 13.5, lineHeight: 18, fontWeight: "600", color: palette().fg, numberOfLines: 1 }}>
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

	const chartCanvas = (
		<Canvas
			style={{ width: canvasW, height: canvasH, alignSelf: "center" }}
			draw={(cx) =>
				drawWaveCanvas(
					cx,
					canvasW,
					canvasH,
					props.points,
					props.color,
					props.refLine,
					props.highlightIndex,
					props.variant ?? "grid",
					palette().gridLine,
					palette().muted,
				)
			}
		/>
	);

	return (
		<View
			testID={props.testID ?? "wave-card"}
			role="group"
			accessibilityLabel={props.accessibilityLabel ?? `${props.title} ${props.valueText}${props.unit ?? ""}`}
			style={{
				...widgetSurfaceStyle(props.size, props.width, effectiveSurface, props.color),
				paddingTop: medium ? 18 : 14,
				paddingHorizontal: medium ? 20 : 16,
				paddingBottom: medium ? 18 : 14,
				flexDirection: medium ? "row" : "column",
				gap: medium ? 20 : 0,
			}}
		>
			<If
				when={medium}
				else={
					<View style={{ flex: 1, justifyContent: "space-between" }}>
						{topBar}
						{heroBlock}
						<View
							style={{
								...widgetWellStyle(12, effectiveSurface, props.color),
								paddingVertical: 4,
								overflow: "hidden",
							}}
							accessibilityElementsHidden
						>
							{chartCanvas}
						</View>
						{metricsRow}
					</View>
				}
			>
				{/* Medium 左栏（HeartRateCard 同款 224px 信息栏） */}
				<View style={{ width: 224, flexShrink: 0, justifyContent: "space-between" }}>
					{topBar}
					{heroBlock}
					<View style={{ gap: 6 }}>
						{metricsRow}
						<If when={!!props.note}>
							<Text style={{ fontSize: 10.5, lineHeight: 14, color: palette().muted, numberOfLines: 1 }}>
								{props.note}
							</Text>
						</If>
					</View>
				</View>

				{/* Medium 右栏：大尺寸拟物凹槽曲线表盘 */}
				<View
					style={{
						flex: 1,
						minWidth: 0,
						...widgetWellStyle(16, effectiveSurface, props.color),
						alignItems: "center",
						justifyContent: "center",
						overflow: "hidden",
					}}
					accessibilityElementsHidden
				>
					{chartCanvas}
				</View>
			</If>
		</View>
	);
}
