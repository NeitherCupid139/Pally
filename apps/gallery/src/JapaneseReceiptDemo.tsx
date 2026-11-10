// 画廊里的消费账单卡活示例。

import { Text, View, signal } from "nsh";
import { SpendReceipt, type RcBillDay } from "../../../shared/components/src/kit/kit-receipt";
import { color } from "../../../shared/components/src/kit/tokens";

/** 演示用的三天消费账单，仅作画廊演示；合计 / 对比结语 / 条码由组件算出。 */
const DAYS: RcBillDay[] = [
	{
		tab: "今天",
		date: "2026年11月07日",
		weekday: "土",
		billNo: "20261107000113",
		items: [
			{ label: "早餐 · 便利店", price: 18 },
			{ label: "午餐 · 食堂", price: 42 },
			{ label: "咖啡", price: 26 },
			{ label: "晚餐 · 超市", price: 83 },
			{ label: "地铁", price: 12 },
		],
		prevTotal: 191,
		prevLabel: "昨天",
	},
	{
		tab: "昨天",
		date: "2026年11月06日",
		weekday: "金",
		billNo: "20261106000191",
		items: [
			{ label: "早餐 · 便利店", price: 32 },
			{ label: "午餐 · 外卖", price: 45 },
			{ label: "咖啡", price: 28 },
			{ label: "晚餐 · 超市", price: 86 },
		],
		prevTotal: 214,
		prevLabel: "前天",
	},
	{
		tab: "前天",
		date: "2026年11月05日",
		weekday: "木",
		billNo: "20261105000214",
		items: [
			{ label: "早餐 · 便利店", price: 28 },
			{ label: "午餐 · 外卖", price: 52 },
			{ label: "咖啡", price: 30 },
			{ label: "晚餐 · 餐厅", price: 104 },
		],
		prevTotal: 188,
		prevLabel: "大前天",
	},
];

export function JapaneseReceiptDemo() {
	const picked = signal(0);
	return (
		<View style={{ gap: 12, alignSelf: "flex-start" }}>
			<SpendReceipt
				days={DAYS}
				onSelect={(i) => picked.set(i)}
				width={420}
				testID="japanese-receipt-bill"
			/>
			<Text style={{ fontSize: 12, color: color.mutedForeground }}>
				{`当前：${DAYS[picked()].date} · ${DAYS[picked()].items.length} 笔支出`}
			</Text>
		</View>
	);
}
