// AgentHead3D 造型库：13 款基于 open-bot-avatar 真实体积切片的精致多色 2.5D/3D 物件。
//
// 每个造型遵循 open-bot-avatar 100×100 视框契约：
// - 外轮廓顺时针绕行，镂空（杯耳、奖杯耳等）逆时针绕行（nonzero 填充规则）；
// - `oba/volume.ts` 由轮廓精确推演 3D 高度场（inflate / revolve-y）并生成平滑无碎片 Z 轴截面；
// - 每个独立部件配置 `partColors`（多色分体）、可选 `partZOffsets`（真实 3D 前后错落）与 `gloss`（光泽度），
//   中空容器通过 `topOpenings` 按真实 3D 水平圆面投影渲染立体开口与内容物（泥土/咖啡/杯腔）。
//
// 其中 plant / mug / bulb / rocket / console 的基础轮廓源自
// open-bot-avatar (MIT License, Dominik Scholz)。

import type { AvatarDefinition, AvatarEyes } from "./oba/types";

export type AgentCharacterId =
	| "plant"
	| "book"
	| "mug"
	| "bulb"
	| "cactus"
	| "camera"
	| "alarm"
	| "rocket"
	| "headphones"
	| "console"
	| "trophy"
	| "apple"
	| "tv";

export interface SurfaceDetailSpec {
	/** 所属宿主部件索引（用于裁切与深度绑定）。 */
	partIdx: number;
	/** 100×100 视框下的 SVG 路径。 */
	d: string;
	/** 填充色（与 stroke 二选一）。 */
	fill?: string;
	/** 描边色。 */
	stroke?: string;
	/** 描边宽（100×100 视框单位）。 */
	strokeWidth?: number;
	/**
	 * 投影与遮挡方式：
	 * - `"front"`（默认）：贴合宿主部件前表面（在宿主最前切片后绘制，自动被前方其他部件遮挡）；
	 * - `"wrap"`：包裹在宿主朝前切片上并裁切在切片轮廓内（腰线、螺口纹、棱纹等，零透视穿帮）。
	 */
	attach?: "front" | "wrap";
	/** 可选：该细节在 100×100 视框中的采样锚点（用于曲面上的局部贴花获取真实表面深度）。 */
	anchor?: readonly [number, number];
}

export interface TopOpeningSpec {
	/** 所属容器部件索引（该开口紧跟该容器之后绘制）。 */
	partIdx: number;
	/** 3D 水平圆形开口中心 (cx, y) 与水平半径 rx, rz（100×100 视框单位）。 */
	cx: number;
	y: number;
	rx: number;
	rz: number;
	/** 外壁厚度（同容器材质色，呈现真实壁厚）。 */
	rimColor: string;
	rimThickness: number;
	/** 容器内壁阴影色。 */
	innerWallColor: string;
	/** 内部填充物主色（盆土、咖啡液面或杯腔深色）。 */
	fillColor: string;
	/** 内部填充物高光/奶泡/土层色。 */
	fillHighlight?: string;
	/** 内部填充物相对杯口/盆沿的下沉深度（viewBox Y 单位）。 */
	recessY?: number;
	/** 位于开口之上的部件索引（如盆栽的茎叶），这些部件将在开口之后绘制以形成真实遮挡。 */
	aboveParts?: readonly number[];
}

export interface CharacterSpec {
	id: AgentCharacterId;
	label: string;
	/** 默认主色调。 */
	color: string;
	/** 按 `volume.parts` 顺序为每个 3D 部件指定专属配色。 */
	partColors?: readonly string[];
	/** 按 `volume.parts` 顺序为部件指定真实 3D Z 轴偏移（正值朝前突出，如相机镜头筒）。 */
	partZOffsets?: readonly number[];
	/** 表面高光强度（0–1，默认 0.55；金属/玻璃/陶瓷更高，磨砂黏土更柔和）。 */
	gloss?: number;
	/** 表情贴图缩放微调（默认 1）。 */
	faceScale?: number;
	/** 可选眼睛颜色（深色镜头/屏幕表面用浅色，其余默认墨色 `#151515`）。 */
	eyeColor?: string;
	/** 方正盒体或圆盘物件强制使用 inflate（圆角厚片/盒体）而非 revolve-y（圆柱/球体）。 */
	forceInflate?: boolean;
	/** 仅对指定部件强制使用 inflate，其余部件保留 revolve-y。 */
	partForceInflate?: readonly number[];
	/** 真实 3D 水平投影顶部开口（花盆泥土、咖啡杯液面、奖杯杯口）。 */
	topOpenings?: readonly TopOpeningSpec[];
	/** 精致表面细节（接缝 AO、镜头环、书脊压痕、屏幕框、按键等，严格按 3D 深度遮挡）。 */
	details?: readonly SurfaceDetailSpec[];
	/** open-bot-avatar 100×100 轮廓与脸部中心定义。 */
	definition: AvatarDefinition;
}

function def(
	id: AgentCharacterId,
	name: string,
	path: string,
	eyes: AvatarEyes,
): AvatarDefinition {
	return { version: 1, id, name, body: { path }, eyes };
}

function circlePath(cx: number, cy: number, r: number): string {
	return `M${cx - r} ${cy}A${r} ${r} 0 1 0 ${cx + r} ${cy}A${r} ${r} 0 1 0 ${cx - r} ${cy}Z`;
}

/** 顺时针闭合圆（用于 open-bot-avatar 实体 3D 部件，避免被判为镂空孔洞）。 */
function solidCirclePath(cx: number, cy: number, r: number): string {
	return `M${cx - r} ${cy}A${r} ${r} 0 1 1 ${cx + r} ${cy}A${r} ${r} 0 1 1 ${cx - r} ${cy}Z`;
}

function rrectPath(x: number, y: number, w: number, h: number, r: number): string {
	const rr = Math.min(r, w / 2, h / 2);
	return `M${x + rr} ${y}H${x + w - rr}Q${x + w} ${y} ${x + w} ${y + rr}V${y + h - rr}Q${x + w} ${y + h} ${x + w - rr} ${y + h}H${x + rr}Q${x} ${y + h} ${x} ${y + h - rr}V${y + rr}Q${x} ${y} ${x + rr} ${y}Z`;
}

/** 生成 5 瓣饱满花朵闭合路径（用于仙人掌头顶立体 3D 花朵部件）。 */
function fivePetalFlowerPath(cx: number, cy: number, outerR: number, innerR: number): string {
	const pts: string[] = [];
	const n = 5;
	for (let i = 0; i < n; i++) {
		const a0 = -Math.PI / 2 + (i * Math.PI * 2) / n;
		const aMid = a0 + Math.PI / n;
		const a1 = a0 + (Math.PI * 2) / n;
		const x0 = cx + Math.cos(a0 - 0.34) * innerR;
		const y0 = cy + Math.sin(a0 - 0.34) * innerR;
		const cp1x = cx + Math.cos(a0 - 0.42) * outerR * 1.12;
		const cp1y = cy + Math.sin(a0 - 0.42) * outerR * 1.12;
		const cp2x = cx + Math.cos(a0 + 0.42) * outerR * 1.12;
		const cp2y = cy + Math.sin(a0 + 0.42) * outerR * 1.12;
		const x1 = cx + Math.cos(aMid) * innerR;
		const y1 = cy + Math.sin(aMid) * innerR;
		if (i === 0) pts.push(`M${x0.toFixed(2)} ${y0.toFixed(2)}`);
		pts.push(
			`C${cp1x.toFixed(2)} ${cp1y.toFixed(2)} ${cp2x.toFixed(2)} ${cp2y.toFixed(2)} ${x1.toFixed(2)} ${y1.toFixed(2)}`,
		);
		if (i === n - 1) {
			const endX = cx + Math.cos(a1 - 0.34) * innerR;
			const endY = cy + Math.sin(a1 - 0.34) * innerR;
			pts.push(`L${endX.toFixed(2)} ${endY.toFixed(2)}Z`);
		}
	}
	return pts.join("");
}

export const AGENT_CHARACTERS: readonly CharacterSpec[] = [
	{
		id: "plant",
		label: "盆栽",
		color: "#df6e3d",
		// 0: stem, 1: left leaf, 2: right leaf, 3: pot rim, 4: pot body
		partColors: ["#2f9d55", "#43c46b", "#2fae5e", "#ee8b58", "#df6e3d"],
		gloss: 0.48,
		faceScale: 0.88,
		topOpenings: [
			{
				partIdx: 3,
				cx: 50,
				y: 44.6,
				rx: 26.8,
				rz: 26.8,
				rimColor: "#f39d6d",
				rimThickness: 3.6,
				innerWallColor: "#7c3214",
				fillColor: "#54321c",
				fillHighlight: "#7a4c2d",
				recessY: 1.5,
				aboveParts: [0, 1, 2],
			},
		],
		details: [
			// 叶片细腻主叶脉
			{ partIdx: 1, d: "M47 35Q34 32 23 24", stroke: "rgba(18,92,42,0.45)", strokeWidth: 1.5, attach: "front" },
			{ partIdx: 2, d: "M53 31Q67 25 78 15", stroke: "rgba(16,84,38,0.45)", strokeWidth: 1.5, attach: "front" },
			// 盆沿下的柔和接触投影 + 奶油陶土装饰腰线（贴合盆身 3D 曲面包裹）
			{ partIdx: 4, d: "M20 56H80V60.5H20Z", fill: "rgba(92,32,12,0.22)", attach: "wrap" },
			{ partIdx: 4, d: "M20 60.5H80V63.8H20Z", fill: "rgba(255,232,202,0.52)", attach: "wrap" },
		],
		definition: def(
			"plant",
			"Plant",
			"M49.5 19H50.5A3 3 0 0 1 53.5 22V46H46.5V22A3 3 0 0 1 49.5 19Z" +
				"M49 38C36 41 22.5 36 17.6 23.4A1.4 1.4 0 0 1 18.4 21.6C29 17.5 41.5 21.5 49 34Z" +
				"M51 30C57 14.5 72 8.5 82.6 11.8A1.4 1.4 0 0 1 83.5 13.4C80.5 27.5 66 35.5 51 34Z" +
				"M24 44H76A4 4 0 0 1 80 48V54A4 4 0 0 1 76 58H24A4 4 0 0 1 20 54V48A4 4 0 0 1 24 44Z" +
				"M24 56H76L71 84C70.4 87.5 68 90 64.5 90H35.5C32 90 29.6 87.5 29 84Z",
			{ x: 50, y: 74.5, spacing: 15.5, scale: 1.0 },
		),
	},
	{
		id: "book",
		label: "书本",
		color: "#c07a47",
		// 0: closed hardcover body, 1: recessed cream page block on right edge, 2: ribbon bookmark
		partColors: ["#c07a47", "#f8efdc", "#e11d48"],
		partZOffsets: [0, -1.6, -1.2],
		forceInflate: true,
		gloss: 0.45,
		faceScale: 1.02,
		details: [
			// 书脊压痕线 + 烫金封面边框装饰
			{ partIdx: 0, d: "M30 16V84", stroke: "rgba(86,42,16,0.34)", strokeWidth: 2.0, attach: "front" },
			{ partIdx: 0, d: "M32.5 16V84", stroke: "rgba(255,236,210,0.28)", strokeWidth: 1.0, attach: "front" },
			{ partIdx: 0, d: rrectPath(36, 21, 35, 58, 3.5), stroke: "rgba(255,232,196,0.32)", strokeWidth: 1.3, attach: "front" },
			// 右侧书页细密纸页纹理
			{ partIdx: 1, d: "M77 25V75M80 25V75", stroke: "rgba(180,148,110,0.45)", strokeWidth: 1.0, attach: "front" },
		],
		definition: def(
			"book",
			"Book",
			// 合上的立体精装书：左侧圆润书脊 + 饱满硬壳封面
			"M26 14H72A6 6 0 0 1 78 20V80A6 6 0 0 1 72 86H26C21.5 86 18 82.5 18 78V22C18 17.5 21.5 14 26 14Z" +
				// 右侧微微内嵌的奶油色书页切口块
				"M73 18H80.5A3 3 0 0 1 83.5 21V79A3 3 0 0 1 80.5 82H73Z" +
				// 底部垂出的酒红书签丝带
				"M56 82H64V93.5L60 90L56 93.5Z",
			{ x: 52, y: 50, spacing: 17, scale: 1.08 },
		),
	},
	{
		id: "mug",
		label: "咖啡杯",
		color: "#ea7b3c",
		// 0: cup body (revolve-y), 1: handle (inflate)
		partColors: ["#ea7b3c", "#f3a847"],
		gloss: 0.72,
		faceScale: 1.04,
		topOpenings: [
			{
				partIdx: 0,
				cx: 42,
				y: 20.8,
				rx: 27.2,
				rz: 27.2,
				rimColor: "#f7a46c",
				rimThickness: 3.4,
				innerWallColor: "#7c3214",
				fillColor: "#4a220e",
				fillHighlight: "#a86434",
				recessY: 2.8,
			},
		],
		details: [
			// 陶瓷杯口浅色釉边（包裹 3D 杯壁曲面）
			{ partIdx: 0, d: "M15 26H69", stroke: "rgba(255,244,230,0.34)", strokeWidth: 1.8, attach: "wrap" },
		],
		definition: def(
			"mug",
			"Mug",
			"M22 20H62C67 20 70 23 70 28V72C70 80 64 86 56 86H28C20 86 14 80 14 72V28C14 23 17 20 22 20Z" +
				"M68 36C80 34 87 42 87 53C87 64 80 72 68 70Z" +
				"M69 45L69 61C75.5 62 79 58.5 79 53C79 47.5 76 44 69 45Z",
			{ x: 42, y: 55, spacing: 16, scale: 1.14 },
		),
	},
	{
		id: "bulb",
		label: "灯泡",
		color: "#fbbf24",
		// 0: glass globe (revolve-y), 1: screw base, 2: contact cap
		partColors: ["#fbbf24", "#94a3b8", "#64748b"],
		gloss: 0.78,
		faceScale: 1.06,
		details: [
			// 金属螺口横纹（包裹 3D 螺口圆柱面）
			{ partIdx: 1, d: "M36 72H64M37 76H63", stroke: "rgba(51,65,85,0.38)", strokeWidth: 1.8, attach: "wrap" },
		],
		definition: def(
			"bulb",
			"Lightbulb",
			"M36 72V66C36 60 18 55 18 40A32 32 0 0 1 82 40C82 55 64 60 64 66V72Z" +
				"M36 68H64V77A4 4 0 0 1 60 81H40A4 4 0 0 1 36 77Z" +
				"M43 78H57V84A4 4 0 0 1 53 88H47A4 4 0 0 1 43 84Z",
			{ x: 50, y: 41, spacing: 17, scale: 1.2 },
		),
	},
	{
		id: "cactus",
		label: "仙人掌",
		color: "#22c55e",
		// 0: main trunk, 1: left arm, 2: right arm, 3: 3D five-petal flower on crown
		partColors: ["#22c55e", "#16a34a", "#16a34a", "#f472b6"],
		partZOffsets: [0, 0, 0, 2.5],
		partForceInflate: [3],
		gloss: 0.42,
		faceScale: 0.94,
		details: [
			// 柔和竖向棱纹（随 3D 躯干曲面包裹）
			{ partIdx: 0, d: "M40 22V84M60 22V84", stroke: "rgba(12,92,42,0.18)", strokeWidth: 2, attach: "wrap" },
			// 顶部 3D 花朵金黄花蕊
			{ partIdx: 3, d: circlePath(50, 12.5, 3.0), fill: "#fde047", attach: "front", anchor: [50, 12.5] },
			{ partIdx: 3, d: circlePath(50, 12.5, 1.4), fill: "#f59e0b", attach: "front", anchor: [50, 12.5] },
		],
		definition: def(
			"cactus",
			"Cactus",
			"M50 16C62 16 70 25 70 36V78C70 84 65 88 59 88H41C35 88 30 84 30 78V36C30 25 38 16 50 16Z" +
				"M19 35C23.5 35 27 38.5 27 43V56H33V68H22C15.5 68 11 63.5 11 57V43C11 38.5 14.5 35 19 35Z" +
				"M81 29C85.5 29 89 32.5 89 37V51C89 57.5 84.5 62 78 62H67V50H73V37C73 32.5 76.5 29 81 29Z" +
				fivePetalFlowerPath(50, 12.5, 9.2, 4.4),
			{ x: 50, y: 53, spacing: 16, scale: 1.05 },
		),
	},
	{
		id: "camera",
		label: "相机",
		color: "#475569",
		// 0: main charcoal body, 1: brushed silver top deck + viewfinder, 2: shutter button, 3: 3D protruding lens barrel
		partColors: ["#475569", "#cbd5e1", "#fb7185", "#1e293b"],
		partZOffsets: [0, 0.2, 0.2, 6.5],
		forceInflate: true,
		gloss: 0.68,
		faceScale: 0.96,
		eyeColor: "#fffdf8",
		details: [
			// 机身手柄防滑皮革纹 + 指示灯 + 取景器小窗
			{ partIdx: 0, d: rrectPath(12, 41, 13, 33, 4), fill: "rgba(15,23,42,0.28)", attach: "front" },
			{ partIdx: 0, d: circlePath(79, 43, 3.0), fill: "#fb7185", attach: "front" },
			{ partIdx: 1, d: rrectPath(44, 24, 12, 7.5, 2.2), fill: "#334155", attach: "front" },
			{ partIdx: 1, d: rrectPath(66, 28, 12, 5, 1.8), fill: "#94a3b8", attach: "front" },
			// 立体突出镜头筒：银色对焦环 + 深蓝镀膜镜片 + 镜片反光弧
			{ partIdx: 3, d: circlePath(50, 57, 20.5), stroke: "rgba(226,232,240,0.52)", strokeWidth: 2.0, attach: "front" },
			{ partIdx: 3, d: circlePath(50, 57, 17.2), fill: "#0f172a", attach: "front" },
			{ partIdx: 3, d: circlePath(50, 57, 16.5), stroke: "rgba(56,189,248,0.32)", strokeWidth: 1.2, attach: "front" },
		],
		definition: def(
			"camera",
			"Camera",
			// 0: 机身主体（厚实圆角矩形）
			"M17 34H83C87.5 34 91 37.5 91 42V73C91 77.5 87.5 81 83 81H17C12.5 81 9 77.5 9 73V42C9 37.5 12.5 34 17 34Z" +
				// 1: 顶部银色金属顶盖 + 五棱镜取景器
				"M16 33H36L40 22.5C41 20.5 42.5 19.5 44.5 19.5H55.5C57.5 19.5 59 20.5 60 22.5L64 33H84C87.5 33 90 35.5 90 38.5V40.5H10V38.5C10 35.5 12.5 33 16 33Z" +
				// 2: 顶部珊瑚红快门按钮
				"M20 29.5C20 27.5 21.5 26.5 23.5 26.5H27.5C29.5 26.5 31 27.5 31 29.5V34H20Z" +
				// 3: 独立向前凸出的 3D 圆柱镜头筒（顺时针绕行作为实体部件）
				solidCirclePath(50, 57, 21.5),
			{ x: 50, y: 57, spacing: 15.5, scale: 1.02 },
		),
	},
	{
		id: "alarm",
		label: "闹钟",
		color: "#ef4444",
		// 0: clock drum (inflate), 1,2: twin bells, 3: top knob, 4,5: feet
		partColors: ["#ef4444", "#fbbf24", "#fbbf24", "#cbd5e1", "#f59e0b", "#f59e0b"],
		partZOffsets: [0, -1.5, -1.5, -1.0, -1.0, -1.0],
		forceInflate: true,
		gloss: 0.68,
		faceScale: 1.04,
		details: [
			// 奶油表盘面 + 极简刻度点
			{ partIdx: 0, d: circlePath(50, 55, 24), fill: "#fff7ed", attach: "front" },
			{ partIdx: 0, d: circlePath(50, 55, 24), stroke: "rgba(185,28,28,0.22)", strokeWidth: 1.8, attach: "front" },
			{
				partIdx: 0,
				d: circlePath(50, 35, 1.5) + circlePath(50, 75, 1.5) + circlePath(30, 55, 1.5) + circlePath(70, 55, 1.5),
				fill: "rgba(120,53,15,0.36)",
				attach: "front",
			},
		],
		definition: def(
			"alarm",
			"Alarm",
			"M50 24A31 31 0 1 1 49.99 24Z" +
				"M20 17C26 11 35 12 39 18L22 35C16 31 14 23 20 17Z" +
				"M80 17C86 23 84 31 78 35L61 18C65 12 74 11 80 17Z" +
				"M47 13H53A3 3 0 0 1 56 16V26H44V16A3 3 0 0 1 47 13Z" +
				"M27 77L36 81L31 90C29.5 92.5 26 92.5 24 90.5C22 88.5 22.5 85 24 82.5Z" +
				"M73 77L76 82.5C77.5 85 78 88.5 76 90.5C74 92.5 70.5 92.5 69 90L64 81Z",
			{ x: 50, y: 55, spacing: 18, scale: 1.15 },
		),
	},
	{
		id: "rocket",
		label: "火箭",
		color: "#dbe6f5",
		// 0: silver-white fuselage, 1: red nose cone (separate 3D part!), 2: engine collar, 3: right fin, 4: left fin, 5: flame
		partColors: ["#dbe6f5", "#ef4444", "#475569", "#ef4444", "#ef4444", "#fb923c"],
		gloss: 0.72,
		faceScale: 0.94,
		details: [
			// 机身深蓝舷窗与金属窗框
			{ partIdx: 0, d: circlePath(50, 48, 17.2), fill: "#38bdf8", attach: "front", anchor: [50, 48] },
			{ partIdx: 0, d: circlePath(50, 48, 17.2), stroke: "#64748b", strokeWidth: 2.4, attach: "front", anchor: [50, 48] },
		],
		definition: def(
			"rocket",
			"Rocket",
			// 0: 银白箭体中段
			"M33.5 26H66.5C69.6 31.5 71 37.5 71 44V69H29V44C29 37.5 30.4 31.5 33.5 26Z" +
				// 1: 独立 3D 红色尖鼻锥（消除平面贴花色块边界）
				"M46 10C48 8.5 52 8.5 54 10C60.2 14.5 64.8 20.2 67.2 27.2H32.8C35.2 20.2 39.8 14.5 46 10Z" +
				// 2: 独立 3D 深灰尾部推进环
				"M29.5 68H70.5V71C70.5 74.8 67.5 77.5 63.5 77.5H36.5C32.5 77.5 29.5 74.8 29.5 71Z" +
				// 3: 右尾翼
				"M65 50L70.5 52C79 57 87 68 87 81C87 85.5 84 88 80.5 86.5L65 76Z" +
				// 4: 左尾翼
				"M35 76L19.5 86.5C16 88 13 85.5 13 81C13 68 21 57 29.5 52L35 50Z" +
				// 5: 尾焰
				"M41 75H59C60 83 56 89 50 92C44 89 40 83 41 75Z",
			{ x: 50, y: 48, spacing: 15, scale: 1.05 },
		),
	},
	{
		id: "headphones",
		label: "耳机",
		color: "#38bdf8",
		// 0: acoustic dome, 1: headband, 2: left cup, 3: right cup
		partColors: ["#38bdf8", "#2563eb", "#f43f5e", "#f43f5e"],
		gloss: 0.66,
		faceScale: 1.04,
		details: [
			// 耳罩内侧柔软海绵高光
			{ partIdx: 2, d: rrectPath(14, 52, 6, 19, 3), fill: "rgba(255,235,240,0.3)", attach: "front" },
			{ partIdx: 3, d: rrectPath(80, 52, 6, 19, 3), fill: "rgba(255,235,240,0.3)", attach: "front" },
			// 中心圆盘浅色声学面板
			{ partIdx: 0, d: circlePath(50, 60, 22), fill: "rgba(224,242,254,0.22)", attach: "front" },
		],
		definition: def(
			"headphones",
			"Headphones",
			"M50 32A28 28 0 1 1 49.99 32Z" +
				"M14 54C14 28 29 12 50 12C71 12 86 28 86 54V66C86 73 81 78 75 78H72V44H76C74 29 64 21 50 21C36 21 26 29 24 44H28V78H25C19 78 14 73 14 66Z" +
				"M15 47H23A5 5 0 0 1 28 52V71A5 5 0 0 1 23 76H15A5 5 0 0 1 10 71V52A5 5 0 0 1 15 47Z" +
				"M77 47H85A5 5 0 0 1 90 52V71A5 5 0 0 1 85 76H77A5 5 0 0 1 72 71V52A5 5 0 0 1 77 47Z",
			{ x: 50, y: 60, spacing: 17, scale: 1.1 },
		),
	},
	{
		id: "console",
		label: "掌机",
		color: "#8b5cf6",
		partColors: ["#8b5cf6"],
		gloss: 0.62,
		faceScale: 0.94,
		details: [
			// 左侧十字键 + 右侧彩色按键微点
			{ partIdx: 0, d: rrectPath(19, 43, 11, 3.8, 1.6) + rrectPath(22.6, 39.4, 3.8, 11, 1.6), fill: "rgba(30,20,58,0.48)", attach: "front" },
			{ partIdx: 0, d: circlePath(76, 40.5, 2.3), fill: "#fbbf24", attach: "front" },
			{ partIdx: 0, d: circlePath(81, 45.5, 2.3), fill: "#f43f5e", attach: "front" },
			{ partIdx: 0, d: circlePath(76, 50.5, 2.3), fill: "#34d399", attach: "front" },
			{ partIdx: 0, d: circlePath(71, 45.5, 2.3), fill: "#38bdf8", attach: "front" },
		],
		definition: def(
			"console",
			"Console",
			"M28 22C38 20 44 23 50 23C56 23 62 20 72 22C84 24 90 34 91 48C92 62 91 76 82 80C75 83 69 78 66 72C63 67 58 66 50 66C42 66 37 67 34 72C31 78 25 83 18 80C9 76 8 62 9 48C10 34 16 24 28 22Z",
			{ x: 50, y: 44, spacing: 15, scale: 1.05 },
		),
	},
	{
		id: "trophy",
		label: "奖杯",
		color: "#f59e0b",
		// 0: cup, 1,2: handles, 3: stem, 4: base
		partColors: ["#f59e0b", "#fbbf24", "#fbbf24", "#d97706", "#92400e"],
		gloss: 0.82,
		faceScale: 1.02,
		topOpenings: [
			{
				partIdx: 0,
				cx: 50,
				y: 16.8,
				rx: 28.2,
				rz: 28.2,
				rimColor: "#fde047",
				rimThickness: 3.0,
				innerWallColor: "#92400e",
				fillColor: "#b45309",
				fillHighlight: "#d97706",
				recessY: 2.4,
			},
		],
		details: [
			// 杯口金色高光环 + 底座铭牌
			{ partIdx: 0, d: "M21 21H79", stroke: "rgba(255,250,220,0.42)", strokeWidth: 2.0, attach: "wrap" },
			{ partIdx: 4, d: rrectPath(39, 79.5, 22, 5.5, 2), fill: "#fbbf24", attach: "front" },
		],
		definition: def(
			"trophy",
			"Trophy",
			"M26 16H74C77 16 79 18.5 79 22V38C79 54 67 66 50 66C33 66 21 54 21 38V22C21 18.5 23 16 26 16Z" +
				"M23 23C12 23 8 30 9 39C10 47 16 52 24 52V45C19 45 16 42 15.5 38C15 33 17.5 30 23 30Z" +
				"M77 23C88 23 92 30 91 39C90 47 84 52 76 52V45C81 45 84 42 84.5 38C85 33 82.5 30 77 30Z" +
				"M44 63H56V78H44Z" +
				"M32 76H68A5 5 0 0 1 73 81V84A4 4 0 0 1 69 88H31A4 4 0 0 1 27 84V81A5 5 0 0 1 32 76Z",
			{ x: 50, y: 42, spacing: 17, scale: 1.1 },
		),
	},
	{
		id: "apple",
		label: "苹果",
		color: "#e11d48",
		// 0: apple body, 1: stem, 2: leaf
		partColors: ["#e11d48", "#854d0e", "#22c55e"],
		gloss: 0.76,
		faceScale: 1.08,
		details: [
			// 叶片主脉（已移除顶部暗色阴影块）
			{ partIdx: 2, d: "M55 23Q63 18 71 14.5", stroke: "rgba(16,96,42,0.4)", strokeWidth: 1.3, attach: "front" },
		],
		definition: def(
			"apple",
			"Apple",
			"M50 30C58 23 72 24 80 34C87 43 87 60 80 73C74 84 64 90 56 89C53 88.6 51.5 87.5 50 87.5C48.5 87.5 47 88.6 44 89C36 90 26 84 20 73C13 60 13 43 20 34C28 24 42 23 50 30Z" +
				"M48 16C48 13.5 52 13.5 52.5 16L53.5 31H47.5Z" +
				"M52 24C57 13 68 10 75 13C72 23 62 27 52 25Z",
			{ x: 50, y: 57, spacing: 18, scale: 1.15 },
		),
	},
	{
		id: "tv",
		label: "小电视",
		color: "#6366f1",
		// 0: cabinet, 1,2: antennas, 3,4: feet
		partColors: ["#6366f1", "#94a3b8", "#94a3b8", "#f59e0b", "#f59e0b"],
		gloss: 0.64,
		faceScale: 1.06,
		eyeColor: "#fffdf8",
		forceInflate: true,
		details: [
			// 内嵌荧光屏框 + 侧边双旋钮与扬声器格栅（全部贴合电视机前平面）
			{ partIdx: 0, d: rrectPath(24, 36, 46, 40, 9), fill: "#1e1b4b", attach: "front" },
			{ partIdx: 0, d: rrectPath(26.5, 38.5, 41, 35, 7), fill: "#312e81", attach: "front" },
			{ partIdx: 0, d: circlePath(78, 45, 3.4), fill: "#fbbf24", attach: "front" },
			{ partIdx: 0, d: circlePath(78, 55.5, 3.4), fill: "#f472b6", attach: "front" },
			{ partIdx: 0, d: "M75 64H81M75 68H81", stroke: "rgba(224,231,255,0.45)", strokeWidth: 1.5, attach: "front" },
		],
		definition: def(
			"tv",
			"TV",
			"M24 28H76C84 28 89 33 89 41V71C89 79 84 84 76 84H24C16 84 11 79 11 71V41C11 33 16 28 24 28Z" +
				"M32 12C33.5 10.5 36.5 11 38 13L48 29H41L31.5 16C30.5 14.5 30.8 13 32 12Z" +
				"M68 12C69.2 13 69.5 14.5 68.5 16L59 29H52L62 13C63.5 11 66.5 10.5 68 12Z" +
				"M25 82H36V88A3 3 0 0 1 33 91H28A3 3 0 0 1 25 88Z" +
				"M64 82H75V88A3 3 0 0 1 72 91H67A3 3 0 0 1 64 88Z",
			{ x: 47, y: 56, spacing: 16, scale: 1.05 },
		),
	},
];

export const AGENT_CHARACTER_IDS: readonly AgentCharacterId[] = AGENT_CHARACTERS.map((c) => c.id);

const ALIAS_CHARACTERS: Readonly<Record<string, AgentCharacterId>> = {
	sprout: "plant",
	lightbulb: "bulb",
	controller: "console",
	barbell: "trophy",
	chat: "book",
	"watering-can": "mug",
};

export function characterSpec(id: AgentCharacterId | string | undefined): CharacterSpec {
	const key = id ? (ALIAS_CHARACTERS[id] ?? id) : undefined;
	if (key) {
		for (const c of AGENT_CHARACTERS) {
			if (c.id === key) return c;
		}
	}
	return AGENT_CHARACTERS[0]!;
}
