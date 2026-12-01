// ScorecardCard —— 评分卡：打分表，总分与占比由界面推算。
//
// 数据由调用方给（任务结果里的 ```scorecard 围栏，见 `shared/ui/src/card-directive.ts`）：
// 各项得分是模型 / 用户的评估结论（生成型内容，同决策先例）；**总分与百分比
// 不进围栏**——由本组件在渲染时确定性推算。max 要么全部给、要么全部不给
// （缺省 5 分制），混着写说明口径没对齐，解析层拒绝。

import { Text, View, type TextStyle, type ViewStyle } from "nsgo";
import { Icons } from "../Icons";
import { T } from "./kit";
import { isMediumWidget, widgetFrameStyle, type WidgetSizeInput } from "./kit-widget";

export interface ScorecardItem {
	/** 评分项（「沟通表达」）。 */
	label: string;
	/** 得分（0..max）。 */
	score: number;
	/** 满分（缺省 5；要么全给要么全不给）。 */
	max?: number;
}

export interface ScorecardCardProps {
	/** 评估主题（「候选人评估」）。 */
	title?: string;
	/** 评分项 1–10 个（解析层保证）。 */
	items: ScorecardItem[];
	/** 一句话总结论。 */
	verdict?: string;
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

/** 总分与百分比推算（纯函数，复制文本与测试共用）：
 *  max 缺省按 5；percent 0–100 保留 1 位小数，全 0 满分时给 0。 */
export function scorecardTotals(items: ScorecardItem[]): { score: number; max: number; percent: number } {
	const score = items.reduce((n, item) => n + item.score, 0);
	const max = items.reduce((n, item) => n + (item.max ?? 5), 0);
	const percent = max > 0 ? Math.round((score / max) * 1000) / 10 : 0;
	return { score, max, percent };
}

export function ScorecardCard(props: ScorecardCardProps) {
	const totals = scorecardTotals(props.items);
	const fmt = (n: number) => (Number.isInteger(n) ? String(n) : String(Math.round(n * 10) / 10));
	return (
		<View
			testID={props.testID ?? "scorecard-card"}
			role="group"
			accessibilityLabel={`评分 ${props.title ?? ""}，${props.items.length} 项，合计 ${fmt(totals.score)} / ${fmt(totals.max)}`}
			style={{
				...CARD,
				...widgetFrameStyle(props.size, props.width),
				backgroundColor: T.surface,
				boxShadow:
					"0 0 0 1px rgba(0,0,0,0.04), 0 8px 32px -4px rgba(0,0,0,0.06), 0 1px 3px 0 rgba(0,0,0,0.04)",
			}}
		>
			{/* 头：主题 + 总分角标（界面推算，模型不写） */}
			<View style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 16, paddingTop: 16, paddingBottom: 4 }}>
				<View style={{ width: 34, height: 34, borderRadius: 11, alignItems: "center", justifyContent: "center", backgroundColor: T.accentSoft }}>
					<Icons name="clipboard-list" size={18} color={T.accentSoftFg} />
				</View>
				<View style={{ flex: 1, minWidth: 0 }}>
					<Text style={{ fontSize: 15, lineHeight: 20, fontWeight: "600", numberOfLines: 1, color: T.foreground }}>
						{props.title ?? "评分表"}
					</Text>
					<Text style={{ fontSize: 11, lineHeight: 15, color: T.muted, numberOfLines: 1 }}>
						{`${props.items.length} 项 · 按各项满分合计`}
					</Text>
				</View>
				<View style={{ paddingHorizontal: 9, paddingVertical: 4, borderRadius: 999, backgroundColor: T.accentSoft, flexShrink: 0 }}>
					<Text style={{ ...NUM, fontSize: 11, lineHeight: 15, fontWeight: "600", color: T.accentSoftFg }}>
						{`${fmt(totals.score)} / ${fmt(totals.max)}`}
					</Text>
				</View>
			</View>

			{/* 总占比条 + 百分比 */}
			<View style={{ paddingHorizontal: 16, paddingTop: 10, gap: 4 }}>
				<View style={{ flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", gap: 8 }}>
					<Text style={{ fontSize: 11.5, lineHeight: 16, color: T.muted }}>总分</Text>
					<Text style={{ ...NUM, fontSize: 12.5, lineHeight: 17, fontWeight: "700", color: T.foreground }}>
						{`${totals.percent}%`}
					</Text>
				</View>
				<View style={{ height: 8, borderRadius: 999, backgroundColor: T.surfaceSecondary, overflow: "hidden" }}>
					<View
						style={{
							width: `${Math.max(0, Math.min(100, totals.percent))}%`,
							height: "100%",
							borderRadius: 999,
							backgroundColor: T.accent,
						}}
					/>
				</View>
			</View>

			{/* 评分项：标签 → 得分/满分 → 单项条（按 score/max） */}
			<View style={{ paddingHorizontal: 16, paddingTop: 12, gap: 8 }}>
				{props.items.map((item) => {
					const max = item.max ?? 5;
					const percent = max > 0 ? Math.max(0, Math.min(100, (item.score / max) * 100)) : 0;
					return (
						<View style={{ gap: 4 }}>
							<View style={{ flexDirection: "row", alignItems: "baseline", gap: 8 }}>
								<Text style={{ fontSize: 12.5, lineHeight: 17, fontWeight: "600", color: T.foreground, flexShrink: 1, minWidth: 0, numberOfLines: 1, flex: 1 }}>
									{item.label}
								</Text>
								<Text style={{ ...NUM, fontSize: 12, lineHeight: 16, fontWeight: "700", color: T.accentSoftFg, flexShrink: 0 }}>
									{`${fmt(item.score)} / ${fmt(max)}`}
								</Text>
							</View>
							<View style={{ height: 6, borderRadius: 999, backgroundColor: T.surfaceSecondary, overflow: "hidden" }}>
								<View
									style={{
										width: `${percent}%`,
										height: "100%",
										borderRadius: 999,
										backgroundColor: T.separatorTertiary,
									}}
								/>
							</View>
						</View>
					);
				})}
			</View>

			<If when={!!props.verdict}>
				<View style={{ paddingHorizontal: 16, paddingTop: 12 }}>
					<View style={{ paddingHorizontal: 12, paddingVertical: 10, borderRadius: 12, backgroundColor: T.accentSoft, gap: 3 }}>
						<View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
							<View style={{ paddingHorizontal: 7, paddingVertical: 2, borderRadius: 999, backgroundColor: T.accent, flexShrink: 0 }}>
								<Text style={{ fontSize: 10.5, lineHeight: 14, fontWeight: "700", color: T.accentFg }}>结论</Text>
							</View>
							<Text style={{ fontSize: 12.5, lineHeight: 18, fontWeight: "600", color: T.foreground, flex: 1, minWidth: 0, numberOfLines: 2 }}>
								{props.verdict}
							</Text>
						</View>
					</View>
				</View>
			</If>

			{/* 脚：口径说明 */}
			<If when={!!props.note} else={<View style={{ height: 16 }} />}>
				<View style={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: 16 }}>
					<View style={{ height: 1, marginBottom: 10, backgroundColor: T.surfaceSeparator }} />
					<View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
						<Icons name="clipboard-list" size={11} color={T.muted} />
						<Text style={{ fontSize: 11, lineHeight: 15, color: T.muted, flex: 1, minWidth: 0, numberOfLines: 1 }}>
							{props.note}
						</Text>
					</View>
				</View>
			</If>
		</View>
	);
}
