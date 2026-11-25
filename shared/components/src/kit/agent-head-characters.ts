// AgentHead3D 造型库：16 款基于 open-bot-avatar 真实体积切片的精致多色 2.5D 物件。
//
// 每个造型遵循 open-bot-avatar 100×100 视框契约：
// - 外轮廓顺时针绕行，镂空（杯耳、奖杯耳、提手等）逆时针绕行（nonzero 填充规则）；
// - `oba/volume.ts` 由轮廓精确推演 3D 高度场（inflate / revolve-y / revolve-x）并生成 Z/X 两组截面；
// - 每个独立部件配置 `partColors`（多色分体）+ `gloss`（材质光泽度），并挂载与宿主曲面刚体绑定的
//   精致微细节 `details`（全部随宿主 3D 矩阵投影并严格裁切在宿主轮廓内，任何角度零错位、零溢出）。
//
// 其中 plant / dumbbell / book / mug / bulb / camera / rocket / console 的基础轮廓来自
// open-bot-avatar (MIT License, Dominik Scholz)。

import type { AvatarDefinition, AvatarEyes } from "./oba/types";

export type AgentCharacterId =
	| "plant"
	| "dumbbell"
	| "book"
	| "mug"
	| "bulb"
	| "cactus"
	| "camera"
	| "alarm"
	| "rocket"
	| "headphones"
	| "gift"
	| "console"
	| "trophy"
	| "backpack"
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
	 * 投影方式：
	 * - `"front"`（默认）：贴合宿主部件表面（按宿主切面投影并严格裁切在宿主投影轮廓内）；
	 * - `"core"`：沿 z=0 核心截面投影并裁切（适合腰线、接缝阴影、环带等包裹细节）。
	 */
	attach?: "front" | "core";
}

export interface CharacterSpec {
	id: AgentCharacterId;
	label: string;
	/** 默认主色调。 */
	color: string;
	/** 按 `volume.parts` 顺序为每个 3D 部件指定专属配色。 */
	partColors?: readonly string[];
	/** 表面高光强度（0–1，默认 0.55；金属/玻璃/陶瓷更高，磨砂黏土更柔和）。 */
	gloss?: number;
	/** 表情贴图缩放微调（默认 1）。 */
	faceScale?: number;
	/** 精致表面细节（接缝 AO、镜头环、缎带、书页、屏幕框、按键等，严格裁切在宿主内）。 */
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

function ellipsePath(cx: number, cy: number, rx: number, ry: number): string {
	return `M${cx - rx} ${cy}A${rx} ${ry} 0 1 0 ${cx + rx} ${cy}A${rx} ${ry} 0 1 0 ${cx - rx} ${cy}Z`;
}

function rrectPath(x: number, y: number, w: number, h: number, r: number): string {
	const rr = Math.min(r, w / 2, h / 2);
	return `M${x + rr} ${y}H${x + w - rr}Q${x + w} ${y} ${x + w} ${y + rr}V${y + h - rr}Q${x + w} ${y + h} ${x + w - rr} ${y + h}H${x + rr}Q${x} ${y + h} ${x} ${y + h - rr}V${y + rr}Q${x} ${y} ${x + rr} ${y}Z`;
}

export const AGENT_CHARACTERS: readonly CharacterSpec[] = [
	{
		id: "plant",
		label: "盆栽",
		color: "#df6e3d",
		// 0: stem, 1: left leaf, 2: right leaf, 3: pot rim, 4: pot body
		partColors: ["#2f9d55", "#43c46b", "#2fae5e", "#ee8b58", "#df6e3d"],
		gloss: 0.48,
		faceScale: 0.98,
		details: [
			// 叶片细腻主叶脉
			{ partIdx: 1, d: "M47 35Q34 32 23 24", stroke: "rgba(18,92,42,0.45)", strokeWidth: 1.5, attach: "front" },
			{ partIdx: 2, d: "M53 31Q67 25 78 15", stroke: "rgba(16,84,38,0.45)", strokeWidth: 1.5, attach: "front" },
			// 盆沿下的柔和接触投影 + 奶油陶土装饰腰线
			{ partIdx: 4, d: "M20 56H80V61H20Z", fill: "rgba(92,32,12,0.22)", attach: "core" },
			{ partIdx: 4, d: "M20 60.5H80V64H20Z", fill: "rgba(255,232,202,0.55)", attach: "core" },
			// 盆口顶部微露泥土
			{ partIdx: 3, d: ellipsePath(50, 45.2, 23, 2.2), fill: "rgba(84,48,26,0.55)", attach: "core" },
		],
		definition: def(
			"plant",
			"Plant",
			"M49.5 19H50.5A3 3 0 0 1 53.5 22V46H46.5V22A3 3 0 0 1 49.5 19Z" +
				"M49 38C36 41 22.5 36 17.6 23.4A1.4 1.4 0 0 1 18.4 21.6C29 17.5 41.5 21.5 49 34Z" +
				"M51 30C57 14.5 72 8.5 82.6 11.8A1.4 1.4 0 0 1 83.5 13.4C80.5 27.5 66 35.5 51 34Z" +
				"M24 44H76A4 4 0 0 1 80 48V54A4 4 0 0 1 76 58H24A4 4 0 0 1 20 54V48A4 4 0 0 1 24 44Z" +
				"M24 56H76L71 84C70.4 87.5 68 90 64.5 90H35.5C32 90 29.6 87.5 29 84Z",
			{ x: 50, y: 75, spacing: 15.5, scale: 1.0 },
		),
	},
	{
		id: "dumbbell",
		label: "哑铃",
		color: "#f2384b",
		// 0,6: outer caps, 1,5: mid plates, 2,4: main plates, 3: center bar
		partColors: ["#f59e0b", "#f97316", "#ef4444", "#fbbf24", "#ef4444", "#f97316", "#f59e0b"],
		gloss: 0.65,
		faceScale: 0.96,
		details: [
			// 握柄两侧滚花细环
			{ partIdx: 3, d: "M34 33V67M66 33V67", stroke: "rgba(146,64,14,0.28)", strokeWidth: 2, attach: "core" },
			// 杠铃片柔和反光细边
			{ partIdx: 2, d: "M24 24V76", stroke: "rgba(255,245,235,0.16)", strokeWidth: 1.4, attach: "core" },
			{ partIdx: 4, d: "M72 24V76", stroke: "rgba(255,245,235,0.16)", strokeWidth: 1.4, attach: "core" },
		],
		definition: def(
			"dumbbell",
			"Dumbbell",
			"M12 41H12A4 4 0 0 1 16 45V55A4 4 0 0 1 12 59H12A4 4 0 0 1 8 55V45A4 4 0 0 1 12 41Z" +
				"M18 29H18A4 4 0 0 1 22 33V67A4 4 0 0 1 18 71H18A4 4 0 0 1 14 67V33A4 4 0 0 1 18 29Z" +
				"M26 17H26A5 5 0 0 1 31 22V78A5 5 0 0 1 26 83H26A5 5 0 0 1 21 78V22A5 5 0 0 1 26 17Z" +
				"M38 33H62A10 10 0 0 1 72 43V57A10 10 0 0 1 62 67H38A10 10 0 0 1 28 57V43A10 10 0 0 1 38 33Z" +
				"M74 17H74A5 5 0 0 1 79 22V78A5 5 0 0 1 74 83H74A5 5 0 0 1 69 78V22A5 5 0 0 1 74 17Z" +
				"M82 29H82A4 4 0 0 1 86 33V67A4 4 0 0 1 82 71H82A4 4 0 0 1 78 67V33A4 4 0 0 1 82 29Z" +
				"M88 41H88A4 4 0 0 1 92 45V55A4 4 0 0 1 88 59H88A4 4 0 0 1 84 55V45A4 4 0 0 1 88 41Z",
			{ x: 50, y: 50, spacing: 15, scale: 1.05 },
		),
	},
	{
		id: "book",
		label: "书本",
		color: "#c07a47",
		partColors: ["#c07a47"],
		gloss: 0.42,
		faceScale: 1.02,
		details: [
			// 书页奶油底边与中缝折痕（紧贴核心裁切，边缘零溢出）
			{
				partIdx: 0,
				d: "M12 64H88V76C76 74 60 75 50 82C40 75 24 74 12 76Z",
				fill: "#fdf6e9",
				attach: "core",
			},
			{ partIdx: 0, d: "M15 69.5C28 67.5 41 68.5 50 75C59 68.5 72 67.5 85 69.5", stroke: "rgba(160,120,82,0.35)", strokeWidth: 1.3, attach: "core" },
			{ partIdx: 0, d: "M50 31V81", stroke: "rgba(86,42,16,0.2)", strokeWidth: 1.8, attach: "core" },
			// 书页顶部奶油色内页
			{
				partIdx: 0,
				d: "M16 33C28 28.5 40 29.5 49 36V64C39 60 27 59.5 16 63Z",
				fill: "rgba(255,248,236,0.24)",
				attach: "core",
			},
			{
				partIdx: 0,
				d: "M84 33C72 28.5 60 29.5 51 36V64C61 60 73 59.5 84 63Z",
				fill: "rgba(255,248,236,0.16)",
				attach: "core",
			},
		],
		definition: def(
			"book",
			"Book",
			"M12 32C12 29 14 27 17 26C30 21.5 42 23 50 31C58 23 70 21.5 83 26C86 27 88 29 88 32V64H89C90.7 64 92 65.3 92 67V75C92 77 90.5 78 88.5 77.5C76 75 60 76 50 84C40 76 24 75 11.5 77.5C9.5 78 8 77 8 75V67C8 65.3 9.3 64 11 64H12Z",
			{ x: 50, y: 50, spacing: 18, scale: 1.1 },
		),
	},
	{
		id: "mug",
		label: "咖啡杯",
		color: "#ea7b3c",
		// 0: cup body, 1: handle
		partColors: ["#ea7b3c", "#f3a847"],
		gloss: 0.72,
		faceScale: 1.04,
		details: [
			// 陶瓷杯口浅色釉边 + 咖啡液面微影
			{ partIdx: 0, d: ellipsePath(42, 22.5, 22, 3.2), fill: "rgba(90,42,16,0.42)", attach: "core" },
			{ partIdx: 0, d: "M16 26H68", stroke: "rgba(255,244,230,0.38)", strokeWidth: 2, attach: "core" },
			// 釉面柔和竖向反光条
			{ partIdx: 0, d: rrectPath(21, 31, 5.5, 36, 2.75), fill: "rgba(255,250,242,0.2)", attach: "front" },
		],
		definition: def(
			"mug",
			"Mug",
			"M22 20H62C67 20 70 23 70 28V72C70 80 64 86 56 86H28C20 86 14 80 14 72V28C14 23 17 20 22 20Z" +
				"M68 36C80 34 87 42 87 53C87 64 80 72 68 70Z" +
				"M69 45L69 61C75.5 62 79 58.5 79 53C79 47.5 76 44 69 45Z",
			{ x: 42, y: 53, spacing: 16, scale: 1.15 },
		),
	},
	{
		id: "bulb",
		label: "灯泡",
		color: "#fbbf24",
		// 0: glass globe, 1: screw base, 2: contact cap
		partColors: ["#fbbf24", "#94a3b8", "#64748b"],
		gloss: 0.78,
		faceScale: 1.06,
		details: [
			// 玻璃球内暖光晕
			{ partIdx: 0, d: circlePath(46, 36, 19), fill: "rgba(255,251,218,0.26)", attach: "front" },
			// 金属螺口横纹
			{ partIdx: 1, d: "M36 72H64M37 76H63", stroke: "rgba(51,65,85,0.34)", strokeWidth: 1.8, attach: "core" },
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
		// 0: main trunk, 1: left arm, 2: right arm
		partColors: ["#22c55e", "#16a34a", "#16a34a"],
		gloss: 0.42,
		faceScale: 0.94,
		details: [
			// 柔和竖向棱纹
			{ partIdx: 0, d: "M40 20V84M60 20V84", stroke: "rgba(12,92,42,0.18)", strokeWidth: 2, attach: "core" },
			// 顶部小花苞点缀
			{ partIdx: 0, d: circlePath(50, 17.5, 3.6), fill: "#f472b6", attach: "front" },
			{ partIdx: 0, d: circlePath(50, 17.5, 1.5), fill: "#fef08a", attach: "front" },
		],
		definition: def(
			"cactus",
			"Cactus",
			"M50 14C62 14 70 23 70 35V78C70 84 65 88 59 88H41C35 88 30 84 30 78V35C30 23 38 14 50 14Z" +
				"M19 34C23.5 34 27 37.5 27 42V55H33V67H22C15.5 67 11 62.5 11 56V42C11 37.5 14.5 34 19 34Z" +
				"M81 28C85.5 28 89 31.5 89 36V50C89 56.5 84.5 61 78 61H67V49H73V36C73 31.5 76.5 28 81 28Z",
			{ x: 50, y: 52, spacing: 16, scale: 1.05 },
		),
	},
	{
		id: "camera",
		label: "相机",
		color: "#5b6b82",
		partColors: ["#5b6b82"],
		gloss: 0.62,
		faceScale: 0.96,
		details: [
			// 顶部银色机身装饰条 + 珊瑚红快门提示灯
			{ partIdx: 0, d: "M9 34H91V41H9Z", fill: "rgba(241,245,249,0.22)", attach: "front" },
			{ partIdx: 0, d: circlePath(76, 44, 3.2), fill: "#fb7185", attach: "front" },
			// 精致双层镜头环（包裹表情作为镜头玻璃）
			{ partIdx: 0, d: circlePath(50, 57, 21), fill: "#334155", attach: "front" },
			{ partIdx: 0, d: circlePath(50, 57, 17.5), fill: "#1e293b", attach: "front" },
			{ partIdx: 0, d: circlePath(50, 57, 21), stroke: "rgba(226,232,240,0.38)", strokeWidth: 1.4, attach: "front" },
		],
		definition: def(
			"camera",
			"Camera",
			"M17 34H20V31C20 29 21 28 23 28H27C29 28 30 29 30 31V34H36L40 23C41 21 42 20 44 20H56C58 20 59 21 60 23L64 34H83C87.5 34 91 37.5 91 42V72C91 76.5 87.5 80 83 80H17C12.5 80 9 76.5 9 72V42C9 37.5 12.5 34 17 34Z",
			{ x: 50, y: 57, spacing: 16, scale: 1.05 },
		),
	},
	{
		id: "alarm",
		label: "闹钟",
		color: "#ef4444",
		// 0: clock body, 1,2: twin bells, 3: top knob, 4,5: feet
		partColors: ["#ef4444", "#fbbf24", "#fbbf24", "#cbd5e1", "#f59e0b", "#f59e0b"],
		gloss: 0.68,
		faceScale: 1.04,
		details: [
			// 奶油表盘面 + 极简刻度点
			{ partIdx: 0, d: circlePath(50, 55, 24), fill: "#fff7ed", attach: "front" },
			{ partIdx: 0, d: circlePath(50, 55, 24), stroke: "rgba(185,28,28,0.18)", strokeWidth: 1.6, attach: "front" },
			{
				partIdx: 0,
				d: circlePath(50, 35, 1.4) + circlePath(50, 75, 1.4) + circlePath(30, 55, 1.4) + circlePath(70, 55, 1.4),
				fill: "rgba(120,53,15,0.32)",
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
		color: "#e2e8f0",
		// 0: fuselage (crisp space silver-white), 1: right fin, 2: left fin, 3: flame
		partColors: ["#dbe6f5", "#ef4444", "#ef4444", "#fb923c"],
		gloss: 0.72,
		faceScale: 0.94,
		details: [
			// 红色鼻锥涂装 + 机身深蓝舷窗
			{ partIdx: 0, d: "M24 8H76V26H24Z", fill: "#ef4444", attach: "core" },
			{ partIdx: 0, d: "M26 68H74V77H26Z", fill: "#475569", attach: "core" },
			{ partIdx: 0, d: circlePath(50, 47, 17.5), fill: "#38bdf8", attach: "front" },
			{ partIdx: 0, d: circlePath(50, 47, 17.5), stroke: "#64748b", strokeWidth: 2.4, attach: "front" },
		],
		definition: def(
			"rocket",
			"Rocket",
			"M46 10C48 8.5 52 8.5 54 10C64 17 71 29 71 44V69C71 74 68 77 63 77H37C32 77 29 74 29 69V44C29 29 36 17 46 10Z" +
				"M65 50L70.5 52C79 57 87 68 87 81C87 85.5 84 88 80.5 86.5L65 76Z" +
				"M35 76L19.5 86.5C16 88 13 85.5 13 81C13 68 21 57 29.5 52L35 50Z" +
				"M41 74H59C60 82 56 88 50 91C44 88 40 82 41 74Z",
			{ x: 50, y: 47, spacing: 15, scale: 1.05 },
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
		id: "gift",
		label: "礼盒",
		color: "#ec4899",
		// 0: box body, 1: lid, 2,3: bow loops
		partColors: ["#ec4899", "#f472b6", "#fbbf24", "#fbbf24"],
		gloss: 0.56,
		faceScale: 1.02,
		details: [
			// 盒盖下方接触阴影 + 顶部金色横带 + 盒盖中段丝带（正面留净给表情）
			{ partIdx: 0, d: "M18 42H82V47.5H18Z", fill: "rgba(131,24,67,0.24)", attach: "core" },
			{ partIdx: 0, d: "M18 47H82V52.5H18Z", fill: "rgba(251,191,36,0.92)", attach: "core" },
			{ partIdx: 1, d: "M43 26H57V44H43Z", fill: "#fbbf24", attach: "front" },
		],
		definition: def(
			"gift",
			"Gift",
			"M20 40H80V79C80 84.5 75.5 89 70 89H30C24.5 89 20 84.5 20 79Z" +
				"M20 27H80A5 5 0 0 1 85 32V38A5 5 0 0 1 80 43H20A5 5 0 0 1 15 38V32A5 5 0 0 1 20 27Z" +
				"M50 28C43 13 28 11 26 19C24 25 32 29 50 29Z" +
				"M50 28C57 13 72 11 74 19C76 25 68 29 50 29Z",
			{ x: 50, y: 69, spacing: 18, scale: 1.1 },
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
		details: [
			// 杯口金色高光环 + 底座铭牌
			{ partIdx: 0, d: "M21 20H79", stroke: "rgba(255,250,220,0.45)", strokeWidth: 2.2, attach: "core" },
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
			{ x: 50, y: 41, spacing: 17, scale: 1.1 },
		),
	},
	{
		id: "backpack",
		label: "书包",
		color: "#14b3a5",
		// 0: top handle, 1: main bag, 2,3: side pockets
		partColors: ["#0f766e", "#14b3a5", "#f59e0b", "#f59e0b"],
		gloss: 0.44,
		faceScale: 1.0,
		details: [
			// 前置拉链口袋 + 金色拉链条
			{ partIdx: 1, d: rrectPath(28, 65, 44, 19, 6), fill: "rgba(15,118,110,0.42)", attach: "front" },
			{ partIdx: 1, d: "M33 69H67", stroke: "#fcd34d", strokeWidth: 2, attach: "front" },
			{ partIdx: 1, d: rrectPath(58, 68.5, 3.2, 5.5, 1.4), fill: "#fbbf24", attach: "front" },
		],
		definition: def(
			"backpack",
			"Backpack",
			"M37 28C37 16 42 11 50 11C58 11 63 16 63 28Z" +
				"M43 26L57 26C57 20 54.5 17 50 17C45.5 17 43 20 43 26Z" +
				"M34 24H66C75 24 81 31 81 42V78C81 84.5 76 89 69.5 89H30.5C24 89 19 84.5 19 78V42C19 31 25 24 34 24Z" +
				"M15 54H22V80H15A4 4 0 0 1 11 76V58A4 4 0 0 1 15 54Z" +
				"M78 54H85A4 4 0 0 1 89 58V76A4 4 0 0 1 85 80H78Z",
			{ x: 50, y: 47, spacing: 18, scale: 1.1 },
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
			// 顶部果蒂凹窝阴影 + 果皮润泽反光
			{ partIdx: 0, d: ellipsePath(50, 31.5, 7, 2.4), fill: "rgba(136,19,55,0.28)", attach: "front" },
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
		details: [
			// 内嵌荧光屏框（稳稳落在机身前脸内）+ 侧边双旋钮
			{ partIdx: 0, d: rrectPath(24, 36, 46, 40, 9), fill: "#1e1b4b", attach: "front" },
			{ partIdx: 0, d: rrectPath(26.5, 38.5, 41, 35, 7), fill: "#312e81", attach: "front" },
			{ partIdx: 0, d: circlePath(78, 45, 3.4), fill: "#fbbf24", attach: "core" },
			{ partIdx: 0, d: circlePath(78, 55.5, 3.4), fill: "#f472b6", attach: "core" },
			{ partIdx: 0, d: "M75 64H81M75 68H81", stroke: "rgba(224,231,255,0.45)", strokeWidth: 1.5, attach: "core" },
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

export function characterSpec(id: AgentCharacterId | undefined): CharacterSpec {
	if (id) {
		for (const c of AGENT_CHARACTERS) {
			if (c.id === id) return c;
		}
	}
	return AGENT_CHARACTERS[0]!;
}
