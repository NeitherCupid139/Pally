// ExpenseCard —— 记账卡：一笔笔支出 + 确定性合计。
//
// 数据由调用方给（任务结果里的 ```expense 围栏，见 `shared/ui/src/card-directive.ts`）：
// 金额必须来自用户原话或工具结果（真实来源，同分账先例）；**合计由本组件在渲染时
// 确定性累加**，模型不写合计——同倒数日「剩余天数界面自己算」的先例。
//
// 三档设计（画廊并排比对，`variant` 1 = 默认）：
//   1 深色账本：固定深色卡，合计做主读数，条目走发丝线；
//   2 小票：白色票面、mono 与点线引导，合计压在虚线下面；
//   3 占比条：浅色卡，每笔金额下一条按金额比例的细条。

import { Text, View, type TextStyle, type ViewStyle } from "nsh";
import { Icons } from "../Icons";
import { T } from "./kit";
import { isMediumWidget, widgetFrameStyle, type WidgetSizeInput } from "./kit-widget";

export type ExpenseVariant = 1 | 2 | 3;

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
	/** 设计档：1 深色账本（默认）/ 2 小票 / 3 占比条。 */
	variant?: ExpenseVariant;
	/** 卡片尺寸：small（300×300）/ medium（600×300）。 */
	size?: WidgetSizeInput;
	width?: number;
	testID?: string;
}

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

export function ExpenseCard(props: ExpenseCardProps) {
	const cur = props.currency ?? "";
	const total = expenseTotal(props.items);
	const moneyWith = (n: number) => `${cur}${money(n)}`;
	const variant = props.variant ?? 1;
	const frame = widgetFrameStyle(props.size, props.width);
	const maxAmount = Math.max(...props.items.map((item) => item.amount), 1);
	const accessibility = `记账 ${props.title}，${props.items.length} 笔，合计 ${moneyWith(total)}`;

	if (variant === 2) {
		return (
			<View
				testID={props.testID ?? "expense-card"}
				role="group"
				accessibilityLabel={accessibility}
				style={{ width, maxWidth: "100%", padding: 24, borderRadius: 24, backgroundColor: T.surface, boxShadow: SHADOW }}
			>
				<View style={{ flexDirection: "row", alignItems: "center" }}>
					<Text style={{ fontFamily: MONO, fontSize: 9, lineHeight: 13, fontWeight: "600", letterSpacing: 1.4, color: T.muted }}>
						消费明细
					</Text>
					<View style={{ flex: 1 }} />
					<Text style={{ fontFamily: MONO, fontSize: 9.5, lineHeight: 14, color: T.muted }}>{`${props.items.length} 笔`}</Text>
				</View>
				<Text style={{ fontSize: 16, lineHeight: 22, fontWeight: "600", color: T.foreground, paddingTop: 6, numberOfLines: 1 }}>
					{props.title}
				</Text>

				<View style={{ paddingTop: 12 }}>
					{props.items.map((item) => (
						<View style={{ flexDirection: "row", alignItems: "baseline", gap: 8, paddingVertical: 6 }}>
							<Text style={{ fontSize: 11.5, lineHeight: 16, color: T.foreground, flexShrink: 1, minWidth: 0, numberOfLines: 1 }}>{item.name}</Text>
							<View style={{ flex: 1, borderBottomWidth: 1, borderBottomColor: T.separatorTertiary, borderStyle: "dotted", marginBottom: 3 }} />
							<Text style={{ fontFamily: MONO, fontSize: 11.5, lineHeight: 16, fontWeight: "600", ...MONEY, color: T.foreground, flexShrink: 0 }}>
								{moneyWith(item.amount)}
							</Text>
						</View>
					))}
				</View>

				<View style={{ borderTopWidth: 1, borderTopColor: T.separator, borderStyle: "dashed", marginTop: 10, paddingTop: 10, flexDirection: "row", alignItems: "baseline" }}>
					<Text style={{ fontSize: 10.5, lineHeight: 15, color: T.muted }}>{`合计 · ${props.items.length} 笔`}</Text>
					<View style={{ flex: 1 }} />
					<Text style={{ fontSize: 21, lineHeight: 26, fontWeight: "700", ...MONEY, letterSpacing: -0.5, color: T.foreground }}>
						{moneyWith(total)}
					</Text>
				</View>

				<If when={!!props.note}>
					<View style={{ flexDirection: "row", alignItems: "center", gap: 5, paddingTop: 8 }}>
						<Icons name="calculator" size={10} color={T.muted} />
						<Text style={{ fontSize: 10, lineHeight: 14, color: T.muted, flex: 1, minWidth: 0, numberOfLines: 1 }}>{props.note}</Text>
					</View>
				</If>
			</View>
		);
	}

	if (variant === 3) {
		return (
			<View
				testID={props.testID ?? "expense-card"}
				role="group"
				accessibilityLabel={accessibility}
				style={{ width, maxWidth: "100%", padding: 24, borderRadius: 24, backgroundColor: T.surface, boxShadow: SHADOW }}
			>
				<View style={{ flexDirection: "row", alignItems: "baseline" }}>
					<Text style={{ flex: 1, minWidth: 0, fontSize: 15, lineHeight: 21, fontWeight: "600", color: T.foreground, numberOfLines: 1 }}>
						{props.title}
					</Text>
					<Text style={{ fontSize: 10, lineHeight: 14, color: T.muted, flexShrink: 0 }}>{`${props.items.length} 笔`}</Text>
				</View>
				<Text style={{ fontSize: 38, lineHeight: 44, fontWeight: "600", ...MONEY, letterSpacing: -1.5, color: T.foreground, paddingTop: 2 }}>
					{moneyWith(total)}
				</Text>

				<View style={{ paddingTop: 14, gap: 12 }}>
					{props.items.map((item) => (
						<View style={{ gap: 5 }}>
							<View style={{ flexDirection: "row", alignItems: "baseline", gap: 8 }}>
								<Text style={{ flex: 1, minWidth: 0, fontSize: 12, lineHeight: 17, color: T.foreground, numberOfLines: 1 }}>{item.name}</Text>
								<If when={!!item.category}>
									<Text style={{ fontSize: 9.5, lineHeight: 14, color: T.muted, flexShrink: 0, numberOfLines: 1 }}>{item.category}</Text>
								</If>
								<Text style={{ fontSize: 12, lineHeight: 17, fontWeight: "600", ...MONEY, color: T.foreground, flexShrink: 0 }}>
									{moneyWith(item.amount)}
								</Text>
							</View>
							<View style={{ height: 3, borderRadius: 2, backgroundColor: T.surfaceSecondary, overflow: "hidden" }}>
								<View
									style={{
										width: `${Math.max(4, (item.amount / maxAmount) * 100)}%`,
										height: "100%",
										borderRadius: 2,
										backgroundColor: T.foreground,
										opacity: 0.82,
									}}
								/>
							</View>
						</View>
					))}
				</View>

				<If when={!!props.note}>
					<View style={{ flexDirection: "row", alignItems: "center", gap: 5, paddingTop: 12 }}>
						<Icons name="calculator" size={10} color={T.muted} />
						<Text style={{ fontSize: 10, lineHeight: 14, color: T.muted, flex: 1, minWidth: 0, numberOfLines: 1 }}>{props.note}</Text>
					</View>
				</If>
			</View>
		);
	}

	// 1 · 深色账本
	return (
		<View
			testID={props.testID ?? "expense-card"}
			role="group"
			accessibilityLabel={accessibility}
			style={{ width, maxWidth: "100%", padding: 24, borderRadius: 24, backgroundColor: INK, boxShadow: DARK_SHADOW }}
		>
			<View style={{ flexDirection: "row", alignItems: "center" }}>
				<Text style={{ flex: 1, minWidth: 0, fontSize: 11.5, lineHeight: 16, color: INK_MUTED, numberOfLines: 1 }}>{props.title}</Text>
				<Text style={{ fontFamily: MONO, fontSize: 9.5, lineHeight: 14, color: INK_FAINT }}>{`${props.items.length} 笔`}</Text>
			</View>

			<Text style={{ fontSize: 9, lineHeight: 13, letterSpacing: 1.2, color: INK_FAINT, paddingTop: 12 }}>合计</Text>
			<View style={{ flexDirection: "row", alignItems: "baseline", gap: 6 }}>
				<If when={!!cur}>
					<Text style={{ fontSize: 14, lineHeight: 20, color: INK_MUTED }}>{cur}</Text>
				</If>
				<Text style={{ fontSize: 40, lineHeight: 46, fontWeight: "600", ...MONEY, letterSpacing: -1.5, color: INK_FG }}>{money(total)}</Text>
			</View>

			<View style={{ height: 1, marginTop: 14, backgroundColor: INK_LINE }} />
			{props.items.map((item, index) => (
				<View
					style={{
						flexDirection: "row",
						alignItems: "baseline",
						gap: 8,
						paddingVertical: 9,
						borderBottomWidth: index === props.items.length - 1 ? 0 : 1,
						borderBottomColor: INK_LINE,
					}}
				>
					<Text style={{ flex: 1, minWidth: 0, fontSize: 12, lineHeight: 17, color: INK_FG, numberOfLines: 1 }}>{item.name}</Text>
					<If when={!!item.category}>
						<Text style={{ fontSize: 9.5, lineHeight: 14, color: INK_FAINT, flexShrink: 0, numberOfLines: 1 }}>{item.category}</Text>
					</If>
					<Text style={{ fontSize: 12, lineHeight: 17, fontWeight: "600", ...MONEY, color: "rgba(250,250,250,0.86)", flexShrink: 0 }}>
						{moneyWith(item.amount)}
					</Text>
				</View>
			))}

			<If when={!!props.note}>
				<View style={{ flexDirection: "row", alignItems: "center", gap: 5, paddingTop: 12 }}>
					<Icons name="wallet" size={10} color={INK_FAINT} />
					<Text style={{ fontSize: 9.5, lineHeight: 14, color: INK_FAINT, flex: 1, minWidth: 0, numberOfLines: 1 }}>{props.note}</Text>
				</View>
			</If>
		</View>
	);
}
