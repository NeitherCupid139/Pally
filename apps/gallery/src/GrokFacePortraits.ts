// 画廊用的肖像底图映射：脸框标定在 shared/components 的 grok-face-portraits.ts，
// 这里只负责把 id 指到画廊自己的 `src/assets/portraits/*.webp`。

import type { ImageAsset } from "nsh";
import type { GrokFacePortrait } from "../../../shared/components/src/kit/grok-face";
import {
	FACE_SPECS,
	type FaceId,
} from "../../../shared/components/src/kit/grok-face-portraits";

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

const FACE_IMAGES: Record<FaceId, ImageAsset> = {
	monalisa,
	napoleon,
	vangogh,
	zeus,
	beethoven,
	columbus,
	davinci,
	descartes,
	einstein,
	joan,
	lincoln,
	meisje,
};

/** 前四张是本次对话里贴出来的，其余是同一套素材的剩余成员。 */
export const PORTRAITS: GrokFacePortrait[] = FACE_SPECS.map((spec) => ({
	label: spec.label,
	src: FACE_IMAGES[spec.id],
	face: spec.face,
}));
