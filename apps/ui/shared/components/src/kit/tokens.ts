// 画廊的设计令牌 —— 取自 Fumadocs 文档站的浅色主题。
//
// 这不是「像 Fumadocs」，而是**同一组数值**：颜色来自它的 `--color-fd-*`
// 变量（light 档），间距/圆角来自 Tailwind 的默认刻度，字号来自它的
// `--text-*`。改这里之前先看一眼对照表（README.md §结构）。
//
// 深浅两档并存：`color` 是读取时求值的 Proxy，访问时看宿主当前的
// `colorScheme()`，所以同一份内联样式在主题切换后会跟着变。画廊顶栏的
// 日/月按钮就是 `setColorScheme` 的唯一入口。

import { colorScheme } from "nsgo";

/** 浅色档：名字与 Fumadocs 的 CSS 变量一一对应。 */
const LIGHT = {
	/** `--color-fd-background` */
	background: "#f5f5f5",
	/** `--color-fd-foreground` */
	foreground: "#0a0a0a",
	/** `--color-fd-muted` */
	muted: "#f5f5f5",
	/** `--color-fd-muted-foreground` */
	mutedForeground: "#737373",
	/** `--color-fd-popover` */
	popover: "#fafafa",
	/** `--color-fd-popover-foreground` */
	popoverForeground: "#272727",
	/** `--color-fd-card` */
	card: "#f1f1f1",
	/** `--color-fd-card-foreground` */
	cardForeground: "#0a0a0a",
	/** `--color-fd-border`：`#cccccc80`（半透明，叠在卡片上才轻） */
	border: "rgba(204,204,204,0.5)",
	/** `--color-fd-primary` */
	primary: "#171717",
	/** `--color-fd-primary-foreground` */
	primaryForeground: "#fafafa",
	/** `--color-fd-secondary` */
	secondary: "#ededed",
	/** `--color-fd-secondary-foreground` */
	secondaryForeground: "#171717",
	/** `--color-fd-accent`：`#d1d1d180` */
	accent: "rgba(209,209,209,0.5)",
	/** `--color-fd-accent-foreground` */
	accentForeground: "#171717",
	/** `--color-fd-ring` */
	ring: "#a3a3a3",
	/** `--color-fd-overlay`：`#0003` */
	overlay: "rgba(0,0,0,0.2)",
	/** 正文：`color-mix(foreground 90%)` */
	prose: "rgba(10,10,10,0.9)",
	// 图标走宿主原生（SF Symbol）时颜色必须是不透明十六进制（宿主按 `#rrggbb` 解析），
	// 所以单列出这两个等价色，不直接用带 alpha 的 `mutedForeground`。
	/** 图标：等同 `foreground`。 */
	icon: "#0a0a0a",
	/** 次级图标：等同 `mutedForeground`。 */
	iconMuted: "#737373",
	/** 侧栏当前行的 10% 主色底。 */
	rowActive: "rgba(23,23,23,0.10)",
	/** 搜索框 / 平台选择器的半透明底。 */
	fieldBg: "rgba(237,237,237,0.5)",
	/** 顶栏渐变的透明端（与 `background` 同色、alpha 0）。 */
	backgroundFade: "rgba(245,245,245,0)",
	/** 成功态文字（Tag 等）。 */
	successFg: "#0e8a63",
	/** 警告态文字（Tag 等）。 */
	warningFg: "#b45309",
};

/** 深色档：Fumadocs 深色主题的 `--color-fd-*`，前景色按深底提亮。 */
const DARK: Record<keyof typeof LIGHT, string> = {
	background: "#0a0a0a",
	foreground: "#fafafa",
	muted: "#262626",
	mutedForeground: "#a1a1a1",
	popover: "#171717",
	popoverForeground: "#e5e5e5",
	card: "#171717",
	cardForeground: "#fafafa",
	border: "rgba(255,255,255,0.12)",
	primary: "#fafafa",
	primaryForeground: "#171717",
	secondary: "#262626",
	secondaryForeground: "#e5e5e5",
	accent: "rgba(255,255,255,0.1)",
	accentForeground: "#fafafa",
	ring: "#737373",
	overlay: "rgba(0,0,0,0.5)",
	prose: "rgba(250,250,250,0.9)",
	icon: "#fafafa",
	iconMuted: "#a1a1a1",
	rowActive: "rgba(250,250,250,0.10)",
	fieldBg: "rgba(255,255,255,0.06)",
	backgroundFade: "rgba(10,10,10,0)",
	successFg: "#6ee7a5",
	warningFg: "#fbbf6e",
};

/** 主题色板（响应式）：读取时按当前 appearance 取浅色 / 深色。 */
export const color: { [K in keyof typeof LIGHT]: string } = new Proxy(
	{} as { [K in keyof typeof LIGHT]: string },
	{
		get: (_target, key) =>
			(colorScheme() === "dark" ? DARK : LIGHT)[key as keyof typeof LIGHT],
	},
);

/** 间距：Tailwind 的 `--spacing` = 4pt。 */
export const space = {
	px: 1,
	x0_5: 2,
	x1: 4,
	x1_5: 6,
	x2: 8,
	x2_5: 10,
	x3: 12,
	x3_5: 14,
	x4: 16,
	x5: 20,
	x6: 24,
	x8: 32,
	x10: 40,
	x12: 48,
	x16: 64,
} as const;

/** 圆角：Tailwind 的 `--radius-*`。 */
export const radius = {
	sm: 4,
	md: 6,
	lg: 8,
	xl: 12,
	xxl: 16,
	full: 999,
} as const;

/** 字号与行高（Tailwind 的 `text-*`，行高按同一条目给）。 */
export const text = {
	xs: { size: 12, line: 16 },
	sm: { size: 14, line: 20 },
	/** `text-[0.8125rem]` —— 代码块与目录用的那一档。 */
	code: { size: 13, line: 20 },
	base: { size: 16, line: 24 },
	lg: { size: 18, line: 28 },
	/** 正文（prose）：16/28。 */
	prose: { size: 16, line: 28 },
} as const;

/** 排版数值。 */
export const layout = {
	/** `--fd-sidebar-width` */
	sidebarWidth: 268,
	/** `--fd-header-height` = `--spacing(14)` */
	headerHeight: 56,
	/** `--fd-page-width` */
	pageWidth: 760,
	/** `--fd-toc-width` = `--spacing(76)`（含 `ps-16`，可读宽 240）。 */
	tocWidth: 304,
	/** TOC 的 `ps-16` → 目录实际占的可读宽度 240。 */
	tocInset: 64,
	/** 面板外边距 `my-2` */
	panelInset: 8,
	/** 目录在容器查询 `@max-5xl` 以下隐藏 → 用窗口宽度近似。 */
	tocMinWindow: 1280,
	/** ⌘K 面板的宽度上限。 */
	paletteWidth: 640,
} as const;

/** 阴影：`--shadow-sm`（面板）与 `--shadow-lg`（弹层）。 */
export const shadow = {
	sm: "0 1px 3px 0 rgba(0,0,0,0.1), 0 1px 2px -1px rgba(0,0,0,0.1)",
	lg: "0 10px 15px -3px rgba(0,0,0,0.1), 0 4px 6px -4px rgba(0,0,0,0.1)",
} as const;

/** 等宽字族（代码块、探针名）。系统自带的那一族。 */
export const MONO = "monospace";
