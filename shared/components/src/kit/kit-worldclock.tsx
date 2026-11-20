// WorldClockCard —— 时区对照卡：多城市当前时刻 + 与本机的时差。
//
// 数据由调用方给（任务结果里的 ```worldclock 围栏，见 `shared/ui/src/card-directive.ts`）：
// 城市与 UTC 偏移是常识性生成内容（同对比先例）；**当前时刻不进围栏**——
// 由本组件在渲染时按渲染时刻确定性推算，模型不写「现在几点」（同倒数日的
// 剩余天数先例）。时间是渲染那一瞬的快照，不 tick。
//
// 三档设计（画廊并排比对，`variant` 1 = 默认）：
//   1 深色时刻表：固定深色卡，时刻右对齐成一张机场时刻表；
//   2 三栏对照：白色卡，城市按三栏铺开，时刻做主读数；
//   3 表盘对照：白色卡，每城一枚 24 小时小表盘，昼夜一眼看出。

import { Canvas, Text, View } from "nsh";
import { T } from "./kit";
import { isMediumWidget, widgetFrameStyle, type WidgetSizeInput } from "./kit-widget";

export type WorldClockVariant = 1 | 2 | 3;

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
	/** 设计档：1 深色时刻表（默认）/ 2 三栏对照 / 3 表盘对照。 */
	variant?: WorldClockVariant;
	/** 卡片尺寸：small（300×300）/ medium（600×300）。 */
	size?: WidgetSizeInput;
	width?: number;
	testID?: string;
}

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
const WORK = "#3b9e5f";
const DAY = "#e8a23a";
const NIGHT = "#8a8ff0";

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
	// 城市墙钟走纯 UTC 算术：固定偏移直接加在 UTC 毫秒上用 getUTC* 读回，
	// 不借道设备本地 getter——旧算法「按本机偏移平移后用 getHours 读回」在平移
	// 窗口跨过设备夏令时切换时会差 ±1 小时（连带走 dayShift / isWork / isDay）。
	const cityWall = new Date(now.getTime() + item.offset * 3_600_000);
	const cityDayUtc = Date.UTC(cityWall.getUTCFullYear(), cityWall.getUTCMonth(), cityWall.getUTCDate());
	const localDayUtc = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
	const dayShift = Math.floor((cityDayUtc - localDayUtc) / 86_400_000);
	const hour = cityWall.getUTCHours();
	return {
		time: `${pad2(hour)}:${pad2(cityWall.getUTCMinutes())}`,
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

/** 按 `size` 分组（三栏对照用）。 */
function chunk<T>(list: T[], size: number): T[][] {
	const out: T[][] = [];
	for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));
	return out;
}

const DAY_SHIFT_LABEL: Record<number, string> = {
	[-2]: "前天",
	[-1]: "昨天",
	0: "今天",
	1: "明天",
	2: "后天",
};

/** 24 小时小表盘：当前时刻所占的比例弧 + 昼夜色。 */
function Dial(props: { hour: number; minute: number; isDay: boolean; size?: number }) {
	const size = props.size ?? 34;
	const r = size / 2 - 3;
	const cx = size / 2;
	const cy = size / 2;
	const t = (props.hour + props.minute / 60) / 24;
	return (
		<Canvas
			style={{ width: size, height: size }}
			draw={(ctx) => {
				ctx.clearRect(0, 0, size, size);
				ctx.lineWidth = 1;
				ctx.strokeStyle = T.surfaceSecondary;
				ctx.beginPath();
				ctx.arc(cx, cy, r, 0, Math.PI * 2);
				ctx.stroke();
				ctx.lineWidth = 3;
				ctx.lineCap = "round";
				ctx.strokeStyle = props.isDay ? DAY : NIGHT;
				ctx.beginPath();
				ctx.arc(cx, cy, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.max(0.02, t));
				ctx.stroke();
				// 12 点刻度：一眼分辨是白天还是夜里
				ctx.fillStyle = T.separatorTertiary;
				ctx.beginPath();
				ctx.arc(cx, cy - r - 3, 1.5, 0, Math.PI * 2);
				ctx.fill();
			}}
		/>
	);
}

export function WorldClockCard(props: WorldClockCardProps) {
	// 渲染那一瞬的快照：组件函数体只跑一次，now 就是卡片的时间基准。
	const now = new Date();
	const local = localOffsetHours(now);
	const rows = worldclockRows(props.items, now, local);
	const variant = props.variant ?? 1;
	const frame = widgetFrameStyle(props.size, props.width);
	const me = props.me ?? "本机";
	const reference = `${me} ${pad2(now.getHours())}:${pad2(now.getMinutes())}`;
	const accessibility = `时区对照 ${props.title ?? ""}，共 ${props.items.length} 个城市`;

	if (variant === 2) {
		return (
			<View
				testID={props.testID ?? "worldclock-card"}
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
						{props.title ?? "时区对照"}
					</Text>
					<Text style={{ fontFamily: MONO, fontSize: 9.5, lineHeight: 14, color: T.muted, flexShrink: 0 }}>
						{reference}
					</Text>
				</View>

				<View style={{ marginTop: 18, gap: 16 }}>
					{chunk(rows, 3).map((line) => (
						<View style={{ flexDirection: "row" }}>
							{line.map((row, column) => (
								<View
									style={{
										flex: 1,
										minWidth: 0,
										paddingLeft: column === 0 ? 0 : 12,
										borderLeftWidth: column === 0 ? 0 : 1,
										borderLeftColor: T.surfaceSeparator,
									}}
								>
									<View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
										<View
											style={{
												width: 4,
												height: 4,
												borderRadius: 2,
												backgroundColor: row.isWork ? WORK : T.separatorTertiary,
											}}
										/>
										<Text style={{ fontSize: 10.5, lineHeight: 15, color: T.muted, flex: 1, minWidth: 0, numberOfLines: 1 }}>
											{row.city}
										</Text>
									</View>
									<Text
										style={{
											fontSize: 24,
											lineHeight: 30,
											fontWeight: "700",
											fontVariant: ["tabular-nums"],
											letterSpacing: -0.5,
											color: T.foreground,
										}}
									>
										{row.time}
									</Text>
									<Text style={{ fontSize: 9.5, lineHeight: 13, color: "#e8833a" }}>
										{row.dayShift === 0 ? "" : DAY_SHIFT_LABEL[row.dayShift] ?? ""}
									</Text>
								</View>
							))}
						</View>
					))}
				</View>

				<If when={!!props.note}>
					<View style={{ height: 1, marginTop: 16, marginBottom: 10, backgroundColor: T.surfaceSeparator }} />
					<Text style={{ fontSize: 10, lineHeight: 14, color: T.muted, numberOfLines: 2 }}>
						{props.note}
					</Text>
				</If>
			</View>
		);
	}

	if (variant === 3) {
		return (
			<View
				testID={props.testID ?? "worldclock-card"}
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
					<Text style={{ flex: 1, minWidth: 0, fontSize: 15.5, lineHeight: 21, fontWeight: "600", color: T.foreground, numberOfLines: 1 }}>
						{props.title ?? "时区对照"}
					</Text>
					<Text style={{ fontSize: 9.5, lineHeight: 14, color: T.muted, flexShrink: 0 }}>{`${me} · 当地 9–18 点`}</Text>
				</View>

				<View style={{ gap: 2, marginTop: 14 }}>
					{rows.map((row) => {
						const hour = Number(row.time.slice(0, 2));
						const minute = Number(row.time.slice(3, 5));
						return (
							<View style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 8 }}>
								<Dial hour={hour} minute={minute} isDay={row.isDay} size={34} />
								<View style={{ flex: 1, minWidth: 0 }}>
									<Text style={{ fontSize: 12.5, lineHeight: 17, fontWeight: "600", color: T.foreground, numberOfLines: 1 }}>
										{row.city}
									</Text>
									<Text style={{ fontSize: 9.5, lineHeight: 14, color: T.muted, numberOfLines: 1 }}>
										{`${worldclockDiffLabel(row.diffHours)} · ${row.isWork ? "工作中" : "休息"}`}
									</Text>
								</View>
								<Text
									style={{
										fontSize: 17,
										lineHeight: 22,
										fontWeight: "600",
										fontVariant: ["tabular-nums"],
										color: row.isWork ? T.foreground : T.muted,
										flexShrink: 0,
									}}
								>
									{row.time}
								</Text>
							</View>
						);
					})}
				</View>

				<If when={!!props.note}>
					<View style={{ height: 1, marginTop: 12, marginBottom: 10, backgroundColor: T.surfaceSeparator }} />
					<Text style={{ fontSize: 10, lineHeight: 14, color: T.muted, numberOfLines: 1 }}>{props.note}</Text>
				</If>
			</View>
		);
	}

	// 1 · 深色时刻表
	return (
		<View
			testID={props.testID ?? "worldclock-card"}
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
				<Text style={{ flex: 1, minWidth: 0, fontSize: 15.5, lineHeight: 21, fontWeight: "600", color: INK_FG, numberOfLines: 1 }}>
					{props.title ?? "时区对照"}
				</Text>
				<Text style={{ fontFamily: MONO, fontSize: 10, lineHeight: 15, color: INK_MUTED, flexShrink: 0 }}>{reference}</Text>
			</View>

			<View style={{ marginTop: 10 }}>
				{rows.map((row, index) => (
					<View
						style={{
							flexDirection: "row",
							alignItems: "center",
							gap: 10,
							paddingVertical: 11,
							borderTopWidth: index === 0 ? 0 : 1,
							borderTopColor: INK_LINE,
						}}
					>
						<View style={{ flex: 1, minWidth: 0 }}>
							<View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
								<View
									style={{
										width: 5,
										height: 5,
										borderRadius: 3,
										backgroundColor: row.isWork ? WORK : "rgba(250,250,250,0.22)",
									}}
								/>
								<Text style={{ fontSize: 12.5, lineHeight: 17, fontWeight: "500", color: INK_FG, numberOfLines: 1 }}>
									{row.city}
								</Text>
							</View>
							<Text style={{ fontFamily: MONO, fontSize: 9.5, lineHeight: 13, color: INK_FAINT, paddingTop: 1 }}>
								{`UTC${row.offset >= 0 ? "+" : "−"}${offsetLabel(Math.abs(row.offset))}`}
							</Text>
						</View>
						<Text style={{ fontSize: 9.5, lineHeight: 13, color: "#f0a35e", flexShrink: 0 }}>
							{row.dayShift === 0 ? "" : DAY_SHIFT_LABEL[row.dayShift] ?? ""}
						</Text>
						<View style={{ alignItems: "flex-end", flexShrink: 0 }}>
							<Text
								style={{
									fontSize: 24,
									lineHeight: 28,
									fontWeight: "600",
									fontVariant: ["tabular-nums"],
									letterSpacing: -0.5,
									color: row.isWork ? INK_FG : INK_MUTED,
								}}
							>
								{row.time}
							</Text>
							<Text style={{ fontSize: 9, lineHeight: 13, color: INK_FAINT }}>{worldclockDiffLabel(row.diffHours)}</Text>
						</View>
					</View>
				))}
			</View>

			<View style={{ height: 1, marginTop: 10, marginBottom: 10, backgroundColor: INK_LINE }} />
			<Text style={{ fontSize: 9.5, lineHeight: 14, color: INK_FAINT, numberOfLines: 1 }}>
		{props.note ? `${props.note} · 以 ${me} 为基准` : `以 ${me} 为基准 · 渲染时刻的快照`}
			</Text>
		</View>
	);
}
