// WorkoutCard —— 健身训练卡：由 ScheduleCard 分组日程原型派生。
//
// 数据由调用方给（任务结果里的 ```workout 围栏，见 `shared/ui/src/card-directive.ts`）：
// 训练计划是生成型内容；**总组数不进围栏**——由本组件确定性累加。

import { ScheduleCard } from "./kit-schedule";
import type { WidgetSizeInput } from "./kit-widget";

export interface WorkoutItem {
	name: string;
	sets: number;
	reps: string;
	note?: string;
}

export interface WorkoutCardProps {
	title?: string;
	meta?: { duration?: string; level?: string };
	items: WorkoutItem[];
	note?: string;
	size?: WidgetSizeInput;
	width?: number;
	testID?: string;
}

/** 总组数（纯函数，复制文本与测试共用）：按条目累加。 */
export function workoutTotalSets(items: WorkoutItem[]): number {
	return items.reduce((n, item) => n + item.sets, 0);
}

const COLORS = ["#EA580C", "#1C5FFB", "#16A34A", "#8B5CF6", "#EC4A4A"];

export function WorkoutCard(props: WorkoutCardProps) {
	const total = workoutTotalSets(props.items);
	const metaStr = [props.meta?.level, props.meta?.duration, `共 ${total} 组`].filter(Boolean).join(" · ");

	return (
		<ScheduleCard
			testID={props.testID ?? "workout-card"}
			size={props.size}
			width={props.width}
			title={props.title ?? "训练计划"}
			subtitle={metaStr}
			note={props.note ?? `共 ${props.items.length} 个动作 · 累计 ${total} 组`}
			accessibilityLabel={`训练 ${props.title ?? ""}，${props.items.length} 个动作共 ${total} 组`}
			groups={[
				{
					tab: "动作",
					meta: metaStr,
					items: props.items.map((item, i) => ({
						title: item.name,
						subtitle: item.note ?? `${item.sets} 组 · 每组 ${item.reps}`,
						trailing: `${item.sets} × ${item.reps}`,
						color: COLORS[i % COLORS.length]!,
					})),
				},
			]}
		/>
	);
}
