// ExpenseCard —— 记账卡：一笔笔支出 + 确定性合计。
//
// 数据由调用方给（任务结果里的 ```expense 围栏，见 `shared/ui/src/card-directive.ts`）：
// 金额必须来自用户原话或工具结果（真实来源，同分账先例）；**合计由本组件在渲染时
// 确定性累加**，模型不写合计——同倒数日「剩余天数界面自己算」的先例。

import { Text, View, type TextStyle, type ViewStyle } from "nsh";
import { Icons } from "../Icons";
import { T } from "./kit";

export interface ExpenseItem {
	name: string;
	/** 金额 > 0（解析层保证）。 */
	amount: number;
	category?: string;
}

export interface ExpenseCardProps {
	title: string;
	/** 货币符号 / 代码（「¥」「CNY」；缺省不显示）。 */
	currency?: string;
	/** 支出 1–20 笔（解析层保证）。 */
	items: ExpenseItem[];
	/** 脚注备注（来源说明等）。 */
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

const MONEY: TextStyle = {
	fontVariant: ["tabular-nums"],
};

/** 金额显示：整数去掉小数尾巴，小数留 2 位；千分位。 */
function money(n: number): string {
	const fixed = Number.isInteger(n) ? `${n}` : n.toFixed(2);
	const [int, dec] = fixed.split(".");
	const grouped = int.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
	return dec ? `${grouped}.${dec}` : grouped;
}

/** 确定性合计：按分累加再回元，避免浮点尾巴。纯函数，供测试与渲染共用。 */
export function expenseTotal(items: ExpenseItem[]): number {
	const cents = items.reduce((acc, item) => acc + Math.round(item.amount * 100), 0);
	return cents / 100;
}

export function ExpenseCard(props: ExpenseCardProps) {
	const cur = props.currency ?? "";
	const total = expenseTotal(props.items);
	const moneyWith = (n: number) => `${cur}${money(n)}`;

	return (
		<View
			testID={props.testID ?? "expense-card"}
			role="group"
			accessibilityLabel={`记账 ${props.title}，${props.items.length} 笔，合计 ${moneyWith(total)}`}
			style={{
				...CARD,
				width: props.width ?? 336,
				backgroundColor: T.surface,
				boxShadow:
					"0 0 0 1px rgba(0,0,0,0.04), 0 8px 32px -4px rgba(0,0,0,0.06), 0 1px 3px 0 rgba(0,0,0,0.04)",
			}}
		>
			{/* 头：标题 + 合计角标 */}
			<View style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 16, paddingTop: 16, paddingBottom: 4 }}>
				<View style={{ width: 34, height: 34, borderRadius: 11, alignItems: "center", justifyContent: "center", backgroundColor: T.accentSoft }}>
					<Icons name="wallet" size={18} color={T.accentSoftFg} />
				</View>
				<View style={{ flex: 1, minWidth: 0 }}>
					<Text style={{ fontSize: 15, lineHeight: 20, fontWeight: "600", numberOfLines: 1, color: T.foreground }}>
						{props.title}
					</Text>
					<Text style={{ fontSize: 11.5, lineHeight: 16, numberOfLines: 1, color: T.muted }}>
						{`${props.items.length} 笔支出`}
					</Text>
				</View>
				<View style={{ paddingHorizontal: 9, paddingVertical: 4, borderRadius: 999, backgroundColor: T.accentSoft, flexShrink: 0 }}>
					<Text style={{ ...MONEY, fontSize: 11, lineHeight: 15, fontWeight: "600", numberOfLines: 1, color: T.accentSoftFg }}>
						{moneyWith(total)}
					</Text>
				</View>
			</View>

			{/* 每笔一行：名称（+ 类目）→ 金额 */}
			<View style={{ paddingHorizontal: 16, paddingTop: 10, gap: 6 }}>
				<Each of={props.items} key={(item, index) => `${item.name}-${index}`}>
					{(item) => (
						<View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
							<Text style={{ fontSize: 13, lineHeight: 18, fontWeight: "600", color: T.foreground, flexShrink: 1, minWidth: 0, flex: 1, numberOfLines: 1 }}>
								{item().name}
							</Text>
							<If when={!!item().category}>
								<Text style={{ fontSize: 11, lineHeight: 15, color: T.muted, flexShrink: 0, numberOfLines: 1 }}>
									{item().category}
								</Text>
							</If>
							<Text style={{ ...MONEY, fontSize: 13, lineHeight: 18, fontWeight: "700", color: T.foreground, flexShrink: 0 }}>
								{moneyWith(item().amount)}
							</Text>
						</View>
					)}
				</Each>
			</View>

			{/* 脚：口径说明 */}
			<View style={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: 16 }}>
				<View style={{ height: 1, marginBottom: 10, backgroundColor: T.surfaceSeparator }} />
				<View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
					<Icons name="calculator" size={11} color={T.muted} />
					<Text style={{ fontSize: 11, lineHeight: 15, color: T.muted, flex: 1, minWidth: 0, numberOfLines: 1 }}>
						{props.note ?? "合计由界面按条目累加"}
					</Text>
				</View>
			</View>
		</View>
	);
}
