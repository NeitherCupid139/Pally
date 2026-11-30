// PaintCard —— 涂料用量卡：刷墙要买多少漆。
//
// 数据由调用方给（任务结果里的 ```paint 围栏，见 `shared/ui/src/card-directive.ts`）：
// 墙面长宽高 / 门窗面积 / 每升涂布面积 / 遍数来自用户原话或工具结果；**用量与
// 要买几桶不进围栏**——本组件在渲染时算，模型不写「要 2 桶」。
//
// 口径：墙面 = 2 × (长 + 宽) × 高 − 门窗；用量 = 面积 × 遍数 ÷ 每升涂布面积；
// 桶数向上取整（整桶买）。每升涂布面积缺省 12 m²/L（市售乳胶漆通行值 10–14，
// 取中位），遍数缺省 2（底漆 + 面漆的通行做法是 1 + 2，这里统一按 2 遍面漆）。

import { Text, View, colorScheme } from "nsgo";
import { T } from "./kit";
import {
	WIDGET_NUM,
	isMediumWidget,
	widgetAlpha,
	widgetSurfaceStyle,
	type WidgetSizeInput,
} from "./kit-widget";

export interface PaintCardProps {
	/** 标题（「客厅刷墙」）。 */
	title?: string;
	/** 房间长（米）。 */
	lengthM: number;
	/** 房间宽（米）。 */
	widthM: number;
	/** 房间高（米，可省缺省 2.8）。 */
	heightM?: number;
	/** 门窗等不刷的面积（m²，可省缺省 0）。 */
	openingsM2?: number;
	/** 每升涂布面积（m²/L，2–40，缺省 12）。 */
	coveragePerL?: number;
	/** 遍数（1–4，缺省 2）。 */
	coats?: number;
	/** 脚注备注。 */
	note?: string;
	/** 卡片尺寸：small（300×300）/ medium（600×300）。 */
	size?: WidgetSizeInput;
	width?: number;
	testID?: string;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

export interface PaintReport {
	/** 刷的墙面面积（m²）。 */
	wallArea: number;
	/** 总用量（升，含遍数）。 */
	liters: number;
	/** 5L 装桶数（向上取整）。 */
	buckets5L: number;
	/** 18L 装桶数（向上取整）。 */
	buckets18L: number;
	/** 用量展示文本。 */
	litersText: string;
	/** 是否用了缺省的涂布面积 / 遍数。 */
	estimated: boolean;
}

/** 涂料用量推算（纯函数，复制文本与测试共用）。 */
export function paintReport(
	lengthM: number,
	widthM: number,
	heightM?: number,
	openingsM2?: number,
	coveragePerL?: number,
	coats?: number,
): PaintReport | null {
	for (const [v, lo, hi] of [
		[lengthM, 0.5, 100],
		[widthM, 0.5, 100],
		[heightM, 1.5, 10],
	] as const) {
		if (v !== undefined && (typeof v !== "number" || !(v >= lo) || v > hi)) return null;
	}
	if (openingsM2 !== undefined && (typeof openingsM2 !== "number" || !(openingsM2 >= 0) || openingsM2 > 500)) return null;
	if (coveragePerL !== undefined && (typeof coveragePerL !== "number" || !(coveragePerL >= 2) || coveragePerL > 40)) return null;
	if (coats !== undefined && (typeof coats !== "number" || !Number.isInteger(coats) || !(coats >= 1) || coats > 4)) return null;
	const h = heightM ?? 2.8;
	const wall = 2 * (lengthM + widthM) * h - (openingsM2 ?? 0);
	if (!(wall > 0)) return null;
	const cov = coveragePerL ?? 12;
	const n = coats ?? 2;
	const liters = (wall * n) / cov;
	return {
		wallArea: round2(wall),
		liters: round2(liters),
		buckets5L: Math.ceil(liters / 5),
		buckets18L: Math.ceil(liters / 18),
		litersText: liters < 10 ? `${round2(liters)} 升` : `${Math.ceil(liters)} 升`,
		estimated: heightM === undefined || openingsM2 === undefined || coveragePerL === undefined || coats === undefined,
	};
}

const TEAL = "#0D9488";

export function PaintCard(props: PaintCardProps) {
	const medium = isMediumWidget(props.size);
	const r = paintReport(props.lengthM, props.widthM, props.heightM, props.openingsM2, props.coveragePerL, props.coats);
	const h = props.heightM ?? 2.8;
	const coats = props.coats ?? 2;
	const cov = props.coveragePerL ?? 12;
	const openings = props.openingsM2 ?? 0;
	const tintAlpha = () => (colorScheme() === "dark" ? 0.16 : 0.09);
	const tealFg = () => (colorScheme() === "dark" ? "#2DD4BF" : "#0F766E");

	const topBar = (
		<View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
			<Text style={{ fontSize: 14, lineHeight: 20, fontWeight: "600", color: T.foreground, flex: 1, minWidth: 0, numberOfLines: 1 }}>
				{props.title ?? "涂料用量"}
			</Text>
			<View
				style={{
					paddingHorizontal: 8,
					paddingVertical: 3,
					borderRadius: 999,
					backgroundColor: widgetAlpha(TEAL, tintAlpha()),
					flexShrink: 0,
				}}
			>
				<Text style={{ ...WIDGET_NUM, fontSize: 11, lineHeight: 14, fontWeight: "600", color: tealFg() }}>
					{`刷 ${coats} 遍`}
				</Text>
			</View>
		</View>
	);

	const heroBlock = (
		<View style={{ gap: 2 }}>
			<Text style={{ ...WIDGET_NUM, fontSize: 11.5, lineHeight: 15, color: T.muted }}>
				{`墙面约 ${r ? `${r.wallArea} m²` : "—"} · 建议采购`}
			</Text>
			<Text
				style={{
					...WIDGET_NUM,
					fontSize: medium ? 46 : 42,
					lineHeight: medium ? 52 : 48,
					fontWeight: "600",
					letterSpacing: -1.6,
					color: T.foreground,
					numberOfLines: 1,
				}}
				adjustsFontSizeToFit
			>
				{r?.litersText ?? "—"}
			</Text>
			<Text style={{ ...WIDGET_NUM, fontSize: 11.5, lineHeight: 16, color: T.muted, numberOfLines: 1 }}>
				{`${props.lengthM} × ${props.widthM} × ${h} 米`}
			</Text>
		</View>
	);

	return (
		<View
			testID={props.testID ?? "paint-card"}
			role="group"
			accessibilityLabel={`墙面约 ${r?.wallArea ?? 0} 平方米，刷 ${coats} 遍约需 ${r?.litersText ?? "—"}`}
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

						{/* 两种常见桶装方案 */}
						<View style={{ flexDirection: "row", gap: 8 }}>
							{[
								["5L 装", r ? `${r.buckets5L} 桶` : "—", r ? `共 ${r.buckets5L * 5} L` : "—"],
								["18L 装", r ? `${r.buckets18L} 桶` : "—", r ? `共 ${r.buckets18L * 18} L` : "—"],
							].map(([cap, val, sub]) => (
								<View style={{ flex: 1, minWidth: 0, borderRadius: 12, paddingHorizontal: 10, paddingVertical: 8, backgroundColor: T.hoverTint, gap: 2 }}>
									<Text style={{ fontSize: 11, lineHeight: 14, color: T.muted }}>{cap}</Text>
									<Text style={{ ...WIDGET_NUM, fontSize: 16, lineHeight: 21, fontWeight: "600", color: T.foreground }}>
										{val}
									</Text>
									<Text style={{ ...WIDGET_NUM, fontSize: 10.5, lineHeight: 14, color: T.muted }}>{sub}</Text>
								</View>
							))}
						</View>

						<Text style={{ ...WIDGET_NUM, fontSize: 11, lineHeight: 14, color: T.muted, numberOfLines: 1 }}>
							{props.note ?? `涂布率 ${cov} m²/L${openings > 0 ? ` · 扣门窗 ${openings} m²` : ""}`}
						</Text>
					</View>
				}
			>
				{/* Medium 左栏：标题 + 用量主读数 + 说明 */}
				<View style={{ width: 232, flexShrink: 0, justifyContent: "space-between" }}>
					{topBar}
					{heroBlock}
					<Text style={{ fontSize: 11.5, lineHeight: 16, color: T.muted, numberOfLines: 2 }}>
						{props.note ?? `按每升 ${cov} m² 估算，桶数向上取整`}
					</Text>
				</View>

				<View style={{ width: 1, backgroundColor: T.surfaceSeparator }} />

				{/* Medium 右栏：桶装选购方案 + 房间参数 */}
				<View style={{ flex: 1, minWidth: 0, justifyContent: "space-between" }}>
					<View style={{ gap: 8 }}>
						{[
							["5L 标准装", r ? `${r.buckets5L} 桶` : "—", r ? `合计 ${r.buckets5L * 5} 升 · 适合小面积/多色` : "—", true],
							["18L 大桶装", r ? `${r.buckets18L} 桶` : "—", r ? `合计 ${r.buckets18L * 18} 升 · 适合大面积通刷` : "—", false],
						].map(([name, val, desc, highlight]) => (
							<View
								style={{
									flexDirection: "row",
									alignItems: "center",
									gap: 12,
									paddingVertical: 12,
									paddingLeft: 10,
									paddingRight: 14,
									borderRadius: 12,
									backgroundColor: highlight ? widgetAlpha(TEAL, tintAlpha()) : T.hoverTint,
								}}
							>
								<View style={{ width: 3, alignSelf: "stretch", borderRadius: 2, backgroundColor: highlight ? TEAL : T.separatorTertiary }} />
								<View style={{ flex: 1, minWidth: 0 }}>
									<Text style={{ fontSize: 13.5, lineHeight: 18, fontWeight: "600", color: T.foreground }}>
										{name as string}
									</Text>
									<Text style={{ ...WIDGET_NUM, fontSize: 11.5, lineHeight: 15, color: T.muted, numberOfLines: 1 }}>
										{desc as string}
									</Text>
								</View>
								<Text style={{ ...WIDGET_NUM, fontSize: 18, lineHeight: 22, fontWeight: "600", color: highlight ? tealFg() : T.foreground }}>
									{val as string}
								</Text>
							</View>
						))}
					</View>

					<View style={{ flexDirection: "row", gap: 12 }}>
						{[
							["墙面净积", r ? `${r.wallArea} m²` : "—"],
							["涂布率", `${cov} m²/L`],
							["门窗扣除", `${openings} m²`],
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
