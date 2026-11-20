// SnippetCard —— 代码片段卡：标题 + 语言角标 + 深底代码块 + 一键复制。
//
// 数据由调用方给（任务结果里的 ```snippet 围栏，见 `shared/ui/src/card-directive.ts`）：
// 代码就是模型自己给出的回答（生成型内容，同 Mermaid 先例），组件只排版与复制，
// 不做语法高亮、不执行、不补全代码。

import { Clipboard, Scroll, Text, View, signal, type TextStyle, type ViewStyle } from "nsh";
import { Icons } from "../Icons";
import { T } from "./kit";
import { isMediumWidget, widgetFrameStyle, type WidgetSizeInput } from "./kit-widget";

export interface SnippetCardProps {
	/** 片段标题（「防抖函数」「docker 清理镜像」）。 */
	title: string;
	/** 语言名（「TypeScript」「bash」；缺省不显示角标）。 */
	lang?: string;
	/** 代码原样（含换行）。 */
	code: string;
	/** 脚注备注（用法提醒等）。 */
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

/** 代码块的固定深底：代码底色是「内容色」（同终端 / 编辑器），浅深主题都用它，
 *  字色随之固定——不随主题切换（palette 瓦的数据色先例）。 */
const CODE_BG = "#1B1D22";
const CODE_FG = "#E6E8EC";
const CODE_MUTED = "#8A919E";

const CODE: TextStyle = {
	fontSize: 12,
	lineHeight: 18,
	fontFamily: "monospace",
	color: CODE_FG,
};

export function SnippetCard(props: SnippetCardProps) {
	// 复制态：1.6s 回弹到「复制」；失败态给一句「复制失败，再点一次」——
	// 此前只 catch 成功分支，写剪贴板失败时用户看到「点了没反应」。
	const copied = signal(false);
	const failed = signal(false);
	let resetTimer: ReturnType<typeof setTimeout> | null = null;
	const copy = () => {
		failed.set(false);
		void Clipboard.writeText(props.code)
			.then(() => {
				copied.set(true);
				if (resetTimer) clearTimeout(resetTimer);
				resetTimer = setTimeout(() => copied.set(false), 1600);
			})
			.catch(() => {
				copied.set(false);
				failed.set(true);
				if (resetTimer) clearTimeout(resetTimer);
				resetTimer = setTimeout(() => failed.set(false), 2200);
			});
	};

	const lines = props.code.split("\n");

	return (
		<View
			testID={props.testID ?? "snippet-card"}
			role="group"
			accessibilityLabel={`代码片段 ${props.title}，${lines.length} 行`}
			style={{
				...CARD,
				...widgetFrameStyle(props.size, props.width),
				backgroundColor: T.surface,
				boxShadow:
					"0 0 0 1px rgba(0,0,0,0.04), 0 8px 32px -4px rgba(0,0,0,0.06), 0 1px 3px 0 rgba(0,0,0,0.04)",
			}}
		>
			{/* 头：标题 + 语言角标 */}
			<View style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 16, paddingTop: 16, paddingBottom: 12 }}>
				<View style={{ width: 34, height: 34, borderRadius: 11, alignItems: "center", justifyContent: "center", backgroundColor: T.accentSoft }}>
					<Icons name="code" size={18} color={T.accentSoftFg} />
				</View>
				<View style={{ flex: 1, minWidth: 0 }}>
					<Text style={{ fontSize: 15, lineHeight: 20, fontWeight: "600", numberOfLines: 1, color: T.foreground }}>
						{props.title}
					</Text>
					<Text style={{ fontSize: 11.5, lineHeight: 16, numberOfLines: 1, color: T.muted }}>
						{`${lines.length} 行`}
					</Text>
				</View>
				<If when={!!props.lang}>
					<View style={{ paddingHorizontal: 9, paddingVertical: 4, borderRadius: 999, backgroundColor: T.accentSoft, flexShrink: 0, maxWidth: 96 }}>
						<Text style={{ fontSize: 11, lineHeight: 15, fontWeight: "600", numberOfLines: 1, color: T.accentSoftFg }}>
							{props.lang}
						</Text>
					</View>
				</If>
			</View>

			{/* 代码块：固定深底 + 行号列；长片段在块内滚动 */}
			<View style={{ marginHorizontal: 12, borderRadius: 14, overflow: "hidden", backgroundColor: CODE_BG }}>
				<Scroll scrollbar={false} style={{ maxHeight: 264 }} contentStyle={{ paddingVertical: 10, paddingHorizontal: 12, gap: 1 }}>
					{lines.map((line, index) => (
						<View style={{ flexDirection: "row", gap: 10 }}>
							<Text style={{ ...CODE, color: CODE_MUTED, fontVariant: ["tabular-nums"], width: 18, textAlign: "right", flexShrink: 0, opacity: 0.7 }}>
								{index + 1}
							</Text>
							<Text style={{ ...CODE, flex: 1, minWidth: 0 }}>{line === "" ? " " : line}</Text>
						</View>
					))}
				</Scroll>
			{/* 复制钮：骑在代码块右下角，不遮正文 */}
			<View
				role="button"
				accessibilityLabel={copied() ? "已复制" : failed() ? "复制失败，再点一次" : "复制代码"}
				onPress={copy}
				style={{
					position: "absolute",
					right: 10,
					bottom: 10,
					height: 26,
					paddingHorizontal: 10,
					borderRadius: 999,
					flexDirection: "row",
					alignItems: "center",
					gap: 4,
					backgroundColor: copied() ? T.success : failed() ? T.danger : "rgba(255,255,255,0.12)",
				}}
				hoverStyle={{ backgroundColor: copied() ? T.success : failed() ? T.danger : "rgba(255,255,255,0.2)" }}
				activeStyle={{ transform: [{ scale: 0.96 }] }}
			>
				<Icons name={copied() ? "check" : failed() ? "triangle-alert" : "copy"} size={11} color={copied() ? T.successFg : failed() ? T.dangerFg : CODE_FG} />
				<Text style={{ fontSize: 11, lineHeight: 15, fontWeight: "600", color: copied() ? T.successFg : failed() ? T.dangerFg : CODE_FG }}>
					{copied() ? "已复制" : failed() ? "复制失败" : "复制"}
				</Text>
			</View>
			</View>

			{/* 脚注 */}
			<If when={!!props.note}>
				<View style={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: 16 }}>
					<View style={{ height: 1, marginBottom: 10, backgroundColor: T.surfaceSeparator }} />
					<View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
						<Icons name="info" size={11} color={T.muted} />
						<Text style={{ fontSize: 11, lineHeight: 15, color: T.muted, flex: 1, minWidth: 0 }}>{props.note}</Text>
					</View>
				</View>
			</If>
		</View>
	);
}
