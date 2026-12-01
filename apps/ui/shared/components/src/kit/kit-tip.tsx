// TipCard —— 小费分摊卡：账单 + 小费率 + 人数 → 每人付多少。
//
// 数据由调用方给（任务结果里的 ```tip 围栏，见 `shared/ui/src/card-directive.ts`）：
// 账单 / 小费率 / 人数都来自用户原话；**小费额 / 总额 / 每人金额不进围栏**
// ——本组件在渲染时算，模型不写「每人 28 块」。
//
// 口径：小费 = 账单 × 费率；总额 = 账单 + 小费；每人 = 总额 ÷ 人数向上取整到分
// （AA 收钱不找零的通行口径），取整产生的多收零头单独标出。

import { Text, View, type TextStyle, type ViewStyle } from "nsgo";
import { Icons } from "../Icons";
import { T } from "./kit";
import { isMediumWidget, widgetFrameStyle, type WidgetSizeInput } from "./kit-widget";

export interface TipCardProps {
	/** 标题（「这顿火锅」）。 */
	title?: string;
	/** 账单（元）。 */
	bill: number;
	/** 小费率（0.15 = 15%；可省 = 不给小费）。 */
	tipRate?: number;
	/** 人数（1–30）。 */
	people: number;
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

/** 金额展示：整数不带小数、小数去尾零（同 kit-installment 的 moneyText）。 */
function moneyText(n: number): string {
	const r = round2(n);
	return Number.isInteger(r) ? String(r) : String(r).replace(/0$/, "");
}

/** 小费分摊结果（纯函数，复制文本与测试共用）。 */
export interface TipReport {
	/** 小费额（元）。 */
	tip: number;
	/** 含小费总额（元）。 */
	total: number;
	/** 每人应付（元，向上取整到分）。 */
	perPerson: number;
	/** 取整多收的零头（元，0 = 恰好整除）。 */
	roundUp: number;
	/** 每人展示文本。 */
	perPersonText: string;
	/** 总额展示文本。 */
	totalText: string;
}

/** 小费与 AA 推算（纯函数）。 */
export function tipReport(bill: number, tipRate: number | undefined, people: number): TipReport | null {
	if (typeof bill !== "number" || !(bill > 0)) return null;
	if (tipRate !== undefined && (typeof tipRate !== "number" || !(tipRate >= 0) || tipRate > 1)) return null;
	if (typeof people !== "number" || !Number.isInteger(people) || people <= 0 || people > 30) return null;
	const rate = tipRate ?? 0;
	const tip = round2(bill * rate);
	const total = round2(bill + tip);
	// 每人向上取整到分：AA 不找零，多出的零头记给发起人。
	// 先把总额 snap 到整数分——total*100 会因浮点溢出到 110.000…01，直接 ceil 会多收一分
	const perPerson = Math.ceil(Math.round(total * 100) / people) / 100;
	return {
		tip,
		total,
		perPerson,
		roundUp: round2(perPerson * people - total),
		perPersonText: moneyText(perPerson),
		totalText: moneyText(total),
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

export function TipCard(props: TipCardProps) {
	const currency = props.currency ?? "¥";
	const r = tipReport(props.bill, props.tipRate, props.people);
	const ratePct = (props.tipRate ?? 0) * 100;
	const rateText = ratePct === 0 ? "不给小费" : `${Number.isInteger(ratePct) ? ratePct : ratePct.toFixed(1)}% 小费`;
	return (
		<View
			testID={props.testID ?? "tip-card"}
			role="group"
			accessibilityLabel={`账单 ${currency}${props.bill}，${rateText}，${props.people} 人，每人 ${r?.perPersonText ?? "—"}`}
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
					<Icons name="hand-coins" size={18} color={T.accentSoftFg} />
				</View>
				<View style={{ flex: 1, minWidth: 0 }}>
					<Text style={{ fontSize: 15, lineHeight: 20, fontWeight: "600", numberOfLines: 1, color: T.foreground }}>
						{props.title ?? "AA 分摊"}
					</Text>
					<Text style={{ ...NUM, fontSize: 11, lineHeight: 15, color: T.muted, numberOfLines: 1 }}>
						{`${currency}${moneyText(props.bill)} · ${rateText} · ${props.people} 人`}
					</Text>
				</View>
			</View>

			{/* 主行：每人应付 */}
			<View style={{ paddingHorizontal: 16, paddingTop: 12 }}>
				<View
					style={{
						borderRadius: 14,
						paddingHorizontal: 14,
						paddingVertical: 12,
						backgroundColor: T.accentSoft,
					}}
				>
					<Text style={{ fontSize: 11, lineHeight: 15, color: T.accentSoftFg }}>每人付</Text>
					<View style={{ flexDirection: "row", alignItems: "baseline", gap: 4 }}>
						<Text style={{ fontSize: 15, lineHeight: 20, color: T.accentSoftFg }}>{currency}</Text>
						<Text style={{ ...NUM, fontSize: 34, lineHeight: 40, fontWeight: "700", color: T.accentSoftFg }}>
							{r?.perPersonText ?? "—"}
						</Text>
					</View>
				</View>
			</View>

			{/* 明细：小费 / 总额 / 多收零头 */}
			<View style={{ paddingHorizontal: 16, paddingTop: 12, gap: 6 }}>
				<View style={{ flexDirection: "row", gap: 8 }}>
					<View style={{ flex: 1, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 9, backgroundColor: T.surfaceSecondary }}>
						<Text style={{ fontSize: 11, lineHeight: 15, color: T.muted }}>小费</Text>
						<Text style={{ ...NUM, fontSize: 17, lineHeight: 22, fontWeight: "700", color: T.foreground }}>
							{`${currency}${r ? moneyText(r.tip) : "—"}`}
						</Text>
					</View>
					<View style={{ flex: 1, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 9, backgroundColor: T.surfaceSecondary }}>
						<Text style={{ fontSize: 11, lineHeight: 15, color: T.muted }}>含小费总额</Text>
						<Text style={{ ...NUM, fontSize: 17, lineHeight: 22, fontWeight: "700", color: T.foreground }}>
							{`${currency}${r?.totalText ?? "—"}`}
						</Text>
					</View>
				</View>
				<If when={!!r && r.roundUp > 0}>
					<View style={{ borderRadius: 12, paddingHorizontal: 12, paddingVertical: 7, backgroundColor: T.surfaceSecondary, flexDirection: "row", alignItems: "center", gap: 8 }}>
						<Text style={{ fontSize: 13, lineHeight: 18, color: T.muted, flex: 1, minWidth: 0 }}>
							按人头凑整多收
						</Text>
						<Text style={{ ...NUM, fontSize: 13, lineHeight: 18, fontWeight: "600", color: T.foreground, flexShrink: 0 }}>
							{`${currency}${r ? moneyText(r.roundUp) : "—"}`}
						</Text>
					</View>
				</If>
			</View>

			{/* 脚：口径说明 */}
			<If when={!!props.note} else={<View style={{ height: 16 }} />}>
				<View style={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: 16 }}>
					<View style={{ height: 1, marginBottom: 10, backgroundColor: T.surfaceSeparator }} />
					<View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
						<Icons name="hand-coins" size={11} color={T.muted} />
						<Text style={{ fontSize: 11, lineHeight: 15, color: T.muted, flex: 1, minWidth: 0, numberOfLines: 2 }}>
							{props.note}
						</Text>
					</View>
				</View>
			</If>
		</View>
	);
}
