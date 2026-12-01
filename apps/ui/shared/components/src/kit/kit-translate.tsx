// TranslateCard —— 翻译卡：原文 / 译文 / 语言方向。
//
// 数据由调用方给（任务结果里的 ```translate 围栏，见 `shared/ui/src/card-directive.ts`）：
// 译文就是模型自己给出的回答（生成型内容，同 Mermaid 先例），组件只排版，
// 不做二次翻译、不补语言名。

import { Scroll, Text, View, type TextStyle, type ViewStyle } from "nsgo";
import { Icons } from "../Icons";
import { T } from "./kit";
import { isMediumWidget, widgetFrameStyle, type WidgetSizeInput } from "./kit-widget";

export interface TranslateCardProps {
	/** 原文。 */
	source: string;
	/** 译文。 */
	translated: string;
	/** 源语言（「英语」/「EN」…；缺省不显示）。 */
	from?: string;
	/** 目标语言。 */
	to: string;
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

const LANG: TextStyle = {
	fontSize: 11,
	lineHeight: 15,
	fontWeight: "600",
	letterSpacing: 0.4,
	numberOfLines: 1,
};

const BODY: TextStyle = {
	fontSize: 13.5,
	lineHeight: 20,
};

export function TranslateCard(props: TranslateCardProps) {
	return (
		<View
			testID={props.testID ?? "translate-card"}
			role="group"
			accessibilityLabel={`翻译到${props.to}`}
			style={{
				...CARD,
				...widgetFrameStyle(props.size, props.width),
				backgroundColor: T.surface,
				boxShadow:
					"0 0 0 1px rgba(0,0,0,0.04), 0 8px 32px -4px rgba(0,0,0,0.06), 0 1px 3px 0 rgba(0,0,0,0.04)",
			}}
		>
			{/* 语言方向行 */}
			<View style={{ flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 16, paddingTop: 14, paddingBottom: 10 }}>
				<Text style={{ ...LANG, color: T.muted, flexShrink: 1 }}>{props.from ?? "原文"}</Text>
				<Icons name="arrow-right" size={12} color={T.muted} />
				<Text style={{ ...LANG, color: T.accentSoftFg, flexShrink: 1 }}>{props.to}</Text>
			</View>

			{/* 原文块：弱置底色，长文滚动封顶 */}
			<View style={{ marginHorizontal: 16, borderRadius: 14, backgroundColor: T.surfaceSecondary }}>
				<Scroll scrollbar={false} style={{ maxHeight: 128 }} contentStyle={{ paddingHorizontal: 14, paddingVertical: 10 }}>
					<Text style={{ ...BODY, color: T.muted }}>{props.source}</Text>
				</Scroll>
			</View>

			{/* 译文块 */}
			<View style={{ flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 16, paddingTop: 12, paddingBottom: 4 }}>
				<Icons name="globe" size={13} color={T.accentSoftFg} />
				<Text style={{ ...LANG, color: T.accentSoftFg }}>{props.to}</Text>
			</View>
			<Scroll scrollbar={false} style={{ maxHeight: 220 }} contentStyle={{ paddingHorizontal: 16, paddingBottom: 16 }}>
				<Text style={{ ...BODY, fontSize: 14.5, lineHeight: 22, color: T.foreground }}>{props.translated}</Text>
			</Scroll>
		</View>
	);
}
