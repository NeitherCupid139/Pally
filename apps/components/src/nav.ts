// 导航树 —— 侧栏内容 = 当前分类下的组件清单。
//
// 五棵树下标对齐 `overlays.tsx` 的 `CATEGORIES`（0=Primitive / 1=Base /
// 2=Native / 3=Kit / 4=Kit Mobile），选择器换档时侧栏整棵换成对应分类。
// 条目是代码标识符，走 mono 样式；页面内容在 `pages.ts` 里按同一批 id 生成。
//
// Kit / Kit Mobile 是 Pally 组件套件（`src/kit-*.tsx`）：套件自绘实现，
// 视觉对照 HeroUI v3（react 全量 + react-native 全量两套文档页）。
//
// 前三档只收仓库里真实存在的组件：层 1 见 `docs/TECH_STACK.md` 的原语清单，
// 层 2 见各处 `nsh/base` 导入，原生是宿主为本画廊注册的那批（画廊 README
// 「原生组件从哪来」）。

export interface NavItem {
	/** 唯一 id（也是页面 key）。 */
	id: string;
	label: string;
	/** lucide 图标；子项没有图标。 */
	icon?: string;
	/** 子项。 */
	children?: NavItem[];
	/** 侧栏里 `text-[0.8125rem]` 的代码样式标签。 */
	mono?: boolean;
}

export interface NavGroup {
	title: string;
	items: NavItem[];
}

export const CATEGORY_NAV: NavGroup[][] = [
	[
		{
			title: "原语",
			items: [
				{ id: "view", label: "View", mono: true },
				{ id: "text", label: "Text", mono: true },
				{ id: "scroll", label: "Scroll", mono: true },
				{ id: "list", label: "List", mono: true },
				{ id: "input", label: "Input", mono: true },
				{ id: "canvas", label: "Canvas", mono: true },
				{ id: "overlay", label: "Overlay", mono: true },
				{ id: "navstack", label: "NavStack", mono: true },
				{ id: "webview", label: "WebView", mono: true },
			],
		},
	],
	[
		{
			title: "基础组件",
			items: [
				{ id: "button", label: "Button", mono: true },
				{ id: "dialog", label: "Dialog", mono: true },
				{ id: "popover", label: "Popover", mono: true },
				{ id: "menu", label: "Menu", mono: true },
				{ id: "menuitem", label: "MenuItem", mono: true },
				{ id: "sheet", label: "Sheet", mono: true },
				{ id: "switch", label: "Switch", mono: true },
				{ id: "tabs", label: "Tabs", mono: true },
				{ id: "safeareaview", label: "SafeAreaView", mono: true },
			],
		},
		{
			title: "组合复刻",
			items: [{ id: "accordion", label: "Accordion", mono: true }],
		},
	],
	[
		{
			title: "平台原生",
			items: [
				{ id: "pally-glass-surface", label: "PallyGlassSurface", mono: true },
				{ id: "pally-glass-button", label: "PallyGlassButton", mono: true },
				{ id: "pally-glass-segmented", label: "PallyGlassSegmented", mono: true },
				{ id: "pally-search-field", label: "PallySearchField", mono: true },
				{ id: "pally-sidebar", label: "PallySidebar", mono: true },
				{ id: "pally-sfsymbol", label: "PallySFSymbol", mono: true },
			],
		},
	],
	[
		{
			title: "Buttons",
			items: [
				{ id: "kit-button", label: "Button", mono: true },
				{ id: "kit-button-group", label: "ButtonGroup", mono: true },
				{ id: "kit-close-button", label: "CloseButton", mono: true },
				{ id: "kit-toggle-button", label: "ToggleButton", mono: true },
				{ id: "kit-toggle-button-group", label: "ToggleButtonGroup", mono: true },
			],
		},
		{
			title: "Forms",
			items: [
				{ id: "kit-input", label: "Input", mono: true },
				{ id: "kit-text-field", label: "TextField", mono: true },
				{ id: "kit-text-area", label: "TextArea", mono: true },
				{ id: "kit-search-field", label: "SearchField", mono: true },
				{ id: "kit-number-field", label: "NumberField", mono: true },
				{ id: "kit-input-group", label: "InputGroup", mono: true },
				{ id: "kit-input-otp", label: "InputOTP", mono: true },
				{ id: "kit-label", label: "Label", mono: true },
				{ id: "kit-description", label: "Description", mono: true },
				{ id: "kit-field-error", label: "FieldError", mono: true },
				{ id: "kit-error-message", label: "ErrorMessage", mono: true },
				{ id: "kit-fieldset", label: "Fieldset", mono: true },
				{ id: "kit-form", label: "Form", mono: true },
				{ id: "kit-checkbox", label: "Checkbox", mono: true },
				{ id: "kit-checkbox-group", label: "CheckboxGroup", mono: true },
				{ id: "kit-radio-group", label: "RadioGroup", mono: true },
				{ id: "kit-select", label: "Select", mono: true },
				{ id: "kit-combo-box", label: "ComboBox", mono: true },
				{ id: "kit-autocomplete", label: "Autocomplete", mono: true },
			],
		},
		{
			title: "Controls",
			items: [
				{ id: "kit-slider", label: "Slider", mono: true },
				{ id: "kit-switch", label: "Switch", mono: true },
			],
		},
		{
			title: "Data Display",
			items: [
				{ id: "kit-badge", label: "Badge", mono: true },
				{ id: "kit-chip", label: "Chip", mono: true },
				{ id: "kit-tag-group", label: "TagGroup", mono: true },
				{ id: "kit-table", label: "Table", mono: true },
			],
		},
		{
			title: "Layout",
			items: [
				{ id: "kit-card", label: "Card", mono: true },
				{ id: "kit-separator", label: "Separator", mono: true },
				{ id: "kit-surface", label: "Surface", mono: true },
				{ id: "kit-toolbar", label: "Toolbar", mono: true },
			],
		},
		{
			title: "Media",
			items: [
				{ id: "kit-avatar", label: "Avatar", mono: true },
				{ id: "kit-avatar-group", label: "AvatarGroup", mono: true },
			],
		},
		{
			title: "Navigation",
			items: [
				{ id: "kit-accordion", label: "Accordion", mono: true },
				{ id: "kit-breadcrumbs", label: "Breadcrumbs", mono: true },
				{ id: "kit-disclosure", label: "Disclosure", mono: true },
				{ id: "kit-disclosure-group", label: "DisclosureGroup", mono: true },
				{ id: "kit-link", label: "Link", mono: true },
				{ id: "kit-pagination", label: "Pagination", mono: true },
				{ id: "kit-tabs", label: "Tabs", mono: true },
				{ id: "kit-menu", label: "Menu", mono: true },
				{ id: "kit-dropdown", label: "Dropdown", mono: true },
			],
		},
		{
			title: "Feedback",
			items: [
				{ id: "kit-alert", label: "Alert", mono: true },
				{ id: "kit-meter", label: "Meter", mono: true },
				{ id: "kit-progress-bar", label: "ProgressBar", mono: true },
				{ id: "kit-progress-circle", label: "ProgressCircle", mono: true },
				{ id: "kit-skeleton", label: "Skeleton", mono: true },
				{ id: "kit-spinner", label: "Spinner", mono: true },
			],
		},
		{
			title: "Overlays",
			items: [
				{ id: "kit-modal", label: "Modal", mono: true },
				{ id: "kit-drawer", label: "Drawer", mono: true },
				{ id: "kit-alert-dialog", label: "AlertDialog", mono: true },
				{ id: "kit-popover", label: "Popover", mono: true },
				{ id: "kit-tooltip", label: "Tooltip", mono: true },
				{ id: "kit-toast", label: "Toast", mono: true },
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
			title: "Typography and Utilities",
			items: [
				{ id: "kit-typography", label: "Typography", mono: true },
				{ id: "kit-kbd", label: "Kbd", mono: true },
				{ id: "kit-scroll-shadow", label: "ScrollShadow", mono: true },
			],
		},
	],
	[
		{
			title: "Buttons",
			items: [
				{ id: "m-button", label: "Button", mono: true },
				{ id: "m-close-button", label: "CloseButton", mono: true },
				{ id: "m-link-button", label: "LinkButton", mono: true },
			],
		},
		{
			title: "Forms",
			items: [
				{ id: "m-input", label: "Input", mono: true },
				{ id: "m-text-field", label: "TextField", mono: true },
				{ id: "m-text-area", label: "TextArea", mono: true },
				{ id: "m-search-field", label: "SearchField", mono: true },
				{ id: "m-select", label: "Select", mono: true },
				{ id: "m-input-group", label: "InputGroup", mono: true },
				{ id: "m-input-otp", label: "InputOTP", mono: true },
				{ id: "m-label", label: "Label", mono: true },
				{ id: "m-description", label: "Description", mono: true },
				{ id: "m-field-error", label: "FieldError", mono: true },
				{ id: "m-control-field", label: "ControlField", mono: true },
				{ id: "m-checkbox", label: "Checkbox", mono: true },
				{ id: "m-radio-group", label: "RadioGroup", mono: true },
			],
		},
		{
			title: "Controls and Collections",
			items: [
				{ id: "m-slider", label: "Slider", mono: true },
				{ id: "m-switch", label: "Switch", mono: true },
				{ id: "m-menu", label: "Menu", mono: true },
				{ id: "m-tag-group", label: "TagGroup", mono: true },
			],
		},
		{
			title: "Display and Layout",
			items: [
				{ id: "m-chip", label: "Chip", mono: true },
				{ id: "m-avatar", label: "Avatar", mono: true },
				{ id: "m-card", label: "Card", mono: true },
				{ id: "m-separator", label: "Separator", mono: true },
				{ id: "m-surface", label: "Surface", mono: true },
			],
		},
		{
			title: "Navigation",
			items: [
				{ id: "m-accordion", label: "Accordion", mono: true },
				{ id: "m-list-group", label: "ListGroup", mono: true },
				{ id: "m-tabs", label: "Tabs", mono: true },
			],
		},
		{
			title: "Feedback",
			items: [
				{ id: "m-alert", label: "Alert", mono: true },
				{ id: "m-skeleton", label: "Skeleton", mono: true },
				{ id: "m-skeleton-group", label: "SkeletonGroup", mono: true },
				{ id: "m-spinner", label: "Spinner", mono: true },
			],
		},
		{
			title: "Overlays",
			items: [
				{ id: "m-dialog", label: "Dialog", mono: true },
				{ id: "m-popover", label: "Popover", mono: true },
				{ id: "m-toast", label: "Toast", mono: true },
				{ id: "m-bottom-sheet", label: "BottomSheet", mono: true },
			],
		},
		{
			title: "Typography and Utilities",
			items: [
				{ id: "m-text", label: "Text", mono: true },
				{ id: "m-pressable-feedback", label: "PressableFeedback", mono: true },
				{ id: "m-scroll-shadow", label: "ScrollShadow", mono: true },
			],
		},
	],
];

/** 首屏停在默认分类（Primitive）的第一个组件。 */
export const CURRENT_PAGE = "view";

/** 扁平化后的顺序：用于 ⌘K 搜索与 `pageFor` 的条目查找。 */
export interface FlatEntry {
	/** 搜索/跳转用的路径式 id。 */
	key: string;
	label: string;
	/** 上级条目（子项才有）。 */
	parent?: string;
	icon?: string;
}

export function flatten(
	category: number,
	groups: NavGroup[] = CATEGORY_NAV[category] ?? [],
): FlatEntry[] {
	const out: FlatEntry[] = [];
	for (const group of groups) {
		for (const item of group.items) {
			out.push({ key: item.id, label: item.label, icon: item.icon });
			for (const child of item.children ?? []) {
				out.push({
					key: child.id,
					label: child.label,
					parent: group.title,
					icon: item.icon,
				});
			}
		}
	}
	return out;
}
