// 顶栏 —— 页面切换、⌘K、卡片规格档、缩放控制。
//
// 缩放：− / 百分比（点按回 100%）/ + / 适配。放大缩小的锚点取画布中心
// （窗口尺寸减两栏与顶栏的余量），逻辑在 App 里，这里只发意图。

import { Button } from "nsh/base";
import { Text, View, type Signal } from "nsh";
import { color, radius, space, text } from "../../../shared/components/src/kit/tokens";
import { Icons } from "../../../shared/components/src/Icons";
import { Select, type SelectSection } from "../../../shared/components/src/kit/kit-forms";
import { CATEGORY_NAV, type NavGroup, type NavItem } from "./nav";
import { CARD_SIZE_ORDER, CARD_SIZE_SPEC, galleryCardSize, setCardSize, isCardPage } from "./card-size";
import { zoomPercent, type CanvasTool, type Viewport } from "./Canvas";
import { UIButton } from "./ui";

export interface ToolbarProps {
	page: () => NavGroup;
	onPage: (title: string) => void;
	onSearch: () => void;
	/** 当前画布工具与切换（选中 / 抓手）。 */
	tool: () => CanvasTool;
	onTool: (tool: CanvasTool) => void;
	viewport: Signal<Viewport>;
	/** 缩放意图（App 以画布中心为锚执行）。 */
	onZoom: (factor: number) => void;
	onFit: () => void;
}

const PAGE_SECTIONS: SelectSection[] = [
	{ kind: "section", items: CATEGORY_NAV.map((group) => ({ id: group.title, label: group.title })) },
];

/** 当前页里有没有规格卡帧（有才给档位切换）。 */
function hasCardFrames(items: NavItem[]): boolean {
	return items.some((item) => isCardPage(item.id) || (item.children ? hasCardFrames(item.children) : false));
}

export function Toolbar(props: ToolbarProps) {
	const tierWidth = 52;
	return (
		<View
			style={{
				height: 48,
				flexShrink: 0,
				flexDirection: "row",
				alignItems: "center",
				gap: space.x2,
				paddingHorizontal: space.x3,
				backgroundColor: color.card,
				borderBottomWidth: 1,
				borderColor: color.border,
			}}
		>
			{/* 工具：选中 / 抓手（Figma 的 V / H） */}
			<View style={{ flexDirection: "row", alignItems: "center", gap: space.x1 }}>
				<Button
					onPress={() => props.onTool("select")}
					accessibilityLabel="选中工具"
					selected={props.tool() === "select"}
					style={{
						width: 30,
						height: 30,
						alignItems: "center",
						justifyContent: "center",
						borderRadius: radius.md,
						backgroundColor: props.tool() === "select" ? color.rowActive : "transparent",
						borderWidth: 1,
						borderColor: props.tool() === "select" ? "rgba(13,153,255,0.6)" : "transparent",
					}}
					hoverStyle={{ backgroundColor: color.accent }}
				>
					<Icons name="mouse-pointer-2" size={16} color={props.tool() === "select" ? color.foreground : color.iconMuted} />
				</Button>
				<Button
					onPress={() => props.onTool("hand")}
					accessibilityLabel="抓手工具"
					selected={props.tool() === "hand"}
					style={{
						width: 30,
						height: 30,
						alignItems: "center",
						justifyContent: "center",
						borderRadius: radius.md,
						backgroundColor: props.tool() === "hand" ? color.rowActive : "transparent",
						borderWidth: 1,
						borderColor: props.tool() === "hand" ? "rgba(13,153,255,0.6)" : "transparent",
					}}
					hoverStyle={{ backgroundColor: color.accent }}
				>
					<Icons name="hand" size={16} color={props.tool() === "hand" ? color.foreground : color.iconMuted} />
				</Button>
			</View>

			<Select
				sections={PAGE_SECTIONS}
				selected={() => new Set([props.page().title])}
				onToggle={(title) => props.onPage(title)}
				width={190}
				panelWidth={220}
				align="start"
			/>
			<UIButton
				tone="outline"
				icon="search"
				label="搜索"
				accessibilityLabel="搜索组件（⌘K）"
				onPress={() => props.onSearch()}
			/>

			<View style={{ flex: 1 }} />

			{/* 卡片规格档：只有卡片页给 */}
			<If when={hasCardFrames(props.page().items)}>
				<View style={{ flexDirection: "row", alignItems: "center", gap: space.x1_5 }}>
					{CARD_SIZE_ORDER.map((size) => (
						<UIButton
							size="sm"
							tone={galleryCardSize() === size ? "primary" : "outline"}
							label={`${CARD_SIZE_SPEC[size].label} ${CARD_SIZE_SPEC[size].spec}`}
							selected={galleryCardSize() === size}
							onPress={() => setCardSize(size)}
						/>
					))}
				</View>
			</If>

			{/* 缩放簇 */}
			<View style={{ flexDirection: "row", alignItems: "center", gap: space.x1 }}>
				<Button
					onPress={() => props.onZoom(0.9)}
					accessibilityLabel="缩小"
					style={{ width: 28, height: 28, alignItems: "center", justifyContent: "center", borderRadius: radius.md }}
					hoverStyle={{ backgroundColor: color.accent }}
				>
					<Icons name="minus" size={15} color={color.icon} />
				</Button>
				<Button
					onPress={() => props.onZoom(1 / props.viewport().scale)}
					accessibilityLabel={`缩放 ${String(zoomPercent(props.viewport()))}%，点按回到 100%`}
					style={{ width: tierWidth, height: 24, alignItems: "center", justifyContent: "center", borderRadius: radius.sm }}
					hoverStyle={{ backgroundColor: color.accent }}
				>
					<Text style={{ fontSize: text.xs.size, fontWeight: "600", color: color.secondaryForeground }}>
						{`${String(zoomPercent(props.viewport()))}%`}
					</Text>
				</Button>
				<Button
					onPress={() => props.onZoom(1.1)}
					accessibilityLabel="放大"
					style={{ width: 28, height: 28, alignItems: "center", justifyContent: "center", borderRadius: radius.md }}
					hoverStyle={{ backgroundColor: color.accent }}
				>
					<Icons name="plus" size={15} color={color.icon} />
				</Button>
				<Button
					onPress={() => props.onFit()}
					accessibilityLabel="适配页面"
					style={{ width: 28, height: 28, alignItems: "center", justifyContent: "center", borderRadius: radius.md }}
					hoverStyle={{ backgroundColor: color.accent }}
				>
					<Icons name="maximize-2" size={15} color={color.icon} />
				</Button>
			</View>
		</View>
	);
}
