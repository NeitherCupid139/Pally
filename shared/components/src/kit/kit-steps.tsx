// StepsCard —— 步数换算卡：步数 → 距离 / 热量 / 常用等价物。
//
// 数据由调用方给（任务结果里的 ```steps 围栏，见 `shared/ui/src/card-directive.ts`）：
// 步数（与可选的身高）来自用户原话或手环 / 计步工具结果；**距离与热量不进围栏**
// ——本组件在渲染时算，模型不写「约 3.5 公里」。
//
// 口径：步幅按身高 × 0.414（女性 0.413，差异 < 1%，统一取 0.414；没给身高按
// 170 cm 估算并明示）；距离 = 步数 × 步幅；热量按走路 MET 3.5 的通行口径
// kcal ≈ 体重 × 距离(km) × 1.036（体重缺省 60 kg 并明示）；楼层按一层 3 m 折算。

import { Text, View, type TextStyle, type ViewStyle } from "nsh";
import { Icons } from "../Icons";
import { T } from "./kit";
import { isMediumWidget, widgetFrameStyle, type WidgetSizeInput } from "./kit-widget";

export interface StepsCardProps {
	/** 标题（「今天的步数」）。 */
	title?: string;
	/** 步数（1–200000）。 */
	steps: number;
	/** 身高（cm，缺省 170 估算步幅并明示）。 */
	heightCm?: number;
	/** 体重（kg，算热量用，缺省 60 估算并明示）。 */
	weightKg?: number;
	/** 脚注备注。 */
	note?: string;
	/** 卡片尺寸：small（300×300）/ medium（600×300）。 */
	size?: WidgetSizeInput;
	width?: number;
	testID?: string;
}

const round2 = (n: number) => Math.round(n * 100) / 100;
const round1 = (n: number) => Math.round(n * 10) / 10;

/** 步数换算结果（纯函数，复制文本与测试共用）。 */
export interface StepsReport {
	/** 步幅（米）。 */
	strideM: number;
	/** 距离（公里）。 */
	km: number;
	/** 热量（kcal）。 */
	kcal: number;
	/** 折合楼层（一层 3 米）。 */
	floors: number;
	/** 距离展示文本。 */
	kmText: string;
	/** 是否用了估算的身高 / 体重。 */
	estimated: boolean;
}

/** 步数推算（纯函数）：步幅、距离、热量、楼层。 */
export function stepsReport(steps: number, heightCm?: number, weightKg?: number): StepsReport | null {
	if (typeof steps !== "number" || !Number.isInteger(steps) || steps <= 0 || steps > 200000) return null;
	if (heightCm !== undefined && (typeof heightCm !== "number" || !(heightCm >= 80) || heightCm > 250)) return null;
	if (weightKg !== undefined && (typeof weightKg !== "number" || !(weightKg >= 25) || weightKg > 300)) return null;
	const h = heightCm ?? 170;
	const w = weightKg ?? 60;
	// 步幅 = 身高 × 0.414（步行通行经验值，同 pedometer 口径）。
	const strideM = (h * 0.414) / 100;
	const km = (steps * strideM) / 1000;
	// 走路热量通行近似：kcal ≈ 体重 × 距离(km) × 1.036（MET 3.5 换算）。
	const kcal = Math.round(w * km * 1.036);
	const floors = Math.round((km * 1000) / 3);
	return {
		strideM: round2(strideM),
		km: round2(km),
		kcal,
		floors,
		kmText: km < 1 ? `${Math.round(km * 1000)} 米` : `${round1(km)} 公里`,
		estimated: heightCm === undefined || weightKg === undefined,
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

export function StepsCard(props: StepsCardProps) {
	const r = stepsReport(props.steps, props.heightCm, props.weightKg);
	return (
		<View
			testID={props.testID ?? "steps-card"}
			role="group"
			accessibilityLabel={`${props.steps} 步约 ${r?.kmText ?? "—"}，${r?.kcal ?? 0} 千卡`}
			style={{
				...CARD,
				...widgetFrameStyle(props.size, props.width),
				backgroundColor: T.surface,
				boxShadow:
					"0 0 0 1px rgba(0,0,0,0.04), 0 8px 32px -4px rgba(0,0,0,0.06), 0 1px 3px 0 rgba(0,0,0,0.04)",
			}}
		>
			{/* 头：标题 + 步数 */}
			<View style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 16, paddingTop: 16, paddingBottom: 4 }}>
				<View style={{ width: 34, height: 34, borderRadius: 11, alignItems: "center", justifyContent: "center", backgroundColor: T.accentSoft }}>
					<Icons name="footprints" size={18} color={T.accentSoftFg} />
				</View>
				<View style={{ flex: 1, minWidth: 0 }}>
					<Text style={{ fontSize: 15, lineHeight: 20, fontWeight: "600", numberOfLines: 1, color: T.foreground }}>
						{props.title ?? "步数换算"}
					</Text>
					<Text style={{ ...NUM, fontSize: 11, lineHeight: 15, color: T.muted, numberOfLines: 1 }}>
						{`${props.steps} 步 · 步幅约 ${r?.strideM ?? 0} 米`}
					</Text>
				</View>
			</View>

			{/* 主行：距离 */}
			<View style={{ paddingHorizontal: 16, paddingTop: 12 }}>
				<View
					style={{
						borderRadius: 14,
						paddingHorizontal: 14,
						paddingVertical: 12,
						backgroundColor: T.accentSoft,
					}}
				>
					<Text style={{ fontSize: 11, lineHeight: 15, color: T.accentSoftFg }}>约等于走了</Text>
					<Text style={{ ...NUM, fontSize: 34, lineHeight: 40, fontWeight: "700", color: T.accentSoftFg }}>
						{r?.kmText ?? "—"}
					</Text>
				</View>
			</View>

			{/* 明细：热量 / 楼层 */}
			<View style={{ paddingHorizontal: 16, paddingTop: 12, gap: 6 }}>
				<View style={{ flexDirection: "row", gap: 8 }}>
					<View style={{ flex: 1, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 9, backgroundColor: T.surfaceSecondary }}>
						<Text style={{ fontSize: 11, lineHeight: 15, color: T.muted }}>消耗</Text>
						<Text style={{ ...NUM, fontSize: 17, lineHeight: 22, fontWeight: "700", color: T.foreground }}>
							{`${r?.kcal ?? 0} 千卡`}
						</Text>
					</View>
					<View style={{ flex: 1, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 9, backgroundColor: T.surfaceSecondary }}>
						<Text style={{ fontSize: 11, lineHeight: 15, color: T.muted }}>折合爬楼</Text>
						<Text style={{ ...NUM, fontSize: 17, lineHeight: 22, fontWeight: "700", color: T.foreground }}>
							{`${r?.floors ?? 0} 层`}
						</Text>
					</View>
				</View>
			</View>

			{/* 脚：口径说明 */}
			<If when={!!props.note} else={<View style={{ height: 16 }} />}>
				<View style={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: 16 }}>
					<View style={{ height: 1, marginBottom: 10, backgroundColor: T.surfaceSeparator }} />
					<View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
						<Icons name="footprints" size={11} color={T.muted} />
						<Text style={{ fontSize: 11, lineHeight: 15, color: T.muted, flex: 1, minWidth: 0, numberOfLines: 2 }}>
							{props.note}
						</Text>
					</View>
				</View>
			</If>
		</View>
	);
}
