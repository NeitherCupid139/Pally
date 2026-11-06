// 组件页的「示例」区 —— 真渲染、真交互，不是截图。
//
// 每个条目是一个**组件工厂**（挂载时自建信号，换页即重建），id 与 `nav.ts`
// 对齐。没收录的 id 不显示示例区，页面只有文档。
// Native（宿主注册原生组件）档 2026-10-25 按人工指示随分类选择器一起移除，
// 画廊只剩套件示例；图标的宿主探针分流不受影响。

import { Text, View, signal, type JSX } from "nsh";
import { Button } from "nsh/base";
import { color, space, text } from "../../../shared/components/src/kit/tokens";
import { Icons, type IconsName } from "../../../shared/components/src/Icons";
import { BUTTON_VARIANTS, DemoBlock, StyledButton, T } from "../../../shared/components/src/kit/kit";
import {
	ButtonGroupDemo,
	CloseButtonDemo,
	ToggleButtonDemo,
	ToggleButtonGroupDemo,
} from "../../../shared/components/src/kit/kit-buttons";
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
} from "../../../shared/components/src/kit/kit-forms";
import {
	AvatarDemo,
	AvatarGroupDemo,
	BadgeDemo,
	CardDemo,
	ChipDemo,
	KbdDemo,
	ListBoxDemo,
	ListGroupDemo,
	PrismaticBackgroundDemo,
	SeparatorDemo,
	SurfaceDemo,
	TableDemo,
	TagGroupDemo,
	TextKitDemo,
	ToolbarDemo,
	TypographyDemo,
} from "../../../shared/components/src/kit/kit-display";
import {
	AlertDemo,
	MeterDemo,
	ProgressBarDemo,
	ProgressCircleDemo,
	SkeletonDemo,
	SkeletonGroupDemo,
	SpinnerDemo,
} from "../../../shared/components/src/kit/kit-feedback";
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
} from "../../../shared/components/src/kit/kit-navigation";
import {
	AlertDialogDemo,
	BottomSheetDemo,
	DialogDemo as KitDialogDemo,
	DrawerDemo,
	ModalDemo,
	PopoverDemo as KitPopoverDemo,
	ToastDemo,
	TooltipDemo,
} from "../../../shared/components/src/kit/kit-overlays";
import {
	CalendarDemo,
	DateFieldDemo,
	DatePickerDemo,
	DateRangePickerDemo,
	RangeCalendarDemo,
	TimeFieldDemo,
} from "../../../shared/components/src/kit/kit-datetime";
import {
	ColorAreaDemo,
	ColorFieldDemo,
	ColorPickerDemo,
	ColorSliderDemo,
	ColorSwatchDemo,
	ColorSwatchPickerDemo,
} from "../../../shared/components/src/kit/kit-colors";
import {
	AutocompleteDemo,
	ComboBoxDemo,
	PressableFeedbackDemo,
	ScrollShadowDemo,
	SliderDemo,
} from "../../../shared/components/src/kit/kit-controls";
import { BotDemo } from "../../../shared/components/src/kit/kit-bot";
import { ChartDemo } from "../../../shared/components/src/kit/kit-charts";
import { CarouselDemo, CelebrationDemo, FlashcardDemo, TimerDemo } from "../../../shared/components/src/kit/kit-interactive";
import { MapDemo } from "../../../shared/components/src/kit/kit-map";
import { IntelligentUIDemo } from "../../../shared/components/src/intelligent-ui";
import { IconsDemo } from "./demos-icons";
import { ActionNodeDemo } from "./ActionNode";
import { CarouselDemo as BenchoCarouselDemo } from "./Carousel";
import { ContextMeterDemo } from "./ContextMeter";
import { DynamicIslandDemo } from "./DynamicIsland";
import { EmojiReactionsDemo } from "./EmojiReactions";
import { MagneticSelectDemo } from "./MagneticSelect";
import { OneTimeCodeDemo } from "./OneTimeCode";
import { StepPlayerDemo } from "./StepPlayer";
import { WeatherCardDemo } from "./WeatherCardDemo";
import { CryptoChartDemo } from "./CryptoChartDemo";
import { SnapshotToolbarDemo } from "./SnapshotToolbarDemo";
import { BoardingPassDemo } from "./BoardingPassDemo";
import { JapaneseReceiptDemo } from "./JapaneseReceiptDemo";

// ---------------------------------------------------------------------------
// Button（kit-button / m-button 共用）
// ---------------------------------------------------------------------------

// 共享令牌 / StyledButton / DemoBlock 在 `kit.tsx`（套件其它页面也用）。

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
					<StyledButton label="Delete" variant={5} icon="trash" />
				</View>
			</DemoBlock>
			<DemoBlock title="Icon Only">
				<View style={{ flexDirection: "row", gap: space.x2 }}>
					<StyledButton label="More options" variant={2} icon="ellipsis" iconOnly />
					<StyledButton label="Settings" variant={1} icon="settings" iconOnly />
					<StyledButton label="Delete" variant={5} icon="trash" iconOnly />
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
// Accordion —— 1:1 对照 HeroUI 的 Accordion 文档（kit-accordion / m-accordion 共用）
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
	icon?: IconsName;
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
	const icon = <Icons name={name} size={16} color={T.muted} />;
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
					<Icons name={props.entry.icon ?? "check"} size={16} color={T.muted} />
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

// ---------------------------------------------------------------------------
// InputOTP —— 套件全量示例（kit-forms 的 HeroUI 对照）+ 页尾一枚 Bencho 的
// One-time code 动效变体（2026-11-06 人工指示两页合一；本体见 src/OneTimeCode.tsx）
// ---------------------------------------------------------------------------

function InputOTPPageDemo() {
	return (
		<View style={{ gap: space.x5 }}>
			<InputOTPDemo />
			<DemoBlock title="动效变体（Bencho，MIT）">
				<OneTimeCodeDemo />
			</DemoBlock>
		</View>
	);
}

// ---------------------------------------------------------------------------
// Carousel —— 套件示例（kit-interactive 的 HeroUI 对照）+ 页尾一枚 Bencho 的
// 转盘变体（2026-11-06 随 InputOTP 页先例并入；本体见 src/Carousel.tsx）
// ---------------------------------------------------------------------------

function CarouselPageDemo() {
	return (
		<View style={{ gap: space.x5 }}>
			<CarouselDemo />
			<DemoBlock title="动效变体（Bencho，MIT）">
				<BenchoCarouselDemo />
			</DemoBlock>
		</View>
	);
}

// ---------------------------------------------------------------------------
// 挂载点
// ---------------------------------------------------------------------------

const DEMOS: Record<string, () => JSX.Element> = {
	// ---- Bencho 的 Action node（MIT，见 src/ActionNode.tsx） ----
	"action-node": ActionNodeDemo,
	// ---- Bencho 的 Context meter（MIT，见 src/ContextMeter.tsx） ----
	"context-meter": ContextMeterDemo,
	// ---- Bencho 的 Dynamic island（MIT，见 src/DynamicIsland.tsx） ----
	"dynamic-island": DynamicIslandDemo,
	// ---- Bencho 的 Emoji reactions（MIT，见 src/EmojiReactions.tsx） ----
	"emoji-reactions": EmojiReactionsDemo,
	// ---- Bencho 的 Magnetic select（MIT，见 src/MagneticSelect.tsx） ----
	"magnetic-select": MagneticSelectDemo,
	// ---- Bencho 的 Step player（MIT，见 src/StepPlayer.tsx） ----
	"step-player": StepPlayerDemo,
	// ---- transitions.dev Community 的 Weather Day Switcher（见 src/WeatherCardDemo.tsx） ----
	"weather-card": WeatherCardDemo,
	// ---- transitions.dev Community 的 Crypto Candle Chart（见 src/CryptoChartDemo.tsx） ----
	"crypto-chart": CryptoChartDemo,
	// ---- transitions.dev Community 的 Snapshot Toolbar（见 src/SnapshotToolbarDemo.tsx） ----
	"snapshot-toolbar": SnapshotToolbarDemo,
	// ---- transitions.dev Community 的 Boarding Pass Check-in（见 src/BoardingPassDemo.tsx） ----
	"boarding-pass": BoardingPassDemo,
	"japanese-receipt": JapaneseReceiptDemo,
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
	"kit-input-otp": InputOTPPageDemo,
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
	"kit-bot": BotDemo,
	"kit-chip": ChipDemo,
	"kit-tag-group": TagGroupDemo,
	"kit-table": TableDemo,
	"kit-card": CardDemo,
	"kit-prismatic-background": PrismaticBackgroundDemo,
	"kit-separator": SeparatorDemo,
	"kit-surface": SurfaceDemo,
	"kit-toolbar": ToolbarDemo,
	"kit-avatar": AvatarDemo,
	"kit-avatar-group": AvatarGroupDemo,
	"kit-chart": ChartDemo,
	"kit-carousel": CarouselPageDemo,
	"kit-flashcard": FlashcardDemo,
	"kit-timer": TimerDemo,
	"kit-celebration": CelebrationDemo,
	"kit-map": MapDemo,
	"intelligent-ui": IntelligentUIDemo,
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
	// ---- 图标页（不是套件组件：lucide 字形总表，见 demos-icons.tsx） ----
	"icons": IconsDemo,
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
	"m-input-otp": InputOTPPageDemo,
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

/** 组件页的「示例」区：id 没收录的不渲染。示例**直接渲染本体**、不套背景卡——
 *  卡的底色与 overflow hidden 会限制浮层 / 阴影 / 自撑高度组件的展示
 *  （2026-10-25 人工指示）。 */
export function DemoSection(props: { id: () => string }) {
	return (
		<If when={!!DEMOS[props.id()]}>
			<View style={{ gap: space.x2, marginTop: space.x2 }}>
				<Text
					style={{ fontSize: text.sm.size, fontWeight: "600", color: color.foreground }}
				>
					示例
				</Text>
				{DEMOS[props.id()]?.() ?? null}
			</View>
		</If>
	);
}
