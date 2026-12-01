// AgeCard —— 年龄卡：由 SpotlightCard 氛围头图 + 悬浮生日日历牌原型派生。
//
// 数据由调用方给（任务结果里的 ```age 围栏，见 `shared/ui/src/card-directive.ts`）：
// 出生日期进围栏；**周岁 / 总天数 / 下个生日 / 生肖 / 星座由本组件按本地日历算**。

import { Text, View, colorScheme } from "nsgo";
import { T } from "./kit";
import { SpotlightCard } from "./kit-spotlight";
import { WIDGET_NUM, widgetAlpha, type WidgetSizeInput } from "./kit-widget";
import { parseYmd } from "./date-ymd";

export interface AgeCardProps {
	date: string;
	title?: string;
	note?: string;
	now?: number;
	size?: WidgetSizeInput;
	width?: number;
	testID?: string;
}

const WEEKDAY = ["周一", "周二", "周三", "周四", "周五", "周六", "周日"];
const ZODIAC = ["鼠", "牛", "虎", "兔", "龙", "蛇", "马", "羊", "猴", "鸡", "狗", "猪"];
const STAR_SIGNS: [number, number, string][] = [
	[1, 20, "水瓶座"], [2, 19, "双鱼座"], [3, 21, "白羊座"], [4, 20, "金牛座"],
	[5, 21, "双子座"], [6, 22, "巨蟹座"], [7, 23, "狮子座"], [8, 23, "处女座"],
	[9, 23, "天秤座"], [10, 24, "天蝎座"], [11, 23, "射手座"], [12, 22, "摩羯座"],
];

export interface AgeReport {
	years: number;
	months: number;
	days: number;
	totalDays: number;
	nextBirthdayInDays: number;
	nextBirthdayWeekdayText: string;
	isBirthdayToday: boolean;
	zodiac: string;
	starSign: string;
}

function birthdayInYear(year: number, month: number, day: number): Date {
	if (month === 2 && day === 29) {
		const leap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
		if (!leap) return new Date(year, 2, 1);
	}
	return new Date(year, month - 1, day);
}

export function starSign(month: number, day: number): string {
	for (let i = STAR_SIGNS.length - 1; i >= 0; i--) {
		const [m, d, name] = STAR_SIGNS[i];
		if (month > m || (month === m && day >= d)) return name;
	}
	return "摩羯座";
}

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

const VIOLET = "#8B5CF6";

export function AgeCard(props: AgeCardProps) {
	const r = ageReport(props.date, props.now);
	const birth = parseYmd(props.date);
	const bMonth = birth ? `${birth.getMonth() + 1}月` : "生日";
	const bDay = birth ? `${birth.getDate()}` : "—";
	const tintAlpha = () => (colorScheme() === "dark" ? 0.16 : 0.08);
	const yearProgress = r ? Math.max(0, Math.min(1, (365 - r.nextBirthdayInDays) / 365)) : 0;

	return (
		<SpotlightCard
			testID={props.testID ?? "age-card"}
			size={props.size}
			width={props.width}
			accent={VIOLET}
			plateTop={bMonth}
			plateMain={bDay}
			badgeText={r?.isBirthdayToday ? "今天生日" : r?.starSign}
			title={r ? `${r.years} 岁${r.months > 0 ? ` ${r.months} 个月` : ""}` : (props.title ?? "生日")}
			subtitle={`${props.date}${r ? ` · 属${r.zodiac} · ${r.starSign}` : ""}`}
			note={props.note ?? "按公历精确日历日推算"}
			accessibilityLabel={`出生日 ${props.date}，周岁 ${r?.years ?? 0} 岁，生肖${r?.zodiac ?? ""}，${r?.starSign ?? ""}`}
			progress={{
				ratio: yearProgress,
				label: r?.isBirthdayToday ? "生日快乐" : `距下个生日 (${r?.nextBirthdayWeekdayText ?? ""})`,
				value: r?.isBirthdayToday ? "今天" : `${r?.nextBirthdayInDays ?? 0} 天`,
			}}
			stats={[
				{ label: "来到世界", value: `${String(r?.totalDays ?? 0).replace(/\B(?=(\d{3})+(?!\d))/g, ",")} 天` },
				{ label: "生肖", value: r ? `${r.zodiac}年` : "—" },
				{ label: "星座", value: r?.starSign ?? "—" },
			]}
			aside={() => (
				<View
					style={{
						flexDirection: "row",
						alignItems: "center",
						gap: 12,
						paddingVertical: 12,
						paddingLeft: 10,
						paddingRight: 14,
						borderRadius: 12,
						backgroundColor: widgetAlpha(VIOLET, tintAlpha()),
					}}
				>
					<View style={{ width: 3, alignSelf: "stretch", borderRadius: 2, backgroundColor: VIOLET }} />
					<View style={{ flex: 1, minWidth: 0 }}>
						<Text style={{ fontSize: 13, lineHeight: 18, fontWeight: "600", color: T.foreground }}>
							下一个生日
						</Text>
						<Text style={{ fontSize: 11.5, lineHeight: 16, color: T.muted }}>
							{r?.isBirthdayToday ? "祝你今天生日快乐" : `落在${r?.nextBirthdayWeekdayText ?? ""}`}
						</Text>
					</View>
					<Text style={{ ...WIDGET_NUM, fontSize: 18, lineHeight: 22, fontWeight: "600", color: VIOLET }}>
						{r?.isBirthdayToday ? "今天" : `${r?.nextBirthdayInDays ?? 0} 天`}
					</Text>
				</View>
			)}
		/>
	);
}
