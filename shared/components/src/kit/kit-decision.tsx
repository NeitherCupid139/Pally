// DecisionCard —— 决策卡：候选权重条 + 结论高亮。
//
// 数据由调用方给（任务结果里的 ```decision 围栏，见 `shared/ui/src/card-directive.ts`）：
// 候选、权重与结论是模型自己的回答（生成型内容，同对比先例）；**占比不进围栏**
// ——由本组件在渲染时按权重确定性归一，模型不写百分比（同统计图先例）。

import { Text, View, type TextStyle, type ViewStyle } from "nsgo";
import { Icons } from "../Icons";
import { T } from "./kit";
import { isMediumWidget, widgetFrameStyle, type WidgetSizeInput } from "./kit-widget";

export interface DecisionOption {
	/** 候选名（「上山」）。 */
	label: string;
	/** 权重（> 0；要么全部写、要么全部不写——解析层保证）。 */
	weight?: number;
}

export interface DecisionCardProps {
	/** 决策主题（「周末去哪」）。 */
	title?: string;
	/** 候选 2–6 个（解析层保证）。 */
	options: DecisionOption[];
	/** 选中的候选，必须与某个 label 完全一致（解析层保证）。 */
	chosen: string;
	/** 一句话理由。 */
	reason?: string;
	/** 脚注备注。 */
	note?: string;
	/** 卡片尺寸：small（300×300）/ medium（600×300）。 */
	size?: WidgetSizeInput;
	width?: number;
	testID?: string;
}

const CARD: ViewStyle = {
	width: 336,
	maxWidth: "100%",
	borderRadius: 24,
	overflow: "hidden",
};

const NUM: TextStyle = {
	fontVariant: ["tabular-nums"],
};

/** 占比推算（纯函数，复制文本与测试共用）：weight 要么全有要么全无，
 *  全无时等权；返回 0–100 的百分比（1 位小数，各项和可能差 0.1）。 */
export function decisionShares(options: DecisionOption[]): { label: string; share: number }[] {
	const weighted = options.every((option) => option.weight !== undefined);
	const sum = weighted
		? options.reduce((n, option) => n + (option.weight ?? 0), 0)
		: options.length;
	if (sum <= 0) return options.map((option) => ({ label: option.label, share: 0 }));
	return options.map((option) => ({
		label: option.label,
		share: Math.round(((weighted ? option.weight! : 1) / sum) * 1000) / 10,
	}));
}

export function DecisionCard(props: DecisionCardProps) {
	const shares = decisionShares(props.options);
	return (
		<View
			testID={props.testID ?? "decision-card"}
			role="group"
			accessibilityLabel={`决策 ${props.title ?? ""}，选了 ${props.chosen}，共 ${props.options.length} 个候选`}
			style={{
				...CARD,
				...widgetFrameStyle(props.size, props.width),
				backgroundColor: T.surface,
				boxShadow:
					"0 0 0 1px rgba(0,0,0,0.04), 0 8px 32px -4px rgba(0,0,0,0.06), 0 1px 3px 0 rgba(0,0,0,0.04)",
			}}
		>
			{/* 头：主题 + 候选数角标 */}
			<View style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 16, paddingTop: 16, paddingBottom: 4 }}>
				<View style={{ width: 34, height: 34, borderRadius: 11, alignItems: "center", justifyContent: "center", backgroundColor: T.accentSoft }}>
					<Icons name="dices" size={18} color={T.accentSoftFg} />
				</View>
				<View style={{ flex: 1, minWidth: 0 }}>
					<Text style={{ fontSize: 15, lineHeight: 20, fontWeight: "600", numberOfLines: 1, color: T.foreground }}>
						{props.title ?? "帮你决定"}
					</Text>
				</View>
				<View style={{ paddingHorizontal: 9, paddingVertical: 4, borderRadius: 999, backgroundColor: T.accentSoft, flexShrink: 0 }}>
					<Text style={{ fontSize: 11, lineHeight: 15, fontWeight: "600", fontVariant: ["tabular-nums"], color: T.accentSoftFg }}>
						{`${props.options.length} 个候选`}
					</Text>
				</View>
			</View>

			{/* 结论：高亮块 + 已选角标 + 理由 */}
			<View
				style={{
					marginHorizontal: 12,
					marginTop: 10,
					paddingHorizontal: 12,
					paddingVertical: 10,
					borderRadius: 12,
					backgroundColor: T.accentSoft,
					gap: 3,
				}}
			>
				<View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
					<View style={{ paddingHorizontal: 7, paddingVertical: 2, borderRadius: 999, backgroundColor: T.accent, flexShrink: 0 }}>
						<Text style={{ fontSize: 10.5, lineHeight: 14, fontWeight: "700", color: T.accentFg }}>已选</Text>
					</View>
					<Text style={{ fontSize: 15, lineHeight: 20, fontWeight: "700", color: T.foreground, flex: 1, minWidth: 0, numberOfLines: 1 }}>
						{props.chosen}
					</Text>
				</View>
				<If when={!!props.reason}>
					<Text style={{ fontSize: 12, lineHeight: 17, color: T.accentSoftFg }}>{props.reason}</Text>
				</If>
			</View>

			{/* 候选：标签 → 占比条（按权重归一）→ 百分比 */}
			<View style={{ paddingHorizontal: 16, paddingTop: 12, gap: 8 }}>
				{shares.map((item) => {
					const isChosen = item.label === props.chosen;
					return (
						<View style={{ gap: 4 }}>
							<View style={{ flexDirection: "row", alignItems: "baseline", gap: 8 }}>
								<Text
									style={{
										fontSize: 12.5,
										lineHeight: 17,
										fontWeight: isChosen ? "700" : "600",
										color: isChosen ? T.accentSoftFg : T.foreground,
										flexShrink: 1,
										minWidth: 0,
										numberOfLines: 1,
										flex: 1,
									}}
								>
									{item.label}
								</Text>
								<Text style={{ ...NUM, fontSize: 12.5, lineHeight: 17, fontWeight: "700", color: T.foreground, flexShrink: 0 }}>
									{`${item.share}%`}
								</Text>
							</View>
							<View style={{ height: 8, borderRadius: 999, backgroundColor: T.surfaceSecondary, overflow: "hidden" }}>
								<View
									style={{
										width: `${Math.max(0, Math.min(100, item.share))}%`,
										height: "100%",
										borderRadius: 999,
										backgroundColor: isChosen ? T.accent : T.separatorTertiary,
									}}
								/>
							</View>
						</View>
					);
				})}
			</View>

			{/* 脚：口径说明 */}
			<If when={!!props.note} else={<View style={{ height: 16 }} />}>
				<View style={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: 16 }}>
					<View style={{ height: 1, marginBottom: 10, backgroundColor: T.surfaceSeparator }} />
					<View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
						<Icons name="dices" size={11} color={T.muted} />
						<Text style={{ fontSize: 11, lineHeight: 15, color: T.muted, flex: 1, minWidth: 0, numberOfLines: 1 }}>
							{props.note}
						</Text>
					</View>
				</View>
			</If>
		</View>
	);
}
