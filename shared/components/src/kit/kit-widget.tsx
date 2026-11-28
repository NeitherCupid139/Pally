// 统一卡片尺寸契约（Apple Widget 风格）：
//   - small:  300 × 300（1:1 正方形）
//   - medium: 600 × 300（2:1 横向双倍宽，等高）
//
// 所有卡片组件统一接受 `size?: WidgetSize`（兼容旧版 `"s" | "m"`），默认 `"small"`。

import { colorScheme, type TextStyle, type ViewStyle } from "nsh";
import { T } from "./kit";

/** 卡片标准尺寸档位。 */
export type WidgetSize = "small" | "medium";

/** 兼容旧版 `"s" | "m"` 的尺寸入参。 */
export type WidgetSizeInput = WidgetSize | "s" | "m";

/** 两档标准像素规格。 */
export const WIDGET_SIZE: Record<WidgetSize, { width: number; height: number }> = {
	small: { width: 300, height: 300 },
	medium: { width: 600, height: 300 },
};

/** 拟物白卡多层物理光影：顶部高光边缘 + 细微描边 + 柔光接触影与环境影。 */
export const WIDGET_CARD_SHADOW =
	"inset 0 1px 0 rgba(255,255,255,0.9), 0 0 0 1px rgba(0,0,0,0.05), 0 12px 32px -6px rgba(0,0,0,0.08), 0 2px 6px -1px rgba(0,0,0,0.04)";

/** 深色档拟物卡片光影：顶部微光边 + 深层悬浮影。 */
const WIDGET_CARD_SHADOW_DARK =
	"inset 0 1px 0 rgba(255,255,255,0.08), 0 0 0 1px rgba(255,255,255,0.07), 0 14px 34px -6px rgba(0,0,0,0.45), 0 2px 6px -1px rgba(0,0,0,0.32)";

/** 拟物悬浮铭牌 / 物理圆钮的立体抬升影。 */
export const WIDGET_PLATE_SHADOW =
	"inset 0 1px 0 rgba(255,255,255,0.92), 0 6px 18px -2px rgba(0,0,0,0.10), 0 2px 5px rgba(0,0,0,0.06), 0 0 0 1px rgba(0,0,0,0.05)";

/** 拟物凹槽表盘 / 波形画布槽的内陷样式（模拟实体仪表盘表镜凹腔）。 */
export function widgetWellStyle(radius = 16): ViewStyle {
	const dark = colorScheme() === "dark";
	return {
		borderRadius: radius,
		backgroundColor: dark ? "rgba(255,255,255,0.035)" : "rgba(24,24,27,0.025)",
		boxShadow: dark
			? "inset 0 1px 4px rgba(0,0,0,0.35), inset 0 0 0 1px rgba(255,255,255,0.05)"
			: "inset 0 1px 3px rgba(0,0,0,0.055), inset 0 0 0 1px rgba(0,0,0,0.035), 0 1px 0 rgba(255,255,255,0.75)",
	};
}

/** 等宽数字排版，防止数值刷新时跳动。 */
export const WIDGET_NUM: TextStyle = {
	fontVariant: ["tabular-nums"],
};

/** `#rrggbb` + alpha 转 rgba 字符串（卡片内语义浅底通用）。 */
export function widgetAlpha(hex: string, a: number): string {
	const h = hex.replace("#", "");
	const full = h.length === 3 ? h.split("").map((c) => c + c).join("") : h.slice(0, 6);
	const n = parseInt(full, 16) || 0;
	return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
}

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

/** 返回统一拟物白卡外壳样式（标准尺寸 + 24px 圆角 + T.surface + 顶部高光与三层物理影）。 */
export function widgetSurfaceStyle(size?: WidgetSizeInput, widthOverride?: number): ViewStyle {
	const dark = colorScheme() === "dark";
	return {
		...widgetFrameStyle(size, widthOverride),
		borderRadius: 24,
		backgroundColor: T.surface,
		boxShadow: dark ? WIDGET_CARD_SHADOW_DARK : WIDGET_CARD_SHADOW,
	};
}
