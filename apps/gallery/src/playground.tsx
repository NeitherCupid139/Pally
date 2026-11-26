// 组件画廊的交互状态与矩阵注册表（Storybook / Ladle 风格）：
//
// 每个可交互调试的组件在这里登记：默认值、属性控件清单、单组件渲染、
// 以及状态矩阵渲染。右栏检查器按 `controls` 渲染套件控件（Input / Switch /
// Tabs / Select / NumberField / ColorSwatch），改动实时同步到舞台。

import { signal, Text, View, type JSX, type Signal } from "nsh";
import { color, space, text } from "../../../shared/components/src/kit/tokens";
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
import type { IconsName } from "../../../shared/components/src/Icons";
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
	/** 舞台居中展示的单组件活实例，在 JSX 表达式里读属性信号。 */
	render: (s: DemoStore) => JSX.Element;
	/** 可选的定制状态矩阵（不传则按 controls 自动生成对比矩阵）。 */
	renderMatrix?: (s: DemoStore) => JSX.Element;
}

// ---------------------------------------------------------------------------
// 属性信号存取（模块级单例：切换视角不丢已调的值）
// ---------------------------------------------------------------------------

const stores = new Map<string, DemoStore>();

/** 按默认值懒建某组件的属性信号（已建过则原样返回）。 */
export function demoStore(id: string, defaults: Record<string, ControlValue>): DemoStore {
	let store = stores.get(id);
	if (!store) {
		store = {};
		for (const [key, value] of Object.entries(defaults)) store[key] = signal(value);
		stores.set(id, store);
	}
	return store;
}

/** 重置某组件的属性信号回默认值。 */
export function resetDemoStore(id: string): void {
	const playground = PLAYGROUNDS[id];
	if (!playground) return;
	const store = demoStore(id, playground.defaults);
	for (const [key, value] of Object.entries(playground.defaults)) {
		store[key]?.set(value);
	}
}

const PLAYGROUNDS: Record<string, Playground> = {};

export function registerPlayground(id: string, playground: Playground): void {
	PLAYGROUNDS[id] = playground;
}

export function playgroundOf(id: string): Playground | undefined {
	return PLAYGROUNDS[id];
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
const SIZE_OPTIONS = [
	{ value: "sm", label: "sm" },
	{ value: "md", label: "md" },
	{ value: "lg", label: "lg" },
];
const BUTTON_ICON_MODES = [
	{ value: "none", label: "无图标" },
	{ value: "with", label: "带图标" },
	{ value: "only", label: "仅图标" },
];
const BUTTON_ICONS = [
	{ value: "plus", label: "plus" },
	{ value: "sparkles", label: "sparkles" },
	{ value: "globe", label: "globe" },
	{ value: "mail", label: "mail" },
	{ value: "settings", label: "settings" },
	{ value: "trash", label: "trash" },
	{ value: "ellipsis", label: "ellipsis" },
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

const variantOf = (s: DemoStore) => {
	const n = Number(s.variant());
	return Number.isFinite(n) && n >= 0 && n < BUTTON_VARIANTS.length ? n : 0;
};
const toneOf = (s: DemoStore) => (TONE_OPTIONS.some((o) => o.value === String(s.color())) ? String(s.color()) : "default");
const variant123 = (s: DemoStore) => (Math.min(3, Math.max(1, Number(s.variant()) || 1)) as 1 | 2 | 3);

// ---------------------------------------------------------------------------
// Button（重点打磨：完整单态调试 + 变体 × 状态二维矩阵）
// ---------------------------------------------------------------------------

function ButtonMatrix(props: { size: () => "sm" | "md" | "lg"; icon: () => IconsName }) {
	const cols = ["默认", "带图标", "仅图标", "加载中", "仅图标加载", "禁用"];
	return (
		<View style={{ gap: space.x5 }}>
			{/* 二维状态矩阵：变体 × 状态 */}
			<View style={{ gap: space.x2_5 }}>
				<View style={{ flexDirection: "row", alignItems: "center", gap: space.x3 }}>
					<View style={{ width: 76 }} />
					{cols.map((title) => (
						<View style={{ width: 108, alignItems: "center" }}>
							<Text style={{ fontSize: 11, fontWeight: "600", color: color.mutedForeground }}>
								{title}
							</Text>
						</View>
					))}
				</View>
				{BUTTON_VARIANTS.map((variant, index) => (
					<View style={{ flexDirection: "row", alignItems: "center", gap: space.x3 }}>
						<View style={{ width: 76 }}>
							<Text style={{ fontSize: 12, fontWeight: "500", color: color.secondaryForeground }}>
								{variant.name}
							</Text>
						</View>
						<View style={{ width: 108, alignItems: "center" }}>
							<StyledButton label="按钮" variant={index} size={props.size()} />
						</View>
						<View style={{ width: 108, alignItems: "center" }}>
							<StyledButton label="操作" variant={index} size={props.size()} icon={props.icon()} />
						</View>
						<View style={{ width: 108, alignItems: "center" }}>
							<StyledButton label="图标" variant={index} size={props.size()} icon={props.icon()} iconOnly />
						</View>
						<View style={{ width: 108, alignItems: "center" }}>
							<StyledButton label="加载中" variant={index} size={props.size()} icon="loader-circle" />
						</View>
						<View style={{ width: 108, alignItems: "center" }}>
							<StyledButton label="加载" variant={index} size={props.size()} icon="loader-circle" iconOnly />
						</View>
						<View style={{ width: 108, alignItems: "center" }}>
							<StyledButton label="禁用" variant={index} size={props.size()} disabled />
						</View>
					</View>
				))}
			</View>

			{/* 尺寸对照 */}
			<View style={{ gap: space.x2 }}>
				<Text style={{ fontSize: 11, fontWeight: "600", color: color.mutedForeground }}>尺寸对照</Text>
				<View style={{ flexDirection: "row", alignItems: "center", gap: space.x4 }}>
					{(["sm", "md", "lg"] as const).map((sz) => (
						<View style={{ flexDirection: "row", alignItems: "center", gap: space.x2 }}>
							<Text style={{ fontSize: 11, fontFamily: "monospace", color: color.mutedForeground }}>{sz}</Text>
							<StyledButton label="按钮" size={sz} />
							<StyledButton label="带图标" size={sz} icon={props.icon()} />
							<StyledButton label="纯图标" size={sz} icon={props.icon()} iconOnly />
							<StyledButton label="加载中" size={sz} icon="loader-circle" iconOnly />
						</View>
					))}
				</View>
			</View>
		</View>
	);
}

registerPlayground("kit-button", {
	defaults: {
		label: "开始使用",
		variant: "0",
		size: "md",
		iconMode: "none",
		icon: "plus",
		loading: false,
		disabled: false,
		stretch: false,
	},
	controls: [
		{ key: "label", label: "文案", type: "text" },
		{ key: "variant", label: "变体", type: "select", options: VARIANT_OPTIONS },
		{ key: "size", label: "尺寸", type: "select", options: SIZE_OPTIONS },
		{ key: "iconMode", label: "图标形态", type: "select", options: BUTTON_ICON_MODES },
		{ key: "icon", label: "图标", type: "select", options: BUTTON_ICONS },
		{ key: "loading", label: "加载中", type: "boolean" },
		{ key: "disabled", label: "禁用", type: "boolean" },
		{ key: "stretch", label: "撑满宽度", type: "boolean" },
	],
	render: (s) => (
		<Live
			deps={() => `${s.variant()}:${s.size()}:${s.iconMode()}:${s.stretch()}`}
			make={() => {
				const mode = String(s.iconMode());
				const isIconOnly = mode === "only";
				const resolvedIcon = () => {
					if (s.loading() === true) return "loader-circle" as IconsName;
					if (mode === "none") return undefined;
					return String(s.icon()) as IconsName;
				};
				return (
					<View style={{ width: s.stretch() === true ? 320 : undefined, alignItems: s.stretch() === true ? "stretch" : "center" }}>
						<StyledButton
							label={() => (s.loading() === true && !isIconOnly ? "加载中…" : String(s.label()))}
							variant={variantOf(s)}
							size={String(s.size()) as "sm" | "md" | "lg"}
							icon={resolvedIcon}
							iconOnly={isIconOnly}
							stretch={s.stretch() === true}
							disabled={() => s.disabled() === true}
						/>
					</View>
				);
			}}
		/>
	),
	renderMatrix: (s) => (
		<Live
			deps={() => `matrix:${s.size()}:${s.icon()}`}
			make={() => (
				<ButtonMatrix
					size={() => String(s.size()) as "sm" | "md" | "lg"}
					icon={() => String(s.icon()) as IconsName}
				/>
			)}
		/>
	),
});

// ---------------------------------------------------------------------------
// 其他套件组件注册
// ---------------------------------------------------------------------------

registerPlayground("kit-input", {
	defaults: { value: "", placeholder: "请输入…", disabled: false },
	controls: [
		{ key: "value", label: "内容", type: "text" },
		{ key: "placeholder", label: "占位文案", type: "text" },
		{ key: "disabled", label: "禁用", type: "boolean" },
	],
	render: (s) => (
		<Live
			deps={() => `input:${s.disabled()}:${s.placeholder()}`}
			make={() => (
				<Input
					value={() => String(s.value())}
					onChange={(next) => s.value.set(next)}
					placeholder={String(s.placeholder())}
					width={280}
					disabled={s.disabled() === true}
				/>
			)}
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
		<Live
			deps={() => `search:${s.placeholder()}`}
			make={() => (
				<SearchField
					value={() => String(s.value())}
					onChange={(next) => s.value.set(next)}
					placeholder={String(s.placeholder())}
					width={280}
				/>
			)}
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
		<Live
			deps={() => `cb:${s.label()}`}
			make={() => (
				<Checkbox
					selected={() => s.selected() === true}
					onToggle={() => s.selected.update((v) => !v)}
				>
					{String(s.label())}
				</Checkbox>
			)}
		/>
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
		<Live
			deps={() => `sw:${s.label()}`}
			make={() => (
				<Switch checked={() => s.checked() === true} onChange={(next) => s.checked.set(next)} label={String(s.label())} />
			)}
		/>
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
			deps={() => `badge:${s.size()}:${s.color()}:${s.text()}`}
			make={() => (
				<Badge standalone color={toneOf(s) as BadgeColor} size={String(s.size()) as BadgeSize}>
					{String(s.text())}
				</Badge>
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
			deps={() => `chip:${s.size()}:${s.color()}:${s.solid()}:${s.text()}`}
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
			deps={() => `avatar:${s.size()}:${s.name()}`}
			make={() => <Avatar size={String(s.size()) as "sm" | "md" | "lg"}>{String(s.name())}</Avatar>}
		/>
	),
});

registerPlayground("kit-kbd", {
	defaults: { text: "⌘K" },
	controls: [{ key: "text", label: "键帽", type: "text" }],
	render: (s) => (
		<Live deps={() => `kbd:${s.text()}`} make={() => <Kbd>{String(s.text())}</Kbd>} />
	),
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
			deps={() => `alert:${s.status()}:${s.title()}:${s.description()}`}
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
			deps={() => `circle:${s.size()}:${s.value()}`}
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
		<Live
			deps={() => `todo:${s.title()}:${s.footer()}`}
			make={() => (
				<TodoCard
					size={galleryCardSize()}
					title={String(s.title())}
					items={[
						{ text: "回设计评审邮件", note: "周五前", done: false },
						{ text: "取快递", done: true },
					]}
					footer={String(s.footer())}
				/>
			)}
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
		<Live
			deps={() => `cd:${s.title()}:${s.date()}:${s.tag()}:${s.variant()}`}
			make={() => (
				<CountdownCard
					size={galleryCardSize()}
					title={String(s.title())}
					date={String(s.date())}
					time="08:30 开考"
					tag={String(s.tag())}
					variant={variant123(s)}
				/>
			)}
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
		<Live
			deps={() => `hb:${s.name()}:${s.note()}:${s.variant()}`}
			make={() => (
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
			)}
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
		<Live
			deps={() => `fx:${s.from()}:${s.to()}:${s.amount()}:${s.rate()}:${s.variant()}`}
			make={() => (
				<FxCard
					from={String(s.from())}
					to={String(s.to())}
					amount={Number(s.amount())}
					rate={Number(s.rate())}
					converted={Math.round(Number(s.amount()) * Number(s.rate()) * 10) / 10}
					date="2026-11-13"
					variant={variant123(s)}
				/>
			)}
		/>
	),
});

registerPlayground("expense-card", {
	defaults: { title: "Expenses" },
	controls: [
		{ key: "title", label: "标题", type: "text" },
	],
	render: (s) => (
		<Live
			deps={() => `exp:${s.title()}`}
			make={() => (
				<ExpenseCard
					title={String(s.title())}
					currency="$"
					items={[
						{ name: "Travel", amount: 612, category: "travel" },
						{ name: "Housing", amount: 423, category: "home" },
						{ name: "Shopping", amount: 110, category: "shopping" },
						{ name: "Work", amount: 38, category: "work" },
						{ name: "Bills", amount: 26, category: "bills" },
						{ name: "Deliveries", amount: 55, category: "delivery" },
						{ name: "Dining", amount: 816, category: "dining" },
					]}
				/>
			)}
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
		<Live
			deps={() => `bdg:${s.title()}:${s.variant()}`}
			make={() => (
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
			)}
		/>
	),
});

/** 通用状态矩阵：对于没有定制矩阵但有 select / boolean 控件的组件，
 *  展开第一条 select 或全部 boolean 控件的状态对比行。 */
export function GenericMatrix(props: { id: string; playground: Playground; store: DemoStore }) {
	const selects = props.playground.controls.filter(
		(c): c is Extract<ControlDef, { type: "select" }> => c.type === "select",
	);
	const primary = selects[0];
	if (!primary) {
		return (
			<View style={{ alignItems: "center", gap: space.x3 }}>
				{props.playground.render(props.store)}
			</View>
		);
	}
	return (
		<View style={{ gap: space.x4, alignItems: "flex-start" }}>
			{primary.options.map((opt) => {
				const clone: DemoStore = { ...props.store, [primary.key]: signal<ControlValue>(opt.value) };
				return (
					<View style={{ flexDirection: "row", alignItems: "center", gap: space.x4 }}>
						<View style={{ width: 72 }}>
							<Text style={{ fontSize: 12, fontWeight: "500", color: color.mutedForeground }}>
								{opt.label}
							</Text>
						</View>
						<View style={{ alignItems: "flex-start" }}>
							{props.playground.render(clone)}
						</View>
					</View>
				);
			})}
		</View>
	);
}
