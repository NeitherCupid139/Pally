// CountdownCard —— 纯白精密时计倒数卡（DateCard）：薄适配层，统一由 MetricCard（variant = "dial"）派生。
// 彻底移除深黑背景与暗色光晕，回归 Pally 纯白拟物卡片 + Dieter Rams 风格 48 刻度表盘。

import { MetricCard } from "./kit-metric";
import { type WidgetSizeInput } from "./kit-widget";

export type CountdownVariant = 1 | 2 | 3;

export interface CountdownCardProps {
	title: string;
	date: string;
	time?: string;
	tag?: string;
	variant?: CountdownVariant;
	size?: WidgetSizeInput;
	width?: number;
	testID?: string;
}

const WEEKDAYS = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"];
const WEEK_LETTERS = ["日", "一", "二", "三", "四", "五", "六"];

function parseLocalDate(date: string): Date | null {
	const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date.trim());
	if (!m) return null;
	const y = Number(m[1]);
	const mo = Number(m[2]);
	const d = Number(m[3]);
	const at = new Date(y, mo - 1, d);
	return at.getFullYear() === y && at.getMonth() === mo - 1 && at.getDate() === d ? at : null;
}

/** 今天 0 点到目标 0 点的整天数（负 = 已过去）。 */
export function daysUntil(date: string, now: Date = new Date()): number | null {
	const target = parseLocalDate(date);
	if (!target) return null;
	const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
	return Math.round((target.getTime() - today.getTime()) / 86_400_000);
}

function countdownFill(left: number | null): number {
	if (left === null) return 0.12;
	if (left <= 0) return 1;
	if (left <= 30) return Math.max(0.16, 1 - left / 36);
	return Math.max(0.12, 0.22 - Math.min(0.1, (left - 30) / 3650));
}

export function CountdownCard(props: CountdownCardProps) {
	const left = daysUntil(props.date);
	const target = parseLocalDate(props.date);
	const accent = left === 0 ? "#16A34A" : left !== null && left < 0 ? "#64748B" : "#EA580C";
	const badge =
		props.tag ??
		(left === 0 ? "就是今天" : left !== null && left < 0 ? "已过去" : "倒数中");
	const valueText = left === null ? "--" : String(Math.abs(left));
	const unit = left === 0 ? "天 · 今日" : left !== null && left < 0 ? "天前" : "天";
	const weekday = target ? WEEKDAYS[target.getDay()] : "";
	const subtitle = [props.date, weekday, props.time].filter(Boolean).join(" · ");

	const weekDays = target
		? Array.from({ length: 7 }, (_, idx) => {
				const d = new Date(target.getFullYear(), target.getMonth(), target.getDate() - (6 - idx));
				return {
					label: WEEK_LETTERS[d.getDay()] ?? "",
					day: String(d.getDate()),
					active: idx === 6,
				};
			})
		: undefined;

	return (
		<MetricCard
			variant="dial"
			title={props.title}
			valueText={valueText}
			unit={unit}
			subtitle={subtitle}
			badgeText={badge}
			accent={accent}
			position={countdownFill(left)}
			weekDays={weekDays}
			note={left === 0 ? "目标日已到达" : left !== null && left > 0 ? `距离目标还有 ${left} 个自然日` : "可随时设置下一个倒数目标"}
			size={props.size}
			width={props.width}
			testID={props.testID ?? "countdown-card"}
		/>
	);
}
