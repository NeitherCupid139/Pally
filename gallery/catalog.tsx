// [INPUT]: 依赖 ./demos-basic、./demos-form、./demos-nav、./demos-overlay 的演示组件
// [OUTPUT]: 导出 CatalogEntry 类型、CATEGORIES 与 CATALOG 组件目录
// [POS]: 画廊的数据层。条目顺序与 coss 组件文档一致；旧 Sidebar 与 SidebarUserMenu 已移除，侧栏统一由 Sidebar 条目承载。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
import type { JSX } from "nsgo";
import {
  AccordionDemo,
  AlertDemo,
  AvatarDemo,
  BadgeDemo,
  ButtonDemo,
  CalendarDemo,
  CardDemo,
  CheckboxDemo,
  CheckboxGroupDemo,
  CollapsibleDemo,
  ComboboxDemo,
  CommandDemo,
  ComposerDemo,
  ContextMenuDemo,
  DatePickerDemo,
  DialogDemo,
  DrawerDemo,
  EmptyDemo,
  FieldDemo,
  FieldsetDemo,
  FormDemo,
  FrameDemo,
  GroupDemo,
  InputDemo,
  KbdDemo,
  LabelDemo,
  MenuDemo,
  MeterDemo,
  NumberFieldDemo,
  OtpFieldDemo,
  PaginationDemo,
  PopoverDemo,
  PreviewCardDemo,
  ProgressDemo,
  RadioGroupDemo,
  ScrollAreaDemo,
  SelectDemo,
  SeparatorDemo,
  SheetDemo,
  SkeletonDemo,
  SliderDemo,
  SpinnerDemo,
  SwitchDemo,
  TableDemo,
  TabsDemo,
  TextareaDemo,
  ToastDemo,
  ToggleDemo,
  ToggleGroupDemo,
  ToolbarDemo,
  TooltipDemo,
  BreadcrumbDemo,
  AlertDialogDemo,
  AutocompleteDemo,
  InputGroupDemo,
  SidebarDemo,
  ThinkingReasoningDemo,
  TodoListDemo,
  ToolCallDemo,
  CodeBlockDemo,
  DiffBlockDemo,
  CitationDemo,
  ContextMeterDemo,
  MessageActionsDemo,
  ApprovalCardDemo,
} from "./demos-all";

export type CategoryId = "basic" | "form" | "nav" | "overlay" | "ai";

export const CATEGORIES: { id: CategoryId | "all"; label: string }[] = [
  { id: "all", label: "全部" },
  { id: "basic", label: "基础" },
  { id: "form", label: "表单" },
  { id: "nav", label: "导航与展示" },
  { id: "overlay", label: "浮层" },
  { id: "ai", label: "AI 对话" },
];

export interface CatalogEntry {
  id: string;
  name: string;
  zh: string;
  cat: CategoryId;
  blurb: string;
  props: [name: string, type: string, def: string][];
  usage: string;
  Demo: (props: Record<string, unknown>) => JSX.Element;
  blocks?: [string, string][];
}

function e(
  id: string,
  name: string,
  zh: string,
  cat: CategoryId,
  blurb: string,
  props: [string, string, string][],
  usage: string,
  Demo: (props: Record<string, unknown>) => JSX.Element,
  blocks?: [string, string][],
): CatalogEntry {
  return { id, name, zh, cat, blurb, props, usage, Demo, blocks };
}

export const CATALOG: CatalogEntry[] = [
  e("button", "Button", "按钮", "basic", "点击动作的默认入口，七种变体与五档尺寸，加载时保持宽度以 Spinner 覆盖。", [["variant", "default | secondary | outline | ghost | link | destructive…", "default"], ["size", "xs | sm | default | lg | xl | icon…", "default"], ["loading", "boolean", "false"], ["disabled", "boolean", "false"]], "<Button onPress={save}>保存</Button>", ButtonDemo, [
    ["按压缩放", "按下瞬间整钮 active:scale-95 缩至 95%，transition-all 150ms 双向过渡，松开回弹；disabled 与 loading 时 pointer-events-none 截止，不缩放也不触发 onPress。"],
    ["悬停反馈", "悬停底色在变体表里逐项写死：default/destructive/secondary 转 90% 底色，outline 转 accent/50，ghost 转 accent，link 加下划线；按下态多数与悬停同色，仅 secondary 加深到 80%；颜色同走 150ms 过渡。"],
    ["按下阴影", "pressedStyle 把 default/destructive 的顶部白色内高光换成黑色内阴影，outline 明暗各一式（暗色留顶部高光、亮色归零），松开恢复基础投影。"],
    ["加载覆盖", "loading 时内容层 opacity-0 保持钮宽不变，Spinner 绝对定位覆盖整钮居中旋转，宽度不跳动，并拦截点击。"],
    ["焦点环", "focus-visible 显示 2px ring，offset 与背景同色，明暗自动跟随；键盘导航到钮时可见按钮轮廓。"],
  ]),
  e("badge", "Badge", "徽章", "basic", "状态小标：主色、语义色与描边轮廓，信息/成功/警告/错误四语义。", [["variant", "default | secondary | outline | success | warning | error | info", "default"], ["size", "sm | default | lg", "default"]], "<Badge variant=\"success\">已发布</Badge>", BadgeDemo, [
    ["圆角形态", "全圆角 pill：根部 rounded-full 拉满，sm 档同形不回落小圆角；高度三档 sm 16px、default 18px、lg 22px，宽度由内边距与文字撑开。"],
    ["语义配色", "八变体两套底色逻辑：default/destructive/secondary 实底，error/info/success/warning 用 8% 语义底加语义文字（暗色升至 16%），outline 描边加输入面底；文字色逐变体写死。"],
    ["可点形态", "给了 onPress 才变按钮：role=button、光标手型、悬停按变体压暗（实底变体转 90%、outline 转 accent，语义浅底变体不设悬停），并带 focus-visible 焦点环；无 onPress 时纯展示。"],
    ["内容排布", "字符串自动包 Text 按变体与尺寸档上色，图文间距 gap-1；元素子内容原样透传，图标尺寸与透明度由调用方给。"],
    ["尺寸档位", "sm 高 16px 字 10px、default 高 18px 字 12px、lg 高 22px 字 14px，内边距随档 3px/5px；min-width 与高相等，短文本如数字也成圆点形。"],
  ]),
  e("avatar", "Avatar", "头像", "basic", "人像位：图片优先，缺失时回落首字母。组叠放自动负边距重叠。", [["src", "string", "—"], ["name/fallback", "string", "—"], ["size", "number(px)", "32"]], "<Avatar name=\"Casey\" />", AvatarDemo),
  e("separator", "Separator", "分隔线", "basic", "横向占满宽、纵向拉满高的 hairline。", [["orientation", "horizontal | vertical", "horizontal"]], "<Separator />", SeparatorDemo),
  e("skeleton", "Skeleton", "骨架屏", "basic", "加载占位，muted 底 2s 呼吸循环，phase 换算延迟错峰成波浪。", [["class", "string(TW)", "—"], ["phase", "number (0..1)", "0"]], "<Skeleton class=\"h-4 w-32\" />", SkeletonDemo),
  e("spinner", "Spinner", "加载指示", "basic", "线性旋转加载图标，支持 arc/ring 双变体。", [["size", "number(px)", "16"], ["variant", "arc | ring", "arc"]], "<Spinner variant=\"ring\" />", SpinnerDemo),
  e("kbd", "Kbd", "快捷键帽", "basic", "键盘按键外观，用于快捷键提示。", [["children", "string", "—"]], "<Kbd>⌘K</Kbd>", KbdDemo),
  e("label", "Label", "表单标签", "basic", "14px 中等字重标签，与输入成组。", [["children", "string", "—"]], "<Label>用户名</Label>", LabelDemo),
  e("input", "Input", "输入框", "basic", "单行输入：边框底色、聚焦环、无效态红边。", [["size", "sm | default | lg", "default"], ["invalid", "boolean", "false"], ["value/onChange", "string / (t)=>void", "—"]], "<Input placeholder=\"名称\" />", InputDemo),
  e("textarea", "Textarea", "多行输入", "basic", "最小高度 70px 的多行文本域。", [["size", "sm | default | lg", "default"], ["rows", "number", "auto"]], "<Textarea placeholder=\"备注\" />", TextareaDemo),
  e("card", "Card", "卡片", "basic", "圆角 16px 描边容器，页眉/主体/页脚分区。", [["variant", "Card/CardFrame", "Card"]], "<Card><CardPanel>…</CardPanel></Card>", CardDemo),
  e("alert", "Alert", "提示条", "basic", "行内提示：图标语义色，标题+描述+动作靠右。", [["variant", "default | success | warning | error | info", "default"]], "<Alert variant=\"success\">…</Alert>", AlertDemo),
  e("empty", "Empty", "空状态", "basic", "空态容器：图标媒体、标题、描述与动作位。", [["variant(媒体)", "default | icon", "default"]], "<Empty><EmptyTitle>暂无</EmptyTitle></Empty>", EmptyDemo),
  e("frame", "Frame", "框中框", "basic", "muted 衬底内衬白面面板的双层容器。", [["—", "—", "—"]], "<Frame><FramePanel>…</FramePanel></Frame>", FrameDemo),
  e("group", "Group", "控件组", "basic", "同排相邻控件去角边贴合为一段，首尾各留外圆角。", [["orientation", "horizontal | vertical", "horizontal"]], "<Group><Button/>…</Group>", GroupDemo),

  e("checkbox", "Checkbox", "复选框", "form", "16px 方框，选中主色白勾，不确定态横杠。", [["checked", "boolean | indeterminate", "false"], ["invalid", "boolean", "false"]], "<Checkbox checked={v()} onChange={set} />", CheckboxDemo),
  e("checkbox-group", "CheckboxGroup", "复选组", "form", "纵向排列的一组复选框容器。", [["class", "string(TW)", "—"]], "<CheckboxGroup>…</CheckboxGroup>", CheckboxGroupDemo),
  e("radio-group", "RadioGroup", "单选组", "form", "互斥单选：组管当前值，项含圆点与可选标签。", [["value/onChange", "string", "—"]], "<RadioGroup><Radio value=\"a\" label=\"A\" /></RadioGroup>", RadioGroupDemo),
  e("switch", "Switch", "开关", "form", "36×18 轨道开关，info 蓝底、椭圆拇指滑动切换。", [["checked/onChange", "boolean", "false"]], "<Switch checked={v()} onChange={set} />", SwitchDemo),
  e("slider", "Slider", "滑杆", "form", "单值或区间滑杆：8px 底轨、info 蓝已选段与实色纯白 26×18 拇指。", [["value", "number | [n,n]", "0"], ["min/max/step", "number", "0/100/1"]], "<Slider value={v()} onChange={set} />", SliderDemo),
  e("select", "Select", "选择器", "form", "下拉单选：输入框触发器 + 勾选弹出列表，可搜索。", [["items", "{value,title}[]", "[]"], ["value/onChange", "string|null", "—"], ["searchable", "boolean", "false"]], "<Select items={items} value={v()} />", SelectDemo),
  e("combobox", "Combobox", "组合框", "form", "可搜索下拉，支持单选与多选。", [["multiple", "boolean", "false"], ["value/onChange", "string[]", "[]"]], "<Combobox items={items} multiple />", ComboboxDemo),
  e("autocomplete", "Autocomplete", "自动补全", "form", "自由输入加建议，查询与选中双回调。", [["onQueryChange/onValueChange", "(t)=>void", "—"]], "<Autocomplete items={items} />", AutocompleteDemo),
  e("composer", "Composer", "对话输入", "form", "20px 圆角阴影输入卡片：无聚焦环多行输入、左侧附件圆钮与模式下拉、右侧模型下拉与圆形发送钮，与首页 Mavis 同源。", [["value/onChange", "string", "\"\""], ["onSend", "()=>void", "—"], ["mode/onModeChange", "string", "\"auto\""], ["model/onModelChange", "string", "\"M3.1-Flash\""], ["showScrollButton", "boolean", "false"], ["hint", "string", "—"]], "<Composer value={v()} onChange={set} onSend={send} />", ComposerDemo),
  e("number-field", "NumberField", "数字框", "form", "减/值/加同行成框，值居中并钳制范围。", [["min/max/step", "number", "—/—/1"], ["value/onChange", "number|null", "—"]], "<NumberField min={0} max={10} />", NumberFieldDemo),
  e("otp-field", "OTPField", "验证码", "form", "分格验证码输入，逐格弹入；填满触发完成回调。", [["length", "number", "6"], ["masked", "boolean", "false"]], "<OTPField length={6} onComplete={…} />", OtpFieldDemo),
  e("field", "Field", "字段", "form", "标签-控件-说明-错误的纵向字段骨架，含无效态。", [["disabled", "boolean", "false"]], "<Field><FieldLabel>邮箱</FieldLabel>…</Field>", FieldDemo),
  e("fieldset", "Fieldset", "字段组", "form", "字段分组容器与 Legend 标题。", [["—", "—", "—"]], "<Fieldset><FieldsetLegend>套餐</FieldsetLegend>…</Fieldset>", FieldsetDemo),
  e("form", "Form", "表单", "form", "字段的容器，提交动作由调用方接管。", [["onSubmit", "()=>void", "—"]], "<Form>…</Form>", FormDemo),
  e("input-group", "InputGroup", "输入组合", "form", "边框在外框、前后附加件贴边的输入组合。", [["align(附加件)", "inline-start | inline-end | block-start | block-end", "inline-start"]], "<InputGroup><InputGroupInput /></InputGroup>", InputGroupDemo),

  e("tabs", "Tabs", "标签页", "nav", "胶囊轨道或纯文字两种形态，组管当前值。", [["variant", "default | text", "default"], ["size", "sm | default | lg", "default"]], "<Tabs><TabsList><TabsTab value=\"a\">A</TabsTab></TabsList></Tabs>", TabsDemo),
  e("breadcrumb", "Breadcrumb", "面包屑", "nav", "路径导航：链接、当前页、分隔箭头与省略位。", [["—", "—", "—"]], "<Breadcrumb><BreadcrumbList>…</BreadcrumbList></Breadcrumb>", BreadcrumbDemo),
  e("pagination", "Pagination", "分页", "nav", "页码导航，上/下页 + 省略收拢。", [["page/totalPages", "number", "1"], ["onChange", "(page)=>void", "—"]], "<PaginationNav page={p()} totalPages={12} />", PaginationDemo),
  e("table", "Table", "表格", "nav", "外框描边圆角、表头灰底、页脚汇总，横向可滚。", [["variant", "default | card", "default"]], "<Table><TableHeader>…</TableHeader></Table>", TableDemo),
  e("scroll-area", "ScrollArea", "滚动区", "nav", "原生滚动面加细滚动条，内容防溢出。", [["horizontal", "boolean", "false"]], "<ScrollArea>…</ScrollArea>", ScrollAreaDemo),
  e("accordion", "Accordion", "手风琴", "nav", "逐项展开/收起，触发行箭头旋转。", [["multiple", "boolean", "false"], ["value/onChange", "string[]", "[]"]], "<Accordion><AccordionItem value=\"a\">…</AccordionItem></Accordion>", AccordionDemo),
  e("collapsible", "Collapsible", "折叠面板", "nav", "单一开关的展开容器。", [["open/onOpenChange", "boolean", "false"]], "<Collapsible>…</Collapsible>", CollapsibleDemo),
  e("toolbar", "Toolbar", "工具栏", "nav", "白面描边工具条：组排控件 + 竖线分隔。", [["—", "—", "—"]], "<Toolbar><ToolbarGroup>…</ToolbarGroup></Toolbar>", ToolbarDemo),
  e("toggle", "Toggle", "双态钮", "nav", "按下填 input 色的双态按钮。", [["pressed/onPressedChange", "boolean", "false"], ["size", "sm | default | lg", "default"]], "<Toggle pressed={v()} icon=\"star\" />", ToggleDemo),
  e("toggle-group", "ToggleGroup", "切换组", "nav", "成组双态钮，单选或多选。", [["multiple", "boolean", "false"], ["value/onChange", "string[]", "[]"]], "<ToggleGroup><ToggleGroupItem value=\"a\" /></ToggleGroup>", ToggleGroupDemo),
  e("meter", "Meter", "计量条", "nav", "已知范围内的量度，8px 轨道。", [["value/min/max", "number", "0/0/100"]], "<Meter value={72} max={100} />", MeterDemo),
  e("progress", "Progress", "进度条", "nav", "任务进度，6px 圆角轨道。", [["value", "number", "0"], ["indeterminate", "boolean", "false"]], "<Progress value={45} />", ProgressDemo),
  e("calendar", "Calendar", "日历", "nav", "36px 日格，选中主色底，支持范围选。", [["value/onChange", "string | [string,string]", "—"], ["range", "boolean", "false"]], "<Calendar value={v()} onChange={set} />", CalendarDemo),
  e("date-picker", "DatePicker", "日期选择", "nav", "输入框形态触发的日历弹出选择，可清除。", [["value/onChange", "string|[string,string]", "—"], ["cleanable", "boolean", "false"]], "<DatePicker value={v()} />", DatePickerDemo),

  e("dialog", "Dialog", "对话框", "overlay", "模态框：白面大圆角、右上关闭钮、页脚 muted 底条。", [["open/onOpenChange", "boolean", "false"], ["showCloseButton", "boolean", "true"]], "<Dialog><DialogPopup>…</DialogPopup></Dialog>", DialogDemo),
  e("alert-dialog", "AlertDialog", "确认框", "overlay", "危险确认：无关闭钮，取消关窗、确认由调用方处理。", [["open/onOpenChange", "boolean", "false"]], "<AlertDialog><AlertDialogPopup>…</AlertDialogPopup></AlertDialog>", AlertDialogDemo),
  e("drawer", "Drawer", "底部抽屉", "overlay", "贴底面板：顶部抓手条，白面圆角。", [["open/onOpenChange", "boolean", "false"], ["showBar", "boolean", "true"]], "<Drawer><DrawerPopup>…</DrawerPopup></Drawer>", DrawerDemo),
  e("sheet", "Sheet", "侧滑面板", "overlay", "四边贴边面板，支持 inset 留白变体。", [["side", "right | left | top | bottom", "right"], ["inset", "boolean", "false"]], "<Sheet><SheetPopup side=\"right\">…</SheetPopup></Sheet>", SheetDemo),
  e("popover", "Popover", "气泡卡", "overlay", "锚定浮层卡，内边距 16px。", [["placement", "top | bottom | left | right", "bottom"]], "<Popover trigger={<ButtonFace/>}>…</Popover>", PopoverDemo),
  e("tooltip", "Tooltip", "提示", "overlay", "悬停小提示，白面描边小字。", [["placement", "top | bottom | left | right", "top"], ["delay", "number(ms)", "300"]], "<Tooltip content=\"提示\" trigger={…} />", TooltipDemo),
  e("preview-card", "PreviewCard", "悬停预览卡", "overlay", "悬停 400ms 打开的资料卡。", [["openDelay/closeDelay", "number(ms)", "400/200"]], "<PreviewCard trigger={…}>…</PreviewCard>", PreviewCardDemo),
  e("menu", "Menu", "下拉菜单", "overlay", "白面小圆角菜单：组、勾选、单选、危险项俱全。", [["placement", "top | bottom | left | right", "bottom"]], "<Menu trigger={<ButtonFace/>}>…</Menu>", MenuDemo),
  e("context-menu", "ContextMenu", "右键菜单", "overlay", "右键唤出的上下文动作菜单，与 Menu 共行形态。", [["disabled", "boolean", "false"]], "<ContextMenu trigger={…}>…</ContextMenu>", ContextMenuDemo),
  e("command", "Command", "命令面板", "overlay", "⌘K 命令面板：搜索行、分组列表、底部按键提示。", [["items", "CommandEntryItem[]", "[]"], ["onSelect", "(id)=>void", "—"]], "<CommandDialog items={items} />", CommandDemo),
  e("toast", "Toast", "通知", "overlay", "右下角通知栈：语义图标、标题、描述与动作钮；相同内容原地刷新不排队。", [["id", "string", "内容派生"], ["type", "plain | info | success | warning | error", "plain"], ["position", "ToastPosition", "bottom-right"]], "toastManager.success(\"已保存\")", ToastDemo),
  e("sidebar", "Sidebar", "侧栏", "overlay", "260px 应用侧栏：顶部搜索与收起钮、固定主操作行、分组滚动列表（图标/圆点/头像前导）与底部用户区；整栏可收到 0 宽。", [["open", "boolean", "true"], ["width", "number(px)", "260"], ["onSearch/onCollapse", "()=>void", "—"], ["primary/groups", "SidebarItem[] / SidebarGroup[]", "—"], ["footer", "{name, avatarSrc, unread, onBell}", "—"]], "<Sidebar open={open()} groups={groups} footer={{ name: \"强风吹拂\" }} />", SidebarDemo, [
    ["结构", "入口 components/ui/sidebar.tsx。顶行头槽位放标题或搜索框，右侧常驻搜索与收起双钮；头下可选固定主操作行（如新建任务）；主体为分组滚动列表，分组标题可省且可传 onLabelPress + expanded 做折叠（标题左显箭头），行前导支持 kubai 图标、空心圆点与头像图；底部可选用户区含头像、名称与带红点的通知钮。"],
    ["折叠与动效", "open=false 时整栏宽度 200ms smooth-out 收至 0 且去右边框，由调用方在顶栏或内容区提供展开钮；行悬停/选中取 sidebar-accent 底，选中文字加中等字重。"],
    ["主题与复用", "底色/描边/文字取 theme.yaml 的 sidebar 令牌，明暗随全局 colorScheme 切换；Mavis 首页、画廊 Sidebar 演示与画廊页面共用同一组件源，改动一处全局同步。"],
  ]),

  e("thinking-reasoning", "ThinkingReasoning", "思考推理", "ai", "live 逐条切换 + 闪烁呼吸，完成后收束为可展开轨迹。", [["verb/suffix", "string", "Thought / for 5s"], ["thinkingVerb", "string", "Thinking"], ["steps", "string[]", "[]"], ["live/defaultOpen", "boolean", "false"], ["stepDurationMs", "number(ms)", "1300"]], "<ThinkingReasoning live steps={steps} />", ThinkingReasoningDemo),
  e("todo-list", "TodoList", "待办清单", "ai", "分组折叠、点击循环状态与 live 逐项推进（环形旋转 + 延迟从左到右划线）。", [["title", "string", "To-dos"], ["groups", "TodoGroup[]", "[]"], ["live", "boolean", "false"], ["stepIntervalMs", "number(ms)", "850"], ["maxHeight", "number(px)", "—"]], "<TodoList live groups={groups} />", TodoListDemo),
  e("tool-call", "ToolCallRow", "工具调用", "ai", "状态点、工具名、目标、耗时与可展开输出详情。", [["name/target", "string", "—"], ["duration", "string", "—"], ["status", "done | running | error", "done"], ["output", "string", "—"], ["defaultOpen", "boolean", "false"]], "<ToolCallRow name=\"read_pdf\" target=\"a.pdf\" duration=\"0.4s\" />", ToolCallDemo),
  e("code-block", "CodeBlockCard", "代码块", "ai", "带文件名/语言顶栏与一键复制反馈的等宽代码卡片。", [["filename", "string", "—"], ["language", "string", "—"], ["code", "string", "—"], ["onCopy", "(code)=>void", "—"]], "<CodeBlockCard language=\"bash\" code=\"ls\" />", CodeBlockDemo),
  e("diff-block", "DiffBlockCard", "差异块", "ai", "带增删计数（+N/-M）、红绿底色行与一键复制的 Diff 卡片。", [["filename", "string", "—"], ["lines", "DiffLine[]", "[]"]], "<DiffBlockCard filename=\"a.ts\" lines={lines} />", DiffBlockDemo),
  e("citation", "CitationRow", "来源引用", "ai", "编号胶囊引用列表，支持点击回调与页码元信息。", [["items", "CitationItem[]", "[]"], ["onSelect", "(item)=>void", "—"], ["class", "string(TW)", "—"]], "<CitationRow items={items} />", CitationDemo),
  e("context-meter", "ContextMeter", "上下文计量", "ai", "按 65%/85% 阈值变色的 Token 用量条，500ms 宽度过渡。", [["used/total", "number", "—"]], "<ContextMeter used={24800} total={128000} />", ContextMeterDemo),
  e("message-actions", "MessageActions", "消息操作条", "ai", "复制（真剪贴板）、赞/踩切换与重试按钮。", [["copyText", "string", "—"], ["align", "start | end", "start"], ["onCopy/onRetry", "()=>void", "—"]], "<MessageActions copyText=\"…\" />", MessageActionsDemo),
  e("approval-card", "ApprovalCard", "命令确认卡", "ai", "展示待执行命令及允许/拒绝双态决策反馈。", [["title/command", "string", "—"], ["onApprove/onReject", "()=>void", "—"], ["class", "string(TW)", "—"]], "<ApprovalCard title=\"执行脚本\" command=\"node a.js\" />", ApprovalCardDemo),

];

