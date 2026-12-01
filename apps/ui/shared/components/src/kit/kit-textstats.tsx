// TextStatsCard —— 文本统计卡：text 进围栏（用户原话或模型草稿，生成型内容），
// **各项统计不进围栏**——UI 按字 / 词 / 行确定性计数，模型不写「共 N 字」。
//
// 数据由调用方给（任务结果里的 ```textstats 围栏，见 `shared/ui/src/card-directive.ts`）。
// 口径（textStats，导出给 card-text 的确定性转写共用）：
//   字符 = 全部码点；净字符 = 去空白；词数 = CJK 字逐个计 + 拉丁词按连续串计；
//   行数 = 换行分段；段落 = 空行分隔的非空块；阅读时长 = CJK 300 字/分 + 拉丁
//   200 词/分，向上取整、至少 1 分钟。

import { Text, View, type TextStyle, type ViewStyle } from "nsgo";
import { Icons } from "../Icons";
import { T } from "./kit";
import { isMediumWidget, widgetFrameStyle, type WidgetSizeInput } from "./kit-widget";

export interface TextStatsCardProps {
	/** 统计主题（「这段简介」）。 */
	title?: string;
	/** 要统计的文本。 */
	text: string;
	/** 脚注备注。 */
	note?: string;
	/** 卡片尺寸：small（300×300）/ medium（600×300）。 */
	size?: WidgetSizeInput;
	width?: number;
	testID?: string;
}

export interface TextStats {
	/** 全部字符数（含空白）。 */
	chars: number
	/** 去空白后的字符数。 */
	charsNoSpace: number
	/** 词数（CJK 字 + 拉丁词）。 */
	words: number
	/** 行数（按换行）。 */
	lines: number
	/** 段落数（空行分隔的非空块）。 */
	paragraphs: number
	/** 预计阅读时长（分钟，向上取整，至少 1）。 */
	minutes: number
}

const CJK = /[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff\u3040-\u30ff\uac00-\ud7af]/;
const LATIN_WORD = /[A-Za-z0-9'’]+(?:[-_.][A-Za-z0-9'’]+)*/g;

/** 确定性统计：导出给转写层共用，界面与复制文本同一数字。 */
export function textStats(text: string): TextStats {
	const chars = [...text].length;
	const charsNoSpace = [...text.replace(/\s/g, "")].length;
	const lines = text.split("\n").length;
	const paragraphs = text.split(/\n{2,}/).filter((block) => block.trim() !== "").length;

	let cjk = 0;
	for (const ch of text) if (CJK.test(ch)) cjk += 1;
	const latinWords = [...text.matchAll(LATIN_WORD)].length;
	const words = cjk + latinWords;

	const rawMinutes = cjk / 300 + latinWords / 200;
	const minutes = Math.max(1, Math.ceil(rawMinutes));
	return { chars, charsNoSpace, words, lines, paragraphs, minutes };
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

/** 一格统计：数值 + 口径标签（行内三列 + 底部一行，共五格）。 */
function Stat(props: { value: string; label: string; flex?: number }) {
	return (
		<View style={{ flex: props.flex ?? 1, minWidth: 0, gap: 1 }}>
			<Text style={{ ...NUM, fontSize: 17, lineHeight: 22, fontWeight: "700", color: T.foreground }}>
				{props.value}
			</Text>
			<Text style={{ fontSize: 10.5, lineHeight: 14, color: T.muted, numberOfLines: 1 }}>
				{props.label}
			</Text>
		</View>
	);
}

export function TextStatsCard(props: TextStatsCardProps) {
	const stats = textStats(props.text);
	return (
		<View
			testID={props.testID ?? "textstats-card"}
			role="group"
			accessibilityLabel={`文本统计 ${props.title ?? ""}，各项数字由界面计数`}
			style={{
				...CARD,
				...widgetFrameStyle(props.size, props.width),
				backgroundColor: T.surface,
				boxShadow:
					"0 0 0 1px rgba(0,0,0,0.04), 0 8px 32px -4px rgba(0,0,0,0.06), 0 1px 3px 0 rgba(0,0,0,0.04)",
			}}
		>
			{/* 头：主题 + 阅读时长角标 */}
			<View style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 16, paddingTop: 16, paddingBottom: 4 }}>
				<View style={{ width: 34, height: 34, borderRadius: 11, alignItems: "center", justifyContent: "center", backgroundColor: T.accentSoft }}>
					<Icons name="type" size={18} color={T.accentSoftFg} />
				</View>
				<View style={{ flex: 1, minWidth: 0 }}>
					<Text style={{ fontSize: 15, lineHeight: 20, fontWeight: "600", numberOfLines: 1, color: T.foreground }}>
						{props.title ?? "文本统计"}
					</Text>
					<Text style={{ fontSize: 11, lineHeight: 15, color: T.muted, numberOfLines: 1 }}>
						数字由界面按同一口径计数
					</Text>
				</View>
				<View style={{ paddingHorizontal: 9, paddingVertical: 4, borderRadius: 999, backgroundColor: T.accentSoft, flexShrink: 0 }}>
					<Text style={{ ...NUM, fontSize: 11, lineHeight: 15, fontWeight: "600", color: T.accentSoftFg }}>
						{`约读 ${stats.minutes} 分钟`}
					</Text>
				</View>
			</View>

			{/* 正文预览：看的是哪段文字（最多 4 行，超出靠统计数字兜底） */}
			<View style={{ paddingHorizontal: 16, paddingTop: 12 }}>
				<View style={{ borderRadius: 12, backgroundColor: T.surfaceSecondary, paddingHorizontal: 12, paddingVertical: 9 }}>
					<Text style={{ fontSize: 12, lineHeight: 18, color: T.muted, numberOfLines: 4 }}>
						{props.text}
					</Text>
				</View>
			</View>

			{/* 统计格：上排三格 + 下排两格 */}
			<View style={{ paddingHorizontal: 16, paddingTop: 12, gap: 10 }}>
				<View style={{ flexDirection: "row", gap: 12 }}>
					<Stat value={`${stats.chars}`} label="字符" flex={1.2} />
					<Stat value={`${stats.charsNoSpace}`} label="去空白" />
					<Stat value={`${stats.words}`} label="词数" />
				</View>
				<View style={{ flexDirection: "row", gap: 12 }}>
					<Stat value={`${stats.lines}`} label="行" />
					<Stat value={`${stats.paragraphs}`} label="段落" />
				</View>
			</View>

			{/* 脚：口径说明 */}
			<If when={!!props.note} else={<View style={{ height: 16 }} />}>
				<View style={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: 16 }}>
					<View style={{ height: 1, marginBottom: 10, backgroundColor: T.surfaceSeparator }} />
					<View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
						<Icons name="type" size={11} color={T.muted} />
						<Text style={{ fontSize: 11, lineHeight: 15, color: T.muted, flex: 1, minWidth: 0, numberOfLines: 1 }}>
							{props.note}
						</Text>
					</View>
				</View>
			</If>
		</View>
	);
}
