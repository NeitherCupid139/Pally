// SavingsCard —— 复利储蓄卡：由 WaveCard 波形曲线原型派生（月复利资产增长曲线）。
//
// 数据由调用方给（任务结果里的 ```savings 围栏，见 `shared/ui/src/card-directive.ts`）：
// 本金 / 月存 / 年利率 / 年限进围栏，**未来价值与利息由 UI 按月复利推算**。

import { WaveCard } from "./kit-wave";
import type { WidgetSizeInput } from "./kit-widget";

export interface SavingsCardProps {
	title?: string;
	principal: number;
	monthly: number;
	rate: number;
	years: number;
	currency?: string;
	note?: string;
	size?: WidgetSizeInput;
	width?: number;
	testID?: string;
}

export interface SavingsTotals {
	future: number;
	putIn: number;
	interest: number;
	principalShare: number;
}

function money(n: number): string {
	const rounded = Math.round(n * 100) / 100;
	const fixed = Number.isInteger(rounded) ? `${rounded}` : rounded.toFixed(2);
	const [int, dec] = fixed.split(".");
	const grouped = int.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
	return dec ? `${grouped}.${dec}` : grouped;
}

/** 月复利推算（月末存入口径）：导出给转写层共用，界面与复制文本同一数字。 */
export function savingsTotals(principal: number, monthly: number, rate: number, years: number): SavingsTotals {
	const i = rate / 100 / 12;
	const n = years * 12;
	const growth = i === 0 ? 1 : Math.pow(1 + i, n);
	const future = Math.round((principal * growth + (i === 0 ? monthly * n : monthly * ((growth - 1) / i))) * 100) / 100;
	const putIn = Math.round((principal + monthly * n) * 100) / 100;
	const interest = Math.round((future - putIn) * 100) / 100;
	const share = future > 0 ? Math.round((Math.min(putIn, future) / future) * 100) : 100;
	return { future, putIn, interest, principalShare: Math.max(0, Math.min(100, share)) };
}

export function SavingsCard(props: SavingsCardProps) {
	const cur = props.currency ?? "";
	const totals = savingsTotals(props.principal, props.monthly, props.rate, props.years);
	const steps = Math.max(8, Math.min(24, props.years * 2));
	const raw: number[] = [];
	for (let s = 0; s <= steps; s++) {
		const y = (props.years * s) / steps;
		const i = props.rate / 100 / 12;
		const m = y * 12;
		const g = i === 0 ? 1 : Math.pow(1 + i, m);
		raw.push(props.principal * g + (i === 0 ? props.monthly * m : props.monthly * ((g - 1) / i)));
	}
	const maxVal = Math.max(1, totals.future);
	const points = raw.map((v) => v / maxVal);
	const refLine = totals.putIn / maxVal;

	return (
		<WaveCard
			testID={props.testID ?? "savings-card"}
			size={props.size}
			width={props.width}
			title={props.title ?? "储蓄计划"}
			badgeText={`${props.rate}%/年`}
			valueText={`${cur}${money(totals.future)}`}
			subtitle={`${props.years} 年月复利 · 虚线为累计投入`}
			points={points}
			color="#16A34A"
			refLine={refLine}
			accessibilityLabel={`储蓄 ${props.title ?? ""}，未来价值与利息由界面按月复利推算`}
			metrics={[
				{ label: "累计投入", value: `${cur}${money(totals.putIn)}` },
				{ label: "复利利息", value: `${cur}${money(totals.interest)}` },
				{ label: "利息占比", value: `${100 - totals.principalShare}%` },
			]}
		/>
	);
}
