// GrokBot 表情脸的 12 张空白脸肖像标定（不含图片资源）。
//
// 各宿主（shared/ui / apps/gallery）自己 `import` 同名底图，按这里的 id 映射；
// `face` 是空白肤色区域在本图内的归一化矩形 [x, y, w, h]，由像素肤色连通域量得。
// 肖像素材由用户提供，仅作演示与助理头像使用。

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
	/** 选择器上的短名。 */
	label: string;
	/** 空白脸区域的归一化矩形 [x, y, w, h]（相对本图宽高）。 */
	face: readonly [number, number, number, number];
}

export const FACE_SPECS: FaceSpec[] = [
	{ id: "monalisa", label: "蒙娜丽莎", face: [0.1484, 0.2148, 0.5273, 0.5352] },
	{ id: "napoleon", label: "拿破仑", face: [0.2344, 0.4844, 0.418, 0.332] },
	{ id: "vangogh", label: "梵高", face: [0.25, 0.418, 0.4492, 0.3906] },
	{ id: "zeus", label: "宙斯", face: [0.1953, 0.2383, 0.4805, 0.375] },
	{ id: "beethoven", label: "贝多芬", face: [0.1758, 0.3984, 0.4688, 0.5] },
	{ id: "columbus", label: "哥伦布", face: [0.1992, 0.2891, 0.4805, 0.457] },
	{ id: "davinci", label: "达芬奇", face: [0.207, 0.1445, 0.4609, 0.4375] },
	{ id: "descartes", label: "笛卡尔", face: [0.1484, 0.2148, 0.5, 0.5586] },
	{ id: "einstein", label: "爱因斯坦", face: [0.2461, 0.3477, 0.4258, 0.4922] },
	{ id: "joan", label: "贞德", face: [0.1367, 0.3711, 0.5742, 0.5391] },
	{ id: "lincoln", label: "林肯", face: [0.168, 0.4766, 0.4922, 0.4219] },
	{ id: "meisje", label: "珍珠少女", face: [0.0547, 0.3125, 0.6367, 0.625] },
];

export const FACE_IDS: FaceId[] = FACE_SPECS.map((spec) => spec.id);

export const FACE_BY_ID: Record<FaceId, FaceSpec> = Object.fromEntries(
	FACE_SPECS.map((spec) => [spec.id, spec]),
) as Record<FaceId, FaceSpec>;
