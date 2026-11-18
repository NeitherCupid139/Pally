// 顶栏搜索面板 —— KitPopover 承载，按当前标签搜各自的范围（人工指示
// 2026-11-18：搜索钮住顶栏，面板跟着标签走，不混搜）：
//   组件 → 全库组件（点选进单组件页，与图层搜索同一份匹配口径）
//   页面 → 页面清单（点选切到那页）
//   架构 → 子系统（点选右栏看详情）
// 锚点是顶栏的搜索钮；⌘K 也能开（App.tsx 绑定）。

import { effect, signal, Scroll, Text, View, type Signal, type ViewRef } from "nsh";
import { Input } from "nsh/base";
import { color, radius, space, text } from "../../../shared/components/src/kit/tokens";
import { KitPopover } from "../../../shared/components/src/kit/kit";
import { CATEGORY_NAV, type NavGroup, type NavItem } from "./nav";
import { PAGES } from "./screens";
import { ARCH_GROUPS } from "./Architecture";
import type { GalleryTab } from "./TitleBar";

export interface SearchPanelProps {
	open: Signal<boolean>;
	/** 顶栏搜索钮的锚点（KitPopover 据此定位）。 */
	anchor: Signal<ViewRef | null>;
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

const ALL_NAV: { item: NavItem; group: string }[] = CATEGORY_NAV.flatMap((group) =>
	flattenNav(group).map((item) => ({ item, group: group.title })),
);

const PLACEHOLDER: Record<GalleryTab, string> = {
	components: "搜索全部组件…",
	pages: "搜索页面…",
	architecture: "搜索子系统…",
};

export function SearchPanel(props: SearchPanelProps) {
	const query = signal("");
	// 每次打开都清词重搜；读 open 建立追踪。
	effect(() => {
		if (props.open()) query.set("");
	});
	const hit = (text: string) => text.toLowerCase().includes(query().trim().toLowerCase());

	// 各标签自己的范围（读 props.tab() 建立追踪，切标签即换清单）。
	const results = (): { label: string; subtitle: string; pick: () => void }[] => {
		const tab = props.tab();
		if (tab === "components") {
			return ALL_NAV.filter(({ item }) => hit(item.label) || hit(item.id))
				.slice(0, 20)
				.map(({ item, group }) => ({
					label: item.label,
					subtitle: `${group} · ${item.id}`,
					pick: () => props.onPickComponent(item.id),
				}));
		}
		if (tab === "pages") {
			return PAGES.filter((page) => hit(page.label)).map((page) => ({
				label: page.label,
				subtitle: page.ready ? "shared/ui 页面" : "待接（要会话管线状态）",
				pick: () => props.onPickPage(page.id),
			}));
		}
		return ARCH_GROUPS.flatMap((group) => group.nodes)
			.filter((node) => hit(node.title) || hit(node.path))
			.map((node) => ({
				label: node.title,
				subtitle: node.path,
				pick: () => props.onPickArch(node.id),
			}));
	};

	return (
		<KitPopover
			open={() => props.open()}
			anchor={() => props.anchor()}
			width={400}
			onClose={props.onClose}
			style={{
				borderRadius: 12,
				backgroundColor: color.popover,
				borderWidth: 1,
				borderColor: color.border,
				boxShadow: "0 16px 40px -12px rgba(0,0,0,0.25)",
				padding: space.x1_5,
				gap: space.x1_5,
			}}
		>
			<Input
				value={query()}
				onChange={({ value }) => query.set(value)}
				placeholder={PLACEHOLDER[props.tab()]}
				accessibilityLabel="搜索框"
				autoFocus
				style={{ height: 30, fontSize: text.sm.size, color: color.foreground }}
			/>
			<Scroll style={{ maxHeight: 320 }} contentStyle={{ gap: 1 }}>
				<If when={results().length === 0}>
					<Text style={{ fontSize: text.sm.size, color: color.mutedForeground, padding: space.x2 }}>
						没有匹配项
					</Text>
				</If>
				{results().map((row) => (
					<View
						onPress={() => {
							row.pick();
							props.onClose();
						}}
						role="button"
						accessibilityLabel={`搜索 ${row.label}`}
						style={{
							flexDirection: "row",
							alignItems: "center",
							gap: space.x2,
							paddingHorizontal: space.x2,
							paddingVertical: 7,
							borderRadius: radius.md,
						}}
						hoverStyle={{ backgroundColor: color.rowActive }}
					>
						<View style={{ flex: 1, minWidth: 0, gap: 1 }}>
							<Text style={{ fontSize: text.sm.size, fontWeight: "500", color: color.foreground, numberOfLines: 1 }}>
								{row.label}
							</Text>
							<Text style={{ fontSize: 10.5, color: color.mutedForeground, numberOfLines: 1 }}>
								{row.subtitle}
							</Text>
						</View>
					</View>
				))}
			</Scroll>
		</KitPopover>
	);
}
