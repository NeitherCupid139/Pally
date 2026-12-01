// 组件分类：三来源模型。
//
// 一个组件**只能**来自三种地方之一，画廊按此分组：
//   1. `nsh`        — NSH 原语（`nsh` 包）：只有布局与绘制，无行为无外观
//   2. `nsh/base`   — NSH Base UI：有行为与无障碍，**无外观**
//   3. `host`       — 宿主原生：各平台自己的 UI 框架画的平台控件
//
// `layer3` 是本项目的封装层（`shared/components`）：它不是第四种来源，
// 而是「优先用 host，否则用 1 + 2 拼一个近似」的分流器。每个 layer3 组件
// 必须声明它属于上面哪一类（`source`），画廊据此标注。

/** 真实来源。 */
export type Source = "nsgo" | "base" | "host";

export interface SourceInfo {
  id: Source;
  name: string;
  /** 从哪来：包名或宿主。 */
  from: string;
  /** 负责什么。 */
  does: string;
  /** 不负责什么。 */
  doesNot: string;
  /** 换平台时会怎样。 */
  portability: string;
}

export const sources: SourceInfo[] = [
	{
		id: "nsgo",
		name: "NSH 原语",
		from: "`nsh` 包",
		does: "布局（Taffy flex/grid）与绘制（文本、Canvas、图片）",
		doesNot: "行为、无障碍、外观主题",
		portability: "七端都有，跨平台完全一致（由 nsh 自己实现）",
	},
	{
		id: "base",
		name: "NSH Base UI",
		from: "`nsh/base` 包",
		does: "交互行为与无障碍（按压、键盘、焦点、菜单定位、Escape、读屏语义）",
		doesNot: "颜色、圆角、材质、尺寸——即「长得像什么」",
		portability: "七端都有；行为一致，外观由调用方给",
	},
	{
		id: "host",
		name: "宿主原生",
		from: "apps/desktop（AppKit）· apps/mobile（UIKit）",
		does: "苹果平台上**真正的系统控件**：材质、动效、无障碍、辅助功能设置全部跟随系统",
		doesNot: "非苹果平台（不注册 → 模块回落根层）",
		portability: "**只有注册了它的宿主才有**。macOS / iOS 有；Windows / Linux 没有",
	},
];

// ---------------------------------------------------------------------------
// 第 3 类：宿主原生组件（真源在各宿主壳）
// ---------------------------------------------------------------------------
//
// `registeredBy` 说明哪个宿主注册它。`registry` 是这个组件在
// `PallyComponentsCapability` 探针里上报的名字——空字符串表示**宿主注册了
// 组件、但探针不报名字**，画廊无法从模块侧探测到它是否存在。
export interface HostComponent {
	name: string;
	/** 原生实现的类。 */
	native: string;
	/** 哪个宿主实现它。 */
	implementedBy: string;
	/** 在探针里上报的名字；`null` = 探针不报（无法探测）。 */
	registry: string | null;
	description: string;
}

export const hostComponents: HostComponent[] = [
	{
		name: "GlassSurface",
		native: "NSGlassEffectView（macOS 26+）/ NSVisualEffectView（更老）· UIVisualEffectView（iOS）",
		implementedBy: "apps/desktop/src/chrome.rs · apps/mobile/Pally/PallyGlassComponents.swift",
		registry: "PallyGlassSurface",
		description: "液态玻璃材质底",
	},
	{
		name: "GlassButton",
		native: "NSButton + NSBezelStyleGlass（macOS 26+）· UIButton.Configuration（iOS 26+）",
		implementedBy: "apps/desktop/src/glass.rs · apps/mobile/Pally/PallyGlassComponents.swift",
		registry: "PallyGlassButton",
		description: "系统液态玻璃按钮",
	},
	{
		name: "GlassSegmentedControl",
		native: "NSSegmentedControl · UISegmentedControl",
		implementedBy: "apps/desktop/src/chrome.rs · apps/mobile/Pally/PallyGlassComponents.swift",
		registry: "PallyGlassSegmented",
		description: "系统分段控件",
	},
	{
		name: "GlassSearchField",
		native: "NSSearchField · UISearchTextField",
		implementedBy: "apps/desktop/src/chrome.rs · apps/mobile/Pally/PallyGlassComponents.swift",
		registry: "PallySearchField",
		description: "系统搜索框",
	},
	{
		name: "GlassSidebar",
		native: "NSVisualEffectView + NSVisualEffectMaterial::Sidebar",
		implementedBy: "apps/desktop/src/chrome.rs（**仅 macOS**）",
		registry: "PallySidebar",
		description: "系统侧栏材质（iOS 无侧栏，不注册）",
	},
	{
		name: "NativeSwitch",
		native: "NSSwitch",
		implementedBy: "apps/desktop/src/glass.rs（**仅 macOS**）",
		registry: null,
		description:
			"系统开关。**注册了但探针不报名字**：模块的 BarSwitch 复用玻璃探针判断，所以在 macOS 上会走原生；但它不在 PallyComponentsCapability 的名单里",
	},
	{
		name: "ProminentGlassButton",
		native: "NSGlassEffectView + controlAccentColor（macOS）· UIButton.Configuration.prominentGlass（iOS 26+）",
		implementedBy: "apps/desktop/src/glass.rs · apps/mobile/Pally/ProminentGlassButtonComponent.swift",
		registry: "PallyProminentGlassButton",
		description: "强调色 prominent 玻璃按钮（composer 发送键）",
	},
];

// ---------------------------------------------------------------------------
// 第 1 类：NSH 原语
// ---------------------------------------------------------------------------

export interface PrimitiveComponent {
	name: string;
	description: string;
}

export const primitives: PrimitiveComponent[] = [
	{ name: "View", description: "flex / grid 布局容器（Taffy）" },
	{ name: "Text", description: "文本与嵌套 span；系统字体与换行" },
	{ name: "Scroll", description: "滚动容器（原生滚动视图）" },
	{ name: "Input", description: "原生文本输入（单行 / `multiline`）" },
	{ name: "Image", description: "图片，按屏幕像素比选资源" },
	{ name: "List", description: "虚拟化列表（大列表用）" },
	{ name: "Canvas", description: "2D 绘制（`Path2D`、渐变、文本）" },
	{ name: "Overlay", description: "在根视图上分层，脱离父级裁剪" },
	{ name: "WebView", description: "内嵌网页（受 `webview` 能力门控）" },
	{ name: "Video", description: "视频播放（系统播放器）" },
];

// ---------------------------------------------------------------------------
// 第 2 类：nsh/base（有行为、无外观）
// ---------------------------------------------------------------------------

export interface BaseComponent {
	name: string;
	description: string;
}

export const baseComponents: BaseComponent[] = [
	{ name: "Button", description: "按压目标：按下 / 松开 / 禁用 / 选中，读屏角色" },
	{ name: "Checkbox", description: "勾选（含 indeterminate）" },
	{ name: "Radio", description: "单选按钮" },
	{ name: "RadioGroup", description: "单选组（读屏作为一组）" },
	{ name: "Switch", description: "开关：轨道 + 滑块，值由调用方持有" },
	{ name: "Tabs", description: "标签列表容器" },
	{ name: "Tab", description: "单个标签（选中态、键盘）" },
	{ name: "Sheet", description: "边缘滑入面板 + 遮罩" },
	{ name: "Popover", description: "锚定浮层：定位、外部关闭、Escape" },
	{ name: "Menu", description: "菜单：桌面弹层 / 触屏变 sheet" },
	{ name: "MenuItem", description: "菜单项" },
	{ name: "MenuSeparator", description: "菜单分隔线" },
	{ name: "Submenu", description: "子菜单（桌面级联 / 触屏返回行）" },
	{ name: "ContextMenu", description: "右键或长按菜单" },
	{ name: "Tooltip", description: "悬停提示（指针停留后出现）" },
	{ name: "Dialog", description: "模态面（独立原生窗口层）" },
	{ name: "AlertDialog", description: "**系统**警告框（UIAlertController / AlertDialog）" },
	{ name: "NavStack", description: "导航栈（iOS 为原生 UINavigationController）" },
	{ name: "NavPage", description: "导航栈中的一页" },
	{ name: "TextView", description: "Markdown / HTML 文档渲染" },
	{ name: "SelectionArea", description: "跨文本的选择与复制" },
	{ name: "SafeAreaView", description: "按安全区加内边距" },
	{ name: "KeyboardAvoidingView", description: "避让软件键盘" },
	{ name: "Keyboard", description: "收起键盘" },
	{ name: "safeArea", description: "安全区尺寸（响应式）" },
	{ name: "keyboardFrame", description: "键盘高度与动画时长（响应式）" },
];

// ---------------------------------------------------------------------------
// 本项目的封装层（Layer 3）：分流器
// ---------------------------------------------------------------------------
//
// `source` 说明它在有宿主原生时用哪一类；没有时回落 `1 + 2` 拼的近似。
export interface Layer3Component {
	name: string;
	/** 有原生实现时属于哪一类。 */
	source: Source;
	/** 宿主原生注册名；`null` = 没有原生实现。 */
	nativeName: string | null;
	/** 回落时由哪些 base 组件承担行为；空数组 = 纯原语拼装。 */
	fallbackBase: string[];
	description: string;
}

export const layer3: Layer3Component[] = [
	{
		name: "GlassSurface",
		source: "host",
		nativeName: "PallyGlassSurface",
		fallbackBase: [],
		description: "玻璃材质底：原生材质 / TSX 渐变+模糊近似",
	},
	{
		name: "GlassButton",
		source: "host",
		nativeName: "PallyGlassButton",
		fallbackBase: [],
		description: "系统液态玻璃按钮 / TSX 近似",
	},
	{
		name: "GlassSegmentedControl",
		source: "host",
		nativeName: "PallyGlassSegmented",
		fallbackBase: ["Tabs", "Tab"],
		description: "系统分段控件 / Tabs 拼装",
	},
	{
		name: "GlassSearchField",
		source: "host",
		nativeName: "PallySearchField",
		fallbackBase: [],
		description: "系统搜索框 / Input + 玻璃底",
	},
	{
		name: "GlassSidebar",
		source: "host",
		nativeName: "PallySidebar",
		fallbackBase: [],
		description: "系统侧栏材质 / 半透明填充 + 分隔线",
	},
	{
		name: "GlassPanel",
		source: "host",
		nativeName: null,
		fallbackBase: [],
		description: "玻璃容器（内部只用 GlassSurface）",
	},
	{
		name: "GlassBar",
		source: "host",
		nativeName: null,
		fallbackBase: [],
		description: "悬浮玻璃条（内部只用 GlassSurface）",
	},
	{
		name: "Toolbar",
		source: "host",
		nativeName: null,
		fallbackBase: [],
		description: "工具栏展示面（红绿灯留白 + 玻璃底）",
	},
	{
		name: "GlassPopover",
		source: "base",
		nativeName: null,
		fallbackBase: ["Popover"],
		description: "玻璃浮层：行为全由 Popover 给，这里只加外观",
	},
	{
		name: "GlassMenu",
		source: "base",
		nativeName: null,
		fallbackBase: ["Menu", "MenuItem"],
		description: "玻璃菜单：行为全由 Menu 给，这里只加外观",
	},
	{
		name: "GlassSheet",
		source: "base",
		nativeName: null,
		fallbackBase: ["Sheet"],
		description: "玻璃底部面板：行为全由 Sheet 给，这里只加外观",
	},
	{
		name: "ToolbarSpacer",
		source: "nsgo",
		nativeName: null,
		fallbackBase: [],
		description: "工具栏右侧推位（一个 View）",
	},
	{
		name: "TrafficLightInset",
		source: "nsgo",
		nativeName: null,
		fallbackBase: [],
		description: "红绿灯占位（一个 View）",
	},
];

/** 按来源分组 layer3（画廊左栏用）。 */
export function layer3BySource(source: Source): Layer3Component[] {
	return layer3.filter((item) => item.source === source);
}

// ---------------------------------------------------------------------------
// 画廊直接用的常量（避免 App.tsx 里写死一遍）
// ---------------------------------------------------------------------------

/** 来源 → 强调色。 */
export const TONE: Record<Source, string> = {
	host: "#0A84FF",
	base: "#7B4FE0",
	nsgo: "#0E8A63",
};

/** 来源 → 中文短名。 */
export const SOURCE_LABEL: Record<Source, string> = {
	host: "宿主原生",
	base: "NSH Base UI",
	nsgo: "NSGo 原语",
};
