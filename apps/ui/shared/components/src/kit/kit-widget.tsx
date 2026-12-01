// 统一卡片尺寸契约（Apple Widget 风格）：
//   - small:  300 × 300（1:1 正方形）
//   - medium: 600 × 300（2:1 横向双倍宽，等高）
//
// 所有卡片组件统一接受 `size?: WidgetSize`（兼容旧版 `"s" | "m"`），默认 `"small"`。

import { colorScheme, type TextStyle, type ViewStyle } from "nsgo";
import { T } from "./kit";

/** 卡片标准尺寸档位。 */
export type WidgetSize = "small" | "medium";

/** 兼容旧版 `"s" | "m"` 的尺寸入参。 */
export type WidgetSizeInput = WidgetSize | "s" | "m";

/** 卡片材质主题：light（默认柔白）/ dark（深色控制台）/ paper（热敏票据纸面）/ tinted（低饱和氛围浸染）。 */
export type WidgetSurface = "light" | "dark" | "paper" | "tinted";

export interface WidgetPalette {
	isDark: boolean;
	bg: string;
	fg: string;
	muted: string;
	separator: string;
	pillBg: string;
	wellBg: string;
	wellShadow: string;
	cardShadow: string;
	gridLine: string;
	track: string;
	hoverTint: string;
	mono?: boolean;
}

const WIDGET_CARD_SHADOW_PAPER =
	"inset 0 1px 0 rgba(255,255,255,0.85), 0 0 0 1px rgba(31,31,29,0.09), 0 10px 26px -6px rgba(31,31,29,0.09), 0 2px 5px -1px rgba(31,31,29,0.04)";

/** 按材质解析卡片配色与阴影：不破坏默认 light 档，同时让 dark / paper / tinted 具备鲜明专业辨识度。 */
export function widgetPalette(surface: WidgetSurface = "light", accent = "#3B82F6"): WidgetPalette {
	const sysDark = colorScheme() === "dark";
	if (surface === "dark") {
		return {
			isDark: true,
			bg: "#141417",
			fg: "#F4F4F5",
			muted: "#A1A1AA",
			separator: "rgba(255,255,255,0.09)",
			pillBg: "rgba(255,255,255,0.08)",
			wellBg: "#1B1B20",
			wellShadow: "inset 0 1px 4px rgba(0,0,0,0.55), inset 0 0 0 1px rgba(255,255,255,0.06)",
			cardShadow: WIDGET_CARD_SHADOW_DARK,
			gridLine: "rgba(255,255,255,0.07)",
			track: "rgba(255,255,255,0.10)",
			hoverTint: "rgba(255,255,255,0.06)",
		};
	}
	if (surface === "paper") {
		return {
			isDark: false,
			bg: "#F8F7F3",
			fg: "#1F1F1D",
			muted: "#6E6D68",
			separator: "rgba(31,31,29,0.12)",
			pillBg: "rgba(31,31,29,0.07)",
			wellBg: "#EFECE4",
			wellShadow: "inset 0 1px 2px rgba(31,31,29,0.08), inset 0 0 0 1px rgba(31,31,29,0.06)",
			cardShadow: WIDGET_CARD_SHADOW_PAPER,
			gridLine: "rgba(31,31,29,0.08)",
			track: "rgba(31,31,29,0.09)",
			hoverTint: "rgba(31,31,29,0.05)",
			mono: true,
		};
	}
	if (surface === "tinted") {
		return {
			isDark: sysDark,
			bg: sysDark ? "#181B24" : widgetAlpha(accent, 0.09),
			fg: sysDark ? "#F4F4F5" : T.foreground,
			muted: sysDark ? "#A1A1AA" : T.muted,
			separator: widgetAlpha(accent, sysDark ? 0.24 : 0.16),
			pillBg: widgetAlpha(accent, sysDark ? 0.22 : 0.14),
			wellBg: widgetAlpha(accent, sysDark ? 0.12 : 0.08),
			wellShadow: `inset 0 1px 3px ${widgetAlpha(accent, 0.12)}, inset 0 0 0 1px ${widgetAlpha(accent, 0.14)}`,
			cardShadow: sysDark
				? WIDGET_CARD_SHADOW_DARK
				: `inset 0 1px 0 rgba(255,255,255,0.85), 0 0 0 1px ${widgetAlpha(accent, 0.16)}, 0 12px 30px -6px ${widgetAlpha(accent, 0.14)}`,
			gridLine: widgetAlpha(accent, 0.12),
			track: widgetAlpha(accent, 0.14),
			hoverTint: widgetAlpha(accent, 0.10),
		};
	}
	return {
		isDark: sysDark,
		bg: T.surface,
		fg: T.foreground,
		muted: T.muted,
		separator: T.surfaceSeparator,
		pillBg: T.defaultBg,
		wellBg: sysDark ? "rgba(255,255,255,0.035)" : "rgba(24,24,27,0.025)",
		wellShadow: sysDark
			? "inset 0 1px 4px rgba(0,0,0,0.35), inset 0 0 0 1px rgba(255,255,255,0.05)"
			: "inset 0 1px 3px rgba(0,0,0,0.055), inset 0 0 0 1px rgba(0,0,0,0.035), 0 1px 0 rgba(255,255,255,0.75)",
		cardShadow: sysDark ? WIDGET_CARD_SHADOW_DARK : WIDGET_CARD_SHADOW,
		gridLine: T.border,
		track: sysDark ? "rgba(250,250,250,0.08)" : "rgba(24,24,27,0.06)",
		hoverTint: T.hoverTint,
	};
}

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
export function widgetWellStyle(radius = 16, surface: WidgetSurface = "light", accent?: string): ViewStyle {
	const p = widgetPalette(surface, accent);
	return {
		borderRadius: radius,
		backgroundColor: p.wellBg,
		boxShadow: p.wellShadow,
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

/** 返回统一拟物卡片外壳样式（支持 light / dark / paper / tinted 四种材质）。 */
export function widgetSurfaceStyle(
	size?: WidgetSizeInput,
	widthOverride?: number,
	surface: WidgetSurface = "light",
	accent?: string,
): ViewStyle {
	const p = widgetPalette(surface, accent);
	return {
		...widgetFrameStyle(size, widthOverride),
		borderRadius: 24,
		backgroundColor: p.bg,
		boxShadow: p.cardShadow,
	};
}
