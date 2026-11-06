// 画廊里的 Weather Day Switcher 活示例。
//
// 数据只放在画廊（开发用、不进生产路径）：`shared/components/src/kit/kit-weather.tsx`
// 里的组件只负责渲染，数字由调用方给。主 app 的天气卡由 OpenUI Lang 的
// `WeatherCard(城市, 预报数组)` 把 `weather_fetch` 的真实结果填进来
// （见 apps/cli/src/runtime/mod.rs::UI_PROGRAM），不放示例数据（COMPAT C-26）。

import { Text, View, signal } from "nsh";
import { WeatherCard, type WeatherDay } from "../../../shared/components/src/kit/kit-weather";
import { color } from "../../../shared/components/src/kit/tokens";

/** transitions.dev 原示例的 San Francisco 五天预报，仅作画廊演示。 */
const DAYS: WeatherDay[] = [
	{ day: "Monday", tab: "Mon", icon: "sun", sky: "clear", cond: "Sunny", t: 24, hi: 26, lo: 17 },
	{ day: "Tuesday", tab: "Tue", icon: "cloud", sky: "cloudy", cond: "Cloudy", t: 19, hi: 21, lo: 14 },
	{ day: "Wednesday", tab: "Wed", icon: "rain", sky: "rain", cond: "Light rain", t: 16, hi: 18, lo: 12 },
	{ day: "Thursday", tab: "Thu", icon: "bolt", sky: "storm", cond: "Thunderstorms", t: 15, hi: 17, lo: 11 },
	{ day: "Friday", tab: "Fri", icon: "sun", sky: "clear", cond: "Sunny", t: 22, hi: 25, lo: 15 },
];

export function WeatherCardDemo() {
	const picked = signal(0);
	return (
		<View style={{ gap: 12, alignSelf: "flex-start" }}>
			<WeatherCard place="San Francisco" days={DAYS} onSelect={(i) => picked.set(i)} testID="weather-card" />
			<Text style={{ fontSize: 12, color: color.mutedForeground }}>
				{`点下方任意一天切换预报：天空、大图标、温度与天气描述一起过渡。当前：${DAYS[picked()].day}（第 ${picked() + 1} 天）`}
			</Text>
		</View>
	);
}
