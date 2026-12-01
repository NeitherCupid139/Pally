// GradeCard —— 加权成绩卡：几门课按学分加权，平均多少。
//
// 数据由调用方给（任务结果里的 ```grade 围栏，见 `shared/ui/src/card-directive.ts`）：
// 分数与学分都来自用户原话；**加权平均与学分合计不进围栏**——本组件在渲染时算，
// 模型不写「平均 89 分」。
//
// 口径：加权平均 = Σ(分数 × 学分) ÷ Σ学分，保留 2 位小数；绩点换算各校口径
// 不同，不换算（脚注明示「平均分按学分加权」）。

import { Text, View, type TextStyle, type ViewStyle } from "nsgo";
import { Icons } from "../Icons";
import { T } from "./kit";
import { isMediumWidget, widgetFrameStyle, type WidgetSizeInput } from "./kit-widget";

/** 一门课。 */
export interface GradeItem {
	/** 课名（「高数」）。 */
	name: string;
	/** 分数（0–100，允许一位小数）。 */
	score: number;
	/** 学分（> 0）。 */
	credit: number;
}

export interface GradeCardProps {
	/** 标题（「这学期」）。 */
	title?: string;
	/** 课程（1–20 门）。 */
	items: GradeItem[];
	/** 脚注备注。 */
	note?: string;
	/** 卡片尺寸：small（300×300）/ medium（600×300）。 */
	size?: WidgetSizeInput;
	width?: number;
	testID?: string;
}

/** 加权成绩结果（纯函数，复制文本与测试共用）。 */
export interface GradeReport {
	/** 学分合计。 */
	credits: number;
	/** 加权平均分（2 位小数）。 */
	average: number;
	/** 最高分课名。 */
	bestName: string;
	/** 最低分课名。 */
	worstName: string;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/** 加权平均推算（纯函数）。 */
export function gradeReport(items: GradeItem[]): GradeReport | null {
	if (!Array.isArray(items) || items.length === 0) return null;
	let credits = 0;
	let weighted = 0;
	let best: GradeItem | null = null;
	let worst: GradeItem | null = null;
	for (const item of items) {
		if (!item || typeof item.name !== "string" || item.name.trim() === "") return null;
		if (typeof item.score !== "number" || item.score < 0 || item.score > 100) return null;
		if (typeof item.credit !== "number" || !(item.credit > 0)) return null;
		credits += item.credit;
		weighted += item.score * item.credit;
		if (!best || item.score > best.score) best = item;
		if (!worst || item.score < worst.score) worst = item;
	}
	return {
		credits: round2(credits),
		average: round2(weighted / credits),
		bestName: best!.name,
		worstName: worst!.name,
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

export function GradeCard(props: GradeCardProps) {
	const r = gradeReport(props.items);
	return (
		<View
			testID={props.testID ?? "grade-card"}
			role="group"
			accessibilityLabel={`${props.items.length} 门课按学分加权平均 ${r?.average ?? 0} 分，学分合计 ${r?.credits ?? 0}`}
			style={{
				...CARD,
				...widgetFrameStyle(props.size, props.width),
				backgroundColor: T.surface,
				boxShadow:
					"0 0 0 1px rgba(0,0,0,0.04), 0 8px 32px -4px rgba(0,0,0,0.06), 0 1px 3px 0 rgba(0,0,0,0.04)",
			}}
		>
			{/* 头：标题 + 门数与学分 */}
			<View style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 16, paddingTop: 16, paddingBottom: 4 }}>
				<View style={{ width: 34, height: 34, borderRadius: 11, alignItems: "center", justifyContent: "center", backgroundColor: T.accentSoft }}>
					<Icons name="graduation-cap" size={18} color={T.accentSoftFg} />
				</View>
				<View style={{ flex: 1, minWidth: 0 }}>
					<Text style={{ fontSize: 15, lineHeight: 20, fontWeight: "600", numberOfLines: 1, color: T.foreground }}>
						{props.title ?? "加权平均"}
					</Text>
					<Text style={{ ...NUM, fontSize: 11, lineHeight: 15, color: T.muted, numberOfLines: 1 }}>
						{`${props.items.length} 门课 · 学分 ${r?.credits ?? 0}`}
					</Text>
				</View>
			</View>

			{/* 主行：加权平均 */}
			<View style={{ paddingHorizontal: 16, paddingTop: 12 }}>
				<View
					style={{
						borderRadius: 14,
						paddingHorizontal: 14,
						paddingVertical: 12,
						backgroundColor: T.accentSoft,
					}}
				>
					<Text style={{ fontSize: 11, lineHeight: 15, color: T.accentSoftFg }}>学分加权平均</Text>
					<Text style={{ ...NUM, fontSize: 34, lineHeight: 40, fontWeight: "700", color: T.accentSoftFg }}>
						{r?.average ?? 0}
					</Text>
				</View>
			</View>

			{/* 最好 / 最弱 + 明细 */}
			<View style={{ paddingHorizontal: 16, paddingTop: 12, gap: 6 }}>
				<View style={{ flexDirection: "row", gap: 8 }}>
					<View style={{ flex: 1, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 9, backgroundColor: T.surfaceSecondary }}>
						<Text style={{ fontSize: 11, lineHeight: 15, color: T.muted }}>最好的一门</Text>
						<Text style={{ fontSize: 14, lineHeight: 19, fontWeight: "600", numberOfLines: 1, color: T.foreground }}>
							{r?.bestName ?? "—"}
						</Text>
					</View>
					<View style={{ flex: 1, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 9, backgroundColor: T.surfaceSecondary }}>
						<Text style={{ fontSize: 11, lineHeight: 15, color: T.muted }}>最弱的一门</Text>
						<Text style={{ fontSize: 14, lineHeight: 19, fontWeight: "600", numberOfLines: 1, color: T.foreground }}>
							{r?.worstName ?? "—"}
						</Text>
					</View>
				</View>
				{props.items.map((item) => (
					<View
						style={{
							borderRadius: 12,
							paddingHorizontal: 12,
							paddingVertical: 7,
							backgroundColor: T.surfaceSecondary,
							flexDirection: "row",
							alignItems: "center",
							gap: 8,
						}}
					>
						<Text style={{ fontSize: 13, lineHeight: 18, color: T.foreground, flex: 1, minWidth: 0, numberOfLines: 1 }}>
							{item.name}
						</Text>
						<Text style={{ ...NUM, fontSize: 12, lineHeight: 16, color: T.muted, flexShrink: 0 }}>
							{`${item.credit} 学分`}
						</Text>
						<Text style={{ ...NUM, fontSize: 13, lineHeight: 18, fontWeight: "600", color: T.foreground, width: 44, textAlign: "right", flexShrink: 0 }}>
							{item.score}
						</Text>
					</View>
				))}
			</View>

			{/* 脚：口径说明 */}
			<If when={!!props.note} else={<View style={{ height: 16 }} />}>
				<View style={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: 16 }}>
					<View style={{ height: 1, marginBottom: 10, backgroundColor: T.surfaceSeparator }} />
					<View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
						<Icons name="graduation-cap" size={11} color={T.muted} />
						<Text style={{ fontSize: 11, lineHeight: 15, color: T.muted, flex: 1, minWidth: 0, numberOfLines: 2 }}>
							{props.note}
						</Text>
					</View>
				</View>
			</If>
		</View>
	);
}
