// 画廊里的购物车卡活示例。示例商品只放在画廊（开发用、不进生产路径）；
// 主 app 的卡片数据来自任务结果里的 ```cart 围栏（shared/ui/src/card-directive.ts）。

import { View } from "nsh";
import { CartCard } from "../../../shared/components/src/kit/kit-cart";

export function CartCardDemo() {
	return (
		<View style={{ alignSelf: "flex-start" }}>
			<CartCard
				merchant="星巴克"
				items={[
					{ name: "燕麦拿铁", qty: 2, price: 32, note: "大杯 / 少冰" },
					{ name: "可颂", qty: 1, price: 18 },
					{ name: "随行杯", qty: 1, price: 129, note: "350ml / 雾蓝" },
				]}
				subtotal={211}
				shipping={0}
				discount={20}
				total={191}
				testID="cart-card"
			/>
		</View>
	);
}
