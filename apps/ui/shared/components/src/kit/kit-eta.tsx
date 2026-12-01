// EtaCard —— 到达时刻卡：由 SpotlightCard 氛围头图 + 悬浮到达牌原型派生。
//
// 数据由调用方给（任务结果里的 ```eta 围栏，见 `shared/ui/src/card-directive.ts`）：
// 出发时刻与各段耗时进围栏；**到达时刻由本组件按本机日历推算**。

import { Text, View } from "nsgo";
import { T } from "./kit";
import { SpotlightCard } from "./kit-spotlight";
import { WIDGET_NUM, type WidgetSizeInput } from "./kit-widget";

export type EtaVariant = 1 | 2 | 3;

const minutesOf = (hhmm: string): number => {
	const [h, m] = hhmm.split(":").map((p) => Number(p));
	return (h ?? 0) * 60 + (m ?? 0);
};

export function etaClockText(totalMinutes: number): string {
	const wrapped = ((totalMinutes % 1440) + 1440) % 1440;
	const h = Math.floor(wrapped / 60);
	const m = wrapped % 60;
	return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

export function etaDurationText(minutes: number): string {
	if (!(minutes > 0)) return "0 分";
	const days = Math.floor(minutes / 1440);
	const hours = Math.floor((minutes % 1440) / 60);
	const mins = minutes % 60;
	if (days > 0) return hours > 0 ? `${days} 天 ${hours} 小时` : `${days} 天`;
	if (hours > 0) return mins > 0 ? `${hours} 小时 ${mins} 分` : `${hours} 小时`;
	return `${mins} 分`;
}

export interface EtaReport {
	totalMin: number;
	arriveText: string;
	crossesMidnight: boolean;
	totalText: string;
}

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

const ROUTE_BLUE = "#0485F7";

export function EtaCard(props: {
	title?: string;
	depart: string;
	legs: { minutes: number; label?: string }[];
	note?: string;
	variant?: EtaVariant;
	size?: WidgetSizeInput;
	width?: number;
	testID?: string;
}) {
	const r = etaReport(props.depart, props.legs);

	return (
		<SpotlightCard
			testID={props.testID ?? "eta-card"}
			size={props.size}
			width={props.width}
			accent={ROUTE_BLUE}
			plateTop={r?.crossesMidnight ? "次日" : "预计"}
			plateMain={r ? r.arriveText.slice(0, 2) : "—"}
			badgeText={r?.crossesMidnight ? "次日到达" : "今日到达"}
			title={r ? `${r.arriveText} 到达` : "到达时刻"}
			subtitle={`${props.title ?? "行程"} · ${props.depart} 出发`}
			note={props.note ?? `共 ${props.legs.length} 段行程 · 总耗时 ${r?.totalText ?? "—"}`}
			accessibilityLabel={`${props.depart} 出发，路上 ${r?.totalText ?? "—"}，${r?.crossesMidnight ? "次日" : ""} ${r?.arriveText ?? "—"} 到`}
			stats={[
				{ label: "出发", value: props.depart },
				{ label: "路上耗时", value: r?.totalText ?? "—" },
				{ label: "分段", value: `${props.legs.length} 段` },
			]}
			aside={() => (
				<View style={{ gap: 7 }}>
					<Text style={{ fontSize: 11.5, lineHeight: 15, fontWeight: "600", color: T.muted }}>
						分段行程明细
					</Text>
					{props.legs.map((leg, i) => (
						<View
							style={{
								flexDirection: "row",
								alignItems: "center",
								gap: 10,
								paddingVertical: 7,
								paddingLeft: 8,
								paddingRight: 12,
								borderRadius: 10,
								backgroundColor: T.hoverTint,
							}}
						>
							<View style={{ width: 3, height: 16, borderRadius: 2, backgroundColor: ROUTE_BLUE }} />
							<Text style={{ fontSize: 12.5, lineHeight: 17, fontWeight: "500", color: T.foreground, flex: 1, minWidth: 0, numberOfLines: 1 }}>
								{leg.label ?? `第 ${i + 1} 段`}
							</Text>
							<Text style={{ ...WIDGET_NUM, fontSize: 12, lineHeight: 16, fontWeight: "600", color: T.muted }}>
								{etaDurationText(leg.minutes)}
							</Text>
						</View>
					))}
				</View>
			)}
		/>
	);
}
