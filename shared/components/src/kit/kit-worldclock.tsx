// WorldClockCard —— 时区对照卡：多城市当前时刻 + 与本机的时差。
//
// 数据由调用方给（任务结果里的 ```worldclock 围栏，见 `shared/ui/src/card-directive.ts`）：
// 城市与 UTC 偏移是常识性生成内容（同对比先例）；**当前时刻不进围栏**——
// 由本组件在渲染时按渲染时刻确定性推算，模型不写「现在几点」（同倒数日的
// 剩余天数先例）。时间是渲染那一瞬的快照，不 tick。

import { Text, View, type TextStyle, type ViewStyle } from "nsh";
import { Icons } from "../Icons";
import { T } from "./kit";

export interface WorldClockCity {
	/** 城市名（「旧金山」）。 */
	city: string;
	/** UTC 偏移，小时（东京 9、旧金山 -8；15 分钟步进，尼泊尔 5.75）。 */
	offset: number;
}

export interface WorldClockCardProps {
	/** 卡片主题（「跨国排会」）。 */
	title?: string;
	/** 参照地称呼（「上海」；缺省「本机」）。 */
	me?: string;
	/** 城市清单 1–8 个（解析层保证）。 */
	items: WorldClockCity[];
	/** 脚注备注。 */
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

const NUM: TextStyle = {
	fontVariant: ["tabular-nums"],
};

const pad2 = (n: number) => `${n < 10 ? "0" : ""}${n}`;

/** 偏移的显示形态：15 分钟步进 → 「9」「5.5」「5.75」。 */
function offsetLabel(offset: number): string {
	return `${Number(offset.toFixed(2))}`;
}

/** 相对时差的一句话：0 / ±整数 / ±半小时步进。 */
export function worldclockDiffLabel(diffHours: number): string {
	if (diffHours === 0) return "与你同时";
	const magnitude = Math.abs(diffHours);
	const shown = Number.isInteger(magnitude) ? `${magnitude}` : offsetLabel(magnitude);
	return diffHours > 0 ? `快 ${shown} 小时` : `慢 ${shown} 小时`;
}

/** 一座城市的行数据（纯函数，复制文本与测试共用）。 */
export function worldclockRow(
	item: WorldClockCity,
	now: Date,
	localOffsetHours: number,
): {
	time: string;
	dayShift: number;
	isWork: boolean;
	isDay: boolean;
	diffHours: number;
} {
	const city = new Date(now.getTime() + (item.offset - localOffsetHours) * 3_600_000);
	const localMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
	const dayShift = Math.floor((city.getTime() - localMidnight) / 86_400_000);
	const hour = city.getHours();
	return {
		time: `${pad2(hour)}:${pad2(city.getMinutes())}`,
		dayShift,
		isWork: hour >= 9 && hour < 18,
		isDay: hour >= 6 && hour < 18,
		diffHours: item.offset - localOffsetHours,
	};
}

/** 全部城市行（保持围栏里的顺序；纯函数）。 */
export function worldclockRows(
	items: WorldClockCity[],
	now: Date,
	localOffsetHours: number,
): { city: string; offset: number; time: string; dayShift: number; isWork: boolean; isDay: boolean; diffHours: number }[] {
	return items.map((item) => ({ ...item, ...worldclockRow(item, now, localOffsetHours) }));
}

/** 本机 UTC 偏移（小时）。 */
export function localOffsetHours(now: Date = new Date()): number {
	return -now.getTimezoneOffset() / 60;
}

const DAY_SHIFT_LABEL: Record<number, string> = {
	[-2]: "前天",
	[-1]: "昨天",
	0: "今天",
	1: "明天",
	2: "后天",
};

export function WorldClockCard(props: WorldClockCardProps) {
	// 渲染那一瞬的快照：组件函数体只跑一次，now 就是卡片的时间基准。
	const now = new Date();
	const local = localOffsetHours(now);
	const rows = worldclockRows(props.items, now, local);
	return (
		<View
			testID={props.testID ?? "worldclock-card"}
			role="group"
			accessibilityLabel={`时区对照 ${props.title ?? ""}，共 ${props.items.length} 个城市`}
			style={{
				...CARD,
				width: props.width ?? 336,
				backgroundColor: T.surface,
				boxShadow:
					"0 0 0 1px rgba(0,0,0,0.04), 0 8px 32px -4px rgba(0,0,0,0.06), 0 1px 3px 0 rgba(0,0,0,0.04)",
			}}
		>
			{/* 头：主题 + 城市数角标 */}
			<View style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 16, paddingTop: 16, paddingBottom: 4 }}>
				<View style={{ width: 34, height: 34, borderRadius: 11, alignItems: "center", justifyContent: "center", backgroundColor: T.accentSoft }}>
					<Icons name="globe" size={18} color={T.accentSoftFg} />
				</View>
				<View style={{ flex: 1, minWidth: 0 }}>
					<Text style={{ fontSize: 15, lineHeight: 20, fontWeight: "600", numberOfLines: 1, color: T.foreground }}>
						{props.title ?? "时区对照"}
					</Text>
					<Text style={{ fontSize: 11, lineHeight: 15, color: T.muted, numberOfLines: 1 }}>
						{`参照：${props.me ?? "本机时间"} · 渲染时刻的快照`}
					</Text>
				</View>
				<View style={{ paddingHorizontal: 9, paddingVertical: 4, borderRadius: 999, backgroundColor: T.accentSoft, flexShrink: 0 }}>
					<Text style={{ ...NUM, fontSize: 11, lineHeight: 15, fontWeight: "600", color: T.accentSoftFg }}>
						{`${props.items.length} 城`}
					</Text>
				</View>
			</View>

			{/* 城市：时刻 + 日差 + 昼夜 + 工作时段 + 相对时差 */}
			<View style={{ paddingHorizontal: 16, paddingTop: 10, gap: 8 }}>
				{rows.map((row) => {
					const shift = DAY_SHIFT_LABEL[row.dayShift] ?? undefined;
					return (
						<View
							style={{
								flexDirection: "row",
								alignItems: "center",
								gap: 8,
								paddingVertical: 8,
								paddingHorizontal: 10,
								borderRadius: 12,
								backgroundColor: T.surfaceSecondary,
							}}
						>
							<Icons name={row.isDay ? "sun" : "moon"} size={13} color={row.isDay ? "#E8A23A" : "#8A8FF0"} />
							<Text style={{ fontSize: 13, lineHeight: 18, fontWeight: "600", color: T.foreground, flexShrink: 1, minWidth: 0, numberOfLines: 1, flex: 1 }}>
								{row.city}
							</Text>
							<Text style={{ ...NUM, fontSize: 16, lineHeight: 20, fontWeight: "700", color: T.foreground, flexShrink: 0 }}>
								{row.time}
							</Text>
							<View style={{ width: 46, alignItems: "flex-end", flexShrink: 0 }}>
								{shift ? (
									<Text style={{ fontSize: 10.5, lineHeight: 14, fontWeight: "600", color: row.dayShift === 0 ? T.muted : "#E8833A" }}>
										{shift}
									</Text>
								) : null}
							</View>
							<View style={{ width: 64, alignItems: "flex-end", gap: 2, flexShrink: 0 }}>
								<Text style={{ fontSize: 10.5, lineHeight: 14, color: T.muted, numberOfLines: 1 }}>
									{worldclockDiffLabel(row.diffHours)}
								</Text>
								<View style={{ flexDirection: "row", alignItems: "center", gap: 3 }}>
									<View style={{ width: 5, height: 5, borderRadius: 3, backgroundColor: row.isWork ? "#3B9E5F" : T.separatorTertiary }} />
									<Text style={{ fontSize: 9.5, lineHeight: 12, color: row.isWork ? "#3B9E5F" : T.muted }}>
										{row.isWork ? "工作中" : "休息"}
									</Text>
								</View>
							</View>
						</View>
					);
				})}
			</View>

			{/* 脚：口径说明 */}
			<View style={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: 16 }}>
				<View style={{ height: 1, marginBottom: 10, backgroundColor: T.surfaceSeparator }} />
				<View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
					<Icons name="globe" size={11} color={T.muted} />
					<Text style={{ fontSize: 11, lineHeight: 15, color: T.muted, flex: 1, minWidth: 0, numberOfLines: 1 }}>
						{props.note ?? `UTC+${offsetLabel(local)} 为基准 · 绿点 = 当地 9:00–18:00`}
					</Text>
				</View>
			</View>
		</View>
	);
}
