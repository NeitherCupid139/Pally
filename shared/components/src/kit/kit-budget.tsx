// BudgetCard —— 预算卡：分类预算 × 已花，剩余与占比由界面推算。
//
// 数据由调用方给（任务结果里的 ```budget 围栏，见 `shared/ui/src/card-directive.ts`）：
// 金额必须来自用户原话或工具结果（真实来源，同记账 / 分账先例）；**合计与剩余
// 不进围栏**——由本组件在渲染时确定性累加，模型不写「还能花多少」。
//
// 三档设计（画廊并排比对，`variant` 1 = 默认）：
//   1 总览：白色卡，剩余额做主读数，一条总进度 + 各分类细条；
//   2 深色仪表：固定深色卡，超支 / 剩余一屏读完，分类条带刻度；
//   3 预算表：纸面表格，点线引导 + 合计虚线行。

import { Text, View, type TextStyle, type ViewStyle } from "nsh";
import { Icons } from "../Icons";
import { T } from "./kit";
import { isMediumWidget, widgetFrameStyle, type WidgetSizeInput } from "./kit-widget";

export type BudgetVariant = 1 | 2 | 3;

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
	/** 设计档：1 总览（默认）/ 2 深色仪表 / 3 预算表。 */
	variant?: BudgetVariant;
	/** 卡片尺寸：small（300×300）/ medium（600×300）。 */
	size?: WidgetSizeInput;
	width?: number;
	testID?: string;
}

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

const SHADOW =
	"0 0 0 1px rgba(0,0,0,0.04), 0 8px 32px -4px rgba(0,0,0,0.06), 0 1px 3px 0 rgba(0,0,0,0.04)";
const DARK_SHADOW =
	"0 0 0 1px rgba(0,0,0,0.04), 0 8px 32px -4px rgba(0,0,0,0.28), 0 1px 3px 0 rgba(0,0,0,0.22), inset 0 0 0 1px rgba(255,255,255,0.06)";
const MONO = "ui-monospace, SFMono-Regular, Menlo, monospace";
const INK = "#18181b";
const INK_FG = "#fafafa";
const INK_MUTED = "rgba(250,250,250,0.55)";
const INK_FAINT = "rgba(250,250,250,0.32)";
const INK_LINE = "rgba(250,250,250,0.10)";
const INK_OVER = "#ff8b8d";
const INK_OVER_BAR = "#ff5b5f";

export function BudgetCard(props: BudgetCardProps) {
	const cur = props.currency ? `${props.currency}` : "";
	const totals = budgetTotals(props.items);
	const remaining = totals.budget - totals.spent;
	const over = remaining < 0;
	const overall = totals.budget > 0 ? Math.min(100, (totals.spent / totals.budget) * 100) : 0;
	const variant = props.variant ?? 1;
	const frame = widgetFrameStyle(props.size, props.width);
	const accessibility = `预算 ${props.title ?? ""}，共 ${props.items.length} 类`;

	if (variant === 2) {
		return (
			<View
				testID={props.testID ?? "budget-card"}
				role="group"
				accessibilityLabel={accessibility}
				style={{ width, maxWidth: "100%", padding: 24, borderRadius: 24, backgroundColor: INK, boxShadow: DARK_SHADOW }}
			>
				<View style={{ flexDirection: "row", alignItems: "center" }}>
					<Text style={{ flex: 1, minWidth: 0, fontSize: 11.5, lineHeight: 16, color: INK_MUTED, numberOfLines: 1 }}>
						{props.title ?? "预算"}
					</Text>
					<Text style={{ fontSize: 9, lineHeight: 13, color: over ? INK_OVER : INK_FAINT }}>{over ? "超支" : "在预算内"}</Text>
				</View>

				<Text style={{ fontSize: 9, lineHeight: 13, letterSpacing: 1.2, color: INK_FAINT, paddingTop: 12 }}>
					{over ? "超出" : "剩余"}
				</Text>
				<Text
					style={{
						fontSize: 38,
						lineHeight: 44,
						fontWeight: "600",
						...NUM,
						letterSpacing: -1.5,
						color: over ? INK_OVER : INK_FG,
					}}
				>
					{`${cur}${amount(Math.abs(remaining))}`}
				</Text>
				<Text style={{ fontFamily: MONO, fontSize: 10, lineHeight: 14, color: INK_MUTED, paddingTop: 2 }}>
					{`已花 ${cur}${amount(totals.spent)} / ${cur}${amount(totals.budget)}`}
				</Text>

				<View style={{ height: 6, borderRadius: 3, backgroundColor: "rgba(250,250,250,0.10)", overflow: "hidden", marginTop: 16 }}>
					<View
						style={{
							width: `${Math.max(2, overall)}%`,
							height: "100%",
							borderRadius: 3,
							backgroundColor: over ? INK_OVER_BAR : INK_FG,
						}}
					/>
				</View>

				<View style={{ marginTop: 8 }}>
					{props.items.map((item) => {
						const itemOver = item.spent > item.budget;
						const percent = item.budget > 0 ? Math.min(100, (item.spent / item.budget) * 100) : 0;
						return (
							<View style={{ paddingVertical: 9, borderTopWidth: 1, borderTopColor: INK_LINE }}>
								<View style={{ flexDirection: "row", alignItems: "baseline", gap: 8 }}>
									<Text style={{ flex: 1, minWidth: 0, fontSize: 11.5, lineHeight: 16, color: INK_FG, numberOfLines: 1 }}>
										{item.category}
									</Text>
									<Text style={{ fontFamily: MONO, fontSize: 9.5, lineHeight: 14, color: INK_FAINT, flexShrink: 0 }}>
										{`${cur}${amount(item.spent)} / ${cur}${amount(item.budget)}`}
									</Text>
									<Text
										style={{
											...NUM,
											fontSize: 11,
											lineHeight: 16,
											fontWeight: "600",
											color: itemOver ? INK_OVER : INK_MUTED,
											flexShrink: 0,
										}}
									>
										{itemOver ? `超 ${cur}${amount(item.spent - item.budget)}` : `剩 ${cur}${amount(item.budget - item.spent)}`}
									</Text>
								</View>
								<View style={{ height: 3, borderRadius: 2, backgroundColor: "rgba(250,250,250,0.09)", overflow: "hidden", marginTop: 6 }}>
									<View
										style={{
											width: `${Math.max(2, percent)}%`,
											height: "100%",
											borderRadius: 2,
											backgroundColor: itemOver ? INK_OVER_BAR : "rgba(250,250,250,0.75)",
										}}
									/>
								</View>
							</View>
						);
					})}
				</View>

				<If when={!!props.note}>
					<Text style={{ fontSize: 9.5, lineHeight: 14, color: INK_FAINT, paddingTop: 10, numberOfLines: 1 }}>{props.note}</Text>
				</If>
			</View>
		);
	}

	if (variant === 3) {
		return (
			<View
				testID={props.testID ?? "budget-card"}
				role="group"
				accessibilityLabel={accessibility}
				style={{ width, maxWidth: "100%", padding: 24, borderRadius: 24, backgroundColor: T.surface, boxShadow: SHADOW }}
			>
				<View style={{ flexDirection: "row", alignItems: "center" }}>
					<Text style={{ fontFamily: MONO, fontSize: 9, lineHeight: 13, fontWeight: "600", letterSpacing: 1.4, color: T.muted }}>
						BUDGET
					</Text>
					<View style={{ flex: 1 }} />
					<Text style={{ fontSize: 10, lineHeight: 14, color: T.muted }}>{`${props.items.length} 类`}</Text>
				</View>
				<Text style={{ fontSize: 16, lineHeight: 22, fontWeight: "600", color: T.foreground, paddingTop: 6, numberOfLines: 1 }}>
					{props.title ?? "预算"}
				</Text>

				<View style={{ flexDirection: "row", gap: 8, paddingTop: 8 }}>
					<Text style={{ flex: 1, fontSize: 9, lineHeight: 13, color: T.muted }}>分类</Text>
					<Text style={{ fontSize: 9, lineHeight: 13, color: T.muted, width: 92, textAlign: "right" }}>已花 / 预算</Text>
					<Text style={{ fontSize: 9, lineHeight: 13, color: T.muted, width: 64, textAlign: "right" }}>
						{over ? "超支" : "剩余"}
					</Text>
				</View>
				<View style={{ borderTopWidth: 1, borderTopColor: T.separator, marginTop: 4 }} />

				{props.items.map((item) => {
					const itemOver = item.spent > item.budget;
					return (
						<View style={{ flexDirection: "row", alignItems: "baseline", gap: 8, paddingVertical: 8 }}>
							<Text style={{ flex: 1, minWidth: 0, fontSize: 11.5, lineHeight: 16, color: T.foreground, numberOfLines: 1 }}>
								{item.category}
							</Text>
							<Text style={{ fontFamily: MONO, fontSize: 10, lineHeight: 15, color: T.muted, width: 92, textAlign: "right", ...NUM }}>
								{`${cur}${amount(item.spent)} / ${cur}${amount(item.budget)}`}
							</Text>
							<Text
								style={{
									...NUM,
									fontSize: 11,
									lineHeight: 15,
									fontWeight: "600",
									width: 64,
									textAlign: "right",
									color: itemOver ? T.dangerSoftFg : T.foreground,
								}}
							>
								{itemOver ? `+${cur}${amount(item.spent - item.budget)}` : `${cur}${amount(item.budget - item.spent)}`}
							</Text>
						</View>
					);
				})}

				<View style={{ borderTopWidth: 1, borderTopColor: T.separator, borderStyle: "dashed", paddingTop: 10, flexDirection: "row", alignItems: "baseline", gap: 8 }}>
					<Text style={{ flex: 1, fontSize: 10.5, lineHeight: 15, color: T.muted }}>合计</Text>
					<Text style={{ fontFamily: MONO, fontSize: 10, lineHeight: 15, color: T.muted, width: 92, textAlign: "right", ...NUM }}>
						{`${cur}${amount(totals.spent)} / ${cur}${amount(totals.budget)}`}
					</Text>
					<Text
						style={{
							...NUM,
							fontSize: 11.5,
							lineHeight: 16,
							fontWeight: "700",
							width: 64,
							textAlign: "right",
							color: over ? T.dangerSoftFg : T.foreground,
						}}
					>
						{over ? `+${cur}${amount(-remaining)}` : `${cur}${amount(remaining)}`}
					</Text>
				</View>

				<If when={!!props.note}>
					<View style={{ flexDirection: "row", alignItems: "center", gap: 5, paddingTop: 10 }}>
						<Icons name="wallet" size={10} color={T.muted} />
						<Text style={{ fontSize: 10, lineHeight: 14, color: T.muted, flex: 1, minWidth: 0, numberOfLines: 1 }}>{props.note}</Text>
					</View>
				</If>
			</View>
		);
	}

	// 1 · 总览
	return (
		<View
			testID={props.testID ?? "budget-card"}
			role="group"
			accessibilityLabel={accessibility}
			style={{ width, maxWidth: "100%", padding: 24, borderRadius: 24, backgroundColor: T.surface, boxShadow: SHADOW }}
		>
			<View style={{ flexDirection: "row", alignItems: "baseline" }}>
				<Text style={{ flex: 1, minWidth: 0, fontSize: 15, lineHeight: 21, fontWeight: "600", color: T.foreground, numberOfLines: 1 }}>
					{props.title ?? "预算"}
				</Text>
				<Text style={{ fontSize: 10, lineHeight: 14, color: T.muted, flexShrink: 0 }}>{`${props.items.length} 类`}</Text>
			</View>

			<Text style={{ fontSize: 9, lineHeight: 13, letterSpacing: 1, color: T.muted, paddingTop: 12 }}>{over ? "超出预算" : "剩余"}</Text>
			<Text
				style={{
					fontSize: 36,
					lineHeight: 42,
					fontWeight: "600",
					...NUM,
					letterSpacing: -1.5,
					color: over ? T.dangerSoftFg : T.foreground,
				}}
			>
				{`${cur}${amount(Math.abs(remaining))}`}
			</Text>
			<Text style={{ fontFamily: MONO, fontSize: 10, lineHeight: 14, color: T.muted }}>
				{`已花 ${cur}${amount(totals.spent)} / ${cur}${amount(totals.budget)}`}
			</Text>

			<View style={{ height: 5, borderRadius: 3, backgroundColor: T.surfaceSecondary, overflow: "hidden", marginTop: 14 }}>
				<View
					style={{
						width: `${Math.max(2, overall)}%`,
						height: "100%",
						borderRadius: 3,
						backgroundColor: over ? T.danger : T.foreground,
					}}
				/>
			</View>

			<View style={{ marginTop: 6 }}>
				{props.items.map((item) => {
					const itemOver = item.spent > item.budget;
					const percent = item.budget > 0 ? Math.min(100, (item.spent / item.budget) * 100) : 0;
					return (
						<View style={{ paddingVertical: 9, borderTopWidth: 1, borderTopColor: T.surfaceSeparator }}>
							<View style={{ flexDirection: "row", alignItems: "baseline", gap: 8 }}>
								<Text style={{ flex: 1, minWidth: 0, fontSize: 11.5, lineHeight: 16, color: T.foreground, numberOfLines: 1 }}>
									{item.category}
								</Text>
								<Text style={{ fontFamily: MONO, fontSize: 9.5, lineHeight: 14, color: T.muted, flexShrink: 0 }}>
									{`${cur}${amount(item.spent)} / ${cur}${amount(item.budget)}`}
								</Text>
								<Text
									style={{
										...NUM,
										fontSize: 11,
										lineHeight: 16,
										fontWeight: "600",
										color: itemOver ? T.dangerSoftFg : T.muted,
										flexShrink: 0,
									}}
								>
									{itemOver ? `超 ${cur}${amount(item.spent - item.budget)}` : `剩 ${cur}${amount(item.budget - item.spent)}`}
								</Text>
							</View>
							<View style={{ height: 2, borderRadius: 1, backgroundColor: T.surfaceSecondary, overflow: "hidden", marginTop: 6 }}>
								<View
									style={{
										width: `${Math.max(2, percent)}%`,
										height: "100%",
										borderRadius: 1,
										backgroundColor: itemOver ? T.danger : T.foreground,
									}}
								/>
							</View>
						</View>
					);
				})}
			</View>

			<If when={!!props.note}>
				<View style={{ flexDirection: "row", alignItems: "center", gap: 5, paddingTop: 10 }}>
					<Icons name="wallet" size={10} color={T.muted} />
					<Text style={{ fontSize: 10, lineHeight: 14, color: T.muted, flex: 1, minWidth: 0, numberOfLines: 1 }}>{props.note}</Text>
				</View>
			</If>
		</View>
	);
}
