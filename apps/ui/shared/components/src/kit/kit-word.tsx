// WordCard —— 单词卡：词条 + 音标 + 释义 + 例句 + 记忆线索。
//
// 数据由调用方给（任务结果里的 ```word 围栏，见 `shared/ui/src/card-directive.ts`）：
// 释义与例句就是模型自己给出的回答（生成型内容，同翻译 / 食谱先例），组件只排版，
// 不做二次查询、不补词性。

import { Scroll, Text, View, type TextStyle, type ViewStyle } from "nsgo";
import { Icons } from "../Icons";
import { T } from "./kit";
import { isMediumWidget, widgetFrameStyle, type WidgetSizeInput } from "./kit-widget";

export interface WordCardProps {
	/** 词条本身。 */
	word: string;
	/** 音标（缺省不显示）。 */
	phonetic?: string;
	/** 所属语言（缺省不显示）。 */
	lang?: string;
	/** 释义列表（词性 + 释义）。 */
	meanings: { pos?: string; def: string }[];
	/** 例句（原文 + 译文；缺省不显示）。 */
	examples?: { text: string; translated?: string }[];
	/** 记忆线索 / 辨析（缺省不显示）。 */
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

const WORD: TextStyle = {
	fontSize: 24,
	lineHeight: 32,
	fontWeight: "700",
	letterSpacing: -0.3,
};

const PHONETIC: TextStyle = {
	fontSize: 13,
	lineHeight: 18,
};

const POS: TextStyle = {
	fontSize: 11.5,
	lineHeight: 16,
	fontWeight: "600",
};

const DEF: TextStyle = {
	fontSize: 13.5,
	lineHeight: 19,
};

const EXAMPLE: TextStyle = {
	fontSize: 12.5,
	lineHeight: 18,
};

export function WordCard(props: WordCardProps) {
	return (
		<View
			testID={props.testID ?? "word-card"}
			role="group"
			accessibilityLabel={`单词 ${props.word}，${props.meanings.length} 条释义`}
			style={{
				...CARD,
				...widgetFrameStyle(props.size, props.width),
				backgroundColor: T.surface,
				boxShadow:
					"0 0 0 1px rgba(0,0,0,0.04), 0 8px 32px -4px rgba(0,0,0,0.06), 0 1px 3px 0 rgba(0,0,0,0.04)",
			}}
		>
			{/* 头：词条 + 音标 + 语言角标 */}
			<View style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 16, paddingTop: 16, paddingBottom: 4 }}>
				<View style={{ width: 34, height: 34, borderRadius: 11, alignItems: "center", justifyContent: "center", backgroundColor: T.accentSoft }}>
					<Icons name="book" size={18} color={T.accentSoftFg} />
				</View>
				<View style={{ flex: 1, minWidth: 0 }}>
					<Text style={{ ...WORD, color: T.foreground , numberOfLines: 1}}>
						{props.word}
					</Text>
					<If when={!!props.phonetic}>
						<Text style={{ ...PHONETIC, color: T.muted , numberOfLines: 1}}>
							{props.phonetic}
						</Text>
					</If>
				</View>
				<If when={!!props.lang}>
					<View style={{ paddingHorizontal: 9, paddingVertical: 4, borderRadius: 999, backgroundColor: T.accentSoft, flexShrink: 0, maxWidth: 96 }}>
						<Text style={{ fontSize: 11, lineHeight: 15, fontWeight: "600", numberOfLines: 1, color: T.accentSoftFg }}>
							{props.lang}
						</Text>
					</View>
				</If>
			</View>

			{/* 释义（长释义滚动封顶） */}
			<Scroll scrollbar={false} style={{ maxHeight: 190 }} contentStyle={{ paddingHorizontal: 16, paddingTop: 10, gap: 8 }}>
				{props.meanings.map((m, index) => (
					<View style={{ flexDirection: "row", gap: 8 }}>
						<If when={!!m.pos}>
							<View style={{ flexShrink: 0, paddingTop: 1.5, minWidth: 30, alignItems: "flex-start" }}>
								<Text style={{ ...POS, color: T.accentSoftFg , numberOfLines: 1}}>
									{m.pos}
								</Text>
							</View>
						</If>
						<Text style={{ ...DEF, color: T.foreground, flex: 1, minWidth: 0 }}>{m.def}</Text>
					</View>
				))}
			</Scroll>

			{/* 例句 */}
			<If when={(props.examples?.length ?? 0) > 0}>
				<View style={{ marginHorizontal: 16, marginTop: 10, borderRadius: 14, backgroundColor: T.surfaceSecondary, paddingVertical: 4 }}>
					{props.examples!.map((e, index) => (
						<View style={{ paddingHorizontal: 14, paddingVertical: 6 }}>
							<Text style={{ ...EXAMPLE, color: T.foreground }}>{e.text}</Text>
							<If when={!!e.translated}>
								<Text style={{ ...EXAMPLE, color: T.muted, paddingTop: 2 }}>{e.translated}</Text>
							</If>
							<If when={index < props.examples!.length - 1}>
								<View style={{ height: 1, marginTop: 6, backgroundColor: T.surfaceSeparator }} />
							</If>
						</View>
					))}
				</View>
			</If>

			{/* 记忆线索 */}
			<If when={!!props.note}>
				<View style={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: 16 }}>
					<View style={{ flexDirection: "row", gap: 8, borderRadius: 14, backgroundColor: T.accentSoft, paddingHorizontal: 12, paddingVertical: 10 }}>
						<Icons name="sparkles" size={13} color={T.accentSoftFg} />
						<Text style={{ ...EXAMPLE, color: T.accentSoftFg, flex: 1, minWidth: 0 }}>{props.note}</Text>
					</View>
				</View>
			</If>
			<If when={!props.note && (props.examples?.length ?? 0) > 0}>
				<View style={{ height: 10 }} />
			</If>
		</View>
	);
}
