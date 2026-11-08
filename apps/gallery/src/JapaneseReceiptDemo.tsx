// 画廊里的消费账单小票活示例。
//
// 组件本体在 `shared/components/src/kit/kit-receipt.tsx` 的 `SpendReceipt`：
// 数据契约与 WeatherCard 同构——日期切换在小票自己的标签条里（胶囊滑动），
// 换一天整票重印：商品行像热敏打印头一样逐行错峰进纸，合计与结语接续，
// 纸张高度随行数补间；纸感、锯齿撕边、点线引导、等宽打印字与条码保留。
// 示例数据只在这里（开发用、不进生产路径），组件本身只负责算与渲染。
//
// 票面放在固定的浅色台面上，深色外观下也不会垫一块黑底。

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

/** 票面台面：固定浅色（纸 / 桌面），铺满示例区，不随外观变黑。 */
const STAGE = {
	alignSelf: "stretch",
	alignItems: "center",
	paddingVertical: 56,
	paddingHorizontal: 32,
	borderRadius: 28,
	backgroundImage: "linear-gradient(150deg, #f8f4ea, #e8e0d0)",
	boxShadow: "0 1px 0 rgba(255,255,255,0.7), 0 18px 40px -24px rgba(60,45,20,0.5)",
} as const;

export function JapaneseReceiptDemo() {
	const picked = signal(0);
	return (
		<View style={{ gap: 12, alignSelf: "stretch" }}>
			<View style={STAGE}>
				<SpendReceipt days={DAYS} onSelect={(i) => picked.set(i)} testID="japanese-receipt-bill" />
			</View>
			<Text style={{ fontSize: 12, color: color.mutedForeground }}>
				{`当前：${DAYS[picked()].date} · ${DAYS[picked()].items.length} 笔支出`}
			</Text>
		</View>
	);
}
