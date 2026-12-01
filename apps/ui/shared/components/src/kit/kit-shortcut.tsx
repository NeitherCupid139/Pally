// ShortcutCard —— 快捷键速查卡：一组「按键 + 说明」，键帽样式。
//
// 数据由调用方给（任务结果里的 ```shortcut 围栏，见 `shared/ui/src/card-directive.ts`）：
// 按键与说明是生成型内容（模型知识 / 用户原话，同代码片段先例），组件只排版，
// 不执行、不校验按键是否真实存在。

import { Scroll, Text, View } from "nsgo";
import { T, TShadow } from "./kit";
import {
	WIDGET_NUM,
	isMediumWidget,
	widgetSurfaceStyle,
	type WidgetSizeInput,
} from "./kit-widget";

export interface ShortcutCardProps {
	/** 主题（「VS Code 常用」「macOS 终端」）。 */
	title?: string;
	/** 快捷键 1–12 组（解析层保证）。 */
	items: { keys: string; desc: string }[];
	/** 脚注备注。 */
	note?: string;
	/** 卡片尺寸：small（300×300）/ medium（600×300）。 */
	size?: WidgetSizeInput;
	width?: number;
	testID?: string;
}

function KeyRow(props: { keys: string; desc: string }) {
	return (
		<View
			style={{
				flexDirection: "row",
				alignItems: "center",
				justifyContent: "space-between",
				gap: 10,
				paddingVertical: 7,
				paddingHorizontal: 10,
				borderRadius: 10,
				backgroundColor: T.hoverTint,
			}}
		>
			<Text style={{ fontSize: 12.5, lineHeight: 17, color: T.foreground, flex: 1, minWidth: 0, numberOfLines: 1 }}>
				{props.desc}
			</Text>
			<View
				style={{
					paddingHorizontal: 8,
					paddingVertical: 3,
					borderRadius: 7,
					backgroundColor: T.surface,
					boxShadow: TShadow.surface,
					flexShrink: 0,
					alignItems: "center",
				}}
			>
				<Text
					style={{
						fontSize: 11.5,
						lineHeight: 15,
						fontWeight: "600",
						fontFamily: "monospace",
						color: T.foreground,
						numberOfLines: 1,
					}}
				>
					{props.keys}
				</Text>
			</View>
		</View>
	);
}

export function ShortcutCard(props: ShortcutCardProps) {
	const medium = isMediumWidget(props.size);
	const pairs: [{ keys: string; desc: string }, { keys: string; desc: string } | undefined][] = [];
	for (let i = 0; i < props.items.length; i += 2) {
		pairs.push([props.items[i]!, props.items[i + 1]]);
	}

	return (
		<View
			testID={props.testID ?? "shortcut-card"}
			role="group"
			accessibilityLabel={`快捷键 ${props.title ?? "速查"}，${props.items.length} 组`}
			style={{
				...widgetSurfaceStyle(props.size, props.width),
				padding: medium ? 20 : 16,
				flexDirection: "column",
				gap: 10,
			}}
		>
			{/* 顶栏 */}
			<View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
				<Text style={{ fontSize: 14, lineHeight: 20, fontWeight: "600", color: T.foreground, flex: 1, minWidth: 0, numberOfLines: 1 }}>
					{props.title ?? "快捷键"}
				</Text>
				<View
					style={{
						paddingHorizontal: 8,
						paddingVertical: 3,
						borderRadius: 999,
						backgroundColor: T.hoverTint,
						flexShrink: 0,
					}}
				>
					<Text style={{ ...WIDGET_NUM, fontSize: 11, lineHeight: 14, fontWeight: "600", color: T.muted }}>
						{`${props.items.length} 组`}
					</Text>
				</View>
			</View>

			{/* Small 单列滚动 / Medium 双列网格滚动 */}
			<If
				when={medium}
				else={
					<Scroll scrollbar={false} style={{ flex: 1, minHeight: 0 }} contentStyle={{ gap: 6 }}>
						{props.items.map((item) => (
							<KeyRow keys={item.keys} desc={item.desc} />
						))}
					</Scroll>
				}
			>
				<Scroll scrollbar={false} style={{ flex: 1, minHeight: 0 }} contentStyle={{ gap: 8 }}>
					{pairs.map(([left, right]) => (
						<View style={{ flexDirection: "row", gap: 8 }}>
							<View style={{ flex: 1, minWidth: 0 }}>
								<KeyRow keys={left.keys} desc={left.desc} />
							</View>
							<View style={{ flex: 1, minWidth: 0 }}>
								<If when={!!right}>
									<KeyRow keys={right!.keys} desc={right!.desc} />
								</If>
							</View>
						</View>
					))}
				</Scroll>
			</If>

			<If when={!!props.note}>
				<Text style={{ fontSize: 11, lineHeight: 15, color: T.muted, numberOfLines: 1 }}>
					{props.note}
				</Text>
			</If>
		</View>
	);
}
