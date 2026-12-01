// PregnancyCard —— 孕周卡：由 SpotlightCard 氛围头图 + 悬浮预产期日历牌原型派生。
//
// 数据由调用方给（任务结果里的 ```pregnancy 围栏，见 `shared/ui/src/card-directive.ts`）：
// 末次月经日期进围栏；**孕周 / 预产期 / 阶段由本组件按 Naegele 法则推算**。

import { Text, View, colorScheme } from "nsgo";
import { T } from "./kit";
import { SpotlightCard } from "./kit-spotlight";
import { widgetAlpha, type WidgetSizeInput } from "./kit-widget";
import { parseYmd } from "./date-ymd";

export interface PregnancyCardProps {
	lmp: string;
	title?: string;
	now?: number;
	note?: string;
	size?: WidgetSizeInput;
	width?: number;
	testID?: string;
}

export interface PregnancyReport {
	days: number;
	weeks: number;
	dayRemainder: number;
	weeksText: string;
	dueDate: string;
	daysToDue: number;
	stage: "early" | "second" | "third" | "born";
	stageText: string;
}

/** 孕周推算（纯函数）：LMP 起算 + Naegele 预产期 + 三阶段。 */
export function pregnancyReport(lmp: string, now = Date.now()): PregnancyReport | null {
	const start = parseYmd(lmp);
	if (!start) return null;
	const nowMid = new Date(new Date(now).getFullYear(), new Date(now).getMonth(), new Date(now).getDate());
	if (start.getTime() > nowMid.getTime()) return null;
	const days = Math.round((nowMid.getTime() - start.getTime()) / 86400000);
	const weeks = Math.floor(days / 7);
	const dayRemainder = days % 7;
	const due = new Date(start.getTime() + 280 * 86400000);
	const dueDate = `${due.getFullYear()}-${String(due.getMonth() + 1).padStart(2, "0")}-${String(due.getDate()).padStart(2, "0")}`;
	const daysToDue = Math.round((due.getTime() - nowMid.getTime()) / 86400000);
	const stage = days >= 280 ? "born" : weeks < 14 ? "early" : weeks < 28 ? "second" : "third";
	const stageText =
		stage === "born"
			? "已到预产期"
			: stage === "early"
				? "孕早期（≤ 13 周）"
				: stage === "second"
					? "孕中期（14–27 周）"
					: "孕晚期（≥ 28 周）";
	return { days, weeks, dayRemainder, weeksText: `${weeks} 周 + ${dayRemainder}`, dueDate, daysToDue, stage, stageText };
}

const ROSE = "#F43F5E";
const STAGE_SHORT: Record<PregnancyReport["stage"], string> = {
	early: "孕早期",
	second: "孕中期",
	third: "孕晚期",
	born: "已足月",
};
const STAGE_TIP: Record<PregnancyReport["stage"], string> = {
	early: "建档与 NT 检查（11–13 周）在这个阶段完成",
	second: "唐筛 / 无创（12–22 周）、大排畸（20–24 周）、糖耐（24–28 周）",
	third: "28–36 周每 2 周一产检，36 周后每周一次",
	born: "已到预产期：出现规律宫缩 / 破水 / 见红请及时就诊",
};

export function PregnancyCard(props: PregnancyCardProps) {
	const r = pregnancyReport(props.lmp, props.now);
	const dueMonth = r ? `${Number(r.dueDate.slice(5, 7))}月` : "预产";
	const dueDay = r ? `${Number(r.dueDate.slice(8, 10))}` : "—";
	const pct = r ? Math.min(100, Math.round((r.days / 280) * 100)) : 0;
	const tintAlpha = () => (colorScheme() === "dark" ? 0.16 : 0.08);

	return (
		<SpotlightCard
			testID={props.testID ?? "pregnancy-card"}
			size={props.size}
			width={props.width}
			accent={ROSE}
			plateTop={dueMonth}
			plateMain={dueDay}
			badgeText={r ? STAGE_SHORT[r.stage] : undefined}
			title={r ? `${props.title ? `${props.title} · ` : ""}${r.weeksText}` : "孕周"}
			subtitle={`末次月经 ${props.lmp}`}
			note={props.note ?? "Naegele 法则推算 · 末次月经起算 280 天"}
			accessibilityLabel={`末次月经 ${props.lmp}，当前 ${r?.weeksText ?? "—"}，预产期 ${r?.dueDate ?? "—"}`}
			progress={{
				ratio: r ? r.days / 280 : 0,
				label: `第 ${Math.min(280, r?.days ?? 0)} / 280 天`,
				value: `${pct}%`,
			}}
			stats={[
				{ label: "预产期", value: r?.dueDate ?? "—" },
				{ label: r && r.daysToDue >= 0 ? "距预产期" : "已过预产期", value: r ? `${Math.abs(r.daysToDue)} 天` : "—" },
			]}
			aside={() => (
				<View
					style={{
						flexDirection: "row",
						alignItems: "center",
						gap: 12,
						paddingVertical: 12,
						paddingLeft: 10,
						paddingRight: 14,
						borderRadius: 12,
						backgroundColor: widgetAlpha(ROSE, tintAlpha()),
					}}
				>
					<View style={{ width: 3, alignSelf: "stretch", borderRadius: 2, backgroundColor: ROSE }} />
					<View style={{ flex: 1, minWidth: 0, gap: 2 }}>
						<Text style={{ fontSize: 12.5, lineHeight: 17, fontWeight: "600", color: T.foreground }}>
							{r?.stageText ?? "阶段提示"}
						</Text>
						<Text style={{ fontSize: 12, lineHeight: 17, color: T.muted, numberOfLines: 3 }}>
							{r ? STAGE_TIP[r.stage] : "请输入已过去的末次月经日期"}
						</Text>
					</View>
				</View>
			)}
		/>
	);
}
