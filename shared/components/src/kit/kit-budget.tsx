// BudgetCard —— 预算卡：分类预算 × 已花，剩余与占比由界面推算。
//
// 数据由调用方给（任务结果里的 ```budget 围栏，见 `shared/ui/src/card-directive.ts`）：
// 金额必须来自用户原话或工具结果（真实来源，同记账 / 分账先例）；**合计与剩余
// 不进围栏**——由本组件在渲染时确定性累加，模型不写「还能花多少」。

import { Text, View, type TextStyle, type ViewStyle } from "nsh";
import { Icons } from "../Icons";
import { T } from "./kit";

export interface BudgetItem {
	/** 分类名（「餐饮」）。 */
	category: string;
	/** 预算额（> 0）。 */
	budget: number;
	/** 已花额（≥ 0；超过 budget 显示超支）。 */
	spent: number;
}

export interface BudgetCardProps {
	/** 预算主题（「本月预算」）。 */
	title?: string;
	/** 货币符号（「¥」，只展示不换算）。 */
	currency?: string;
	/** 分类 1–8 个（解析层保证）。 */
	items: BudgetItem[];
	/** 脚注备注。 */
	note?: string;
	width?: number;
	testID?: string;
}

const CARD: ViewStyle = {
	width: 336,
	maxWidth: "100%",
	borderRadius: 24,
	overflow: "hidden",
};

const NUM: TextStyle = {
	fontVariant: ["tabular-nums"],
};

/** 金额显示：整数去尾巴、小数留 2 位（同复制文本 money 的口径）。 */
function amount(n: number): string {
	if (Number.isInteger(n)) return String(n);
	return String(Math.round(n * 100) / 100);
}

/** 合计推算（纯函数，复制文本与测试共用）：预算与已花按条目累加。 */
export function budgetTotals(items: BudgetItem[]): { budget: number; spent: number } {
	return {
		budget: items.reduce((n, item) => n + item.budget, 0),
		spent: items.reduce((n, item) => n + item.spent, 0),
	};
}

export function BudgetCard(props: BudgetCardProps) {
	const cur = props.currency ? `${props.currency} ` : "";
	const totals = budgetTotals(props.items);
	return (
		<View
			testID={props.testID ?? "budget-card"}
			role="group"
			accessibilityLabel={`预算 ${props.title ?? ""}，共 ${props.items.length} 类`}
			style={{
				...CARD,
				width: props.width ?? 336,
				backgroundColor: T.surface,
				boxShadow:
					"0 0 0 1px rgba(0,0,0,0.04), 0 8px 32px -4px rgba(0,0,0,0.06), 0 1px 3px 0 rgba(0,0,0,0.04)",
			}}
		>
			{/* 头：主题 + 合计（界面累加，模型不写） */}
			<View style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 16, paddingTop: 16, paddingBottom: 4 }}>
				<View style={{ width: 34, height: 34, borderRadius: 11, alignItems: "center", justifyContent: "center", backgroundColor: T.accentSoft }}>
					<Icons name="wallet" size={18} color={T.accentSoftFg} />
				</View>
				<View style={{ flex: 1, minWidth: 0 }}>
					<Text style={{ fontSize: 15, lineHeight: 20, fontWeight: "600", numberOfLines: 1, color: T.foreground }}>
						{props.title ?? "预算"}
					</Text>
					<Text style={{ fontSize: 11, lineHeight: 15, color: T.muted, numberOfLines: 1 }}>
						{`已花 ${cur}${amount(totals.spent)} / 预算 ${cur}${amount(totals.budget)}`}
					</Text>
				</View>
				<View style={{ paddingHorizontal: 9, paddingVertical: 4, borderRadius: 999, backgroundColor: totals.spent > totals.budget ? T.dangerSoft : T.accentSoft, flexShrink: 0 }}>
					<Text style={{ ...NUM, fontSize: 11, lineHeight: 15, fontWeight: "600", color: totals.spent > totals.budget ? T.dangerSoftFg : T.accentSoftFg }}>
						{`${props.items.length} 类`}
					</Text>
				</View>
			</View>

			{/* 分类行：已花/预算 → 剩余（超支标红）→ 进度条（占比界面算，封顶 100%） */}
			<View style={{ paddingHorizontal: 16, paddingTop: 12, gap: 10 }}>
				{props.items.map((item) => {
					const over = item.spent > item.budget;
					const percent = item.budget > 0 ? Math.min(100, (item.spent / item.budget) * 100) : 0;
					return (
						<View style={{ gap: 4 }}>
							<View style={{ flexDirection: "row", alignItems: "baseline", gap: 8 }}>
								<Text style={{ fontSize: 12.5, lineHeight: 17, fontWeight: "600", color: T.foreground, flexShrink: 1, minWidth: 0, numberOfLines: 1, flex: 1 }}>
									{item.category}
								</Text>
								<Text style={{ ...NUM, fontSize: 12, lineHeight: 16, color: T.muted, flexShrink: 0 }}>
									{`${cur}${amount(item.spent)} / ${cur}${amount(item.budget)}`}
								</Text>
							</View>
							<View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
								<View style={{ height: 8, borderRadius: 999, backgroundColor: T.surfaceSecondary, overflow: "hidden", flex: 1, minWidth: 0 }}>
									<View
										style={{
											width: `${percent}%`,
											height: "100%",
											borderRadius: 999,
											backgroundColor: over ? T.danger : T.accent,
										}}
									/>
								</View>
								<Text style={{ ...NUM, fontSize: 11.5, lineHeight: 16, fontWeight: "600", color: over ? T.dangerSoftFg : T.muted, flexShrink: 0 }}>
									{over
										? `超 ${cur}${amount(item.spent - item.budget)}`
										: `剩 ${cur}${amount(item.budget - item.spent)}`}
								</Text>
							</View>
						</View>
					);
				})}
			</View>

			{/* 脚：口径说明 */}
			<View style={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: 16 }}>
				<View style={{ height: 1, marginBottom: 10, backgroundColor: T.surfaceSeparator }} />
				<View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
					<Icons name="wallet" size={11} color={T.muted} />
					<Text style={{ fontSize: 11, lineHeight: 15, color: T.muted, flex: 1, minWidth: 0, numberOfLines: 1 }}>
						{props.note ?? "金额来自你给的真实数字 · 合计与剩余由界面算"}
					</Text>
				</View>
			</View>
		</View>
	);
}
