// AgentHead3D 人物造型：Q 版搪胶公仔风格，贴合 2D 肖像参考（`shared/ui/src/assets/portraits`）。
//
// 风格要点：厚实、圆润的立体塑形，靠精准剪影（帽形、卷发/炸毛轮廓、头巾褶皱、胡子形态）
// 与标志细节（发带、编织草帽、双角帽金边、珍珠吊坠）一眼认人。哑光搪胶质感，柔和渐变。
//
// 纯数据几何原语：
// - `shell`：贴头的厚发壳 / 头巾底壳。支持中分 V 形发际线（`partV`）、长发波浪（`wave`）、
//   贴面发带（`band`）。
// - `blobs`：超椭球（球 / 椭球 / 帽檐 / 帽筒 / 珍珠），支持倒梯形外扩（`taper < 0`）、
//   草帽编织纹理（`pattern: "straw"`）、高光珠光（`glossy`）。
// - `tubes`：沿 3D 样条曲线扫掠的变截面管道（波浪发束、爱因斯坦火焰炸毛、头巾交叉布带、
//   垂布褶皱、珍珠耳环吊杆、双角帽立体金边）。
// - `patches`：贴在脸上的立体软垫（络腮胡 / 浓密八字胡），支持锯齿/云朵波浪边缘（`scallop`）。
// - `bicorne`：拿破仑标志性钟形双翼双角帽（前后双瓣 + 立体编织金边）。
//
// 坐标与头部模型空间一致：头部半径约 1，x 向右、y 向下、z 朝镜头；
// 经度 0 = 正脸，纬度 -π/2 = 头顶。

import type { FaceId } from "./agent-face-portraits";

export type Vec3 = readonly [number, number, number];

/** 管道控制点：[x, y, z, rx, ry?]（ry 省略时等于 rx，形成圆管；不同时形成扁带）。 */
export type TubeNode = readonly [number, number, number, number, number?];

/** 厚发壳：从头顶沿曲面向下长到发际线；两侧可再竖直垂下成长发。 */
export interface ShellSpec {
	color: string;
	/** 正中发际线（从头顶沿曲面量的弧长，弧度）。 */
	front: number;
	/** 额角 → 两侧 / 后脑的发际线相对正中的下移量。 */
	temple: number;
	/** 中分 V 形额头缺口深度（正值让正中发际线向上拱起形成中分尖角）。 */
	partV?: number;
	/** 厚度（头部半径为 1）。 */
	thick: number;
	/** 发际线圆润收边的弧长（默认 0.18）。 */
	rim?: number;
	/** 两侧长发：从短（额头）过渡到长的角度区间 [w0, w1]（弧度，0 = 正前方）；不填 = 短发。 */
	long?: {
		w0: number;
		w1: number;
		/** 发丝离开头部曲面、开始竖直下垂的纬度。 */
		latTurn: number;
		/** 下垂长度；`backShort` 为后脑正中相对两侧缩短的比例。 */
		drop: number;
		backShort: number;
		/** 下垂段外扩（二次）。 */
		flare: number;
		/** 下垂段径向波浪起伏（振幅, 频率）。 */
		wave?: readonly [number, number];
	};
	/** 正中发缝颜色（蒙娜丽莎的中分）与长度（占发壳行数的比例，默认 0.45）。 */
	part?: string;
	partEnd?: number;
	/** 贴合发壳表面的发带（如蒙娜丽莎额前棕色薄纱发带）。 */
	band?: {
		color: string;
		/** 发带中心距头顶的弧长（弧度，正中处）。 */
		s0: number;
		/** 向两侧下移的弧长。 */
		sSide: number;
		/** 发带半宽（弧度）。 */
		halfWidth: number;
		/** 相对发壳表面的额外抬升厚度。 */
		lift: number;
	};
}

/** 超椭球体。 */
export interface BlobSpec {
	color: string;
	/** 中心（头部模型空间）。与 `at` 二选一。 */
	c?: Vec3;
	/** 贴在头表面：[经度, 纬度, 径向抬升]；局部 x 沿表面水平、y 沿表面向下、z 为表面法线。 */
	at?: Vec3;
	/** 三轴半径（局部）。 */
	r: Vec3;
	/** 方圆指数 [纵向, 横向]：1 = 椭球，→0 = 方 / 圆柱。默认 [1, 1]。 */
	e?: readonly [number, number];
	/** 只取上半（平底，开口朝下）；背面用暗色补上，看得到帽子内侧。 */
	half?: boolean;
	/** 水滴/倒梯形：正值向上收尖，负值向上微扩（林肯高礼帽筒）。 */
	taper?: number;
	/** 两端上翘量（负数 = 下垂）。 */
	bend?: number;
	/** 边缘下垂量（帽檐）。 */
	droop?: number;
	/** 绕 x 轴前后倾（正 = 向前压低，负 = 向后仰）。 */
	tilt?: number;
	/** 绕 z 轴（屏幕内）旋转。 */
	roll?: number;
	/** 与头部的前后关系：`"wrap"` 自动按视空间深度拆成头后 / 头前两段，彻底防穿模。 */
	layer?: "auto" | "front" | "back" | "wrap";
	/** 同一层内的绘制优先级（大的后画，默认 0）。 */
	order?: number;
	/** 沿赤道描边色。 */
	rim?: string;
	/** 表面纹理（如草帽编织网格）。 */
	pattern?: "straw";
	/** 珠光高光点（珍珠耳环）。 */
	glossy?: boolean;
	/** 光滑软体：只画剪影 + 径向渐变（蓬松发团 / 珍珠等圆润体），不逐面着色，最省。 */
	soft?: boolean;
	/** 网格分辨率 [纬向行数, 经向列数]，默认 [12, 20]。 */
	res?: readonly [number, number];
}

/** 沿 3D 样条曲线扫掠的变截面管道（发束、头巾布褶、垂布、金边、耳环杆）。 */
export interface TubeSpec {
	color: string;
	/** 至少 2 个控制点，自动 Catmull-Rom 平滑插值。 */
	pts: readonly TubeNode[];
	/** 沿路径细分段数（默认 16）与截面环点数（默认 10）。 */
	segs?: number;
	ring?: number;
	/** 两端是否收口（默认 true）。 */
	cap?: boolean;
	/** 截面压扁方向参考向量（默认 [0, 0, 1]，朝镜头扁平）。 */
	flatAxis?: Vec3;
	layer?: "auto" | "front" | "back" | "wrap";
	order?: number;
}

/** 脸上的软垫：经度 [-lon, lon]，上下边界 = a + b·n²（n = 经度归一化到 -1..1）。 */
export interface PatchSpec {
	color: string;
	lon: number;
	top: readonly [number, number];
	bottom: readonly [number, number];
	/** 中间最鼓处的厚度（头部半径为 1）。 */
	thick: number;
	/** 上沿波浪/毛绒起伏 [振幅, 频率]。 */
	topScallop?: readonly [number, number];
	/** 下沿波浪/毛绒起伏 [振幅, 频率]。 */
	bottomScallop?: readonly [number, number];
	/** 中央凹陷（正值让上沿正中略向下凹，如林肯下唇下方）。 */
	centerDip?: number;
	/** 网格分辨率 [纬向, 经向]，默认 [10, 32]。 */
	res?: readonly [number, number];
}

/** 拿破仑双角帽：钟形中央拱顶 + 左右展开尖翼 + 上沿立体编织金边。 */
export interface BicorneSpec {
	color: string;
	trimColor: string;
	/** 中心位置。 */
	c: Vec3;
	/** 左右半宽。 */
	halfW: number;
	/** 中央最高点高度。 */
	peakH: number;
	/** 翼尖下垂高度。 */
	tipDrop: number;
	/** 前后厚度半宽。 */
	depth: number;
	/** 绕 x 轴倾斜。 */
	tilt?: number;
	order?: number;
}

export interface CharacterSpec {
	id: AgentCharacterId;
	label: string;
	/** 对应的 2D 肖像（`agent-face-portraits`）。 */
	portrait?: FaceId;
	shell?: ShellSpec;
	blobs?: readonly BlobSpec[];
	tubes?: readonly TubeSpec[];
	patches?: readonly PatchSpec[];
	bicorne?: BicorneSpec;
	/** 头部半径缩放系数（相对 DRESSED_HEAD_R，默认 1；高帽/宽发略缩以防裁切）。 */
	headScale?: number;
	/** 头部在画布里的纵向偏移（逻辑像素，正 = 向下；高帽子要往下让一点）。 */
	offsetY?: number;
}

export type AgentCharacterId =
	| "none"
	| "monalisa"
	| "einstein"
	| "meisje"
	| "vangogh"
	| "napoleon"
	| "lincoln";

const SIDES = [-1, 1] as const;

/** 水平镜像一条管道控制点（用于左右对称发束）。 */
function mirrorNodes(pts: readonly TubeNode[], side: -1 | 1): TubeNode[] {
	return pts.map(([x, y, z, rx, ry]) =>
		ry === undefined ? [side * x, y, z, rx] : [side * x, y, z, rx, ry],
	);
}


/** 蓬松软团（剪影 + 渐变）：中心在头部模型空间。 */
function puff(color: string, c: Vec3, r: number, layer: BlobSpec["layer"] = "auto", order = 0): BlobSpec {
	return { color, c, r: [r, r * 0.9, r * 0.86], soft: true, layer, order };
}

/** 贴在脸上的软团（胡子 / 卷须）：`at` = [经度, 纬度, 抬升]，r = [横, 纵, 厚]。
 *  走 `"auto"` 层，转头到背面时自动退到头后，不会穿模浮在脸上。 */
function puffAt(color: string, at: Vec3, r: Vec3, order = 1): BlobSpec {
	return { color, at, r, soft: true, layer: "auto", order };
}

/** 左右对称的一组软团（x 取正值，自动镜像）。 */
function puffPairs(
	items: readonly (readonly [number, number, number, number, string])[],
	layer: BlobSpec["layer"],
	order = 0,
): BlobSpec[] {
	return items.flatMap(([x, y, z, r, col]) =>
		SIDES.map((s) => puff(col, [s * x, y, z], r, layer, order)),
	);
}

// ---------------------------------------------------------------------------
// 调色板（取自 shared/ui/src/assets/portraits/*.webp）
// ---------------------------------------------------------------------------

const MONA_HAIR = "#472916";
const MONA_HAIR_DARK = "#3a2011";
const MONA_BAND = "#946d4c";

const EINSTEIN_BRIGHT = "#f2f2f5";
const EINSTEIN_MID = "#d6d8de";
const EINSTEIN_BACK = "#bec2ca";

const TURBAN_BLUE = "#3472b2";
const TURBAN_BLUE_DARK = "#285d96";
const TURBAN_YELLOW = "#e8b93a";
const TURBAN_YELLOW_SHADE = "#d4a028";

const GINGER_BRIGHT = "#de6420";
const GINGER_MID = "#c95118";
const GINGER_DARK = "#a83e12";
const STRAW = "#f0cc4f";

const NAPOLEON_HAT = "#1f2429";
const NAPOLEON_GOLD = "#d4a438";

const LINCOLN_HAT = "#2c2f35";
const LINCOLN_BAND = "#1c1e22";
const LINCOLN_HAIR = "#2b2521";

// ---------------------------------------------------------------------------
// 6 位历史人物造型配置
// ---------------------------------------------------------------------------

export const AGENT_CHARACTERS: readonly CharacterSpec[] = [
	{ id: "none", label: "光头" },

	// 1. 蒙娜丽莎：深棕中分长发贴脸垂到肩 + 额前浅棕纱带；头顶饱满不露头皮，外轮廓柔和波浪
	{
		id: "monalisa",
		label: "蒙娜丽莎",
		portrait: "monalisa",
		headScale: 0.95,
		offsetY: 5,
		shell: {
			color: MONA_HAIR,
			front: 1.0,
			temple: 0.3,
			partV: 0.14,
			thick: 0.16,
			rim: 0.15,
			long: {
				w0: 0.78,
				w1: 1.28,
				latTurn: 0.28,
				drop: 0.64,
				backShort: 0.1,
				flare: 0.14,
				wave: [0.038, 7],
			},
			part: "#24130a",
			partEnd: 0.42,
			band: {
				color: MONA_BAND,
				s0: 0.62,
				sSide: 0.46,
				halfWidth: 0.068,
				lift: 0.032,
			},
		},
		blobs: [
			// 头顶饱满圆润的深棕发顶底衬（保证任意抬头/低头角度顶轮廓绝对光滑不秃顶）
			{ color: MONA_HAIR, c: [0, -0.34, -0.06], r: [1.06, 0.94, 1.02], soft: true, layer: "back", order: 0 },
			// 背后厚实的长发底衬（钟形，下宽上窄）
			{ color: MONA_HAIR_DARK, c: [0, 0.34, -0.44], r: [1.32, 1.08, 0.68], soft: true, layer: "back", order: 0 },
			{ color: MONA_HAIR_DARK, c: [0, 0.96, -0.26], r: [1.26, 0.38, 0.52], soft: true, layer: "back", order: 0 },
			// 两侧外轮廓的波浪卷（同色软团大幅重叠，外缘起伏、整体连成一片）
			...puffPairs(
				[
					[0.98, -0.36, -0.12, 0.34, MONA_HAIR_DARK],
					[1.12, 0.04, -0.14, 0.36, MONA_HAIR_DARK],
					[1.16, 0.44, -0.14, 0.36, MONA_HAIR_DARK],
					[1.12, 0.84, -0.16, 0.34, MONA_HAIR_DARK],
					[0.82, 1.06, -0.2, 0.32, MONA_HAIR_DARK],
				],
				"back",
				1,
			),
		],
		tubes: [
			// 两侧贴脸垂下的波浪长发（紧贴脸颊外缘不穿模，发尾自然内扣；wrap 按深度分前后）
			...SIDES.map(
				(s): TubeSpec => ({
					color: MONA_HAIR,
					segs: 24,
					ring: 12,
					layer: "wrap",
					order: 2,
					pts: mirrorNodes(
						[
							[0.7, -0.74, 0.54, 0.14, 0.11],
							[0.96, -0.38, 0.44, 0.21, 0.16],
							[1.06, -0.02, 0.34, 0.23, 0.17],
							[1.0, 0.34, 0.32, 0.23, 0.17],
							[1.08, 0.68, 0.24, 0.23, 0.17],
							[0.94, 0.98, 0.18, 0.2, 0.15],
							[0.72, 1.1, 0.12, 0.14, 0.11],
						],
						s,
					),
				}),
			),
		],
	},

	// 2. 爱因斯坦：一圈云朵般蓬松的白 / 灰乱发（顶部与两侧向外炸开 + 外圈卷曲发梢）+ 云朵状白胡子
	{
		id: "einstein",
		label: "爱因斯坦",
		portrait: "einstein",
		headScale: 0.82,
		offsetY: 14,
		shell: { color: EINSTEIN_MID, front: 0.72, temple: 0.72, thick: 0.1 },
		blobs: [
			// 后脑与头顶发底（转头时不露头皮）
			{ color: EINSTEIN_BACK, c: [0, -0.44, -0.46], r: [1.18, 1.0, 0.76], soft: true, layer: "back" },
			// 头后一整圈灰色蓬发（大团、互相重叠，融成云朵剪影）
			...puffPairs(
				[
					[0.62, -1.24, -0.22, 0.42, EINSTEIN_BACK],
					[1.08, -0.9, -0.2, 0.44, EINSTEIN_MID],
					[1.46, -0.52, -0.26, 0.4, EINSTEIN_BACK],
					[1.36, -0.08, -0.2, 0.42, EINSTEIN_MID],
					[1.62, 0.2, -0.32, 0.32, EINSTEIN_BACK],
					[1.12, 0.36, -0.2, 0.36, EINSTEIN_MID],
					[0.96, 0.7, -0.3, 0.26, EINSTEIN_BACK],
				],
				"back",
				0,
			),
			puff(EINSTEIN_BACK, [0, -1.48, -0.22], 0.42, "back", 0),
			// 前排亮白蓬发：盖住发际线与头顶两侧（auto 防止转到侧面穿模）
			puff(EINSTEIN_BRIGHT, [0, -1.16, 0.12], 0.44, "auto", 2),
			...puffPairs(
				[
					[0.5, -1.08, 0.18, 0.38, EINSTEIN_BRIGHT],
					[0.92, -0.86, 0.02, 0.36, EINSTEIN_BRIGHT],
				],
				"auto",
				1,
			),
			...puffPairs(
				[
					[1.12, -0.46, -0.04, 0.36, EINSTEIN_BRIGHT],
					[1.12, 0.02, -0.06, 0.32, EINSTEIN_BRIGHT],
				],
				"back",
				1,
			),
			// 云朵状白胡子：一大团 + 两侧各一团，同色重叠
			puffAt(EINSTEIN_BRIGHT, [0, 0.45, 1.01], [0.3, 0.11, 0.08], 2),
			puffAt(EINSTEIN_BRIGHT, [-0.26, 0.49, 1.01], [0.16, 0.1, 0.07], 1),
			puffAt(EINSTEIN_BRIGHT, [0.26, 0.49, 1.01], [0.16, 0.1, 0.07], 1),
		],
		tubes: [
			// 外圈向上与向两侧卷翘的标志性火焰状白发束（贴合 Einstein.webp 剪影）
			...SIDES.map(
				(s): TubeSpec => ({
					color: EINSTEIN_BRIGHT,
					segs: 14,
					layer: "back",
					order: 2,
					pts: mirrorNodes(
						[
							[0.96, -0.82, -0.1, 0.26, 0.2],
							[1.34, -0.96, -0.16, 0.19, 0.15],
							[1.58, -1.18, -0.22, 0.06, 0.05],
						],
						s,
					),
				}),
			),
			...SIDES.map(
				(s): TubeSpec => ({
					color: EINSTEIN_MID,
					segs: 14,
					layer: "back",
					order: 1,
					pts: mirrorNodes(
						[
							[1.16, -0.16, -0.14, 0.24, 0.19],
							[1.56, -0.26, -0.2, 0.17, 0.13],
							[1.82, -0.06, -0.24, 0.055, 0.045],
						],
						s,
					),
				}),
			),
		],
	},

	// 3. 珍珠少女：交叉缠绕褶皱钴蓝头巾 + 右侧宽大褶皱黄垂布 + 带细吊杆的亮面珍珠耳环
	{
		id: "meisje",
		label: "珍珠少女",
		portrait: "meisje",
		headScale: 0.94,
		offsetY: 4,
		shell: {
			color: TURBAN_BLUE_DARK,
			front: 0.82,
			temple: 0.85,
			partV: 0.14,
			thick: 0.16,
			rim: 0.14,
		},
		blobs: [
			// 头巾顶部饱满圆润的包裹隆起（固定在头后层，低头时绝不压脸）
			{ color: TURBAN_BLUE, c: [0.06, -0.62, -0.22], r: [1.14, 0.8, 1.06], soft: true, layer: "back", order: 0 },
			// 标志性亮面大珍珠（带高光点！略外移避免转头贴进下颌）
			{
				color: "#e6e5df",
				c: [1.0, 0.95, 0.22],
				r: [0.165, 0.17, 0.165],
				layer: "auto",
				order: 6,
				glossy: true,
				soft: true,
			},
		],
		tubes: [
			// 交叉缠绕布带 1：从左太阳穴斜向右上方，再绕到右耳侧下垂（wrap 按深度防转头穿模）
			{
				color: TURBAN_BLUE,
				segs: 24,
				ring: 12,
				layer: "wrap",
				order: 2,
				pts: [
					[-1.12, -0.05, 0.34, 0.2, 0.12],
					[-0.78, -0.68, 0.76, 0.24, 0.13],
					[-0.08, -0.88, 0.88, 0.26, 0.14],
					[0.64, -0.64, 0.78, 0.26, 0.14],
					[1.12, -0.14, 0.44, 0.24, 0.15],
					[1.08, 0.44, 0.22, 0.2, 0.14],
				],
			},
			// 交叉缠绕布带 2：从左额下沿斜向右上方交叉叠压
			{
				color: "#3d7fc2",
				segs: 22,
				ring: 12,
				layer: "wrap",
				order: 3,
				pts: [
					[-1.08, 0.22, 0.28, 0.19, 0.12],
					[-0.64, -0.44, 0.84, 0.23, 0.13],
					[0.14, -0.78, 0.86, 0.24, 0.13],
					[0.86, -0.58, 0.6, 0.23, 0.13],
					[1.18, -0.04, 0.16, 0.21, 0.14],
				],
			},
			// 顶部外圈缠绕布带 3：拉高头巾顶部轮廓并增加层次褶皱
			{
				color: TURBAN_BLUE_DARK,
				segs: 22,
				ring: 12,
				layer: "wrap",
				order: 1,
				pts: [
					[-0.94, -0.66, 0.28, 0.24, 0.16],
					[-0.26, -1.1, 0.44, 0.28, 0.18],
					[0.48, -1.04, 0.38, 0.28, 0.18],
					[1.08, -0.56, 0.12, 0.26, 0.17],
					[1.18, 0.12, -0.06, 0.22, 0.16],
				],
			},
			// 右侧垂下的宽大金黄色布巾（双褶并行，呈现自然垂坠布褶！）
			{
				color: TURBAN_YELLOW,
				segs: 18,
				ring: 12,
				layer: "back",
				order: 2,
				flatAxis: [0, 0, 1],
				pts: [
					[1.02, -0.22, -0.24, 0.22, 0.14],
					[1.16, 0.22, -0.28, 0.28, 0.15],
					[1.22, 0.72, -0.26, 0.3, 0.15],
					[1.26, 1.14, -0.22, 0.26, 0.14],
				],
			},
			{
				color: TURBAN_YELLOW_SHADE,
				segs: 16,
				ring: 10,
				layer: "back",
				order: 1,
				flatAxis: [0, 0, 1],
				pts: [
					[0.88, -0.1, -0.34, 0.2, 0.12],
					[0.98, 0.36, -0.36, 0.24, 0.13],
					[1.0, 0.84, -0.34, 0.25, 0.13],
					[0.98, 1.1, -0.32, 0.22, 0.12],
				],
			},
			// 珍珠耳环细白吊杆
			{
				color: "#f2f0ea",
				segs: 8,
				ring: 8,
				layer: "auto",
				order: 5,
				pts: [
					[1.06, 0.56, 0.22, 0.028, 0.028],
					[1.02, 0.76, 0.22, 0.026, 0.026],
					[1.0, 0.88, 0.22, 0.024, 0.024],
				],
			},
		],
	},

	// 4. 梵高：宽檐编织草帽 + 帽檐下火橙色卷曲刘海与两侧蓬松卷发 + 锯齿状下巴络腮胡（无八字胡）
	{
		id: "vangogh",
		label: "梵高",
		portrait: "vangogh",
		headScale: 0.88,
		offsetY: 14,
		shell: { color: GINGER_MID, front: 0.98, temple: 0.72, thick: 0.1 },
		blobs: [
			// 背后橙红蓬松卷发底衬
			{ color: GINGER_DARK, c: [0, 0.08, -0.48], r: [1.22, 0.92, 0.68], soft: true, layer: "back" },
			// 宽大柔和下垂的编织草帽帽檐（wrap：后半帽檐退到头后，前半盖在额前，绝不穿模）
			{
				color: STRAW,
				c: [0, -0.62, 0.02],
				r: [1.76, 0.088, 1.62],
				e: [0.36, 1],
				droop: 0.24,
				tilt: -0.05,
				layer: "wrap",
				order: 10,
				pattern: "straw",
				res: [14, 56],
			},
			// 圆润饱满的草帽帽顶
			{
				color: STRAW,
				c: [0, -0.7, -0.02],
				r: [0.98, 0.64, 0.92],
				e: [0.68, 1],
				half: true,
				tilt: -0.05,
				layer: "wrap",
				order: 11,
				pattern: "straw",
				res: [16, 44],
			},
			// 两侧帽檐下蓬松外翻的火橙卷发（同色软团重叠成一簇）
			...puffPairs(
				[
					[0.98, -0.44, 0.16, 0.3, GINGER_BRIGHT],
					[1.14, -0.1, 0.02, 0.31, GINGER_BRIGHT],
					[1.1, 0.26, -0.1, 0.28, GINGER_MID],
					[0.98, 0.54, -0.18, 0.24, GINGER_MID],
				],
				"back",
				1,
			),
			// 卷曲络腮胡：沿下颌一圈重叠的毛团
			puffAt(GINGER_BRIGHT, [-1.26, 0.68, 1.02], [0.2, 0.16, 0.09], 1),
			puffAt(GINGER_BRIGHT, [-1.01, 0.79, 1.02], [0.2, 0.16, 0.09], 1),
			puffAt(GINGER_BRIGHT, [-0.76, 0.87, 1.02], [0.2, 0.16, 0.09], 1),
			puffAt(GINGER_BRIGHT, [-0.50, 0.93, 1.02], [0.2, 0.16, 0.09], 1),
			puffAt(GINGER_BRIGHT, [-0.25, 0.97, 1.02], [0.2, 0.16, 0.09], 1),
			puffAt(GINGER_BRIGHT, [0.00, 0.98, 1.02], [0.2, 0.16, 0.09], 1),
			puffAt(GINGER_BRIGHT, [0.25, 0.97, 1.02], [0.2, 0.16, 0.09], 1),
			puffAt(GINGER_BRIGHT, [0.50, 0.93, 1.02], [0.2, 0.16, 0.09], 1),
			puffAt(GINGER_BRIGHT, [0.76, 0.87, 1.02], [0.2, 0.16, 0.09], 1),
			puffAt(GINGER_BRIGHT, [1.01, 0.79, 1.02], [0.2, 0.16, 0.09], 1),
			puffAt(GINGER_BRIGHT, [1.26, 0.68, 1.02], [0.2, 0.16, 0.09], 1),
		],
		tubes: [
			// 额前帽檐下探出的 4 缕卷曲火橙色刘海（wrap 按深度防侧面穿模）
			{
				color: GINGER_BRIGHT,
				segs: 14,
				ring: 9,
				layer: "wrap",
				order: 3,
				pts: [
					[-0.58, -0.64, 0.82, 0.16, 0.11],
					[-0.74, -0.44, 0.88, 0.14, 0.1],
					[-0.64, -0.26, 0.92, 0.05, 0.04],
				],
			},
			{
				color: GINGER_BRIGHT,
				segs: 14,
				ring: 9,
				layer: "wrap",
				order: 4,
				pts: [
					[-0.26, -0.68, 0.94, 0.17, 0.11],
					[-0.38, -0.44, 0.99, 0.14, 0.09],
					[-0.48, -0.28, 0.98, 0.045, 0.04],
				],
			},
			{
				color: GINGER_MID,
				segs: 14,
				ring: 9,
				layer: "wrap",
				order: 4,
				pts: [
					[0.06, -0.68, 0.96, 0.16, 0.11],
					[-0.08, -0.46, 1.02, 0.13, 0.09],
					[-0.22, -0.34, 1.02, 0.045, 0.04],
				],
			},
			{
				color: GINGER_BRIGHT,
				segs: 14,
				ring: 9,
				layer: "wrap",
				order: 3,
				pts: [
					[0.44, -0.64, 0.86, 0.17, 0.11],
					[0.64, -0.44, 0.88, 0.14, 0.1],
					[0.48, -0.28, 0.94, 0.045, 0.04],
				],
			},
		],
		patches: [
			// 沿下颌线包裹下巴的火橙络腮胡底（边缘只轻微起伏，卷曲感交给上面的软团）
			{
				color: GINGER_MID,
				lon: 1.46,
				top: [0.6, -0.36],
				bottom: [1.3, -0.4],
				thick: 0.12,
				topScallop: [0.03, 9],
				bottomScallop: [0.03, 8],
				res: [10, 36],
			},
		],
	},

	// 5. 拿破仑：高耸钟形拱顶 + 宽展尖角双翼黑双角帽 + 贯穿全上沿的粗编织金边（简洁贴额，无杂乱刘海）
	{
		id: "napoleon",
		label: "拿破仑",
		portrait: "napoleon",
		headScale: 0.88,
		offsetY: 16,
		bicorne: {
			color: NAPOLEON_HAT,
			trimColor: NAPOLEON_GOLD,
			c: [0, -0.44, -0.02],
			halfW: 1.88,
			peakH: 1.24,
			tipDrop: 0.26,
			depth: 0.56,
			tilt: -0.05,
			order: 10,
		},
	},

	// 6. 林肯：微上扩高礼帽（完整入画不裁切）+ 深色帽带 + 帽檐下羽毛状鬓发 + 饱满下巴络腮胡
	{
		id: "lincoln",
		label: "林肯",
		portrait: "lincoln",
		headScale: 0.79,
		offsetY: 40,
		shell: { color: LINCOLN_HAIR, front: 0.96, temple: 0.78, thick: 0.1 },
		blobs: [
			// 厚实微卷的高礼帽帽檐（wrap：后半帽檐退到头后，前半盖在额前，绝不穿模）
			{
				color: LINCOLN_HAT,
				c: [0, -0.82, 0.02],
				r: [1.36, 0.095, 1.24],
				e: [0.42, 1],
				droop: 0.07,
				tilt: -0.05,
				layer: "wrap",
				order: 10,
				res: [12, 48],
			},
			// 经典微上扩高礼帽帽筒（taper < 0 顶部略宽，48 经向分段丝滑圆润）
			{
				color: LINCOLN_HAT,
				c: [0, -1.56, -0.02],
				r: [0.84, 0.78, 0.78],
				e: [0.16, 1],
				taper: -0.12,
				tilt: -0.05,
				layer: "wrap",
				order: 11,
				res: [16, 48],
			},
			// 帽筒底部深黑缎面帽带
			{
				color: LINCOLN_BAND,
				c: [0, -1.04, 0.0],
				r: [0.855, 0.17, 0.795],
				e: [0.22, 1],
				tilt: -0.05,
				layer: "wrap",
				order: 12,
				res: [10, 48],
			},
			// 帽檐下两侧蓬松的鬓发（同色重叠），向下汇入络腮胡
			...puffPairs(
				[
					[0.9, -0.56, 0.1, 0.3, LINCOLN_HAIR],
					[1.02, -0.2, 0.0, 0.31, LINCOLN_HAIR],
					[0.98, 0.16, -0.06, 0.28, LINCOLN_HAIR],
				],
				"back",
				1,
			),
		],
		patches: [
			// 厚实、边缘柔和起伏的经典林肯络腮胡（无上唇胡，下唇处微凹）
			{
				color: LINCOLN_HAIR,
				lon: 1.66,
				top: [0.56, -0.44],
				bottom: [1.44, -0.48],
				thick: 0.17,
				topScallop: [0.032, 7],
				bottomScallop: [0.028, 8],
				centerDip: 0.06,
				res: [12, 44],
			},
		],
	},
];

export const AGENT_CHARACTER_IDS: readonly AgentCharacterId[] = AGENT_CHARACTERS.map((c) => c.id);

export function characterSpec(id: AgentCharacterId | undefined): CharacterSpec {
	return AGENT_CHARACTERS.find((c) => c.id === id) ?? AGENT_CHARACTERS[0]!;
}
