// DateDiffCard —— 日期间隔卡：两个日期之间隔多久。
//
// 数据由调用方给（任务结果里的 ```datediff 围栏，见 `shared/ui/src/card-directive.ts`）：
// 两个日期来自用户原话（同倒数日先例，date 必须是真实日历日）；**间隔天数 / 工作日
// 数 / 星期几不进围栏**——本组件在渲染时算，模型不写「还有 45 天」。
//
// 「工作日」按周一至周五计，**不含法定节假日**——节假日各地不同，界面不猜，
// 卡片脚注写明这一口径。
//
// 三档设计（画廊并排比对，`variant` 1 = 默认）：
//   1 读数：白色卡，一个天数做主读数，工作日 / 周末 / 周数只留一行细字；
//   2 深色周刻度：固定深色卡，天数 + 一条按周打点的刻度尺；
//   3 间隔票：白色纸面、mono 与虚线，同小票 / 登机牌的票面语汇。

import { Text, View, type TextStyle } from "nsgo";
import { Icons } from "../Icons";
import { T } from "./kit";
import { isMediumWidget, widgetFrameStyle, type WidgetSizeInput } from "./kit-widget";
import { parseYmdTime } from "./date-ymd";

export type DateDiffVariant = 1 | 2 | 3;

export interface DateDiffCardProps {
	/** 标题（「距离项目上线」）。 */
	title?: string;
	/** 起始日 `YYYY-MM-DD`（真实日历日）。 */
	from: string;
	/** 结束日 `YYYY-MM-DD`（真实日历日，不早于 from）。 */
	to: string;
	/** 脚注备注。 */
	note?: string;
	/** 设计档：1 读数（默认）/ 2 深色周刻度 / 3 间隔票。 */
	variant?: DateDiffVariant;
	/** 卡片尺寸：small（300×300）/ medium（600×300）。 */
	size?: WidgetSizeInput;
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

/** 间隔推算（纯函数）：自然日差、工作日、周末、周数与结束日星期。 */
export function dateDiffReport(from: string, to: string): DateDiffReport | null {
	const a = parseYmdTime(from);
	const b = parseYmdTime(to);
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

export function DateDiffCard(props: DateDiffCardProps) {
	const r = dateDiffReport(props.from, props.to);
	const variant = props.variant ?? 1;
	const frame = widgetFrameStyle(props.size, props.width);
	const days = r?.days ?? 0;
	const dotted = (s: string) => s.replace(/-/g, ".");
	const accessibility = `${props.from} 到 ${props.to} 相隔 ${days} 天，其中工作日 ${r?.workdays ?? 0} 天`;

	if (variant === 2) {
		return (
			<View
				testID={props.testID ?? "datediff-card"}
				role="group"
				accessibilityLabel={accessibility}
				style={{
					...frame,
					padding: 24,
					borderRadius: 24,
					backgroundColor: INK,
					boxShadow: DARK_SHADOW,
				}}
			>
				<View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
					<Text style={{ flex: 1, minWidth: 0, fontSize: 12, lineHeight: 16, color: INK_MUTED, numberOfLines: 1 }}>
						{props.title ?? "日期间隔"}
					</Text>
					<Text style={{ fontFamily: MONO, fontSize: 9.5, lineHeight: 14, color: INK_FAINT }}>
						{r?.toWeekdayText ?? ""}
					</Text>
				</View>

				<View style={{ flexDirection: "row", alignItems: "baseline", gap: 8, paddingTop: 6 }}>
					<Text
						style={{
							fontSize: 68,
							lineHeight: 74,
							fontWeight: "600",
							fontVariant: ["tabular-nums"],
							letterSpacing: -3,
							color: INK_FG,
						}}
					>
						{days}
					</Text>
					<Text style={{ fontSize: 13, lineHeight: 18, color: INK_MUTED }}>天</Text>
				</View>
				<Text style={{ fontFamily: MONO, fontSize: 10, lineHeight: 15, color: INK_MUTED }}>
					{`${dotted(props.from)} → ${dotted(props.to)}`}
				</Text>

				{/* 周刻度：每个 7 天打一格，天数少时不至于空 */}
				<View style={{ marginTop: 22 }}>
					<View style={{ height: 1, backgroundColor: INK_LINE }} />
					<View style={{ flexDirection: "row", justifyContent: "space-between", marginTop: -3 }}>
						{Array.from({ length: Math.min(13, Math.floor(days / 7) + 1) }).map((_, i) => (
							<View style={{ width: 1, height: 7, backgroundColor: i === 0 ? INK_FG : "rgba(250,250,250,0.28)" }} />
						))}
					</View>
					<View style={{ flexDirection: "row", justifyContent: "space-between", paddingTop: 5 }}>
						<Text style={{ fontFamily: MONO, fontSize: 9, lineHeight: 13, color: INK_FAINT }}>{dotted(props.from.slice(5))}</Text>
						<Text style={{ fontSize: 9, lineHeight: 13, color: INK_FAINT }}>{`${r?.weeks ?? 0} 周`}</Text>
						<Text style={{ fontFamily: MONO, fontSize: 9, lineHeight: 13, color: INK_FAINT }}>{dotted(props.to.slice(5))}</Text>
					</View>
				</View>

				<View style={{ height: 1, marginTop: 18, backgroundColor: INK_LINE }} />
				<View style={{ flexDirection: "row", paddingTop: 12 }}>
					{[
						["工作日", `${r?.workdays ?? 0}`],
						["周末", `${r?.weekendDays ?? 0}`],
						["约合", `${r?.weeks ?? 0} 周`],
					].map(([label, value], index) => (
						<View
							style={{
								flex: 1,
								gap: 1,
								paddingLeft: index === 0 ? 0 : 12,
								borderLeftWidth: index === 0 ? 0 : 1,
								borderLeftColor: INK_LINE,
							}}
						>
							<Text style={{ fontSize: 9.5, lineHeight: 13, color: INK_FAINT }}>{label}</Text>
							<Text style={{ ...NUM, fontSize: 14, lineHeight: 19, fontWeight: "600", color: INK_FG }}>{value}</Text>
						</View>
					))}
				</View>
			</View>
		);
	}

	if (variant === 3) {
		return (
			<View
				testID={props.testID ?? "datediff-card"}
				role="group"
				accessibilityLabel={accessibility}
				style={{
					...frame,
					padding: 24,
					borderRadius: 24,
					backgroundColor: T.surface,
					boxShadow: SHADOW,
				}}
			>
				<View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
					<Text style={{ fontFamily: MONO, fontSize: 9, lineHeight: 13, fontWeight: "600", letterSpacing: 1.4, color: T.muted }}>
						DATEDIFF
					</Text>
					<View style={{ flex: 1 }} />
					<Text style={{ fontSize: 10.5, lineHeight: 14, color: T.muted, numberOfLines: 1 }}>{props.title ?? "日期间隔"}</Text>
				</View>

				<View style={{ flexDirection: "row", alignItems: "flex-end", justifyContent: "space-between", paddingTop: 10 }}>
					<View style={{ flexDirection: "row", alignItems: "baseline", gap: 6 }}>
						<Text
							style={{
								fontSize: 54,
								lineHeight: 58,
								fontWeight: "600",
								fontVariant: ["tabular-nums"],
								letterSpacing: -2,
								color: T.foreground,
							}}
						>
							{days}
						</Text>
						<Text style={{ fontSize: 12.5, lineHeight: 18, color: T.muted }}>天</Text>
					</View>
					<View style={{ alignItems: "flex-end" }}>
						<Text style={{ fontFamily: MONO, fontSize: 9.5, lineHeight: 14, color: T.muted }}>{props.to}</Text>
						<Text style={{ fontSize: 11.5, lineHeight: 16, color: T.muted }}>{`结束于${r?.toWeekdayText ?? ""}`}</Text>
					</View>
				</View>

				<View style={{ borderTopWidth: 1, borderTopColor: T.separator, borderStyle: "dashed", marginTop: 14, marginBottom: 6 }} />

				{[
					["工作日", `${r?.workdays ?? 0} 天`],
					["周末", `${r?.weekendDays ?? 0} 天`],
					["约合周数", `${r?.weeks ?? 0} 周`],
					["起止", `${dotted(props.from.slice(5))} → ${dotted(props.to.slice(5))}`],
				].map(([label, value]) => (
					<View style={{ flexDirection: "row", alignItems: "baseline", gap: 8, paddingVertical: 7 }}>
						<Text style={{ fontSize: 11.5, lineHeight: 16, color: T.muted }}>{label}</Text>
						<View style={{ flex: 1, borderBottomWidth: 1, borderBottomColor: T.separatorTertiary, borderStyle: "dotted", marginBottom: 3 }} />
						<Text style={{ fontFamily: MONO, fontSize: 12, lineHeight: 17, fontWeight: "600", color: T.foreground, ...NUM }}>
							{value}
						</Text>
					</View>
				))}

				<If when={!!props.note}>
					<View style={{ flexDirection: "row", alignItems: "center", gap: 5, paddingTop: 8 }}>
						<Icons name="info" size={10} color={T.muted} />
						<Text style={{ fontSize: 10, lineHeight: 14, color: T.muted, flex: 1, minWidth: 0, numberOfLines: 2 }}>
							{props.note}
						</Text>
					</View>
				</If>
			</View>
		);
	}

	// 1 · 读数：一个数字撑起整张卡
	return (
		<View
			testID={props.testID ?? "datediff-card"}
			role="group"
			accessibilityLabel={accessibility}
			style={{
				...frame,
				padding: 24,
				borderRadius: 24,
				backgroundColor: T.surface,
				boxShadow: SHADOW,
			}}
		>
			<View style={{ flexDirection: "row", alignItems: "baseline", gap: 8 }}>
				<Text style={{ flex: 1, minWidth: 0, fontSize: 16, lineHeight: 22, fontWeight: "600", color: T.foreground, numberOfLines: 1 }}>
					{props.title ?? "日期间隔"}
				</Text>
				<Text style={{ fontFamily: MONO, fontSize: 9.5, lineHeight: 14, color: T.muted, flexShrink: 0 }}>{props.from}</Text>
			</View>

			<View style={{ flexDirection: "row", alignItems: "flex-end", justifyContent: "space-between", paddingTop: 10 }}>
				<View style={{ flexDirection: "row", alignItems: "baseline", gap: 7 }}>
					<Text
						style={{
							fontSize: 62,
							lineHeight: 66,
							fontWeight: "600",
							fontVariant: ["tabular-nums"],
							letterSpacing: -2.5,
							color: T.foreground,
						}}
					>
						{days}
					</Text>
					<Text style={{ fontSize: 13, lineHeight: 18, color: T.muted }}>天</Text>
				</View>
				<View style={{ alignItems: "flex-end", paddingBottom: 6 }}>
					<Text style={{ fontSize: 10, lineHeight: 14, color: T.muted }}>结束日</Text>
					<Text style={{ fontSize: 14, lineHeight: 19, fontWeight: "600", color: T.foreground }}>
						{r?.toWeekdayText ?? "—"}
					</Text>
				</View>
			</View>
			<Text style={{ fontFamily: MONO, fontSize: 10, lineHeight: 15, color: T.muted }}>
				{`${dotted(props.from)} → ${dotted(props.to)}`}
			</Text>

			<View style={{ height: 1, marginTop: 18, backgroundColor: T.surfaceSeparator }} />
			<View style={{ flexDirection: "row", paddingTop: 12 }}>
				{[
					["工作日", `${r?.workdays ?? 0}`],
					["周末", `${r?.weekendDays ?? 0}`],
					["约合", `${r?.weeks ?? 0} 周`],
				].map(([label, value], index) => (
					<View
						style={{
							flex: 1,
							gap: 2,
							paddingLeft: index === 0 ? 0 : 12,
							borderLeftWidth: index === 0 ? 0 : 1,
							borderLeftColor: T.surfaceSeparator,
						}}
					>
						<Text style={{ fontSize: 10, lineHeight: 14, color: T.muted }}>{label}</Text>
						<Text style={{ ...NUM, fontSize: 15, lineHeight: 20, fontWeight: "600", color: T.foreground }}>{value}</Text>
					</View>
				))}
			</View>

			<If when={!!props.note}>
				<Text style={{ fontSize: 10.5, lineHeight: 15, color: T.muted, paddingTop: 12, numberOfLines: 2 }}>{props.note}</Text>
			</If>
		</View>
	);
}
