// 画廊里的 Weather Day Switcher 活示例。
//
// 数据只放在画廊（开发用、不进生产路径）：`shared/components/src/kit/kit-weather.tsx`
// 里的组件只负责渲染，数字由调用方给。主 app 的天气卡是首方消息卡：宿主从
// CLI `GET /v1/weather` 取回结构化数据，模块侧用同一个 WeatherCard 渲染
// （指令格式见 shared/ui/src/weather-directive.ts），不放示例数据（COMPAT C-26）。

import { Text, View, signal } from "nsh";
import { Tabs } from "../../../shared/components/src/kit/kit-navigation";
import { WeatherCard, type WeatherDay } from "../../../shared/components/src/kit/kit-weather";
import { color } from "../../../shared/components/src/kit/tokens";

/** 演示用的旧金山七天预报，仅作画廊演示。 */
const DAYS: WeatherDay[] = [
	{ day: "星期一", tab: "周一", icon: "sun", sky: "clear", cond: "晴", t: 24, hi: 26, lo: 17 },
	{ day: "星期二", tab: "周二", icon: "cloud", sky: "cloudy", cond: "多云", t: 19, hi: 21, lo: 14 },
	{ day: "星期三", tab: "周三", icon: "rain", sky: "rain", cond: "小雨", t: 16, hi: 18, lo: 12 },
	{ day: "星期四", tab: "周四", icon: "bolt", sky: "storm", cond: "雷阵雨", t: 15, hi: 17, lo: 11 },
	{ day: "星期五", tab: "周五", icon: "sun", sky: "clear", cond: "晴", t: 22, hi: 25, lo: 15 },
	{ day: "星期六", tab: "周六", icon: "cloud", sky: "cloudy", cond: "局部多云", t: 20, hi: 23, lo: 14 },
	{ day: "星期日", tab: "周日", icon: "sun", sky: "clear", cond: "晴", t: 25, hi: 27, lo: 16 },
];

/** 可选的预报跨度（天）。 */
const SPANS = [1, 3, 5, 7];

export function WeatherCardDemo() {
	const spanIndex = signal(SPANS.indexOf(5));
	const picked = signal(0);
	// 卡片按挂载时的天数建标签与动画值，换跨度要整张重建（选中日随之回到第一天）。
	const card = (span: number) => (
		<WeatherCard place="旧金山" days={DAYS.slice(0, span)} onSelect={(i) => picked.set(i)} testID="weather-card" />
	);
	return (
		<View style={{ gap: 12, alignSelf: "flex-start" }}>
			<Tabs
				size="sm"
				tabs={SPANS.map((n) => `${n} 日`)}
				active={() => spanIndex()}
				onChange={(i) => {
					spanIndex.set(i);
					picked.set(0);
				}}
				width={300}
			/>
			{card(SPANS[spanIndex()])}
			<Text style={{ fontSize: 12, color: color.mutedForeground }}>
				{`当前：${DAYS[picked()].day}（第 ${picked() + 1} 天）`}
			</Text>
		</View>
	);
}
