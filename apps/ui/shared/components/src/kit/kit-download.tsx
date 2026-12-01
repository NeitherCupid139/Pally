// DownloadCard —— 下载时长卡：这个文件按这个带宽要下多久。
//
// 数据由调用方给（任务结果里的 ```download 围栏，见 `shared/ui/src/card-directive.ts`）：
// 文件大小与带宽来自用户原话；**耗时与换算不进围栏**——本组件在渲染时算，
// 模型不写「大概一小时」。
//
// 口径：十进制（1 KB = 1000 B，与运营商带宽同口径，脚注明示）；带宽是 bit 口径
// （Mbps），文件是 byte 口径（MB），换算 ÷8 正是这类估算最容易错的地方——
// 全部换算收在这里，模型不碰数字。

import { Text, View, colorScheme } from "nsgo";
import { T } from "./kit";
import {
	WIDGET_NUM,
	isMediumWidget,
	widgetAlpha,
	widgetSurfaceStyle,
	type WidgetSizeInput,
} from "./kit-widget";

/** 文件大小单位（十进制）。 */
export const DOWNLOAD_SIZE_UNITS = ["KB", "MB", "GB", "TB"] as const;
/** 带宽单位：Kbps / Mbps / Gbps 是 bit，KB/s / MB/s 是 byte。 */
export const DOWNLOAD_SPEED_UNITS = ["Kbps", "Mbps", "Gbps", "KB/s", "MB/s"] as const;

export type DownloadSizeUnit = (typeof DOWNLOAD_SIZE_UNITS)[number];
export type DownloadSpeedUnit = (typeof DOWNLOAD_SPEED_UNITS)[number];

export interface DownloadCardProps {
	/** 标题（「下这个游戏」）。 */
	title?: string;
	/** 文件大小。 */
	size: number;
	/** 大小单位（缺省 MB）。 */
	sizeUnit?: DownloadSizeUnit;
	/** 带宽数值。 */
	speed: number;
	/** 带宽单位（缺省 Mbps）。 */
	speedUnit?: DownloadSpeedUnit;
	/** 脚注备注。 */
	note?: string;
	/** 卡片尺寸：small（300×300）/ medium（600×300）。 */
	cardSize?: WidgetSizeInput;
	width?: number;
	testID?: string;
}

/** 下载结果（纯函数，复制文本与测试共用）。 */
export interface DownloadReport {
	/** 理论耗时（秒）。 */
	seconds: number;
	/** 耗时的人读文本（「18 分 40 秒」）。 */
	durationText: string;
	/** 文件大小换算成 MB 的值（2 位小数）。 */
	sizeMb: number;
	/** 带宽换算成 MB/s 的值（2 位小数）。 */
	mbPerSec: number;
}

const SIZE_BYTES: Record<DownloadSizeUnit, number> = { KB: 1e3, MB: 1e6, GB: 1e9, TB: 1e12 };
const SPEED_BITS: Record<DownloadSpeedUnit, number> = { Kbps: 1e3, Mbps: 1e6, Gbps: 1e9, "KB/s": 8e3, "MB/s": 8e6 };

const round2 = (n: number) => Math.round(n * 100) / 100;

/** 秒数转人读文本：秒 / 分秒 / 时分 / 天时（进位向上取整到秒）。 */
export function downloadDurationText(seconds: number): string {
	if (!(seconds > 0)) return "0 秒";
	if (seconds < 60) return `${Math.max(1, Math.round(seconds))} 秒`;
	const totalSec = Math.round(seconds);
	const d = Math.floor(totalSec / 86400);
	const h = Math.floor((totalSec % 86400) / 3600);
	const m = Math.floor((totalSec % 3600) / 60);
	const s = totalSec % 60;
	if (d > 0) return h > 0 ? `${d} 天 ${h} 小时` : `${d} 天`;
	if (h > 0) return m > 0 ? `${h} 小时 ${m} 分` : `${h} 小时`;
	return s > 0 ? `${m} 分 ${s} 秒` : `${m} 分`;
}

/** 下载时长推算（纯函数）：统一到 bit / byte 后相除。 */
export function downloadReport(size: number, sizeUnit: DownloadSizeUnit, speed: number, speedUnit: DownloadSpeedUnit): DownloadReport | null {
	if (!(size > 0) || !(speed > 0)) return null;
	if (!(sizeUnit in SIZE_BYTES) || !(speedUnit in SPEED_BITS)) return null;
	const bytes = size * SIZE_BYTES[sizeUnit];
	const bits = bytes * 8;
	const speedBits = speed * SPEED_BITS[speedUnit];
	const seconds = bits / speedBits;
	return {
		seconds,
		durationText: downloadDurationText(seconds),
		sizeMb: round2(bytes / 1e6),
		mbPerSec: round2(speedBits / 8 / 1e6),
	};
}

const SKY = "#0EA5E9";

export function DownloadCard(props: DownloadCardProps) {
	const medium = isMediumWidget(props.cardSize);
	const sizeUnit = props.sizeUnit ?? "MB";
	const speedUnit = props.speedUnit ?? "Mbps";
	const r = downloadReport(props.size, sizeUnit, props.speed, speedUnit);
	const tintAlpha = () => (colorScheme() === "dark" ? 0.16 : 0.09);
	const skyFg = () => (colorScheme() === "dark" ? "#38BDF8" : "#0284C7");

	const topBar = (
		<View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
			<Text style={{ fontSize: 14, lineHeight: 20, fontWeight: "600", color: T.foreground, flex: 1, minWidth: 0, numberOfLines: 1 }}>
				{props.title ?? "下载时长"}
			</Text>
			<View
				style={{
					paddingHorizontal: 8,
					paddingVertical: 3,
					borderRadius: 999,
					backgroundColor: widgetAlpha(SKY, tintAlpha()),
					flexShrink: 0,
				}}
			>
				<Text style={{ ...WIDGET_NUM, fontSize: 11, lineHeight: 14, fontWeight: "600", color: skyFg() }}>
					{`${props.speed} ${speedUnit}`}
				</Text>
			</View>
		</View>
	);

	const heroBlock = (
		<View style={{ gap: 2 }}>
			<Text style={{ fontSize: 11.5, lineHeight: 15, color: T.muted }}>理论耗时（满速）</Text>
			<Text
				style={{
					...WIDGET_NUM,
					fontSize: medium ? 36 : 32,
					lineHeight: medium ? 42 : 38,
					fontWeight: "600",
					letterSpacing: -1.2,
					color: T.foreground,
					numberOfLines: 1,
				}}
				adjustsFontSizeToFit
			>
				{r?.durationText ?? "—"}
			</Text>
			<Text style={{ ...WIDGET_NUM, fontSize: 11.5, lineHeight: 16, color: T.muted, numberOfLines: 1 }}>
				{`${props.size} ${sizeUnit} · 有效速率 ${r ? `${r.mbPerSec} MB/s` : "—"}`}
			</Text>
		</View>
	);

	return (
		<View
			testID={props.testID ?? "download-card"}
			role="group"
			accessibilityLabel={`${props.size} ${sizeUnit} 的文件按 ${props.speed} ${speedUnit} 理论需要 ${r?.durationText ?? ""}`}
			style={{
				...widgetSurfaceStyle(props.cardSize, props.width),
				padding: medium ? 20 : 16,
				flexDirection: medium ? "row" : "column",
				gap: medium ? 20 : 0,
			}}
		>
			<If
				when={medium}
				else={
					<View style={{ flex: 1, justifyContent: "space-between" }}>
						{topBar}
						{heroBlock}

						{/* 换算明细浅灰槽 */}
						<View style={{ flexDirection: "row", gap: 8 }}>
							<View style={{ flex: 1, minWidth: 0, borderRadius: 12, paddingHorizontal: 10, paddingVertical: 8, backgroundColor: T.hoverTint, gap: 2 }}>
								<Text style={{ fontSize: 11, lineHeight: 14, color: T.muted }}>文件大小</Text>
								<Text style={{ ...WIDGET_NUM, fontSize: 15, lineHeight: 20, fontWeight: "600", color: T.foreground, numberOfLines: 1 }}>
									{r ? `${r.sizeMb} MB` : "—"}
								</Text>
							</View>
							<View style={{ flex: 1, minWidth: 0, borderRadius: 12, paddingHorizontal: 10, paddingVertical: 8, backgroundColor: T.hoverTint, gap: 2 }}>
								<Text style={{ fontSize: 11, lineHeight: 14, color: T.muted }}>有效速率</Text>
								<Text style={{ ...WIDGET_NUM, fontSize: 15, lineHeight: 20, fontWeight: "600", color: skyFg(), numberOfLines: 1 }}>
									{r ? `${r.mbPerSec} MB/s` : "—"}
								</Text>
							</View>
						</View>

						<Text style={{ fontSize: 11, lineHeight: 14, color: T.muted, numberOfLines: 1 }}>
							{props.note ?? "十进制换算 · 带宽 bit ÷ 8 = Byte/s"}
						</Text>
					</View>
				}
			>
				{/* Medium 左栏：标题 + 耗时主读数 + 口径 */}
				<View style={{ width: 236, flexShrink: 0, justifyContent: "space-between" }}>
					{topBar}
					{heroBlock}
					<Text style={{ fontSize: 11.5, lineHeight: 16, color: T.muted, numberOfLines: 2 }}>
						{props.note ?? "按十进制（1 KB = 1000 B）与运营商带宽口径换算"}
					</Text>
				</View>

				<View style={{ width: 1, backgroundColor: T.surfaceSeparator }} />

				{/* Medium 右栏：带宽换算 + 实际网络利用率参考 */}
				<View style={{ flex: 1, minWidth: 0, justifyContent: "space-between" }}>
					<View style={{ flexDirection: "row", gap: 8 }}>
						<View style={{ flex: 1, minWidth: 0, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, backgroundColor: T.hoverTint }}>
							<Text style={{ fontSize: 11, lineHeight: 14, color: T.muted }}>文件折合</Text>
							<Text style={{ ...WIDGET_NUM, fontSize: 16, lineHeight: 22, fontWeight: "600", color: T.foreground, marginTop: 2 }}>
								{r ? `${r.sizeMb} MB` : "—"}
							</Text>
						</View>
						<View style={{ flex: 1, minWidth: 0, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, backgroundColor: widgetAlpha(SKY, tintAlpha()) }}>
							<Text style={{ fontSize: 11, lineHeight: 14, color: T.muted }}>理论峰值速率</Text>
							<Text style={{ ...WIDGET_NUM, fontSize: 16, lineHeight: 22, fontWeight: "600", color: skyFg(), marginTop: 2 }}>
								{r ? `${r.mbPerSec} MB/s` : "—"}
							</Text>
						</View>
					</View>

					<View style={{ gap: 6 }}>
						<Text style={{ fontSize: 11.5, lineHeight: 15, fontWeight: "600", color: T.muted }}>
							不同带宽利用率参考
						</Text>
						{[
							["满速 100%", 1, true],
							["常见 80%", 0.8, false],
							["波动 50%", 0.5, false],
						].map(([label, factor, highlight]) => (
							<View
								style={{
									flexDirection: "row",
									alignItems: "center",
									gap: 10,
									paddingVertical: 7,
									paddingLeft: 10,
									paddingRight: 12,
									borderRadius: 10,
									backgroundColor: highlight ? widgetAlpha(SKY, tintAlpha()) : T.hoverTint,
								}}
							>
								<View style={{ width: 3, height: 16, borderRadius: 2, backgroundColor: highlight ? SKY : T.separatorTertiary }} />
								<Text style={{ flex: 1, minWidth: 0, fontSize: 12.5, lineHeight: 16, color: T.foreground }}>
									{label as string}
								</Text>
								<Text style={{ ...WIDGET_NUM, fontSize: 12.5, lineHeight: 16, fontWeight: "600", color: highlight ? skyFg() : T.foreground }}>
									{r ? downloadDurationText(r.seconds / (factor as number)) : "—"}
								</Text>
							</View>
						))}
					</View>
				</View>
			</If>
		</View>
	);
}
