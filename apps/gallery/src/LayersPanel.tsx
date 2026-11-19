// 左栏 —— 可折叠的组件分类树（复用套件 ScrollShadow 与 Badge）。
//
// 结构：分类组（可折叠，当前画布分组默认展开，右端用套件 Badge 展示数量）→ 组件行（统一图标）。
// 点任意组件行直接进入该组件的单组件页；搜索统一走顶栏搜索按钮打开的 Spotlight 命令面板（⌘K 同效）。

import { Text, View, signal } from "nsh";
import { Button } from "nsh/base";
import { color, radius, space, text } from "../../../shared/components/src/kit/tokens";
import { Icons } from "../../../shared/components/src/Icons";
import { Badge } from "../../../shared/components/src/kit/kit-display";
import { ScrollShadow } from "../../../shared/components/src/kit/kit-controls";
import { CATEGORY_NAV, type NavItem } from "./nav";

export interface LayersPanelProps {
	/** 当前画布分组（它的分类默认展开、组头高亮）。 */
	pageTitle: () => string;
	/** 当前选中的组件 id 集合（框选可多选）。 */
	selected: () => string[];
	/** 打开组件：直接进入该组件的单组件页。 */
	onOpen: (id: string) => void;
}

/** 分类折叠状态；没显式动过的分类跟随当前画布分组。 */
const expandedGroups = signal<Record<string, boolean>>({});

function LayerRow(props: {
	item: NavItem;
	depth: number;
	selected: () => string[];
	onOpen: (id: string) => void;
}) {
	const active = () => props.selected().includes(props.item.id);
	return (
		<Button
			onPress={() => props.onOpen(props.item.id)}
			accessibilityLabel={`图层 ${props.item.label}`}
			style={{
				flexDirection: "row",
				alignItems: "center",
				gap: space.x2,
				paddingLeft: space.x1 + props.depth * 14,
				paddingRight: space.x2,
				paddingVertical: 6,
				borderRadius: radius.md,
				backgroundColor: active() ? color.rowActive : "transparent",
			}}
			hoverStyle={{ backgroundColor: active() ? color.rowActive : color.accent }}
		>
			<Icons name="component" size={12} color={active() ? color.foreground : color.iconMuted} />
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

export function LayersPanel(props: LayersPanelProps) {
	const groupOpen = (title: string) => {
		const v = expandedGroups()[title];
		return v !== undefined ? v : title === props.pageTitle();
	};
	const toggleGroup = (title: string) =>
		expandedGroups.update((map) => ({
			...map,
			[title]: !(map[title] !== undefined ? map[title] : title === props.pageTitle()),
		}));

	return (
		<View
			style={{ width: 240, flexShrink: 0, backgroundColor: color.card, borderRightWidth: 1, borderColor: color.border }}
		>
			<ScrollShadow
				style={{ flex: 1, minHeight: 0 }}
				edge={color.card}
				scrollbar={false}
				contentStyle={{ paddingHorizontal: space.x2, paddingVertical: space.x2, gap: 2 }}
			>
				{CATEGORY_NAV.map((group) => {
					const active = () => props.pageTitle() === group.title;
					const open = () => groupOpen(group.title);
					return (
						<View style={{ gap: 1 }}>
							<Button
								onPress={() => toggleGroup(group.title)}
								accessibilityLabel={`分组 ${group.title}`}
								style={{
									flexDirection: "row",
									alignItems: "center",
									gap: space.x1_5,
									paddingHorizontal: space.x1_5,
									paddingVertical: 6,
									borderRadius: radius.md,
									backgroundColor: active() ? color.rowActive : "transparent",
								}}
								hoverStyle={{ backgroundColor: active() ? color.rowActive : color.accent }}
							>
								<If when={open()} else={<Icons name="chevron-right" size={13} color={color.iconMuted} />}>
									<Icons name="chevron-down" size={13} color={color.iconMuted} />
								</If>
								<Text
									style={{
										flex: 1,
										fontSize: text.sm.size,
										fontWeight: active() ? "600" : "500",
										color: active() ? color.foreground : color.secondaryForeground,
										numberOfLines: 1,
									}}
								>
									{group.title}
								</Text>
								<Badge standalone size="sm" variant="soft">
									{group.items.length}
								</Badge>
							</Button>
							<If when={open()}>
								<View style={{ paddingLeft: space.x2, gap: 1 }}>
									<Each of={group.items} key={(item) => item.id}>
										{(item) => (
											<LayerRow
												item={item()}
												depth={1}
												selected={props.selected}
												onOpen={props.onOpen}
											/>
										)}
									</Each>
								</View>
							</If>
						</View>
					);
				})}
			</ScrollShadow>
		</View>
	);
}
