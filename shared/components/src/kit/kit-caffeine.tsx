// CaffeineCard —— 咖啡因卡：今天喝下去的咖啡因，睡前还剩多少。
//
// 数据由调用方给（任务结果里的 ```caffeine 围栏，见 `shared/ui/src/card-directive.ts`）：
// 饮品名 / 剂量 / 时间与就寝时间来自用户原话或常识参数；**残留量与分档不进围栏**
// ——本组件在渲染时按半衰期推算，模型不写「还剩 80mg」。
//
// 口径：半衰期按 5 小时（健康成人常见参考值，个体差异 3–7 小时，脚注明示）；
// 就寝早于某次摄入时按「次日就寝」回绕；档位阈值：≤50mg 良好 / ≤100mg 偏高 /
// 超过 100mg 多半影响入睡。

import { Text, View, type TextStyle, type ViewStyle } from "nsh";
import { Icons } from "../Icons";
import { T } from "./kit";
import { isMediumWidget, widgetFrameStyle, type WidgetSizeInput } from "./kit-widget";

/** 一次摄入。 */
export interface CaffeineIntake {
	/** 饮品名（「美式」）。 */
	name: string;
	/** 咖啡因剂量（mg）。 */
	mg: number;
	/** 时间（24 小时制 HH:MM）。 */
	at: string;
}

export interface CaffeineCardProps {
	/** 标题。 */
	title?: string;
	/** 今天的摄入（1–6 次，按时间任意顺序，界面按时间正序展示）。 */
	items: CaffeineIntake[];
	/** 就寝时间（HH:MM，缺省 23:00）。 */
	bedtime?: string;
	/** 脚注备注。 */
	note?: string;
	/** 卡片尺寸：small（300×300）/ medium（600×300）。 */
	size?: WidgetSizeInput;
	width?: number;
	testID?: string;
}

/** 咖啡因半衰期（小时）。 */
export const CAFFEINE_HALF_LIFE_H = 5;

/** 睡前残留分档阈值（mg）。 */
export const CAFFEINE_BAND_GOOD = 50;
export const CAFFEINE_BAND_HIGH = 100;

export interface CaffeineReport {
	/** 全天总摄入（mg）。 */
	totalMg: number;
	/** 就寝时间（HH:MM）。 */
	bedtime: string;
	/** 睡前残留（mg，取整）。 */
	residualMg: number;
	/** 分档：good / high / over。 */
	band: "good" | "high" | "over";
	/** 分档文案。 */
	bandText: string;
}

/** `HH:MM` → 当日分钟数；非法返回 null。 */
function parseClock(time: string): number | null {
	const m = /^(\d{2}):(\d{2})$/.exec(time);
	if (!m) return null;
	const h = Number(m[1]);
	const min = Number(m[2]);
	if (h > 23 || min > 59) return null;
	return h * 60 + min;
}

/** 残留推算（纯函数）：按半衰期指数衰减，就寝早于摄入按次日回绕。 */
export function caffeineReport(items: CaffeineIntake[], bedtime?: string): CaffeineReport | null {
	if (!Array.isArray(items) || items.length === 0) return null;
	const bed = bedtime ?? "23:00";
	const bedMin = parseClock(bed);
	if (bedMin === null) return null;
	let totalMg = 0;
	let residualMg = 0;
	for (const item of items) {
		if (!item || typeof item.mg !== "number" || !(item.mg > 0)) return null;
		const atMin = parseClock(item.at);
		if (atMin === null) return null;
		// 就寝早于摄入 = 熬到次日才睡：把就寝挪到次日同一时刻。
		const gapMin = bedMin > atMin ? bedMin - atMin : bedMin + 24 * 60 - atMin;
		const hours = gapMin / 60;
		totalMg += item.mg;
		residualMg += item.mg * 0.5 ** (hours / CAFFEINE_HALF_LIFE_H);
	}
	const residual = Math.round(residualMg);
	const band = residual <= CAFFEINE_BAND_GOOD ? "good" : residual <= CAFFEINE_BAND_HIGH ? "high" : "over";
	return {
		totalMg,
		bedtime: bed,
		residualMg: residual,
		band,
		bandText:
			band === "good" ? "不太会影响入睡" : band === "high" ? "可能有点影响" : "多半会影响入睡",
	};
}

const BAND_COLOR = {
	good: "#3D8361",
	high: "#B8862B",
	over: "#B43635",
} as const;

const CARD: ViewStyle = {
	width: 336,
	maxWidth: "100%",
	borderRadius: 24,
	overflow: "hidden",
};

const NUM: TextStyle = {
	fontVariant: ["tabular-nums"],
};

export function CaffeineCard(props: CaffeineCardProps) {
	const r = caffeineReport(props.items, props.bedtime);
	const items = props.items.slice().sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0));
	const bandColor = r ? BAND_COLOR[r.band] : T.muted;
	return (
		<View
			testID={props.testID ?? "caffeine-card"}
			role="group"
			accessibilityLabel={`今天摄入咖啡因 ${r?.totalMg ?? 0} 毫克，${r?.bedtime ?? ""} 就寝时体内约剩 ${r?.residualMg ?? 0} 毫克，${r?.bandText ?? ""}`}
			style={{
				...CARD,
				...widgetFrameStyle(props.size, props.width),
				backgroundColor: T.surface,
				boxShadow:
					"0 0 0 1px rgba(0,0,0,0.04), 0 8px 32px -4px rgba(0,0,0,0.06), 0 1px 3px 0 rgba(0,0,0,0.04)",
			}}
		>
			{/* 头：标题 + 就寝时刻 */}
			<View style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 16, paddingTop: 16, paddingBottom: 4 }}>
				<View style={{ width: 34, height: 34, borderRadius: 11, alignItems: "center", justifyContent: "center", backgroundColor: T.accentSoft }}>
					<Icons name="coffee" size={18} color={T.accentSoftFg} />
				</View>
				<View style={{ flex: 1, minWidth: 0 }}>
					<Text style={{ fontSize: 15, lineHeight: 20, fontWeight: "600", numberOfLines: 1, color: T.foreground }}>
						{props.title ?? "咖啡因"}
					</Text>
					<Text style={{ ...NUM, fontSize: 11, lineHeight: 15, color: T.muted, numberOfLines: 1 }}>
						{`${r?.bedtime ?? "23:00"} 就寝 · 半衰期按 ${CAFFEINE_HALF_LIFE_H} 小时`}
					</Text>
				</View>
			</View>

			{/* 主行：睡前残留 + 分档 */}
			<View style={{ paddingHorizontal: 16, paddingTop: 12 }}>
				<View
					style={{
						borderRadius: 14,
						paddingHorizontal: 14,
						paddingVertical: 12,
						backgroundColor: T.accentSoft,
						flexDirection: "row",
						alignItems: "center",
						gap: 12,
					}}
				>
					<View style={{ flex: 1, minWidth: 0 }}>
						<Text style={{ fontSize: 11, lineHeight: 15, color: T.accentSoftFg }}>睡前体内约剩</Text>
						<View style={{ flexDirection: "row", alignItems: "baseline", gap: 4 }}>
							<Text style={{ ...NUM, fontSize: 34, lineHeight: 40, fontWeight: "700", color: T.accentSoftFg }}>
								{r?.residualMg ?? 0}
							</Text>
							<Text style={{ fontSize: 13, lineHeight: 18, color: T.accentSoftFg }}>mg</Text>
						</View>
					</View>
					<View style={{ alignItems: "flex-end", flexShrink: 0 }}>
						<Text style={{ fontSize: 11, lineHeight: 15, color: T.accentSoftFg }}>对睡眠</Text>
						<Text style={{ fontSize: 17, lineHeight: 22, fontWeight: "600", color: bandColor }}>
							{r?.bandText ?? ""}
						</Text>
					</View>
				</View>
			</View>

			{/* 明细：每次摄入（时间正序） */}
			<View style={{ paddingHorizontal: 16, paddingTop: 12, gap: 6 }}>
				<View style={{ flexDirection: "row", gap: 8 }}>
					<View style={{ flex: 1, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 9, backgroundColor: T.surfaceSecondary }}>
						<Text style={{ fontSize: 11, lineHeight: 15, color: T.muted }}>全天总量</Text>
						<Text style={{ ...NUM, fontSize: 19, lineHeight: 24, fontWeight: "700", color: T.foreground }}>
							{`${r?.totalMg ?? 0} mg`}
						</Text>
					</View>
					<View style={{ flex: 1, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 9, backgroundColor: T.surfaceSecondary }}>
						<Text style={{ fontSize: 11, lineHeight: 15, color: T.muted }}>杯数</Text>
						<Text style={{ ...NUM, fontSize: 19, lineHeight: 24, fontWeight: "700", color: T.foreground }}>
							{items.length}
						</Text>
					</View>
				</View>
				{items.map((item) => (
					<View
						style={{
							borderRadius: 12,
							paddingHorizontal: 12,
							paddingVertical: 7,
							backgroundColor: T.surfaceSecondary,
							flexDirection: "row",
							alignItems: "center",
							gap: 8,
						}}
					>
						<Text style={{ ...NUM, fontSize: 12, lineHeight: 16, color: T.muted, width: 44, flexShrink: 0 }}>
							{item.at}
						</Text>
						<Text style={{ fontSize: 13, lineHeight: 18, color: T.foreground, flex: 1, minWidth: 0, numberOfLines: 1 }}>
							{item.name}
						</Text>
						<Text style={{ ...NUM, fontSize: 12, lineHeight: 16, fontWeight: "600", color: T.muted, flexShrink: 0 }}>
							{`${item.mg} mg`}
						</Text>
					</View>
				))}
			</View>

			{/* 脚：口径说明 */}
			<If when={!!props.note} else={<View style={{ height: 16 }} />}>
				<View style={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: 16 }}>
					<View style={{ height: 1, marginBottom: 10, backgroundColor: T.surfaceSeparator }} />
					<View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
						<Icons name="coffee" size={11} color={T.muted} />
						<Text style={{ fontSize: 11, lineHeight: 15, color: T.muted, flex: 1, minWidth: 0, numberOfLines: 2 }}>
							{props.note}
						</Text>
					</View>
				</View>
			</If>
		</View>
	);
}
