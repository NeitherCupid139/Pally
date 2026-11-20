// 画廊里的快递卡活示例。示例轨迹只放在画廊（开发用、不进生产路径）；
// 主 app 的卡片数据来自任务结果里的 ```parcel 围栏（shared/ui/src/card-directive.ts）。

import { View } from "nsh";
import { ParcelCard, type ParcelEvent } from "../../../shared/components/src/kit/kit-parcel";
import { CardSizes } from "./card-size";

const SF_EVENTS: ParcelEvent[] = [
	{ time: "今天 09:12", text: "快件已到达【上海虹桥集散中心】，正发往上海静安营业部", place: "上海" },
	{ time: "今天 04:38", text: "快件已从【杭州萧山中转场】发出，下一站上海", place: "杭州" },
	{ time: "昨天 21:40", text: "顺丰速运已收取快件，完成称重与安检扫描", place: "杭州" },
];

const JD_EVENTS: ParcelEvent[] = [
	{ time: "今天 14:25", text: "京东快递员【陈师傅】正在为您派件，请留意来电", place: "北京朝阳" },
	{ time: "今天 07:10", text: "快件已到达【北京望京营业部】，完成分拣扫描", place: "北京" },
	{ time: "昨天 23:05", text: "快件已由【北京通州亚洲一号分拣中心】发往望京站", place: "北京" },
];

export function ParcelCardDemo() {
	return (
		<View style={{ gap: 28 }}>
			<CardSizes
				title="顺丰速运 · 运输中"
				render={(size) => (
					<ParcelCard
						size={size}
						carrier="顺丰速运"
						tracking="SF1234567890"
						status="运输中"
						eta="明天 18:00 前"
						from="杭州"
						to="上海"
						events={SF_EVENTS}
						testID={size === "small" ? "parcel-card" : "parcel-card-medium"}
					/>
				)}
			/>
			<CardSizes
				title="京东物流 · 派送中"
				render={(size) => (
					<ParcelCard
						size={size}
						carrier="京东物流"
						tracking="JDVA2094817562"
						status="派送中"
						eta="今天 16:30 前"
						from="通州"
						to="朝阳"
						events={JD_EVENTS}
						testID={size === "small" ? "parcel-card-delivering" : "parcel-card-delivering-medium"}
					/>
				)}
			/>
		</View>
	);
}
