// VatCard —— 价税分离卡：含税 ⇄ 不含税互换，由 SwapCard 双向换算原型派生。
//
// 数据由调用方给（任务结果里的 ```vat 围栏，见 `shared/ui/src/card-directive.ts`）：
// 金额 / 税率 / 方向都来自用户原话；**税额与对方金额不进围栏**——本组件在渲染时算。

import { SwapCard } from "./kit-swap";
import type { WidgetSizeInput } from "./kit-widget";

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

function moneyText(n: number): string {
	const r = round2(n);
	const str = Number.isInteger(r) ? String(r) : r.toFixed(2).replace(/0$/, "");
	const [int, dec] = str.split(".");
	const grouped = int.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
	return dec ? `${grouped}.${dec}` : grouped;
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

export function VatCard(props: VatCardProps) {
	const currency = props.currency ?? "¥";
	const mode = props.mode ?? "invent";
	const r = vatReport(props.amount, props.rate, mode);
	const ratePct = props.rate * 100;
	const rateText = `${Number.isInteger(ratePct) ? ratePct : ratePct.toFixed(1)}%`;
	const grossFirst = mode === "invent";

	const grossSide = () => ({
		label: props.title && grossFirst ? `${props.title} · 含税价` : "含税价",
		value: r ? `${currency}${moneyText(r.gross)}` : "—",
		subtitle: `税率 ${rateText} · 含税额 ${currency}${r ? moneyText(r.tax) : "—"}`,
		badge: { code: "含税", symbol: "税", bg: "#E11D48" },
	});

	const netSide = () => ({
		label: props.title && !grossFirst ? `${props.title} · 不含税价` : "不含税价",
		value: r ? `${currency}${moneyText(r.net)}` : "—",
		subtitle: props.note ?? `税额 ${currency}${r ? moneyText(r.tax) : "—"}`,
		badge: { code: "净价", symbol: currency, bg: "#16A34A" },
	});

	return (
		<SwapCard
			testID={props.testID ?? "vat-card"}
			size={props.size}
			width={props.width}
			accessibilityLabel={`${mode === "invent" ? "含税" : "不含税"}价 ${currency}${moneyText(props.amount)}，税率 ${rateText}，税额 ${r ? moneyText(r.tax) : "—"}，不含税 ${r ? moneyText(r.net) : "—"}，含税 ${r ? moneyText(r.gross) : "—"}`}
			from={grossFirst ? grossSide : netSide}
			to={grossFirst ? netSide : grossSide}
		/>
	);
}
