// EpochCard —— Unix 时间戳卡：原始数值与单位进围栏（用户原话，倒数日先例），
// **换算结果不进围栏**——UI 按本机时区换算本地 / UTC / 相对时间，模型不写。
//
// 数据由调用方给（任务结果里的 ```epoch 围栏，见 `shared/ui/src/card-directive.ts`）。
// 口径（epochReport，导出给 card-text 的确定性转写共用）：
//   ts 是用户给的原数（unit = "s" 秒 / "ms" 毫秒），秒数一律由界面换算；
//   本地时刻按设备时区，星期与相对时间（N 分钟 / 小时 / 天 前后）按渲染时刻算。

import { Text, View, type TextStyle, type ViewStyle } from "nsh";
import { Icons } from "../Icons";
import { T } from "./kit";
import { isMediumWidget, widgetFrameStyle, type WidgetSizeInput } from "./kit-widget";

export interface EpochCardProps {
	/** 用户给的原始数值（按 unit 口径）。 */
	ts: number;
	/** 数值单位：s 秒（缺省）/ ms 毫秒。 */
	unit?: "s" | "ms";
	/** 标题（「这条日志的时间」）。 */
	label?: string;
	/** 脚注备注。 */
	note?: string;
	/** 卡片尺寸：small（300×300）/ medium（600×300）。 */
	size?: WidgetSizeInput;
	width?: number;
	testID?: string;
}

export interface EpochReport {
	/** 折算后的秒数。 */
	seconds: number;
	/** 本地时刻 YYYY-MM-DD HH:mm:ss。 */
	local: string;
	/** 星期（「星期三」）。 */
	weekday: string;
	/** UTC 时刻 YYYY-MM-DD HH:mm:ss。 */
	utc: string;
	/** ISO 8601（UTC）。 */
	iso: string;
	/** 相对描述（「3 天后」「2 小时前」「刚刚」）。 */
	relative: string;
}

const WEEKDAYS = ["星期日", "星期一", "星期二", "星期三", "星期四", "星期五", "星期六"];

function pad(n: number): string {
	return `${n}`.padStart(2, "0");
}

/** 全量换算：导出给转写层共用，界面与复制文本同一数字。 */
export function epochReport(ts: number, unit: "s" | "ms"): EpochReport {
	const seconds = unit === "ms" ? Math.round(ts / 1000) : ts;
	const date = new Date(seconds * 1000);
	const local =
		`${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ` +
		`${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
	const utc =
		`${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())} ` +
		`${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())}:${pad(date.getUTCSeconds())}`;
	const diff = seconds - Math.floor(Date.now() / 1000);
	const abs = Math.abs(diff);
	let relative: string;
	if (abs < 60) {
		relative = "刚刚";
	} else if (abs < 3600) {
		relative = `${Math.round(abs / 60)}${diff > 0 ? " 分钟后" : " 分钟前"}`;
	} else if (abs < 86400) {
		relative = `${Math.round(abs / 3600)}${diff > 0 ? " 小时后" : " 小时前"}`;
	} else {
		relative = `${Math.round(abs / 86400)}${diff > 0 ? " 天后" : " 天前"}`;
	}
	return {
		seconds,
		local,
		weekday: WEEKDAYS[date.getDay()],
		utc,
		iso: date.toISOString(),
		relative,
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

export function EpochCard(props: EpochCardProps) {
	const unit = props.unit ?? "s";
	const report = epochReport(props.ts, unit);
	return (
		<View
			testID={props.testID ?? "epoch-card"}
			role="group"
			accessibilityLabel={`时间戳换算，本地与 UTC 时刻由界面按本机时区换算`}
			style={{
				...CARD,
				...widgetFrameStyle(props.size, props.width),
				backgroundColor: T.surface,
				boxShadow:
					"0 0 0 1px rgba(0,0,0,0.04), 0 8px 32px -4px rgba(0,0,0,0.06), 0 1px 3px 0 rgba(0,0,0,0.04)",
			}}
		>
			{/* 头：原数 + 口径 */}
			<View style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 16, paddingTop: 16, paddingBottom: 4 }}>
				<View style={{ width: 34, height: 34, borderRadius: 11, alignItems: "center", justifyContent: "center", backgroundColor: T.accentSoft }}>
					<Icons name="clock" size={18} color={T.accentSoftFg} />
				</View>
				<View style={{ flex: 1, minWidth: 0 }}>
					<Text style={{ fontSize: 15, lineHeight: 20, fontWeight: "600", numberOfLines: 1, color: T.foreground }}>
						{props.label ?? "时间戳"}
					</Text>
					<Text style={{ ...NUM, fontSize: 11, lineHeight: 15, color: T.muted, numberOfLines: 1 }}>
						{`${props.ts} ${unit === "ms" ? "毫秒" : "秒"} → ${report.relative}`}
					</Text>
				</View>
			</View>

			{/* 主行：本地时刻 */}
			<View style={{ paddingHorizontal: 16, paddingTop: 12 }}>
				<View
					style={{
						borderRadius: 14,
						paddingHorizontal: 14,
						paddingVertical: 12,
						backgroundColor: T.accentSoft,
						alignItems: "center",
						gap: 2,
					}}
				>
					<Text style={{ ...NUM, fontSize: 22, lineHeight: 26, fontWeight: "700", color: T.accentSoftFg }}>
						{report.local}
					</Text>
					<Text style={{ fontSize: 11, lineHeight: 14, color: T.accentSoftFg }}>
						{`${report.weekday} · 本机时区`}
					</Text>
				</View>
			</View>

			{/* 明细行：UTC / ISO / 秒数 */}
			<View style={{ paddingHorizontal: 16, paddingTop: 10, gap: 4 }}>
				<Row label="UTC" value={report.utc} />
				<Row label="ISO 8601" value={report.iso} />
				<Row label="Unix 秒" value={`${report.seconds}`} />
			</View>

			{/* 脚：口径说明 */}
			<If when={!!props.note} else={<View style={{ height: 16 }} />}>
				<View style={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: 16 }}>
					<View style={{ height: 1, marginBottom: 10, backgroundColor: T.surfaceSeparator }} />
					<View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
						<Icons name="clock" size={11} color={T.muted} />
						<Text style={{ fontSize: 11, lineHeight: 15, color: T.muted, flex: 1, minWidth: 0, numberOfLines: 1 }}>
							{props.note}
						</Text>
					</View>
				</View>
			</If>
		</View>
	);
}

function Row(props: { label: string; value: string }) {
	return (
		<View
			style={{
				flexDirection: "row",
				alignItems: "center",
				gap: 10,
				borderRadius: 12,
				paddingHorizontal: 12,
				paddingVertical: 8,
				backgroundColor: T.surfaceSecondary,
			}}
		>
			<Text style={{ fontSize: 12, lineHeight: 17, color: T.muted, width: 64, numberOfLines: 1 }}>
				{props.label}
			</Text>
			<Text
				style={{
					...NUM,
					fontSize: 13.5,
					lineHeight: 18,
					fontWeight: "600",
					color: T.foreground,
					flex: 1,
					minWidth: 0,
					numberOfLines: 1,
				}}
			>
				{props.value}
			</Text>
		</View>
	);
}
