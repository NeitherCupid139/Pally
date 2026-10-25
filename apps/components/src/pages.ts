// 页面内容 —— 默认停在截图那一页：`Manual Installation`。
//
// 结构与文案逐段对照快照：
//   h1 + 副标题
//   操作行（Copy Markdown / Open ▾）
//   正文段落（含指向 Fumadocs CLI 的内联链接）
//   包管理器标签 + 代码块 + 复制按钮
//   2×3 链接卡片
//   「How is this guide?」+ 两个胶囊按钮
//   更新时间 + 上一页 / 下一页
// 右侧 TOC 的条目与截图一致（这一页没有标题 → `No Headings`）。

export type LeadPart =
	| { kind: "text"; text: string }
	| { kind: "link"; text: string; target: string };

export interface DocCard {
	title: string;
	description: string;
	/** 目录树里的 id（点卡片跳过去）。 */
	target: string;
}

export interface Section {
	/** 锚点 id（TOC 用）。 */
	id: string;
	/** 标题级别。 */
	level: 2 | 3;
	title: string;
	/** 段落。 */
	body?: { text: string; code?: string; link?: string }[];
	/** 列表项。 */
	bullets?: string[];
}

export interface DocPage {
	id: string;
	title: string;
	description: string;
	/** TOC 用的章节；空表示这一页没有标题（截图里的 `No Headings`）。 */
	sections: Section[];
	/** 正文段落：按段拼（文字 / 内联链接）。 */
	lead?: LeadPart[];
	/** 代码块。 */
	code?: {
		language: string;
		/** 每个 tab 的代码 + 着色分段（shiki `catppuccin-latte` 的 token 色）。 */
		tabs: { label: string; code: string; tokens?: { text: string; color: string }[] }[];
	};
	cards?: DocCard[];
	/** 上一页 / 下一页（`null` 表示没有）。 */
	prev?: { label: string; target: string } | null;
	next?: { label: string; target: string } | null;
	updated?: string;
}

export const MANUAL_INSTALLATION: DocPage = {
	id: "manual-installation",
	title: "Manual Installation",
	description: "Add Fumadocs to existing projects.",
	sections: [],
	lead: [
		{ kind: "text", text: "You can also let " },
		{ kind: "link", text: "Fumadocs CLI", target: "cli" },
		{ kind: "text", text: " set it up for you:" },
	],
	code: {
		language: "bash",
		// 分段色取自快照里的 `--shiki-light`：命令名 `#1e66f5`（catppuccin-latte blue）、
		// 其余 `#4c4f69`（text）。命令行只有一个「命令 + 参数」的形状，逐字对齐。
		tabs: [
			{
				label: "npm",
				code: "npx @fumadocs/cli init",
				tokens: [
					{ text: "npx ", color: "#1e66f5" },
					{ text: "@fumadocs/cli init", color: "#4c4f69" },
				],
			},
			{
				label: "pnpm",
				code: "pnpm dlx @fumadocs/cli init",
				tokens: [
					{ text: "pnpm ", color: "#1e66f5" },
					{ text: "dlx @fumadocs/cli init", color: "#4c4f69" },
				],
			},
			{
				label: "yarn",
				code: "yarn dlx @fumadocs/cli init",
				tokens: [
					{ text: "yarn ", color: "#1e66f5" },
					{ text: "dlx @fumadocs/cli init", color: "#4c4f69" },
				],
			},
			{
				label: "bun",
				code: "bunx @fumadocs/cli init",
				tokens: [
					{ text: "bunx ", color: "#1e66f5" },
					{ text: "@fumadocs/cli init", color: "#4c4f69" },
				],
			},
		],
	},
	cards: [
		{ title: "Astro", description: "Setup Fumadocs on Astro with React islands.", target: "manual-installation/astro" },
		{ title: "Next.js", description: "Setup Fumadocs on Next.js.", target: "manual-installation/next" },
		{ title: "React Router", description: "Setup Fumadocs on React Router.", target: "manual-installation/react-router" },
		{ title: "Tanstack Start", description: "Setup Fumadocs on Tanstack Start.", target: "manual-installation/tanstack-start" },
		{ title: "Waku", description: "Setup Fumadocs on Waku.", target: "manual-installation/waku" },
	],
	prev: { label: "Comparisons", target: "comparisons" },
	next: { label: "Astro", target: "manual-installation/astro" },
	updated: "2026/10/22",
};

/** 其它页面：同一套版式，内容按 id 生成（详情页结构与截图一致）。 */
const PAGE_TEMPLATES: Record<string, Partial<DocPage>> = {
	comparisons: {
		title: "Comparisons",
		description: "How Fumadocs compares to other documentation frameworks.",
		prev: { label: "What is Fumadocs", target: "what-is-fumadocs" },
		next: { label: "Manual Installation", target: "manual-installation" },
	},
	"what-is-fumadocs": {
		title: "What is Fumadocs",
		description: "Introducing Fumadocs, a docs framework that you can break.",
		prev: { label: "Quick Start", target: "quick-start" },
		next: { label: "Comparisons", target: "comparisons" },
		sections: [
			{
				id: "philosophy",
				level: 2,
				title: "Philosophy",
				body: [
					{
						text:
							"Fumadocs was created to bring a more customisable experience for building docs, " +
							'to be a docs framework that is not opinionated, a "framework" that you can break.',
					},
				],
			},
			{
				id: "less-abstraction",
				level: 3,
				title: "Less Abstraction",
				body: [
					{
						text:
							"While most frameworks are configured with a configuration file, they usually lack " +
							"flexibility when you hope to tune its details. You can't control how they render " +
							"the page nor the internal logic.",
					},
				],
			},
			{
				id: "seamless-integration",
				level: 3,
				title: "Seamless Integration",
				body: [
					{
						text:
							"Fumadocs integrates tightly with your React framework, bringing useful utilities " +
							"and a good-looking UI.",
					},
				],
			},
			{
				id: "composable-ui",
				level: 3,
				title: "Composable UI",
				body: [
					{
						text:
							"The only thing Fumadocs UI (the default theme) offers is User Interface. " +
							'Instead, we follow a much more flexible approach inspired by Shadcn UI — ' +
							'Fumadocs CLI, allowing you to "fork" a part of Fumadocs UI, and fully customize it.',
					},
				],
			},
			{
				id: "server-first-approach",
				level: 3,
				title: "Server-first Approach",
				body: [
					{
						text:
							"Traditionally, static site generators are static. Fumadocs introduces a " +
							"server-first approach powered by React Server Component.",
					},
				],
			},
			{
				id: "minimal",
				level: 3,
				title: "Minimal",
				body: [
					{
						text:
							"Fumadocs is maintained by Fuma and many contributors, with care on the " +
							"maintainability of codebase.",
					},
				],
			},
			{
				id: "when-to-use-fumadocs",
				level: 2,
				title: "When to use Fumadocs",
				body: [
					{
						text:
							"Fumadocs is designed with flexibility in mind, it is not limited to certain usages.",
					},
				],
				bullets: [
					"fumadocs-core is a headless UI library for building docs.",
					"fumadocs-mdx is a useful library to handle MDX content.",
					"You can read Comparisons if you're interested.",
				],
			},
		],
	},
	"quick-start": {
		title: "Quick Start",
		description: "Create a new Fumadocs app in seconds.",
		prev: null,
		next: { label: "What is Fumadocs", target: "what-is-fumadocs" },
	},
};

export function pageFor(id: string, label: string): DocPage {
	if (id === MANUAL_INSTALLATION.id) return MANUAL_INSTALLATION;
	const template = PAGE_TEMPLATES[id];
	return {
		id,
		title: template?.title ?? label,
		description: template?.description ?? `${label} —— Setup Fumadocs on ${label}.`,
		sections: template?.sections ?? [],
		lead: template ? MANUAL_INSTALLATION.lead : [],
		code: template ? MANUAL_INSTALLATION.code : undefined,
		cards: template ? MANUAL_INSTALLATION.cards : undefined,
		prev: template?.prev ?? null,
		next: template?.next ?? { label: "Astro", target: "manual-installation/astro" },
		updated: "2026/10/22",
	};
}
