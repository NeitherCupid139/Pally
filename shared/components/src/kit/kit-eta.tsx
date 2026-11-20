// EtaCard —— 到达时刻卡：出发时间 + 路上耗时 → 几点到。
//
// 数据由调用方给（任务结果里的 ```eta 围栏，见 `shared/ui/src/card-directive.ts`）：
// 出发时刻与各段耗时来自用户原话；**到达时刻不进围栏**——本组件在渲染时按
// 本机日历推算，模型不写「18:40 到」。
//
// 口径：depart 是 24 小时制 HH:MM（今天出发）；耗时段 1–4 个（去程 + 中转 +
// 尾段），到达 = 出发 + 全部耗时之和；同 sleep 卡先例，跨午夜按次日回绕。
//
// 三档设计（画廊并排比对，`variant` 1 = 默认）：
//   1 到达牌：白色卡，到达时刻做主读数，下面一条出发 → 到达路线；
//   2 深色行程：固定深色卡，按各段耗时比例画一条行程条；
//   3 行程票：白色票面、mono 与虚线，出发 / 路上 / 到达逐行。

import { Text, View, type TextStyle, type ViewStyle } from "nsh";
import { Icons } from "../Icons";
import { T } from "./kit";
import { isMediumWidget, widgetFrameStyle, type WidgetSizeInput } from "./kit-widget";

export type EtaVariant = 1 | 2 | 3;

const NUM: TextStyle = {
	fontVariant: ["tabular-nums"],
};

/** HH:MM → 当日分钟数。 */
const minutesOf = (hhmm: string): number => {
	const [h, m] = hhmm.split(":").map((p) => Number(p));
	return (h ?? 0) * 60 + (m ?? 0);
};

/** 分钟数 → HH:MM（24 小时回绕）。 */
export function etaClockText(totalMinutes: number): string {
	const wrapped = ((totalMinutes % 1440) + 1440) % 1440;
	const h = Math.floor(wrapped / 60);
	const m = wrapped % 60;
	return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

/** 耗时展示：「2 小时 15 分」/「45 分」/「1 天 3 小时」。 */
export function etaDurationText(minutes: number): string {
	if (!(minutes > 0)) return "0 分";
	const days = Math.floor(minutes / 1440);
	const hours = Math.floor((minutes % 1440) / 60);
	const mins = minutes % 60;
	if (days > 0) return hours > 0 ? `${days} 天 ${hours} 小时` : `${days} 天`;
	if (hours > 0) return mins > 0 ? `${hours} 小时 ${mins} 分` : `${hours} 小时`;
	return `${mins} 分`;
}

/** 到达推算（纯函数，复制文本与测试共用）。 */
export interface EtaReport {
	/** 总耗时（分钟）。 */
	totalMin: number;
	/** 到达时刻（HH:MM，跨午夜已回绕）。 */
	arriveText: string;
	/** 是否跨午夜（到达在次日）。 */
	crossesMidnight: boolean;
	/** 总耗时展示文本。 */
	totalText: string;
}

/** 到达时刻推算（纯函数）。 */
export function etaReport(depart: string, legs: { minutes: number }[]): EtaReport | null {
	if (typeof depart !== "string" || !/^([01]\d|2[0-3]):[0-5]\d$/.test(depart)) return null;
	if (!Array.isArray(legs) || legs.length === 0) return null;
	let totalMin = 0;
	for (const leg of legs) {
		if (!leg || typeof leg.minutes !== "number" || !(leg.minutes > 0) || leg.minutes > 24 * 60) return null;
		totalMin += leg.minutes;
	}
	if (totalMin > 7 * 24 * 60) return null;
	const departMin = minutesOf(depart);
	const arrive = departMin + totalMin;
	return {
		totalMin,
		arriveText: etaClockText(arrive),
		crossesMidnight: arrive >= 1440,
		totalText: etaDurationText(totalMin),
	};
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
const INK_ROUTE = "#5b9dff";

export function EtaCard(props: {
	/** 标题（「高铁回家」）。 */
	title?: string;
	/** 出发时刻（HH:MM，今天）。 */
	depart: string;
	/** 耗时段（1–4 个，按顺序累加）。 */
	legs: { minutes: number; label?: string }[];
	/** 脚注备注。 */
	note?: string;
	/** 设计档：1 到达牌（默认）/ 2 深色行程 / 3 行程票。 */
	variant?: EtaVariant;
	/** 卡片尺寸：small（300×300）/ medium（600×300）。 */
	size?: WidgetSizeInput;
	width?: number;
	testID?: string;
}) {
	const r = etaReport(props.depart, props.legs);
	const variant = props.variant ?? 1;
	const frame = widgetFrameStyle(props.size, props.width);
	const accessibility = `${props.depart} 出发，路上 ${r?.totalText ?? "—"}，${r?.crossesMidnight ? "次日" : ""} ${r?.arriveText ?? "—"} 到`;
	const total = r?.totalMin ?? 0;

	if (variant === 2) {
		return (
			<View
				testID={props.testID ?? "eta-card"}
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
						{props.title ?? "到达时刻"}
					</Text>
					<Text style={{ fontFamily: MONO, fontSize: 9.5, lineHeight: 14, color: INK_FAINT }}>{`路上 ${r?.totalText ?? "—"}`}</Text>
				</View>

				<View style={{ flexDirection: "row", alignItems: "baseline", gap: 8, paddingTop: 4 }}>
					<Text
						style={{
							fontSize: 62,
							lineHeight: 68,
							fontWeight: "600",
							fontVariant: ["tabular-nums"],
							letterSpacing: -2.5,
							color: INK_FG,
						}}
					>
						{r?.arriveText ?? "—"}
					</Text>
					<If when={!!r?.crossesMidnight}>
						<Text style={{ fontSize: 10, lineHeight: 14, fontWeight: "600", color: "#f0a35e" }}>次日</Text>
					</If>
				</View>
				<Text style={{ fontSize: 10.5, lineHeight: 15, color: INK_MUTED }}>{`${props.depart} 出发 · 预计到达`}</Text>

				{/* 行程条：每段按耗时占比分配宽度 */}
				<View style={{ flexDirection: "row", gap: 3, marginTop: 22 }}>
					{props.legs.map((leg) => (
						<View
							style={{
								flex: Math.max(1, leg.minutes),
								height: 5,
								borderRadius: 3,
								backgroundColor: INK_ROUTE,
								opacity: 0.85,
							}}
						/>
					))}
				</View>
				<View style={{ flexDirection: "row", justifyContent: "space-between", paddingTop: 6 }}>
					<Text style={{ fontFamily: MONO, fontSize: 9.5, lineHeight: 13, color: INK_FAINT }}>{props.depart}</Text>
					<Text style={{ fontFamily: MONO, fontSize: 9.5, lineHeight: 13, color: INK_FAINT }}>
						{r ? `${r.crossesMidnight ? "次日 " : ""}${r.arriveText}` : "—"}
					</Text>
				</View>

				<View style={{ marginTop: 14 }}>
					{props.legs.map((leg, index) => (
						<View
							style={{
								flexDirection: "row",
								alignItems: "center",
								gap: 8,
								paddingVertical: 8,
								borderTopWidth: index === 0 ? 0 : 1,
								borderTopColor: INK_LINE,
							}}
						>
							<Text style={{ fontFamily: MONO, fontSize: 9, lineHeight: 13, color: INK_FAINT, width: 16 }}>
								{`${index + 1}`.padStart(2, "0")}
							</Text>
							<Text style={{ flex: 1, minWidth: 0, fontSize: 12, lineHeight: 17, color: INK_FG, numberOfLines: 1 }}>
								{leg.label ?? `第 ${index + 1} 段`}
							</Text>
							<Text style={{ ...NUM, fontSize: 11.5, lineHeight: 16, color: INK_MUTED, flexShrink: 0 }}>
								{etaDurationText(leg.minutes)}
							</Text>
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
				testID={props.testID ?? "eta-card"}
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
						ARRIVAL
					</Text>
					<View style={{ flex: 1 }} />
					<Text style={{ fontSize: 10.5, lineHeight: 14, color: T.muted, numberOfLines: 1 }}>{props.title ?? "到达时刻"}</Text>
				</View>

				<View style={{ flexDirection: "row", alignItems: "baseline", gap: 8, paddingTop: 10 }}>
					<Text
						style={{
							fontSize: 50,
							lineHeight: 54,
							fontWeight: "600",
							fontVariant: ["tabular-nums"],
							letterSpacing: -2,
							color: T.foreground,
						}}
					>
						{r?.arriveText ?? "—"}
					</Text>
					<Text style={{ fontSize: 11, lineHeight: 16, color: T.muted }}>
						{r?.crossesMidnight ? "次日到达" : "今天到达"}
					</Text>
				</View>

				<View style={{ flexDirection: "row", alignItems: "center", gap: 8, paddingTop: 12 }}>
					<Text style={{ fontSize: 10, lineHeight: 14, color: T.muted }}>出发</Text>
					<Text style={{ ...NUM, fontSize: 13, lineHeight: 18, fontWeight: "600", color: T.foreground }}>{props.depart}</Text>
					<View style={{ flex: 1, height: 1, backgroundColor: T.surfaceSeparator }} />
					<Text style={{ fontSize: 10, lineHeight: 14, color: T.muted }}>路上</Text>
					<Text style={{ ...NUM, fontSize: 13, lineHeight: 18, fontWeight: "600", color: T.foreground }}>{r?.totalText ?? "—"}</Text>
				</View>

				<View style={{ borderTopWidth: 1, borderTopColor: T.separator, borderStyle: "dashed", marginTop: 12, marginBottom: 4 }} />
				{props.legs.map((leg, index) => (
					<View style={{ flexDirection: "row", alignItems: "baseline", gap: 8, paddingVertical: 7 }}>
						<Text style={{ fontSize: 11.5, lineHeight: 16, color: T.muted }}>{leg.label ?? `第 ${index + 1} 段`}</Text>
						<View style={{ flex: 1, borderBottomWidth: 1, borderBottomColor: T.separatorTertiary, borderStyle: "dotted", marginBottom: 3 }} />
						<Text style={{ fontFamily: MONO, fontSize: 11.5, lineHeight: 16, fontWeight: "600", color: T.foreground, ...NUM }}>
							{etaDurationText(leg.minutes)}
						</Text>
					</View>
				))}

				<If when={!!props.note}>
					<View style={{ flexDirection: "row", alignItems: "center", gap: 5, paddingTop: 8 }}>
						<Icons name="info" size={10} color={T.muted} />
						<Text style={{ fontSize: 10, lineHeight: 14, color: T.muted, flex: 1, minWidth: 0, numberOfLines: 1 }}>{props.note}</Text>
					</View>
				</If>
			</View>
		);
	}

	// 1 · 到达牌：到达时刻 + 出发 → 到达路线
	return (
		<View
			testID={props.testID ?? "eta-card"}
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
					{props.title ?? "到达时刻"}
				</Text>
				<Text style={{ fontSize: 10, lineHeight: 14, color: T.muted, flexShrink: 0 }}>{`${props.depart} 出发`}</Text>
			</View>

			<View style={{ flexDirection: "row", alignItems: "baseline", gap: 8, paddingTop: 6 }}>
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
					{r?.arriveText ?? "—"}
				</Text>
				<If when={!!r?.crossesMidnight}>
					<Text style={{ fontSize: 10.5, lineHeight: 14, fontWeight: "600", color: "#e8833a" }}>次日</Text>
				</If>
			</View>
			<Text style={{ fontSize: 11, lineHeight: 16, color: T.muted }}>{`路上 ${r?.totalText ?? "—"}`}</Text>

			{/* 路线：两端时刻 + 中间细线 */}
			<View style={{ flexDirection: "row", alignItems: "center", gap: 8, marginTop: 22 }}>
				<View style={{ alignItems: "flex-start" }}>
					<Text style={{ ...NUM, fontSize: 13, lineHeight: 18, fontWeight: "600", color: T.foreground }}>{props.depart}</Text>
					<Text style={{ fontSize: 9, lineHeight: 13, color: T.muted }}>出发</Text>
				</View>
				<View style={{ flex: 1, flexDirection: "row", alignItems: "center", gap: 4 }}>
					<View style={{ width: 5, height: 5, borderRadius: 3, backgroundColor: T.foreground }} />
					<View style={{ flex: 1, height: 1, backgroundColor: T.separatorTertiary }} />
					<View style={{ width: 5, height: 5, borderRadius: 3, backgroundColor: T.accent }} />
				</View>
				<View style={{ alignItems: "flex-end" }}>
					<Text style={{ ...NUM, fontSize: 13, lineHeight: 18, fontWeight: "600", color: T.foreground }}>
						{r ? `${r.crossesMidnight ? "次日 " : ""}${r.arriveText}` : "—"}
					</Text>
					<Text style={{ fontSize: 9, lineHeight: 13, color: T.muted }}>到达</Text>
				</View>
			</View>

			<View style={{ height: 1, marginTop: 18, marginBottom: 2, backgroundColor: T.surfaceSeparator }} />
			{props.legs.map((leg, index) => (
				<View
					style={{
						flexDirection: "row",
						alignItems: "center",
						gap: 8,
						paddingVertical: 8,
						borderBottomWidth: index === props.legs.length - 1 ? 0 : 1,
						borderBottomColor: T.surfaceSeparator,
					}}
				>
					<Text style={{ flex: 1, minWidth: 0, fontSize: 12, lineHeight: 17, color: T.foreground, numberOfLines: 1 }}>
						{leg.label ?? `第 ${index + 1} 段`}
					</Text>
					<Text style={{ ...NUM, fontSize: 11.5, lineHeight: 16, color: T.muted, flexShrink: 0 }}>
						{etaDurationText(leg.minutes)}
					</Text>
				</View>
			))}

			<If when={!!props.note}>
				<Text style={{ fontSize: 10, lineHeight: 14, color: T.muted, paddingTop: 10, numberOfLines: 2 }}>{props.note}</Text>
			</If>
		</View>
	);
}
