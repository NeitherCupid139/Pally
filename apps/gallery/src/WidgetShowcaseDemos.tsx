// Agent 卡片画廊活示例（20 枚 Agent 响应卡片，全部支持 4×4 / 8×4 双尺寸切换 + 浅色/深色双主题）。

import { Text, View, type JSX } from "nsh";
import { T } from "../../../shared/components/src/kit/kit";
import { type WidgetSize } from "../../../shared/components/src/kit/kit-widget";
import {
	ClockCard,
	ScheduleCard,
	StopwatchCard,
	WeatherCard,
} from "../../../shared/components/src/kit/kit-widget-clocks";
import {
	DevicesCard,
	FilesCard,
	FinanceCard,
} from "../../../shared/components/src/kit/kit-widget-merged";
import { PodcastCard } from "../../../shared/components/src/kit/kit-widget-cards";
import {
	DeliveryCard,
	FlightCard,
	RepairCard,
	TicketCard,
} from "../../../shared/components/src/kit/kit-widget-life";
import {
	ActivityCard,
	BookCard,
	ScreenTimeCard,
	SleepCard,
	StocksCard,
} from "../../../shared/components/src/kit/kit-widget-extra-a";
import {
	HabitCard,
	HomeCard,
	MindfulnessCard,
} from "../../../shared/components/src/kit/kit-widget-extra-b";
import {
	DecisionCard,
	NoiseCard,
} from "../../../shared/components/src/kit/kit-widget-tactile";
import { currentWidgetPreviewSize, setWidgetPreviewSize } from "./card-size";

/** 单张卡片的 4×4 / 8×4 交互预览容器（与右栏检查器网格尺寸实时联动）。 */
function DualSizeWidgetDemo(props: { render: (size: WidgetSize) => JSX.Element }): JSX.Element {
	const sizes: { id: WidgetSize; label: string }[] = [
		{ id: "small", label: "4×4" },
		{ id: "medium", label: "8×4" },
	];

	return (
		<View style={{ gap: 16, alignItems: "flex-start" }}>
			<View style={{ flexDirection: "row", gap: 6 }}>
				{sizes.map((s) => {
					const selected = () => currentWidgetPreviewSize() === s.id;
					return (
						<View
							role="button"
							accessibilityLabel={`尺寸 ${s.label}`}
							onPress={() => setWidgetPreviewSize(s.id)}
							style={{
								height: 28,
								paddingHorizontal: 12,
								borderRadius: 999,
								alignItems: "center",
								justifyContent: "center",
								cursor: "pointer",
								backgroundColor: selected() ? T.accentSoft : T.hoverTint,
								borderWidth: 1,
								borderColor: selected() ? T.accent : "transparent",
							}}
						>
							<Text
								style={{
									fontSize: 12,
									lineHeight: 16,
									fontWeight: "600",
									color: selected() ? T.accent : T.foreground,
									fontVariant: ["tabular-nums"],
								}}
							>
								{s.label}
							</Text>
						</View>
					);
				})}
			</View>

			<Each of={[currentWidgetPreviewSize()]} key={(sz) => sz}>
				{(sz) => props.render(sz())}
			</Each>
		</View>
	);
}

export const WIDGET_SHOWCASE_DEMOS: Record<string, () => JSX.Element> = {
	"widget-clock": () => <DualSizeWidgetDemo render={(size) => <ClockCard size={size} />} />,
	"widget-stopwatch": () => <DualSizeWidgetDemo render={(size) => <StopwatchCard size={size} />} />,
	"widget-schedule": () => <DualSizeWidgetDemo render={(size) => <ScheduleCard size={size} />} />,
	"widget-weather": () => <DualSizeWidgetDemo render={(size) => <WeatherCard size={size} />} />,
	"widget-devices": () => <DualSizeWidgetDemo render={(size) => <DevicesCard size={size} />} />,
	"widget-files": () => <DualSizeWidgetDemo render={(size) => <FilesCard size={size} />} />,
	"widget-finance": () => <DualSizeWidgetDemo render={(size) => <FinanceCard size={size} />} />,
	"widget-podcast": () => <DualSizeWidgetDemo render={(size) => <PodcastCard size={size} />} />,
	"widget-delivery": () => <DualSizeWidgetDemo render={(size) => <DeliveryCard size={size} />} />,
	"widget-ticket": () => <DualSizeWidgetDemo render={(size) => <TicketCard size={size} />} />,
	"widget-repair": () => <DualSizeWidgetDemo render={(size) => <RepairCard size={size} />} />,
	"widget-flight": () => <DualSizeWidgetDemo render={(size) => <FlightCard size={size} />} />,
	"widget-sleep": () => <DualSizeWidgetDemo render={(size) => <SleepCard size={size} />} />,
	"widget-screen-time": () => <DualSizeWidgetDemo render={(size) => <ScreenTimeCard size={size} />} />,
	"widget-book": () => <DualSizeWidgetDemo render={(size) => <BookCard size={size} />} />,
	"widget-activity": () => <DualSizeWidgetDemo render={(size) => <ActivityCard size={size} />} />,
	"widget-stocks": () => <DualSizeWidgetDemo render={(size) => <StocksCard size={size} />} />,
	"widget-home": () => <DualSizeWidgetDemo render={(size) => <HomeCard size={size} />} />,
	"widget-habit": () => <DualSizeWidgetDemo render={(size) => <HabitCard size={size} />} />,
	"widget-mindfulness": () => <DualSizeWidgetDemo render={(size) => <MindfulnessCard size={size} />} />,
	"widget-noise": () => <DualSizeWidgetDemo render={(size) => <NoiseCard size={size} />} />,
	"widget-decision": () => <DualSizeWidgetDemo render={(size) => <DecisionCard size={size} />} />,
};
