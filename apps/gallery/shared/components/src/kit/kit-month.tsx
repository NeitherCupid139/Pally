// MonthCard —— 月历卡：整月网格 + 标记日。
//
// 数据由调用方给（任务结果里的 ```month 围栏，见 `shared/ui/src/card-directive.ts`）：
// 月份与标记来自用户原话（同倒数日先例）；**星期对齐与行分布不进围栏**——
// 由本组件按真实日历确定性排版（周一起始），模型不写「周几」。
// marks 的 date 必须落在该月内（解析层校验），kind 只有四种语义色。
//
// 三档设计（画廊并排比对，`variant` 1 = 默认）：
//   1 极简网格：白色卡，数字为主，标记只是格下的小圆点，不做色块；
//   2 深色月历：固定深色卡，标记日抬成浅色格，标记清单在下方；
//   3 纸面月历：白色卡，大格子 + accent 软底，虚线下方接日程清单。

import { Text, View, type TextStyle } from "nsgo";
import { Icons } from "../Icons";
import { T } from "./kit";
import { isMediumWidget, widgetFrameStyle, type WidgetSizeInput } from "./kit-widget";

export type MonthVariant = 1 | 2 | 3;
export type MonthMarkKind = "holiday" | "deadline" | "birthday" | "milestone";

export interface MonthMark {
	/** 该月内的真实日历日 `YYYY-MM-DD`（解析层保证）。 */
	date: string;
	/** 标记名（「答辩」「元旦」）。 */
	label: string;
	kind?: MonthMarkKind;
}

export interface MonthCardProps {
	/** 月份 `YYYY-MM`（解析层保证真实月份）。 */
	month: string;
	/** 卡片标题（「下个月」）。 */
	title?: string;
	/** 标记日 0–12 条（解析层保证落在月内）。 */
	marks: MonthMark[];
	/** 脚注备注。 */
	note?: string;
	/** 设计档：1 极简网格（默认）/ 2 深色月历 / 3 纸面月历。 */
	variant?: MonthVariant;
	/** 卡片尺寸：small（300×300）/ medium（600×300）。 */
	size?: WidgetSizeInput;
	width?: number;
	testID?: string;
}

/** 标记日的语义色（假日红 / 截止橙 / 生日粉 / 里程碑蓝）。 */
export const MONTH_KIND_COLORS: Record<MonthMarkKind, string> = {
	holiday: "#D14343",
	deadline: "#E8833A",
	birthday: "#E36BAE",
	milestone: "#1C5FFB",
};

const MONTH_KIND_LABEL: Record<MonthMarkKind, string> = {
	holiday: "假日",
	deadline: "截止",
	birthday: "生日",
	milestone: "里程碑",
};

export function monthKindLabel(kind: MonthMarkKind | undefined): string {
	return kind ? MONTH_KIND_LABEL[kind] : "标记";
}

export function monthKindColor(kind: MonthMarkKind | undefined): string {
	return kind ? MONTH_KIND_COLORS[kind] : "#8A8FF0";
}

const pad2 = (n: number) => `${n < 10 ? "0" : ""}${n}`;

/** 月网格（纯函数，复制文本与测试共用）：周一起始；weeks 是周 × 7 的列，
 *  前后用 null 补位；不合法月份返回 null。 */
export function monthGrid(
	month: string,
): { year: number; monthIndex: number; days: number; weeks: (number | null)[][] } | null {
	const m = /^(\d{4})-(\d{2})$/.exec(month);
	if (!m) return null;
	const year = Number(m[1]);
	const monthIndex = Number(m[2]) - 1;
	if (monthIndex < 0 || monthIndex > 11) return null;
	const days = new Date(year, monthIndex + 1, 0).getDate();
	const firstDow = new Date(year, monthIndex, 1).getDay(); // 0 = 周日
	const lead = (firstDow + 6) % 7; // 周一起始的空位数
	const weeks: (number | null)[][] = [];
	let cursor = 1 - lead;
	while (cursor <= days) {
		const week: (number | null)[] = [];
		for (let i = 0; i < 7; i++) {
			const day = cursor + i;
			week.push(day >= 1 && day <= days ? day : null);
		}
		weeks.push(week);
		cursor += 7;
	}
	return { year, monthIndex, days, weeks };
}

/** 标记日 → 月内日号（「2027-01-08」 → 8）。 */
export function monthMarkDay(mark: { date: string }): number | null {
	const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(mark.date);
	return m ? Number(m[3]) : null;
}

const WEEKDAY_HEAD = ["一", "二", "三", "四", "五", "六", "日"];
const MONTH_NAMES = ["一月", "二月", "三月", "四月", "五月", "六月", "七月", "八月", "九月", "十月", "十一月", "十二月"];

const SHADOW =
	"0 0 0 1px rgba(0,0,0,0.04), 0 8px 32px -4px rgba(0,0,0,0.06), 0 1px 3px 0 rgba(0,0,0,0.04)";
const DARK_SHADOW =
	"0 0 0 1px rgba(0,0,0,0.04), 0 8px 32px -4px rgba(0,0,0,0.28), 0 1px 3px 0 rgba(0,0,0,0.22), inset 0 0 0 1px rgba(255,255,255,0.06)";
const MONO = "ui-monospace, SFMono-Regular, Menlo, monospace";
const INK = "#18181b";
const INK_FG = "#fafafa";
const INK_MUTED = "rgba(250,250,250,0.55)";
const INK_FAINT = "rgba(250,250,250,0.3)";
const INK_LINE = "rgba(250,250,250,0.10)";

const CELL: TextStyle = {
	flex: 1,
	alignItems: "center",
	justifyContent: "center",
};

export function MonthCard(props: MonthCardProps) {
	const grid = monthGrid(props.month);
	// 解析层已保证月份合法；防御式兜底（理论上不可达）。
	const weeks = grid?.weeks ?? [];
	const byDay = new Map<number, MonthMark>();
	for (const mark of props.marks) {
		const day = monthMarkDay(mark);
		if (day !== null) byDay.set(day, mark);
	}
	const year = grid?.year ?? 0;
	const mon = grid ? grid.monthIndex + 1 : 1;
	const variant = props.variant ?? 1;
	const frame = widgetFrameStyle(props.size, props.width);
	const accessibility = `月历 ${props.month}，${props.marks.length} 个标记`;

	if (variant === 2) {
		return (
			<View
				testID={props.testID ?? "month-card"}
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
				<View style={{ flexDirection: "row", alignItems: "baseline", gap: 8 }}>
					<Text style={{ flex: 1, minWidth: 0, fontSize: 15.5, lineHeight: 21, fontWeight: "600", color: INK_FG }}>
						{`${year} 年 ${mon} 月`}
					</Text>
					<Text style={{ fontFamily: MONO, fontSize: 9.5, lineHeight: 14, color: INK_MUTED }}>
						{props.title ?? `${props.marks.length} 个标记`}
					</Text>
				</View>

				<View style={{ marginTop: 14 }}>
					<View style={{ flexDirection: "row" }}>
						{WEEKDAY_HEAD.map((w, i) => (
							<Text
								style={{
									...CELL,
									fontSize: 9,
									lineHeight: 13,
									color: i >= 5 ? INK_FAINT : INK_MUTED,
									paddingBottom: 4,
								}}
							>
								{w}
							</Text>
						))}
					</View>
					{weeks.map((week) => (
						<View style={{ flexDirection: "row" }}>
							{week.map((day, di) => {
								if (day === null) return <View style={{ flex: 1, height: 30 }} />;
								const mark = byDay.get(day);
								return (
									<View style={{ flex: 1, height: 30, alignItems: "center", justifyContent: "center" }}>
										<View
											style={{
												width: 26,
												height: 26,
												borderRadius: 8,
												alignItems: "center",
												justifyContent: "center",
												backgroundColor: mark ? "rgba(250,250,250,0.10)" : "transparent",
											}}
										>
											<Text
												style={{
													fontSize: 11.5,
													lineHeight: 15,
													fontVariant: ["tabular-nums"],
													fontWeight: mark ? "700" : "400",
													color: mark ? INK_FG : di >= 5 ? INK_MUTED : INK_FG,
												}}
											>
												{day}
											</Text>
										</View>
										<View
											style={{
												width: 3.5,
												height: 3.5,
												borderRadius: 2,
												backgroundColor: mark ? monthKindColor(mark.kind) : "transparent",
											}}
										/>
									</View>
								);
							})}
						</View>
					))}
				</View>

				<If when={props.marks.length > 0}>
					<View style={{ height: 1, marginTop: 12, marginBottom: 4, backgroundColor: INK_LINE }} />
					{props.marks.map((mark) => (
						<View style={{ flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 6 }}>
							<View style={{ width: 5, height: 5, borderRadius: 3, backgroundColor: monthKindColor(mark.kind), flexShrink: 0 }} />
							<Text style={{ fontFamily: MONO, fontSize: 10, lineHeight: 15, color: INK_FAINT, width: 34, flexShrink: 0 }}>
								{mark.date.slice(5)}
							</Text>
							<Text style={{ fontSize: 12, lineHeight: 17, fontWeight: "500", color: INK_FG, flex: 1, minWidth: 0, numberOfLines: 1 }}>
								{mark.label}
							</Text>
							<Text style={{ fontSize: 9.5, lineHeight: 14, color: INK_MUTED, flexShrink: 0 }}>{monthKindLabel(mark.kind)}</Text>
						</View>
					))}
				</If>

				<If when={!!props.note}>
					<View style={{ height: 1, marginTop: 10, marginBottom: 10, backgroundColor: INK_LINE }} />
					<Text style={{ fontSize: 10, lineHeight: 14, color: INK_MUTED, numberOfLines: 1 }}>{props.note}</Text>
				</If>
			</View>
		);
	}

	if (variant === 3) {
		return (
			<View
				testID={props.testID ?? "month-card"}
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
					<Text style={{ flex: 1, minWidth: 0, fontSize: 16, lineHeight: 22, fontWeight: "600", color: T.foreground }}>
						{`${year} 年 ${mon} 月`}
					</Text>
					<Text style={{ fontSize: 10, lineHeight: 14, color: T.muted }}>{props.title ?? `${props.marks.length} 个标记`}</Text>
				</View>

				<View style={{ marginTop: 12 }}>
					<View style={{ flexDirection: "row" }}>
						{WEEKDAY_HEAD.map((w, i) => (
							<Text
								style={{
									...CELL,
									fontSize: 9.5,
									lineHeight: 13,
									color: i >= 5 ? T.muted : T.foreground,
									opacity: i >= 5 ? 1 : 0.55,
									paddingBottom: 5,
								}}
							>
								{w}
							</Text>
						))}
					</View>
					{weeks.map((week) => (
						<View style={{ flexDirection: "row" }}>
							{week.map((day) => {
								if (day === null) return <View style={{ flex: 1, height: 36 }} />;
								const mark = byDay.get(day);
								return (
									<View style={{ flex: 1, height: 36, alignItems: "center", justifyContent: "center" }}>
										<View
											style={{
												width: 30,
												height: 30,
												borderRadius: 10,
												alignItems: "center",
												justifyContent: "center",
												backgroundColor: mark ? T.accentSoft : "transparent",
											}}
										>
											<Text
												style={{
													fontSize: 12,
													lineHeight: 16,
													fontVariant: ["tabular-nums"],
													fontWeight: mark ? "700" : "400",
													color: mark ? T.accentSoftFg : T.foreground,
												}}
											>
												{day}
											</Text>
										</View>
									</View>
								);
							})}
						</View>
					))}
				</View>

				<If when={props.marks.length > 0}>
					<View style={{ borderTopWidth: 1, borderTopColor: T.separator, borderStyle: "dashed", marginTop: 14 }} />
					{props.marks.map((mark) => {
						const day = monthMarkDay(mark);
						return (
							<View style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingTop: 12 }}>
								<View style={{ width: 3, height: 26, borderRadius: 2, backgroundColor: monthKindColor(mark.kind), flexShrink: 0 }} />
								<Text
									style={{
										fontFamily: MONO,
										fontSize: 19,
										lineHeight: 24,
										fontWeight: "600",
										fontVariant: ["tabular-nums"],
										color: T.foreground,
										width: 30,
										flexShrink: 0,
									}}
								>
									{day === null ? "--" : pad2(day)}
								</Text>
								<View style={{ flex: 1, minWidth: 0 }}>
									<Text style={{ fontSize: 13, lineHeight: 18, fontWeight: "600", color: T.foreground, numberOfLines: 1 }}>
										{mark.label}
									</Text>
									<Text style={{ fontSize: 10, lineHeight: 14, color: T.muted }}>
										{`${mark.date.slice(5)} · ${monthKindLabel(mark.kind)}`}
									</Text>
								</View>
							</View>
						);
					})}
				</If>

				<If when={!!props.note}>
					<View style={{ flexDirection: "row", alignItems: "center", gap: 5, paddingTop: 12 }}>
						<Icons name="calendar-days" size={10} color={T.muted} />
						<Text style={{ fontSize: 10, lineHeight: 14, color: T.muted, flex: 1, minWidth: 0, numberOfLines: 1 }}>{props.note}</Text>
					</View>
				</If>
			</View>
		);
	}

	// 1 · 极简网格：数字为主，标记只留小圆点
	return (
		<View
			testID={props.testID ?? "month-card"}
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
				<Text style={{ flex: 1, minWidth: 0, fontSize: 22, lineHeight: 28, fontWeight: "700", letterSpacing: -0.5, color: T.foreground }}>
					{MONTH_NAMES[mon - 1]}
				</Text>
				<Text style={{ fontFamily: MONO, fontSize: 10.5, lineHeight: 15, color: T.muted }}>
					{props.title ? `${year} · ${props.title}` : `${year}`}
				</Text>
			</View>

			<View style={{ marginTop: 14 }}>
				<View style={{ flexDirection: "row" }}>
					{WEEKDAY_HEAD.map((w, i) => (
						<Text
							style={{
								...CELL,
								fontSize: 9,
								lineHeight: 13,
								color: T.muted,
								paddingBottom: 6,
							}}
						>
							{w}
						</Text>
					))}
				</View>
				{weeks.map((week) => (
					<View style={{ flexDirection: "row" }}>
						{week.map((day, di) => {
							if (day === null) return <View style={{ flex: 1, height: 32 }} />;
							const mark = byDay.get(day);
							return (
								<View style={{ flex: 1, height: 32, alignItems: "center", justifyContent: "center", gap: 2 }}>
									<Text
										style={{
											fontSize: 12.5,
											lineHeight: 16,
											fontVariant: ["tabular-nums"],
											fontWeight: mark ? "700" : "400",
											color: mark ? T.foreground : di >= 5 ? T.muted : T.foreground,
											opacity: mark || di < 5 ? 1 : 0.75,
										}}
									>
										{day}
									</Text>
									<View
										style={{
											width: 4,
											height: 4,
											borderRadius: 2,
											backgroundColor: mark ? monthKindColor(mark.kind) : "transparent",
										}}
									/>
								</View>
							);
						})}
					</View>
				))}
			</View>

			<If when={props.marks.length > 0}>
				<View style={{ height: 1, marginTop: 12, marginBottom: 10, backgroundColor: T.surfaceSeparator }} />
				<View style={{ flexDirection: "row", flexWrap: "wrap", gap: 12 }}>
					{props.marks.map((mark) => (
						<View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
							<View style={{ width: 5, height: 5, borderRadius: 3, backgroundColor: monthKindColor(mark.kind) }} />
							<Text style={{ fontFamily: MONO, fontSize: 10, lineHeight: 15, color: T.muted }}>{mark.date.slice(8)}</Text>
							<Text style={{ fontSize: 11.5, lineHeight: 16, fontWeight: "500", color: T.foreground, numberOfLines: 1 }}>
								{mark.label}
							</Text>
						</View>
					))}
				</View>
			</If>

			<If when={!!props.note}>
				<Text style={{ fontSize: 10, lineHeight: 14, color: T.muted, paddingTop: 10, numberOfLines: 1 }}>{props.note}</Text>
			</If>
		</View>
	);
}
