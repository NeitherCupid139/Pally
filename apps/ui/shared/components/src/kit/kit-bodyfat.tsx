// BodyFatCard —— 体脂率估算卡（美国海军围度法）：由 GaugeCard 精密弧形仪表盘原型派生。
//
// 数据由调用方给（任务结果里的 ```bodyfat 围栏，见 `shared/ui/src/card-directive.ts`）：
// 性别 / 身高 / 腰围 / 颈围（女性另需臀围）/ 体重都来自用户原话；**体脂率与
// 脂肪量不进围栏**——本组件在渲染时算。

import { GaugeCard, type GaugeSegment } from "./kit-gauge";
import type { WidgetSizeInput } from "./kit-widget";

export type BodyFatSex = "male" | "female";

export interface BodyFatCardProps {
	/** 标题（「体脂估算」）。 */
	title?: string;
	/** 性别。 */
	sex: BodyFatSex;
	/** 身高（厘米，100–250）。 */
	heightCm: number;
	/** 腰围（厘米，50–200，量肚脐水平）。 */
	waistCm: number;
	/** 颈围（厘米，20–80，量喉结下方）。 */
	neckCm: number;
	/** 臀围（厘米，女性必填、男性忽略）。 */
	hipCm?: number;
	/** 体重（公斤，可省；给了才出脂肪量 / 去脂体重）。 */
	weightKg?: number;
	/** 脚注备注。 */
	note?: string;
	/** 卡片尺寸：small（300×300）/ medium（600×300）。 */
	size?: WidgetSizeInput;
	width?: number;
	testID?: string;
}

const round1 = (n: number) => Math.round(n * 10) / 10;
const log10 = (n: number) => Math.log(n) / Math.LN10;

export type BodyFatCategory = "essential" | "athlete" | "fitness" | "average" | "high";

export interface BodyFatReport {
	/** 体脂率（%，1 位小数）。 */
	pct: number;
	/** 分级。 */
	category: BodyFatCategory;
	/** 分级中文名。 */
	categoryLabel: string;
	/** 该分级的参考区间。 */
	rangeText: string;
	/** 脂肪量（kg，体重没给时 null）。 */
	fatMassKg: number | null;
	/** 去脂体重（kg，体重没给时 null）。 */
	leanMassKg: number | null;
}

const BANDS: Record<BodyFatSex, { max: number; category: BodyFatCategory; label: string; range: string }[]> = {
	male: [
		{ max: 6, category: "essential", label: "必需脂肪", range: "< 6%" },
		{ max: 14, category: "athlete", label: "运动员", range: "6–13%" },
		{ max: 18, category: "fitness", label: "健身", range: "14–17%" },
		{ max: 25, category: "average", label: "平均", range: "18–24%" },
		{ max: Infinity, category: "high", label: "偏高", range: "≥ 25%" },
	],
	female: [
		{ max: 14, category: "essential", label: "必需脂肪", range: "< 14%" },
		{ max: 21, category: "athlete", label: "运动员", range: "14–20%" },
		{ max: 25, category: "fitness", label: "健身", range: "21–24%" },
		{ max: 32, category: "average", label: "平均", range: "25–31%" },
		{ max: Infinity, category: "high", label: "偏高", range: "≥ 32%" },
	],
};

/** 体脂率推算（纯函数，复制文本与测试共用）。 */
export function bodyFatReport(
	sex: BodyFatSex,
	heightCm: number,
	waistCm: number,
	neckCm: number,
	hipCm?: number,
	weightKg?: number,
): BodyFatReport | null {
	if (sex !== "male" && sex !== "female") return null;
	for (const [v, lo, hi] of [
		[heightCm, 100, 250],
		[waistCm, 50, 200],
		[neckCm, 20, 80],
	] as const) {
		if (typeof v !== "number" || !(v >= lo) || v > hi) return null;
	}
	if (hipCm !== undefined && (typeof hipCm !== "number" || !(hipCm >= 50) || hipCm > 200)) return null;
	if (weightKg !== undefined && (typeof weightKg !== "number" || !(weightKg >= 30) || weightKg > 300)) return null;
	if (sex === "female" && hipCm === undefined) return null;
	const girth = sex === "male" ? waistCm - neckCm : waistCm + (hipCm ?? 0) - neckCm;
	if (!(girth > 0)) return null;
	const pct =
		sex === "male"
			? 495 / (1.0324 - 0.19077 * log10(girth) + 0.15456 * log10(heightCm)) - 450
			: 495 / (1.29579 - 0.35004 * log10(girth) + 0.221 * log10(heightCm)) - 450;
	if (!Number.isFinite(pct) || !(pct > 0) || pct > 70) return null;
	const rounded = round1(pct);
	const band = BANDS[sex].find((b) => rounded < b.max) ?? BANDS[sex][BANDS[sex].length - 1]!;
	return {
		pct: rounded,
		category: band.category,
		categoryLabel: band.label,
		rangeText: band.range,
		fatMassKg: weightKg !== undefined ? round1((weightKg * rounded) / 100) : null,
		leanMassKg: weightKg !== undefined ? round1(weightKg - (weightKg * rounded) / 100) : null,
	};
}

const COLORS = ["#0EA5E9", "#16A34A", "#22C55E", "#F59E0B", "#EC4A4A"];

export function BodyFatCard(props: BodyFatCardProps) {
	const r = bodyFatReport(props.sex, props.heightCm, props.waistCm, props.neckCm, props.hipCm, props.weightKg);
	const sexText = props.sex === "male" ? "男" : "女";
	const min = props.sex === "male" ? 2 : 10;
	const max = props.sex === "male" ? 35 : 42;
	const stops = props.sex === "male" ? [6, 14, 18, 25] : [14, 21, 25, 32];
	const weights = [stops[0] - min, stops[1] - stops[0], stops[2] - stops[1], stops[3] - stops[2], max - stops[3]];
	const segments: GaugeSegment[] = BANDS[props.sex].map((b, i) => ({
		weight: weights[i]!,
		color: COLORS[i]!,
		label: b.label,
		range: b.range,
	}));
	const activeIndex = r ? BANDS[props.sex].findIndex((b) => b.category === r.category) : 0;
	const pos = r ? (r.pct - min) / (max - min) : 0;
	const hasMass = r?.fatMassKg !== null && r?.fatMassKg !== undefined;

	return (
		<GaugeCard
			testID={props.testID ?? "bodyfat-card"}
			size={props.size}
			width={props.width}
			title={props.title ?? "体脂率估算"}
			valueText={r ? `${r.pct}` : "—"}
			unit="%"
			subtitle={r ? `${sexText}性 · 参考 ${r.rangeText}` : "围度超出范围"}
			position={pos}
			segments={segments}
			activeIndex={Math.max(0, activeIndex)}
			minLabel={`${min}%`}
			maxLabel={`${max}%`}
			note={props.note ?? "美国海军围度法估算 · 非医疗诊断"}
			accessibilityLabel={`${sexText}性，身高 ${props.heightCm}，腰围 ${props.waistCm}，颈围 ${props.neckCm}${props.hipCm !== undefined ? `，臀围 ${props.hipCm}` : ""}，体脂率约 ${r ? r.pct : "—"}%，${r?.categoryLabel ?? ""}`}
			metrics={
				hasMass
					? [
							{ label: "脂肪量", value: `${r!.fatMassKg}`, unit: "kg" },
							{ label: "去脂体重", value: `${r!.leanMassKg}`, unit: "kg" },
							{ label: "腰/颈围", value: `${props.waistCm}/${props.neckCm}` },
						]
					: [
							{ label: "身高", value: `${props.heightCm}`, unit: "cm" },
							{ label: "腰围", value: `${props.waistCm}`, unit: "cm" },
							{ label: "颈围", value: `${props.neckCm}`, unit: "cm" },
						]
			}
		/>
	);
}
