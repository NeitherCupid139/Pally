// HabitCard —— 习惯打卡卡：最近两周的打卡格 + 连续天数。
//
// 数据由调用方给（任务结果里的 ```habit 围栏，见 `shared/ui/src/card-directive.ts`）：
// 打卡记录必须来自用户原话或工具结果（真实来源，同待办先例）；连续天数由本组件
// 在渲染时**确定性**计算（从最近一次记录往前数，断档即停），模型不写 streak。

import { Clipboard, Text, View, signal, type TextStyle, type ViewStyle } from "nsh";
import { Icons } from "../Icons";
import { T } from "./kit";

/** 一天的打卡记录：date 是本地时区 `YYYY-MM-DD`，done 必填。 */
export interface HabitDay {
	date: string;
	done: boolean;
}

export interface HabitCardProps {
	/** 习惯名（「早起」「每天读书」）。 */
	name: string;
	/** 最近的打卡记录，1–14 天（解析层保证；顺序不限，组件按日期排序）。 */
	days: HabitDay[];
	/** 脚注备注（记录来源等）。 */
	note?: string;
	width?: number;
	testID?: string;
}

const CARD: ViewStyle = {
	width: 336,
	maxWidth: "100%",
	borderRadius: 24,
	overflow: "hidden",
};

const CELL = 38;

/** 解析 `YYYY-MM-DD` 为本地日历日；非法（2 月 30 日等）返回 null。 */
function parseLocalDate(date: string): Date | null {
	const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date.trim());
	if (!m) return null
	const y = Number(m[1]);
	const mo = Number(m[2]);
	const d = Number(m[3]);
	const at = new Date(y, mo - 1, d);
	return at.getFullYear() === y && at.getMonth() === mo - 1 && at.getDate() === d ? at : null;
}

/** 连续打卡天数：从最近一次记录起，日期必须逐日相邻且都是 done，断档 / 未完成即停。
 * 日期非法返回 null（调用方按解析层保证不出现）。 */
export function habitStreak(days: HabitDay[]): number | null {
	const parsed = days.map((d) => ({ date: d.date, done: d.done, at: parseLocalDate(d.date) }));
	if (parsed.some((d) => d.at === null)) return null;
	parsed.sort((a, b) => b.at!.getTime() - a.at!.getTime());
	let streak = 0;
	for (const day of parsed) {
		if (!day.done) break;
		if (streak > 0) {
			const prev = parsed[streak - 1]!.at!;
			if (Math.round((prev.getTime() - day.at!.getTime()) / 86_400_000) !== 1) break;
		}
		streak += 1;
	}
	return streak;
}

export function HabitCard(props: HabitCardProps) {
	const streak = habitStreak(props.days);
	const ordered = [...props.days].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));

	// 点打卡格复制日期（把记录贴进笔记等）；一颗格一个复制态，1.6s 回弹。
	const copied = signal<string | null>(null);
	let resetTimer: ReturnType<typeof setTimeout> | null = null;
	const copy = (date: string) => {
		void Clipboard.writeText(date).then(() => {
			copied.set(date);
			if (resetTimer) clearTimeout(resetTimer);
			resetTimer = setTimeout(() => copied.set(null), 1600);
		});
	};

	return (
		<View
			testID={props.testID ?? "habit-card"}
			role="group"
			accessibilityLabel={`习惯 ${props.name}，最近 ${props.days.length} 天记录${streak ? `，连续 ${streak} 天` : ""}`}
			style={{
				...CARD,
				width: props.width ?? 336,
				backgroundColor: T.surface,
				boxShadow:
					"0 0 0 1px rgba(0,0,0,0.04), 0 8px 32px -4px rgba(0,0,0,0.06), 0 1px 3px 0 rgba(0,0,0,0.04)",
			}}
		>
			{/* 头：习惯名 + 连续天数角标 */}
			<View style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 16, paddingTop: 16, paddingBottom: 4 }}>
				<View style={{ width: 34, height: 34, borderRadius: 11, alignItems: "center", justifyContent: "center", backgroundColor: T.accentSoft }}>
					<Icons name="calendar-check" size={18} color={T.accentSoftFg} />
				</View>
				<View style={{ flex: 1, minWidth: 0 }}>
					<Text style={{ fontSize: 15, lineHeight: 20, fontWeight: "600", numberOfLines: 1, color: T.foreground }}>
						{props.name}
					</Text>
					<Text style={{ fontSize: 11.5, lineHeight: 16, fontVariant: ["tabular-nums"], numberOfLines: 1, color: T.muted }}>
						最近 {props.days.length} 天
					</Text>
				</View>
				<If when={streak !== null && streak > 0}>
					<View style={{ flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 9, paddingVertical: 4, borderRadius: 999, backgroundColor: T.accentSoft, flexShrink: 0 }}>
						<Icons name="flame" size={11} color={T.accentSoftFg} />
						<Text style={{ fontSize: 11, lineHeight: 15, fontWeight: "600", fontVariant: ["tabular-nums"], numberOfLines: 1, color: T.accentSoftFg }}>
							{`连续 ${streak} 天`}
						</Text>
					</View>
				</If>
			</View>

			{/* 打卡格：按日期升序，7 个一排；点一格复制那天的日期 */}
			<View style={{ paddingHorizontal: 14, paddingTop: 12 }}>
				<View style={{ flexDirection: "row", flexWrap: "wrap", gap: 5 }}>
					{ordered.map((day) => {
						const isCopied = copied() === day.date;
						const dayNum = day.date.slice(8, 10);
						return (
							<View
								role="button"
								accessibilityLabel={`${day.date}${day.done ? "已完成" : "未完成"}，点按复制日期`}
								onPress={() => copy(day.date)}
								style={{
									width: CELL,
									height: CELL,
									borderRadius: 12,
									alignItems: "center",
									justifyContent: "center",
									backgroundColor: day.done ? T.success : T.surfaceSecondary,
								}}
								activeStyle={{ transform: [{ scale: 0.94 }] }}
							>
								<If
									when={!isCopied}
									else={<Icons name="check" size={13} color={day.done ? T.successFg : T.muted} />}
								>
									<Text
										style={{
											fontSize: 13,
											lineHeight: 17,
											fontWeight: "700",
											fontVariant: ["tabular-nums"],
											color: day.done ? T.successFg : T.muted,
										}}
									>
										{dayNum}
									</Text>
								</If>
							</View>
						);
					})}
				</View>
			</View>

			{/* 脚：图例 / 备注 */}
			<View style={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: 16 }}>
				<View style={{ height: 1, marginBottom: 10, backgroundColor: T.surfaceSeparator }} />
				<View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
					<Icons name="copy" size={11} color={T.muted} />
					<Text style={{ fontSize: 11, lineHeight: 15, color: T.muted, flex: 1, minWidth: 0, numberOfLines: 1 }}>
						{props.note ?? "点格子复制日期"}
					</Text>
				</View>
			</View>
		</View>
	);
}
