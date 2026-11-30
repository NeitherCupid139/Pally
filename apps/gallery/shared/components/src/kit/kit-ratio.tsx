// RatioCard —— 配比缩放卡：主料多少时，按比例的配料各要多少。
//
// 数据由调用方给（任务结果里的 ```ratio 围栏，见 `shared/ui/src/card-directive.ts`）：
// 主料量与配比都来自用户原话；**各配料用量与总量不进围栏**——本组件在渲染时算，
// 模型不写「水 360 克」。
//
// 口径：per 是「每 1 份主料配多少」（米 300g、水米比 1:1.2 → 水 per=1.2 → 360g）；
// 全部条目同一单位口径（克 / 毫升混用是显示习惯，不换算）；用量展示整数或最多
// 2 位小数（消毒液 1:100 这类小配比不丢精度）。

import { Text, View, type TextStyle, type ViewStyle } from "nsgo";
import { Icons } from "../Icons";
import { T } from "./kit";
import { isMediumWidget, widgetFrameStyle, type WidgetSizeInput } from "./kit-widget";

/** 一味配料。 */
export interface RatioItem {
	/** 配料名（「水」）。 */
	name: string;
	/** 每 1 份主料的用量（水米比 1:1.2 → 1.2）。 */
	per: number;
}

export interface RatioCardProps {
	/** 标题（「焖饭」）。 */
	title?: string;
	/** 主料名（「米」）。 */
	baseName: string;
	/** 主料量（基准份）。 */
	baseAmount: number;
	/** 配料（1–6 味，per 相对主料）。 */
	items: RatioItem[];
	/** 单位符号（「g」「ml」，缺省不带单位）。 */
	unit?: string;
	/** 脚注备注。 */
	note?: string;
	/** 卡片尺寸：small（300×300）/ medium（600×300）。 */
	size?: WidgetSizeInput;
	width?: number;
	testID?: string;
}

/** 配比结果（纯函数，复制文本与测试共用）。 */
export interface RatioReport {
	/** 各配料的用量（与 items 同序，2 位小数内）。 */
	amounts: number[];
	/** 总量（主料 + 全部配料）。 */
	total: number;
	/** 比例展示文本（「米 : 水 = 1 : 1.2」）。 */
	ratioText: string;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/** 数量展示：整数不带小数，小数去掉尾零（2 / 1.5 / 1.25）。 */
function amountText(n: number): string {
	const r = round2(n);
	return Number.isInteger(r) ? String(r) : String(r).replace(/0$/, "");
}

/** 配比缩放（纯函数）。 */
export function ratioReport(baseName: string, baseAmount: number, items: RatioItem[]): RatioReport | null {
	if (typeof baseName !== "string" || baseName.trim() === "") return null;
	if (typeof baseAmount !== "number" || !(baseAmount > 0)) return null;
	if (!Array.isArray(items) || items.length === 0) return null;
	const amounts: number[] = [];
	let total = baseAmount;
	for (const item of items) {
		if (!item || typeof item.name !== "string" || item.name.trim() === "") return null;
		if (typeof item.per !== "number" || !(item.per > 0)) return null;
		const amount = round2(item.per * baseAmount);
		amounts.push(amount);
		total += amount;
	}
	const ratioText = [baseName, ...items.map((i) => i.name)].join(" : ");
	const ratios = ["1", ...items.map((i) => amountText(i.per))].join(" : ");
	return { amounts, total: round2(total), ratioText: `${ratioText} = ${ratios}` };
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

export function RatioCard(props: RatioCardProps) {
	const unit = props.unit;
	const unitSuffix = unit ? ` ${unit}` : "";
	const r = ratioReport(props.baseName, props.baseAmount, props.items);
	return (
		<View
			testID={props.testID ?? "ratio-card"}
			role="group"
			accessibilityLabel={`主料 ${props.baseName} ${props.baseAmount}${unitSuffix}，按配比各配料 ${r ? r.amounts.join("、") : ""}${unitSuffix}`}
			style={{
				...CARD,
				...widgetFrameStyle(props.size, props.width),
				backgroundColor: T.surface,
				boxShadow:
					"0 0 0 1px rgba(0,0,0,0.04), 0 8px 32px -4px rgba(0,0,0,0.06), 0 1px 3px 0 rgba(0,0,0,0.04)",
			}}
		>
			{/* 头：标题 + 比例式 */}
			<View style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 16, paddingTop: 16, paddingBottom: 4 }}>
				<View style={{ width: 34, height: 34, borderRadius: 11, alignItems: "center", justifyContent: "center", backgroundColor: T.accentSoft }}>
					<Icons name="blend" size={18} color={T.accentSoftFg} />
				</View>
				<View style={{ flex: 1, minWidth: 0 }}>
					<Text style={{ fontSize: 15, lineHeight: 20, fontWeight: "600", numberOfLines: 1, color: T.foreground }}>
						{props.title ?? "配比"}
					</Text>
					<Text style={{ ...NUM, fontSize: 11, lineHeight: 15, color: T.muted, numberOfLines: 1 }}>
						{r?.ratioText ?? "—"}
					</Text>
				</View>
			</View>

			{/* 主行：主料量（基准） */}
			<View style={{ paddingHorizontal: 16, paddingTop: 12 }}>
				<View
					style={{
						borderRadius: 14,
						paddingHorizontal: 14,
						paddingVertical: 12,
						backgroundColor: T.accentSoft,
					}}
				>
					<Text style={{ fontSize: 11, lineHeight: 15, color: T.accentSoftFg }}>{props.baseName}（基准）</Text>
					<View style={{ flexDirection: "row", alignItems: "baseline", gap: 4 }}>
						<Text style={{ ...NUM, fontSize: 34, lineHeight: 40, fontWeight: "700", color: T.accentSoftFg }}>
							{amountText(props.baseAmount)}
						</Text>
						<If when={!!unit}>
							<Text style={{ fontSize: 13, lineHeight: 18, color: T.accentSoftFg }}>{unit}</Text>
						</If>
					</View>
				</View>
			</View>

			{/* 配料行 */}
			<View style={{ paddingHorizontal: 16, paddingTop: 12, gap: 6 }}>
				{(props.items ?? []).map((item, i) => (
					<View
						style={{
							borderRadius: 12,
							paddingHorizontal: 12,
							paddingVertical: 7,
							backgroundColor: T.surfaceSecondary,
							flexDirection: "row",
							alignItems: "center",
							gap: 8,
						}}
					>
						<Text style={{ fontSize: 13, lineHeight: 18, color: T.foreground, flex: 1, minWidth: 0, numberOfLines: 1 }}>
							{item.name}
						</Text>
						<Text style={{ ...NUM, fontSize: 12, lineHeight: 16, color: T.muted, flexShrink: 0 }}>
							{`${amountText(item.per)} × ${amountText(props.baseAmount)}`}
						</Text>
						<Text style={{ ...NUM, fontSize: 13, lineHeight: 18, fontWeight: "600", color: T.foreground, flexShrink: 0 }}>
							{r ? `${amountText(r.amounts[i])}${unitSuffix}` : "—"}
						</Text>
					</View>
				))}
				<View style={{ borderRadius: 12, paddingHorizontal: 12, paddingVertical: 7, backgroundColor: T.surfaceSecondary, flexDirection: "row", alignItems: "center", gap: 8 }}>
					<Text style={{ fontSize: 13, lineHeight: 18, fontWeight: "600", color: T.foreground, flex: 1, minWidth: 0 }}>
						{"总量"}
					</Text>
					<Text style={{ ...NUM, fontSize: 13, lineHeight: 18, fontWeight: "600", color: T.foreground, flexShrink: 0 }}>
						{r ? `${amountText(r.total)}${unitSuffix}` : "—"}
					</Text>
				</View>
			</View>

			{/* 脚：口径说明 */}
			<If when={!!props.note} else={<View style={{ height: 16 }} />}>
				<View style={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: 16 }}>
					<View style={{ height: 1, marginBottom: 10, backgroundColor: T.surfaceSeparator }} />
					<View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
						<Icons name="blend" size={11} color={T.muted} />
						<Text style={{ fontSize: 11, lineHeight: 15, color: T.muted, flex: 1, minWidth: 0, numberOfLines: 2 }}>
							{props.note}
						</Text>
					</View>
				</View>
			</If>
		</View>
	);
}
