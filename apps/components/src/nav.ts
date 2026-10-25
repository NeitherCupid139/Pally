// 导航树 —— 侧栏内容 = 当前分类下的组件清单。
//
// 两棵树：0=Native（宿主注册）/ 1=Kit（合并清单）。Kit 档**按组件合并**：
// 既有桌面又有移动形态的组件（如 Button）只占一条，`mobile` 指到它的
// 移动页 id（m-*），页面右上角「桌面 / 移动」tab 由此切换；移动专属
// （LinkButton / BottomSheet…）与桌面专属（Calendar / Modal…）的组件
// 各自单条出现在清单里，不出 tab。
// 条目是代码标识符，走 mono 样式；页面内容在 `pages.ts` 里按同一批 id 生成。
//
// Kit 清单对照 HeroUI v3（react 全量 + react-native 全量两套文档页），
// 套件自绘实现（`src/kit-*.tsx`）。
//
// Primitive（nsh 层 1 原语）与 Base（nsh/base）两档 2026-10-25 按人工指示
// 从画廊移除——套件页已覆盖其上层复刻，不再单列平台清单。
// Native 档只收宿主为本画廊注册的那批组件（画廊 README「原生组件从哪来」）。

export interface NavItem {
	/** 唯一 id（也是页面 key）。 */
	id: string;
	label: string;
	/** lucide 图标；子项没有图标。 */
	icon?: string;
	/** 子项。 */
	children?: NavItem[];
	/** 移动形态的页面 id（m-*）；双形态组件才有，页面右上角 tab 用它切。 */
	mobile?: string;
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
			],
		},
		{
			title: "Data Display",
			items: [
				{ id: "kit-badge", label: "Badge", mono: true },
				{ id: "kit-chip", label: "Chip", mono: true, mobile: "m-chip" },
				{ id: "kit-tag-group", label: "TagGroup", mono: true, mobile: "m-tag-group" },
				{ id: "kit-table", label: "Table", mono: true },
			],
		},
		{
			title: "Layout",
			items: [
				{ id: "kit-card", label: "Card", mono: true, mobile: "m-card" },
				{ id: "kit-separator", label: "Separator", mono: true, mobile: "m-separator" },
				{ id: "kit-surface", label: "Surface", mono: true, mobile: "m-surface" },
				{ id: "kit-toolbar", label: "Toolbar", mono: true },
			],
		},
		{
			title: "Media",
			items: [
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
			title: "Typography and Utilities",
			items: [
				{ id: "kit-typography", label: "Typography", mono: true },
				{ id: "kit-kbd", label: "Kbd", mono: true },
				{ id: "kit-scroll-shadow", label: "ScrollShadow", mono: true, mobile: "m-scroll-shadow" },
				{ id: "m-text", label: "Text", mono: true },
				{ id: "m-pressable-feedback", label: "PressableFeedback", mono: true },
			],
		},
	],
];

/** 首屏停在默认分类（Native）的第一个组件。 */
export const CURRENT_PAGE = "pally-glass-surface";

/** 在某棵树里按 id 找条目（查 Kit 双形态组件的 `mobile` 页 id 用）。 */
export function navItemOf(id: string, category: number): NavItem | undefined {
	for (const group of CATEGORY_NAV[category] ?? []) {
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
