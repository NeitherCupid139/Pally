// 两个浮层：⌘K 搜索面板 与 侧栏顶部的**平台过滤选择器**（桌面 / 移动 / 共通，
// 选哪档侧栏清单就只剩该档条目——与行尾 badge 同源，2026-10-25 人工指示；
// 曾有的 Native 分类档同日移除）。
//
// 行为全交给 `nsh/base`（`Dialog` 的模态层、`Popover` 的锚定与外部关闭），
// 外观按截图给：白底、12pt 圆角、1px 边框、大阴影。

import { Input } from "nsh/base";
import { Scroll, Text, View  } from "nsh";
import { Button, Dialog } from "nsh/base";
import { color, layout, radius, shadow, space, text } from "./tokens";
import { Icon } from "./Icon";
import { Kbd } from "./ui";
import { type FlatEntry, type Platform } from "./nav";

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
	/** 参与搜索的条目（App 给当前平台档的清单）。 */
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
// 平台过滤选择器
// ---------------------------------------------------------------------------

// 三档：桌面 / 移动 / 共通（与侧栏行尾 badge 同一推导，`nav.ts` 的
// `platformOf`）。选哪档，侧栏清单就只剩该档条目。曾有的 Native（宿主注册
// 原生组件）分类档 2026-10-25 按人工指示移除——套件合并清单 + 平台过滤取代
// 「Native / Kit 两档分类」。
export interface PlatformOption {
	platform: Platform;
	name: string;
	description: string;
	icon: string;
}

export const PLATFORM_OPTIONS: PlatformOption[] = [
	{ platform: "desktop", name: "桌面", description: "桌面专属组件", icon: "monitor" },
	{ platform: "mobile", name: "移动", description: "移动专属组件", icon: "smartphone" },
	{ platform: "common", name: "共通", description: "双平台都有", icon: "layers" },
];

export function PlatformPicker(props: {
	selected: () => Platform;
	open: () => boolean;
	onToggle: () => void;
}) {
	const option = () =>
		PLATFORM_OPTIONS.find((entry) => entry.platform === props.selected()) ??
		PLATFORM_OPTIONS[0];
	// 菜单体（PlatformMenu）由 `Sidebar` 挂进 `KitPopover`（层 1 Overlay）——
	// 根 surface 顶层，点外部 / ESC 收起（2026-10-25 定案；旧自绘面板要挂侧栏
	// 根部 DOM 末尾 + zIndex 才不被导航 Scroll 盖住，Overlay 出来后整类问题
	// 消失，四次实测教训见 git 历史）。这里只是触发钮。
	return (
		<Button
			onPress={props.onToggle}
			accessibilityLabel="平台过滤"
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
			<Icon name={option().icon} size={16} color={color.icon} />
			<Text
				style={{ flex: 1, fontSize: text.sm.size, fontWeight: "500", color: color.foreground }}
			>
				{option().name}
			</Text>
			<Icon name="chevrons-up-down" size={14} color={color.iconMuted} />
		</Button>
	);
}

/** 过滤菜单体（外层的绝对定位与 zIndex 由 `Sidebar` 负责，见 `PlatformPicker` 注释）。 */
export function PlatformMenu(props: {
	selected: () => Platform;
	onSelect: (platform: Platform) => void;
}) {
	return (
		<View style={{ gap: space.x0_5 }}>
			{PLATFORM_OPTIONS.map((option) => (
				<Button
					onPress={() => props.onSelect(option.platform)}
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
					<If when={props.selected() === option.platform}>
						<View style={{ marginTop: 2 }}>
							<Icon name="check" size={16} color={color.icon} />
						</View>
					</If>
				</Button>
			))}
		</View>
	);
}
