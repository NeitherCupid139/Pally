// 导航树 —— 截图左侧栏的那一棵，逐项对照。
//
// 结构来自快照：四个分组标题（Introduction / Writing / Configurations /
// Integrations）与每一项的图标、层级、描述。分组可以折叠（`chevron` 旋转），
// 当前页高亮为 `bg-fd-primary/10 + text-fd-primary`。
//
// 这里只放**结构**：渲染在 `Sidebar.tsx`，页面内容在 `pages.ts`。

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

export const NAV: NavGroup[] = [
	{
		title: "Introduction",
		items: [
			{ id: "quick-start", label: "Quick Start", icon: "rocket" },
			{ id: "what-is-fumadocs", label: "What is Fumadocs", icon: "circle-help" },
			{ id: "comparisons", label: "Comparisons", icon: "scale" },
			{
				id: "manual-installation",
				label: "Manual Installation",
				icon: "wrench",
				children: [
					{ id: "manual-installation/astro", label: "Astro" },
					{ id: "manual-installation/next", label: "Next.js" },
					{ id: "manual-installation/react-router", label: "React Router" },
					{ id: "manual-installation/tanstack-start", label: "Tanstack Start" },
					{ id: "manual-installation/waku", label: "Waku" },
				],
			},
		],
	},
	{
		title: "Writing",
		items: [
			{ id: "page-conventions", label: "Page Slugs & Page Tree" },
			{
				id: "markdown",
				label: "Markdown",
				children: [
					{ id: "markdown/mdx", label: "MDX" },
					{ id: "markdown/syntax", label: "Syntax Highlighting" },
				],
			},
		],
	},
	{
		title: "Configurations",
		items: [
			{ id: "guides", label: "Guides", icon: "book" },
			{
				id: "navigation",
				label: "Navigation",
				children: [
					{ id: "navigation/links", label: "Links" },
					{ id: "navigation/sidebar", label: "Sidebar" },
				],
			},
			{
				id: "deploying",
				label: "Deploying",
				children: [
					{ id: "deploying/vercel", label: "Vercel" },
					{ id: "deploying/self-host", label: "Self-hosting" },
				],
			},
			{
				id: "internationalization",
				label: "Internationalization",
				children: [
					{ id: "internationalization/i18n", label: "i18n" },
					{ id: "internationalization/rtl", label: "RTL" },
				],
			},
			{
				id: "search-docs",
				label: "Search",
				children: [
					{ id: "search-docs/orama", label: "Orama" },
					{ id: "search-docs/algolia", label: "Algolia" },
				],
			},
		],
	},
	{
		title: "Integrations",
		items: [
			{ id: "editor", label: "Visual Editor" },
			{ id: "blog", label: "Blog" },
			{ id: "changelog", label: "Changelog" },
			{ id: "feedback", label: "Feedback" },
			{ id: "llms", label: "AI & LLMs" },
			{
				id: "asyncapi",
				label: "AsyncAPI",
				children: [
					{ id: "asyncapi/api-page", label: "createAsyncAPIPage()", mono: true },
					{ id: "asyncapi/generate-files", label: "generateFiles()", mono: true },
					{ id: "asyncapi/headless", label: "Headless" },
					{ id: "asyncapi/server", label: "createAsyncAPI()", mono: true },
				],
			},
			{
				id: "content",
				label: "Content Source",
				children: [
					{ id: "content/fumadocs-mdx", label: "Fumadocs MDX" },
					{ id: "content/other", label: "Other Sources" },
				],
			},
			{
				id: "graphql",
				label: "GraphQL",
				children: [
					{ id: "graphql/graphql", label: "GraphQL" },
					{ id: "graphql/headless", label: "Headless" },
				],
			},
			{
				id: "og",
				label: "OG Image Generation",
				children: [
					{ id: "og/og", label: "generateOGImage()", mono: true },
					{ id: "og/runtime", label: "Runtime" },
				],
			},
			{
				id: "openapi",
				label: "OpenAPI",
				children: [
					{ id: "openapi/api-page", label: "createOpenAPI()", mono: true },
					{ id: "openapi/headless", label: "Headless" },
				],
			},
			{
				id: "story",
				label: "Story",
				children: [
					{ id: "story/story", label: "Story" },
					{ id: "story/headless", label: "Headless" },
				],
			},
			{
				id: "community",
				label: "Community",
				children: [
					{ id: "community/support", label: "Support" },
					{ id: "community/contributing", label: "Contributing" },
				],
			},
		],
	},
];

/** 截图里的侧栏顺序（`Manual Installation` 的分组已展开，其余折叠）。 */
export const OPEN_BY_DEFAULT: Record<string, boolean> = {
	"manual-installation": true,
	asyncapi: true,
};

export const CURRENT_PAGE = "manual-installation";

/** 扁平化后的顺序：用于 ⌘K 搜索与「上一页 / 下一页」。 */
export interface FlatEntry {
	/** 搜索/跳转用的路径式 id。 */
	key: string;
	label: string;
	/** 上级条目（子项才有）。 */
	parent?: string;
	icon?: string;
}

export function flatten(groups: NavGroup[] = NAV): FlatEntry[] {
	const out: FlatEntry[] = [];
	for (const group of groups) {
		for (const item of group.items) {
			out.push({ key: item.id, label: item.label, icon: item.icon });
			for (const child of item.children ?? []) {
				out.push({
					key: child.id,
					label: child.label,
					parent: `${group.title} · ${item.label}`,
					icon: item.icon,
				});
			}
		}
	}
	return out;
}
