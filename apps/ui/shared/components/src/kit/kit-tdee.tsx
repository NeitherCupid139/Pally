// TdeeCard —— 代谢卡：性别 / 年龄 / 身高 / 体重 / 活动档进围栏（用户原话，
// 健康指标卡先例），**BMR / TDEE / 三大营养素不进围栏**——UI 按
// Mifflin-St Jeor 公式推算，模型不写。
//
// 数据由调用方给（任务结果里的 ```tdee 围栏，见 `shared/ui/src/card-directive.ts`）。
// 口径（tdeeReport，导出给 card-text 的确定性转写共用）：
//   BMR = 10×体重(kg) + 6.25×身高(cm) − 5×年龄 + (男 +5 / 女 −161)；
//   TDEE = BMR × 活动系数（久坐 1.2 / 轻度 1.375 / 中度 1.55 / 高强度 1.725 /
//   运动员 1.9）；三大营养素按 碳水 50% / 蛋白 20% / 脂肪 30% 热量占比折成克
//   （4 / 4 / 9 千卡每克）。

import { Text, View, type TextStyle, type ViewStyle } from "nsgo";
import { Icons } from "../Icons";
import { T } from "./kit";
import { isMediumWidget, widgetFrameStyle, type WidgetSizeInput } from "./kit-widget";

export type TdeeActivity = "sedentary" | "light" | "moderate" | "active" | "athlete";

export interface TdeeCardProps {
	/** 生理性别（BMR 公式系数不同）。 */
	sex: "male" | "female";
	/** 年龄（岁）。 */
	age: number;
	/** 身高（cm）。 */
	height: number;
	/** 体重（kg）。 */
	weight: number;
	/** 活动档（缺省 moderate）。 */
	activity?: TdeeActivity;
	/** 脚注备注。 */
	note?: string;
	/** 卡片尺寸：small（300×300）/ medium（600×300）。 */
	size?: WidgetSizeInput;
	width?: number;
	testID?: string;
}

export interface TdeeReport {
	/** 基础代谢（千卡/天，取整）。 */
	bmr: number;
	/** 每日总消耗（千卡/天，取整）。 */
	tdee: number;
	/** 碳水 / 蛋白 / 脂肪建议克数（按 50 / 20 / 30 热量占比）。 */
	carbs: number;
	protein: number;
	fat: number;
}

/** 活动档 → 系数与中文档名（表驱动，解析层与卡片共用同一枚举口径）。 */
export const TDEE_ACTIVITY: Record<TdeeActivity, { factor: number; label: string }> = {
	sedentary: { factor: 1.2, label: "久坐" },
	light: { factor: 1.375, label: "轻度活动" },
	moderate: { factor: 1.55, label: "中度活动" },
	active: { factor: 1.725, label: "高强度" },
	athlete: { factor: 1.9, label: "运动员" },
};

/** 全量推算：导出给转写层共用，界面与复制文本同一数字。 */
export function tdeeReport(
	sex: "male" | "female",
	age: number,
	height: number,
	weight: number,
	activity: TdeeActivity,
): TdeeReport {
	const bmr = Math.round(10 * weight + 6.25 * height - 5 * age + (sex === "male" ? 5 : -161));
	const tdee = Math.round(bmr * TDEE_ACTIVITY[activity].factor);
	return {
		bmr,
		tdee,
		carbs: Math.round((tdee * 0.5) / 4),
		protein: Math.round((tdee * 0.2) / 4),
		fat: Math.round((tdee * 0.3) / 9),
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

export function TdeeCard(props: TdeeCardProps) {
	const activity = props.activity ?? "moderate";
	const report = tdeeReport(props.sex, props.age, props.height, props.weight, activity);
	const profile = `${props.sex === "male" ? "男" : "女"} · ${props.age} 岁 · ${props.height} cm · ${props.weight} kg · ${TDEE_ACTIVITY[activity].label}`;
	return (
		<View
			testID={props.testID ?? "tdee-card"}
			role="group"
			accessibilityLabel={`每日代谢 ${profile}，数值由界面按 Mifflin-St Jeor 公式推算`}
			style={{
				...CARD,
				...widgetFrameStyle(props.size, props.width),
				backgroundColor: T.surface,
				boxShadow:
					"0 0 0 1px rgba(0,0,0,0.04), 0 8px 32px -4px rgba(0,0,0,0.06), 0 1px 3px 0 rgba(0,0,0,0.04)",
			}}
		>
			{/* 头：身份画像 + 口径 */}
			<View style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 16, paddingTop: 16, paddingBottom: 4 }}>
				<View style={{ width: 34, height: 34, borderRadius: 11, alignItems: "center", justifyContent: "center", backgroundColor: T.accentSoft }}>
					<Icons name="flame" size={18} color={T.accentSoftFg} />
				</View>
				<View style={{ flex: 1, minWidth: 0 }}>
					<Text style={{ fontSize: 15, lineHeight: 20, fontWeight: "600", numberOfLines: 1, color: T.foreground }}>
						每日代谢
					</Text>
					<Text style={{ fontSize: 11, lineHeight: 15, color: T.muted, numberOfLines: 1 }}>
						{profile}
					</Text>
				</View>
			</View>

			{/* 主行：BMR / TDEE 两大数值 */}
			<View style={{ paddingHorizontal: 16, paddingTop: 12 }}>
				<View
					style={{
						borderRadius: 14,
						paddingHorizontal: 14,
						paddingVertical: 12,
						backgroundColor: T.accentSoft,
						flexDirection: "row",
						alignItems: "center",
					}}
				>
					<View style={{ flex: 1, alignItems: "center", gap: 2 }}>
						<Text style={{ ...NUM, fontSize: 22, lineHeight: 26, fontWeight: "700", color: T.accentSoftFg }}>
							{report.tdee}
						</Text>
						<Text style={{ fontSize: 11, lineHeight: 14, color: T.accentSoftFg }}>TDEE 千卡/天</Text>
					</View>
					<View style={{ width: 1, height: 34, backgroundColor: "rgba(0,0,0,0.08)" }} />
					<View style={{ flex: 1, alignItems: "center", gap: 2 }}>
						<Text style={{ ...NUM, fontSize: 22, lineHeight: 26, fontWeight: "700", color: T.accentSoftFg }}>
							{report.bmr}
						</Text>
						<Text style={{ fontSize: 11, lineHeight: 14, color: T.accentSoftFg }}>基础代谢 千卡</Text>
					</View>
				</View>
			</View>

			{/* 三大营养素：克数 + 热量占比 */}
			<View style={{ paddingHorizontal: 16, paddingTop: 10, gap: 4 }}>
				<Row label="碳水" grams={report.carbs} share="50%" />
				<Row label="蛋白质" grams={report.protein} share="20%" />
				<Row label="脂肪" grams={report.fat} share="30%" />
			</View>

			{/* 脚：口径说明 */}
			<If when={!!props.note} else={<View style={{ height: 16 }} />}>
				<View style={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: 16 }}>
					<View style={{ height: 1, marginBottom: 10, backgroundColor: T.surfaceSeparator }} />
					<View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
						<Icons name="flame" size={11} color={T.muted} />
						<Text style={{ fontSize: 11, lineHeight: 15, color: T.muted, flex: 1, minWidth: 0, numberOfLines: 1 }}>
							{props.note}
						</Text>
					</View>
				</View>
			</If>
		</View>
	);
}

function Row(props: { label: string; grams: number; share: string }) {
	return (
		<View
			style={{
				flexDirection: "row",
				alignItems: "center",
				gap: 10,
				borderRadius: 12,
				paddingHorizontal: 12,
				paddingVertical: 8,
				backgroundColor: T.surfaceSecondary,
			}}
		>
			<Text style={{ fontSize: 12, lineHeight: 17, color: T.muted, width: 56, numberOfLines: 1 }}>
				{props.label}
			</Text>
			<Text style={{ ...NUM, fontSize: 13.5, lineHeight: 18, fontWeight: "600", color: T.foreground, flex: 1, minWidth: 0, numberOfLines: 1 }}>
				{`${props.grams} 克/天`}
			</Text>
			<Text style={{ fontSize: 11, lineHeight: 15, color: T.muted, numberOfLines: 1 }}>{props.share}</Text>
		</View>
	);
}
