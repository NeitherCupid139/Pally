// GoalCard —— 目标进度卡：由 RingCard 环形进度原型派生。
//
// 数据由调用方给（任务结果里的 ```goal 围栏，见 `shared/ui/src/card-directive.ts`）：
// done / target 来自用户原话或工具结果；**百分比与剩余天数由本组件确定性计算**。

import { RingCard } from "./kit-ring";
import type { WidgetSizeInput } from "./kit-widget";
import { daysUntil } from "./kit-countdown";

export interface GoalMilestone {
	label: string;
	done?: boolean;
}

export interface GoalCardProps {
	title: string;
	unit?: string;
	target: number;
	done: number;
	deadline?: string;
	milestones?: GoalMilestone[];
	note?: string;
	size?: WidgetSizeInput;
	width?: number;
	testID?: string;
}

function num(n: number): string {
	if (!Number.isFinite(n)) return "—";
	if (Number.isInteger(n)) return `${n}`.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
	return `${Number(n.toFixed(2))}`;
}

/** 确定性百分比：done / target 四舍五入到整数。 */
export function goalPercent(done: number, target: number): number {
	if (!(target > 0) || !Number.isFinite(done) || done < 0) return 0;
	return Math.round((done / target) * 100);
}

export function GoalCard(props: GoalCardProps) {
	const percent = goalPercent(props.done, props.target);
	const unit = props.unit ? ` ${props.unit}` : "";
	const left = props.deadline ? daysUntil(props.deadline) : null;
	const reached = props.done >= props.target;
	const accent = reached ? "#16A34A" : "#6366F1";
	const remain = Math.max(0, props.target - props.done);
	const doneMilestones = (props.milestones ?? []).filter((m) => m.done).length;

	return (
		<RingCard
			testID={props.testID ?? "goal-card"}
			size={props.size}
			width={props.width}
			title={props.title}
			badgeText={reached ? "已达成" : `${percent}%`}
			badgeColor={accent}
			centerValue={`${percent}%`}
			centerLabel={`${num(props.done)} / ${num(props.target)}${unit}`}
			total={props.target}
			note={
				props.note ??
				(props.deadline && left !== null
					? `${props.deadline} · ${left < 0 ? `已过 ${-left} 天` : left === 0 ? "就是今天" : `还有 ${left} 天`}`
					: undefined)
			}
			accessibilityLabel={`目标 ${props.title}，已完成 ${num(props.done)} / ${num(props.target)}${unit}，${percent}%`}
			slices={[
				{ label: "已完成", value: props.done, color: accent, display: `${num(props.done)}${unit}`, sub: `目标 ${num(props.target)}${unit}` },
				{ label: reached ? "超出" : "还差", value: 0, color: "#94A3B8", display: `${num(reached ? props.done - props.target : remain)}${unit}`, sub: props.deadline ?? "无截止日" },
				...(props.milestones && props.milestones.length > 0
					? [{ label: "里程碑", value: 0, color: "#16A34A", display: `${doneMilestones}/${props.milestones.length}`, sub: props.milestones[0]?.label }]
					: []),
			]}
		/>
	);
}
