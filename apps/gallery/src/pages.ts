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
	"gooey-tabs": "液态融球切换器：悬停圆点磁吸拉出液态融桥，点击后弹簧融合展开为图标胶囊。",
	"dynamic-island": "灵动岛：点开展成活动卡，再点收回。",
	"context-meter": "上下文用量：用点阵展示上下文窗的占用。",
	"step-player": "步进条：圆点步进指示，当前步拉长成胶囊。",
	"kit-thinking": "思考轨迹：可展开的 agent 轨迹，四档呈现步骤、推理、检索与工具。",
	"kit-taskrows": "任务行：状态圆环与结果胶囊，点开看明细。",
	"weather-card": "天气卡：切换预报日时整卡过渡。",
	"japanese-receipt": "小票卡片：带锯齿撕边的纸质小票。",
	"mail-card": "邮件卡：收件箱列表，点开一封看正文与附件；卡变宽自动切成列表加阅读双栏。",
	"parcel-card": "快递卡：承运商、运单号与当前状态，物流时间轴最新一条高亮。",
	"cart-card": "购物车卡：商品行、小计、运费与优惠，合计一眼可读。",
	"boarding-pass": "登机牌：航班信息与值机状态。",
	"luggage": "行李箱卡：在四档行李尺寸间切换三维、容量与适用行程。",
	"snapshot-toolbar": "截图工具条：选择拍摄范围与选项。",
	"stock-card": "股市卡片：切换周期的蜡烛图，可擦洗读价。",
	"heart-rate-card": "心率卡：实时心电波形扫过网格，bpm 随区间更新，可切换静息 / 活动。",
	"event-card": "活动卡：淡色地图头与日期牌、参会者头像悬停、加入通话与拒绝状态。",
	"calendar-day-card": "日历日卡：周条滑动药丸切换日期，日程横向滑入，会议块带色条与头像悬停。",
	"kit-badge": "徽标：挂在元素角上的状态或计数。",
	"kit-chip": "小标签：标记状态或筛选项。",
	"kit-table": "表格：多列展示结构化数据。",
	"agent-screen": "助理屏幕：收起是带框画面，悬停出「打开」，展开可教它一个任务。",
	"kit-card": "卡片：把相关内容聚在一块底板上。",
	"kit-separator": "分隔线：分开内容区块。",
	"kit-surface": "面板：给内容垫一层底色。",
	"kit-toolbar": "工具栏：紧凑排列常用工具。",
	"gradient-background": "渐变背景：五档 shader 复刻背景（粉彩虹光 / 柔光渐变 / 薄荷暖橙 / 柔光色散 / 虹彩柔光），可极缓慢漂移。",
	"kit-avatar": "头像：代表一个人或实体。",
	"kit-avatar-group": "头像组：堆叠展示一组成员。",
	"qr-arrival": "二维码抵达：模块拆成粒子云从触发点飞入并拼回二维码。",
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
	"kit-focus": "倒计时卡：拖动分钟刻度选择时长，开始后实时倒数并支持暂停与重置。",
	"kit-celebration": "庆祝动效：彩屑迸发，用于达成时刻。",
	"radio-widget": "复古收音机：点刻度换台，播放时喇叭微微震动，红色指针滑到对应刻度。",
	"now-playing-card": "正在播放黑胶唱机：可拖动旋转搓盘的黑胶唱片、唱臂落针、5 段实时电平柱、滚动计时数字与橡皮筋进度条。",
	"kit-map": "地图：OpenStreetMap 真实底图，可拖动与点选地点。",
	"sticker": "模切贴纸：悬停气泡从操作扇选一颗贴在角上（自己贴右下、助理贴左下），悬停抬起并扫光，再点同一颗移除。",
	"message-bubble": "消息气泡：对话中的助理气泡、用户气泡（含引用条与贴纸）与输入中状态，悬停呼出操作扇并支持尘埃消散删除。",
	"dust-delete": "尘埃删除：点击删除时卡片自右向左化为原色细沙吹散，点击撤销自左向右聚拢还原，超时自动滑入新卡片。",
	"stamp-stack": "邮票叠卡：三枚齿孔邮票扇形叠放，悬停显核验签，点开进入暗场 3D 倾角与全息网纹检视。",
	"kit-category-picker": "分类胶囊云选择器：默认显示普通按钮，点击展开多行带彩色矢量图标的纯白圆角分类胶囊（无关闭叉号、无新建分类）。",
	"agent-head-3d": "2.5D/3D 棚拍助理头像：13 款多色物件配合四段平滑渐变、立体顶部开口与表面细节，采用固定微倾正面视角与轻微呼吸微动，搭配独立眼部表情系统。",
	"agent-face-eyes": "圆脸表情组件：浅灰圆盘配纯白椭圆眼白与墨色几何眉眼嘴，内置 10 款表情，支持状态映射、动态眨眼与瞳孔视线跟随。",
	"kit-typography": "排版：标题与正文的字阶。",
	"animated-number": "数字过渡动画：统一全站数值变化的等宽对齐与逐位弹入/微移过渡。",
	"markdown": "Markdown：TextView 能画的元素总表（标题、行内、列表、引用与告警、代码、表格、图片、公式、脚注与折叠）。",
	"kit-kbd": "键帽：展示键盘快捷键。",
	"kit-scroll-shadow": "滚动阴影：边缘渐隐，提示还有内容。",
	// ---- Kit Mobile 专属（其余 m- 条目回落到同名 kit- 描述） ----
	"m-link-button": "链接按钮：长得像按钮的链接。",
	"m-skeleton-group": "骨架组：整块内容的加载占位。",
	"m-dialog": "对话框：居中弹出的模态卡。",
	"m-bottom-sheet": "底部面板：从底部滑出，可拖拽调高。",
	"m-text": "文本：不同字阶的文字样式。",
	"m-pressable-feedback": "按压反馈：按下时轻微缩放。",
	"chat-composer": "聊天输入框：会话底栏输入胶囊，支持多行展开、能力菜单、@ 提及、幽灵补全与内联语音输入。",
	"voice-recorder": "语音输入面板：底部光晕、逐字流式转写与五段声波按钮。",
	"choice-card": "选择卡：统一承载推荐方案、审批确认与多题提问交互。",
	"doc-card": "文档卡：Notion 与知识库文件夹形态，悬停时双层纸页轻探。",
	// ---- 卡片组件 ----
	"create-assistant-card": "创建助理卡：动态气泡轮换展示助理形象，引导创建新助理。",
	"login-card": "登录卡：顶部 Pally 品牌标、中部无缝跑马灯动态矢量图标与全宽胶囊登录按钮。",
	"a2ui-weather": "A2UI 天气示例：v0.9 JSONL 协议 + Card / Row / Column / Icon / formatString / 动态 List 模板。",
	"a2ui-booking": "A2UI 改签表单示例：v1.0 Basic Catalog 双向数据绑定、Tabs、ChoicePicker、Slider、@checks 校验与 userAction 派发。",
	"a2ui-v08": "A2UI v0.8 兼容示例：支持 surfaceUpdate / dataModelUpdate / beginRendering 遗留消息格式。",
	"soft-icons": "圆润彩色图标集：源自登录卡的 23 枚高饱和 Canvas 矢量图标，支持任意尺寸缩放，用于登录卡、工作面板与设置页导航。",
	"connect-apps-card": "连接应用卡：纯白圆角方卡上旋转圆环展示常用应用图标（邮件 / 日历 / GitHub / 提醒事项 / Slack / Notion），引导一键连接应用。",
	"plan-stamp-card": "三档会员套餐卡：黑/白/黑三联编辑海报风格（Free 虹彩像素矩阵 / Plus 暖白霞光穹顶 / Pro 星芒点阵），支持月付/年付切换与选中态。",
	"invite-card": "邀请：顶部轨道头像与链环徽标、中部可复制邀请链接胶囊与底部多渠道快捷分享按钮。",
	"todo-card": "待办卡：展示任务清单与完成状态。",
	"countdown-card": "日期卡：目标日与剩余天数精密时计倒数卡。",
	"habit-card": "习惯打卡卡：展示多日打卡记录与连续天数。",
	"timeline-card": "时间线卡：按时间节点展示里程碑与进度。",
	"worldclock-card": "时区对照卡：展示多城市当前时刻与工作时段。",
	"month-card": "月历卡：按月网格展示节日与日程标记。",
	"eta-card": "到达时刻卡：按出发时间与分段耗时推算到达时刻。",
	"grid-card": "网格卡：只有网格线的测试卡，用来量卡片网格的尺寸与对齐，不放内容。",
	"widget-clock": "沿边刻度数字时钟：4×4 纯白圆角沿边 60 刻度极简表盘；8×4 扩展黑白高对比世界时钟栏。",
	"widget-stopwatch": "钛灰机械计时表：4×4 深钛灰表盘配安全橙秒针与内陷液晶读数窗；8×4 扩展计次清单与橙黑物理双键。",
	"widget-schedule": "红顶撕页台历：4×4 暖纸红顶双穿孔台历配超大日期；8×4 扩展印刷感交互月历网格。",
	"widget-weather": "天气温度计：4×4 陶瓷天色微颗粒材质、立体天体球与 21 格热力标尺；8×4 扩展六日可点选热力柱带。",
	"widget-devices": "阳极银铝电量仪表：4×4 24 段发光电量环与硬件切换开关；8×4 扩展多设备内陷电池格。",
	"widget-files": "暖砂印样陈列盘：4×4 2×2 物理材质文件印样卡；8×4 扩展纸质索引清单。",
	"widget-finance": "曜石黑叙事预算卡：4×4 三级高对比自然句子排版与行内品牌徽章；8×4 扩展深色近期消费明细。",
	"widget-podcast": "梅紫磁带播客机：4×4 哑光磁带机身、内陷荧光声波窗与倒计时；8×4 扩展章节摘要与进度条。",
	"widget-delivery": "牛皮纸快递面单：4×4 黑色封条、4 格实体进度块与热敏条码；8×4 扩展物流路由清单。",
	"widget-ticket": "绯红丝绒影院票根：4×4 实体半圆撕口与穿孔虚线；8×4 扩展双联票根与烫金条码。",
	"widget-repair": "钢蓝工坊维修铭牌：4×4 LED 状态灯与三段进度轨；8×4 扩展工坊检测清单。",
	"widget-flight": "深空航空雷达仪：4×4 发光弧形航迹与大号起飞时刻；8×4 扩展航站楼、登机口与座位仪表栏。",
	"widget-sleep": "午夜靛蓝睡眠监测仪：4×4 荧光青睡眠胶囊柱与大号时长；8×4 扩展作息时刻与宽幅七夜胶囊图。",
	"widget-screen-time": "石墨灰屏幕遥测计：4×4 超大总时长与分段彩色比例光条；8×4 扩展七日垂直信号柱。",
	"widget-book": "石板灰纸书陈列架：4×4 立体平装书封面投影与浅灰底栏目标环；8×4 扩展章节摘录。",
	"widget-activity": "碳黑荧光运动三环：4×4 纯黑表盘配发光红绿蓝三环；8×4 扩展荧光能量条与步数里程。",
	"widget-stocks": "荧光示波器行情仪：4×4 曜石黑机身配内陷荧光点阵屏与双层辉光折线；8×4 扩展物理 LED 通道切换键。",
	"widget-home": "石瓷物理墙面开关板：4×4 凹凸按键与发光 LED 状态点；8×4 扩展 2×4 全屋开关矩阵。",
	"widget-habit": "深森绿 LED 打卡点阵：4×4 5×7 荧光点阵与连击数；8×4 扩展十周荧光点阵板。",
	"widget-mindfulness": "磨砂玉石呼吸仪：4×4 发光呼吸花瓣与极简提示；8×4 扩展鹅卵石时长键与启停按钮。",
	"widget-noise": "环境噪音计：4×4 工业安全琥珀色微颗粒材质、47.8 dB 超大读数与弧形刻度指针；8×4 扩展声学频谱柱与安全状态。",
	"widget-decision": "决策转盘卡：4×4 深黑硬件边框配弧形荧光绿 3D 滚筒视窗与白胶囊 spin 按钮；8×4 扩展预设切换与历史记录。",
	"vault-card": "内容槽原语（VaultCard）：纯白卡壳 + 浅灰内陷凹槽，统一派生代码片段（轻量着色）、Git Diff、本机密码、键值参数与二维码。",
	"metric-card": "精密仪器原语（MetricCard）：纯白拟物表盘，统一派生倒数日精密时计、专注刻度计时器、200° 弧形仪表与 360° 环形占比。",
	"record-card": "票据与里程碑原语（RecordCard）：纯白卡片外壳，统一派生纯白锯齿小票、登机牌航段与氛围头图里程碑。",
	"fx-card": "双向换算原型（SwapCard）：同一双白卡 + 压缝翻转圆钮组件动态派生汇率、单位、进制、Base64、时间戳、中文大写、价税、折扣与倍速。",
	"split-card": "分账 / 小费卡：按垫付账目结算，或按小费率与人数均摊。",
	"expense-card": "记账卡：汇总消费条目与合计金额。",
	"budget-card": "预算卡：对比各分类预算与已花金额。",
	"loan-card": "借款卡：房贷月供与分期年化，同一笔借款的两种计息口径。",
	"savings-card": "复利储蓄卡：按本金、月存、利率与年限计算到期价值。",
	"unitprice-card": "比价卡：折算不同规格商品的单位价格并标出最划算项。",
	"fuel-card": "油费卡：按里程、油耗与油价计算所需油量与费用。",
	"salary-card": "工资卡：税后工资 / 时薪 / 加班费三种工资口径。",
	"discount-card": "折扣满减卡：计算先折后满减的实付金额与节省额。",
	"vat-card": "价税分离卡：按税率拆算不含税价、税额与含税价。",
	"inflate-card": "购买力换算卡：按年通胀率折算未来或过去的等价金额。",
	"subscription-card": "订阅账单卡：按扣费周期折算年支出与月均。",
	"roi-card": "回本估算卡：按每月净收益推算回本时间与各年回报率。",
	"contrast-card": "颜色对比度卡：按 WCAG 相对亮度判定 AA / AAA。",
	"onerepmax-card": "1RM 估算卡：按 Brzycki 公式推算单次极限与训练表。",
	"macros-card": "环形占比与进度原型（RingCard）：Canvas 360° 甜甜圈与进度环，动态派生宏量营养、饮水、步数、目标进度、预算与税后工资。",
	"subnet-card": "IPv4 子网卡：推算网络地址、广播地址与可用主机范围。",
	"power-card": "电费卡：按功率、时长与电价折算耗电与电费。",
	"parking-card": "停车费卡：按进出场时刻与费率计算停车时长与金额。",
	"bodyfat-card": "体脂率卡：按美国海军围度公式估算体脂与脂肪量。",
	"trip-card": "分组日程原型（ScheduleCard）：CalendarDayCard 滑动白药丸与 3px 色条列表，动态派生行程安排、时间线、训练计划与 Cron 排期。",
	"recipe-card": "食谱卡：展示配料表、制作步骤与难度时长。",
	"music-card": "音乐卡：展示当前播放曲目、歌手与进度条。",
	"sleep-card": "睡眠周期卡：按 90 分钟周期推算建议入睡或起床时刻。",
	"sun-card": "日出日落卡：按经纬度与 NOAA 算法推算日出日落时刻。",
	"aqi-card": "空气质量卡：展示 AQI 分级、主要污染物浓度与建议。",
	"age-card": "年龄生肖卡：按生日计算周岁、生肖、星座与下次生日倒数。",
	"water-card": "饮水卡：按体重计算每日推荐饮水量与当前完成度。",
	"distance-card": "直线距离卡：按经纬度用 Haversine 公式计算两地直线距离。",
	"pregnancy-card": "氛围头图与悬浮牌原型（SpotlightCard）：EventCard 淡色渐隐头图与跨界悬浮日历牌，动态派生孕周、生日年龄与到达时刻。",
	"idcard-card": "身份证解析卡：校验 18 位号码并解析出生日期、性别与省份。",
	"paint-card": "材料卡：按面积折算涂料与瓷砖用量（向上取整到桶 / 箱）。",
	"bmi-card": "精密弧形仪表盘原型（GaugeCard）：Canvas 200° 分段弧尺与游标圆点，动态派生 BMI、体脂率、空气质量 AQI、颜色对比度与热量缺口。",
	"workout-card": "训练计划卡：展示训练动作、组数次数并累加总组数。",
	"tdee-card": "每日代谢卡：按 Mifflin-St Jeor 公式计算 BMR 与 TDEE。",
	"burn-card": "运动消耗卡：按内置 MET 表估算运动消耗热量。",
	"pace-card": "配速卡：计算每公里配速、平均速度与完赛预测。",
	"caffeine-card": "波形与趋势画布原型（WaveCard）：HeartRateCard 网格曲线槽与顶栏 Tabs，动态派生咖啡因衰减、睡眠周期波、日出日落、复利、通胀与回本。",
	"steps-card": "步数换算卡：将步数换算为里程、消耗热量与爬楼层数。",
	"deficit-card": "热量缺口卡：按 7700 千卡/kg 估算减重所需天数与周数。",
	"translate-card": "翻译卡：对照展示原文、译文与语言方向。",
	"word-card": "单词卡：展示音标、词性释义、双语例句与记忆线索。",
	"snippet-card": "代码片段卡：展示语法代码块并支持一键复制。",
	"gitdiff-card": "代码对比卡：展示新增、删除与上下文代码行。",
	"shortcut-card": "快捷键卡：以键帽形式展示常用快捷键与说明。",
	"password-card": "密码卡：在本地生成指定长度与字符集的随机密码。",
	"cron-card": "Cron 表达式卡：解析表达式并推算未来触发时刻。",
	"qr-card": "二维码卡：在本地渲染文本或链接对应的二维码。",
	"regex-card": "正则测试卡：对示例文本实时求值并高亮命中片段。",
	"textstats-card": "文本统计卡：统计字符数、词数、行数、段数与阅读时长。",
	"element-card": "化学元素卡：按原子序数查询元素符号、名称与原子量。",

	"download-card": "下载时长卡：按文件大小与带宽推算理论下载耗时。",
	"grade-card": "加权成绩卡：按各科分数与学分计算加权平均分。",
	"target-card": "目标分数卡：反推剩余考核部分达到目标总分所需的分数。",
	"mermaid-diagram": "Mermaid 图表：渲染流程图、时序图与状态图。",
	"compare-card": "方案卡：多方案对比、权重决策与逐项评分三档读数。",
	"goal-card": "目标进度卡：展示目标完成百分比、截止日期与里程碑。",
	"palette-card": "配色卡：展示一组配色色块并支持点击复制 Hex。",
	"chart-card": "统计图卡：以横向条形图展示各项数值对比。",
	"convert-card": "表示卡：单位换算 / Base64 / 进制 / 中文数字 / 时间戳换算。",
	"links-card": "链接卡：汇总可点击跳转的参考链接列表。",
	"quote-card": "语录卡：展示引用正文、作者与出处。",
	"pick-card": "抽签卡：在本地从候选项中随机抽取结果。",
	"quiz-card": "测验卡：展示自测题目并支持点开查看答案。",
	"percent-card": "百分比卡：计算部分占整体的百分比与剩余量。",
	"ratio-card": "配比缩放卡：按主料用量等比例缩放各配料用量。",
	"calc-card": "算式求值卡：在本地安全求值数学表达式并展示结果。",
	"playback-card": "倍速播放卡：计算倍速播放后的实际耗时与节省时间。",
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
