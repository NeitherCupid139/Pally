// 自绘标题栏 —— 三个无关闭钮的标签页（组件 / 页面 / 架构），居中，别无他物。
//
// 窗口标题栏走 NSH 的隐藏档（App 挂载时 `currentWindow().set` 成
// `titleBar: { style: "hidden" }`，见 App.tsx）：系统窗控钮（macOS 红绿灯）
// 由引擎画在这条 40pt 高的自绘栏里，`titleBar().left` 给出它在左端占用的
// 宽度，这里据此让标签居中时避开。整条栏 `desktop={{ windowDrag: true }}`
// 拖动窗口，栏内的标签钮带 press 处理、照常可点。隐藏不生效时
// （dev host 不支持 / 能力未授予）titleBar() 全 0，这条栏退化为普通页头条。

import { Text, View } from "nsh";
import { Button } from "nsh/base";
import { color, radius, space, text } from "../../../shared/components/src/kit/tokens";
import { titleBar } from "nsh/desktop";

export type GalleryTab = "components" | "pages" | "architecture";

export const TITLEBAR_HEIGHT = 40;

const TABS: { id: GalleryTab; label: string }[] = [
	{ id: "components", label: "组件" },
	{ id: "pages", label: "页面" },
	{ id: "architecture", label: "架构" },
];

export interface TitleBarProps {
	tab: () => GalleryTab;
	onTab: (tab: GalleryTab) => void;
}

export function TitleBar(props: TitleBarProps) {
	return (
		<View
			desktop={{ windowDrag: true }}
			style={{
				height: TITLEBAR_HEIGHT,
				flexShrink: 0,
				flexDirection: "row",
				alignItems: "center",
				justifyContent: "center",
				gap: space.x1,
				backgroundColor: color.card,
				borderBottomWidth: 1,
				borderColor: color.border,
				cursor: "default",
			}}
		>
			{/* 红绿灯占位（隐藏标题栏生效时左端被窗控占用，把标签推回正中） */}
			<View style={{ position: "absolute", left: 0, top: 0, bottom: 0, width: titleBar().left }} />
			{TABS.map((tab) => {
				const active = () => props.tab() === tab.id;
				return (
					<Button
						onPress={() => props.onTab(tab.id)}
						accessibilityLabel={`标签 ${tab.label}`}
						style={{
							height: 26,
							paddingHorizontal: space.x3,
							alignItems: "center",
							justifyContent: "center",
							borderRadius: radius.md,
							backgroundColor: active() ? color.rowActive : "transparent",
						}}
						hoverStyle={{ backgroundColor: active() ? color.rowActive : color.accent }}
					>
						<Text
							style={{
								fontSize: text.sm.size,
								fontWeight: active() ? "600" : "400",
								color: active() ? color.foreground : color.mutedForeground,
							}}
						>
							{tab.label}
						</Text>
					</Button>
				);
			})}
		</View>
	);
}
