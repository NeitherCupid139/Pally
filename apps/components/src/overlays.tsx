// 两个浮层：⌘K 搜索面板 与 侧栏的组件分类选择器（Primitive / Base / Native）。
//
// 行为全交给 `nsh/base`（`Dialog` 的模态层、`Popover` 的锚定与外部关闭），
// 外观按截图给：白底、12pt 圆角、1px 边框、大阴影。

import { Input, Scroll, Text, View } from "nsh";
import { Button, Dialog } from "nsh/base";
import { color, layout, radius, shadow, space, text } from "./tokens";
import { Icon } from "./Icon";
import { Kbd } from "./ui";
import { type FlatEntry } from "./nav";

// ---------------------------------------------------------------------------
// ⌘K 搜索
// ---------------------------------------------------------------------------

export interface PaletteProps {
	open: () => boolean;
	query: () => string;
	setQuery: (value: string) => void;
	highlight: () => number;
	setHighlight: (value: number) => void;
	onClose: () => void;
	onSelect: (id: string) => void;
	/** 参与搜索的条目（App 给当前分类的清单）。 */
	entries: () => FlatEntry[];
}

function resultsOf(query: string, entries: FlatEntry[]) {
	const all = entries;
	const q = query.trim().toLowerCase();
	if (!q) return all.slice(0, 8);
	return all.filter((entry) => entry.label.toLowerCase().includes(q)).slice(0, 8);
}

export function CommandPalette(props: PaletteProps) {
	return (
		<Dialog
			open={props.open()}
			animation="fade"
			onOpenChange={(next) => {
				if (!next) props.onClose();
			}}
			backdropStyle={{ backgroundColor: "rgba(0,0,0,0.2)" }}
			style={{
				width: Math.min(640, Math.max(320, layout.paletteWidth)),
				maxWidth: 640,
				marginTop: space.x6 * 4,
				alignSelf: "center",
				backgroundColor: color.popover,
				borderWidth: 1,
				borderColor: color.border,
				borderRadius: radius.xxl,
				boxShadow: shadow.lg,
				overflow: "hidden",
			}}
		>
			<View
				style={{
					flexDirection: "row",
					alignItems: "center",
					gap: space.x3,
					paddingHorizontal: space.x4,
					paddingVertical: space.x3,
					borderBottomWidth: 1,
					borderColor: color.border,
				}}
			>
				<Icon name="search" size={16} color={color.iconMuted} />
				<Input
					value={props.query()}
					onChange={props.setQuery}
					autoFocus
					placeholder="搜索文档…"
					style={{
						flex: 1,
						height: 28,
						fontSize: text.base.size,
						color: color.foreground,
					}}
				/>
				<Kbd>esc</Kbd>
			</View>

			<Scroll style={{ maxHeight: 420 }} contentStyle={{ padding: space.x2 }}>
				<View style={{ gap: space.x0_5 }}>
					<If when={resultsOf(props.query(), props.entries()).length === 0}>
						<View style={{ padding: space.x6, alignItems: "center" }}>
							<Text style={{ fontSize: text.sm.size, color: color.mutedForeground }}>
								{`没有匹配「${props.query()}」的条目`}
							</Text>
						</View>
					</If>
					{resultsOf(props.query(), props.entries()).map((entry, index) => (
						<Button
							onPress={() => props.onSelect(entry.key)}
							accessibilityLabel={entry.label}
							style={{
								flexDirection: "row",
								alignItems: "center",
								gap: space.x3,
								paddingHorizontal: space.x3,
								paddingVertical: space.x2,
								borderRadius: radius.lg,
								backgroundColor:
									props.highlight() === index ? color.accent : "transparent",
							}}
							hoverStyle={{ backgroundColor: color.accent }}
						>
							<Icon
								name={entry.icon ?? "book"}
								size={16}
								color={color.iconMuted}
							/>
							<Text
								style={{ flex: 1, fontSize: text.sm.size, fontWeight: "500", color: color.foreground }}
							>
								{entry.label}
							</Text>
							<If when={!!entry.parent}>
								<Text style={{ fontSize: text.xs.size, color: color.mutedForeground }}>
									{entry.parent ?? ""}
								</Text>
							</If>
						</Button>
					))}
				</View>
			</Scroll>

			<View
				style={{
					flexDirection: "row",
					alignItems: "center",
					gap: space.x4,
					paddingHorizontal: space.x4,
					paddingVertical: space.x2,
					borderTopWidth: 1,
					borderColor: color.border,
				}}
			>
				<View style={{ flexDirection: "row", alignItems: "center", gap: space.x1 }}>
					<Kbd>↑</Kbd>
					<Kbd>↓</Kbd>
					<Text style={{ fontSize: text.xs.size, color: color.mutedForeground }}>选择</Text>
				</View>
				<View style={{ flexDirection: "row", alignItems: "center", gap: space.x1 }}>
					<Kbd>↵</Kbd>
					<Text style={{ fontSize: text.xs.size, color: color.mutedForeground }}>打开</Text>
				</View>
			</View>
		</Dialog>
	);
}

// ---------------------------------------------------------------------------
// 组件分类选择器
// ---------------------------------------------------------------------------

// 三档对应仓库的三层模型（shared/components/README.md）：层 1 原语、层 2 基础
// 组件，再往下是宿主注册的平台原生控件。画廊的导航树还是文档站快照，分类目前
// 只是被选中（触发按钮显示当前档），等画廊换成真实组件清单时再接过滤。
export interface CategoryOption {
	name: string;
	description: string;
	icon: string;
}

export const CATEGORIES: CategoryOption[] = [
	{ name: "Primitive", description: "原语：布局与绘制", icon: "cuboid" },
	{ name: "Base", description: "基础组件：交互与无障碍", icon: "layers" },
	{ name: "Native", description: "平台宿主的原生组件", icon: "monitor" },
	{ name: "Kit", description: "组件套件（桌面）", icon: "boxes" },
	{ name: "Kit Mobile", description: "组件套件（移动）", icon: "smartphone" },
];

export function CategoryPicker(props: {
	selected: () => number;
	open: () => boolean;
	onToggle: () => void;
}) {
	// 四次实测教训（2026-10-25）：`MenuItem` 挂 `Popover` 里 onSelect 死、`Menu`
	// 点不开、受控 `Popover` 点不开、自绘面板嵌在触发钮容器里又被后面的导航
	// Scroll 盖住——zIndex 只在兄弟节点间比较，面板必须挂到**侧栏根部 DOM
	// 末尾**再配 zIndex（由 `Sidebar` 渲染 `CategoryMenu`）。这里只是触发钮。
	return (
		<Button
			onPress={props.onToggle}
			accessibilityLabel="组件分类"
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
				backgroundColor: props.open() ? color.accent : "rgba(237,237,237,0.5)",
			}}
			hoverStyle={{ backgroundColor: color.accent }}
		>
			<Icon name="component" size={16} color={color.icon} />
			<Text
				style={{ flex: 1, fontSize: text.sm.size, fontWeight: "500", color: color.foreground }}
			>
				{CATEGORIES[props.selected()].name}
			</Text>
			<Icon name="chevrons-up-down" size={14} color={color.iconMuted} />
		</Button>
	);
}

/** 分类菜单体（外层的绝对定位与 zIndex 由 `Sidebar` 负责，见 `CategoryPicker` 注释）。 */
export function CategoryMenu(props: {
	selected: () => number;
	onSelect: (index: number) => void;
}) {
	return (
		<View style={{ gap: space.x0_5 }}>
			{CATEGORIES.map((option, index) => (
				<Button
					onPress={() => props.onSelect(index)}
					accessibilityLabel={option.name}
					style={{
						flexDirection: "row",
						alignItems: "flex-start",
						gap: space.x3,
						paddingHorizontal: space.x2_5 - 1,
						paddingVertical: space.x2,
						borderRadius: radius.lg,
					}}
					hoverStyle={{ backgroundColor: color.accent }}
					activeStyle={{ backgroundColor: color.accent }}
				>
					<View style={{ marginTop: 2 }}>
						<Icon name={option.icon} size={16} color={color.icon} />
					</View>
					<View style={{ flex: 1, flexDirection: "column" }}>
						<Text
							numberOfLines={1}
							style={{ fontSize: text.sm.size, fontWeight: "500", color: color.foreground }}
						>
							{option.name}
						</Text>
						<Text
							numberOfLines={1}
							style={{ fontSize: text.xs.size, color: color.mutedForeground }}
						>
							{option.description}
						</Text>
					</View>
					<If when={props.selected() === index}>
						<View style={{ marginTop: 2 }}>
							<Icon name="check" size={16} color={color.icon} />
						</View>
					</If>
				</Button>
			))}
		</View>
	);
}
