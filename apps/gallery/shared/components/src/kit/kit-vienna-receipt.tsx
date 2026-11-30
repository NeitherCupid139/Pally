// ViennaReceipt —— 纯白拟物锯齿小票卡：薄适配层，统一由 RecordCard（variant = "receipt"）派生。
// 彻底移除黑底外框与暗黑底卡，改为 Pally 纯白外壳 + 浅灰微凹展台 + 干净纯白锯齿小票 + 矢量条码。

import { RecordCard } from "./kit-record";
import { type WidgetSizeInput } from "./kit-widget";

export interface VrLineItem {
	qty: number;
	name: string;
	unitPrice?: number;
	total?: number;
	taxMark?: string;
}

export interface VrPayment {
	method: string;
	amount: number;
	cardMask?: string;
	mode?: string;
	authCode?: string;
	terminal?: string;
	status?: string;
}

export interface VrDetailItem {
	label: string;
	value: string;
	style?: "normal" | "dim" | "link";
}

export interface VrReceiptData {
	store: string;
	address?: string;
	website?: string;
	vatNo?: string;
	receiptNo: string;
	tillNo?: string;
	date: string;
	time?: string;
	servedBy?: string;
	items: VrLineItem[];
	net: number;
	taxLabel: string;
	taxAmount: number;
	total: number;
	currency: string;
	payment: VrPayment;
	barcode: string;
	footerTitle?: string;
	footerSub?: string;
	vatNote?: string;
	details: VrDetailItem[];
}

function fmtMoney(amount: number, currency: string): string {
	const sym = currency === "EUR" ? "€" : currency === "USD" ? "$" : currency === "CNY" ? "¥" : `${currency} `;
	return `${sym}${amount.toFixed(2)}`;
}

export function ViennaReceipt(props: {
	data: VrReceiptData;
	size?: WidgetSizeInput;
	width?: number;
	testID?: string;
}) {
	const d = props.data;
	const items = d.items.map((it) => {
		const amount = it.total ?? (it.unitPrice !== undefined ? it.unitPrice * it.qty : 0);
		return {
			label: it.qty > 1 ? `${it.name} ×${it.qty}` : it.name,
			value: fmtMoney(amount, d.currency),
			sub: it.unitPrice !== undefined && it.qty > 1 ? `单价 ${fmtMoney(it.unitPrice, d.currency)}` : undefined,
		};
	});

	const details = [
		...d.details.map((it) => ({ label: it.label, value: it.value })),
		...(d.payment.cardMask ? [{ label: d.payment.method, value: d.payment.cardMask }] : []),
	];

	return (
		<RecordCard
			variant="receipt"
			title={d.store}
			subtitle={[`NO.${d.receiptNo}`, d.date, d.time].filter(Boolean).join(" · ")}
			status={d.payment.status ?? "已支付"}
			items={items}
			details={details}
			totalLabel={`合计 (${d.currency})`}
			totalValue={fmtMoney(d.total, d.currency)}
			code={d.barcode}
			note={d.vatNote ?? d.footerSub}
			size={props.size}
			width={props.width}
			testID={props.testID ?? "vienna-receipt"}
		/>
	);
}
