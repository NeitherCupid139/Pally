// 导航树 —— 侧栏内容 = 套件的**一份合并清单**（不分桌面 / 移动）。
//
// 每个组件只占一条：双形态的（如 Button）条目带 `mobile` 指针，指到它的移动页
// id（m-*）。侧栏顶部的「桌面 / 移动」只把页面里的活示例换成 `mobile` 演示
//（没有 m-* 的沿用原演示），并按手机宽度渲染示例；文档标题 / 描述 / 复制与
// 清单都不动。清单里没有平台档 badge，也没有平台过滤：所有组件永远同列。
//
// 分区约定：
//   - `section: "components"` — 基础组件与交互控件
//   - `section: "cards"`      — 信息卡片（双尺寸 small 300×300 / medium 600×300）
// 卡片按业务场景细分为 11 个子类，所有卡片统一收口到 `section: "cards"`。

import type { IconsName } from "../../../shared/components/src/Icons";

export interface NavItem {
	/** 唯一 id（也是页面 key）。 */
	id: string;
	label: string;
	/** 子项。 */
	children?: NavItem[];
	/** 移动形态的页面 id（m-*）；双形态组件才有，预览尺寸切到移动时用它。 */
	mobile?: string;
	/** 侧栏里 `text-[0.8125rem]` 的代码样式标签。 */
	mono?: boolean;
}

/** 右侧文档面板的预览尺寸：桌面宽栏 / 移动窄栏（侧栏顶部切换）。 */
export type Preview = "desktop" | "mobile";

/** 侧栏一级分区：基础组件 / 信息卡片。 */
export type NavSection = "components" | "cards";

export interface NavGroup {
	title: string;
	section: NavSection;
	icon: IconsName;
	items: NavItem[];
}

export const CATEGORY_NAV: NavGroup[] = [
	// =========================================================================
	// 基础组件
	// =========================================================================
	{
		title: "按钮",
		section: "components",
		icon: "mouse-pointer-click",
		items: [
			{ id: "kit-button", label: "Button", mono: true, mobile: "m-button" },
			{ id: "kit-button-group", label: "ButtonGroup", mono: true },
			{ id: "kit-close-button", label: "CloseButton", mono: true, mobile: "m-close-button" },
			{ id: "kit-toggle-button", label: "ToggleButton", mono: true },
			{ id: "kit-toggle-button-group", label: "ToggleButtonGroup", mono: true },
			{ id: "m-link-button", label: "LinkButton", mono: true },
		],
	},
	{
		title: "表单",
		section: "components",
		icon: "square-pen",
		items: [
			{ id: "kit-input", label: "Input", mono: true, mobile: "m-input" },
			{ id: "kit-text-field", label: "TextField", mono: true, mobile: "m-text-field" },
			{ id: "kit-text-area", label: "TextArea", mono: true, mobile: "m-text-area" },
			{ id: "kit-search-field", label: "SearchField", mono: true, mobile: "m-search-field" },
			{ id: "kit-number-field", label: "NumberField", mono: true },
			{ id: "kit-input-group", label: "InputGroup", mono: true, mobile: "m-input-group" },
			{ id: "kit-input-otp", label: "InputOTP", mono: true, mobile: "m-input-otp" },
			{ id: "kit-label", label: "Label", mono: true, mobile: "m-label" },
			{ id: "kit-description", label: "Description", mono: true, mobile: "m-description" },
			{ id: "kit-field-error", label: "FieldError", mono: true, mobile: "m-field-error" },
			{ id: "kit-error-message", label: "ErrorMessage", mono: true },
			{ id: "kit-fieldset", label: "Fieldset", mono: true },
			{ id: "kit-form", label: "Form", mono: true },
			{ id: "kit-checkbox", label: "Checkbox", mono: true, mobile: "m-checkbox" },
			{ id: "kit-checkbox-group", label: "CheckboxGroup", mono: true },
			{ id: "kit-radio-group", label: "RadioGroup", mono: true, mobile: "m-radio-group" },
			{ id: "kit-select", label: "Select", mono: true, mobile: "m-select" },
			{ id: "kit-combo-box", label: "ComboBox", mono: true },
			{ id: "kit-autocomplete", label: "Autocomplete", mono: true },
			{ id: "chat-composer", label: "Composer", mono: true },
		],
	},
	{
		title: "控件",
		section: "components",
		icon: "sliders-horizontal",
		items: [
			{ id: "kit-slider", label: "Slider", mono: true, mobile: "m-slider" },
			{ id: "kit-switch", label: "Switch", mono: true, mobile: "m-switch" },
			{ id: "action-node", label: "ActionNode", mono: true },
			{ id: "magnetic-select", label: "MagneticSelect", mono: true },
			{ id: "gooey-tabs", label: "GooeyTabs", mono: true },
			{ id: "dynamic-island", label: "DynamicIsland", mono: true },
			{ id: "context-meter", label: "ContextMeter", mono: true },
			{ id: "step-player", label: "StepPlayer", mono: true },
			{ id: "kit-thinking", label: "ThinkingTrace", mono: true },
			{ id: "kit-taskrows", label: "TaskRows", mono: true },
			{ id: "agent-head-3d", label: "AgentHead3D", mono: true },
			{ id: "agent-face-eyes", label: "AgentFaceEyes", mono: true },
			{ id: "voice-recorder", label: "VoiceRecorder", mono: true },
		],
	},
	{
		title: "数据展示",
		section: "components",
		icon: "chart-column",
		items: [
			{ id: "kit-badge", label: "Badge", mono: true },
			{ id: "kit-chip", label: "Chip", mono: true, mobile: "m-chip" },
			{ id: "kit-table", label: "Table", mono: true },
			{ id: "mermaid-diagram", label: "MermaidDiagram", mono: true },
			{ id: "agent-screen", label: "AgentScreen", mono: true },
		],
	},
	{
		title: "布局",
		section: "components",
		icon: "layout-dashboard",
		items: [
			{ id: "kit-card", label: "Card", mono: true, mobile: "m-card" },
			{ id: "kit-separator", label: "Separator", mono: true, mobile: "m-separator" },
			{ id: "kit-surface", label: "Surface", mono: true, mobile: "m-surface" },
			{ id: "kit-toolbar", label: "Toolbar", mono: true },
			{ id: "gradient-background", label: "GradientBackground", mono: true },
			{ id: "snapshot-toolbar", label: "SnapshotToolbar", mono: true },
		],
	},
	{
		title: "媒体",
		section: "components",
		icon: "image",
		items: [
			{ id: "kit-avatar", label: "Avatar", mono: true, mobile: "m-avatar" },
			{ id: "kit-avatar-group", label: "AvatarGroup", mono: true },
			{ id: "qr-arrival", label: "QrArrival", mono: true },
		],
	},
	{
		title: "导航",
		section: "components",
		icon: "navigation",
		items: [
			{ id: "kit-accordion", label: "Accordion", mono: true, mobile: "m-accordion" },
			{ id: "kit-breadcrumbs", label: "Breadcrumbs", mono: true },
			{ id: "kit-disclosure", label: "Disclosure", mono: true },
			{ id: "kit-disclosure-group", label: "DisclosureGroup", mono: true },
			{ id: "kit-link", label: "Link", mono: true },
			{ id: "kit-pagination", label: "Pagination", mono: true },
			{ id: "kit-tabs", label: "Tabs", mono: true, mobile: "m-tabs" },
			{ id: "kit-menu", label: "Menu", mono: true, mobile: "m-menu" },
			{ id: "kit-dropdown", label: "Dropdown", mono: true },
		],
	},
	{
		title: "反馈",
		section: "components",
		icon: "bell",
		items: [
			{ id: "kit-alert", label: "Alert", mono: true, mobile: "m-alert" },
			{ id: "kit-progress-bar", label: "ProgressBar", mono: true },
			{ id: "kit-progress-circle", label: "ProgressCircle", mono: true },
			{ id: "kit-skeleton", label: "Skeleton", mono: true, mobile: "m-skeleton" },
			{ id: "m-skeleton-group", label: "SkeletonGroup", mono: true },
			{ id: "kit-spinner", label: "Spinner", mono: true, mobile: "m-spinner" },
		],
	},
	{
		title: "浮层",
		section: "components",
		icon: "panels-top-left",
		items: [
			{ id: "kit-modal", label: "Modal", mono: true },
			{ id: "m-dialog", label: "Dialog", mono: true },
			{ id: "kit-drawer", label: "Drawer", mono: true },
			{ id: "kit-alert-dialog", label: "AlertDialog", mono: true },
			{ id: "kit-popover", label: "Popover", mono: true, mobile: "m-popover" },
			{ id: "kit-tooltip", label: "Tooltip", mono: true },
			{ id: "kit-toast", label: "Toast", mono: true, mobile: "m-toast" },
			{ id: "m-bottom-sheet", label: "BottomSheet", mono: true },
		],
	},
	{
		title: "日期与时间",
		section: "components",
		icon: "calendar",
		items: [
			{ id: "kit-calendar", label: "Calendar", mono: true },
			{ id: "kit-range-calendar", label: "RangeCalendar", mono: true },
			{ id: "kit-date-field", label: "DateField", mono: true },
			{ id: "kit-date-picker", label: "DatePicker", mono: true },
			{ id: "kit-date-range-picker", label: "DateRangePicker", mono: true },
			{ id: "kit-time-field", label: "TimeField", mono: true },
		],
	},
	{
		title: "颜色",
		section: "components",
		icon: "palette",
		items: [
			{ id: "kit-color-area", label: "ColorArea", mono: true },
			{ id: "kit-color-slider", label: "ColorSlider", mono: true },
			{ id: "kit-color-swatch", label: "ColorSwatch", mono: true },
			{ id: "kit-color-picker", label: "ColorPicker", mono: true },
		],
	},
	{
		title: "图标",
		section: "components",
		icon: "sparkles",
		// 图标桌面与移动同一张页（没有两种形态）→ 不给 `mobile` 指针。
		items: [
			{ id: "icons", label: "Icons", mono: true },
			{ id: "soft-icons", label: "SoftIcon", mono: true },
		],
	},
	{
		title: "交互",
		section: "components",
		icon: "hand",
		items: [
			{ id: "kit-chart", label: "Chart", mono: true },
			{ id: "kit-carousel", label: "Carousel", mono: true },
			{ id: "kit-celebration", label: "Celebration", mono: true },
			{ id: "sticker", label: "Sticker", mono: true },
			{ id: "message-bubble", label: "MessageBubble", mono: true },
			{ id: "dust-delete", label: "DustDelete", mono: true },
			{ id: "stamp-stack", label: "StampStack", mono: true },
			{ id: "kit-category-picker", label: "CategoryPicker", mono: true },
			{ id: "choice-card", label: "ChoiceCard", mono: true },
			{ id: "lanyard-badge", label: "LanyardBadge", mono: true },
			{ id: "dissolve", label: "Dissolve", mono: true },
		],
	},
	{
		title: "排版与工具",
		section: "components",
		icon: "type",
		items: [
			{ id: "kit-typography", label: "Typography", mono: true },
			{ id: "markdown", label: "Markdown", mono: true },
			{ id: "kit-kbd", label: "Kbd", mono: true },
			{ id: "kit-scroll-shadow", label: "ScrollShadow", mono: true, mobile: "m-scroll-shadow" },
			{ id: "m-text", label: "Text", mono: true },
			{ id: "m-pressable-feedback", label: "PressableFeedback", mono: true },
		],
	},

	// =========================================================================
	// 信息卡片（按业务场景细分，全量收口）
	// =========================================================================
	{
		title: "日程与效率",
		section: "cards",
		icon: "calendar-check",
		items: [
			{ id: "create-assistant-card", label: "CreateAssistantCard", mono: true },
			{ id: "login-card", label: "LoginCard", mono: true },
			{ id: "connect-apps-card", label: "ConnectAppsCard", mono: true },
			{ id: "plan-stamp-card", label: "PlanStampCard", mono: true },
			{ id: "invite-card", label: "InviteCard", mono: true },
			{ id: "doc-card", label: "DocCard", mono: true },
			{ id: "todo-card", label: "TodoCard", mono: true },
			{ id: "event-card", label: "EventCard", mono: true },
			{ id: "calendar-day-card", label: "CalendarDayCard", mono: true },
			{ id: "mail-card", label: "MailCard", mono: true },
			{ id: "timeline-card", label: "TimelineCard", mono: true },
			{ id: "countdown-card", label: "DateCard", mono: true },
			{ id: "habit-card", label: "HabitCard", mono: true },
			{ id: "month-card", label: "MonthCard", mono: true },
			{ id: "worldclock-card", label: "WorldClockCard", mono: true },
			{ id: "eta-card", label: "EtaCard", mono: true },
			{ id: "kit-focus", label: "FocusTime", mono: true },
		],
	},
	{
		title: "消费与购物",
		section: "cards",
		icon: "shopping-bag",
		items: [
			{ id: "cart-card", label: "CartCard", mono: true },
			{ id: "parcel-card", label: "ParcelCard", mono: true },
			{ id: "japanese-receipt", label: "ViennaReceipt", mono: true },
			{ id: "split-card", label: "BillCard", mono: true },
			{ id: "expense-card", label: "ExpenseCard", mono: true },
			{ id: "subscription-card", label: "SubscriptionCard", mono: true },
			{ id: "discount-card", label: "DiscountCard", mono: true },
			{ id: "unitprice-card", label: "UnitPriceCard", mono: true },
		],
	},
	{
		title: "理财与税费",
		section: "cards",
		icon: "wallet",
		items: [
			{ id: "stock-card", label: "StockCard", mono: true },
			{ id: "fx-card", label: "FxCard", mono: true },
			{ id: "budget-card", label: "BudgetCard", mono: true },
			{ id: "savings-card", label: "SavingsCard", mono: true },
			{ id: "loan-card", label: "DebtCard", mono: true },
			{ id: "roi-card", label: "RoiCard", mono: true },
			{ id: "salary-card", label: "PayCard", mono: true },
			{ id: "vat-card", label: "VatCard", mono: true },
			{ id: "inflate-card", label: "InflateCard", mono: true },
		],
	},
	{
		title: "出行与交通",
		section: "cards",
		icon: "plane",
		items: [
			{ id: "boarding-pass", label: "BoardingPass", mono: true },
			{ id: "trip-card", label: "TripCard", mono: true },
			{ id: "luggage", label: "LuggageCard", mono: true },
			{ id: "distance-card", label: "DistanceCard", mono: true },
			{ id: "fuel-card", label: "FuelCard", mono: true },
			{ id: "parking-card", label: "ParkingCard", mono: true },
			{ id: "kit-map", label: "Map", mono: true },
		],
	},
	{
		title: "天气与环境",
		section: "cards",
		icon: "sun",
		items: [
			{ id: "weather-card", label: "WeatherCard", mono: true },
			{ id: "sun-card", label: "SunCard", mono: true },
			{ id: "aqi-card", label: "AqiCard", mono: true },
		],
	},
	{
		title: "生活与居家",
		section: "cards",
		icon: "house",
		items: [
			{ id: "recipe-card", label: "RecipeCard", mono: true },
			{ id: "music-card", label: "MusicCard", mono: true },
			{ id: "now-playing-card", label: "NowPlayingCard", mono: true },
			{ id: "radio-widget", label: "RadioWidget", mono: true },
			{ id: "playback-card", label: "PlaybackCard", mono: true },
			{ id: "power-card", label: "PowerCard", mono: true },
			{ id: "paint-card", label: "MaterialCard", mono: true },
			{ id: "age-card", label: "AgeCard", mono: true },
			{ id: "idcard-card", label: "IdCardCard", mono: true },
			{ id: "quote-card", label: "QuoteCard", mono: true },
		],
	},
	{
		title: "健康与体征",
		section: "cards",
		icon: "heart",
		items: [
			{ id: "heart-rate-card", label: "HeartRateCard", mono: true },
			{ id: "sleep-card", label: "SleepCard", mono: true },
			{ id: "water-card", label: "WaterCard", mono: true },
			{ id: "caffeine-card", label: "CaffeineCard", mono: true },
			{ id: "bmi-card", label: "BmiCard", mono: true },
			{ id: "bodyfat-card", label: "BodyFatCard", mono: true },
			{ id: "macros-card", label: "MacrosCard", mono: true },
			{ id: "pregnancy-card", label: "PregnancyCard", mono: true },
		],
	},
	{
		title: "运动与健身",
		section: "cards",
		icon: "dumbbell",
		items: [
			{ id: "workout-card", label: "WorkoutCard", mono: true },
			{ id: "steps-card", label: "StepsCard", mono: true },
			{ id: "pace-card", label: "PaceCard", mono: true },
			{ id: "burn-card", label: "BurnCard", mono: true },
			{ id: "tdee-card", label: "TdeeCard", mono: true },
			{ id: "deficit-card", label: "DeficitCard", mono: true },
			{ id: "onerepmax-card", label: "OneRepMaxCard", mono: true },
		],
	},
	{
		title: "开发与效率工具",
		section: "cards",
		icon: "code",
		items: [
			{ id: "snippet-card", label: "SnippetCard", mono: true },
			{ id: "gitdiff-card", label: "GitDiffCard", mono: true },
			{ id: "regex-card", label: "RegexCard", mono: true },
			{ id: "cron-card", label: "CronCard", mono: true },
			{ id: "subnet-card", label: "SubnetCard", mono: true },
			{ id: "password-card", label: "PasswordCard", mono: true },
			{ id: "shortcut-card", label: "ShortcutCard", mono: true },
			{ id: "qr-card", label: "QrCard", mono: true },
			{ id: "download-card", label: "DownloadCard", mono: true },
		],
	},
	{
		title: "学习与知识",
		section: "cards",
		icon: "book-open",
		items: [
			{ id: "translate-card", label: "TranslateCard", mono: true },
			{ id: "word-card", label: "WordCard", mono: true },
			{ id: "element-card", label: "ElementCard", mono: true },
			{ id: "grade-card", label: "GradeCard", mono: true },
			{ id: "target-card", label: "TargetCard", mono: true },
			{ id: "quiz-card", label: "QuizCard", mono: true },
			{ id: "kit-flashcard", label: "Flashcard", mono: true },
			{ id: "textstats-card", label: "TextStatsCard", mono: true },
		],
	},
	{
		title: "设计、数据与计算",
		section: "cards",
		icon: "calculator",
		items: [
			{ id: "chart-card", label: "ChartCard", mono: true },
			{ id: "compare-card", label: "RankCard", mono: true },
			{ id: "goal-card", label: "GoalCard", mono: true },
			{ id: "pick-card", label: "PickCard", mono: true },
			{ id: "links-card", label: "LinksCard", mono: true },
			{ id: "palette-card", label: "PaletteCard", mono: true },
			{ id: "contrast-card", label: "ContrastCard", mono: true },
			{ id: "calc-card", label: "CalcCard", mono: true },
			{ id: "percent-card", label: "PercentCard", mono: true },
			{ id: "ratio-card", label: "RatioCard", mono: true },
			{ id: "convert-card", label: "RepCard", mono: true },
		],
	},
];

/** 侧栏的字母序摊平视图（分组折叠视图的对照形态，同一份清单）。 */
export function sidebarItems(): NavItem[] {
	return CATEGORY_NAV.flatMap((group) => group.items).sort((a, b) =>
		a.label < b.label ? -1 : a.label > b.label ? 1 : 0,
	);
}

/** 预建 O(1) 索引：避免 CanvasStage / Inspector / App 每次切换都线性扫整棵导航树。 */
const NAV_ITEM_BY_ID = new Map<string, NavItem>();
const NAV_GROUP_BY_ID = new Map<string, string>();
for (const group of CATEGORY_NAV) {
	const indexList = (list: NavItem[]) => {
		for (const item of list) {
			NAV_ITEM_BY_ID.set(item.id, item);
			NAV_GROUP_BY_ID.set(item.id, group.title);
			if (item.children) indexList(item.children);
		}
	};
	indexList(group.items);
}

/** 在树里按 id 找条目（O(1)，查双形态组件的 `mobile` 页 id 用）。 */
export function navItemOf(id: string): NavItem | undefined {
	return NAV_ITEM_BY_ID.get(id);
}

/** 按 id 查所属分类组标题（O(1)）。 */
export function navGroupOf(id: string): string {
	return NAV_GROUP_BY_ID.get(id) ?? CATEGORY_NAV[0]?.title ?? "";
}

/** 扁平化后的顺序：用于 ⌘K 搜索与 `pageFor` 的条目查找。 */
export interface FlatEntry {
	/** 搜索/跳转用的路径式 id。 */
	key: string;
	label: string;
	/** 上级条目（子项才有）。 */
	parent?: string;
}

export function flatten(): FlatEntry[] {
	const out: FlatEntry[] = [];
	for (const group of CATEGORY_NAV) {
		for (const item of group.items) {
			out.push({ key: item.id, label: item.label });
			for (const child of item.children ?? []) {
				out.push({ key: child.id, label: child.label, parent: group.title });
			}
		}
	}
	// 与侧栏同序（按 label 字母序，2026-10-25 人工指示）：⌘K 结果与首屏
	// 落点的次序跟侧栏看到的一致。
	return out.sort((a, b) => (a.label < b.label ? -1 : a.label > b.label ? 1 : 0));
}
