// 套件 · 颜色族 —— ColorArea / ColorField / ColorSlider / ColorSwatch /
// ColorSwatchPicker / ColorPicker。
//
// 视觉规格：Swatch 32 圆（sm 16 / md 24 / lg 36）；Slider 轨 h 20 圆角 16、
// 白描边 3px 的圆角拇指；Area 224 方形圆角 16、白→hue 横向 × 透明→黑纵向 +
// 拇指；Picker = 浮层组合（swatch 行 + area + slider）。
//
// 交互（2026-10-27 补齐，人工报「无法选择颜色」）：颜色由 **HSV 三元组**
// （hue 0..360 / sat 0..1 / val 0..1）驱动——拖 Area 改 sat 与 val、拖 Slider
// 改 hue、点色板把该 hex 反解回 HSV 再喂给两者，三处是同一份状态。
// 拖动走 `PanResponder`（与 kit-controls 的 Slider 同款）：`locationX/Y` 是
// 「手指落下的视图」内坐标，所以拇指必须 `pointerEvents "none"`，否则按在
// 拇指上时 target 是拇指盒、换算恒偏。
// **选中态 / 位置一律传访问器、在 JSX 里当场读**（`selected={() => …}`、
// `left: frac() * span`）：画廊组件体只跑一次，把 `picked() === color` 先算成
// 布尔当 prop、或把 `frac()` 算进 const 再喂样式，都是挂载时拍下的快照——
// 点色板圆环不动、拖色域拇指不动，就是这次报的「无法选择颜色」。

import { PanResponder, Text, View, signal, type ViewRef } from "nsh";
import { Button } from "nsh/base";
import { space, text } from "./tokens";
import { DemoBlock, KitPopover, T, TShadow } from "./kit";

const SWATCH_COLORS = [
	"#ff383c", "#f5a524", "#17c964", "#0485f7",
	"#71717a", "#18181b", "#a78bfa", "#f472b6",
];

/** 色带 / 色域的 hue 档（0°…360°，首尾同色以便绕回）。 */
const HUE_RAMP = "#ff0000, #ffff00, #00ff00, #00ffff, #0000ff, #ff00ff, #ff0000";

/** 拇指边长（Area 与 Slider 共用）：也是两端内缩量的一半（= 8）。 */
const THUMB = 16;

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));

/** HSV → `#rrggbb`（全小写）。 */
function hsvToHex(h: number, s: number, v: number): string {
	const c = v * clamp01(s);
	const hh = ((((h % 360) + 360) % 360) / 60);
	const x = c * (1 - Math.abs((hh % 2) - 1));
	const m = v - c;
	const seg = Math.floor(hh) % 6;
	const rgb =
		seg === 0 ? [c, x, 0]
		: seg === 1 ? [x, c, 0]
		: seg === 2 ? [0, c, x]
		: seg === 3 ? [0, x, c]
		: seg === 4 ? [x, 0, c]
		: [c, 0, x];
	return "#" + rgb.map((n) => Math.round((n + m) * 255).toString(16).padStart(2, "0")).join("");
}

/** `#rrggbb` → HSV（色板反解用；8 位色往返无损）。 */
function hexToHsv(hex: string): { h: number; s: number; v: number } {
	const int = parseInt(hex.replace("#", ""), 16);
	const r = ((int >> 16) & 255) / 255;
	const g = ((int >> 8) & 255) / 255;
	const b = (int & 255) / 255;
	const max = Math.max(r, g, b);
	const d = max - Math.min(r, g, b);
	let h = 0;
	if (d > 0) {
		h =
			max === r ? 60 * (((g - b) / d) % 6)
			: max === g ? 60 * ((b - r) / d + 2)
			: 60 * ((r - g) / d + 4);
	}
	return { h: (h + 360) % 360, s: max === 0 ? 0 : d / max, v: max };
}

/** 选中态：布尔或**访问器**（动态态必须传访问器，见文件头）。 */
type Selected = boolean | (() => boolean);

/** Swatch：色块圆 + 选中白描边。 */
function ColorSwatch(props: {
	color: string;
	size?: "sm" | "md" | "lg";
	selected?: Selected;
	onPress?: () => void;
}) {
	const box = props.size === "sm" ? 16 : props.size === "lg" ? 36 : 32;
	// 每次读都重新求值（JSX 里现读现得，不是挂载快照）。
	const sel = () => (typeof props.selected === "function" ? props.selected() : !!props.selected);
	return (
		<Button
			onPress={() => props.onPress?.()}
			accessibilityLabel={props.color}
			style={{
				width: box,
				height: box,
				borderRadius: box / 2,
				backgroundColor: props.color,
				borderWidth: sel() ? 2 : 0,
				borderColor: T.foreground,
			}}
			hoverStyle={{}}
		/>
	);
}

function ColorSwatchDemo() {
	return (
		<View style={{ gap: space.x5 }}>
			<DemoBlock title="基础">
				<View style={{ flexDirection: "row", gap: space.x2 }}>
					{SWATCH_COLORS.slice(0, 5).map((color) => (
						<ColorSwatch color={color} />
					))}
				</View>
			</DemoBlock>
			<DemoBlock title="尺寸">
				<View style={{ flexDirection: "row", gap: space.x2, alignItems: "center" }}>
					<ColorSwatch color={T.accent} size="sm" />
					<ColorSwatch color={T.accent} size="md" />
					<ColorSwatch color={T.accent} size="lg" />
				</View>
			</DemoBlock>
		</View>
	);
}

function ColorSwatchPickerDemo() {
	const picked = signal(SWATCH_COLORS[3]);
	return (
		<View style={{ gap: space.x5 }}>
			<DemoBlock title="基础">
				<View style={{ gap: space.x2 }}>
					<View style={{ flexDirection: "row", gap: space.x2, flexWrap: "wrap", width: 224 }}>
						{SWATCH_COLORS.map((color) => (
							<ColorSwatch
								color={color}
								selected={() => picked() === color}
								onPress={() => picked.set(color)}
							/>
						))}
					</View>
					<Text style={{ fontSize: text.sm.size, color: T.muted }}>{`已选：${picked()}`}</Text>
				</View>
			</DemoBlock>
		</View>
	);
}

/** ColorArea：224 方形色域。底色 = 横向 `白 → hue`（= 饱和度 0→1），
 *  上叠纵向 `透明 → 黑`（= 明度 1→0），两层线性叠加正好是 HSV 的
 *  `sat×val` 那一套，所以拇指处的颜色就是 `hsvToHex(hue, sat, val)`——
 *  拖哪里取哪里，不会和看到的对不上。拇指 16 白描边 3，两端内缩 8 让圆点
 *  整颗落在面板里；拇指与底色是**两层兄弟**（几何层自己裁圆角），贴角时
 *  才不会连拇指一起被 `overflow: hidden` 切掉。 */
function ColorArea(props: {
	hue: () => number;
	sat: () => number;
	/** 明度：1 = 顶（最亮），0 = 底（黑）。 */
	val: () => number;
	onPick: (sat: number, value: number) => void;
	size?: number;
}) {
	const size = props.size ?? 224;
	const span = size - THUMB;
	const hueColor = () => `hsl(${Math.round(props.hue())},100%,50%)`;
	const pick = (x: number, y: number) => {
		const pad = THUMB / 2;
		props.onPick(clamp01((x - pad) / span), clamp01(1 - (y - pad) / span));
	};
	const pan = PanResponder.create({
		onStartShouldSetPanResponder: () => true,
		onMoveShouldSetPanResponder: () => true,
		onPanResponderGrant: (e) => pick(e.locationX, e.locationY),
		onPanResponderMove: (e) => pick(e.locationX, e.locationY),
	});
	return (
		<View {...pan.panHandlers} style={{ width: size, height: size }}>
			{/* 底色单独一层并裁圆角：拇指是它的兄弟，贴边 / 贴角时不会被
			    `overflow: hidden` 切掉一块。 */}
			<View
				style={{
					pointerEvents: "none",
					position: "absolute",
					left: 0,
					top: 0,
					width: size,
					height: size,
					borderRadius: 16,
					backgroundImage: `linear-gradient(to top, #000000, #00000000), linear-gradient(to right, #ffffff, ${hueColor()})`,
					overflow: "hidden",
				}}
			/>
			<View
				style={{
					pointerEvents: "none",
					position: "absolute",
					left: props.sat() * span,
					top: (1 - props.val()) * span,
					width: THUMB,
					height: THUMB,
					borderRadius: THUMB / 2,
					backgroundColor: hsvToHex(props.hue(), props.sat(), props.val()),
					borderWidth: 3,
					borderColor: "#ffffff",
					boxShadow: TShadow.overlay,
				}}
			/>
		</View>
	);
}

function ColorAreaDemo() {
	const hue = signal(359);
	const sat = signal(0.78);
	const val = signal(1);
	return (
		<View style={{ gap: space.x5 }}>
			<DemoBlock title="基础">
				<View style={{ gap: space.x2 }}>
					<ColorArea
						hue={hue}
						sat={sat}
						val={val}
						onPick={(s, v) => {
							sat.set(s);
							val.set(v);
						}}
					/>
					<Text style={{ fontSize: text.sm.size, color: T.muted }}>
						{`${hsvToHex(hue(), sat(), val()).toUpperCase()} · 饱和度 ${Math.round(sat() * 100)}% · 明度 ${Math.round(val() * 100)}%`}
					</Text>
				</View>
			</DemoBlock>
		</View>
	);
}

/** 色相角取整到 1°（显示用；滑块给的是分数）。 */
function hueAt(hue: number): number {
	return Math.round(((hue % 360) + 360) % 360);
}

/** ColorSlider：h 20 圆角 16 的色相带（`HUE_RAMP` 六段，首尾绕回），拇指
 *  16 白描边 3。横向左 0 → 右 360°，纵向下 0 → 上 360°（与 kit-controls 的
 *  纵向 Slider 同口径：min 在底）。两端内缩 8，拇指整颗可见。 */
function ColorSlider(props: {
	/** 0..1 的位置（= hue / 360）。 */
	value: () => number;
	onPick: (fraction: number) => void;
	vertical?: boolean;
	/** 轨道长：横 224 / 纵 160。 */
	extent?: number;
}) {
	const vertical = props.vertical === true;
	const len = props.extent ?? (vertical ? 160 : 224);
	const span = len - THUMB;
	const pad = THUMB / 2;
	const thumbHue = () => Math.round(clamp01(props.value()) * 360);
	const pick = (x: number, y: number) =>
		props.onPick(clamp01(((vertical ? len - y : x) - pad) / span));
	const pan = PanResponder.create({
		onStartShouldSetPanResponder: () => true,
		onMoveShouldSetPanResponder: () => true,
		onPanResponderGrant: (e) => pick(e.locationX, e.locationY),
		onPanResponderMove: (e) => pick(e.locationX, e.locationY),
	});
	const trackW = vertical ? 20 : len;
	const trackH = vertical ? len : 20;
	return (
		<View {...pan.panHandlers} style={{ width: trackW, height: trackH }}>
			{/* 色带裁圆角、拇指做兄弟节点（同 ColorArea：贴边不被切）。 */}
			<View
				style={{
					pointerEvents: "none",
					position: "absolute",
					left: 0,
					top: 0,
					width: trackW,
					height: trackH,
					borderRadius: 16,
					// 纵向「to top」= 首个色标在底，与 value 0 在底同向。
					backgroundImage: vertical
						? `linear-gradient(to top, ${HUE_RAMP})`
						: `linear-gradient(to right, ${HUE_RAMP})`,
					overflow: "hidden",
				}}
			/>
			<View
				style={{
					pointerEvents: "none",
					position: "absolute",
					left: vertical ? 2 : clamp01(props.value()) * span,
					top: vertical ? (1 - clamp01(props.value())) * span : 2,
					width: THUMB,
					height: THUMB,
					borderRadius: THUMB / 2,
					backgroundColor: `hsl(${thumbHue()},100%,50%)`,
					borderWidth: 3,
					borderColor: "#ffffff",
					boxShadow: TShadow.overlay,
				}}
			/>
		</View>
	);
}

function ColorSliderDemo() {
	const hue = signal(252);
	const verticalHue = signal(90);
	return (
		<View style={{ gap: space.x5 }}>
			<DemoBlock title="基础">
				<View style={{ gap: space.x1 }}>
					<ColorSlider value={() => hue() / 360} onPick={(f) => hue.set(f * 360)} />
					<Text style={{ fontSize: text.sm.size, fontWeight: "500", color: T.foreground }}>
						{`色相 ${hueAt(hue())}° · ${hsvToHex(hue(), 1, 1).toUpperCase()}`}
					</Text>
				</View>
			</DemoBlock>
			<DemoBlock title="垂直">
				<ColorSlider vertical value={() => verticalHue() / 360} onPick={(f) => verticalHue.set(f * 360)} />
			</DemoBlock>
		</View>
	);
}

function ColorFieldDemo() {
	return (
		<View style={{ gap: space.x5 }}>
			<DemoBlock title="基础">
				<View
					style={{
						flexDirection: "row",
						alignItems: "center",
						gap: space.x2,
						height: 36,
						width: 240,
						paddingHorizontal: space.x2,
						borderRadius: 12,
						backgroundColor: T.surface,
						boxShadow: TShadow.field,
					}}
				>
					<View style={{ width: 20, height: 20, borderRadius: 6, backgroundColor: "#ff383c" }} />
					<Text style={{ flex: 1, fontSize: text.sm.size, color: T.foreground }}>#FF383C</Text>
				</View>
			</DemoBlock>
		</View>
	);
}

function ColorPickerDemo() {
	const open = signal(false);
	const anchorNode = signal<ViewRef | null>(null);
	// 唯一真源是 HSV 三元组：hex 每次现算，色板点选反解回三元组。
	const hue = signal(208);
	const sat = signal(0.98);
	const val = signal(0.97);
	const hex = () => hsvToHex(hue(), sat(), val());
	const takeSwatch = (color: string) => {
		const hsv = hexToHsv(color);
		hue.set(hsv.h);
		sat.set(hsv.s);
		val.set(hsv.v);
	};
	return (
		<View style={{ gap: space.x5 }}>
			<DemoBlock title="基础">
				{/* 包壳 View 兼作 Overlay 锚点（ref 存信号）；点外部 / ESC / 再按
				    触发器都收起。 */}
				<View ref={(node) => anchorNode.set(node)} style={{ alignSelf: "flex-start" }}>
					<Button
						onPress={() => open.update((v) => !v)}
						accessibilityLabel="Open color picker"
						style={{
							flexDirection: "row",
							alignItems: "center",
							gap: space.x2,
							height: 36,
							paddingHorizontal: space.x2,
							borderRadius: 12,
							backgroundColor: T.surface,
							boxShadow: TShadow.field,
						}}
						hoverStyle={{ backgroundColor: "#fafafa" }}
					>
						<View style={{ width: 20, height: 20, borderRadius: 6, backgroundColor: hex() }} />
						<Text style={{ fontSize: text.sm.size, color: T.foreground }}>{hex().toUpperCase()}</Text>
					</Button>
				</View>
				<KitPopover
					open={open}
					anchor={anchorNode}
					width={264}
					onClose={() => open.set(false)}
					style={{
						gap: space.x3,
						padding: space.x4,
						borderRadius: 24,
						backgroundColor: T.surface,
						boxShadow: TShadow.overlay,
					}}
				>
					<View style={{ flexDirection: "row", gap: space.x2, flexWrap: "wrap" }}>
						{SWATCH_COLORS.map((color) => (
							<ColorSwatch
								color={color}
								selected={() => hex() === color}
								onPress={() => takeSwatch(color)}
							/>
						))}
					</View>
					<ColorArea
						hue={hue}
						sat={sat}
						val={val}
						onPick={(s, v) => {
							sat.set(s);
							val.set(v);
						}}
					/>
					<ColorSlider value={() => hue() / 360} onPick={(f) => hue.set(f * 360)} />
				</KitPopover>
			</DemoBlock>
		</View>
	);
}

export {
	ColorArea,
	ColorSlider,
	ColorSwatch,
	hsvToHex,
	hexToHsv,
	ColorAreaDemo,
	ColorFieldDemo,
	ColorPickerDemo,
	ColorSliderDemo,
	ColorSwatchDemo,
	ColorSwatchPickerDemo,
};