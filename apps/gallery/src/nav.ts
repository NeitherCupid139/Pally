// 导航树 —— 侧栏内容 = 平台过滤后的套件（Kit）合并清单。
//
// 单棵树：既有桌面又有移动形态的组件（如 Button）只占一条，`mobile` 指到它的
// 移动页 id（m-*），页面右上角「桌面 / 移动」tab 由此切换；移动专属
// （LinkButton / BottomSheet…）与桌面专属（Calendar / Modal…）的组件各自
// 单条出现在清单里，不出 tab。
//
// 侧栏顶部是**平台过滤选择器**（桌面 / 移动 / 共通，2026-10-25 人工指示）：
// 选哪档，清单就只显示 `platformOf` 等于该档的条目——行尾 badge 与它同源。
// Native（宿主注册原生组件）档同日按人工指示整体移除（清单与示例删净，历史
// 见 git）；图标的宿主探针分流仍在，套件图标在 Pally 宿主里照样切 SF Symbol。
// 更早的 Primitive（nsh 层 1 原语）/ Base（nsh/base）两档也是同日移除的——
// 套件页已覆盖其上层复刻。
//
// 条目是代码标识符，走 mono 样式；页面内容在 `pages.ts` 里按同一批 id 生成。
// Kit 清单对照 HeroUI v3（react 全量 + react-native 全量两套文档页），
// 套件自绘实现（`src/kit-*.tsx`）。

export interface NavItem {
	/** 唯一 id（也是页面 key）。 */
	id: string;
	label: string;
	/** 子项。 */
	children?: NavItem[];
	/** 移动形态的页面 id（m-*）；双形态组件才有，页面右上角 tab 用它切。 */
	mobile?: string;
	/** 显式平台档。**双平台同一张页、但没有桌面/移动两种形态**的条目用它
	 *  （如 Icons：桌面和移动是同一页，标`共通`但不出形态 tab）；不写则按
	 *  `platformOf` 的推导规则走。 */
	platform?: Platform;
	/** 侧栏里 `text-[0.8125rem]` 的代码样式标签。 */
	mono?: boolean;
}

/** 平台档：桌面 / 移动专属，或双平台共通（行尾 badge 与顶部过滤共用）。 */
export type Platform = "desktop" | "mobile" | "common";

/** 条目的平台档：显式 `platform` 优先；否则 `m-*` 移动专属、有 `mobile` 指针的
 *  双形态共通、其余桌面专属。 */
export function platformOf(item: NavItem): Platform {
	if (item.platform) return item.platform;
	if (item.id.startsWith("m-")) return "mobile";
	return item.mobile ? "common" : "desktop";
}

export interface NavGroup {
	title: string;
	items: NavItem[];
}

export const CATEGORY_NAV: NavGroup[] = [
	{
		title: "Buttons",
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
		title: "Forms",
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
			{ id: "m-control-field", label: "ControlField", mono: true },
			{ id: "kit-combo-box", label: "ComboBox", mono: true },
			{ id: "kit-autocomplete", label: "Autocomplete", mono: true },
		],
	},
	{
		title: "Controls",
		items: [
			{ id: "kit-slider", label: "Slider", mono: true, mobile: "m-slider" },
			{ id: "kit-switch", label: "Switch", mono: true, mobile: "m-switch" },
			/* Bencho 的 Action node（MIT）：折进角里的四个操作，见 src/ActionNode.tsx。
			   只有一份实现、桌面/移动同一张页，故标 common、不出形态 tab。 */
			{ id: "action-node", label: "ActionNode", mono: true, platform: "common" },
			/* Bencho 的 Magnetic select（MIT）见 src/MagneticSelect.tsx。 */
			{ id: "magnetic-select", label: "MagneticSelect", mono: true, platform: "common" },
			/* Bencho 的 Dynamic island（MIT）见 src/DynamicIsland.tsx。 */
			{ id: "dynamic-island", label: "DynamicIsland", mono: true, platform: "common" },
			/* Bencho 的 Context meter（MIT）见 src/ContextMeter.tsx。 */
			{ id: "context-meter", label: "ContextMeter", mono: true, platform: "common" },
			/* Bencho 的 Step player（MIT）见 src/StepPlayer.tsx。 */
			{ id: "step-player", label: "StepPlayer", mono: true, platform: "common" },
			/* transitions.dev Community 的 Weather Day Switcher，见 src/WeatherCardDemo.tsx。 */
			{ id: "weather-card", label: "WeatherCard", mono: true, platform: "common" },
		],
	},
		{
			title: "Data Display",
			items: [
				{ id: "kit-badge", label: "Badge", mono: true },
			{ id: "kit-chip", label: "Chip", mono: true, mobile: "m-chip" },
			{ id: "kit-tag-group", label: "TagGroup", mono: true, mobile: "m-tag-group" },
			{ id: "kit-table", label: "Table", mono: true },
				/* transitions.dev Community 的 Crypto Candle Chart，见 src/CryptoChartDemo.tsx。 */
				{ id: "crypto-chart", label: "CryptoChart", mono: true, platform: "common" },
				/* transitions.dev Community 的 Boarding Pass Check-in，见 src/BoardingPassDemo.tsx。 */
				{ id: "boarding-pass", label: "BoardingPass", mono: true, platform: "common" },
				{ id: "japanese-receipt", label: "JapaneseReceipt", mono: true, platform: "common" },
			],
		},
	{
		title: "Layout",
		items: [
			{ id: "kit-card", label: "Card", mono: true, mobile: "m-card" },
			{ id: "kit-prismatic-background", label: "PrismaticBackground", mono: true },
			{ id: "kit-separator", label: "Separator", mono: true, mobile: "m-separator" },
			{ id: "kit-surface", label: "Surface", mono: true, mobile: "m-surface" },
			{ id: "kit-toolbar", label: "Toolbar", mono: true },
			/* transitions.dev Community 的 Snapshot Toolbar，见 src/SnapshotToolbarDemo.tsx。 */
			{ id: "snapshot-toolbar", label: "SnapshotToolbar", mono: true, platform: "common" },
		],
	},
	{
		title: "Media",
		items: [
			{ id: "kit-bot", label: "Bot", mono: true },
			{ id: "kit-avatar", label: "Avatar", mono: true, mobile: "m-avatar" },
			{ id: "kit-avatar-group", label: "AvatarGroup", mono: true },
		],
	},
	{
		title: "Navigation",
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
		title: "Feedback",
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
		title: "Overlays",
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
		title: "Collections",
		items: [
			{ id: "kit-list-box", label: "ListBox", mono: true },
		],
	},
	{
		title: "Date and Time",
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
		title: "Colors",
		items: [
			{ id: "kit-color-area", label: "ColorArea", mono: true },
			{ id: "kit-color-field", label: "ColorField", mono: true },
			{ id: "kit-color-slider", label: "ColorSlider", mono: true },
			{ id: "kit-color-swatch", label: "ColorSwatch", mono: true },
			{ id: "kit-color-swatch-picker", label: "ColorSwatchPicker", mono: true },
			{ id: "kit-color-picker", label: "ColorPicker", mono: true },
		],
	},
	{
		title: "Icons",
		// 图标是同一张页在桌面与移动都用（移动端同样有图标），所以是**共通**档，
		// 但没有「桌面 / 移动」两种形态 → 只给 `platform`，不给 `mobile` 指针（不出形态 tab）。
		items: [{ id: "icons", label: "Icons", mono: true, platform: "common" }],
	},
	{
		title: "Intelligent UI",
		items: [
			{ id: "intelligent-ui", label: "IntelligentUI", mono: true },
			{ id: "kit-chart", label: "Chart", mono: true },
			{ id: "kit-carousel", label: "Carousel", mono: true },
			{ id: "kit-flashcard", label: "Flashcard", mono: true },
			{ id: "kit-timer", label: "Timer", mono: true },
			{ id: "kit-celebration", label: "Celebration", mono: true },
			{ id: "kit-map", label: "Map", mono: true },
			/* Bencho 的 Emoji reactions（MIT）见 src/EmojiReactions.tsx，标 common。 */
			{ id: "emoji-reactions", label: "EmojiReactions", mono: true, platform: "common" },
		],
	},
	{
		title: "Typography and Utilities",
		items: [
			{ id: "kit-typography", label: "Typography", mono: true },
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

/** 平台过滤后的侧栏清单（与行尾 badge 同一推导）。 */
export function itemsOfPlatform(platform: Platform): NavItem[] {
	return sidebarItems().filter((item) => platformOf(item) === platform);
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
	/** 平台档（⌘K 结果按当前过滤档收窄）。 */
	platform: Platform;
}

export function flatten(): FlatEntry[] {
	const out: FlatEntry[] = [];
	for (const group of CATEGORY_NAV) {
		for (const item of group.items) {
			out.push({
				key: item.id,
				label: item.label,
				platform: platformOf(item),
			});
			for (const child of item.children ?? []) {
				out.push({
					key: child.id,
					label: child.label,
					parent: group.title,
					platform: platformOf(child),
				});
			}
		}
	}
	// 与侧栏同序（按 label 字母序，2026-10-25 人工指示）：⌘K 结果与
	// 「换档跳首个组件」的次序跟侧栏看到的一致。
	return out.sort((a, b) => (a.label < b.label ? -1 : a.label > b.label ? 1 : 0));
}
