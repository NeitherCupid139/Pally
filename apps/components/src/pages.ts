// 组件页内容 —— 侧栏每一项对应一个组件的文档页。
//
// 同一套版式（h1 + 描述 + 操作行 + 导语 + 代码块），
// 内容按组件 id 生成：描述一句话说清它是什么，导语说明这层组件来自哪、
// 负责什么，代码块给**仓库里真实用法的形状**——没在仓库里用过的组件只给
// import + 指向 nsh.dev，不编造 API。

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
	/** 正文章节（h2/h3）；组件页目前都为空。 */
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
}

/** 每层组件的导语：来源与职责（三层模型见 `shared/components/README.md`）。 */
const TIER_LEADS: string[] = [
	"层 1 原语，来自 nsh——只负责布局与绘制，不带交互行为与外观主题。",
	"层 2 基础组件，来自 nsh/base——提供交互行为与无障碍语义，外观由使用方给。",
	"平台宿主注册的原生控件——模块经探针 PallyComponentsCapability 探测，宿主可用时走原生，否则回退 TSX 近似。",
	"Pally 组件套件（桌面）：套件内组件用 View / Text / Button + If 自绘，视觉对照 HeroUI v3（light 主题）。",
	"Pally 组件套件（移动）：同一套自绘组件的移动文档页，视觉对照 HeroUI v3 Native。",
];

/** 套件页的统一导语与用法示例。 */
const KIT_LEAD = TIER_LEADS[3];
const KIT_MOBILE_LEAD = TIER_LEADS[4];
const KIT_SAMPLE = `// 组件套件：自绘实现（apps/components/src/kit-*.tsx），视觉对照 HeroUI v3
// 文档：heroui.com/en/docs/react/components/<name>`;

/** 套件页描述（key = 导航 id；m- 前缀缺省回落到同名 kit- 条目）。 */
const KIT_DESCRIPTIONS: Record<string, string> = {
	"kit-button": "按钮：七档变体 / 三档尺寸 / 图标 / 仅图标 / 加载 / 全宽 / 禁用。",
	"kit-button-group": "按钮组：attached（端部圆角 + 分隔线）/ detached、横竖方向、全宽、禁用。",
	"kit-close-button": "关闭钮：24×24 圆角 12，可换图标、可交互计数。",
	"kit-toggle-button": "切换钮：未选 default 底、选中 accent-soft 底；三档尺寸与 ghost 档。",
	"kit-toggle-button-group": "切换钮组：单选 / 多选、attached / detached、方向与全宽。",
	"kit-input": "输入框：白底字段框（h 36 / 圆角 12 / field 影），secondary 档、禁用、全宽。",
	"kit-text-field": "文本字段：Label + Input + Description / 错误形态。",
	"kit-text-area": "多行文本（NSH 无多行输入，72 高单行近似形态）。",
	"kit-search-field": "搜索框：放大镜起端 + 有值时的清除钮。",
	"kit-number-field": "数字字段：两端 −/+ 步进钮。",
	"kit-input-group": "输入组：起末 addon 的字段框。",
	"kit-input-otp": "OTP 验证码：6 格单元格（输入填充）与带分隔线形态。",
	"kit-label": "标签：14 medium；required 红 *、disabled、invalid 形态。",
	"kit-description": "字段说明：12 muted。",
	"kit-field-error": "字段错误：12 danger（可显隐）。",
	"kit-error-message": "错误消息：12 danger 常显。",
	"kit-fieldset": "字段集：legend + 字段分组的纵向表单块。",
	"kit-form": "表单：Label / Input / 提交与回显。",
	"kit-checkbox": "复选框：16×16 圆角 6，选中白勾、半选白杠、invalid / 禁用。",
	"kit-checkbox-group": "复选框组：Label + 多项 + 说明。",
	"kit-radio-group": "单选组：16 圆，选中 accent + 白点。",
	"kit-select": "下拉选择：字段框触发器 + 自绘浮层（hover 灰、选中打勾）。",
	"kit-combo-box": "组合框：可输入过滤 + 下拉选择。",
	"kit-autocomplete": "自动补全：输入即出建议浮层。",
	"kit-slider": "滑杆：h 20 胶囊轨 + accent 填充（NSH 无拖拽，步进钮近似）。",
	"kit-switch": "开关：40×20 轨道、白滑块 22×16。",
	"kit-badge": "徽标：min 28 胶囊、颜色档、sm/lg、圆点与头像角标。",
	"kit-chip": "小标签：圆角 16，soft / solid 档、三档尺寸、可关闭。",
	"kit-tag-group": "标签组：可增删的 chip 集合。",
	"kit-table": "表格：primary（灰底白行）/ secondary（透明 + 分隔线）两档。",
	"kit-card": "卡片：白底圆角 24 + surface 影，标题 / 描述 / 内容 / 底部操作。",
	"kit-separator": "分隔线：横向 1px / 纵向自撑。",
	"kit-surface": "面板：default / secondary / tertiary 三档底色。",
	"kit-toolbar": "工具栏：图标钮 + 分隔线，attached 白卡与纵向档。",
	"kit-avatar": "头像：sm 32 / md 40 / lg 48，缩写 fallback 与 soft 色档。",
	"kit-avatar-group": "头像组：-8 重叠 + 2px 缝环、计数与网格档。",
	"kit-accordion": "折叠面板：default / surface 两档、多开、禁用、受控、自定义指示器、FAQ 布局。",
	"kit-breadcrumbs": "面包屑：14 medium 条目 + 分隔符、折叠形态。",
	"kit-disclosure": "折叠项：触发行 + p 8 正文。",
	"kit-disclosure-group": "折叠组：多条并列。",
	"kit-link": "链接：图标起末位、下划线形态。",
	"kit-pagination": "分页：32 胶囊页码、省略号、前后导航、三档尺寸。",
	"kit-tabs": "标签页：分段控件形态（灰轨白胶囊）与下划线档。",
	"kit-menu": "菜单：白卡条目（图标 / danger / 分隔线 / 勾选）。",
	"kit-dropdown": "下拉：触发钮 + 菜单浮层（带说明文字条目）。",
	"kit-alert": "提示条：白底无圆角，五档严重度 + 操作按钮。",
	"kit-meter": "仪表条：h 2 轨 + 五色档 + 三档尺寸。",
	"kit-progress-bar": "进度条：定值 / indeterminate / 颜色档。",
	"kit-progress-circle": "进度环：Canvas 弧线，20/28/36 尺寸 + 颜色档。",
	"kit-skeleton": "骨架屏：pulse 呼吸动画，条 / 圆 / 卡片形态。",
	"kit-spinner": "加载指示：16/24/32/40 旋转 + 颜色档。",
	"kit-modal": "模态：背景幕 + 白卡 24 圆角（nsh/base Dialog）。",
	"kit-drawer": "抽屉：四向停靠形态（静态预览框呈现）。",
	"kit-alert-dialog": "确认对话框：危险操作的双按钮确认。",
	"kit-popover": "气泡卡：锚定触发钮下方（自绘）。",
	"kit-tooltip": "工具提示：深底浅字小卡，方向形态。",
	"kit-toast": "轻提示：按钮触发、3 秒自动消失。",
	"kit-list-box": "列表框：白卡条目、单 / 多选、选中 accent-soft。",
	"kit-calendar": "日历：252 宽月网格、当月胶囊、选中 accent。",
	"kit-range-calendar": "区间日历：两端 accent、中段 default-soft。",
	"kit-date-field": "日期字段：字段框 + 日历图标。",
	"kit-date-picker": "日期选择：触发器 + 日历浮层。",
	"kit-date-range-picker": "区间选择：区间触发器 + 日历浮层。",
	"kit-time-field": "时间字段：字段框 + 时钟图标。",
	"kit-color-area": "色域：224 方形双色渐变 + 拇指。",
	"kit-color-field": "颜色字段：色块 + 十六进制值。",
	"kit-color-slider": "色带滑杆：渐变轨 + 白描边拇指。",
	"kit-color-swatch": "色板：32 圆（sm 16 / lg 36）。",
	"kit-color-swatch-picker": "色板选择：可选中打圈的色板组。",
	"kit-color-picker": "取色器：触发钮 + 浮层（色板 / 色域 / 色带）。",
	"kit-typography": "排版：Heading 1–4 / Title / Body 字阶。",
	"kit-kbd": "键帽：h 24 圆角 8 灰底，组合键与 light 档。",
	"kit-scroll-shadow": "滚动阴影：滚动区顶/底渐隐。",
	// ---- Kit Mobile 专属（其余 m- 条目回落到同名 kit- 描述） ----
	"m-link-button": "链接按钮：按钮形态的链接（移动端）。",
	"m-control-field": "控件字段：控件 + Label / Description 的包裹（移动端）。",
	"m-list-group": "列表组：分节标题 + 条目（移动端）。",
	"m-skeleton-group": "骨架组：多列同步呼吸的骨架卡（移动端）。",
	"m-dialog": "对话框：模态卡（移动端）。",
	"m-bottom-sheet": "底部面板：底部停靠的把手卡（静态形态）。",
	"m-text": "文本：字阶与 muted 档（移动端）。",
	"m-pressable-feedback": "按压反馈：按下整卡缩到 97%（移动端）。",
};

export interface ComponentDoc {
	/** h1 下面的一句话描述。 */
	description: string;
	/** 代码块的用法示例（单 tab「用法」）。 */
	sample: string;
	/** 覆盖该分类的默认导语（不属于三层的条目——组合复刻——用）。 */
	lead?: string;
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
		description:
			"按钮：onPress / hover / active / selected 四态 + 无障碍标签，内容是任意 TSX；外观由使用方给——示例 1:1 对照 HeroUI 的 Button 文档（色值取自其 v3 light 主题），同一颗 Button 搭出七档变体、三档尺寸与图标 / 加载 / 全宽 / 禁用态。",
		sample: `import { Button } from "nsh/base";

// nsh/base 只给行为与无障碍语义，外观由使用方给（示例区有七档变体的搭法）
<Button onPress={onPress} accessibilityLabel="保存" hoverStyle={{ opacity: 0.85 }}>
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

	// ---- 组合复刻（自绘，非仓库现成组件） ----
	accordion: {
		description:
			"折叠面板：nsh/base 没有现成组件——示例用 Button + If 自绘，1:1 对照 HeroUI 的 Accordion 文档（default / surface 两档、分隔线、多开、禁用、受控、自定义指示器、FAQ 布局）。",
		lead: "组合复刻：不是仓库现成组件——用层 1 / 层 2 的原语（View / Text / Button / If + 信号）拼出 HeroUI Accordion 文档的示例，色值取其 v3 light 主题。",
		sample: `// nsh/base 无现成 Accordion；画廊示例自绘复刻（src/demos.tsx 的 Accordion）
// 视觉对照 HeroUI Accordion 文档：heroui.com/en/docs/react/components/accordion`,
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

for (const [id, description] of Object.entries(KIT_DESCRIPTIONS)) {
	COMPONENTS[id] = {
		description,
		sample: KIT_SAMPLE,
		lead: id.startsWith("m-") ? KIT_MOBILE_LEAD : KIT_LEAD,
	};
}

export function pageFor(id: string, label: string, category = 0): DocPage {
	// Kit Mobile 的条目缺省回落到同名 kit- 桌面条目（同一颗组件）。
	const info = COMPONENTS[id] ?? COMPONENTS[id.replace(/^m-/, "kit-")];
	return {
		id,
		title: label,
		description: info?.description ?? label,
		sections: [],
		lead: info ? [{ kind: "text", text: info.lead ?? TIER_LEADS[category] ?? "" }] : [],
		code: info
			? { language: "tsx", tabs: [{ label: "用法", code: info.sample }] }
			: undefined,
	};
}
