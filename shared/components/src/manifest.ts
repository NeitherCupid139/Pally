// 组件清单：画廊据此渲染「我到底有哪些组件、各自在哪一层、原生有没有」。
//
// - layer 1：`nsh` 的 primitives（布局与绘制）
// - layer 2：`nsh/base` 的 unstyled 行为组件（无外观）
// - layer 3：本目录的苹果风格组件（原生优先）

export type Layer = 1 | 2 | 3

export interface Layer3Info {
  /** 层 3 的导出名。 */
  name: string
  /** 原生侧的注册名；没有则只有 TSX 兜底。 */
  nativeName?: string
  /** 一句话说明。 */
  description: string
}

export const layer3: Layer3Info[] = [
  { name: "Button", nativeName: "PallyButton", description: "主要 / 次要 / 幽灵 / 危险四种变体" },
  { name: "IconButton", description: "圆形图标按钮（图标由调用方给）" },
  { name: "Switch", nativeName: "PallySwitch", description: "开关，受控或自持状态" },
  { name: "Checkbox", description: "复选框，支持 indeterminate" },
  { name: "Radio", description: "单选项" },
  { name: "SegmentedControl", nativeName: "PallySegmentedControl", description: "分段选择器" },
  { name: "TextField", nativeName: "PallyTextField", description: "输入框，支持密码与回车提交" },
  { name: "ListRow", description: "设置列表的一行" },
  { name: "Badge", description: "状态 / 分类小标签" },
  { name: "Card", description: "分组容器" },
  { name: "Toast", description: "浮层提示条" },
  { name: "Sheet", description: "底部面板，行为来自 nsh/base" },
  { name: "Dialog", description: "居中对话框，行为来自 nsh/base" },
  { name: "TooltipBubble", description: "气泡本体，挂在元素的 tooltip 上" },
]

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
  "ContextMenu",
  "Tooltip",
  "Dialog",
  "AlertDialog",
  "NavStack",
  "TextView",
  "SelectionArea",
  "SafeAreaView",
  "KeyboardAvoidingView",
]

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
]
