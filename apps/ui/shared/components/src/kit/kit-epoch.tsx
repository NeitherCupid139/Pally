// EpochCard —— Unix 时间戳卡：由 SwapCard 双向换算原型派生。
//
// 数据由调用方给（任务结果里的 ```epoch 围栏，见 `shared/ui/src/card-directive.ts`）：
// ts 与单位进围栏，本地 / UTC / ISO 8601 与相对时间由本组件推算；
// 点击下卡时区胶囊可在「本地 / UTC / ISO」间动态切换。

import { signal } from "nsgo";
import { SwapCard } from "./kit-swap";
import type { WidgetSizeInput } from "./kit-widget";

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

export function EpochCard(props: EpochCardProps) {
	const unit = props.unit ?? "s";
	const report = epochReport(props.ts, unit);
	const fmtIdx = signal(0);
	const formats = [
		{ code: "本地", symbol: "L", bg: "#0EA5E9", label: "本地时间", value: report.local, sub: `${report.weekday} · 本机时区` },
		{ code: "UTC", symbol: "Z", bg: "#6366F1", label: "UTC 时间", value: report.utc, sub: "协调世界时 · UTC+0" },
		{ code: "ISO", symbol: "T", bg: "#0D9488", label: "ISO 8601", value: report.iso, sub: `Unix ${report.seconds} 秒` },
	];
	const active = () => formats[fmtIdx() % formats.length]!;
	const nextFmt = () => fmtIdx.update((i) => (i + 1) % formats.length);

	return (
		<SwapCard
			testID={props.testID ?? "epoch-card"}
			size={props.size}
			width={props.width}
			accessibilityLabel="时间戳换算，本地与 UTC 时刻由界面按本机时区换算"
			from={() => ({
				label: props.label ?? "Unix 时间戳",
				value: `${props.ts}`,
				subtitle: `${unit === "ms" ? "毫秒级" : "秒级"} · ${report.relative}`,
				mono: true,
				badge: {
					code: unit === "ms" ? "MS" : "SEC",
					symbol: "⏱",
					bg: "#18181B",
				},
			})}
			to={() => {
				const f = active();
				return {
					label: `${f.label}（点胶囊切换）`,
					value: f.value,
					subtitle: props.note ?? f.sub,
					mono: true,
					badge: { code: f.code, symbol: f.symbol, bg: f.bg },
					onBadgePress: nextFmt,
					badgeCount: formats.length,
				};
			}}
		/>
	);
}
