// 左栏 —— 一棵可折叠的完整组件树（不再有「页面」下拉列表）。
//
// 结构：分类组（可折叠，当前画布分组默认展开）→ 组件行，到这一级为止
// （形态子项的下拉已按人工指示去掉，2026-11-18）。
// 点**组件本体**一步进单组件页（画布分组自动跟过去），
// **悬浮**组件行从行右侧弹变体浮层（VariantFlyout，App 持信号）——
// 没有可派生形态的行不弹，浮层只提示、点本体仍进单组件页。
// 搜索框对**全部分类**生效——看单独一个组件不需要先切页再找。
//
// 选中高亮与画布双向同步；箭头/滑杆标记说明见 LayerRow。

import { Scroll, Text, View, signal } from "nsh";
import { Button, Input as BaseInput } from "nsh/base";
import { color, radius, space, text } from "../../../shared/components/src/kit/tokens";
import { Icons } from "../../../shared/components/src/Icons";
import { CATEGORY_NAV, type NavItem } from "./nav";
import { playgroundOf, variantGroups } from "./playground";

export interface LayersPanelProps {
	/** 当前画布分组（它的分类默认展开、组头高亮）。 */
	pageTitle: () => string;
	/** 当前选中的组件 id 集合（框选可多选）。 */
	selected: () => string[];
	/** 打开组件：本体 = 全部形态。 */
	onOpen: (id: string) => void;
	/** 悬浮到带形态的组件行：打开变体浮层（y = 行在面板内的纵坐标）。 */
	onHoverItem: (id: string, y: number) => void;
	/** 悬浮到无形态的行 / 指针离开面板：收浮层（App 侧延迟判定防闪没）。 */
	onHoverEnd: () => void;
}

/** 图层搜索词（面板自己持有，翻页保留）。 */
const query = signal("");

/** 分类折叠状态；没显式动过的分类跟随当前画布分组。 */
const expandedGroups = signal<Record<string, boolean>>({});

function flattenItems(items: NavItem[]): NavItem[] {
	const out: NavItem[] = [];
	const walk = (list: NavItem[]) => {
		for (const item of list) {
			out.push(item);
			if (item.children) walk(item.children);
		}
	};
	walk(items);
	return out;
}

function LayerRow(props: {
	item: NavItem;
	depth: number;
	selected: () => string[];
	onOpen: (id: string) => void;
	onEnterRow: (item: NavItem, pageY: number) => void;
}) {
	const active = () => props.selected().includes(props.item.id);
	const editable = playgroundOf(props.item.id) !== undefined;
	return (
		<View
			onMouseEnter={(e) => props.onEnterRow(props.item, e.pagePosition.y)}
		>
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
				<If when={editable}>
					<Icons name="sliders-horizontal" size={12} color={active() ? color.foreground : color.iconMuted} />
				</If>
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
				<Text style={{ fontSize: 10, fontFamily: "monospace", color: color.mutedForeground, numberOfLines: 1 }}>
					{props.item.id}
				</Text>
			</Button>
		</View>
	);
}

export function LayersPanel(props: LayersPanelProps) {
	const searching = () => query().trim().length > 0;
	// 面板在根视图里的原点：行悬浮事件给的是根视图坐标，换算回面板内纵坐标给浮层定位。
	const panelOrigin = signal({ x: 0, y: 0 });
	const enterRow = (item: NavItem, pageY: number) => {
		if (variantGroups(item.id).length === 0) {
			props.onHoverEnd();
			return;
		}
		props.onHoverItem(item.id, pageY - panelOrigin().y);
	};

	/** 全部分类的树：搜索时过滤到「组内有匹配」的组，并强制展开。 */
	const groups = () => {
		const q = query().trim().toLowerCase();
		if (!q) return CATEGORY_NAV;
		return CATEGORY_NAV.map((group) => ({
			title: group.title,
			items: flattenItems(group.items).filter(
				(item) => item.label.toLowerCase().includes(q) || item.id.toLowerCase().includes(q),
			),
		})).filter((group) => group.items.length > 0);
	};

	const groupOpen = (title: string) => {
		if (searching()) return true;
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
			onLayout={({ bounds }) => panelOrigin.set({ x: bounds.origin.x, y: bounds.origin.y })}
			onMouseLeave={() => props.onHoverEnd()}
			style={{ width: 240, flexShrink: 0, backgroundColor: color.card, borderRightWidth: 1, borderColor: color.border }}
		>
			{/* 图层头 + 全局搜索 */}
			<View style={{ paddingHorizontal: space.x2, paddingTop: space.x3, paddingBottom: space.x1_5 }}>
				<Text style={{ fontSize: 11, fontWeight: "600", letterSpacing: 0.5, color: color.mutedForeground }}>图层</Text>
			</View>
			<View style={{ paddingHorizontal: space.x2, paddingBottom: space.x1_5 }}>
				<BaseInput
					value={query()}
					onChange={({ value }) => query.set(value)}
					placeholder="搜索全部组件…"
					accessibilityLabel="筛选组件"
					style={{ height: 28, fontSize: text.sm.size, color: color.foreground }}
				/>
			</View>
			<Scroll style={{ flex: 1, minHeight: 0 }} contentStyle={{ paddingHorizontal: space.x2, paddingBottom: space.x3, gap: 1 }}>
				<If when={searching()}>
					<Text style={{ fontSize: 10, color: color.mutedForeground, paddingLeft: space.x1 }}>
						{`全库匹配 ${String(groups().reduce((sum, group) => sum + group.items.length, 0))} 项`}
					</Text>
				</If>
				{groups().map((group) => {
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
									gap: space.x2,
									paddingHorizontal: space.x1,
									paddingVertical: 5,
									borderRadius: radius.md,
									backgroundColor: active() ? color.rowActive : "transparent",
								}}
								hoverStyle={{ backgroundColor: active() ? color.rowActive : color.accent }}
							>
								<Icons name="chevron-right" size={13} color={color.iconMuted} style={open() ? undefined : { transform: [{ rotate: 90 }] }} />
								<Text style={{ fontSize: text.xs.size, fontFamily: "monospace", color: color.mutedForeground, numberOfLines: 1 }}>
									{String(group.items.length)}
								</Text>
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
												onEnterRow={enterRow}
											/>
										)}
									</Each>
								</View>
							</If>
						</View>
					);
				})}
				<If when={groups().length === 0}>
					<Text style={{ fontSize: text.sm.size, color: color.mutedForeground, padding: space.x2 }}>
						没有匹配的组件
					</Text>
				</If>
			</Scroll>
		</View>
	);
}
