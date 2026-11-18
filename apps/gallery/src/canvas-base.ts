// 画布共享件（叶子模块）—— viewport 类型 / 缩放工具 / 工具档位。
//
// Canvas 与 CanvasToolbar 都要用这一小撮；单独放这里避免两者互相 import
// 成环（QuickJS 打包时循环初始化会报 binding 未初始化）。

import { MIN_SCALE, MAX_SCALE } from "./canvas-constants";

/** 画布工具：选中（点选 / 框选）与抓手（拖拽平移）。 */
export type CanvasTool = "select" | "hand";

export interface Viewport {
	x: number;
	y: number;
	scale: number;
}

/** 以 (cx, cy) 为锚缩放到 next：锚点在缩放前后落在屏幕同一位置。 */
export function zoomAt(v: Viewport, cx: number, cy: number, next: number): Viewport {
	const scale = Math.min(MAX_SCALE, Math.max(MIN_SCALE, next));
	const k = scale / v.scale;
	return { x: cx - (cx - v.x) * k, y: cy - (cy - v.y) * k, scale };
}

/** 供工具栏/测试读当前缩放百分比。 */
export function zoomPercent(v: Viewport): number {
	return Math.round(v.scale * 100);
}
