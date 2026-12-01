// HabitCard —— 习惯打卡卡：最近两周的打卡格 + 连续天数。
//
// 数据由调用方给（任务结果里的 ```habit 围栏，见 `shared/ui/src/card-directive.ts`）：
// 打卡记录必须来自用户原话或工具结果（真实来源，同待办先例）；连续天数由本组件
// 在渲染时**确定性**计算（从最近一次记录往前数，断档即停），模型不写 streak。
//
// 三档设计（画廊并排比对，`variant` 1 = 默认）：
//   1 深色连击：固定深色卡，连续天数做主读数，打卡格两排铺满；
//   2 纸面打卡表：白色纸面、墨色方块，像一张真的打卡纸；
//   3 完成率：环形完成率 + 14 日点阵，读数优先。

import { Canvas, Clipboard, Text, View, effect, signal } from "nsgo";
import { Icons } from "../Icons";
import { T } from "./kit";
import { isMediumWidget, widgetFrameStyle, type WidgetSizeInput } from "./kit-widget";

export type HabitVariant = 1 | 2 | 3;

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
	/** 设计档：1 深色连击（默认）/ 2 纸面打卡表 / 3 完成率。 */
	variant?: HabitVariant;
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
const INK_FAINT = "rgba(250,250,250,0.3)";
const INK_LINE = "rgba(250,250,250,0.10)";
const INK_CELL = "rgba(250,250,250,0.07)";
/** 深色卡上的打卡绿：固定在深底上够亮，不随外观翻档。 */
const INK_DONE = "#3ddc84";
const INK_DONE_FG = "#0b2b1b";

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

/** 按每行 `size` 个切分（打卡纸的周行）。 */
function weeksOf(days: HabitDay[], size: number): HabitDay[][] {
	const out: HabitDay[][] = [];
	for (let i = 0; i < days.length; i += size) out.push(days.slice(i, i + size));
	return out;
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

/** 一个日期格：按档位换皮肤，点按复制那天的日期（把记录贴进笔记等）。 */
function HabitCell(props: {
	day: HabitDay;
	variant: HabitVariant;
	copied: () => boolean;
	onPress: () => void;
	size?: number;
}) {
	const done = props.day.done;
	// signal 读取留在 JSX 表达式里（访问器形式），点按后的复制反馈才能出现
	const isCopied = () => props.copied();
	const dayNum = props.day.date.slice(8, 10);
	const size = props.size ?? 34;
	const ink = props.variant === 2;
	const fg = ink ? (done ? T.accentFg : T.foreground) : done ? INK_DONE_FG : INK_MUTED;
	return (
		<View
			role="button"
			accessibilityLabel={`${props.day.date}${done ? "已完成" : "未完成"}，点按复制日期`}
			onPress={props.onPress}
			style={{
				width: size,
				height: size,
				borderRadius: props.variant === 1 ? 9 : 10,
				alignItems: "center",
				justifyContent: "center",
				backgroundColor: done ? (ink ? T.foreground : INK_DONE) : ink ? "transparent" : INK_CELL,
				...(ink && !done ? { borderWidth: 1, borderColor: T.separatorTertiary } : {}),
			}}
			activeStyle={{ transform: [{ scale: 0.94 }] }}
		>
			<If
				when={!isCopied()}
				else={<Icons name="check" size={13} color={fg} />}
			>
				<Text
					style={{
						fontSize: 11.5,
						lineHeight: 15,
						fontWeight: "600",
						fontVariant: ["tabular-nums"],
						color: fg,
					}}
				>
					{dayNum}
				</Text>
			</If>
		</View>
	);
}

export function HabitCard(props: HabitCardProps) {
	const streak = habitStreak(props.days);
	const ordered = [...props.days].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
	const done = ordered.filter((d) => d.done).length;
	const total = ordered.length;
	const ratio = total === 0 ? 0 : done / total;
	const variant = props.variant ?? 1;
	const frame = widgetFrameStyle(props.size, props.width);

	// 点打卡格复制日期；一颗格一个复制态，1.6s 回弹。
	const copied = signal<string | null>(null);
	let resetTimer: ReturnType<typeof setTimeout> | null = null;
	const copy = (date: string) => {
		void Clipboard.writeText(date).then(() => {
			copied.set(date);
			if (resetTimer) clearTimeout(resetTimer);
			resetTimer = setTimeout(() => copied.set(null), 1600);
		});
	};
	// 卸载时清掉待触发的回弹，避免对已卸载组件的 signal 落 set
	effect(() => () => {
		if (resetTimer) clearTimeout(resetTimer);
	});

	const accessibility = `习惯 ${props.name}，最近 ${total} 天记录${streak ? `，连续 ${streak} 天` : ""}`;

	if (variant === 2) {
		return (
			<View
				testID={props.testID ?? "habit-card"}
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
				<View style={{ flexDirection: "row", alignItems: "flex-end", gap: 8 }}>
					<View style={{ flex: 1, minWidth: 0 }}>
						<Text style={{ fontSize: 16, lineHeight: 22, fontWeight: "600", color: T.foreground, numberOfLines: 1 }}>
							{props.name}
						</Text>
						<Text style={{ fontSize: 10.5, lineHeight: 15, color: T.muted, paddingTop: 1 }}>
							{`${done} / ${total} 天 · 最近 ${total} 天`}
						</Text>
					</View>
					<Text style={{ fontSize: 10.5, lineHeight: 15, color: T.muted, flexShrink: 0 }}>
						{streak ? `连续 ${streak} 天` : "暂无连续"}
					</Text>
				</View>

				{/* 打卡纸：每周一行、七列，未打的是空心格 */}
				<View style={{ gap: 6, marginTop: 18 }}>
					{weeksOf(ordered, 7).map((week) => (
						<View style={{ flexDirection: "row", gap: 6 }}>
							{week.map((day) => (
								<HabitCell
									day={day}
									variant={2}
									copied={() => copied() === day.date}
									onPress={() => copy(day.date)}
									size={30}
								/>
							))}
						</View>
					))}
				</View>

				<View style={{ height: 1, marginTop: 16, marginBottom: 10, backgroundColor: T.surfaceSeparator }} />
				<View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
					<Icons name="copy" size={11} color={T.muted} />
					<Text style={{ fontSize: 10.5, lineHeight: 15, color: T.muted, flex: 1, minWidth: 0, numberOfLines: 1 }}>
						{props.note ?? "点按方格复制日期"}
					</Text>
				</View>
			</View>
		);
	}

	if (variant === 3) {
		const pct = Math.round(ratio * 100);
		return (
			<View
				testID={props.testID ?? "habit-card"}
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
				<View style={{ flexDirection: "row", alignItems: "center", gap: 18 }}>
					<View style={{ width: 78, height: 78, alignItems: "center", justifyContent: "center" }}>
						<Canvas
							style={{ position: "absolute", width: 78, height: 78 }}
							draw={(ctx) => {
								ctx.clearRect(0, 0, 78, 78);
								ctx.lineWidth = 7;
								ctx.lineCap = "round";
								ctx.strokeStyle = T.surfaceSecondary;
								ctx.beginPath();
								ctx.arc(39, 39, 32, 0, Math.PI * 2);
								ctx.stroke();
								if (ratio > 0) {
									ctx.strokeStyle = T.accent;
									ctx.beginPath();
									ctx.arc(39, 39, 32, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * ratio);
									ctx.stroke();
								}
							}}
						/>
						<Text
							style={{
								fontSize: 18,
								lineHeight: 24,
								fontWeight: "700",
								fontVariant: ["tabular-nums"],
								color: T.foreground,
							}}
						>
							{`${pct}%`}
						</Text>
					</View>

					<View style={{ flex: 1, minWidth: 0, gap: 1 }}>
						<Text style={{ fontSize: 16, lineHeight: 22, fontWeight: "600", color: T.foreground, numberOfLines: 1 }}>
							{props.name}
						</Text>
						<Text style={{ fontSize: 12.5, lineHeight: 18, color: T.muted }}>
							{streak ? `连续 ${streak} 天` : "还没有连续记录"}
						</Text>
						<Text style={{ fontSize: 11, lineHeight: 16, color: T.muted }}>
							{`${total} 天里完成 ${done} 天`}
						</Text>
					</View>
				</View>

				<View style={{ flexDirection: "row", gap: 5, marginTop: 20 }}>
					{ordered.map((day) => (
						<View
							style={{
								flex: 1,
								height: 6,
								borderRadius: 3,
								backgroundColor: day.done ? T.accent : T.surfaceSecondary,
							}}
						/>
					))}
				</View>
				<View style={{ flexDirection: "row", justifyContent: "space-between", paddingTop: 6 }}>
					<Text style={{ fontFamily: MONO, fontSize: 9.5, lineHeight: 13, color: T.muted }}>{ordered[0]?.date.slice(5) ?? ""}</Text>
					<Text style={{ fontFamily: MONO, fontSize: 9.5, lineHeight: 13, color: T.muted }}>
						{ordered[ordered.length - 1]?.date.slice(5) ?? ""}
					</Text>
				</View>

				<If when={!!props.note}>
					<View style={{ height: 1, marginTop: 14, marginBottom: 10, backgroundColor: T.surfaceSeparator }} />
					<View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
						<Icons name="info" size={11} color={T.muted} />
						<Text style={{ fontSize: 10.5, lineHeight: 15, color: T.muted, flex: 1, minWidth: 0, numberOfLines: 1 }}>
							{props.note}
						</Text>
					</View>
				</If>
			</View>
		);
	}

	// 1 · 深色连击：连续天数做主读数
	return (
		<View
			testID={props.testID ?? "habit-card"}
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
			<View style={{ flexDirection: "row", alignItems: "flex-start", gap: 10 }}>
				<View style={{ flex: 1, minWidth: 0, paddingTop: 6 }}>
					<Text style={{ fontSize: 15.5, lineHeight: 21, fontWeight: "600", color: INK_FG, numberOfLines: 1 }}>
						{props.name}
					</Text>
					<Text style={{ fontSize: 10.5, lineHeight: 15, color: INK_MUTED, paddingTop: 1 }}>
						{`最近 ${total} 天 · 完成 ${done} 天`}
					</Text>
				</View>
				<View style={{ alignItems: "flex-end" }}>
					<View style={{ flexDirection: "row", alignItems: "baseline", gap: 4 }}>
						<Text
							style={{
								fontSize: 40,
								lineHeight: 44,
								fontWeight: "600",
								fontVariant: ["tabular-nums"],
								letterSpacing: -1.5,
								color: INK_FG,
							}}
						>
							{streak ?? "—"}
						</Text>
						<Text style={{ fontSize: 10, lineHeight: 14, color: INK_MUTED }}>天</Text>
					</View>
					<Text style={{ fontSize: 9.5, lineHeight: 13, color: INK_FAINT }}>连续打卡</Text>
				</View>
			</View>

			{/* 每日一根高条：打卡的亮、断档的暗，长短一致，像一条打卡尺 */}
			<View style={{ flexDirection: "row", alignItems: "flex-end", gap: 4, marginTop: 18 }}>
				{ordered.map((day) => (
					<View
						role="button"
						accessibilityLabel={`${day.date}${day.done ? "已完成" : "未完成"}，点按复制日期`}
						onPress={() => copy(day.date)}
						style={{ flex: 1, minWidth: 0, alignItems: "center", gap: 5 }}
						activeStyle={{ opacity: 0.7 }}
					>
						<View
							style={{
								width: "100%",
								height: 52,
								borderRadius: 8,
								backgroundColor: day.done ? INK_DONE : INK_CELL,
								alignItems: "center",
								justifyContent: "flex-end",
								paddingBottom: 6,
							}}
						>
							<If
								when={copied() !== day.date}
								else={<Icons name="check" size={12} color={day.done ? INK_DONE_FG : INK_FAINT} weight={3} />}
							>
								<Text
									style={{
										fontSize: 9.5,
										lineHeight: 13,
										fontWeight: "600",
										fontVariant: ["tabular-nums"],
										color: day.done ? INK_DONE_FG : INK_FAINT,
									}}
								>
									{day.date.slice(8)}
								</Text>
							</If>
						</View>
					</View>
				))}
			</View>

			<View style={{ height: 1, marginTop: 16, marginBottom: 10, backgroundColor: INK_LINE }} />
			<View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
				<Text style={{ fontFamily: MONO, fontSize: 9.5, lineHeight: 13, color: INK_FAINT, flex: 1, minWidth: 0, numberOfLines: 1 }}>
					{ordered[0]?.date.slice(5) ?? ""}
					{" — "}
					{ordered[ordered.length - 1]?.date.slice(5) ?? ""}
				</Text>
				<Text style={{ fontSize: 10, lineHeight: 14, color: INK_MUTED, numberOfLines: 1 }}>
					{props.note ?? "点按方格复制日期"}
				</Text>
			</View>
		</View>
	);
}
