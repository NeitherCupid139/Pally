// Figma 式工作台的属性编辑注册表。
//
// 每个可编辑组件在这里登记三件事：默认值、属性清单（编辑器类型）、渲染函数
// （直接挂 kit 组件、在 JSX 表达式里读属性信号）。画布上选中帧后，检查器按
// `controls` 渲染编辑器，改动即写信号、帧内实时重渲染；没登记的 id 走
// `demos.tsx` 的活示例（全交互，只是暂无专属属性）。
//
// Solid 语义（COMPAT C-28）：组件体只跑一次，信号读取必须发生在 JSX 表达式
// 里才被追踪。两类组件两种接法：
//   · 访问器 prop（Switch.checked / Input.value / StyledButton.label …）——
//     把信号访问器直接传下去，kit 内部在 JSX 里现读，天然响应；
//   · 快照 prop（尺寸/档位这类组件体一次性读掉的值）——`Live` 壳：依赖变 →
//     键变 → 子树整体重挂，新值落进新挂载。

import { signal, View, type JSX, type Signal } from "nsh";
import { space } from "../../../shared/components/src/kit/tokens";
import { BUTTON_VARIANTS, Spinner, StyledButton } from "../../../shared/components/src/kit/kit";
import {
	Checkbox,
	Input,
	NumberField,
	Radio,
	SearchField,
	Select,
	Switch,
	type SelectSection,
} from "../../../shared/components/src/kit/kit-forms";
import { Slider } from "../../../shared/components/src/kit/kit-controls";
import { Avatar, Badge, Chip, Kbd, type BadgeColor, type BadgeSize } from "../../../shared/components/src/kit/kit-display";
import { Alert, ProgressCircle, Track } from "../../../shared/components/src/kit/kit-feedback";
import { Tabs } from "../../../shared/components/src/kit/kit-navigation";
import { ColorSwatch } from "../../../shared/components/src/kit/kit-colors";
import { TodoCard } from "../../../shared/components/src/kit/kit-todo";
import { CountdownCard } from "../../../shared/components/src/kit/kit-countdown";
import { HabitCard } from "../../../shared/components/src/kit/kit-habit";
import { FxCard } from "../../../shared/components/src/kit/kit-fx";
import { ExpenseCard } from "../../../shared/components/src/kit/kit-expense";
import { BudgetCard } from "../../../shared/components/src/kit/kit-budget";
import { galleryCardSize } from "./card-size";

// ---------------------------------------------------------------------------
// 注册表类型
// ---------------------------------------------------------------------------

export type ControlValue = string | number | boolean;

export type ControlDef =
	| { key: string; label: string; type: "text" }
	| { key: string; label: string; type: "number"; min?: number; max?: number; step?: number }
	| { key: string; label: string; type: "boolean" }
	| { key: string; label: string; type: "select"; options: { value: string; label: string }[] }
	| { key: string; label: string; type: "color"; colors: string[] };

/** 一帧的属性信号（检查器写、渲染函数读）。 */
export type DemoStore = Record<string, Signal<ControlValue>>;

export interface Playground {
	/** 各属性的初值（键 = ControlDef.key）。 */
	defaults: Record<string, ControlValue>;
	/** 检查器要渲染的属性清单（顺序即展示顺序）。 */
	controls: ControlDef[];
	/** 帧内容：挂 kit 组件本体，在 JSX 表达式里读属性信号。 */
	render: (s: DemoStore) => JSX.Element;
}

// ---------------------------------------------------------------------------
// 属性信号存取（模块级单例：翻页 / 重排不丢已改的值）
// ---------------------------------------------------------------------------

const stores = new Map<string, DemoStore>();

/** 按默认值懒建某帧的属性信号（已建过则原样返回）。 */
export function demoStore(id: string, defaults: Record<string, ControlValue>): DemoStore {
	let store = stores.get(id);
	if (!store) {
		store = {};
		for (const [key, value] of Object.entries(defaults)) store[key] = signal(value);
		stores.set(id, store);
	}
	return store;
}

const PLAYGROUNDS: Record<string, Playground> = {};

export function registerPlayground(id: string, playground: Playground): void {
	PLAYGROUNDS[id] = playground;
}

export function playgroundOf(id: string): Playground | undefined {
	return PLAYGROUNDS[id];
}

/** 变体浮层的形态预设：从控件派生——select 的每个选项、boolean 的开/关，
 *  都是该组件的一种具体形态。点预设 = 把属性设成那档；`is` 标出当前正显示的
 *  那一档（浮层里的选中态）。 */
export interface VariantPreset {
	label: string;
	apply: (s: DemoStore) => void;
	is?: (s: DemoStore) => boolean;
}

/** 变体浮层的分组口径：按控件分组（「变体」「尺寸」「禁用」各一组）。 */
export interface VariantGroup {
	label: string;
	items: VariantPreset[];
}

export function variantGroups(id: string): VariantGroup[] {
	const playground = PLAYGROUNDS[id];
	if (!playground) return [];
	const out: VariantGroup[] = [];
	for (const control of playground.controls) {
		const items: VariantPreset[] = [];
		if (control.type === "select") {
			for (const option of control.options) {
				items.push({
					label: option.label,
					apply: (s) => s[control.key].set(option.value),
					is: (s) => String(s[control.key]()) === option.value,
				});
			}
		} else if (control.type === "boolean") {
			items.push({ label: `开·${control.label}`, apply: (s) => s[control.key].set(true), is: (s) => s[control.key]() === true });
			items.push({ label: `关·${control.label}`, apply: (s) => s[control.key].set(false), is: (s) => s[control.key]() === false });
		}
		if (items.length > 0) out.push({ label: control.label, items });
	}
	return out;
}

// ---------------------------------------------------------------------------
// 快照 prop 的重建壳
// ---------------------------------------------------------------------------

/** 依赖变 → 子树整体重挂（Each 按键保行，键变即重建该行）。 */
function Live(props: { deps: () => ControlValue; make: () => JSX.Element }) {
	return (
		<Each of={[{ k: String(props.deps()) }]} key={(row) => row.k}>
			{() => props.make()}
		</Each>
	);
}

// ---------------------------------------------------------------------------
// 常用选项
// ---------------------------------------------------------------------------

const VARIANT_OPTIONS = BUTTON_VARIANTS.map((v, i) => ({ value: String(i), label: v.name }));
const VARIANT_NAMES = BUTTON_VARIANTS.map((v) => v.name);
const SIZE_OPTIONS = [
	{ value: "sm", label: "sm" },
	{ value: "md", label: "md" },
	{ value: "lg", label: "lg" },
];
const TONE_OPTIONS = [
	{ value: "default", label: "默认" },
	{ value: "accent", label: "强调" },
	{ value: "success", label: "成功" },
	{ value: "warning", label: "警告" },
	{ value: "danger", label: "危险" },
];
const VARIANT123 = [
	{ value: "1", label: "方案 A" },
	{ value: "2", label: "方案 B" },
	{ value: "3", label: "方案 C" },
];
const PALETTE = ["#0d99ff", "#0e8a63", "#b45309", "#dc2626", "#7c3aed", "#171717", "#a1a1aa", "#f59e0b"];

const variantIndex = (name: string) => Math.max(0, VARIANT_NAMES.indexOf(name));
const variantOf = (s: DemoStore) => variantIndex(String(s.variant()));
const toneOf = (s: DemoStore) => (TONE_OPTIONS.some((o) => o.value === String(s.color())) ? String(s.color()) : "default");
const variant123 = (s: DemoStore) => (Math.min(3, Math.max(1, Number(s.variant()) || 1)) as 1 | 2 | 3);

// ---------------------------------------------------------------------------
// 注册表
// ---------------------------------------------------------------------------

registerPlayground("kit-button", {
	defaults: { label: "开始使用", variant: "0", size: "md", disabled: false },
	controls: [
		{ key: "label", label: "文案", type: "text" },
		{ key: "variant", label: "变体", type: "select", options: VARIANT_OPTIONS },
		{ key: "size", label: "尺寸", type: "select", options: SIZE_OPTIONS },
		{ key: "disabled", label: "禁用", type: "boolean" },
	],
	render: (s) => (
		<Live
			deps={s.size}
			make={() => (
				<StyledButton
					label={() => String(s.label())}
					variant={variantOf(s)}
					size={String(s.size()) as "sm" | "md" | "lg"}
					disabled={() => s.disabled() === true}
				/>
			)}
		/>
	),
});

registerPlayground("kit-input", {
	defaults: { value: "", placeholder: "请输入…", disabled: false },
	controls: [
		{ key: "value", label: "内容", type: "text" },
		{ key: "placeholder", label: "占位文案", type: "text" },
		{ key: "disabled", label: "禁用", type: "boolean" },
	],
	render: (s) => (
		<Input
			value={() => String(s.value())}
			onChange={(next) => s.value.set(next)}
			placeholder={String(s.placeholder())}
			width={260}
			disabled={s.disabled() === true}
		/>
	),
});

registerPlayground("kit-search-field", {
	defaults: { value: "", placeholder: "搜索…" },
	controls: [
		{ key: "value", label: "关键词", type: "text" },
		{ key: "placeholder", label: "占位文案", type: "text" },
	],
	render: (s) => (
		<SearchField
			value={() => String(s.value())}
			onChange={(next) => s.value.set(next)}
			placeholder={String(s.placeholder())}
			width={260}
		/>
	),
});

registerPlayground("kit-number-field", {
	defaults: { value: 8 },
	controls: [{ key: "value", label: "数值", type: "number", step: 1 }],
	render: (s) => (
		<NumberField value={() => Number(s.value())} onChange={(n) => s.value.set(n)} width={200} />
	),
});

registerPlayground("kit-checkbox", {
	defaults: { selected: true, label: "同步到日历" },
	controls: [
		{ key: "selected", label: "选中", type: "boolean" },
		{ key: "label", label: "标签", type: "text" },
	],
	render: (s) => (
		<Checkbox
			selected={() => s.selected() === true}
			onToggle={() => s.selected.update((v) => !v)}
		>
			{String(s.label())}
		</Checkbox>
	),
});

registerPlayground("kit-radio-group", {
	defaults: { pick: "专业版" },
	controls: [
		{
			key: "pick",
			label: "选中项",
			type: "select",
			options: [
				{ value: "标准版", label: "标准版" },
				{ value: "专业版", label: "专业版" },
				{ value: "旗舰版", label: "旗舰版" },
			],
		},
	],
	render: (s) => (
		<View style={{ gap: space.x2_5 }}>
			{["标准版", "专业版", "旗舰版"].map((plan) => (
				<Radio selected={() => s.pick() === plan} onSelect={() => s.pick.set(plan)}>
					{plan}
				</Radio>
			))}
		</View>
	),
});

const CATEGORY_SECTIONS: SelectSection[] = [
	{
		kind: "section",
		items: [
			{ id: "design", label: "设计" },
			{ id: "dev", label: "研发" },
			{ id: "ops", label: "运营" },
		],
	},
];

registerPlayground("kit-select", {
	defaults: { pick: "design" },
	controls: [
		{
			key: "pick",
			label: "选中项",
			type: "select",
			options: [
				{ value: "design", label: "设计" },
				{ value: "dev", label: "研发" },
				{ value: "ops", label: "运营" },
			],
		},
	],
	render: (s) => (
		<Select
			sections={CATEGORY_SECTIONS}
			selected={() => new Set([String(s.pick())])}
			onToggle={(id) => s.pick.set(id)}
			width={240}
		/>
	),
});

registerPlayground("kit-switch", {
	defaults: { checked: true, label: "接收通知" },
	controls: [
		{ key: "checked", label: "开启", type: "boolean" },
		{ key: "label", label: "标签", type: "text" },
	],
	render: (s) => (
		<Switch checked={() => s.checked() === true} onChange={(next) => s.checked.set(next)} label={String(s.label())} />
	),
});

registerPlayground("kit-slider", {
	defaults: { value: 40 },
	controls: [{ key: "value", label: "数值", type: "number", min: 0, max: 100, step: 1 }],
	render: (s) => (
		<Slider value={() => Number(s.value())} onChange={(next) => s.value.set(Number(next))} extent={260} />
	),
});

registerPlayground("kit-badge", {
	defaults: { text: "9", color: "accent", size: "md" },
	controls: [
		{ key: "text", label: "内容", type: "text" },
		{ key: "color", label: "颜色", type: "select", options: TONE_OPTIONS },
		{ key: "size", label: "尺寸", type: "select", options: SIZE_OPTIONS },
	],
	render: (s) => (
		<Live
			deps={() => `badge:${s.size()}`}
			make={() => (
				<View style={{ padding: space.x3 }}>
					<Badge standalone color={toneOf(s) as BadgeColor} size={String(s.size()) as BadgeSize}>
						{String(s.text())}
					</Badge>
				</View>
			)}
		/>
	),
});

registerPlayground("kit-chip", {
	defaults: { text: "进行中", color: "accent", size: "md", solid: false },
	controls: [
		{ key: "text", label: "文案", type: "text" },
		{ key: "color", label: "颜色", type: "select", options: TONE_OPTIONS },
		{ key: "size", label: "尺寸", type: "select", options: SIZE_OPTIONS },
		{ key: "solid", label: "实底", type: "boolean" },
	],
	render: (s) => (
		<Live
			deps={() => `chip:${s.size()}`}
			make={() => (
				<Chip
					color={toneOf(s) as "accent" | "success" | "warning" | "danger" | "default"}
					size={String(s.size()) as "sm" | "md" | "lg"}
					solid={s.solid() === true}
				>
					{String(s.text())}
				</Chip>
			)}
		/>
	),
});

registerPlayground("kit-avatar", {
	defaults: { name: "张三", size: "md" },
	controls: [
		{ key: "name", label: "文字回退", type: "text" },
		{ key: "size", label: "尺寸", type: "select", options: SIZE_OPTIONS },
	],
	render: (s) => (
		<Live
			deps={() => `avatar:${s.size()}`}
			make={() => <Avatar size={String(s.size()) as "sm" | "md" | "lg"}>{String(s.name())}</Avatar>}
		/>
	),
});

registerPlayground("kit-kbd", {
	defaults: { text: "⌘K" },
	controls: [{ key: "text", label: "键帽", type: "text" }],
	render: (s) => <Kbd>{String(s.text())}</Kbd>,
});

registerPlayground("kit-alert", {
	defaults: {
		status: "success",
		title: "已保存",
		description: "改动已同步到所有设备。",
	},
	controls: [
		{ key: "status", label: "状态", type: "select", options: TONE_OPTIONS },
		{ key: "title", label: "标题", type: "text" },
		{ key: "description", label: "描述", type: "text" },
	],
	render: (s) => (
		<Live
			deps={() => `alert:${s.status()}`}
			make={() => (
				<Alert
					status={toneOf(s) as "default" | "accent" | "success" | "warning" | "danger"}
					title={String(s.title())}
					description={String(s.description())}
					width={360}
				/>
			)}
		/>
	),
});

registerPlayground("kit-progress-bar", {
	defaults: { value: 0.4, color: "accent" },
	controls: [
		{ key: "value", label: "进度", type: "number", min: 0, max: 1, step: 0.05 },
		{ key: "color", label: "颜色", type: "select", options: TONE_OPTIONS },
	],
	render: (s) => (
		<Live
			deps={() => `track:${s.value()}:${s.color()}`}
			make={() => (
				<View style={{ width: 260 }}>
					<Track value={Number(s.value())} color={toneOf(s)} label="上传中" showValue />
				</View>
			)}
		/>
	),
});

registerPlayground("kit-progress-circle", {
	defaults: { value: 0.4, size: "28" },
	controls: [
		{ key: "value", label: "进度", type: "number", min: 0, max: 1, step: 0.05 },
		{
			key: "size",
			label: "尺寸",
			type: "select",
			options: [
				{ value: "20", label: "20" },
				{ value: "28", label: "28" },
				{ value: "36", label: "36" },
			],
		},
	],
	render: (s) => (
		<Live
			deps={() => `circle:${s.size()}`}
			make={() => <ProgressCircle value={Number(s.value())} size={Number(s.size())} />}
		/>
	),
});

registerPlayground("kit-spinner", {
	defaults: { size: 24 },
	controls: [{ key: "size", label: "尺寸", type: "number", min: 12, max: 48, step: 4 }],
	render: (s) => (
		<Live deps={() => `spinner:${s.size()}`} make={() => <Spinner size={Number(s.size())} />} />
	),
});

registerPlayground("kit-tabs", {
	defaults: { active: "1" },
	controls: [
		{
			key: "active",
			label: "选中段",
			type: "select",
			options: [
				{ value: "0", label: "总览" },
				{ value: "1", label: "明细" },
				{ value: "2", label: "报表" },
				{ value: "3", label: "设置" },
			],
		},
	],
	render: (s) => (
		<Tabs
			tabs={["总览", "明细", "报表", "设置"]}
			active={() => Number(s.active())}
			onChange={(index) => s.active.set(index)}
		/>
	),
});

registerPlayground("kit-color-swatch", {
	defaults: { value: "#0d99ff" },
	controls: [{ key: "value", label: "颜色", type: "color", colors: PALETTE }],
	render: (s) => (
		<ColorSwatch colors={PALETTE} value={() => String(s.value())} onSelect={(next) => s.value.set(next)} />
	),
});

// ---- 卡片（标量属性：标题 / 名称 / variant / 数值） ----

registerPlayground("todo-card", {
	defaults: { title: "今天的待办", footer: "2 条来自提醒事项" },
	controls: [
		{ key: "title", label: "标题", type: "text" },
		{ key: "footer", label: "脚注", type: "text" },
	],
	render: (s) => (
		<TodoCard
			size={galleryCardSize()}
			title={String(s.title())}
			items={[
				{ text: "回设计评审邮件", note: "周五前", done: false },
				{ text: "取快递", done: true },
			]}
			footer={String(s.footer())}
		/>
	),
});

registerPlayground("countdown-card", {
	defaults: { title: "考研", date: "2026-12-20", tag: "考试", variant: "1" },
	controls: [
		{ key: "title", label: "事件名", type: "text" },
		{ key: "date", label: "目标日", type: "text" },
		{ key: "tag", label: "角标", type: "text" },
		{ key: "variant", label: "设计档", type: "select", options: VARIANT123 },
	],
	render: (s) => (
		<CountdownCard
			size={galleryCardSize()}
			title={String(s.title())}
			date={String(s.date())}
			time="08:30 开考"
			tag={String(s.tag())}
			variant={variant123(s)}
		/>
	),
});

registerPlayground("habit-card", {
	defaults: { name: "早起", note: "最近 6 天", variant: "1" },
	controls: [
		{ key: "name", label: "习惯名", type: "text" },
		{ key: "note", label: "备注", type: "text" },
		{ key: "variant", label: "设计档", type: "select", options: VARIANT123 },
	],
	render: (s) => (
		<HabitCard
			name={String(s.name())}
			note={String(s.note())}
			days={[
				{ date: "2026-11-11", done: true },
				{ date: "2026-11-12", done: true },
				{ date: "2026-11-13", done: false },
				{ date: "2026-11-14", done: true },
				{ date: "2026-11-15", done: true },
				{ date: "2026-11-16", done: true },
			]}
			variant={variant123(s)}
		/>
	),
});

registerPlayground("fx-card", {
	defaults: { from: "USD", to: "CNY", amount: 100, rate: 7.231, variant: "1" },
	controls: [
		{ key: "from", label: "源币种", type: "text" },
		{ key: "to", label: "目标币种", type: "text" },
		{ key: "amount", label: "金额", type: "number", min: 0, step: 10 },
		{ key: "rate", label: "汇率", type: "number", min: 0, step: 0.001 },
		{ key: "variant", label: "设计档", type: "select", options: VARIANT123 },
	],
	render: (s) => (
		<FxCard
			from={String(s.from())}
			to={String(s.to())}
			amount={Number(s.amount())}
			rate={Number(s.rate())}
			converted={Math.round(Number(s.amount()) * Number(s.rate()) * 10) / 10}
			date="2026-11-13"
			variant={variant123(s)}
		/>
	),
});

registerPlayground("expense-card", {
	defaults: { title: "本月支出", variant: "1" },
	controls: [
		{ key: "title", label: "标题", type: "text" },
		{ key: "variant", label: "设计档", type: "select", options: VARIANT123 },
	],
	render: (s) => (
		<ExpenseCard
			title={String(s.title())}
			currency="¥"
			items={[
				{ name: "午餐", amount: 32, category: "餐饮" },
				{ name: "地铁", amount: 6, category: "通勤" },
				{ name: "咖啡", amount: 28, category: "餐饮" },
			]}
			variant={variant123(s)}
		/>
	),
});

registerPlayground("budget-card", {
	defaults: { title: "本月预算", variant: "1" },
	controls: [
		{ key: "title", label: "标题", type: "text" },
		{ key: "variant", label: "设计档", type: "select", options: VARIANT123 },
	],
	render: (s) => (
		<BudgetCard
			title={String(s.title())}
			currency="¥"
			items={[
				{ category: "餐饮", budget: 2000, spent: 1320 },
				{ category: "交通", budget: 500, spent: 210 },
				{ category: "娱乐", budget: 800, spent: 640 },
			]}
			variant={variant123(s)}
		/>
	),
});
