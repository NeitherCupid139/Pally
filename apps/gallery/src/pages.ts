// 组件页内容 —— 侧栏每一项对应一个组件的文档页。
//
// 同一套版式（h1 + 描述 + 操作行 + 活示例），
// 内容按组件 id 生成：描述一句话说清它是什么。用法看页面内嵌的活示例
// （src/demos.tsx），不再放代码块，也不放「来自哪 / 怎么实现」的导语
// （2026-10-26 人工指示删掉这类话）。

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
	cards?: DocCard[];
}

/** 套件页描述（key = 导航 id；m- 前缀缺省回落到同名 kit- 条目）。
 *  文案口径（2026-10-26 人工指示）：先说这个组件是干嘛用的，再带一句主要能力；
 *  不写实现与几何细节。 */
const KIT_DESCRIPTIONS: Record<string, string> = {
	"kit-button": "按钮：触发操作最常用的控件。支持多种视觉档位与尺寸，可带图标或加载态，可全宽、禁用。",
	"kit-button-group": "按钮组：把一组相关操作并排放置，支持附加式 / 分离式、横排 / 竖排与全宽。",
	"kit-close-button": "关闭钮：关闭卡片、弹层等界面元素的圆形小按钮。",
	"kit-toggle-button": "切换钮：按一下选中、再按取消的状态按钮，适合加粗、收藏这类偏好开关。",
	"kit-toggle-button-group": "切换钮组：一组状态按钮，可多选也可互斥单选。",
	"kit-input": "输入框：单行文本录入的基础控件，可加前缀图标、设次要风格或禁用。",
	"kit-text-field": "文本字段：带标签、说明文字与错误提示的完整录入项。",
	"kit-text-area": "多行文本：录入较长内容，如简介、备注。",
	"kit-search-field": "搜索框：输入关键词进行检索，输入后可一键清空。",
	"kit-number-field": "数字字段：录入数值，可用两端按钮加减，能限制范围与步长。",
	"kit-input-group": "输入组：在输入框前后拼接说明、单位或按钮。",
	"kit-input-otp": "验证码输入：一格一格输入一次性验证码，支持粘贴、输完回调与校验提示；页尾另附 Bencho（MIT）的动效变体——填满后数字融成一枚 Verified 胶囊，错码则抖动并把数字从右往左排空。",
	"kit-label": "标签：表单项的名称，可标注必填、禁用与校验失败。",
	"kit-description": "字段说明：表单项下方的补充说明文字。",
	"kit-field-error": "字段错误：校验未通过时显示的错误信息。",
	"kit-error-message": "错误消息：常驻显示的错误信息。",
	"kit-fieldset": "字段集：把相关表单项归为一组，带组标题。",
	"kit-form": "表单：组织一组字段的录入、校验与提交。",
	"kit-checkbox": "复选框：单独的勾选项，如同意条款、开启某能力；支持半选态。",
	"kit-checkbox-group": "复选框组：一次呈现多个可多选的选项，支持全选联动与校验提示。",
	"kit-radio-group": "单选组：多个选项里选且只选一个。",
	"kit-select": "下拉选择：点开浮层从列表里选一个或多个，选项多时比单选组省空间。",
	"kit-combo-box": "组合框：输入过滤加下拉选择，选项多时快速缩小范围。",
	"kit-autocomplete": "自动补全：边输入边给出候选建议，支持分组与多选。",
	"kit-slider": "滑杆：在一段范围内拖动取值，如音量、亮度；支持纵向、区间双端与按步长取值。",
	"kit-switch": "开关：某个功能开或关的即时切换。",
	"action-node": "ActionNode：自动化流程里的一步节点卡，四个操作平时折进右上角，指针移上去才沿卡片圆角展开成一把扇，移开时按反序折回角内（Bencho，MIT）。",
	"magnetic-select": "MagneticSelect：一簇圆盘，选中的那颗膨胀并把邻居沿各自方位推开；指针靠近时整组朝指针轻倾（Bencho，MIT）。",
	"dynamic-island": "DynamicIsland：一枚黑色胶囊灵动岛，点开长成整张活动卡、再点收回；计时 / 通话 / 音乐 / 航班四张活动都是活数字，换活动时胶囊会鼓一下（Bencho，MIT）。",
	"context-meter": "ContextMeter：模型的上下文窗画成一片点阵，一类内容占一段、空余是淡格；点分类亮那一类、大数字滚到它的占比，Compact 把对话从远端涟漪排空（Bencho，MIT）。",
	"step-player": "StepPlayer：圆点步进指示长条，当前步拉长为胶囊状圆角条；点长条走下一步并激起尾波动效，最后一步再点跨越整排回到第一颗（Bencho，MIT）。",
	"weather-card": "WeatherCard：iOS 风格的大天气卡，切换预报日时天空渐变、大图标、温度与天气描述一起过渡；支持减少动态效果（transitions.dev Community）。",
	"japanese-receipt": "JapaneseReceipt：日式小票，米白纸面、上下锯齿撕边、点线引导的价格行与含税小计 / 合计 / 找零，末尾是条码与编号；整张纸微微斜放（transitions.dev 风格之外的单品复刻）。",
	"boarding-pass": "BoardingPass：纯白登机牌，大号机场代码与虚线航线；右上角状态徽标在 On time / Delayed 间切换，三个时间只让变化的数字回弹重排；Check in 会先把图标槽撑开成旋转进度，1.6 秒后变成 Checked in（transitions.dev Community）。",
	"snapshot-toolbar": "SnapshotToolbar：深色截图工具条，模式胶囊在三个拍摄范围间滑动，Options 菜单从触发钮长出并可开关 Timer / Cursor / Thumbnail，Snap 按下后文字与图标一起变形为 Snapped!（transitions.dev Community）。",
	"crypto-chart": "CryptoChart：深色行情卡，切换周期时蜡烛按 400ms 平滑曲线变形，涨跌幅徽标与说明文字原地交叉模糊换字；指针在图上擦洗可逐根读取收盘价与时间（transitions.dev Community）。",
	"kit-badge": "徽标：挂在其他元素角上的小状态或计数，如未读数、在线状态。",
	"kit-chip": "小标签：标记一个状态或筛选项，可带关闭。",
	"kit-tag-group": "标签组：一组可增删的标签，如收件人、兴趣标签。",
	"kit-table": "表格：结构化数据的多列展示，支持排序、行勾选、树形展开与分页。",
	"kit-card": "卡片：把相关内容聚在一块底板上，可带标题、描述、内容区与操作区。",
	"kit-prismatic-background": "全息棱镜背景：纯 WGSL GPU 着色器实现的流动光幕，带柔和色散光柱、丝绸微波起伏与微颗粒感，适合引导页与高质感底板。",
	"kit-separator": "分隔线：在内容区块之间画一条分界。",
	"kit-surface": "面板：给内容垫一层带档位底色的容器。",
	"kit-toolbar": "工具栏：把常用工具按钮紧凑排成一行（或一列）。",
	"kit-avatar": "头像：用人像、首字母或图标代表一个人或实体。",
	"kit-avatar-group": "头像组：堆叠展示一组成员，超员自动折叠为计数。",
	"kit-bot": "Bot：矢量画的形象组件，自带待机动画（浮动、飘发、眨眼）与十档固定表情，点画像可轮播。",
	"kit-accordion": "折叠面板：多块内容各自展开收起，常用于 FAQ。",
	"kit-breadcrumbs": "面包屑：显示当前页面所处的层级路径，可逐级返回。",
	"kit-disclosure": "折叠项：点击标题行展开或收起一段内容。",
	"kit-disclosure-group": "折叠组：多条折叠项并列呈现。",
	"kit-link": "链接：跳转到别处的文字入口，可带图标与下划线。",
	"kit-pagination": "分页：在多页内容之间翻页，页码多时可折叠省略。",
	"kit-tabs": "标签页：在同一块区域里切换多个面板。",
	"kit-menu": "菜单：点击后弹出的操作列表，支持图标、危险项与勾选。",
	"kit-dropdown": "下拉菜单：由按钮触发的动作或导航列表。",
	"kit-alert": "提示条：向用户传达重要状态或结果（成功、警告、出错），可带操作按钮。",
	"kit-meter": "仪表条：展示某个用量水平，如磁盘、配额。",
	"kit-progress-bar": "进度条：展示一个任务的进行进度。",
	"kit-progress-circle": "进度环：环形展示任务进度或加载状态。",
	"kit-skeleton": "骨架屏：内容加载完成前的灰色占位轮廓。",
	"kit-spinner": "加载指示：表示正在处理中的旋转小图标。",
	"kit-modal": "模态：中断当前流程的浮层窗口，处理完才能继续。",
	"kit-drawer": "抽屉：从屏幕边缘滑出的面板，放次级内容或操作。",
	"kit-alert-dialog": "确认对话框：执行删除等关键操作前，先让用户确认。",
	"kit-popover": "气泡卡：点一下触发器弹出的浮层小卡片，放筛选、详情等轻内容。",
	"kit-tooltip": "工具提示：鼠标悬停时浮现的简短说明。",
	"kit-toast": "轻提示：操作完成后的短暂通知，自动消失。",
	"kit-list-box": "列表框：一列可选择的选项，支持单选与多选。",
	"kit-calendar": "日历：按月查看与挑选日期，支持多选、范围与事件标记。",
	"kit-range-calendar": "区间日历：挑选一个起止日期范围。",
	"kit-date-field": "日期字段：按年月日分段输入日期。",
	"kit-date-picker": "日期选择器：点输入框弹出日历挑选日期。",
	"kit-date-range-picker": "区间选择器：点输入框弹出日历挑选起止日期。",
	"kit-time-field": "时间字段：按时分（秒）分段输入时间。",
	"kit-color-area": "色域：在二维面板上同时调明暗与浓淡，精确取色。",
	"kit-color-field": "颜色字段：直接输入色值设定颜色。",
	"kit-color-slider": "色带滑杆：在一条色带上滑动取色，常用于调色相。",
	"kit-color-swatch": "色板：展示候选颜色的小圆片。",
	"kit-color-swatch-picker": "色板选择器：从一组色板里挑一个。",
	"kit-color-picker": "取色器：弹层里组合色板、色域与色带，完整取色。",
	// ---- Icons（不是套件组件：lucide 全量字形总表，桌面与移动同一张页） ----
	"icons": "Icons：lucide 1.62.0 的全量字形总表（1908 个，含实心品牌标），点一格即复制图标名；桌面与移动共用同一套图标。",
	// ---- Intelligent UI（模型输出的答案即界面） ----
	"intelligent-ui": "Intelligent UI：把模型输出的声明式 OpenUI 程序渲染成可交互界面。支持 $变量绑定、@函数计算、@Set / @Reset / @ToAssistant 动作、条件与列表展开，组件全部取自本套件。",
	"kit-chart": "图表全族：对照 shadcn/ui 全量复刻 68 款图表（Area 10 款、Bar 10 款、Line 10 款、Pie 11 款、Radar 12 款、Radial 6 款、Tooltip 9 款），纯 Canvas 逐路径自绘，支持插值曲线、同心堆叠、极坐标雷达、环带与悬浮提示。",
	"kit-carousel": "走马灯：横向排布一组卡片，带步进箭头与指示圆点，点圆点直接跳转；页尾另附 Bencho（MIT）的转盘变体——卡片立在环上，静止时漂浮，按住拖动转环、松手带惯性滑停。",
	"kit-flashcard": "翻转闪卡：正面提问、点一下翻到背面看解答，适合背单词、复习概念。",
	"kit-timer": "倒计时器：带环形进度与开始 / 暂停 / 重置，适合烹饪、番茄钟与限时任务。",
	"kit-celebration": "庆祝动效：彩屑迸发飘落的 Canvas 粒子动画，用于完成目标、全部勾选等时刻。",
	"kit-map": "地图：Canvas 绘制的街区底图与路线连线，钉子可点选，底部显示当前地点卡。",
	"emoji-reactions": "EmojiReactions：消息本身就是选择器，点开后一句话变宽成一排 emoji；选一个会沿弧线飞到下方反应条，落地时数字滚动。可按自己的反应进出，人数归零即收起（Bencho，MIT）。",
	"kit-typography": "排版：标题与正文的字阶展示，用于建立信息层级。",
	"kit-kbd": "键帽：以按键样式展示键盘快捷键。",
	"kit-scroll-shadow": "滚动阴影：滚动区边缘渐隐，提示还有内容可看。",
	// ---- Kit Mobile 专属（其余 m- 条目回落到同名 kit- 描述） ----
	"m-link-button": "链接按钮：长得像按钮的链接（移动端）。",
	"m-control-field": "控件字段：给开关、复选框等控件包上标签与说明（移动端）。",
	"m-list-group": "列表组：带分节标题的信息条目列表（移动端）。",
	"m-skeleton-group": "骨架组：整块内容加载前的占位卡（移动端）。",
	"m-dialog": "对话框：居中弹出的模态卡（移动端）。",
	"m-bottom-sheet": "底部面板：从底部滑出、可拖拽调高的面板（移动端）。",
	"m-text": "文本：不同字阶的文字样式（移动端）。",
	"m-pressable-feedback": "按压反馈：按下时整块内容轻微缩放的卡片（移动端）。",
};

export interface ComponentDoc {
	/** h1 下面的一句话描述。 */
	description: string;
}

export const COMPONENTS: Record<string, ComponentDoc> = {};

for (const [id, description] of Object.entries(KIT_DESCRIPTIONS)) {
	COMPONENTS[id] = { description };
}

export function pageFor(id: string, label: string): DocPage {
	// Kit Mobile 的条目缺省回落到同名 kit- 桌面条目（同一颗组件）。
	const info = COMPONENTS[id] ?? COMPONENTS[id.replace(/^m-/, "kit-")];
	return {
		id,
		title: label,
		description: info?.description ?? label,
		sections: [],
	};
}
