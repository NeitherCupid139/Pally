// ElementCard —— 化学元素卡：**围栏里只写原子序数**（1–118），符号 / 中文名 /
// 原子量 / 类别 / 周期族全部取自内置元素表（同密码先例：生成型内容由本机出，
// 模型只写「要哪一个」，无从编造数据）。表是事实常量，口径见注释。
//
// 数据由调用方给（任务结果里的 ```element 围栏，见 `shared/ui/src/card-directive.ts`）。
// elementByZ（导出给 card-text 的确定性转写共用）查不到时解析层整卡拒绝。

import { Text, View, type TextStyle, type ViewStyle } from "nsgo";
import { Icons } from "../Icons";
import { T } from "./kit";
import { isMediumWidget, widgetFrameStyle, type WidgetSizeInput } from "./kit-widget";

export interface ElementInfo {
	z: number
	sym: string
	zh: string
	/** 标准原子量（放射性元素为常见同位素质量数）。 */
	mass: number
	cat: ElementCat
	/** 族（1–18；镧系 / 锕系为 0）。 */
	group: number
	/** 周期（1–7；镧系 8、锕系 9 表示排在下方两行的展示行）。 */
	period: number
}

export type ElementCat =
	| "am" // 碱金属
	| "ae" // 碱土金属
	| "tm" // 过渡金属
	| "pt" // 后过渡金属
	| "md" // 类金属
	| "nm" // 非金属
	| "hl" // 卤素
	| "ng" // 惰性气体
	| "ln" // 镧系
	| "an"; // 锕系

/** 类别 → 中文名与配色（浅底深字）。 */
export const ELEMENT_CATS: Record<ElementCat, { label: string; bg: string; fg: string }> = {
	am: { label: "碱金属", bg: "#F9D9C0", fg: "#8A3D10" },
	ae: { label: "碱土金属", bg: "#F6E7B6", fg: "#7A5A0F" },
	tm: { label: "过渡金属", bg: "#CFE3F4", fg: "#175A82" },
	pt: { label: "后过渡金属", bg: "#D6EBD9", fg: "#276B3D" },
	md: { label: "类金属", bg: "#E5DFF3", fg: "#4E3B85" },
	nm: { label: "非金属", bg: "#C9E9D2", fg: "#1E6B38" },
	hl: { label: "卤素", bg: "#F7D8E6", fg: "#942E5B" },
	ng: { label: "惰性气体", bg: "#E3E3F9", fg: "#3D3D8F" },
	ln: { label: "镧系", bg: "#F0D9E2", fg: "#7C3350" },
	an: { label: "锕系", bg: "#EED3C8", fg: "#7C3B24" },
};

/** 118 元素表：[原子序数, 符号, 中文名, 原子量, 类别, 族, 周期]。 */
const TABLE: [number, string, string, number, ElementCat, number, number][] = [
	[1, "H", "氢", 1.008, "nm", 1, 1],
	[2, "He", "氦", 4.0026, "ng", 18, 1],
	[3, "Li", "锂", 6.94, "am", 1, 2],
	[4, "Be", "铍", 9.0122, "ae", 2, 2],
	[5, "B", "硼", 10.81, "md", 13, 2],
	[6, "C", "碳", 12.011, "nm", 14, 2],
	[7, "N", "氮", 14.007, "nm", 15, 2],
	[8, "O", "氧", 15.999, "nm", 16, 2],
	[9, "F", "氟", 18.998, "hl", 17, 2],
	[10, "Ne", "氖", 20.18, "ng", 18, 2],
	[11, "Na", "钠", 22.99, "am", 1, 3],
	[12, "Mg", "镁", 24.305, "ae", 2, 3],
	[13, "Al", "铝", 26.982, "pt", 13, 3],
	[14, "Si", "硅", 28.085, "md", 14, 3],
	[15, "P", "磷", 30.974, "nm", 15, 3],
	[16, "S", "硫", 32.06, "nm", 16, 3],
	[17, "Cl", "氯", 35.45, "hl", 17, 3],
	[18, "Ar", "氩", 39.95, "ng", 18, 3],
	[19, "K", "钾", 39.098, "am", 1, 4],
	[20, "Ca", "钙", 40.078, "ae", 2, 4],
	[21, "Sc", "钪", 44.956, "tm", 3, 4],
	[22, "Ti", "钛", 47.867, "tm", 4, 4],
	[23, "V", "钒", 50.942, "tm", 5, 4],
	[24, "Cr", "铬", 51.996, "tm", 6, 4],
	[25, "Mn", "锰", 54.938, "tm", 7, 4],
	[26, "Fe", "铁", 55.845, "tm", 8, 4],
	[27, "Co", "钴", 58.933, "tm", 9, 4],
	[28, "Ni", "镍", 58.693, "tm", 10, 4],
	[29, "Cu", "铜", 63.546, "tm", 11, 4],
	[30, "Zn", "锌", 65.38, "tm", 12, 4],
	[31, "Ga", "镓", 69.723, "pt", 13, 4],
	[32, "Ge", "锗", 72.63, "md", 14, 4],
	[33, "As", "砷", 74.922, "md", 15, 4],
	[34, "Se", "硒", 78.971, "nm", 16, 4],
	[35, "Br", "溴", 79.904, "hl", 17, 4],
	[36, "Kr", "氪", 83.798, "ng", 18, 4],
	[37, "Rb", "铷", 85.468, "am", 1, 5],
	[38, "Sr", "锶", 87.62, "ae", 2, 5],
	[39, "Y", "钇", 88.906, "tm", 3, 5],
	[40, "Zr", "锆", 91.224, "tm", 4, 5],
	[41, "Nb", "铌", 92.906, "tm", 5, 5],
	[42, "Mo", "钼", 95.95, "tm", 6, 5],
	[43, "Tc", "锝", 98, "tm", 7, 5],
	[44, "Ru", "钌", 101.07, "tm", 8, 5],
	[45, "Rh", "铑", 102.91, "tm", 9, 5],
	[46, "Pd", "钯", 106.42, "tm", 10, 5],
	[47, "Ag", "银", 107.87, "tm", 11, 5],
	[48, "Cd", "镉", 112.41, "tm", 12, 5],
	[49, "In", "铟", 114.82, "pt", 13, 5],
	[50, "Sn", "锡", 118.71, "pt", 14, 5],
	[51, "Sb", "锑", 121.76, "md", 15, 5],
	[52, "Te", "碲", 127.6, "md", 16, 5],
	[53, "I", "碘", 126.9, "hl", 17, 5],
	[54, "Xe", "氙", 131.29, "ng", 18, 5],
	[55, "Cs", "铯", 132.91, "am", 1, 6],
	[56, "Ba", "钡", 137.33, "ae", 2, 6],
	[57, "La", "镧", 138.91, "ln", 0, 8],
	[58, "Ce", "铈", 140.12, "ln", 0, 8],
	[59, "Pr", "镨", 140.91, "ln", 0, 8],
	[60, "Nd", "钕", 144.24, "ln", 0, 8],
	[61, "Pm", "钷", 145, "ln", 0, 8],
	[62, "Sm", "钐", 150.36, "ln", 0, 8],
	[63, "Eu", "铕", 151.96, "ln", 0, 8],
	[64, "Gd", "钆", 157.25, "ln", 0, 8],
	[65, "Tb", "铽", 158.93, "ln", 0, 8],
	[66, "Dy", "镝", 162.5, "ln", 0, 8],
	[67, "Ho", "钬", 164.93, "ln", 0, 8],
	[68, "Er", "铒", 167.26, "ln", 0, 8],
	[69, "Tm", "铥", 168.93, "ln", 0, 8],
	[70, "Yb", "镱", 173.05, "ln", 0, 8],
	[71, "Lu", "镥", 174.97, "ln", 0, 8],
	[72, "Hf", "铪", 178.49, "tm", 4, 6],
	[73, "Ta", "钽", 180.95, "tm", 5, 6],
	[74, "W", "钨", 183.84, "tm", 6, 6],
	[75, "Re", "铼", 186.21, "tm", 7, 6],
	[76, "Os", "锇", 190.23, "tm", 8, 6],
	[77, "Ir", "铱", 192.22, "tm", 9, 6],
	[78, "Pt", "铂", 195.08, "tm", 10, 6],
	[79, "Au", "金", 196.97, "tm", 11, 6],
	[80, "Hg", "汞", 200.59, "tm", 12, 6],
	[81, "Tl", "铊", 204.38, "pt", 13, 6],
	[82, "Pb", "铅", 207.2, "pt", 14, 6],
	[83, "Bi", "铋", 208.98, "pt", 15, 6],
	[84, "Po", "钋", 209, "md", 16, 6],
	[85, "At", "砹", 210, "hl", 17, 6],
	[86, "Rn", "氡", 222, "ng", 18, 6],
	[87, "Fr", "钫", 223, "am", 1, 7],
	[88, "Ra", "镭", 226, "ae", 2, 7],
	[89, "Ac", "锕", 227, "an", 0, 9],
	[90, "Th", "钍", 232.04, "an", 0, 9],
	[91, "Pa", "镤", 231.04, "an", 0, 9],
	[92, "U", "铀", 238.03, "an", 0, 9],
	[93, "Np", "镎", 237, "an", 0, 9],
	[94, "Pu", "钚", 244, "an", 0, 9],
	[95, "Am", "镅", 243, "an", 0, 9],
	[96, "Cm", "锔", 247, "an", 0, 9],
	[97, "Bk", "锫", 247, "an", 0, 9],
	[98, "Cf", "锎", 251, "an", 0, 9],
	[99, "Es", "锿", 252, "an", 0, 9],
	[100, "Fm", "镄", 257, "an", 0, 9],
	[101, "Md", "钔", 258, "an", 0, 9],
	[102, "No", "锘", 259, "an", 0, 9],
	[103, "Lr", "铹", 266, "an", 0, 9],
	[104, "Rf", "𬬻", 267, "tm", 4, 7],
	[105, "Db", "𬭊", 268, "tm", 5, 7],
	[106, "Sg", "𬭳", 269, "tm", 6, 7],
	[107, "Bh", "𬭛", 270, "tm", 7, 7],
	[108, "Hs", "𬭶", 269, "tm", 8, 7],
	[109, "Mt", "鿏", 278, "tm", 9, 7],
	[110, "Ds", "𫟼", 281, "tm", 10, 7],
	[111, "Rg", "𬬮", 282, "tm", 11, 7],
	[112, "Cn", "鎶", 285, "tm", 12, 7],
	[113, "Nh", "鉨", 286, "pt", 13, 7],
	[114, "Fl", "𫓧", 289, "pt", 14, 7],
	[115, "Mc", "镆", 290, "pt", 15, 7],
	[116, "Lv", "𫟅", 293, "pt", 16, 7],
	[117, "Ts", "鿬", 294, "hl", 17, 7],
	[118, "Og", "鿫", 294, "ng", 18, 7],
];

const BY_Z = new Map<number, ElementInfo>(
	TABLE.map(([z, sym, zh, mass, cat, group, period]) => [
		z,
		{ z, sym, zh, mass, cat, group, period },
	]),
);

/** 按原子序数查表：导出给转写层共用；1–118 之外返回 null（解析层整卡拒绝）。 */
export function elementByZ(z: number): ElementInfo | null {
	return BY_Z.get(z) ?? null;
}

/** 元素在迷你周期表里的位置：f 块排在下方两行（第 3 列起）。 */
function gridPos(el: ElementInfo): { row: number; col: number } {
	if (el.cat === "ln") return { row: 8, col: 3 + (el.z - 57) };
	if (el.cat === "an") return { row: 9, col: 3 + (el.z - 89) };
	return { row: el.period, col: el.group };
}

export interface ElementCardProps {
	/** 原子序数（1–118）——围栏里唯一的实质字段。 */
	z: number;
	/** 脚注备注。 */
	note?: string;
	/** 卡片尺寸：small（300×300）/ medium（600×300）。 */
	size?: WidgetSizeInput;
	width?: number;
	testID?: string;
}

const CARD: ViewStyle = {
	width: 336,
	maxWidth: "100%",
	borderRadius: 24,
	overflow: "hidden",
};

const NUM: TextStyle = {
	fontVariant: ["tabular-nums"],
};

const CELL = 13;
const GAP = 2;

export function ElementCard(props: ElementCardProps) {
	const el = elementByZ(props.z);
	if (!el) return null;
	const cat = ELEMENT_CATS[el.cat];
	const pos = gridPos(el);
	return (
		<View
			testID={props.testID ?? "element-card"}
			role="group"
			accessibilityLabel={`元素 ${el.zh}（${el.sym}，${el.z} 号），名称与原子量取自内置元素表`}
			style={{
				...CARD,
				...widgetFrameStyle(props.size, props.width),
				backgroundColor: T.surface,
				boxShadow:
					"0 0 0 1px rgba(0,0,0,0.04), 0 8px 32px -4px rgba(0,0,0,0.06), 0 1px 3px 0 rgba(0,0,0,0.04)",
			}}
		>
			{/* 头：元素方块（周期表风格）+ 中文名 */}
			<View style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingTop: 16, paddingBottom: 4 }}>
				<View
					style={{
						width: 58,
						height: 58,
						borderRadius: 12,
						alignItems: "center",
						justifyContent: "center",
						backgroundColor: cat.bg,
					}}
				>
					<Text style={{ ...NUM, fontSize: 9, lineHeight: 12, fontWeight: "600", color: cat.fg, alignSelf: "flex-start", marginLeft: 8 }}>
						{el.z}
					</Text>
					<Text style={{ fontSize: 24, lineHeight: 28, fontWeight: "700", color: cat.fg, marginTop: -4 }}>
						{el.sym}
					</Text>
				</View>
				<View style={{ flex: 1, minWidth: 0 }}>
					<Text style={{ fontSize: 16, lineHeight: 21, fontWeight: "600", numberOfLines: 1, color: T.foreground }}>
						{el.zh}
					</Text>
					<View style={{ flexDirection: "row", marginTop: 4 }}>
						<View style={{ borderRadius: 999, paddingHorizontal: 8, paddingVertical: 3, backgroundColor: cat.bg }}>
							<Text style={{ fontSize: 10.5, lineHeight: 14, fontWeight: "600", color: cat.fg }}>
								{cat.label}
							</Text>
						</View>
					</View>
				</View>
			</View>

			{/* 明细行：原子量 / 位置 */}
			<View style={{ paddingHorizontal: 16, paddingTop: 12, gap: 4 }}>
				<Row label="原子量" value={`${el.mass}`} />
				<Row
					label="位置"
					value={el.group > 0 ? `第 ${el.period} 周期 · 第 ${el.group} 族` : `第 ${el.period - 2} 行镧系锕系`}
				/>
			</View>

			{/* 迷你周期表：点亮当前元素所在格 */}
			<View style={{ paddingHorizontal: 16, paddingTop: 12 }}>
				<View style={{ gap: GAP }}>
					{[1, 2, 3, 4, 5, 6, 7].map((row) => (
						<View style={{ flexDirection: "row", gap: GAP }}>
							{Array.from({ length: 18 }, (_, i) => i + 1).map((col) => (
								<Cell lit={pos.row === row && pos.col === col} color={cat.bg} />
							))}
						</View>
					))}
					<View style={{ height: 4 }} />
					{[8, 9].map((row) => (
						<View style={{ flexDirection: "row", gap: GAP, marginLeft: (CELL + GAP) * 2 }}>
							{Array.from({ length: 15 }, (_, i) => i + 1).map((col) => (
								<Cell lit={pos.row === row && pos.col === col + 2} color={cat.bg} />
							))}
						</View>
					))}
				</View>
			</View>

			{/* 脚：口径说明 */}
			<If when={!!props.note} else={<View style={{ height: 16 }} />}>
				<View style={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: 16 }}>
					<View style={{ height: 1, marginBottom: 10, backgroundColor: T.surfaceSeparator }} />
					<View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
						<Icons name="cuboid" size={11} color={T.muted} />
						<Text style={{ fontSize: 11, lineHeight: 15, color: T.muted, flex: 1, minWidth: 0, numberOfLines: 1 }}>
							{props.note}
						</Text>
					</View>
				</View>
			</If>
		</View>
	);
}

function Cell(props: { lit: boolean; color: string }) {
	return (
		<View
			style={{
				width: CELL,
				height: CELL,
				borderRadius: 3,
				backgroundColor: props.lit ? props.color : T.surfaceSecondary,
			}}
		/>
	);
}

function Row(props: { label: string; value: string }) {
	return (
		<View
			style={{
				flexDirection: "row",
				alignItems: "center",
				gap: 10,
				borderRadius: 12,
				paddingHorizontal: 12,
				paddingVertical: 8,
				backgroundColor: T.surfaceSecondary,
			}}
		>
			<Text style={{ fontSize: 12, lineHeight: 17, color: T.muted, width: 56, numberOfLines: 1 }}>
				{props.label}
			</Text>
			<Text style={{ ...NUM, fontSize: 13.5, lineHeight: 18, fontWeight: "600", color: T.foreground, flex: 1, minWidth: 0, numberOfLines: 1 }}>
				{props.value}
			</Text>
		</View>
	);
}
