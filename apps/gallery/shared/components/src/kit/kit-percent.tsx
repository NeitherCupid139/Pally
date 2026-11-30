// PercentCard —— 百分比卡：一个数占另一个数的百分比。
//
// 数据由调用方给（任务结果里的 ```percent 围栏，见 `shared/ui/src/card-directive.ts`）：
// 两个数都来自用户原话；**百分比 / 剩余 / 超出不进围栏**——本组件在渲染时算，
// 模型不写「占 40%」。
//
// 口径：百分比 = part ÷ whole × 100，保留 1 位小数；超出 whole 时进度条封顶、
// 超出部分单独标出。

import { Text, View, type TextStyle, type ViewStyle } from "nsgo";
import { Icons } from "../Icons";
import { T } from "./kit";
import { isMediumWidget, widgetFrameStyle, type WidgetSizeInput } from "./kit-widget";

export interface PercentCardProps {
	/** 标题（「本月支出占比」）。 */
	title?: string;
	/** 占比数（分子）。 */
	part: number;
	/** 总数（分母，> 0）。 */
	whole: number;
	/** 脚注备注。 */
	note?: string;
	/** 卡片尺寸：small（300×300）/ medium（600×300）。 */
	size?: WidgetSizeInput;
	width?: number;
	testID?: string;
}

/** 百分比结果（纯函数，复制文本与测试共用）。 */
export interface PercentReport {
	/** 百分比（1 位小数）。 */
	pct: number;
	/** 百分比展示文本（如 "40%" / "117.5%"）。 */
	pctText: string;
	/** 剩余额（whole - part；负数 = 超出）。 */
	remaining: number;
	/** 是否超出 whole。 */
	over: boolean;
}

/** 百分比推算（纯函数）。 */
export function percentReport(part: number, whole: number): PercentReport | null {
	if (!(whole > 0) || !(part >= 0)) return null;
	const pct = Math.round((part / whole) * 1000) / 10;
	return {
		pct,
		pctText: `${pct}%`,
		remaining: whole - part,
		over: part > whole,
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

export function PercentCard(props: PercentCardProps) {
	const r = percentReport(props.part, props.whole);
	return (
		<View
			testID={props.testID ?? "percent-card"}
			role="group"
			accessibilityLabel={`${props.part} 占 ${props.whole} 的 ${r?.pctText ?? "0%"}${r?.over ? "，已超出" : ""}`}
			style={{
				...CARD,
				...widgetFrameStyle(props.size, props.width),
				backgroundColor: T.surface,
				boxShadow:
					"0 0 0 1px rgba(0,0,0,0.04), 0 8px 32px -4px rgba(0,0,0,0.06), 0 1px 3px 0 rgba(0,0,0,0.04)",
			}}
		>
			{/* 头：标题 + 分子分母 */}
			<View style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 16, paddingTop: 16, paddingBottom: 4 }}>
				<View style={{ width: 34, height: 34, borderRadius: 11, alignItems: "center", justifyContent: "center", backgroundColor: T.accentSoft }}>
					<Icons name="percent" size={18} color={T.accentSoftFg} />
				</View>
				<View style={{ flex: 1, minWidth: 0 }}>
					<Text style={{ fontSize: 15, lineHeight: 20, fontWeight: "600", numberOfLines: 1, color: T.foreground }}>
						{props.title ?? "占比"}
					</Text>
					<Text style={{ ...NUM, fontSize: 11, lineHeight: 15, color: T.muted, numberOfLines: 1 }}>
						{`${props.part} / ${props.whole}`}
					</Text>
				</View>
			</View>

			{/* 主行：百分比大数字 + 进度条 */}
			<View style={{ paddingHorizontal: 16, paddingTop: 12 }}>
				<View
					style={{
						borderRadius: 14,
						paddingHorizontal: 14,
						paddingVertical: 12,
						backgroundColor: T.accentSoft,
					}}
				>
					<Text style={{ fontSize: 11, lineHeight: 15, color: T.accentSoftFg }}>占比</Text>
					<Text style={{ ...NUM, fontSize: 34, lineHeight: 40, fontWeight: "700", color: T.accentSoftFg }}>
						{r?.pctText ?? "0%"}
					</Text>
					<View style={{ marginTop: 10, height: 8, borderRadius: 4, backgroundColor: "rgba(255,255,255,0.45)" }}>
						{/* 条长封顶 100%：超出部分靠文案表达，条不再拉长。 */}
						<View style={{ height: 8, borderRadius: 4, width: `${Math.min(r?.pct ?? 0, 100)}%`, backgroundColor: T.accentSoftFg }} />
					</View>
				</View>
			</View>

			{/* 剩余 / 超出 */}
			<View style={{ paddingHorizontal: 16, paddingTop: 12, gap: 6 }}>
				<View style={{ flexDirection: "row", gap: 8 }}>
					<View style={{ flex: 1, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 9, backgroundColor: T.surfaceSecondary }}>
						<Text style={{ fontSize: 11, lineHeight: 15, color: T.muted }}>{r?.over ? "超出" : "剩余"}</Text>
						<Text
							style={{
								...NUM,
								fontSize: 19,
								lineHeight: 24,
								fontWeight: "700",
								color: r?.over ? "#B43635" : T.foreground,
							}}
						>
							{r ? Math.abs(r.remaining) : 0}
						</Text>
					</View>
					<View style={{ flex: 1, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 9, backgroundColor: T.surfaceSecondary }}>
						<Text style={{ fontSize: 11, lineHeight: 15, color: T.muted }}>总数</Text>
						<Text style={{ ...NUM, fontSize: 19, lineHeight: 24, fontWeight: "700", color: T.foreground }}>
							{props.whole}
						</Text>
					</View>
				</View>
			</View>

			{/* 脚：口径说明 */}
			<If when={!!props.note} else={<View style={{ height: 16 }} />}>
				<View style={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: 16 }}>
					<View style={{ height: 1, marginBottom: 10, backgroundColor: T.surfaceSeparator }} />
					<View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
						<Icons name="percent" size={11} color={T.muted} />
						<Text style={{ fontSize: 11, lineHeight: 15, color: T.muted, flex: 1, minWidth: 0, numberOfLines: 2 }}>
							{props.note}
						</Text>
					</View>
				</View>
			</If>
		</View>
	);
}
