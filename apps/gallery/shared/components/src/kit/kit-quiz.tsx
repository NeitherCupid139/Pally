// QuizCard —— 测验卡：问答自测，答案默认收起、点开才看。
//
// 数据由调用方给（任务结果里的 ```quiz 围栏，见 `shared/ui/src/card-directive.ts`）：
// 题目与答案是生成型内容（同单词 / 翻译先例）；题数角标由界面按条目数给，
// 模型不写「共 N 题」。

import { signal, Text, View, type TextStyle, type ViewStyle } from "nsgo";
import { Icons } from "../Icons";
import { T } from "./kit";
import { isMediumWidget, widgetFrameStyle, type WidgetSizeInput } from "./kit-widget";

export interface QuizItem {
	/** 题目（「HTTP 302 表示什么」）。 */
	q: string;
	/** 答案（点开才显示）。 */
	a: string;
}

export interface QuizCardProps {
	/** 测验主题（「前端面试自测」）。 */
	title?: string;
	/** 题目 1–8 个（解析层保证）。 */
	items: QuizItem[];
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

export function QuizCard(props: QuizCardProps) {
	// 每题一个「看答案」开关：组件函数体只跑一次，条目在挂载时固定（解析层保证），
	// 按条目一次性建信号是安全的（NSH signal 作用域约定）。
	const opens = props.items.map(() => signal(false));
	return (
		<View
			testID={props.testID ?? "quiz-card"}
			role="group"
			accessibilityLabel={`测验 ${props.title ?? ""}，共 ${props.items.length} 题，答案点开看`}
			style={{
				...CARD,
				...widgetFrameStyle(props.size, props.width),
				backgroundColor: T.surface,
				boxShadow:
					"0 0 0 1px rgba(0,0,0,0.04), 0 8px 32px -4px rgba(0,0,0,0.06), 0 1px 3px 0 rgba(0,0,0,0.04)",
			}}
		>
			{/* 头：主题 + 题数角标 */}
			<View style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 16, paddingTop: 16, paddingBottom: 4 }}>
				<View style={{ width: 34, height: 34, borderRadius: 11, alignItems: "center", justifyContent: "center", backgroundColor: T.accentSoft }}>
					<Icons name="circle-question-mark" size={18} color={T.accentSoftFg} />
				</View>
				<View style={{ flex: 1, minWidth: 0 }}>
					<Text style={{ fontSize: 15, lineHeight: 20, fontWeight: "600", numberOfLines: 1, color: T.foreground }}>
						{props.title ?? "自测"}
					</Text>
					<Text style={{ fontSize: 11, lineHeight: 15, color: T.muted, numberOfLines: 1 }}>
						先想再点 · 答案默认收起
					</Text>
				</View>
				<View style={{ paddingHorizontal: 9, paddingVertical: 4, borderRadius: 999, backgroundColor: T.accentSoft, flexShrink: 0 }}>
					<Text style={{ ...NUM, fontSize: 11, lineHeight: 15, fontWeight: "600", color: T.accentSoftFg }}>
						{`${props.items.length} 题`}
					</Text>
				</View>
			</View>

			{/* 题目行：题干 + 「看答案」开关；答案收起时占位不透题 */}
			<View style={{ paddingHorizontal: 16, paddingTop: 12, gap: 8 }}>
				{props.items.map((item, i) => {
					const open = opens[i]!;
					return (
						<View style={{ gap: 4 }}>
							<View style={{ flexDirection: "row", alignItems: "flex-start", gap: 8 }}>
								<Text style={{ ...NUM, fontSize: 12.5, lineHeight: 18, fontWeight: "700", color: T.accentSoftFg, flexShrink: 0 }}>
									{`${i + 1}`}
								</Text>
								<Text style={{ fontSize: 13, lineHeight: 19, fontWeight: "600", color: T.foreground, flex: 1, minWidth: 0 }}>
									{item.q}
								</Text>
							</View>
							<View
								role="button"
								accessibilityLabel={open() ? `收起答案：第 ${i + 1} 题` : `看答案：第 ${i + 1} 题`}
								onPress={() => open.update((v) => !v)}
								style={{
									alignSelf: "flex-start",
									flexDirection: "row",
									alignItems: "center",
									gap: 5,
									paddingHorizontal: 9,
									paddingVertical: 4,
									borderRadius: 999,
									backgroundColor: open() ? T.surfaceSecondary : T.accentSoft,
								}}
							>
								<Icons name={open() ? "chevron-up" : "chevron-down"} size={12} color={open() ? T.muted : T.accentSoftFg} />
								<Text style={{ fontSize: 11.5, lineHeight: 16, fontWeight: "600", color: open() ? T.muted : T.accentSoftFg }}>
									{open() ? "收起答案" : "看答案"}
								</Text>
							</View>
							<If when={open()}>
								<Text style={{ fontSize: 12.5, lineHeight: 19, color: T.muted, paddingLeft: 20 }}>
									{item.a}
								</Text>
							</If>
						</View>
					);
				})}
			</View>

			{/* 脚：口径说明 */}
			<If when={!!props.note} else={<View style={{ height: 16 }} />}>
				<View style={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: 16 }}>
					<View style={{ height: 1, marginBottom: 10, backgroundColor: T.surfaceSeparator }} />
					<View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
						<Icons name="circle-question-mark" size={11} color={T.muted} />
						<Text style={{ fontSize: 11, lineHeight: 15, color: T.muted, flex: 1, minWidth: 0, numberOfLines: 1 }}>
							{props.note}
						</Text>
					</View>
				</View>
			</If>
		</View>
	);
}
