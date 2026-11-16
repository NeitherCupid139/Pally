// SplitCard —— 分账卡：谁付了什么 + 人均 + 「谁给谁多少」。
//
// 数据由调用方给（任务结果里的 ```split 围栏，见 `shared/ui/src/card-directive.ts`）：
// 账目必须来自用户原话或工具结果（真实来源，同待办先例）；**分摊与转账由本组件
// 在渲染时确定性计算**（整数分摊、贪心冲抵），模型只给原始账目、不写结论——
// 同倒数日「剩余天数界面自己算」的先例。

import { Text, View, type TextStyle, type ViewStyle } from "nsh";
import { Icons } from "../Icons";
import { T } from "./kit";

/** 一笔账：payer 必须在 people 里（解析层保证），金额 > 0。 */
export interface SplitExpense {
	payer: string;
	amount: number;
	note?: string;
}

export interface SplitCardProps {
	title: string;
	/** 货币符号 / 代码（「¥」「CNY」；缺省不显示）。 */
	currency?: string;
	/** 参与人，2–12 人（解析层保证）。 */
	people: string[];
	/** 账目，1–20 笔（解析层保证）。 */
	expenses: SplitExpense[];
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

/** 一名参与人的结算位：paid = 已付，share = 应摊，balance = paid − share（正 = 应收）。 */
export interface SplitPosition {
	name: string;
	paid: number;
	share: number;
	balance: number;
}

export interface SplitSettlement {
	/** 合计（元）。 */
	total: number;
	/** 人均（元）。 */
	perPerson: number;
	/** 每人的结算位（按 people 原顺序）。 */
	positions: SplitPosition[];
	/** 冲抵后的转账（from → to，金额为正）。 */
	transfers: { from: string; to: string; amount: number }[];
}

/**
 * 确定性结算：金额换算成整数分摊——先按 floor 均摊，余数从前 r 人各补 1 分
 * （保证 Σshare 恰等于合计）；再按「欠款人 × 收款人」金额排序贪心冲抵，
 * 转账笔数最少。纯函数，供测试与渲染共用。
 */
export function splitSettle(people: string[], expenses: SplitExpense[]): SplitSettlement | null {
	const n = people.length;
	if (n < 2) return null;
	const paidCents = new Map<string, number>(people.map((p) => [p, 0]));
	for (const e of expenses) {
		if (!paidCents.has(e.payer) || !Number.isFinite(e.amount) || e.amount <= 0) return null;
		paidCents.set(e.payer, paidCents.get(e.payer)! + Math.round(e.amount * 100));
	}
	const totalCents = [...paidCents.values()].reduce((a, b) => a + b, 0);
	const base = Math.floor(totalCents / n);
	const rem = totalCents - base * n;
	const positions: SplitPosition[] = people.map((name, i) => {
		const shareCents = base + (i < rem ? 1 : 0);
		const paid = paidCents.get(name)!;
		return {
			name,
			paid: paid / 100,
			share: shareCents / 100,
			balance: (paid - shareCents) / 100,
		};
	});

	// 贪心冲抵：欠得最多的先找收得最多的；余额按分排序，配到双方任一方清零。
	const creditors = positions
		.map((p, i) => ({ i, cents: Math.round(p.balance * 100) }))
		.filter((p) => p.cents > 0)
		.sort((a, b) => b.cents - a.cents);
	const debtors = positions
		.map((p, i) => ({ i, cents: -Math.round(p.balance * 100) }))
		.filter((p) => p.cents > 0)
		.sort((a, b) => b.cents - a.cents);
	const transfers: { from: string; to: string; amount: number }[] = [];
	let ci = 0;
	let di = 0;
	while (ci < creditors.length && di < debtors.length) {
		const credit = creditors[ci]!;
		const debt = debtors[di]!;
		const pay = Math.min(credit.cents, debt.cents);
		if (pay > 0) {
			transfers.push({
				from: people[debt.i]!,
				to: people[credit.i]!,
				amount: pay / 100,
			});
			credit.cents -= pay;
			debt.cents -= pay;
		}
		if (credit.cents === 0) ci += 1;
		if (debt.cents === 0) di += 1;
	}
	return {
		total: totalCents / 100,
		perPerson: totalCents / 100 / n,
		positions,
		transfers,
	};
}

export function SplitCard(props: SplitCardProps) {
	const settle = splitSettle(props.people, props.expenses);
	const cur = props.currency ?? "";
	const moneyWith = (n: number) => `${cur}${money(n)}`;

	return (
		<View
			testID={props.testID ?? "split-card"}
			role="group"
			accessibilityLabel={`分账 ${props.title}，${props.people.length} 人，合计 ${moneyWith(settle?.total ?? 0)}`}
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
					<Icons name="hand-coins" size={18} color={T.accentSoftFg} />
				</View>
				<View style={{ flex: 1, minWidth: 0 }}>
					<Text style={{ fontSize: 15, lineHeight: 20, fontWeight: "600", numberOfLines: 1, color: T.foreground }}>
						{props.title}
					</Text>
					<Text style={{ fontSize: 11.5, lineHeight: 16, fontVariant: ["tabular-nums"], numberOfLines: 1, color: T.muted }}>
						{`${props.expenses.length} 笔 · ${props.people.length} 人 · 人均 ${moneyWith(settle?.perPerson ?? 0)}`}
					</Text>
				</View>
				<View style={{ paddingHorizontal: 9, paddingVertical: 4, borderRadius: 999, backgroundColor: T.accentSoft, flexShrink: 0 }}>
					<Text style={{ fontSize: 11, lineHeight: 15, fontWeight: "600", fontVariant: ["tabular-nums"], numberOfLines: 1, color: T.accentSoftFg }}>
						{moneyWith(settle?.total ?? 0)}
					</Text>
				</View>
			</View>

			{/* 每人一行：已付 → 应摊 → 净额 */}
			<View style={{ paddingHorizontal: 16, paddingTop: 10, gap: 6 }}>
				{(settle?.positions ?? []).map((p) => (
					<View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
						<Text style={{ fontSize: 13, lineHeight: 18, fontWeight: "600", color: T.foreground, flexShrink: 0, maxWidth: 110, numberOfLines: 1 }}>
							{p.name}
						</Text>
						<Text style={{ ...MONEY, fontSize: 11.5, lineHeight: 16, color: T.muted, flex: 1, minWidth: 0, numberOfLines: 1 }}>
							{`已付 ${moneyWith(p.paid)}`}
						</Text>
						<View
							style={{
								paddingHorizontal: 8,
								paddingVertical: 3,
								borderRadius: 999,
								backgroundColor: p.balance > 0 ? T.successSoft : p.balance < 0 ? T.dangerSoft : T.surfaceSecondary,
								flexShrink: 0,
							}}
						>
							<Text
								style={{
									...MONEY,
									fontSize: 11,
									lineHeight: 15,
									fontWeight: "600",
									color: p.balance > 0 ? T.successSoftFg : p.balance < 0 ? T.dangerSoftFg : T.muted,
								}}
							>
								{p.balance > 0 ? `应收 ${moneyWith(p.balance)}` : p.balance < 0 ? `应付 ${moneyWith(-p.balance)}` : "已平"}
							</Text>
						</View>
					</View>
				))}
			</View>

			{/* 转账结论：谁给谁多少（界面按账目确定性算出，模型没写） */}
			<If when={(settle?.transfers.length ?? 0) > 0}>
				<View style={{ marginHorizontal: 16, marginTop: 12, borderRadius: 14, backgroundColor: T.surfaceSecondary, paddingVertical: 4 }}>
					{(settle?.transfers ?? []).map((t, index) => (
						<View style={{ paddingHorizontal: 12, paddingVertical: 7, flexDirection: "row", alignItems: "center", gap: 7 }}>
							<Icons name="arrow-right-left" size={12} color={T.muted} />
							<Text style={{ fontSize: 12.5, lineHeight: 18, color: T.foreground, flex: 1, minWidth: 0, numberOfLines: 1 }}>
								{`${t.from} → ${t.to}`}
							</Text>
							<Text style={{ ...MONEY, fontSize: 12.5, lineHeight: 18, fontWeight: "700", color: T.foreground }}>
								{moneyWith(t.amount)}
							</Text>
						</View>
					))}
				</View>
			</If>

			{/* 脚：口径说明 */}
			<View style={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: 16 }}>
				<View style={{ height: 1, marginBottom: 10, backgroundColor: T.surfaceSeparator }} />
				<View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
					<Icons name="calculator" size={11} color={T.muted} />
					<Text style={{ fontSize: 11, lineHeight: 15, color: T.muted, flex: 1, minWidth: 0, numberOfLines: 1 }}>
						按账目均摊 · 余数优先补给前位
					</Text>
				</View>
			</View>
		</View>
	);
}
