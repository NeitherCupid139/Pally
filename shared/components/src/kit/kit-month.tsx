// MonthCard —— 月历卡：整月网格 + 标记日。
//
// 数据由调用方给（任务结果里的 ```month 围栏，见 `shared/ui/src/card-directive.ts`）：
// 月份与标记来自用户原话（同倒数日先例）；**星期对齐与行分布不进围栏**——
// 由本组件按真实日历确定性排版（周一起始），模型不写「周几」。
// marks 的 date 必须落在该月内（解析层校验），kind 只有四种语义色。

import { Text, View, type TextStyle, type ViewStyle } from "nsh";
import { Icons } from "../Icons";
import { T } from "./kit";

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

const CARD: ViewStyle = {
	width: 336,
	maxWidth: "100%",
	borderRadius: 24,
	overflow: "hidden",
};

const CELL: TextStyle = {
	width: 34,
	height: 28,
	alignItems: "center",
	justifyContent: "center",
	borderRadius: 9,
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
	return (
		<View
			testID={props.testID ?? "month-card"}
			role="group"
			accessibilityLabel={`月历 ${props.month}，${props.marks.length} 个标记`}
			style={{
				...CARD,
				width: props.width ?? 336,
				backgroundColor: T.surface,
				boxShadow:
					"0 0 0 1px rgba(0,0,0,0.04), 0 8px 32px -4px rgba(0,0,0,0.06), 0 1px 3px 0 rgba(0,0,0,0.04)",
			}}
		>
			{/* 头：月份 + 标记数角标 */}
			<View style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 16, paddingTop: 16, paddingBottom: 4 }}>
				<View style={{ width: 34, height: 34, borderRadius: 11, alignItems: "center", justifyContent: "center", backgroundColor: T.accentSoft }}>
					<Icons name="calendar-days" size={18} color={T.accentSoftFg} />
				</View>
				<View style={{ flex: 1, minWidth: 0 }}>
					<Text style={{ fontSize: 15, lineHeight: 20, fontWeight: "600", numberOfLines: 1, color: T.foreground }}>
						{props.title ?? `${year} 年 ${mon} 月`}
					</Text>
					<Text style={{ fontSize: 11, lineHeight: 15, color: T.muted, numberOfLines: 1 }}>
						{`${props.month} · 星期一为一周之始`}
					</Text>
				</View>
				<View style={{ paddingHorizontal: 9, paddingVertical: 4, borderRadius: 999, backgroundColor: T.accentSoft, flexShrink: 0 }}>
					<Text style={{ fontSize: 11, lineHeight: 15, fontWeight: "600", fontVariant: ["tabular-nums"], color: T.accentSoftFg }}>
						{`${props.marks.length} 个标记`}
					</Text>
				</View>
			</View>

			{/* 网格：表头 + 周 */}
			<View style={{ paddingHorizontal: 12, paddingTop: 10, gap: 2 }}>
				<View style={{ flexDirection: "row" }}>
					{WEEKDAY_HEAD.map((w) => (
						<View style={{ ...CELL, height: 20 }}>
							<Text style={{ fontSize: 10.5, lineHeight: 14, color: T.muted }}>{w}</Text>
						</View>
					))}
				</View>
				{weeks.map((week, wi) => (
					<View style={{ flexDirection: "row" }}>
						{week.map((day, di) => {
							if (day === null) return <View style={CELL} />;
							const mark = byDay.get(day);
							const color = mark ? monthKindColor(mark.kind) : undefined;
							return (
								<View style={{ ...CELL, ...(mark ? { backgroundColor: T.accentSoft } : {}) }}>
									<Text
										style={{
											fontSize: 12.5,
											lineHeight: 16,
											fontVariant: ["tabular-nums"],
											fontWeight: mark ? "700" : "400",
											color: mark ? T.accentSoftFg : T.foreground,
										}}
									>
										{day}
									</Text>
									{mark ? <View style={{ width: 4, height: 4, borderRadius: 2, backgroundColor: color, marginTop: 2 }} /> : null}
								</View>
							);
						})}
					</View>
				))}
			</View>

			{/* 标记清单：日期 + 名称 + 类型 */}
			<If when={props.marks.length > 0}>
				<View style={{ paddingHorizontal: 16, paddingTop: 10, gap: 6 }}>
					{props.marks.map((mark) => (
						<View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
							<View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: monthKindColor(mark.kind), flexShrink: 0 }} />
							<Text style={{ fontSize: 11.5, lineHeight: 16, fontVariant: ["tabular-nums"], color: T.muted, flexShrink: 0 }}>
								{mark.date.slice(5)}
							</Text>
							<Text style={{ fontSize: 12.5, lineHeight: 17, fontWeight: "600", color: T.foreground, flex: 1, minWidth: 0, numberOfLines: 1 }}>
								{mark.label}
							</Text>
							<Text style={{ fontSize: 10.5, lineHeight: 14, color: T.muted, flexShrink: 0 }}>{monthKindLabel(mark.kind)}</Text>
						</View>
					))}
				</View>
			</If>

			{/* 脚：口径说明 */}
			<View style={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: 16 }}>
				<View style={{ height: 1, marginBottom: 10, backgroundColor: T.surfaceSeparator }} />
				<View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
					<Icons name="calendar-days" size={11} color={T.muted} />
					<Text style={{ fontSize: 11, lineHeight: 15, color: T.muted, flex: 1, minWidth: 0, numberOfLines: 1 }}>
						{props.note ?? "标记来自你的原话 · 星期与排版由界面按真实日历算"}
					</Text>
				</View>
			</View>
		</View>
	);
}
