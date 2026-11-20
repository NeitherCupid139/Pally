// GitDiffCard —— 代码对比卡：加行 / 删行 / 上下文三色排版。
//
// 数据由调用方给（任务结果里的 ```gitdiff 围栏，见 `shared/ui/src/card-directive.ts`）：
// 改动建议是模型自己的回答（生成型内容，同代码片段先例），组件只排版与滚动，
// 不做语法高亮、不执行、不自动应用改动。

import { Scroll, Text, View, type TextStyle, type ViewStyle } from "nsh";
import { Icons } from "../Icons";
import { T } from "./kit";
import { isMediumWidget, widgetFrameStyle, type WidgetSizeInput } from "./kit-widget";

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

const CARD: ViewStyle = {
	width: 336,
	maxWidth: "100%",
	borderRadius: 24,
	overflow: "hidden",
};

/** 代码块的固定深底：内容色（同终端 / 编辑器），浅深主题都用它，字色随之固定。 */
const CODE_BG = "#1B1D22";
const CODE_FG = "#E6E8EC";
const CODE_MUTED = "#8A919E";
const CODE_ADD = "#7BD98F";
const CODE_ADD_BG = "rgba(23,201,100,0.12)";
const CODE_DEL = "#F28B8D";
const CODE_DEL_BG = "rgba(255,56,60,0.14)";

const CODE: TextStyle = {
	fontSize: 12,
	lineHeight: 18,
	fontFamily: "monospace",
	color: CODE_FG,
};

const PREFIX: Record<DiffOp, string> = { add: "+", del: "-", ctx: " " };

export function GitDiffCard(props: GitDiffCardProps) {
	const adds = props.lines.filter((line) => line.op === "add").length;
	const dels = props.lines.filter((line) => line.op === "del").length;
	return (
		<View
			testID={props.testID ?? "gitdiff-card"}
			role="group"
			accessibilityLabel={`代码对比 ${props.title ?? ""}，加 ${adds} 行，删 ${dels} 行`}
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
					<Icons name="file-diff" size={18} color={T.accentSoftFg} />
				</View>
				<View style={{ flex: 1, minWidth: 0 }}>
					<Text style={{ fontSize: 15, lineHeight: 20, fontWeight: "600", numberOfLines: 1, color: T.foreground }}>
						{props.title ?? "代码改动"}
					</Text>
					<Text style={{ fontSize: 11.5, lineHeight: 16, fontVariant: ["tabular-nums"], numberOfLines: 1, color: T.muted }}>
						{`+${adds} −${dels}`}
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

			{/* 改动块：固定深底 + 前缀列；长改动在块内滚动 */}
			<View style={{ marginHorizontal: 12, borderRadius: 14, overflow: "hidden", backgroundColor: CODE_BG }}>
				<Scroll scrollbar={false} style={{ maxHeight: 264 }} contentStyle={{ paddingVertical: 10, paddingHorizontal: 12, gap: 1 }}>
					{props.lines.map((line) => {
						const fg = line.op === "add" ? CODE_ADD : line.op === "del" ? CODE_DEL : CODE_FG;
						return (
							<View
								style={{
									flexDirection: "row",
									gap: 8,
									borderRadius: 4,
									backgroundColor: line.op === "add" ? CODE_ADD_BG : line.op === "del" ? CODE_DEL_BG : "transparent",
								}}
							>
								<Text style={{ ...CODE, color: fg, width: 12, flexShrink: 0, opacity: 0.8 }}>{PREFIX[line.op]}</Text>
								<Text style={{ ...CODE, color: fg, flex: 1, minWidth: 0 }}>{line.text === "" ? " " : line.text}</Text>
							</View>
						);
					})}
				</Scroll>
			</View>

			{/* 脚注 */}
			<View style={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: 16 }}>
				<View style={{ height: 1, marginBottom: 10, backgroundColor: T.surfaceSeparator }} />
				<If when={!!props.note} else={<View style={{ height: 16 }} />}>
					<View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
						<Icons name="git-branch" size={11} color={T.muted} />
						<Text style={{ fontSize: 11, lineHeight: 15, color: T.muted, flex: 1, minWidth: 0, numberOfLines: 1 }}>
							{props.note}
						</Text>
					</View>
				</If>
			</View>
		</View>
	);
}
