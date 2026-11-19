// 画廊里的 ChoiceCard 活示例：统一展示「推荐 + 备选抽屉」与「平铺选项 + 多题步进」两种形态。

import { Text, View } from "nsh";
import { Chip } from "../../../shared/components/src/kit/kit-display";
import {
	ChoiceCard,
	type ChoiceQuestion,
	type ChoiceRecommendation,
} from "../../../shared/components/src/kit/kit-choice-card";

const RECOMMENDATION_OPTIONS: ChoiceRecommendation[] = [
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

const DEMO_QUESTIONS: ChoiceQuestion[] = [
	{
		q: "首批要上几种口味？",
		type: "radio",
		options: ["三种（核心线）", "五种（全系列）", "只做一款招牌"],
	},
	{
		q: "要备哪些配料？",
		type: "check",
		options: ["巧克力豆", "华夫脆", "彩糖粒"],
	},
	{
		q: "先进哪个渠道？",
		type: "radio",
		options: ["餐车", "商超冷柜", "冰淇淋店"],
	},
];

export function ChoiceCardDemo() {
	return (
		<View style={{ alignItems: "flex-start", gap: 20 }}>
			<ChoiceCard
				title="要我下这张补货单吗？"
				options={RECOMMENDATION_OPTIONS}
				testID="choice-card-recommendation"
			/>
			<ChoiceCard questions={DEMO_QUESTIONS} testID="choice-card-questions" />
			<ChoiceCard
				title="要我下这张补货单吗？"
				options={RECOMMENDATION_OPTIONS}
				width={520}
				maxWidth={560}
				testID="choice-card-wide"
			/>
		</View>
	);
}
