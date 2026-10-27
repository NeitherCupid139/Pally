// lucide 图标几何（ISC License, https://lucide.dev）—— 逐条抄自 lucide 0.469.0 的 SVG。
//
// 只存「画什么」，不存颜色：颜色 / 粗细 / 缩放由 `Icon.tsx` 给。
// 非苹果平台用这些路径；苹果平台走 SF Symbol（宿主原生组件 `PallySFSymbol`）。

export type Shape =
	| { k: "path"; d: string }
	| { k: "circle"; cx: number; cy: number; r: number }
	| { k: "rect"; x: number; y: number; w: number; h: number; rx?: number }
	| { k: "line"; x1: number; y1: number; x2: number; y2: number }
	| { k: "polyline" | "polygon"; points: number[][] };

/** 24×24 视框里的图形。 */
export const GLYPHS: Record<string, Shape[]> = {
	"rocket": [
		{ k: "path", d: "M4.5 16.5c-1.5 1.26-2 5-2 5s3.74-.5 5-2c.71-.84.7-2.13-.09-2.91a2.18 2.18 0 0 0-2.91-.09z" },
		{ k: "path", d: "m12 15-3-3a22 22 0 0 1 2-3.95A12.88 12.88 0 0 1 22 2c0 2.72-.78 7.5-6 11a22.35 22.35 0 0 1-4 2z" },
		{ k: "path", d: "M9 12H4s.55-3.03 2-4c1.62-1.08 5 0 5 0" },
		{ k: "path", d: "M12 15v5s3.03-.55 4-2c1.08-1.62 0-5 0-5" },
	],
	"circle-help": [
		{ k: "circle", cx: 12, cy: 12, r: 10 },
		{ k: "path", d: "M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3" },
		{ k: "path", d: "M12 17h.01" },
	],
	"scale": [
		{ k: "path", d: "m16 16 3-8 3 8c-.87.65-1.92 1-3 1s-2.13-.35-3-1Z" },
		{ k: "path", d: "m2 16 3-8 3 8c-.87.65-1.92 1-3 1s-2.13-.35-3-1Z" },
		{ k: "path", d: "M7 21h10" },
		{ k: "path", d: "M12 3v18" },
		{ k: "path", d: "M3 7h2c2 0 5-1 7-2 2 1 5 2 7 2h2" },
	],
	"wrench": [
		{ k: "path", d: "M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z" },
	],
	"book": [
		{ k: "path", d: "M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H19a1 1 0 0 1 1 1v18a1 1 0 0 1-1 1H6.5a1 1 0 0 1 0-5H20" },
	],
	"chevron-down": [
		{ k: "path", d: "m6 9 6 6 6-6" },
	],
	"chevron-right": [
		{ k: "path", d: "m9 18 6-6-6-6" },
	],
	"chevron-up": [
		{ k: "path", d: "m18 15-6-6-6 6" },
	],
	"chevrons-up-down": [
		{ k: "path", d: "m7 15 5 5 5-5" },
		{ k: "path", d: "m7 9 5-5 5 5" },
	],
	"search": [
		{ k: "circle", cx: 11, cy: 11, r: 8 },
		{ k: "path", d: "m21 21-4.3-4.3" },
	],
	"panel-left": [
		{ k: "rect", x: 3, y: 3, w: 18, h: 18, rx: 2 },
		{ k: "path", d: "M9 3v18" },
	],
	"message-circle": [
		{ k: "path", d: "M7.9 20A9 9 0 1 0 4 16.1L2 22Z" },
	],
	"ellipsis": [
		{ k: "circle", cx: 12, cy: 12, r: 1 },
		{ k: "circle", cx: 19, cy: 12, r: 1 },
		{ k: "circle", cx: 5, cy: 12, r: 1 },
	],
	"copy": [
		{ k: "rect", x: 8, y: 8, w: 14, h: 14, rx: 2 },
		{ k: "path", d: "M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2" },
	],
	"pencil": [
		{ k: "path", d: "M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z" },
		{ k: "path", d: "m15 5 4 4" },
	],
	"inbox": [
		{ k: "polyline", points: [[22, 12], [16, 12], [14, 15], [10, 15], [8, 12], [2, 12]] },
		{ k: "path", d: "M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z" },
	],
	"clipboard": [
		{ k: "rect", x: 8, y: 2, w: 8, h: 4, rx: 1 },
		{ k: "path", d: "M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2" },
	],
	"check": [
		{ k: "path", d: "M20 6 9 17l-5-5" },
	],
	"thumbs-up": [
		{ k: "path", d: "M7 10v12" },
		{ k: "path", d: "M15 5.88 14 10h5.83a2 2 0 0 1 1.92 2.56l-2.33 8A2 2 0 0 1 17.5 22H4a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2h2.76a2 2 0 0 0 1.79-1.11L12 2a3.13 3.13 0 0 1 3 3.88Z" },
	],
	"thumbs-down": [
		{ k: "path", d: "M17 14V2" },
		{ k: "path", d: "M9 18.12 10 14H4.17a2 2 0 0 1-1.92-2.56l2.33-8A2 2 0 0 1 6.5 2H20a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-2.76a2 2 0 0 0-1.79 1.11L12 22a3.13 3.13 0 0 1-3-3.88Z" },
	],
	"arrow-left": [
		{ k: "path", d: "m12 19-7-7 7-7" },
		{ k: "path", d: "M19 12H5" },
	],
	"arrow-right": [
		{ k: "path", d: "M5 12h14" },
		{ k: "path", d: "m12 5 7 7-7 7" },
	],
	"arrow-up": [
		{ k: "path", d: "m5 12 7-7 7 7" },
		{ k: "path", d: "M12 19V5" },
	],
	"align-left": [
		{ k: "path", d: "M15 12H3" },
		{ k: "path", d: "M17 18H3" },
		{ k: "path", d: "M21 6H3" },
	],
	"building": [
		{ k: "rect", x: 4, y: 2, w: 16, h: 20, rx: 2 },
		{ k: "path", d: "M9 22v-4h6v4" },
		{ k: "path", d: "M8 6h.01" },
		{ k: "path", d: "M16 6h.01" },
		{ k: "path", d: "M12 6h.01" },
		{ k: "path", d: "M12 10h.01" },
		{ k: "path", d: "M12 14h.01" },
		{ k: "path", d: "M16 10h.01" },
		{ k: "path", d: "M16 14h.01" },
		{ k: "path", d: "M8 10h.01" },
		{ k: "path", d: "M8 14h.01" },
	],
	"panels-top-left": [
		{ k: "rect", x: 3, y: 3, w: 18, h: 18, rx: 2 },
		{ k: "path", d: "M3 9h18" },
		{ k: "path", d: "M9 21V9" },
	],
	"cuboid": [
		{ k: "path", d: "m21.12 6.4-6.05-4.06a2 2 0 0 0-2.17-.05L2.95 8.41a2 2 0 0 0-.95 1.7v5.82a2 2 0 0 0 .88 1.66l6.05 4.07a2 2 0 0 0 2.17.05l9.95-6.12a2 2 0 0 0 .95-1.7V8.06a2 2 0 0 0-.88-1.66Z" },
		{ k: "path", d: "M10 22v-8L2.25 9.15" },
		{ k: "path", d: "m10 14 11.77-6.87" },
	],
	"component": [
		{ k: "path", d: "M15.536 11.293a1 1 0 0 0 0 1.414l2.376 2.377a1 1 0 0 0 1.414 0l2.377-2.377a1 1 0 0 0 0-1.414l-2.377-2.377a1 1 0 0 0-1.414 0z" },
		{ k: "path", d: "M2.297 11.293a1 1 0 0 0 0 1.414l2.377 2.377a1 1 0 0 0 1.414 0l2.377-2.377a1 1 0 0 0 0-1.414L6.088 8.916a1 1 0 0 0-1.414 0z" },
		{ k: "path", d: "M8.916 17.912a1 1 0 0 0 0 1.415l2.377 2.376a1 1 0 0 0 1.414 0l2.377-2.376a1 1 0 0 0 0-1.415l-2.377-2.376a1 1 0 0 0-1.414 0z" },
		{ k: "path", d: "M8.916 4.674a1 1 0 0 0 0 1.414l2.377 2.376a1 1 0 0 0 1.414 0l2.377-2.376a1 1 0 0 0 0-1.414l-2.377-2.377a1 1 0 0 0-1.414 0z" },
	],
	"boxes": [
		{ k: "path", d: "M2.97 12.92A2 2 0 0 0 2 14.63v3.24a2 2 0 0 0 .97 1.71l3 1.8a2 2 0 0 0 2.06 0L12 19v-5.5l-5-3-4.03 2.42Z" },
		{ k: "path", d: "m7 16.5-4.74-2.85" },
		{ k: "path", d: "m7 16.5 5-3" },
		{ k: "path", d: "M7 16.5v5.17" },
		{ k: "path", d: "M12 13.5V19l3.97 2.38a2 2 0 0 0 2.06 0l3-1.8a2 2 0 0 0 .97-1.71v-3.24a2 2 0 0 0-.97-1.71L17 10.5l-5 3Z" },
		{ k: "path", d: "m17 16.5-5-3" },
		{ k: "path", d: "m17 16.5 4.74-2.85" },
		{ k: "path", d: "M17 16.5v5.17" },
		{ k: "path", d: "M7.97 4.42A2 2 0 0 0 7 6.13v4.37l5 3 5-3V6.13a2 2 0 0 0-.97-1.71l-3-1.8a2 2 0 0 0-2.06 0l-3 1.8Z" },
		{ k: "path", d: "M12 8 7.26 5.15" },
		{ k: "path", d: "m12 8 4.74-2.85" },
		{ k: "path", d: "M12 13.5V8" },
	],
	"layers": [
		{ k: "path", d: "M12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83z" },
		{ k: "path", d: "M2 12a1 1 0 0 0 .58.91l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 22 12" },
		{ k: "path", d: "M2 17a1 1 0 0 0 .58.91l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 22 17" },
	],
	"grid-2x2": [
		{ k: "path", d: "M12 3v18" },
		{ k: "path", d: "M3 12h18" },
		{ k: "rect", x: 3, y: 3, w: 18, h: 18, rx: 2 },
	],
	"box": [
		{ k: "path", d: "M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z" },
		{ k: "path", d: "m3.3 7 8.7 5 8.7-5" },
		{ k: "path", d: "M12 22V12" },
	],
	"sparkles": [
		{ k: "path", d: "M9.937 15.5A2 2 0 0 0 8.5 14.063l-6.135-1.582a.5.5 0 0 1 0-.962L8.5 9.936A2 2 0 0 0 9.937 8.5l1.582-6.135a.5.5 0 0 1 .963 0L14.063 8.5A2 2 0 0 0 15.5 9.937l6.135 1.581a.5.5 0 0 1 0 .964L15.5 14.063a2 2 0 0 0-1.437 1.437l-1.582 6.135a.5.5 0 0 1-.963 0z" },
		{ k: "path", d: "M20 3v4" },
		{ k: "path", d: "M22 5h-4" },
		{ k: "path", d: "M4 17v2" },
		{ k: "path", d: "M5 18H3" },
	],
	"terminal": [
		{ k: "polyline", points: [[4, 17], [10, 11], [4, 5]] },
		{ k: "line", x1: 12, y1: 19, x2: 20, y2: 19 },
	],
	"list": [
		{ k: "path", d: "M3 12h.01" },
		{ k: "path", d: "M3 18h.01" },
		{ k: "path", d: "M3 6h.01" },
		{ k: "path", d: "M8 12h13" },
		{ k: "path", d: "M8 18h13" },
		{ k: "path", d: "M8 6h13" },
	],
	"type": [
		{ k: "polyline", points: [[4, 7], [4, 4], [20, 4], [20, 7]] },
		{ k: "line", x1: 9, y1: 20, x2: 15, y2: 20 },
		{ k: "line", x1: 12, y1: 4, x2: 12, y2: 20 },
	],
	"image": [
		{ k: "rect", x: 3, y: 3, w: 18, h: 18, rx: 2 },
		{ k: "circle", cx: 9, cy: 9, r: 2 },
		{ k: "path", d: "m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21" },
	],
	"toggle-left": [
		{ k: "rect", x: 2, y: 6, w: 20, h: 12, rx: 6 },
		{ k: "circle", cx: 8, cy: 12, r: 2 },
	],
	"sliders-horizontal": [
		{ k: "line", x1: 21, y1: 4, x2: 14, y2: 4 },
		{ k: "line", x1: 10, y1: 4, x2: 3, y2: 4 },
		{ k: "line", x1: 21, y1: 12, x2: 12, y2: 12 },
		{ k: "line", x1: 8, y1: 12, x2: 3, y2: 12 },
		{ k: "line", x1: 21, y1: 20, x2: 16, y2: 20 },
		{ k: "line", x1: 12, y1: 20, x2: 3, y2: 20 },
		{ k: "line", x1: 14, y1: 2, x2: 14, y2: 6 },
		{ k: "line", x1: 8, y1: 10, x2: 8, y2: 14 },
		{ k: "line", x1: 16, y1: 18, x2: 16, y2: 22 },
	],
	"palette": [
		{ k: "circle", cx: 13.5, cy: 6.5, r: 0.5 },
		{ k: "circle", cx: 17.5, cy: 10.5, r: 0.5 },
		{ k: "circle", cx: 8.5, cy: 7.5, r: 0.5 },
		{ k: "circle", cx: 6.5, cy: 12.5, r: 0.5 },
		{ k: "path", d: "M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10c.926 0 1.648-.746 1.648-1.688 0-.437-.18-.835-.437-1.125-.29-.289-.438-.652-.438-1.125a1.64 1.64 0 0 1 1.668-1.668h1.996c3.051 0 5.555-2.503 5.555-5.554C21.965 6.012 17.461 2 12 2z" },
	],
	"monitor": [
		{ k: "rect", x: 2, y: 3, w: 20, h: 14, rx: 2 },
		{ k: "line", x1: 8, y1: 21, x2: 16, y2: 21 },
		{ k: "line", x1: 12, y1: 17, x2: 12, y2: 21 },
	],
	"smartphone": [
		{ k: "rect", x: 5, y: 2, w: 14, h: 20, rx: 2 },
		{ k: "path", d: "M12 18h.01" },
	],
	"frame": [
		{ k: "line", x1: 22, y1: 6, x2: 2, y2: 6 },
		{ k: "line", x1: 22, y1: 18, x2: 2, y2: 18 },
		{ k: "line", x1: 6, y1: 2, x2: 6, y2: 22 },
		{ k: "line", x1: 18, y1: 2, x2: 18, y2: 22 },
	],
	"ruler": [
		{ k: "path", d: "M21.3 15.3a2.4 2.4 0 0 1 0 3.4l-2.6 2.6a2.4 2.4 0 0 1-3.4 0L2.7 8.7a2.41 2.41 0 0 1 0-3.4l2.6-2.6a2.41 2.41 0 0 1 3.4 0Z" },
		{ k: "path", d: "m14.5 12.5 2-2" },
		{ k: "path", d: "m11.5 9.5 2-2" },
		{ k: "path", d: "m8.5 6.5 2-2" },
		{ k: "path", d: "m17.5 15.5 2-2" },
	],
	"settings": [
		{ k: "path", d: "M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z" },
		{ k: "circle", cx: 12, cy: 12, r: 3 },
	],
	"sun": [
		{ k: "circle", cx: 12, cy: 12, r: 4 },
		{ k: "path", d: "M12 2v2" },
		{ k: "path", d: "M12 20v2" },
		{ k: "path", d: "m4.93 4.93 1.41 1.41" },
		{ k: "path", d: "m17.66 17.66 1.41 1.41" },
		{ k: "path", d: "M2 12h2" },
		{ k: "path", d: "M20 12h2" },
		{ k: "path", d: "m6.34 17.66-1.41 1.41" },
		{ k: "path", d: "m19.07 4.93-1.41 1.41" },
	],
	"moon": [
		{ k: "path", d: "M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z" },
	],
	"external-link": [
		{ k: "path", d: "M15 3h6v6" },
		{ k: "path", d: "M10 14 21 3" },
		{ k: "path", d: "M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" },
	],
	"link": [
		{ k: "path", d: "M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" },
		{ k: "path", d: "M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" },
	],
	"mouse-pointer-click": [
		{ k: "path", d: "M14 4.1 12 6" },
		{ k: "path", d: "m5.1 8-2.9-.8" },
		{ k: "path", d: "m6 12-1.9 2" },
		{ k: "path", d: "M7.2 2.2 8 5.1" },
		{ k: "path", d: "M9.037 9.69a.498.498 0 0 1 .653-.653l11 4.5a.5.5 0 0 1-.074.949l-4.349 1.041a1 1 0 0 0-.74.739l-1.04 4.35a.5.5 0 0 1-.95.074z" },
	],
	"square-terminal": [
		{ k: "path", d: "m7 11 2-2-2-2" },
		{ k: "path", d: "M11 13h4" },
		{ k: "rect", x: 3, y: 3, w: 18, h: 18, rx: 2 },
	],
	"layout-dashboard": [
		{ k: "rect", x: 3, y: 3, w: 7, h: 9, rx: 1 },
		{ k: "rect", x: 14, y: 3, w: 7, h: 5, rx: 1 },
		{ k: "rect", x: 14, y: 12, w: 7, h: 9, rx: 1 },
		{ k: "rect", x: 3, y: 16, w: 7, h: 5, rx: 1 },
	],
	"panel-bottom": [
		{ k: "rect", x: 3, y: 3, w: 18, h: 18, rx: 2 },
		{ k: "path", d: "M3 15h18" },
	],
	"plus": [
		{ k: "line", x1: 5, y1: 12, x2: 19, y2: 12 },
		{ k: "line", x1: 12, y1: 5, x2: 12, y2: 19 },
	],
	"trash-2": [
		{ k: "path", d: "M3 6h18" },
		{ k: "path", d: "M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6" },
		{ k: "path", d: "M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2" },
		{ k: "line", x1: 10, y1: 11, x2: 10, y2: 17 },
		{ k: "line", x1: 14, y1: 11, x2: 14, y2: 17 },
	],
	"mail": [
		{ k: "rect", x: 2, y: 4, w: 20, h: 16, rx: 2 },
		{ k: "path", d: "m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7" },
	],
	"globe": [
		{ k: "circle", cx: 12, cy: 12, r: 10 },
		{ k: "path", d: "M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20" },
		{ k: "path", d: "M2 12h20" },
	],
	"paperclip": [
		{ k: "path", d: "m21.44 11.05-9.19 9.19a6 6 0 0 1-8.49-8.49l8.57-8.57A4 4 0 1 1 18 8.84l-8.59 8.57a2 2 0 0 1-2.83-2.83l8.49-8.48" },
	],
	"loader-circle": [
		{ k: "path", d: "M21 12a9 9 0 1 1-6.219-8.56" },
	],
	"shopping-bag": [
		{ k: "path", d: "M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4Z" },
		{ k: "path", d: "M3 6h18" },
		{ k: "path", d: "M16 10a4 4 0 0 1-8 0" },
	],
	"receipt": [
		{ k: "path", d: "M4 2v20l2-1 2 1 2-1 2 1 2-1 2 1 2-1 2 1V2l-2 1-2-1-2 1-2-1-2 1-2-1-2 1Z" },
		{ k: "path", d: "M16 8h-6a2 2 0 1 0 0 4h4a2 2 0 1 1 0 4H8" },
		{ k: "path", d: "M12 17.5v-11" },
	],
	"credit-card": [
		{ k: "rect", x: 2, y: 5, w: 20, h: 14, rx: 2 },
		{ k: "line", x1: 2, y1: 10, x2: 22, y2: 10 },
	],
	"rotate-ccw": [
		{ k: "path", d: "M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" },
		{ k: "path", d: "M3 3v5h5" },
	],
	"chevrons-down": [
		{ k: "path", d: "m7 6 5 5 5-5" },
		{ k: "path", d: "m7 13 5 5 5-5" },
	],
	"circle-chevron-down": [
		{ k: "circle", cx: 12, cy: 12, r: 10 },
		{ k: "path", d: "m16 10-4 4-4-4" },
	],
	"minus": [
		{ k: "path", d: "M5 12h14" },
	],
	"qr-code": [
		{ k: "rect", x: 3, y: 3, w: 5, h: 5, rx: 1 },
		{ k: "rect", x: 16, y: 3, w: 5, h: 5, rx: 1 },
		{ k: "rect", x: 3, y: 16, w: 5, h: 5, rx: 1 },
		{ k: "path", d: "M21 16h-3a2 2 0 0 0-2 2v3" },
		{ k: "path", d: "M21 21v.01" },
		{ k: "path", d: "M12 7v3a2 2 0 0 1-2 2H7" },
		{ k: "path", d: "M3 12h.01" },
		{ k: "path", d: "M12 3h.01" },
		{ k: "path", d: "M12 16v.01" },
		{ k: "path", d: "M16 12h1" },
		{ k: "path", d: "M21 12v.01" },
		{ k: "path", d: "M12 21v-1" },
	],
	"ellipsis-vertical": [
		{ k: "circle", cx: 12, cy: 12, r: 1 },
		{ k: "circle", cx: 12, cy: 5, r: 1 },
		{ k: "circle", cx: 12, cy: 19, r: 1 },
	],
	"square": [
		{ k: "rect", x: 3, y: 3, w: 18, h: 18, rx: 2 },
	],
	"square-pen": [
		{ k: "path", d: "M12 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" },
		{ k: "path", d: "M18.375 2.625a1 1 0 0 1 3 3l-9.013 9.014a2 2 0 0 1-.853.505l-2.873.84a.5.5 0 0 1-.62-.62l.84-2.873a2 2 0 0 1 .506-.852z" },
	],
	"menu": [
		{ k: "line", x1: 4, y1: 12, x2: 20, y2: 12 },
		{ k: "line", x1: 4, y1: 6, x2: 20, y2: 6 },
		{ k: "line", x1: 4, y1: 18, x2: 20, y2: 18 },
	],
	"save": [
		{ k: "path", d: "M15.2 3a2 2 0 0 1 1.4.6l3.8 3.8a2 2 0 0 1 .6 1.4V19a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z" },
		{ k: "path", d: "M17 21v-7a1 1 0 0 0-1-1H8a1 1 0 0 0-1 1v7" },
		{ k: "path", d: "M7 3v4a1 1 0 0 0 1 1h7" },
	],
	"folder-open": [
		{ k: "path", d: "m6 14 1.5-2.9A2 2 0 0 1 9.24 10H20a2 2 0 0 1 1.94 2.5l-1.54 6a2 2 0 0 1-1.95 1.5H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h3.9a2 2 0 0 1 1.69.9l.81 1.2a2 2 0 0 0 1.67.9H18a2 2 0 0 1 2 2v2" },
	],
	"square-plus": [
		{ k: "rect", x: 3, y: 3, w: 18, h: 18, rx: 2 },
		{ k: "path", d: "M8 12h8" },
		{ k: "path", d: "M12 8v8" },
	],
	"users": [
		{ k: "path", d: "M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" },
		{ k: "circle", cx: 9, cy: 7, r: 4 },
		{ k: "path", d: "M22 21v-2a4 4 0 0 0-3-3.87" },
		{ k: "path", d: "M16 3.13a4 4 0 0 1 0 7.75" },
	],
	"bell": [
		{ k: "path", d: "M10.268 21a2 2 0 0 0 3.464 0" },
		{ k: "path", d: "M3.262 15.326A1 1 0 0 0 4 17h16a1 1 0 0 0 .74-1.673C19.41 13.956 18 12.499 18 8A6 6 0 0 0 6 8c0 4.499-1.411 5.956-2.738 7.326" },
	],
	"house": [
		{ k: "path", d: "M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8" },
		{ k: "path", d: "M3 10a2 2 0 0 1 .709-1.528l7-5.999a2 2 0 0 1 2.582 0l7 5.999A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" },
	],
	"user": [
		{ k: "path", d: "M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2" },
		{ k: "circle", cx: 12, cy: 7, r: 4 },
	],
	"circle-check": [
		{ k: "circle", cx: 12, cy: 12, r: 10 },
		{ k: "path", d: "m9 12 2 2 4-4" },
	],
	"info": [
		{ k: "circle", cx: 12, cy: 12, r: 10 },
		{ k: "path", d: "M12 16v-4" },
		{ k: "path", d: "M12 8h.01" },
	],
	"calendar": [
		{ k: "path", d: "M8 2v4" },
		{ k: "path", d: "M16 2v4" },
		{ k: "rect", x: 3, y: 4, w: 18, h: 18, rx: 2 },
		{ k: "path", d: "M3 10h18" },
	],
	"clock": [
		{ k: "circle", cx: 12, cy: 12, r: 10 },
		{ k: "polyline", points: [[12, 6], [12, 12], [16, 14]] },
	],
	"chevron-left": [
		{ k: "path", d: "m15 18-6-6 6-6" },
	],
	"circle-dollar-sign": [
		{ k: "circle", cx: 12, cy: 12, r: 10 },
		{ k: "path", d: "M16 8h-6a2 2 0 1 0 0 4h4a2 2 0 1 1 0 4H8" },
		{ k: "path", d: "M12 18V6" },
	],
	"lock-open": [
		{ k: "rect", x: 3, y: 11, w: 18, h: 11, rx: 2 },
		{ k: "path", d: "M7 11V7a5 5 0 0 1 9.9-1" },
	],
	"triangle-alert": [
		{ k: "path", d: "m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3" },
		{ k: "path", d: "M12 9v4" },
		{ k: "path", d: "M12 17h.01" },
	],
	"arrow-up-from-line": [
		{ k: "path", d: "m18 9-6-6-6 6" },
		{ k: "path", d: "M12 3v14" },
		{ k: "path", d: "M5 21h14" },
	],
	"hard-drive": [
		{ k: "line", x1: 22, y1: 12, x2: 2, y2: 12 },
		{ k: "path", d: "M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z" },
		{ k: "line", x1: 6, y1: 16, x2: 6.01, y2: 16 },
		{ k: "line", x1: 10, y1: 16, x2: 10.01, y2: 16 },
	],
	"star": [
		{ k: "path", d: "M11.525 2.295a.53.53 0 0 1 .95 0l2.31 4.679a2.123 2.123 0 0 0 1.595 1.16l5.166.756a.53.53 0 0 1 .294.904l-3.736 3.638a2.123 2.123 0 0 0-.611 1.878l.882 5.14a.53.53 0 0 1-.771.56l-4.618-2.428a2.122 2.122 0 0 0-1.973 0L6.396 21.01a.53.53 0 0 1-.77-.56l.881-5.139a2.122 2.122 0 0 0-.611-1.879L2.16 9.795a.53.53 0 0 1 .294-.906l5.165-.755a2.122 2.122 0 0 0 1.597-1.16z" },
	],
	"ban": [
		{ k: "circle", cx: 12, cy: 12, r: 10 },
		{ k: "path", d: "m4.9 4.9 14.2 14.2" },
	],
	"circle-x": [
		{ k: "circle", cx: 12, cy: 12, r: 10 },
		{ k: "path", d: "m15 9-6 6" },
		{ k: "path", d: "m9 9 6 6" },
	],
	"undo-2": [
		{ k: "path", d: "M9 14 4 9l5-5" },
		{ k: "path", d: "M4 9h10.5a5.5 5.5 0 0 1 5.5 5.5a5.5 5.5 0 0 1-5.5 5.5H11" },
	],
	"redo-2": [
		{ k: "path", d: "m15 14 5-5-5-5" },
		{ k: "path", d: "M20 9H9.5A5.5 5.5 0 0 0 4 14.5A5.5 5.5 0 0 0 9.5 20H13" },
	],
	"bold": [
		{ k: "path", d: "M6 12h9a4 4 0 0 1 0 8H7a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1h7a4 4 0 0 1 0 8" },
	],
	"italic": [
		{ k: "line", x1: 19, y1: 4, x2: 10, y2: 4 },
		{ k: "line", x1: 14, y1: 20, x2: 5, y2: 20 },
		{ k: "line", x1: 15, y1: 4, x2: 9, y2: 20 },
	],
	"underline": [
		{ k: "path", d: "M6 4v6a6 6 0 0 0 12 0V4" },
		{ k: "line", x1: 4, y1: 20, x2: 20, y2: 20 },
	],
	"strikethrough": [
		{ k: "path", d: "M16 4H9a3 3 0 0 0-2.83 4" },
		{ k: "path", d: "M14 12a4 4 0 0 1 0 8H6" },
		{ k: "line", x1: 4, y1: 12, x2: 20, y2: 12 },
	],
	"align-center": [
		{ k: "path", d: "M17 12H7" },
		{ k: "path", d: "M19 18H5" },
		{ k: "path", d: "M21 6H3" },
	],
	"align-justify": [
		{ k: "path", d: "M3 12h18" },
		{ k: "path", d: "M3 18h18" },
		{ k: "path", d: "M3 6h18" },
	],
	"scissors": [
		{ k: "circle", cx: 6, cy: 6, r: 3 },
		{ k: "path", d: "M8.12 8.12 12 12" },
		{ k: "path", d: "M20 4 8.12 15.88" },
		{ k: "circle", cx: 6, cy: 18, r: 3 },
		{ k: "path", d: "M14.8 14.8 20 20" },
	],
	"circle-dashed": [
		{ k: "path", d: "M10.1 2.182a10 10 0 0 1 3.8 0" },
		{ k: "path", d: "M13.9 21.818a10 10 0 0 1-3.8 0" },
		{ k: "path", d: "M17.609 3.721a10 10 0 0 1 2.69 2.7" },
		{ k: "path", d: "M2.182 13.9a10 10 0 0 1 0-3.8" },
		{ k: "path", d: "M20.279 17.609a10 10 0 0 1-2.7 2.69" },
		{ k: "path", d: "M21.818 10.1a10 10 0 0 1 0 3.8" },
		{ k: "path", d: "M3.721 6.391a10 10 0 0 1 2.7-2.69" },
		{ k: "path", d: "M6.391 20.279a10 10 0 0 1-2.69-2.7" },
	],
	"eye": [
		{ k: "path", d: "M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0" },
		{ k: "circle", cx: 12, cy: 12, r: 3 },
	],
	"eye-off": [
		{ k: "path", d: "M10.733 5.076a10.744 10.744 0 0 1 11.205 6.575 1 1 0 0 1 0 .696 10.747 10.747 0 0 1-1.444 2.49" },
		{ k: "path", d: "M14.084 14.158a3 3 0 0 1-4.242-4.242" },
		{ k: "path", d: "M17.479 17.499a10.75 10.75 0 0 1-15.417-5.151 1 1 0 0 1 0-.696 10.75 10.75 0 0 1 4.446-5.143" },
		{ k: "path", d: "m2 2 20 20" },
	],
	"at-sign": [
		{ k: "circle", cx: 12, cy: 12, r: 4 },
		{ k: "path", d: "M16 8v5a3 3 0 0 0 6 0v-1a10 10 0 1 0-4 8" },
	],
	"mic": [
		{ k: "path", d: "M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z" },
		{ k: "path", d: "M19 10v2a7 7 0 0 1-14 0v-2" },
		{ k: "line", x1: 12, y1: 19, x2: 12, y2: 22 },
	],
	"mic-off": [
		{ k: "path", d: "M18.89 13.23A7.12 7.12 0 0 0 19 12v-2" },
		{ k: "path", d: "M5 10v2a7 7 0 0 0 12 5" },
		{ k: "path", d: "M15 9.34V5a3 3 0 0 0-5.68-1.33" },
		{ k: "path", d: "M9 9v3a3 3 0 0 0 5.12 2.12" },
		{ k: "line", x1: 12, y1: 19, x2: 12, y2: 22 },
		{ k: "path", d: "M2 2l20 20" },
	],
	"plug": [
		{ k: "path", d: "M12 22v-5" },
		{ k: "path", d: "M9 8V2" },
		{ k: "path", d: "M15 8V2" },
		{ k: "path", d: "M18 8v5a4 4 0 0 1-4 4h-4a4 4 0 0 1-4-4V8Z" },
	],
	"circle-user": [
		{ k: "circle", cx: 12, cy: 12, r: 10 },
		{ k: "circle", cx: 12, cy: 10, r: 3 },
		{ k: "path", d: "M7 20.662V19a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v1.662" },
	],
	"bell-off": [
		{ k: "path", d: "M10.268 21a2 2 0 0 0 3.464 0" },
		{ k: "path", d: "M17 17H4a1 1 0 0 1-.74-1.673C4.59 13.956 6 12.499 6 8a6 6 0 0 1 .258-1.742" },
		{ k: "path", d: "m2 2 20 20" },
		{ k: "path", d: "M8.668 3.01A6 6 0 0 1 18 8c0 2.687.77 4.653 1.707 6.05" },
	],
	"volume-2": [
		{ k: "path", d: "M11 4.702a.705.705 0 0 0-1.203-.498L6.413 7.587A1.4 1.4 0 0 1 5.416 8H3a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2.416a1.4 1.4 0 0 1 .997.413l3.383 3.384A.705.705 0 0 0 11 19.298z" },
		{ k: "path", d: "M16 9a5 5 0 0 1 0 6" },
		{ k: "path", d: "M19.364 18.364a9 9 0 0 0 0-12.728" },
	],
	"volume-x": [
		{ k: "path", d: "M11 4.702a.705.705 0 0 0-1.203-.498L6.413 7.587A1.4 1.4 0 0 1 5.416 8H3a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2.416a1.4 1.4 0 0 1 .997.413l3.383 3.384A.705.705 0 0 0 11 19.298z" },
		{ k: "line", x1: 22, y1: 9, x2: 16, y2: 15 },
		{ k: "line", x1: 16, y1: 9, x2: 22, y2: 15 },
	],
	"power": [
		{ k: "path", d: "M12 2v10" },
		{ k: "path", d: "M18.4 6.6a9 9 0 1 1-12.77.04" },
	],
	"file-text": [
		{ k: "path", d: "M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z" },
		{ k: "path", d: "M14 2v4a2 2 0 0 0 2 2h4" },
		{ k: "path", d: "M10 9H8" },
		{ k: "path", d: "M16 13H8" },
		{ k: "path", d: "M16 17H8" },
	],
	"video": [
		{ k: "path", d: "m16 13 5.223 3.482a.5.5 0 0 0 .777-.416V7.87a.5.5 0 0 0-.752-.432L16 10.5" },
		{ k: "rect", x: 2, y: 6, w: 14, h: 12, rx: 2 },
	],
	"heart": [
		{ k: "path", d: "M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z" },
	],
	"bookmark": [
		{ k: "path", d: "m19 21-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16z" },
	],
	"git-merge": [
		{ k: "circle", cx: 18, cy: 18, r: 3 },
		{ k: "circle", cx: 6, cy: 6, r: 3 },
		{ k: "path", d: "M6 21V9a9 9 0 0 0 9 9" },
	],
	"navigation": [
		{ k: "polygon", points: [[3, 11], [22, 2], [13, 21], [11, 13]] },
	],
	"git-fork": [
		{ k: "circle", cx: 12, cy: 18, r: 3 },
		{ k: "circle", cx: 6, cy: 6, r: 3 },
		{ k: "circle", cx: 18, cy: 6, r: 3 },
		{ k: "path", d: "M18 9v2c0 .6-.4 1-1 1H7c-.6 0-1-.4-1-1V9" },
		{ k: "path", d: "M12 12v3" },
	],
	"pin": [
		{ k: "path", d: "M12 17v5" },
		{ k: "path", d: "M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z" },
	],
	"x": [
		{ k: "path", d: "M18 6 6 18" },
		{ k: "path", d: "m6 6 12 12" },
	],
	"arrow-left-right": [
		{ k: "path", d: "M8 3 4 7l4 4" },
		{ k: "path", d: "M4 7h16" },
		{ k: "path", d: "m16 21 4-4-4-4" },
		{ k: "path", d: "M20 17H4" },
	],
};

/** 需要**填充**（`fill=currentColor`）而不是描边的图形：`Icon` 会按 key 判断。 */
export const FILLED: Record<string, string> = {
	"github":
		"M12 .297c-6.63 0-12 5.373-12 12 0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61C4.422 18.07 3.633 17.7 3.633 17.7c-1.087-.744.084-.729.084-.729 1.205.084 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495.998.108-.776.417-1.305.76-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.399 3-.405 1.02.006 2.04.138 3 .405 2.28-1.552 3.285-1.23 3.285-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 22.092 24 17.592 24 12.297c0-6.627-5.373-12-12-12",
	// Breadcrumbs Custom Separator 的实心 caret（文档 SVG viewBox 0 0 256 512
	// 均匀缩放 24/512、水平居中到 24 视框的结果）。
	"caret-right":
		"M16.29 11.05c0.478 0.591 0.445 1.458-0.103 2.006l-6 6c-0.431 0.431-1.073 0.558-1.636 0.323S7.62 18.6 7.62 18l0-12c0-0.605 0.366-1.153 0.928-1.388s1.205-0.103 1.636 0.323l6 6 0.103 0.113z",
	// Calendar Custom Navigation Icons 的实心 Material chevron（文档 SVG 原路径，
	// 24 视框免换算）。
	"chevron-left-solid": "M15.41 16.59L10.83 12l4.58-4.59L14 6l-6 6l6 6z",
	"chevron-right-solid": "M8.59 16.59L13.17 12L8.59 7.41L10 6l6 6l-6 6z",
	// Checkbox Custom Indicator 的实心心形（文档 SVG 原路径，24 视框免换算）。
	"heart-fill":
		"M12.62 20.81c-.34.12-.9.12-1.24 0C8.48 19.82 2 15.69 2 8.69 2 5.6 4.49 3.1 7.56 3.1c1.82 0 3.43.88 4.44 2.24a5.53 5.53 0 0 1 4.44-2.24C19.51 3.1 22 5.6 22 8.69c0 7-6.48 11.13-9.38 12.12Z",
};

/** 苹果平台上对应的 SF Symbol 名（macOS 11+ / iOS 13+ 起的名字）。 */
export const SF_SYMBOL: Record<string, string> = {
	"rocket": "paperplane",
	"circle-help": "questionmark.circle",
	"scale": "scalemass",
	"wrench": "wrench.and.screwdriver",
	"book": "book",
	"chevron-down": "chevron.down",
	"chevron-right": "chevron.right",
	"chevron-up": "chevron.up",
	"chevrons-up-down": "chevron.up.chevron.down",
	"search": "magnifyingglass",
	"panel-left": "sidebar.left",
	"message-circle": "bubble.left",
	"ellipsis": "ellipsis",
	"copy": "doc.on.doc",
	"pencil": "pencil",
	"inbox": "tray",
	"clipboard": "doc.on.clipboard",
	"check": "checkmark",
	"thumbs-up": "hand.thumbsup",
	"thumbs-down": "hand.thumbsdown",
	"arrow-left": "arrow.left",
	"arrow-right": "arrow.right",
	"arrow-up": "arrow.up",
	"align-left": "text.alignleft",
	"building": "building.2",
	"panels-top-left": "rectangle.split.3x1",
	"cuboid": "cube",
	"component": "square.grid.2x2",
	"boxes": "square.stack.3d.up",
	"layers": "square.3.layers.3d",
	"grid-2x2": "square.grid.2x2",
	"box": "shippingbox",
	"sparkles": "sparkles",
	"terminal": "terminal",
	"list": "list.bullet",
	"type": "textformat",
	"image": "photo",
	"toggle-left": "switch.2",
	"sliders-horizontal": "slider.horizontal.3",
	"palette": "paintpalette",
	"monitor": "display",
	"smartphone": "iphone",
	"frame": "rectangle.dashed",
	"ruler": "ruler",
	"settings": "gearshape",
	"sun": "sun.max",
	"moon": "moon",
	"external-link": "arrow.up.right.square",
	"link": "link",
	"mouse-pointer-click": "cursorarrow.click",
	"square-terminal": "terminal",
	"layout-dashboard": "rectangle.3.group",
	"panel-bottom": "rectangle.bottomthird.inset.filled",
	"plus": "plus",
	"trash-2": "trash",
	"mail": "envelope",
	"globe": "globe",
	"paperclip": "paperclip",
	"loader-circle": "arrow.2.circlepath",
	"shopping-bag": "bag",
	"receipt": "receipt",
	"credit-card": "creditcard",
	"rotate-ccw": "arrow.counterclockwise",
	"chevrons-down": "chevron.down.2",
	"circle-chevron-down": "chevron.down.circle",
	"minus": "minus",
	// 组件套件批（2026-10-25 全量复刻用）
	"qr-code": "qrcode",
	"ellipsis-vertical": "ellipsis",
	"square-pen": "square.and.pencil",
	"menu": "line.3.horizontal",
	"save": "square.and.arrow.down",
	"folder-open": "folder",
	"square-plus": "plus.square",
	"square": "square",
	"users": "person.2",
	"bell": "bell",
	"house": "house",
	"user": "person",
	"circle-check": "checkmark.circle",
	"info": "info.circle",
	"calendar": "calendar",
	"chevron-left": "chevron.left",
	"circle-dollar-sign": "dollarsign.circle",
	"lock-open": "lock.open",
	"triangle-alert": "exclamationmark.triangle",
	"arrow-up-from-line": "arrow.up.to.line",
	"hard-drive": "internaldrive",
	"star": "star",
	"ban": "prohibited",
	"circle-x": "xmark.circle",
	"undo-2": "arrow.uturn.backward",
	"redo-2": "arrow.uturn.forward",
	"bold": "bold",
	"italic": "italic",
	"underline": "underline",
	"strikethrough": "strikethrough",
	"align-center": "text.aligncenter",
	"align-justify": "text.justify",
	"scissors": "scissors",
	"circle-dashed": "circle.dashed",
	"eye": "eye",
	"eye-off": "eye.slash",
	"at-sign": "at",
	"mic": "mic",
	"mic-off": "mic.slash",
	"plug": "plug",
	"circle-user": "person.crop.circle",
	"bell-off": "bell.slash",
	"volume-2": "speaker.wave.2",
	"volume-x": "speaker.slash",
	"power": "power",
	"file-text": "doc.text",
	"video": "video",
	"heart": "heart",
	"bookmark": "bookmark",
	"git-fork": "arrow.triangle.branch",
	"git-merge": "arrow.triangle.merge",
	"navigation": "location.north",
	"pin": "pin",
	"x": "xmark",
	"arrow-left-right": "arrow.left.and.right",
};
