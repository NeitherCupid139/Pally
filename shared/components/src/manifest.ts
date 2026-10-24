// 组件清单：画廊据此渲染「有哪些玻璃外壳组件、各自原生有没有」。
//
// - layer 1：`nsh` primitives（布局与绘制）
// - layer 2：`nsh/base` 的 unstyled 行为组件（无外观）
// - layer 3：本目录的液态玻璃外壳（原生优先）

export type Layer = 1 | 2 | 3;

export interface Layer3Info {
	name: string;
	/** 原生侧的注册名；没有则只有 TSX 兜底（或内部复用 GlassSurface）。 */
	nativeName?: string;
	description: string;
}

export const layer3: Layer3Info[] = [
	{
		name: "GlassSurface",
		nativeName: "PallyGlassSurface",
		description: "玻璃材质底（铺在内容后面）",
	},
	{
		name: "GlassButton",
		nativeName: "PallyGlassButton",
		description: "系统液态玻璃按钮（regular / clear / prominent）",
	},
	{
		name: "GlassSegmentedControl",
		nativeName: "PallyGlassSegmented",
		description: "玻璃分段控件",
	},
	{
		name: "GlassSearchField",
		nativeName: "PallySearchField",
		description: "玻璃搜索框",
	},
	{
		name: "GlassSidebar",
		nativeName: "PallySidebar",
		description: "侧栏（macOS 用 NSVisualEffectView 的 sidebar 材质）",
	},
	{ name: "GlassPanel", description: "玻璃容器（内部复用 GlassSurface）" },
	{ name: "GlassBar", description: "悬浮玻璃条（顶部 / 底部 / 浮动动作条）" },
	{ name: "Toolbar", description: "统一工具栏：红绿灯留白 + 玻璃底" },
	{
		name: "GlassPopover",
		description: "玻璃浮层（行为来自 nsh/base Popover）",
	},
	{ name: "GlassMenu", description: "玻璃菜单（行为来自 nsh/base Menu）" },
	{
		name: "GlassSheet",
		description: "玻璃底部面板（行为来自 nsh/base Sheet）",
	},
	{ name: "ToolbarSpacer", description: "工具栏右侧推位" },
	{ name: "TrafficLightInset", description: "红绿灯占位" },
];

/** 层 2：`nsh/base` 的 unstyled 行为组件。 */
export const layer2: string[] = [
	"Button",
	"Checkbox",
	"Radio",
	"RadioGroup",
	"Switch",
	"Tabs",
	"Tab",
	"Sheet",
	"Popover",
	"Menu",
	"MenuBar",
	"ContextMenu",
	"Tooltip",
	"Dialog",
	"AlertDialog",
	"NavStack",
	"TextView",
	"SelectionArea",
	"SafeAreaView",
	"KeyboardAvoidingView",
];

/** 层 1：`nsh` 的 primitives。 */
export const layer1: string[] = [
	"View",
	"Text",
	"Scroll",
	"Input",
	"Image",
	"List",
	"Canvas",
	"Overlay",
	"WebView",
	"Video",
];
