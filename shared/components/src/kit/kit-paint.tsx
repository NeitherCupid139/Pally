// PaintCard —— 涂料用量卡：刷墙要买多少漆。
//
// 数据由调用方给（任务结果里的 ```paint 围栏，见 `shared/ui/src/card-directive.ts`）：
// 墙面长宽高 / 门窗面积 / 每升涂布面积 / 遍数来自用户原话或工具结果；**用量与
// 要买几桶不进围栏**——本组件在渲染时算，模型不写「要 2 桶」。
//
// 口径：墙面 = 2 × (长 + 宽) × 高 − 门窗；用量 = 面积 × 遍数 ÷ 每升涂布面积；
// 桶数向上取整（整桶买）。每升涂布面积缺省 12 m²/L（市售乳胶漆通行值 10–14，
// 取中位），遍数缺省 2（底漆 + 面漆的通行做法是 1 + 2，这里统一按 2 遍面漆）。

import { Text, View, type TextStyle, type ViewStyle } from "nsh";
import { Icons } from "../Icons";
import { T } from "./kit";
import { isMediumWidget, widgetFrameStyle, type WidgetSizeInput } from "./kit-widget";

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

const CARD: ViewStyle = {
	width: 336,
	maxWidth: "100%",
	borderRadius: 24,
	overflow: "hidden",
};

const NUM: TextStyle = {
	fontVariant: ["tabular-nums"],
};

export function PaintCard(props: PaintCardProps) {
	const r = paintReport(props.lengthM, props.widthM, props.heightM, props.openingsM2, props.coveragePerL, props.coats);
	const coats = props.coats ?? 2;
	return (
		<View
			testID={props.testID ?? "paint-card"}
			role="group"
			accessibilityLabel={`墙面约 ${r?.wallArea ?? 0} 平方米，刷 ${coats} 遍约需 ${r?.litersText ?? "—"}`}
			style={{
				...CARD,
				...widgetFrameStyle(props.size, props.width),
				backgroundColor: T.surface,
				boxShadow:
					"0 0 0 1px rgba(0,0,0,0.04), 0 8px 32px -4px rgba(0,0,0,0.06), 0 1px 3px 0 rgba(0,0,0,0.04)",
			}}
		>
			{/* 头：标题 + 参数 */}
			<View style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 16, paddingTop: 16, paddingBottom: 4 }}>
				<View style={{ width: 34, height: 34, borderRadius: 11, alignItems: "center", justifyContent: "center", backgroundColor: T.accentSoft }}>
					<Icons name="paint-roller" size={18} color={T.accentSoftFg} />
				</View>
				<View style={{ flex: 1, minWidth: 0 }}>
					<Text style={{ fontSize: 15, lineHeight: 20, fontWeight: "600", numberOfLines: 1, color: T.foreground }}>
						{props.title ?? "涂料用量"}
					</Text>
					<Text style={{ ...NUM, fontSize: 11, lineHeight: 15, color: T.muted, numberOfLines: 1 }}>
						{`${props.lengthM} × ${props.widthM} × ${props.heightM ?? 2.8} 米 · 刷 ${coats} 遍`}
					</Text>
				</View>
			</View>

			{/* 主行：用量 */}
			<View style={{ paddingHorizontal: 16, paddingTop: 12 }}>
				<View
					style={{
						borderRadius: 14,
						paddingHorizontal: 14,
						paddingVertical: 12,
						backgroundColor: T.accentSoft,
					}}
				>
					<Text style={{ fontSize: 11, lineHeight: 15, color: T.accentSoftFg }}>
						{`墙面约 ${r ? `${r.wallArea} m²` : "—"} · 大约需要`}
					</Text>
					<Text style={{ ...NUM, fontSize: 34, lineHeight: 40, fontWeight: "700", color: T.accentSoftFg }}>
						{r?.litersText ?? "—"}
					</Text>
				</View>
			</View>

			{/* 明细：桶数 */}
			<View style={{ paddingHorizontal: 16, paddingTop: 12, gap: 6 }}>
				<View style={{ flexDirection: "row", gap: 8 }}>
					<View style={{ flex: 1, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 9, backgroundColor: T.surfaceSecondary }}>
						<Text style={{ fontSize: 11, lineHeight: 15, color: T.muted }}>按 5L 装</Text>
						<Text style={{ ...NUM, fontSize: 17, lineHeight: 22, fontWeight: "700", color: T.foreground }}>
							{r ? `${r.buckets5L} 桶` : "—"}
						</Text>
					</View>
					<View style={{ flex: 1, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 9, backgroundColor: T.surfaceSecondary }}>
						<Text style={{ fontSize: 11, lineHeight: 15, color: T.muted }}>按 18L 装</Text>
						<Text style={{ ...NUM, fontSize: 17, lineHeight: 22, fontWeight: "700", color: T.foreground }}>
							{r ? `${r.buckets18L} 桶` : "—"}
						</Text>
					</View>
				</View>
			</View>

			{/* 脚：口径说明 */}
			<If when={!!props.note} else={<View style={{ height: 16 }} />}>
				<View style={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: 16 }}>
					<View style={{ height: 1, marginBottom: 10, backgroundColor: T.surfaceSeparator }} />
					<View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
						<Icons name="paint-roller" size={11} color={T.muted} />
						<Text style={{ fontSize: 11, lineHeight: 15, color: T.muted, flex: 1, minWidth: 0, numberOfLines: 2 }}>
							{props.note}
						</Text>
					</View>
				</View>
			</If>
		</View>
	);
}
