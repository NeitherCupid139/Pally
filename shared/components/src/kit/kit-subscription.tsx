// SubscriptionCard —— 订阅账单卡：这些订阅一年到底花多少。
//
// 数据由调用方给（任务结果里的 ```subscription 围栏，见 `shared/ui/src/card-directive.ts`）：
// 每项订阅的名称 / 金额 / 周期都来自用户原话或账单；**年支出与月均不进围栏**——
// 本组件在渲染时算，模型不写「一年 3000 块」。
//
// 口径：按周期折算到年（周 52 / 月 12 / 季 4 / 年 1），月均 = 年支出 ÷ 12；
// 条目按年支出从高到低排（先看最贵的那几项）。

import { Text, View, type TextStyle, type ViewStyle } from "nsgo";
import { Icons } from "../Icons";
import { T } from "./kit";
import { isMediumWidget, widgetFrameStyle, type WidgetSizeInput } from "./kit-widget";

export type SubscriptionCycle = "week" | "month" | "quarter" | "year";

export interface SubscriptionItem {
	/** 订阅名（≤ 30 字）。 */
	name: string;
	/** 每次扣费金额（元）。 */
	amount: number;
	/** 扣费周期。 */
	cycle: SubscriptionCycle;
}

export interface SubscriptionCardProps {
	/** 标题（「我的订阅」）。 */
	title?: string;
	/** 订阅条目（1–8 项）。 */
	items: SubscriptionItem[];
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

/** 金额展示：整数去尾巴、小数留两位、千分位（QuickJS 没有 Intl）。 */
function moneyText(n: number): string {
	const r = round2(n);
	const fixed = Number.isInteger(r) ? `${r}` : r.toFixed(2);
	const [int, dec] = fixed.split(".");
	const grouped = int!.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
	return dec ? `${grouped}.${dec}` : grouped;
}

export const SUBSCRIPTION_CYCLE_LABEL: Record<SubscriptionCycle, string> = {
	week: "每周",
	month: "每月",
	quarter: "每季",
	year: "每年",
};

const PER_YEAR: Record<SubscriptionCycle, number> = {
	week: 52,
	month: 12,
	quarter: 4,
	year: 1,
};

export interface SubscriptionLine {
	name: string;
	amount: number;
	cycle: SubscriptionCycle;
	/** 月均（元）。 */
	monthly: number;
	/** 年支出（元）。 */
	yearly: number;
}

export interface SubscriptionReport {
	/** 全部订阅的月均（元）。 */
	monthlyTotal: number;
	/** 全部订阅的年支出（元）。 */
	yearlyTotal: number;
	/** 按年支出降序的条目。 */
	lines: SubscriptionLine[];
	/** 最贵的一项（无条目时 null）。 */
	biggest: SubscriptionLine | null;
}

/** 订阅年化推算（纯函数，复制文本与测试共用）。 */
export function subscriptionReport(items: SubscriptionItem[]): SubscriptionReport | null {
	if (!Array.isArray(items) || items.length === 0 || items.length > 8) return null;
	const lines: SubscriptionLine[] = [];
	for (const item of items) {
		if (!item || typeof item.name !== "string" || item.name.trim() === "" || item.name.length > 30) return null;
		if (typeof item.amount !== "number" || !(item.amount > 0) || item.amount > 100000) return null;
		const factor = PER_YEAR[item.cycle];
		if (factor === undefined) return null;
		const yearly = round2(item.amount * factor);
		lines.push({
			name: item.name,
			amount: item.amount,
			cycle: item.cycle,
			monthly: round2(yearly / 12),
			yearly,
		});
	}
	lines.sort((a, b) => b.yearly - a.yearly);
	const yearlyTotal = round2(lines.reduce((sum, line) => sum + line.yearly, 0));
	return {
		monthlyTotal: round2(yearlyTotal / 12),
		yearlyTotal,
		lines,
		biggest: lines[0] ?? null,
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

export function SubscriptionCard(props: SubscriptionCardProps) {
	const currency = props.currency ?? "¥";
	const r = subscriptionReport(props.items);
	return (
		<View
			testID={props.testID ?? "subscription-card"}
			role="group"
			accessibilityLabel={`${props.items.length} 项订阅，每年约 ${r ? moneyText(r.yearlyTotal) : "—"} 元，每月约 ${r ? moneyText(r.monthlyTotal) : "—"} 元`}
			style={{
				...CARD,
				...widgetFrameStyle(props.size, props.width),
				backgroundColor: T.surface,
				boxShadow:
					"0 0 0 1px rgba(0,0,0,0.04), 0 8px 32px -4px rgba(0,0,0,0.06), 0 1px 3px 0 rgba(0,0,0,0.04)",
			}}
		>
			{/* 头：标题 + 条目数 */}
			<View style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 16, paddingTop: 16, paddingBottom: 4 }}>
				<View style={{ width: 34, height: 34, borderRadius: 11, alignItems: "center", justifyContent: "center", backgroundColor: T.accentSoft }}>
					<Icons name="credit-card" size={18} color={T.accentSoftFg} />
				</View>
				<View style={{ flex: 1, minWidth: 0 }}>
					<Text style={{ fontSize: 15, lineHeight: 20, fontWeight: "600", numberOfLines: 1, color: T.foreground }}>
						{props.title ?? "订阅账单"}
					</Text>
					<Text style={{ ...NUM, fontSize: 11, lineHeight: 15, color: T.muted, numberOfLines: 1 }}>
						{`${props.items.length} 项订阅 · 按扣费周期折算`}
					</Text>
				</View>
			</View>

			{/* 主行：年支出 */}
			<View style={{ paddingHorizontal: 16, paddingTop: 12 }}>
				<View
					style={{
						borderRadius: 14,
						paddingHorizontal: 14,
						paddingVertical: 12,
						backgroundColor: T.accentSoft,
					}}
				>
					<Text style={{ fontSize: 11, lineHeight: 15, color: T.accentSoftFg }}>每年支出</Text>
					<View style={{ flexDirection: "row", alignItems: "baseline", gap: 4 }}>
						<Text style={{ fontSize: 15, lineHeight: 20, color: T.accentSoftFg }}>{currency}</Text>
						<Text style={{ ...NUM, fontSize: 34, lineHeight: 40, fontWeight: "700", color: T.accentSoftFg }}>
							{r ? moneyText(r.yearlyTotal) : "—"}
						</Text>
					</View>
					<Text style={{ ...NUM, fontSize: 11, lineHeight: 15, color: T.accentSoftFg }}>
						{r ? `每月约 ${currency}${moneyText(r.monthlyTotal)}${r.biggest ? ` · 最贵是「${r.biggest.name}」` : ""}` : "条目或金额不符合范围"}
					</Text>
				</View>
			</View>

			{/* 明细：逐项年支出 */}
			<View style={{ paddingHorizontal: 16, paddingTop: 12, gap: 4 }}>
				<Each of={r?.lines ?? []} key={(line) => `${line.name}-${line.cycle}-${line.amount}`}>
					{(line) => (
						<View style={{ flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 5 }}>
							<Text style={{ fontSize: 12.5, lineHeight: 17, color: T.foreground, flex: 1, minWidth: 0, numberOfLines: 1 }}>
								{line().name}
							</Text>
							<Text style={{ ...NUM, fontSize: 11, lineHeight: 15, color: T.muted, flexShrink: 0 }}>
								{`${SUBSCRIPTION_CYCLE_LABEL[line().cycle]} ${currency}${moneyText(line().amount)}`}
							</Text>
							<Text style={{ ...NUM, fontSize: 12.5, lineHeight: 17, fontWeight: "600", color: T.foreground, flexShrink: 0 }}>
								{`${currency}${moneyText(line().yearly)}/年`}
							</Text>
						</View>
					)}
				</Each>
			</View>

			{/* 脚：口径说明 */}
			<If when={!!props.note} else={<View style={{ height: 16 }} />}>
				<View style={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: 16 }}>
					<View style={{ height: 1, marginBottom: 10, backgroundColor: T.surfaceSeparator }} />
					<View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
						<Icons name="credit-card" size={11} color={T.muted} />
						<Text style={{ fontSize: 11, lineHeight: 15, color: T.muted, flex: 1, minWidth: 0, numberOfLines: 2 }}>
							{props.note}
						</Text>
					</View>
				</View>
			</If>
		</View>
	);
}