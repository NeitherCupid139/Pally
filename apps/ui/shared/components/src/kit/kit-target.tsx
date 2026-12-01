// TargetCard —— 目标分数卡：期末还想拿多少，剩下的考试要考几分。
//
// 数据由调用方给（任务结果里的 ```target 围栏，见 `shared/ui/src/card-directive.ts`）：
// 目标总分 / 已得分数与权重 / 剩余权重都来自用户原话；**还差多少 / 剩余部分要考
// 多少不进围栏**——本组件在渲染时算，模型不写「期末得考 92」。
//
// 口径：加权总分 = Σ(已得 × 权重) + 剩余分 × 剩余权重（总权重归一到 100）。
// 剩余部分所需分数 = (目标 − 已得加权和) ÷ 剩余权重；所需分数 > 满分即「够不到」，
// 如实标出还差多少分而不是给一个假数字。

import { Text, View, type TextStyle, type ViewStyle } from "nsgo";
import { Icons } from "../Icons";
import { T } from "./kit";
import { isMediumWidget, widgetFrameStyle, type WidgetSizeInput } from "./kit-widget";

export interface TargetItem {
	/** 组成部分名（「期中」「作业」）。 */
	name: string;
	/** 已得分。 */
	score: number;
	/** 该部分权重（与其它项同口径，如 30 / 100 或 0.3）。 */
	weight: number;
}

export interface TargetCardProps {
	/** 标题（「高数」）。 */
	title?: string;
	/** 目标总分（与 score 同口径，百分制就是 90）。 */
	target: number;
	/** 已出分的组成部分。 */
	items: TargetItem[];
	/** 剩余部分的权重（未出分的期末等）。 */
	remainingWeight: number;
	/** 剩余部分的名称（「期末」）。 */
	remainingName?: string;
	/** 满分（缺省 100）。 */
	max?: number;
	/** 脚注备注。 */
	note?: string;
	/** 卡片尺寸：small（300×300）/ medium（600×300）。 */
	size?: WidgetSizeInput;
	width?: number;
	testID?: string;
}

const round1 = (n: number) => Math.round(n * 10) / 10;

export interface TargetReport {
	/** 已得加权分（Σ score × weight / 总权重）。 */
	earnedWeighted: number;
	/** 剩余部分所需的**原始分**（同 max 口径）。 */
	needScore: number;
	/** 是否够得到（needScore ≤ max）。 */
	reachable: boolean;
	/** 够不到时还差多少总分。 */
	shortBy: number;
	/** 当前总分（剩余按 0 分计的保底分）。 */
	floor: number;
	/** 所需分数展示文本。 */
	needText: string;
}

/** 目标分数推算（纯函数，复制文本与测试共用）。 */
export function targetReport(
	target: number,
	items: TargetItem[],
	remainingWeight: number,
	max = 100,
): TargetReport | null {
	if (typeof target !== "number" || !Number.isFinite(target) || target < 0) return null;
	if (typeof max !== "number" || !(max > 0) || max > 1000) return null;
	if (target > max) return null;
	if (typeof remainingWeight !== "number" || !(remainingWeight > 0)) return null;
	if (!Array.isArray(items) || items.length > 12) return null;
	let weightedSum = 0;
	let totalWeight = remainingWeight;
	for (const item of items) {
		if (!item || typeof item.score !== "number" || !Number.isFinite(item.score)) return null;
		if (item.score < 0 || item.score > max) return null;
		if (typeof item.weight !== "number" || !(item.weight > 0)) return null;
		weightedSum += item.score * item.weight;
		totalWeight += item.weight;
	}
	// 目标与得分同口径（未归一），所以先归一到总权重再比。
	const earnedWeighted = weightedSum / totalWeight;
	const floor = earnedWeighted;
	const needTotal = target * totalWeight - weightedSum;
	const needScore = needTotal / remainingWeight;
	const reachable = needScore <= max;
	const shortBy = reachable ? 0 : round1((needScore - max) * remainingWeight / totalWeight);
	return {
		earnedWeighted: round1(earnedWeighted),
		needScore: round1(needScore),
		reachable,
		shortBy,
		floor: round1(floor),
		needText: round1(needScore).toString(),
	};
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

export function TargetCard(props: TargetCardProps) {
	const r = targetReport(props.target, props.items, props.remainingWeight, props.max);
	const max = props.max ?? 100;
	return (
		<View
			testID={props.testID ?? "target-card"}
			role="group"
			accessibilityLabel={`目标 ${props.target} 分，${props.remainingName ?? "剩余部分"}要考 ${r?.needText ?? "—"} 分`}
			style={{
				...CARD,
				...widgetFrameStyle(props.size, props.width),
				backgroundColor: T.surface,
				boxShadow:
					"0 0 0 1px rgba(0,0,0,0.04), 0 8px 32px -4px rgba(0,0,0,0.06), 0 1px 3px 0 rgba(0,0,0,0.04)",
			}}
		>
			{/* 头：标题 + 目标 */}
			<View style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 16, paddingTop: 16, paddingBottom: 4 }}>
				<View style={{ width: 34, height: 34, borderRadius: 11, alignItems: "center", justifyContent: "center", backgroundColor: T.accentSoft }}>
					<Icons name="target" size={18} color={T.accentSoftFg} />
				</View>
				<View style={{ flex: 1, minWidth: 0 }}>
					<Text style={{ fontSize: 15, lineHeight: 20, fontWeight: "600", numberOfLines: 1, color: T.foreground }}>
						{props.title ?? "目标分数"}
					</Text>
					<Text style={{ ...NUM, fontSize: 11, lineHeight: 15, color: T.muted, numberOfLines: 1 }}>
						{`目标 ${props.target} / ${max} · ${props.remainingName ?? "剩余"}占 ${props.remainingWeight}`}
					</Text>
				</View>
			</View>

			{/* 主行：剩余部分要考多少 */}
			<View style={{ paddingHorizontal: 16, paddingTop: 12 }}>
				<View
					style={{
						borderRadius: 14,
						paddingHorizontal: 14,
						paddingVertical: 12,
						backgroundColor: r && !r.reachable ? T.warningSoft : T.accentSoft,
					}}
				>
					<Text style={{ fontSize: 11, lineHeight: 15, color: r && !r.reachable ? T.warningSoftFg : T.accentSoftFg }}>
						{r && !r.reachable ? "按满分也够不到" : `${props.remainingName ?? "剩余部分"}至少要考`}
					</Text>
					<View style={{ flexDirection: "row", alignItems: "baseline", gap: 4 }}>
						<Text
							style={{
								...NUM,
								fontSize: 34,
								lineHeight: 40,
								fontWeight: "700",
								color: r && !r.reachable ? T.warningSoftFg : T.accentSoftFg,
							}}
						>
							{r ? (r.reachable ? r.needText : `${r.needText}（超出满分）`) : "—"}
						</Text>
						<Text style={{ fontSize: 13, lineHeight: 18, color: r && !r.reachable ? T.warningSoftFg : T.accentSoftFg }}>
							{`/ ${max}`}
						</Text>
					</View>
				</View>
			</View>

			{/* 明细：已得加权 / 保底总分 / 够不到差多少 */}
			<View style={{ paddingHorizontal: 16, paddingTop: 12, gap: 6 }}>
				<View style={{ flexDirection: "row", gap: 8 }}>
					<View style={{ flex: 1, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 9, backgroundColor: T.surfaceSecondary }}>
						<Text style={{ fontSize: 11, lineHeight: 15, color: T.muted }}>已得（加权）</Text>
						<Text style={{ ...NUM, fontSize: 17, lineHeight: 22, fontWeight: "700", color: T.foreground }}>
							{r ? String(r.earnedWeighted) : "—"}
						</Text>
					</View>
					<View style={{ flex: 1, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 9, backgroundColor: T.surfaceSecondary }}>
						<Text style={{ fontSize: 11, lineHeight: 15, color: T.muted }}>其余考 0 的保底</Text>
						<Text style={{ ...NUM, fontSize: 17, lineHeight: 22, fontWeight: "700", color: T.foreground }}>
							{r ? String(r.floor) : "—"}
						</Text>
					</View>
				</View>
				<If when={!!r && !r.reachable}>
					<View style={{ borderRadius: 12, paddingHorizontal: 12, paddingVertical: 7, backgroundColor: T.warningSoft, flexDirection: "row", alignItems: "center", gap: 8 }}>
						<Text style={{ fontSize: 13, lineHeight: 18, fontWeight: "600", color: T.warningSoftFg, flex: 1, minWidth: 0 }}>
							目标还差
						</Text>
						<Text style={{ ...NUM, fontSize: 13, lineHeight: 18, fontWeight: "700", color: T.warningSoftFg, flexShrink: 0 }}>
							{`${r?.shortBy ?? 0} 分`}
						</Text>
					</View>
				</If>
			</View>

			{/* 脚：口径说明 */}
			<If when={!!props.note} else={<View style={{ height: 16 }} />}>
				<View style={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: 16 }}>
					<View style={{ height: 1, marginBottom: 10, backgroundColor: T.surfaceSeparator }} />
					<View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
						<Icons name="target" size={11} color={T.muted} />
						<Text style={{ fontSize: 11, lineHeight: 15, color: T.muted, flex: 1, minWidth: 0, numberOfLines: 2 }}>
							{props.note}
						</Text>
					</View>
				</View>
			</If>
		</View>
	);
}
