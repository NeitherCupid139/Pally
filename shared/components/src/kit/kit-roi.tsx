// RoiCard —— 回本与回报卡：由 WaveCard 波形曲线原型派生（累计收益曲线 + 投入回本虚线）。
//
// 数据由调用方给（任务结果里的 ```roi 围栏，见 `shared/ui/src/card-directive.ts`）：
// 投入与每月净收益进围栏，**回本月份与 1/2/3 年回报率由本组件线性推算**。

import { WaveCard } from "./kit-wave";
import type { WidgetSizeInput } from "./kit-widget";

export interface RoiCardProps {
	title?: string;
	invest: number;
	monthlyProfit: number;
	currency?: string;
	note?: string;
	size?: WidgetSizeInput;
	width?: number;
	testID?: string;
}

const round1 = (n: number) => Math.round(n * 10) / 10;
const round2 = (n: number) => Math.round(n * 100) / 100;

function moneyText(n: number): string {
	const r = round2(n);
	const fixed = Number.isInteger(r) ? `${r}` : r.toFixed(2);
	const [int, dec] = fixed.split(".");
	const grouped = int!.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
	return dec ? `${grouped}.${dec}` : grouped;
}

export interface RoiMilestone {
	years: number;
	profit: number;
	roiPct: number;
}

export interface RoiReport {
	paybackMonths: number;
	paybackText: string;
	milestones: RoiMilestone[];
}

/** 回本推算（纯函数，复制文本与测试共用）。 */
export function roiReport(invest: number, monthlyProfit: number): RoiReport | null {
	if (typeof invest !== "number" || !(invest >= 1) || invest > 1_000_000_000) return null;
	if (typeof monthlyProfit !== "number" || !(monthlyProfit > 0) || monthlyProfit > 1_000_000_000) return null;
	const months = invest / monthlyProfit;
	const paybackText =
		months < 1 ? "不到 1 个月" : months >= 120 ? "10 年以上" : `${round1(months)} 个月`;
	const milestones: RoiMilestone[] = [1, 2, 3].map((years) => {
		const profit = monthlyProfit * 12 * years;
		return { years, profit, roiPct: round1(((profit - invest) / invest) * 100) };
	});
	return { paybackMonths: round1(months), paybackText, milestones };
}

export function RoiCard(props: RoiCardProps) {
	const currency = props.currency ?? "¥";
	const r = roiReport(props.invest, props.monthlyProfit);
	const horizonMonths = 36;
	const maxProfit = Math.max(props.invest * 1.15, props.monthlyProfit * horizonMonths, 1);
	const steps = 18;
	const points: number[] = [];
	for (let s = 0; s <= steps; s++) {
		const m = (horizonMonths * s) / steps;
		points.push((props.monthlyProfit * m) / maxProfit);
	}
	const breakEvenLine = props.invest / maxProfit;
	const breakIdx = r ? Math.min(steps, Math.round((r.paybackMonths / horizonMonths) * steps)) : steps;
	const y3 = r?.milestones[2];

	return (
		<WaveCard
			testID={props.testID ?? "roi-card"}
			size={props.size}
			width={props.width}
			title={props.title ?? "回本估算"}
			badgeText={y3 ? `3年 ${y3.roiPct >= 0 ? "+" : ""}${y3.roiPct}%` : "—"}
			valueText={r ? r.paybackText : "—"}
			subtitle={`投入 ${currency}${moneyText(props.invest)} · 虚线为回本线`}
			points={points}
			color={y3 && y3.roiPct >= 0 ? "#16A34A" : "#EA580C"}
			refLine={breakEvenLine}
			highlightIndex={breakIdx}
			accessibilityLabel={
				r
					? `投入 ${moneyText(props.invest)} 元，每月净赚 ${moneyText(props.monthlyProfit)} 元，约 ${r.paybackText}回本`
					: "投入或月净收益不符合范围"
			}
			metrics={
				r
					? r.milestones.map((m) => ({
							label: `${m.years} 年回报`,
							value: `${m.roiPct >= 0 ? "+" : ""}${m.roiPct}%`,
						}))
					: []
			}
		/>
	);
}
