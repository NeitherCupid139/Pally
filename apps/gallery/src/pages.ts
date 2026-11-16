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
 *  文案口径（2026-11-06 人工指示精简）：「中文名：一句话说它是干嘛的」，
 *  不列能力清单（能力看活示例），不写实现与几何细节。 */
const KIT_DESCRIPTIONS: Record<string, string> = {
	"kit-button": "按钮：触发一个操作。",
	"kit-button-group": "按钮组：并排放置一组相关操作。",
	"kit-close-button": "关闭钮：关闭卡片或弹层。",
	"kit-toggle-button": "切换钮：按一下选中，再按取消。",
	"kit-toggle-button-group": "切换钮组：一组可单选或多选的切换钮。",
	"kit-input": "输入框：录入单行文本。",
	"kit-text-field": "文本字段：带标签、说明与错误提示的录入项。",
	"kit-text-area": "多行文本：录入较长的内容。",
	"kit-search-field": "搜索框：输入关键词检索。",
	"kit-number-field": "数字字段：录入数值，可加减。",
	"kit-input-group": "输入组：在输入框前后拼接内容。",
	"kit-input-otp": "验证码输入：逐格输入一次性验证码。",
	"kit-label": "标签：表单项的名称。",
	"kit-description": "字段说明：表单项下方的补充说明。",
	"kit-field-error": "字段错误：校验未通过时的错误信息。",
	"kit-error-message": "错误消息：常驻显示的错误信息。",
	"kit-fieldset": "字段集：把相关表单项归为一组。",
	"kit-form": "表单：组织字段的录入、校验与提交。",
	"kit-checkbox": "复选框：单独的勾选项。",
	"kit-checkbox-group": "复选框组：一组可多选的选项。",
	"kit-radio-group": "单选组：多个选项里选一个。",
	"kit-select": "下拉选择：从浮层列表里选择。",
	"kit-combo-box": "组合框：输入过滤加下拉选择。",
	"kit-autocomplete": "自动补全：边输入边给出候选。",
	"kit-slider": "滑杆：在一段范围内拖动取值。",
	"kit-switch": "开关：即时切换某项功能的开与关。",
	"action-node": "动作节点：自动化流程里的一步，操作悬停才展开。",
	"magnetic-select": "磁吸选择：选中的圆盘膨胀并推开邻居。",
	"dynamic-island": "灵动岛：点开展成活动卡，再点收回。",
	"context-meter": "上下文用量：用点阵展示上下文窗的占用。",
	"step-player": "步进条：圆点步进指示，当前步拉长成胶囊。",
	"kit-thinking": "思考轨迹：可展开的 agent 轨迹，四档呈现步骤、推理、检索与工具。",
	"kit-taskrows": "任务行：状态圆环与结果胶囊，点开看明细。",
	"kit-toolchips": "工具调用：紧凑的工具行加行内 chip，末尾是文件差异 chips，悬停看 diff。",
	"weather-card": "天气卡：切换预报日时整卡过渡。",
	"japanese-receipt": "收据卡：纸质小票与双栏信息摘要的暗色框架组合。",
	"mail-card": "邮件卡：收件箱列表，点开一封看正文与附件；卡变宽自动切成列表加阅读双栏。",
	"parcel-card": "快递卡：承运商、运单号与当前状态，物流时间轴最新一条高亮。",
	"cart-card": "购物车卡：商品行、小计、运费与优惠，合计一眼可读。",
	"boarding-pass": "登机牌：航班信息与值机状态。",
	"snapshot-toolbar": "截图工具条：选择拍摄范围与选项。",
	"stock-card": "股市卡片：切换周期的蜡烛图，可擦洗读价。",
	"heart-rate-card": "心率卡：实时心电波形扫过网格，bpm 随区间更新，可切换静息 / 活动。",
	"event-card": "活动卡：地图头与日期牌、参会者手风琴与头像悬停、加入通话与拒绝状态。",
	"calendar-day-card": "日历日卡：周条滑动药丸切换日期，日程横向滑入，会议块带色条与头像悬停。",
	"kit-badge": "徽标：挂在元素角上的状态或计数。",
	"kit-chip": "小标签：标记状态或筛选项。",
	"kit-tag-group": "标签组：一组可增删的标签。",
	"kit-table": "表格：多列展示结构化数据。",
	"recommendation-card": "推荐卡：给一条推荐，抽屉里可换候选，主动作确认。",
	"ask-card": "提问卡：一次问一题，单选选完自动前进，多选等确认，还能填其他答案。",
	"agent-screen": "助理屏幕：收起是带框画面，悬停出「打开」，展开可教它一个任务。",
	"kit-card": "卡片：把相关内容聚在一块底板上。",
	"kit-separator": "分隔线：分开内容区块。",
	"kit-surface": "面板：给内容垫一层底色。",
	"kit-toolbar": "工具栏：紧凑排列常用工具。",
	"gradient-background": "渐变背景：五档 shader 复刻背景（粉彩虹光 / 柔光渐变 / 薄荷暖橙 / 柔光色散 / 虹彩柔光），可极缓慢漂移。",
	"kit-avatar": "头像：代表一个人或实体。",
	"kit-avatar-group": "头像组：堆叠展示一组成员。",
	"qr-arrival": "二维码抵达：模块从触发点飞入，Beam 拉成速度条，Dust 拆成粒子云。",
	"kit-accordion": "折叠面板：多块内容各自展开收起。",
	"kit-breadcrumbs": "面包屑：显示当前所处的层级路径。",
	"kit-disclosure": "折叠项：展开或收起一段内容。",
	"kit-disclosure-group": "折叠组：多条折叠项并列。",
	"kit-link": "链接：跳转到别处的文字入口。",
	"kit-pagination": "分页：在多页内容间翻页。",
	"kit-tabs": "标签页：在同一区域切换多个面板。",
	"kit-menu": "菜单：弹出的操作列表。",
	"kit-dropdown": "下拉菜单：由按钮触发的操作列表。",
	"kit-alert": "提示条：传达重要的状态或结果。",
	"kit-meter": "仪表条：展示用量水平。",
	"kit-progress-bar": "进度条：展示任务进度。",
	"kit-progress-circle": "进度环：环形展示进度或加载。",
	"kit-skeleton": "骨架屏：内容加载前的占位轮廓。",
	"kit-spinner": "加载指示：表示正在处理。",
	"kit-modal": "模态：处理完才能继续的浮层窗口。",
	"kit-drawer": "抽屉：从屏幕边缘滑出的面板。",
	"kit-alert-dialog": "确认对话框：执行关键操作前先确认。",
	"kit-popover": "气泡卡：点触发器弹出的小卡片。",
	"kit-tooltip": "工具提示：悬停时浮现的简短说明。",
	"kit-toast": "轻提示：会自动消失的短暂通知。",
	"kit-list-box": "列表框：一列可选择的选项。",
	"kit-calendar": "日历：按月查看与挑选日期。",
	"kit-range-calendar": "区间日历：挑选起止日期。",
	"kit-date-field": "日期字段：分段输入日期。",
	"kit-date-picker": "日期选择器：弹出日历挑选日期。",
	"kit-date-range-picker": "区间选择器：弹出日历挑选起止日期。",
	"kit-time-field": "时间字段：分段输入时间。",
	"kit-color-area": "色域：在二维面板上取色。",
	"kit-color-slider": "色带滑杆：在色带上滑动取色。",
	"kit-color-swatch": "色板：一组候选颜色的小圆片，可单选。",
	"kit-color-picker": "取色器：组合色板、色域、色带与色值输入取色。",
	// ---- Icons（不是套件组件：全量字形总表，桌面与移动同一张页） ----
	"icons": "图标：全部图标字形，点一格复制图标名。",
	"kit-chart": "图表：面积、柱状、折线、饼、雷达与径向，每种一款。",
	"kit-carousel": "走马灯：横向轮播一组卡片。",
	"kit-flashcard": "翻转闪卡：正面提问，翻面看答案。",
	"kit-focus": "专注计时：拖动分钟刻度选择时长，数字逐位弹入，开始后进入专注状态。",
	"kit-celebration": "庆祝动效：彩屑迸发，用于达成时刻。",
	"kit-map": "地图：OpenStreetMap 真实底图，可拖动与点选地点。",
	"sticker": "模切贴纸：选一颗飞到气泡右下角贴上，拖拽边缘或轻点撕下，每消息一张。",
	"grok-face": "程序化表情：20 套眼廓固定左视角，缩放贴到空白脸肖像上，原地过渡。",
	"kit-typography": "排版：标题与正文的字阶。",
	"markdown": "Markdown：TextView 能画的元素总表（标题、行内、列表、引用与告警、代码、表格、图片、公式、脚注与折叠）。",
	"kit-kbd": "键帽：展示键盘快捷键。",
	"kit-scroll-shadow": "滚动阴影：边缘渐隐，提示还有内容。",
	// ---- Kit Mobile 专属（其余 m- 条目回落到同名 kit- 描述） ----
	"m-link-button": "链接按钮：长得像按钮的链接。",
	"m-list-group": "列表组：带分节标题的条目列表。",
	"m-skeleton-group": "骨架组：整块内容的加载占位。",
	"m-dialog": "对话框：居中弹出的模态卡。",
	"m-bottom-sheet": "底部面板：从底部滑出，可拖拽调高。",
	"m-text": "文本：不同字阶的文字样式。",
	"m-pressable-feedback": "按压反馈：按下时轻微缩放。",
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
