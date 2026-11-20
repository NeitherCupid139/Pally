// VatCard —— 价税分离卡：含税 / 不含税互换，税率 → 税额。
//
// 数据由调用方给（任务结果里的 ```vat 围栏，见 `shared/ui/src/card-directive.ts`）：
// 金额 / 税率 / 方向都来自用户原话；**税额与对方金额不进围栏**——本组件在
// 渲染时算，模型不写「税额 56.6」。
//
// 口径（发票价税分离通行口径）：invent「含税价」时 不含税 = 含税 ÷ (1 + 税率)、
// 税额 = 含税 − 不含税；给「不含税价」时 税额 = 不含税 × 税率、含税 = 不含税 + 税额。
// 税率按小数进围栏（0.13 = 13%），常见档 0.13 / 0.09 / 0.06 / 0.03 / 0.01 / 0。

import { Text, View, type TextStyle, type ViewStyle } from "nsh";
import { Icons } from "../Icons";
import { T } from "./kit";
import { isMediumWidget, widgetFrameStyle, type WidgetSizeInput } from "./kit-widget";

export interface VatCardProps {
	/** 标题（「这张发票」）。 */
	title?: string;
	/** 金额（元，正数）。 */
	amount: number;
	/** 税率（0.13 = 13%，0..0.5）。 */
	rate: number;
	/** 方向：invent = 金额是含税价（默认）、ex = 金额是不含税价。 */
	mode?: "invent" | "ex";
	/** 币种符号（缺省 ¥）。 */
	currency?: string;
	/** 脚注备注。 */
	note?: string;
	/** 卡片尺寸：small（300×300）/ medium（600×300）。 */
	size?: WidgetSizeInput;
	width?: number;
	testID?: string;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/** 金额展示：整数不带小数、小数去尾零（同 kit-salary 的 moneyText）。 */
function moneyText(n: number): string {
	const r = round2(n);
	return Number.isInteger(r) ? String(r) : String(r).replace(/0$/, "");
}

export interface VatReport {
	/** 不含税价（元）。 */
	net: number;
	/** 税额（元）。 */
	tax: number;
	/** 含税价（元）。 */
	gross: number;
}

/** 价税分离推算（纯函数，复制文本与测试共用）。 */
export function vatReport(amount: number, rate: number, mode: "invent" | "ex" = "invent"): VatReport | null {
	if (typeof amount !== "number" || !(amount > 0)) return null;
	if (typeof rate !== "number" || !(rate >= 0) || rate > 0.5) return null;
	if (mode === "ex") {
		const tax = round2(amount * rate);
		return { net: round2(amount), tax, gross: round2(amount + tax) };
	}
	const net = round2(amount / (1 + rate));
	const tax = round2(amount - net);
	return { net, tax, gross: round2(amount) };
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

export function VatCard(props: VatCardProps) {
	const currency = props.currency ?? "¥";
	const mode = props.mode ?? "invent";
	const r = vatReport(props.amount, props.rate, mode);
	const ratePct = props.rate * 100;
	const rateText = `${Number.isInteger(ratePct) ? ratePct : ratePct.toFixed(1)}%`;
	return (
		<View
			testID={props.testID ?? "vat-card"}
			role="group"
			accessibilityLabel={`${mode === "invent" ? "含税" : "不含税"}价 ${currency}${moneyText(props.amount)}，税率 ${rateText}，税额 ${r ? moneyText(r.tax) : "—"}，不含税 ${r ? moneyText(r.net) : "—"}，含税 ${r ? moneyText(r.gross) : "—"}`}
			style={{
				...CARD,
				...widgetFrameStyle(props.size, props.width),
				backgroundColor: T.surface,
				boxShadow:
					"0 0 0 1px rgba(0,0,0,0.04), 0 8px 32px -4px rgba(0,0,0,0.06), 0 1px 3px 0 rgba(0,0,0,0.04)",
			}}
		>
			{/* 头：标题 + 输入 */}
			<View style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 16, paddingTop: 16, paddingBottom: 4 }}>
				<View style={{ width: 34, height: 34, borderRadius: 11, alignItems: "center", justifyContent: "center", backgroundColor: T.accentSoft }}>
					<Icons name="receipt-text" size={18} color={T.accentSoftFg} />
				</View>
				<View style={{ flex: 1, minWidth: 0 }}>
					<Text style={{ fontSize: 15, lineHeight: 20, fontWeight: "600", numberOfLines: 1, color: T.foreground }}>
						{props.title ?? "价税分离"}
					</Text>
					<Text style={{ ...NUM, fontSize: 11, lineHeight: 15, color: T.muted, numberOfLines: 1 }}>
						{`${mode === "invent" ? "含税价" : "不含税价"} ${currency}${moneyText(props.amount)} · 税率 ${rateText}`}
					</Text>
				</View>
			</View>

			{/* 主行：税额 */}
			<View style={{ paddingHorizontal: 16, paddingTop: 12 }}>
				<View
					style={{
						borderRadius: 14,
						paddingHorizontal: 14,
						paddingVertical: 12,
						backgroundColor: T.accentSoft,
					}}
				>
					<Text style={{ fontSize: 11, lineHeight: 15, color: T.accentSoftFg }}>税额</Text>
					<View style={{ flexDirection: "row", alignItems: "baseline", gap: 4 }}>
						<Text style={{ fontSize: 15, lineHeight: 20, color: T.accentSoftFg }}>{currency}</Text>
						<Text style={{ ...NUM, fontSize: 34, lineHeight: 40, fontWeight: "700", color: T.accentSoftFg }}>
							{r ? moneyText(r.tax) : "—"}
						</Text>
					</View>
				</View>
			</View>

			{/* 明细：不含税 / 含税 */}
			<View style={{ paddingHorizontal: 16, paddingTop: 12, gap: 6 }}>
				<View style={{ flexDirection: "row", gap: 8 }}>
					<View style={{ flex: 1, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 9, backgroundColor: T.surfaceSecondary }}>
						<Text style={{ fontSize: 11, lineHeight: 15, color: T.muted }}>不含税价</Text>
						<Text style={{ ...NUM, fontSize: 17, lineHeight: 22, fontWeight: "700", color: T.foreground }}>
							{`${currency}${r ? moneyText(r.net) : "—"}`}
						</Text>
					</View>
					<View style={{ flex: 1, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 9, backgroundColor: T.surfaceSecondary }}>
						<Text style={{ fontSize: 11, lineHeight: 15, color: T.muted }}>含税价</Text>
						<Text style={{ ...NUM, fontSize: 17, lineHeight: 22, fontWeight: "700", color: T.foreground }}>
							{`${currency}${r ? moneyText(r.gross) : "—"}`}
						</Text>
					</View>
				</View>
			</View>

			{/* 脚：口径说明 */}
			<If when={!!props.note} else={<View style={{ height: 16 }} />}>
				<View style={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: 16 }}>
					<View style={{ height: 1, marginBottom: 10, backgroundColor: T.surfaceSeparator }} />
					<View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
						<Icons name="receipt-text" size={11} color={T.muted} />
						<Text style={{ fontSize: 11, lineHeight: 15, color: T.muted, flex: 1, minWidth: 0, numberOfLines: 2 }}>
							{props.note}
						</Text>
					</View>
				</View>
			</If>
		</View>
	);
}
