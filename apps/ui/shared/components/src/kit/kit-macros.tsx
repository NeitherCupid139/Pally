// MacrosCard —— 宏量营养素卡：由 RingCard 环形占比原型派生。
//
// 数据由调用方给（任务结果里的 ```macros 围栏，见 `shared/ui/src/card-directive.ts`）：
// 每日热量、体重与目标来自用户原话；**克数与占比不进围栏**——本组件在渲染时算。

import { RingCard } from "./kit-ring";
import type { WidgetSizeInput } from "./kit-widget";

export type MacroGoal = "cut" | "maintain" | "bulk";

export interface MacrosCardProps {
	/** 标题（「减脂期的一天」）。 */
	title?: string;
	/** 每日总热量（kcal，500–10000）。 */
	kcal: number;
	/** 体重（kg，20–300）。 */
	weightKg: number;
	/** 目标（缺省维持）。 */
	goal?: MacroGoal;
	/** 脚注备注。 */
	note?: string;
	/** 卡片尺寸：small（300×300）/ medium（600×300）。 */
	size?: WidgetSizeInput;
	width?: number;
	testID?: string;
}

export const MACRO_GOAL_LABEL: Record<MacroGoal, string> = {
	cut: "减脂",
	maintain: "维持",
	bulk: "增肌",
};

const PROTEIN_PER_KG: Record<MacroGoal, number> = {
	cut: 2.0,
	maintain: 1.6,
	bulk: 1.8,
};

const round1 = (n: number) => Math.round(n * 10) / 10;

export interface MacroLine {
	name: string;
	grams: number;
	kcal: number;
	pct: number;
}

export interface MacroReport {
	protein: MacroLine;
	fat: MacroLine;
	carb: MacroLine;
	proteinPerKg: number;
}

/** 宏量分配（纯函数，复制文本与测试共用）。 */
export function macroReport(kcal: number, weightKg: number, goal: MacroGoal): MacroReport | null {
	if (typeof kcal !== "number" || !(kcal >= 500) || kcal > 10000) return null;
	if (typeof weightKg !== "number" || !(weightKg >= 20) || weightKg > 300) return null;
	const perKg = PROTEIN_PER_KG[goal];
	if (perKg === undefined) return null;
	const proteinG = weightKg * perKg;
	const proteinKcal = proteinG * 4;
	const fatKcal = kcal * 0.25;
	const fatG = fatKcal / 9;
	const carbKcal = kcal - proteinKcal - fatKcal;
	if (carbKcal <= 0) return null;
	const carbG = carbKcal / 4;
	const pctP = Math.round((proteinKcal / kcal) * 100);
	const pctF = Math.round((fatKcal / kcal) * 100);
	const pctC = 100 - pctP - pctF;
	return {
		protein: { name: "蛋白质", grams: round1(proteinG), kcal: Math.round(proteinKcal), pct: pctP },
		fat: { name: "脂肪", grams: round1(fatG), kcal: Math.round(fatKcal), pct: pctF },
		carb: { name: "碳水", grams: round1(carbG), kcal: Math.round(carbKcal), pct: pctC },
		proteinPerKg: perKg,
	};
}

export function MacrosCard(props: MacrosCardProps) {
	const goal = props.goal ?? "maintain";
	const r = macroReport(props.kcal, props.weightKg, goal);
	const goalColor = goal === "cut" ? "#F59E0B" : goal === "bulk" ? "#16A34A" : "#0485F7";

	return (
		<RingCard
			testID={props.testID ?? "macros-card"}
			size={props.size}
			width={props.width}
			title={props.title ?? "宏量分配"}
			badgeText={MACRO_GOAL_LABEL[goal]}
			badgeColor={goalColor}
			centerValue={`${props.kcal}`}
			centerLabel="千卡 / 天"
			note={props.note ?? `${props.weightKg} kg · 蛋白 ${r?.proteinPerKg ?? "—"} g/kg`}
			accessibilityLabel={
				r
					? `${props.kcal} 千卡按${MACRO_GOAL_LABEL[goal]}分：蛋白 ${r.protein.grams} 克、脂肪 ${r.fat.grams} 克、碳水 ${r.carb.grams} 克`
					: "这些数值算不出合理的宏量分配"
			}
			slices={
				r
					? [
							{ label: "蛋白质", value: r.protein.kcal, color: "#0485F7", display: `${r.protein.grams} g`, sub: `${r.protein.kcal} 千卡 · ${r.protein.pct}%` },
							{ label: "脂肪", value: r.fat.kcal, color: "#F59E0B", display: `${r.fat.grams} g`, sub: `${r.fat.kcal} 千卡 · ${r.fat.pct}%` },
							{ label: "碳水", value: r.carb.kcal, color: "#16A34A", display: `${r.carb.grams} g`, sub: `${r.carb.kcal} 千卡 · ${r.carb.pct}%` },
						]
					: []
			}
		/>
	);
}
