// DownloadCard —— 下载时长卡：这个文件按这个带宽要下多久。
//
// 数据由调用方给（任务结果里的 ```download 围栏，见 `shared/ui/src/card-directive.ts`）：
// 文件大小与带宽来自用户原话；**耗时与换算不进围栏**——本组件在渲染时算，
// 模型不写「大概一小时」。
//
// 口径：十进制（1 KB = 1000 B，与运营商带宽同口径，脚注明示）；带宽是 bit 口径
// （Mbps），文件是 byte 口径（MB），换算 ÷8 正是这类估算最容易错的地方——
// 全部换算收在这里，模型不碰数字。

import { Text, View, type TextStyle, type ViewStyle } from "nsh";
import { Icons } from "../Icons";
import { T } from "./kit";
import { isMediumWidget, widgetFrameStyle, type WidgetSizeInput } from "./kit-widget";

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

const CARD: ViewStyle = {
	width: 336,
	maxWidth: "100%",
	borderRadius: 24,
	overflow: "hidden",
};

const NUM: TextStyle = {
	fontVariant: ["tabular-nums"],
};

export function DownloadCard(props: DownloadCardProps) {
	const sizeUnit = props.sizeUnit ?? "MB";
	const speedUnit = props.speedUnit ?? "Mbps";
	const r = downloadReport(props.size, sizeUnit, props.speed, speedUnit);
	return (
		<View
			testID={props.testID ?? "download-card"}
			role="group"
			accessibilityLabel={`${props.size} ${sizeUnit} 的文件按 ${props.speed} ${speedUnit} 理论需要 ${r?.durationText ?? ""}`}
			style={{
				...CARD,
				...widgetFrameStyle(props.cardSize, props.width),
				backgroundColor: T.surface,
				boxShadow:
					"0 0 0 1px rgba(0,0,0,0.04), 0 8px 32px -4px rgba(0,0,0,0.06), 0 1px 3px 0 rgba(0,0,0,0.04)",
			}}
		>
			{/* 头：标题 + 大小与带宽 */}
			<View style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 16, paddingTop: 16, paddingBottom: 4 }}>
				<View style={{ width: 34, height: 34, borderRadius: 11, alignItems: "center", justifyContent: "center", backgroundColor: T.accentSoft }}>
					<Icons name="download" size={18} color={T.accentSoftFg} />
				</View>
				<View style={{ flex: 1, minWidth: 0 }}>
					<Text style={{ fontSize: 15, lineHeight: 20, fontWeight: "600", numberOfLines: 1, color: T.foreground }}>
						{props.title ?? "下载时长"}
					</Text>
					<Text style={{ ...NUM, fontSize: 11, lineHeight: 15, color: T.muted, numberOfLines: 1 }}>
						{`${props.size} ${sizeUnit} · ${props.speed} ${speedUnit}`}
					</Text>
				</View>
			</View>

			{/* 主行：理论耗时 */}
			<View style={{ paddingHorizontal: 16, paddingTop: 12 }}>
				<View
					style={{
						borderRadius: 14,
						paddingHorizontal: 14,
						paddingVertical: 12,
						backgroundColor: T.accentSoft,
					}}
				>
					<Text style={{ fontSize: 11, lineHeight: 15, color: T.accentSoftFg }}>理论耗时</Text>
					<Text style={{ ...NUM, fontSize: 34, lineHeight: 40, fontWeight: "700", color: T.accentSoftFg }}>
						{r?.durationText ?? "—"}
					</Text>
				</View>
			</View>

			{/* 换算明细 */}
			<View style={{ paddingHorizontal: 16, paddingTop: 12, gap: 6 }}>
				<View style={{ flexDirection: "row", gap: 8 }}>
					<View style={{ flex: 1, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 9, backgroundColor: T.surfaceSecondary }}>
						<Text style={{ fontSize: 11, lineHeight: 15, color: T.muted }}>文件大小</Text>
						<Text style={{ ...NUM, fontSize: 19, lineHeight: 24, fontWeight: "700", color: T.foreground }}>
							{r ? `${r.sizeMb} MB` : "—"}
						</Text>
					</View>
					<View style={{ flex: 1, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 9, backgroundColor: T.surfaceSecondary }}>
						<Text style={{ fontSize: 11, lineHeight: 15, color: T.muted }}>有效速率</Text>
						<Text style={{ ...NUM, fontSize: 19, lineHeight: 24, fontWeight: "700", color: T.foreground }}>
							{r ? `${r.mbPerSec} MB/s` : "—"}
						</Text>
					</View>
				</View>
			</View>

			{/* 脚：口径说明 */}
			<If when={!!props.note} else={<View style={{ height: 16 }} />}>
				<View style={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: 16 }}>
					<View style={{ height: 1, marginBottom: 10, backgroundColor: T.surfaceSeparator }} />
					<View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
						<Icons name="download" size={11} color={T.muted} />
						<Text style={{ fontSize: 11, lineHeight: 15, color: T.muted, flex: 1, minWidth: 0, numberOfLines: 2 }}>
							{props.note}
						</Text>
					</View>
				</View>
			</If>
		</View>
	);
}
