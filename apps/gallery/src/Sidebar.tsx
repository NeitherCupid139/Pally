// 左侧栏 —— 版式对照截图。
//
//   宽 268
//   顶行（高 56，上下各 8）：搜索（铺满；折叠按钮与折叠功能已按人工指示
//     整体移除，2026-10-25；品牌行更早移除）
//   预览尺寸切换（px-12）：桌面 / 移动——只换文档面板里活示例的形态与宽度
//   滚动区：组件清单——**一份合并清单、不分组、按 label 字母序**（2026-10-25
//     人工指示；条目 36 高、圆角 8），当前页：主色 10% 底 + 主色文字
//
// 行为：预览尺寸切换、当前页切换、⌘K 打开搜索。清单不按平台过滤——所有组件
// 永远同列（桌面专属、移动专属、双形态都在里面）。

import { Scroll, Text, View, colorScheme, setColorScheme } from "nsh";
import { Button } from "nsh/base";
import { color, layout, radius, space, text } from "../../../shared/components/src/kit/tokens";
import { Icons } from "../../../shared/components/src/Icons";
import { Tabs } from "../../../shared/components/src/kit/kit-navigation";
import { Kbd } from "./ui";
import { sidebarItems, type NavItem, type Preview } from "./nav";

export interface SidebarProps {
	current: () => string;
	/** 右侧文档面板的预览尺寸（桌面宽栏 / 移动窄栏）。 */
	viewport: () => Preview;
	onViewport: (viewport: Preview) => void;
	open: (id: string) => boolean;
	toggle: (id: string) => void;
	onSelect: (id: string) => void;
	onSearch: () => void;
}

/** 侧栏里的一行（顶级条目或子条目）。 */
function NavRow(props: {
	label: string;
	mono?: boolean;
	active: boolean;
	expandable?: boolean;
	expanded?: boolean;
	depth?: number;
	onPress: () => void;
}) {
	return (
		<Button
			onPress={props.onPress}
			selected={props.active}
			accessibilityLabel={props.label}
			style={{
				width: "100%",
				flexDirection: "row",
				alignItems: "center",
				gap: space.x3,
				paddingHorizontal: space.x2_5,
				paddingVertical: space.x2,
				borderRadius: radius.lg,
				backgroundColor: props.active ? color.rowActive : "transparent",
			}}
			hoverStyle={{ backgroundColor: color.accent }}
			activeStyle={{ backgroundColor: color.accent, opacity: 0.9 }}
		>
			<If when={!!props.mono} else={<Text style={{ flex: 1, fontSize: text.sm.size, lineHeight: text.sm.line, color: props.active ? color.primary : color.mutedForeground }}>{props.label}</Text>}>
				<Text
					style={{
						flex: 1,
						fontSize: text.code.size,
						lineHeight: text.code.line,
						fontFamily: "monospace",
						color: props.active ? color.primary : color.mutedForeground,
					}}
				>
					{props.label}
				</Text>
			</If>
			<If when={props.expandable === true}>
				<View
					style={{
						transform: [{ rotate: props.expanded ? 0 : -90 }],
					}}
				>
					<Icons
						name="chevron-down"
						size={16}
						color={props.active ? color.icon : color.iconMuted}
					/>
				</View>
			</If>
		</Button>
	);
}

/** 一个顶级条目 + 它的子项（展开时）。 */
function NavEntry(props: {
	item: NavItem;
	depth: number;
	current: () => string;
	open: (id: string) => boolean;
	toggle: (id: string) => void;
	onSelect: (id: string) => void;
}) {
	const hasChildren = () => (props.item.children?.length ?? 0) > 0;
	const expanded = () => props.open(props.item.id);
	const active = () => props.current() === props.item.id;

	return (
		<View style={{ gap: 2 }}>
			<NavRow
				label={props.item.label}
				mono={props.item.mono}
				active={active()}
				expandable={hasChildren()}
				expanded={expanded()}
				depth={props.depth}
				onPress={() => {
					if (hasChildren()) {
						props.toggle(props.item.id);
					}
					props.onSelect(props.item.id);
				}}
			/>
			<If when={hasChildren() && expanded()}>
				<View style={{ position: "relative", marginLeft: space.x3, paddingLeft: space.x1, gap: 2 }}>
					{/* 子组的左侧竖线：`absolute start-0 inset-y-1 w-px bg-fd-border` */}
					<View
						style={{
							position: "absolute",
							left: 0,
							top: space.x1,
							bottom: space.x1,
							width: 1,
							backgroundColor: color.border,
						}}
					/>
					{props.item.children?.map((child) => (
						<NavRow
							label={child.label}
							mono={child.mono}
							active={props.current() === child.id}
							depth={props.depth + 1}
							onPress={() => props.onSelect(child.id)}
						/>
					))}
				</View>
			</If>
		</View>
	);
}

/** 搜索按钮（带 ⌘K 键帽的那个；铺满顶行——折叠按钮移除后不再给它留位）。 */
function SearchTrigger(props: { onPress: () => void }) {
	return (
		<Button
			onPress={props.onPress}
			accessibilityLabel="搜索"
			style={{
				flex: 1,
				height: 40,
				flexDirection: "row",
				alignItems: "center",
				gap: space.x3,
				paddingLeft: space.x2_5 - 1,
				paddingRight: space.x2,
				borderWidth: 1,
				borderColor: color.border,
				borderRadius: radius.xl,
				backgroundColor: color.fieldBg,
			}}
			hoverStyle={{ backgroundColor: color.accent }}
		>
			<Icons name="search" size={16} color={color.iconMuted} />
			<Text style={{ fontSize: text.sm.size, color: color.mutedForeground }}>搜索</Text>
			<View style={{ flex: 1 }} />
			<View style={{ flexDirection: "row", gap: space.x0_5 }}>
				<Kbd>⌘</Kbd>
				<Kbd>K</Kbd>
			</View>
		</Button>
	);
}

/** 深浅色切换：唯一入口 `setColorScheme`，图标按当前档取日 / 月。 */
function ThemeToggle() {
	return (
		<Button
			onPress={() => setColorScheme(colorScheme() === "dark" ? "light" : "dark")}
			accessibilityLabel={colorScheme() === "dark" ? "切换到浅色" : "切换到深色"}
			style={{
				width: 40,
				height: 40,
				alignItems: "center",
				justifyContent: "center",
				borderWidth: 1,
				borderColor: color.border,
				borderRadius: radius.xl,
				backgroundColor: color.fieldBg,
			}}
			hoverStyle={{ backgroundColor: color.accent }}
		>
			<Icons name={colorScheme() === "dark" ? "sun" : "moon"} size={16} color={color.iconMuted} />
		</Button>
	);
}

/** 预览尺寸（桌面 / 移动）：只换页面里的活示例，文档、清单与当前页都不动。 */
function ViewportSwitch(props: { viewport: () => Preview; onViewport: (next: Preview) => void }) {
	return (
		<Tabs
			tabs={["桌面", "移动"]}
			size="sm"
			width="100%"
			label="预览尺寸"
			active={() => (props.viewport() === "mobile" ? 1 : 0)}
			onChange={(index) => props.onViewport(index === 1 ? "mobile" : "desktop")}
		/>
	);
}

export function Sidebar(props: SidebarProps) {
	return (
		<View
			style={{
				width: layout.sidebarWidth,
				minHeight: 0,
				overflow: "hidden",
				position: "relative",
			}}
		>
			<View style={{ flex: 1 }}>
				{/* 顶行：搜索（原折叠按钮所在行，折叠已移除） */}
				<View
					style={{
						height: layout.headerHeight,
						marginVertical: space.x2,
						paddingHorizontal: space.x3,
						flexDirection: "row",
						alignItems: "center",
						gap: space.x2,
					}}
				>
					<SearchTrigger onPress={props.onSearch} />
					<ThemeToggle />
				</View>

				{/* 预览尺寸：桌面宽栏 / 移动窄栏（不换清单、不换页） */}
				<View style={{ paddingHorizontal: space.x3 }}>
					<ViewportSwitch viewport={props.viewport} onViewport={props.onViewport} />
				</View>

				{/* 导航：整份组件清单（不分组、字母序；与预览尺寸无关） */}
				<Scroll
					style={{ flex: 1, marginTop: space.x2 }}
					contentStyle={{
						paddingHorizontal: space.x3,
						paddingTop: space.x4,
						paddingBottom: space.x8,
					}}
				>
					<View style={{ gap: space.x0_5 }}>
						{sidebarItems().map((item) => (
							<NavEntry
								item={item}
								depth={0}
								current={props.current}
								open={props.open}
								toggle={props.toggle}
								onSelect={props.onSelect}
							/>
						))}
					</View>
				</Scroll>
			</View>
		</View>
	);
}
