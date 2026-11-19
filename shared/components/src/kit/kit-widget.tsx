// 统一卡片尺寸契约（Apple Widget 风格）：
//   - small:  300 × 300（1:1 正方形）
//   - medium: 600 × 300（2:1 横向双倍宽，等高）
//
// 所有卡片组件统一接受 `size?: WidgetSize`（兼容旧版 `"s" | "m"`），默认 `"small"`。

import type { ViewStyle } from "nsh";

/** 卡片标准尺寸档位。 */
export type WidgetSize = "small" | "medium";

/** 兼容旧版 `"s" | "m"` 的尺寸入参。 */
export type WidgetSizeInput = WidgetSize | "s" | "m";

/** 两档标准像素规格。 */
export const WIDGET_SIZE: Record<WidgetSize, { width: number; height: number }> = {
	small: { width: 300, height: 300 },
	medium: { width: 600, height: 300 },
};

/** 归一化尺寸入参，缺省返回 `"small"`。 */
export function normalizeWidgetSize(size?: WidgetSizeInput): WidgetSize {
	if (size === "medium" || size === "m") return "medium";
	return "small";
}

/** 是否为 medium（2:1 横向宽卡）。 */
export function isMediumWidget(size?: WidgetSizeInput): boolean {
	return normalizeWidgetSize(size) === "medium";
}

/** 返回卡片根容器的标准宽高样式（`small` 300×300 / `medium` 600×300）。 */
export function widgetFrameStyle(size?: WidgetSizeInput, widthOverride?: number): ViewStyle {
	const dim = WIDGET_SIZE[normalizeWidgetSize(size)];
	return {
		width: widthOverride ?? dim.width,
		height: dim.height,
		maxWidth: "100%",
		overflow: "hidden",
	};
}
