// 组件页内容 —— 侧栏每一项对应一个组件的文档页。
//
// 同一套版式（h1 + 描述 + 操作行 + 导语 + 代码块 + 反馈 + 上下页），
// 内容按组件 id 生成：描述一句话说清它是什么，导语说明这层组件来自哪、
// 负责什么，代码块给**仓库里真实用法的形状**——没在仓库里用过的组件只给
// import + 指向 nsh.dev，不编造 API。
//
// 「上一页 / 下一页」= 当前分类清单里的邻居（`flatten` 的顺序）。

import { flatten } from "./nav";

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
	/** TOC 用的章节；空表示这一页没有标题（`No Headings`）。 */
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

/** 每层组件的导语：来源与职责（三层模型见 `shared/components/README.md`）。 */
const TIER_LEADS: string[] = [
	"层 1 原语，来自 nsh——只负责布局与绘制，不带交互行为与外观主题。",
	"层 2 基础组件，来自 nsh/base——提供交互行为与无障碍语义，外观由使用方给。",
	"平台宿主注册的原生控件——模块经探针 PallyComponentsCapability 探测，宿主可用时走原生，否则回退 TSX 近似。",
];

export interface ComponentDoc {
	/** h1 下面的一句话描述。 */
	description: string;
	/** 代码块的用法示例（单 tab「用法」）。 */
	sample: string;
}

export const COMPONENTS: Record<string, ComponentDoc> = {
	// ---- 层 1 · 原语（nsh） ----
	view: {
		description: "布局容器，一切界面的基石：flex 排版、样式、手势都落在它身上。",
		sample: `import { View } from "nsh";

<View style={{ flex: 1, flexDirection: "row", gap: 8 }}>
	{/* children */}
</View>`,
	},
	text: {
		description: "文本：样式、行数截断与内联链接，正文与代码字全靠它。",
		sample: `import { Text } from "nsh";

<Text numberOfLines={1} style={{ fontSize: 14, color: "#0a0a0a" }}>
	文本
</Text>`,
	},
	scroll: {
		description: "滚动容器（纵向 / 横向），contentStyle 决定内容区的布局。",
		sample: `import { Scroll } from "nsh";

<Scroll style={{ flex: 1 }} contentStyle={{ padding: 16 }}>
	{/* 内容 */}
</Scroll>`,
	},
	list: {
		description: "数据驱动的高性能列表。",
		sample: `import { List } from "nsh";

// 数据驱动的高性能列表；画廊未直接使用，API 见 nsh.dev`,
	},
	input: {
		description: "文本输入框：value 受控 + onChange 回调，⌘K 面板顶部那个就是。",
		sample: `import { Input } from "nsh";

<Input
	value={query}
	onChange={setQuery}
	placeholder="搜索文档…"
	autoFocus
	style={{ flex: 1 }}
/>`,
	},
	canvas: {
		description: "路径画布：非苹果平台的 lucide 图标用它画。",
		sample: `import { Canvas } from "nsh";

// 路径画布：非苹果平台的图标用它画 lucide 路径（几何在 src/lucide.ts）`,
	},
	overlay: {
		description: "浮层层：把内容覆盖在当前界面之上。",
		sample: `import { Overlay } from "nsh";

// 浮层层：内容覆盖在当前界面之上；API 见 nsh.dev`,
	},
	navstack: {
		description: "导航栈：页面的推入与弹出。",
		sample: `import { NavStack } from "nsh";

// 导航栈：页面推入 / 弹出；API 见 nsh.dev`,
	},
	webview: {
		description: "内嵌网页视图。",
		sample: `import { WebView } from "nsh";

// 内嵌网页视图；API 见 nsh.dev`,
	},

	// ---- 层 2 · 基础组件（nsh/base） ----
	button: {
		description: "按钮：onPress / hover / active / selected 四态 + 无障碍标签，内容是任意 TSX。",
		sample: `import { Button } from "nsh/base";

<Button onPress={onPress} accessibilityLabel="保存">
	{/* 任意 TSX 子树 */}
</Button>`,
	},
	dialog: {
		description: "模态对话框：⌘K 搜索面板的模态层就是它。",
		sample: `import { Dialog } from "nsh/base";

<Dialog open={open()} onOpenChange={(next) => !next && close()}>
	{/* 模态内容 */}
</Dialog>`,
	},
	popover: {
		description: "锚定浮层：placement / align / offset，分类选择器用它锚在触发按钮下。",
		sample: `import { Popover } from "nsh/base";

<Popover trigger={trigger} placement="bottom" align="start" offset={8}>
	{/* 浮层内容 */}
</Popover>`,
	},
	menu: {
		description: "菜单容器：GlassMenu 在它外面加玻璃外观。",
		sample: `import { Menu } from "nsh/base";

// 菜单容器；GlassMenu 在它外面加玻璃外观（shared/components）`,
	},
	menuitem: {
		description: "菜单项：onSelect 选中 + activeStyle 按下态。",
		sample: `import { MenuItem } from "nsh/base";

<MenuItem onSelect={pick} activeStyle={{ backgroundColor: "#0000000d" }}>
	{/* 条目内容 */}
</MenuItem>`,
	},
	sheet: {
		description: "底部面板：GlassSheet 的行为底座。",
		sample: `import { Sheet } from "nsh/base";

// 底部面板；GlassSheet 在它外面加玻璃外观（shared/components）`,
	},
	switch: {
		description: "开关：GlassSwitch 的行为底座。",
		sample: `import { Switch } from "nsh/base";

// 开关；GlassSwitch 在它外面加玻璃外观（shared/components）`,
	},
	tabs: {
		description: "标签页：Tabs + Tab 成对用，下面代码块的「用法」tab 就是。",
		sample: `import { Tab, Tabs } from "nsh/base";

<Tabs style={{ flexDirection: "row" }}>
	<Tab selected={i === 0} onPress={() => setTab(0)}>
		{/* 标签内容 */}
	</Tab>
</Tabs>`,
	},
	safeareaview: {
		description: "安全区容器：内容让出刘海与 Home 指示条。",
		sample: `import { SafeAreaView } from "nsh/base";

// 安全区容器：内容让出刘海与 Home 指示条`,
	},

	// ---- 宿主注册 · 平台原生 ----
	"pally-glass-surface": {
		description: "玻璃材质底：macOS NSGlassEffectView（26+）/ iOS UIVisualEffectView。",
		sample: `import { GlassSurface } from "shared/components";

// 宿主注册名 PallyGlassSurface：macOS NSGlassEffectView / iOS UIVisualEffectView
<GlassSurface radius={16} />`,
	},
	"pally-glass-button": {
		description: "系统液态玻璃按钮：macOS NSBezelStyleGlass / iOS prominentGlass。",
		sample: `import { GlassButton } from "shared/components";

// 宿主注册名 PallyGlassButton：NSBezelStyleGlass / prominentGlass
<GlassButton symbol="plus" label="新建" />`,
	},
	"pally-glass-segmented": {
		description: "分段控件：NSSegmentedControl / UISegmentedControl。",
		sample: `import { GlassSegmentedControl } from "shared/components";

// 宿主注册名 PallyGlassSegmented：NSSegmentedControl / UISegmentedControl
<GlassSegmentedControl labels={["任务", "审批"]} selected={0} />`,
	},
	"pally-search-field": {
		description: "搜索框：NSSearchField / UISearchTextField。",
		sample: `import { GlassSearchField } from "shared/components";

// 宿主注册名 PallySearchField：NSSearchField / UISearchTextField
<GlassSearchField value={query} placeholder="搜索" />`,
	},
	"pally-sidebar": {
		description: "侧栏材质：NSVisualEffectView 的 sidebar 档；iOS 无侧栏、不注册。",
		sample: `import { GlassSidebar } from "shared/components";

// 宿主注册名 PallySidebar：NSVisualEffectView 的 sidebar 材质（iOS 不注册）
<GlassSidebar width={268}>{/* 侧栏内容 */}</GlassSidebar>`,
	},
	"pally-sfsymbol": {
		description: "SF Symbol 图标：NSImage(systemSymbolName:) / UIImage(systemName:)。",
		sample: `// 宿主注册名 PallySFSymbol：NSImage(systemSymbolName:) / UIImage(systemName:)
// 画廊里经 <Icon> 平台分流调用；其它平台用 Canvas 画 lucide 路径`,
	},
};

export function pageFor(id: string, label: string, category = 0): DocPage {
	const info = COMPONENTS[id];
	const entries = flatten(category);
	const index = entries.findIndex((entry) => entry.key === id);
	const prev = index > 0 ? entries[index - 1] : undefined;
	const next = index >= 0 && index + 1 < entries.length ? entries[index + 1] : undefined;
	return {
		id,
		title: label,
		description: info?.description ?? label,
		sections: [],
		lead: info ? [{ kind: "text", text: TIER_LEADS[category] ?? "" }] : [],
		code: info
			? { language: "tsx", tabs: [{ label: "用法", code: info.sample }] }
			: undefined,
		prev: prev ? { label: prev.label, target: prev.key } : null,
		next: next ? { label: next.label, target: next.key } : null,
		updated: "2026/10/25",
	};
}
