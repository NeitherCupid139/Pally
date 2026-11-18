// 卡片页的规格预览：小 2×2 / 中 4×2（人工指示 2026-11-17；4×4 按同批指示去掉）。
//
// 规格只约束**宽度**：按 4 列网格，格子宽 =（实测栏宽 − 3 道 12pt 缝）/ 4，
// 卡槽宽 = 列跨 × 格子 + 各自的缝。高度交给卡片自己——2×2 / 4×2 的差别是
// 「半宽 / 整宽」，卡片在这两档里重排自己（`TodoCard` / `CountdownCard` 的
// `size`），画廊不再画底板、描边，也不裁内容（示例区本来就不套背景卡）。
//
// 所有卡片页共用同一个档位信号：翻页回来还是上次选的那一档。

import { Text, View, signal, type JSX } from "nsh";
import { color, space, text } from "../../../shared/components/src/kit/tokens";
import { CATEGORY_NAV } from "./nav";
import { UIButton } from "./ui";

export type CardSize = "s" | "m";

/** 网格列数与缝宽（规格以它为基准）。 */
export const GRID_COLUMNS = 4;
export const GRID_GAP = 12;

export const CARD_SIZE_SPEC: Record<
	CardSize,
	{ label: string; spec: string; cols: number; hint: string }
> = {
	s: { label: "小", spec: "2×2", cols: 2, hint: "最常见，适合显示单一信息" },
	m: { label: "中", spec: "4×2", cols: 4, hint: "横向长方形，适合显示更多内容" },
};

/** 切换顺序（小 → 中）。 */
export const CARD_SIZE_ORDER: CardSize[] = ["s", "m"];

/** 当前档位：卡片页共用，翻页保留。 */
const cardSize = signal<CardSize>("m");

/** 示例里拿当前档位用（卡片把自己的 `size` 设成它，就会按规格重排）。 */
export function galleryCardSize(): CardSize {
	return cardSize();
}

/** 拿规格的页面：侧栏五个「卡片 · …」分组里的全部条目，加上数据展示里
 *  同样走消息卡围栏的富卡。Mermaid 图表除外——它是按源码画的图，不是内容卡。 */
const CARD_PAGES: ReadonlySet<string> = new Set([
	...CATEGORY_NAV.filter((group) => group.title.startsWith("卡片 ·"))
		.flatMap((group) => group.items.map((item) => item.id))
		.filter((id) => id !== "mermaid-diagram"),
	"stock-card",
	"heart-rate-card",
	"event-card",
	"calendar-day-card",
	"boarding-pass",
	"japanese-receipt",
	"mail-card",
	"parcel-card",
	"cart-card",
	"recommendation-card",
	"ask-card",
	"agent-screen",
]);

/** 这一页是不是有规格的卡片页。 */
export function isCardPage(id: string): boolean {
	return CARD_PAGES.has(id);
}

/** 卡片示例的规格条 + 宽度约束；非卡片页原样透传。 */
export function CardSizeStage(props: { id: () => string; children: JSX.Element | null }) {
	const stageWidth = signal(0);
	const spec = () => CARD_SIZE_SPEC[cardSize()];
	const cell = () => {
		const width = stageWidth();
		return width > 0 ? (width - GRID_GAP * (GRID_COLUMNS - 1)) / GRID_COLUMNS : 0;
	};
	const slotWidth = () =>
		cell() > 0 ? cell() * spec().cols + GRID_GAP * (spec().cols - 1) : undefined;

	return (
		<If when={isCardPage(props.id())} else={props.children}>
			<View
				onLayout={({ bounds }) => stageWidth.set(bounds.size.width)}
				style={{ gap: space.x2 }}
			>
				<View
					style={{
						flexDirection: "row",
						flexWrap: "wrap",
						alignItems: "center",
						gap: space.x2,
					}}
				>
					<Each of={CARD_SIZE_ORDER} key={(size) => size}>
						{(size) => (
							<UIButton
								size="sm"
								tone={cardSize() === size() ? "primary" : "outline"}
								label={`${CARD_SIZE_SPEC[size()].label} ${CARD_SIZE_SPEC[size()].spec}`}
								selected={cardSize() === size()}
								onPress={() => cardSize.set(size())}
							/>
						)}
					</Each>
					<Text style={{ fontSize: text.xs.size, color: color.mutedForeground }}>
						{spec().hint}
					</Text>
				</View>
				{/* 只约束宽度：卡片自己决定高度与内部排布 */}
				<View style={{ width: slotWidth(), alignSelf: "flex-start", minWidth: 0 }}>
					{props.children}
				</View>
			</View>
		</If>
	);
}
