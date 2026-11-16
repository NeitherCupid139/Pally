// 画廊里的快递卡活示例。示例轨迹只放在画廊（开发用、不进生产路径）；
// 主 app 的卡片数据来自任务结果里的 ```parcel 围栏（shared/ui/src/card-directive.ts）。

import { View } from "nsh";
import { ParcelCard, type ParcelEvent } from "../../../shared/components/src/kit/kit-parcel";

const EVENTS: ParcelEvent[] = [
	{ time: "今天 09:12", text: "快件已到达上海转运中心", place: "上海" },
	{ time: "今天 04:38", text: "快件已从杭州中转场发出", place: "杭州" },
	{ time: "昨天 21:40", text: "顺丰速运已收取快件", place: "杭州" },
];

export function ParcelCardDemo() {
	return (
		<View style={{ alignSelf: "flex-start" }}>
			<ParcelCard
				carrier="顺丰速运"
				tracking="SF1234567890"
				status="运输中"
				eta="明天 18:00 前"
				from="杭州"
				to="上海"
				events={EVENTS}
				testID="parcel-card"
			/>
		</View>
	);
}
