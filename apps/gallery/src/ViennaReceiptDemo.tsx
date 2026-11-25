// 画廊里的维也纳收据卡活示例（替代旧版消费账单卡）。

import { ViennaReceipt, type VrReceiptData } from "../../../shared/components/src/kit/kit-vienna-receipt";
import { CardSizes } from "./card-size";

/** 画廊演示用的收据数据——维也纳 Neubau Print & Copy 打印店。 */
const DEMO_RECEIPT: VrReceiptData = {
	store: "NEUBAU PRINT & COPY",
	address: "Mustergasse 14, 1070 Vienna",
	website: "neubauprint.example",
	vatNo: "VAT No. ATU87654321",
	receiptNo: "RECEIPT 004182",
	tillNo: "TILL 02",
	date: "14 OCT 2026",
	time: "14:37",
	servedBy: "SERVED BY LENA",
	items: [
		{ qty: 3, name: "POSTER A1 MATT", unitPrice: 18.0, taxMark: "A" },
		{ qty: 40, name: "COLOUR PRINT A3", unitPrice: 1.2, taxMark: "A" },
		{ qty: 1, name: "TRIM TO SIZE", unitPrice: 12.0, taxMark: "A" },
	],
	net: 95.0,
	taxLabel: "VAT A 20%",
	taxAmount: 19.0,
	total: 114.0,
	currency: "EUR",
	payment: {
		method: "DEBIT CARD",
		amount: 114.0,
		cardMask: "**** **** **** 4411",
		mode: "CONTACTLESS",
		authCode: "048213",
		terminal: "20418837",
		status: "APPROVED",
	},
	barcode: "0041 8214 1026 1437",
	footerTitle: "THANK YOU FOR YOUR ORDER",
	footerSub: "Please keep this receipt",
	vatNote: "You reclaim the VAT in the VAT return",
	details: [
		{ label: "Category", value: "Office" },
		{ label: "Paid on", value: "14 Oct 2026" },
		{ label: "Vendor contact", value: "None", style: "dim" },
		{ label: "Project", value: "Kestrel product launch", style: "link" },
		{ label: "Note", value: "Storyboard prints" },
	],
};

export function ViennaReceiptDemo() {
	return (
		<CardSizes
			render={(size) => (
				<ViennaReceipt
					size={size}
					data={DEMO_RECEIPT}
					testID={size === "small" ? "vienna-receipt-demo" : "vienna-receipt-demo-medium"}
				/>
			)}
		/>
	);
}
