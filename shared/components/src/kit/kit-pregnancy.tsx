// PregnancyCard —— 孕周卡：末次月经 → 当前孕周、预产期与三阶段。
//
// 数据由调用方给（任务结果里的 ```pregnancy 围栏，见 `shared/ui/src/card-directive.ts`）：
// 末次月经日期来自用户原话（同年龄卡口径，必须是已过去的真实日历日）；
// **孕周 / 预产期 / 阶段不进围栏**——本组件按本地日历推算，模型不写「孕 12 周」。
//
// 口径（产科通行惯例）：孕周从末次月经（LMP）第一天起算（不是受孕日）；
// 预产期 = LMP + 280 天（Naegele 法则）；三阶段按 13 / 27 周分界（孕早期 ≤ 13
// 周、孕中期 14–27 周、孕晚期 ≥ 28 周）；出生前后各给状态。

import { Text, View, type TextStyle, type ViewStyle } from "nsh";
import { Icons } from "../Icons";
import { T } from "./kit";

export interface PregnancyCardProps {
	/** 末次月经第一天 `YYYY-MM-DD`（过去的真实日历日）。 */
	lmp: string;
	/** 称呼（「宝宝」）。 */
	title?: string;
	/** 渲染时刻（缺省现在；测试注入）。 */
	now?: number;
	/** 脚注备注。 */
	note?: string;
	width?: number;
	testID?: string;
}

const WEEKDAY = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"];

export interface PregnancyReport {
	/** 孕天数（0 起，LMP 当天 = 0）。 */
	days: number;
	/** 孕周整数部分。 */
	weeks: number;
	/** 零头天数（0–6）。 */
	dayRemainder: number;
	/** 孕周展示（「12 周 + 3」）。 */
	weeksText: string;
	/** 预产期 `YYYY-MM-DD`（LMP + 280 天）。 */
	dueDate: string;
	/** 距预产期天数（已出生为负）。 */
	daysToDue: number;
	/** 阶段：早 / 中 / 晚 / 已出生。 */
	stage: "early" | "second" | "third" | "born";
	/** 阶段文案。 */
	stageText: string;
}

/** `YYYY-MM-DD` → 本地零点；非法日期返回 null（溢出判回非法，同年龄卡）。 */
function parseYmd(date: string): Date | null {
	const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
	if (!m) return null;
	const year = Number(m[1]);
	const month = Number(m[2]);
	const day = Number(m[3]);
	if (month < 1 || month > 12 || day < 1 || day > 31) return null;
	const d = new Date(year, month - 1, day);
	if (d.getFullYear() !== year || d.getMonth() !== month - 1 || d.getDate() !== day) return null;
	return d;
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
	const stage =
		days >= 280 ? "born" : weeks < 14 ? "early" : weeks < 28 ? "second" : "third";
	const stageText =
		stage === "born"
			? "已到预产期"
			: stage === "early"
				? "孕早期（≤ 13 周）"
				: stage === "second"
					? "孕中期（14–27 周）"
					: "孕晚期（≥ 28 周）";
	return {
		days,
		weeks,
		dayRemainder,
		weeksText: `${weeks} 周 + ${dayRemainder}`,
		dueDate,
		daysToDue,
		stage,
		stageText,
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

export function PregnancyCard(props: PregnancyCardProps) {
	const r = pregnancyReport(props.lmp, props.now);
	return (
		<View
			testID={props.testID ?? "pregnancy-card"}
			role="group"
			accessibilityLabel={`末次月经 ${props.lmp}，当前 ${r?.weeksText ?? "—"}，预产期 ${r?.dueDate ?? "—"}`}
			style={{
				...CARD,
				width: props.width ?? 336,
				backgroundColor: T.surface,
				boxShadow:
					"0 0 0 1px rgba(0,0,0,0.04), 0 8px 32px -4px rgba(0,0,0,0.06), 0 1px 3px 0 rgba(0,0,0,0.04)",
			}}
		>
			{/* 头：标题 + 末次月经 */}
			<View style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 16, paddingTop: 16, paddingBottom: 4 }}>
				<View style={{ width: 34, height: 34, borderRadius: 11, alignItems: "center", justifyContent: "center", backgroundColor: T.accentSoft }}>
					<Icons name="baby" size={18} color={T.accentSoftFg} />
				</View>
				<View style={{ flex: 1, minWidth: 0 }}>
					<Text style={{ fontSize: 15, lineHeight: 20, fontWeight: "600", numberOfLines: 1, color: T.foreground }}>
						{props.title ?? "孕周"}
					</Text>
					<Text style={{ ...NUM, fontSize: 11, lineHeight: 15, color: T.muted, numberOfLines: 1 }}>
						{`末次月经 ${props.lmp}`}
					</Text>
				</View>
			</View>

			{/* 主行：孕周大数字 */}
			<View style={{ paddingHorizontal: 16, paddingTop: 12 }}>
				<View style={{ borderRadius: 14, paddingHorizontal: 14, paddingVertical: 12, backgroundColor: T.accentSoft }}>
					<Text style={{ fontSize: 11, lineHeight: 15, color: T.accentSoftFg }}>{r?.stageText ?? "—"}</Text>
					<Text style={{ ...NUM, fontSize: 34, lineHeight: 40, fontWeight: "700", color: T.accentSoftFg }}>
						{r?.weeksText ?? "—"}
					</Text>
				</View>
			</View>

			{/* 明细：预产期 + 产检节奏提示 */}
			<View style={{ paddingHorizontal: 16, paddingTop: 12, gap: 6 }}>
				<View style={{ flexDirection: "row", gap: 8 }}>
					<View style={{ flex: 1, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 9, backgroundColor: T.surfaceSecondary }}>
						<Text style={{ fontSize: 11, lineHeight: 15, color: T.muted }}>预产期</Text>
						<Text style={{ ...NUM, fontSize: 17, lineHeight: 22, fontWeight: "700", color: T.foreground }}>
							{r?.dueDate ?? "—"}
						</Text>
					</View>
					<View style={{ flex: 1, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 9, backgroundColor: T.surfaceSecondary }}>
						<Text style={{ fontSize: 11, lineHeight: 15, color: T.muted }}>{r && r.daysToDue >= 0 ? "距离预产期" : "已过预产期"}</Text>
						<Text style={{ ...NUM, fontSize: 17, lineHeight: 22, fontWeight: "700", color: T.foreground }}>
							{r ? `${Math.abs(r.daysToDue)} 天` : "—"}
						</Text>
					</View>
				</View>
				<View style={{ borderRadius: 12, paddingHorizontal: 12, paddingVertical: 9, backgroundColor: T.surfaceSecondary, flexDirection: "row", alignItems: "center", gap: 8 }}>
					<Icons name="calendar-check" size={12} color={T.muted} />
					<Text style={{ fontSize: 12, lineHeight: 17, color: T.muted, flex: 1, minWidth: 0, numberOfLines: 2 }}>
						{r && r.stage === "early"
							? "孕早期：建档与 NT（11–13 周）在这个阶段"
							: r && r.stage === "second"
								? "孕中期：唐筛 / 无创（12–22 周）、大排畸（20–24 周）、糖耐（24–28 周）"
								: r && r.stage === "third"
									? "孕晚期：2 周一产检（28–36 周），36 周后每周一次"
									: "已到预产期：规律宫缩 / 破水 / 见红及时就诊"}
					</Text>
				</View>
			</View>

			{/* 脚：口径说明 */}
			<View style={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: 16 }}>
				<View style={{ height: 1, marginBottom: 10, backgroundColor: T.surfaceSeparator }} />
				<View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
					<Icons name="baby" size={11} color={T.muted} />
					<Text style={{ fontSize: 11, lineHeight: 15, color: T.muted, flex: 1, minWidth: 0, numberOfLines: 2 }}>
						{props.note ?? "末次月经来自你的原话 · 孕周从 LMP 起算，预产期按 +280 天（Naegele），实际分娩多在预产期前后两周内"}
					</Text>
				</View>
			</View>
		</View>
	);
}
