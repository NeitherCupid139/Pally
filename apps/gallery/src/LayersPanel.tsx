// 左栏 —— Figma 的「页面 + 图层」面板。
//
// 上段：页面列表（= 组件分类，`CATEGORY_NAV` 的全部组），当前页高亮。
// 下段：当前页的图层清单，带搜索过滤；注册了属性编辑的条目挂一个小滑杆
// 标记。点行 = 选中 + 让画布居中该帧；选中高亮与画布双向同步。

import { Scroll, Text, View, signal } from "nsh";
import { Button, Input as BaseInput } from "nsh/base";
import { color, radius, space, text } from "../../../shared/components/src/kit/tokens";
import { Icons } from "../../../shared/components/src/Icons";
import { Input } from "../../../shared/components/src/kit/kit-forms";
import { CATEGORY_NAV, type NavGroup, type NavItem } from "./nav";
import { playgroundOf } from "./playground";

export interface LayersPanelProps {
	/** 当前页（分类组）。 */
	page: () => NavGroup;
	/** 切页（App 负责连同选中态一起处理）。 */
	onPage: (title: string) => void;
	/** 当前选中的组件 id 集合（框选可多选）。 */
	selected: () => string[];
	/** 选中组件（组件标签下 App 会发画布定位请求）。 */
	onSelect: (id: string) => void;
}

/** 图层搜索词（面板自己持有，翻页保留）。 */
const query = signal("");

function LayerRow(props: { item: NavItem; depth: number; selected: () => string[]; onSelect: (id: string) => void }) {
	const active = () => props.selected().includes(props.item.id);
	const editable = playgroundOf(props.item.id) !== undefined;
	return (
		<Button
			onPress={() => props.onSelect(props.item.id)}
			accessibilityLabel={`图层 ${props.item.label}`}
			style={{
				flexDirection: "row",
				alignItems: "center",
				gap: space.x2,
				paddingLeft: space.x2 + props.depth * 14,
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
	);
}

export function LayersPanel(props: LayersPanelProps) {
	const items = () => {
		const out: { item: NavItem; depth: number }[] = [];
		const walk = (list: NavItem[], depth: number) => {
			for (const item of list) {
				out.push({ item, depth });
				if (item.children) walk(item.children, depth + 1);
			}
		};
		walk(props.page().items, 0);
		const q = query().trim().toLowerCase();
		return q
			? out.filter((row) => row.item.label.toLowerCase().includes(q) || row.item.id.toLowerCase().includes(q))
			: out;
	};

	return (
		<View style={{ width: 240, flexShrink: 0, backgroundColor: color.card, borderRightWidth: 1, borderColor: color.border }}>
			{/* 页面段 */}
			<View style={{ paddingHorizontal: space.x2, paddingTop: space.x3, paddingBottom: space.x1_5 }}>
				<Text style={{ fontSize: 11, fontWeight: "600", letterSpacing: 0.5, color: color.mutedForeground }}>页面</Text>
			</View>
			<Scroll style={{ maxHeight: 300, flexShrink: 0 }} contentStyle={{ paddingHorizontal: space.x2, gap: 1 }}>
				{CATEGORY_NAV.map((group) => {
					const active = () => props.page().title === group.title;
					return (
						<Button
							onPress={() => props.onPage(group.title)}
							accessibilityLabel={`页面 ${group.title}`}
							style={{
								flexDirection: "row",
								alignItems: "center",
								gap: space.x2,
								paddingHorizontal: space.x2,
								paddingVertical: 5,
								borderRadius: radius.md,
								backgroundColor: active() ? color.rowActive : "transparent",
							}}
							hoverStyle={{ backgroundColor: active() ? color.rowActive : color.accent }}
						>
							<Icons name="layers" size={13} color={active() ? color.foreground : color.iconMuted} />
							<Text
								style={{
									flex: 1,
									fontSize: text.sm.size,
									fontWeight: active() ? "600" : "400",
									color: active() ? color.foreground : color.secondaryForeground,
									numberOfLines: 1,
								}}
							>
								{group.title}
							</Text>
							<Text style={{ fontSize: 10, color: color.mutedForeground }}>{String(group.items.length)}</Text>
						</Button>
					);
				})}
			</Scroll>

			{/* 图层段 */}
			<View style={{ paddingHorizontal: space.x2, paddingTop: space.x3, paddingBottom: space.x1_5 }}>
				<Text style={{ fontSize: 11, fontWeight: "600", letterSpacing: 0.5, color: color.mutedForeground }}>图层</Text>
			</View>
			<View style={{ paddingHorizontal: space.x2, paddingBottom: space.x1_5 }}>
				<BaseInput
					value={query()}
					onChange={({ value }) => query.set(value)}
					placeholder="筛选组件…"
					accessibilityLabel="筛选组件"
					style={{ height: 28, fontSize: text.sm.size, color: color.foreground }}
				/>
			</View>
			<Scroll style={{ flex: 1, minHeight: 0 }} contentStyle={{ paddingHorizontal: space.x2, paddingBottom: space.x3, gap: 1 }}>
				<If when={query().trim().length > 0}>
					<Text style={{ fontSize: 10, color: color.mutedForeground, paddingLeft: space.x2 }}>{`筛选到 ${items().length} 项`}</Text>
				</If>
				<Each of={items()} key={(row) => row.item.id}>
					{(row) => (
						<LayerRow item={row().item} depth={row().depth} selected={props.selected} onSelect={props.onSelect} />
					)}
				</Each>
				<If when={items().length === 0}>
					<Text style={{ fontSize: text.sm.size, color: color.mutedForeground, padding: space.x2 }}>
						没有匹配的组件
					</Text>
				</If>
			</Scroll>
		</View>
	);
}
