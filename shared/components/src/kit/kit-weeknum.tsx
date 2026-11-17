// WeekNumCard —— 周数卡：日期 → ISO 周数、年内第几天、季度、星期与闰年。
//
// 数据由调用方给（任务结果里的 ```weeknum 围栏，见 `shared/ui/src/card-directive.ts`）：
// 日期来自用户原话（真实日历日，同倒数日先例）；**周数与各项不进围栏**——
// 本组件在渲染时算，模型不写「第 46 周」。
//
// 口径：周数按 ISO 8601（周一起始，含 1 月 4 日的那周是第 1 周，跨年周
// 归属下一 / 上一年的周数——这是最容易算错的部分，全部收在 weeknumReport）；
// 年内第几天与闰年按格里历。

import { Text, View, type TextStyle, type ViewStyle } from "nsh";
import { Icons } from "../Icons";
import { T } from "./kit";

export interface WeekNumCardProps {
	/** 日期 `YYYY-MM-DD`（真实日历日）。 */
	date: string;
	/** 脚注备注。 */
	note?: string;
	width?: number;
	testID?: string;
}

const WEEKDAY = ["周一", "周二", "周三", "周四", "周五", "周六", "周日"];

export interface WeekNumReport {
	/** ISO 8601 周数（1–53）。 */
	week: number;
	/** 周数所属的 ISO 年（跨年周可能与日历年不同）。 */
	isoYear: number;
	/** 年内第几天（1 起）。 */
	dayOfYear: number;
	/** 季度（1–4）。 */
	quarter: number;
	/** 星期（「周四」）。 */
	weekday: string;
	/** 是否闰年。 */
	leap: boolean;
}

/** `YYYY-MM-DD` → 本地零点；非法日期返回 null（同年龄卡口径）。 */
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

export function isLeapYear(year: number): boolean {
	return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

/** ISO 周数推算（纯函数）：周一为一周之始，含 1 月 4 日的那周是第 1 周。 */
export function weeknumReport(date: string): WeekNumReport | null {
	const d = parseYmd(date);
	if (!d) return null;
	const time = d.getTime();
	// 该日期所在周的周四——周四所在的 ISO 年就是周数年。
	const dow = (d.getDay() + 6) % 7; // 0 = 周一
	const thursday = new Date(time + (3 - dow) * 86400000);
	const isoYear = thursday.getFullYear();
	// 第 1 周的周四是 1 月 4 日所在周的周四；周数 = 周四差 / 7 + 1。
	const jan4 = new Date(isoYear, 0, 4);
	const jan4Dow = (jan4.getDay() + 6) % 7;
	const w1Thu = new Date(jan4.getTime() - jan4Dow * 86400000);
	const week = Math.round((thursday.getTime() - w1Thu.getTime()) / (7 * 86400000)) + 1;
	const yearStart = new Date(d.getFullYear(), 0, 1);
	const dayOfYear = Math.round((time - yearStart.getTime()) / 86400000) + 1;
	return {
		week,
		isoYear,
		dayOfYear,
		quarter: Math.floor((d.getMonth() + 3) / 3),
		weekday: WEEKDAY[dow],
		leap: isLeapYear(d.getFullYear()),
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

export function WeekNumCard(props: WeekNumCardProps) {
	const r = weeknumReport(props.date);
	const year = props.date.slice(0, 4);
	return (
		<View
			testID={props.testID ?? "weeknum-card"}
			role="group"
			accessibilityLabel={`${props.date} 是 ${r?.isoYear ?? ""} 年第 ${r?.week ?? 0} 周（ISO），${r?.weekday ?? ""}`}
			style={{
				...CARD,
				width: props.width ?? 336,
				backgroundColor: T.surface,
				boxShadow:
					"0 0 0 1px rgba(0,0,0,0.04), 0 8px 32px -4px rgba(0,0,0,0.06), 0 1px 3px 0 rgba(0,0,0,0.04)",
			}}
		>
			{/* 头：日期 + 星期 */}
			<View style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 16, paddingTop: 16, paddingBottom: 4 }}>
				<View style={{ width: 34, height: 34, borderRadius: 11, alignItems: "center", justifyContent: "center", backgroundColor: T.accentSoft }}>
					<Icons name="calendar-days" size={18} color={T.accentSoftFg} />
				</View>
				<View style={{ flex: 1, minWidth: 0 }}>
					<Text style={{ fontSize: 15, lineHeight: 20, fontWeight: "600", numberOfLines: 1, color: T.foreground }}>
						{props.date}
					</Text>
					<Text style={{ ...NUM, fontSize: 11, lineHeight: 15, color: T.muted, numberOfLines: 1 }}>
						{`${r?.weekday ?? ""}${r?.leap ? " · 闰年" : " · 平年"}`}
					</Text>
				</View>
			</View>

			{/* 主行：ISO 周数 */}
			<View style={{ paddingHorizontal: 16, paddingTop: 12 }}>
				<View style={{ borderRadius: 14, paddingHorizontal: 14, paddingVertical: 12, backgroundColor: T.accentSoft }}>
					<Text style={{ fontSize: 11, lineHeight: 15, color: T.accentSoftFg }}>ISO 周数</Text>
					<View style={{ flexDirection: "row", alignItems: "baseline", gap: 6 }}>
						<Text style={{ ...NUM, fontSize: 34, lineHeight: 40, fontWeight: "700", color: T.accentSoftFg }}>
							{r ? `${r.week}` : "—"}
						</Text>
						<Text style={{ fontSize: 13, lineHeight: 18, color: T.accentSoftFg }}>
							{r ? `周 · ${r.isoYear} 年` : ""}
						</Text>
					</View>
				</View>
			</View>

			{/* 明细：年内第几天 / 季度 */}
			<View style={{ paddingHorizontal: 16, paddingTop: 12, gap: 6 }}>
				<View style={{ flexDirection: "row", gap: 8 }}>
					<View style={{ flex: 1, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 9, backgroundColor: T.surfaceSecondary }}>
						<Text style={{ fontSize: 11, lineHeight: 15, color: T.muted }}>年内第几天</Text>
						<Text style={{ ...NUM, fontSize: 17, lineHeight: 22, fontWeight: "700", color: T.foreground }}>
							{r?.dayOfYear ?? "—"}
						</Text>
					</View>
					<View style={{ flex: 1, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 9, backgroundColor: T.surfaceSecondary }}>
						<Text style={{ fontSize: 11, lineHeight: 15, color: T.muted }}>季度</Text>
						<Text style={{ ...NUM, fontSize: 17, lineHeight: 22, fontWeight: "700", color: T.foreground }}>
							{r ? `Q${r.quarter}` : "—"}
						</Text>
					</View>
					<View style={{ flex: 1, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 9, backgroundColor: T.surfaceSecondary }}>
						<Text style={{ fontSize: 11, lineHeight: 15, color: T.muted }}>星期</Text>
						<Text style={{ fontSize: 17, lineHeight: 22, fontWeight: "700", color: T.foreground }}>
							{r?.weekday ?? "—"}
						</Text>
					</View>
				</View>
			</View>

			{/* 脚：口径说明 */}
			<View style={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: 16 }}>
				<View style={{ height: 1, marginBottom: 10, backgroundColor: T.surfaceSeparator }} />
				<View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
					<Icons name="calendar-days" size={11} color={T.muted} />
					<Text style={{ fontSize: 11, lineHeight: 15, color: T.muted, flex: 1, minWidth: 0, numberOfLines: 2 }}>
						{props.note ?? "日期来自你的原话 · 周数按 ISO 8601（周一起始，跨年周归 ISO 周），与日历上的「第 N 周」可能差一位"}
					</Text>
				</View>
			</View>
		</View>
	);
}
