// 画廊里的日式小票活示例。
//
// 组件本体在 `shared/components/src/kit/kit-receipt.tsx`；示例数据只在这里
// （开发用、不进生产路径），组件本身只负责渲染。

import { View } from "nsh";
import { JapaneseReceipt, type RcData } from "../../../shared/components/src/kit/kit-receipt";

const DATA: RcData = {
	store: "さくら商店",
	tagline: "TOKYO · SHIBUYA",
	address: "東京都渋谷区神南1-23-4",
	tel: "TEL 03-1234-5678",
	datetime: "2026年11月06日(金) 19:42",
	regNo: "レジNo. 02   責No. 118   係：山田",
	items: [
		{ name: "おにぎり（鮭）", price: 148 },
		{ name: "のむヨーグルト", price: 178 },
		{ name: "ふわふわシフォン", price: 298 },
		{ name: "深煎りコーヒー", price: 230 },
		{ name: "百年の孤独（お湯割）", price: 1280 },
	],
	tax: [
		{ label: "10%対象", amount: 1280, rate: 0.1, tax: 128 },
		{ label: "8%対象（軽）", amount: 854, rate: 0.08, tax: 68 },
	],
	paid: 10000,
	message: "ありがとうございました。\nまたのご来店をお待ちしております。",
	barcode: "4901234567894",
};

export function JapaneseReceiptDemo() {
	return (
		<View
			style={{
				alignSelf: "flex-start",
				paddingTop: 48,
				paddingBottom: 48,
				paddingHorizontal: 32,
				borderRadius: 24,
				backgroundImage: "radial-gradient(circle, #3a3f4a, #23262d 70%)",
			}}
		>
			<JapaneseReceipt data={DATA} testID="japanese-receipt" />
		</View>
	);
}
