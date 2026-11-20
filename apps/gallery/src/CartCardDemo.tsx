// 画廊里的购物车卡活示例。示例商品只放在画廊（开发用、不进生产路径）；
// 主 app 的卡片数据来自任务结果里的 ```cart 围栏（shared/ui/src/card-directive.ts）。

import { CartCard } from "../../../shared/components/src/kit/kit-cart";
import { CardSizes } from "./card-size";

export function CartCardDemo() {
	return (
		<CardSizes
			render={(size) => (
				<CartCard
					size={size}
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
					testID={size === "small" ? "cart-card" : "cart-card-medium"}
				/>
			)}
		/>
	);
}
