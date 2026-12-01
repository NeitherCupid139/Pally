// SalaryCard —— 税后工资卡：由 RingCard 环形构成原型派生。
//
// 数据由调用方给（任务结果里的 ```salary 围栏，见 `shared/ui/src/card-directive.ts`）：
// 税前 / 五险一金 / 专项附加来自用户原话；**税额与到手不进围栏**——本组件按内置税率表算。

import { RingCard } from "./kit-ring";
import type { WidgetSizeInput } from "./kit-widget";

const BRACKETS: { cap: number; rate: number; quick: number }[] = [
	{ cap: 3000, rate: 0.03, quick: 0 },
	{ cap: 12000, rate: 0.1, quick: 210 },
	{ cap: 25000, rate: 0.2, quick: 1410 },
	{ cap: 35000, rate: 0.25, quick: 2660 },
	{ cap: 55000, rate: 0.3, quick: 4410 },
	{ cap: 80000, rate: 0.35, quick: 7160 },
	{ cap: Infinity, rate: 0.45, quick: 15160 },
];

export const SALARY_THRESHOLD = 5000;

export interface SalaryCardProps {
	title?: string;
	gross: number;
	social?: number;
	special?: number;
	currency?: string;
	note?: string;
	size?: WidgetSizeInput;
	width?: number;
	testID?: string;
}

export interface SalaryReport {
	taxable: number;
	tax: number;
	net: number;
	rate: number;
	quick: number;
	effectivePct: number;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/** 个税推算（纯函数）：应纳税所得额、税额、到手、税率档与速算扣除数。 */
export function salaryReport(gross: number, social = 0, special = 0): SalaryReport | null {
	if (!(gross > 0) || !(social >= 0) || !(special >= 0)) return null;
	const taxable = Math.max(0, gross - SALARY_THRESHOLD - social - special);
	const bracket = BRACKETS.find((b) => taxable <= b.cap) ?? BRACKETS[BRACKETS.length - 1]!;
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

/** 金额展示：整数不带小数、小数留到去掉尾零为止。 */
export function moneyText(n: number): string {
	const r = round2(n);
	return Number.isInteger(r) ? String(r) : String(r).replace(/0$/, "");
}

function fmtGrouped(n: number): string {
	const [int, dec] = moneyText(n).split(".");
	const grouped = int.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
	return dec ? `${grouped}.${dec}` : grouped;
}

export function SalaryCard(props: SalaryCardProps) {
	const currency = props.currency ?? "¥";
	const social = props.social ?? 0;
	const special = props.special ?? 0;
	const r = salaryReport(props.gross, social, special);

	return (
		<RingCard
			testID={props.testID ?? "salary-card"}
			size={props.size}
			width={props.width}
			title={props.title ?? "税后工资"}
			badgeText={r ? `税率 ${Math.round(r.rate * 100)}%` : "—"}
			badgeColor="#16A34A"
			centerValue={`${currency}${r ? fmtGrouped(r.net) : "0"}`}
			centerLabel="每月到手"
			note={props.note ?? `税前 ${currency}${fmtGrouped(props.gross)} · 实际税负 ${r?.effectivePct ?? 0}%`}
			accessibilityLabel={`税前 ${props.gross} 元，个人所得税 ${r?.tax ?? 0} 元，税后到手 ${r?.net ?? 0} 元`}
			slices={
				r
					? [
							{ label: "税后到手", value: r.net, color: "#16A34A", display: `${currency}${fmtGrouped(r.net)}`, sub: `占税前 ${Math.round((r.net / props.gross) * 100)}%` },
							{ label: "五险一金", value: social, color: "#0485F7", display: `${currency}${fmtGrouped(social)}`, sub: special > 0 ? `专项附加 ${currency}${fmtGrouped(special)}` : "个人缴纳" },
							{ label: "个人所得税", value: r.tax, color: "#F59E0B", display: `${currency}${fmtGrouped(r.tax)}`, sub: `应税额 ${currency}${fmtGrouped(r.taxable)}` },
						]
					: []
			}
		/>
	);
}
