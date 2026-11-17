// AgeCard —— 年龄卡：出生日落到周岁、生肖与星座。
//
// 数据由调用方给（任务结果里的 ```age 围栏，见 `shared/ui/src/card-directive.ts`）：
// 出生日期来自用户原话；**周岁 / 总天数 / 下一个生日 / 生肖 / 星座不进围栏**
// ——本组件在渲染时按本地日历算，模型不写「30 岁」。
//
// 口径：生肖按出生公历年的 (year-4) mod 12；星座按公历月日的常用边界；
// 2 月 29 日生日在平年按次年 3 月 1 日过（脚注明示）。

import { Text, View, type TextStyle, type ViewStyle } from "nsh";
import { Icons } from "../Icons";
import { T } from "./kit";

export interface AgeCardProps {
	/** 出生日期 `YYYY-MM-DD`（过去的真实日历日）。 */
	date: string;
	/** 标题（「生日」）。 */
	title?: string;
	/** 脚注备注。 */
	note?: string;
	/** 渲染时刻（缺省现在；测试注入）。 */
	now?: number;
	width?: number;
	testID?: string;
}

const WEEKDAY = ["周一", "周二", "周三", "周四", "周五", "周六", "周日"];
const ZODIAC = ["鼠", "牛", "虎", "兔", "龙", "蛇", "马", "羊", "猴", "鸡", "狗", "猪"];
/** 星座边界：[月, 日, 名称]，按当年内顺序；1 月上半月回绕到摩羯。 */
const STAR_SIGNS: [number, number, string][] = [
	[1, 20, "水瓶座"],
	[2, 19, "双鱼座"],
	[3, 21, "白羊座"],
	[4, 20, "金牛座"],
	[5, 21, "双子座"],
	[6, 22, "巨蟹座"],
	[7, 23, "狮子座"],
	[8, 23, "处女座"],
	[9, 23, "天秤座"],
	[10, 24, "天蝎座"],
	[11, 23, "射手座"],
	[12, 22, "摩羯座"],
];

export interface AgeReport {
	/** 周岁。 */
	years: number;
	/** 零头月数（0–11）。 */
	months: number;
	/** 零头天数（0–30）。 */
	days: number;
	/** 出生至今的总天数。 */
	totalDays: number;
	/** 距下一个生日（天）。 */
	nextBirthdayInDays: number;
	/** 下一个生日的星期（中文）。 */
	nextBirthdayWeekdayText: string;
	/** 今天是不是生日。 */
	isBirthdayToday: boolean;
	/** 生肖（如「马」）。 */
	zodiac: string;
	/** 星座（如「狮子座」）。 */
	starSign: string;
}

/** `YYYY-MM-DD` → 本地零点；非法日期返回 null（2026-02-30 这类溢出判回非法）。 */
function parseYmd(date: string): Date | null {
	const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
	if (!m) return null;
	const year = Number(m[1]);
	const month = Number(m[2]);
	const day = Number(m[3]);
	if (month < 1 || month > 12 || day < 1 || day > 31) return null;
	const d = new Date(year, month - 1, day);
	if (d.getFullYear() !== year || d.getMonth() !== month - 1 || d.getDate() !== day) return null;
	return d;
}

/** 该年的生日（2 月 29 在平年退到 3 月 1 日）。 */
function birthdayInYear(year: number, month: number, day: number): Date {
	if (month === 2 && day === 29) {
		const leap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
		if (!leap) return new Date(year, 2, 1);
	}
	return new Date(year, month - 1, day);
}

/** 星座：按月日找最近的已越过边界；1 月上半月回绕到摩羯。 */
export function starSign(month: number, day: number): string {
	for (let i = STAR_SIGNS.length - 1; i >= 0; i--) {
		const [m, d, name] = STAR_SIGNS[i];
		if (month > m || (month === m && day >= d)) return name;
	}
	return "摩羯座";
}

/** 年龄推算（纯函数）：周岁 / 总天数 / 下一个生日 / 生肖 / 星座。 */
export function ageReport(date: string, now = Date.now()): AgeReport | null {
	const birth = parseYmd(date);
	if (!birth) return null;
	const nowMid = new Date(new Date(now).getFullYear(), new Date(now).getMonth(), new Date(now).getDate());
	if (birth.getTime() > nowMid.getTime()) return null;
	const bm = birth.getMonth() + 1;
	const bd = birth.getDate();

	let years = nowMid.getFullYear() - birth.getFullYear();
	let months = nowMid.getMonth() - birth.getMonth();
	let days = nowMid.getDate() - birth.getDate();
	if (days < 0) {
		months--;
		// 从「本月」借上个月的天数（new Date(y, m, 0) = 上月最后一天）。
		days += new Date(nowMid.getFullYear(), nowMid.getMonth(), 0).getDate();
	}
	if (months < 0) {
		years--;
		months += 12;
	}

	const isBirthdayToday = nowMid.getMonth() === birth.getMonth() && nowMid.getDate() === birth.getDate();
	let next = birthdayInYear(nowMid.getFullYear(), bm, bd);
	if (next.getTime() <= nowMid.getTime()) {
		next = birthdayInYear(nowMid.getFullYear() + 1, bm, bd);
	}
	const nextBirthdayInDays = Math.round((next.getTime() - nowMid.getTime()) / 86400000);
	const nextWeekday = (next.getDay() + 6) % 7;

	return {
		years,
		months,
		days,
		totalDays: Math.round((nowMid.getTime() - birth.getTime()) / 86400000),
		nextBirthdayInDays,
		nextBirthdayWeekdayText: WEEKDAY[nextWeekday],
		isBirthdayToday,
		zodiac: ZODIAC[(birth.getFullYear() - 4) % 12],
		starSign: starSign(bm, bd),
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

export function AgeCard(props: AgeCardProps) {
	const r = ageReport(props.date, props.now);
	return (
		<View
			testID={props.testID ?? "age-card"}
			role="group"
			accessibilityLabel={`出生日 ${props.date}，周岁 ${r?.years ?? 0} 岁，生肖${r?.zodiac ?? ""}，${r?.starSign ?? ""}`}
			style={{
				...CARD,
				width: props.width ?? 336,
				backgroundColor: T.surface,
				boxShadow:
					"0 0 0 1px rgba(0,0,0,0.04), 0 8px 32px -4px rgba(0,0,0,0.06), 0 1px 3px 0 rgba(0,0,0,0.04)",
			}}
		>
			{/* 头：标题 + 生日 */}
			<View style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 16, paddingTop: 16, paddingBottom: 4 }}>
				<View style={{ width: 34, height: 34, borderRadius: 11, alignItems: "center", justifyContent: "center", backgroundColor: T.accentSoft }}>
					<Icons name="cake" size={18} color={T.accentSoftFg} />
				</View>
				<View style={{ flex: 1, minWidth: 0 }}>
					<Text style={{ fontSize: 15, lineHeight: 20, fontWeight: "600", numberOfLines: 1, color: T.foreground }}>
						{props.title ?? "生日"}
					</Text>
					<Text style={{ ...NUM, fontSize: 11, lineHeight: 15, color: T.muted, numberOfLines: 1 }}>
						{`${props.date} · ${r?.zodiac ?? ""}${r?.zodiac ? "年" : ""} · ${r?.starSign ?? ""}`}
					</Text>
				</View>
				<If when={r?.isBirthdayToday}>
					<View style={{ borderRadius: 999, paddingHorizontal: 8, paddingVertical: 3, backgroundColor: T.accentSoft }}>
						<Text style={{ fontSize: 11, lineHeight: 15, fontWeight: "600", color: T.accentSoftFg }}>今天生日</Text>
					</View>
				</If>
			</View>

			{/* 主行：周岁 */}
			<View style={{ paddingHorizontal: 16, paddingTop: 12 }}>
				<View
					style={{
						borderRadius: 14,
						paddingHorizontal: 14,
						paddingVertical: 12,
						backgroundColor: T.accentSoft,
						flexDirection: "row",
						alignItems: "center",
						gap: 12,
					}}
				>
					<View style={{ flex: 1, minWidth: 0 }}>
						<Text style={{ fontSize: 11, lineHeight: 15, color: T.accentSoftFg }}>周岁</Text>
						<View style={{ flexDirection: "row", alignItems: "baseline", gap: 6 }}>
							<Text style={{ ...NUM, fontSize: 34, lineHeight: 40, fontWeight: "700", color: T.accentSoftFg }}>
								{r?.years ?? 0}
							</Text>
							<Text style={{ fontSize: 13, lineHeight: 18, color: T.accentSoftFg }}>岁</Text>
							<If when={!!r && (r.months > 0 || r.days > 0)}>
								<Text style={{ ...NUM, fontSize: 13, lineHeight: 18, color: T.accentSoftFg }}>
									{r ? `${r.months} 个月 ${r.days} 天` : ""}
								</Text>
							</If>
						</View>
					</View>
				</View>
			</View>

			{/* 总天数 / 下一个生日 */}
			<View style={{ paddingHorizontal: 16, paddingTop: 12, gap: 6 }}>
				<View style={{ flexDirection: "row", gap: 8 }}>
					<View style={{ flex: 1, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 9, backgroundColor: T.surfaceSecondary }}>
						<Text style={{ fontSize: 11, lineHeight: 15, color: T.muted }}>来到这个世界</Text>
						<Text style={{ ...NUM, fontSize: 19, lineHeight: 24, fontWeight: "700", color: T.foreground }}>
							{`${r?.totalDays ?? 0} 天`}
						</Text>
					</View>
					<View style={{ flex: 1, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 9, backgroundColor: T.surfaceSecondary }}>
						<Text style={{ fontSize: 11, lineHeight: 15, color: T.muted }}>下一个生日</Text>
						<Text style={{ ...NUM, fontSize: 19, lineHeight: 24, fontWeight: "700", color: T.foreground }}>
							{r?.isBirthdayToday ? "就是今天" : `${r?.nextBirthdayInDays ?? 0} 天`}
						</Text>
						<If when={!!r && !r.isBirthdayToday}>
							<Text style={{ fontSize: 11, lineHeight: 15, color: T.muted }}>
								{`${r?.nextBirthdayWeekdayText ?? ""}`}
							</Text>
						</If>
					</View>
				</View>
			</View>

			{/* 脚：口径说明 */}
			<View style={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: 16 }}>
				<View style={{ height: 1, marginBottom: 10, backgroundColor: T.surfaceSeparator }} />
				<View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
					<Icons name="cake" size={11} color={T.muted} />
					<Text style={{ fontSize: 11, lineHeight: 15, color: T.muted, flex: 1, minWidth: 0, numberOfLines: 2 }}>
						{props.note ?? "生日来自你的原话 · 周岁 / 生肖 / 星座由界面按本地日历算，2 月 29 日生日在平年按 3 月 1 日"}
					</Text>
				</View>
			</View>
		</View>
	);
}
