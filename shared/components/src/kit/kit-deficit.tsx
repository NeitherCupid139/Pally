// DeficitCard —— 热量缺口卡：每天少吃 / 多动多少，多久减到目标。
//
// 数据由调用方给（任务结果里的 ```deficit 围栏，见 `shared/ui/src/card-directive.ts`）：
// 当前体重 / 目标体重（或想减的斤数）/ 日均缺口来自用户原话；**天数与周数不进
// 围栏**——本组件在渲染时算，模型不写「大概 10 周」。
//
// 口径：1 kg 脂肪 ≈ 7700 kcal 的通行折算；所需天数 = 要减的重量 × 7700 ÷ 日均缺口。
// 日均缺口用户给了才写（200–2000 kcal，超过 1000 卡脚注提醒掉肌肉风险）；
// 没给按 500 kcal 估并明示（通行建议：每天缺口 500 → 一周约 1 斤）。

import { Text, View, type TextStyle, type ViewStyle } from "nsh";
import { Icons } from "../Icons";
import { T } from "./kit";
import { isMediumWidget, widgetFrameStyle, type WidgetSizeInput } from "./kit-widget";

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
	/** 周数（一天位小数）。 */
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
	// 体重域 25–300 只管体重；想减的量另走 (0, 100] 的域。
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

const CARD: ViewStyle = {
	width: 336,
	maxWidth: "100%",
	borderRadius: 24,
	overflow: "hidden",
};

const NUM: TextStyle = {
	fontVariant: ["tabular-nums"],
};

export function DeficitCard(props: DeficitCardProps) {
	const r = deficitReport(props.nowKg, props.goalKg, props.loseKg, props.dailyDeficit);
	const custom = props.dailyDeficit !== undefined;
	return (
		<View
			testID={props.testID ?? "deficit-card"}
			role="group"
			accessibilityLabel={`要减 ${r?.loseKg ?? 0} 公斤，按每天 ${r?.dailyDeficit ?? 0} 千卡缺口，约需 ${r?.daysText ?? "—"}`}
			style={{
				...CARD,
				...widgetFrameStyle(props.size, props.width),
				backgroundColor: T.surface,
				boxShadow:
					"0 0 0 1px rgba(0,0,0,0.04), 0 8px 32px -4px rgba(0,0,0,0.06), 0 1px 3px 0 rgba(0,0,0,0.04)",
			}}
		>
			{/* 头：标题 + 参数 */}
			<View style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 16, paddingTop: 16, paddingBottom: 4 }}>
				<View style={{ width: 34, height: 34, borderRadius: 11, alignItems: "center", justifyContent: "center", backgroundColor: T.accentSoft }}>
					<Icons name="flame" size={18} color={T.accentSoftFg} />
				</View>
				<View style={{ flex: 1, minWidth: 0 }}>
					<Text style={{ fontSize: 15, lineHeight: 20, fontWeight: "600", numberOfLines: 1, color: T.foreground }}>
						{props.title ?? "热量缺口"}
					</Text>
					<Text style={{ ...NUM, fontSize: 11, lineHeight: 15, color: T.muted, numberOfLines: 1 }}>
						{props.goalKg !== undefined
							? `${props.nowKg} kg → ${props.goalKg} kg · 每天 ${r?.dailyDeficit ?? "—"} 千卡缺口`
							: `减 ${props.loseKg} kg · 每天 ${r?.dailyDeficit ?? "—"} 千卡缺口`}
					</Text>
				</View>
			</View>

			{/* 主行：所需时长 */}
			<View style={{ paddingHorizontal: 16, paddingTop: 12 }}>
				<View
					style={{
						borderRadius: 14,
						paddingHorizontal: 14,
						paddingVertical: 12,
						backgroundColor: T.accentSoft,
					}}
				>
					<Text style={{ fontSize: 11, lineHeight: 15, color: T.accentSoftFg }}>
						{`减 ${r ? r.loseKg : "—"} kg 大约要`}
					</Text>
					<Text style={{ ...NUM, fontSize: 34, lineHeight: 40, fontWeight: "700", color: T.accentSoftFg }}>
						{r?.daysText ?? "—"}
					</Text>
				</View>
			</View>

			{/* 明细：总缺口 / 每周减重 */}
			<View style={{ paddingHorizontal: 16, paddingTop: 12, gap: 6 }}>
				<View style={{ flexDirection: "row", gap: 8 }}>
					<View style={{ flex: 1, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 9, backgroundColor: T.surfaceSecondary }}>
						<Text style={{ fontSize: 11, lineHeight: 15, color: T.muted }}>总共要亏</Text>
						<Text style={{ ...NUM, fontSize: 17, lineHeight: 22, fontWeight: "700", color: T.foreground }}>
							{r ? `${r.totalKcal} 千卡` : "—"}
						</Text>
					</View>
					<View style={{ flex: 1, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 9, backgroundColor: T.surfaceSecondary }}>
						<Text style={{ fontSize: 11, lineHeight: 15, color: T.muted }}>每周约减</Text>
						<Text style={{ ...NUM, fontSize: 17, lineHeight: 22, fontWeight: "700", color: T.foreground }}>
							{r ? `${Math.round(((r.dailyDeficit * 7) / KCAL_PER_KG) * 100) / 100} kg` : "—"}
						</Text>
					</View>
				</View>
				<If when={!!r && r.dailyDeficit > 1000}>
					<View style={{ borderRadius: 12, paddingHorizontal: 12, paddingVertical: 7, backgroundColor: T.warningSoft, flexDirection: "row", alignItems: "center", gap: 8 }}>
						<Text style={{ fontSize: 13, lineHeight: 18, fontWeight: "600", color: T.warningSoftFg, flex: 1, minWidth: 0 }}>
							缺口超过 1000 千卡，容易掉肌肉、难坚持
						</Text>
					</View>
				</If>
			</View>

			{/* 脚：口径说明 */}
			<If when={!!props.note} else={<View style={{ height: 16 }} />}>
				<View style={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: 16 }}>
					<View style={{ height: 1, marginBottom: 10, backgroundColor: T.surfaceSeparator }} />
					<View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
						<Icons name="flame" size={11} color={T.muted} />
						<Text style={{ fontSize: 11, lineHeight: 15, color: T.muted, flex: 1, minWidth: 0, numberOfLines: 2 }}>
							{props.note}
						</Text>
					</View>
				</View>
			</If>
		</View>
	);
}
