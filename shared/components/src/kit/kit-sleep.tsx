// SleepCard —— 睡眠周期卡：mode / 目标时刻进围栏（用户原话，同倒数日先例），
// **各档建议时刻不进围栏**——UI 按 90 分钟睡眠周期与入睡延迟推算，模型不写。
//
// 数据由调用方给（任务结果里的 ```sleep 围栏，见 `shared/ui/src/card-directive.ts`）。
// 口径（sleepSuggestions，导出给 card-text 的确定性转写共用）：
//   周期 90 分钟、入睡延迟 14 分钟；wake = 想几点醒（倒推入睡时刻），
//   bed = 打算几点睡（正推起床时刻）；档位 6/5/4/3 个周期 = 9/7.5/6/4.5 小时，
//   5 周期档标「推荐」（多数成人指南的 7.5 小时档）。跨午夜按 24 小时回绕。

import { Text, View, type TextStyle, type ViewStyle } from "nsh";
import { Icons } from "../Icons";
import { T } from "./kit";
import { isMediumWidget, widgetFrameStyle, type WidgetSizeInput } from "./kit-widget";

export interface SleepCardProps {
	/** wake = 想在这个点醒；bed = 打算在这个点睡。 */
	mode: "wake" | "bed";
	/** 目标时刻 `HH:MM`（24 小时制）。 */
	time: string;
	/** 脚注备注。 */
	note?: string;
	/** 卡片尺寸：small（300×300）/ medium（600×300）。 */
	size?: WidgetSizeInput;
	width?: number;
	testID?: string;
}

export interface SleepSuggestion {
	/** 周期数（6/5/4/3）。 */
	cycles: number
	/** 对应睡眠时长（小时，6/7.5/9/4.5）。 */
	hours: number
	/** 推算出的时刻 `HH:MM`（入睡或起床）。 */
	at: string
	/** 是否推荐档（5 周期）。 */
	recommended: boolean
}

/** 睡眠周期与入睡延迟（分钟）。 */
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

const CARD: ViewStyle = {
	width: 336,
	maxWidth: "100%",
	borderRadius: 24,
	overflow: "hidden",
};

const NUM: TextStyle = {
	fontVariant: ["tabular-nums"],
};

export function SleepCard(props: SleepCardProps) {
	const suggestions = sleepSuggestions(props.mode, props.time);
	const wake = props.mode === "wake";
	const head = wake ? `想在 ${props.time} 醒` : `打算 ${props.time} 睡`;
	return (
		<View
			testID={props.testID ?? "sleep-card"}
			role="group"
			accessibilityLabel={`睡眠周期 ${head}，各档时刻由界面按 90 分钟周期推算`}
			style={{
				...CARD,
				...widgetFrameStyle(props.size, props.width),
				backgroundColor: T.surface,
				boxShadow:
					"0 0 0 1px rgba(0,0,0,0.04), 0 8px 32px -4px rgba(0,0,0,0.06), 0 1px 3px 0 rgba(0,0,0,0.04)",
			}}
		>
			{/* 头：目标 + 口径 */}
			<View style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 16, paddingTop: 16, paddingBottom: 4 }}>
				<View style={{ width: 34, height: 34, borderRadius: 11, alignItems: "center", justifyContent: "center", backgroundColor: T.accentSoft }}>
					<Icons name="moon" size={18} color={T.accentSoftFg} />
				</View>
				<View style={{ flex: 1, minWidth: 0 }}>
					<Text style={{ fontSize: 15, lineHeight: 20, fontWeight: "600", numberOfLines: 1, color: T.foreground }}>
						{head}
					</Text>
					<Text style={{ fontSize: 11, lineHeight: 15, color: T.muted, numberOfLines: 1 }}>
						90 分钟一周期 · 含 14 分钟入睡
					</Text>
				</View>
			</View>

			{/* 各档：时刻 + 周期数 + 时长；推荐档整行强调 */}
			<View style={{ paddingHorizontal: 16, paddingTop: 12, gap: 6 }}>
				{suggestions.map((s) => (
					<View
						style={{
							flexDirection: "row",
							alignItems: "center",
							gap: 10,
							borderRadius: 12,
							paddingHorizontal: 12,
							paddingVertical: 9,
							backgroundColor: s.recommended ? T.accentSoft : T.surfaceSecondary,
						}}
					>
						<Text style={{ ...NUM, fontSize: 16, lineHeight: 21, fontWeight: "700", color: s.recommended ? T.accentSoftFg : T.foreground, width: 64 }}>
							{s.at}
						</Text>
						<Text style={{ fontSize: 12, lineHeight: 17, color: s.recommended ? T.accentSoftFg : T.muted, flex: 1, minWidth: 0, numberOfLines: 1 }}>
							{`${s.cycles} 个周期 · ${s.hours} 小时`}
						</Text>
						<If when={s.recommended}>
							<View style={{ paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999, backgroundColor: T.accentSoftFg }}>
								<Text style={{ fontSize: 10.5, lineHeight: 14, fontWeight: "600", color: "#fff" }}>
									推荐
								</Text>
							</View>
						</If>
					</View>
				))}
			</View>

			{/* 脚：口径说明 */}
			<If when={!!props.note} else={<View style={{ height: 16 }} />}>
				<View style={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: 16 }}>
					<View style={{ height: 1, marginBottom: 10, backgroundColor: T.surfaceSeparator }} />
					<View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
						<Icons name="moon" size={11} color={T.muted} />
						<Text style={{ fontSize: 11, lineHeight: 15, color: T.muted, flex: 1, minWidth: 0, numberOfLines: 1 }}>
							{props.note}
						</Text>
					</View>
				</View>
			</If>
		</View>
	);
}
