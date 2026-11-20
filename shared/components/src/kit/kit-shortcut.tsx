// ShortcutCard —— 快捷键速查卡：一组「按键 + 说明」，键帽样式。
//
// 数据由调用方给（任务结果里的 ```shortcut 围栏，见 `shared/ui/src/card-directive.ts`）：
// 按键与说明是生成型内容（模型知识 / 用户原话，同代码片段先例），组件只排版，
// 不执行、不校验按键是否真实存在。

import { Scroll, Text, View, type TextStyle, type ViewStyle } from "nsh";
import { Icons } from "../Icons";
import { T } from "./kit";
import { isMediumWidget, widgetFrameStyle, type WidgetSizeInput } from "./kit-widget";

export interface ShortcutCardProps {
	/** 主题（「VS Code 常用」「macOS 终端」）。 */
	title?: string;
	/** 快捷键 1–12 组（解析层保证）。 */
	items: { keys: string; desc: string }[];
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

const KEYCAP: TextStyle = {
	fontSize: 12,
	lineHeight: 17,
	fontWeight: "600",
	fontFamily: "monospace",
	color: T.foreground,
};

export function ShortcutCard(props: ShortcutCardProps) {
	return (
		<View
			testID={props.testID ?? "shortcut-card"}
			role="group"
			accessibilityLabel={`快捷键 ${props.title ?? "速查"}，${props.items.length} 组`}
			style={{
				...CARD,
				...widgetFrameStyle(props.size, props.width),
				backgroundColor: T.surface,
				boxShadow:
					"0 0 0 1px rgba(0,0,0,0.04), 0 8px 32px -4px rgba(0,0,0,0.06), 0 1px 3px 0 rgba(0,0,0,0.04)",
			}}
		>
			{/* 头：标题 + 组数角标 */}
			<View style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 16, paddingTop: 16, paddingBottom: 4 }}>
				<View style={{ width: 34, height: 34, borderRadius: 11, alignItems: "center", justifyContent: "center", backgroundColor: T.accentSoft }}>
					<Icons name="keyboard" size={18} color={T.accentSoftFg} />
				</View>
				<View style={{ flex: 1, minWidth: 0 }}>
					<Text style={{ fontSize: 15, lineHeight: 20, fontWeight: "600", numberOfLines: 1, color: T.foreground }}>
						{props.title ?? "快捷键"}
					</Text>
				</View>
				<View style={{ paddingHorizontal: 9, paddingVertical: 4, borderRadius: 999, backgroundColor: T.accentSoft, flexShrink: 0 }}>
					<Text style={{ fontSize: 11, lineHeight: 15, fontWeight: "600", fontVariant: ["tabular-nums"], color: T.accentSoftFg }}>
						{`${props.items.length} 组`}
					</Text>
				</View>
			</View>

			{/* 每组一行：键帽 + 说明 */}
			<Scroll scrollbar={false} style={{ maxHeight: 252 }} contentStyle={{ paddingHorizontal: 16, paddingTop: 10, gap: 6 }}>
				{props.items.map((item) => (
					<View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
						<View
							style={{
								paddingHorizontal: 9,
								paddingVertical: 4,
								borderRadius: 8,
								backgroundColor: T.surfaceSecondary,
								boxShadow: "0 1px 0 rgba(0,0,0,0.10)",
								borderWidth: 1,
								borderColor: T.separatorTertiary,
								flexShrink: 0,
								alignItems: "center",
							}}
						>
							<Text style={{ ...KEYCAP, numberOfLines: 1 }}>{item.keys}</Text>
						</View>
						<Text style={{ fontSize: 13, lineHeight: 18, color: T.foreground, flex: 1, minWidth: 0, numberOfLines: 2 }}>
							{item.desc}
						</Text>
					</View>
				))}
			</Scroll>

			{/* 脚：口径说明 */}
			<If when={!!props.note} else={<View style={{ height: 16 }} />}>
				<View style={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: 16 }}>
					<View style={{ height: 1, marginBottom: 10, backgroundColor: T.surfaceSeparator }} />
					<View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
						<Icons name="keyboard" size={11} color={T.muted} />
						<Text style={{ fontSize: 11, lineHeight: 15, color: T.muted, flex: 1, minWidth: 0, numberOfLines: 1 }}>
							{props.note}
						</Text>
					</View>
				</View>
			</If>
		</View>
	);
}
