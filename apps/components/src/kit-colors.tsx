// 套件 · 颜色族 —— ColorArea / ColorField / ColorSlider / ColorSwatch /
// ColorSwatchPicker / ColorPicker。
//
// 视觉规格：Swatch 32 圆（sm 16 / md 24 / lg 36）；Slider 轨 h 20 圆角 16、
// 白描边 3px 的圆角拇指；Area 224 方形圆角 16、双色渐变底 + 拇指；Picker =
// 浮层组合（swatch 行 + area + slider + 字段）。NSH 无取色交互——示例展示
// 形态与静态值。

import { Text, View, signal, type YNode } from "nsh";
import { Button } from "nsh/base";
import { space, text } from "./tokens";
import { DemoBlock, KitPopover, T, TShadow } from "./kit";

const SWATCH_COLORS = [
	"#ff383c", "#f5a524", "#17c964", "#0485f7",
	"#71717a", "#18181b", "#a78bfa", "#f472b6",
];

/** Swatch：色块圆 + 选中白描边。 */
function ColorSwatch(props: { color: string; size?: "sm" | "md" | "lg"; selected?: boolean; onPress?: () => void }) {
	const box = props.size === "sm" ? 16 : props.size === "lg" ? 36 : 32;
	return (
		<Button
			onPress={() => props.onPress?.()}
			accessibilityLabel={props.color}
			style={{
				width: box,
				height: box,
				borderRadius: box / 2,
				backgroundColor: props.color,
				borderWidth: props.selected ? 2 : 0,
				borderColor: T.foreground,
			}}
			hoverStyle={{}}
		/>
	);
}

function ColorSwatchDemo() {
	return (
		<View style={{ gap: space.x5 }}>
			<DemoBlock title="Basic">
				<View style={{ flexDirection: "row", gap: space.x2 }}>
					{SWATCH_COLORS.slice(0, 5).map((color) => (
						<ColorSwatch color={color} />
					))}
				</View>
			</DemoBlock>
			<DemoBlock title="Sizes">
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
			<DemoBlock title="Basic">
				<View style={{ gap: space.x2 }}>
					<View style={{ flexDirection: "row", gap: space.x2, flexWrap: "wrap", width: 224 }}>
						{SWATCH_COLORS.map((color) => (
							<ColorSwatch
								color={color}
								selected={picked() === color}
								onPress={() => picked.set(color)}
							/>
						))}
					</View>
					<Text style={{ fontSize: text.sm.size, color: T.muted }}>{`Selected: ${picked()}`}</Text>
				</View>
			</DemoBlock>
		</View>
	);
}

/** ColorSlider：h 20 圆角 16 渐变轨 + 白描边拇指（值静态）。 */
function ColorSliderShape(props: { value: number; vertical?: boolean }) {
	return (
		<View
			style={{
				height: props.vertical ? 160 : 20,
				width: props.vertical ? 20 : 224,
				borderRadius: 16,
				backgroundImage: props.vertical
					? "linear-gradient(to top, #ffffff, #ff383c)"
					: "linear-gradient(to right, #ffffff, #ff383c)",
				overflow: "hidden",
			}}
		>
			<View
				style={{
					position: "absolute",
					top: props.vertical ? `${props.value * 100}%` : 2,
					left: props.vertical ? 2 : `${props.value * 100}%`,
					width: 16,
					height: 16,
					borderRadius: 8,
					backgroundColor: "rgba(255,56,60,0.75)",
					borderWidth: 3,
					borderColor: "#ffffff",
					boxShadow: TShadow.overlay,
				}}
			/>
		</View>
	);
}

function ColorSliderDemo() {
	return (
		<View style={{ gap: space.x5 }}>
			<DemoBlock title="Basic">
				<View style={{ gap: space.x1 }}>
					<ColorSliderShape value={0.7} />
					<Text style={{ fontSize: text.sm.size, fontWeight: "500", color: T.foreground }}>70%</Text>
				</View>
			</DemoBlock>
			<DemoBlock title="Vertical">
				<ColorSliderShape value={0.4} vertical />
			</DemoBlock>
		</View>
	);
}

/** ColorArea：224 方形、双色渐变（hue 底 + 白→透明纵向）+ 拇指。 */
function ColorAreaShape(props: { x: number; y: number }) {
	return (
		<View
			style={{
				width: 224,
				height: 224,
				borderRadius: 16,
				backgroundImage: "linear-gradient(to top, #00000000, #ffffffff), linear-gradient(to right, #ffffff, #ff383c)",
				overflow: "hidden",
			}}
		>
			<View
				style={{
					position: "absolute",
					left: `${props.x * 100}%`,
					top: `${(1 - props.y) * 100}%`,
					width: 16,
					height: 16,
					borderRadius: 8,
					backgroundColor: "#ff9d9e",
					borderWidth: 3,
					borderColor: "#ffffff",
					boxShadow: TShadow.overlay,
				}}
			/>
		</View>
	);
}

function ColorAreaDemo() {
	return (
		<View style={{ gap: space.x5 }}>
			<DemoBlock title="Basic">
				<ColorAreaShape x={0.7} y={0.6} />
			</DemoBlock>
		</View>
	);
}

function ColorFieldDemo() {
	return (
		<View style={{ gap: space.x5 }}>
			<DemoBlock title="Basic">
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
	const anchorNode = signal<YNode | null>(null);
	const picked = signal("#0485f7");
	return (
		<View style={{ gap: space.x5 }}>
			<DemoBlock title="Basic">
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
						<View style={{ width: 20, height: 20, borderRadius: 6, backgroundColor: picked() }} />
						<Text style={{ fontSize: text.sm.size, color: T.foreground }}>{picked().toUpperCase()}</Text>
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
								selected={picked() === color}
								onPress={() => picked.set(color)}
							/>
						))}
					</View>
					<ColorAreaShape x={0.7} y={0.6} />
					<ColorSliderShape value={0.7} />
				</KitPopover>
			</DemoBlock>
		</View>
	);
}

export {
	ColorAreaDemo,
	ColorFieldDemo,
	ColorPickerDemo,
	ColorSliderDemo,
	ColorSwatchDemo,
	ColorSwatchPickerDemo,
};
