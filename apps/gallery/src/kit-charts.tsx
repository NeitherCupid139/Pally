// 套件 · 图表 —— 对照 shadcn/ui Charts 全量复刻，共 68 款。
//
// 上游：https://ui.shadcn.com/charts —— 七个系列（area / bar / line / pie / radar /
// radial / tooltip），每个系列的每一款都对应本文件里的一个 `<Xxx/>` 演示组件：
//
//   Area（10）：Default / Axes / Gradient / Icons / Interactive / Legend / Linear /
//               Stacked / Stacked Expanded / Step
//   Bar（10） ：Default / Active / Horizontal / Interactive / Label / Label Custom /
//               Mixed / Multiple / Negative / Stacked
//   Line（10）：Default / Dots / Dots Colors / Dots Custom / Interactive / Label /
//               Label Custom / Linear / Multiple / Step
//   Pie（11） ：Simple / Separator None / Label / Label Custom / Label List / Legend /
//               Donut / Donut Active / Donut with Text / Stacked / Interactive
//   Radar（12）：Default / Dots / Grid Circle / Grid Circle Filled /
//               Grid Circle No Lines / Grid Custom / Grid Filled / Grid None /
//               Label Custom / Legend / Lines Only / Multiple
//   Radial（6）：Simple / Grid / Label / Shape / Stacked / Text
//   Tooltip（9）：Default / Advanced / Formatter / Icons / Line Indicator /
//               No Indicator / Custom Label / Label Formatter / No Label
//
// 复刻方式：NSH 没有 SVG / WebGL（AGENTS.md 铁律 7：不引第二个运行时、不加图表依赖），
// 所以全部用 `<Canvas>` + `Path2D` 逐路径自绘，坐标换算、曲线插值（natural /
// monotone / linear / step）、堆叠、圆角柱、雷达多边形、径向环带、提示浮层都在
// 本文件里手算。上游 `<Card>` 外壳由 `ChartFrame` 对应（Header / Content / Footer
// 三段与图例），数据全都来自 `kit-charts-data.ts`（逐条照抄上游示例）。
//
// 向下兼容：`Chart` 原语（bar / line / area / pie / donut / scatter 六形态）仍在文件
// 末尾，`intelligent-ui.tsx` 的 `chart(...)` 语句继续走它；饼图 / 环形图分支内部
// 已换成新版 `ShadcnPieChart`。

import {
	Canvas,
	PanResponder,
	Text,
	View,
	signal,
	type CanvasRenderingContext2D,
	type DimensionValue,
	type JSX,
	type ViewStyle,
} from "nsh";
import { space } from "./tokens";
import { DemoBlock, StyledButton, T, TShadow } from "./kit";
import { Icons, type IconsName } from "../../../shared/components/src/Icons";
import {
	ACTIVITY_ROW,
	BAR_ACTIVE_ROW,
	BAR_NEG_ROW,
	BROWSER_ROW,
	DAILY_ROW,
	DONUT_TEXT_ROW,
	MONTHS_ROW,
	RADAR_ROW,
	RADAR_SINGLE_ROW,
	RADIAL_SHAPE_ROW,
	RADIAL_STACK_ROW,
	type ChartDatum,
} from "./kit-charts-data";

// ---------------------------------------------------------------------------
// 色彩：shadcn 经典 chart-1 … chart-5
// ---------------------------------------------------------------------------

/** shadcn 默认主题的五色（`--chart-1` … `--chart-5`）。 */
export const SHADCN_CHART_COLORS = [
	"#e76e50", // chart-1 珊瑚红
	"#2a9d90", // chart-2 蓝绿
	"#274754", // chart-3 深板岩
	"#e8c468", // chart-4 暖金
	"#f4a462", // chart-5 暖桃
];

/** 图表里所有「彩色」都从五色轮里取（`--color-<键>` 的上游等价物）。 */
export function seriesColor(i: number, custom?: string[]): string {
	const list = custom && custom.length > 0 ? custom : SHADCN_CHART_COLORS;
	return list[i % list.length];
}

/** 取某一列的颜色：数据行上带 `fill` 就用它，否则按序数取五色轮。 */
function rowColor(row: ChartDatum | undefined, index: number, custom?: string[]): string {
	const fill = row?.fill;
	if (typeof fill === "string" && fill.startsWith("#")) return fill;
	return seriesColor(index, custom);
}

// ---------------------------------------------------------------------------
// 数值 / 几何工具
// ---------------------------------------------------------------------------

const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);

/** 千分位（上游 `toLocaleString()`）。 */
function fmtNum(n: number): string {
	const fixed = Math.abs(n) < 100 ? Number(n.toFixed(1)) : Math.round(n);
	return fixed.toLocaleString("en-US");
}

/** 「好看」的刻度步长（1 / 2 / 2.5 / 5 / 10 × 10^n）。 */
function niceStep(span: number): number {
	if (!(span > 0)) return 1;
	const power = 10 ** Math.floor(Math.log10(span));
	const n = span / power;
	const factor = n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10;
	return factor * power;
}

/** 刻度序列：`intervals` 是间隔数（刻度数 = intervals + 1）。 */
function axisTicks(lo: number, hi: number, intervals: number): number[] {
	const span = hi - lo;
	if (!(span > 0)) return [lo];
	const step = niceStep(span / Math.max(1, intervals));
	const start = Math.floor(lo / step) * step;
	const ticks: number[] = [];
	for (let v = start; v <= hi + step * 0.001; v += step) ticks.push(Number(v.toFixed(6)));
	return ticks;
}

type Pt = [number, number];

/** 折线 / 面积曲线的插值方式（对应上游 `type=`）。 */
export type Curve = "natural" | "monotone" | "linear" | "step";

/** 只往当前路径追加命令（不 beginPath / 不 closePath），面积图正反两次复用。 */
function tracePath(ctx: CanvasRenderingContext2D, pts: Pt[], curve: Curve) {
	if (pts.length === 0) return;
	ctx.moveTo(pts[0][0], pts[0][1]);
	if (pts.length === 1) return;

	if (curve === "linear") {
		for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
		return;
	}

	if (curve === "step") {
		// d3.curveStep：水平走到中点、竖直跨上去、再水平（recharts `type="step"`）。
		for (let i = 1; i < pts.length; i++) {
			const [x0, y0] = pts[i - 1];
			const [x1, y1] = pts[i];
			const mx = (x0 + x1) / 2;
			ctx.lineTo(mx, y0);
			ctx.lineTo(mx, y1);
			ctx.lineTo(x1, y1);
		}
		return;
	}

	if (curve === "monotone") {
		// d3.curveMonotoneX：Fritsch–Carlson 斜率 → 三次贝塞尔控制点。
		const n = pts.length;
		const dx: number[] = [];
		const dy: number[] = [];
		const slope: number[] = [];
		for (let i = 0; i < n - 1; i++) {
			dx.push(pts[i + 1][0] - pts[i][0]);
			dy.push(pts[i + 1][1] - pts[i][1]);
			slope.push(dy[i] / (dx[i] || 1));
		}
		const m: number[] = [slope[0]];
		for (let i = 1; i < n - 1; i++) {
			const s0 = slope[i - 1];
			const s1 = slope[i];
			if (s0 * s1 <= 0) {
				m.push(0);
			} else {
				const w = 3 * (dx[i - 1] + dx[i]);
				m.push(w / ((w - dx[i]) / s0 + dx[i] / s1));
			}
		}
		m.push(slope[n - 2]);
		for (let i = 0; i < n - 1; i++) {
			const [x0, y0] = pts[i];
			const [x1, y1] = pts[i + 1];
			const h = dx[i] / 3;
			ctx.bezierCurveTo(x0 + h, y0 + m[i] * h, x1 - h, y1 - m[i + 1] * h, x1, y1);
		}
		return;
	}

	// natural：均匀 Catmull-Rom 转三次贝塞尔（d3.curveNatural 的等价观感）。
	const n = pts.length;
	for (let i = 0; i < n - 1; i++) {
		const p0 = pts[i === 0 ? 0 : i - 1];
		const p1 = pts[i];
		const p2 = pts[i + 1];
		const p3 = pts[i + 2 < n ? i + 2 : n - 1];
		const c1x = p1[0] + (p2[0] - p0[0]) / 6;
		const c1y = p1[1] + (p2[1] - p0[1]) / 6;
		const c2x = p2[0] - (p3[0] - p1[0]) / 6;
		const c2y = p2[1] - (p3[1] - p1[1]) / 6;
		ctx.bezierCurveTo(c1x, c1y, c2x, c2y, p2[0], p2[1]);
	}
}

/** 四角可分别给值的圆角矩形路径（柱的 `radius`）。 */
function traceRoundedRect(
	ctx: CanvasRenderingContext2D,
	x: number,
	y: number,
	w: number,
	h: number,
	corners: [number, number, number, number],
) {
	const [tl, tr, br, bl] = corners;
	const max = Math.min(Math.abs(w), Math.abs(h)) / 2;
	const c = corners.map((r) => clamp(r, 0, max)) as [number, number, number, number];
	const [a, b, d, e] = c;
	ctx.beginPath();
	ctx.moveTo(x + a, y);
	ctx.lineTo(x + w - b, y);
	if (b > 0) ctx.quadraticCurveTo(x + w, y, x + w, y + b);
	ctx.lineTo(x + w, y + h - d);
	if (d > 0) ctx.quadraticCurveTo(x + w, y + h, x + w - d, y + h);
	ctx.lineTo(x + e, y + h);
	if (e > 0) ctx.quadraticCurveTo(x, y + h, x, y + h - e);
	ctx.lineTo(x, y + a);
	if (a > 0) ctx.quadraticCurveTo(x, y, x + a, y);
	ctx.closePath();
}

/** `radius={8}` 与 `radius={[0,0,4,4]}` 统一成四角数组（上游顺序 tl,tr,br,bl）。 */
function cornerSpec(
	radius: number | [number, number, number, number] | undefined,
	fallback: number,
): [number, number, number, number] {
	if (radius === undefined) return [fallback, fallback, fallback, fallback];
	if (typeof radius === "number") return [radius, radius, radius, radius];
	return radius;
}

// ---------------------------------------------------------------------------
// 系列 / 提示框的声明式描述（对应上游 chartConfig + JSX props）
// ---------------------------------------------------------------------------

export interface SeriesSpec {
	/** 数据列名（上游 `dataKey`）。 */
	key: string;
	/** 图例 / 提示框里显示的名字（上游 `chartConfig[key].label`）。 */
	label: string;
	/** 不给就走五色轮。 */
	color?: string;
	/** 图例与提示框里用图标代替色块（chart-area-icons / chart-tooltip-icons）。 */
	icon?: IconsName;
	/** 面积：固定透明度填充（上游 `fillOpacity`）。 */
	fillOpacity?: number;
	/** 面积：上 0.8 → 下 0.1 的竖向渐变（chart-area-gradient）。 */
	gradient?: boolean;
	/** 线宽，缺省 2。 */
	strokeWidth?: number;
	/** 圆点：`false` 不画、`solid` 实心、`row` 取该行 fill、`commit` 十字标记。 */
	dots?: false | "solid" | "row" | "commit";
	/** 柱的圆角（上游 `radius`）。 */
	radius?: number | [number, number, number, number];
	/** 柱体颜色取行上的 `fill`（chart-bar-mixed）。 */
	rowFill?: boolean;
	/** 柱体按正负分色（chart-bar-negative）。 */
	signFill?: boolean;
}

/** 提示浮层（上游 `<ChartTooltipContent … />` 那一堆开关）。 */
export interface TooltipSpec {
	/** 系列指示物：圆点（默认）/ 竖线 / 虚线条 / 不画。 */
	indicator?: "dot" | "line" | "dashed" | "none";
	hideLabel?: boolean;
	hideIndicator?: boolean;
	/** 名字取另一列的配置标签（bar-interactive 的 `nameKey="views"`）。 */
	labelFromConfig?: string;
	/** 标签固定成某条配置的文案（tooltip-label-custom 的 `labelKey="activities"`）。 */
	fixedLabel?: string;
	/** 原始类目值的显示改写（日期 → 月 日 / 完整日期）。 */
	labelFormatter?: (raw: string) => string;
	/** 数值后缀（tooltip-formatter 的 `kcal`）。 */
	valueSuffix?: string;
	/** 每行数值的显示改写。 */
	valueFormatter?: (value: number, key: string) => string;
	/** 追加合计行（tooltip-advanced）。 */
	total?: { label: string; suffix?: string; keys: string[] };
	/** 初始钉在某一行（上游 `defaultIndex={1}`）。 */
	defaultIndex?: number;
	/** 固定宽度（上游 `className="w-[150px]"`）。 */
	width?: number;
}

// ---------------------------------------------------------------------------
// Card 外壳：Header / Content / Footer / Legend（对照上游 `<Card>` 四段）
// ---------------------------------------------------------------------------

export interface ChartFrameProps {
	title: string;
	description: string;
	/** 头部文字对齐：雷达 / 径向 / 饼图居中，直角坐标图靠左。 */
	align?: "center" | "start";
	/** 头部右侧附加件（时间范围选择、合计切换钮）。 */
	headerRight?: JSX.Element;
	/** 头部下缘画一条分隔线（interactive 档）。 */
	headerDivider?: boolean;
	/** 底部：趋势行 + 说明；不传用默认文案，传 `false` 则不画底部。 */
	footer?: false | { trend?: string; sub?: string; center?: boolean };
	/** 底部图例（雷达 / 饼图用；面积 / 柱 / 线一般画在图里）。 */
	legend?: SeriesSpec[];
	/** 图表区最小高度（默认 250，与上游 `max-h-[250px]` 同量级）。 */
	children: JSX.Element;
}

export const DEFAULT_TREND = "Trending up by 5.2% this month";
export const DEFAULT_SUB = "Showing total visitors for the last 6 months";

export function ChartFrame(props: ChartFrameProps) {
	const centered = (props.align ?? "start") === "center";
	const showFooter = props.footer !== false;
	const footer = props.footer === false ? undefined : (props.footer ?? {});
	const trend = footer?.trend ?? DEFAULT_TREND;
	const sub = footer?.sub ?? DEFAULT_SUB;
	const footerCenter = footer?.center ?? centered;

	return (
		<View
			style={{
				width: "100%",
				backgroundColor: T.surface,
				borderRadius: 16,
				borderWidth: 1,
				borderColor: T.border,
				padding: space.x4,
				boxShadow: TShadow.surface,
				gap: space.x2,
			}}
		>
			{/* Header：标题 + 说明（右侧可挂附加件） */}
			<View
				style={{
					flexDirection: props.headerRight ? "row" : "column",
					alignItems: props.headerRight ? "center" : undefined,
					justifyContent: props.headerRight ? "space-between" : undefined,
					gap: props.headerRight ? space.x3 : 2,
					paddingBottom: props.headerDivider ? space.x3 : 0,
					borderBottomWidth: props.headerDivider ? 1 : undefined,
					borderBottomColor: props.headerDivider ? T.border : undefined,
				}}
			>
				<View style={{ gap: 2, flex: 1 }}>
					<Text
						style={{
							fontSize: 16,
							fontWeight: "600",
							color: T.foreground,
							textAlign: centered ? "center" : "left",
						}}
					>
						{props.title}
					</Text>
					<Text style={{ fontSize: 13, color: T.muted, textAlign: centered ? "center" : "left" }}>
						{props.description}
					</Text>
				</View>
				{props.headerRight}
			</View>

			{/* Content：图本体 */}
			<View style={{ width: "100%" }}>{props.children}</View>

			{/* Legend（雷达 / 饼图的底部图例） */}
			{props.legend && props.legend.length > 0 && (
				<View
					style={{
						flexDirection: "row",
						flexWrap: "wrap",
						justifyContent: "center",
						alignItems: "center",
						gap: space.x3,
						paddingTop: space.x1,
					}}
				>
					{props.legend.map((s, i) => (
						<View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
							{s.icon ? (
								<Icons name={s.icon} size={13} color={s.color ?? seriesColor(i)} />
							) : (
								<View
									style={{
										width: 8,
										height: 8,
										borderRadius: 2,
										backgroundColor: s.color ?? seriesColor(i),
									}}
								/>
							)}
							<Text style={{ fontSize: 12, color: T.foreground }}>{s.label}</Text>
						</View>
					))}
				</View>
			)}

			{/* Footer：趋势 + 说明 */}
			{showFooter && (
				<View
					style={{
						alignItems: footerCenter ? "center" : "flex-start",
						gap: 4,
						paddingTop: space.x1,
					}}
				>
					<View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
						<Text style={{ fontSize: 13, fontWeight: "500", color: T.foreground }}>{trend}</Text>
						<Icons name="trending-up" size={14} color={T.foreground} />
					</View>
					<Text style={{ fontSize: 12, color: T.muted }}>{sub}</Text>
				</View>
			)}
		</View>
	);
}

// ---------------------------------------------------------------------------
// 直角坐标引擎：柱状 / 折线 / 面积（覆盖 area / bar / line / tooltip 四个系列）
// ---------------------------------------------------------------------------

export interface CartesianChartProps {
	kind: "bar" | "line" | "area";
	rows: ChartDatum[];
	/** 类目列（上游 `dataKey` 在 XAxis 上）。 */
	xKey: string;
	series: SeriesSpec[];
	/** 横向柱（上游 `layout="vertical"`）。 */
	horizontal?: boolean;
	curve?: Curve;
	/** 堆叠：`normal` 直接叠加、`expand` 归一化到 100%。 */
	stack?: "none" | "normal" | "expand";
	/** 网格：`false` 不画；缺省只画横线。 */
	grid?: false | { vertical?: boolean; horizontal?: boolean };
	/** 坐标轴开关与刻度改写：`x` 是类目轴（默认显示）、`y` 是数值轴（默认隐藏，
	 *  上游只有 chart-area-axes 显式写了 `<YAxis>`）。 */
	axis?: {
		x?: boolean;
		y?: boolean;
		/** 类目刻度的显示改写（上游 `tickFormatter`）。 */
		xTick?: (value: string) => string;
		/** 类目刻度取配置标签（chart-bar-active 的 `chartConfig[value].label`）。 */
		xTickFromSeries?: boolean;
		yTickCount?: number;
	};
	/** 数值标签（上游 `<LabelList>`）。 */
	labels?:
		| { kind: "value-top"; offset?: number }
		| { kind: "category-top"; from: string }
		| { kind: "point-category"; from: string; resolve?: Record<string, string> }
		| { kind: "bar-horizontal"; categoryFrom: string; valueFrom: string };
	/** 柱类目带内留白（上游 barCategoryGap / barGap 的近似）。 */
	barGap?: number;
	barCategoryGap?: number;
	tooltip?: TooltipSpec;
	/** 常驻 / 跟随的活跃刻度（柱图整列高亮、折线 / 面积画竖线）。 */
	activeIndex?: () => number;
	/** 点按某列（交互档的联动入口）。 */
	onSelectIndex?: (index: number) => void;
	height?: number;
	margin?: { top?: number; right?: number; bottom?: number; left?: number };
}

/** 悬浮命中：把指针的 x 换算成最近的类目序号。 */
function nearestIndex(px: number, plotLeft: number, band: number, count: number): number {
	if (count <= 0) return -1;
	const i = Math.floor((px - plotLeft) / Math.max(1, band));
	return clamp(i, 0, count - 1);
}

export function CartesianChart(props: CartesianChartProps) {
	const height = props.height ?? 250;
	const hovered = signal(-1);
	const boxW = signal(0);
	const boxH = signal(0);

	const isStacked = (props.stack ?? "none") !== "none";
	const stackExpand = props.stack === "expand";
	const visible = props.series;

	// —— 数值域 ——
	const valueOf = (row: ChartDatum, key: string) => {
		const v = row[key];
		return typeof v === "number" ? v : Number(v) || 0;
	};
	const totals = (row: ChartDatum) =>
		visible.reduce((sum, s) => sum + Math.max(0, valueOf(row, s.key)), 0);

	let dataMin = 0;
	let dataMax = 0;
	if (isStacked) {
		for (const row of props.rows) dataMax = Math.max(dataMax, totals(row));
	} else {
		for (const row of props.rows) {
			for (const s of visible) {
				const v = valueOf(row, s.key);
				if (v > dataMax) dataMax = v;
				if (v < dataMin) dataMin = v;
			}
		}
	}
	if (stackExpand) {
		dataMin = 0;
		dataMax = 1;
	}
	if (dataMax === 0 && dataMin === 0) dataMax = 10;

	const padded = props.margin ?? {};
	const padTop = padded.top ?? 12;
	const padRight = padded.right ?? 12;
	const padBottom = padded.bottom ?? (props.axis?.x === false ? 12 : 28);
	const padLeft = padded.left ?? (props.axis?.y ? 36 : 12);

	const hoverIndex = () => {
		const a = props.activeIndex ? props.activeIndex() : -1;
		if (a >= 0) return a;
		const h = hovered();
		return h;
	};

	return (
		<View
			style={{ width: "100%", height }}
			onHoverMove={(e) => {
				const w = boxW();
				if (w <= 0) return;
				const plotW = w - padLeft - padRight;
				const band = plotW / Math.max(1, props.rows.length);
				hovered.set(nearestIndex(e.position.x, padLeft, band, props.rows.length));
			}}
			onHoverOut={() => hovered.set(-1)}
			onPress={() => {
				const idx = hoverIndex();
				if (idx >= 0) props.onSelectIndex?.(idx);
			}}
		>
			<Canvas
				style={{ width: "100%", height }}
				draw={(ctx) => {
					const w = ctx.canvas.width;
					const h = ctx.canvas.height;
					if (w <= 0 || h <= 0) return;
					boxW.set(w);
					boxH.set(h);

					ctx.save();
					ctx.clearRect(0, 0, w, h);
					if (props.rows.length === 0) {
						ctx.fillStyle = T.muted;
						ctx.font = "13px sans-serif";
						ctx.textAlign = "center";
						ctx.fillText("暂无图表数据", w / 2, h / 2);
						ctx.restore();
						return;
					}

					const plotW = Math.max(10, w - padLeft - padRight);
					const plotH = Math.max(10, h - padTop - padBottom);
					const yTicks = stackExpand
						? [0, 0.25, 0.5, 0.75, 1]
						: axisTicks(dataMin, dataMax, Math.max(1, (props.axis?.yTickCount ?? 5) - 1));
					const domainLo = yTicks[0];
					const domainHi = yTicks[yTicks.length - 1];
					const span = Math.max(1e-6, domainHi - domainLo);

					// 类目带（横向柱时 band 在纵轴上）
					const n = props.rows.length;
					const band = (props.horizontal ? plotH : plotW) / n;

					/** 数值 → 像素（纵向图看 y，横向图看 x）。 */
					const scale = (v: number) => {
						const t = (v - domainLo) / span;
						return props.horizontal ? padLeft + t * plotW : padTop + plotH - t * plotH;
					};

					// —— 网格 ——
					if (props.grid !== false) {
						const g = props.grid ?? {};
						ctx.lineWidth = 1;
						ctx.strokeStyle = "rgba(0,0,0,0.08)";
						if (g.horizontal !== false) {
							for (const t of yTicks) {
								if (props.horizontal) {
									ctx.beginPath();
									ctx.moveTo(scale(t), padTop);
									ctx.lineTo(scale(t), padTop + plotH);
									ctx.stroke();
								} else {
									ctx.beginPath();
									ctx.moveTo(padLeft, scale(t));
									ctx.lineTo(padLeft + plotW, scale(t));
									ctx.stroke();
								}
							}
						}
						if (g.vertical) {
							for (let i = 0; i <= n; i++) {
								const px = padLeft + i * band;
								ctx.beginPath();
								ctx.moveTo(px, padTop);
								ctx.lineTo(px, padTop + plotH);
								ctx.stroke();
							}
						}
					}

					// —— 数值轴刻度文字 ——
					ctx.font = "11px sans-serif";
					ctx.fillStyle = T.muted;
					if (props.axis?.y) {
						if (props.horizontal) {
							ctx.textAlign = "center";
							ctx.textBaseline = "top";
							for (const t of yTicks) ctx.fillText(fmtNum(t), scale(t), padTop + plotH + 6);
						} else {
							ctx.textAlign = "right";
							ctx.textBaseline = "middle";
							for (const t of yTicks) ctx.fillText(fmtNum(t), padLeft - 8, scale(t));
						}
					}

					// —— 类目轴刻度文字 ——
					if (props.axis?.x !== false) {
						const labelFor = (row: ChartDatum, i: number) => {
							const raw = String(row[props.xKey] ?? "");
							if (props.axis?.xTickFromSeries) {
								const hit = props.series.find((s) => s.key === raw);
								return hit ? hit.label : raw;
							}
							return props.axis?.xTick ? props.axis.xTick(raw) : raw;
						};
						if (props.horizontal) {
							ctx.textAlign = "right";
							ctx.textBaseline = "middle";
							for (let i = 0; i < n; i++) {
								const cy = padTop + i * band + band / 2;
								ctx.fillText(labelFor(props.rows[i], i), padLeft - 8, cy);
							}
						} else {
							ctx.textAlign = "center";
							ctx.textBaseline = "top";
							for (let i = 0; i < n; i++) {
								const cx = padLeft + i * band + band / 2;
								ctx.fillText(labelFor(props.rows[i], i), cx, padTop + plotH + 8);
							}
						}
					}

					// 活跃列（柱图整列底色 + 折线 / 面积竖线）
					const activeAt = hoverIndex();
					if (activeAt >= 0 && activeAt < n) {
						const cx = padLeft + activeAt * band + band / 2;
						if (props.horizontal) {
							const cy = padTop + activeAt * band;
							ctx.fillStyle = "rgba(0,0,0,0.03)";
							ctx.fillRect(padLeft, cy, plotW, band);
						} else if (props.kind === "bar") {
							ctx.fillStyle = "rgba(0,0,0,0.03)";
							ctx.fillRect(padLeft + activeAt * band, padTop, band, plotH);
						} else {
							ctx.strokeStyle = "rgba(0,0,0,0.12)";
							ctx.lineWidth = 1;
							ctx.beginPath();
							ctx.moveTo(cx, padTop);
							ctx.lineTo(cx, padTop + plotH);
							ctx.stroke();
						}
					}

					// —— 柱 ——
					if (props.kind === "bar") {
						const groupCount = isStacked ? 1 : visible.length;
						const categoryGap = props.barCategoryGap ?? 0.2;
						const gap = props.barGap ?? 4;
						const slot = band * (1 - categoryGap);
						const barW = Math.max(2, (slot - (groupCount - 1) * gap) / groupCount);

						for (let i = 0; i < n; i++) {
							const row = props.rows[i];
							let stackAcc = 0;
							for (let sIdx = 0; sIdx < visible.length; sIdx++) {
								const s = visible[sIdx];
								const raw = valueOf(row, s.key);
								const val = stackExpand ? (totals(row) > 0 ? raw / totals(row) : 0) : raw;

								let fromV = 0;
								let toV = val;
								if (isStacked) {
									fromV = stackAcc;
									toV = stackAcc + Math.max(0, val);
								}

								const offsetInBand =
									isStacked ? (band - barW) / 2 : (band - slot) / 2 + sIdx * (barW + gap);

								let fill = s.color ?? seriesColor(sIdx);
								if (s.rowFill) fill = rowColor(row, sIdx);
								if (s.signFill) fill = raw >= 0 ? seriesColor(0) : seriesColor(1);

								const isActive = activeAt === i;
								const corners = cornerSpec(s.radius, 0);

								if (props.horizontal) {
									const cy = padTop + i * band + offsetInBand;
									const x0 = scale(fromV);
									const x1 = scale(toV);
									const left = Math.min(x0, x1);
									const width = Math.max(1, Math.abs(x1 - x0));
									traceRoundedRect(ctx, left, cy, width, barW, corners);
									ctx.fillStyle = fill;
									ctx.globalAlpha = isActive && !isStacked ? 0.8 : 1;
									ctx.fill();
									ctx.globalAlpha = 1;
									if (s.signFill || isActive) {
										ctx.strokeStyle = fill;
										ctx.lineWidth = 1;
										ctx.setLineDash?.([]);
										ctx.stroke();
									}
								} else {
									const cx = padLeft + i * band + offsetInBand;
									const y0 = scale(fromV);
									const y1 = scale(toV);
									const top = Math.min(y0, y1);
									const height2 = Math.max(1, Math.abs(y1 - y0));
									traceRoundedRect(ctx, cx, top, barW, height2, corners);
									ctx.fillStyle = fill;
									ctx.globalAlpha = isActive && !isStacked ? 0.8 : 1;
									ctx.fill();
									ctx.globalAlpha = 1;
									// chart-bar-active：活跃柱用虚线描边（上游 strokeDasharray）。
									if (isActive && !isStacked && s.radius !== undefined) {
										ctx.strokeStyle = fill;
										ctx.lineWidth = 2;
										ctx.setLineDash?.([4, 4]);
										ctx.stroke();
										ctx.setLineDash?.([]);
									}
								}
								stackAcc = toV;
							}
						}
					}

					// —— 折线 / 面积 ——
					if (props.kind === "line" || props.kind === "area") {
						let baseAcc: number[] = new Array(n).fill(0);
						for (let sIdx = 0; sIdx < visible.length; sIdx++) {
							const s = visible[sIdx];
							const color = s.color ?? seriesColor(sIdx);
							const top: Pt[] = [];
							const bottom: Pt[] = [];

							for (let i = 0; i < n; i++) {
								const row = props.rows[i];
								const cx = padLeft + i * band + band / 2;
								const raw = valueOf(row, s.key);
								const ratio = totals(row) > 0 ? raw / totals(row) : 0;
								const val = stackExpand ? ratio : raw;
								let topV = val;
								let botV = 0;
								if (isStacked) {
									topV = baseAcc[i] + Math.max(0, val);
									botV = baseAcc[i];
									baseAcc[i] = topV;
								}
								top.push([cx, scale(topV)]);
								bottom.push([cx, scale(botV)]);
							}

							// 面积填充
							if (props.kind === "area") {
								ctx.beginPath();
								tracePath(ctx, top, props.curve ?? "natural");
								const reversed = bottom.slice().reverse();
								if (isStacked) {
									tracePath(ctx, reversed, props.curve ?? "natural");
								} else {
									ctx.lineTo(top[top.length - 1][0], scale(0));
									ctx.lineTo(top[0][0], scale(0));
								}
								ctx.closePath();
								if (s.gradient) {
									const grad = ctx.createLinearGradient(0, padTop, 0, padTop + plotH);
									grad.addColorStop(0.05, `${color}cc`);
									grad.addColorStop(0.95, `${color}1a`);
									ctx.fillStyle = grad;
								} else {
									ctx.globalAlpha = s.fillOpacity ?? 0.4;
									ctx.fillStyle = color;
								}
								ctx.fill();
								ctx.globalAlpha = 1;
							}

							// 描边
							ctx.beginPath();
							tracePath(ctx, top, props.curve ?? "natural");
							ctx.strokeStyle = color;
							ctx.lineWidth = s.strokeWidth ?? 2;
							ctx.lineCap = "round";
							ctx.lineJoin = "round";
							ctx.stroke();

							// 圆点
							if (s.dots && props.kind === "line") {
								for (let i = 0; i < top.length; i++) {
									const [cx, cy] = top[i];
									if (s.dots === "commit") {
										ctx.strokeStyle = color;
										ctx.lineWidth = 2;
										const r = 6;
										ctx.beginPath();
										ctx.arc(cx, cy, r, 0, Math.PI * 2);
										ctx.stroke();
										ctx.beginPath();
										ctx.moveTo(cx - r - 4, cy);
										ctx.lineTo(cx + r + 4, cy);
										ctx.stroke();
										ctx.beginPath();
										ctx.moveTo(cx, cy - r - 4);
										ctx.lineTo(cx, cy + r + 4);
										ctx.stroke();
									} else {
										const dotFill =
											s.dots === "row" ? rowColor(props.rows[i], i) : color;
										ctx.beginPath();
										ctx.arc(cx, cy, 4, 0, Math.PI * 2);
										ctx.fillStyle = dotFill;
										ctx.fill();
										ctx.strokeStyle = T.surface;
										ctx.lineWidth = 1;
										ctx.stroke();
									}
								}
							}
						}
					}

					// —— 数值 / 类目标签 ——
					const labels = props.labels;
					if (labels) {
						ctx.font = "12px sans-serif";
						for (let i = 0; i < n; i++) {
							const row = props.rows[i];
							if (labels.kind === "value-top") {
								const s = visible[0];
								if (!s) break;
								const cx = padLeft + i * band + band / 2;
								const cy = scale(valueOf(row, s.key));
								ctx.fillStyle = T.foreground;
								ctx.textAlign = "center";
								ctx.textBaseline = "bottom";
								ctx.fillText(fmtNum(valueOf(row, s.key)), cx, cy - (props.kind === "bar" ? 8 : (labels.offset ?? 8)));
							} else if (labels.kind === "category-top") {
								const s = visible[0];
								if (!s) break;
								const cx = padLeft + i * band + band / 2;
								const v = valueOf(row, s.key);
								const cy = scale(v);
								ctx.fillStyle = T.foreground;
								ctx.textAlign = "center";
								ctx.textBaseline = "bottom";
								ctx.fillText(String(row[labels.from] ?? ""), cx, cy - 6);
							} else if (labels.kind === "point-category") {
								const s = visible[0];
								if (!s) break;
								const cx = padLeft + i * band + band / 2;
								const cy = scale(valueOf(row, s.key));
								const rawLabel = String(row[labels.from] ?? "");
								ctx.fillStyle = T.foreground;
								ctx.textAlign = "center";
								ctx.textBaseline = "bottom";
								ctx.fillText(
									labels.resolve ? (labels.resolve[rawLabel] ?? rawLabel) : rawLabel,
									cx,
									cy - 12,
								);
							} else {
								// bar-horizontal：条内左侧类目、条右外侧数值
								const s = visible[0];
								if (!s) break;
								const cy = padTop + i * band + band / 2;
								const end = scale(valueOf(row, s.key));
								ctx.fillStyle = T.surface;
								ctx.textAlign = "left";
								ctx.textBaseline = "middle";
								ctx.fillText(String(row[labels.categoryFrom] ?? ""), padLeft + 8, cy);
								ctx.fillStyle = T.foreground;
								ctx.textAlign = "left";
								ctx.fillText(fmtNum(valueOf(row, s.key)), end + 8, cy);
							}
						}
					}

					// —— 提示浮层 ——
					const tip = props.tooltip;
					const tipAt = hovered() >= 0 ? hovered() : (tip?.defaultIndex ?? -1);
					if (tip && tipAt >= 0 && tipAt < n) {
						const row = props.rows[tipAt];
						const cx = padLeft + tipAt * band + band / 2;
						const rowsToShow = visible;
						const labelRaw = String(row[props.xKey] ?? "");
						let label = tip.fixedLabel;
						if (!label) {
							label = tip.labelFormatter ? tip.labelFormatter(labelRaw) : labelRaw;
						}
						if (tip.labelFromConfig) {
							const hit = props.series.find((s) => s.key === tip.labelFromConfig);
							if (hit) label = hit.label;
						}

						ctx.font = "11px sans-serif";
						const valueText = (s: SeriesSpec) => {
							const v = valueOf(row, s.key);
							const body = tip.valueFormatter ? tip.valueFormatter(v, s.key) : fmtNum(v);
							return tip.valueSuffix ? `${body} ${tip.valueSuffix}` : body;
						};
						const valueW = Math.max(
							...rowsToShow.map((s) => ctx.measureText(valueText(s)).width),
							0,
						);
						const nameW = Math.max(...rowsToShow.map((s) => ctx.measureText(s.label).width), 0);
						const labelW = tip.hideLabel || !label ? 0 : ctx.measureText(label ?? "").width;
						const boxWidth = tip.width ?? Math.max(110, Math.max(nameW + valueW + 42, labelW + 20));
						const boxHeight =
							(rowsToShow.length + (tip.total ? 1 : 0)) * 18 + (tip.hideLabel ? 14 : 30);

						// 位置：贴在活跃列右上，越界时翻转 / 夹住
						let bx = cx + 12;
						if (bx + boxWidth > w - 4) bx = cx - 12 - boxWidth;
						bx = clamp(bx, 4, Math.max(4, w - boxWidth - 4));
						const midY =
							rowsToShow.length > 0
								? rowsToShow.reduce((sum, s) => sum + scale(valueOf(row, s.key)), 0) /
									rowsToShow.length
								: padTop + plotH / 2;
						const by = clamp(midY - boxHeight / 2, 4, Math.max(4, h - boxHeight - 4));

						ctx.fillStyle = T.surface;
						ctx.strokeStyle = "rgba(0,0,0,0.08)";
						ctx.lineWidth = 1;
						traceRoundedRect(ctx, bx, by, boxWidth, boxHeight, [8, 8, 8, 8]);
						ctx.fill();
						ctx.stroke();
						// 轻微投影
						ctx.globalAlpha = 0.04;
						ctx.fillStyle = "#000000";
						traceRoundedRect(ctx, bx, by + 1, boxWidth, boxHeight, [8, 8, 8, 8]);
						ctx.fill();
						ctx.globalAlpha = 1;

						let ty = by + 8;
						if (!tip.hideLabel && label) {
							ctx.fillStyle = T.muted;
							ctx.font = "11px sans-serif";
							ctx.textAlign = "left";
							ctx.textBaseline = "top";
							ctx.fillText(label, bx + 10, ty);
							ty += 16;
						}
						for (const s of rowsToShow) {
							const color = s.color ?? seriesColor(props.series.indexOf(s));
							if (!tip.hideIndicator && tip.indicator !== "none") {
								if (tip.indicator === "line") {
									ctx.fillStyle = color;
									ctx.fillRect(bx + 10, ty, 1.5, 12);
								} else if (tip.indicator === "dashed") {
									ctx.fillStyle = color;
									ctx.fillRect(bx + 10, ty, 1.5, 4);
									ctx.fillRect(bx + 10, ty + 7, 1.5, 4);
								} else {
									ctx.fillStyle = color;
									traceRoundedRect(ctx, bx + 9, ty + 3, 7, 7, [2, 2, 2, 2]);
									ctx.fill();
								}
							}
							ctx.fillStyle = T.muted;
							ctx.font = "11px sans-serif";
							ctx.textAlign = "left";
							ctx.textBaseline = "top";
							ctx.fillText(s.label, bx + 21, ty);
							ctx.fillStyle = T.foreground;
							ctx.font = "600 11px sans-serif";
							ctx.textAlign = "right";
							ctx.fillText(valueText(s), bx + boxWidth - 10, ty);
							ty += 18;
						}
						if (tip.total) {
							ty += 2;
							ctx.strokeStyle = "rgba(0,0,0,0.08)";
							ctx.lineWidth = 1;
							ctx.beginPath();
							ctx.moveTo(bx + 10, ty);
							ctx.lineTo(bx + boxWidth - 10, ty);
							ctx.stroke();
							ty += 6;
							const sum = tip.total.keys.reduce((acc, k) => acc + valueOf(row, k), 0);
							ctx.fillStyle = T.foreground;
							ctx.font = "600 11px sans-serif";
							ctx.textAlign = "left";
							ctx.textBaseline = "top";
							ctx.fillText(tip.total.label, bx + 10, ty);
							ctx.textAlign = "right";
							const totalText = tip.total.suffix ? `${sum} ${tip.total.suffix}` : fmtNum(sum);
							ctx.fillText(totalText, bx + boxWidth - 10, ty);
						}
					}

					ctx.restore();
				}}
			/>
		</View>
	);
}

// ---------------------------------------------------------------------------
// 雷达图引擎（radar 系列）
// ---------------------------------------------------------------------------

export interface RadarChartProps {
	rows: ChartDatum[];
	/** 轴列（上游 `PolarAngleAxis dataKey`）。 */
	xKey: string;
	series: SeriesSpec[];
	/** 网格：多边形 / 圆 / 不画 / 单环（`custom` 用 `rings` 指定半径）。 */
	grid?: "polygon" | "circle" | "none" | "custom";
	/** 网格填充（chart-radar-grid-fill 的 `fill-[--color-desktop] opacity-20`）。 */
	gridFill?: string;
	/** 径向线（上游 `radialLines={false}` 关掉）。 */
	radialLines?: boolean;
	/** 环半径（像素，相对图心）。 */
	rings?: number[];
	/** 轴标签：默认只写类目，`values` 档写「桌面/移动 + 类目」。 */
	labels?: "default" | "values";
	/** 图心外留白（上游 `polarRadius` 之外的 label 空间）。 */
	labelSpace?: number;
	tooltip?: TooltipSpec;
	height?: number;
	/** 图表直径上限（上游 `max-h-[250px]` 的方形约束）。 */
	size?: number;
}

export function RadarChart(props: RadarChartProps) {
	const height = props.height ?? 250;
	const hovered = signal(-1);
	const boxW = signal(0);
	const boxH = signal(0);

	// 雷达半径 = 直径的一半减去标签空间
	const radiusOf = () => {
		const w = boxW();
		const h = boxH();
		if (w <= 0 || h <= 0) return 90;
		return Math.max(30, Math.min(w, h) / 2 - (props.labelSpace ?? 34));
	};

	return (
		<View
			style={{ width: "100%", height, alignItems: "center" }}
			onHoverMove={(e) => {
				const w = boxW();
				const h = boxH();
				if (w <= 0) return;
				const cx = w / 2;
				const cy = h / 2;
				const dx = e.position.x - cx;
				const dy = e.position.y - cy;
				const dist = Math.hypot(dx, dy);
				if (dist > radiusOf() + 8) {
					hovered.set(-1);
					return;
				}
				let angle = Math.atan2(dy, dx) + Math.PI / 2;
				if (angle < 0) angle += Math.PI * 2;
				const steps = props.rows.length;
				const idx = Math.round((angle / (Math.PI * 2)) * steps) % steps;
				hovered.set(idx);
			}}
			onHoverOut={() => hovered.set(-1)}
		>
			<Canvas
				style={{ width: "100%", height }}
				draw={(ctx) => {
					const w = ctx.canvas.width;
					const h = ctx.canvas.height;
					if (w <= 0 || h <= 0) return;
					boxW.set(w);
					boxH.set(h);
					ctx.save();
					ctx.clearRect(0, 0, w, h);

					const n = props.rows.length;
					if (n < 3) {
						ctx.restore();
						return;
					}
					const cx = w / 2;
					const cy = h / 2;
					const R = radiusOf();

					let maxVal = 0;
					for (const row of props.rows) {
						for (const s of props.series) {
							const v = row[s.key];
							const num = typeof v === "number" ? v : Number(v) || 0;
							if (num > maxVal) maxVal = num;
						}
					}
					if (maxVal <= 0) maxVal = 1;

					/** 第 i 个轴的角度（0 = 正上方，顺时针）。 */
					const angleAt = (i: number) => -Math.PI / 2 + (i * Math.PI * 2) / n;
					const pointAt = (i: number, r: number): Pt => [
						cx + Math.cos(angleAt(i)) * r,
						cy + Math.sin(angleAt(i)) * r,
					];

					const gridMode = props.grid ?? "polygon";

					// 环
					if (gridMode !== "none") {
						const radii =
							gridMode === "custom"
								? (props.rings ?? [R])
								: [R * 0.25, R * 0.5, R * 0.75, R].filter((r) => r <= R + 0.5);
						for (const r of radii) {
							ctx.beginPath();
							if (gridMode === "circle") {
								ctx.arc(cx, cy, r, 0, Math.PI * 2);
							} else {
								for (let i = 0; i < n; i++) {
									const [px, py] = pointAt(i, r);
									if (i === 0) ctx.moveTo(px, py);
									else ctx.lineTo(px, py);
								}
								ctx.closePath();
							}
							if (props.gridFill) {
								ctx.fillStyle = props.gridFill;
								ctx.fill();
							}
							ctx.strokeStyle = "rgba(0,0,0,0.1)";
							ctx.lineWidth = 1;
							ctx.stroke();
						}
					}
					// 径向线
					if (props.radialLines !== false && gridMode !== "none") {
						ctx.strokeStyle = "rgba(0,0,0,0.1)";
						ctx.lineWidth = 1;
						for (let i = 0; i < n; i++) {
							const [px, py] = pointAt(i, R);
							ctx.beginPath();
							ctx.moveTo(cx, cy);
							ctx.lineTo(px, py);
							ctx.stroke();
						}
					}

					// 系列多边形
					for (let sIdx = 0; sIdx < props.series.length; sIdx++) {
						const s = props.series[sIdx];
						const color = s.color ?? seriesColor(sIdx);
						const pts: Pt[] = [];
						for (let i = 0; i < n; i++) {
							const v = props.rows[i][s.key];
							const num = typeof v === "number" ? v : Number(v) || 0;
							const [px, py] = pointAt(i, (num / maxVal) * R);
							pts.push([px, py]);
						}
						ctx.beginPath();
						for (let i = 0; i < pts.length; i++) {
							if (i === 0) ctx.moveTo(pts[i][0], pts[i][1]);
							else ctx.lineTo(pts[i][0], pts[i][1]);
						}
						ctx.closePath();
						ctx.fillStyle = color;
						ctx.globalAlpha = s.fillOpacity ?? 0.6;
						ctx.fill();
						ctx.globalAlpha = 1;
						ctx.strokeStyle = color;
						ctx.lineWidth = s.strokeWidth ?? 1;
						ctx.stroke();

						if (s.dots) {
							for (const [px, py] of pts) {
								ctx.beginPath();
								ctx.arc(px, py, 4, 0, Math.PI * 2);
								ctx.fillStyle = color;
								ctx.fill();
								ctx.strokeStyle = T.surface;
								ctx.lineWidth = 1;
								ctx.stroke();
							}
						}
					}

					// 轴标签
					ctx.font = "11px sans-serif";
					for (let i = 0; i < n; i++) {
						const row = props.rows[i];
						const [px, py] = pointAt(i, R + 16);
						const cos = Math.cos(angleAt(i));
						ctx.textAlign = Math.abs(cos) < 0.2 ? "center" : cos > 0 ? "left" : "right";
						ctx.textBaseline = "middle";
						if (props.labels === "values") {
							const primary = props.series
								.map((s) => {
									const v = row[s.key];
									return typeof v === "number" ? v : Number(v) || 0;
								})
								.join("/");
							ctx.fillStyle = T.foreground;
							ctx.font = "500 11px sans-serif";
							ctx.fillText(primary, px, py - 7);
							ctx.fillStyle = T.muted;
							ctx.font = "11px sans-serif";
							ctx.fillText(String(row[props.xKey] ?? ""), px, py + 8);
						} else {
							ctx.fillStyle = T.muted;
							ctx.fillText(String(row[props.xKey] ?? ""), px, py);
						}
					}

					// 提示浮层（雷达：列出该轴所有系列）
					const tipAt = hovered() >= 0 ? hovered() : (props.tooltip?.defaultIndex ?? -1);
					const tip = props.tooltip;
					if (tip && tipAt >= 0 && tipAt < n) {
						const row = props.rows[tipAt];
						ctx.font = "11px sans-serif";
						const labelRaw = String(row[props.xKey] ?? "");
						const label = tip.labelFormatter ? tip.labelFormatter(labelRaw) : labelRaw;
						const names = props.series.map((s) => s.label);
						const values = props.series.map((s) => {
							const v = row[s.key];
							const num = typeof v === "number" ? v : Number(v) || 0;
							return fmtNum(num);
						});
						const boxWidth =
							tip.width ?? Math.max(110, Math.max(...names.map((t) => ctx.measureText(t).width)) + 60);
						const boxHeight = props.series.length * 18 + (tip.hideLabel ? 16 : 32);
						const [ax, ay] = pointAt(tipAt, R * 0.55);
						const bx = clamp(ax + 14, 4, Math.max(4, w - boxWidth - 4));
						const by = clamp(ay - boxHeight / 2, 4, Math.max(4, h - boxHeight - 4));
						ctx.fillStyle = T.surface;
						ctx.strokeStyle = "rgba(0,0,0,0.08)";
						ctx.lineWidth = 1;
						traceRoundedRect(ctx, bx, by, boxWidth, boxHeight, [8, 8, 8, 8]);
						ctx.fill();
						ctx.stroke();
						let ty = by + 8;
						if (!tip.hideLabel) {
							ctx.fillStyle = T.muted;
							ctx.textAlign = "left";
							ctx.textBaseline = "top";
							ctx.fillText(label, bx + 10, ty);
							ty += 16;
						}
						for (let i = 0; i < props.series.length; i++) {
							const s = props.series[i];
							ctx.fillStyle = s.color ?? seriesColor(i);
							traceRoundedRect(ctx, bx + 9, ty + 3, 7, 7, [2, 2, 2, 2]);
							ctx.fill();
							ctx.fillStyle = T.muted;
							ctx.textAlign = "left";
							ctx.textBaseline = "top";
							ctx.fillText(s.label, bx + 21, ty);
							ctx.fillStyle = T.foreground;
							ctx.font = "600 11px sans-serif";
							ctx.textAlign = "right";
							ctx.fillText(values[i], bx + boxWidth - 10, ty);
							ctx.font = "11px sans-serif";
							ty += 18;
						}
					}

					ctx.restore();
				}}
			/>
		</View>
	);
}

// ---------------------------------------------------------------------------
// 径向图引擎（radial 系列：RadialBarChart 的环带）
// ---------------------------------------------------------------------------

export interface RadialChartProps {
	rows: ChartDatum[];
	/** 数值列（第一个系列就是外层环）。 */
	series: SeriesSpec[];
	valueKey: string;
	/** 起止角度（度，0 = 3 点方向，正角度逆时针；recharts 同口径）。 */
	startAngle?: number;
	endAngle?: number;
	innerRadius?: number;
	outerRadius?: number;
	/** 每个环先铺一层灰底（上游 `background`）。 */
	background?: boolean;
	/** 环带圆角。 */
	cornerRadius?: number;
	/** 只画一圈环网格（chart-radial-grid）。 */
	circleGrid?: boolean;
	/** 环内起始处的类目标签（chart-radial-label）。 */
	insideLabels?: boolean;
	/** 中心的汇总文字。 */
	centerText?: { value: string; label?: string };
	/** 极坐标半径轴：在环心处显示总数值（shape / text）。 */
	tooltip?: TooltipSpec;
	height?: number;
}

/** 上游 `getDeltaAngle`：取两角之间的有向跨度（≤360°）。 */
function deltaAngle(start: number, end: number): number {
	const sign = end - start >= 0 ? 1 : -1;
	return sign * Math.min(Math.abs(end - start), 360);
}

export function RadialChart(props: RadialChartProps) {
	const height = props.height ?? 250;
	const hovered = signal(-1);
	const boxW = signal(0);
	const boxH = signal(0);

	return (
		<View
			style={{ width: "100%", height, alignItems: "center" }}
			onHoverOut={() => hovered.set(-1)}
		>
			<Canvas
				style={{ width: "100%", height }}
				draw={(ctx) => {
					const w = ctx.canvas.width;
					const h = ctx.canvas.height;
					if (w <= 0 || h <= 0) return;
					boxW.set(w);
					boxH.set(h);
					ctx.save();
					ctx.clearRect(0, 0, w, h);

					const cx = w / 2;
					const cy = h / 2;
					const start = props.startAngle ?? 90;
					const sweep = deltaAngle(start, props.endAngle ?? -270);
					const inner = props.innerRadius ?? 30;
					const outer = props.outerRadius ?? 110;

					/** 角度（度）→ 屏幕弧度：recharts 里 90° 在正上方，正角度朝逆时针。
					 *  注意 canvas 的 `arc` 判向正好相反：正角度（逆时针）在 canvas 里是
					 *  `anticlockwise = true`，所以下面所有弧都用 `ccw` 而不是 `sweep < 0`。 */
					const toRad = (deg: number) => (-deg * Math.PI) / 180;
					const ccw = sweep > 0;

					let maxVal = 0;
					for (const row of props.rows) {
						const v = row[props.valueKey];
						const num = typeof v === "number" ? v : Number(v) || 0;
						if (num > maxVal) maxVal = num;
					}
					if (maxVal <= 0) maxVal = 1;

					// 环网格（chart-radial-grid 的 PolarGrid gridType="circle"）
					if (props.circleGrid) {
						for (let k = 1; k <= 4; k++) {
							ctx.beginPath();
							ctx.arc(cx, cy, inner + ((outer - inner) * k) / 4, toRad(start), toRad(start + sweep), ccw);
							ctx.strokeStyle = "rgba(0,0,0,0.08)";
							ctx.lineWidth = 1;
							ctx.stroke();
						}
					}

					// 每个数据项占一条同心环带
					const count = props.rows.length;
					const band = (outer - inner) / Math.max(1, count);
					const barThickness = Math.max(4, band * 0.82);
					const isStacked = props.series.length > 1;

					if (!isStacked) {
						for (let i = 0; i < count; i++) {
							const row = props.rows[i];
							const v = row[props.valueKey];
							const num = typeof v === "number" ? v : Number(v) || 0;
							const color = rowColor(row, i);
							const r0 = inner + i * band + (band - barThickness) / 2;
							const r1 = r0 + barThickness;
							const ratio = num / maxVal;

							// 底槽（background）
							if (props.background) {
								ctx.beginPath();
								ctx.arc(cx, cy, r1, toRad(start), toRad(start + sweep), ccw);
								ctx.arc(cx, cy, r0, toRad(start + sweep), toRad(start), !ccw);
								ctx.closePath();
								ctx.fillStyle = T.surfaceSecondary;
								ctx.fill();
							}
							// 值环
							ctx.beginPath();
							ctx.arc(cx, cy, r1, toRad(start), toRad(start + sweep * ratio), ccw);
							ctx.arc(cx, cy, r0, toRad(start + sweep * ratio), toRad(start), !ccw);
							ctx.closePath();
							ctx.fillStyle = color;
							ctx.fill();
							if (props.cornerRadius) {
								ctx.strokeStyle = color;
								ctx.lineWidth = props.cornerRadius;
								ctx.stroke();
							}

							// 环内起始处的标签（chart-radial-label）
							if (props.insideLabels) {
								const label = String(row.browser ?? row[props.valueKey] ?? "");
								const angle = toRad(start) + (ccw ? -0.02 : 0.02);
								const mid = (r0 + r1) / 2;
								const lx = cx + Math.cos(angle) * mid;
								const ly = cy + Math.sin(angle) * mid;
								ctx.save();
								ctx.translate(lx, ly);
								ctx.fillStyle = "#ffffff";
								ctx.font = "11px sans-serif";
								ctx.textAlign = "left";
								ctx.textBaseline = "middle";
								ctx.fillText(label, 0, 0);
								ctx.restore();
							}
						}
					} else {
						// 堆叠：一条环带里按系列分段（chart-radial-stacked）
						const r0 = inner;
						const r1 = outer;
						let acc = 0;
						const sum = props.series.reduce((total, s) => {
							const v = props.rows[0][s.key];
							return total + (typeof v === "number" ? v : Number(v) || 0);
						}, 0);
						for (let sIdx = 0; sIdx < props.series.length; sIdx++) {
							const s = props.series[sIdx];
							const v = props.rows[0][s.key];
							const num = typeof v === "number" ? v : Number(v) || 0;
							const from = acc / Math.max(1, sum);
							acc += num;
							const to = acc / Math.max(1, sum);

							ctx.beginPath();
							ctx.arc(cx, cy, r1, toRad(start + sweep * from), toRad(start + sweep * to), ccw);
							ctx.arc(cx, cy, r0, toRad(start + sweep * to), toRad(start + sweep * from), !ccw);
							ctx.closePath();
							ctx.fillStyle = s.color ?? seriesColor(sIdx);
							ctx.fill();
						}
					}

					// 中心汇总
					if (props.centerText) {
						ctx.fillStyle = T.foreground;
						ctx.textAlign = "center";
						ctx.textBaseline = "middle";
						ctx.font = "bold 26px sans-serif";
						ctx.fillText(props.centerText.value, cx, cy - 8);
						if (props.centerText.label) {
							ctx.fillStyle = T.muted;
							ctx.font = "11px sans-serif";
							ctx.fillText(props.centerText.label, cx, cy + 14);
						}
					}

					ctx.restore();
				}}
			/>
		</View>
	);
}

// ---------------------------------------------------------------------------
// 饼图 / 环形图引擎（pie 系列，11 款共用）
// ---------------------------------------------------------------------------

export interface PieSlice {
	label: string;
	value: number;
	fill: string;
}

/** 把数据行转成扇区（`labelKey` / `valueKey` 指定列，颜色取行上的 `fill`）。 */
export function slicesFrom(
	rows: ChartDatum[],
	labelKey: string,
	valueKey: string,
): PieSlice[] {
	return rows.map((row, i) => ({
		label: String(row[labelKey] ?? ""),
		value: typeof row[valueKey] === "number" ? (row[valueKey] as number) : Number(row[valueKey]) || 0,
		fill: rowColor(row, i),
	}));
}

export interface ShadcnPieChartProps {
	data: PieSlice[];
	innerRadius?: number;
	outerRadius?: number;
	/** 扇区分隔线颜色（`stroke="0"` 档传 `strokeWidth={0}`）。 */
	stroke?: string;
	strokeWidth?: number;
	/** 标签：外部折线 / 扇区内部数值 / 扇区内部名称。 */
	labelType?: "none" | "outer" | "custom" | "list";
	/** 环心的汇总文字。 */
	centerText?: { value: string | number; label?: string };
	/** 高亮扇区（active 档）。 */
	activeIndex?: () => number;
	/** 高亮扇区外再画一圈光晕（interactive 档）。 */
	activeHalo?: boolean;
	/** 点按扇区。 */
	onSelectSlice?: (index: number) => void;
	/** 外环（stacked 档的双环同心堆叠）。 */
	stackedOuterData?: PieSlice[];
	stackedOuterRadius?: { inner: number; outer: number };
	height?: number;
}

export function ShadcnPieChart(props: ShadcnPieChartProps) {
	const chartHeight = props.height ?? 250;
	const hoveredIndex = signal(-1);
	const boxW = signal(0);
	const boxH = signal(0);

	const anglesOf = (list: PieSlice[], baseStart = -Math.PI / 2) => {
		const total = list.reduce((sum, d) => sum + (d.value > 0 ? d.value : 0), 0);
		let current = baseStart;
		return list.map((d) => {
			const span = total > 0 ? (Math.max(0, d.value) / total) * Math.PI * 2 : 0;
			const start = current;
			const end = current + span;
			current = end;
			return { start, end, span, value: d.value };
		});
	};

	const innerR = props.innerRadius ?? 0;
	const outerR = props.outerRadius ?? 92;

	const hitTest = (px: number, py: number): number => {
		const cx = boxW() / 2;
		const cy = boxH() / 2;
		const angles = anglesOf(props.data);
		const dx = px - cx;
		const dy = py - cy;
		const dist = Math.hypot(dx, dy);
		if (dist < innerR || dist > outerR + 16) return -1;
		let a = Math.atan2(dy, dx) + Math.PI / 2;
		a = ((a % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
		let cursor = 0;
		for (let i = 0; i < angles.length; i++) {
			const span = angles[i].span;
			if (a >= cursor && a < cursor + span) return i;
			cursor += span;
		}
		return -1;
	};

	const panResponder = PanResponder.create({
		onStartShouldSetPanResponder: () => true,
		onPanResponderGrant: (e) => {
			const idx = hitTest(e.locationX, e.locationY);
			if (idx >= 0) {
				hoveredIndex.set(idx);
				props.onSelectSlice?.(idx);
			}
		},
		onPanResponderMove: (e) => hoveredIndex.set(hitTest(e.locationX, e.locationY)),
		onPanResponderRelease: () => hoveredIndex.set(-1),
		onPanResponderTerminate: () => hoveredIndex.set(-1),
	});

	return (
		<View {...panResponder.panHandlers} style={{ width: "100%", height: chartHeight }}>
			<Canvas
				style={{ width: "100%", height: chartHeight }}
				draw={(ctx) => {
					const w = ctx.canvas.width;
					const h = ctx.canvas.height;
					if (w <= 0 || h <= 0) return;
					boxW.set(w);
					boxH.set(h);

					ctx.save();
					ctx.clearRect(0, 0, w, h);

					const cx = w / 2;
					const cy = h / 2;
					const strokeColor = props.stroke ?? "#ffffff";
					const strokeWidth = props.strokeWidth ?? 2;
					const currentActive = props.activeIndex ? props.activeIndex() : -1;
					const hoverIdx = hoveredIndex();
					const mainAngles = anglesOf(props.data);

					const drawSector = (
						innerRadius: number,
						outerRadius: number,
						startAngle: number,
						endAngle: number,
						fill: string,
					) => {
						ctx.beginPath();
						if (innerRadius <= 0) {
							ctx.moveTo(cx, cy);
							ctx.arc(cx, cy, outerRadius, startAngle, endAngle, false);
						} else {
							ctx.arc(cx, cy, outerRadius, startAngle, endAngle, false);
							ctx.arc(cx, cy, innerRadius, endAngle, startAngle, true);
						}
						ctx.closePath();
						ctx.fillStyle = fill;
						ctx.fill();
						if (strokeWidth > 0) {
							ctx.strokeStyle = strokeColor;
							ctx.lineWidth = strokeWidth;
							ctx.lineJoin = "round";
							ctx.stroke();
						}
					};

					// 主环
					for (let i = 0; i < props.data.length; i++) {
						const slice = props.data[i];
						const ang = mainAngles[i];
						const isActive = currentActive === i;
						const isHover = hoverIdx === i;
						let r = outerR;
						if (isActive) r += 10;
						else if (isHover) r += 4;
						drawSector(innerR, r, ang.start, ang.end, slice.fill);
						if (isActive && props.activeHalo) {
							drawSector(r + 3, r + 14, ang.start, ang.end, `${slice.fill}38`);
						}
					}

					// 外环（stacked）
					if (props.stackedOuterData && props.stackedOuterRadius) {
						const outerAngles = anglesOf(props.stackedOuterData);
						for (let i = 0; i < props.stackedOuterData.length; i++) {
							drawSector(
								props.stackedOuterRadius.inner,
								props.stackedOuterRadius.outer,
								outerAngles[i].start,
								outerAngles[i].end,
								props.stackedOuterData[i].fill,
							);
						}
					}

					// 标签
					if (props.labelType === "outer") {
						ctx.font = "12px sans-serif";
						ctx.textBaseline = "middle";
						for (let i = 0; i < props.data.length; i++) {
							const ang = mainAngles[i];
							const mid = (ang.start + ang.end) / 2;
							const isRight = Math.cos(mid) >= 0;
							const x1 = cx + Math.cos(mid) * outerR;
							const y1 = cy + Math.sin(mid) * outerR;
							const x2 = cx + Math.cos(mid) * (outerR + 12);
							const y2 = cy + Math.sin(mid) * (outerR + 12);
							const x3 = x2 + (isRight ? 12 : -12);
							ctx.beginPath();
							ctx.moveTo(x1, y1);
							ctx.lineTo(x2, y2);
							ctx.lineTo(x3, y2);
							ctx.strokeStyle = "#94a3b8";
							ctx.lineWidth = 1;
							ctx.stroke();
							ctx.fillStyle = T.foreground;
							ctx.textAlign = isRight ? "left" : "right";
							ctx.fillText(String(props.data[i].value), x3 + (isRight ? 4 : -4), y2);
						}
					} else if (props.labelType === "custom" || props.labelType === "list") {
						ctx.fillStyle = "#ffffff";
						ctx.textAlign = "center";
						ctx.textBaseline = "middle";
						for (let i = 0; i < props.data.length; i++) {
							const ang = mainAngles[i];
							if (ang.span < 0.25) continue;
							const mid = (ang.start + ang.end) / 2;
							const textR = innerR > 0 ? (innerR + outerR) / 2 : outerR * 0.62;
							const tx = cx + Math.cos(mid) * textR;
							const ty = cy + Math.sin(mid) * textR;
							if (props.labelType === "custom") {
								ctx.font = "bold 13px sans-serif";
								ctx.fillText(String(props.data[i].value), tx, ty);
							} else {
								ctx.font = "bold 11px sans-serif";
								ctx.fillText(props.data[i].label, tx, ty);
							}
						}
					}

					// 环心文字
					if (props.centerText && innerR > 0) {
						ctx.fillStyle = T.foreground;
						ctx.textAlign = "center";
						ctx.textBaseline = "middle";
						ctx.font = "bold 26px sans-serif";
						ctx.fillText(String(props.centerText.value), cx, cy - 6);
						if (props.centerText.label) {
							ctx.fillStyle = T.muted;
							ctx.font = "500 12px sans-serif";
							ctx.fillText(props.centerText.label, cx, cy + 16);
						}
					}

					// 悬浮提示
					if (hoverIdx >= 0 && hoverIdx < props.data.length) {
						const slice = props.data[hoverIdx];
						const total = props.data.reduce((sum, d) => sum + d.value, 0);
						const pct = total > 0 ? ((slice.value / total) * 100).toFixed(1) : "0";
						const tipText = `${slice.label}: ${fmtNum(slice.value)} (${pct}%)`;
						ctx.font = "12px sans-serif";
						const boxWidth = ctx.measureText(tipText).width + 34;
						const boxHeight = 28;
						const bx = clamp(cx - boxWidth / 2, 8, Math.max(8, w - boxWidth - 8));
						const by = Math.max(6, h - boxHeight - 6);
						ctx.fillStyle = T.surface;
						ctx.strokeStyle = "rgba(0,0,0,0.08)";
						ctx.lineWidth = 1;
						traceRoundedRect(ctx, bx, by, boxWidth, boxHeight, [6, 6, 6, 6]);
						ctx.fill();
						ctx.stroke();
						ctx.fillStyle = slice.fill;
						ctx.fillRect(bx + 8, by + 9, 8, 8);
						ctx.fillStyle = T.foreground;
						ctx.textAlign = "left";
						ctx.textBaseline = "middle";
						ctx.fillText(tipText, bx + 22, by + 14);
					}

					ctx.restore();
				}}
			/>
		</View>
	);
}

/** 月份短名（上游 `tickFormatter={(v) => v.slice(0, 3)}`）。 */
const shortMonth = (v: string) => v.slice(0, 3);
/** 日期 → 「Apr 1」（上游 `toLocaleDateString("en-US", { month: "short", day: "numeric" })`）。 */
const shortDate = (v: string) => {
	const d = new Date(v);
	return Number.isNaN(d.getTime())
		? v
		: d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
};
/** 日期 → 「Mon」（tooltip 系列的星期缩写）。 */
const weekday = (v: string) => {
	const d = new Date(v);
	return Number.isNaN(d.getTime()) ? v : d.toLocaleDateString("en-US", { weekday: "short" });
};
/** 日期 → 「July 16, 2024」。 */
const longDate = (v: string) => {
	const d = new Date(v);
	return Number.isNaN(d.getTime())
		? v
		: d.toLocaleDateString("en-US", { day: "numeric", month: "long", year: "numeric" });
};

// ---------------------------------------------------------------------------
// 小控件：时间范围药丸 / 合计切换钮（interactive 档的 headerRight）
// ---------------------------------------------------------------------------

function RangePills(props: {
	options: Array<{ id: string; label: string }>;
	value: () => string;
	onChange: (id: string) => void;
	width?: number;
}) {
	return (
		<View style={{ flexDirection: "row", gap: 4, flexWrap: "wrap", width: props.width }}>
			{props.options.map((opt) => {
				const selected = () => props.value() === opt.id;
				return (
					<View
						role="button"
						onPress={() => props.onChange(opt.id)}
						style={{
							paddingHorizontal: 8,
							paddingVertical: 4,
							borderRadius: 8,
							borderWidth: 1,
							borderColor: selected() ? T.border : "transparent",
							backgroundColor: selected() ? T.surfaceSecondary : "transparent",
						}}
					>
						<Text
							style={{
								fontSize: 11,
								fontWeight: selected() ? "600" : "400",
								color: selected() ? T.foreground : T.muted,
							}}
						>
							{opt.label}
						</Text>
					</View>
				);
			})}
		</View>
	);
}

/** interactive 档右上角的「合计 + 切换」按钮（上游 header 里的两个大数字）。 */
function TotalButtons(props: {
	items: Array<{ key: string; label: string; total: number; color: string }>;
	value: () => string;
	onChange: (id: string) => void;
}) {
	return (
		<View style={{ flexDirection: "row", gap: 0 }}>
			{props.items.map((item) => {
				const active = () => props.value() === item.key;
				return (
					<View
						role="button"
						onPress={() => props.onChange(item.key)}
						style={{
							gap: 2,
							paddingHorizontal: space.x3,
							paddingVertical: space.x2,
							borderLeftWidth: 1,
							borderLeftColor: T.border,
							backgroundColor: active() ? T.surfaceSecondary : "transparent",
						}}
					>
						<Text style={{ fontSize: 11, color: T.muted }}>{item.label}</Text>
						<View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
							<View
								style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: item.color }}
							/>
							<Text style={{ fontSize: 18, fontWeight: "700", color: T.foreground }}>
								{item.total.toLocaleString("en-US")}
							</Text>
						</View>
					</View>
				);
			})}
		</View>
	);
}

// ---------------------------------------------------------------------------
// Area（10 款）
// ---------------------------------------------------------------------------

const AREA_SERIES_DESKTOP: SeriesSpec = {
	key: "desktop",
	label: "Desktop",
	color: SHADCN_CHART_COLORS[0],
};
const AREA_SERIES_MOBILE: SeriesSpec = {
	key: "mobile",
	label: "Mobile",
	color: SHADCN_CHART_COLORS[1],
};
const AREA_SERIES_OTHER: SeriesSpec = {
	key: "other",
	label: "Other",
	color: SHADCN_CHART_COLORS[2],
};
const AREA_SUB = "Showing total visitors for the last 6 months";
const MONTH_SUB = "January - June 2024";

/** chart-area-default */
export function AreaChartDefault() {
	return (
		<ChartFrame title="Area Chart" description={AREA_SUB} footer={{ sub: MONTH_SUB }}>
			<CartesianChart
				kind="area"
				rows={MONTHS_ROW}
				xKey="month"
				series={[{ ...AREA_SERIES_DESKTOP, fillOpacity: 0.4 }]}
				curve="natural"
				axis={{ xTick: shortMonth }}
				tooltip={{ indicator: "line" }}
			/>
		</ChartFrame>
	);
}

/** chart-area-axes：X 轴线 + Y 轴三档刻度 */
export function AreaChartAxes() {
	return (
		<ChartFrame title="Area Chart - Axes" description={AREA_SUB} footer={{ sub: MONTH_SUB }}>
			<CartesianChart
				kind="area"
				rows={MONTHS_ROW}
				xKey="month"
				series={[
					{ ...AREA_SERIES_MOBILE, fillOpacity: 0.4 },
					{ ...AREA_SERIES_DESKTOP, fillOpacity: 0.4 },
				]}
				curve="natural"
				stack="normal"
				axis={{ xTick: shortMonth, y: true, yTickCount: 3 }}
				tooltip={{}}
			/>
		</ChartFrame>
	);
}

/** chart-area-gradient：竖向渐变填充 */
export function AreaChartGradient() {
	return (
		<ChartFrame title="Area Chart - Gradient" description={AREA_SUB} footer={{ sub: MONTH_SUB }}>
			<CartesianChart
				kind="area"
				rows={MONTHS_ROW}
				xKey="month"
				series={[
					{ ...AREA_SERIES_MOBILE, gradient: true },
					{ ...AREA_SERIES_DESKTOP, gradient: true },
				]}
				curve="natural"
				stack="normal"
				axis={{ xTick: shortMonth }}
				tooltip={{}}
			/>
		</ChartFrame>
	);
}

/** chart-area-icons：图例带图标 */
export function AreaChartIcons() {
	return (
		<ChartFrame
			title="Area Chart - Icons"
			description={AREA_SUB}
			footer={{ sub: MONTH_SUB }}
			legend={[
				{ ...AREA_SERIES_DESKTOP, icon: "trending-down" },
				{ ...AREA_SERIES_MOBILE, icon: "trending-up" },
			]}
		>
			<CartesianChart
				kind="area"
				rows={MONTHS_ROW}
				xKey="month"
				series={[
					{ ...AREA_SERIES_MOBILE, fillOpacity: 0.4 },
					{ ...AREA_SERIES_DESKTOP, fillOpacity: 0.4 },
				]}
				curve="natural"
				stack="normal"
				axis={{ xTick: shortMonth }}
				tooltip={{ indicator: "line" }}
			/>
		</ChartFrame>
	);
}

/** chart-area-interactive：时间范围（90 / 30 / 7 天）联动 */
export function AreaChartInteractive() {
	const range = signal("90d");
	const filtered = () => {
		const days = range() === "30d" ? 30 : range() === "7d" ? 7 : 90;
		const start = new Date("2024-06-30");
		start.setDate(start.getDate() - days);
		return DAILY_ROW.filter((row) => new Date(String(row.date)) >= start);
	};

	return (
		<ChartFrame
			title="Area Chart - Interactive"
			description="Showing total visitors for the last 3 months"
			headerRight={
				<RangePills
					options={[
						{ id: "90d", label: "Last 3 months" },
						{ id: "30d", label: "Last 30 days" },
						{ id: "7d", label: "Last 7 days" },
					]}
					value={range}
					onChange={(id) => range.set(id)}
				/>
			}
			headerDivider={true}
			footer={false}
			legend={[AREA_SERIES_DESKTOP, AREA_SERIES_MOBILE]}
		>
			<CartesianChart
				kind="area"
				rows={filtered()}
				xKey="date"
				series={[
					{ ...AREA_SERIES_MOBILE, gradient: true },
					{ ...AREA_SERIES_DESKTOP, gradient: true },
				]}
				curve="natural"
				stack="normal"
				axis={{ xTick: shortDate }}
				tooltip={{ indicator: "dot", labelFormatter: shortDate }}
				height={250}
			/>
		</ChartFrame>
	);
}

/** chart-area-legend：图内图例 */
export function AreaChartLegend() {
	return (
		<ChartFrame
			title="Area Chart - Legend"
			description={AREA_SUB}
			footer={{ sub: MONTH_SUB }}
			legend={[AREA_SERIES_DESKTOP, AREA_SERIES_MOBILE]}
		>
			<CartesianChart
				kind="area"
				rows={MONTHS_ROW}
				xKey="month"
				series={[
					{ ...AREA_SERIES_MOBILE, fillOpacity: 0.4 },
					{ ...AREA_SERIES_DESKTOP, fillOpacity: 0.4 },
				]}
				curve="natural"
				stack="normal"
				axis={{ xTick: shortMonth }}
				tooltip={{ indicator: "line" }}
			/>
		</ChartFrame>
	);
}

/** chart-area-linear：直线插值 */
export function AreaChartLinear() {
	return (
		<ChartFrame title="Area Chart - Linear" description={AREA_SUB} footer={{ sub: MONTH_SUB }}>
			<CartesianChart
				kind="area"
				rows={MONTHS_ROW}
				xKey="month"
				series={[{ ...AREA_SERIES_DESKTOP, fillOpacity: 0.4 }]}
				curve="linear"
				axis={{ xTick: shortMonth }}
				tooltip={{ indicator: "dot", hideLabel: true }}
			/>
		</ChartFrame>
	);
}

/** chart-area-stacked：双系列堆叠 */
export function AreaChartStacked() {
	return (
		<ChartFrame title="Area Chart - Stacked" description={AREA_SUB} footer={{ sub: MONTH_SUB }}>
			<CartesianChart
				kind="area"
				rows={MONTHS_ROW}
				xKey="month"
				series={[
					{ ...AREA_SERIES_MOBILE, fillOpacity: 0.4 },
					{ ...AREA_SERIES_DESKTOP, fillOpacity: 0.4 },
				]}
				curve="natural"
				stack="normal"
				axis={{ xTick: shortMonth }}
				tooltip={{ indicator: "dot" }}
			/>
		</ChartFrame>
	);
}

/** chart-area-stacked-expand：归一化到 100% */
export function AreaChartStackedExpand() {
	return (
		<ChartFrame
			title="Area Chart - Stacked Expanded"
			description="Showing total visitors for the last 6months"
			footer={{ sub: MONTH_SUB }}
		>
			<CartesianChart
				kind="area"
				rows={MONTHS_ROW}
				xKey="month"
				series={[
					{ ...AREA_SERIES_OTHER, fillOpacity: 0.1 },
					{ ...AREA_SERIES_MOBILE, fillOpacity: 0.4 },
					{ ...AREA_SERIES_DESKTOP, fillOpacity: 0.4 },
				]}
				curve="natural"
				stack="expand"
				axis={{ xTick: shortMonth, y: false }}
				tooltip={{ indicator: "line" }}
				margin={{ top: 12 }}
			/>
		</ChartFrame>
	);
}

/** chart-area-step：阶梯插值 */
export function AreaChartStep() {
	return (
		<ChartFrame title="Area Chart - Step" description={AREA_SUB} footer={{ sub: MONTH_SUB }}>
			<CartesianChart
				kind="area"
				rows={MONTHS_ROW}
				xKey="month"
				series={[{ ...AREA_SERIES_DESKTOP, fillOpacity: 0.4 }]}
				curve="step"
				axis={{ xTick: shortMonth }}
				tooltip={{ hideLabel: true }}
			/>
		</ChartFrame>
	);
}

// ---------------------------------------------------------------------------
// Bar（10 款）
// ---------------------------------------------------------------------------

const BAR_FOOTER = { sub: "Showing total visitors for the last 6 months" };

/** chart-bar-default */
export function BarChartDefault() {
	return (
		<ChartFrame title="Bar Chart" description={MONTH_SUB} footer={BAR_FOOTER}>
			<CartesianChart
				kind="bar"
				rows={MONTHS_ROW}
				xKey="month"
				series={[{ ...AREA_SERIES_DESKTOP, radius: 8 }]}
				axis={{ xTick: shortMonth }}
				tooltip={{ hideLabel: true }}
			/>
		</ChartFrame>
	);
}

/** chart-bar-active：叮住的活跃柱 + 虚线描边 */
export function BarChartActive() {
	const active = signal(2);
	return (
		<ChartFrame title="Bar Chart - Active" description={MONTH_SUB} footer={BAR_FOOTER}>
			<CartesianChart
				kind="bar"
				rows={BAR_ACTIVE_ROW}
				xKey="browser"
				series={[{ key: "visitors", label: "Visitors", radius: 8, rowFill: true }]}
				axis={{ xTickFromSeries: true, y: false }}
				activeIndex={() => active()}
				onSelectIndex={(i) => active.set(i)}
				tooltip={{ hideLabel: true, defaultIndex: 2 }}
			/>
		</ChartFrame>
	);
}

/** chart-bar-horizontal：横向柱 */
export function BarChartHorizontal() {
	return (
		<ChartFrame title="Bar Chart - Horizontal" description={MONTH_SUB} footer={BAR_FOOTER}>
			<CartesianChart
				kind="bar"
				rows={MONTHS_ROW}
				xKey="month"
				horizontal={true}
				series={[{ ...AREA_SERIES_DESKTOP, radius: 5 }]}
				axis={{ xTick: shortMonth, y: false }}
				tooltip={{ hideLabel: true }}
			/>
		</ChartFrame>
	);
}

/** chart-bar-interactive：合计切换 + 单系列柱 */
export function BarChartInteractive() {
	const active = signal("desktop");
	const totalOf = (key: string) =>
		DAILY_ROW.reduce((sum, row) => sum + (Number(row[key]) || 0), 0);
	const series = () => (active() === "desktop" ? AREA_SERIES_DESKTOP : AREA_SERIES_MOBILE);

	return (
		<ChartFrame
			title="Bar Chart - Interactive"
			description="Showing total visitors for the last 3 months"
			headerRight={
				<TotalButtons
					items={[
						{
							key: "desktop",
							label: "Desktop",
							total: totalOf("desktop"),
							color: SHADCN_CHART_COLORS[0],
						},
						{
							key: "mobile",
							label: "Mobile",
							total: totalOf("mobile"),
							color: SHADCN_CHART_COLORS[1],
						},
					]}
					value={active}
					onChange={(id) => active.set(id)}
				/>
			}
			headerDivider={true}
			footer={false}
		>
			<CartesianChart
				kind="bar"
				rows={DAILY_ROW}
				xKey="date"
				series={[series()]}
				axis={{ xTick: shortDate }}
				barCategoryGap={0.1}
				tooltip={{
					labelFromConfig: "views",
					labelFormatter: (v) => {
						const d = new Date(v);
						return Number.isNaN(d.getTime())
							? v
							: d.toLocaleDateString("en-US", {
									month: "short",
									day: "numeric",
									year: "numeric",
								});
					},
					width: 150,
				}}
			/>
		</ChartFrame>
	);
}

/** chart-bar-label：柱顶数值 */
export function BarChartLabel() {
	return (
		<ChartFrame title="Bar Chart - Label" description={MONTH_SUB} footer={BAR_FOOTER}>
			<CartesianChart
				kind="bar"
				rows={MONTHS_ROW}
				xKey="month"
				series={[{ ...AREA_SERIES_DESKTOP, radius: 8 }]}
				axis={{ xTick: shortMonth }}
				labels={{ kind: "value-top" }}
				margin={{ top: 20 }}
				tooltip={{ hideLabel: true }}
			/>
		</ChartFrame>
	);
}

/** chart-bar-label-custom：横向柱，条内类目 + 条外数值 */
export function BarChartLabelCustom() {
	return (
		<ChartFrame title="Bar Chart - Custom Label" description={MONTH_SUB} footer={BAR_FOOTER}>
			<CartesianChart
				kind="bar"
				rows={MONTHS_ROW}
				xKey="month"
				horizontal={true}
				series={[{ ...AREA_SERIES_DESKTOP, radius: 4 }]}
				grid={{ horizontal: false, vertical: true }}
				axis={{ x: false, y: false }}
				labels={{ kind: "bar-horizontal", categoryFrom: "month", valueFrom: "desktop" }}
				margin={{ right: 40 }}
				tooltip={{ indicator: "line" }}
			/>
		</ChartFrame>
	);
}

/** chart-bar-mixed：每根柱取自己那一行的颜色 */
export function BarChartMixed() {
	return (
		<ChartFrame title="Bar Chart - Mixed" description={MONTH_SUB} footer={BAR_FOOTER}>
			<CartesianChart
				kind="bar"
				rows={BAR_ACTIVE_ROW}
				xKey="browser"
				horizontal={true}
				series={[{ key: "visitors", label: "Visitors", radius: 5, rowFill: true }]}
				axis={{ xTickFromSeries: true, y: false }}
				tooltip={{ hideLabel: true }}
			/>
		</ChartFrame>
	);
}

/** chart-bar-multiple：双系列并排 */
export function BarChartMultiple() {
	return (
		<ChartFrame title="Bar Chart - Multiple" description={MONTH_SUB} footer={BAR_FOOTER}>
			<CartesianChart
				kind="bar"
				rows={MONTHS_ROW}
				xKey="month"
				series={[
					{ ...AREA_SERIES_DESKTOP, radius: 4 },
					{ ...AREA_SERIES_MOBILE, radius: 4 },
				]}
				axis={{ xTick: shortMonth }}
				tooltip={{ indicator: "dashed" }}
			/>
		</ChartFrame>
	);
}

/** chart-bar-negative：正负分色 + 类目标签 */
export function BarChartNegative() {
	return (
		<ChartFrame title="Bar Chart - Negative" description={MONTH_SUB} footer={BAR_FOOTER}>
			<CartesianChart
				kind="bar"
				rows={BAR_NEG_ROW}
				xKey="month"
				series={[{ key: "visitors", label: "Visitors", signFill: true }]}
				axis={{ x: false }}
				labels={{ kind: "category-top", from: "month" }}
				tooltip={{ hideLabel: true, indicator: "none" }}
			/>
		</ChartFrame>
	);
}

/** chart-bar-stacked：堆叠加图例 */
export function BarChartStacked() {
	return (
		<ChartFrame
			title="Bar Chart - Stacked + Legend"
			description={MONTH_SUB}
			footer={BAR_FOOTER}
			legend={[AREA_SERIES_DESKTOP, AREA_SERIES_MOBILE]}
		>
			<CartesianChart
				kind="bar"
				rows={MONTHS_ROW}
				xKey="month"
				stack="normal"
				series={[
					{ ...AREA_SERIES_DESKTOP, radius: [0, 0, 4, 4] },
					{ ...AREA_SERIES_MOBILE, radius: [4, 4, 0, 0] },
				]}
				axis={{ xTick: shortMonth }}
				tooltip={{ hideLabel: true }}
			/>
		</ChartFrame>
	);
}

// ---------------------------------------------------------------------------
// Line（10 款）
// ---------------------------------------------------------------------------

/** chart-line-default */
export function LineChartDefault() {
	return (
		<ChartFrame title="Line Chart" description={MONTH_SUB} footer={BAR_FOOTER}>
			<CartesianChart
				kind="line"
				rows={MONTHS_ROW}
				xKey="month"
				series={[{ ...AREA_SERIES_DESKTOP, dots: false }]}
				curve="natural"
				axis={{ xTick: shortMonth }}
				tooltip={{ hideLabel: true }}
			/>
		</ChartFrame>
	);
}

/** chart-line-dots：实心圆点（悬浮放大） */
export function LineChartDots() {
	return (
		<ChartFrame title="Line Chart - Dots" description={MONTH_SUB} footer={BAR_FOOTER}>
			<CartesianChart
				kind="line"
				rows={MONTHS_ROW}
				xKey="month"
				series={[{ ...AREA_SERIES_DESKTOP, dots: "solid" }]}
				curve="natural"
				axis={{ xTick: shortMonth }}
				tooltip={{ hideLabel: true }}
			/>
		</ChartFrame>
	);
}

/** chart-line-dots-colors：每点取自己那一行的颜色 */
export function LineChartDotsColors() {
	return (
		<ChartFrame title="Line Chart - Dots Colors" description={MONTH_SUB} footer={BAR_FOOTER}>
			<CartesianChart
				kind="line"
				rows={BROWSER_ROW}
				xKey="browser"
				series={[
					{ key: "visitors", label: "Visitors", color: SHADCN_CHART_COLORS[1], dots: "row" },
				]}
				curve="natural"
				axis={{ x: false, y: false }}
				grid={false}
				margin={{ top: 24, left: 24, right: 24, bottom: 24 }}
				tooltip={{
					indicator: "line",
					labelFromConfig: "visitors",
					hideLabel: true,
				}}
			/>
		</ChartFrame>
	);
}

/** chart-line-dots-custom：十字标记当圆点 */
export function LineChartDotsCustom() {
	return (
		<ChartFrame title="Line Chart - Custom Dots" description={MONTH_SUB} footer={BAR_FOOTER}>
			<CartesianChart
				kind="line"
				rows={MONTHS_ROW}
				xKey="month"
				series={[{ ...AREA_SERIES_DESKTOP, dots: "commit" }]}
				curve="natural"
				axis={{ xTick: shortMonth }}
				tooltip={{ hideLabel: true }}
			/>
		</ChartFrame>
	);
}

/** chart-line-interactive：合计切换 + 单系列折线 */
export function LineChartInteractive() {
	const active = signal("desktop");
	const totalOf = (key: string) =>
		DAILY_ROW.reduce((sum, row) => sum + (Number(row[key]) || 0), 0);

	return (
		<ChartFrame
			title="Line Chart - Interactive"
			description="Showing total visitors for the last 3 months"
			headerRight={
				<TotalButtons
					items={[
						{
							key: "desktop",
							label: "Desktop",
							total: totalOf("desktop"),
							color: SHADCN_CHART_COLORS[0],
						},
						{
							key: "mobile",
							label: "Mobile",
							total: totalOf("mobile"),
							color: SHADCN_CHART_COLORS[1],
						},
					]}
					value={active}
					onChange={(id) => active.set(id)}
				/>
			}
			headerDivider={true}
			footer={false}
		>
			<CartesianChart
				kind="line"
				rows={DAILY_ROW}
				xKey="date"
				series={[
					{
						key: active(),
						label: active() === "desktop" ? "Desktop" : "Mobile",
						color: active() === "desktop" ? SHADCN_CHART_COLORS[0] : SHADCN_CHART_COLORS[1],
						dots: false,
					},
				]}
				curve="monotone"
				axis={{ xTick: shortDate }}
				tooltip={{
					labelFromConfig: "views",
					labelFormatter: longDate,
					width: 150,
				}}
			/>
		</ChartFrame>
	);
}

/** chart-line-label：点上数值 */
export function LineChartLabel() {
	return (
		<ChartFrame title="Line Chart - Label" description={MONTH_SUB} footer={BAR_FOOTER}>
			<CartesianChart
				kind="line"
				rows={MONTHS_ROW}
				xKey="month"
				series={[{ ...AREA_SERIES_DESKTOP, dots: "solid" }]}
				curve="natural"
				axis={{ xTick: shortMonth }}
				labels={{ kind: "value-top", offset: 10 }}
				margin={{ top: 20 }}
				tooltip={{ indicator: "line" }}
			/>
		</ChartFrame>
	);
}

/** chart-line-label-custom：点上类目名（取自配置标签） */
export function LineChartLabelCustom() {
	return (
		<ChartFrame title="Line Chart - Custom Label" description={MONTH_SUB} footer={BAR_FOOTER}>
			<CartesianChart
				kind="line"
				rows={BROWSER_ROW}
				xKey="browser"
				series={[
					{ key: "visitors", label: "Visitors", color: SHADCN_CHART_COLORS[1], dots: "solid" },
				]}
				curve="natural"
				axis={{ x: false, y: false }}
				grid={false}
				margin={{ top: 24, left: 24, right: 24, bottom: 24 }}
				labels={{
					kind: "point-category",
					from: "browser",
					resolve: { chrome: "Chrome", safari: "Safari", firefox: "Firefox", edge: "Edge", other: "Other" },
				}}
				tooltip={{ indicator: "line", labelFromConfig: "visitors", hideLabel: true }}
			/>
		</ChartFrame>
	);
}

/** chart-line-linear：直线插值 */
export function LineChartLinear() {
	return (
		<ChartFrame title="Line Chart - Linear" description={MONTH_SUB} footer={BAR_FOOTER}>
			<CartesianChart
				kind="line"
				rows={MONTHS_ROW}
				xKey="month"
				series={[{ ...AREA_SERIES_DESKTOP, dots: false }]}
				curve="linear"
				axis={{ xTick: shortMonth }}
				tooltip={{ hideLabel: true }}
			/>
		</ChartFrame>
	);
}

/** chart-line-multiple：双线 */
export function LineChartMultiple() {
	return (
		<ChartFrame title="Line Chart - Multiple" description={MONTH_SUB} footer={BAR_FOOTER}>
			<CartesianChart
				kind="line"
				rows={MONTHS_ROW}
				xKey="month"
				series={[
					{ ...AREA_SERIES_DESKTOP, dots: false },
					{ ...AREA_SERIES_MOBILE, dots: false },
				]}
				curve="monotone"
				axis={{ xTick: shortMonth }}
				tooltip={{}}
			/>
		</ChartFrame>
	);
}

/** chart-line-step：阶梯插值 */
export function LineChartStep() {
	return (
		<ChartFrame title="Line Chart - Step" description={MONTH_SUB} footer={BAR_FOOTER}>
			<CartesianChart
				kind="line"
				rows={MONTHS_ROW}
				xKey="month"
				series={[{ ...AREA_SERIES_DESKTOP, dots: false }]}
				curve="step"
				axis={{ xTick: shortMonth }}
				tooltip={{ hideLabel: true }}
			/>
		</ChartFrame>
	);
}

// ---------------------------------------------------------------------------
// Pie（11 款）
// ---------------------------------------------------------------------------

const BROWSER_SLICES: PieSlice[] = slicesFrom(BROWSER_ROW, "browser", "visitors");

/** chart-pie-simple */
export function PieChartSimple() {
	return (
		<ChartFrame title="Pie Chart" description={MONTH_SUB} align="center">
			<ShadcnPieChart data={BROWSER_SLICES} strokeWidth={2} />
		</ChartFrame>
	);
}

/** chart-pie-separator-none */
export function PieChartSeparatorNone() {
	return (
		<ChartFrame title="Pie Chart - Separator None" description={MONTH_SUB} align="center">
			<ShadcnPieChart data={BROWSER_SLICES} strokeWidth={0} />
		</ChartFrame>
	);
}

/** chart-pie-label：外部折线标签 */
export function PieChartLabel() {
	return (
		<ChartFrame title="Pie Chart - Label" description={MONTH_SUB} align="center">
			<ShadcnPieChart
				data={BROWSER_SLICES}
				outerRadius={70}
				strokeWidth={2}
				labelType="outer"
			/>
		</ChartFrame>
	);
}

/** chart-pie-label-custom：扇区内数值 */
export function PieChartLabelCustom() {
	return (
		<ChartFrame title="Pie Chart - Custom Label" description={MONTH_SUB} align="center">
			<ShadcnPieChart data={BROWSER_SLICES} strokeWidth={2} labelType="custom" />
		</ChartFrame>
	);
}

/** chart-pie-label-list：扇区内名称 */
export function PieChartLabelList() {
	return (
		<ChartFrame title="Pie Chart - Label List" description={MONTH_SUB} align="center">
			<ShadcnPieChart data={BROWSER_SLICES} strokeWidth={2} labelType="list" />
		</ChartFrame>
	);
}

/** chart-pie-legend：底部图例 */
export function PieChartLegend() {
	return (
		<ChartFrame
			title="Pie Chart - Legend"
			description={MONTH_SUB}
			align="center"
			footer={false}
			legend={BROWSER_SLICES.map((s, i) => ({
				key: s.label,
				label: s.label,
				color: s.fill ?? seriesColor(i),
			}))}
		>
			<ShadcnPieChart data={BROWSER_SLICES} outerRadius={84} strokeWidth={2} />
		</ChartFrame>
	);
}

/** chart-pie-donut */
export function PieChartDonut() {
	return (
		<ChartFrame title="Pie Chart - Donut" description={MONTH_SUB} align="center">
			<ShadcnPieChart data={BROWSER_SLICES} innerRadius={60} strokeWidth={2} />
		</ChartFrame>
	);
}

/** chart-pie-donut-active：活跃扇区外凸 */
export function PieChartDonutActive() {
	const active = signal(0);
	return (
		<ChartFrame title="Pie Chart - Donut Active" description={MONTH_SUB} align="center">
			<ShadcnPieChart
				data={BROWSER_SLICES}
				innerRadius={60}
				strokeWidth={4}
				activeIndex={() => active()}
				onSelectSlice={(i) => active.set(i)}
			/>
		</ChartFrame>
	);
}

/** chart-pie-donut-text：环心汇总 1,125 */
export function PieChartDonutText() {
	const slices = slicesFrom(DONUT_TEXT_ROW, "browser", "visitors");
	const total = slices.reduce((sum, s) => sum + s.value, 0);
	return (
		<ChartFrame title="Pie Chart - Donut with Text" description={MONTH_SUB} align="center">
			<ShadcnPieChart
				data={slices}
				innerRadius={60}
				strokeWidth={4}
				centerText={{ value: total.toLocaleString("en-US"), label: "Visitors" }}
			/>
		</ChartFrame>
	);
}

/** chart-pie-stacked：双环同心堆叠 */
export function PieChartStacked() {
	return (
		<ChartFrame
			title="Pie Chart - Stacked"
			description={MONTH_SUB}
			align="center"
			footer={{ sub: "Showing desktop and mobile visitors for the last 6 months" }}
		>
			<ShadcnPieChart
				data={slicesFrom(MONTHS_ROW, "month", "desktop")}
				outerRadius={58}
				strokeWidth={2}
				stackedOuterData={slicesFrom(MONTHS_ROW, "month", "mobile")}
				stackedOuterRadius={{ inner: 68, outer: 92 }}
			/>
		</ChartFrame>
	);
}

/** chart-pie-interactive：月份联动高亮 + 环心数值 */
export function PieChartInteractive() {
	const month = signal("january");
	const months = MONTHS_ROW.map((row) => String(row.month).toLowerCase());
	const activeIdx = () => Math.max(0, months.indexOf(month()));
	const slices = slicesFrom(MONTHS_ROW, "month", "desktop");
	const visitorsOf = (i: number) => slices[i]?.value ?? 0;

	return (
		<ChartFrame
			title="Pie Chart - Interactive"
			description={MONTH_SUB}
			align="start"
			headerRight={
				<RangePills
					options={slices.map((s, i) => ({ id: months[i], label: s.label.slice(0, 3) }))}
					value={month}
					onChange={(id) => month.set(id)}
					width={150}
				/>
			}
			footer={false}
		>
			<ShadcnPieChart
				data={slices}
				innerRadius={60}
				outerRadius={90}
				strokeWidth={4}
				activeIndex={activeIdx}
				activeHalo={true}
				onSelectSlice={(i) => month.set(months[i])}
				centerText={{ value: visitorsOf(activeIdx()).toLocaleString("en-US"), label: "Visitors" }}
			/>
		</ChartFrame>
	);
}

// ---------------------------------------------------------------------------
// Radar（12 款）
// ---------------------------------------------------------------------------

const RADAR_SERIES_DESKTOP: SeriesSpec = { ...AREA_SERIES_DESKTOP, fillOpacity: 0.6 };
const RADAR_SERIES_MOBILE: SeriesSpec = { ...AREA_SERIES_MOBILE, fillOpacity: 0.6 };

/** chart-radar-default */
export function RadarChartDefault() {
	return (
		<ChartFrame
			title="Radar Chart"
			description={DEFAULT_SUB}
			align="center"
			footer={{ sub: MONTH_SUB, center: true }}
		>
			<RadarChart
				rows={RADAR_SINGLE_ROW}
				xKey="month"
				series={[RADAR_SERIES_DESKTOP]}
				grid="polygon"
				tooltip={{}}
			/>
		</ChartFrame>
	);
}

/** chart-radar-dots */
export function RadarChartDots() {
	return (
		<ChartFrame
			title="Radar Chart - Dots"
			description={DEFAULT_SUB}
			align="center"
			footer={{ sub: MONTH_SUB, center: true }}
		>
			<RadarChart
				rows={RADAR_SINGLE_ROW}
				xKey="month"
				series={[{ ...RADAR_SERIES_DESKTOP, dots: "solid" }]}
				grid="polygon"
				tooltip={{}}
			/>
		</ChartFrame>
	);
}

/** chart-radar-grid-circle */
export function RadarChartGridCircle() {
	return (
		<ChartFrame
			title="Radar Chart - Grid Circle"
			description={DEFAULT_SUB}
			align="center"
			footer={{ sub: MONTH_SUB, center: true }}
		>
			<RadarChart
				rows={RADAR_SINGLE_ROW}
				xKey="month"
				series={[{ ...RADAR_SERIES_DESKTOP, dots: "solid" }]}
				grid="circle"
				tooltip={{ hideLabel: true }}
			/>
		</ChartFrame>
	);
}

/** chart-radar-grid-circle-fill */
export function RadarChartGridCircleFilled() {
	return (
		<ChartFrame
			title="Radar Chart - Grid Circle Filled"
			description={DEFAULT_SUB}
			align="center"
			footer={{ sub: MONTH_SUB, center: true }}
		>
			<RadarChart
				rows={RADAR_SINGLE_ROW}
				xKey="month"
				series={[{ ...RADAR_SERIES_DESKTOP, fillOpacity: 0.5 }]}
				grid="circle"
				gridFill={`${SHADCN_CHART_COLORS[0]}33`}
				tooltip={{}}
			/>
		</ChartFrame>
	);
}

/** chart-radar-grid-circle-no-lines：圆网格去掉径向线 */
export function RadarChartGridCircleNoLines() {
	return (
		<ChartFrame
			title="Radar Chart - Grid Circle - No lines"
			description={DEFAULT_SUB}
			align="center"
			footer={{ sub: MONTH_SUB, center: true }}
		>
			<RadarChart
				rows={RADAR_SINGLE_ROW}
				xKey="month"
				series={[{ ...RADAR_SERIES_DESKTOP, dots: "solid" }]}
				grid="circle"
				radialLines={false}
				tooltip={{ hideLabel: true }}
			/>
		</ChartFrame>
	);
}

/** chart-radar-grid-custom：只留一圈 90px 的环 */
export function RadarChartGridCustom() {
	return (
		<ChartFrame
			title="Radar Chart - Grid Custom"
			description={DEFAULT_SUB}
			align="center"
			footer={{ sub: MONTH_SUB, center: true }}
		>
			<RadarChart
				rows={RADAR_SINGLE_ROW}
				xKey="month"
				series={[{ ...RADAR_SERIES_DESKTOP, fillOpacity: 0.6 }]}
				grid="custom"
				rings={[90]}
				radialLines={false}
				size={250}
				tooltip={{ hideLabel: true }}
			/>
		</ChartFrame>
	);
}

/** chart-radar-grid-fill：多边形网格填充 */
export function RadarChartGridFilled() {
	return (
		<ChartFrame
			title="Radar Chart - Grid Filled"
			description={DEFAULT_SUB}
			align="center"
			footer={{ sub: MONTH_SUB, center: true }}
		>
			<RadarChart
				rows={RADAR_SINGLE_ROW}
				xKey="month"
				series={[{ ...RADAR_SERIES_DESKTOP, fillOpacity: 0.5 }]}
				grid="polygon"
				gridFill={`${SHADCN_CHART_COLORS[0]}33`}
				tooltip={{ hideLabel: true }}
			/>
		</ChartFrame>
	);
}

/** chart-radar-grid-none */
export function RadarChartGridNone() {
	return (
		<ChartFrame
			title="Radar Chart - Grid None"
			description={DEFAULT_SUB}
			align="center"
			footer={{ sub: MONTH_SUB, center: true }}
		>
			<RadarChart
				rows={RADAR_SINGLE_ROW}
				xKey="month"
				series={[{ ...RADAR_SERIES_DESKTOP, dots: "solid" }]}
				grid="none"
				tooltip={{ hideLabel: true }}
			/>
		</ChartFrame>
	);
}

/** chart-radar-label-custom：轴上写「桌面/移动 + 月份」 */
export function RadarChartLabelCustom() {
	return (
		<ChartFrame
			title="Radar Chart - Custom Label"
			description={DEFAULT_SUB}
			align="center"
			footer={{ sub: MONTH_SUB, center: true }}
		>
			<RadarChart
				rows={RADAR_ROW}
				xKey="month"
				series={[RADAR_SERIES_DESKTOP, RADAR_SERIES_MOBILE]}
				grid="polygon"
				labels="values"
				labelSpace={42}
				tooltip={{ indicator: "line" }}
			/>
		</ChartFrame>
	);
}

/** chart-radar-legend */
export function RadarChartLegend() {
	return (
		<ChartFrame
			title="Radar Chart - Legend"
			description={DEFAULT_SUB}
			align="center"
			footer={{ sub: MONTH_SUB, center: true }}
			legend={[RADAR_SERIES_DESKTOP, RADAR_SERIES_MOBILE]}
		>
			<RadarChart
				rows={RADAR_ROW}
				xKey="month"
				series={[RADAR_SERIES_DESKTOP, RADAR_SERIES_MOBILE]}
				grid="polygon"
				tooltip={{ indicator: "line" }}
			/>
		</ChartFrame>
	);
}

/** chart-radar-lines-only：只描边不填充 */
export function RadarChartLinesOnly() {
	return (
		<ChartFrame
			title="Radar Chart - Lines Only"
			description={DEFAULT_SUB}
			align="center"
			footer={{ sub: MONTH_SUB, center: true }}
		>
			<RadarChart
				rows={RADAR_ROW}
				xKey="month"
				series={[
					{ ...AREA_SERIES_DESKTOP, fillOpacity: 0, strokeWidth: 2 },
					{ ...AREA_SERIES_MOBILE, fillOpacity: 0, strokeWidth: 2 },
				]}
				grid="polygon"
				radialLines={false}
				tooltip={{ indicator: "line" }}
			/>
		</ChartFrame>
	);
}

/** chart-radar-multiple */
export function RadarChartMultiple() {
	return (
		<ChartFrame
			title="Radar Chart - Multiple"
			description={DEFAULT_SUB}
			align="center"
			footer={{ sub: MONTH_SUB, center: true }}
		>
			<RadarChart
				rows={RADAR_ROW}
				xKey="month"
				series={[RADAR_SERIES_DESKTOP, RADAR_SERIES_MOBILE]}
				grid="polygon"
				tooltip={{ indicator: "line" }}
			/>
		</ChartFrame>
	);
}

// ---------------------------------------------------------------------------
// Radial（6 款）
// ---------------------------------------------------------------------------

const RADIAL_SUB_FOOTER = { sub: "Showing total visitors for the last 6 months", center: true };

/** chart-radial-simple */
export function RadialChartSimple() {
	return (
		<ChartFrame
			title="Radial Chart"
			description={MONTH_SUB}
			align="center"
			footer={RADIAL_SUB_FOOTER}
		>
			<RadialChart
				rows={BROWSER_ROW}
				valueKey="visitors"
				series={[{ key: "visitors", label: "Visitors" }]}
				innerRadius={30}
				outerRadius={110}
				background={true}
				tooltip={{ hideLabel: true }}
			/>
		</ChartFrame>
	);
}

/** chart-radial-grid：环网格 */
export function RadialChartGrid() {
	return (
		<ChartFrame
			title="Radial Chart - Grid"
			description={MONTH_SUB}
			align="center"
			footer={RADIAL_SUB_FOOTER}
		>
			<RadialChart
				rows={BROWSER_ROW}
				valueKey="visitors"
				series={[{ key: "visitors", label: "Visitors" }]}
				innerRadius={30}
				outerRadius={100}
				circleGrid={true}
				tooltip={{ hideLabel: true }}
			/>
		</ChartFrame>
	);
}

/** chart-radial-label：环起始处写浏览器名 */
export function RadialChartLabel() {
	return (
		<ChartFrame
			title="Radial Chart - Label"
			description={MONTH_SUB}
			align="center"
			footer={RADIAL_SUB_FOOTER}
		>
			<RadialChart
				rows={BROWSER_ROW}
				valueKey="visitors"
				series={[{ key: "visitors", label: "Visitors" }]}
				startAngle={-90}
				endAngle={380}
				innerRadius={30}
				outerRadius={110}
				background={true}
				insideLabels={true}
				tooltip={{ hideLabel: true }}
			/>
		</ChartFrame>
	);
}

/** chart-radial-shape：单条弧 + 双层细环网格 + 环心 1,260 */
export function RadialChartShape() {
	const visitors = Number(RADIAL_SHAPE_ROW[0].visitors);
	return (
		<ChartFrame
			title="Radial Chart - Shape"
			description={MONTH_SUB}
			align="center"
			footer={RADIAL_SUB_FOOTER}
		>
			<RadialChart
				rows={RADIAL_SHAPE_ROW}
				valueKey="visitors"
				series={[{ key: "visitors", label: "Visitors" }]}
				endAngle={100}
				innerRadius={80}
				outerRadius={140}
				background={true}
				circleGrid={true}
				centerText={{ value: visitors.toLocaleString("en-US"), label: "Visitors" }}
			/>
		</ChartFrame>
	);
}

/** chart-radial-stacked：桌面 + 移动同环分段 */
export function RadialChartStacked() {
	const row = RADIAL_STACK_ROW[0];
	const total = Number(row.desktop) + Number(row.mobile);
	return (
		<ChartFrame
			title="Radial Chart - Stacked"
			description={MONTH_SUB}
			align="center"
			footer={RADIAL_SUB_FOOTER}
		>
			<RadialChart
				rows={RADIAL_STACK_ROW}
				valueKey="desktop"
				series={[AREA_SERIES_DESKTOP, AREA_SERIES_MOBILE]}
				endAngle={180}
				innerRadius={80}
				outerRadius={130}
				cornerRadius={5}
				centerText={{ value: total.toLocaleString("en-US"), label: "Visitors" }}
				tooltip={{ hideLabel: true }}
			/>
		</ChartFrame>
	);
}

/** chart-radial-text：单条弧 + 环心 200 */
export function RadialChartText() {
	const visitors = Number(BROWSER_ROW[1].visitors);
	return (
		<ChartFrame
			title="Radial Chart - Text"
			description={MONTH_SUB}
			align="center"
			footer={RADIAL_SUB_FOOTER}
		>
			<RadialChart
				rows={[BROWSER_ROW[1]]}
				valueKey="visitors"
				series={[{ key: "visitors", label: "Visitors" }]}
				startAngle={0}
				endAngle={250}
				innerRadius={80}
				outerRadius={110}
				background={true}
				cornerRadius={10}
				circleGrid={true}
				centerText={{ value: visitors.toLocaleString("en-US"), label: "Visitors" }}
			/>
		</ChartFrame>
	);
}

// ---------------------------------------------------------------------------
// Tooltip（9 款）：同一张堆叠柱，只换提示浮层的形态
// ---------------------------------------------------------------------------

const TOOLTIP_SERIES: SeriesSpec[] = [
	{ key: "running", label: "Running", color: SHADCN_CHART_COLORS[0], radius: [0, 0, 4, 4] },
	{ key: "swimming", label: "Swimming", color: SHADCN_CHART_COLORS[1], radius: [4, 4, 0, 0] },
];

function ActivityBar(props: { tooltip: TooltipSpec; title: string; description: string }) {
	return (
		<ChartFrame title={props.title} description={props.description} footer={false}>
			<CartesianChart
				kind="bar"
				rows={ACTIVITY_ROW}
				xKey="date"
				series={TOOLTIP_SERIES}
				stack="normal"
				axis={{ xTick: weekday, y: false }}
				grid={false}
				tooltip={props.tooltip}
				height={250}
			/>
		</ChartFrame>
	);
}

/** chart-tooltip-default */
export function TooltipDefault() {
	return (
		<ActivityBar
			title="Tooltip - Default"
			description="Default tooltip with ChartTooltipContent."
			tooltip={{ defaultIndex: 1 }}
		/>
	);
}

/** chart-tooltip-advanced：自定义 formatter + 合计行 */
export function TooltipAdvanced() {
	return (
		<ActivityBar
			title="Tooltip - Advanced"
			description="Tooltip with custom formatter and total."
			tooltip={{
				hideLabel: true,
				valueSuffix: "kcal",
				width: 180,
				defaultIndex: 1,
				total: { label: "Total", suffix: "kcal", keys: ["running", "swimming"] },
			}}
		/>
	);
}

/** chart-tooltip-formatter：只留名字与数值 + 单位 */
export function TooltipFormatter() {
	return (
		<ActivityBar
			title="Tooltip - Formatter"
			description="Tooltip with custom formatter ."
			tooltip={{
				hideLabel: true,
				valueSuffix: "kcal",
				defaultIndex: 1,
			}}
		/>
	);
}

/** chart-tooltip-icons：图例位换成图标 */
export function TooltipIcons() {
	return (
		<ActivityBar
			title="Tooltip - Icons"
			description="Tooltip with icons."
			tooltip={{ hideLabel: true, defaultIndex: 1 }}
		/>
	);
}

/** chart-tooltip-indicator-line：竖线指示物 */
export function TooltipIndicatorLine() {
	return (
		<ActivityBar
			title="Tooltip - Line Indicator"
			description="Tooltip with line indicator."
			tooltip={{ indicator: "line", defaultIndex: 1 }}
		/>
	);
}

/** chart-tooltip-indicator-none：不画指示物 */
export function TooltipIndicatorNone() {
	return (
		<ActivityBar
			title="Tooltip - No Indicator"
			description="Tooltip with no indicator."
			tooltip={{ hideIndicator: true, defaultIndex: 1 }}
		/>
	);
}

/** chart-tooltip-label-custom：标签取配置里某一条 */
export function TooltipLabelCustom() {
	return (
		<ActivityBar
			title="Tooltip - Custom label"
			description="Tooltip with custom label from chartConfig."
			tooltip={{ fixedLabel: "Activities", indicator: "line", defaultIndex: 1 }}
		/>
	);
}

/** chart-tooltip-label-formatter：标签走日期格式化 */
export function TooltipLabelFormatter() {
	return (
		<ActivityBar
			title="Tooltip - Label Formatter"
			description="Tooltip with label formatter."
			tooltip={{ labelFormatter: longDate, defaultIndex: 1 }}
		/>
	);
}

/** chart-tooltip-label-none：标签与指示物都不画 */
export function TooltipLabelNone() {
	return (
		<ActivityBar
			title="Tooltip - No Label"
			description="Tooltip with no label."
			tooltip={{ hideLabel: true, hideIndicator: true, defaultIndex: 1 }}
		/>
	);
}

// ---------------------------------------------------------------------------
// 向下兼容的通用 `Chart` 原语（intelligent-ui 的 chart(...) 语句仍在用）
// ---------------------------------------------------------------------------

export type ChartType = "bar" | "line" | "area" | "pie" | "donut" | "scatter";
export type ChartRow = Record<string, unknown>;
export type FormatKind = "currency" | "percent" | "number";
export type FormatFn = (value: number, compact?: boolean) => string;

/** 兼容旧名：`CHART_COLORS` 就是 shadcn 五色。 */
export const CHART_COLORS = SHADCN_CHART_COLORS;

export function makeFormatter(kind?: FormatKind | FormatFn, currency = "USD"): FormatFn {
	if (typeof kind === "function") return kind;
	return (value: number, compact?: boolean) => {
		if (kind === "percent") {
			return `${Number(value.toFixed(compact ? 1 : 2))}%`;
		}
		const abs = Math.abs(value);
		if (compact && abs >= 1e6) {
			return kind === "currency"
				? `$${(value / 1e6).toFixed(1)}M`
				: `${(value / 1e6).toFixed(1)}M`;
		}
		if (compact && abs >= 1e3) {
			return kind === "currency"
				? `$${(value / 1e3).toFixed(1)}K`
				: `${(value / 1e3).toFixed(1)}K`;
		}
		if (kind === "currency") {
			return `$${value.toLocaleString("en-US", { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;
		}
		return value.toLocaleString("en-US", { minimumFractionDigits: 0, maximumFractionDigits: 2 });
	};
}

export interface ChartProps {
	type: ChartType;
	rows: ChartRow[];
	x: string;
	series: string[];
	stacked?: boolean;
	height?: number;
	width?: number | DimensionValue;
	format?: FormatKind | FormatFn;
	currency?: string;
	colors?: string[];
	title?: string;
	description?: string;
	showLegend?: boolean;
	showGrid?: boolean;
}

/** 通用图表原语：饼 / 环形走 shadcn 引擎，直角坐标（柱 / 线 / 面积 / 散点）走本文件的 CartesianChart。 */
export function Chart(props: ChartProps) {
	const format = makeFormatter(props.format, props.currency);
	const asDatum = (): ChartDatum[] =>
		props.rows.map((row) => {
			const out: ChartDatum = {};
			for (const [k, v] of Object.entries(row)) {
				if (typeof v === "string" || typeof v === "number") out[k] = v;
			}
			return out;
		});

	if (props.type === "pie" || props.type === "donut") {
		const slices = props.rows.map((row, i) => ({
			label: String(row[props.x] ?? `Item ${i + 1}`),
			value: Number(row[props.series[0]]) || 0,
			fill:
				typeof row.fill === "string" && row.fill.startsWith("#")
					? row.fill
					: seriesColor(i, props.colors),
		}));
		const total = slices.reduce((sum, s) => sum + s.value, 0);
		const donut = props.type === "donut";
		return (
			<ChartFrame
				title={props.title ?? (donut ? "Donut Chart" : "Pie Chart")}
				description={props.description ?? ""}
				align="center"
				footer={false}
				legend={
					props.showLegend === false
						? undefined
						: slices.map((s) => ({ key: s.label, label: s.label, color: s.fill }))
				}
			>
				<ShadcnPieChart
					data={slices}
					innerRadius={donut ? 60 : 0}
					outerRadius={donut ? 92 : 88}
					strokeWidth={2}
					height={props.height ?? 250}
					centerText={
						donut
							? { value: format(total, true), label: "Total" }
							: undefined
					}
				/>
			</ChartFrame>
		);
	}

	const kind: "bar" | "line" | "area" = props.type === "line" ? "line" : props.type === "area" ? "area" : "bar";
	return (
		<ChartFrame
			title={props.title ?? ""}
			description={props.description ?? ""}
			footer={false}
			legend={
				props.showLegend === false
					? undefined
					: props.series.map((key, i) => ({ key, label: key, color: seriesColor(i, props.colors) }))
			}
		>
			<CartesianChart
				kind={kind}
				rows={asDatum()}
				xKey={props.x}
				series={props.series.map((key, i) => ({
					key,
					label: key,
					color: seriesColor(i, props.colors),
					stack: props.stacked,
					radius: kind === "bar" ? 4 : undefined,
				}))}
				curve={kind === "bar" ? "linear" : "monotone"}
				stack={props.stacked ? "normal" : "none"}
				grid={props.showGrid === false ? false : undefined}
				axis={{ yTickCount: 4 }}
				height={props.height ?? 250}
			/>
		</ChartFrame>
	);
}

// ---------------------------------------------------------------------------
// 画廊页：68 款全量清单 + 系列切换
// ---------------------------------------------------------------------------

type ChartFamily = "area" | "bar" | "line" | "pie" | "radar" | "radial" | "tooltip";

interface ChartEntry {
	id: string;
	label: string;
	render: () => JSX.Element;
}

const CHART_FAMILIES: Array<{ id: ChartFamily; label: string; items: ChartEntry[] }> = [
	{
		id: "area",
		label: "Area",
		items: [
			{ id: "area-default", label: "Default", render: () => <AreaChartDefault /> },
			{ id: "area-axes", label: "Axes", render: () => <AreaChartAxes /> },
			{ id: "area-gradient", label: "Gradient", render: () => <AreaChartGradient /> },
			{ id: "area-icons", label: "Icons", render: () => <AreaChartIcons /> },
			{ id: "area-interactive", label: "Interactive", render: () => <AreaChartInteractive /> },
			{ id: "area-legend", label: "Legend", render: () => <AreaChartLegend /> },
			{ id: "area-linear", label: "Linear", render: () => <AreaChartLinear /> },
			{ id: "area-stacked", label: "Stacked", render: () => <AreaChartStacked /> },
			{
				id: "area-stacked-expand",
				label: "Stacked Expanded",
				render: () => <AreaChartStackedExpand />,
			},
			{ id: "area-step", label: "Step", render: () => <AreaChartStep /> },
		],
	},
	{
		id: "bar",
		label: "Bar",
		items: [
			{ id: "bar-default", label: "Default", render: () => <BarChartDefault /> },
			{ id: "bar-active", label: "Active", render: () => <BarChartActive /> },
			{ id: "bar-horizontal", label: "Horizontal", render: () => <BarChartHorizontal /> },
			{ id: "bar-interactive", label: "Interactive", render: () => <BarChartInteractive /> },
			{ id: "bar-label", label: "Label", render: () => <BarChartLabel /> },
			{ id: "bar-label-custom", label: "Label Custom", render: () => <BarChartLabelCustom /> },
			{ id: "bar-mixed", label: "Mixed", render: () => <BarChartMixed /> },
			{ id: "bar-multiple", label: "Multiple", render: () => <BarChartMultiple /> },
			{ id: "bar-negative", label: "Negative", render: () => <BarChartNegative /> },
			{ id: "bar-stacked", label: "Stacked", render: () => <BarChartStacked /> },
		],
	},
	{
		id: "line",
		label: "Line",
		items: [
			{ id: "line-default", label: "Default", render: () => <LineChartDefault /> },
			{ id: "line-dots", label: "Dots", render: () => <LineChartDots /> },
			{ id: "line-dots-colors", label: "Dots Colors", render: () => <LineChartDotsColors /> },
			{ id: "line-dots-custom", label: "Dots Custom", render: () => <LineChartDotsCustom /> },
			{ id: "line-interactive", label: "Interactive", render: () => <LineChartInteractive /> },
			{ id: "line-label", label: "Label", render: () => <LineChartLabel /> },
			{ id: "line-label-custom", label: "Label Custom", render: () => <LineChartLabelCustom /> },
			{ id: "line-linear", label: "Linear", render: () => <LineChartLinear /> },
			{ id: "line-multiple", label: "Multiple", render: () => <LineChartMultiple /> },
			{ id: "line-step", label: "Step", render: () => <LineChartStep /> },
		],
	},
	{
		id: "pie",
		label: "Pie",
		items: [
			{ id: "pie-simple", label: "Simple", render: () => <PieChartSimple /> },
			{ id: "pie-separator-none", label: "Separator None", render: () => <PieChartSeparatorNone /> },
			{ id: "pie-label", label: "Label", render: () => <PieChartLabel /> },
			{ id: "pie-label-custom", label: "Label Custom", render: () => <PieChartLabelCustom /> },
			{ id: "pie-label-list", label: "Label List", render: () => <PieChartLabelList /> },
			{ id: "pie-legend", label: "Legend", render: () => <PieChartLegend /> },
			{ id: "pie-donut", label: "Donut", render: () => <PieChartDonut /> },
			{ id: "pie-donut-active", label: "Donut Active", render: () => <PieChartDonutActive /> },
			{ id: "pie-donut-text", label: "Donut with Text", render: () => <PieChartDonutText /> },
			{ id: "pie-stacked", label: "Stacked", render: () => <PieChartStacked /> },
			{ id: "pie-interactive", label: "Interactive", render: () => <PieChartInteractive /> },
		],
	},
	{
		id: "radar",
		label: "Radar",
		items: [
			{ id: "radar-default", label: "Default", render: () => <RadarChartDefault /> },
			{ id: "radar-dots", label: "Dots", render: () => <RadarChartDots /> },
			{ id: "radar-grid-circle", label: "Grid Circle", render: () => <RadarChartGridCircle /> },
			{
				id: "radar-grid-circle-filled",
				label: "Grid Circle Filled",
				render: () => <RadarChartGridCircleFilled />,
			},
			{
				id: "radar-grid-circle-no-lines",
				label: "Grid Circle No Lines",
				render: () => <RadarChartGridCircleNoLines />,
			},
			{ id: "radar-grid-custom", label: "Grid Custom", render: () => <RadarChartGridCustom /> },
			{ id: "radar-grid-filled", label: "Grid Filled", render: () => <RadarChartGridFilled /> },
			{ id: "radar-grid-none", label: "Grid None", render: () => <RadarChartGridNone /> },
			{ id: "radar-label-custom", label: "Label Custom", render: () => <RadarChartLabelCustom /> },
			{ id: "radar-legend", label: "Legend", render: () => <RadarChartLegend /> },
			{ id: "radar-lines-only", label: "Lines Only", render: () => <RadarChartLinesOnly /> },
			{ id: "radar-multiple", label: "Multiple", render: () => <RadarChartMultiple /> },
		],
	},
	{
		id: "radial",
		label: "Radial",
		items: [
			{ id: "radial-simple", label: "Simple", render: () => <RadialChartSimple /> },
			{ id: "radial-grid", label: "Grid", render: () => <RadialChartGrid /> },
			{ id: "radial-label", label: "Label", render: () => <RadialChartLabel /> },
			{ id: "radial-shape", label: "Shape", render: () => <RadialChartShape /> },
			{ id: "radial-stacked", label: "Stacked", render: () => <RadialChartStacked /> },
			{ id: "radial-text", label: "Text", render: () => <RadialChartText /> },
		],
	},
	{
		id: "tooltip",
		label: "Tooltip",
		items: [
			{ id: "tooltip-default", label: "Default", render: () => <TooltipDefault /> },
			{ id: "tooltip-advanced", label: "Advanced", render: () => <TooltipAdvanced /> },
			{ id: "tooltip-formatter", label: "Formatter", render: () => <TooltipFormatter /> },
			{ id: "tooltip-icons", label: "Icons", render: () => <TooltipIcons /> },
			{ id: "tooltip-indicator-line", label: "Line Indicator", render: () => <TooltipIndicatorLine /> },
			{ id: "tooltip-indicator-none", label: "No Indicator", render: () => <TooltipIndicatorNone /> },
			{ id: "tooltip-label-custom", label: "Custom Label", render: () => <TooltipLabelCustom /> },
			{ id: "tooltip-label-formatter", label: "Label Formatter", render: () => <TooltipLabelFormatter /> },
			{ id: "tooltip-label-none", label: "No Label", render: () => <TooltipLabelNone /> },
		],
	},
];

const CHART_TOTAL = CHART_FAMILIES.reduce((sum, family) => sum + family.items.length, 0);

export function ChartDemo() {
	const family = signal<ChartFamily | "all">("all");

	const shown = () =>
		family() === "all"
			? CHART_FAMILIES.flatMap((f) => f.items.map((item) => ({ ...item, family: f.id })))
			: (CHART_FAMILIES.find((f) => f.id === family())?.items ?? []).map((item) => ({
					...item,
					family: family() as ChartFamily,
				}));

	return (
		<View style={{ gap: space.x6, width: "100%" }}>
			<DemoBlock title={`shadcn/ui Charts 全量复刻（${CHART_TOTAL} 款）`}>
				<View style={{ gap: space.x4, width: "100%" }}>
					<View style={{ flexDirection: "row", gap: space.x2, flexWrap: "wrap" }}>
						<StyledButton
							label={`全部 (${CHART_TOTAL})`}
							variant={family() === "all" ? 0 : 1}
							size="sm"
							onPress={() => family.set("all")}
						/>
						{CHART_FAMILIES.map((f) => (
							<StyledButton
								label={`${f.label} (${f.items.length})`}
								variant={family() === f.id ? 0 : 1}
								size="sm"
								onPress={() => family.set(f.id)}
							/>
						))}
					</View>

					<View
						style={{
							flexDirection: "row",
							flexWrap: "wrap",
							gap: space.x4,
							width: "100%",
						}}
					>
						{shown().map((item) => (
							<View
								style={{
									flexGrow: 1,
									flexBasis:
										item.family === "area" || item.family === "bar" || item.family === "line" || item.family === "tooltip"
											? 420
											: 300,
									minWidth:
										item.family === "area" || item.family === "bar" || item.family === "line" || item.family === "tooltip"
											? 380
											: 280,
									maxWidth:
										item.family === "area" || item.family === "bar" || item.family === "line" || item.family === "tooltip"
											? 620
											: 420,
								}}
							>
								{item.render()}
							</View>
						))}
					</View>
				</View>
			</DemoBlock>
		</View>
	);
}
