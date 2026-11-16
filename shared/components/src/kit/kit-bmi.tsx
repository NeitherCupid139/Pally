// BmiCard —— 健康指标卡：身高体重进卡，BMI 与分级由界面按公式算。
//
// 数据由调用方给（任务结果里的 ```bmi 围栏，见 `shared/ui/src/card-directive.ts`）：
// 身高 / 体重（与可选年龄）来自用户原话（真实来源，同倒数日先例）；
// **BMI 数值与分级不进围栏**——由本组件在渲染时确定性推算，模型不写
// （同打卡连续天数先例）。分级按中国成人标准（18.5 / 24 / 28 三条线）。

import { Text, View, type TextStyle, type ViewStyle } from "nsh";
import { Icons } from "../Icons";
import { T } from "./kit";

export interface BmiCardProps {
	/** 卡片标题（「体检记录」）。 */
	title?: string;
	/** 身高，cm（80–250）。 */
	height: number;
	/** 体重，kg（20–500）。 */
	weight: number;
	/** 年龄（可选，只做展示）。 */
	age?: number;
	/** 脚注备注。 */
	note?: string;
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

const VALUE_NUM: TextStyle = {
	fontSize: 30,
	lineHeight: 38,
	fontWeight: "700",
	fontVariant: ["tabular-nums"],
	letterSpacing: -0.5,
};

const round1 = (n: number) => Math.round(n * 10) / 10;

/** BMI = 体重 / 身高²（kg / m²），保留 1 位小数（纯函数，复制文本与测试共用）。 */
export function bmiScore(heightCm: number, weightKg: number): number {
	return round1(weightKg / Math.pow(heightCm / 100, 2));
}

export type BmiLevel = "偏瘦" | "正常" | "超重" | "肥胖";

/** 分级：中国成人标准——<18.5 偏瘦、<24 正常、<28 超重、≥28 肥胖。 */
export function bmiLevel(bmi: number): BmiLevel {
	if (bmi < 18.5) return "偏瘦";
	if (bmi < 24) return "正常";
	if (bmi < 28) return "超重";
	return "肥胖";
}

/** 健康体重区间：BMI 18.5–24 对应的 kg（保留 1 位小数）。 */
export function bmiHealthyRange(heightCm: number): [number, number] {
	const h2 = Math.pow(heightCm / 100, 2);
	return [round1(18.5 * h2), round1(24 * h2)];
}

const LEVEL_COLOR: Record<BmiLevel, { bg: string; fg: string }> = {
	偏瘦: { bg: T.warningSoft, fg: T.warningSoftFg },
	正常: { bg: T.successSoft, fg: T.successSoftFg },
	超重: { bg: T.warningSoft, fg: T.warningSoftFg },
	肥胖: { bg: T.dangerSoft, fg: T.dangerSoftFg },
};

export function BmiCard(props: BmiCardProps) {
	const bmi = bmiScore(props.height, props.weight);
	const level = bmiLevel(bmi);
	const [lo, hi] = bmiHealthyRange(props.height);
	const color = LEVEL_COLOR[level];
	return (
		<View
			testID={props.testID ?? "bmi-card"}
			role="group"
			accessibilityLabel={`健康指标 ${props.title ?? ""}，身高 ${props.height} cm，体重 ${props.weight} kg，BMI ${bmi}，${level}`}
			style={{
				...CARD,
				width: props.width ?? 336,
				backgroundColor: T.surface,
				boxShadow:
					"0 0 0 1px rgba(0,0,0,0.04), 0 8px 32px -4px rgba(0,0,0,0.06), 0 1px 3px 0 rgba(0,0,0,0.04)",
			}}
		>
			{/* 头：标题 */}
			<View style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 16, paddingTop: 16, paddingBottom: 4 }}>
				<View style={{ width: 34, height: 34, borderRadius: 11, alignItems: "center", justifyContent: "center", backgroundColor: T.accentSoft }}>
					<Icons name="scale" size={18} color={T.accentSoftFg} />
				</View>
				<View style={{ flex: 1, minWidth: 0 }}>
					<Text style={{ fontSize: 15, lineHeight: 20, fontWeight: "600", numberOfLines: 1, color: T.foreground }}>
						{props.title ?? "健康指标"}
					</Text>
					<Text style={{ fontSize: 11.5, lineHeight: 16, numberOfLines: 1, color: T.muted }}>中国成人标准</Text>
				</View>
			</View>

			{/* 主数字：BMI + 分级角标 */}
			<View style={{ alignItems: "center", paddingHorizontal: 16, paddingTop: 8, paddingBottom: 4, gap: 4 }}>
				<View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
					<Text style={{ ...VALUE_NUM, color: T.foreground }}>{bmi}</Text>
					<View style={{ paddingHorizontal: 9, paddingVertical: 4, borderRadius: 999, backgroundColor: color.bg, flexShrink: 0 }}>
						<Text style={{ fontSize: 11, lineHeight: 15, fontWeight: "600", color: color.fg }}>{level}</Text>
					</View>
				</View>
				<Text style={{ fontSize: 11.5, lineHeight: 16, color: T.muted }}>身体质量指数</Text>
			</View>

			{/* 明细：身高 / 体重 / 年龄 / 健康体重区间 */}
			<View style={{ paddingHorizontal: 16, paddingTop: 10, gap: 6 }}>
				<View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
					<Text style={{ fontSize: 12.5, lineHeight: 17, fontWeight: "600", color: T.muted, flex: 1, minWidth: 0 }}>身高</Text>
					<Text style={{ ...NUM, fontSize: 13, lineHeight: 18, fontWeight: "700", color: T.foreground, flexShrink: 0 }}>{`${props.height} cm`}</Text>
				</View>
				<View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
					<Text style={{ fontSize: 12.5, lineHeight: 17, fontWeight: "600", color: T.muted, flex: 1, minWidth: 0 }}>体重</Text>
					<Text style={{ ...NUM, fontSize: 13, lineHeight: 18, fontWeight: "700", color: T.foreground, flexShrink: 0 }}>{`${props.weight} kg`}</Text>
				</View>
				<If when={props.age !== undefined}>
					<View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
						<Text style={{ fontSize: 12.5, lineHeight: 17, fontWeight: "600", color: T.muted, flex: 1, minWidth: 0 }}>年龄</Text>
						<Text style={{ ...NUM, fontSize: 13, lineHeight: 18, fontWeight: "700", color: T.foreground, flexShrink: 0 }}>{`${props.age} 岁`}</Text>
					</View>
				</If>
				<View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
					<Text style={{ fontSize: 12.5, lineHeight: 17, fontWeight: "600", color: T.muted, flex: 1, minWidth: 0 }}>健康体重区间</Text>
					<Text style={{ ...NUM, fontSize: 13, lineHeight: 18, fontWeight: "700", color: T.foreground, flexShrink: 0 }}>{`${lo}–${hi} kg`}</Text>
				</View>
			</View>

			{/* 脚：口径说明 */}
			<View style={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: 16 }}>
				<View style={{ height: 1, marginBottom: 10, backgroundColor: T.surfaceSeparator }} />
				<View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
					<Icons name="info" size={11} color={T.muted} />
					<Text style={{ fontSize: 11, lineHeight: 15, color: T.muted, flex: 1, minWidth: 0, numberOfLines: 1 }}>
						{props.note ?? "BMI 由界面按身高体重计算 · 仅供参考"}
					</Text>
				</View>
			</View>
		</View>
	);
}
