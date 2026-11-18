// 右栏 —— 属性检查器。
//
// 无选中：当前页信息（组件数、已接属性编辑数）。
// 有选中：组件名 + 实测尺寸 + 属性编辑器（按 `playground.tsx` 登记的
// ControlDef 分发：text→Input、number→NumberField、boolean→Switch、
// select→分段钮/Select、color→ColorSwatch），改动写属性信号、画布实时重渲染。
// 所有帧都有「帧宽」段（窄/标准/宽）；卡片帧宽度由规格档控制，只给提示。

import { Scroll, Text, View, type Signal } from "nsh";
import { Input as BaseInput } from "nsh/base";
import { color, space, text } from "../../../shared/components/src/kit/tokens";
import { NumberField, Select, Switch, selectFlat, type SelectSection } from "../../../shared/components/src/kit/kit-forms";
import { ColorSwatch } from "../../../shared/components/src/kit/kit-colors";
import { isCardPage } from "./card-size";
import { FRAME_WIDTH_PRESETS, frameWidth } from "./Canvas";
import { demoStore, playgroundOf, type ControlDef, type DemoStore } from "./playground";
import { navItemOf } from "./nav";
import { UIButton } from "./ui";

export interface InspectorProps {
	/** 当前页（无选中时显示页面信息）。 */
	pageTitle: () => string;
	/** 当前选中的组件 id 集合（框选可多选）。 */
	selected: () => string[];
	/** 每帧实测尺寸（画布 onLayout 记录）。 */
	sizes: () => Record<string, { origin: { x: number; y: number }; size: { width: number; height: number } }>;
	/** 用户改过的帧宽（id → px）。 */
	widths: Signal<Record<string, number>>;
}

const labelStyle = { fontSize: 11, fontWeight: "600", color: color.mutedForeground } as const;

// ---------------------------------------------------------------------------

function TextEditor(props: { store: DemoStore; control: ControlDef }) {
	// nsh/base 的 Input（不走 kit）：要挂无障碍标签，headless 测试按它定位。
	return (
		<BaseInput
			value={String(props.store[props.control.key]())}
			onChange={({ value }) => props.store[props.control.key].set(value)}
			accessibilityLabel={`属性 ${props.control.label}`}
		/>
	);
}

function NumberEditor(props: { store: DemoStore; control: Extract<ControlDef, { type: "number" }> }) {
	return (
		<NumberField
			value={() => Number(props.store[props.control.key]())}
			onChange={(n) => props.store[props.control.key].set(n)}
			min={props.control.min}
			max={props.control.max}
			step={props.control.step}
		/>
	);
}

function BooleanEditor(props: { store: DemoStore; control: ControlDef }) {
	return (
		<Switch
			checked={() => props.store[props.control.key]() === true}
			onChange={(next) => props.store[props.control.key].set(next)}
			label={props.control.label}
		/>
	);
}

function SelectEditor(props: { store: DemoStore; control: Extract<ControlDef, { type: "select" }> }) {
	const current = () => String(props.store[props.control.key]());
	// 选项 ≤ 4 用分段钮，更多的走 Select 下拉。
	if (props.control.options.length <= 4) {
		return (
			<View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
				{props.control.options.map((option) => (
					<UIButton
						size="sm"
						tone={current() === option.value ? "primary" : "outline"}
						label={option.label}
						accessibilityLabel={`属性 ${props.control.label} ${option.label}`}
						selected={current() === option.value}
						onPress={() => props.store[props.control.key].set(option.value)}
					/>
				))}
			</View>
		);
	}
	const sections: SelectSection[] = selectFlat(
		props.control.options.map((option) => ({ id: option.value, label: option.label })),
	);
	return (
		<Select
			sections={sections}
			selected={() => new Set([current()])}
			onToggle={(id) => props.store[props.control.key].set(id)}
			stretch
		/>
	);
}

function ColorEditor(props: { store: DemoStore; control: Extract<ControlDef, { type: "color" }> }) {
	return (
		<ColorSwatch
			colors={props.control.colors}
			value={() => String(props.store[props.control.key]())}
			onSelect={(next) => props.store[props.control.key].set(next)}
		/>
	);
}

function ControlRow(props: { store: DemoStore; control: ControlDef }) {
	const editor = () => {
		switch (props.control.type) {
			case "text":
				return <TextEditor store={props.store} control={props.control} />;
			case "number":
				return <NumberEditor store={props.store} control={props.control} />;
			case "boolean":
				return <BooleanEditor store={props.store} control={props.control} />;
			case "select":
				return <SelectEditor store={props.store} control={props.control} />;
			case "color":
				return <ColorEditor store={props.store} control={props.control} />;
		}
	};
	return (
		<View style={{ gap: 4 }}>
			<Text style={labelStyle}>{props.control.label}</Text>
			{editor()}
		</View>
	);
}

// ---------------------------------------------------------------------------

export function Inspector(props: InspectorProps) {
	const ids = () => props.selected();
	const sel = () => (ids().length === 1 ? ids()[0]! : "");
	const item = () => (sel() ? navItemOf(sel()) : undefined);
	const pg = () => (sel() ? playgroundOf(sel()) : undefined);
	const store = () => {
		const playground = pg();
		return playground ? demoStore(sel(), playground.defaults) : undefined;
	};
	const sizeOf = () => props.sizes()[sel()];
	const customWidth = () => props.widths()[sel()];
	const setWidth = (px: number) => props.widths.set({ ...props.widths(), [sel()]: px });
	const multiNames = () =>
		ids()
			.map((id) => navItemOf(id)?.label ?? id)
			.join("、");

	return (
		<View style={{ width: 280, flexShrink: 0, backgroundColor: color.card, borderLeftWidth: 1, borderColor: color.border }}>
			{/* 多选：框选的批次，只给计数与清单，不逐个改属性 */}
			<If when={ids().length > 1}>
				<View style={{ padding: space.x3, gap: space.x2 }}>
					<Text style={{ fontSize: text.base.size, fontWeight: "700", color: color.foreground }}>
						{`已选 ${String(ids().length)} 个组件`}
					</Text>
					<Text style={{ fontSize: text.sm.size, lineHeight: 20, color: color.secondaryForeground, numberOfLines: 4 }}>
						{multiNames()}
					</Text>
					<Text style={{ fontSize: 11, lineHeight: 18, color: color.mutedForeground }}>
						多选只作查看；点选其中一个帧回到单选，即可在上方改属性。
					</Text>
				</View>
			</If>
			<If
				when={ids().length === 1}
				else={
					<If when={ids().length === 0}>
						<View style={{ padding: space.x3, gap: space.x2 }}>
							<Text style={{ fontSize: text.base.size, fontWeight: "700", color: color.foreground }}>
								{props.pageTitle()}
							</Text>
							<Text style={{ fontSize: text.sm.size, lineHeight: 20, color: color.mutedForeground }}>
								在画布或左侧图层里点选一个组件，这里给出它的属性。
							</Text>
						</View>
					</If>
				}
			>
				<Scroll style={{ flex: 1 }} contentStyle={{ padding: space.x3, gap: space.x3 }}>
					{/* 头：组件名 + id */}
					<View style={{ gap: 2 }}>
						<Text style={{ fontSize: text.base.size, fontWeight: "700", color: color.foreground }}>
							{item()?.label ?? sel()}
						</Text>
						<Text style={{ fontSize: 11, fontFamily: "monospace", color: color.mutedForeground }}>
							{sel()}
						</Text>
					</View>

					{/* 实测尺寸 */}
					<View style={{ flexDirection: "row", gap: space.x2 }}>
						<Text style={labelStyle}>尺寸</Text>
						<Text style={{ fontSize: 11, fontFamily: "monospace", color: color.foreground }}>
							<If
								when={sizeOf() !== undefined}
								else={"—"}
							>
								{`${String(Math.round(sizeOf()!.size.width))} × ${String(Math.round(sizeOf()!.size.height))}`}
							</If>
						</Text>
					</View>

					{/* 帧宽段（卡片帧宽随规格档，不给改） */}
					<If when={!isCardPage(sel())}>
						<View style={{ gap: 4 }}>
							<Text style={labelStyle}>帧宽</Text>
							<View style={{ flexDirection: "row", gap: 6 }}>
								{FRAME_WIDTH_PRESETS.map((preset) => (
									<UIButton
										size="sm"
										tone={String(customWidth() ?? frameWidthOf(sel(), props.widths)) === preset.value ? "primary" : "outline"}
										label={preset.label}
										selected={String(customWidth() ?? frameWidthOf(sel(), props.widths)) === preset.value}
										onPress={() => setWidth(Number(preset.value))}
									/>
								))}
							</View>
						</View>
					</If>
					<If when={isCardPage(sel())}>
						<Text style={{ fontSize: 11, color: color.mutedForeground }}>卡片帧宽随规格档（顶栏切换小 / 中）。</Text>
					</If>

					{/* 组件属性 */}
					<If when={pg() !== undefined && pg()!.controls.length > 0}>
						<View style={{ gap: space.x3, paddingTop: space.x1, borderTopWidth: 1, borderColor: color.border }}>
							<Text style={{ fontSize: 11, fontWeight: "600", letterSpacing: 0.5, color: color.mutedForeground }}>
								属性
							</Text>
							<Each of={pg()!.controls} key={(control) => `${sel()}:${control.key}`}>
								{(control) => (
									<ControlRow store={store()!} control={control()} />
								)}
							</Each>
						</View>
					</If>
					<If when={pg() !== undefined && pg()!.controls.length === 0}>
						<Text style={{ fontSize: 11, color: color.mutedForeground }}>该组件暂无专属属性。</Text>
					</If>
					<If when={pg() === undefined}>
						<Text style={{ fontSize: 11, lineHeight: 18, color: color.mutedForeground }}>
							该组件暂未接属性编辑——画布上照常可交互。要给它接属性，在 `playground.tsx` 登记一条。
						</Text>
					</If>
				</Scroll>
			</If>
		</View>
	);
}

/** 帧当前生效宽（用户改档优先，否则默认规则）——给分段钮的高亮判断。 */
function frameWidthOf(id: string, widths: { (): Record<string, number> }): number {
	return frameWidth({ id, widths });
}
