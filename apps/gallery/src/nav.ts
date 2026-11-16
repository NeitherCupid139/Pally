// 导航树 —— 侧栏内容 = 套件的**一份合并清单**（不分桌面 / 移动）。
//
// 每个组件只占一条：双形态的（如 Button）条目带 `mobile` 指针，指到它的移动页
// id（m-*）。侧栏顶部的「桌面 / 移动」只把页面里的活示例换成 `mobile` 演示
//（没有 m-* 的沿用原演示），并按手机宽度渲染示例；文档标题 / 描述 / 复制与
// 清单都不动。清单里没有平台档 badge，也没有平台过滤：所有组件永远同列。
//
// Native（宿主注册原生组件）档 2026-10-25 按人工指示整体移除（清单与示例删净，
// 历史见 git）；图标的宿主探针分流仍在，套件图标在 Pally 宿主里照样切 SF Symbol。
// 更早的 Primitive（nsh 层 1 原语）/ Base（nsh/base）两档也是同日移除的——
// 套件页已覆盖其上层复刻。
//
// 条目是代码标识符，走 mono 样式；页面内容在 `pages.ts` 里按同一批 id 生成。
// Kit 清单按 Pally 套件页组织（react 全量 + react-native 全量两套文档页），
// 套件自绘实现（`src/kit-*.tsx`）。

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

export interface NavGroup {
	title: string;
	items: NavItem[];
}

export const CATEGORY_NAV: NavGroup[] = [
	{
		title: "按钮",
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
		],
	},
	{
		title: "控件",
		items: [
			{ id: "kit-slider", label: "Slider", mono: true, mobile: "m-slider" },
			{ id: "kit-switch", label: "Switch", mono: true, mobile: "m-switch" },
			{ id: "action-node", label: "ActionNode", mono: true },
			{ id: "magnetic-select", label: "MagneticSelect", mono: true },
			{ id: "dynamic-island", label: "DynamicIsland", mono: true },
			{ id: "context-meter", label: "ContextMeter", mono: true },
			{ id: "step-player", label: "StepPlayer", mono: true },
			{ id: "kit-thinking", label: "ThinkingTrace", mono: true },
			{ id: "kit-taskrows", label: "TaskRows", mono: true },
			{ id: "kit-toolchips", label: "ToolChips", mono: true },
			{ id: "weather-card", label: "WeatherCard", mono: true },
			{ id: "grok-face", label: "表情" },
		],
	},
		{
			title: "数据展示",
			items: [
				{ id: "kit-badge", label: "Badge", mono: true },
			{ id: "kit-chip", label: "Chip", mono: true, mobile: "m-chip" },
			{ id: "kit-tag-group", label: "TagGroup", mono: true, mobile: "m-tag-group" },
			{ id: "kit-table", label: "Table", mono: true },
				{ id: "recommendation-card", label: "RecommendationCard", mono: true },
				{ id: "ask-card", label: "AskCard", mono: true },
				{ id: "agent-screen", label: "AgentScreen", mono: true },
				{ id: "stock-card", label: "StockCard", mono: true },
				{ id: "heart-rate-card", label: "HeartRateCard", mono: true },
				{ id: "event-card", label: "EventCard", mono: true },
				{ id: "calendar-day-card", label: "CalendarDayCard", mono: true },
				{ id: "boarding-pass", label: "BoardingPass", mono: true },
				{ id: "japanese-receipt", label: "JapaneseReceipt", mono: true },
				{ id: "mail-card", label: "MailCard", mono: true },
				{ id: "parcel-card", label: "ParcelCard", mono: true },
				{ id: "cart-card", label: "CartCard", mono: true },
			],
		},
	{
		title: "布局",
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
		items: [
			{ id: "kit-avatar", label: "Avatar", mono: true, mobile: "m-avatar" },
			{ id: "kit-avatar-group", label: "AvatarGroup", mono: true },
			{ id: "qr-arrival", label: "QrArrival", mono: true },
		],
	},
	{
		title: "导航",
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
			{ id: "m-list-group", label: "ListGroup", mono: true },
		],
	},
	{
		title: "反馈",
		items: [
			{ id: "kit-alert", label: "Alert", mono: true, mobile: "m-alert" },
			{ id: "kit-meter", label: "Meter", mono: true },
			{ id: "kit-progress-bar", label: "ProgressBar", mono: true },
			{ id: "kit-progress-circle", label: "ProgressCircle", mono: true },
			{ id: "kit-skeleton", label: "Skeleton", mono: true, mobile: "m-skeleton" },
			{ id: "m-skeleton-group", label: "SkeletonGroup", mono: true },
			{ id: "kit-spinner", label: "Spinner", mono: true, mobile: "m-spinner" },
		],
	},
	{
		title: "浮层",
		items: [
			{ id: "kit-modal", label: "Modal", mono: true },
			{ id: "kit-drawer", label: "Drawer", mono: true },
			{ id: "kit-alert-dialog", label: "AlertDialog", mono: true },
			{ id: "kit-popover", label: "Popover", mono: true, mobile: "m-popover" },
			{ id: "kit-tooltip", label: "Tooltip", mono: true },
			{ id: "kit-toast", label: "Toast", mono: true, mobile: "m-toast" },
			{ id: "m-bottom-sheet", label: "BottomSheet", mono: true },
		],
	},
	{
		title: "集合",
		items: [
			{ id: "kit-list-box", label: "ListBox", mono: true },
		],
	},
	{
		title: "日期与时间",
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
		items: [
			{ id: "kit-color-area", label: "ColorArea", mono: true },
			{ id: "kit-color-slider", label: "ColorSlider", mono: true },
			{ id: "kit-color-swatch", label: "ColorSwatch", mono: true },
			{ id: "kit-color-picker", label: "ColorPicker", mono: true },
		],
	},
	{
		title: "图标",
		// 图标桌面与移动同一张页（没有两种形态）→ 不给 `mobile` 指针。
		items: [{ id: "icons", label: "Icons", mono: true }],
	},
	{
		title: "交互",
		items: [
			{ id: "kit-chart", label: "Chart", mono: true },
			{ id: "kit-carousel", label: "Carousel", mono: true },
			{ id: "kit-flashcard", label: "Flashcard", mono: true },
			{ id: "kit-focus", label: "FocusTime", mono: true },
			{ id: "kit-celebration", label: "Celebration", mono: true },
			{ id: "kit-map", label: "Map", mono: true },
			{ id: "sticker", label: "Sticker", mono: true },
		],
	},
	{
		title: "排版与工具",
		items: [
			{ id: "kit-typography", label: "Typography", mono: true },
			{ id: "markdown", label: "Markdown", mono: true },
			{ id: "kit-kbd", label: "Kbd", mono: true },
			{ id: "kit-scroll-shadow", label: "ScrollShadow", mono: true, mobile: "m-scroll-shadow" },
			{ id: "m-text", label: "Text", mono: true },
			{ id: "m-pressable-feedback", label: "PressableFeedback", mono: true },
		],
	},
];

/** 侧栏清单：分组摊平、按 label 字母序（2026-10-25 人工指示侧栏不分组）。 */
export function sidebarItems(): NavItem[] {
	return CATEGORY_NAV.flatMap((group) => group.items).sort((a, b) =>
		a.label < b.label ? -1 : a.label > b.label ? 1 : 0,
	);
}

/** 在树里按 id 找条目（查双形态组件的 `mobile` 页 id 用）。 */
export function navItemOf(id: string): NavItem | undefined {
	for (const group of CATEGORY_NAV) {
		for (const item of group.items) {
			if (item.id === id) return item;
		}
	}
	return undefined;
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
