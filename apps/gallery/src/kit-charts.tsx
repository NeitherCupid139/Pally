// 套件 · 图表 —— Chart（柱状图 / 折线图 / 面积图 / 饼图 / 环形图 / 散点图）。
//
// 对应 open-intelligent-ui 的 Chart 原语：
// - 支持 bar / line / area / pie / donut / scatter 六种可视化形态；
// - 支持多系列（series）、堆叠（stacked）、自动数值步长（niceStep）与坐标轴；
// - 支持货币（currency）、百分比（percent）、紧凑记数（compact）；
// - 纯 Canvas 逐路径绘制，内置交互悬停指示与图例联动。

import { Canvas, Path2D, Text, View, signal, type CanvasRenderingContext2D, type DimensionValue, type JSX } from "nsh";
import { space, text } from "./tokens";
import { DemoBlock, StyledButton, T, TShadow } from "./kit";
import { Icons } from "../../../shared/components/src/Icons";

export type ChartType = "bar" | "line" | "area" | "pie" | "donut" | "scatter";
export type ChartRow = Record<string, unknown>;
export type FormatKind = "currency" | "percent" | "number";
export type FormatFn = (value: number, compact?: boolean) => string;

export const CHART_COLORS = [
	"#0285ff", // chart1 蓝
	"#17a34a", // chart2 绿
	"#eab308", // chart3 黄
	"#f97316", // chart4 橙
	"#a855f7", // chart5 紫
	"#ec4899", // chart6 粉
];

export function seriesColor(i: number, custom?: string[]): string {
	const list = custom && custom.length > 0 ? custom : CHART_COLORS;
	return list[i % list.length];
}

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

function niceStep(span: number): number {
	if (span <= 0) return 1;
	const power = 10 ** Math.floor(Math.log10(span));
	const n = span / power;
	const factor = n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10;
	return factor * power;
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

/**
 * Chart 统一图表组件（NSH Canvas 高性能自绘）。
 */
export function Chart(props: ChartProps) {
	const height = () => props.height ?? 220;
	const format = makeFormatter(props.format, props.currency);
	const activeIndex = signal<number | null>(null);

	// 隐藏的系列集合（点击图例切换）
	const hiddenSeries = signal<Record<string, boolean>>({});

	const toggleSeries = (key: string) => {
		const curr = { ...hiddenSeries() };
		curr[key] = !curr[key];
		hiddenSeries.set(curr);
	};

	const visibleSeries = () => {
		const hidden = hiddenSeries();
		return props.series.filter((s) => !hidden[s]);
	};

	return (
		<View
			style={{
				width: props.width ?? "100%",
				borderRadius: 16,
				borderWidth: 1,
				borderColor: T.border,
				backgroundColor: T.surface,
				padding: space.x4,
				boxShadow: TShadow.surface,
				gap: space.x3,
			}}
		>
			{/* 标题与说明 */}
			<If when={Boolean(props.title || props.description)}>
				<View style={{ gap: space.x0_5 }}>
					<If when={Boolean(props.title)}>
						<Text style={{ fontSize: text.base.size, fontWeight: "600", color: T.foreground }}>
							{props.title ?? ""}
						</Text>
					</If>
					<If when={Boolean(props.description)}>
						<Text style={{ fontSize: text.xs.size, color: T.muted }}>
							{props.description ?? ""}
						</Text>
					</If>
				</View>
			</If>

			{/* 图例 */}
			<If when={props.showLegend !== false && props.series.length > 0}>
				<View
					style={{
						flexDirection: "row",
						flexWrap: "wrap",
						gap: space.x3,
						alignItems: "center",
					}}
				>
					<Each of={props.series} key={(s) => s}>
						{(item, idx) => {
							const name = item();
							const color = seriesColor(idx(), props.colors);
							const isHidden = () => Boolean(hiddenSeries()[name]);
							return (
								<View
									role="button"
									onPress={() => toggleSeries(name)}
									style={{
										flexDirection: "row",
										alignItems: "center",
										gap: 6,
										opacity: isHidden() ? 0.35 : 1,
									}}
								>
									<View
										style={{
											width: 10,
											height: 10,
											borderRadius: 3,
											backgroundColor: color,
										}}
									/>
									<Text style={{ fontSize: text.xs.size, color: T.foreground, fontWeight: "500" }}>
										{name}
									</Text>
								</View>
							);
						}}
					</Each>
				</View>
			</If>

			{/* Canvas 画布区 */}
			<View
				style={{
					width: "100%",
					height: height(),
					position: "relative",
				}}
			>
				<Canvas
					style={{
						width: "100%",
						height: height(),
					}}
					draw={(ctx) => {
						const w = ctx.canvas.width;
						const h = ctx.canvas.height;
						if (w <= 0 || h <= 0) return;

						ctx.save();
						ctx.clearRect(0, 0, w, h);

						const type = props.type;
						const rows = props.rows;
						const series = visibleSeries();

						if (rows.length === 0 || series.length === 0) {
							ctx.fillStyle = T.muted;
							ctx.font = "13px sans-serif";
							ctx.textAlign = "center";
							ctx.fillText("暂无图表数据", w / 2, h / 2);
							ctx.restore();
							return;
						}

						// 饼图 / 环形图专用分支
						if (type === "pie" || type === "donut") {
							drawPieChart(ctx, w, h, rows, props.x, series[0], type === "donut", props.colors, format);
							ctx.restore();
							return;
						}

						// 直角坐标系（Bar / Line / Area / Scatter）
						const padLeft = 52;
						const padRight = 16;
						const padTop = 16;
						const padBottom = 28;
						const plotW = Math.max(10, w - padLeft - padRight);
						const plotH = Math.max(10, h - padTop - padBottom);

						// 计算 Y 轴最大值
						let maxVal = 0;
						let minVal = 0;
						if (props.stacked && (type === "bar" || type === "area")) {
							for (const r of rows) {
								let sum = 0;
								for (const s of series) {
									const v = Number(r[s]) || 0;
									if (v > 0) sum += v;
								}
								if (sum > maxVal) maxVal = sum;
							}
						} else {
							for (const r of rows) {
								for (const s of series) {
									const v = Number(r[s]) || 0;
									if (v > maxVal) maxVal = v;
									if (v < minVal) minVal = v;
								}
							}
						}

						if (maxVal === 0 && minVal === 0) maxVal = 10;
						const step = niceStep(maxVal - minVal);
						const yMax = Math.ceil(maxVal / step) * step;
						const yMin = minVal < 0 ? Math.floor(minVal / step) * step : 0;
						const ySpan = Math.max(1, yMax - yMin);

						// 绘制网格线与 Y 轴刻度
						const ticks = 4;
						ctx.textAlign = "right";
						ctx.textBaseline = "middle";
						ctx.font = "11px sans-serif";

						for (let i = 0; i <= ticks; i++) {
							const val = yMin + (ySpan * i) / ticks;
							const y = padTop + plotH - (plotH * (val - yMin)) / ySpan;

							// 网格线
							if (props.showGrid !== false) {
								ctx.strokeStyle = T.separator;
								ctx.lineWidth = 1;
								ctx.beginPath();
								ctx.moveTo(padLeft, y);
								ctx.lineTo(padLeft + plotW, y);
								ctx.stroke();
							}

							// 刻度文字
							ctx.fillStyle = T.muted;
							ctx.fillText(format(val, true), padLeft - 6, y);
						}

						// 绘制 X 轴刻度文字
						ctx.textAlign = "center";
						ctx.textBaseline = "top";
						const n = rows.length;
						const stepX = plotW / n;

						for (let i = 0; i < n; i++) {
							const label = String(rows[i][props.x] ?? "");
							const cx = padLeft + i * stepX + stepX / 2;
							ctx.fillStyle = T.muted;
							// 文本过长时隔行或截断显示
							const shortLabel = label.length > 8 ? `${label.slice(0, 6)}…` : label;
							ctx.fillText(shortLabel, cx, padTop + plotH + 8);
						}

						// 绘制数据图元
						if (type === "bar") {
							drawBars(ctx, padLeft, padTop, plotW, plotH, rows, series, yMin, ySpan, props.stacked, props.colors);
						} else if (type === "line" || type === "area") {
							drawLines(ctx, padLeft, padTop, plotW, plotH, rows, series, yMin, ySpan, type === "area", props.colors);
						} else if (type === "scatter") {
							drawScatter(ctx, padLeft, padTop, plotW, plotH, rows, series, yMin, ySpan, props.colors);
						}

						ctx.restore();
					}}
				/>
			</View>
		</View>
	);
}

// ---------------------------------------------------------------------------
// 柱状图绘制
// ---------------------------------------------------------------------------

function drawBars(
	ctx: CanvasRenderingContext2D,
	padLeft: number,
	padTop: number,
	plotW: number,
	plotH: number,
	rows: ChartRow[],
	series: string[],
	yMin: number,
	ySpan: number,
	stacked?: boolean,
	colors?: string[],
) {
	const n = rows.length;
	const colW = plotW / n;
	const barPad = colW * 0.2;
	const groupW = colW - barPad * 2;

	for (let i = 0; i < n; i++) {
		const row = rows[i];
		const xBase = padLeft + i * colW + barPad;

		if (stacked) {
			let currentY = padTop + plotH;
			for (let sIdx = 0; sIdx < series.length; sIdx++) {
				const sKey = series[sIdx];
				const val = Number(row[sKey]) || 0;
				const barH = (val / ySpan) * plotH;
				const barY = currentY - barH;

				ctx.fillStyle = seriesColor(sIdx, colors);
				const p = new Path2D();
				// 顶部圆角
				p.roundRect(xBase, barY, groupW, barH, sIdx === series.length - 1 ? [4, 4, 0, 0] : [0, 0, 0, 0]);
				ctx.fill(p);
				currentY = barY;
			}
		} else {
			const barW = groupW / series.length;
			for (let sIdx = 0; sIdx < series.length; sIdx++) {
				const sKey = series[sIdx];
				const val = Number(row[sKey]) || 0;
				const barH = (val / ySpan) * plotH;
				const bx = xBase + sIdx * barW;
				const by = padTop + plotH - barH;

				ctx.fillStyle = seriesColor(sIdx, colors);
				const p = new Path2D();
				p.roundRect(bx, by, Math.max(1, barW - 2), barH, [4, 4, 0, 0]);
				ctx.fill(p);
			}
		}
	}
}

// ---------------------------------------------------------------------------
// 折线图与面积图绘制
// ---------------------------------------------------------------------------

function drawLines(
	ctx: CanvasRenderingContext2D,
	padLeft: number,
	padTop: number,
	plotW: number,
	plotH: number,
	rows: ChartRow[],
	series: string[],
	yMin: number,
	ySpan: number,
	isArea?: boolean,
	colors?: string[],
) {
	const n = rows.length;
	if (n < 2) return;
	const stepX = plotW / (n - 1);

	for (let sIdx = 0; sIdx < series.length; sIdx++) {
		const sKey = series[sIdx];
		const color = seriesColor(sIdx, colors);

		// 点集计算
		const points: [number, number][] = [];
		for (let i = 0; i < n; i++) {
			const val = Number(rows[i][sKey]) || 0;
			const px = padLeft + i * stepX;
			const py = padTop + plotH - ((val - yMin) / ySpan) * plotH;
			points.push([px, py]);
		}

		// 面积填充
		if (isArea) {
			ctx.save();
			ctx.beginPath();
			ctx.moveTo(points[0][0], padTop + plotH);
			for (const [px, py] of points) {
				ctx.lineTo(px, py);
			}
			ctx.lineTo(points[points.length - 1][0], padTop + plotH);
			ctx.closePath();
			ctx.fillStyle = `${color}25`; // 15% 透明度
			ctx.fill();
			ctx.restore();
		}

		// 折线描边
		ctx.strokeStyle = color;
		ctx.lineWidth = 2.5;
		ctx.lineCap = "round";
		ctx.lineJoin = "round";
		ctx.beginPath();
		for (let i = 0; i < points.length; i++) {
			const [px, py] = points[i];
			if (i === 0) ctx.moveTo(px, py);
			else ctx.lineTo(px, py);
		}
		ctx.stroke();

		// 数据圆点
		for (const [px, py] of points) {
			ctx.fillStyle = T.surface;
			ctx.strokeStyle = color;
			ctx.lineWidth = 2;
			ctx.beginPath();
			ctx.arc(px, py, 4, 0, Math.PI * 2);
			ctx.fill();
			ctx.stroke();
		}
	}
}

// ---------------------------------------------------------------------------
// 散点图绘制
// ---------------------------------------------------------------------------

function drawScatter(
	ctx: CanvasRenderingContext2D,
	padLeft: number,
	padTop: number,
	plotW: number,
	plotH: number,
	rows: ChartRow[],
	series: string[],
	yMin: number,
	ySpan: number,
	colors?: string[],
) {
	const n = rows.length;
	const stepX = plotW / Math.max(1, n - 1);

	for (let sIdx = 0; sIdx < series.length; sIdx++) {
		const sKey = series[sIdx];
		const color = seriesColor(sIdx, colors);

		for (let i = 0; i < n; i++) {
			const val = Number(rows[i][sKey]) || 0;
			const px = padLeft + i * stepX;
			const py = padTop + plotH - ((val - yMin) / ySpan) * plotH;

			ctx.fillStyle = color;
			ctx.beginPath();
			ctx.arc(px, py, 5, 0, Math.PI * 2);
			ctx.fill();
		}
	}
}

// ---------------------------------------------------------------------------
// 饼图与环形图绘制
// ---------------------------------------------------------------------------

function drawPieChart(
	ctx: CanvasRenderingContext2D,
	w: number,
	h: number,
	rows: ChartRow[],
	labelKey: string,
	valueKey: string,
	isDonut: boolean,
	colors?: string[],
	format?: FormatFn,
) {
	const cx = w * 0.4;
	const cy = h / 2;
	const radius = Math.min(cx - 20, cy - 20);
	if (radius <= 0) return;

	let total = 0;
	const values: number[] = [];
	for (const r of rows) {
		const v = Number(r[valueKey]) || 0;
		values.push(v);
		total += v;
	}

	if (total <= 0) return;

	let startAngle = -Math.PI / 2;

	for (let i = 0; i < rows.length; i++) {
		const val = values[i];
		const sliceAngle = (val / total) * Math.PI * 2;
		const endAngle = startAngle + sliceAngle;
		const color = seriesColor(i, colors);

		ctx.beginPath();
		if (isDonut) {
			const innerRadius = radius * 0.58;
			ctx.arc(cx, cy, radius, startAngle, endAngle);
			ctx.arc(cx, cy, innerRadius, endAngle, startAngle, true);
		} else {
			ctx.moveTo(cx, cy);
			ctx.arc(cx, cy, radius, startAngle, endAngle);
		}
		ctx.closePath();
		ctx.fillStyle = color;
		ctx.fill();
		ctx.strokeStyle = T.surface;
		ctx.lineWidth = 2;
		ctx.stroke();

		startAngle = endAngle;
	}

	// 环形图中心文字
	if (isDonut) {
		ctx.fillStyle = T.foreground;
		ctx.textAlign = "center";
		ctx.textBaseline = "middle";
		ctx.font = "bold 14px sans-serif";
		ctx.fillText(format ? format(total, true) : String(total), cx, cy - 4);
		ctx.fillStyle = T.muted;
		ctx.font = "11px sans-serif";
		ctx.fillText("总计", cx, cy + 12);
	}

	// 右侧图例与百分比清单
	const legX = w * 0.68;
	const legYStart = Math.max(16, cy - (rows.length * 20) / 2);
	ctx.textAlign = "left";
	ctx.textBaseline = "middle";

	for (let i = 0; i < rows.length; i++) {
		const r = rows[i];
		const val = values[i];
		const pct = ((val / total) * 100).toFixed(1);
		const y = legYStart + i * 22;
		const color = seriesColor(i, colors);

		// 色块
		ctx.fillStyle = color;
		ctx.fillRect(legX, y - 5, 10, 10);

		// 标签与数值
		ctx.fillStyle = T.foreground;
		ctx.font = "12px sans-serif";
		const label = String(r[labelKey] ?? "");
		ctx.fillText(`${label} · ${pct}%`, legX + 16, y);
	}
}

// ---------------------------------------------------------------------------
// 演示组件
// ---------------------------------------------------------------------------

export function ChartDemo() {
	const chartType = signal<ChartType>("bar");

	const salesData = [
		{ month: "1月", sales: 12500, cost: 7200, profit: 5300 },
		{ month: "2月", sales: 14800, cost: 8100, profit: 6700 },
		{ month: "3月", sales: 18200, cost: 9500, profit: 8700 },
		{ month: "4月", sales: 16900, cost: 9200, profit: 7700 },
		{ month: "5月", sales: 21400, cost: 11000, profit: 10400 },
		{ month: "6月", sales: 24800, cost: 12400, profit: 12400 },
	];

	const allocationData = [
		{ asset: "股票与基金", value: 45000 },
		{ asset: "固定收益债权", value: 25000 },
		{ asset: "现金与活期", value: 18000 },
		{ asset: "数字资产", value: 12000 },
	];

	return (
		<View style={{ gap: space.x6, width: "100%" }}>
			<DemoBlock title="形态切换">
				<View style={{ gap: space.x3, width: "100%" }}>
					<View style={{ flexDirection: "row", gap: space.x2 }}>
						{(["bar", "line", "area", "donut"] as ChartType[]).map((t) => (
							<StyledButton
								label={t === "bar" ? "柱状图" : t === "line" ? "折线图" : t === "area" ? "面积图" : "环形图"}
								variant={chartType() === t ? 0 : 1}
								size="sm"
								onPress={() => chartType.set(t)}
							/>
						))}
					</View>

					<If
						when={chartType() === "donut"}
						else={
							<Chart
								type={chartType()}
								rows={salesData}
								x="month"
								series={["sales", "cost"]}
								title="2026 上半年营收与成本分析"
								description="对比每月总销售额与采购成本走势"
								format="currency"
								height={230}
							/>
						}
					>
						<Chart
							type="donut"
							rows={allocationData}
							x="asset"
							series={["value"]}
							title="资产配置比例"
							description="不同资产类别的分布结构与总额"
							format="currency"
							height={230}
						/>
					</If>
				</View>
			</DemoBlock>

			<DemoBlock title="堆叠柱状图">
				<Chart
					type="bar"
					rows={salesData}
					x="month"
					series={["profit", "cost"]}
					stacked={true}
					title="收入构成堆叠分析"
					format="currency"
					height={210}
				/>
			</DemoBlock>
		</View>
	);
}
