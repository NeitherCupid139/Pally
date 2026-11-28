// 画廊里的 Weather Day Switcher 活示例。
//
// 数据只放在画廊（开发用、不进生产路径）：`shared/components/src/kit/kit-weather.tsx`
// 里的组件只负责渲染，数字由调用方给。

import { View, signal } from "nsh";
import { Tabs } from "../../../shared/components/src/kit/kit-navigation";
import { WeatherCard, type WeatherCurrent, type WeatherDay } from "../../../shared/components/src/kit/kit-weather";
import { CardSizes } from "./card-size";

/** 演示用的旧金山实况，仅作画廊演示。 */
const CURRENT: WeatherCurrent = {
	temp: 24,
	feels_like: 23,
	humidity: 54,
	wind_kph: 14,
	code: 0,
	text: "晴",
};

/** 演示用的旧金山七天预报，仅作画廊演示。 */
const DAYS: WeatherDay[] = [
	{ day: "星期一", tab: "周一", icon: "sun", sky: "clear", cond: "晴", t: 24, hi: 26, lo: 17, precip_prob: 0, precip_mm: 0 },
	{ day: "星期二", tab: "周二", icon: "cloud", sky: "cloudy", cond: "多云", t: 19, hi: 21, lo: 14, precip_prob: 15, precip_mm: 0 },
	{ day: "星期三", tab: "周三", icon: "rain", sky: "rain", cond: "小雨", t: 16, hi: 18, lo: 12, precip_prob: 75, precip_mm: 4.8 },
	{ day: "星期四", tab: "周四", icon: "bolt", sky: "storm", cond: "雷阵雨", t: 15, hi: 17, lo: 11, precip_prob: 90, precip_mm: 12.4 },
	{ day: "星期五", tab: "周五", icon: "sun", sky: "clear", cond: "晴", t: 22, hi: 25, lo: 15, precip_prob: 5, precip_mm: 0 },
	{ day: "星期六", tab: "周六", icon: "cloud", sky: "cloudy", cond: "局部多云", t: 20, hi: 23, lo: 14, precip_prob: 20, precip_mm: 0 },
	{ day: "星期日", tab: "周日", icon: "sun", sky: "clear", cond: "晴", t: 25, hi: 27, lo: 16, precip_prob: 0, precip_mm: 0 },
];

/** 可选的预报跨度（天）。 */
const SPANS = [1, 3, 5, 7];

export function WeatherCardDemo() {
	const spanIndex = signal(SPANS.indexOf(5));
	return (
		<View style={{ gap: 14, alignSelf: "flex-start" }}>
			<Tabs
				size="sm"
				tabs={SPANS.map((n) => `${n} 日`)}
				active={() => spanIndex()}
				onChange={(i) => spanIndex.set(i)}
				width={300}
			/>
			<CardSizes
				render={(size) => (
					<WeatherCard
						size={size}
						place="旧金山"
						current={CURRENT}
						days={DAYS.slice(0, SPANS[spanIndex()])}
						compactDays={SPANS[spanIndex()]}
						testID={size === "small" ? "weather-card" : "weather-card-medium"}
					/>
				)}
			/>
		</View>
	);
}
