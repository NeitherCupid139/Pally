// ChartCard —— 统计图卡：横向条形图，条长按最大值归一。
//
// 数据由调用方给（任务结果里的 ```chart 围栏，见 `shared/ui/src/card-directive.ts`）：
// 数值是生成型内容（同翻译先例），但**条长由本组件在渲染时确定性归一**
// （按最大值），模型不写百分比——同倒数日「剩余天数界面自己算」的先例。

import { Text, View, type TextStyle, type ViewStyle } from "nsgo";
import { Icons } from "../Icons";
import { T } from "./kit";
import { isMediumWidget, widgetFrameStyle, type WidgetSizeInput } from "./kit-widget";

export interface ChartCardProps {
	title: string;
	/** 数值单位（「次」「万」；缺省不显示）。 */
	unit?: string;
	/** 条目 2–8 个，value ≥ 0 且至少一项 > 0（解析层保证）。 */
	items: { label: string; value: number }[];
	/** 脚注备注（口径说明等）。 */
	note?: string;
	/** 卡片尺寸：small（300×300）/ medium（600×300）。 */
	size?: WidgetSizeInput;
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

/** 数值显示：整数原样、小数去掉尾零（420 → 420，7.50 → 7.5）。 */
function num(n: number): string {
	if (!Number.isFinite(n)) return "—";
	if (Number.isInteger(n)) return `${n}`;
	return `${Number(n.toFixed(2))}`;
}

export function ChartCard(props: ChartCardProps) {
	const values = props.items.map((item) => item.value);
	const max = Math.max(...values, 0);
	const unit = props.unit ?? "";

	return (
		<View
			testID={props.testID ?? "chart-card"}
			role="group"
			accessibilityLabel={`统计图 ${props.title}，${props.items.length} 项`}
			style={{
				...CARD,
				...widgetFrameStyle(props.size, props.width),
				backgroundColor: T.surface,
				boxShadow:
					"0 0 0 1px rgba(0,0,0,0.04), 0 8px 32px -4px rgba(0,0,0,0.06), 0 1px 3px 0 rgba(0,0,0,0.04)",
			}}
		>
			{/* 头：标题 + 条目数角标 */}
			<View style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 16, paddingTop: 16, paddingBottom: 4 }}>
				<View style={{ width: 34, height: 34, borderRadius: 11, alignItems: "center", justifyContent: "center", backgroundColor: T.accentSoft }}>
					<Icons name="chart-column" size={18} color={T.accentSoftFg} />
				</View>
				<View style={{ flex: 1, minWidth: 0 }}>
					<Text style={{ fontSize: 15, lineHeight: 20, fontWeight: "600", numberOfLines: 1, color: T.foreground }}>
						{props.title}
					</Text>
					<If when={!!unit}>
						<Text style={{ fontSize: 11.5, lineHeight: 16, numberOfLines: 1, color: T.muted }}>
							{`单位：${unit}`}
						</Text>
					</If>
				</View>
				<View style={{ paddingHorizontal: 9, paddingVertical: 4, borderRadius: 999, backgroundColor: T.accentSoft, flexShrink: 0 }}>
					<Text style={{ fontSize: 11, lineHeight: 15, fontWeight: "600", fontVariant: ["tabular-nums"], color: T.accentSoftFg }}>
						{`${props.items.length} 项`}
					</Text>
				</View>
			</View>

			{/* 条形：标签 → 条（按最大值归一）→ 数值 */}
			<View style={{ paddingHorizontal: 16, paddingTop: 10, gap: 8 }}>
				<Each of={props.items} key={(item) => item.label}>
					{(item) => {
						const ratio = max > 0 ? Math.max(0, Math.min(1, item().value / max)) : 0;
						return (
							<View style={{ gap: 4 }}>
								<View style={{ flexDirection: "row", alignItems: "baseline", gap: 8 }}>
									<Text style={{ fontSize: 12.5, lineHeight: 17, fontWeight: "600", color: T.foreground, flexShrink: 1, minWidth: 0, numberOfLines: 1, flex: 1 }}>
										{item().label}
									</Text>
									<Text style={{ ...NUM, fontSize: 12.5, lineHeight: 17, fontWeight: "700", color: T.foreground, flexShrink: 0 }}>
										{`${num(item().value)}${unit ? ` ${unit}` : ""}`}
									</Text>
								</View>
								<View style={{ height: 8, borderRadius: 999, backgroundColor: T.surfaceSecondary, overflow: "hidden" }}>
									<View style={{ width: `${ratio * 100}%`, height: "100%", borderRadius: 999, backgroundColor: T.accent }} />
								</View>
							</View>
						);
					}}
				</Each>
			</View>

			{/* 脚：口径说明 */}
			<If when={!!props.note} else={<View style={{ height: 16 }} />}>
				<View style={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: 16 }}>
					<View style={{ height: 1, marginBottom: 10, backgroundColor: T.surfaceSeparator }} />
					<View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
						<Icons name="percent" size={11} color={T.muted} />
						<Text style={{ fontSize: 11, lineHeight: 15, color: T.muted, flex: 1, minWidth: 0, numberOfLines: 1 }}>
							{props.note}
						</Text>
					</View>
				</View>
			</If>
		</View>
	);
}
