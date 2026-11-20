// QuoteCard —— 语录卡：一句引用 + 作者 + 译文。
//
// 数据由调用方给（任务结果里的 ```quote 围栏，见 `shared/ui/src/card-directive.ts`）：
// 纯生成型内容（同翻译先例）——文本就是模型的回答，没有取数、没有派生。

import { Text, View, type TextStyle, type ViewStyle } from "nsh";
import { Icons } from "../Icons";
import { T } from "./kit";
import { isMediumWidget, widgetFrameStyle, type WidgetSizeInput } from "./kit-widget";

export interface QuoteCardProps {
	/** 引文（1–200 字）。 */
	text: string;
	/** 作者（「尼采」）。 */
	author?: string;
	/** 出处（「《查拉图斯特拉如是说》」）。 */
	source?: string;
	/** 译文 / 白话版（原句是外文或文言时给）。 */
	translated?: string;
	/** 脚注备注（背景一句话）。 */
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

export function QuoteCard(props: QuoteCardProps) {
	return (
		<View
			testID={props.testID ?? "quote-card"}
			role="group"
			accessibilityLabel={`语录${props.author ? ` ${props.author}` : ""}：${props.text}`}
			style={{
				...CARD,
				...widgetFrameStyle(props.size, props.width),
				backgroundColor: T.surface,
				boxShadow:
					"0 0 0 1px rgba(0,0,0,0.04), 0 8px 32px -4px rgba(0,0,0,0.06), 0 1px 3px 0 rgba(0,0,0,0.04)",
			}}
		>
			{/* 头：引号标 */}
			<View style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 16, paddingTop: 16, paddingBottom: 2 }}>
				<View style={{ width: 34, height: 34, borderRadius: 11, alignItems: "center", justifyContent: "center", backgroundColor: T.accentSoft }}>
					<Icons name="quote" size={18} color={T.accentSoftFg} />
				</View>
				<Text style={{ fontSize: 12.5, lineHeight: 18, fontWeight: "600", color: T.accentSoftFg, flex: 1, minWidth: 0, numberOfLines: 1 }}>
					{props.source ?? "语录"}
				</Text>
			</View>

			{/* 引文：大字 + 落款 */}
			<View style={{ paddingHorizontal: 16, paddingTop: 8, gap: 8 }}>
				<Text style={{ fontSize: 16, lineHeight: 26, fontWeight: "600", color: T.foreground }}>
					{`「${props.text}」`}
				</Text>
				<If when={!!props.translated}>
					<Text style={{ fontSize: 12.5, lineHeight: 19, color: T.muted }}>{props.translated}</Text>
				</If>
				<If when={!!props.author}>
					<Text style={{ fontSize: 12, lineHeight: 17, fontWeight: "600", color: T.accentSoftFg, alignSelf: "flex-end" }}>
						{`—— ${props.author}`}
					</Text>
				</If>
			</View>

			{/* 脚：口径说明 */}
			<If when={!!props.note} else={<View style={{ height: 16 }} />}>
				<View style={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: 16 }}>
					<View style={{ height: 1, marginBottom: 10, backgroundColor: T.surfaceSeparator }} />
					<View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
						<Icons name="quote" size={11} color={T.muted} />
						<Text style={{ fontSize: 11, lineHeight: 15, color: T.muted, flex: 1, minWidth: 0, numberOfLines: 1 }}>
							{props.note}
						</Text>
					</View>
				</View>
			</If>
		</View>
	);
}
