// 画廊里的 PlanStampCard 活示例：三档会员套餐卡（Free / Plus / Pro）并排展示 + 月付/年付切换与点击选中交互。

import { Text, View, signal, windowSize } from "nsh";
import { Tabs } from "../../../shared/components/src/kit/kit-navigation";
import { T } from "../../../shared/components/src/kit/kit";
import {
	PlanStampCard,
	type PlanStampTier,
	type PlanStampTierId,
} from "../../../shared/components/src/kit/kit-plan-stamp";

const DEMO_TIERS: PlanStampTier[] = [
	{
		id: "free",
		title: "Free",
		monthlyPrice: 0,
		yearlyPrice: 0,
		annualEquivalentMonthlyPrice: 0,
		subtitle: "上手即用的免费助理：提醒、便签与日常问答",
		featuresIntro: "免费包含：",
		features: [
			"每日有限次数的智能问答",
			"基础提醒与便签整理",
			"本地优先，数据默认不出本机",
			"单设备使用，无需信用卡",
		],
		callouts: [
			{ pos: "tl", label: "每日智能问答", detail: "日常查资料、写文案随问随答" },
			{ pos: "bl", label: "本地优先隐私", detail: "密钥与正文默认不出本机" },
			{ pos: "tr", label: "提醒与便签整理", detail: "随手记事自动归类不遗漏" },
			{ pos: "br", label: "零门槛免费上手", detail: "无需绑卡，打开即可开始" },
		],
	},
	{
		id: "plus",
		title: "Plus",
		monthlyPrice: 5,
		yearlyPrice: 50,
		annualEquivalentMonthlyPrice: 4,
		subtitle: "轻量日常：语音速记、日程规划与待办自动跟进",
		featuresIntro: "Free 中的所有内容，以及：",
		features: [
			"5x 智能体使用量",
			"语音速记与流畅对话",
			"基础日历行程与待办事项自动规划",
			"跨设备同步与离线模式",
		],
		callouts: [
			{ pos: "tl", label: "5 倍智能体用量", detail: "高频对话与工具调用更从容" },
			{ pos: "bl", label: "语音速记 & 对话", detail: "开口即记，自动转成清晰待办" },
			{ pos: "tr", label: "日程与待办规划", detail: "结合日历自动排期与提醒" },
			{ pos: "br", label: "跨设备同步可用", detail: "桌面与移动端无缝接力" },
		],
	},
	{
		id: "pro",
		title: "Pro",
		badge: "为你推荐",
		recommended: true,
		monthlyPrice: 15,
		yearlyPrice: 150,
		annualEquivalentMonthlyPrice: 12,
		subtitle: "全能型日常与办公管家，深度邮件决策、日程调解与主动汇总",
		featuresIntro: "Plus 中的所有内容，以及：",
		features: [
			"20x 智能体使用量",
			"最新旗舰大模型接入",
			"深度解析未读邮件并智能草稿拟写",
			"智能冲突日程调解与会议出行建议",
			"后台任务静默排队与本地审计跟踪",
		],
		callouts: [
			{ pos: "tl", label: "20 倍超大用量", detail: "重度办公与长任务不限速" },
			{ pos: "bl", label: "最新旗舰大模型", detail: "深度推理与复杂任务更稳准" },
			{ pos: "tr", label: "深度邮件与草稿", detail: "自动提炼重点并起草回复" },
			{ pos: "br", label: "日程调解 · 静默后台", detail: "多任务后台排队并全程可审计" },
		],
	},
];

export function PlanStampCardDemo() {
	const billingInterval = signal<"monthly" | "yearly">("monthly");
	const selected = signal<PlanStampTierId>("pro");

	const activeTier = () => DEMO_TIERS.find((t) => t.id === selected()) ?? DEMO_TIERS[2]!;
	const activePrice = () =>
		billingInterval() === "monthly" ? activeTier().monthlyPrice : activeTier().yearlyPrice;

	return (
		<View style={{ width: "100%", maxWidth: 880, gap: 16 }}>
			<View
				style={{
					flexDirection: "row",
					alignItems: "center",
					justifyContent: "space-between",
					flexWrap: "wrap",
					gap: 12,
				}}
			>
				<Text style={{ fontSize: 13, color: T.muted }}>
					{`当前选中：${activeTier().title} · US$${activePrice()}/${billingInterval() === "monthly" ? "月" : "年"}`}
				</Text>
				<Tabs
					size="sm"
					tabs={["每月", "年度 · 省 2 个月"]}
					active={() => (billingInterval() === "monthly" ? 0 : 1)}
					onChange={(idx) => billingInterval.set(idx === 0 ? "monthly" : "yearly")}
				/>
			</View>

			<View
				style={{
					display: "grid",
					gridTemplateColumns: windowSize().width >= 760 ? "repeat(3, 1fr)" : "1fr",
					gap: 14,
				}}
			>
				{DEMO_TIERS.map((tier) => (
					<PlanStampCard
						tier={tier}
						billingInterval={billingInterval}
						selected={() => selected() === tier.id}
						current={() => tier.id === "free"}
						onPress={() => selected.set(tier.id)}
					/>
				))}
			</View>
		</View>
	);
}
