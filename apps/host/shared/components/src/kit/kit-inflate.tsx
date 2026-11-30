// InflateCard —— 购买力换算卡：由 WaveCard 波形曲线原型派生（复利通胀走势 + 往后/往前切换）。
//
// 数据由调用方给（任务结果里的 ```inflate 围栏，见 `shared/ui/src/card-directive.ts`）：
// 金额 / 年通胀率 / 年限进围栏，**等价金额与购买力比例由本组件按复利算**。

import { signal } from "nsgo";
import { WaveCard } from "./kit-wave";
import type { WidgetSizeInput } from "./kit-widget";

export interface InflateCardProps {
	title?: string;
	amount: number;
	rate: number;
	years: number;
	mode?: "later" | "earlier";
	currency?: string;
	note?: string;
	size?: WidgetSizeInput;
	width?: number;
	testID?: string;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

function moneyText(n: number): string {
	const r = round2(n);
	const fixed = Number.isInteger(r) ? String(r) : r.toFixed(2).replace(/0$/, "");
	const [int, dec] = fixed.split(".");
	const grouped = int.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
	return dec ? `${grouped}.${dec}` : grouped;
}

export interface InflateReport {
	equivalent: number;
	ratio: number;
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
	const equivalent = mode === "earlier" ? round2(amount / factor) : round2(amount * factor);
	return { equivalent, ratio: round2(equivalent / amount), equivalentText: moneyText(equivalent) };
}

export function InflateCard(props: InflateCardProps) {
	const currency = props.currency ?? "¥";
	const tabIdx = signal(props.mode === "earlier" ? 1 : 0);
	const activeMode = (): "later" | "earlier" => (tabIdx() === 1 ? "earlier" : "later");
	const r = () => inflateReport(props.amount, props.rate, props.years, activeMode());
	const ratePct = props.rate * 100;
	const rateText = `${Number.isInteger(ratePct) ? ratePct : ratePct.toFixed(1)}%`;

	const steps = 20;
	const points = () => {
		const m = activeMode();
		const vals: number[] = [];
		for (let s = 0; s <= steps; s++) {
			const y = (props.years * s) / steps;
			const f = Math.pow(1 + props.rate, y);
			vals.push(m === "earlier" ? props.amount / f : props.amount * f);
		}
		const maxV = Math.max(...vals, props.amount, 1);
		return vals.map((v) => v / maxV);
	};

	return (
		<WaveCard
			testID={props.testID ?? "inflate-card"}
			size={props.size}
			width={props.width}
			title={props.title ?? "购买力换算"}
			tabs={["往后", "往前"]}
			activeTab={tabIdx}
			onTabChange={(i) => tabIdx.set(i)}
			valueText={`${currency}${r()?.equivalentText ?? "—"}`}
			subtitle={
				activeMode() === "later"
					? `${props.years} 年后等价所需 · 年通胀 ${rateText}`
					: `${props.years} 年前折合今天购买力`
			}
			points={points()}
			color={activeMode() === "later" ? "#EA580C" : "#0EA5E9"}
			refLine={props.amount / Math.max(props.amount, r()?.equivalent ?? props.amount, 1)}
			accessibilityLabel={`${currency}${moneyText(props.amount)} 按 ${rateText} 年通胀 ${props.years} 年，${activeMode() === "later" ? "相当于" : "折合今天"} ${currency}${r()?.equivalentText ?? "—"}`}
			metrics={[
				{ label: "原金额", value: `${currency}${moneyText(props.amount)}` },
				{ label: "年通胀", value: rateText },
				{ label: "比例", value: r() ? `${Math.round(r()!.ratio * 100)}%` : "—" },
			]}
		/>
	);
}
