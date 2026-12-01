// Calibration specs for the 12 blank-face portraits (metadata only, no image assets).
//
// Each host app (shared/ui / apps/gallery) imports its own portrait assets and maps them
// by `FaceId`. `face` is the normalized [x, y, w, h] bounding box of the blank face area.

export type FaceId =
	| "monalisa"
	| "napoleon"
	| "vangogh"
	| "zeus"
	| "beethoven"
	| "columbus"
	| "davinci"
	| "descartes"
	| "einstein"
	| "joan"
	| "lincoln"
	| "meisje";

export interface FaceSpec {
	id: FaceId;
	/** Short display label for portrait selectors. */
	label: string;
	/** Normalized [x, y, w, h] rectangle of the blank face area relative to portrait bounds. */
	face: readonly [number, number, number, number];
}

export const FACE_SPECS: FaceSpec[] = [
	{ id: "monalisa", label: "Mona Lisa", face: [0.1484, 0.2148, 0.5273, 0.5352] },
	{ id: "napoleon", label: "Napoleon", face: [0.2344, 0.4844, 0.418, 0.332] },
	{ id: "vangogh", label: "Van Gogh", face: [0.25, 0.418, 0.4492, 0.3906] },
	{ id: "zeus", label: "Zeus", face: [0.1953, 0.2383, 0.4805, 0.375] },
	{ id: "beethoven", label: "Beethoven", face: [0.1758, 0.3984, 0.4688, 0.5] },
	{ id: "columbus", label: "Columbus", face: [0.1992, 0.2891, 0.4805, 0.457] },
	{ id: "davinci", label: "Da Vinci", face: [0.207, 0.1445, 0.4609, 0.4375] },
	{ id: "descartes", label: "Descartes", face: [0.1484, 0.2148, 0.5, 0.5586] },
	{ id: "einstein", label: "Einstein", face: [0.2461, 0.3477, 0.4258, 0.4922] },
	{ id: "joan", label: "Joan of Arc", face: [0.1367, 0.3711, 0.5742, 0.5391] },
	{ id: "lincoln", label: "Lincoln", face: [0.168, 0.4766, 0.4922, 0.4219] },
	{ id: "meisje", label: "Pearl Girl", face: [0.0547, 0.3125, 0.6367, 0.625] },
];

export const FACE_IDS: FaceId[] = FACE_SPECS.map((spec) => spec.id);

export const FACE_BY_ID: Record<FaceId, FaceSpec> = Object.fromEntries(
	FACE_SPECS.map((spec) => [spec.id, spec]),
) as Record<FaceId, FaceSpec>;
