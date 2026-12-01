// OneRepMaxCard —— 1RM 估算卡：这组重量 × 次数大概能推多重一次。
//
// 数据由调用方给（任务结果里的 ```onerepmax 围栏，见 `shared/ui/src/card-directive.ts`）：
// 重量与次数来自用户原话；**1RM 与各百分比对应的训练重量不进围栏**——本组件
// 在渲染时按 Brzycki 公式算，模型不写「你的极限是 92 公斤」。
//
// 口径：1RM = 重量 × 36 ÷ (37 − 次数)（Brzycki）。次数越接近 1 越准；
// 超过 10 次的估算误差明显变大，卡内主读数旁会提醒。训练表按 95% / 90% /
// 85% / 80% / 75% / 70% 反推可做次数，重量取整到 0.5 kg。

import { Text, View, type TextStyle, type ViewStyle } from "nsgo";
import { Icons } from "../Icons";
import { T } from "./kit";
import { isMediumWidget, widgetFrameStyle, type WidgetSizeInput } from "./kit-widget";

export interface OneRepMaxCardProps {
	/** 标题（「卧推」）。 */
	title?: string;
	/** 举起的重量（kg，1–500）。 */
	weightKg: number;
	/** 完成的次数（1–15）。 */
	reps: number;
	/** 脚注备注。 */
	note?: string;
	/** 卡片尺寸：small（300×300）/ medium（600×300）。 */
	size?: WidgetSizeInput;
	width?: number;
	testID?: string;
}

const round1 = (n: number) => Math.round(n * 10) / 10;
const roundHalf = (n: number) => Math.round(n * 2) / 2;

export interface OneRepMaxRow {
	/** 相对 1RM 的百分比（整数）。 */
	pct: number;
	/** 对应训练重量（kg，取整到 0.5）。 */
	weightKg: number;
	/** 该重量大致能做的次数。 */
	reps: number;
}

export interface OneRepMaxReport {
	/** 估算的 1RM（kg，保留一位小数）。 */
	oneRepMax: number;
	/** 训练百分比表（95% → 70%）。 */
	rows: OneRepMaxRow[];
	/** 次数 > 10，估算误差偏大。 */
	highReps: boolean;
}

/** 1RM 推算（纯函数，复制文本与测试共用）。 */
export function oneRepMaxReport(weightKg: number, reps: number): OneRepMaxReport | null {
	if (typeof weightKg !== "number" || !(weightKg >= 1) || weightKg > 500) return null;
	if (typeof reps !== "number" || !Number.isInteger(reps) || reps < 1 || reps > 15) return null;
	const oneRepMax = reps === 1 ? weightKg : (weightKg * 36) / (37 - reps);
	const rows: OneRepMaxRow[] = [95, 90, 85, 80, 75, 70].map((pct) => {
		const r = Math.max(1, Math.round(37 - (36 * pct) / 100));
		return { pct, weightKg: roundHalf((oneRepMax * pct) / 100), reps: r };
	});
	return { oneRepMax: round1(oneRepMax), rows, highReps: reps > 10 };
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

export function OneRepMaxCard(props: OneRepMaxCardProps) {
	const r = oneRepMaxReport(props.weightKg, props.reps);
	return (
		<View
			testID={props.testID ?? "onerepmax-card"}
			role="group"
			accessibilityLabel={
				r
					? `${props.weightKg} 公斤做 ${props.reps} 次，估算单次极限 ${r.oneRepMax} 公斤`
					: "重量或次数不符合范围"
			}
			style={{
				...CARD,
				...widgetFrameStyle(props.size, props.width),
				backgroundColor: T.surface,
				boxShadow:
					"0 0 0 1px rgba(0,0,0,0.04), 0 8px 32px -4px rgba(0,0,0,0.06), 0 1px 3px 0 rgba(0,0,0,0.04)",
			}}
		>
			{/* 头：标题 + 输入 */}
			<View style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 16, paddingTop: 16, paddingBottom: 4 }}>
				<View style={{ width: 34, height: 34, borderRadius: 11, alignItems: "center", justifyContent: "center", backgroundColor: T.accentSoft }}>
					<Icons name="dumbbell" size={18} color={T.accentSoftFg} />
				</View>
				<View style={{ flex: 1, minWidth: 0 }}>
					<Text style={{ fontSize: 15, lineHeight: 20, fontWeight: "600", numberOfLines: 1, color: T.foreground }}>
						{props.title ?? "1RM 估算"}
					</Text>
					<Text style={{ ...NUM, fontSize: 11, lineHeight: 15, color: T.muted, numberOfLines: 1 }}>
						{`${props.weightKg} kg × ${props.reps} 次 · Brzycki`}
					</Text>
				</View>
			</View>

			{/* 主行：估算 1RM */}
			<View style={{ paddingHorizontal: 16, paddingTop: 12 }}>
				<View style={{ borderRadius: 14, paddingHorizontal: 14, paddingVertical: 12, backgroundColor: T.accentSoft }}>
					<Text style={{ fontSize: 11, lineHeight: 15, color: T.accentSoftFg }}>单次极限（1RM）</Text>
					<View style={{ flexDirection: "row", alignItems: "baseline", gap: 4 }}>
						<Text style={{ ...NUM, fontSize: 34, lineHeight: 40, fontWeight: "700", color: T.accentSoftFg }}>
							{r ? `${r.oneRepMax}` : "—"}
						</Text>
						<Text style={{ fontSize: 15, lineHeight: 20, color: T.accentSoftFg }}>kg</Text>
					</View>
					<Text style={{ fontSize: 11, lineHeight: 15, color: T.accentSoftFg }}>
						{r ? `${props.weightKg} kg × ${props.reps} 次推算 · 约 ${r.oneRepMax} kg 一次${r.highReps ? " · 次数超过 10，误差偏大" : ""}` : "重量或次数不符合范围"}
					</Text>
				</View>
			</View>

			{/* 训练表 */}
			<View style={{ paddingHorizontal: 16, paddingTop: 12, gap: 2 }}>
				<View style={{ flexDirection: "row", alignItems: "center", paddingVertical: 4 }}>
					<Text style={{ flex: 1, fontSize: 11, lineHeight: 15, color: T.muted }}>强度</Text>
					<Text style={{ ...NUM, width: 72, textAlign: "right", fontSize: 11, lineHeight: 15, color: T.muted }}>重量</Text>
					<Text style={{ ...NUM, width: 56, textAlign: "right", fontSize: 11, lineHeight: 15, color: T.muted }}>约可做</Text>
				</View>
				<Each of={r?.rows ?? []} key={(row) => row.pct}>
					{(row) => (
						<View style={{ flexDirection: "row", alignItems: "center", paddingVertical: 5 }}>
							<View style={{ flex: 1, flexDirection: "row", alignItems: "center", gap: 6 }}>
								<View
									style={{
										borderRadius: 6,
										paddingHorizontal: 6,
										paddingVertical: 2,
										backgroundColor: row().pct >= 90 ? T.accentSoft : T.surfaceSecondary,
									}}
								>
									<Text style={{ ...NUM, fontSize: 11, lineHeight: 15, fontWeight: "600", color: row().pct >= 90 ? T.accentSoftFg : T.foreground }}>
										{`${row().pct}%`}
									</Text>
								</View>
							</View>
							<Text style={{ ...NUM, width: 72, textAlign: "right", fontSize: 12.5, lineHeight: 17, fontWeight: "600", color: T.foreground }}>
								{`${row().weightKg} kg`}
							</Text>
							<Text style={{ ...NUM, width: 56, textAlign: "right", fontSize: 12, lineHeight: 17, color: T.muted }}>
								{`${row().reps} 次`}
							</Text>
						</View>
					)}
				</Each>
			</View>

			{/* 脚：口径说明 */}
			<If when={!!props.note} else={<View style={{ height: 16 }} />}>
				<View style={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: 16 }}>
					<View style={{ height: 1, marginBottom: 10, backgroundColor: T.surfaceSeparator }} />
					<View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
						<Icons name="dumbbell" size={11} color={T.muted} />
						<Text style={{ fontSize: 11, lineHeight: 15, color: T.muted, flex: 1, minWidth: 0, numberOfLines: 3 }}>
							{props.note}
						</Text>
					</View>
				</View>
			</If>
		</View>
	);
}