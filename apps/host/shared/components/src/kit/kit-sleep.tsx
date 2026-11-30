// SleepCard —— 睡眠周期卡：由 WaveCard 波形曲线原型派生（90 分钟深浅睡周期波 + 分段 Tabs 切换）。
//
// 数据由调用方给（任务结果里的 ```sleep 围栏，见 `shared/ui/src/card-directive.ts`）：
// mode / 目标时刻进围栏，**各档建议时刻不进围栏**——UI 按 90 分钟周期与 14 分钟入睡延迟推算。

import { signal } from "nsgo";
import { WaveCard } from "./kit-wave";
import type { WidgetSizeInput } from "./kit-widget";

export interface SleepCardProps {
	mode: "wake" | "bed";
	time: string;
	note?: string;
	size?: WidgetSizeInput;
	width?: number;
	testID?: string;
}

export interface SleepSuggestion {
	cycles: number;
	hours: number;
	at: string;
	recommended: boolean;
}

const CYCLE = 90;
const LATENCY = 14;
const RECOMMENDED_CYCLES = 5;

function parseTime(time: string): number {
	const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(time);
	if (!m) return 0;
	return Number(m[1]) * 60 + Number(m[2]);
}

function formatTime(minutesOfDay: number): string {
	const wrapped = ((minutesOfDay % 1440) + 1440) % 1440;
	const h = Math.floor(wrapped / 60);
	const min = wrapped % 60;
	return `${`${h}`.padStart(2, "0")}:${`${min}`.padStart(2, "0")}`;
}

/** 各档推算：导出给转写层共用，界面与复制文本同一数字。 */
export function sleepSuggestions(mode: "wake" | "bed", time: string): SleepSuggestion[] {
	const target = parseTime(time);
	return [6, 5, 4, 3].map((cycles) => {
		const total = cycles * CYCLE;
		const at =
			mode === "wake"
				? formatTime(target - LATENCY - total)
				: formatTime(target + LATENCY + total);
		return { cycles, hours: total / 60, at, recommended: cycles === RECOMMENDED_CYCLES };
	});
}

/** 生成 N 个 90 分钟睡眠周期的深浅睡波形（前半夜深睡更深，后半夜 REM 增多）。 */
function sleepWavePoints(cycles: number): number[] {
	const steps = cycles * 12;
	const pts: number[] = [];
	for (let i = 0; i <= steps; i++) {
		const t = i / steps; // 0..1
		const phase = t * cycles * Math.PI * 2;
		// 深睡谷在前半夜更低，随周期推进整体抬升接近清醒/REM
		const base = 0.25 + 0.35 * t;
		const amp = 0.32 * (1 - 0.3 * t);
		const v = base + amp * Math.cos(phase);
		pts.push(Math.min(0.95, Math.max(0.08, v)));
	}
	return pts;
}

export function SleepCard(props: SleepCardProps) {
	const suggestions = sleepSuggestions(props.mode, props.time);
	const wake = props.mode === "wake";
	const head = wake ? `想在 ${props.time} 醒` : `打算 ${props.time} 睡`;
	// Tabs 提供 6 / 5 / 4 周期切换（默认 5 周期推荐档）
	const tabIdx = signal(1);
	const active = () => suggestions[tabIdx()] ?? suggestions[1]!;

	return (
		<WaveCard
			testID={props.testID ?? "sleep-card"}
			size={props.size}
			width={props.width}
			title={head}
			tabs={["6周", "5周", "4周"]}
			activeTab={tabIdx}
			onTabChange={(i) => tabIdx.set(i)}
			valueText={active().at}
			unit={active().recommended ? "推荐" : undefined}
			subtitle={`${wake ? "建议入睡" : "建议起床"} · ${active().cycles} 周期（${active().hours} 小时）`}
			points={sleepWavePoints(active().cycles)}
			color="#6366F1"
			refLine={0.78}
			accessibilityLabel={`睡眠周期 ${head}，各档时刻由界面按 90 分钟周期推算`}
			metrics={[
				{ label: "6 周期", value: suggestions[0]!.at },
				{ label: "5 周期", value: suggestions[1]!.at },
				{ label: "4 周期", value: suggestions[2]!.at },
			]}
		/>
	);
}
