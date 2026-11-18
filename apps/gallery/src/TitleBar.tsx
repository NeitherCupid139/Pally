// 自绘标题栏 —— 三个无关闭钮的标签页（组件 / 页面 / 架构）。
//
// 窗口标题栏走 NSH 的隐藏档（App 挂载时 `currentWindow().set` 成
// `titleBar: { style: "hidden" }`，见 App.tsx）：系统窗控钮（macOS 红绿灯）
// 由引擎画在这条 40pt 高的自绘栏里，`titleBar().left` 给出它在左端占用的
// 宽度，这里据此给标签让位。整条栏 `desktop={{ windowDrag: true }}` 拖动窗口，
// 栏内的标签钮带 press 处理、照常可点（引擎对可交互子件自动放行）。
// 隐藏不生效时（dev host 不支持 / 能力未授予）titleBar() 全 0，
// 这条栏退化为普通的页头条，功能不受影响。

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
				gap: space.x3,
				paddingLeft: titleBar().left + space.x3,
				paddingRight: space.x3,
				backgroundColor: color.card,
				borderBottomWidth: 1,
				borderColor: color.border,
				cursor: "default",
			}}
		>
			<Text style={{ fontSize: text.sm.size, fontWeight: "700", color: color.foreground }}>
				组件画廊
			</Text>
			{/* 标签：点击切换，无关闭钮 */}
			<View style={{ flexDirection: "row", alignItems: "center", gap: space.x1 }}>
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
			<View style={{ flex: 1 }} />
			<Text style={{ fontSize: text.xs.size, color: color.mutedForeground }}>
				{"Pally · 开发工具"}
			</Text>
		</View>
	);
}
