// CartCard —— 购物车卡：商家 / 商品行 / 小计与合计。
//
// 数据由调用方给（任务结果里的 ```cart 围栏，见 `shared/ui/src/card-directive.ts`）：
// 组件只渲染，不做结算、不改单。行金额 = `qty × price` 的显示算术；合计以调用方
// 给的 `total` 为准（商家可能有满减 / 税费，不能由 UI 猜）。颜色走 kit 令牌。

import { Scroll, Text, View, type TextStyle, type ViewStyle } from "nsh";
import { Icons } from "../Icons";
import { T } from "./kit";

/** 购物车里的一行。 */
export interface CartItem {
	/** 商品名。 */
	name: string;
	/** 数量（> 0）。 */
	qty: number;
	/** 单价。 */
	price: number;
	/** 规格 / 备注（大杯 / 少冰…）。 */
	note?: string;
}

export interface CartCardProps {
	/** 商家名；缺省显示「购物车」。 */
	merchant?: string;
	/** 货币符号，默认 ¥。 */
	currency?: string;
	/** 商品行，至少一条。 */
	items: CartItem[];
	/** 小计；缺省按各行金额求和（仅显示）。 */
	subtotal?: number;
	/** 运费；0 显示「免运费」。 */
	shipping?: number;
	/** 优惠金额（正数，从合计里减掉）。 */
	discount?: number;
	/** 应付合计（商家结算页的真实金额）。 */
	total: number;
	width?: number;
	testID?: string;
}

const CARD: ViewStyle = {
	width: 336,
	maxWidth: "100%",
	borderRadius: 24,
	overflow: "hidden",
};

const HEADER: ViewStyle = {
	flexDirection: "row",
	alignItems: "center",
	gap: 10,
	paddingHorizontal: 16,
	paddingTop: 16,
	paddingBottom: 12,
};

const ICON_TILE: ViewStyle = {
	width: 34,
	height: 34,
	borderRadius: 11,
	alignItems: "center",
	justifyContent: "center",
};

const MERCHANT: TextStyle = {
	fontSize: 15,
	lineHeight: 20,
	fontWeight: "600",
	numberOfLines: 1,
};

const COUNT: TextStyle = { fontSize: 11.5, lineHeight: 16, numberOfLines: 1 };

const ITEM_NAME: TextStyle = { fontSize: 13.5, lineHeight: 19, fontWeight: "500", numberOfLines: 2 };
const ITEM_NOTE: TextStyle = { fontSize: 11.5, lineHeight: 16, numberOfLines: 1 };
const ITEM_META: TextStyle = {
	fontSize: 11.5,
	lineHeight: 16,
	fontVariant: ["tabular-nums"],
};
const ITEM_AMOUNT: TextStyle = {
	fontSize: 13.5,
	lineHeight: 19,
	fontWeight: "600",
	fontVariant: ["tabular-nums"],
	flexShrink: 0,
};

const SUM_ROW: ViewStyle = {
	flexDirection: "row",
	alignItems: "baseline",
	justifyContent: "space-between",
	gap: 12,
};

const SUM_LABEL: TextStyle = { fontSize: 12, lineHeight: 17 };
const SUM_VALUE: TextStyle = { fontSize: 12.5, lineHeight: 17, fontWeight: "500", fontVariant: ["tabular-nums"] };
const TOTAL_LABEL: TextStyle = { fontSize: 13, lineHeight: 20, fontWeight: "600" };
const TOTAL_VALUE: TextStyle = { fontSize: 21, lineHeight: 28, fontWeight: "600", fontVariant: ["tabular-nums"] };

/** 金额显示：整数不带小数，其余保留两位；非有限值（直接调用方传错）按 0 处理。 */
function money(currency: string, value: number): string {
	const safe = Number.isFinite(value) ? value : 0;
	const rounded = Math.round(safe * 100) / 100;
	return `${currency}${Number.isInteger(rounded) ? rounded : rounded.toFixed(2)}`;
}

export function CartCard(props: CartCardProps) {
	const currency = props.currency ?? "¥";
	const items = props.items;
	const count = items.reduce((n, item) => n + item.qty, 0);
	const lineTotal = (item: CartItem) => Math.round(item.qty * item.price * 100) / 100;
	const subtotal = props.subtotal ?? items.reduce((sum, item) => sum + lineTotal(item), 0);
	const shipping = props.shipping;
	const discount = props.discount;

	const sumRow = (label: string, value: string, tone?: string) => (
		<View style={SUM_ROW}>
			<Text style={{ ...SUM_LABEL, color: T.muted }}>{label}</Text>
			<Text style={{ ...SUM_VALUE, color: tone ?? T.foreground }}>{value}</Text>
		</View>
	);

	return (
		<View
			testID={props.testID ?? "cart-card"}
			role="group"
			accessibilityLabel={`购物车 ${props.merchant ?? ""} 共 ${count} 件`}
			style={{
				...CARD,
				width: props.width ?? 336,
				backgroundColor: T.surface,
				boxShadow:
					"0 0 0 1px rgba(0,0,0,0.04), 0 8px 32px -4px rgba(0,0,0,0.06), 0 1px 3px 0 rgba(0,0,0,0.04)",
			}}
		>
			<View style={HEADER}>
				<View style={{ ...ICON_TILE, backgroundColor: T.accentSoft }}>
					<Icons name="shopping-bag" size={18} color={T.accentSoftFg} />
				</View>
				<View style={{ flex: 1, minWidth: 0 }}>
					<Text style={{ ...MERCHANT, color: T.foreground }}>{props.merchant ?? "购物车"}</Text>
					<Text style={{ ...COUNT, color: T.muted }}>{`共 ${count} 件`}</Text>
				</View>
			</View>

			<View style={{ height: 1, marginHorizontal: 16, backgroundColor: T.surfaceSeparator }} />

			<If when={items.length === 0}>
				<Text style={{ paddingHorizontal: 16, paddingVertical: 14, fontSize: 12.5, lineHeight: 18, color: T.muted }}>
					购物车是空的
				</Text>
			</If>

			<If when={items.length > 0}>
			<Scroll scrollbar={false} style={{ maxHeight: 248 }} contentStyle={{ paddingHorizontal: 16 }}>
				{items.map((item, index) => (
					<View>
						<View style={{ flexDirection: "row", alignItems: "flex-start", gap: 10, paddingVertical: 11 }}>
							<View style={{ flex: 1, minWidth: 0 }}>
								<Text style={{ ...ITEM_NAME, color: T.foreground }}>{item.name}</Text>
								<If when={!!item.note}>
									<Text style={{ ...ITEM_NOTE, color: T.muted }}>{item.note}</Text>
								</If>
								<Text style={{ ...ITEM_META, color: T.muted }}>
									{`${money(currency, item.price)} × ${item.qty}`}
								</Text>
							</View>
							<Text style={{ ...ITEM_AMOUNT, color: T.foreground }}>{money(currency, lineTotal(item))}</Text>
						</View>
						<If when={index < items.length - 1}>
							<View style={{ height: 1, backgroundColor: T.surfaceSeparator }} />
						</If>
					</View>
				))}
			</Scroll>
			</If>

			<View style={{ height: 1, marginHorizontal: 16, backgroundColor: T.surfaceSeparator }} />

			<View style={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: 16, gap: 6 }}>
				{sumRow("小计", money(currency, subtotal))}
				<If when={shipping !== undefined}>
					{sumRow("运费", shipping === 0 ? "免运费" : money(currency, shipping as number))}
				</If>
				<If when={discount !== undefined && (discount as number) > 0}>
					{sumRow("优惠", `-${money(currency, discount as number)}`, T.successSoftFg)}
				</If>
				<View style={{ height: 1, marginTop: 4, marginBottom: 4, backgroundColor: T.surfaceSeparator }} />
				<View style={SUM_ROW}>
					<Text style={{ ...TOTAL_LABEL, color: T.foreground }}>合计</Text>
					<Text style={{ ...TOTAL_VALUE, color: T.foreground }}>{money(currency, props.total)}</Text>
				</View>
			</View>
		</View>
	);
}
