// 卡片尺寸与画廊双尺寸展示工具：
//   - small:  300 × 300（1:1）
//   - medium: 600 × 300（2:1）
// 画廊卡片页默认同屏展示 small 与 medium 两个实例。

import { Text, View, signal, type JSX } from "nsh";
import { T } from "../../../shared/components/src/kit/kit";
import { type WidgetSize } from "../../../shared/components/src/kit/kit-widget";
import { CATEGORY_NAV } from "./nav";

/** 卡片示例形态口径（兼容旧版 `"s" | "m"` 与新版 `"small" | "medium"`）。 */
export type CardSize = "s" | "m";

/** 三端档位（保留兼容导出）。 */
export type DeviceSize = "mobile" | "tablet" | "desktop";

export const DEVICE_SIZE_SPEC: Record<
	DeviceSize,
	{ label: string; width: number; card: CardSize }
> = {
	mobile: { label: "移动端", width: 402, card: "m" },
	tablet: { label: "平板", width: 567, card: "s" },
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

/** 画廊双尺寸展示容器：同屏展示 small（300×300）与 medium（600×300）。 */
export function CardSizes(props: {
	render: (size: WidgetSize) => JSX.Element;
	/** 可选分组标题（用于多方案并排页）。 */
	title?: string;
}) {
	return (
		<View style={{ gap: 10 }}>
			<If when={!!props.title}>
				<Text style={{ fontSize: 12, fontWeight: "600", letterSpacing: 0.4, color: T.foreground }}>
					{props.title}
				</Text>
			</If>
			<View style={{ flexDirection: "row", flexWrap: "wrap", gap: 24, alignItems: "flex-start" }}>
				<View style={{ gap: 8 }}>
					<Text style={{ fontSize: 11, fontWeight: "600", letterSpacing: 0.6, color: T.muted }}>
						Small · 300 × 300
					</Text>
					{props.render("small")}
				</View>
				<View style={{ gap: 8 }}>
					<Text style={{ fontSize: 11, fontWeight: "600", letterSpacing: 0.6, color: T.muted }}>
						Medium · 600 × 300
					</Text>
					{props.render("medium")}
				</View>
			</View>
		</View>
	);
}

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

export function isCardPage(id: string): boolean {
	return CARD_PAGES.has(id);
}
