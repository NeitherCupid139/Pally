// MacrosCard —— 宏量营养素卡：一天的热量该怎么分给蛋白 / 脂肪 / 碳水。
//
// 数据由调用方给（任务结果里的 ```macros 围栏，见 `shared/ui/src/card-directive.ts`）：
// 每日热量、体重与目标（减脂 / 维持 / 增肌）来自用户原话；**克数与占比不进围栏**
// ——本组件在渲染时算，模型不写「蛋白 140 克」。
//
// 口径：蛋白按体重给（减脂 2.0 / 维持 1.6 / 增肌 1.8 g/kg），脂肪取总热量的
// 25%，剩下的给碳水（1 g 蛋白 / 碳水 = 4 kcal，1 g 脂肪 = 9 kcal）。
// 热量太低、扣完蛋白与脂肪后碳水为负 → 整卡拒绝（这种参数算不出合理分配）。

import { Text, View, type TextStyle, type ViewStyle } from "nsh";
import { Icons } from "../Icons";
import { T } from "./kit";
import { isMediumWidget, widgetFrameStyle, type WidgetSizeInput } from "./kit-widget";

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
	/** 名称（蛋白质 / 脂肪 / 碳水）。 */
	name: string;
	/** 克数（保留一位小数）。 */
	grams: number;
	/** 热量（kcal）。 */
	kcal: number;
	/** 占总热量的百分比（整数）。 */
	pct: number;
}

export interface MacroReport {
	/** 蛋白质。 */
	protein: MacroLine;
	/** 脂肪。 */
	fat: MacroLine;
	/** 碳水。 */
	carb: MacroLine;
	/** 蛋白 g/kg 口径。 */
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
	// 碳水占比用 100 减前两项：三个整数加起来正好 100，不会出现 99 / 101。
	const pctC = 100 - pctP - pctF;
	return {
		protein: { name: "蛋白质", grams: round1(proteinG), kcal: Math.round(proteinKcal), pct: pctP },
		fat: { name: "脂肪", grams: round1(fatG), kcal: Math.round(fatKcal), pct: pctF },
		carb: { name: "碳水", grams: round1(carbG), kcal: Math.round(carbKcal), pct: pctC },
		proteinPerKg: perKg,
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

const COLORS = {
	protein: "#0485f7",
	fat: "#f5a524",
	carb: "#17c964",
} as const;

export function MacrosCard(props: MacrosCardProps) {
	const goal = props.goal ?? "maintain";
	const r = macroReport(props.kcal, props.weightKg, goal);
	const lines: MacroLine[] = r ? [r.protein, r.fat, r.carb] : [];
	const colorOf = (name: string) =>
		name === "蛋白质" ? COLORS.protein : name === "脂肪" ? COLORS.fat : COLORS.carb;
	return (
		<View
			testID={props.testID ?? "macros-card"}
			role="group"
			accessibilityLabel={
				r
					? `${props.kcal} 千卡按${MACRO_GOAL_LABEL[goal]}分：蛋白 ${r.protein.grams} 克、脂肪 ${r.fat.grams} 克、碳水 ${r.carb.grams} 克`
					: "这些数值算不出合理的宏量分配"
			}
			style={{
				...CARD,
				...widgetFrameStyle(props.size, props.width),
				backgroundColor: T.surface,
				boxShadow:
					"0 0 0 1px rgba(0,0,0,0.04), 0 8px 32px -4px rgba(0,0,0,0.06), 0 1px 3px 0 rgba(0,0,0,0.04)",
			}}
		>
			{/* 头：标题 + 口径 */}
			<View style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 16, paddingTop: 16, paddingBottom: 4 }}>
				<View style={{ width: 34, height: 34, borderRadius: 11, alignItems: "center", justifyContent: "center", backgroundColor: T.accentSoft }}>
					<Icons name="salad" size={18} color={T.accentSoftFg} />
				</View>
				<View style={{ flex: 1, minWidth: 0 }}>
					<Text style={{ fontSize: 15, lineHeight: 20, fontWeight: "600", numberOfLines: 1, color: T.foreground }}>
						{props.title ?? "宏量分配"}
					</Text>
					<Text style={{ ...NUM, fontSize: 11, lineHeight: 15, color: T.muted, numberOfLines: 1 }}>
						{`${MACRO_GOAL_LABEL[goal]} · ${props.kcal} 千卡 · ${props.weightKg} kg · 蛋白 ${r?.proteinPerKg ?? "—"} g/kg`}
					</Text>
				</View>
			</View>

			{/* 占比条 */}
			<View style={{ paddingHorizontal: 16, paddingTop: 12 }}>
				<View style={{ flexDirection: "row", height: 12, borderRadius: 6, overflow: "hidden", backgroundColor: T.surfaceSecondary }}>
					{r ? (
						<>
							<View style={{ width: `${r.protein.pct}%`, backgroundColor: COLORS.protein }} />
							<View style={{ width: `${r.fat.pct}%`, backgroundColor: COLORS.fat }} />
							<View style={{ width: `${r.carb.pct}%`, backgroundColor: COLORS.carb }} />
						</>
					) : null}
				</View>
				<View style={{ flexDirection: "row", alignItems: "baseline", gap: 6, paddingTop: 10 }}>
					<Text style={{ ...NUM, fontSize: 34, lineHeight: 40, fontWeight: "700", color: T.foreground }}>{props.kcal}</Text>
					<Text style={{ fontSize: 13, lineHeight: 18, color: T.muted }}>千卡 / 天</Text>
				</View>
			</View>

			{/* 明细：三行克数与热量 */}
			<View style={{ paddingHorizontal: 16, paddingTop: 4, gap: 2 }}>
				<Each of={lines} key={(line) => line.name}>
					{(line) => (
						<View style={{ flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 6 }}>
							<View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: colorOf(line().name) }} />
							<Text style={{ flex: 1, minWidth: 0, fontSize: 12.5, lineHeight: 17, color: T.foreground }}>{line().name}</Text>
							<Text style={{ ...NUM, fontSize: 13, lineHeight: 17, fontWeight: "600", color: T.foreground }}>
								{`${line().grams} g`}
							</Text>
							<Text style={{ ...NUM, width: 62, textAlign: "right", fontSize: 11, lineHeight: 15, color: T.muted }}>
								{`${line().kcal} 千卡`}
							</Text>
							<Text style={{ ...NUM, width: 38, textAlign: "right", fontSize: 11, lineHeight: 15, color: T.muted }}>
								{`${line().pct}%`}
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
						<Icons name="salad" size={11} color={T.muted} />
						<Text style={{ fontSize: 11, lineHeight: 15, color: T.muted, flex: 1, minWidth: 0, numberOfLines: 3 }}>
							{props.note}
						</Text>
					</View>
				</View>
			</If>
		</View>
	);
}