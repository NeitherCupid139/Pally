// BmiCard —— 健康指标卡：身高体重进卡，BMI 与分级由界面按公式算。
//
// 数据由调用方给（任务结果里的 ```bmi 围栏，见 `shared/ui/src/card-directive.ts`）：
// 身高 / 体重（与可选年龄）来自用户原话（真实来源，同倒数日先例）；
// **BMI 数值与分级不进围栏**——由本组件在渲染时确定性推算，模型不写
// （同打卡连续天数先例）。分级按中国成人标准（18.5 / 24 / 28 三条线）。
//
// 三档设计（画廊并排比对，`variant` 1 = 默认）：
//   1 读数：白色卡，BMI 做主读数，下面一条真实刻度的分级尺；
//   2 深色体检：固定深色卡，大读数 + 细尺，身高 / 体重 / 区间并排；
//   3 体检单：白色票面，mono 数值 + 虚线 + 点线引导，像一张体检小结。

import { Text, View, type TextStyle } from "nsh";
import { Icons } from "../Icons";
import { T } from "./kit";
import { isMediumWidget, widgetFrameStyle, type WidgetSizeInput } from "./kit-widget";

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
	/** 设计档：1 读数（默认）/ 2 深色体检 / 3 体检单。 */
	variant?: BmiVariant;
	/** 卡片尺寸：small（300×300）/ medium（600×300）。 */
	size?: WidgetSizeInput;
	width?: number;
	testID?: string;
}

const NUM: TextStyle = {
	fontVariant: ["tabular-nums"],
};

const SHADOW =
	"0 0 0 1px rgba(0,0,0,0.04), 0 8px 32px -4px rgba(0,0,0,0.06), 0 1px 3px 0 rgba(0,0,0,0.04)";
const DARK_SHADOW =
	"0 0 0 1px rgba(0,0,0,0.04), 0 8px 32px -4px rgba(0,0,0,0.28), 0 1px 3px 0 rgba(0,0,0,0.22), inset 0 0 0 1px rgba(255,255,255,0.06)";
const MONO = "ui-monospace, SFMono-Regular, Menlo, monospace";
const INK = "#18181b";
const INK_FG = "#fafafa";
const INK_MUTED = "rgba(250,250,250,0.55)";
const INK_FAINT = "rgba(250,250,250,0.32)";
const INK_LINE = "rgba(250,250,250,0.10)";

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

/** 深色卡上的分级色：固定亮色，不随外观翻档。 */
const LEVEL_INK: Record<BmiLevel, string> = {
	偏瘦: "#e8c26a",
	正常: "#3ddc84",
	超重: "#e8a23a",
	肥胖: "#ff7a7d",
};

/** 分级尺的刻度范围（15–35）与四段宽度。 */
const GAUGE_MIN = 15;
const GAUGE_MAX = 35;
const GAUGE_SEGMENTS = [
	{ weight: 3.5, color: "#e8c26a" },
	{ weight: 5.5, color: "#5fc98a" },
	{ weight: 4, color: "#e8a23a" },
	{ weight: 7, color: "#e46a6a" },
];

/** BMI 在分级尺上的位置（0–1）。 */
function gaugePct(bmi: number): number {
	return Math.min(1, Math.max(0, (bmi - GAUGE_MIN) / (GAUGE_MAX - GAUGE_MIN)));
}

/** 分级尺：四段语义色 + 一个指向当前 BMI 的刻度针。 */
function BmiGauge(props: { bmi: number; trackWidth: number; dark?: boolean }) {
	const left = gaugePct(props.bmi) * props.trackWidth;
	const labelAt = (pct: number) => pct * props.trackWidth - 13;
	return (
		<View>
			<View style={{ position: "relative", height: 8, flexDirection: "row" }}>
				{GAUGE_SEGMENTS.map((segment, index) => (
					<View
						style={{
							flex: segment.weight,
							height: 8,
							backgroundColor: segment.color,
							opacity: props.dark ? 0.9 : 1,
							borderTopLeftRadius: index === 0 ? 4 : 0,
							borderBottomLeftRadius: index === 0 ? 4 : 0,
							borderTopRightRadius: index === GAUGE_SEGMENTS.length - 1 ? 4 : 0,
							borderBottomRightRadius: index === GAUGE_SEGMENTS.length - 1 ? 4 : 0,
						}}
					/>
				))}
				<View
					style={{
						position: "absolute",
						left: Math.max(0, Math.min(props.trackWidth - 2, left - 1)),
						top: -3,
						width: 2,
						height: 14,
						borderRadius: 1,
						backgroundColor: props.dark ? INK_FG : T.foreground,
					}}
				/>
			</View>
			<View style={{ position: "relative", height: 14, marginTop: 5 }}>
				{[
					{ at: gaugePct(18.5), text: "18.5" },
					{ at: gaugePct(24), text: "24" },
					{ at: gaugePct(28), text: "28" },
				].map((tick) => (
					<Text
						style={{
							position: "absolute",
							left: labelAt(tick.at),
							width: 26,
							textAlign: "center",
							fontFamily: MONO,
							fontSize: 9,
							lineHeight: 13,
							color: props.dark ? INK_FAINT : T.muted,
							numberOfLines: 1,
						}}
					>
						{tick.text}
					</Text>
				))}
			</View>
		</View>
	);
}

export function BmiCard(props: BmiCardProps) {
	const bmi = bmiScore(props.height, props.weight);
	const level = bmiLevel(bmi);
	const [lo, hi] = bmiHealthyRange(props.height);
	const color = LEVEL_COLOR[level];
	const variant = props.variant ?? 1;
	const frame = widgetFrameStyle(props.size, props.width);
	const trackWidth = (typeof frame.width === "number" ? frame.width : 300) - 48;
	const accessibility = `健康指标 ${props.title ?? ""}，身高 ${props.height} cm，体重 ${props.weight} kg，BMI ${bmi}，${level}`;

	if (variant === 2) {
		return (
			<View
				testID={props.testID ?? "bmi-card"}
				role="group"
				accessibilityLabel={accessibility}
				style={{
					...frame,
					padding: 24,
					borderRadius: 24,
					backgroundColor: INK,
					boxShadow: DARK_SHADOW,
				}}
			>
				<View style={{ flexDirection: "row", alignItems: "baseline", gap: 8 }}>
					<Text style={{ flex: 1, minWidth: 0, fontSize: 12, lineHeight: 16, color: INK_MUTED, numberOfLines: 1 }}>
						{props.title ?? "健康指标"}
					</Text>
					<Text style={{ fontSize: 9, lineHeight: 13, color: INK_FAINT }}>BMI</Text>
				</View>

				<View style={{ flexDirection: "row", alignItems: "baseline", gap: 10, paddingTop: 4 }}>
					<Text
						style={{
							fontSize: 68,
							lineHeight: 74,
							fontWeight: "600",
							fontVariant: ["tabular-nums"],
							letterSpacing: -3,
							color: INK_FG,
						}}
					>
						{bmi}
					</Text>
					<Text style={{ fontSize: 13, lineHeight: 18, fontWeight: "600", color: LEVEL_INK[level] }}>{level}</Text>
				</View>
				<Text style={{ fontSize: 10.5, lineHeight: 15, color: INK_MUTED }}>
					{`${props.height} cm · ${props.weight} kg${props.age !== undefined ? ` · ${props.age} 岁` : ""}`}
				</Text>

				<View style={{ marginTop: 20 }}>
					<BmiGauge bmi={bmi} trackWidth={trackWidth} dark />
				</View>

				<View style={{ height: 1, marginTop: 18, backgroundColor: INK_LINE }} />
				<View style={{ flexDirection: "row", paddingTop: 12 }}>
					{[
						["健康体重", `${lo}–${hi} kg`],
						["判定", "中国成人"],
					].map(([label, value], index) => (
						<View
							style={{
								flex: 1,
								minWidth: 0,
								gap: 2,
								paddingLeft: index === 0 ? 0 : 12,
								borderLeftWidth: index === 0 ? 0 : 1,
								borderLeftColor: INK_LINE,
							}}
						>
							<Text style={{ fontSize: 9, lineHeight: 13, color: INK_FAINT }}>{label}</Text>
							<Text style={{ ...NUM, fontSize: 11.5, lineHeight: 16, fontWeight: "600", color: INK_FG, numberOfLines: 1 }}>
								{value}
							</Text>
						</View>
					))}
				</View>
			</View>
		);
	}

	if (variant === 3) {
		return (
			<View
				testID={props.testID ?? "bmi-card"}
				role="group"
				accessibilityLabel={accessibility}
				style={{
					...frame,
					padding: 24,
					borderRadius: 24,
					backgroundColor: T.surface,
					boxShadow: SHADOW,
				}}
			>
				<View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
					<Text style={{ fontFamily: MONO, fontSize: 9, lineHeight: 13, fontWeight: "600", letterSpacing: 1.4, color: T.muted }}>
						CHECKUP
					</Text>
					<View style={{ flex: 1 }} />
					<Text style={{ fontSize: 10.5, lineHeight: 14, color: T.muted, numberOfLines: 1 }}>{props.title ?? "健康指标"}</Text>
				</View>

				<View style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingTop: 10 }}>
					<Text
						style={{
							fontSize: 48,
							lineHeight: 52,
							fontWeight: "600",
							fontVariant: ["tabular-nums"],
							letterSpacing: -2,
							color: T.foreground,
						}}
					>
						{bmi}
					</Text>
					<View style={{ paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999, backgroundColor: color.bg }}>
						<Text style={{ fontSize: 10.5, lineHeight: 14, fontWeight: "600", color: color.fg }}>{level}</Text>
					</View>
				</View>

				<View style={{ borderTopWidth: 1, borderTopColor: T.separator, borderStyle: "dashed", marginTop: 12, marginBottom: 4 }} />

				{[
					["身高", `${props.height} cm`],
					["体重", `${props.weight} kg`],
					...(props.age !== undefined ? [["年龄", `${props.age} 岁`] as [string, string]] : []),
					["健康体重", `${lo}–${hi} kg`],
					["判定标准", "中国成人"],
				].map(([label, value]) => (
					<View style={{ flexDirection: "row", alignItems: "baseline", gap: 8, paddingVertical: 7 }}>
						<Text style={{ fontSize: 11.5, lineHeight: 16, color: T.muted }}>{label}</Text>
						<View style={{ flex: 1, borderBottomWidth: 1, borderBottomColor: T.separatorTertiary, borderStyle: "dotted", marginBottom: 3 }} />
						<Text style={{ fontFamily: MONO, fontSize: 12, lineHeight: 17, fontWeight: "600", color: T.foreground, ...NUM }}>
							{value}
						</Text>
					</View>
				))}

				<If when={!!props.note}>
					<View style={{ flexDirection: "row", alignItems: "center", gap: 5, paddingTop: 6 }}>
						<Icons name="info" size={10} color={T.muted} />
						<Text style={{ fontSize: 10, lineHeight: 14, color: T.muted, flex: 1, minWidth: 0, numberOfLines: 2 }}>
							{props.note}
						</Text>
					</View>
				</If>
			</View>
		);
	}

	// 1 · 读数：BMI 做主读数，分级尺给位置
	return (
		<View
			testID={props.testID ?? "bmi-card"}
			role="group"
			accessibilityLabel={accessibility}
			style={{
				...frame,
				padding: 24,
				borderRadius: 24,
				backgroundColor: T.surface,
				boxShadow: SHADOW,
			}}
		>
			<View style={{ flexDirection: "row", alignItems: "baseline", gap: 8 }}>
				<Text style={{ flex: 1, minWidth: 0, fontSize: 16, lineHeight: 22, fontWeight: "600", color: T.foreground, numberOfLines: 1 }}>
					{props.title ?? "健康指标"}
				</Text>
				<Text style={{ fontSize: 9.5, lineHeight: 14, color: T.muted, flexShrink: 0 }}>中国成人标准</Text>
			</View>

			<View style={{ flexDirection: "row", alignItems: "flex-end", gap: 12, paddingTop: 6 }}>
				<View style={{ flex: 1, minWidth: 0 }}>
					<Text style={{ fontSize: 9, lineHeight: 13, fontWeight: "600", letterSpacing: 1.4, color: T.muted }}>
						BMI
					</Text>
					<View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
						<Text
							style={{
								fontSize: 54,
								lineHeight: 58,
								fontWeight: "600",
								fontVariant: ["tabular-nums"],
								letterSpacing: -2.5,
								color: T.foreground,
							}}
						>
							{bmi}
						</Text>
						<View style={{ paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999, backgroundColor: color.bg }}>
							<Text style={{ fontSize: 10.5, lineHeight: 14, fontWeight: "600", color: color.fg }}>{level}</Text>
						</View>
					</View>
				</View>
				<View style={{ alignItems: "flex-end", paddingBottom: 6 }}>
					<Text style={{ fontSize: 9.5, lineHeight: 14, color: T.muted }}>健康体重</Text>
					<Text style={{ ...NUM, fontSize: 13, lineHeight: 18, fontWeight: "600", color: T.foreground }}>
						{`${lo}–${hi} kg`}
					</Text>
				</View>
			</View>

			<View style={{ marginTop: 16 }}>
				<BmiGauge bmi={bmi} trackWidth={trackWidth} />
			</View>

			<View style={{ height: 1, marginTop: 16, marginBottom: 10, backgroundColor: T.surfaceSeparator }} />
			<View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
				<Text style={{ ...NUM, fontSize: 10.5, lineHeight: 15, color: T.muted, flex: 1, minWidth: 0, numberOfLines: 1 }}>
					{`身高 ${props.height} cm · 体重 ${props.weight} kg${props.age !== undefined ? ` · ${props.age} 岁` : ""}`}
				</Text>
				<If when={!!props.note}>
					<Text style={{ fontSize: 9.5, lineHeight: 14, color: T.muted, flexShrink: 0, numberOfLines: 1 }}>{props.note}</Text>
				</If>
			</View>
		</View>
	);
}
