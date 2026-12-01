// PlaybackCard —— 倍速播放卡：原时长 ⇄ 倍速耗时，由 SwapCard 双向换算原型派生。
//
// 数据由调用方给（任务结果里的 ```playback 围栏，见 `shared/ui/src/card-directive.ts`）：
// 总时长与倍速来自用户原话；**倍速后的耗时与省下多少不进围栏**——本组件在渲染时算，
// 点击下卡倍速胶囊可在 1×–3× 之间动态切换。

import { signal } from "nsgo";
import { SwapCard } from "./kit-swap";
import type { WidgetSizeInput } from "./kit-widget";

/** 播放器通行倍速档（白名单，同 download 的单位白名单口径）。 */
export const PLAYBACK_SPEEDS = [1, 1.25, 1.5, 1.75, 2, 2.5, 3] as const;

/** 秒 → 「X 小时 Y 分」/「Y 分 Z 秒」展示（同 kit-download 的口径）。 */
export function playbackDurationText(seconds: number): string {
	if (!(seconds > 0)) return "0 秒";
	const s = Math.round(seconds);
	const days = Math.floor(s / 86400);
	const hours = Math.floor((s % 86400) / 3600);
	const minutes = Math.floor((s % 3600) / 60);
	const secs = s % 60;
	if (days > 0) return hours > 0 ? `${days} 天 ${hours} 小时` : `${days} 天`;
	if (hours > 0) return minutes > 0 ? `${hours} 小时 ${minutes} 分` : `${hours} 小时`;
	if (minutes > 0) return secs > 0 ? `${minutes} 分 ${secs} 秒` : `${minutes} 分`;
	return `${secs} 秒`;
}

/** 倍速结果（纯函数，复制文本与测试共用）。 */
export interface PlaybackReport {
	/** 原时长（秒）。 */
	originalSec: number;
	/** 倍速后耗时（秒）。 */
	speededSec: number;
	/** 省下（秒）。 */
	savedSec: number;
	/** 倍速后耗时展示文本。 */
	speededText: string;
	/** 省下展示文本。 */
	savedText: string;
}

/** 倍速耗时推算（纯函数）。 */
export function playbackReport(originalSec: number, speed: number): PlaybackReport | null {
	if (typeof originalSec !== "number" || !(originalSec > 0)) return null;
	if (typeof speed !== "number" || !PLAYBACK_SPEEDS.includes(speed as (typeof PLAYBACK_SPEEDS)[number])) return null;
	const speededSec = originalSec / speed;
	return {
		originalSec,
		speededSec,
		savedSec: originalSec - speededSec,
		speededText: playbackDurationText(speededSec),
		savedText: playbackDurationText(originalSec - speededSec),
	};
}

function speedLabel(speed: number): string {
	return `${String(speed).replace(/\.0$/, "")}×`;
}

function speedText(speed: number): string {
	return `${String(speed).replace(/\.0$/, "")} 倍速`;
}

export function PlaybackCard(props: {
	/** 标题（「这门课」）。 */
	title?: string;
	/** 原时长（秒）。 */
	durationSec: number;
	/** 倍速（白名单档）。 */
	speed: number;
	/** 脚注备注。 */
	note?: string;
	/** 卡片尺寸：small（300×300）/ medium（600×300）。 */
	size?: WidgetSizeInput;
	width?: number;
	testID?: string;
}) {
	const initIdx = Math.max(0, PLAYBACK_SPEEDS.indexOf(props.speed as (typeof PLAYBACK_SPEEDS)[number]));
	const speedIdx = signal(initIdx);
	const currentSpeed = () => PLAYBACK_SPEEDS[speedIdx() % PLAYBACK_SPEEDS.length] ?? props.speed;
	const nextSpeed = () => speedIdx.update((i) => (i + 1) % PLAYBACK_SPEEDS.length);
	const report = () => playbackReport(props.durationSec, currentSpeed());

	return (
		<SwapCard
			testID={props.testID ?? "playback-card"}
			size={props.size}
			width={props.width}
			accessibilityLabel={`原时长 ${playbackDurationText(props.durationSec)}，${speedText(currentSpeed())}后 ${report()?.speededText ?? "—"}，省 ${report()?.savedText ?? "—"}`}
			from={() => ({
				label: props.title ? `${props.title} · 原时长` : "原时长",
				value: playbackDurationText(props.durationSec),
				subtitle: "正常速度播放",
				badge: { code: "1×", symbol: "▶", bg: "#71717A" },
			})}
			to={() => {
				const r = report();
				const sp = currentSpeed();
				const pct = r && r.originalSec > 0 ? Math.round((r.savedSec / r.originalSec) * 100) : 0;
				return {
					label: `${speedText(sp)}（点胶囊切倍速）`,
					value: r?.speededText ?? "—",
					subtitle:
						props.note ??
						(sp === 1 ? "与原时长相同" : `省下 ${r?.savedText ?? "—"} · 提速 ${pct}%`),
					badge: { code: speedLabel(sp), symbol: "»", bg: "#0485F7" },
					onBadgePress: nextSpeed,
					badgeCount: PLAYBACK_SPEEDS.length,
				};
			}}
		/>
	);
}
