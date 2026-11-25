// WaterCard —— 饮水卡：今天喝了多少水，离推荐量还差多少。
//
// 数据由调用方给（任务结果里的 ```water 围栏，见 `shared/ui/src/card-directive.ts`）：
// 体重与每杯的量来自用户原话；**推荐量 / 合计 / 剩余不进围栏**——本组件在渲染时
// 算，模型不写「还差 500ml」。
//
// 口径：推荐摄入 = 体重 × 30 ml（健康成人常见参考口径，脚注明示；个体差异大，
// 运动出汗另计）；进度条封顶 100%，超出部分单独标出。

import { Text, View, type TextStyle, type ViewStyle } from "nsh";
import { Icons } from "../Icons";
import { T } from "./kit";
import { isMediumWidget, widgetFrameStyle, type WidgetSizeInput } from "./kit-widget";

/** 一次喝水。 */
export interface WaterCup {
	/** 杯名（「水杯」「矿泉水」）。 */
	name: string;
	/** 容量（ml）。 */
	ml: number;
	/** 时间（HH:MM，可省）。 */
	at?: string;
}

export interface WaterCardProps {
	/** 标题。 */
	title?: string;
	/** 体重（kg，推荐量 = 体重 × 30ml）。 */
	weightKg: number;
	/** 今天喝的（1–10 杯，按给定顺序展示）。 */
	cups: WaterCup[];
	/** 脚注备注。 */
	note?: string;
	/** 卡片尺寸：small（300×300）/ medium（600×300）。 */
	size?: WidgetSizeInput;
	width?: number;
	testID?: string;
}

/** 推荐摄入口径（ml/kg）。 */
export const WATER_ML_PER_KG = 30;

/** 饮水结果（纯函数，复制文本与测试共用）。 */
export interface WaterReport {
	/** 推荐摄入（ml）。 */
	recommendMl: number;
	/** 已喝合计（ml）。 */
	totalMl: number;
	/** 还差多少（ml，达标为 0）。 */
	remainingMl: number;
	/** 完成度（% 保留 1 位小数）。 */
	percent: number;
	/** 是否已达推荐量。 */
	done: boolean;
}

const round1 = (n: number) => Math.round(n * 10) / 10;

/** 饮水推算（纯函数）：推荐量、合计、剩余与完成度。 */
export function waterReport(weightKg: number, cups: WaterCup[]): WaterReport | null {
	if (!(weightKg > 0) || !Array.isArray(cups) || cups.length === 0) return null;
	let totalMl = 0;
	for (const cup of cups) {
		if (!cup || typeof cup.ml !== "number" || !(cup.ml > 0)) return null;
		totalMl += cup.ml;
	}
	const recommendMl = Math.round(weightKg * WATER_ML_PER_KG);
	return {
		recommendMl,
		totalMl,
		remainingMl: Math.max(0, recommendMl - totalMl),
		percent: round1(Math.min((totalMl / recommendMl) * 100, 999.9)),
		done: totalMl >= recommendMl,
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

export function WaterCard(props: WaterCardProps) {
	const r = waterReport(props.weightKg, props.cups);
	return (
		<View
			testID={props.testID ?? "water-card"}
			role="group"
			accessibilityLabel={`今天已喝水 ${r?.totalMl ?? 0} 毫升，推荐 ${r?.recommendMl ?? 0} 毫升，${r?.done ? "已达标" : `还差 ${r?.remainingMl ?? 0} 毫升`}`}
			style={{
				...CARD,
				...widgetFrameStyle(props.size, props.width),
				backgroundColor: T.surface,
				boxShadow:
					"0 0 0 1px rgba(0,0,0,0.04), 0 8px 32px -4px rgba(0,0,0,0.06), 0 1px 3px 0 rgba(0,0,0,0.04)",
			}}
		>
			{/* 头：标题 + 体重与推荐量 */}
			<View style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 16, paddingTop: 16, paddingBottom: 4 }}>
				<View style={{ width: 34, height: 34, borderRadius: 11, alignItems: "center", justifyContent: "center", backgroundColor: T.accentSoft }}>
					<Icons name="glass-water" size={18} color={T.accentSoftFg} />
				</View>
				<View style={{ flex: 1, minWidth: 0 }}>
					<Text style={{ fontSize: 15, lineHeight: 20, fontWeight: "600", numberOfLines: 1, color: T.foreground }}>
						{props.title ?? "今天喝水"}
					</Text>
					<Text style={{ ...NUM, fontSize: 11, lineHeight: 15, color: T.muted, numberOfLines: 1 }}>
						{`${props.weightKg} kg · 推荐 ${r?.recommendMl ?? 0} ml（体重 × ${WATER_ML_PER_KG}）`}
					</Text>
				</View>
			</View>

			{/* 主行：已喝合计 + 进度条 */}
			<View style={{ paddingHorizontal: 16, paddingTop: 12 }}>
				<View
					style={{
						borderRadius: 14,
						paddingHorizontal: 14,
						paddingVertical: 12,
						backgroundColor: T.accentSoft,
					}}
				>
					<Text style={{ fontSize: 11, lineHeight: 15, color: T.accentSoftFg }}>{r?.done ? "已达标" : "已喝"}</Text>
					<View style={{ flexDirection: "row", alignItems: "baseline", gap: 4 }}>
						<Text style={{ ...NUM, fontSize: 34, lineHeight: 40, fontWeight: "700", color: T.accentSoftFg }}>
							{r?.totalMl ?? 0}
						</Text>
						<Text style={{ fontSize: 13, lineHeight: 18, color: T.accentSoftFg }}>ml</Text>
					</View>
					<View style={{ marginTop: 10, height: 8, borderRadius: 4, backgroundColor: "rgba(255,255,255,0.45)" }}>
						{/* 条长封顶 100%：超出部分靠文案表达，条不再拉长。 */}
						<View style={{ height: 8, borderRadius: 4, width: `${Math.min(r?.percent ?? 0, 100)}%`, backgroundColor: T.accentSoftFg }} />
					</View>
				</View>
			</View>

			{/* 剩余 / 杯数 */}
			<View style={{ paddingHorizontal: 16, paddingTop: 12, gap: 6 }}>
				<View style={{ flexDirection: "row", gap: 8 }}>
					<View style={{ flex: 1, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 9, backgroundColor: T.surfaceSecondary }}>
						<Text style={{ fontSize: 11, lineHeight: 15, color: T.muted }}>{r?.done ? "超出" : "还差"}</Text>
						<Text style={{ ...NUM, fontSize: 19, lineHeight: 24, fontWeight: "700", color: T.foreground }}>
							{r ? (r.done ? `${r.totalMl - r.recommendMl} ml` : `${r.remainingMl} ml`) : "0 ml"}
						</Text>
					</View>
					<View style={{ flex: 1, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 9, backgroundColor: T.surfaceSecondary }}>
						<Text style={{ fontSize: 11, lineHeight: 15, color: T.muted }}>杯数</Text>
						<Text style={{ ...NUM, fontSize: 19, lineHeight: 24, fontWeight: "700", color: T.foreground }}>
							{props.cups.length}
						</Text>
					</View>
				</View>
				{props.cups.map((cup) => (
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
						<If when={cup.at}>
							<Text style={{ ...NUM, fontSize: 12, lineHeight: 16, color: T.muted, width: 44, flexShrink: 0 }}>
								{cup.at}
							</Text>
						</If>
						<Text style={{ fontSize: 13, lineHeight: 18, color: T.foreground, flex: 1, minWidth: 0, numberOfLines: 1 }}>
							{cup.name}
						</Text>
						<Text style={{ ...NUM, fontSize: 12, lineHeight: 16, fontWeight: "600", color: T.muted, flexShrink: 0 }}>
							{`${cup.ml} ml`}
						</Text>
					</View>
				))}
			</View>

			{/* 脚：口径说明 */}
			<If when={!!props.note} else={<View style={{ height: 16 }} />}>
				<View style={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: 16 }}>
					<View style={{ height: 1, marginBottom: 10, backgroundColor: T.surfaceSeparator }} />
					<View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
						<Icons name="glass-water" size={11} color={T.muted} />
						<Text style={{ fontSize: 11, lineHeight: 15, color: T.muted, flex: 1, minWidth: 0, numberOfLines: 2 }}>
							{props.note}
						</Text>
					</View>
				</View>
			</If>
		</View>
	);
}
