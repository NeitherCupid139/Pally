// 组件页的「示例」区 —— 真渲染、真交互，不是截图。
//
// 每个条目是一个**组件工厂**（挂载时自建信号，换页即重建），id 与 `nav.ts`
// 对齐。没收录的 id（List / Overlay / NavStack / WebView / Sheet /
// SafeAreaView——API 未在仓库用过；PallySidebar——容器级，侧栏自己
// 就是示例）不显示示例区，页面只有文档。
//
// Native 分档演示的是层 3 的 `Glass*`（模块侧等价物，探针分流：Pally 宿主
// 里走真原生玻璃，`nsh run` 开发宿主里走 TSX 玻璃近似——两条路都能看）。

import { Canvas, Input, Scroll, Text, View, signal, type JSX, type ViewStyle } from "nsh";
import { Button, Dialog, Switch, Tab, Tabs } from "nsh/base";
import { color, radius, space, text } from "./tokens";
import { Icon } from "./Icon";
import { BUTTON_VARIANTS, DemoBlock, StyledButton, T } from "./kit";
import {
	ButtonGroupDemo,
	CloseButtonDemo,
	ToggleButtonDemo,
	ToggleButtonGroupDemo,
} from "./kit-buttons";
import {
	CheckboxDemo,
	CheckboxGroupDemo,
	ControlFieldDemo,
	DescriptionDemo,
	ErrorMessageDemo,
	FieldErrorDemo,
	FieldsetDemo,
	FormDemo,
	InputDemo as KitInputDemo,
	InputGroupDemo,
	InputOTPDemo,
	LabelDemo,
	NumberFieldDemo,
	RadioGroupDemo,
	SearchFieldDemo,
	SelectDemo,
	SwitchDemo as KitSwitchDemo,
	TextAreaDemo,
	TextFieldDemo,
} from "./kit-forms";
import {
	AvatarDemo,
	AvatarGroupDemo,
	BadgeDemo,
	CardDemo,
	ChipDemo,
	KbdDemo,
	ListBoxDemo,
	ListGroupDemo,
	SeparatorDemo,
	SurfaceDemo,
	TableDemo,
	TagGroupDemo,
	TextKitDemo,
	ToolbarDemo,
	TypographyDemo,
} from "./kit-display";
import {
	AlertDemo,
	MeterDemo,
	ProgressBarDemo,
	ProgressCircleDemo,
	SkeletonDemo,
	SkeletonGroupDemo,
	SpinnerDemo,
} from "./kit-feedback";
import {
	BreadcrumbsDemo,
	DisclosureDemo,
	DisclosureGroupDemo,
	DropdownDemo,
	LinkDemo,
	LinkButtonDemo,
	MenuDemo as KitMenuDemo,
	PaginationDemo,
	TabsKitDemo,
} from "./kit-navigation";
import {
	AlertDialogDemo,
	BottomSheetDemo,
	DialogDemo as KitDialogDemo,
	DrawerDemo,
	ModalDemo,
	PopoverDemo as KitPopoverDemo,
	ToastDemo,
	TooltipDemo,
} from "./kit-overlays";
import {
	CalendarDemo,
	DateFieldDemo,
	DatePickerDemo,
	DateRangePickerDemo,
	RangeCalendarDemo,
	TimeFieldDemo,
} from "./kit-datetime";
import {
	ColorAreaDemo,
	ColorFieldDemo,
	ColorPickerDemo,
	ColorSliderDemo,
	ColorSwatchDemo,
	ColorSwatchPickerDemo,
} from "./kit-colors";
import {
	AutocompleteDemo,
	ComboBoxDemo,
	PressableFeedbackDemo,
	ScrollShadowDemo,
	SliderDemo,
} from "./kit-controls";
import {
	GlassButton,
	GlassSearchField,
	GlassSegmentedControl,
	GlassSurface,
} from "../../../shared/components/src";

// ---------------------------------------------------------------------------
// 层 1 · 原语
// ---------------------------------------------------------------------------

function ViewDemo() {
	return (
		<View style={{ gap: space.x2 }}>
			<View style={{ flexDirection: "row", gap: space.x2, height: 72 }}>
				<View style={{ flex: 2, backgroundColor: "rgba(23,23,23,0.08)", borderRadius: radius.md, alignItems: "center", justifyContent: "center" }}>
					<Text style={{ fontSize: text.xs.size, color: color.mutedForeground }}>flex: 2</Text>
				</View>
				<View style={{ flex: 1, backgroundColor: "rgba(23,23,23,0.16)", borderRadius: radius.md, alignItems: "center", justifyContent: "center" }}>
					<Text style={{ fontSize: text.xs.size, color: color.mutedForeground }}>flex: 1</Text>
				</View>
			</View>
			<View style={{ flexDirection: "row", gap: space.x1_5, alignItems: "center" }}>
				<View style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: color.primary }} />
				<Text style={{ fontSize: text.xs.size, color: color.mutedForeground }}>row + gap + alignItems</Text>
			</View>
		</View>
	);
}

function TextDemo() {
	const pressed = signal(0);
	return (
		<View style={{ gap: space.x2 }}>
			<Text style={{ fontSize: text.lg.size, fontWeight: "600", color: color.foreground }}>
				标题字 600
			</Text>
			<Text
				numberOfLines={1}
				style={{ fontSize: text.sm.size, color: color.mutedForeground }}
			>
				numberOfLines=1：这一行很长很长很长很长很长，超出部分被截断
			</Text>
			<Text
				onPress={() => pressed.update((n) => n + 1)}
				style={{
					fontSize: text.sm.size,
					color: color.primary,
					textDecorationLine: "underline",
				}}
			>
				{`内联链接，点了 ${pressed()} 次`}
			</Text>
		</View>
	);
}

function ScrollDemo() {
	return (
		<View
			style={{
				height: 120,
				borderWidth: 1,
				borderColor: color.border,
				borderRadius: radius.md,
				overflow: "hidden",
			}}
		>
			<Scroll style={{ flex: 1 }} contentStyle={{ padding: space.x2, gap: space.x1 }}>
				{[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((row) => (
					<View
						style={{
							height: 28,
							borderRadius: radius.sm,
							backgroundColor: "rgba(23,23,23,0.06)",
							alignItems: "center",
							justifyContent: "center",
						}}
					>
						<Text style={{ fontSize: text.xs.size, color: color.mutedForeground }}>
							{`第 ${row} 行（内容超出可滚动）`}
						</Text>
					</View>
				))}
			</Scroll>
		</View>
	);
}

function InputDemo() {
	const value = signal("");
	return (
		<View style={{ gap: space.x2 }}>
			<Input
				value={value()}
				onChange={(next) => value.set(next)}
				placeholder="输入点什么…"
				style={{
					height: 36,
					paddingHorizontal: space.x3,
					borderWidth: 1,
					borderColor: color.border,
					borderRadius: radius.md,
					backgroundColor: color.background,
					fontSize: text.sm.size,
					color: color.foreground,
				}}
			/>
			<Text style={{ fontSize: text.sm.size, color: color.mutedForeground }}>
				{`已输入：${value().length} 字`}
			</Text>
		</View>
	);
}

function CanvasDemo() {
	return (
		<View style={{ flexDirection: "row", gap: space.x4, alignItems: "center" }}>
			<Canvas
				style={{ width: 64, height: 64 }}
				draw={(ctx) => {
					const gradient = ctx.createLinearGradient(0, 0, 64, 64);
					gradient.addColorStop(0, "#f5f5f5");
					gradient.addColorStop(1, "#171717");
					ctx.fillStyle = gradient;
					ctx.beginPath();
					ctx.arc(32, 32, 30, 0, Math.PI * 2);
					ctx.fill();
				}}
			/>
			<Canvas
				style={{ width: 64, height: 64 }}
				draw={(ctx) => {
					ctx.strokeStyle = "#171717";
					ctx.lineWidth = 3;
					ctx.lineCap = "round";
					ctx.beginPath();
					ctx.moveTo(14, 50);
					ctx.quadraticCurveTo(32, 10, 50, 50);
					ctx.stroke();
				}}
			/>
			<Text style={{ fontSize: text.xs.size, color: color.mutedForeground }}>
				渐变填充 / 路径描边
			</Text>
		</View>
	);
}

// ---------------------------------------------------------------------------
// 层 2 · 基础组件
// ---------------------------------------------------------------------------

// Button 示例：共享令牌 / StyledButton / DemoBlock 在 `kit.tsx`（套件其它页面也用）。

function ButtonDemo() {
	const pending = signal(false);
	const startUpload = () => {
		pending.set(true);
		setTimeout(() => pending.set(false), 2000);
	};
	return (
		<View style={{ gap: space.x5 }}>
			<DemoBlock title="Variants">
				<View style={{ flexDirection: "row", flexWrap: "wrap", gap: space.x2 }}>
					{BUTTON_VARIANTS.map((variant, index) => (
						<StyledButton label={variant.name} variant={index} />
					))}
				</View>
			</DemoBlock>
			<DemoBlock title="Sizes">
				<View style={{ flexDirection: "row", alignItems: "center", gap: space.x2 }}>
					<StyledButton label="Small" size="sm" />
					<StyledButton label="Medium" size="md" />
					<StyledButton label="Large" size="lg" />
				</View>
			</DemoBlock>
			<DemoBlock title="With Icons">
				<View style={{ flexDirection: "row", flexWrap: "wrap", gap: space.x2 }}>
					<StyledButton label="Search" icon="globe" />
					<StyledButton label="Add Member" variant={1} icon="plus" />
					<StyledButton label="Email" variant={2} icon="mail" />
					<StyledButton label="Delete" variant={5} icon="trash-2" />
				</View>
			</DemoBlock>
			<DemoBlock title="Icon Only">
				<View style={{ flexDirection: "row", gap: space.x2 }}>
					<StyledButton label="More options" variant={2} icon="ellipsis" iconOnly />
					<StyledButton label="Settings" variant={1} icon="settings" iconOnly />
					<StyledButton label="Delete" variant={5} icon="trash-2" iconOnly />
				</View>
			</DemoBlock>
			<DemoBlock title="Loading">
				<StyledButton label="Uploading..." icon="loader-circle" />
			</DemoBlock>
			<DemoBlock title="Loading State">
				{/* 点击进 2 秒加载态再弹回：静态双实例 + If 切换（派生样式会冻结）。 */}
				<If
					when={pending()}
					else={<StyledButton label="Upload File" icon="paperclip" onPress={startUpload} />}
				>
					<StyledButton label="Uploading..." icon="loader-circle" />
				</If>
			</DemoBlock>
			<DemoBlock title="Full Width">
				<View style={{ width: 400, gap: space.x3 }}>
					<StyledButton label="Primary Button" stretch />
					<StyledButton label="With Icon" icon="plus" stretch />
				</View>
			</DemoBlock>
			<DemoBlock title="Disabled State">
				<View style={{ flexDirection: "row", flexWrap: "wrap", gap: space.x2 }}>
					{BUTTON_VARIANTS.slice(0, 6).map((variant, index) => (
						<StyledButton label={variant.name} variant={index} disabled />
					))}
				</View>
			</DemoBlock>
		</View>
	);
}

// ---------------------------------------------------------------------------
// Accordion（组合复刻）—— 1:1 对照 HeroUI 的 Accordion 文档
// ---------------------------------------------------------------------------

// nsh/base 没有现成的折叠面板；用 Button + <If> 自绘复刻，样式照
// `packages/styles/components/accordion.css` + v3 light 主题：default 档透明底
// + 1px `--separator` 分隔线 + hover `foreground 3%`；surface 档白卡 24 圆角
// （容器 overflow 裁出首末项圆角）+ hover `--default` + 内缩 3% 的分隔线；
// 正文 14 muted，指示器 16 muted 展开转 180°（换静态树切换，无过渡动画）。

/** 折叠面板本体见下方 Accordion。 */

interface AccordionEntry {
	title: string;
	body: string;
	/** lucide 图标名（标题左侧 16px muted）。 */
	icon?: string;
	/** 受控 / 自定义指示器条目的 id。 */
	id?: string;
	disabled?: boolean;
	/** 指示器样式（Custom Indicator 一节用）。 */
	indicator?: "chevron" | "plusminus" | "circle" | "chevrons";
}

/** 指示器：展开 = 旋转 180°（plusminus 换成 minus）；随静态树切换，无过渡动画。 */
function AccordionIndicator(props: {
	kind: NonNullable<AccordionEntry["indicator"]>;
	expanded: boolean;
}) {
	const name =
		props.kind === "plusminus"
			? props.expanded
				? "minus"
				: "plus"
			: props.kind === "circle"
				? "circle-chevron-down"
				: props.kind === "chevrons"
					? "chevrons-down"
					: "chevron-down";
	const icon = <Icon name={name} size={16} color={T.muted} />;
	if (props.expanded && props.kind !== "plusminus") {
		return <View style={{ transform: [{ rotate: "180deg" }] }}>{icon}</View>;
	}
	return icon;
}

/** 单条：收起 / 展开两棵静态树由 `<If>` 切换——展开态 trigger 不吃 hover（css 的 :not([aria-expanded=true])）、面板与旋转指示器都在树里。 */
function AccordionItem(props: {
	entry: AccordionEntry;
	open: () => boolean;
	onToggle: () => void;
	variant: "default" | "surface";
	/** 画底部 1px 分隔线（最后一条不画）。 */
	separator: boolean;
}) {
	const surface = props.variant === "surface";
	const hoverBg = surface ? T.defaultBg : T.hoverTint;
	const tree = (expanded: boolean) => (
		<View>
			<Button
				onPress={props.entry.disabled ? () => {} : props.onToggle}
				accessibilityLabel={props.entry.title}
				style={{
					flexDirection: "row",
					alignItems: "center",
					gap: space.x3,
					paddingHorizontal: space.x4,
					paddingVertical: space.x4,
					opacity: props.entry.disabled ? 0.5 : 1,
				}}
				hoverStyle={expanded || props.entry.disabled ? {} : { backgroundColor: hoverBg }}
			>
				<If when={!!props.entry.icon}>
					<Icon name={props.entry.icon ?? "check"} size={16} color={T.muted} />
				</If>
				<Text
					style={{
						flex: 1,
						fontSize: text.sm.size,
						fontWeight: "500",
						color: T.foreground,
					}}
				>
					{props.entry.title}
				</Text>
				<AccordionIndicator kind={props.entry.indicator ?? "chevron"} expanded={expanded} />
			</Button>
			<If when={expanded}>
				<Text
					style={{
						paddingHorizontal: space.x4,
						paddingBottom: space.x4,
						fontSize: text.sm.size,
						lineHeight: text.sm.line,
						color: T.muted,
					}}
				>
					{props.entry.body}
				</Text>
			</If>
			<If when={props.separator}>
				<View
					style={{
						height: 1,
						backgroundColor: surface ? T.surfaceSeparator : T.separator,
						marginHorizontal: surface ? 13 : 0,
					}}
				/>
			</If>
		</View>
	);
	return (
		<If when={props.open()} else={tree(false)}>
			{tree(true)}
		</If>
	);
}

/** 折叠面板本体：surface 档是白卡 24 圆角（overflow 裁出首末项圆角）。 */
function Accordion(props: {
	items: AccordionEntry[];
	variant?: "default" | "surface";
	hideSeparator?: boolean;
	multiple?: boolean;
	/** 受控模式（Controlled 一节）：展开集合与切换回调。 */
	expandedKeys?: () => Set<string>;
	onToggleItem?: (id: string) => void;
	/** 不给则撑满容器宽（FAQ Layout 的 w-full）。 */
	width?: number;
}) {
	const internal = signal<Set<string>>(new Set());
	const idOf = (index: number) => props.items[index].id ?? String(index);
	const isOpen = (index: number) => () =>
		(props.expandedKeys ? props.expandedKeys() : internal()).has(idOf(index));
	const toggle = (index: number) => () => {
		const id = idOf(index);
		if (props.expandedKeys && props.onToggleItem) {
			props.onToggleItem(id);
			return;
		}
		internal.update((prev) => {
			if (prev.has(id)) return new Set<string>();
			return props.multiple ? new Set([...prev, id]) : new Set([id]);
		});
	};
	const surface = props.variant === "surface";
	return (
		<View
			style={{
				width: props.width,
				backgroundColor: surface ? "#ffffff" : "transparent",
				borderRadius: surface ? 24 : 0,
				overflow: "hidden",
			}}
		>
			{props.items.map((entry, index) => (
				<AccordionItem
					entry={entry}
					open={isOpen(index)}
					onToggle={toggle(index)}
					variant={props.variant ?? "default"}
					separator={!props.hideSeparator && index < props.items.length - 1}
				/>
			))}
		</View>
	);
}

/** 文档 Usage 一节的六条 FAQ（图标对位 gravity-ui 的六个）。 */
const FAQ_ITEMS: AccordionEntry[] = [
	{
		title: "How do I place an order?",
		icon: "shopping-bag",
		body: "Browse our products, add items to your cart, and proceed to checkout. You'll need to provide shipping and payment information to complete your purchase.",
	},
	{
		title: "Can I modify or cancel my order?",
		icon: "receipt",
		body: "Yes, you can modify or cancel your order before it's shipped. Once your order is processed, you can't make changes.",
	},
	{
		title: "What payment methods do you accept?",
		icon: "credit-card",
		body: "We accept all major credit cards, including Visa, Mastercard, and American Express.",
	},
	{
		title: "How much does shipping cost?",
		icon: "box",
		body: "Shipping costs vary based on your location and the size of your order. We offer free shipping for orders over $50.",
	},
	{
		title: "Do you ship internationally?",
		icon: "globe",
		body: "Yes, we ship to most countries. Please check our shipping rates and policies for more information.",
	},
	{
		title: "How do I request a refund?",
		icon: "rotate-ccw",
		body: "If you're not satisfied with your purchase, you can request a refund within 30 days of purchase. Please contact our customer support team for assistance.",
	},
];

function AccordionDemo() {
	// Controlled 一节：受控展开集合 + 上一个/下一个（docs 的 useDisclosureGroupNavigation）。
	const order = ["getting-started", "core-concepts", "advanced-usage"];
	const keys = signal<Set<string>>(new Set(["getting-started"]));
	const current = () => {
		const open = keys();
		for (let i = 0; i < order.length; i++) if (open.has(order[i])) return i;
		return -1;
	};
	const go = (delta: number) =>
		keys.set(new Set([order[Math.min(order.length - 1, Math.max(0, current() + delta))]]));
	const toggle = (id: string) =>
		keys.update((prev) => {
			const next = new Set(prev);
			if (next.has(id)) next.delete(id);
			else next.add(id);
			return next;
		});
	return (
		<View style={{ gap: space.x5 }}>
			<DemoBlock title="Basic">
				<Accordion items={FAQ_ITEMS} width={448} />
			</DemoBlock>
			<DemoBlock title="Surface">
				<Accordion items={FAQ_ITEMS} variant="surface" width={448} />
			</DemoBlock>
			<DemoBlock title="Without Separator">
				<Accordion items={FAQ_ITEMS.slice(0, 3)} hideSeparator width={448} />
			</DemoBlock>
			<DemoBlock title="Multiple Expanded">
				<Accordion
					multiple
					width={448}
					items={[
						{
							title: "Getting Started",
							body: "Learn the basics of HeroUI and how to integrate it into your React project. This section covers installation, setup, and your first component.",
						},
						{
							title: "Core Concepts",
							body: "Understand the fundamental concepts behind HeroUI, including the compound component pattern, styling with Tailwind CSS, and accessibility features.",
						},
						{
							title: "Advanced Usage",
							body: "Explore advanced features like custom variants, theme customization, and integration with other libraries in your React ecosystem.",
						},
						{
							title: "Best Practices",
							body: "Follow our recommended best practices for building performant, accessible, and maintainable applications with HeroUI components.",
						},
					]}
				/>
			</DemoBlock>
			<DemoBlock title="Disabled State">
				<View style={{ gap: space.x3 }}>
					<View style={{ gap: space.x1_5 }}>
						<Text style={{ fontSize: text.sm.size, fontWeight: "500", color: T.muted }}>
							Entire accordion disabled
						</Text>
						<Accordion
							width={448}
							items={[
								{
									title: "Disabled Item 1",
									body: "This content cannot be accessed when the accordion is disabled.",
									disabled: true,
								},
								{
									title: "Disabled Item 2",
									body: "This content cannot be accessed when the accordion is disabled.",
									disabled: true,
								},
							]}
						/>
					</View>
					<View style={{ gap: space.x1_5 }}>
						<Text style={{ fontSize: text.sm.size, fontWeight: "500", color: T.muted }}>
							Individual items disabled
						</Text>
						<Accordion
							width={448}
							items={[
								{ title: "Active Item", body: "This item is active and can be toggled normally." },
								{
									title: "Disabled Item",
									body: "This content cannot be accessed when the item is disabled.",
									disabled: true,
								},
								{ title: "Another Active Item", body: "This item is also active and can be toggled." },
							]}
						/>
					</View>
				</View>
			</DemoBlock>
			<DemoBlock title="Controlled">
				<View style={{ gap: space.x3 }}>
					<View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
						<View style={{ flexDirection: "row", gap: space.x1 }}>
							<Text style={{ fontSize: text.sm.size, color: T.muted }}>Expanded: </Text>
							<Text style={{ fontSize: text.sm.size, fontWeight: "600", color: T.foreground }}>
								{[...keys()].join(", ") || "none"}
							</Text>
						</View>
						<View style={{ flexDirection: "row", gap: space.x2 }}>
							<If
								when={current() > 0}
								else={
									<StyledButton label="Previous item" variant={1} size="sm" iconOnly icon="chevron-up" disabled />
								}
							>
								<StyledButton
									label="Previous item"
									variant={1}
									size="sm"
									iconOnly
									icon="chevron-up"
									onPress={() => go(-1)}
								/>
							</If>
							<If
								when={current() < order.length - 1}
								else={
									<StyledButton label="Next item" variant={1} size="sm" iconOnly icon="chevron-down" disabled />
								}
							>
								<StyledButton
									label="Next item"
									variant={1}
									size="sm"
									iconOnly
									icon="chevron-down"
									onPress={() => go(1)}
								/>
							</If>
						</View>
					</View>
					<Accordion
						width={448}
						expandedKeys={() => keys()}
						onToggleItem={toggle}
						items={[
							{
								id: "getting-started",
								title: "Getting Started",
								body: "Learn the basics of HeroUI and how to integrate it into your React project. This section covers installation, setup, and your first component.",
							},
							{
								id: "core-concepts",
								title: "Core Concepts",
								body: "Understand the fundamental concepts behind HeroUI, including the compound component pattern, styling with Tailwind CSS, and accessibility features.",
							},
							{
								id: "advanced-usage",
								title: "Advanced Usage",
								body: "Explore advanced features like custom variants, theme customization, and integration with other libraries in your React ecosystem.",
							},
						]}
					/>
				</View>
			</DemoBlock>
			<DemoBlock title="Custom Indicator">
				<Accordion
					variant="surface"
					width={448}
					items={[
						{
							id: "1",
							indicator: "plusminus",
							title: "Using Plus/Minus Icon",
							body: "This accordion uses a plus icon that transforms when expanded. The icon automatically rotates 45 degrees to form an X.",
						},
						{
							id: "2",
							indicator: "circle",
							title: "Using Caret Icon",
							body: "This item uses a caret icon for the indicator. The rotation animation is applied automatically.",
						},
						{
							id: "3",
							indicator: "chevrons",
							title: "Using Arrow Icon",
							body: "This item uses an arrow icon. Any icon you pass will receive the rotation animation when the item expands.",
						},
					]}
				/>
			</DemoBlock>
			<DemoBlock title="FAQ Layout">
				<View style={{ gap: space.x6 }}>
					<View style={{ gap: space.x1 }}>
						<Text style={{ fontSize: 24, fontWeight: "700", color: T.foreground }}>
							Frequently Asked Questions
						</Text>
						<Text style={{ fontSize: text.lg.size, fontWeight: "500", color: T.muted }}>
							Everything you need to know about licensing and usage.
						</Text>
					</View>
					{[
						{
							title: "General",
							items: FAQ_ITEMS.slice(0, 2).map(({ title, body }) => ({ title, body })),
						},
						{
							title: "Licensing",
							items: [
								{
									title: "How do I purchase a license?",
									body: "You can purchase a license directly from our website. Select the license type that fits your needs and proceed to checkout.",
								},
								{
									title: "What is the difference between a standard and a pro license?",
									body: "A standard license is for personal use or small projects, while a pro license includes commercial use rights and priority support.",
								},
							],
						},
						{
							title: "Support",
							items: [
								{
									title: "How do I get support?",
									body: "You can reach our support team through the contact form on our website, or email us directly at support@example.com.",
								},
							],
						},
					].map((category) => (
						<View>
							<Text
								style={{
									fontSize: text.base.size,
									fontWeight: "500",
									color: T.muted,
									marginBottom: space.x2,
								}}
							>
								{category.title}
							</Text>
							<Accordion items={category.items} variant="surface" />
						</View>
					))}
				</View>
			</DemoBlock>
		</View>
	);
}

function DialogDemo() {
	const open = signal(false);
	return (
		<View style={{ gap: space.x2 }}>
			<Button
				onPress={() => open.set(true)}
				accessibilityLabel="打开对话框"
				style={{
					alignSelf: "flex-start",
					paddingHorizontal: space.x4,
					paddingVertical: space.x2_5,
					borderWidth: 1,
					borderColor: color.border,
					borderRadius: radius.md,
					backgroundColor: color.secondary,
				}}
				hoverStyle={{ backgroundColor: color.accent }}
			>
				<Text style={{ fontSize: text.sm.size, fontWeight: "500", color: color.foreground }}>
					打开对话框
				</Text>
			</Button>
			<Dialog
				open={open()}
				animation="fade"
				onOpenChange={(next) => {
					if (!next) open.set(false);
				}}
				backdropStyle={{ backgroundColor: "rgba(0,0,0,0.2)" }}
				style={{
					width: 320,
					alignSelf: "center",
					backgroundColor: color.popover,
					borderWidth: 1,
					borderColor: color.border,
					borderRadius: radius.xxl,
					padding: space.x5,
					gap: space.x3,
				}}
			>
				<Text style={{ fontSize: text.base.size, fontWeight: "600", color: color.foreground }}>
					这是一个 Dialog
				</Text>
				<Text style={{ fontSize: text.sm.size, color: color.mutedForeground }}>
					点背景或下面的按钮都能关掉它。
				</Text>
				<Button
					onPress={() => open.set(false)}
					accessibilityLabel="关闭"
					style={{
						alignSelf: "flex-end",
						paddingHorizontal: space.x3,
						paddingVertical: space.x1_5,
						backgroundColor: color.primary,
						borderRadius: radius.md,
					}}
				>
					<Text style={{ fontSize: text.sm.size, color: "#fafafa" }}>关闭</Text>
				</Button>
			</Dialog>
		</View>
	);
}

function PopoverDemo() {
	// nsh/base `Popover` 的 trigger 在开发宿主实测点不开（连同 `Menu`，见
	// README「组件分类选择器」一行与 ROADMAP v0.29.0 ⑤），这里自绘形态演示：
	// 点按钮开合浮层卡（避免再赌组件行为）。
	const open = signal(false);
	return (
		<View style={{ gap: space.x2 }}>
			<Button
				onPress={() => open.update((value) => !value)}
				accessibilityLabel="弹出说明"
				style={{
					alignSelf: "flex-start",
					paddingHorizontal: space.x4,
					paddingVertical: space.x2_5,
					borderWidth: 1,
					borderColor: color.border,
					borderRadius: radius.md,
					backgroundColor: open() ? color.accent : color.secondary,
				}}
				hoverStyle={{ backgroundColor: color.accent }}
			>
				<Text style={{ fontSize: text.sm.size, fontWeight: "500", color: color.foreground }}>
					{open() ? "收起说明" : "弹出说明"}
				</Text>
			</Button>
			<If when={open()}>
				<View
					style={{
						width: 260,
						padding: space.x4,
						borderWidth: 1,
						borderColor: color.border,
						borderRadius: radius.xl,
						backgroundColor: color.popover,
						boxShadow: "0 8px 24px rgba(0,0,0,0.10)",
						gap: space.x2,
					}}
				>
					<Text style={{ fontSize: text.sm.size, fontWeight: "600", color: color.foreground }}>
						浮层卡
					</Text>
					<Text style={{ fontSize: text.sm.size, color: color.mutedForeground }}>
						形态演示（自绘）：锚定在触发钮下方、带边框与投影；再点一次按钮收起。
					</Text>
				</View>
			</If>
		</View>
	);
}

function SwitchDemo() {
	// 两个**静态实例**用 `<If>` 切换（If 的 when 直读信号是唯一保证响应式的
	// 路径）：不把动态值写进 style / checked——组件体只跑一次，写在属性里的
	// 派生样式可能被冻结（「按了没反应」就是这么来的）。
	const on = signal(false);
	const thumb = {
		width: 22,
		height: 22,
		borderRadius: 999,
		backgroundColor: "#FFFFFF",
		boxShadow: "0 1px 2px rgba(0,0,0,0.28)",
	};
	const trackOf = (checked: boolean) => ({
		width: 46,
		height: 28,
		borderRadius: 999,
		padding: 3,
		justifyContent: checked ? ("flex-end" as const) : ("flex-start" as const),
		backgroundColor: checked ? "#22A355" : "rgba(0,0,0,0.18)",
	});
	return (
		<View style={{ flexDirection: "row", gap: space.x3, alignItems: "center" }}>
			<If
				when={on()}
				else={
					<Switch checked={false} onChange={(next) => on.set(next)} style={trackOf(false)} thumbStyle={thumb} />
				}
			>
				<Switch checked onChange={(next) => on.set(next)} style={trackOf(true)} thumbStyle={thumb} />
			</If>
			<If when={on()} else={<Text style={{ fontSize: text.sm.size, color: color.mutedForeground }}>关</Text>}>
				<Text style={{ fontSize: text.sm.size, color: color.foreground }}>开</Text>
			</If>
		</View>
	);
}

function MenuDemo() {
	// 自绘菜单：nsh/base `Menu` 的 trigger 实测点不开（见 PopoverDemo 注释），
	// 这里用与侧栏分类选择器同一套已验证机制演示菜单形态与交互。
	const open = signal(false);
	const picked = signal("重新加载");
	const items = ["重新加载", "在访达中显示", "设为默认", "删除"];
	return (
		<View style={{ gap: space.x2 }}>
			<Button
				onPress={() => open.update((value) => !value)}
				accessibilityLabel="打开菜单"
				style={{
					alignSelf: "flex-start",
					flexDirection: "row",
					alignItems: "center",
					gap: space.x2,
					paddingHorizontal: space.x4,
					paddingVertical: space.x2_5,
					borderWidth: 1,
					borderColor: color.border,
					borderRadius: radius.md,
					backgroundColor: open() ? color.accent : color.secondary,
				}}
				hoverStyle={{ backgroundColor: color.accent }}
			>
				<Text style={{ fontSize: text.sm.size, fontWeight: "500", color: color.foreground }}>
					操作菜单
				</Text>
				<Icon name="chevron-down" size={14} color={color.iconMuted} />
			</Button>
			<If when={open()}>
				<View
					style={{
						width: 220,
						padding: space.x1,
						borderWidth: 1,
						borderColor: color.border,
						borderRadius: radius.xl,
						backgroundColor: color.popover,
						boxShadow: "0 8px 24px rgba(0,0,0,0.10)",
						gap: space.x0_5,
					}}
				>
					{items.slice(0, 3).map((item) => (
						<Button
							onPress={() => {
								picked.set(item);
								open.set(false);
							}}
							accessibilityLabel={item}
							style={{
								flexDirection: "row",
								alignItems: "center",
								paddingHorizontal: space.x3,
								paddingVertical: space.x2,
								borderRadius: radius.md,
							}}
							hoverStyle={{ backgroundColor: color.accent }}
						>
							<Text
								style={{
									flex: 1,
									fontSize: text.sm.size,
									color: item === "删除" ? "#d1352b" : color.foreground,
								}}
							>
								{item}
							</Text>
							<If when={picked() === item}>
								<Icon name="check" size={14} color={color.icon} />
							</If>
						</Button>
					))}
					<View style={{ height: 1, backgroundColor: color.border, marginVertical: space.x0_5 }} />
					<Button
						onPress={() => {
							picked.set("删除");
							open.set(false);
						}}
						accessibilityLabel="删除"
						style={{
							flexDirection: "row",
							paddingHorizontal: space.x3,
							paddingVertical: space.x2,
							borderRadius: radius.md,
						}}
						hoverStyle={{ backgroundColor: color.accent }}
					>
						<Text style={{ flex: 1, fontSize: text.sm.size, color: "#d1352b" }}>删除</Text>
					</Button>
				</View>
			</If>
			<Text style={{ fontSize: text.sm.size, color: color.mutedForeground }}>
				{`上次选择：${picked()}`}
			</Text>
		</View>
	);
}

function TabsDemo() {
	const tab = signal(0);
	const tabs = ["第一个", "第二个", "第三个"];
	return (
		<View style={{ gap: space.x3 }}>
			<Tabs style={{ flexDirection: "row", gap: space.x1 }}>
				{tabs.map((label, index) => (
					<Tab
						selected={tab() === index}
						onPress={() => tab.set(index)}
						style={{
							paddingHorizontal: space.x3,
							paddingVertical: space.x1_5,
							borderRadius: radius.md,
							backgroundColor: tab() === index ? color.primary : "transparent",
						}}
					>
						<Text
							style={{
								fontSize: text.sm.size,
								fontWeight: "500",
								color: tab() === index ? "#fafafa" : color.mutedForeground,
							}}
						>
							{label}
						</Text>
					</Tab>
				))}
			</Tabs>
			<Text style={{ fontSize: text.sm.size, color: color.mutedForeground }}>
				{`当前：${tabs[tab()]}`}
			</Text>
		</View>
	);
}

// ---------------------------------------------------------------------------
// 宿主注册 · 平台原生（演示层 3 的 Glass*，探针自动分流）
// ---------------------------------------------------------------------------

function GlassSurfaceDemo() {
	return (
		<View
			style={{
				position: "relative",
				height: 96,
				borderRadius: radius.xl,
				overflow: "hidden",
				alignItems: "center",
				justifyContent: "center",
			}}
		>
			<GlassSurface radius={radius.xl} />
			<Text style={{ fontSize: text.sm.size, color: color.foreground }}>
				玻璃材质铺在这一层的背后
			</Text>
		</View>
	);
}

function GlassButtonDemo() {
	const count = signal(0);
	return (
		<View style={{ flexDirection: "row", gap: space.x3, alignItems: "center", flexWrap: "wrap" }}>
			<GlassButton
				label="新建"
				text="新建"
				symbol="plus"
				onPress={() => count.update((n) => n + 1)}
			/>
			<GlassButton
				label="强调按钮"
				text="强调"
				variant="prominent"
				onPress={() => count.update((n) => n + 1)}
			/>
			<GlassButton
				label="图标按钮"
				symbol="gearshape"
				onPress={() => count.update((n) => n + 1)}
			>
				<Icon name="settings" size={16} color="#171717" />
			</GlassButton>
			<Text style={{ fontSize: text.sm.size, color: color.mutedForeground }}>
				{`按了 ${count()} 次`}
			</Text>
		</View>
	);
}

function GlassSegmentedDemo() {
	const picked = signal(0);
	const options = ["任务", "审批", "组件"];
	return (
		<View style={{ gap: space.x3 }}>
			<GlassSegmentedControl
				options={options}
				value={picked()}
				onChange={(index) => picked.set(index)}
				style={{ width: 280 }}
			/>
			<Text style={{ fontSize: text.sm.size, color: color.mutedForeground }}>
				{`当前：${options[picked()]}`}
			</Text>
		</View>
	);
}

function GlassSearchFieldDemo() {
	const value = signal("");
	return (
		<View style={{ gap: space.x2 }}>
			<GlassSearchField
				value={value()}
				placeholder="搜索组件…"
				onChange={(next) => value.set(next)}
				style={{ width: 320 }}
			/>
			<Text style={{ fontSize: text.sm.size, color: color.mutedForeground }}>
				{value() ? `正在搜：「${value()}」` : "（空）"}
			</Text>
		</View>
	);
}

function SFSymbolDemo() {
	// 同一个 Icon 组件：Pally 宿主里走 SF Symbol，开发宿主里画 lucide。
	const names = ["search", "settings", "copy", "check", "sparkles"];
	return (
		<View style={{ flexDirection: "row", gap: space.x4, alignItems: "flex-end", flexWrap: "wrap" }}>
			{[16, 24, 32].map((size) => (
				<View style={{ gap: space.x1, alignItems: "center" }}>
					<View style={{ flexDirection: "row", gap: space.x2 }}>
						{names.slice(0, 3).map((name) => (
							<Icon name={name} size={size} color={color.icon} />
						))}
					</View>
					<Text style={{ fontSize: text.xs.size, color: color.mutedForeground }}>{`${size}pt`}</Text>
				</View>
			))}
		</View>
	);
}

// ---------------------------------------------------------------------------
// 挂载点
// ---------------------------------------------------------------------------

const DEMOS: Record<string, () => JSX.Element> = {
	view: ViewDemo,
	text: TextDemo,
	scroll: ScrollDemo,
	input: InputDemo,
	canvas: CanvasDemo,
	button: ButtonDemo,
	accordion: AccordionDemo,
	dialog: DialogDemo,
	popover: PopoverDemo,
	switch: SwitchDemo,
	tabs: TabsDemo,
	menu: MenuDemo,
	menuitem: MenuDemo,
	"pally-glass-surface": GlassSurfaceDemo,
	"pally-glass-button": GlassButtonDemo,
	"pally-glass-segmented": GlassSegmentedDemo,
	"pally-search-field": GlassSearchFieldDemo,
	"pally-sfsymbol": SFSymbolDemo,
	// ---- Kit（桌面） ----
	"kit-button": ButtonDemo,
	"kit-button-group": ButtonGroupDemo,
	"kit-close-button": CloseButtonDemo,
	"kit-toggle-button": ToggleButtonDemo,
	"kit-toggle-button-group": ToggleButtonGroupDemo,
	"kit-input": KitInputDemo,
	"kit-text-field": TextFieldDemo,
	"kit-text-area": TextAreaDemo,
	"kit-search-field": SearchFieldDemo,
	"kit-number-field": NumberFieldDemo,
	"kit-input-group": InputGroupDemo,
	"kit-input-otp": InputOTPDemo,
	"kit-label": LabelDemo,
	"kit-description": DescriptionDemo,
	"kit-field-error": FieldErrorDemo,
	"kit-error-message": ErrorMessageDemo,
	"kit-fieldset": FieldsetDemo,
	"kit-form": FormDemo,
	"kit-checkbox": CheckboxDemo,
	"kit-checkbox-group": CheckboxGroupDemo,
	"kit-radio-group": RadioGroupDemo,
	"kit-select": SelectDemo,
	"kit-combo-box": ComboBoxDemo,
	"kit-autocomplete": AutocompleteDemo,
	"kit-slider": SliderDemo,
	"kit-switch": KitSwitchDemo,
	"kit-badge": BadgeDemo,
	"kit-chip": ChipDemo,
	"kit-tag-group": TagGroupDemo,
	"kit-table": TableDemo,
	"kit-card": CardDemo,
	"kit-separator": SeparatorDemo,
	"kit-surface": SurfaceDemo,
	"kit-toolbar": ToolbarDemo,
	"kit-avatar": AvatarDemo,
	"kit-avatar-group": AvatarGroupDemo,
	"kit-accordion": AccordionDemo,
	"kit-breadcrumbs": BreadcrumbsDemo,
	"kit-disclosure": DisclosureDemo,
	"kit-disclosure-group": DisclosureGroupDemo,
	"kit-link": LinkDemo,
	"kit-pagination": PaginationDemo,
	"kit-tabs": TabsKitDemo,
	"kit-menu": KitMenuDemo,
	"kit-dropdown": DropdownDemo,
	"kit-alert": AlertDemo,
	"kit-meter": MeterDemo,
	"kit-progress-bar": ProgressBarDemo,
	"kit-progress-circle": ProgressCircleDemo,
	"kit-skeleton": SkeletonDemo,
	"kit-spinner": SpinnerDemo,
	"kit-modal": ModalDemo,
	"kit-drawer": DrawerDemo,
	"kit-alert-dialog": AlertDialogDemo,
	"kit-popover": KitPopoverDemo,
	"kit-tooltip": TooltipDemo,
	"kit-toast": ToastDemo,
	"kit-list-box": ListBoxDemo,
	"kit-calendar": CalendarDemo,
	"kit-range-calendar": RangeCalendarDemo,
	"kit-date-field": DateFieldDemo,
	"kit-date-picker": DatePickerDemo,
	"kit-date-range-picker": DateRangePickerDemo,
	"kit-time-field": TimeFieldDemo,
	"kit-color-area": ColorAreaDemo,
	"kit-color-field": ColorFieldDemo,
	"kit-color-slider": ColorSliderDemo,
	"kit-color-swatch": ColorSwatchDemo,
	"kit-color-swatch-picker": ColorSwatchPickerDemo,
	"kit-color-picker": ColorPickerDemo,
	"kit-typography": TypographyDemo,
	"kit-kbd": KbdDemo,
	"kit-scroll-shadow": ScrollShadowDemo,
	// ---- Kit Mobile（移动；与桌面同一颗组件的移动文档页） ----
	"m-button": ButtonDemo,
	"m-close-button": CloseButtonDemo,
	"m-link-button": LinkButtonDemo,
	"m-input": KitInputDemo,
	"m-text-field": TextFieldDemo,
	"m-text-area": TextAreaDemo,
	"m-search-field": SearchFieldDemo,
	"m-select": SelectDemo,
	"m-input-group": InputGroupDemo,
	"m-input-otp": InputOTPDemo,
	"m-label": LabelDemo,
	"m-description": DescriptionDemo,
	"m-field-error": FieldErrorDemo,
	"m-control-field": ControlFieldDemo,
	"m-checkbox": CheckboxDemo,
	"m-radio-group": RadioGroupDemo,
	"m-slider": SliderDemo,
	"m-switch": KitSwitchDemo,
	"m-menu": KitMenuDemo,
	"m-tag-group": TagGroupDemo,
	"m-chip": ChipDemo,
	"m-avatar": AvatarDemo,
	"m-card": CardDemo,
	"m-separator": SeparatorDemo,
	"m-surface": SurfaceDemo,
	"m-accordion": AccordionDemo,
	"m-list-group": ListGroupDemo,
	"m-tabs": TabsKitDemo,
	"m-alert": AlertDemo,
	"m-skeleton": SkeletonDemo,
	"m-skeleton-group": SkeletonGroupDemo,
	"m-spinner": SpinnerDemo,
	"m-dialog": KitDialogDemo,
	"m-popover": KitPopoverDemo,
	"m-toast": ToastDemo,
	"m-bottom-sheet": BottomSheetDemo,
	"m-text": TextKitDemo,
	"m-pressable-feedback": PressableFeedbackDemo,
	"m-scroll-shadow": ScrollShadowDemo,
};

/** 组件页的「示例」卡：id 没收录的不渲染。 */
export function DemoSection(props: { id: () => string }) {
	return (
		<If when={!!DEMOS[props.id()]}>
			<View style={{ gap: space.x2, marginTop: space.x2 }}>
				<Text
					style={{ fontSize: text.sm.size, fontWeight: "600", color: color.foreground }}
				>
					示例
				</Text>
				<View
					style={{
						borderWidth: 1,
						borderColor: color.border,
						borderRadius: radius.xl,
						backgroundColor: color.card,
						padding: space.x4,
						overflow: "hidden",
					}}
				>
					{DEMOS[props.id()]?.() ?? null}
				</View>
			</View>
		</If>
	);
}
