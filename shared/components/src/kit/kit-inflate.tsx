// InflateCard —— 购买力换算卡：一笔钱按通胀率放 N 年后的等价购买力。
//
// 数据由调用方给（任务结果里的 ```inflate 围栏，见 `shared/ui/src/card-directive.ts`）：
// 金额 / 年通胀率 / 年限都来自用户原话；**等价金额与购买力比例不进围栏**
// ——本组件在渲染时算，模型不写「相当于现在的 134 块」。
//
// 口径：按年复利（1 + r)^n 折算（通胀是复合的，不能用线性）；r=0 退化为原额。
// 「往前换」（mode=earlier）反着除：(1 + r)^n，问「那年的一百块相当于今天多少」。
// 通胀率 0..0.5，年限 1–80，都是确定性算术。

import { Text, View, type TextStyle, type ViewStyle } from "nsh";
import { Icons } from "../Icons";
import { T } from "./kit";
import { isMediumWidget, widgetFrameStyle, type WidgetSizeInput } from "./kit-widget";

export interface InflateCardProps {
	/** 标题（「婚礼预算」）。 */
	title?: string;
	/** 金额（元）。 */
	amount: number;
	/** 年通胀率（0.03 = 3%）。 */
	rate: number;
	/** 年限（1–80）。 */
	years: number;
	/** 方向：later = 今天的钱放到 N 年后（默认）、earlier = N 年前的钱折回今天。 */
	mode?: "later" | "earlier";
	/** 币种符号（缺省 ¥）。 */
	currency?: string;
	/** 脚注备注。 */
	note?: string;
	/** 卡片尺寸：small（300×300）/ medium（600×300）。 */
	size?: WidgetSizeInput;
	width?: number;
	testID?: string;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/** 金额展示：整数不带小数、小数去尾零（同 kit-salary 的 moneyText）。 */
function moneyText(n: number): string {
	const r = round2(n);
	return Number.isInteger(r) ? String(r) : String(r).replace(/0$/, "");
}

export interface InflateReport {
	/** 等价金额（元）。 */
	equivalent: number;
	/** 购买力比例（等价 ÷ 原额）。 */
	ratio: number;
	/** 等价金额展示文本。 */
	equivalentText: string;
}

/** 购买力推算（纯函数，复制文本与测试共用）。 */
export function inflateReport(
	amount: number,
	rate: number,
	years: number,
	mode: "later" | "earlier" = "later",
): InflateReport | null {
	if (typeof amount !== "number" || !(amount > 0) || amount > 1e12) return null;
	if (typeof rate !== "number" || !(rate >= 0) || rate > 0.5) return null;
	if (typeof years !== "number" || !Number.isInteger(years) || years <= 0 || years > 80) return null;
	const factor = Math.pow(1 + rate, years);
	if (!Number.isFinite(factor)) return null;
	// later：今天的钱 × (1+r)^n = N 年后买到同样东西要花的钱；
	// earlier：N 年前的钱 ÷ (1+r)^n = 折回今天的等价金额。
	const equivalent = mode === "earlier" ? round2(amount / factor) : round2(amount * factor);
	return { equivalent, ratio: round2(equivalent / amount), equivalentText: moneyText(equivalent) };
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

export function InflateCard(props: InflateCardProps) {
	const currency = props.currency ?? "¥";
	const mode = props.mode ?? "later";
	const r = inflateReport(props.amount, props.rate, props.years, mode);
	const ratePct = props.rate * 100;
	const rateText = `${Number.isInteger(ratePct) ? ratePct : ratePct.toFixed(1)}%`;
	return (
		<View
			testID={props.testID ?? "inflate-card"}
			role="group"
			accessibilityLabel={`${currency}${moneyText(props.amount)} 按 ${rateText} 年通胀 ${props.years} 年，${mode === "later" ? "相当于" : "折合今天"} ${currency}${r?.equivalentText ?? "—"}`}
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
					<Icons name="trending-up" size={18} color={T.accentSoftFg} />
				</View>
				<View style={{ flex: 1, minWidth: 0 }}>
					<Text style={{ fontSize: 15, lineHeight: 20, fontWeight: "600", numberOfLines: 1, color: T.foreground }}>
						{props.title ?? "购买力换算"}
					</Text>
					<Text style={{ ...NUM, fontSize: 11, lineHeight: 15, color: T.muted, numberOfLines: 1 }}>
						{`${currency}${moneyText(props.amount)} · 年通胀 ${rateText} · ${props.years} 年`}
					</Text>
				</View>
			</View>

			{/* 主行：等价金额 */}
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
						{mode === "later" ? `${props.years} 年后要花` : "当年的钱折合今天"}
					</Text>
					<View style={{ flexDirection: "row", alignItems: "baseline", gap: 4 }}>
						<Text style={{ fontSize: 15, lineHeight: 20, color: T.accentSoftFg }}>{currency}</Text>
						<Text style={{ ...NUM, fontSize: 34, lineHeight: 40, fontWeight: "700", color: T.accentSoftFg }}>
							{r?.equivalentText ?? "—"}
						</Text>
					</View>
				</View>
			</View>

			{/* 明细：购买力比例（later 口径：同样东西要多花的倍数） */}
			<View style={{ paddingHorizontal: 16, paddingTop: 12, gap: 6 }}>
				<View style={{ borderRadius: 12, paddingHorizontal: 12, paddingVertical: 7, backgroundColor: T.surfaceSecondary, flexDirection: "row", alignItems: "center", gap: 8 }}>
					<Text style={{ fontSize: 13, lineHeight: 18, color: T.muted, flex: 1, minWidth: 0 }}>
						{mode === "later" ? "买同样的东西要多付" : "同样的钱当年能买现在的"}
					</Text>
					<Text style={{ ...NUM, fontSize: 13, lineHeight: 18, fontWeight: "600", color: T.foreground, flexShrink: 0 }}>
						{r ? `${Math.round(r.ratio * 100)}%` : "—"}
					</Text>
				</View>
			</View>

			{/* 脚：口径说明 */}
			<If when={!!props.note} else={<View style={{ height: 16 }} />}>
				<View style={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: 16 }}>
					<View style={{ height: 1, marginBottom: 10, backgroundColor: T.surfaceSeparator }} />
					<View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
						<Icons name="trending-up" size={11} color={T.muted} />
						<Text style={{ fontSize: 11, lineHeight: 15, color: T.muted, flex: 1, minWidth: 0, numberOfLines: 2 }}>
							{props.note}
						</Text>
					</View>
				</View>
			</If>
		</View>
	);
}
