// SnippetCard —— 代码片段卡：标题 + 语言角标 + 深底代码块 + 一键复制。
//
// 数据由调用方给（任务结果里的 ```snippet 围栏，见 `shared/ui/src/card-directive.ts`）：
// 代码就是模型自己给出的回答（生成型内容，同 Mermaid 先例），组件只排版与复制，
// 不做语法高亮、不执行、不补全代码。

import { Clipboard, Scroll, Text, View, colorScheme, signal, type TextStyle } from "nsh";
import { Button } from "nsh/base";
import { Icons } from "../Icons";
import { T } from "./kit";
import { FOCUS_RING, MOTION_FEEDBACK } from "./motion";
import {
	WIDGET_NUM,
	isMediumWidget,
	widgetAlpha,
	widgetSurfaceStyle,
	type WidgetSizeInput,
} from "./kit-widget";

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

/** 代码块的固定深底：代码底色是「内容色」（同终端 / 编辑器），浅深主题都用它。 */
const CODE_BG = "#18181B";
const CODE_FG = "#E6E8EC";
const CODE_MUTED = "#71717A";
const ACCENT = "#0485F7";

const CODE: TextStyle = {
	fontSize: 12,
	lineHeight: 18,
	fontFamily: "monospace",
	color: CODE_FG,
};

export function SnippetCard(props: SnippetCardProps) {
	const medium = isMediumWidget(props.size);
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
	const tintAlpha = () => (colorScheme() === "dark" ? 0.18 : 0.1);
	const accentFg = () => (colorScheme() === "dark" ? "#60A5FA" : "#0369A1");

	return (
		<View
			testID={props.testID ?? "snippet-card"}
			role="group"
			accessibilityLabel={`代码片段 ${props.title}，${lines.length} 行`}
			style={{
				...widgetSurfaceStyle(props.size, props.width),
				padding: medium ? 18 : 14,
				flexDirection: "column",
				gap: 10,
			}}
		>
			{/* 顶栏：标题 + 语言胶囊 + 复制按钮（不遮挡代码正文） */}
			<View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
				<View style={{ flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: 6 }}>
					<Text style={{ fontSize: 14, lineHeight: 20, fontWeight: "600", color: T.foreground, numberOfLines: 1, flexShrink: 1 }}>
						{props.title}
					</Text>
					<If when={medium}>
						<Text style={{ ...WIDGET_NUM, fontSize: 11.5, lineHeight: 16, color: T.muted, flexShrink: 0 }}>
							{`· ${lines.length} 行`}
						</Text>
					</If>
				</View>

				<If when={!!props.lang}>
					<View
						style={{
							paddingHorizontal: 8,
							paddingVertical: 3,
							borderRadius: 999,
							backgroundColor: widgetAlpha(ACCENT, tintAlpha()),
							flexShrink: 0,
							maxWidth: 92,
						}}
					>
						<Text style={{ fontSize: 11, lineHeight: 14, fontWeight: "600", color: accentFg(), numberOfLines: 1 }}>
							{props.lang}
						</Text>
					</View>
				</If>

				<Button
					onPress={copy}
					accessibilityLabel={copied() ? "已复制" : failed() ? "复制失败，再点一次" : "复制代码"}
					style={{
						height: 26,
						paddingHorizontal: 10,
						borderRadius: 999,
						flexDirection: "row",
						alignItems: "center",
						gap: 4,
						backgroundColor: copied() ? T.successSoft : failed() ? T.dangerSoft : T.hoverTint,
						flexShrink: 0,
						cursor: "pointer",
						...MOTION_FEEDBACK,
					}}
					hoverStyle={{
						backgroundColor: copied() ? T.successSoft : failed() ? T.dangerSoft : T.defaultBg,
					}}
					activeStyle={{ transform: [{ scale: 0.96 }] }}
					focusStyle={{ boxShadow: FOCUS_RING }}
				>
					<Icons
						name={copied() ? "check" : failed() ? "triangle-alert" : "copy"}
						size={11.5}
						color={copied() ? T.successSoftFg : failed() ? T.dangerSoftFg : T.foreground}
					/>
					<Text
						style={{
							fontSize: 11,
							lineHeight: 14,
							fontWeight: "600",
							color: copied() ? T.successSoftFg : failed() ? T.dangerSoftFg : T.foreground,
						}}
					>
						{copied() ? "已复制" : failed() ? "失败" : "复制"}
					</Text>
				</Button>
			</View>

			{/* 代码槽：自适应填满剩余高度，内部滚动 */}
			<View style={{ flex: 1, minHeight: 0, borderRadius: 14, overflow: "hidden", backgroundColor: CODE_BG }}>
				<Scroll
					scrollbar={false}
					style={{ flex: 1 }}
					contentStyle={{ paddingVertical: 10, paddingHorizontal: 12, gap: 2 }}
				>
					{lines.map((line, index) => (
						<View style={{ flexDirection: "row", gap: 10 }}>
							<Text style={{ ...CODE, ...WIDGET_NUM, color: CODE_MUTED, width: 18, textAlign: "right", flexShrink: 0 }}>
								{index + 1}
							</Text>
							<Text style={{ ...CODE, flex: 1, minWidth: 0 }}>{line === "" ? " " : line}</Text>
						</View>
					))}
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
