// BmiCard —— 健康指标卡：由 GaugeCard 精密弧形仪表盘原型派生。
//
// 数据由调用方给（任务结果里的 ```bmi 围栏，见 `shared/ui/src/card-directive.ts`）：
// 身高 / 体重（与可选年龄）来自用户原话；**BMI 数值与分级不进围栏**——
// 由本组件在渲染时按中国成人标准（18.5 / 24 / 28）确定性推算。

import { GaugeCard, type GaugeSegment } from "./kit-gauge";
import type { WidgetSizeInput } from "./kit-widget";

export type BmiVariant = 1 | 2 | 3;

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
	/** 兼容保留字段（统一采用仪表盘白卡）。 */
	variant?: BmiVariant;
	/** 卡片尺寸：small（300×300）/ medium（600×300）。 */
	size?: WidgetSizeInput;
	width?: number;
	testID?: string;
}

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

const GAUGE_MIN = 15;
const GAUGE_MAX = 35;

const BMI_SEGMENTS: GaugeSegment[] = [
	{ weight: 3.5, color: "#EAB308", label: "偏瘦", range: "<18.5" },
	{ weight: 5.5, color: "#16A34A", label: "正常", range: "18.5–24" },
	{ weight: 4, color: "#F59E0B", label: "超重", range: "24–28" },
	{ weight: 7, color: "#EC4A4A", label: "肥胖", range: "≥28" },
];

export function BmiCard(props: BmiCardProps) {
	const bmi = bmiScore(props.height, props.weight);
	const level = bmiLevel(bmi);
	const [lo, hi] = bmiHealthyRange(props.height);
	const activeIndex = level === "偏瘦" ? 0 : level === "正常" ? 1 : level === "超重" ? 2 : 3;
	const pos = (bmi - GAUGE_MIN) / (GAUGE_MAX - GAUGE_MIN);

	return (
		<GaugeCard
			testID={props.testID ?? "bmi-card"}
			size={props.size}
			width={props.width}
			title={props.title ?? "健康指标"}
			valueText={`${bmi}`}
			unit="BMI"
			subtitle={`健康体重 ${lo}–${hi} kg`}
			position={pos}
			segments={BMI_SEGMENTS}
			activeIndex={activeIndex}
			minLabel="15"
			maxLabel="35"
			note={props.note ?? "按中国成人标准（18.5 / 24 / 28）分级"}
			accessibilityLabel={`健康指标 ${props.title ?? ""}，身高 ${props.height} cm，体重 ${props.weight} kg，BMI ${bmi}，${level}`}
			metrics={[
				{ label: "身高", value: `${props.height}`, unit: "cm" },
				{ label: "体重", value: `${props.weight}`, unit: "kg" },
				props.age !== undefined
					? { label: "年龄", value: `${props.age}`, unit: "岁" }
					: { label: "健康体重", value: `${lo}–${hi}`, unit: "kg" },
			]}
		/>
	);
}
