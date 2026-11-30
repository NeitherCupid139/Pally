// QuoteCard —— 语录卡：一句引用 + 作者 + 译文。
//
// 数据由调用方给（任务结果里的 ```quote 围栏，见 `shared/ui/src/card-directive.ts`）：
// 纯生成型内容（同翻译先例）——文本就是模型的回答，没有取数、没有派生。

import { Text, View, colorScheme } from "nsgo";
import { T } from "./kit";
import {
	isMediumWidget,
	widgetAlpha,
	widgetSurfaceStyle,
	type WidgetSizeInput,
} from "./kit-widget";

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

const SLATE_ACCENT = "#6366F1";

export function QuoteCard(props: QuoteCardProps) {
	const medium = isMediumWidget(props.size);
	const hasAside = !!(props.translated || props.note);
	const tintAlpha = () => (colorScheme() === "dark" ? 0.16 : 0.08);
	const accentFg = () => (colorScheme() === "dark" ? "#A5B4FC" : "#4F46E5");

	const topBar = (
		<View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
			<Text style={{ fontSize: 12, lineHeight: 16, fontWeight: "600", color: T.muted, flex: 1, minWidth: 0, numberOfLines: 1 }}>
				{props.source ?? "语录"}
			</Text>
			<View
				style={{
					width: 24,
					height: 24,
					borderRadius: 12,
					backgroundColor: widgetAlpha(SLATE_ACCENT, tintAlpha()),
					alignItems: "center",
					justifyContent: "center",
					flexShrink: 0,
				}}
			>
				<Text style={{ fontSize: 16, lineHeight: 20, fontWeight: "700", color: accentFg(), marginTop: 4 }}>
					“
				</Text>
			</View>
		</View>
	);

	const attribution = (
		<View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
			<View style={{ width: 24, height: 2, borderRadius: 1, backgroundColor: SLATE_ACCENT }} />
			<Text style={{ fontSize: 12.5, lineHeight: 17, fontWeight: "600", color: T.foreground, flex: 1, minWidth: 0, textAlign: "right", numberOfLines: 1 }}>
				{props.author ? `—— ${props.author}` : (props.source ?? "")}
			</Text>
		</View>
	);

	return (
		<View
			testID={props.testID ?? "quote-card"}
			role="group"
			accessibilityLabel={`语录${props.author ? ` ${props.author}` : ""}：${props.text}`}
			style={{
				...widgetSurfaceStyle(props.size, props.width),
				padding: medium ? 24 : 18,
				flexDirection: medium && hasAside ? "row" : "column",
				gap: medium && hasAside ? 22 : 0,
			}}
		>
			<If
				when={medium && hasAside}
				else={
					<View style={{ flex: 1, justifyContent: "space-between" }}>
						{topBar}

						<View style={{ flex: 1, justifyContent: "center", gap: 8, paddingVertical: 8 }}>
							<Text
								style={{
									fontSize: medium ? 21 : 17,
									lineHeight: medium ? 32 : 26,
									fontWeight: "500",
									color: T.foreground,
									numberOfLines: medium ? 5 : 5,
								}}
							>
								{`「${props.text}」`}
							</Text>
							<If when={!!props.translated}>
								<Text style={{ fontSize: 12, lineHeight: 18, color: T.muted, numberOfLines: 2 }}>
									{props.translated}
								</Text>
							</If>
						</View>

						<View style={{ gap: 8 }}>
							<View style={{ height: 1, backgroundColor: T.surfaceSeparator }} />
							{attribution}
						</View>
					</View>
				}
			>
				{/* Medium 左栏（含译文/备注时）：大字引文 + 落款 */}
				<View style={{ flex: 1, minWidth: 0, justifyContent: "space-between" }}>
					{topBar}
					<View style={{ flex: 1, justifyContent: "center", paddingVertical: 8 }}>
						<Text style={{ fontSize: 20, lineHeight: 30, fontWeight: "500", color: T.foreground, numberOfLines: 5 }}>
							{`「${props.text}」`}
						</Text>
					</View>
					{attribution}
				</View>

				<View style={{ width: 1, backgroundColor: T.surfaceSeparator }} />

				{/* Medium 右栏：译文 / 背景注记 */}
				<View style={{ width: 212, flexShrink: 0, justifyContent: "center", gap: 10 }}>
					<If when={!!props.translated}>
						<View style={{ borderRadius: 12, padding: 12, backgroundColor: T.hoverTint, gap: 4 }}>
							<Text style={{ fontSize: 11, lineHeight: 14, fontWeight: "600", color: T.muted }}>
								译文 / 释义
							</Text>
							<Text style={{ fontSize: 12.5, lineHeight: 19, color: T.foreground, numberOfLines: 5 }}>
								{props.translated}
							</Text>
						</View>
					</If>
					<If when={!!props.note}>
						<View style={{ borderRadius: 12, padding: 12, backgroundColor: T.hoverTint, gap: 4 }}>
							<Text style={{ fontSize: 11, lineHeight: 14, fontWeight: "600", color: T.muted }}>
								出处背景
							</Text>
							<Text style={{ fontSize: 12, lineHeight: 18, color: T.muted, numberOfLines: 4 }}>
								{props.note}
							</Text>
						</View>
					</If>
				</View>
			</If>
		</View>
	);
}
