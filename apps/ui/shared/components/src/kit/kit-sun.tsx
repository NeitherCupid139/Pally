// SunCard —— 日出日落卡：由 WaveCard 波形曲线原型派生（NOAA 太阳高度弧线 + 地平线）。
//
// 数据由调用方给（任务结果里的 ```sun 围栏，见 `shared/ui/src/card-directive.ts`）：
// 地点 / 经纬度 / 时区 / 日期进围栏，**所有时刻不进围栏**——UI 按 NOAA 公式推算。

import { WaveCard } from "./kit-wave";
import type { WidgetSizeInput } from "./kit-widget";

export interface SunCardProps {
	place?: string;
	lat: number;
	lon: number;
	tz?: number;
	date?: string;
	note?: string;
	size?: WidgetSizeInput;
	width?: number;
	testID?: string;
}

export interface SunReport {
	sunrise: string | null;
	sunset: string | null;
	noon: string | null;
	dayMinutes: number | null;
	civilBegin: string | null;
	civilEnd: string | null;
	goldenMorning: string | null;
	goldenEvening: string | null;
	polar: "day" | "night" | null;
	date: string;
}

const RAD = Math.PI / 180;
const DEG = 180 / Math.PI;
const ZENITH_SUNSET = 90.833;
const ZENITH_CIVIL = 96;
const ZENITH_GOLDEN = 84;

function fmtHM(minutes: number): string {
	const wrapped = ((Math.round(minutes) % 1440) + 1440) % 1440;
	const h = Math.floor(wrapped / 60);
	const m = wrapped % 60;
	return `${`${h}`.padStart(2, "0")}:${`${m}`.padStart(2, "0")}`;
}

export function todayYMD(): string {
	const now = new Date();
	return `${now.getFullYear()}-${`${now.getMonth() + 1}`.padStart(2, "0")}-${`${now.getDate()}`.padStart(2, "0")}`;
}

function julianDayNumber(y: number, m: number, d: number): number {
	const a = Math.floor((14 - m) / 12);
	const yy = y + 4800 - a;
	const mm = m + 12 * a - 3;
	return d + Math.floor((153 * mm + 2) / 5) + 365 * yy + Math.floor(yy / 4) - Math.floor(yy / 100) + Math.floor(yy / 400) - 32045;
}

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

function sunTimesAt(lat: number, lon: number, jdn: number, zenith: number) {
	const { decl, eqTime } = ephemeris(jdn);
	const noonUtc = 720 - 4 * lon - eqTime;
	const cosHA =
		Math.cos(zenith * RAD) / (Math.cos(lat * RAD) * Math.cos(decl * RAD)) -
		Math.tan(lat * RAD) * Math.tan(decl * RAD);
	if (cosHA > 1 || cosHA < -1) return { rise: null, set: null, noonUtc };
	const ha = DEG * Math.acos(cosHA);
	return { rise: noonUtc - 4 * ha, set: noonUtc + 4 * ha, noonUtc };
}

export function sunReport(lat: number, lon: number, tz: number, date: string): SunReport {
	const [y, m, d] = date.split("-").map((x) => Number(x));
	const jdn = julianDayNumber(y, m, d);
	const tzMin = tz * 60;
	const shift = (utcMin: number): string => fmtHM(utcMin + tzMin);
	const sun = sunTimesAt(lat, lon, jdn, ZENITH_SUNSET);
	const civil = sunTimesAt(lat, lon, jdn, ZENITH_CIVIL);
	const golden = sunTimesAt(lat, lon, jdn, ZENITH_GOLDEN);
	if (sun.rise === null || sun.set === null) {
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
	return {
		sunrise: shift(sun.rise),
		sunset: shift(sun.set),
		noon: shift(sun.noonUtc),
		dayMinutes: Math.round(sun.set - sun.rise),
		civilBegin: civil.rise !== null ? shift(civil.rise) : null,
		civilEnd: civil.set !== null ? shift(civil.set) : null,
		goldenMorning: golden.rise !== null ? `${fmtHM(sun.rise + tzMin)} – ${fmtHM(golden.rise + tzMin)}` : null,
		goldenEvening: golden.set !== null ? `${fmtHM(golden.set + tzMin)} – ${fmtHM(sun.set + tzMin)}` : null,
		polar: null,
		date,
	};
}

export function sunNow(lat: number, lon: number, date: string): { label: string; hint: string } | null {
	const today = todayYMD();
	if (date !== today) return null;
	const now = new Date();
	const utcNow = now.getUTCHours() * 60 + now.getUTCMinutes() + now.getUTCSeconds() / 60;
	const jdn = julianDayNumber(Number(today.slice(0, 4)), Number(today.slice(5, 7)), Number(today.slice(8, 10)));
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
	if (utcNow >= sun.rise && utcNow < sun.set) return { label: "白天", hint: `距日落 ${toNext(sun.set)}` };
	return { label: "黑夜", hint: `距日出 ${toNext(sun.rise)}` };
}

export function SunCard(props: SunCardProps) {
	const tz = props.tz ?? -new Date().getTimezoneOffset() / 60;
	const date = props.date ?? todayYMD();
	const report = sunReport(props.lat, props.lon, tz, date);
	const now = sunNow(props.lat, props.lon, date);
	const dayRatio = report.dayMinutes !== null ? report.dayMinutes / 1440 : report.polar === "day" ? 1 : 0;

	// 24 小时太阳高度正弦波（地平线位于 0.35）
	const steps = 40;
	const points: number[] = [];
	const horizon = 0.35;
	for (let i = 0; i <= steps; i++) {
		const t = i / steps;
		const wave = -Math.cos(t * Math.PI * 2); // -1 (午夜) -> +1 (正午) -> -1
		const shifted = horizon + 0.42 * wave + (dayRatio - 0.5) * 0.3;
		points.push(Math.min(0.95, Math.max(0.05, shifted)));
	}
	const nowFrac = (new Date().getHours() * 60 + new Date().getMinutes()) / 1440;
	const hiIdx = date === todayYMD() ? Math.round(nowFrac * steps) : Math.round(steps / 2);
	const dayText = report.dayMinutes !== null ? `${Math.floor(report.dayMinutes / 60)}h ${report.dayMinutes % 60}m` : (report.polar === "day" ? "极昼" : "极夜");

	return (
		<WaveCard
			testID={props.testID ?? "sun-card"}
			size={props.size}
			width={props.width}
			title={props.place ?? "日出日落"}
			badgeText={now ? now.label : report.date}
			valueText={report.sunrise ?? (report.polar === "day" ? "极昼" : "极夜")}
			unit={report.sunset ? `– ${report.sunset}` : undefined}
			subtitle={now ? now.hint : `${report.date} · 正午 ${report.noon ?? "—"}`}
			points={points}
			color="#F59E0B"
			refLine={horizon}
			highlightIndex={hiIdx}
			accessibilityLabel={`日出日落 ${props.place ?? ""}，各时刻由界面按经纬度推算`}
			metrics={[
				{ label: "白昼时长", value: dayText },
				{ label: "太阳正午", value: report.noon ?? "—" },
				{ label: "晨昏蒙影", value: report.civilBegin ?? "—" },
			]}
		/>
	);
}
