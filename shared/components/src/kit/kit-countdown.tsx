// CountdownCard —— 倒数日卡：目标日 + 剩余天数。
//
// 数据由调用方给（任务结果里的 ```countdown 围栏，见 `shared/ui/src/card-directive.ts`）：
// 日期来自用户原话（生日 / 考试 / 出发…），剩余天数由本组件按本地时区在渲染时
// **确定性**计算（今天归零、过去显示「已过去」），不引入任何编造值。
//
// 三档设计（画廊并排比对，`variant` 1 = 默认）：
//   1 深色巨字：固定深色海报卡，一个读数撑满版面，其余只留细线与 mono 日期；
//   2 撕页日历：白色纸面 + 红色日期牌，读数落在右侧，纸感同小票 / 登机牌；
//   3 柔和读数：浅色留白，目标日所在的一周做成横向刻度，读数居中偏左。
//
// 规格（`size`，画廊按 2×2 / 4×2 预览）：小档收紧字号与内边距；中档整宽
// （实测 ≥ 560）三种设计都改横排——读数在右 / 周刻度在右，卡片不高而宽。

import { Text, View, signal } from "nsh";
import { Icons } from "../Icons";
import { T } from "./kit";

export type CountdownVariant = 1 | 2 | 3;

export interface CountdownCardProps {
	/** 倒数的事件名（「考研」「出发去东京」）。 */
	title: string;
	/** 目标日（本地时区 ISO `YYYY-MM-DD`）。 */
	date: string;
	/** 目标日的补充展示（「08:30 开考」）。 */
	time?: string;
	/** 角标（生日 / 截止 / 出发…）。 */
	tag?: string;
	/** 设计档：1 深色巨字（默认）/ 2 撕页日历 / 3 柔和读数。 */
	variant?: CountdownVariant;
	/** 卡片规格：小 2×2（收紧）/ 中 4×2（整宽横排）。缺省 = 应用里的常规卡。 */
	size?: "s" | "m";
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
const CARD_SHADOW = SHADOW;

const WEEKDAYS = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"];
const WEEK_LETTERS = ["日", "一", "二", "三", "四", "五", "六"];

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

/** 今天 0 点到目标 0 点的整天数（负 = 已过去）。 */
export function daysUntil(date: string, now: Date = new Date()): number | null {
	const target = parseLocalDate(date);
	if (!target) return null
	const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
	return Math.round((target.getTime() - today.getTime()) / 86_400_000);
}

/** 目标日往前数 7 天（含目标日），用于「最后一周」刻度。 */
function weekEndingAt(target: Date): Date[] {
	const days: Date[] = [];
	for (let i = 6; i >= 0; i--) {
		days.push(new Date(target.getFullYear(), target.getMonth(), target.getDate() - i));
	}
	return days;
}

/** 读数文案：`label` 是读数前的短词，`line` 是读数下的整句（含目标日）。 */
function readingOf(
	left: number | null,
	monthDay: string,
): { num: string | number; unit: string; label: string; line: string } {
	if (left === null) return { num: "—", unit: "", label: "日期无效", line: "日期无效" };
	if (left === 0) return { num: "今天", unit: "", label: "就是今天", line: `就是今天 · ${monthDay}` };
	if (left < 0) return { num: Math.abs(left), unit: "天", label: "已经过去", line: `已过去 · ${monthDay}` };
	return { num: left, unit: "天", label: "还有", line: `距离 ${monthDay}` };
}

export function CountdownCard(props: CountdownCardProps) {
	const left = daysUntil(props.date);
	const target = parseLocalDate(props.date);
	const variant = props.variant ?? 1;
	/** 实测宽度 + 规格：小档收紧字号与内边距，中档整宽横排（窄屏仍竖排）。 */
	const measured = signal(0);
	const compact = () => props.size === "s";
	const wide = () => props.size === "m" && measured() >= 560;
	const width = () => props.width ?? (props.size ? "100%" : 300);
	const pad = () => (compact() ? 18 : 24);
	const radius = () => (compact() ? 20 : 24);
	const weekday = target ? WEEKDAYS[target.getDay()] : "";
	const monthDay = target ? `${target.getMonth() + 1} 月 ${target.getDate()} 日` : props.date;
	const reading = readingOf(left, monthDay);
	const dotted = props.date.replace(/-/g, ".");
	const accessibility = `倒数日 ${props.title}，${props.date}${left === null ? "" : left === 0 ? "，就是今天" : left < 0 ? `，已过去 ${Math.abs(left)} 天` : `，还有 ${left} 天`}`;

	if (variant === 2) {
		const day = target ? `${target.getDate()}`.padStart(2, "0") : "--";
		// signal 读取要留在 JSX 表达式里：包成访问器，onLayout 实测宽度后档位才会跟上
		const plateW = () => (compact() ? 64 : wide() ? 96 : 84);
		const plateH = () => (compact() ? 82 : wide() ? 116 : 100);
		return (
			<View
				testID={props.testID ?? "countdown-card"}
				role="group"
				accessibilityLabel={accessibility}
				onLayout={({ bounds }) => measured.set(bounds.size.width)}
				style={{
					width: width(),
					maxWidth: "100%",
					padding: pad(),
					borderRadius: radius(),
					backgroundColor: T.surface,
					boxShadow: CARD_SHADOW,
				}}
			>
				<View
					style={{
						flexDirection: "row",
						alignItems: "center",
						gap: compact() ? 14 : wide() ? 24 : 18,
					}}
				>
					{/* 红色日期牌：月 / 日 / 星期，同 EventCard 的日期牌语汇 */}
					<View
						style={{
							width: plateW(),
							height: plateH(),
							borderRadius: compact() ? 16 : 20,
							backgroundColor: "#EC4A4A",
							alignItems: "center",
							justifyContent: "center",
							gap: 1,
						}}
					>
						<Text
							style={{
								fontSize: compact() ? 10 : 11,
								lineHeight: compact() ? 13.5 : 15,
								fontWeight: "600",
								color: "rgba(255,255,255,0.8)",
							}}
						>
							{target ? `${target.getMonth() + 1} 月` : "日期"}
						</Text>
						<Text
							style={{
								fontSize: compact() ? 26 : wide() ? 44 : 36,
								lineHeight: compact() ? 30 : wide() ? 48 : 40,
								fontWeight: "700",
								fontVariant: ["tabular-nums"],
								letterSpacing: -1,
								color: "#ffffff",
							}}
						>
							{day}
						</Text>
						<Text
							style={{
								fontSize: compact() ? 9.5 : wide() ? 11.5 : 10.5,
								lineHeight: compact() ? 12.5 : wide() ? 15 : 14,
								fontWeight: "600",
								color: "rgba(255,255,255,0.8)",
							}}
						>
							{weekday || "—"}
						</Text>
					</View>

					<View style={{ flex: 1, minWidth: 0, gap: 2 }}>
						<Text
							style={{
								fontSize: compact() ? 14 : wide() ? 18 : 16,
								lineHeight: compact() ? 19 : wide() ? 24 : 22,
								fontWeight: "600",
								color: T.foreground,
								numberOfLines: 1,
							}}
						>
							{props.title}
						</Text>
						{/* left=0 时 num 已是「今天」，label「就是今天」会与其上下重复 */}
						<If when={left !== 0}>
							<Text style={{ fontSize: compact() ? 10.5 : 11, lineHeight: compact() ? 15 : 16, color: T.muted }}>
								{reading.label}
							</Text>
						</If>
						<View style={{ flexDirection: "row", alignItems: "baseline", gap: 5 }}>
							<Text
								style={{
									fontSize: compact() ? 26 : wide() ? 44 : 34,
									lineHeight: compact() ? 32 : wide() ? 50 : 40,
									fontWeight: "700",
									fontVariant: ["tabular-nums"],
									letterSpacing: -1,
									color: T.foreground,
								}}
							>
								{reading.num}
							</Text>
							<Text
								style={{
									fontSize: compact() ? 11.5 : 12.5,
									lineHeight: compact() ? 17 : 18,
									color: T.muted,
								}}
							>
								{reading.unit}
							</Text>
						</View>
						<Text
							style={{
								fontFamily: MONO,
								fontSize: compact() ? 9.5 : 10.5,
								lineHeight: compact() ? 14 : 15,
								color: T.muted,
								numberOfLines: 1,
							}}
						>
							{dotted}
						</Text>
					</View>
				</View>

				<View
					style={{
						height: 1,
						marginTop: compact() ? 14 : 18,
						marginBottom: compact() ? 10 : 12,
						backgroundColor: T.surfaceSeparator,
					}}
				/>
				<View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
					<If when={!!props.tag}>
						<Text
							style={{
								fontSize: compact() ? 10 : 11,
								lineHeight: compact() ? 14 : 15,
								fontWeight: "600",
								color: T.muted,
							}}
						>
							{props.tag}
						</Text>
					</If>
					<View style={{ flex: 1 }} />
					<If when={!!props.time}>
						<Text
							style={{
								fontSize: compact() ? 10 : 11,
								lineHeight: compact() ? 14 : 15,
								color: T.muted,
								numberOfLines: 1,
							}}
						>
							{props.time}
						</Text>
					</If>
				</View>
			</View>
		);
	}

	if (variant === 3) {
		const week = target ? weekEndingAt(target) : [];
		// 同上：访问器形式，避免在函数体里读 signal 导致档位不跟手
		const cell = () => (compact() ? 22 : wide() ? 28 : 26);
		const header = (
			<View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
				<Text
					style={{
						fontSize: 9.5,
						lineHeight: 13,
						fontWeight: "600",
						letterSpacing: 1.6,
						color: T.muted,
					}}
				>
					COUNTDOWN
				</Text>
				<View style={{ flex: 1 }} />
				<If when={!!props.tag}>
					<Text style={{ fontSize: 10.5, lineHeight: 14, fontWeight: "600", color: T.accentSoftFg }}>{props.tag}</Text>
				</If>
			</View>
		);
		const title = (
			<Text
				style={{
					fontSize: compact() ? 14.5 : wide() ? 18 : 15.5,
					lineHeight: compact() ? 20 : wide() ? 24 : 21,
					fontWeight: "600",
					color: T.foreground,
					paddingTop: compact() ? 8 : 10,
					numberOfLines: 1,
				}}
			>
				{props.title}
			</Text>
		);
		const readingBlock = (
			<View style={{ flexDirection: "row", alignItems: "baseline", gap: 7, paddingTop: 2 }}>
				<Text
					style={{
						fontSize: compact() ? 44 : wide() ? 72 : 62,
						lineHeight: compact() ? 50 : wide() ? 78 : 68,
						fontWeight: "600",
						fontVariant: ["tabular-nums"],
						letterSpacing: -2.5,
						color: T.foreground,
					}}
				>
					{reading.num}
				</Text>
				<Text style={{ fontSize: compact() ? 12 : 13, lineHeight: compact() ? 17 : 18, color: T.muted }}>{reading.unit}</Text>
			</View>
		);
		const line = (
			<Text style={{ fontSize: compact() ? 10.5 : 11.5, lineHeight: compact() ? 14.5 : 16, color: T.muted }}>
				{reading.line}
			</Text>
		);
		// 目标日所在的一周：真实日历，目标日落在最后一格
		const weekStrip = (
			<View
				style={{
					flexDirection: "row",
					gap: 4,
					...(wide()
						? { flex: 1, minWidth: 0, alignItems: "flex-end" }
						: { marginTop: compact() ? 14 : 18 }),
				}}
			>
				{week.map((day) => {
					const isTarget = target !== null && day.getTime() === target.getTime();
					return (
						<View style={{ flex: 1, alignItems: "center", gap: compact() ? 4 : 5 }}>
							<Text style={{ fontSize: compact() ? 8.5 : 9, lineHeight: compact() ? 11 : 12, color: T.muted }}>
								{WEEK_LETTERS[day.getDay()]}
							</Text>
							<View
								style={{
									width: cell(),
									height: cell(),
									borderRadius: compact() ? 8 : 9,
									alignItems: "center",
									justifyContent: "center",
									backgroundColor: isTarget ? T.accent : "transparent",
								}}
							>
								<Text
									style={{
										fontSize: compact() ? 10.5 : 11.5,
										lineHeight: compact() ? 14 : 15,
										fontWeight: isTarget ? "700" : "500",
										fontVariant: ["tabular-nums"],
										color: isTarget ? T.accentFg : T.foreground,
									}}
								>
									{day.getDate()}
								</Text>
							</View>
						</View>
					);
				})}
			</View>
		);
		return (
			<View
				testID={props.testID ?? "countdown-card"}
				role="group"
				accessibilityLabel={accessibility}
				onLayout={({ bounds }) => measured.set(bounds.size.width)}
				style={{
					width: width(),
					maxWidth: "100%",
					padding: pad(),
					borderRadius: radius(),
					backgroundColor: T.surface,
					boxShadow: CARD_SHADOW,
				}}
			>
				<If
					when={wide()}
					else={
						<View>
							{header}
							{title}
							{readingBlock}
							{line}
							{weekStrip}
						</View>
					}
				>
					<View style={{ flexDirection: "row", alignItems: "flex-end", gap: 28 }}>
						<View style={{ flex: 1, minWidth: 0 }}>
							{header}
							{title}
							{readingBlock}
							{line}
						</View>
						<View style={{ width: "42%", minWidth: 0 }}>{weekStrip}</View>
					</View>
				</If>

				<View
					style={{
						height: 1,
						marginTop: compact() ? 14 : 18,
						marginBottom: compact() ? 10 : 12,
						backgroundColor: T.surfaceSeparator,
					}}
				/>
				<View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
					<Icons name="calendar-days" size={11} color={T.muted} />
					<Text style={{ fontFamily: MONO, fontSize: compact() ? 9.5 : 10.5, lineHeight: compact() ? 14 : 15, color: T.muted, flex: 1, minWidth: 0, numberOfLines: 1 }}>
						{props.time ? `${dotted} · ${props.time}` : dotted}
					</Text>
				</View>
			</View>
		);
	}

	// 1 · 深色巨字：读数即版面
	const header = (
		<View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
			<If when={!!props.tag} else={<Text style={{ fontSize: 9.5, lineHeight: 13, fontWeight: "600", letterSpacing: 1.6, color: INK_MUTED }}>COUNTDOWN</Text>}>
				<Text style={{ fontSize: 9.5, lineHeight: 13, fontWeight: "600", letterSpacing: 1.6, color: INK_MUTED }}>
					{props.tag}
				</Text>
			</If>
			<View style={{ flex: 1 }} />
			<Text style={{ fontSize: 10.5, lineHeight: 14, color: INK_FAINT }}>{weekday}</Text>
		</View>
	);
	const title = (
		<Text
			style={{
				fontSize: compact() ? 15 : wide() ? 20 : 17,
				lineHeight: compact() ? 21 : wide() ? 26 : 23,
				fontWeight: "600",
				color: INK_FG,
				paddingTop: compact() ? 10 : 14,
				numberOfLines: 1,
			}}
		>
			{props.title}
		</Text>
	);
	const numberBlock = (
		<View style={{ flexDirection: "row", alignItems: "baseline", gap: 8, paddingTop: 4 }}>
			<Text
				style={{
					fontSize: compact() ? 52 : wide() ? 104 : 92,
					lineHeight: compact() ? 58 : wide() ? 110 : 98,
					fontWeight: "600",
					fontVariant: ["tabular-nums"],
					letterSpacing: -4,
					color: INK_FG,
				}}
			>
				{reading.num}
			</Text>
			<If when={reading.unit !== ""}>
				<Text style={{ fontSize: compact() ? 12 : 14, lineHeight: compact() ? 18 : 20, fontWeight: "500", color: INK_MUTED }}>{reading.unit}</Text>
			</If>
		</View>
	);
	const line = (
		<Text style={{ fontSize: compact() ? 11 : 12, lineHeight: compact() ? 15.5 : 17, color: INK_MUTED }}>{reading.line}</Text>
	);
	const footer = (
		<View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
			<Text style={{ fontFamily: MONO, fontSize: compact() ? 10 : 10.5, lineHeight: compact() ? 14 : 15, color: INK_MUTED, flex: 1, minWidth: 0, numberOfLines: 1 }}>
				{dotted}
			</Text>
			<If when={!!props.time}>
				<Text style={{ fontSize: compact() ? 10 : 10.5, lineHeight: compact() ? 14 : 15, color: INK_FAINT, numberOfLines: 1 }}>{props.time}</Text>
			</If>
		</View>
	);
	const hairline = (
		<View
			style={{
				height: 1,
				marginTop: compact() ? 14 : 20,
				marginBottom: compact() ? 10 : 12,
				backgroundColor: INK_LINE,
			}}
		/>
	);
	return (
		<View
			testID={props.testID ?? "countdown-card"}
			role="group"
			accessibilityLabel={accessibility}
			onLayout={({ bounds }) => measured.set(bounds.size.width)}
			style={{
				width: width(),
				maxWidth: "100%",
				padding: pad(),
				borderRadius: radius(),
				backgroundColor: INK,
				boxShadow: DARK_SHADOW,
			}}
		>
			<If
				when={wide()}
				else={
					<View>
						{header}
						{title}
						{numberBlock}
						{line}
						{hairline}
						{footer}
					</View>
				}
			>
				<View style={{ flexDirection: "row", alignItems: "flex-end", gap: 32 }}>
					<View style={{ flex: 1, minWidth: 0 }}>
						{header}
						{title}
						{line}
						{hairline}
						{footer}
					</View>
					{numberBlock}
				</View>
			</If>
		</View>
	);
}
