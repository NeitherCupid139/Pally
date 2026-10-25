// 两个浮层：⌘K 搜索面板 与 侧栏的 Framework 选择器。
//
// 行为全交给 `nsh/base`（`Dialog` 的模态层、`Popover` 的锚定与外部关闭），
// 外观按截图给：白底、12pt 圆角、1px 边框、大阴影。

import { Input, Scroll, Text, View } from "nsh";
import { Button, Dialog, MenuItem, Popover } from "nsh/base";
import { color, layout, radius, shadow, space, text } from "./tokens";
import { Icon } from "./Icon";
import { Kbd } from "./ui";
import { flatten } from "./nav";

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
}

function resultsOf(query: string) {
	const all = flatten();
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
					<If when={resultsOf(props.query()).length === 0}>
						<View style={{ padding: space.x6, alignItems: "center" }}>
							<Text style={{ fontSize: text.sm.size, color: color.mutedForeground }}>
								{`没有匹配「${props.query()}」的条目`}
							</Text>
						</View>
					</If>
					{resultsOf(props.query()).map((entry, index) => (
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
// Framework 选择器
// ---------------------------------------------------------------------------

export interface FrameworkOption {
	name: string;
	description: string;
	icon: string;
	color?: string;
}

export const FRAMEWORKS: FrameworkOption[] = [
	{ name: "Framework", description: "The docs framework", icon: "building" },
	{ name: "Fumadocs UI", description: "The default theme", icon: "panels-top-left" },
	{ name: "Fumadocs Core", description: "The headless library", icon: "cuboid" },
	{ name: "Fumadocs MDX", description: "The official content source", icon: "boxes" },
	{ name: "Fumadocs CLI", description: "CLI tools for docs & automation", icon: "square-terminal" },
];

export function FrameworkPicker(props: {
	selected: () => number;
	onSelect: (index: number) => void;
	trigger: import("nsh").JSX.Element;
}) {
	return (
		<Popover
			trigger={props.trigger}
			placement="bottom"
			align="start"
			offset={8}
			popupStyle={{
				width: 244 + space.x2,
				padding: space.x1,
				borderWidth: 1,
				borderColor: color.border,
				borderRadius: radius.xxl,
				backgroundColor: color.popover,
				boxShadow: shadow.lg,
			}}
		>
			<View style={{ gap: space.x0_5 }}>
				{FRAMEWORKS.map((option, index) => (
					<MenuItem
						onSelect={() => props.onSelect(index)}
						style={{
							flexDirection: "row",
							alignItems: "flex-start",
							gap: space.x3,
							paddingHorizontal: space.x2_5 - 1,
							paddingVertical: space.x2,
							borderRadius: radius.lg,
						}}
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
					</MenuItem>
				))}
			</View>
		</Popover>
	);
}
