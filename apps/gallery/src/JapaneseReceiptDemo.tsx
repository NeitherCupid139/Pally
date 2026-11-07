// 画廊里的日式小票活示例。
//
// 组件本体在 `shared/components/src/kit/kit-receipt.tsx`；示例数据只在这里
// （开发用、不进生产路径），组件本身只负责渲染。
//
// 这张票演示「按日期生成的消费账单」：切日期时商品行、件数、合计、结语与
// 条码都从当天的交易重算，没有一段文案是写死在票面上的。消费账单用
// `font: "mono"` 走等宽字，简体中文不会掉回普通界面字体，金额也保持列对齐。
// 点阵字（DotGothic16）由应用自己持有——NSH 只服务应用根目录下的 `/assets/`——
// 导入后当作 `dotFont` 交给票面，日文票种才有网点字。票面放在固定的浅色台面上，
// 深色外观下也不会垫一块黑底。

import { Text, View, computed, signal } from "nsh";
import { Button } from "nsh/base";
import { JapaneseReceipt, type RcData } from "../../../shared/components/src/kit/kit-receipt";
import { color, radius, space, text } from "../../../shared/components/src/kit/tokens";
import DotGothic16 from "./assets/fonts/DotGothic16-Regular.ttf";

interface Spend {
	label: string;
	price: number;
}

interface SpendDay {
	/** 日期切换按钮的文案。 */
	tab: string;
	date: string;
	weekday: string;
	billNo: string;
	items: Spend[];
	/** 对比基准（前一天）的合计与称呼。 */
	prevTotal: number;
	prevLabel: string;
}

const DAYS: SpendDay[] = [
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

const yen = (n: number): string => `¥${String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ",")}`;

/** 把一天的交易拼成票面数据：商品、件数、合计、对比结语、条码都由数据算。 */
function billOf(day: SpendDay): RcData {
	const total = day.items.reduce((sum, item) => sum + item.price, 0);
	const diff = total - day.prevTotal;
	const compare =
		diff === 0
			? `与${day.prevLabel}持平。`
			: `比${day.prevLabel}${diff < 0 ? "少" : "多"}花了 ${yen(Math.abs(diff))}。`;
	return {
		font: "mono",
		store: "消费账单",
		tagline: "PALLY · 消费汇总",
		address: `${day.date}（${day.weekday}）`,
		tel: `共 ${day.items.length} 笔支出`,
		datetime: "统计区间 00:00 – 23:59",
		regNo: `账单编号 ${day.billNo}`,
		items: day.items.map((item) => ({ name: item.label, price: item.price })),
		tax: [],
		message: `以上是${day.tab}的全部支出。\n${compare}`,
		barcode: `${day.billNo}${String(total).padStart(4, "0")}`,
		labels: { subtotal: "小计", total: "合计" },
	};
}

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
	const active = signal(1);
	const bill = computed(() => billOf(DAYS[active()]));

	return (
		<View
			style={{
				alignItems: "stretch",
				gap: space.x5,
				paddingTop: 32,
				paddingBottom: 48,
				paddingHorizontal: 32,
			}}
		>
			<View style={{ flexDirection: "row", gap: space.x2 }}>
				{DAYS.map((day, index) => (
					<Button
						onPress={() => active.set(index)}
						accessibilityLabel={day.tab}
						selected={active() === index}
						style={{
							height: 32,
							paddingHorizontal: space.x3_5,
							borderWidth: 1,
							borderRadius: radius.full,
							borderColor: active() === index ? color.primary : color.border,
							backgroundColor: active() === index ? color.primary : "transparent",
						}}
						hoverStyle={{ backgroundColor: color.accent }}
					>
						<Text
							style={{
								fontSize: text.sm.size,
								fontWeight: "500",
								color: active() === index ? color.primaryForeground : color.mutedForeground,
							}}
						>
							{day.tab}
						</Text>
					</Button>
				))}
			</View>

			<View style={STAGE}>
				<JapaneseReceipt data={bill} dotFont={DotGothic16} testID="japanese-receipt-bill" />
			</View>
		</View>
	);
}
