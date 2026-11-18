// 卡片帧的三端档：移动端 / 平板 / 电脑（人工指示 2026-11-18，替代原小 2×2 / 中 4×2）。
//
// 档位只约束**卡片帧宽**与卡片示例的形态：移动端 402（手机屏宽口径，卡片整宽
// 紧凑形态）、平板 567（卡片半宽形态）、电脑 760（桌面 4 列口径 181×4 + 3×12，
// 卡片整宽宽形态）。高度交给卡片自己——卡片按测得宽度在三档里重排自己
// （`TodoCard` / `CountdownCard` 的 `size` + measured）。画布（Canvas.tsx）按
// 这里的档位定卡片帧宽，工具栏放档位切换。
//
// 所有卡片帧共用同一个档位信号：翻页回来还是上次选的那一档。

import { signal } from "nsh";
import type { IconsName } from "../../../shared/components/src/Icons";
import { CATEGORY_NAV } from "./nav";

/** 卡片示例自己的形态口径（半宽紧凑 / 整宽），三端各映射到一档。 */
export type CardSize = "s" | "m";

/** 三端档位。 */
export type DeviceSize = "mobile" | "tablet" | "desktop";

export const DEVICE_SIZE_SPEC: Record<
	DeviceSize,
	{ label: string; icon: IconsName; width: number; card: CardSize }
> = {
	mobile: { label: "移动端", icon: "smartphone", width: 402, card: "m" },
	tablet: { label: "平板", icon: "tablet", width: 567, card: "s" },
	desktop: { label: "电脑", icon: "monitor", width: 760, card: "m" },
};

/** 切换顺序（移动端 → 平板 → 电脑）。 */
export const DEVICE_SIZE_ORDER: DeviceSize[] = ["mobile", "tablet", "desktop"];

/** 当前档位：卡片帧共用，翻页保留。默认电脑档（旧「中 4×2」的宽度口径）。 */
const deviceSize = signal<DeviceSize>("desktop");

/** 卡片示例拿当前形态用（卡片把自己的 `size` 设成它，就会按端重排）。 */
export function galleryCardSize(): CardSize {
	return DEVICE_SIZE_SPEC[deviceSize()].card;
}

/** 画布 / 工具栏拿当前档位用。 */
export function galleryDeviceSize(): DeviceSize {
	return deviceSize();
}

/** 工具栏的档位切换写这里。 */
export function setDeviceSize(size: DeviceSize): void {
	deviceSize.set(size);
}

/** 档位帧宽（画布帧与测试共用）。 */
export function cardSlotWidth(size: DeviceSize): number {
	return DEVICE_SIZE_SPEC[size].width;
}

/** 拿规格的帧：六个「卡片 · …」分组里的全部条目，加上数据展示里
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

/** 这一帧是不是有规格的卡片帧。 */
export function isCardPage(id: string): boolean {
	return CARD_PAGES.has(id);
}
