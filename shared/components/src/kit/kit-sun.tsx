// SunCard —— 日出日落卡：地点 / 经纬度 / 时区 / 日期进围栏（常识参数，时区卡
// 先例），**所有时刻不进围栏**——UI 按 NOAA 太阳算法从经纬度与日期推算，模型不写。
//
// 数据由调用方给（任务结果里的 ```sun 围栏，见 `shared/ui/src/card-directive.ts`）。
// 口径（sunReport，导出给 card-text 的确定性转写共用）：
//   NOAA 太阳计算公式（太阳赤纬 / 均时差 / 时角），日出日落取 90.833°（折射 +
//   视直径），民用晨昏蒙影取 96°，黄金时刻取太阳高度 +6°（84°）到地平线的一段；
//   时刻按围栏里的 tz（UTC 偏移小时，15 分钟步进）换算成当地时间显示。
//   极昼 / 极夜（时角无解）不出时刻，卡片明示。

import { Text, View, type TextStyle, type ViewStyle } from "nsh";
import { Icons } from "../Icons";
import { T } from "./kit";
import { isMediumWidget, widgetFrameStyle, type WidgetSizeInput } from "./kit-widget";

export interface SunCardProps {
	/** 地点名（「北京」），只作标题展示。 */
	place?: string;
	/** 纬度，-90..90，北正。 */
	lat: number;
	/** 经度，-180..180，东正。 */
	lon: number;
	/** UTC 偏移小时（东正，可写 5.75 这类 15 分钟步进值），缺省按本机时区。 */
	tz?: number;
	/** 日历日 YYYY-MM-DD，缺省按今天。 */
	date?: string;
	/** 脚注备注。 */
	note?: string;
	/** 卡片尺寸：small（300×300）/ medium（600×300）。 */
	size?: WidgetSizeInput;
	width?: number;
	testID?: string;
}

export interface SunReport {
	/** 日出 / 日落（当地时间 HH:MM；极昼极夜为 null）。 */
	sunrise: string | null;
	sunset: string | null;
	/** 太阳正午（当地时间）。 */
	noon: string | null;
	/** 白昼时长（分钟）。 */
	dayMinutes: number | null;
	/** 民用晨昏蒙影：天开始亮 / 天全黑（当地时间）。 */
	civilBegin: string | null;
	civilEnd: string | null;
	/** 黄金时刻：早段（日出 → 太阳 +6°）与晚段（太阳 +6° → 日落）。 */
	goldenMorning: string | null;
	goldenEvening: string | null;
	/** 极昼 / 极夜标记（非 null 时时刻字段全为 null）。 */
	polar: "day" | "night" | null;
	/** 日期（YYYY-MM-DD，缺省回填为今天）。 */
	date: string;
}

const RAD = Math.PI / 180;
const DEG = 180 / Math.PI;

/** 视太阳半径 + 折射的天顶距（日出日落口径）。 */
const ZENITH_SUNSET = 90.833;
/** 民用晨昏蒙影天顶距。 */
const ZENITH_CIVIL = 96;
/** 黄金时刻：太阳高度 +6°。 */
const ZENITH_GOLDEN = 84;

function fmtHM(minutes: number): string {
	const wrapped = ((Math.round(minutes) % 1440) + 1440) % 1440;
	const h = Math.floor(wrapped / 60);
	const m = wrapped % 60;
	return `${`${h}`.padStart(2, "0")}:${`${m}`.padStart(2, "0")}`;
}

/** 本机今天（YYYY-MM-DD）：卡片缺省日期口径，导出给转写层共用。 */
export function todayYMD(): string {
	const now = new Date();
	const y = now.getFullYear();
	const m = now.getMonth() + 1;
	const d = now.getDate();
	return `${y}-${`${m}`.padStart(2, "0")}-${`${d}`.padStart(2, "0")}`;
}

/** 公历 → 儒略日数（格里历，正午起算）。 */
function julianDayNumber(y: number, m: number, d: number): number {
	const a = Math.floor((14 - m) / 12);
	const yy = y + 4800 - a;
	const mm = m + 12 * a - 3;
	return (
		d +
		Math.floor((153 * mm + 2) / 5) +
		365 * yy +
		Math.floor(yy / 4) -
		Math.floor(yy / 100) +
		Math.floor(yy / 400) -
		32045
	);
}

/** 当日星历：太阳赤纬（度）与均时差（分钟），按 0h UT 计算（日内变化可忽略）。 */
function ephemeris(jdn: number): { decl: number; eqTime: number } {
	const jd = jdn - 0.5;
	const t = (jd - 2451545) / 36525;
	const l0 = (280.46646 + t * (36000.76983 + t * 0.0003032)) % 360;
	const gm = 357.52911 + t * (35999.05029 - 0.0001537 * t);
	const e = 0.016708634 - t * (0.000042037 + 0.0000001267 * t);
	const c =
		Math.sin(gm * RAD) * (1.914602 - t * (0.004817 + 0.000014 * t)) +
		Math.sin(2 * gm * RAD) * (0.019993 - 0.000101 * t) +
		Math.sin(3 * gm * RAD) * 0.000289;
	const appLong = l0 + c - 0.00569 - 0.00478 * Math.sin((125.04 - 1934.136 * t) * RAD);
	const obliq =
		23 +
		(26 + (21.448 - t * (46.815 + t * (0.00059 - t * 0.001813))) / 60) / 60 +
		0.00256 * Math.cos((125.04 - 1934.136 * t) * RAD);
	const decl = Math.asin(Math.sin(obliq * RAD) * Math.sin(appLong * RAD)) * DEG;
	const varY = Math.tan((obliq / 2) * RAD) ** 2;
	const l0r = l0 * RAD;
	const gmr = gm * RAD;
	const eqTime =
		4 *
		DEG *
		(varY * Math.sin(2 * l0r) -
			2 * e * Math.sin(gmr) +
			4 * e * varY * Math.sin(gmr) * Math.cos(2 * l0r) -
			0.5 * varY * varY * Math.sin(4 * l0r) -
			1.25 * e * e * Math.sin(2 * gmr));
	return { decl, eqTime };
}

/** 指定天顶距的日出 / 日落（UTC 分钟）与太阳正午；时角无解时 rise/set 为 null。 */
function sunTimesAt(
	lat: number,
	lon: number,
	jdn: number,
	zenith: number,
): { rise: number | null; set: number | null; noonUtc: number } {
	const { decl, eqTime } = ephemeris(jdn);
	const noonUtc = 720 - 4 * lon - eqTime;
	const cosHA =
		Math.cos(zenith * RAD) / (Math.cos(lat * RAD) * Math.cos(decl * RAD)) -
		Math.tan(lat * RAD) * Math.tan(decl * RAD);
	if (cosHA > 1 || cosHA < -1) return { rise: null, set: null, noonUtc };
	const ha = DEG * Math.acos(cosHA);
	return { rise: noonUtc - 4 * ha, set: noonUtc + 4 * ha, noonUtc };
}

/** 全量推算：导出给转写层共用，界面与复制文本同一数字。
 * date 缺省按今天；极昼 / 极夜时 polar 非 null、其余时刻字段为 null。 */
export function sunReport(
	lat: number,
	lon: number,
	tz: number,
	date: string,
): SunReport {
	const [y, m, d] = date.split("-").map((x) => Number(x));
	const jdn = julianDayNumber(y, m, d);
	const tzMin = tz * 60;
	const shift = (utcMin: number): string => fmtHM(utcMin + tzMin);
	const sun = sunTimesAt(lat, lon, jdn, ZENITH_SUNSET);
	const civil = sunTimesAt(lat, lon, jdn, ZENITH_CIVIL);
	const golden = sunTimesAt(lat, lon, jdn, ZENITH_GOLDEN);
	if (sun.rise === null || sun.set === null) {
		// 时角无解：按正午太阳高度角的正负分极昼 / 极夜。
		const { decl } = ephemeris(jdn);
		const noonAlt = 90 - Math.abs(lat - decl);
		return {
			sunrise: null,
			sunset: null,
			noon: shift(sun.noonUtc),
			dayMinutes: null,
			civilBegin: null,
			civilEnd: null,
			goldenMorning: null,
			goldenEvening: null,
			polar: noonAlt > 0 ? "day" : "night",
			date,
		};
	}
	const goldenMorning =
		golden.rise !== null ? `${fmtHM(sun.rise + tzMin)} – ${fmtHM(golden.rise + tzMin)}` : null;
	const goldenEvening =
		golden.set !== null ? `${fmtHM(golden.set + tzMin)} – ${fmtHM(sun.set + tzMin)}` : null;
	return {
		sunrise: shift(sun.rise),
		sunset: shift(sun.set),
		noon: shift(sun.noonUtc),
		dayMinutes: Math.round(sun.set - sun.rise),
		civilBegin: civil.rise !== null ? shift(civil.rise) : null,
		civilEnd: civil.set !== null ? shift(civil.set) : null,
		goldenMorning,
		goldenEvening,
		polar: null,
		date,
	};
}

/** 渲染时刻的日面状态与到下一节点的倒计时（只在展示「今天」时用）。
 * 返回 null 表示日期不是今天（不给「现在」条）。 */
export function sunNow(
	lat: number,
	lon: number,
	date: string,
): { label: string; hint: string } | null {
	const today = todayYMD();
	if (date !== today) return null;
	const now = new Date();
	const utcNow = now.getUTCHours() * 60 + now.getUTCMinutes() + now.getUTCSeconds() / 60;
	const jdn = julianDayNumber(
		Number(today.slice(0, 4)),
		Number(today.slice(5, 7)),
		Number(today.slice(8, 10)),
	);
	const sun = sunTimesAt(lat, lon, jdn, ZENITH_SUNSET);
	const golden = sunTimesAt(lat, lon, jdn, ZENITH_GOLDEN);
	if (sun.rise === null || sun.set === null) {
		return sunReport(lat, lon, 0, date).polar === "day"
			? { label: "极昼", hint: "今天太阳不落山" }
			: { label: "极夜", hint: "今天太阳不升起" };
	}
	const toNext = (target: number): string => {
		let diff = target - utcNow;
		if (diff < 0) diff += 1440;
		const h = Math.floor(diff / 60);
		const m = Math.round(diff % 60);
		return h > 0 ? `${h} 小时 ${m} 分` : `${m} 分钟`;
	};
	if (golden.rise !== null && utcNow >= sun.rise && utcNow < golden.rise) {
		return { label: "黄金时刻", hint: `日出后的柔和光 · ${toNext(golden.rise)}后进入白天` };
	}
	if (golden.set !== null && utcNow >= golden.set && utcNow < sun.set) {
		return { label: "黄金时刻", hint: `日落前的柔和光 · ${toNext(sun.set)}后日落` };
	}
	if (utcNow >= sun.rise && utcNow < sun.set) {
		return { label: "白天", hint: `距日落 ${toNext(sun.set)}` };
	}
	return { label: "黑夜", hint: `距日出 ${toNext(sun.rise)}` };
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

function Row(props: { label: string; value: string; tail?: string }) {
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
			<Text style={{ fontSize: 12, lineHeight: 17, color: T.muted, width: 96, numberOfLines: 1 }}>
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
			<If when={props.tail !== undefined}>
				<Text style={{ fontSize: 11, lineHeight: 15, color: T.muted, numberOfLines: 1 }}>{props.tail}</Text>
			</If>
		</View>
	);
}

export function SunCard(props: SunCardProps) {
	const tz = props.tz ?? -new Date().getTimezoneOffset() / 60;
	const date = props.date ?? todayYMD();
	const report = sunReport(props.lat, props.lon, tz, date);
	const now = sunNow(props.lat, props.lon, date);
	const dayHours =
		report.dayMinutes !== null
			? `${Math.floor(report.dayMinutes / 60)} 小时 ${report.dayMinutes % 60} 分`
			: null;
	const polarDay = report.polar === "day";
	return (
		<View
			testID={props.testID ?? "sun-card"}
			role="group"
			accessibilityLabel={`日出日落 ${props.place ?? ""}，各时刻由界面按经纬度推算`}
			style={{
				...CARD,
				...widgetFrameStyle(props.size, props.width),
				backgroundColor: T.surface,
				boxShadow:
					"0 0 0 1px rgba(0,0,0,0.04), 0 8px 32px -4px rgba(0,0,0,0.06), 0 1px 3px 0 rgba(0,0,0,0.04)",
			}}
		>
			{/* 头：地点 + 口径 */}
			<View style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 16, paddingTop: 16, paddingBottom: 4 }}>
				<View style={{ width: 34, height: 34, borderRadius: 11, alignItems: "center", justifyContent: "center", backgroundColor: T.accentSoft }}>
					<Icons name="sun" size={18} color={T.accentSoftFg} />
				</View>
				<View style={{ flex: 1, minWidth: 0 }}>
					<Text style={{ fontSize: 15, lineHeight: 20, fontWeight: "600", numberOfLines: 1, color: T.foreground }}>
						{props.place ?? "日出日落"}
					</Text>
					<Text style={{ fontSize: 11, lineHeight: 15, color: T.muted, numberOfLines: 1 }}>
						{report.date} · 时刻由界面按经纬度推算
					</Text>
				</View>
			</View>

			{/* 主行：日出 / 日落两大时刻；极昼极夜明示 */}
			<View style={{ paddingHorizontal: 16, paddingTop: 12 }}>
				<View
					style={{
						borderRadius: 14,
						paddingHorizontal: 14,
						paddingVertical: 12,
						backgroundColor: T.accentSoft,
						flexDirection: "row",
						alignItems: "center",
					}}
				>
					<View style={{ flex: 1, alignItems: "center", gap: 2 }}>
						<Text style={{ ...NUM, fontSize: 22, lineHeight: 26, fontWeight: "700", color: T.accentSoftFg }}>
							{report.sunrise ?? "—"}
						</Text>
						<Text style={{ fontSize: 11, lineHeight: 14, color: T.accentSoftFg }}>日出</Text>
					</View>
					<View style={{ width: 1, height: 34, backgroundColor: "rgba(0,0,0,0.08)" }} />
					<View style={{ flex: 1, alignItems: "center", gap: 2 }}>
						<Text style={{ ...NUM, fontSize: 22, lineHeight: 26, fontWeight: "700", color: T.accentSoftFg }}>
							{report.sunset ?? "—"}
						</Text>
						<Text style={{ fontSize: 11, lineHeight: 14, color: T.accentSoftFg }}>日落</Text>
					</View>
				</View>
				<If when={report.polar !== null}>
					<Text style={{ marginTop: 8, fontSize: 12, lineHeight: 17, color: T.muted }}>
						{polarDay ? "这一天太阳不落山（极昼）" : "这一天太阳不升起（极夜）"}
					</Text>
				</If>
			</View>

			{/* 明细行：白昼 / 正午 / 黄金时刻 / 晨昏蒙影 */}
			<View style={{ paddingHorizontal: 16, paddingTop: 10, gap: 4 }}>
				<If when={dayHours !== null && report.noon !== null}>
					<Row label="白昼" value={dayHours!} tail={`正午 ${report.noon}`} />
				</If>
				<If when={report.goldenMorning !== null}>
					<Row label="黄金时刻 · 早" value={report.goldenMorning!} />
				</If>
				<If when={report.goldenEvening !== null}>
					<Row label="黄金时刻 · 晚" value={report.goldenEvening!} />
				</If>
				<If when={report.civilBegin !== null && report.civilEnd !== null}>
					<Row label="晨昏蒙影" value={`${report.civilBegin} – ${report.civilEnd}`} tail="天亮到天黑" />
				</If>
			</View>

			{/* 「现在」条：只在展示今天时出现 */}
			<If when={now}>
				{(n) => (
					<View style={{ paddingHorizontal: 16, paddingTop: 10 }}>
						<View
							style={{
								flexDirection: "row",
								alignItems: "center",
								gap: 8,
								borderRadius: 12,
								paddingHorizontal: 12,
								paddingVertical: 9,
								backgroundColor: T.surfaceSecondary,
							}}
						>
							<Icons name="clock" size={13} color={T.muted} />
							<Text style={{ fontSize: 12.5, lineHeight: 17, fontWeight: "600", color: T.foreground }}>
								{n().label}
							</Text>
							<Text style={{ fontSize: 12, lineHeight: 17, color: T.muted, flex: 1, minWidth: 0, numberOfLines: 1 }}>
								{n().hint}
							</Text>
						</View>
					</View>
				)}
			</If>

			{/* 脚：口径说明 */}
			<If when={!!props.note} else={<View style={{ height: 16 }} />}>
				<View style={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: 16 }}>
					<View style={{ height: 1, marginBottom: 10, backgroundColor: T.surfaceSeparator }} />
					<View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
						<Icons name="sun" size={11} color={T.muted} />
						<Text style={{ fontSize: 11, lineHeight: 15, color: T.muted, flex: 1, minWidth: 0, numberOfLines: 1 }}>
							{props.note}
						</Text>
					</View>
				</View>
			</If>
		</View>
	);
}
