// GitDiffCard —— 代码对比卡：加行 / 删行 / 上下文三色排版。
//
// 数据由调用方给（任务结果里的 ```gitdiff 围栏，见 `shared/ui/src/card-directive.ts`）：
// 改动建议是模型自己的回答（生成型内容，同代码片段先例），组件只排版与滚动，
// 不做语法高亮、不执行、不自动应用改动。

import { Scroll, Text, View, colorScheme, type TextStyle } from "nsgo";
import { T } from "./kit";
import {
	WIDGET_NUM,
	isMediumWidget,
	widgetAlpha,
	widgetSurfaceStyle,
	type WidgetSizeInput,
} from "./kit-widget";

export type DiffOp = "add" | "del" | "ctx";

export interface GitDiffCardProps {
	/** 改动标题（「把回调改成 async/await」）。 */
	title?: string;
	/** 语言名（「TypeScript」；缺省不显示角标）。 */
	lang?: string;
	/** 改动行 1–60 行（解析层保证）；op 只有 add / del / ctx。 */
	lines: { op: DiffOp; text: string }[];
	/** 脚注备注。 */
	note?: string;
	/** 卡片尺寸：small（300×300）/ medium（600×300）。 */
	size?: WidgetSizeInput;
	width?: number;
	testID?: string;
}

/** 代码块的固定深底：内容色（同终端 / 编辑器），浅深主题都用它。 */
const CODE_BG = "#18181B";
const CODE_FG = "#E6E8EC";
const CODE_ADD = "#4ADE80";
const CODE_ADD_BG = "rgba(34,197,94,0.14)";
const CODE_DEL = "#F87171";
const CODE_DEL_BG = "rgba(239,68,68,0.16)";

const CODE: TextStyle = {
	fontSize: 12,
	lineHeight: 18,
	fontFamily: "monospace",
	color: CODE_FG,
};

const PREFIX: Record<DiffOp, string> = { add: "+", del: "-", ctx: " " };

export function GitDiffCard(props: GitDiffCardProps) {
	const medium = isMediumWidget(props.size);
	const adds = props.lines.filter((line) => line.op === "add").length;
	const dels = props.lines.filter((line) => line.op === "del").length;
	const tintAlpha = () => (colorScheme() === "dark" ? 0.18 : 0.11);

	return (
		<View
			testID={props.testID ?? "gitdiff-card"}
			role="group"
			accessibilityLabel={`代码对比 ${props.title ?? ""}，加 ${adds} 行，删 ${dels} 行`}
			style={{
				...widgetSurfaceStyle(props.size, props.width),
				padding: medium ? 18 : 14,
				flexDirection: "column",
				gap: 10,
			}}
		>
			{/* 顶栏：标题 + +N / -M 统计胶囊 + 语言 */}
			<View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
				<Text style={{ fontSize: 14, lineHeight: 20, fontWeight: "600", color: T.foreground, flex: 1, minWidth: 0, numberOfLines: 1 }}>
					{props.title ?? "代码改动"}
				</Text>

				<View style={{ flexDirection: "row", alignItems: "center", gap: 4, flexShrink: 0 }}>
					<View style={{ paddingHorizontal: 7, paddingVertical: 2.5, borderRadius: 999, backgroundColor: widgetAlpha("#16A34A", tintAlpha()) }}>
						<Text style={{ ...WIDGET_NUM, fontSize: 11, lineHeight: 14, fontWeight: "600", color: "#16A34A" }}>
							{`+${adds}`}
						</Text>
					</View>
					<View style={{ paddingHorizontal: 7, paddingVertical: 2.5, borderRadius: 999, backgroundColor: widgetAlpha("#EC4A4A", tintAlpha()) }}>
						<Text style={{ ...WIDGET_NUM, fontSize: 11, lineHeight: 14, fontWeight: "600", color: "#EC4A4A" }}>
							{`−${dels}`}
						</Text>
					</View>
					<If when={!!props.lang && medium}>
						<View style={{ paddingHorizontal: 8, paddingVertical: 2.5, borderRadius: 999, backgroundColor: T.hoverTint, maxWidth: 92 }}>
							<Text style={{ fontSize: 11, lineHeight: 14, fontWeight: "600", color: T.muted, numberOfLines: 1 }}>
								{props.lang}
							</Text>
						</View>
					</If>
				</View>
			</View>

			{/* 改动槽：深底等宽 + 行级红绿底色 */}
			<View style={{ flex: 1, minHeight: 0, borderRadius: 14, overflow: "hidden", backgroundColor: CODE_BG }}>
				<Scroll
					scrollbar={false}
					style={{ flex: 1 }}
					contentStyle={{ paddingVertical: 10, paddingHorizontal: 10, gap: 2 }}
				>
					{props.lines.map((line) => {
						const fg = line.op === "add" ? CODE_ADD : line.op === "del" ? CODE_DEL : CODE_FG;
						return (
							<View
								style={{
									flexDirection: "row",
									gap: 8,
									paddingHorizontal: 6,
									borderRadius: 5,
									backgroundColor: line.op === "add" ? CODE_ADD_BG : line.op === "del" ? CODE_DEL_BG : "transparent",
								}}
							>
								<Text style={{ ...CODE, color: fg, width: 10, flexShrink: 0, opacity: 0.85 }}>
									{PREFIX[line.op]}
								</Text>
								<Text style={{ ...CODE, color: fg, flex: 1, minWidth: 0 }}>
									{line.text === "" ? " " : line.text}
								</Text>
							</View>
						);
					})}
				</Scroll>
			</View>

			<If when={!!props.note}>
				<Text style={{ fontSize: 11, lineHeight: 15, color: T.muted, numberOfLines: 1 }}>
					{props.note}
				</Text>
			</If>
		</View>
	);
}
