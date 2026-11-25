// PlaybackCard —— 倍速播放卡：视频 / 播客开倍速后要多久、能省多久。
//
// 数据由调用方给（任务结果里的 ```playback 围栏，见 `shared/ui/src/card-directive.ts`）：
// 总时长与倍速来自用户原话；**倍速后的耗时与省下多少不进围栏**——本组件在渲染
// 时算，模型不写「1 小时 40 分」。
//
// 口径：倍速只收白名单档（1 / 1.25 / 1.5 / 1.75 / 2 / 2.5 / 3，同主流播放器）；
// 倍速后耗时 = 原时长 ÷ 速率，省下 = 原时长 − 倍速后。

import { Text, View, type TextStyle, type ViewStyle } from "nsh";
import { Icons } from "../Icons";
import { T } from "./kit";
import { isMediumWidget, widgetFrameStyle, type WidgetSizeInput } from "./kit-widget";

const CARD: ViewStyle = {
	width: 336,
	maxWidth: "100%",
	borderRadius: 24,
	overflow: "hidden",
};

const NUM: TextStyle = {
	fontVariant: ["tabular-nums"],
};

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

/** 「X 小时 Y 分」档位文案（1.5 → 「1.5 倍速」）。 */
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
	const r = playbackReport(props.durationSec, props.speed);
	const hours = props.durationSec / 3600;
	return (
		<View
			testID={props.testID ?? "playback-card"}
			role="group"
			accessibilityLabel={`原时长 ${playbackDurationText(props.durationSec)}，${speedText(props.speed)}后 ${r?.speededText ?? "—"}，省 ${r?.savedText ?? "—"}`}
			style={{
				...CARD,
				...widgetFrameStyle(props.size, props.width),
				backgroundColor: T.surface,
				boxShadow:
					"0 0 0 1px rgba(0,0,0,0.04), 0 8px 32px -4px rgba(0,0,0,0.06), 0 1px 3px 0 rgba(0,0,0,0.04)",
			}}
		>
			{/* 头：标题 + 原时长与倍速 */}
			<View style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 16, paddingTop: 16, paddingBottom: 4 }}>
				<View style={{ width: 34, height: 34, borderRadius: 11, alignItems: "center", justifyContent: "center", backgroundColor: T.accentSoft }}>
					<Icons name="fast-forward" size={18} color={T.accentSoftFg} />
				</View>
				<View style={{ flex: 1, minWidth: 0 }}>
					<Text style={{ fontSize: 15, lineHeight: 20, fontWeight: "600", numberOfLines: 1, color: T.foreground }}>
						{props.title ?? "倍速播放"}
					</Text>
					<Text style={{ ...NUM, fontSize: 11, lineHeight: 15, color: T.muted, numberOfLines: 1 }}>
						{`原时长 ${playbackDurationText(props.durationSec)} · ${speedText(props.speed)}`}
					</Text>
				</View>
			</View>

			{/* 主行：倍速后耗时大数字 */}
			<View style={{ paddingHorizontal: 16, paddingTop: 12 }}>
				<View
					style={{
						borderRadius: 14,
						paddingHorizontal: 14,
						paddingVertical: 12,
						backgroundColor: T.accentSoft,
					}}
				>
					<Text style={{ fontSize: 11, lineHeight: 15, color: T.accentSoftFg }}>{speedText(props.speed)}后要多久</Text>
					<Text style={{ ...NUM, fontSize: 34, lineHeight: 40, fontWeight: "700", color: T.accentSoftFg }}>
						{r?.speededText ?? "—"}
					</Text>
				</View>
			</View>

			{/* 明细：省多久 + 全部档位对照 */}
			<View style={{ paddingHorizontal: 16, paddingTop: 12, gap: 6 }}>
				<View style={{ borderRadius: 12, paddingHorizontal: 12, paddingVertical: 7, backgroundColor: T.surfaceSecondary, flexDirection: "row", alignItems: "center", gap: 8 }}>
					<Text style={{ fontSize: 13, lineHeight: 18, fontWeight: "600", color: T.foreground, flex: 1, minWidth: 0 }}>
						{"省下"}
					</Text>
					<Text style={{ ...NUM, fontSize: 13, lineHeight: 18, fontWeight: "600", color: T.foreground, flexShrink: 0 }}>
						{r?.savedText ?? "—"}
					</Text>
				</View>
				<View style={{ borderRadius: 12, paddingHorizontal: 12, paddingVertical: 7, backgroundColor: T.surfaceSecondary, gap: 3 }}>
					{PLAYBACK_SPEEDS.filter((s) => s !== props.speed).map((s) => (
						<View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
							<Text style={{ ...NUM, fontSize: 12, lineHeight: 16, color: T.muted, width: 44 }}>
								{`${String(s).replace(/\.0$/, "")}×`}
							</Text>
							<Text style={{ ...NUM, fontSize: 12, lineHeight: 16, color: T.muted }}>
								{playbackDurationText(props.durationSec / s)}
							</Text>
						</View>
					))}
					<View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
						<Text style={{ ...NUM, fontSize: 12, lineHeight: 16, fontWeight: "600", color: T.accent, width: 44 }}>
							{`${String(props.speed).replace(/\.0$/, "")}×`}
						</Text>
						<Text style={{ ...NUM, fontSize: 12, lineHeight: 16, fontWeight: "600", color: T.accent }}>
							{r?.speededText ?? "—"}
						</Text>
					</View>
				</View>
			</View>

			{/* 脚：口径说明 */}
			<If when={!!props.note} else={<View style={{ height: 16 }} />}>
				<View style={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: 16 }}>
					<View style={{ height: 1, marginBottom: 10, backgroundColor: T.surfaceSeparator }} />
					<View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
						<Icons name="fast-forward" size={11} color={T.muted} />
						<Text style={{ fontSize: 11, lineHeight: 15, color: T.muted, flex: 1, minWidth: 0, numberOfLines: 2 }}>
							{props.note}
						</Text>
					</View>
				</View>
			</If>
		</View>
	);
}
