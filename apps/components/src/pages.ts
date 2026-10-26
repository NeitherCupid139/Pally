// 组件页内容 —— 侧栏每一项对应一个组件的文档页。
//
// 同一套版式（h1 + 描述 + 操作行 + 导语），
// 内容按组件 id 生成：描述一句话说清它是什么，导语说明这档组件来自哪、
// 负责什么。用法看页面内嵌的活示例（src/demos.tsx），不再放代码块。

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
	cards?: DocCard[];
}

/** 套件页的统一导语与用法示例。 */
const KIT_LEAD =
	"Pally 组件套件：套件内组件用 View / Text / Button + If 自绘，视觉对照 HeroUI v3（light 主题）。";
/** 移动形态页的导语（双形态组件切到移动 tab、或移动专属组件页）。 */
const KIT_MOBILE_LEAD =
	"Pally 组件套件（移动）：同一套自绘组件的移动文档页，视觉对照 HeroUI v3 Native。";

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
	"kit-checkbox": "复选框：白底 field 影控件、选中 accent 白勾 / 半选白杠、primary / secondary 两档、invalid danger 圈与 danger 底、尺寸圆角与自定义指示图标。",
	"kit-checkbox-group": "复选框组：Label + Description + 多项（条目可带描述）、Surface 内 secondary 档、全选半选联动、校验回显、卡片行与 success 色调。",
	"kit-radio-group": "单选组：16 圆，选中 accent + 白点。",
	"kit-select": "下拉选择：字段框触发器 + 自绘浮层（圆角 24 白卡、条目 hover 灰、右缘打勾）；primary/secondary、多选、分节、清空钮与受控开合。",
	"kit-combo-box": "组合框：可输入过滤 + 下拉选择。",
	"kit-autocomplete": "自动补全：字段框 + 弹层内嵌灰底搜索框（过滤、空态）、单选 / 多选 Tag、分节与受控开合。",
	"kit-slider": "滑杆：h 20 default 轨 + accent 填充 + 白胶囊拇指（PanResponder 真拖拽）；横向 / 纵向、区间双拇指、步进与 USD 格式。",
	"kit-switch": "开关：40×20 轨道、白滑块 22×16。",
	"kit-badge": "徽标：Anchor 锚定 + 四角 placement、primary/secondary/soft 三档、sm/md/lg、无内容圆点。",
	"kit-chip": "小标签：圆角 16，soft / solid 档、三档尺寸、可关闭。",
	"kit-tag-group": "标签组：可增删的 chip 集合。",
	"kit-table": "表格：primary 灰底白卡 / secondary 透明两档，排序、勾选、树形展开、分页、加载更多与空态。",
	"kit-card": "卡片：transparent / default / secondary / tertiary 四档语义底，Header(标题+描述) / Content / Footer 组合，横向布局与图片便当格。",
	"kit-separator": "分隔线：横向 1px / 纵向自撑。",
	"kit-surface": "面板：default / secondary / tertiary 三档底色。",
	"kit-toolbar": "工具栏：图标钮 + 分隔线，attached 白卡与纵向档。",
	"kit-avatar": "头像：图片 + fallback 加载切换、sm 32 / md 40 / lg 48 圆形、default / soft 两档 × 五色（文字 / 图标 fallback）与 Variants 矩阵。",
	"kit-avatar-group": "头像组：clip 新月缝 / ring 缝环两种重叠、max 自动 +N 与显式 Count、isGrid 网格档与尺寸档。",
	"kit-accordion": "折叠面板：default / surface 两档、多开、禁用、受控、自定义指示器、FAQ 布局。",
	"kit-breadcrumbs": "面包屑：14 medium muted 条目、hover 下划线、末项 text-link（= 前景色）、自定义分隔符（实心 caret）、disabled 与 soft 底定制档。",
	"kit-disclosure": "折叠项：触发行 + p 8 正文。",
	"kit-disclosure-group": "折叠组：多条并列。",
	"kit-link": "链接：图标起末位、下划线形态。",
	"kit-pagination": "分页：32 胶囊页码、省略号、前后导航、三档尺寸。",
	"kit-tabs": "标签页：分段控件形态（灰轨白胶囊）与下划线档。",
	"kit-menu": "菜单：白卡条目（图标 / danger / 分隔线 / 勾选）。",
	"kit-dropdown": "下拉：触发钮 + 菜单浮层（带说明文字条目）。",
	"kit-alert": "提示条：白底圆角 24 + surface 影，五档状态（图标与标题 soft-foreground 色）、操作钮 / 关闭钮 / 加载档。",
	"kit-meter": "仪表条：h 2 轨 + 五色档 + 三档尺寸。",
	"kit-progress-bar": "进度条：定值 / indeterminate / 颜色档。",
	"kit-progress-circle": "进度环：Canvas 弧线，20/28/36 尺寸 + 颜色档。",
	"kit-skeleton": "骨架屏：pulse 呼吸动画，条 / 圆 / 卡片形态。",
	"kit-spinner": "加载指示：16/24/32/40 旋转 + 颜色档。",
	"kit-modal": "模态：背景幕 + 白卡 24 圆角（nsh/base Dialog）。",
	"kit-drawer": "抽屉：四向停靠形态（静态预览框呈现）。",
	"kit-alert-dialog": "确认对话框：Overlay 模态（背景幕满幅 + 居中白卡圆角 24）、五状态图标徽章、placement 与尺寸档、行尾双钮 + 右上角关闭。",
	"kit-popover": "气泡卡：锚定触发钮下方（自绘）。",
	"kit-tooltip": "工具提示：深底浅字小卡，方向形态。",
	"kit-toast": "轻提示：按钮触发、3 秒自动消失。",
	"kit-list-box": "列表框：白卡条目、单 / 多选、选中 accent-soft。",
	"kit-calendar": "日历：真实月网格（当日 / 选中 / 月外 / min-max 禁用 / unavailable 态）、年选择器滑窗、多选与事件指示点、双月与预订实例。",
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
	/** 覆盖该档默认导语的条目用（套件页批量赋 KIT_LEAD / KIT_MOBILE_LEAD）。 */
	lead?: string;
}

export const COMPONENTS: Record<string, ComponentDoc> = {};

for (const [id, description] of Object.entries(KIT_DESCRIPTIONS)) {
	COMPONENTS[id] = {
		description,
		lead: id.startsWith("m-") ? KIT_MOBILE_LEAD : KIT_LEAD,
	};
}

export function pageFor(id: string, label: string): DocPage {
	// Kit Mobile 的条目缺省回落到同名 kit- 桌面条目（同一颗组件）。
	const info = COMPONENTS[id] ?? COMPONENTS[id.replace(/^m-/, "kit-")];
	// 移动形态页（双形态组件切到移动 tab、或移动专属组件）导语固定走移动档，
	// 不吃桌面条目的 lead 回落。
	const lead = id.startsWith("m-") ? KIT_MOBILE_LEAD : (info?.lead ?? KIT_LEAD);
	return {
		id,
		title: label,
		description: info?.description ?? label,
		sections: [],
		lead: info ? [{ kind: "text", text: lead }] : [],
	};
}
