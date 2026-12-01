// TripCard —— 行程卡：由 ScheduleCard 分组日程原型派生（按天切换白药丸 + 彩色行程块）。
//
// 数据由调用方给（任务结果里的 ```trip 围栏，见 `shared/ui/src/card-directive.ts`）：
// 行程就是模型自己给出的规划，组件只排版，不改安排、不补地点。

import { ScheduleCard } from "./kit-schedule";
import type { WidgetSizeInput } from "./kit-widget";

export interface TripItem {
	time?: string;
	name: string;
	place?: string;
	note?: string;
}

export interface TripDay {
	label: string;
	title?: string;
	items: TripItem[];
}

export interface TripCardProps {
	title: string;
	meta?: { days?: string; budget?: string; season?: string };
	days: TripDay[];
	tips?: string[];
	size?: WidgetSizeInput;
	width?: number;
	testID?: string;
}

const DAY_COLORS = ["#1C5FFB", "#B01CFB", "#EF8121", "#1EBB26", "#EC4A4A"];

export function TripCard(props: TripCardProps) {
	const metaStr = [props.meta?.days, props.meta?.budget, props.meta?.season].filter(Boolean).join(" · ");

	return (
		<ScheduleCard
			testID={props.testID ?? "trip-card"}
			size={props.size}
			width={props.width}
			title={props.title}
			subtitle={metaStr || `共 ${props.days.length} 天`}
			note={props.tips && props.tips.length > 0 ? props.tips[0] : undefined}
			accessibilityLabel={`行程 ${props.title}，共 ${props.days.length} 天`}
			groups={props.days.map((d, dIdx) => ({
				tab: d.label,
				heading: d.title ? `${props.title}` : props.title,
				meta: d.title ? `${d.label} · ${d.title}` : `${d.label} · ${d.items.length} 站`,
				items: d.items.map((item, i) => ({
					title: item.name,
					subtitle: [item.time, item.place, item.note].filter(Boolean).join(" · ") || undefined,
					trailing: item.time,
					color: DAY_COLORS[(dIdx + i) % DAY_COLORS.length]!,
				})),
			}))}
		/>
	);
}
