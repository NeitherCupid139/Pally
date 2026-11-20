// BodyFatCard —— 体脂率估算卡（美国海军围度法）。
//
// 数据由调用方给（任务结果里的 ```bodyfat 围栏，见 `shared/ui/src/card-directive.ts`）：
// 性别 / 身高 / 腰围 / 颈围（女性另需臀围）/ 体重都来自用户原话；**体脂率与
// 脂肪量不进围栏**——本组件在渲染时算，模型不写「19.4%」。
//
// 口径：美国海军（US Navy）围度公式，围度单位厘米：
//   男：495 / (1.0324 − 0.19077·log10(腰 − 颈) + 0.15456·log10(身高)) − 450
//   女：495 / (1.29579 − 0.35004·log10(腰 + 臀 − 颈) + 0.22100·log10(身高)) − 450
// 分级按 ACE 体脂率参考区间；公式是估算，不是医疗诊断（脚注明示）。

import { Text, View, type TextStyle, type ViewStyle } from "nsh";
import { Icons } from "../Icons";
import { T } from "./kit";
import { isMediumWidget, widgetFrameStyle, type WidgetSizeInput } from "./kit-widget";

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

/** 体脂分级区间（ACE 口径，闭开区间）。 */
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

const CARD: ViewStyle = {
	width: 336,
	maxWidth: "100%",
	borderRadius: 24,
	overflow: "hidden",
};

const NUM: TextStyle = {
	fontVariant: ["tabular-nums"],
};

export function BodyFatCard(props: BodyFatCardProps) {
	const r = bodyFatReport(props.sex, props.heightCm, props.waistCm, props.neckCm, props.hipCm, props.weightKg);
	const sexText = props.sex === "male" ? "男" : "女";
	return (
		<View
			testID={props.testID ?? "bodyfat-card"}
			role="group"
			accessibilityLabel={`${sexText}性，身高 ${props.heightCm}，腰围 ${props.waistCm}，颈围 ${props.neckCm}${props.hipCm !== undefined ? `，臀围 ${props.hipCm}` : ""}，体脂率约 ${r ? r.pct : "—"}%，${r?.categoryLabel ?? ""}`}
			style={{
				...CARD,
				...widgetFrameStyle(props.size, props.width),
				backgroundColor: T.surface,
				boxShadow:
					"0 0 0 1px rgba(0,0,0,0.04), 0 8px 32px -4px rgba(0,0,0,0.06), 0 1px 3px 0 rgba(0,0,0,0.04)",
			}}
		>
			{/* 头：标题 + 围度 */}
			<View style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 16, paddingTop: 16, paddingBottom: 4 }}>
				<View style={{ width: 34, height: 34, borderRadius: 11, alignItems: "center", justifyContent: "center", backgroundColor: T.accentSoft }}>
					<Icons name="weight" size={18} color={T.accentSoftFg} />
				</View>
				<View style={{ flex: 1, minWidth: 0 }}>
					<Text style={{ fontSize: 15, lineHeight: 20, fontWeight: "600", numberOfLines: 1, color: T.foreground }}>
						{props.title ?? "体脂率估算"}
					</Text>
					<Text style={{ ...NUM, fontSize: 11, lineHeight: 15, color: T.muted, numberOfLines: 1 }}>
						{`${sexText} · 身高 ${props.heightCm} · 腰 ${props.waistCm} / 颈 ${props.neckCm}${props.hipCm !== undefined ? ` / 臀 ${props.hipCm}` : ""} cm`}
					</Text>
				</View>
			</View>

			{/* 主行：体脂率 */}
			<View style={{ paddingHorizontal: 16, paddingTop: 12 }}>
				<View
					style={{
						borderRadius: 14,
						paddingHorizontal: 14,
						paddingVertical: 12,
						backgroundColor: T.accentSoft,
					}}
				>
					<Text style={{ fontSize: 11, lineHeight: 15, color: T.accentSoftFg }}>估算体脂率</Text>
					<View style={{ flexDirection: "row", alignItems: "baseline", gap: 4 }}>
						<Text style={{ ...NUM, fontSize: 34, lineHeight: 40, fontWeight: "700", color: T.accentSoftFg }}>
							{r ? r.pct : "—"}
						</Text>
						<Text style={{ fontSize: 15, lineHeight: 20, color: T.accentSoftFg }}>%</Text>
					</View>
					<Text style={{ fontSize: 11, lineHeight: 15, color: T.accentSoftFg }}>
						{r ? `${r.categoryLabel}区间 · 参考 ${r.rangeText}` : "围度组合超出公式适用范围"}
					</Text>
				</View>
			</View>

			{/* 明细：脂肪量 / 去脂体重（有体重才出）或参考区间 */}
			<View style={{ paddingHorizontal: 16, paddingTop: 12, gap: 6 }}>
				<View style={{ flexDirection: "row", gap: 8 }}>
					<View style={{ flex: 1, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 9, backgroundColor: T.surfaceSecondary }}>
						<Text style={{ fontSize: 11, lineHeight: 15, color: T.muted }}>{r?.fatMassKg !== null && r?.fatMassKg !== undefined ? "脂肪量" : "参考区间"}</Text>
						<Text style={{ ...NUM, fontSize: 17, lineHeight: 22, fontWeight: "700", color: T.foreground }}>
							{r?.fatMassKg !== null && r?.fatMassKg !== undefined ? `${r.fatMassKg} kg` : (r?.rangeText ?? "—")}
						</Text>
					</View>
					<View style={{ flex: 1, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 9, backgroundColor: T.surfaceSecondary }}>
						<Text style={{ fontSize: 11, lineHeight: 15, color: T.muted }}>{r?.leanMassKg !== null && r?.leanMassKg !== undefined ? "去脂体重" : "测量方式"}</Text>
						<Text style={{ ...NUM, fontSize: 17, lineHeight: 22, fontWeight: "700", color: T.foreground }}>
							{r?.leanMassKg !== null && r?.leanMassKg !== undefined ? `${r.leanMassKg} kg` : "海军围度法"}
						</Text>
					</View>
				</View>
			</View>

			{/* 脚：口径说明 */}
			<If when={!!props.note} else={<View style={{ height: 16 }} />}>
				<View style={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: 16 }}>
					<View style={{ height: 1, marginBottom: 10, backgroundColor: T.surfaceSeparator }} />
					<View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
						<Icons name="weight" size={11} color={T.muted} />
						<Text style={{ fontSize: 11, lineHeight: 15, color: T.muted, flex: 1, minWidth: 0, numberOfLines: 2 }}>
							{props.note}
						</Text>
					</View>
				</View>
			</If>
		</View>
	);
}