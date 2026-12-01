// TimelineCard —— 时间线卡：由 ScheduleCard 分组日程原型派生（全部 / 待办 / 已完成切换）。
//
// 数据由调用方给（任务结果里的 ```timeline 围栏，见 `shared/ui/src/card-directive.ts`）：
// 时间线是模型给出的编排，组件只排版与筛选，不校验日期语义。

import { ScheduleCard, type ScheduleItem } from "./kit-schedule";
import type { WidgetSizeInput } from "./kit-widget";

export type TimelineVariant = 1 | 2 | 3;

export interface TimelineStep {
	date: string;
	label: string;
	desc?: string;
	done?: boolean;
}

export interface TimelineCardProps {
	title: string;
	items: TimelineStep[];
	note?: string;
	variant?: TimelineVariant;
	size?: WidgetSizeInput;
	width?: number;
	testID?: string;
}

export function TimelineCard(props: TimelineCardProps) {
	const doneCount = props.items.filter((s) => s.done).length;
	const toItem = (s: TimelineStep): ScheduleItem => ({
		title: s.label,
		subtitle: [s.date, s.desc].filter(Boolean).join(" · "),
		trailing: s.done ? "已完成" : s.date,
		color: s.done ? "#16A34A" : "#1C5FFB",
		done: !!s.done,
	});

	const allItems = props.items.map(toItem);
	const todoItems = props.items.filter((s) => !s.done).map(toItem);
	const doneItems = props.items.filter((s) => s.done).map(toItem);

	return (
		<ScheduleCard
			testID={props.testID ?? "timeline-card"}
			size={props.size}
			width={props.width}
			title={props.title}
			subtitle={`${doneCount} / ${props.items.length} 完成`}
			note={props.note}
			accessibilityLabel={`时间线 ${props.title}，${props.items.length} 个节点`}
			groups={[
				{ tab: "全部", tabSub: `${allItems.length}`, meta: `${doneCount}/${props.items.length} 已完成`, items: allItems },
				{ tab: "待办", tabSub: `${todoItems.length}`, meta: `剩余 ${todoItems.length} 项`, items: todoItems },
				{ tab: "已完成", tabSub: `${doneItems.length}`, meta: `已完成 ${doneItems.length} 项`, items: doneItems },
			]}
		/>
	);
}
