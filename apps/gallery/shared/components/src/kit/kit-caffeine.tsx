// CaffeineCard —— 咖啡因卡：由 WaveCard 波形曲线原型派生。
//
// 数据由调用方给（任务结果里的 ```caffeine 围栏，见 `shared/ui/src/card-directive.ts`）：
// 饮品名 / 剂量 / 时间与就寝时间来自用户原话；**残留量与分档不进围栏**——本组件按 5h 半衰期推算。

import { WaveCard } from "./kit-wave";
import type { WidgetSizeInput } from "./kit-widget";

export interface CaffeineIntake {
	name: string;
	mg: number;
	at: string;
}

export interface CaffeineCardProps {
	title?: string;
	items: CaffeineIntake[];
	bedtime?: string;
	note?: string;
	size?: WidgetSizeInput;
	width?: number;
	testID?: string;
}

export const CAFFEINE_HALF_LIFE_H = 5;
export const CAFFEINE_BAND_GOOD = 50;
export const CAFFEINE_BAND_HIGH = 100;

export interface CaffeineReport {
	totalMg: number;
	bedtime: string;
	residualMg: number;
	band: "good" | "high" | "over";
	bandText: string;
}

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

const BAND_COLOR = { good: "#16A34A", high: "#D97706", over: "#EC4A4A" } as const;
const BAND_BADGE = { good: "影响低", high: "偏高", over: "影响大" } as const;

export function CaffeineCard(props: CaffeineCardProps) {
	const r = caffeineReport(props.items, props.bedtime);
	const bed = r?.bedtime ?? "23:00";
	const bedMin = parseClock(bed) ?? 23 * 60;
	const events = props.items
		.map((item) => {
			const atMin = parseClock(item.at);
			if (atMin === null) return null;
			const hBeforeBed = (bedMin > atMin ? bedMin - atMin : bedMin + 1440 - atMin) / 60;
			return { hBeforeBed, mg: item.mg };
		})
		.filter((e): e is { hBeforeBed: number; mg: number } => e !== null);

	const maxSpan = Math.max(1, ...events.map((e) => e.hBeforeBed));
	const steps = 40;
	const raw: number[] = [];
	let peak = CAFFEINE_BAND_HIGH;
	for (let s = 0; s <= steps; s++) {
		const hLeft = maxSpan * (1 - s / steps);
		let level = 0;
		for (const ev of events) {
			if (ev.hBeforeBed >= hLeft - 1e-6) {
				level += ev.mg * 0.5 ** (Math.max(0, ev.hBeforeBed - hLeft) / CAFFEINE_HALF_LIFE_H);
			}
		}
		raw.push(level);
		if (level > peak) peak = level;
	}
	const ceiling = peak * 1.1;
	const points = raw.map((v) => v / ceiling);
	const refLine = CAFFEINE_BAND_GOOD / ceiling;
	const color = r ? BAND_COLOR[r.band] : "#D97706";

	return (
		<WaveCard
			testID={props.testID ?? "caffeine-card"}
			size={props.size}
			width={props.width}
			title={props.title ?? "咖啡因"}
			badgeText={r ? BAND_BADGE[r.band] : ""}
			valueText={`${r?.residualMg ?? 0}`}
			unit="mg"
			subtitle={`${bed} 就寝约剩 · ${r?.bandText ?? ""}`}
			points={points}
			color={color}
			refLine={refLine}
			accessibilityLabel={`今天摄入咖啡因 ${r?.totalMg ?? 0} 毫克，${bed} 就寝时体内约剩 ${r?.residualMg ?? 0} 毫克，${r?.bandText ?? ""}`}
			metrics={[
				{ label: "全天总量", value: `${r?.totalMg ?? 0}`, unit: "mg" },
				{ label: "摄入次数", value: `${props.items.length}`, unit: "杯" },
				{ label: "半衰期", value: `${CAFFEINE_HALF_LIFE_H}`, unit: "小时" },
			]}
		/>
	);
}
