// LoanCard —— 房贷计算卡：本金 / 利率 / 年限进卡，月供与利息由界面按公式算。
//
// 数据由调用方给（任务结果里的 ```loan 围栏，见 `shared/ui/src/card-directive.ts`）：
// 本金（万元）、年利率与年限来自用户原话（真实来源，同倒数日先例）；
// **月供 / 利息 / 还款总额不进围栏**——由本组件在渲染时按等额本息 / 等额本金
// 公式确定性推算，模型不写（同打卡连续天数先例）。

import { Text, View, type TextStyle, type ViewStyle } from "nsgo";
import { Icons } from "../Icons";
import { T } from "./kit";
import { isMediumWidget, widgetFrameStyle, type WidgetSizeInput } from "./kit-widget";

export type LoanMethod = "equal_payment" | "equal_principal";

export interface LoanCardProps {
	/** 卡片标题（「首套房」）。 */
	title?: string;
	/** 贷款本金，单位万元（120 = 120 万）。 */
	principal: number;
	/** 年利率，百分数（3.6 = 3.6%）。 */
	rate: number;
	/** 贷款年限，整数 1–50。 */
	years: number;
	/** 还款方式（缺省等额本息）。 */
	method?: LoanMethod;
	/** 脚注备注。 */
	note?: string;
	/** 卡片尺寸：small（300×300）/ medium（600×300）。 */
	size?: WidgetSizeInput;
	width?: number;
	testID?: string;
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

const VALUE_NUM: TextStyle = {
	fontSize: 30,
	lineHeight: 38,
	fontWeight: "700",
	fontVariant: ["tabular-nums"],
	letterSpacing: -0.5,
};

const LABEL: TextStyle = {
	fontSize: 12.5,
	lineHeight: 17,
	fontWeight: "600",
	color: T.foreground,
};

const round2 = (n: number) => Math.round(n * 100) / 100;

/** 金额显示：千分位，整数去尾、小数留 2 位。 */
function money(n: number): string {
	const fixed = Number.isInteger(n) ? `${n}` : n.toFixed(2);
	const [int, dec] = fixed.split(".");
	const grouped = int.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
	return dec ? `${grouped}.${dec}` : grouped;
}

/** 月供 / 利息推算（纯函数，复制文本与测试共用）。
 *  principal 单位万元、rate 是年利率百分数、years 整数年。 */
export function loanPayment(
	principal: number,
	rate: number,
	years: number,
	method: LoanMethod,
): { monthly?: number; firstMonth?: number; lastMonth?: number; interest: number; total: number } {
	const p = principal * 10000;
	const r = rate / 100 / 12;
	const n = years * 12;
	if (method === "equal_principal") {
		// 等额本金：每月还固定本金，利息按剩余本金计——首月最多、逐月递减。
		const mp = p / n;
		const interest = (p * r * (n + 1)) / 2;
		return {
			firstMonth: round2(mp + p * r),
			lastMonth: round2(mp * (1 + r)),
			interest: round2(interest),
			total: round2(p + interest),
		};
	}
	// 等额本息：固定月供 m = P·r·(1+r)^n / ((1+r)^n − 1)。
	const pow = Math.pow(1 + r, n);
	const monthly = (p * r * pow) / (pow - 1);
	const total = monthly * n;
	return { monthly: round2(monthly), interest: round2(total - p), total: round2(total) };
}

const METHOD_LABEL: Record<LoanMethod, string> = {
	equal_payment: "等额本息",
	equal_principal: "等额本金",
};

export function LoanCard(props: LoanCardProps) {
	const method = props.method ?? "equal_payment";
	const pay = loanPayment(props.principal, props.rate, props.years, method);
	return (
		<View
			testID={props.testID ?? "loan-card"}
			role="group"
			accessibilityLabel={`房贷计算 ${props.title ?? ""}，本金 ${props.principal} 万，年利率 ${props.rate}%，${props.years} 年，${METHOD_LABEL[method]}`}
			style={{
				...CARD,
				...widgetFrameStyle(props.size, props.width),
				backgroundColor: T.surface,
				boxShadow:
					"0 0 0 1px rgba(0,0,0,0.04), 0 8px 32px -4px rgba(0,0,0,0.06), 0 1px 3px 0 rgba(0,0,0,0.04)",
			}}
		>
			{/* 头：标题 + 方式角标 */}
			<View style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 16, paddingTop: 16, paddingBottom: 4 }}>
				<View style={{ width: 34, height: 34, borderRadius: 11, alignItems: "center", justifyContent: "center", backgroundColor: T.accentSoft }}>
					<Icons name="landmark" size={18} color={T.accentSoftFg} />
				</View>
				<View style={{ flex: 1, minWidth: 0 }}>
					<Text style={{ fontSize: 15, lineHeight: 20, fontWeight: "600", numberOfLines: 1, color: T.foreground }}>
						{props.title ?? "房贷计算"}
					</Text>
					<Text style={{ fontSize: 11.5, lineHeight: 16, fontVariant: ["tabular-nums"], numberOfLines: 1, color: T.muted }}>
						{`${props.years} 年 ${props.years * 12} 期`}
					</Text>
				</View>
				<View style={{ paddingHorizontal: 9, paddingVertical: 4, borderRadius: 999, backgroundColor: T.accentSoft, flexShrink: 0 }}>
					<Text style={{ fontSize: 11, lineHeight: 15, fontWeight: "600", color: T.accentSoftFg }}>
						{METHOD_LABEL[method]}
					</Text>
				</View>
			</View>

			{/* 主数字：月供（等额本金给首末两档） */}
			<View style={{ alignItems: "center", paddingHorizontal: 16, paddingTop: 8, paddingBottom: 4, gap: 2 }}>
				<If when={pay.monthly !== undefined}>
					<Text style={{ ...VALUE_NUM, color: T.foreground }}>
						{money(pay.monthly!)}
						<Text style={{ ...VALUE_NUM, fontSize: 15, lineHeight: 24, fontWeight: "600", color: T.muted }}> 元/月</Text>
					</Text>
					<Text style={{ fontSize: 11.5, lineHeight: 16, color: T.muted }}>每月固定月供</Text>
				</If>
				<If when={pay.firstMonth !== undefined}>
					<Text style={{ ...VALUE_NUM, color: T.foreground }}>
						{money(pay.firstMonth!)}
						<Text style={{ ...VALUE_NUM, fontSize: 15, lineHeight: 24, fontWeight: "600", color: T.muted }}> 元/月</Text>
					</Text>
					<Text style={{ fontSize: 11.5, lineHeight: 16, color: T.muted }}>{`首月最多 · 末月约 ${money(pay.lastMonth ?? 0)} 元`}</Text>
				</If>
			</View>

			{/* 明细：本金 / 利率 / 利息 / 总额 */}
			<View style={{ paddingHorizontal: 16, paddingTop: 10, gap: 6 }}>
				<View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
					<Text style={{ ...LABEL, color: T.muted, flex: 1, minWidth: 0 }}>贷款本金</Text>
					<Text style={{ ...NUM, fontSize: 13, lineHeight: 18, fontWeight: "700", color: T.foreground, flexShrink: 0 }}>{`${props.principal} 万`}</Text>
				</View>
				<View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
					<Text style={{ ...LABEL, color: T.muted, flex: 1, minWidth: 0 }}>年利率</Text>
					<Text style={{ ...NUM, fontSize: 13, lineHeight: 18, fontWeight: "700", color: T.foreground, flexShrink: 0 }}>{`${props.rate}%`}</Text>
				</View>
				<View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
					<Text style={{ ...LABEL, color: T.muted, flex: 1, minWidth: 0 }}>利息合计</Text>
					<Text style={{ ...NUM, fontSize: 13, lineHeight: 18, fontWeight: "700", color: T.foreground, flexShrink: 0 }}>{`${money(pay.interest)} 元`}</Text>
				</View>
				<View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
					<Text style={{ ...LABEL, color: T.muted, flex: 1, minWidth: 0 }}>还款总额</Text>
					<Text style={{ ...NUM, fontSize: 13, lineHeight: 18, fontWeight: "700", color: T.foreground, flexShrink: 0 }}>{`${money(pay.total)} 元`}</Text>
				</View>
			</View>

			{/* 脚：口径说明 */}
			<If when={!!props.note} else={<View style={{ height: 16 }} />}>
				<View style={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: 16 }}>
					<View style={{ height: 1, marginBottom: 10, backgroundColor: T.surfaceSeparator }} />
					<View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
						<Icons name="percent" size={11} color={T.muted} />
						<Text style={{ fontSize: 11, lineHeight: 15, color: T.muted, flex: 1, minWidth: 0, numberOfLines: 1 }}>
							{props.note}
						</Text>
					</View>
				</View>
			</If>
		</View>
	);
}
