// EtaCard —— 到达时刻卡：出发时间 + 路上耗时 → 几点到。
//
// 数据由调用方给（任务结果里的 ```eta 围栏，见 `shared/ui/src/card-directive.ts`）：
// 出发时刻与各段耗时来自用户原话；**到达时刻不进围栏**——本组件在渲染时按
// 本机日历推算，模型不写「18:40 到」。
//
// 口径：depart 是 24 小时制 HH:MM（今天出发）；耗时段 1–4 个（去程 + 中转 +
// 尾段），到达 = 出发 + 全部耗时之和；同 sleep 卡先例，跨午夜按次日回绕。

import { Text, View, type TextStyle, type ViewStyle } from "nsh";
import { Icons } from "../Icons";
import { T } from "./kit";

const CARD: ViewStyle = {
	width: 336,
	maxWidth: "100%",
	borderRadius: 24,
	overflow: "hidden",
};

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

export function EtaCard(props: {
	/** 标题（「高铁回家」）。 */
	title?: string;
	/** 出发时刻（HH:MM，今天）。 */
	depart: string;
	/** 耗时段（1–4 个，按顺序累加）。 */
	legs: { minutes: number; label?: string }[];
	/** 脚注备注。 */
	note?: string;
	width?: number;
	testID?: string;
}) {
	const r = etaReport(props.depart, props.legs);
	return (
		<View
			testID={props.testID ?? "eta-card"}
			role="group"
			accessibilityLabel={`${props.depart} 出发，路上 ${r?.totalText ?? "—"}，${r?.crossesMidnight ? "次日" : ""} ${r?.arriveText ?? "—"} 到`}
			style={{
				...CARD,
				width: props.width ?? 336,
				backgroundColor: T.surface,
				boxShadow:
					"0 0 0 1px rgba(0,0,0,0.04), 0 8px 32px -4px rgba(0,0,0,0.06), 0 1px 3px 0 rgba(0,0,0,0.04)",
			}}
		>
			{/* 头：标题 + 出发时刻 */}
			<View style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 16, paddingTop: 16, paddingBottom: 4 }}>
				<View style={{ width: 34, height: 34, borderRadius: 11, alignItems: "center", justifyContent: "center", backgroundColor: T.accentSoft }}>
					<Icons name="alarm-clock" size={18} color={T.accentSoftFg} />
				</View>
				<View style={{ flex: 1, minWidth: 0 }}>
					<Text style={{ fontSize: 15, lineHeight: 20, fontWeight: "600", numberOfLines: 1, color: T.foreground }}>
						{props.title ?? "到达时刻"}
					</Text>
					<Text style={{ ...NUM, fontSize: 11, lineHeight: 15, color: T.muted, numberOfLines: 1 }}>
						{`${props.depart} 出发 · 路上 ${r?.totalText ?? "—"}`}
					</Text>
				</View>
			</View>

			{/* 主行：到达时刻大数字 */}
			<View style={{ paddingHorizontal: 16, paddingTop: 12 }}>
				<View
					style={{
						borderRadius: 14,
						paddingHorizontal: 14,
						paddingVertical: 12,
						backgroundColor: T.accentSoft,
					}}
				>
					<Text style={{ fontSize: 11, lineHeight: 15, color: T.accentSoftFg }}>{r?.crossesMidnight ? "次日到达" : "今天到达"}</Text>
					<Text style={{ ...NUM, fontSize: 34, lineHeight: 40, fontWeight: "700", color: T.accentSoftFg }}>
						{r?.arriveText ?? "—"}
					</Text>
				</View>
			</View>

			{/* 明细：各耗时段（时间轴形态） */}
			<View style={{ paddingHorizontal: 16, paddingTop: 12, gap: 6 }}>
				<View style={{ borderRadius: 12, paddingHorizontal: 12, paddingVertical: 7, backgroundColor: T.surfaceSecondary, flexDirection: "row", alignItems: "center", gap: 8 }}>
					<Text style={{ ...NUM, fontSize: 13, lineHeight: 18, fontWeight: "600", color: T.foreground, flexShrink: 0 }}>
						{props.depart}
					</Text>
					<Text style={{ fontSize: 13, lineHeight: 18, color: T.muted, flex: 1, minWidth: 0, numberOfLines: 1 }}>
						{"出发"}
					</Text>
				</View>
				{props.legs.map((leg, i) => (
					<View style={{ borderRadius: 12, paddingHorizontal: 12, paddingVertical: 7, backgroundColor: T.surfaceSecondary, flexDirection: "row", alignItems: "center", gap: 8 }}>
						<View style={{ width: 16, alignItems: "center" }}>
							<Icons name="circle-dot" size={10} color={T.muted} />
						</View>
						<Text style={{ fontSize: 13, lineHeight: 18, color: T.foreground, flex: 1, minWidth: 0, numberOfLines: 1 }}>
							{leg.label ?? `第 ${i + 1} 段`}
						</Text>
						<Text style={{ ...NUM, fontSize: 13, lineHeight: 18, fontWeight: "600", color: T.foreground, flexShrink: 0 }}>
							{etaDurationText(leg.minutes)}
						</Text>
					</View>
				))}
				<View style={{ borderRadius: 12, paddingHorizontal: 12, paddingVertical: 7, backgroundColor: T.surfaceSecondary, flexDirection: "row", alignItems: "center", gap: 8 }}>
					<View style={{ width: 16, alignItems: "center" }}>
						<Icons name="map-pin" size={10} color={T.accent} />
					</View>
					<Text style={{ fontSize: 13, lineHeight: 18, fontWeight: "600", color: T.foreground, flex: 1, minWidth: 0 }}>
						{"到达"}
					</Text>
					<Text style={{ ...NUM, fontSize: 13, lineHeight: 18, fontWeight: "600", color: T.foreground, flexShrink: 0 }}>
						{r ? `${r.crossesMidnight ? "次日 " : ""}${r.arriveText}` : "—"}
					</Text>
				</View>
			</View>

			{/* 脚：口径说明 */}
			<View style={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: 16 }}>
				<View style={{ height: 1, marginBottom: 10, backgroundColor: T.surfaceSeparator }} />
				<View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
					<Icons name="alarm-clock" size={11} color={T.muted} />
					<Text style={{ fontSize: 11, lineHeight: 15, color: T.muted, flex: 1, minWidth: 0, numberOfLines: 2 }}>
						{props.note ?? "出发时刻与各段耗时来自你的原话 · 到达时刻由界面按本机日历推算（跨午夜自动标次日）"}
					</Text>
				</View>
			</View>
		</View>
	);
}
