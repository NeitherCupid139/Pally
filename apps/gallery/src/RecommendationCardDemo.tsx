// 画廊里的 RecommendationCard 活示例。
//
// 数据只放在画廊（开发用、不进生产路径）：`shared/components/src/kit/kit-recommendation.tsx`
// 的组件只负责渲染，标题、候选与文案都由这里给。正文里的行内小标签是 Kit 的
// `Chip`——组件本身不认这类标签，只把元素原样放进正文区。

import { Text, View } from "nsh";
import { Chip } from "../../../shared/components/src/kit/kit-display";
import {
	RecommendationCard,
	type RecommendationOption,
} from "../../../shared/components/src/kit/kit-recommendation";

const OPTIONS: RecommendationOption[] = [
	{
		key: "cone-king",
		body: (
			<View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 4 }}>
				<Text>从</Text>
				<Chip>Cone King</Chip>
				<Text>补货华夫甜筒，交期</Text>
				<Chip color="success" soft>
					7 天
				</Chip>
			</View>
		),
		short: "Cone King 补货 · 7 天交期",
		cta: "采纳",
	},
	{
		key: "vanilla",
		body: (
			<View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 4 }}>
				<Text>旺季把香草换成</Text>
				<Chip>Vanilla Madagascar</Chip>
			</View>
		),
		short: "换成 Vanilla Madagascar",
		cta: "去配置",
	},
	{
		key: "full-restock",
		body: "退回全量补货：所有 SKU 一起下单。",
		short: "全量补货 · 所有 SKU",
		cta: "采纳全量补货",
	},
];

export function RecommendationCardDemo() {
	return (
		<View style={{ alignItems: "flex-start", gap: 16 }}>
			<RecommendationCard title="要我下这张补货单吗？" options={OPTIONS} testID="recommendation-card" />
			<RecommendationCard
				title="要我下这张补货单吗？"
				options={OPTIONS}
				width={520}
				maxWidth={560}
				testID="recommendation-card-wide"
			/>
		</View>
	);
}
