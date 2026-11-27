// 自绘标题栏 —— 三个无关闭钮的标签页（组件 / 页面 / 架构）居中，右端一颗
// 搜索钮（打开 Spotlight 命令面板式搜索，按当前标签搜各自的范围，⌘K 同效）。

import { Text, View } from "nsh";
import { Button } from "nsh/base";
import { color, radius, space, text } from "../../../shared/components/src/kit/tokens";
import { StyledButton } from "../../../shared/components/src/kit/kit";
import { MOTION_FEEDBACK } from "../../../shared/components/src/kit/motion";
import { titleBar } from "nsh/desktop";

export type GalleryTab = "components" | "cards" | "pages" | "architecture";

export const TITLEBAR_HEIGHT = 40;

const TABS: { id: GalleryTab; label: string }[] = [
	{ id: "components", label: "组件" },
	{ id: "cards", label: "卡片" },
	{ id: "pages", label: "页面" },
	{ id: "architecture", label: "架构" },
];

export interface TitleBarProps {
	tab: () => GalleryTab;
	onTab: (tab: GalleryTab) => void;
	/** 搜索钮开关 Spotlight 命令面板（⌘K 同效）。 */
	onSearch: () => void;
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
							...MOTION_FEEDBACK,
						}}
						hoverStyle={{ backgroundColor: active() ? color.rowActive : color.accent }}
						activeStyle={{ transform: [{ scale: 0.97 }] }}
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
			{/* 搜索钮：右端锚定 */}
			<View
				style={{ position: "absolute", right: space.x2, top: 0, bottom: 0, justifyContent: "center" }}
			>
				<StyledButton icon="search" iconOnly label="搜索" variant={4} size="sm" onPress={() => props.onSearch()} />
			</View>
		</View>
	);
}
