// StepsCard —— 步数换算卡：由 RingCard 环形进度原型派生（按日行 10,000 步参照）。
//
// 数据由调用方给（任务结果里的 ```steps 围栏，见 `shared/ui/src/card-directive.ts`）：
// 步数与可选身高体重来自用户原话；**距离与热量不进围栏**——本组件在渲染时算。

import { RingCard } from "./kit-ring";
import type { WidgetSizeInput } from "./kit-widget";

export interface StepsCardProps {
	title?: string;
	steps: number;
	heightCm?: number;
	weightKg?: number;
	note?: string;
	size?: WidgetSizeInput;
	width?: number;
	testID?: string;
}

const round2 = (n: number) => Math.round(n * 100) / 100;
const round1 = (n: number) => Math.round(n * 10) / 10;

export interface StepsReport {
	strideM: number;
	km: number;
	kcal: number;
	floors: number;
	kmText: string;
	estimated: boolean;
}

/** 步数推算（纯函数）：步幅、距离、热量、楼层。 */
export function stepsReport(steps: number, heightCm?: number, weightKg?: number): StepsReport | null {
	if (typeof steps !== "number" || !Number.isInteger(steps) || steps <= 0 || steps > 200000) return null;
	if (heightCm !== undefined && (typeof heightCm !== "number" || !(heightCm >= 80) || heightCm > 250)) return null;
	if (weightKg !== undefined && (typeof weightKg !== "number" || !(weightKg >= 25) || weightKg > 300)) return null;
	const h = heightCm ?? 170;
	const w = weightKg ?? 60;
	const strideM = (h * 0.414) / 100;
	const km = (steps * strideM) / 1000;
	const kcal = Math.round(w * km * 1.036);
	const floors = Math.round((km * 1000) / 3);
	return {
		strideM: round2(strideM),
		km: round2(km),
		kcal,
		floors,
		kmText: km < 1 ? `${Math.round(km * 1000)} 米` : `${round1(km)} 公里`,
		estimated: heightCm === undefined || weightKg === undefined,
	};
}

export function StepsCard(props: StepsCardProps) {
	const r = stepsReport(props.steps, props.heightCm, props.weightKg);
	const goal = 10000;
	const pct = Math.round((props.steps / goal) * 100);
	const accent = props.steps >= goal ? "#16A34A" : "#EA580C";

	return (
		<RingCard
			testID={props.testID ?? "steps-card"}
			size={props.size}
			width={props.width}
			title={props.title ?? "步数换算"}
			badgeText={`${pct}%`}
			badgeColor={accent}
			centerValue={String(props.steps).replace(/\B(?=(\d{3})+(?!\d))/g, ",")}
			centerLabel="今日步数"
			total={goal}
			note={props.note ?? `步幅约 ${r?.strideM ?? 0} 米 · 参照 10,000 步`}
			accessibilityLabel={`${props.steps} 步约 ${r?.kmText ?? "—"}，${r?.kcal ?? 0} 千卡`}
			slices={[
				{ label: "行走距离", value: props.steps, color: accent, display: r?.kmText ?? "—", sub: `步幅 ${r?.strideM ?? 0} m` },
				{ label: "消耗热量", value: 0, color: "#F59E0B", display: `${r?.kcal ?? 0} kcal`, sub: "MET 3.5 步行估算" },
				{ label: "折合楼层", value: 0, color: "#0EA5E9", display: `${r?.floors ?? 0} 层`, sub: "按 3 米 / 层折算" },
			]}
		/>
	);
}
