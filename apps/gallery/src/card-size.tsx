// 卡片展示容器：统一按单一标准尺寸渲染卡片，不再提供 small / medium 双尺寸切换。

import { Text, View, signal, type JSX } from "nsh";
import { T } from "../../../shared/components/src/kit/kit";
import { type WidgetSize } from "../../../shared/components/src/kit/kit-widget";
import { CATEGORY_NAV } from "./nav";

/** 卡片示例形态口径（保留兼容导出）。 */
export type CardSize = "s" | "m";

/** 三端档位（保留兼容导出）。 */
export type DeviceSize = "mobile" | "tablet" | "desktop";

export const DEVICE_SIZE_SPEC: Record<
	DeviceSize,
	{ label: string; width: number; card: CardSize }
> = {
	mobile: { label: "移动端", width: 402, card: "m" },
	tablet: { label: "平板", width: 567, card: "m" },
	desktop: { label: "电脑", width: 760, card: "m" },
};

export const DEVICE_SIZE_ORDER: DeviceSize[] = ["mobile", "tablet", "desktop"];

const deviceSize = signal<DeviceSize>("desktop");

export function galleryCardSize(): CardSize {
	return DEVICE_SIZE_SPEC[deviceSize()].card;
}

export function galleryDeviceSize(): DeviceSize {
	return deviceSize();
}

export function setDeviceSize(size: DeviceSize): void {
	deviceSize.set(size);
}

export function cardSlotWidth(size: DeviceSize): number {
	return DEVICE_SIZE_SPEC[size].width;
}

/** 卡片网格规格（列 × 行）。 */
export interface CardGridSize {
	cols: number;
	rows: number;
}

/** 固定网格的卡片：这些卡片在画廊里按 75pt 单元格吸附到网格上。 */
const FIXED_GRID: Record<string, CardGridSize> = {
	"create-assistant-card": { cols: 8, rows: 4 },
	"connect-apps-card": { cols: 8, rows: 4 },
	"login-card": { cols: 6, rows: 8 },
};

/** 网格卡当前预览的规格（由 GridCardDemo 的规格切换驱动）。 */
const gridCardSpan = signal<CardGridSize>({ cols: 8, rows: 4 });

/** 桌面小组件当前预览尺寸（4×4 或 8×4，由各小组件页顶部的尺寸切换胶囊驱动）。 */
const widgetPreviewSize = signal<WidgetSize>("small");

export function currentWidgetPreviewSize(): WidgetSize {
	return widgetPreviewSize();
}

export function setWidgetPreviewSize(next: WidgetSize): void {
	widgetPreviewSize.set(next);
}

export function currentGridCardSpan(): CardGridSize {
	return gridCardSpan();
}

export function setGridCardSpan(next: CardGridSize): void {
	gridCardSpan.set(next);
}

/** 卡片页的网格尺寸；不在网格上的卡片返回 null。 */
export function cardGridSize(id: string): CardGridSize | null {
	if (id === "grid-card") return gridCardSpan();
	if (id.startsWith("widget-") && id !== "widget-wall") {
		return widgetPreviewSize() === "medium" ? { cols: 8, rows: 4 } : { cols: 4, rows: 4 };
	}
	return FIXED_GRID[id] ?? null;
}

/** 画廊单卡展示容器：统一渲染标准尺寸，不再并排展示 Small / Medium 两档。
 *  medium = 600×300 = 8×4 格；盒数显示在右栏检查器里。 */
export function CardSizes(props: {
	render: (size: WidgetSize) => JSX.Element;
	/** 可选分组标题（用于多方案并排页）。 */
	title?: string;
}) {
	return (
		<View style={{ gap: 10, alignItems: "flex-start" }}>
			<If when={!!props.title}>
				<Text style={{ fontSize: 12, fontWeight: "600", letterSpacing: 0.4, color: T.foreground }}>
					{props.title}
				</Text>
			</If>
			{props.render("medium")}
		</View>
	);
}

const CARD_PAGES: ReadonlySet<string> = new Set([
	...CATEGORY_NAV.filter((group) => group.section === "cards")
		.flatMap((group) => group.items.map((item) => item.id)),
	"agent-screen",
]);

export function isCardPage(id: string): boolean {
	return CARD_PAGES.has(id);
}
