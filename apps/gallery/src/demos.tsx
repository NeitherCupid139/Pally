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
import { CARD_DEMOS } from "./CardDemos";
import { CardSizeStage } from "./card-size";
import { BUTTON_VARIANTS, DemoBlock, StyledButton, T } from "../../../shared/components/src/kit/kit";
import { QrArrivalDemo } from "../../../shared/components/src/kit/kit-qr-arrival";
import {
	ButtonGroupDemo,
	CloseButtonDemo,
	ToggleButtonDemo,
	ToggleButtonGroupDemo,
} from "../../../shared/components/src/kit/kit-buttons";
import {
	CheckboxDemo,
	CheckboxGroupDemo,
	DescriptionDemo,
	ErrorMessageDemo,
	FieldErrorDemo,
	FieldsetDemo,
	FormDemo,
	InputDemo as KitInputDemo,
	InputGroupDemo,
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
	ColorPickerDemo,
	ColorSliderDemo,
	ColorSwatchDemo,
} from "../../../shared/components/src/kit/kit-colors";
import {
	AutocompleteDemo,
	ComboBoxDemo,
	PressableFeedbackDemo,
	ScrollShadowDemo,
	SliderDemo,
} from "../../../shared/components/src/kit/kit-controls";
import { ChartDemo } from "../../../shared/components/src/kit/kit-charts";
import { CelebrationDemo, FlashcardDemo } from "../../../shared/components/src/kit/kit-interactive";
import { FocusTimeDemo } from "../../../shared/components/src/kit/kit-focus";
import { HeartRateCardDemo } from "../../../shared/components/src/kit/kit-heart";
import { EventCardDemo } from "../../../shared/components/src/kit/kit-event";
import { CalendarDayCardDemo } from "../../../shared/components/src/kit/kit-calendar-day";
import { MapDemo } from "../../../shared/components/src/kit/kit-map";
import { IconsDemo } from "./demos-icons";
import { ActionNodeDemo } from "./ActionNode";
import { CarouselDemo as TurntableDemo } from "./Carousel";
import { ContextMeterDemo } from "./ContextMeter";
import { DynamicIslandDemo } from "./DynamicIsland";
import { StickerDemo } from "./Sticker";
import { GrokFaceDemo } from "./GrokFaceDemo";
import { MagneticSelectDemo } from "../../../shared/components/src/kit/kit-magnetic-select";
import { OneTimeCodeDemo } from "./OneTimeCode";
import { StepPlayerDemo } from "./StepPlayer";
import { WeatherCardDemo } from "./WeatherCardDemo";
import { StockCardDemo } from "./StockCardDemo";
import { SnapshotToolbarDemo } from "./SnapshotToolbarDemo";
import { BoardingPassDemo } from "./BoardingPassDemo";
import { ViennaReceiptDemo } from "./ViennaReceiptDemo";
import { MarkdownDemo } from "./Markdown";
import { MailCardDemo } from "./MailCardDemo";
import { ParcelCardDemo } from "./ParcelCardDemo";
import { CartCardDemo } from "./CartCardDemo";
import { RecommendationCardDemo } from "./RecommendationCardDemo";
import { AskCardDemo } from "../../../shared/components/src/kit/kit-ask-card";
import { AgentScreenDemo } from "../../../shared/components/src/kit/kit-agent-screen";
import { GradientBackgroundDemo } from "../../../shared/components/src/kit/kit-gradient";
import { ThinkingTraceDemo } from "../../../shared/components/src/kit/kit-thinking";
import { TaskRowsDemo } from "../../../shared/components/src/kit/kit-taskrows";
import { LuggageDemo } from "../../../shared/components/src/kit/kit-luggage";
import { CassetteDemo } from "../../../shared/components/src/kit/kit-cassette";
import { RadioDemo } from "../../../shared/components/src/kit/kit-radio";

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
			<DemoBlock title="变体">
				<View style={{ flexDirection: "row", flexWrap: "wrap", gap: space.x2 }}>
					{BUTTON_VARIANTS.map((variant, index) => (
						<StyledButton label={variant.name} variant={index} />
					))}
				</View>
			</DemoBlock>
			<DemoBlock title="尺寸">
				<View style={{ flexDirection: "row", alignItems: "center", gap: space.x2 }}>
					<StyledButton label="小" size="sm" />
					<StyledButton label="中" size="md" />
					<StyledButton label="大" size="lg" />
				</View>
			</DemoBlock>
			<DemoBlock title="带图标">
				<View style={{ flexDirection: "row", flexWrap: "wrap", gap: space.x2 }}>
					<StyledButton label="搜索" icon="globe" />
					<StyledButton label="添加成员" variant={1} icon="plus" />
					<StyledButton label="邮件" variant={2} icon="mail" />
					<StyledButton label="删除" variant={5} icon="trash" />
				</View>
			</DemoBlock>
			<DemoBlock title="仅图标">
				<View style={{ flexDirection: "row", gap: space.x2 }}>
					<StyledButton label="更多选项" variant={2} icon="ellipsis" iconOnly />
					<StyledButton label="设置" variant={1} icon="settings" iconOnly />
					<StyledButton label="删除" variant={5} icon="trash" iconOnly />
				</View>
			</DemoBlock>
			<DemoBlock title="加载中">
				<View style={{ flexDirection: "row" }}>
					<StyledButton label="上传中…" icon="loader-circle" />
				</View>
			</DemoBlock>
			<DemoBlock title="加载态">
				{/* 点击进 2 秒加载态再弹回：静态双实例 + If 切换（派生样式会冻结）。 */}
				<View style={{ flexDirection: "row" }}>
					<If
						when={pending()}
						else={<StyledButton label="上传文件" icon="paperclip" onPress={startUpload} />}
					>
						<StyledButton label="上传中…" icon="loader-circle" />
					</If>
				</View>
			</DemoBlock>
			<DemoBlock title="全宽">
				<View style={{ width: 400, gap: space.x3 }}>
					<StyledButton label="主要按钮" stretch />
					<StyledButton label="带图标" icon="plus" stretch />
				</View>
			</DemoBlock>
			<DemoBlock title="禁用态">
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
// Accordion（kit-accordion / m-accordion 共用）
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
	const icon = () => <Icons name={name} size={16} color={T.muted} />;
	if (props.expanded && props.kind !== "plusminus") {
		return <View style={{ transform: [{ rotate: "180deg" }] }}>{icon()}</View>;
	}
	return icon();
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
	const hoverBg = () => (surface ? T.defaultBg : T.hoverTint);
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
				hoverStyle={expanded || props.entry.disabled ? {} : { backgroundColor: hoverBg() }}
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
		title: "如何下单？",
		icon: "shopping-bag",
		body: "浏览商品、加入购物车后前往结算，填写收货与支付信息即可完成购买。",
	},
	{
		title: "可以修改或取消订单吗？",
		icon: "receipt",
		body: "发货前可以修改或取消订单；订单进入处理流程后就无法再更改。",
	},
	{
		title: "支持哪些支付方式？",
		icon: "credit-card",
		body: "支持主流银行卡与常见的移动支付方式。",
	},
	{
		title: "运费怎么算？",
		icon: "box",
		body: "运费取决于收货地址与订单大小，订单满 ¥99 免运费。",
	},
	{
		title: "支持海外配送吗？",
		icon: "globe",
		body: "支持配送到大多数国家和地区，具体运费与政策请查看配送说明。",
	},
	{
		title: "如何申请退款？",
		icon: "rotate-ccw",
		body: "如对商品不满意，可在购买后 30 天内申请退款，联系客服即可协助处理。",
	},
];

function AccordionDemo() {
	// Controlled 一节：受控展开集合 + 上一个/下一个；id 直接用标题（「已展开」行要显示它）。
	const order = ["入门", "核心概念", "进阶用法"];
	const keys = signal<Set<string>>(new Set(["入门"]));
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
			<DemoBlock title="基础">
				<Accordion items={FAQ_ITEMS} width={448} />
			</DemoBlock>
			<DemoBlock title="面板样式">
				<Accordion items={FAQ_ITEMS} variant="surface" width={448} />
			</DemoBlock>
			<DemoBlock title="无分隔线">
				<Accordion items={FAQ_ITEMS.slice(0, 3)} hideSeparator width={448} />
			</DemoBlock>
			<DemoBlock title="多项展开">
				<Accordion
					multiple
					width={448}
					items={[
						{
							title: "入门",
							body: "了解 Pally 的基础用法，以及如何接入你的项目：安装、配置与第一个组件。",
						},
						{
							title: "核心概念",
							body: "理解 Pally 背后的基本概念：组合式组件、用令牌定样式，以及无障碍能力。",
						},
						{
							title: "进阶用法",
							body: "探索自定义变体、主题定制，以及与其他库的集成。",
						},
						{
							title: "最佳实践",
							body: "按推荐做法用 Pally 组件构建高性能、无障碍、易维护的应用。",
						},
					]}
				/>
			</DemoBlock>
			<DemoBlock title="禁用态">
				<View style={{ gap: space.x3 }}>
					<View style={{ gap: space.x1_5 }}>
						<Text style={{ fontSize: text.sm.size, fontWeight: "500", color: T.muted }}>
							整组禁用
						</Text>
						<Accordion
							width={448}
							items={[
								{
									title: "禁用项 1",
									body: "整组禁用时无法展开这里的内容。",
									disabled: true,
								},
								{
									title: "禁用项 2",
									body: "整组禁用时无法展开这里的内容。",
									disabled: true,
								},
							]}
						/>
					</View>
					<View style={{ gap: space.x1_5 }}>
						<Text style={{ fontSize: text.sm.size, fontWeight: "500", color: T.muted }}>
							单项禁用
						</Text>
						<Accordion
							width={448}
							items={[
								{ title: "可用项", body: "这一项可用，可以正常展开收起。" },
								{
									title: "禁用项",
									body: "这一项被禁用，无法展开。",
									disabled: true,
								},
								{ title: "另一可用项", body: "这一项同样可用，可以展开收起。" },
							]}
						/>
					</View>
				</View>
			</DemoBlock>
			<DemoBlock title="受控">
				<View style={{ gap: space.x3 }}>
					<View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
						<View style={{ flexDirection: "row", gap: space.x1 }}>
							<Text style={{ fontSize: text.sm.size, color: T.muted }}>已展开：</Text>
							<Text style={{ fontSize: text.sm.size, fontWeight: "600", color: T.foreground }}>
								{[...keys()].join("、") || "无"}
							</Text>
						</View>
						<View style={{ flexDirection: "row", gap: space.x2 }}>
							<If
								when={current() > 0}
								else={
									<StyledButton label="上一项" variant={1} size="sm" iconOnly icon="chevron-up" disabled />
								}
							>
								<StyledButton
									label="上一项"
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
									<StyledButton label="下一项" variant={1} size="sm" iconOnly icon="chevron-down" disabled />
								}
							>
								<StyledButton
									label="下一项"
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
								id: "入门",
								title: "入门",
								body: "了解 Pally 的基础用法，以及如何接入你的项目：安装、配置与第一个组件。",
							},
							{
								id: "核心概念",
								title: "核心概念",
								body: "理解 Pally 背后的基本概念：组合式组件、用令牌定样式，以及无障碍能力。",
							},
							{
								id: "进阶用法",
								title: "进阶用法",
								body: "探索自定义变体、主题定制，以及与其他库的集成。",
							},
						]}
					/>
				</View>
			</DemoBlock>
			<DemoBlock title="自定义指示器">
				<Accordion
					variant="surface"
					width={448}
					items={[
						{
							id: "1",
							indicator: "plusminus",
							title: "加号 / 减号",
							body: "收起时是加号，展开后换成减号。",
						},
						{
							id: "2",
							indicator: "circle",
							title: "圆圈箭头",
							body: "展开后圆圈里的箭头翻转朝上。",
						},
						{
							id: "3",
							indicator: "chevrons",
							title: "双箭头",
							body: "展开后双箭头翻转朝上。",
						},
					]}
				/>
			</DemoBlock>
			<DemoBlock title="常见问题版式">
				<View style={{ gap: space.x6 }}>
					<View style={{ gap: space.x1 }}>
						<Text style={{ fontSize: 24, fontWeight: "700", color: T.foreground }}>
							常见问题
						</Text>
						<Text style={{ fontSize: text.lg.size, fontWeight: "500", color: T.muted }}>
							关于授权与使用，你需要知道的都在这里。
						</Text>
					</View>
					{[
						{
							title: "通用",
							items: FAQ_ITEMS.slice(0, 2).map(({ title, body }) => ({ title, body })),
						},
						{
							title: "授权",
							items: [
								{
									title: "如何购买授权？",
									body: "可以直接在官网购买，选好适合你的授权类型后前往结算。",
								},
								{
									title: "标准版和专业版授权有什么区别？",
									body: "标准版适用于个人或小型项目；专业版包含商业使用权和优先支持。",
								},
							],
						},
						{
							title: "支持",
							items: [
								{
									title: "如何获得支持？",
									body: "可以通过官网的联系表单联系支持团队，或直接发邮件到 support@example.com。",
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
// 挂载点
// ---------------------------------------------------------------------------

const DEMOS: Record<string, () => JSX.Element> = {
	// ---- Action node ----
	"action-node": ActionNodeDemo,
	// ---- Context meter ----
	"context-meter": ContextMeterDemo,
	// ---- Dynamic island ----
	"dynamic-island": DynamicIslandDemo,
	// ---- Sticker（模切贴纸：贴上 / 撕下） ----
	"sticker": StickerDemo,
	// ---- 表情（固定左视角的 20 套眼廓） ----
	"grok-face": GrokFaceDemo,
	// ---- Magnetic select ----
	"magnetic-select": MagneticSelectDemo,
	// ---- Step player ----
	"step-player": StepPlayerDemo,
	// ---- Thinking trace ----
	"kit-thinking": ThinkingTraceDemo,
	// ---- Task rows ----
	"kit-taskrows": TaskRowsDemo,
	// ---- Weather Day Switcher ----
	"weather-card": WeatherCardDemo,
	// ---- Stock Candle Chart ----
	"stock-card": StockCardDemo,
	"heart-rate-card": HeartRateCardDemo,
	"event-card": EventCardDemo,
	"calendar-day-card": CalendarDayCardDemo,
	// ---- Luggage（行李箱尺寸选择） ----
	"luggage": LuggageDemo,
	// ---- Snapshot Toolbar ----
	"snapshot-toolbar": SnapshotToolbarDemo,
	// ---- Boarding Pass Check-in ----
	"boarding-pass": BoardingPassDemo,
	"japanese-receipt": ViennaReceiptDemo,
	"mail-card": MailCardDemo,
	"parcel-card": ParcelCardDemo,
	"cart-card": CartCardDemo,
	"recommendation-card": RecommendationCardDemo,
	"ask-card": AskCardDemo,
	"agent-screen": AgentScreenDemo,
	// ---- Gradient background ----
	"gradient-background": GradientBackgroundDemo,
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
	// InputOTP 页只上动效版（本体见 src/OneTimeCode.tsx）；不上静态格子示例
	"kit-input-otp": OneTimeCodeDemo,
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
	"qr-arrival": QrArrivalDemo,
	"kit-chart": ChartDemo,
	// 只上转盘变体（本体见 src/Carousel.tsx）；套件的普通横向轮播不上这一页
	"kit-carousel": TurntableDemo,
	"kit-flashcard": FlashcardDemo,
	"kit-focus": FocusTimeDemo,
	"kit-celebration": CelebrationDemo,
	// ---- Cassette（磁带播放机） ----
	"cassette": CassetteDemo,
	// ---- RadioWidget（复古收音机） ----
	"radio-widget": RadioDemo,
	"kit-map": MapDemo,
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
	"kit-color-slider": ColorSliderDemo,
	"kit-color-swatch": ColorSwatchDemo,
	"kit-color-picker": ColorPickerDemo,
	"kit-typography": TypographyDemo,
	"kit-kbd": KbdDemo,
	"kit-scroll-shadow": ScrollShadowDemo,
	// ---- Markdown（不是套件组件：`nsh/base` 的 TextView markdown 元素总表） ----
	"markdown": MarkdownDemo,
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
	"m-input-otp": OneTimeCodeDemo,
	"m-label": LabelDemo,
	"m-description": DescriptionDemo,
	"m-field-error": FieldErrorDemo,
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
	...CARD_DEMOS,
};

/** 示例含多种变体（≥2 个 DemoBlock）的 id；其余页面示例单一。与上面 DEMOS 表的
 *  各 demo 函数保持同步（新增多档位示例时记得加进来）。 */
const MULTI_VARIANT_DEMOS: ReadonlySet<string> = new Set([
	// ---- Kit（桌面）多档位示例 ----
	"kit-accordion", "kit-alert", "kit-alert-dialog", "kit-autocomplete", "kit-avatar",
	"kit-avatar-group", "kit-badge", "kit-breadcrumbs", "kit-button", "kit-button-group",
	"kit-calendar", "kit-card", "kit-checkbox", "kit-checkbox-group", "kit-chip",
	"kit-close-button", "kit-color-picker", "kit-color-slider", "kit-color-swatch",
	"kit-combo-box", "kit-date-field", "kit-date-picker", "kit-date-range-picker",
	"kit-description", "kit-disclosure", "kit-drawer", "kit-dropdown", "kit-error-message",
	"kit-focus", "kit-input-group", "kit-kbd", "kit-label", "kit-link", "kit-list-box",
	"kit-meter", "kit-number-field", "kit-pagination", "kit-progress-bar",
	"kit-progress-circle", "kit-radio-group", "kit-scroll-shadow", "kit-search-field",
	"kit-select", "kit-separator", "kit-skeleton", "kit-slider", "kit-spinner",
	"kit-surface", "kit-table", "kit-tabs", "kit-tag-group", "kit-text-area",
	"kit-text-field", "kit-thinking", "kit-time-field", "kit-toast", "kit-toggle-button",
	"kit-toggle-button-group", "kit-toolbar", "kit-tooltip",
	// ---- Kit Mobile 多档位示例 ----
	"m-accordion", "m-alert", "m-avatar", "m-bottom-sheet", "m-button", "m-card",
	"m-checkbox", "m-chip", "m-close-button", "m-description", "m-input-group",
	"m-label", "m-link-button", "m-radio-group", "m-scroll-shadow", "m-search-field",
	"m-select", "m-separator", "m-skeleton", "m-slider", "m-spinner", "m-surface",
	"m-tabs", "m-tag-group", "m-text", "m-text-area", "m-text-field", "m-toast",
	// ---- 其它多档位示例 ----
	"agent-screen", "icons", "mail-card", "markdown",
]);

/** 页名下的描述行只在多种变体的页面显示；单一示例页面描述与示例重复（2026-11-17 人工指示）。 */
export function demoHasVariants(id: string): boolean {
	return MULTI_VARIANT_DEMOS.has(id);
}

/** 组件页的「示例」区：id 没收录的不渲染。示例**直接渲染本体**、不套背景卡——
 *  卡的底色与 overflow hidden 会限制浮层 / 阴影 / 自撑高度组件的展示
 *  （2026-10-25 人工指示）。卡片页多一层卡槽（`card-size.tsx`）：小 2×2 /
 *  中 4×2 / 大 4×4（人工指示 2026-11-17），非卡片页原样透传。 */
export function DemoSection(props: { id: () => string }) {
	return (
		<If when={!!DEMOS[props.id()]}>
			<View style={{ gap: space.x2, marginTop: space.x2 }}>
				<Text
					style={{ fontSize: text.sm.size, fontWeight: "600", color: color.foreground }}
				>
					示例
				</Text>
				<CardSizeStage id={props.id}>{DEMOS[props.id()]?.() ?? null}</CardSizeStage>
			</View>
		</If>
	);
}
