// 助理头像用的 12 张空白脸底图：id → 本 app 的 `src/assets/portraits/*.webp`。
// 脸框标定在 shared/components 的 grok-face-portraits.ts。

import type { ImageAsset } from "nsh";
import type { GrokFacePortrait } from "../../components/src/kit/grok-face";
import {
	FACE_BY_ID,
	FACE_SPECS,
	type FaceId,
} from "../../components/src/kit/grok-face-portraits";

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

export const FACE_PORTRAITS: GrokFacePortrait[] = FACE_SPECS.map((spec) => ({
	label: spec.label,
	src: FACE_IMAGES[spec.id],
	face: spec.face,
}));

export function facePortrait(id: FaceId): GrokFacePortrait {
	const spec = FACE_BY_ID[id] ?? FACE_SPECS[0]!;
	return { label: spec.label, src: FACE_IMAGES[spec.id], face: spec.face };
}
