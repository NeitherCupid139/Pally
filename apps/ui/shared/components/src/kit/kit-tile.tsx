// TileCard —— 瓷砖 / 地板用量卡：一个面积要买多少片、多少箱。
//
// 数据由调用方给（任务结果里的 ```tile 围栏，见 `shared/ui/src/card-directive.ts`）：
// 铺贴面积 / 砖规格 / 损耗率 / 每箱片数都来自用户原话或商品页；
// **片数与箱数不进围栏**——本组件在渲染时算，模型不写「要 90 片」。
//
// 口径：单片面积 = 长 × 宽（厘米换米）；片数 = 面积 × (1 + 损耗) ÷ 单片面积，
// 向上取整；箱数 = 片数 ÷ 每箱片数，向上取整。规格缺省 60×60 cm，
// 损耗缺省 8%（切砖 / 边角 / 备用的通行值，异形铺法建议 10–15%）。

import { Text, View, colorScheme } from "nsgo";
import { T } from "./kit";
import {
	WIDGET_NUM,
	isMediumWidget,
	widgetAlpha,
	widgetSurfaceStyle,
	type WidgetSizeInput,
} from "./kit-widget";

export interface TileCardProps {
	/** 标题（「客厅铺砖」）。 */
	title?: string;
	/** 铺贴面积（m²，0.5–1000）。 */
	areaM2: number;
	/** 砖长（厘米，5–200，缺省 60）。 */
	tileLengthCm?: number;
	/** 砖宽（厘米，5–200，缺省 60）。 */
	tileWidthCm?: number;
	/** 损耗率（%，0–30 整数，缺省 8）。 */
	wastePct?: number;
	/** 每箱片数（1–50 整数，可省）。 */
	perBox?: number;
	/** 脚注备注。 */
	note?: string;
	/** 卡片尺寸：small（300×300）/ medium（600×300）。 */
	size?: WidgetSizeInput;
	width?: number;
	testID?: string;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/** 面积展示：最多两位小数、去尾零。 */
function areaText(n: number): string {
	const r = round2(n);
	return Number.isInteger(r) ? String(r) : r.toFixed(2).replace(/0+$/, "").replace(/\.$/, "");
}

export interface TileReport {
	/** 实际采购片数（向上取整）。 */
	pieces: number;
	/** 采购片数折合面积（m²，含损耗与凑整）。 */
	coverageM2: number;
	/** 损耗面积（m²，含凑整）。 */
	wasteM2: number;
	/** 需要的箱数（每箱片数缺省时 null）。 */
	boxes: number | null;
	/** 单片面积（m²）。 */
	tileAreaM2: number;
	/** 是否用了缺省规格 / 损耗。 */
	estimated: boolean;
}

/** 瓷砖用量推算（纯函数，复制文本与测试共用）。 */
export function tileReport(
	areaM2: number,
	tileLengthCm?: number,
	tileWidthCm?: number,
	wastePct?: number,
	perBox?: number,
): TileReport | null {
	if (typeof areaM2 !== "number" || !(areaM2 >= 0.5) || areaM2 > 1000) return null;
	if (tileLengthCm !== undefined && (typeof tileLengthCm !== "number" || !(tileLengthCm >= 5) || tileLengthCm > 200)) return null;
	if (tileWidthCm !== undefined && (typeof tileWidthCm !== "number" || !(tileWidthCm >= 5) || tileWidthCm > 200)) return null;
	if (wastePct !== undefined && (typeof wastePct !== "number" || !Number.isInteger(wastePct) || wastePct < 0 || wastePct > 30)) return null;
	if (perBox !== undefined && (typeof perBox !== "number" || !Number.isInteger(perBox) || perBox < 1 || perBox > 50)) return null;
	const l = tileLengthCm ?? 60;
	const w = tileWidthCm ?? 60;
	const waste = wastePct ?? 8;
	const tileArea = (l * w) / 10000;
	if (!(tileArea > 0)) return null;
	const pieces = Math.ceil((areaM2 * (1 + waste / 100)) / tileArea);
	const coverage = pieces * tileArea;
	return {
		pieces,
		coverageM2: round2(coverage),
		wasteM2: round2(coverage - areaM2),
		boxes: perBox !== undefined ? Math.ceil(pieces / perBox) : null,
		tileAreaM2: round2(tileArea),
		estimated: tileLengthCm === undefined || tileWidthCm === undefined || wastePct === undefined,
	};
}

const CLAY = "#D97706";

export function TileCard(props: TileCardProps) {
	const medium = isMediumWidget(props.size);
	const r = tileReport(props.areaM2, props.tileLengthCm, props.tileWidthCm, props.wastePct, props.perBox);
	const l = props.tileLengthCm ?? 60;
	const w = props.tileWidthCm ?? 60;
	const waste = props.wastePct ?? 8;
	const tintAlpha = () => (colorScheme() === "dark" ? 0.16 : 0.09);
	const clayFg = () => (colorScheme() === "dark" ? "#FBBF24" : "#B45309");
	const hasBoxes = r?.boxes !== null && r?.boxes !== undefined;

	const topBar = (
		<View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
			<Text style={{ fontSize: 14, lineHeight: 20, fontWeight: "600", color: T.foreground, flex: 1, minWidth: 0, numberOfLines: 1 }}>
				{props.title ?? "瓷砖用量"}
			</Text>
			<View
				style={{
					paddingHorizontal: 8,
					paddingVertical: 3,
					borderRadius: 999,
					backgroundColor: widgetAlpha(CLAY, tintAlpha()),
					flexShrink: 0,
				}}
			>
				<Text style={{ ...WIDGET_NUM, fontSize: 11, lineHeight: 14, fontWeight: "600", color: clayFg() }}>
					{`${l}×${w} cm`}
				</Text>
			</View>
		</View>
	);

	const heroBlock = (
		<View style={{ gap: 2 }}>
			<Text style={{ fontSize: 11.5, lineHeight: 15, color: T.muted }}>建议采购（含损耗）</Text>
			<View style={{ flexDirection: "row", alignItems: "baseline", gap: 5 }}>
				<Text
					style={{
						...WIDGET_NUM,
						fontSize: medium ? 48 : 44,
						lineHeight: medium ? 54 : 50,
						fontWeight: "600",
						letterSpacing: -1.8,
						color: T.foreground,
					}}
				>
					{r ? r.pieces : "—"}
				</Text>
				<Text style={{ fontSize: 15, lineHeight: 20, color: T.muted }}>片</Text>
			</View>
			<Text style={{ ...WIDGET_NUM, fontSize: 11.5, lineHeight: 16, color: T.muted, numberOfLines: 1 }}>
				{r ? `折合 ${areaText(r.coverageM2)} m² · 损耗 ${waste}%` : "面积或规格超出范围"}
			</Text>
		</View>
	);

	return (
		<View
			testID={props.testID ?? "tile-card"}
			role="group"
			accessibilityLabel={`${props.areaM2} 平方米铺 ${l} × ${w} 厘米的砖，损耗 ${waste}%，约需 ${r ? r.pieces : "—"} 片${r?.boxes ? `、${r.boxes} 箱` : ""}`}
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
						{heroBlock}

						{/* 面积 / 箱数双列浅灰槽 */}
						<View style={{ flexDirection: "row", gap: 8 }}>
							<View style={{ flex: 1, minWidth: 0, borderRadius: 12, paddingHorizontal: 10, paddingVertical: 8, backgroundColor: T.hoverTint, gap: 2 }}>
								<Text style={{ fontSize: 11, lineHeight: 14, color: T.muted }}>铺贴面积</Text>
								<Text style={{ ...WIDGET_NUM, fontSize: 15, lineHeight: 20, fontWeight: "600", color: T.foreground }}>
									{`${areaText(props.areaM2)} m²`}
								</Text>
								<Text style={{ ...WIDGET_NUM, fontSize: 10.5, lineHeight: 14, color: T.muted }}>
									{r ? `+${areaText(r.wasteM2)} m² 损耗` : "—"}
								</Text>
							</View>
							<View style={{ flex: 1, minWidth: 0, borderRadius: 12, paddingHorizontal: 10, paddingVertical: 8, backgroundColor: T.hoverTint, gap: 2 }}>
								<Text style={{ fontSize: 11, lineHeight: 14, color: T.muted }}>
									{hasBoxes ? "需要箱数" : "单片面积"}
								</Text>
								<Text style={{ ...WIDGET_NUM, fontSize: 15, lineHeight: 20, fontWeight: "600", color: T.foreground }}>
									{hasBoxes ? `${r!.boxes} 箱` : `${r ? areaText(r.tileAreaM2) : "—"} m²`}
								</Text>
								<Text style={{ ...WIDGET_NUM, fontSize: 10.5, lineHeight: 14, color: T.muted }}>
									{props.perBox !== undefined ? `每箱 ${props.perBox} 片` : `${l} × ${w} cm`}
								</Text>
							</View>
						</View>

						<Text style={{ fontSize: 11, lineHeight: 14, color: T.muted, numberOfLines: 1 }}>
							{props.note ?? `含 ${waste}% 切砖与边角损耗，片数向上取整`}
						</Text>
					</View>
				}
			>
				{/* Medium 左栏：标题 + 片数大数字 + 口径 */}
				<View style={{ width: 232, flexShrink: 0, justifyContent: "space-between" }}>
					{topBar}
					{heroBlock}
					<Text style={{ fontSize: 11.5, lineHeight: 16, color: T.muted, numberOfLines: 2 }}>
						{props.note ?? "常规直铺建议 8% 损耗，异形/斜铺建议 10–15%"}
					</Text>
				</View>

				<View style={{ width: 1, backgroundColor: T.surfaceSeparator }} />

				{/* Medium 右栏：包装/面积摘要 + 三列规格 */}
				<View style={{ flex: 1, minWidth: 0, justifyContent: "space-between" }}>
					<View style={{ gap: 8 }}>
						<View
							style={{
								flexDirection: "row",
								alignItems: "center",
								gap: 12,
								paddingVertical: 12,
								paddingLeft: 10,
								paddingRight: 14,
								borderRadius: 12,
								backgroundColor: widgetAlpha(CLAY, tintAlpha()),
							}}
						>
							<View style={{ width: 3, alignSelf: "stretch", borderRadius: 2, backgroundColor: CLAY }} />
							<View style={{ flex: 1, minWidth: 0 }}>
								<Text style={{ fontSize: 13.5, lineHeight: 18, fontWeight: "600", color: T.foreground }}>
									{hasBoxes ? "整箱采购" : "折合总面积"}
								</Text>
								<Text style={{ ...WIDGET_NUM, fontSize: 11.5, lineHeight: 15, color: T.muted }}>
									{hasBoxes
										? `每箱 ${props.perBox} 片 · 向上取整`
										: `净面积 ${areaText(props.areaM2)} m² + 损耗凑整 ${r ? areaText(r.wasteM2) : "—"} m²`}
								</Text>
							</View>
							<Text style={{ ...WIDGET_NUM, fontSize: 18, lineHeight: 22, fontWeight: "600", color: clayFg() }}>
								{hasBoxes ? `${r!.boxes} 箱` : `${r ? areaText(r.coverageM2) : "—"} m²`}
							</Text>
						</View>

						<View style={{ flexDirection: "row", gap: 8 }}>
							<View style={{ flex: 1, minWidth: 0, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, backgroundColor: T.hoverTint }}>
								<Text style={{ fontSize: 11, lineHeight: 14, color: T.muted }}>单片面积</Text>
								<Text style={{ ...WIDGET_NUM, fontSize: 15, lineHeight: 20, fontWeight: "600", color: T.foreground, marginTop: 2 }}>
									{`${r ? areaText(r.tileAreaM2) : "—"} m²`}
								</Text>
							</View>
							<View style={{ flex: 1, minWidth: 0, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, backgroundColor: T.hoverTint }}>
								<Text style={{ fontSize: 11, lineHeight: 14, color: T.muted }}>损耗与凑整</Text>
								<Text style={{ ...WIDGET_NUM, fontSize: 15, lineHeight: 20, fontWeight: "600", color: T.foreground, marginTop: 2 }}>
									{r ? `+${areaText(r.wasteM2)} m²` : "—"}
								</Text>
							</View>
						</View>
					</View>

					<View style={{ flexDirection: "row", gap: 12 }}>
						{[
							["铺贴面积", `${areaText(props.areaM2)} m²`],
							["单砖规格", `${l}×${w} cm`],
							["损耗率", `${waste}%`],
						].map(([cap, val]) => (
							<View style={{ flex: 1, minWidth: 0 }}>
								<Text style={{ fontSize: 11, lineHeight: 14, color: T.muted }}>{cap}</Text>
								<Text style={{ ...WIDGET_NUM, fontSize: 14, lineHeight: 19, fontWeight: "600", color: T.foreground, numberOfLines: 1 }}>
									{val}
								</Text>
							</View>
						))}
					</View>
				</View>
			</If>
		</View>
	);
}
