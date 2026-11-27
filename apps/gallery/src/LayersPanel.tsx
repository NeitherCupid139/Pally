// 左栏 —— 按当前标签（组件 / 卡片）展示对应的可折叠分类树（复用套件 ScrollShadow 与 Badge）。
//
// 结构：带语义图标的可折叠分类组（当前画布分组默认展开、组头高亮）
//       → 带缩进引导线的条目行。
// 点任意条目行直接进入该项的单组件页；搜索统一走顶栏搜索按钮打开的 Spotlight 命令面板（⌘K 同效）。

import { Text, View, signal } from "nsh";
import { Button } from "nsh/base";
import { color, radius, space } from "../../../shared/components/src/kit/tokens";
import { Icons } from "../../../shared/components/src/Icons";
import { Badge } from "../../../shared/components/src/kit/kit-display";
import { ScrollShadow } from "../../../shared/components/src/kit/kit-controls";
import { MOTION_FEEDBACK } from "../../../shared/components/src/kit/motion";
import { CATEGORY_NAV, type NavGroup, type NavItem, type NavSection } from "./nav";

export interface LayersPanelProps {
	/** 当前显示的一级分区：基础组件 / 信息卡片。 */
	section: () => NavSection;
	/** 当前画布分组（它的分类默认展开、组头高亮）。 */
	pageTitle: () => string;
	/** 当前选中的单个组件 id（零数组分配快速路径）。 */
	selectedId?: () => string;
	/** 当前选中的组件 id 集合（框选可多选）。 */
	selected?: () => string[];
	/** 打开组件：直接进入该组件的单组件页。 */
	onOpen: (id: string) => void;
}

/** 分类折叠状态；没显式动过的分类跟随当前画布分组。 */
const expandedGroups = signal<Record<string, boolean>>({});

const COMPONENT_GROUPS = CATEGORY_NAV.filter((g) => g.section === "components");
const CARD_GROUPS = CATEGORY_NAV.filter((g) => g.section === "cards");

function LayerRow(props: {
	item: NavItem;
	isSelected: (id: string) => boolean;
	onOpen: (id: string) => void;
}) {
	const active = () => props.isSelected(props.item.id);
	return (
		<Button
			onPress={() => props.onOpen(props.item.id)}
			accessibilityLabel={`图层 ${props.item.label}`}
			style={{
				flexDirection: "row",
				alignItems: "center",
				gap: space.x2,
				paddingLeft: space.x2_5,
				paddingRight: space.x2,
				paddingVertical: 5,
				borderRadius: radius.md,
				backgroundColor: active() ? color.rowActive : "transparent",
				...MOTION_FEEDBACK,
			}}
			hoverStyle={{ backgroundColor: active() ? color.rowActive : color.accent }}
			activeStyle={{ transform: [{ scale: 0.985 }] }}
		>
			<Icons name="component" size={11} color={active() ? color.icon : color.iconMuted} />
			<Text
				style={{
					flex: 1,
					fontSize: 12,
					fontFamily: "monospace",
					fontWeight: active() ? "600" : "400",
					color: active() ? color.foreground : color.secondaryForeground,
					numberOfLines: 1,
				}}
			>
				{props.item.label}
			</Text>
		</Button>
	);
}

function GroupBlock(props: {
	group: NavGroup;
	pageTitle: () => string;
	isSelected: (id: string) => boolean;
	onOpen: (id: string) => void;
	open: () => boolean;
	onToggle: () => void;
}) {
	const active = () => props.pageTitle() === props.group.title;
	return (
		<View style={{ gap: 2 }}>
			<Button
				onPress={props.onToggle}
				accessibilityLabel={`分组 ${props.group.title}`}
				style={{
					flexDirection: "row",
					alignItems: "center",
					gap: space.x1_5,
					paddingHorizontal: space.x1_5,
					paddingVertical: 6,
					borderRadius: radius.md,
					backgroundColor: active() ? color.rowActive : "transparent",
					...MOTION_FEEDBACK,
				}}
				hoverStyle={{ backgroundColor: active() ? color.rowActive : color.accent }}
				activeStyle={{ transform: [{ scale: 0.985 }] }}
			>
				<If when={props.open()} else={<Icons name="chevron-right" size={12} color={color.iconMuted} />}>
					<Icons name="chevron-down" size={12} color={color.iconMuted} />
				</If>
				<Icons
					name={props.group.icon}
					size={13}
					color={active() ? color.icon : color.iconMuted}
				/>
				<Text
					style={{
						flex: 1,
						fontSize: 13,
						fontWeight: active() ? "600" : "500",
						color: active() ? color.foreground : color.secondaryForeground,
						numberOfLines: 1,
					}}
				>
					{props.group.title}
				</Text>
				<Badge standalone size="sm" variant="soft">
					{props.group.items.length}
				</Badge>
			</Button>
			<If when={props.open()}>
				<View
					style={{
						marginLeft: 13,
						paddingLeft: space.x1_5,
						borderLeftWidth: 1,
						borderColor: color.border,
						gap: 1,
					}}
				>
					<Each of={props.group.items} key={(item) => item.id}>
						{(item) => (
							<LayerRow
								item={item()}
								isSelected={props.isSelected}
								onOpen={props.onOpen}
							/>
						)}
					</Each>
				</View>
			</If>
		</View>
	);
}

export function LayersPanel(props: LayersPanelProps) {
	const isSelected = (id: string) =>
		props.selectedId ? props.selectedId() === id : (props.selected?.().includes(id) ?? false);
	const groupOpen = (title: string) => {
		const v = expandedGroups()[title];
		return v !== undefined ? v : title === props.pageTitle();
	};
	const toggleGroup = (title: string) =>
		expandedGroups.update((map) => ({
			...map,
			[title]: !(map[title] !== undefined ? map[title] : title === props.pageTitle()),
		}));
	const groups = () => (props.section() === "cards" ? CARD_GROUPS : COMPONENT_GROUPS);

	return (
		<View
			style={{ width: 248, flexShrink: 0, backgroundColor: color.card, borderRightWidth: 1, borderColor: color.border }}
		>
			<ScrollShadow
				style={{ flex: 1, minHeight: 0 }}
				edge={color.card}
				scrollbar={false}
				contentStyle={{ paddingHorizontal: space.x2, paddingVertical: space.x2, gap: 2 }}
			>
				<Each of={groups()} key={(g) => g.title}>
					{(group) => (
						<GroupBlock
							group={group()}
							pageTitle={props.pageTitle}
							isSelected={isSelected}
							onOpen={props.onOpen}
							open={() => groupOpen(group().title)}
							onToggle={() => toggleGroup(group().title)}
						/>
					)}
				</Each>
			</ScrollShadow>
		</View>
	);
}
