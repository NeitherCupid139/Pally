// Layer 3 · 设计令牌
//
// 只放「数值与颜色」。原生侧（AppKit / UIKit）按同一组数值实现，
// 保证「原生画的」与「TSX 兜底画的」是同一套皮肤。

export const colors = {
	label: "#141414",
	secondaryLabel: "rgba(0,0,0,0.55)",
	tertiaryLabel: "rgba(0,0,0,0.35)",
	separator: "rgba(0,0,0,0.10)",
	background: "#FFFFFF",
	accent: "#0A84FF",
	onAccent: "#FFFFFF",
} as const;

export const radii = {
	sm: 8,
	md: 10,
	lg: 14,
	xl: 20,
	pill: 999,
} as const;

export const space = {
	x1: 4,
	x2: 8,
	x3: 12,
	x4: 16,
	x5: 20,
	x6: 24,
	x8: 32,
} as const;

export const font = {
	caption: 12,
	callout: 14,
	body: 15,
	headline: 17,
	title: 22,
} as const;

/** 玻璃外壳的共用数值（TSX 兜底与原生侧共用）。 */
export const glassTokens = {
	fill: "rgba(118,118,128,0.14)",
	gradient:
		"linear-gradient(180deg, rgba(255,255,255,0.82) 0%, rgba(255,255,255,0.38) 100%)",
	clearGradient:
		"linear-gradient(180deg, rgba(255,255,255,0.55) 0%, rgba(255,255,255,0.22) 100%)",
	darkGradient:
		"linear-gradient(180deg, rgba(255,255,255,0.28) 0%, rgba(255,255,255,0.08) 100%)",
	inset:
		"inset 0 1px 0.5px rgba(255,255,255,0.95), inset 0 -1px 1.5px rgba(0,0,0,0.06), inset 0 0 0 0.5px rgba(255,255,255,0.6)",
	ring: "0 0 0 0.5px rgba(0,0,0,0.09), 0 1px 2px rgba(0,0,0,0.06), 0 6px 16px -6px rgba(0,0,0,0.2)",
	blur: "blur(14px) saturate(180%)",
} as const;

export const layout = {
	/** macOS 统一工具栏的标题栏高度（红绿灯中心 26pt）。 */
	toolbarHeight: 52,
	/** 红绿灯占位（与 `make-app` / 桌面壳的 52pt 标题栏对齐）。 */
	trafficLightInset: 78,
	barHeight: 44,
	sidebarWidth: 240,
} as const;
