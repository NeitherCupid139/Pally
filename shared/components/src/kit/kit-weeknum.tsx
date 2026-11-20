// WeekNumCard —— 周数卡：日期 → ISO 周数、年内第几天、季度、星期与闰年。
//
// 数据由调用方给（任务结果里的 ```weeknum 围栏，见 `shared/ui/src/card-directive.ts`）：
// 日期来自用户原话（真实日历日，同倒数日先例）；**周数与各项不进围栏**——
// 本组件在渲染时算，模型不写「第 46 周」。
//
// 口径：周数按 ISO 8601（周一起始，含 1 月 4 日的那周是第 1 周，跨年周
// 归属下一 / 上一年的周数——这是最容易算错的部分，全部收在 weeknumReport）；
// 年内第几天与闰年按格里历。
//
// 三档设计（画廊并排比对，`variant` 1 = 默认）：
//   1 周牌：白色卡，大号周数 + 一条年内进度；
//   2 深色周历：四段季度的年尺（当季按周数比例填充），当周高亮；
//   3 周档案：票面 / 档案纸，逐行点线列出各项。

import { Text, View, type TextStyle, type ViewStyle } from "nsh";
import { Icons } from "../Icons";
import { T } from "./kit";
import { isMediumWidget, widgetFrameStyle, type WidgetSizeInput } from "./kit-widget";
import { parseYmd } from "./date-ymd";

export type WeekNumVariant = 1 | 2 | 3;

export interface WeekNumCardProps {
	/** 日期 `YYYY-MM-DD`（真实日历日）。 */
	date: string;
	/** 脚注备注。 */
	note?: string;
	/** 设计档：1 周牌（默认）/ 2 深色周历 / 3 周档案。 */
	variant?: WeekNumVariant;
	/** 卡片尺寸：small（300×300）/ medium（600×300）。 */
	size?: WidgetSizeInput;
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

const NUM: TextStyle = {
	fontVariant: ["tabular-nums"],
};

const SHADOW =
	"0 0 0 1px rgba(0,0,0,0.04), 0 8px 32px -4px rgba(0,0,0,0.06), 0 1px 3px 0 rgba(0,0,0,0.04)";
const DARK_SHADOW =
	"0 0 0 1px rgba(0,0,0,0.04), 0 8px 32px -4px rgba(0,0,0,0.28), 0 1px 3px 0 rgba(0,0,0,0.22), inset 0 0 0 1px rgba(255,255,255,0.06)";
const MONO = "ui-monospace, SFMono-Regular, Menlo, monospace";
const INK = "#18181b";
const INK_FG = "#fafafa";
const INK_MUTED = "rgba(250,250,250,0.55)";
const INK_FAINT = "rgba(250,250,250,0.32)";
const INK_LINE = "rgba(250,250,250,0.10)";

/** 四个季度的年尺：已过季度填满，当季按周数比例填充，之后的季度留空。 */
function YearQuarters(props: { week: number }) {
	return (
		<View style={{ flexDirection: "row", gap: 4 }}>
			{[0, 1, 2, 3].map((q) => {
				const start = q * 13 + 1;
				const ratio = props.week >= start + 13 ? 1 : props.week < start ? 0 : Math.min(1, (props.week - start + 1) / 13);
				return (
					<View style={{ flex: 1, gap: 5 }}>
						<View style={{ height: 6, borderRadius: 3, backgroundColor: "rgba(250,250,250,0.08)", overflow: "hidden" }}>
							<View style={{ width: `${ratio * 100}%`, height: "100%", borderRadius: 3, backgroundColor: "rgba(250,250,250,0.82)" }} />
						</View>
						<Text style={{ fontFamily: MONO, fontSize: 8.5, lineHeight: 12, color: ratio >= 1 ? INK_MUTED : INK_FAINT }}>
							{`Q${q + 1}`}
						</Text>
					</View>
				);
			})}
		</View>
	);
}

export function WeekNumCard(props: WeekNumCardProps) {
	const r = weeknumReport(props.date);
	const variant = props.variant ?? 1;
	const frame = widgetFrameStyle(props.size, props.width);
	const accessibility = `${props.date} 是 ${r?.isoYear ?? ""} 年第 ${r?.week ?? 0} 周（ISO），${r?.weekday ?? ""}`;
	const totalDays = r ? (r.leap ? 366 : 365) : 365;
	const progress = r ? r.dayOfYear / totalDays : 0;

	if (variant === 2) {
		return (
			<View
				testID={props.testID ?? "weeknum-card"}
				role="group"
				accessibilityLabel={accessibility}
				style={{ width, maxWidth: "100%", padding: 24, borderRadius: 24, backgroundColor: INK, boxShadow: DARK_SHADOW }}
			>
				<View style={{ flexDirection: "row", alignItems: "center" }}>
					<Text style={{ fontFamily: MONO, fontSize: 9.5, lineHeight: 14, color: INK_MUTED }}>{props.date}</Text>
					<View style={{ flex: 1 }} />
					<Text style={{ fontSize: 9, lineHeight: 13, color: INK_FAINT }}>{r?.leap ? "闰年" : "平年"}</Text>
				</View>

				<View style={{ flexDirection: "row", alignItems: "baseline", gap: 6, paddingTop: 6 }}>
					<Text style={{ fontSize: 60, lineHeight: 64, fontWeight: "600", letterSpacing: -2.5, color: INK_FG }}>
						{r ? `${r.week}` : "—"}
					</Text>
					<Text style={{ fontSize: 11, lineHeight: 16, color: INK_MUTED }}>{r ? `周 · ${r.isoYear}` : ""}</Text>
				</View>
				<Text style={{ fontSize: 10.5, lineHeight: 15, color: INK_MUTED, paddingTop: 2 }}>
					{r ? `${r.weekday} · 年内第 ${r.dayOfYear} 天` : ""}
				</Text>

				<View style={{ paddingTop: 20 }}>
					<YearQuarters week={r?.week ?? 0} />
				</View>

				<View style={{ flexDirection: "row", marginTop: 16, borderTopWidth: 1, borderTopColor: INK_LINE, paddingTop: 12 }}>
					{[
						{ label: "季度", value: r ? `Q${r.quarter}` : "—" },
						{ label: "星期", value: r?.weekday ?? "—" },
						{ label: "第几天", value: r ? `${r.dayOfYear}` : "—" },
					].map((item, index) => (
						<View style={{ flex: 1, gap: 2, borderLeftWidth: index === 0 ? 0 : 1, borderLeftColor: INK_LINE, paddingLeft: index === 0 ? 0 : 12 }}>
							<Text style={{ fontSize: 9, lineHeight: 13, color: INK_FAINT }}>{item.label}</Text>
							<Text style={{ fontSize: 15, lineHeight: 20, fontWeight: "600", color: INK_FG }}>{item.value}</Text>
						</View>
					))}
				</View>

				<If when={!!props.note}>
					<Text style={{ fontSize: 9.5, lineHeight: 14, color: INK_FAINT, paddingTop: 10, numberOfLines: 1 }}>{props.note}</Text>
				</If>
			</View>
		);
	}

	if (variant === 3) {
		return (
			<View
				testID={props.testID ?? "weeknum-card"}
				role="group"
				accessibilityLabel={accessibility}
				style={{ width, maxWidth: "100%", padding: 24, borderRadius: 24, backgroundColor: T.surface, boxShadow: SHADOW }}
			>
				<View style={{ flexDirection: "row", alignItems: "center" }}>
					<Text style={{ fontFamily: MONO, fontSize: 9, lineHeight: 13, fontWeight: "600", letterSpacing: 1.4, color: T.muted }}>
						WEEK
					</Text>
					<View style={{ flex: 1 }} />
					<Text style={{ fontFamily: MONO, fontSize: 9.5, lineHeight: 14, color: T.muted }}>{r ? `${r.isoYear}` : ""}</Text>
				</View>

				<View style={{ flexDirection: "row", alignItems: "baseline", gap: 6, paddingTop: 8 }}>
					<Text style={{ fontSize: 56, lineHeight: 60, fontWeight: "600", letterSpacing: -2.5, color: T.foreground }}>
						{r ? `${r.week}` : "—"}
					</Text>
					<Text style={{ fontSize: 11, lineHeight: 16, color: T.muted }}>周</Text>
					<View style={{ flex: 1 }} />
					<Text style={{ fontSize: 10.5, lineHeight: 15, color: T.muted }}>{r?.weekday ?? ""}</Text>
				</View>

				<View style={{ borderTopWidth: 1, borderTopColor: T.separator, borderStyle: "dashed", marginTop: 12, marginBottom: 4 }} />
				{[
					{ label: "日期", value: props.date },
					{ label: "星期", value: r?.weekday ?? "—" },
					{ label: "年内第几天", value: r ? `${r.dayOfYear} / ${totalDays}` : "—" },
					{ label: "季度", value: r ? `Q${r.quarter}` : "—" },
					{ label: "年份", value: r ? `${r.isoYear} · ${r.leap ? "闰年" : "平年"}` : "—" },
				].map((row) => (
					<View style={{ flexDirection: "row", alignItems: "baseline", gap: 8, paddingVertical: 8 }}>
						<Text style={{ fontSize: 11, lineHeight: 16, color: T.muted }}>{row.label}</Text>
						<View style={{ flex: 1, borderBottomWidth: 1, borderBottomColor: T.separatorTertiary, borderStyle: "dotted", marginBottom: 3 }} />
						<Text style={{ fontSize: 11.5, lineHeight: 16, fontWeight: "600", ...NUM, color: T.foreground }}>{row.value}</Text>
					</View>
				))}

				<If when={!!props.note}>
					<View style={{ flexDirection: "row", alignItems: "center", gap: 5, paddingTop: 6 }}>
						<Icons name="calendar-days" size={10} color={T.muted} />
						<Text style={{ fontSize: 10, lineHeight: 14, color: T.muted, flex: 1, minWidth: 0, numberOfLines: 2 }}>{props.note}</Text>
					</View>
				</If>
			</View>
		);
	}

	// 1 · 周牌
	return (
		<View
			testID={props.testID ?? "weeknum-card"}
			role="group"
			accessibilityLabel={accessibility}
			style={{ width, maxWidth: "100%", padding: 24, borderRadius: 24, backgroundColor: T.surface, boxShadow: SHADOW }}
		>
			<View style={{ flexDirection: "row", alignItems: "center" }}>
				<Text style={{ fontFamily: MONO, fontSize: 9.5, lineHeight: 14, color: T.muted }}>{props.date}</Text>
				<View style={{ flex: 1 }} />
				<Text style={{ fontSize: 10, lineHeight: 14, color: T.muted }}>{r?.weekday ?? ""}</Text>
			</View>

			<View style={{ flexDirection: "row", alignItems: "baseline", gap: 5, paddingTop: 6 }}>
				<Text style={{ fontSize: 68, lineHeight: 72, fontWeight: "600", letterSpacing: -3, color: T.foreground }}>
					{r ? `${r.week}` : "—"}
				</Text>
				<Text style={{ fontSize: 12, lineHeight: 17, color: T.muted }}>周</Text>
			</View>
			<Text style={{ fontSize: 10.5, lineHeight: 15, color: T.muted }}>{r ? `ISO · ${r.isoYear}` : ""}</Text>

			<View style={{ marginTop: 20 }}>
				<View style={{ height: 3, borderRadius: 2, backgroundColor: T.surfaceSecondary, overflow: "hidden" }}>
					<View style={{ width: `${Math.min(100, progress * 100)}%`, height: "100%", borderRadius: 2, backgroundColor: T.foreground }} />
				</View>
				<View style={{ flexDirection: "row", justifyContent: "space-between", paddingTop: 6 }}>
					<Text style={{ fontFamily: MONO, fontSize: 9, lineHeight: 13, color: T.muted }}>1 月</Text>
					<Text style={{ fontSize: 9, lineHeight: 13, color: T.muted }}>{`第 ${r?.dayOfYear ?? 0} 天`}</Text>
					<Text style={{ fontFamily: MONO, fontSize: 9, lineHeight: 13, color: T.muted }}>12 月</Text>
				</View>
			</View>

			<View style={{ flexDirection: "row", gap: 12, marginTop: 14 }}>
				{[
					{ label: "季度", value: r ? `Q${r.quarter}` : "—" },
					{ label: "年内", value: r ? `${r.dayOfYear} / ${totalDays}` : "—" },
					{ label: "年份", value: r?.leap ? "闰年" : "平年" },
				].map((item) => (
					<View style={{ flex: 1 }}>
						<Text style={{ fontSize: 9, lineHeight: 13, color: T.muted }}>{item.label}</Text>
						<Text style={{ fontSize: 13, lineHeight: 18, fontWeight: "600", ...NUM, color: T.foreground }}>{item.value}</Text>
					</View>
				))}
			</View>

			<If when={!!props.note}>
				<View style={{ flexDirection: "row", alignItems: "center", gap: 5, paddingTop: 10 }}>
					<Icons name="info" size={10} color={T.muted} />
					<Text style={{ fontSize: 10, lineHeight: 14, color: T.muted, flex: 1, minWidth: 0, numberOfLines: 2 }}>{props.note}</Text>
				</View>
			</If>
		</View>
	);
}
