// InstallmentCard —— 分期年化卡：本金 / 期数 / 每期手续费率 → 每期还款、
// 总手续费与**实际年化利率（IRR）**。
//
// 数据由调用方给（任务结果里的 ```installment 围栏，见 `shared/ui/src/card-directive.ts`）：
// 本金 / 期数 / 费率都来自用户原话；**每期还款 / 总费用 / 年化不进围栏**——
// 本组件在渲染时算，模型不写「年化 13%」。
//
// 口径：等本等费（信用卡分期通行口径）——每期还 本金/期数 + 本金×每期费率；
// 总费用 = 本金 × 每期费率 × 期数。名义年化 = 每期费率 × 12（× 期数算出的是
// 整个分期期的总费率不是年化，但仍是最容易被拿去宣传的数字）；**实际年化按
// IRR 解**：现金流是 +本金 −（每期还款 × n 期），
// 月内利率 r 满足 Σ pay/(1+r)^k = 本金，二分到 1e-9（真实年化通常是名义的
// 近两倍——这正是这张卡要揭的）。期数 1–36 白名单外拒绝。

import { Text, View, type TextStyle, type ViewStyle } from "nsgo";
import { Icons } from "../Icons";
import { T } from "./kit";
import { isMediumWidget, widgetFrameStyle, type WidgetSizeInput } from "./kit-widget";

export interface InstallmentCardProps {
	/** 标题（「这台手机分期」）。 */
	title?: string;
	/** 分期本金（元）。 */
	principal: number;
	/** 期数（月，1–36）。 */
	months: number;
	/** 每期手续费率（0.006 = 每期 0.6%）。 */
	feeRate: number;
	/** 币种符号（缺省 ¥）。 */
	currency?: string;
	/** 脚注备注。 */
	note?: string;
	/** 卡片尺寸：small（300×300）/ medium（600×300）。 */
	size?: WidgetSizeInput;
	width?: number;
	testID?: string;
}

export interface InstallmentReport {
	/** 每期还款（元，2 位小数）：本金均摊 + 本金 × 每期费率。 */
	perPeriod: number;
	/** 总手续费（元，2 位小数）。 */
	totalFee: number;
	/** 名义年化（每期费率 × 12，%）。 */
	nominalPct: number;
	/** 实际年化 IRR（%，1 位小数）。 */
	irrPct: number;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/** 金额展示：整数不带小数、小数去掉尾零（同 kit-salary 的 moneyText）。 */
function moneyText(n: number): string {
	const r = round2(n);
	return Number.isInteger(r) ? String(r) : String(r).replace(/0$/, "");
}

/**
 * 月内 IRR 二分（纯函数）：现金流 +principal、随后 months 期各 −pay。
 * f(r) = Σ pay/(1+r)^k − principal 在 r ∈ (0, 1) 单调递减，二分 80 次到 1e-12。
 * 无解（pay ≤ 0）返回 null。
 */
export function installmentIrr(principal: number, pay: number, months: number): number | null {
	if (!(principal > 0) || !(pay > 0) || !(months > 0)) return null;
	let lo = 0;
	let hi = 1;
	// f(lo) = pay × months − principal；费用为正时 f(lo) > 0，f(hi) < 0，夹得住。
	for (let i = 0; i < 80; i++) {
		const mid = (lo + hi) / 2;
		let pv = 0;
		const discount = 1 + mid;
		let pow = 1;
		for (let k = 1; k <= months; k++) {
			pow *= discount;
			pv += pay / pow;
		}
		if (pv > principal) lo = mid;
		else hi = mid;
	}
	return (lo + hi) / 2;
}

/** 分期推算（纯函数，复制文本与测试共用）。 */
export function installmentReport(
	principal: number,
	months: number,
	feeRate: number,
): InstallmentReport | null {
	if (typeof principal !== "number" || !(principal > 0)) return null;
	if (typeof months !== "number" || !Number.isInteger(months) || months <= 0 || months > 36) return null;
	if (typeof feeRate !== "number" || !(feeRate > 0) || feeRate >= 0.1) return null;
	const perPeriod = round2(principal / months + principal * feeRate);
	const totalFee = round2(principal * feeRate * months);
	const irr = installmentIrr(principal, perPeriod, months);
	if (irr === null) return null;
	const irrPct = Math.round((Math.pow(1 + irr, 12) - 1) * 1000) / 10;
	return {
		perPeriod,
		totalFee,
		// 名义年化 = 每期费率 × 12；× 期数算出的是整个分期期的总费率，不是年化
		nominalPct: Math.round(feeRate * 12 * 1000) / 10,
		irrPct,
	};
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

export function InstallmentCard(props: InstallmentCardProps) {
	const currency = props.currency ?? "¥";
	const r = installmentReport(props.principal, props.months, props.feeRate);
	return (
		<View
			testID={props.testID ?? "installment-card"}
			role="group"
			accessibilityLabel={`分期 ${currency}${props.principal}，${props.months} 期，每期费率 ${props.feeRate * 100}%，每期还 ${r?.perPeriod ?? 0} 元，实际年化约 ${r?.irrPct ?? 0}%`}
			style={{
				...CARD,
				...widgetFrameStyle(props.size, props.width),
				backgroundColor: T.surface,
				boxShadow:
					"0 0 0 1px rgba(0,0,0,0.04), 0 8px 32px -4px rgba(0,0,0,0.06), 0 1px 3px 0 rgba(0,0,0,0.04)",
			}}
		>
			{/* 头：标题 + 参数 */}
			<View style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 16, paddingTop: 16, paddingBottom: 4 }}>
				<View style={{ width: 34, height: 34, borderRadius: 11, alignItems: "center", justifyContent: "center", backgroundColor: T.accentSoft }}>
					<Icons name="credit-card" size={18} color={T.accentSoftFg} />
				</View>
				<View style={{ flex: 1, minWidth: 0 }}>
					<Text style={{ fontSize: 15, lineHeight: 20, fontWeight: "600", numberOfLines: 1, color: T.foreground }}>
						{props.title ?? "分期账"}
					</Text>
					<Text style={{ ...NUM, fontSize: 11, lineHeight: 15, color: T.muted, numberOfLines: 1 }}>
						{`${currency}${moneyText(props.principal)} · ${props.months} 期 · 每期 ${(props.feeRate * 100).toFixed(2).replace(/\.?0+$/, "")}%`}
					</Text>
				</View>
			</View>

			{/* 主行：每期还款 */}
			<View style={{ paddingHorizontal: 16, paddingTop: 12 }}>
				<View style={{ borderRadius: 14, paddingHorizontal: 14, paddingVertical: 12, backgroundColor: T.accentSoft }}>
					<Text style={{ fontSize: 11, lineHeight: 15, color: T.accentSoftFg }}>每期还（等本等费）</Text>
					<View style={{ flexDirection: "row", alignItems: "baseline", gap: 4 }}>
						<Text style={{ fontSize: 15, lineHeight: 20, color: T.accentSoftFg }}>{currency}</Text>
						<Text style={{ ...NUM, fontSize: 34, lineHeight: 40, fontWeight: "700", color: T.accentSoftFg }}>
							{r ? moneyText(r.perPeriod) : "—"}
						</Text>
					</View>
				</View>
			</View>

			{/* 明细：总手续费 / 名义年化 / 实际年化 */}
			<View style={{ paddingHorizontal: 16, paddingTop: 12, gap: 6 }}>
				<View style={{ flexDirection: "row", gap: 8 }}>
					<View style={{ flex: 1, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 9, backgroundColor: T.surfaceSecondary }}>
						<Text style={{ fontSize: 11, lineHeight: 15, color: T.muted }}>总手续费</Text>
						<Text style={{ ...NUM, fontSize: 17, lineHeight: 22, fontWeight: "700", color: T.foreground }}>
							{`${currency}${r ? moneyText(r.totalFee) : "—"}`}
						</Text>
					</View>
					<View style={{ flex: 1, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 9, backgroundColor: T.surfaceSecondary }}>
						<Text style={{ fontSize: 11, lineHeight: 15, color: T.muted }}>名义年化</Text>
						<Text style={{ ...NUM, fontSize: 17, lineHeight: 22, fontWeight: "700", color: T.foreground }}>
							{r ? `${r.nominalPct}%` : "—"}
						</Text>
					</View>
				</View>
				<View style={{ borderRadius: 12, paddingHorizontal: 12, paddingVertical: 9, backgroundColor: T.warningSoft, flexDirection: "row", alignItems: "center", gap: 8 }}>
					<Text style={{ fontSize: 13, lineHeight: 18, fontWeight: "600", color: T.warningSoftFg, flex: 1, minWidth: 0 }}>
						实际年化（IRR 口径）
					</Text>
					<Text style={{ ...NUM, fontSize: 19, lineHeight: 24, fontWeight: "700", color: T.warningSoftFg, flexShrink: 0 }}>
						{r ? `${r.irrPct}%` : "—"}
					</Text>
				</View>
			</View>

			{/* 脚：口径说明 */}
			<If when={!!props.note} else={<View style={{ height: 16 }} />}>
				<View style={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: 16 }}>
					<View style={{ height: 1, marginBottom: 10, backgroundColor: T.surfaceSeparator }} />
					<View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
						<Icons name="credit-card" size={11} color={T.muted} />
						<Text style={{ fontSize: 11, lineHeight: 15, color: T.muted, flex: 1, minWidth: 0, numberOfLines: 2 }}>
							{props.note}
						</Text>
					</View>
				</View>
			</If>
		</View>
	);
}
