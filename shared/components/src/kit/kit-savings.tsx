// SavingsCard —— 复利储蓄卡：本金 / 月存 / 利率 / 年限进围栏，**未来价值与利息
// 由 UI 按月复利公式推算**（同房贷卡的 loanPayment 先例），模型不写「能攒多少」。
//
// 数据由调用方给（任务结果里的 ```savings 围栏，见 `shared/ui/src/card-directive.ts`）。
// 公式（月末存入、月复利）：i = rate / 12，N = years × 12，
//   FV = P(1+i)^N + M·((1+i)^N − 1)/i；i = 0 时退化为 P + M·N。
// 推算结果导出给 card-text 的确定性转写共用（同 budgetTotals 先例）。

import { Text, View, type TextStyle, type ViewStyle } from "nsh";
import { Icons } from "../Icons";
import { T } from "./kit";
import { isMediumWidget, widgetFrameStyle, type WidgetSizeInput } from "./kit-widget";

export interface SavingsCardProps {
	/** 储蓄主题（「买车基金」）。 */
	title?: string;
	/** 初始本金（元），≥ 0。 */
	principal: number;
	/** 每月定存（元），≥ 0。 */
	monthly: number;
	/** 年利率 %。 */
	rate: number;
	/** 年限（整数）。 */
	years: number;
	/** 货币符号（「¥」，只展示不换算）。 */
	currency?: string;
	/** 脚注备注。 */
	note?: string;
	/** 卡片尺寸：small（300×300）/ medium（600×300）。 */
	size?: WidgetSizeInput;
	width?: number;
	testID?: string;
}

export interface SavingsTotals {
	/** 未来价值（元，四舍五入到分）。 */
	future: number
	/** 累计投入 = 本金 + 月存 × 月数。 */
	putIn: number
	/** 利息 = 未来价值 − 累计投入。 */
	interest: number
	/** 本金占比（0..100，按投入口径）。 */
	principalShare: number
}

/** 金额显示：整数去尾巴、小数留 2 位、千分位（与 card-text 的 money 同口径）。 */
function money(n: number): string {
	const rounded = Math.round(n * 100) / 100;
	const fixed = Number.isInteger(rounded) ? `${rounded}` : rounded.toFixed(2);
	const [int, dec] = fixed.split(".");
	const grouped = int.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
	return dec ? `${grouped}.${dec}` : grouped;
}

/** 月复利推算（月末存入口径）：导出给转写层共用，界面与复制文本同一数字。 */
export function savingsTotals(principal: number, monthly: number, rate: number, years: number): SavingsTotals {
	const i = rate / 100 / 12;
	const n = years * 12;
	const growth = i === 0 ? 1 : Math.pow(1 + i, n);
	const future = Math.round((principal * growth + (i === 0 ? monthly * n : monthly * ((growth - 1) / i))) * 100) / 100;
	const putIn = Math.round((principal + monthly * n) * 100) / 100;
	const interest = Math.round((future - putIn) * 100) / 100;
	const share = future > 0 ? Math.round((Math.min(putIn, future) / future) * 100) : 100;
	return { future, putIn, interest, principalShare: Math.max(0, Math.min(100, share)) };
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

export function SavingsCard(props: SavingsCardProps) {
	const cur = props.currency ?? "";
	const totals = savingsTotals(props.principal, props.monthly, props.rate, props.years);
	const interestShare = 100 - totals.principalShare;
	return (
		<View
			testID={props.testID ?? "savings-card"}
			role="group"
			accessibilityLabel={`储蓄 ${props.title ?? ""}，未来价值与利息由界面按月复利推算`}
			style={{
				...CARD,
				...widgetFrameStyle(props.size, props.width),
				backgroundColor: T.surface,
				boxShadow:
					"0 0 0 1px rgba(0,0,0,0.04), 0 8px 32px -4px rgba(0,0,0,0.06), 0 1px 3px 0 rgba(0,0,0,0.04)",
			}}
		>
			{/* 头：主题 + 年利率角标 */}
			<View style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 16, paddingTop: 16, paddingBottom: 4 }}>
				<View style={{ width: 34, height: 34, borderRadius: 11, alignItems: "center", justifyContent: "center", backgroundColor: T.accentSoft }}>
					<Icons name="wallet" size={18} color={T.accentSoftFg} />
				</View>
				<View style={{ flex: 1, minWidth: 0 }}>
					<Text style={{ fontSize: 15, lineHeight: 20, fontWeight: "600", numberOfLines: 1, color: T.foreground }}>
						{props.title ?? "储蓄计划"}
					</Text>
					<Text style={{ fontSize: 11, lineHeight: 15, color: T.muted, numberOfLines: 1 }}>
						月复利 · {props.years} 年 · 按月末存入算
					</Text>
				</View>
				<View style={{ paddingHorizontal: 9, paddingVertical: 4, borderRadius: 999, backgroundColor: T.accentSoft, flexShrink: 0 }}>
					<Text style={{ ...NUM, fontSize: 11, lineHeight: 15, fontWeight: "600", color: T.accentSoftFg }}>
						{`${props.rate}%/年`}
					</Text>
				</View>
			</View>

			{/* 主数：未来价值（界面推算的唯一结论行） */}
			<View style={{ paddingHorizontal: 16, paddingTop: 12, gap: 2 }}>
				<Text style={{ fontSize: 11.5, lineHeight: 16, color: T.muted }}>到期约</Text>
				<Text style={{ ...NUM, fontSize: 28, lineHeight: 34, fontWeight: "700", color: T.foreground }}>
					{`${cur}${money(totals.future)}`}
				</Text>
			</View>

			{/* 两段占比条：投入 vs 利息（界面按推算值归一） */}
			<View style={{ paddingHorizontal: 16, paddingTop: 12, gap: 8 }}>
				<View style={{ flexDirection: "row", height: 8, borderRadius: 4, overflow: "hidden" }}>
					<View style={{ width: `${totals.principalShare}%`, backgroundColor: T.accentSoftFg }} />
					<View style={{ width: `${interestShare}%`, backgroundColor: T.success }} />
				</View>
				<View style={{ flexDirection: "row", justifyContent: "space-between", gap: 12 }}>
					<View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
						<View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: T.accentSoftFg }} />
						<Text style={{ fontSize: 11.5, lineHeight: 16, color: T.muted }}>
							{`投入 ${cur}${money(totals.putIn)}`}
						</Text>
					</View>
					<View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
						<View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: T.success }} />
						<Text style={{ fontSize: 11.5, lineHeight: 16, color: T.muted }}>
							{`利息 ${cur}${money(totals.interest)}`}
						</Text>
					</View>
				</View>
			</View>

			{/* 输入回显：只写围栏里有的参数，不带任何推算结论 */}
			<View style={{ paddingHorizontal: 16, paddingTop: 12 }}>
				<View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
					<If when={props.principal > 0}>
						<View style={{ paddingHorizontal: 9, paddingVertical: 4, borderRadius: 999, backgroundColor: T.surfaceSecondary }}>
							<Text style={{ ...NUM, fontSize: 11, lineHeight: 15, color: T.muted }}>
								{`本金 ${cur}${money(props.principal)}`}
							</Text>
						</View>
					</If>
					<If when={props.monthly > 0}>
						<View style={{ paddingHorizontal: 9, paddingVertical: 4, borderRadius: 999, backgroundColor: T.surfaceSecondary }}>
							<Text style={{ ...NUM, fontSize: 11, lineHeight: 15, color: T.muted }}>
								{`每月 ${cur}${money(props.monthly)}`}
							</Text>
						</View>
					</If>
				</View>
			</View>

			{/* 脚：口径说明 */}
			<If when={!!props.note} else={<View style={{ height: 16 }} />}>
				<View style={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: 16 }}>
					<View style={{ height: 1, marginBottom: 10, backgroundColor: T.surfaceSeparator }} />
					<View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
						<Icons name="wallet" size={11} color={T.muted} />
						<Text style={{ fontSize: 11, lineHeight: 15, color: T.muted, flex: 1, minWidth: 0, numberOfLines: 1 }}>
							{props.note}
						</Text>
					</View>
				</View>
			</If>
		</View>
	);
}
