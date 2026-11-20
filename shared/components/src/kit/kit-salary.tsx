// SalaryCard —— 税后工资卡：税前月薪扣完五险一金与个税，到手多少。
//
// 数据由调用方给（任务结果里的 ```salary 围栏，见 `shared/ui/src/card-directive.ts`）：
// 税前 / 五险一金 / 专项附加都来自用户原话；**税额与到手不进围栏**——本组件在
// 渲染时按内置税率表算，模型不写「到手 2 万」。
//
// 口径：起征点 5000 元/月；税率表与速算扣除数是按月换算的法定七档（内置常量，
// 模型无从编造）；实际工资采用累计预扣法逐月递增，这里是单月简化口径，脚注明示。

import { Text, View, type TextStyle, type ViewStyle } from "nsh";
import { Icons } from "../Icons";
import { T } from "./kit";
import { isMediumWidget, widgetFrameStyle, type WidgetSizeInput } from "./kit-widget";

/** 月度税率表：应纳税所得额上限、税率、速算扣除数（按月换算的法定七档）。 */
const BRACKETS: { cap: number; rate: number; quick: number }[] = [
	{ cap: 3000, rate: 0.03, quick: 0 },
	{ cap: 12000, rate: 0.1, quick: 210 },
	{ cap: 25000, rate: 0.2, quick: 1410 },
	{ cap: 35000, rate: 0.25, quick: 2660 },
	{ cap: 55000, rate: 0.3, quick: 4410 },
	{ cap: 80000, rate: 0.35, quick: 7160 },
	{ cap: Infinity, rate: 0.45, quick: 15160 },
];

/** 个税起征点（元/月）。 */
export const SALARY_THRESHOLD = 5000;

export interface SalaryCardProps {
	/** 标题（「10 月工资」）。 */
	title?: string;
	/** 税前月薪（元）。 */
	gross: number;
	/** 五险一金个人合计（元，缺省 0）。 */
	social?: number;
	/** 专项附加扣除合计（元，缺省 0）。 */
	special?: number;
	/** 币种符号（缺省 ¥）。 */
	currency?: string;
	/** 脚注备注。 */
	note?: string;
	/** 卡片尺寸：small（300×300）/ medium（600×300）。 */
	size?: WidgetSizeInput;
	width?: number;
	testID?: string;
}

/** 税后结果（纯函数，复制文本与测试共用）。 */
export interface SalaryReport {
	/** 应纳税所得额（元）。 */
	taxable: number;
	/** 个人所得税（元，2 位小数）。 */
	tax: number;
	/** 税后到手（元，2 位小数）。 */
	net: number;
	/** 命中的税率档（如 0.2）。 */
	rate: number;
	/** 速算扣除数（元）。 */
	quick: number;
	/** 实际税率（税额 ÷ 税前，% 保留 1 位小数）。 */
	effectivePct: number;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/** 个税推算（纯函数）：应纳税所得额、税额、到手、税率档与速算扣除数。 */
export function salaryReport(gross: number, social = 0, special = 0): SalaryReport | null {
	if (!(gross > 0) || !(social >= 0) || !(special >= 0)) return null;
	const taxable = Math.max(0, gross - SALARY_THRESHOLD - social - special);
	const bracket = BRACKETS.find((b) => taxable <= b.cap) ?? BRACKETS[BRACKETS.length - 1];
	const tax = round2(Math.max(0, taxable * bracket.rate - bracket.quick));
	return {
		taxable: round2(taxable),
		tax,
		net: round2(gross - social - tax),
		rate: bracket.rate,
		quick: bracket.quick,
		effectivePct: Math.round((tax / gross) * 1000) / 10,
	};
}

/** 金额展示：整数不带小数、小数留到去掉尾零为止（3200 / 3210.5 / 194.4）。 */
export function moneyText(n: number): string {
	const r = round2(n);
	return Number.isInteger(r) ? String(r) : String(r).replace(/0$/, "");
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

export function SalaryCard(props: SalaryCardProps) {
	const currency = props.currency ?? "¥";
	const social = props.social ?? 0;
	const special = props.special ?? 0;
	const r = salaryReport(props.gross, social, special);
	return (
		<View
			testID={props.testID ?? "salary-card"}
			role="group"
			accessibilityLabel={`税前 ${props.gross} 元，个人所得税 ${r?.tax ?? 0} 元，税后到手 ${r?.net ?? 0} 元`}
			style={{
				...CARD,
				...widgetFrameStyle(props.size, props.width),
				backgroundColor: T.surface,
				boxShadow:
					"0 0 0 1px rgba(0,0,0,0.04), 0 8px 32px -4px rgba(0,0,0,0.06), 0 1px 3px 0 rgba(0,0,0,0.04)",
			}}
		>
			{/* 头：标题 + 税前与扣除 */}
			<View style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 16, paddingTop: 16, paddingBottom: 4 }}>
				<View style={{ width: 34, height: 34, borderRadius: 11, alignItems: "center", justifyContent: "center", backgroundColor: T.accentSoft }}>
					<Icons name="wallet" size={18} color={T.accentSoftFg} />
				</View>
				<View style={{ flex: 1, minWidth: 0 }}>
					<Text style={{ fontSize: 15, lineHeight: 20, fontWeight: "600", numberOfLines: 1, color: T.foreground }}>
						{props.title ?? "税后工资"}
					</Text>
					<Text style={{ ...NUM, fontSize: 11, lineHeight: 15, color: T.muted, numberOfLines: 1 }}>
						{`税前 ${currency}${moneyText(props.gross)} · 五险一金 ${currency}${moneyText(social)} · 专项附加 ${currency}${moneyText(special)}`}
					</Text>
				</View>
			</View>

			{/* 主行：到手 */}
			<View style={{ paddingHorizontal: 16, paddingTop: 12 }}>
				<View
					style={{
						borderRadius: 14,
						paddingHorizontal: 14,
						paddingVertical: 12,
						backgroundColor: T.accentSoft,
					}}
				>
					<Text style={{ fontSize: 11, lineHeight: 15, color: T.accentSoftFg }}>每月到手</Text>
					<View style={{ flexDirection: "row", alignItems: "baseline", gap: 4 }}>
						<Text style={{ fontSize: 15, lineHeight: 20, color: T.accentSoftFg }}>{currency}</Text>
						<Text style={{ ...NUM, fontSize: 34, lineHeight: 40, fontWeight: "700", color: T.accentSoftFg }}>
							{r ? moneyText(r.net) : "0"}
						</Text>
					</View>
				</View>
			</View>

			{/* 税额 / 税率档 / 应纳税所得额 */}
			<View style={{ paddingHorizontal: 16, paddingTop: 12, gap: 6 }}>
				<View style={{ flexDirection: "row", gap: 8 }}>
					<View style={{ flex: 1, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 9, backgroundColor: T.surfaceSecondary }}>
						<Text style={{ fontSize: 11, lineHeight: 15, color: T.muted }}>个人所得税</Text>
						<Text style={{ ...NUM, fontSize: 19, lineHeight: 24, fontWeight: "700", color: T.foreground }}>
							{`${currency}${r ? moneyText(r.tax) : "0"}`}
						</Text>
					</View>
					<View style={{ flex: 1, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 9, backgroundColor: T.surfaceSecondary }}>
						<Text style={{ fontSize: 11, lineHeight: 15, color: T.muted }}>税率档</Text>
						<Text style={{ ...NUM, fontSize: 19, lineHeight: 24, fontWeight: "700", color: T.foreground }}>
							{r ? `${Math.round(r.rate * 100)}%` : "—"}
						</Text>
					</View>
					<View style={{ flex: 1, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 9, backgroundColor: T.surfaceSecondary }}>
						<Text style={{ fontSize: 11, lineHeight: 15, color: T.muted }}>实际税率</Text>
						<Text style={{ ...NUM, fontSize: 19, lineHeight: 24, fontWeight: "700", color: T.foreground }}>
							{r ? `${r.effectivePct}%` : "—"}
						</Text>
					</View>
				</View>
				<View style={{ flexDirection: "row", gap: 8 }}>
					<View style={{ flex: 1, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 9, backgroundColor: T.surfaceSecondary }}>
						<Text style={{ fontSize: 11, lineHeight: 15, color: T.muted }}>应纳税所得额</Text>
						<Text style={{ ...NUM, fontSize: 19, lineHeight: 24, fontWeight: "700", color: T.foreground }}>
							{`${currency}${r ? moneyText(r.taxable) : "0"}`}
						</Text>
					</View>
					<View style={{ flex: 1, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 9, backgroundColor: T.surfaceSecondary }}>
						<Text style={{ fontSize: 11, lineHeight: 15, color: T.muted }}>速算扣除数</Text>
						<Text style={{ ...NUM, fontSize: 19, lineHeight: 24, fontWeight: "700", color: T.foreground }}>
							{`${currency}${r ? moneyText(r.quick) : "0"}`}
						</Text>
					</View>
				</View>
			</View>

			{/* 脚：口径说明 */}
			<If when={!!props.note} else={<View style={{ height: 16 }} />}>
				<View style={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: 16 }}>
					<View style={{ height: 1, marginBottom: 10, backgroundColor: T.surfaceSeparator }} />
					<View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
						<Icons name="wallet" size={11} color={T.muted} />
						<Text style={{ fontSize: 11, lineHeight: 15, color: T.muted, flex: 1, minWidth: 0, numberOfLines: 2 }}>
							{props.note}
						</Text>
					</View>
				</View>
			</If>
		</View>
	);
}
