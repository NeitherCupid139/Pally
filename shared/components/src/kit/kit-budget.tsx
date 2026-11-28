// BudgetCard —— 预算卡：由 RingCard 环形占比原型派生。
//
// 数据由调用方给（任务结果里的 ```budget 围栏，见 `shared/ui/src/card-directive.ts`）：
// 金额必须来自用户原话或工具结果；**合计与剩余不进围栏**——由本组件确定性累加。

import { RingCard } from "./kit-ring";
import type { WidgetSizeInput } from "./kit-widget";

export type BudgetVariant = 1 | 2 | 3;

export interface BudgetItem {
	category: string;
	budget: number;
	spent: number;
}

export interface BudgetCardProps {
	title?: string;
	currency?: string;
	items: BudgetItem[];
	note?: string;
	variant?: BudgetVariant;
	size?: WidgetSizeInput;
	width?: number;
	testID?: string;
}

function amount(n: number): string {
	const r = Number.isInteger(n) ? String(n) : String(Math.round(n * 100) / 100);
	const [int, dec] = r.split(".");
	const grouped = int.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
	return dec ? `${grouped}.${dec}` : grouped;
}

/** 合计推算（纯函数，复制文本与测试共用）：预算与已花按条目累加。 */
export function budgetTotals(items: BudgetItem[]): { budget: number; spent: number } {
	return {
		budget: items.reduce((n, item) => n + item.budget, 0),
		spent: items.reduce((n, item) => n + item.spent, 0),
	};
}

const SLICE_COLORS = ["#0485F7", "#16A34A", "#F59E0B", "#8B5CF6", "#EC4A4A", "#0D9488"];

export function BudgetCard(props: BudgetCardProps) {
	const cur = props.currency ?? "";
	const totals = budgetTotals(props.items);
	const remaining = totals.budget - totals.spent;
	const over = remaining < 0;
	const pct = totals.budget > 0 ? Math.round((totals.spent / totals.budget) * 100) : 0;

	return (
		<RingCard
			testID={props.testID ?? "budget-card"}
			size={props.size}
			width={props.width}
			title={props.title ?? "预算"}
			badgeText={over ? "已超支" : `已用 ${pct}%`}
			badgeColor={over ? "#EC4A4A" : "#0485F7"}
			centerValue={`${cur}${amount(Math.abs(remaining))}`}
			centerLabel={over ? "超出预算" : "预算剩余"}
			total={Math.max(totals.budget, totals.spent)}
			note={props.note ?? `已花 ${cur}${amount(totals.spent)} / ${cur}${amount(totals.budget)}`}
			accessibilityLabel={`预算 ${props.title ?? ""}，共 ${props.items.length} 类`}
			slices={props.items.map((item, idx) => {
				const itemOver = item.spent > item.budget;
				return {
					label: item.category,
					value: item.spent,
					color: itemOver ? "#EC4A4A" : SLICE_COLORS[idx % SLICE_COLORS.length]!,
					display: `${cur}${amount(item.spent)}`,
					sub: itemOver
						? `超支 ${cur}${amount(item.spent - item.budget)}`
						: `预算 ${cur}${amount(item.budget)}`,
				};
			})}
		/>
	);
}
