// DateDiffCard —— 日期间隔卡：两个日期之间隔多久。
//
// 数据由调用方给（任务结果里的 ```datediff 围栏，见 `shared/ui/src/card-directive.ts`）：
// 两个日期来自用户原话（同倒数日先例，date 必须是真实日历日）；**间隔天数 / 工作日
// 数 / 星期几不进围栏**——本组件在渲染时算，模型不写「还有 45 天」。
//
// 「工作日」按周一至周五计，**不含法定节假日**——节假日各地不同，界面不猜，
// 卡片脚注写明这一口径。

import { Text, View, type TextStyle, type ViewStyle } from "nsh";
import { Icons } from "../Icons";
import { T } from "./kit";

export interface DateDiffCardProps {
	/** 标题（「距离项目上线」）。 */
	title?: string;
	/** 起始日 `YYYY-MM-DD`（真实日历日）。 */
	from: string;
	/** 结束日 `YYYY-MM-DD`（真实日历日，不早于 from）。 */
	to: string;
	/** 脚注备注。 */
	note?: string;
	width?: number;
	testID?: string;
}

/** 间隔结果（纯函数，复制文本与测试共用）。 */
export interface DateDiffReport {
	/** 相隔天数（含头不含尾，即 to - from）。 */
	days: number;
	/** 其中的工作日（周一至周五）数。 */
	workdays: number;
	/** 其中的周末天数。 */
	weekendDays: number;
	/** 大致周数。 */
	weeks: number;
	/** 结束日的星期（0 = 周一 … 6 = 周日）。 */
	toWeekday: number;
	/** 结束日的星期中文。 */
	toWeekdayText: string;
}

const WEEKDAY = ["周一", "周二", "周三", "周四", "周五", "周六", "周日"];

/** `YYYY-MM-DD` → 本地零点时间戳；非法日期返回 null。 */
function parseYmd(date: string): number | null {
	const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
	if (!m) return null;
	const year = Number(m[1]);
	const month = Number(m[2]);
	const day = Number(m[3]);
	if (month < 1 || month > 12 || day < 1 || day > 31) return null;
	const d = new Date(year, month - 1, day);
	// 反查：2026-02-30 这类会溢出成 3 月，判回非法。
	if (d.getFullYear() !== year || d.getMonth() !== month - 1 || d.getDate() !== day) return null;
	return d.getTime();
}

/** 间隔推算（纯函数）：自然日差、工作日、周末、周数与结束日星期。 */
export function dateDiffReport(from: string, to: string): DateDiffReport | null {
	const a = parseYmd(from);
	const b = parseYmd(to);
	if (a === null || b === null || b < a) return null;
	const days = Math.round((b - a) / 86400000);
	let workdays = 0;
	let weekendDays = 0;
	// 用 UTC 日历日迭代，避免夏令时导致少一天 / 多一天。
	const cursor = new Date(a);
	for (let i = 0; i < days; i++) {
		cursor.setDate(cursor.getDate() + 1);
		const dow = cursor.getDay(); // 0 = 周日
		if (dow === 0 || dow === 6) weekendDays++;
		else workdays++;
	}
	const endDow = new Date(b).getDay();
	const toWeekday = (endDow + 6) % 7; // 周一起始
	return {
		days,
		workdays,
		weekendDays,
		weeks: Math.floor(days / 7),
		toWeekday,
		toWeekdayText: WEEKDAY[toWeekday],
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

export function DateDiffCard(props: DateDiffCardProps) {
	const r = dateDiffReport(props.from, props.to);
	return (
		<View
			testID={props.testID ?? "datediff-card"}
			role="group"
			accessibilityLabel={`${props.from} 到 ${props.to} 相隔 ${r?.days ?? 0} 天，其中工作日 ${r?.workdays ?? 0} 天`}
			style={{
				...CARD,
				width: props.width ?? 336,
				backgroundColor: T.surface,
				boxShadow:
					"0 0 0 1px rgba(0,0,0,0.04), 0 8px 32px -4px rgba(0,0,0,0.06), 0 1px 3px 0 rgba(0,0,0,0.04)",
			}}
		>
			{/* 头：标题 + 区间 */}
			<View style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 16, paddingTop: 16, paddingBottom: 4 }}>
				<View style={{ width: 34, height: 34, borderRadius: 11, alignItems: "center", justifyContent: "center", backgroundColor: T.accentSoft }}>
					<Icons name="calendar-range" size={18} color={T.accentSoftFg} />
				</View>
				<View style={{ flex: 1, minWidth: 0 }}>
					<Text style={{ fontSize: 15, lineHeight: 20, fontWeight: "600", numberOfLines: 1, color: T.foreground }}>
						{props.title ?? "日期间隔"}
					</Text>
					<Text style={{ ...NUM, fontSize: 11, lineHeight: 15, color: T.muted, numberOfLines: 1 }}>
						{`${props.from} → ${props.to}`}
					</Text>
				</View>
			</View>

			{/* 主行：相隔天数 + 结束日星期 */}
			<View style={{ paddingHorizontal: 16, paddingTop: 12 }}>
				<View
					style={{
						borderRadius: 14,
						paddingHorizontal: 14,
						paddingVertical: 12,
						backgroundColor: T.accentSoft,
						flexDirection: "row",
						alignItems: "center",
						gap: 12,
					}}
				>
					<View style={{ flex: 1, minWidth: 0 }}>
						<Text style={{ fontSize: 11, lineHeight: 15, color: T.accentSoftFg }}>相隔</Text>
						<View style={{ flexDirection: "row", alignItems: "baseline", gap: 6 }}>
							<Text style={{ ...NUM, fontSize: 34, lineHeight: 40, fontWeight: "700", color: T.accentSoftFg }}>
								{r?.days ?? 0}
							</Text>
							<Text style={{ fontSize: 13, lineHeight: 18, color: T.accentSoftFg }}>天</Text>
						</View>
					</View>
					<View style={{ alignItems: "flex-end", flexShrink: 0 }}>
						<Text style={{ fontSize: 11, lineHeight: 15, color: T.accentSoftFg }}>结束日</Text>
						<Text style={{ fontSize: 17, lineHeight: 22, fontWeight: "600", color: T.accentSoftFg }}>
							{r?.toWeekdayText ?? ""}
						</Text>
					</View>
				</View>
			</View>

			{/* 工作日 / 周末 / 周数 */}
			<View style={{ paddingHorizontal: 16, paddingTop: 12, gap: 6 }}>
				<View style={{ flexDirection: "row", gap: 8 }}>
					<View style={{ flex: 1, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 9, backgroundColor: T.surfaceSecondary }}>
						<Text style={{ fontSize: 11, lineHeight: 15, color: T.muted }}>工作日</Text>
						<Text style={{ ...NUM, fontSize: 19, lineHeight: 24, fontWeight: "700", color: T.foreground }}>
							{r?.workdays ?? 0}
						</Text>
					</View>
					<View style={{ flex: 1, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 9, backgroundColor: T.surfaceSecondary }}>
						<Text style={{ fontSize: 11, lineHeight: 15, color: T.muted }}>周末</Text>
						<Text style={{ ...NUM, fontSize: 19, lineHeight: 24, fontWeight: "700", color: T.foreground }}>
							{r?.weekendDays ?? 0}
						</Text>
					</View>
					<View style={{ flex: 1, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 9, backgroundColor: T.surfaceSecondary }}>
						<Text style={{ fontSize: 11, lineHeight: 15, color: T.muted }}>约合周数</Text>
						<Text style={{ ...NUM, fontSize: 19, lineHeight: 24, fontWeight: "700", color: T.foreground }}>
							{r?.weeks ?? 0}
						</Text>
					</View>
				</View>
			</View>

			{/* 脚：口径说明 */}
			<View style={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: 16 }}>
				<View style={{ height: 1, marginBottom: 10, backgroundColor: T.surfaceSeparator }} />
				<View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
					<Icons name="calendar-range" size={11} color={T.muted} />
					<Text style={{ fontSize: 11, lineHeight: 15, color: T.muted, flex: 1, minWidth: 0, numberOfLines: 2 }}>
						{props.note ?? "日期来自你的原话 · 天数与工作日由界面算，工作日不含法定节假日"}
					</Text>
				</View>
			</View>
		</View>
	);
}
