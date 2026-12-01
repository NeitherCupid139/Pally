// DeficitCard —— 热量缺口卡：由 GaugeCard 精密弧形仪表盘原型派生。
//
// 数据由调用方给（任务结果里的 ```deficit 围栏，见 `shared/ui/src/card-directive.ts`）：
// 当前体重 / 目标体重（或想减的斤数）/ 日均缺口来自用户原话；**天数与周数不进
// 围栏**——本组件在渲染时算，支持在 Medium 档点选不同日均缺口实时联动表盘与周数。

import { Text, View, signal } from "nsgo";
import { Button } from "nsgo/base";
import { T } from "./kit";
import { FOCUS_RING, MOTION_FEEDBACK } from "./motion";
import { GaugeCard, type GaugeSegment } from "./kit-gauge";
import { WIDGET_NUM, type WidgetSizeInput } from "./kit-widget";

/** 1 kg 脂肪的通行热量折算（kcal）。 */
export const KCAL_PER_KG = 7700;

export interface DeficitCardProps {
	/** 标题（「减到 65 公斤」）。 */
	title?: string;
	/** 当前体重（kg）。 */
	nowKg: number;
	/** 目标体重（kg）。 */
	goalKg?: number;
	/** 想减的重量（kg；goalKg 没给时用这个）。 */
	loseKg?: number;
	/** 日均热量缺口（kcal，200–2000，缺省 500）。 */
	dailyDeficit?: number;
	/** 脚注备注。 */
	note?: string;
	/** 卡片尺寸：small（300×300）/ medium（600×300）。 */
	size?: WidgetSizeInput;
	width?: number;
	testID?: string;
}

export interface DeficitReport {
	/** 要减的重量（kg）。 */
	loseKg: number;
	/** 日均缺口（kcal）。 */
	dailyDeficit: number;
	/** 总缺口（kcal）。 */
	totalKcal: number;
	/** 所需天数（向上取整）。 */
	days: number;
	/** 周数（一位小数）。 */
	weeks: number;
	/** 天数展示文本。 */
	daysText: string;
}

/** 热量缺口推算（纯函数，复制文本与测试共用）。 */
export function deficitReport(
	nowKg: number,
	goalKg: number | undefined,
	loseKg: number | undefined,
	dailyDeficit?: number,
): DeficitReport | null {
	for (const w of [nowKg, goalKg]) {
		if (w !== undefined && (typeof w !== "number" || !(w >= 25) || w > 300)) return null;
	}
	if (loseKg !== undefined && (typeof loseKg !== "number" || !(loseKg > 0) || loseKg > 100)) return null;
	const deficit = dailyDeficit ?? 500;
	if (typeof deficit !== "number" || !(deficit >= 200) || deficit > 2000) return null;
	let lose: number;
	if (goalKg !== undefined) {
		lose = nowKg - goalKg;
	} else if (loseKg !== undefined) {
		lose = loseKg;
	} else {
		return null;
	}
	if (!(lose > 0) || lose > 100) return null;
	const totalKcal = lose * KCAL_PER_KG;
	const days = Math.ceil(totalKcal / deficit);
	return {
		loseKg: Math.round(lose * 10) / 10,
		dailyDeficit: deficit,
		totalKcal: Math.round(totalKcal),
		days,
		weeks: Math.round((days / 7) * 10) / 10,
		daysText: days >= 14 ? `${Math.ceil(days / 7)} 周` : `${days} 天`,
	};
}

const DEFICIT_SEGMENTS: GaugeSegment[] = [
	{ weight: 3, color: "#0EA5E9", label: "温和", range: "200–450" },
	{ weight: 4, color: "#16A34A", label: "稳健", range: "450–800" },
	{ weight: 3, color: "#F59E0B", label: "偏快", range: "800–1000" },
	{ weight: 4, color: "#EC4A4A", label: "激进", range: ">1000" },
];

const PRESETS = [300, 500, 750, 1000];

export function DeficitCard(props: DeficitCardProps) {
	const activeDeficit = signal(props.dailyDeficit ?? 500);
	const report = () => deficitReport(props.nowKg, props.goalKg, props.loseKg, activeDeficit());
	const r = report();
	const def = activeDeficit();
	const activeIndex = def < 450 ? 0 : def <= 800 ? 1 : def <= 1000 ? 2 : 3;
	const pos = Math.min(1, Math.max(0, (def - 200) / (1400 - 200)));
	const weeklyKg = r ? Math.round(((r.dailyDeficit * 7) / KCAL_PER_KG) * 100) / 100 : 0;

	return (
		<GaugeCard
			testID={props.testID ?? "deficit-card"}
			size={props.size}
			width={props.width}
			title={props.title ?? "热量缺口"}
			valueText={r ? `${r.days >= 14 ? Math.ceil(r.days / 7) : r.days}` : "—"}
			unit={r ? (r.days >= 14 ? "周" : "天") : ""}
			subtitle={`日缺口 ${def} kcal · 减 ${r?.loseKg ?? "—"} kg`}
			position={pos}
			segments={DEFICIT_SEGMENTS}
			activeIndex={activeIndex}
			minLabel="200"
			maxLabel="1400"
			note={props.note ?? "按 1 kg 脂肪 ≈ 7700 千卡折算"}
			accessibilityLabel={`要减 ${r?.loseKg ?? 0} 公斤，按每天 ${def} 千卡缺口，约需 ${r?.daysText ?? "—"}`}
			metrics={[
				{ label: "目标减重", value: `${r?.loseKg ?? "—"}`, unit: "kg" },
				{ label: "每周约减", value: `${weeklyKg}`, unit: "kg" },
				{ label: "总需热量", value: r ? `${Math.round(r.totalKcal / 1000)}k` : "—", unit: "kcal" },
			]}
			aside={() => (
				<View style={{ gap: 10 }}>
					<Text style={{ fontSize: 11.5, lineHeight: 15, fontWeight: "600", color: T.muted }}>
						切换日均缺口（千卡/天）
					</Text>
					<View style={{ flexDirection: "row", gap: 6 }}>
						{PRESETS.map((val) => {
							const sel = activeDeficit() === val;
							return (
								<Button
									onPress={() => activeDeficit.set(val)}
									accessibilityLabel={`每天缺口 ${val} 千卡`}
									style={{
										flex: 1,
										height: 34,
										borderRadius: 10,
										alignItems: "center",
										justifyContent: "center",
										backgroundColor: sel ? T.accent : T.hoverTint,
										cursor: "pointer",
										...MOTION_FEEDBACK,
									}}
									hoverStyle={sel ? undefined : { backgroundColor: T.defaultBg }}
									activeStyle={{ transform: [{ scale: 0.96 }] }}
									focusStyle={{ boxShadow: FOCUS_RING }}
								>
									<Text style={{ ...WIDGET_NUM, fontSize: 12.5, lineHeight: 16, fontWeight: "600", color: sel ? "#FFFFFF" : T.foreground }}>
										{`${val}`}
									</Text>
								</Button>
							);
						})}
					</View>
					<Text style={{ fontSize: 11.5, lineHeight: 16, color: T.muted }}>
						{def > 1000
							? "缺口超过 1000 千卡易掉肌肉，建议控制在 500–750 千卡。"
							: `按每天 ${def} 千卡缺口，每周约稳步减重 ${weeklyKg} kg。`}
					</Text>
				</View>
			)}
		/>
	);
}
