// 左侧栏 —— 逐像素对照截图。
//
//   宽 268
//   头部（高 56，上下各 8）：品牌 + 折叠按钮
//   选择器 + 搜索（px-12，间距 8）
//   滚动区：四个分组，条目 36 高、圆角 8、图标 16、字 14
//     展开的子组左缩进 12 + 左侧 1px 竖线
//     当前页：主色 10% 底 + 主色文字
//
// 行为：分组折叠、当前页切换、侧栏折叠、⌘K 打开搜索。

import { Scroll, Text, View, type JSX } from "nsh";
import { Button } from "nsh/base";
import { color, layout, radius, space, text } from "./tokens";
import { BrandMark, Icon } from "./Icon";
import { Kbd } from "./ui";
import { FRAMEWORKS, FrameworkPicker } from "./overlays";
import { NAV, type NavGroup, type NavItem } from "./nav";
import { type GrabProps, grabbable } from "../../../shared/grab/grab";

/** `GrabProps`：grab 的 `ref` / `onLayout` 落到侧栏根视图（见 src/grab.tsx）。 */
export interface SidebarProps extends GrabProps {
	current: () => string;
	/** 「Framework」选择器的当前项。 */
	framework: () => number;
	onFramework: (index: number) => void;
	open: (id: string) => boolean;
	toggle: (id: string) => void;
	onSelect: (id: string) => void;
	onCollapse: () => void;
	onSearch: () => void;
}

/** 侧栏里的一行（顶级条目或子条目）。`GrabProps` 由 grab 接管（见文件头）。 */
function NavRow(props: GrabProps & {
	label: string;
	mono?: boolean;
	icon?: string;
	active: boolean;
	expandable?: boolean;
	expanded?: boolean;
	depth?: number;
	onPress: () => void;
}) {
	return (
		<Button
			ref={props.ref}
			onLayout={props.onLayout}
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
			<GrabbableNavRow
				label={props.item.label}
				mono={props.item.mono}
				icon={props.item.icon}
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
						<GrabbableNavRow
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

/** 一个导航分组（标题 + 条目）。`GrabProps` 由 grab 接管。 */
function Group(props: GrabProps & {
	group: NavGroup;
	index: number;
	current: () => string;
	open: (id: string) => boolean;
	toggle: (id: string) => void;
	onSelect: (id: string) => void;
}) {
	return (
		<View
			ref={props.ref}
			onLayout={props.onLayout}
			style={{ gap: 2 }}
		>
			<Text
				style={{
					marginTop: props.index === 0 ? 0 : space.x6,
					marginBottom: space.x1_5,
					paddingHorizontal: space.x2_5,
					fontSize: text.xs.size,
					lineHeight: text.xs.line,
					fontWeight: "500",
					color: color.mutedForeground,
				}}
			>
				{props.group.title}
			</Text>
			{props.group.items.map((item) => (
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
	);
}

/** 品牌行：品牌 + 折叠按钮（高 56 那一条）。 */
function SidebarHeader(props: GrabProps & { onCollapse: () => void }) {
	return (
		<View
			ref={props.ref}
			onLayout={props.onLayout}
			style={{
				height: layout.headerHeight,
				marginVertical: space.x2,
				paddingLeft: space.x5 + 2,
				paddingRight: space.x3,
				flexDirection: "row",
				alignItems: "center",
				gap: space.x2,
			}}
		>
			<Button
				accessibilityLabel="Fumadocs"
				style={{
					flexDirection: "row",
					alignItems: "center",
					gap: space.x2,
					paddingVertical: space.x1,
				}}
			>
				<BrandMark size={20} />
				<Text style={{ fontSize: 15, fontWeight: "500", color: color.foreground }}>
					Fumadocs
				</Text>
			</Button>
			<View style={{ flex: 1 }} />
			<Button
				onPress={props.onCollapse}
				accessibilityLabel="Collapse Sidebar"
				style={{
					width: 32,
					height: 32,
					alignItems: "center",
					justifyContent: "center",
					borderRadius: radius.md,
				}}
				hoverStyle={{ backgroundColor: color.accent }}
			>
				<Icon name="panel-left" size={18} color={color.iconMuted} />
			</Button>
		</View>
	);
}

/** Framework 选择器的触发按钮（`FrameworkPicker` 的 trigger）。 */
function FrameworkTrigger(props: GrabProps & { framework: () => number }) {
	return (
		<Button
			ref={props.ref}
			onLayout={props.onLayout}
			accessibilityLabel="Framework"
			style={{
				width: "100%",
				height: 40,
				flexDirection: "row",
				alignItems: "center",
				gap: space.x3,
				paddingLeft: space.x2_5 - 1,
				paddingRight: space.x2_5,
				borderWidth: 1,
				borderColor: color.border,
				borderRadius: radius.xl,
				backgroundColor: "rgba(237,237,237,0.5)",
			}}
			hoverStyle={{ backgroundColor: color.accent }}
		>
			<Icon name="building" size={16} color={color.icon} />
			<Text
				style={{ flex: 1, fontSize: text.sm.size, fontWeight: "500", color: color.foreground }}
			>
				{FRAMEWORKS[props.framework()].name}
			</Text>
			<Icon name="chevrons-up-down" size={14} color={color.iconMuted} />
		</Button>
	);
}

/** 搜索按钮（带 ⌘K 键帽的那个）。 */
function SearchTrigger(props: GrabProps & { onPress: () => void }) {
	return (
		<Button
			ref={props.ref}
			onLayout={props.onLayout}
			onPress={props.onPress}
			accessibilityLabel="Search"
			style={{
				width: "100%",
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

// 就地包装：内部组件不导出，包装写在旁边（名字能按名 grep 到定义）。
const GrabbableNavRow = grabbable("NavRow", NavRow, "apps/components/src/Sidebar.tsx");
const GrabbableGroup = grabbable("NavGroup", Group, "apps/components/src/Sidebar.tsx");
const GrabbableSidebarHeader = grabbable("SidebarHeader", SidebarHeader, "apps/components/src/Sidebar.tsx");
const GrabbableFrameworkTrigger = grabbable("FrameworkTrigger", FrameworkTrigger, "apps/components/src/Sidebar.tsx");
const GrabbableSearchTrigger = grabbable("SearchTrigger", SearchTrigger, "apps/components/src/Sidebar.tsx");

export function Sidebar(props: SidebarProps) {
	return (
		<View
			ref={props.ref}
			onLayout={props.onLayout}
			style={{
				width: layout.sidebarWidth,
				minHeight: 0,
				overflow: "hidden",
			}}
		>
			<View style={{ flex: 1 }}>
				{/* 品牌行：h-14 my-2 ps-5.5 pe-3 */}
				<GrabbableSidebarHeader onCollapse={props.onCollapse} />

				{/* 选择器 + 搜索 */}
				<View style={{ paddingHorizontal: space.x3, gap: space.x2 }}>
					<FrameworkPicker
						selected={props.framework}
						onSelect={props.onFramework}
						trigger={<GrabbableFrameworkTrigger framework={props.framework} />}
					/>

					<GrabbableSearchTrigger onPress={props.onSearch} />
				</View>

				{/* 导航 */}
				<Scroll
					style={{ flex: 1, marginTop: space.x2 }}
					contentStyle={{
						paddingHorizontal: space.x3,
						paddingTop: space.x4,
						paddingBottom: space.x8,
					}}
				>
					<View style={{ gap: space.x0_5 }}>
						{NAV.map((group, index) => (
							<GrabbableGroup
								group={group}
								index={index}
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
