// ConvertCard —— 单位换算卡：原值 + 一组换算结果。
//
// 数据由调用方给（任务结果里的 ```convert 围栏，见 `shared/ui/src/card-directive.ts`）：
// 换算值是生成型内容（同翻译先例——就是模型自己的回答），界面只做确定性展示，
// 不补数、不猜字段；脚注如实说明口径。

import { Text, View, type TextStyle, type ViewStyle } from "nsh";
import { Icons } from "../Icons";
import { T } from "./kit";
import { isMediumWidget, widgetFrameStyle, type WidgetSizeInput } from "./kit-widget";

export interface ConvertCardProps {
	/** 原值（180）。 */
	value: number;
	/** 原单位（「磅」）。 */
	unit: string;
	/** 换算目标 1–8 个（解析层保证）。 */
	items: { unit: string; value: number }[];
	/** 脚注备注。 */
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

const VALUE_NUM: TextStyle = {
	fontSize: 30,
	lineHeight: 38,
	fontWeight: "700",
	fontVariant: ["tabular-nums"],
	letterSpacing: -0.5,
};

/** 数值显示：整数原样、小数去掉尾零（81.60 → 81.6）。 */
function num(n: number): string {
	if (!Number.isFinite(n)) return "—";
	if (Number.isInteger(n)) return `${n}`;
	return `${Number(n.toFixed(2))}`;
}

export function ConvertCard(props: ConvertCardProps) {
	return (
		<View
			testID={props.testID ?? "convert-card"}
			role="group"
			accessibilityLabel={`单位换算 ${num(props.value)} ${props.unit}，换算 ${props.items.length} 个单位`}
			style={{
				...CARD,
				...widgetFrameStyle(props.size, props.width),
				backgroundColor: T.surface,
				boxShadow:
					"0 0 0 1px rgba(0,0,0,0.04), 0 8px 32px -4px rgba(0,0,0,0.06), 0 1px 3px 0 rgba(0,0,0,0.04)",
			}}
		>
			{/* 头：原值 + 单位 */}
			<View style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 16, paddingTop: 16, paddingBottom: 4 }}>
				<View style={{ width: 34, height: 34, borderRadius: 11, alignItems: "center", justifyContent: "center", backgroundColor: T.accentSoft }}>
					<Icons name="ruler" size={18} color={T.accentSoftFg} />
				</View>
				<View style={{ flex: 1, minWidth: 0 }}>
					<Text style={{ fontSize: 15, lineHeight: 20, fontWeight: "600", numberOfLines: 1, color: T.foreground }}>
						单位换算
					</Text>
					<Text style={{ fontSize: 11.5, lineHeight: 16, numberOfLines: 1, color: T.muted }}>
						{`${props.items.length} 个换算结果`}
					</Text>
				</View>
			</View>

			{/* 主数字：原值 + 原单位 */}
			<View style={{ alignItems: "center", paddingHorizontal: 16, paddingTop: 8, paddingBottom: 4 }}>
				<Text style={{ ...VALUE_NUM, color: T.foreground }}>
					{num(props.value)}
					<Text style={{ ...VALUE_NUM, fontSize: 18, lineHeight: 26, color: T.muted }}>{` ${props.unit}`}</Text>
				</Text>
			</View>

			{/* 每个目标单位一行 */}
			<View style={{ paddingHorizontal: 16, paddingTop: 10, gap: 6 }}>
				<Each of={props.items} key={(item) => item.unit}>
					{(item) => (
						<View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
							<Text style={{ fontSize: 13, lineHeight: 18, fontWeight: "600", color: T.foreground, flexShrink: 1, minWidth: 0, flex: 1, numberOfLines: 1 }}>
								{item().unit}
							</Text>
							<Text style={{ ...NUM, fontSize: 13, lineHeight: 18, fontWeight: "700", color: T.foreground, flexShrink: 0 }}>
								{num(item().value)}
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
						<Icons name="ruler" size={11} color={T.muted} />
						<Text style={{ fontSize: 11, lineHeight: 15, color: T.muted, flex: 1, minWidth: 0, numberOfLines: 1 }}>
							{props.note}
						</Text>
					</View>
				</View>
			</If>
		</View>
	);
}
