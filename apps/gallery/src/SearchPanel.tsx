// Spotlight 命令面板式搜索 —— 复刻 shared/ui CommandPalette 的居中 Dialog 交互：
// 顶栏搜索钮或 ⌘K 呼出，支持键盘 ↑↓ 导航、↵ 确认、esc 关闭，按当前标签搜各自范围：
//   组件 → 全库组件（点选进单组件页）
//   页面 → 页面清单（点选切到那页）
//   架构 → 子系统（点选右栏看详情）

import { computed, effect, keymap, signal, Text, View, type Signal } from "nsh";
import { Button, Dialog, Input } from "nsh/base";
import { color, space, text } from "../../../shared/components/src/kit/tokens";
import { ScrollShadow } from "../../../shared/components/src/kit/kit-controls";
import { FOCUS_RING, MOTION_FEEDBACK, MOTION_REVEAL } from "../../../shared/components/src/kit/motion";
import { Icons, type IconsName } from "../../../shared/components/src/Icons";
import { CATEGORY_NAV, type NavGroup, type NavItem } from "./nav";
import { PAGES } from "./screens";
import { ARCH_GROUPS } from "./Architecture";
import type { GalleryTab } from "./TitleBar";

export interface SearchPanelProps {
	open: Signal<boolean>;
	tab: () => GalleryTab;
	onClose: () => void;
	onPickComponent: (id: string) => void;
	onPickPage: (id: string) => void;
	onPickArch: (id: string) => void;
}

/** 拍平分类树（含子项）。 */
function flattenNav(group: NavGroup): NavItem[] {
	const out: NavItem[] = [];
	const walk = (list: NavItem[]) => {
		for (const item of list) {
			out.push(item);
			if (item.children) walk(item.children);
		}
	};
	walk(group.items);
	return out;
}

const COMPONENT_NAV: { item: NavItem; group: string }[] = CATEGORY_NAV
	.filter((group) => group.section === "components")
	.flatMap((group) => flattenNav(group).map((item) => ({ item, group: group.title })));

const CARD_NAV: { item: NavItem; group: string }[] = CATEGORY_NAV
	.filter((group) => group.section === "cards")
	.flatMap((group) => flattenNav(group).map((item) => ({ item, group: group.title })));

const PLACEHOLDER: Record<GalleryTab, string> = {
	components: "搜索全部组件…",
	cards: "搜索全部卡片…",
	pages: "搜索页面…",
	architecture: "搜索子系统…",
};

interface SearchRow {
	key: string;
	label: string;
	subtitle: string;
	category: string;
	icon: IconsName;
	pick: () => void;
}

export function SearchPanel(props: SearchPanelProps) {
	const query = signal("");
	const highlight = signal(0);
	const pointer = signal(-1);
	const selected = () => (pointer() >= 0 ? pointer() : highlight());

	// 每次打开清词与选中索引；读 open 建立追踪。
	effect(() => {
		if (props.open()) {
			query.set("");
			highlight.set(0);
			pointer.set(-1);
		}
	});

	const results = computed<SearchRow[]>(() => {
		// 面板关闭时短路，避免后台保留与反复构建 30 项带 Canvas 图标的结果行。
		if (!props.open()) return [];
		const q = query().trim().toLowerCase();
		const hit = (value: string) => q === "" || value.toLowerCase().includes(q);
		const tab = props.tab();
		if (tab === "components" || tab === "cards") {
			const list = tab === "cards" ? CARD_NAV : COMPONENT_NAV;
			return list
				.filter(({ item, group }) => hit(item.label) || hit(item.id) || hit(group))
				.slice(0, 30)
				.map(({ item, group }) => ({
					key: `${tab}:${item.id}`,
					label: item.label,
					subtitle: item.id,
					category: group,
					icon: tab === "cards" ? "layers" : "component",
					pick: () => props.onPickComponent(item.id),
				}));
		}
		if (tab === "pages") {
			return PAGES.filter((page) => hit(page.label)).map((page) => ({
				key: `page:${page.id}`,
				label: page.label,
				subtitle: page.ready ? "shared/ui 真组件预览" : "待接（要会话管线状态）",
				category: "页面",
				icon: "layers",
				pick: () => props.onPickPage(page.id),
			}));
		}
		return ARCH_GROUPS.flatMap((group) => group.nodes)
			.filter((node) => hit(node.title) || hit(node.path))
			.map((node) => ({
				key: `arch:${node.id}`,
				label: node.title,
				subtitle: node.path,
				category: "架构",
				icon: "box",
				pick: () => props.onPickArch(node.id),
			}));
	});

	const runRow = (row: SearchRow) => {
		row.pick();
		props.onClose();
	};

	keymap.bind("up", () => {
		if (!props.open()) return;
		pointer.set(-1);
		highlight.update((i) => Math.max(0, i - 1));
	});
	keymap.bind("down", () => {
		if (!props.open()) return;
		pointer.set(-1);
		const max = Math.max(0, results().length - 1);
		highlight.update((i) => Math.min(max, i + 1));
	});
	keymap.bind("enter", () => {
		if (!props.open()) return;
		const rows = results();
		const picked = rows[Math.min(selected(), Math.max(0, rows.length - 1))];
		if (picked) runRow(picked);
	});

	return (
		<Dialog
			open={props.open()}
			animation="fade"
			onOpenChange={(next) => {
				if (!next) props.onClose();
			}}
			backdropStyle={{ backgroundColor: "rgba(0,0,0,0.35)" }}
			style={{
				width: 600,
				maxWidth: "92%",
				marginTop: 80,
				alignSelf: "center",
				backgroundColor: color.popover,
				borderRadius: 20,
				boxShadow: "0 24px 64px -16px rgba(0,0,0,0.35), 0 0 0 1px rgba(0,0,0,0.06)",
				overflow: "hidden",
			}}
		>
			<If when={props.open()}>
			{/* 顶部搜索栏 */}
			<View
				style={{
					flexDirection: "row",
					alignItems: "center",
					gap: 12,
					paddingHorizontal: 16,
					paddingVertical: 14,
					borderBottomWidth: 1,
					borderBottomColor: color.border,
				}}
			>
				<Icons name="search" size={18} color={color.mutedForeground} />
				<Input
					value={query()}
					onChange={({ value }: { value: string }) => {
						query.set(value);
						highlight.set(0);
						pointer.set(-1);
					}}
					placeholder={PLACEHOLDER[props.tab()]}
					accessibilityLabel="搜索框"
					autoFocus
					style={{
						flex: 1,
						height: 28,
						fontSize: 15,
						color: color.foreground,
					}}
				/>
				<View
					style={{
						paddingHorizontal: 6,
						paddingVertical: 2,
						borderRadius: 6,
						backgroundColor: color.accent,
					}}
				>
					<Text style={{ fontSize: 11, fontWeight: "500", color: color.mutedForeground }}>esc</Text>
				</View>
			</View>

			{/* 结果清单 */}
			<ScrollShadow height={380} contentStyle={{ padding: 8, gap: 4 }}>
				<If when={results().length === 0}>
					<View style={{ paddingVertical: 40, alignItems: "center", gap: 8 }}>
						<Icons name="search" size={24} color={color.iconMuted} />
						<Text style={{ fontSize: text.sm.size, color: color.mutedForeground }}>
							没有匹配项
						</Text>
					</View>
				</If>
				<Each of={results()} key={(row) => row.key}>
					{(row, index) => {
						const isHighlighted = () => selected() === index();
						return (
							<View
								onMouseEnter={() => pointer.set(index())}
								onMouseLeave={() => pointer.set(-1)}
							>
								<Button
									onPress={() => runRow(row())}
									accessibilityLabel={`搜索 ${row().label}`}
									style={{
										flexDirection: "row",
										alignItems: "center",
										gap: 12,
										paddingHorizontal: 12,
										paddingVertical: 10,
										borderRadius: 14,
										backgroundColor: isHighlighted() ? color.rowActive : "transparent",
										...MOTION_FEEDBACK,
									}}
									hoverStyle={{ backgroundColor: color.rowActive }}
									activeStyle={{ backgroundColor: color.accent, transform: [{ scale: 0.99 }] }}
									focusStyle={{ boxShadow: FOCUS_RING }}
								>
									<View
										style={{
											width: 30,
											height: 30,
											borderRadius: 8,
											backgroundColor: color.accent,
											alignItems: "center",
											justifyContent: "center",
										}}
									>
										<Icons name={row().icon} size={15} color={color.secondaryForeground} />
									</View>
									<View style={{ flex: 1, minWidth: 0 }}>
										<Text style={{ numberOfLines: 1, fontSize: 14, fontWeight: "500", color: color.foreground }}>
											{row().label}
										</Text>
										<Text style={{ numberOfLines: 1, marginTop: 2, fontSize: 12, color: color.mutedForeground }}>
											{row().subtitle}
										</Text>
									</View>
									<View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
										<View
											style={{
												paddingHorizontal: 6,
												paddingVertical: 2,
												borderRadius: 6,
												backgroundColor: color.accent,
											}}
										>
											<Text style={{ fontSize: 11, color: color.mutedForeground }}>
												{row().category}
											</Text>
										</View>
										<Text style={[MOTION_REVEAL, { opacity: isHighlighted() ? 1 : 0, fontSize: 12, color: color.mutedForeground, fontWeight: "500" }]}>
											↵
										</Text>
									</View>
								</Button>
							</View>
						);
					}}
				</Each>
			</ScrollShadow>

			{/* 底部按键提示 */}
			<View
				style={{
					flexDirection: "row",
					alignItems: "center",
					justifyContent: "space-between",
					paddingHorizontal: 16,
					paddingVertical: 10,
					borderTopWidth: 1,
					borderTopColor: color.border,
					backgroundColor: color.card,
				}}
			>
				<View style={{ flexDirection: "row", alignItems: "center", gap: 14 }}>
					<View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
						<Text style={{ fontSize: 11.5, color: color.secondaryForeground }}>↑↓</Text>
						<Text style={{ fontSize: 11.5, color: color.mutedForeground }}>导航</Text>
					</View>
					<View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
						<Text style={{ fontSize: 11.5, color: color.secondaryForeground }}>↵</Text>
						<Text style={{ fontSize: 11.5, color: color.mutedForeground }}>打开</Text>
					</View>
					<View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
						<Text style={{ fontSize: 11.5, color: color.secondaryForeground }}>esc</Text>
						<Text style={{ fontSize: 11.5, color: color.mutedForeground }}>关闭</Text>
					</View>
				</View>
				<Text style={{ fontSize: 11.5, color: color.mutedForeground }}>
					{`${results().length} 项结果`}
				</Text>
			</View>
			</If>
		</Dialog>
	);
}
