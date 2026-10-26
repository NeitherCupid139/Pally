// 左侧栏 —— 版式对照截图。
//
//   宽 268
//   顶行（高 56，上下各 8）：搜索（铺满；折叠按钮与折叠功能已按人工指示
//     整体移除，2026-10-25；品牌行更早移除）
//   平台过滤选择器（px-12）：桌面 / 移动 / 共通
//   滚动区：当前过滤档的组件清单——**不分组、按 label 字母序**（2026-10-25
//     人工指示；条目 36 高、圆角 8），当前页：主色 10% 底 + 主色文字
//
// 行为：平台过滤（清单按档过滤）、当前页切换、⌘K 打开搜索。

import { Scroll, Text, View, signal, type JSX, type YNode } from "nsh";
import { Button } from "nsh/base";
import { color, layout, radius, shadow, space, text } from "./tokens";
import { Icon } from "./Icon";
import { Kbd } from "./ui";
import { KitPopover } from "./kit";
import { PlatformMenu, PlatformPicker } from "./overlays";
import { itemsOfPlatform, platformOf, type NavItem, type Platform } from "./nav";

export interface SidebarProps {
	current: () => string;
	/** 当前平台过滤档（desktop / mobile / common）；清单只显示该档条目。 */
	platform: () => Platform;
	onPlatform: (platform: Platform) => void;
	open: (id: string) => boolean;
	toggle: (id: string) => void;
	onSelect: (id: string) => void;
	onSearch: () => void;
}

/** 侧栏里的一行（顶级条目或子条目）。 */
function NavRow(props: {
	label: string;
	mono?: boolean;
	icon?: string;
	active: boolean;
	expandable?: boolean;
	expanded?: boolean;
	depth?: number;
	/** 平台档（`platformOf`）：行尾出「桌面 / 移动 / 共通」badge。 */
	platform?: Platform;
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
				backgroundColor: props.active ? "rgba(23,23,23,0.10)" : "transparent",
			}}
			hoverStyle={{ backgroundColor: color.accent }}
			activeStyle={{ backgroundColor: color.accent, opacity: 0.9 }}
		>
			<If when={!!props.icon}>
				<Icon
					name={props.icon ?? ""}
					size={16}
					color={props.active ? color.icon : color.iconMuted}
				/>
			</If>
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
			{/* 平台档 badge（行尾：桌面 / 移动专属、双平台共通） */}
			<If when={!!props.platform}>
				<View
					style={{
						paddingHorizontal: space.x1_5,
						paddingVertical: 1,
						borderRadius: radius.full,
						backgroundColor: color.secondary,
					}}
				>
					<Text
						style={{
							fontSize: text.xs.size,
							lineHeight: text.xs.line,
							color: color.mutedForeground,
						}}
					>
						{props.platform === "mobile"
							? "移动"
							: props.platform === "common"
								? "共通"
								: "桌面"}
					</Text>
				</View>
			</If>
			<If when={props.expandable === true}>
				<View
					style={{
						transform: [{ rotate: props.expanded ? 0 : -90 }],
					}}
				>
					<Icon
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
				icon={props.item.icon}
				active={active()}
				expandable={hasChildren()}
				expanded={expanded()}
				depth={props.depth}
				platform={platformOf(props.item)}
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
			accessibilityLabel="Search"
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
				backgroundColor: "rgba(237,237,237,0.5)",
			}}
			hoverStyle={{ backgroundColor: color.accent }}
		>
			<Icon name="search" size={16} color={color.iconMuted} />
			<Text style={{ fontSize: text.sm.size, color: color.mutedForeground }}>Search</Text>
			<View style={{ flex: 1 }} />
			<View style={{ flexDirection: "row", gap: space.x0_5 }}>
				<Kbd>⌘</Kbd>
				<Kbd>K</Kbd>
			</View>
		</Button>
	);
}

export function Sidebar(props: SidebarProps) {
	// 平台过滤菜单由 KitPopover（层 1 Overlay）承载：面板渲染在根 surface
	// 顶层（不再需要挂 DOM 末尾 + zIndex——旧自绘面板嵌在触发钮容器里会被
	// 后面的导航 Scroll 盖住），且点面板与触发器以外的任意区域、ESC 都收起
	// （触发器本身不算「外部」，再按触发钮仍是开合）。
	const menuOpen = signal(false);
	const pickerNode = signal<YNode | null>(null);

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
					}}
				>
					<SearchTrigger onPress={props.onSearch} />
				</View>

				{/* 平台过滤选择器（包壳 View 的 ref 兼作 Overlay 锚点） */}
				<View style={{ paddingHorizontal: space.x3 }}>
					<View ref={(node) => pickerNode.set(node)}>
						<PlatformPicker
							selected={props.platform}
							open={menuOpen}
							onToggle={() => menuOpen.update((value) => !value)}
						/>
					</View>
				</View>

				{/* 导航：当前过滤档的组件清单（不分组、字母序；换档时整列换） */}
				<Scroll
					style={{ flex: 1, marginTop: space.x2 }}
					contentStyle={{
						paddingHorizontal: space.x3,
						paddingTop: space.x4,
						paddingBottom: space.x8,
					}}
				>
					<View style={{ gap: space.x0_5 }}>
						{itemsOfPlatform(props.platform()).map((item) => (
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

			{/* 平台过滤菜单：KitPopover（Overlay）承载，点外部 / ESC 收起。
			    面板宽 = 侧栏 268 − 左右 12 内边。 */}
			<KitPopover
				open={menuOpen}
				anchor={pickerNode}
				width={layout.sidebarWidth - space.x3 * 2}
				onClose={() => menuOpen.set(false)}
				style={{
					padding: space.x1,
					borderWidth: 1,
					borderColor: color.border,
					borderRadius: radius.xxl,
					backgroundColor: color.popover,
					boxShadow: shadow.lg,
				}}
			>
				<PlatformMenu
					selected={props.platform}
					onSelect={(platform) => {
						props.onPlatform(platform);
						menuOpen.set(false);
					}}
				/>
			</KitPopover>
		</View>
	);
}
