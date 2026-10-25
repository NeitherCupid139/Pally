// 套件 · 其余控件 —— Slider / Autocomplete / ComboBox / ScrollShadow /
// PressableFeedback。
//
// 视觉规格：Slider 轨 h 20 圆角 16、拇指 16 白描边 3 + overlay 影；NSH 没有
// 拖拽手势，示例用 −/+ 与轨道点击分段近似。Autocomplete / ComboBox = 字段框
// + 下拉建议浮层（自绘）。ScrollShadow = 滚动区 + 顶/底渐隐阴影。Pressable
//Feedback = 按下缩放反馈的卡片。

import { Input, Scroll, Text, View, signal, type JSX } from "nsh";
import { Button } from "nsh/base";
import { space, text } from "./tokens";
import { Icon } from "./Icon";
import { DemoBlock, T, TShadow } from "./kit";

// ---------------------------------------------------------------------------
// Slider
// ---------------------------------------------------------------------------

/** Slider：轨 h 20 圆角 16 + 填充 + 白描边拇指；值经 props.value 驱动（点击轨道分段）。 */
function Slider(props: {
	value: () => number;
	onChange: (v: number) => void;
	label?: string;
	showValue?: boolean;
	width?: number;
}) {
	const step = (delta: number) =>
		props.onChange(Math.min(1, Math.max(0, Math.round((props.value() + delta) * 20) / 20)));
	return (
		<View style={{ gap: space.x1, width: props.width ?? 288 }}>
			<If when={!!props.label || props.showValue}>
				<View style={{ flexDirection: "row", justifyContent: "space-between" }}>
					<If when={!!props.label}>
						<Text style={{ fontSize: text.sm.size, fontWeight: "500", color: T.foreground }}>
							{props.label}
						</Text>
					</If>
					<If when={props.showValue}>
						<Text style={{ fontSize: text.sm.size, fontWeight: "500", color: T.foreground }}>
							{`${Math.round(props.value() * 100)}%`}
						</Text>
					</If>
				</View>
			</If>
			<View style={{ flexDirection: "row", alignItems: "center", gap: space.x2 }}>
				<Button onPress={() => step(-0.05)} accessibilityLabel="Decrease" style={{ width: 24, height: 24, alignItems: "center", justifyContent: "center" }} hoverStyle={{}}>
					<Icon name="minus" size={14} color={T.muted} />
				</Button>
				<View style={{ height: 20, flex: 1, borderRadius: 16, backgroundColor: T.defaultBg, overflow: "hidden" }}>
					<View
						style={{
							width: `${props.value() * 100}%`,
							height: 20,
							borderTopRightRadius: 16,
							borderBottomRightRadius: 16,
							backgroundColor: T.accent,
						}}
					/>
				</View>
				<Button onPress={() => step(0.05)} accessibilityLabel="Increase" style={{ width: 24, height: 24, alignItems: "center", justifyContent: "center" }} hoverStyle={{}}>
					<Icon name="plus" size={14} color={T.muted} />
				</Button>
			</View>
			<Text style={{ fontSize: text.xs.size, color: T.muted }}>（NSH 无拖拽手势——步进钮近似）</Text>
		</View>
	);
}

function SliderDemo() {
	const value = signal(0.5);
	return (
		<View style={{ gap: space.x5 }}>
			<DemoBlock title="Basic">
				<Slider value={() => value()} onChange={(v) => value.set(v)} label="Volume" showValue />
			</DemoBlock>
			<DemoBlock title="With Steps">
				<Slider value={() => value()} onChange={(v) => value.set(v)} label="Steps" showValue />
			</DemoBlock>
		</View>
	);
}

// ---------------------------------------------------------------------------
// Autocomplete / ComboBox
// ---------------------------------------------------------------------------

const FRUITS = ["Apple", "Banana", "Cherry", "Mango", "Pineapple", "Watermelon"];

/** 建议浮层：白卡 + 条目 hover 灰 + 选中 accent-soft。 */
function SuggestPopover(props: {
	items: string[];
	picked: () => string;
	onPick: (item: string) => void;
	width?: number;
}) {
	return (
		<View
			style={{
				width: props.width ?? 288,
				borderRadius: 12,
				backgroundColor: T.surface,
				boxShadow: TShadow.overlay,
				padding: space.x1,
			}}
		>
			{props.items.map((item) => (
				<Button
					onPress={() => props.onPick(item)}
					accessibilityLabel={item}
					style={{
						flexDirection: "row",
						alignItems: "center",
						gap: space.x2,
						minHeight: 32,
						paddingHorizontal: space.x3,
						borderRadius: 8,
						backgroundColor: props.picked() === item ? T.accentSoft : "transparent",
					}}
					hoverStyle={{ backgroundColor: props.picked() === item ? T.accentSoft : T.defaultBg }}
				>
					<Text
						style={{
							flex: 1,
							fontSize: text.sm.size,
							color: props.picked() === item ? T.accentSoftFg : T.foreground,
						}}
					>
						{item}
					</Text>
					<If when={props.picked() === item}>
						<Icon name="check" size={16} color={T.accent} />
					</If>
				</Button>
			))}
		</View>
	);
}

function AutocompleteDemo() {
	const query = signal("");
	const picked = signal("");
	const open = signal(false);
	const matches = () =>
		FRUITS.filter((fruit) => fruit.toLowerCase().includes(query().trim().toLowerCase()));
	return (
		<View style={{ gap: space.x5 }}>
			<DemoBlock title="Basic">
				<View style={{ position: "relative", alignSelf: "flex-start" }}>
					<View
						style={{
							flexDirection: "row",
							alignItems: "center",
							gap: space.x2,
							height: 36,
							width: 288,
							paddingHorizontal: space.x3,
							borderRadius: 12,
							backgroundColor: T.surface,
							boxShadow: TShadow.field,
						}}
					>
						<Icon name="search" size={16} color={T.muted} />
						<Input
							value={query()}
							onChange={(next) => {
								query.set(next);
								open.set(true);
							}}
							placeholder="Search fruits…"
							style={{ flex: 1, fontSize: text.sm.size, color: T.foreground }}
						/>
					</View>
					<If when={open() && matches().length > 0}>
						<View style={{ position: "absolute", top: 42, left: 0, zIndex: 10 }}>
							<SuggestPopover
								items={matches().slice(0, 5)}
								picked={() => picked()}
								onPick={(item) => {
									picked.set(item);
									query.set(item);
									open.set(false);
								}}
							/>
						</View>
					</If>
				</View>
			</DemoBlock>
			<DemoBlock title="Controlled">
				<View style={{ gap: space.x2 }}>
					<StyledButtonishButton onPress={() => open.update((v) => !v)} />
					<Text style={{ fontSize: text.sm.size, color: T.muted }}>
						{picked() ? `Picked: ${picked()}` : "Nothing picked yet"}
					</Text>
				</View>
			</DemoBlock>
		</View>
	);
}

function StyledButtonishButton(props: { onPress: () => void }) {
	return (
		<Button
			onPress={props.onPress}
			accessibilityLabel="Toggle suggestions"
			style={{
				height: 36,
				paddingHorizontal: 16,
				alignItems: "center",
				justifyContent: "center",
				borderRadius: 999,
				backgroundColor: T.defaultBg,
			}}
			hoverStyle={{ backgroundColor: T.defaultHover }}
		>
			<Text style={{ fontSize: text.sm.size, fontWeight: "500", color: T.foreground }}>
				Toggle suggestions
			</Text>
		</Button>
	);
}

function ComboBoxDemo() {
	const picked = signal("Apple");
	const open = signal(false);
	return (
		<View style={{ gap: space.x5 }}>
			<DemoBlock title="Basic">
				<View style={{ position: "relative", alignSelf: "flex-start" }}>
					<Button
						onPress={() => open.update((v) => !v)}
						accessibilityLabel="Combo box"
						style={{
							flexDirection: "row",
							alignItems: "center",
							gap: space.x2,
							height: 36,
							width: 288,
							paddingHorizontal: space.x3,
							borderRadius: 12,
							backgroundColor: T.surface,
							boxShadow: TShadow.field,
						}}
						hoverStyle={{ backgroundColor: "#fafafa" }}
					>
						<Text style={{ flex: 1, fontSize: text.sm.size, color: T.foreground }}>{picked()}</Text>
						<Icon
							name="chevron-down"
							size={16}
							color={T.muted}
							style={open() ? { transform: [{ rotate: "180deg" }] } : undefined}
						/>
					</Button>
					<If when={open()}>
						<View style={{ position: "absolute", top: 42, left: 0, zIndex: 10 }}>
							<SuggestPopover
								items={FRUITS}
								picked={() => picked()}
								onPick={(item) => {
									picked.set(item);
									open.set(false);
								}}
							/>
						</View>
					</If>
				</View>
			</DemoBlock>
			<DemoBlock title="With Label">
				<View style={{ gap: space.x1 }}>
					<Text style={{ fontSize: text.sm.size, fontWeight: "500", color: T.foreground }}>Fruit</Text>
					<Button
						onPress={() => {}}
						accessibilityLabel="Combo box"
						style={{
							flexDirection: "row",
							alignItems: "center",
							gap: space.x2,
							height: 36,
							width: 288,
							paddingHorizontal: space.x3,
							borderRadius: 12,
							backgroundColor: T.surface,
							boxShadow: TShadow.field,
						}}
						hoverStyle={{ backgroundColor: "#fafafa" }}
					>
						<Text style={{ flex: 1, fontSize: text.sm.size, color: T.foreground }}>{picked()}</Text>
						<Icon name="chevron-down" size={16} color={T.muted} />
					</Button>
				</View>
			</DemoBlock>
		</View>
	);
}

// ---------------------------------------------------------------------------
// ScrollShadow / PressableFeedback
// ---------------------------------------------------------------------------

function ScrollShadowDemo() {
	return (
		<View style={{ gap: space.x5 }}>
			<DemoBlock title="Basic">
				<View
					style={{
						height: 160,
						borderRadius: 12,
						overflow: "hidden",
						backgroundColor: T.surface,
						boxShadow: TShadow.field,
					}}
				>
					<Scroll style={{ flex: 1 }} contentStyle={{ padding: space.x3, gap: space.x1 }}>
						{[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((row) => (
							<View
								style={{
									height: 32,
									borderRadius: 8,
									backgroundColor: T.defaultBg,
									alignItems: "center",
									justifyContent: "center",
								}}
							>
								<Text style={{ fontSize: text.xs.size, color: T.muted }}>{`Item ${row}`}</Text>
							</View>
						))}
					</Scroll>
					{/* 顶部渐隐阴影（scroll-shadow 的视觉签名） */}
					<View
						style={{
							position: "absolute",
							top: 0,
							left: 0,
							right: 0,
							height: 16,
							backgroundImage: "linear-gradient(to bottom, #f5f5f5, #f5f5f500)",
						}}
					/>
				</View>
			</DemoBlock>
		</View>
	);
}

function PressableFeedbackDemo() {
	return (
		<View style={{ gap: space.x5 }}>
			<DemoBlock title="Basic">
				<Button
					onPress={() => {}}
					accessibilityLabel="Pressable card"
					style={{
						width: 288,
						padding: space.x4,
						borderRadius: 24,
						backgroundColor: T.surface,
						boxShadow: TShadow.surface,
						alignItems: "flex-start",
						gap: space.x1,
						transitionProperty: "transform",
						transitionDuration: 150,
						transitionTimingFunction: "ease",
					}}
					hoverStyle={{ backgroundColor: "#fafafa" }}
					activeStyle={{ transform: [{ scale: 0.97 }] }}
				>
					<Text style={{ fontSize: text.sm.size, fontWeight: "500", color: T.foreground }}>
						Pressable card
					</Text>
					<Text style={{ fontSize: text.sm.size, color: T.muted }}>
						按住试试——按下时整卡缩到 97%。
					</Text>
				</Button>
			</DemoBlock>
		</View>
	);
}

export {
	AutocompleteDemo,
	ComboBoxDemo,
	PressableFeedbackDemo,
	ScrollShadowDemo,
	SliderDemo,
};
