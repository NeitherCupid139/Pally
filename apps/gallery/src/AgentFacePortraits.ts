// Portrait backdrop mapping for Gallery: face-box specs live in shared/components/src/kit/agent-face-portraits.ts.

import type { ImageAsset } from "nsh";
import type { AgentFacePortrait } from "../../../shared/components/src/kit/agent-face";
import {
	FACE_SPECS,
	type FaceId,
} from "../../../shared/components/src/kit/agent-face-portraits";
import { MONA_LISA_TSX_PORTRAIT } from "../../../shared/components/src/kit/mona-lisa-portrait";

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

export const FACE_IMAGES: Record<FaceId, ImageAsset> = {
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

export const PORTRAITS: AgentFacePortrait[] = FACE_SPECS.map((spec) => ({
	label: spec.label,
	src: FACE_IMAGES[spec.id],
	face: spec.face,
}));

export const MONA_LISA_IMAGE_PORTRAIT: AgentFacePortrait = PORTRAITS[0]!;

/** All gallery portraits including the procedural TSX Mona Lisa right next to the WebP original. */
export const GALLERY_PORTRAITS: AgentFacePortrait[] = [
	MONA_LISA_IMAGE_PORTRAIT,
	MONA_LISA_TSX_PORTRAIT,
	...PORTRAITS.slice(1),
];
