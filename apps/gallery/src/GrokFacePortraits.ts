// GrokFace 的底图：用户提供的 12 张「空白脸」名人肖像，作为表情的载体。
//
// 素材来源：用户 2026-11-09 放在 `~/Downloads/png/`（11 张）与
// `~/Downloads/zipic/Einstein.webp`（1 张），仅作画廊演示用，未附许可证文件。
// 每张的 `face` 是空白肤色区域在本图内的归一化矩形 [x, y, w, h]，由像素
// 肤色连通域量得；表情按这个矩形缩放落位，不按整张图硬套。

import type { ImageAsset } from "nsh";

import monalisa from "./assets/portraits/Monalisa.webp";
import napoleon from "./assets/portraits/Napoleon.webp";
import vangogh from "./assets/portraits/Vangogh.webp";
import zeus from "./assets/portraits/Zeus.webp";
import beethoven from "./assets/portraits/Beethoven.webp";
import columbus from "./assets/portraits/Columbus.webp";
import davinci from "./assets/portraits/Davinci.webp";
import descartes from "./assets/portraits/Descartes.webp";
import einstein from "./assets/portraits/Einstein.webp";
import joan from "./assets/portraits/Joan-of-arc.webp";
import lincoln from "./assets/portraits/Lincoln.webp";
import meisje from "./assets/portraits/Meisje.webp";

export interface PortraitSpec {
	/** 选择器上的短名。 */
	label: string;
	src: ImageAsset;
	/** 空白脸区域的归一化矩形 [x, y, w, h]（相对本图宽高）。 */
	face: readonly [number, number, number, number];
}

/** 前四张是本次对话里贴出来的，其余是同一套素材的剩余成员。 */
export const PORTRAITS: PortraitSpec[] = [
	{ label: "蒙娜丽莎", src: monalisa, face: [0.1484, 0.2148, 0.5273, 0.5352] },
	{ label: "拿破仑", src: napoleon, face: [0.2344, 0.4844, 0.418, 0.332] },
	{ label: "梵高", src: vangogh, face: [0.25, 0.418, 0.4492, 0.3906] },
	{ label: "宙斯", src: zeus, face: [0.1953, 0.2383, 0.4805, 0.375] },
	{ label: "贝多芬", src: beethoven, face: [0.1758, 0.3984, 0.4688, 0.5] },
	{ label: "哥伦布", src: columbus, face: [0.1992, 0.2891, 0.4805, 0.457] },
	{ label: "达芬奇", src: davinci, face: [0.207, 0.1445, 0.4609, 0.4375] },
	{ label: "笛卡尔", src: descartes, face: [0.1484, 0.2148, 0.5, 0.5586] },
	{ label: "爱因斯坦", src: einstein, face: [0.2461, 0.3477, 0.4258, 0.4922] },
	{ label: "贞德", src: joan, face: [0.1367, 0.3711, 0.5742, 0.5391] },
	{ label: "林肯", src: lincoln, face: [0.168, 0.4766, 0.4922, 0.4219] },
	{ label: "珍珠少女", src: meisje, face: [0.0547, 0.3125, 0.6367, 0.625] },
];
