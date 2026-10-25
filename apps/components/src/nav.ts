// 导航树 —— 侧栏内容 = 当前分类下的组件清单。
//
// 三棵树下标对齐 `overlays.tsx` 的 `CATEGORIES`（0=Primitive / 1=Base / 2=Native），
// 选择器换档时侧栏整棵换成对应分类。条目是代码标识符，走 mono 样式；页面内容
// 在 `pages.ts` 里按同一批 id 生成。
//
// 清单只收仓库里真实存在的组件：层 1 见 `docs/TECH_STACK.md` 的原语清单，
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
];

/** 首屏停在默认分类（Primitive）的第一个组件。 */
export const CURRENT_PAGE = "view";

/** 扁平化后的顺序：用于 ⌘K 搜索、「上一页 / 下一页」与 `pageFor` 的邻居计算。 */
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
