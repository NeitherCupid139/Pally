// TileCard —— 瓷砖 / 地板用量卡：一个面积要买多少片、多少箱。
//
// 数据由调用方给（任务结果里的 ```tile 围栏，见 `shared/ui/src/card-directive.ts`）：
// 铺贴面积 / 砖规格 / 损耗率 / 每箱片数都来自用户原话或商品页；
// **片数与箱数不进围栏**——本组件在渲染时算，模型不写「要 90 片」。
//
// 口径：单片面积 = 长 × 宽（厘米换米）；片数 = 面积 × (1 + 损耗) ÷ 单片面积，
// 向上取整；箱数 = 片数 ÷ 每箱片数，向上取整。规格缺省 60×60 cm，
// 损耗缺省 8%（切砖 / 边角 / 备用的通行值，异形铺法建议 10–15%）。

import { Text, View, type TextStyle, type ViewStyle } from "nsh";
import { Icons } from "../Icons";
import { T } from "./kit";
import { isMediumWidget, widgetFrameStyle, type WidgetSizeInput } from "./kit-widget";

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

const CARD: ViewStyle = {
	width: 336,
	maxWidth: "100%",
	borderRadius: 24,
	overflow: "hidden",
};

const NUM: TextStyle = {
	fontVariant: ["tabular-nums"],
};

export function TileCard(props: TileCardProps) {
	const r = tileReport(props.areaM2, props.tileLengthCm, props.tileWidthCm, props.wastePct, props.perBox);
	const l = props.tileLengthCm ?? 60;
	const w = props.tileWidthCm ?? 60;
	const waste = props.wastePct ?? 8;
	return (
		<View
			testID={props.testID ?? "tile-card"}
			role="group"
			accessibilityLabel={`${props.areaM2} 平方米铺 ${l} × ${w} 厘米的砖，损耗 ${waste}%，约需 ${r ? r.pieces : "—"} 片${r?.boxes ? `、${r.boxes} 箱` : ""}`}
			style={{
				...CARD,
				...widgetFrameStyle(props.size, props.width),
				backgroundColor: T.surface,
				boxShadow:
					"0 0 0 1px rgba(0,0,0,0.04), 0 8px 32px -4px rgba(0,0,0,0.06), 0 1px 3px 0 rgba(0,0,0,0.04)",
			}}
		>
			{/* 头：标题 + 规格 */}
			<View style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 16, paddingTop: 16, paddingBottom: 4 }}>
				<View style={{ width: 34, height: 34, borderRadius: 11, alignItems: "center", justifyContent: "center", backgroundColor: T.accentSoft }}>
					<Icons name="grid-2x2" size={18} color={T.accentSoftFg} />
				</View>
				<View style={{ flex: 1, minWidth: 0 }}>
					<Text style={{ fontSize: 15, lineHeight: 20, fontWeight: "600", numberOfLines: 1, color: T.foreground }}>
						{props.title ?? "瓷砖用量"}
					</Text>
					<Text style={{ ...NUM, fontSize: 11, lineHeight: 15, color: T.muted, numberOfLines: 1 }}>
						{`${props.areaM2} m² · ${l} × ${w} 厘米 · 损耗 ${waste}%`}
					</Text>
				</View>
			</View>

			{/* 主行：片数 */}
			<View style={{ paddingHorizontal: 16, paddingTop: 12 }}>
				<View
					style={{
						borderRadius: 14,
						paddingHorizontal: 14,
						paddingVertical: 12,
						backgroundColor: T.accentSoft,
					}}
				>
					<Text style={{ fontSize: 11, lineHeight: 15, color: T.accentSoftFg }}>大约需要</Text>
					<View style={{ flexDirection: "row", alignItems: "baseline", gap: 4 }}>
						<Text style={{ ...NUM, fontSize: 34, lineHeight: 40, fontWeight: "700", color: T.accentSoftFg }}>
							{r ? r.pieces : "—"}
						</Text>
						<Text style={{ fontSize: 15, lineHeight: 20, color: T.accentSoftFg }}>片</Text>
					</View>
					<Text style={{ ...NUM, fontSize: 11, lineHeight: 15, color: T.accentSoftFg }}>
						{r ? `折合 ${areaText(r.coverageM2)} m² · 含损耗与凑整 ${areaText(r.wasteM2)} m²` : "面积或规格超出范围"}
					</Text>
				</View>
			</View>

			{/* 明细：箱数 / 单片面积 */}
			<View style={{ paddingHorizontal: 16, paddingTop: 12, gap: 6 }}>
				<View style={{ flexDirection: "row", gap: 8 }}>
					<View style={{ flex: 1, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 9, backgroundColor: T.surfaceSecondary }}>
						<Text style={{ fontSize: 11, lineHeight: 15, color: T.muted }}>每箱片数</Text>
						<Text style={{ ...NUM, fontSize: 17, lineHeight: 22, fontWeight: "700", color: T.foreground }}>
							{props.perBox !== undefined ? `${props.perBox} 片` : "未给"}
						</Text>
					</View>
					<View style={{ flex: 1, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 9, backgroundColor: T.surfaceSecondary }}>
						<Text style={{ fontSize: 11, lineHeight: 15, color: T.muted }}>需要箱数</Text>
						<Text style={{ ...NUM, fontSize: 17, lineHeight: 22, fontWeight: "700", color: T.foreground }}>
							{r?.boxes !== null && r?.boxes !== undefined ? `${r.boxes} 箱` : `单片 ${r ? areaText(r.tileAreaM2) : "—"} m²`}
						</Text>
					</View>
				</View>
			</View>

			{/* 脚：口径说明 */}
			<If when={!!props.note} else={<View style={{ height: 16 }} />}>
				<View style={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: 16 }}>
					<View style={{ height: 1, marginBottom: 10, backgroundColor: T.surfaceSeparator }} />
					<View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
						<Icons name="grid-2x2" size={11} color={T.muted} />
						<Text style={{ fontSize: 11, lineHeight: 15, color: T.muted, flex: 1, minWidth: 0, numberOfLines: 2 }}>
							{props.note}
						</Text>
					</View>
				</View>
			</If>
		</View>
	);
}