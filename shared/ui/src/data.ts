import type { SidebarBgId } from "./theme"
import type { MapMarkerData } from "../../components/src/kit/kit-map"
import type { StockPeriod } from "../../components/src/kit/kit-stock"
import type { EventAttendee } from "../../components/src/kit/kit-event"
import type { CalendarDay } from "../../components/src/kit/kit-calendar-day"
import type { BoardingData } from "../../components/src/kit/kit-boarding"
import type { RcData } from "../../components/src/kit/kit-receipt"
import type { MailItem } from "../../components/src/kit/kit-mail"
import type { HeartRange } from "../../components/src/kit/kit-heart"
import type { ParcelEvent } from "../../components/src/kit/kit-parcel"
import type { CartItem } from "../../components/src/kit/kit-cart"
import type { TodoItem } from "../../components/src/kit/kit-todo"
import type { TimelineStep } from "../../components/src/kit/kit-timeline"
import type { HabitDay } from "../../components/src/kit/kit-habit"
import type { MeetingAction } from "../../components/src/kit/kit-meeting"
import type { SplitExpense } from "../../components/src/kit/kit-split"
import { FACE_IDS, type FaceId } from "../../components/src/kit/agent-face-portraits"
import { AGENT_FACE_IDS } from "../../components/src/kit/agent-face-data"
export type { FaceId } from "../../components/src/kit/agent-face-portraits"

export type AppId =
  | "reminders"
  | "calendar"
  | "health"
  | "location"
  | "photos"
  | "home"
  | "music"
  | "weather"
  | "notes"
  | "mail"
  | "maps"
  | "gmail"
  | "outlook"
  | "gcal"
  | "outlook-calendar"
  // 国内生活与出行 MCP
  | "didi"
  | "amap"
  | "baidumap"
  | "luckin"
  | "mcdonalds"
  | "meituan"
  | "eleme"
  | "dianping"
  | "starbucks"
  | "12306"
  | "ctrip"
  | "fliggy"
  | "variflight"
  | "kuaidi100"
  | "xiaohongshu"
  | "bilibili"
  | "douban"
  | "alipay"
  // 文档与协作办公 MCP
  | "notion"
  | "feishu"
  | "dingtalk"
  | "wecom"
  | "yuque"
  | "flomo"
  | "obsidian"
  | "gdrive"
  | "gdocs"
  | "gsheets"
  | "slack"
  | "discord"
  | "zoom"
  | "airtable"
  // 研发与代码工具 MCP
  | "github"
  | "gitlab"
  | "linear"
  | "jira"
  | "figma"
  | "vercel"
  | "cloudflare"
  | "supabase"
  | "postgres"
  | "docker"
  | "sentry"
  | "playwright"
  | "context7"
  | "exa"
  // 商业、金融、媒体与全球出行 MCP
  | "stripe"
  | "salesforce"
  | "hubspot"
  | "linkedin"
  | "hex"
  | "ramp"
  | "spotify"
  | "youtube"
  | "booking"
  | "uber"
  | "todoist"

export type AppCategory = "system" | "cn_life" | "docs" | "dev" | "biz"

export const APP_CATEGORIES: { id: AppCategory; label: string }[] = [
  { id: "system", label: "本机与邮件" },
  { id: "cn_life", label: "国内生活" },
  { id: "docs", label: "文档协作" },
  { id: "dev", label: "研发工具" },
  { id: "biz", label: "商业与全球" },
]

/** 头像：12 张空白脸肖像之一 + 20 套表情之一的原站序号。 */
export interface Look {
  face: FaceId
  expression: number
}

/** 默认头像：蒙娜丽莎 + 第一套保留表情。 */
export const DEFAULT_LOOK: Look = { face: "monalisa", expression: AGENT_FACE_IDS[0]! }

const FACE_SET: ReadonlySet<string> = new Set(FACE_IDS)

/** 旧 Look（动物 / 颜色 / shape-face）到肖像的确定性映射：同一份旧数据永远落同一张脸。 */
const legacyFace = (raw: {
  entity?: string
  color?: string
  shape?: string
  face?: string
}): FaceId => {
  const seed = [raw.entity, raw.color, raw.shape, raw.face].filter(Boolean).join("")
  let sum = 0
  for (const ch of seed) sum = (sum + ch.charCodeAt(0)) % 100000
  return FACE_IDS[sum % FACE_IDS.length]!
}

/** 存量数据归一化：旧的 entity/color/shape/face 一律映射成 { face, expression }。 */
export const normalizeLook = (raw: {
  face?: string
  expression?: number
  entity?: string
  color?: string
  shape?: string
}): Look => {
  const expression = Math.trunc(raw.expression ?? AGENT_FACE_IDS[0]!)
  return {
    face: raw.face && FACE_SET.has(raw.face) ? (raw.face as FaceId) : legacyFace(raw),
    expression: AGENT_FACE_IDS.includes(expression) ? expression : AGENT_FACE_IDS[0]!,
  }
}

/** 天气图标（CLI `weather` 端点的 `icon` 字段）。 */
export type WeatherIcon = "sun" | "cloud" | "rain" | "bolt"
/** 天空档（CLI `weather` 端点的 `sky` 字段；按 WMO 代码归类）。 */
export type WeatherSky = "clear" | "cloudy" | "rain" | "storm"

/** 一天的预报（模型搜索后产出的 `days[i]`；数字都是真实结果）。 */
export interface WeatherDayView {
  /** 日名全称（「11 月 7 日」）。 */
  day: string
  /** 标签短名（「今天」/「周五」）。 */
  tab: string
  icon: WeatherIcon
  sky: WeatherSky
  /** 天气描述。 */
  cond: string
  /** 主显示温度：当天用实况（缺省用当日最高），未来天用当天最高。 */
  t: number
  hi: number
  lo: number
  /** 降水概率（0–100，%；拿不到为 null/undefined，不编造）。 */
  precip_prob?: number | null
  /** 预计降水量（mm；拿不到为 null/undefined，不编造）。 */
  precip_mm?: number | null
}

/** 实况（模型产出的 `current`；拿不到的数值是 null，不补数）。 */
export interface WeatherCurrent {
  temp: number | null
  feels_like: number | null
  humidity: number | null
  wind_kph: number | null
  /** WMO 天气代码。 */
  code: number | null
  text: string
}

/** 天气卡的数据（```weather 围栏内由模型产出的结构化对象）。 */
export interface WeatherView {
  place: string
  source: string
  /** 用户询问的天数（1..7）：小卡片按该天数过滤展示，大卡片展示完整 7 天。 */
  requested_days?: number
  current: WeatherCurrent
  days: WeatherDayView[]
}

/** 地图卡（```map 围栏；坐标由 CLI 地理编码补全）。 */
export interface MapCardView {
  title?: string
  center?: { lat: number; lon: number }
  zoom?: number
  route?: boolean
  markers: MapMarkerData[]
}

/** 股市卡（```stock 围栏；行情由 CLI 取数补全）。 */
export interface StockCardView {
  name: string
  pair: string
  price: number
  periods: StockPeriod[]
  initial?: string
}

/** 活动卡（```event 围栏；数据须来自工具 / 连接器或用户原话）。 */
export interface EventCardView {
  day?: string
  date?: number
  title: string
  time: string
  place: string
  attendees?: EventAttendee[]
}

/** 日历日卡（```calendar 围栏）。 */
export interface CalendarCardView {
  days: CalendarDay[]
  defaultIndex?: number
}

/** 登机牌（```boarding 围栏）。 */
export type BoardingCardView = BoardingData

/** 日式小票（```receipt 围栏）。 */
export type ReceiptCardView = RcData

/** 邮件卡（```mail 围栏；items 只放 mail_list / mail_read 取到的真实邮件）。 */
export interface MailCardView {
  title?: string
  items: MailItem[]
}

/** 心率卡（```heart 围栏；bpm 必须是真实读数）。 */
export interface HeartCardView {
  bpm: number
  mode?: HeartRange
}

/** 专注卡（```focus 围栏）。 */
export interface FocusCardView {
  minutes: number
  min?: number
  max?: number
}

/** 快递卡（```parcel 围栏；轨迹必须来自承运商 / 用户提供的真实物流信息）。 */
export interface ParcelCardView {
  carrier: string
  tracking: string
  status: string
  /** 物流更新，最新在前。 */
  events: ParcelEvent[]
  eta?: string
  from?: string
  to?: string
}

/** 购物车卡（```cart 围栏；条目与金额须来自工具 / 连接器或用户原话）。 */
export interface CartCardView {
  merchant?: string
  currency?: string
  items: CartItem[]
  subtotal?: number
  shipping?: number
  /** 优惠金额（正数，从合计里减掉）。 */
  discount?: number
  total: number
}

/** 待办清单卡（```todo 围栏；条目须来自 reminders_list 结果或用户原话）。 */
export interface TodoCardView {
  title: string
  items: TodoItem[]
  /** 页脚备注（来源说明等）。 */
  footer?: string
}

/** 倒数日卡（```countdown 围栏；日期须来自用户原话，剩余天数由 UI 确定性计算）。 */
export interface CountdownCardView {
  title: string
  /** 目标日，本地时区 `YYYY-MM-DD`。 */
  date: string
  /** 目标日的补充展示（「08:30 开考」）。 */
  time?: string
  /** 角标（生日 / 截止 / 出发…）。 */
  tag?: string
}

/** 翻译卡（```translate 围栏；译文就是模型自己的回答，生成型内容）。 */
export interface TranslateCardView {
  source: string
  translated: string
  from?: string
  to: string
}

/** 食谱卡（```recipe 围栏；生成型内容，同 Mermaid 先例）。 */
export interface RecipeCardView {
  name: string
  meta?: { time?: string; servings?: string; difficulty?: string }
  ingredients: string[]
  steps: string[]
}

/** 正在播放卡（```music 围栏；只读 music_now_playing 结果或用户原话的快照）。 */
export interface MusicCardView {
  name: string
  artist: string
  album?: string
  state?: "playing" | "paused"
  /** 曲目总时长（秒）。 */
  durationSec?: number
  /** 已播放位置（秒）。 */
  positionSec?: number
}

/** 汇率换算卡（```fx 围栏；汇率由 CLI 取 ECB 参考汇率补全，模型不写数值）。 */
export interface FxCardView {
  /** 源货币 ISO 代码（USD）。 */
  from: string
  /** 目标货币 ISO 代码（CNY）。 */
  to: string
  /** 换算金额（CLI 补全后的实值）。 */
  amount: number
  /** 换算结果。 */
  converted: number
  /** 1 源货币兑目标货币的汇率。 */
  rate: number
  /** 汇率日期（ECB 参考汇率发布日）。 */
  date?: string
}

/** 单词卡（```word 围栏；生成型内容——释义与例句就是模型自己的回答）。 */
export interface WordCardView {
  word: string
  /** 音标（/ˌserənˈdɪpəti/）。 */
  phonetic?: string
  /** 所属语言（「英语」；缺省不显示）。 */
  lang?: string
  /** 释义列表（词性 + 释义）。 */
  meanings: { pos?: string; def: string }[]
  /** 例句（原文 + 译文），最多 4 条。 */
  examples?: { text: string; translated?: string }[]
  /** 记忆线索 / 辨析（一段话）。 */
  note?: string
}

/** 对比卡（```compare 围栏；生成型内容——优缺点与结论就是模型自己的回答）。 */
export interface CompareCardView {
  title: string
  /** 备选 2–4 个，每个至少一条优点或缺点。 */
  options: {
    name: string
    tagline?: string
    pros: string[]
    cons: string[]
    /** 推荐分 0–10（可选）。 */
    score?: number
  }[]
  /** 一句话结论。 */
  verdict?: string
}

/** 行程卡（```trip 围栏；生成型内容——行程就是模型自己的规划）。 */
export interface TripCardView {
  title: string
  meta?: { days?: string; budget?: string; season?: string }
  /** 每天的安排，1–7 天。 */
  days: {
    label: string
    title?: string
    items: { time?: string; name: string; place?: string; note?: string }[]
  }[]
  /** 贴士（0–4 条）。 */
  tips?: string[]
}

/** 配色卡（```palette 围栏；生成型内容，hex 由解析层校验 6 位格式）。 */
export interface PaletteCardView {
	name: string
	/** 主题定位（「深色」「暖调」）。 */
	theme?: string
	/** 3–8 个色板：hex + 名称 + 用途。 */
	colors: { hex: string; name?: string; usage?: string }[]
}

/** 时间线卡（```timeline 围栏；生成型内容——节点编排就是模型自己的回答）。 */
export interface TimelineCardView {
	title: string
	/** 节点按时间顺序，2–12 个。 */
	items: TimelineStep[]
	/** 脚注备注（编排口径等）。 */
	note?: string
}

/** 习惯打卡卡（```habit 围栏；打卡记录必须来自用户原话或工具结果，
 *  连续天数由 UI 确定性计算，模型不写 streak）。 */
export interface HabitCardView {
	name: string
	/** 最近的打卡记录，1–14 天，date 是真实日历日且不许是未来。 */
	days: HabitDay[]
	/** 脚注备注（记录来源等）。 */
	note?: string
}

/** 代码片段卡（```snippet 围栏；代码就是模型自己的回答，生成型内容）。 */
export interface SnippetCardView {
	title: string
	/** 语言名（「TypeScript」；缺省不显示角标）。 */
	lang?: string
	/** 代码原样（含换行）。 */
	code: string
	/** 脚注备注（用法提醒等）。 */
	note?: string
}

/** 会议纪要卡（```meeting 围栏；生成型内容——纪要就是模型自己的整理）。 */
export interface MeetingCardView {
	title: string
	/** 会议时间（「11-17 14:00」；缺省不显示）。 */
	date?: string
	/** 出席人名单（缺省不显示）。 */
	attendees?: string[]
	/** 要点（结论 / 决定），1–12 条。 */
	points: string[]
	/** 行动项（0–10 条）。 */
	actions?: MeetingAction[]
	/** 脚注备注。 */
	note?: string
}

/** 分账卡（```split 围栏；账目必须来自用户原话，分摊与转账由 UI 确定性计算，
 *  模型只给原始账目、不写结论）。 */
export interface SplitCardView {
	title: string
	/** 货币符号 / 代码（「¥」「CNY」；缺省不显示）。 */
	currency?: string
	/** 参与人，2–12 人，名字不重复。 */
	people: string[]
	/** 账目，1–20 笔，payer 必须在 people 里。 */
	expenses: SplitExpense[]
}

/** 统计图卡（```chart 围栏；生成型内容——数值就是模型自己的回答，
 *  条长按最大值由 UI 确定性归一，模型不写百分比）。 */
export interface ChartCardView {
	title: string
	/** 数值单位（「次」「万」；缺省不显示）。 */
	unit?: string
	/** 条目 2–8 个，value ≥ 0 且至少一项 > 0。 */
	items: { label: string; value: number }[]
	/** 脚注备注（口径说明等）。 */
	note?: string
}

/** 记账卡（```expense 围栏；金额必须来自用户原话或工具结果，
 *  合计由 UI 确定性累加，模型不写合计）。 */
export interface ExpenseCardView {
	title: string
	/** 货币符号 / 代码（「¥」「CNY」；缺省不显示）。 */
	currency?: string
	/** 支出 1–20 笔，amount > 0。 */
	items: { name: string; amount: number; category?: string }[]
	/** 脚注备注（来源说明等）。 */
	note?: string
}

/** 目标进度卡（```goal 围栏；done / target 必须来自用户原话或工具结果，
 *  百分比由 UI 确定性计算，模型不写）。 */
export interface GoalCardView {
	title: string
	/** 计量单位（「元」「km」；缺省不显示）。 */
	unit?: string
	/** 目标值，> 0。 */
	target: number
	/** 已完成，≥ 0。 */
	done: number
	/** 截止日，真实日历日 `YYYY-MM-DD`（缺省不显示；剩余天数由 UI 算）。 */
	deadline?: string
	/** 里程碑，0–8 个。 */
	milestones?: { label: string; done?: boolean }[]
	/** 脚注备注。 */
	note?: string
}

/** 单位换算卡（```convert 围栏；换算值就是模型自己的回答，生成型内容）。 */
export interface ConvertCardView {
	/** 原值（180）。 */
	value: number
	/** 原单位（「磅」）。 */
	unit: string
	/** 换算目标，1–8 个。 */
	items: { unit: string; value: number }[]
	/** 脚注备注。 */
	note?: string
}

/** 链接收藏卡（```links 围栏；url 必须是真实 http(s) 链接，来自工具 /
 *  搜索结果或用户原话，不编域名；界面上点条目会打开链接）。 */
export interface LinksCardView {
	title?: string
	/** 链接 1–10 条。 */
	items: { name: string; url: string }[]
	/** 脚注备注。 */
	note?: string
}

/** 房贷计算卡（```loan 围栏；本金 / 利率 / 年限来自用户原话；
 *  **月供 / 利息不进围栏**——UI 按公式确定性推算）。 */
export interface LoanCardView {
	/** 卡片标题（「首套房」）。 */
	title?: string
	/** 贷款本金，单位万元（120 = 120 万）。 */
	principal: number
	/** 年利率，百分数（3.6 = 3.6%）。 */
	rate: number
	/** 贷款年限，整数 1–50。 */
	years: number
	/** 还款方式（缺省等额本息）。 */
	method?: "equal_payment" | "equal_principal"
	/** 脚注备注。 */
	note?: string
}

/** 健康指标卡（```bmi 围栏；身高体重来自用户原话；
 *  **BMI 数值与分级不进围栏**——UI 按身高体重算，分级按中国成人标准）。 */
export interface BmiCardView {
	/** 卡片标题（「体检记录」）。 */
	title?: string
	/** 身高，cm（80–250）。 */
	height: number
	/** 体重，kg（20–500）。 */
	weight: number
	/** 年龄（可选，只做展示）。 */
	age?: number
	/** 脚注备注。 */
	note?: string
}

/** 快捷键速查卡（```shortcut 围栏；按键与说明是生成型内容——模型知识或用户原话）。 */
export interface ShortcutCardView {
	/** 主题（「VS Code 常用」）。 */
	title?: string
	/** 快捷键 1–12 组。 */
	items: { keys: string; desc: string }[]
	/** 脚注备注。 */
	note?: string
}

/** 代码对比卡（```gitdiff 围栏；改动建议是模型自己的回答，生成型内容）。 */
export interface GitDiffCardView {
	/** 改动标题（「把回调改成 async/await」）。 */
	title?: string
	/** 语言名（缺省不显示角标）。 */
	lang?: string
	/** 改动行 1–60 行；op 只有 add / del / ctx。 */
	lines: { op: "add" | "del" | "ctx"; text: string }[]
	/** 脚注备注。 */
	note?: string
}

/** 决策卡（```decision 围栏；候选与结论是模型自己的回答；
 *  **占比不进围栏**——UI 按权重确定性归一）。 */
export interface DecisionCardView {
	/** 决策主题（「周末去哪」）。 */
	title?: string
	/** 候选 2–6 个；weight 要么全部写、要么全部不写。 */
	options: { label: string; weight?: number }[]
	/** 选中的候选，必须与某个 label 完全一致。 */
	chosen: string
	/** 一句话理由。 */
	reason?: string
	/** 脚注备注。 */
	note?: string
}

/** 时区对照卡（```worldclock 围栏；城市与 UTC 偏移是生成型内容，
 *  各地时刻由 UI 按渲染时刻推算，模型不写）。 */
export interface WorldClockCardView {
	/** 卡片主题（「跨国排会」）。 */
	title?: string
	/** 参照地称呼（「上海」；缺省「本机时间」）。 */
	me?: string
	/** 城市清单 1–8 个，offset 是 UTC 偏移小时（15 分钟步进，-12..14）。 */
	items: { city: string; offset: number }[]
	/** 脚注备注。 */
	note?: string
}

/** 密码卡（```password 围栏；只有参数进围栏，密码本体由 UI 在本机生成，
 *  模型永不写密码）。 */
export interface PasswordCardView {
	/** 用途标题（「WiFi 密码」）。 */
	title?: string
	/** 长度，整数 8–64。 */
	length: number
	/** 字符集（缺省全四类；给了必须非空、不重复）。 */
	sets?: ("upper" | "lower" | "digit" | "symbol")[]
	/** "ambiguous" = 剔除易混字符（0 O 1 l I）。 */
	exclude?: "ambiguous"
	/** 脚注备注。 */
	note?: string
}

/** Cron 表达式卡（```cron 围栏；表达式是生成型内容，
 *  未来触发时刻由 UI 按本机时区推算，模型不写）。 */
export interface CronCardView {
	/** 5 字段表达式（解析层校验合法性，不合法整卡拒绝）。 */
	expr: string
	/** 一句话人话描述。 */
	desc?: string
	/** 脚注备注。 */
	note?: string
}

/** 语录卡（```quote 围栏；纯生成型内容，同翻译先例）。 */
export interface QuoteCardView {
	/** 引文，1–200 字。 */
	text: string
	/** 作者。 */
	author?: string
	/** 出处。 */
	source?: string
	/** 译文 / 白话版。 */
	translated?: string
	/** 脚注备注。 */
	note?: string
}

/** 月历卡（```month 围栏；月份与标记来自用户原话，星期排版由 UI 按
 *  真实日历算；marks 的 date 必须落在该月内）。 */
export interface MonthCardView {
	/** 月份 `YYYY-MM`。 */
	month: string
	/** 卡片标题（「下个月」；缺省「YYYY 年 M 月」）。 */
	title?: string
	/** 标记日 0–12 条。 */
	marks: { date: string; label: string; kind?: "holiday" | "deadline" | "birthday" | "milestone" }[]
	/** 脚注备注。 */
	note?: string
}

/** 预算卡（```budget 围栏；金额来自用户原话或工具结果，合计与剩余由 UI 累加，
 *  模型不写「还能花多少」）。 */
export interface BudgetCardView {
	/** 预算主题（「本月预算」）。 */
	title?: string
	/** 货币符号（「¥」，只展示不换算）。 */
	currency?: string
	/** 分类 1–8 个；budget > 0，spent ≥ 0（超过 budget 界面标超支）。 */
	items: { category: string; budget: number; spent: number }[]
	/** 脚注备注。 */
	note?: string
}

/** 抽签卡（```pick 围栏；候选来自用户原话 / 助理整理，**抽中的结果由 UI 在本机
 *  随机抽**（同密码先例），围栏里出现 picked 整卡拒绝）。 */
export interface PickCardView {
	/** 抽签主题（「谁去买咖啡」）。 */
	title?: string
	/** 候选 2–10 个，名字不重复。 */
	options: string[]
	/** 脚注备注。 */
	note?: string
}

/** 测验卡（```quiz 围栏；题目与答案是生成型内容，同单词先例；答案在卡上点开）。 */
export interface QuizCardView {
	/** 测验主题（「前端面试自测」）。 */
	title?: string
	/** 题目 1–8 个。 */
	items: { q: string; a: string }[]
	/** 脚注备注。 */
	note?: string
}

/** 健身卡（```workout 围栏；训练计划是生成型内容，同食谱先例；总组数由 UI 累加，
 *  模型不写「共 N 组」）。 */
export interface WorkoutCardView {
	/** 训练主题（「居家练背」）。 */
	title?: string
	/** 元信息（时长 / 档位），三项全空则不收（同食谱 meta）。 */
	meta?: { duration?: string; level?: string }
	/** 动作 1–10 个；sets 是 1–20 的整数。 */
	items: { name: string; sets: number; reps: string; note?: string }[]
	/** 脚注备注。 */
	note?: string
}

/** 评分卡（```scorecard 围栏；各项得分是生成型内容（同决策先例），总分与百分比
 *  由 UI 推算；max 要么全部给、要么全部不给（缺省 5 分制），混写拒绝）。 */
export interface ScorecardCardView {
	/** 评估主题（「候选人评估」）。 */
	title?: string
	/** 评分项 1–10 个；score 0..max，max > 0（缺省 5）。 */
	items: { label: string; score: number; max?: number }[]
	/** 一句话总结论。 */
	verdict?: string
	/** 脚注备注。 */
	note?: string
}

/** 二维码卡（```qrcode 围栏；text 只来自用户原话或真实链接，**码由 UI 用本机
 *  编码器渲染**（同密码先例），解析层用同一编码器校验可编码性，编不出整卡拒绝）。 */
export interface QrcodeCardView {
	/** 要编码的内容（链接 / 文本，UTF-8 字节量须在编码器容量内）。 */
	text: string
	/** 标题（「会议室签到」）。 */
	label?: string
	/** 脚注备注。 */
	note?: string
}

/** 复利储蓄卡（```savings 围栏；本金 / 月存 / 利率 / 年限来自用户原话（同房贷先例），
 *  **未来价值与利息不进围栏**——UI 按月复利公式推算，模型不写）。 */
export interface SavingsCardView {
	/** 储蓄主题（「买车基金」）。 */
	title?: string
	/** 初始本金（元），≥ 0（缺省按 0，解析层回填）。 */
	principal: number
	/** 每月定存（元），≥ 0；两者至少一个 > 0（缺省按 0，解析层回填）。 */
	monthly: number
	/** 年利率 %，0 < rate ≤ 36。 */
	rate: number
	/** 年限，1–50 的整数。 */
	years: number
	/** 货币符号（「¥」，只展示不换算）。 */
	currency?: string
	/** 脚注备注。 */
	note?: string
}

/** 正则卡（```regex 围栏；pattern / 示例是生成型内容（同代码片段先例），
 *  **匹配结果不进围栏**——UI 用同一正则在示例上确定性求值；pattern 编译失败
 *  整卡拒绝（同 Cron 先例））。 */
export interface RegexCardView {
	/** 正则表达式（编译须通过）。 */
	pattern: string
	/** 标志字符，只认 i / m / s / u / d 的子集（g 由 UI 匹配时自加，y 不收）。 */
	flags?: string
	/** 测试示例 1–6 条（允许空串，超长拒绝）。 */
	samples: string[]
	/** 脚注备注。 */
	note?: string
}

/** 文本统计卡（```textstats 围栏；text 是用户原话或模型草稿（生成型内容），
 *  **各项统计不进围栏**——UI 按字 / 词 / 行确定性计数，模型不写「共 N 字」）。 */
export interface TextstatsCardView {
	/** 统计主题（「这段简介」）。 */
	title?: string
	/** 要统计的文本。 */
	text: string
	/** 脚注备注。 */
	note?: string
}

/** 睡眠周期卡（```sleep 围栏；时刻来自用户原话（同倒数日先例），
 *  **各档建议时刻不进围栏**——UI 按 90 分钟周期与入睡延迟推算，模型不写）。 */
export interface SleepCardView {
	/** wake = 想在这个点醒；bed = 打算在这个点睡。 */
	mode: "wake" | "bed"
	/** 目标时刻 `HH:MM`（24 小时制）。 */
	time: string
	/** 脚注备注。 */
	note?: string
}

/** 日出日落卡（```sun 围栏；地点 / 经纬度 / 时区 / 日期是常识参数（时区卡先例），
 *  **所有时刻不进围栏**——UI 按 NOAA 太阳算法推算，模型不写）。 */
export interface SunCardView {
	/** 地点名（「北京」），只作标题展示。 */
	place?: string
	/** 纬度，-90..90，北正。 */
	lat: number
	/** 经度，-180..180，东正。 */
	lon: number
	/** UTC 偏移小时（东正，15 分钟步进），缺省按本机时区。 */
	tz?: number
	/** 日历日 YYYY-MM-DD，缺省按今天。 */
	date?: string
	/** 脚注备注。 */
	note?: string
}

/** 代谢卡（```tdee 围栏；性别 / 年龄 / 身高 / 体重 / 活动档来自用户原话
 *  （健康指标卡先例），**BMR / TDEE / 营养素不进围栏**——UI 按
 *  Mifflin-St Jeor 公式推算，模型不写）。 */
export interface TdeeCardView {
	/** 生理性别（BMR 公式系数不同）。 */
	sex: "male" | "female"
	/** 年龄（岁）。 */
	age: number
	/** 身高（cm）。 */
	height: number
	/** 体重（kg）。 */
	weight: number
	/** 活动档（缺省 moderate）。 */
	activity?: "sedentary" | "light" | "moderate" | "active" | "athlete"
	/** 脚注备注。 */
	note?: string
}

/** 元素卡（```element 围栏；**围栏里只有原子序数**——符号 / 中文名 / 原子量 /
 *  类别 / 周期族全部取自内置 118 元素表（同密码先例：生成型内容由本机出），
 *  模型无从编造数据）。 */
export interface ElementCardView {
	/** 原子序数（1–118）。 */
	z: number
	/** 脚注备注。 */
	note?: string
}

/** 时间戳卡（```epoch 围栏；原始数值与单位来自用户原话（倒数日先例），
 *  **换算结果不进围栏**——UI 按本机时区换算本地 / UTC / 相对时间，模型不写）。 */
export interface EpochCardView {
	/** 用户给的原始数值（按 unit 口径）。 */
	ts: number
	/** 数值单位：s 秒（缺省）/ ms 毫秒。 */
	unit?: "s" | "ms"
	/** 标题（「这条日志的时间」）。 */
	label?: string
	/** 脚注备注。 */
	note?: string
}

/** 空气质量卡（```aqi 围栏；地点 / AQI / 污染物浓度来自用户原话或工具结果，
 *  **分级 / 颜色 / 建议不进围栏**——UI 按 HJ 633 六档口径映射，模型不写）。 */
export interface AqiCardView {
	/** 地点名（「上海」）。 */
	place: string
	/** AQI 数值（0–500）。 */
	aqi: number
	/** 各污染物浓度（μg/m³；CO 是 mg/m³）。只展示给了的。 */
	pm25?: number
	pm10?: number
	o3?: number
	no2?: number
	so2?: number
	co?: number
	/** 脚注备注。 */
	note?: string
}

/** Base64 卡（```base64 围栏；原文与方向来自用户原话，**编码结果不进围栏**——
 *  UI 用内置编码器本机算出，模型不写「编码后是 xxx」）。 */
export interface Base64CardView {
	/** 标题（「这段配置的 Base64」）。 */
	title?: string
	/** 原文（编码方向）或待解码串（解码方向）。 */
	text: string
	/** 方向：encode 编码 / decode 解码。 */
	mode: "encode" | "decode"
	/** 脚注备注。 */
	note?: string
}

/** 比价卡（```unitprice 围栏；商品 / 总价 / 规格来自用户原话，**单位价与排名不进
 *  围栏**——UI 按 price / qty 折算，只在同一规格内比高低）。 */
export interface UnitpriceCardView {
	/** 比价主题。 */
	title?: string
	/** 货币符号（「¥」，只展示不换算）。 */
	currency?: string
	/** 商品 2–8 件。 */
	items: { name: string; price: number; qty: number; unit?: string }[]
	/** 脚注备注。 */
	note?: string
}

/** 运动消耗卡（```burn 围栏；活动 / 时长 / 体重来自用户原话，**消耗热量不进围栏**
 *  ——UI 按内置 MET 表推算，模型不写「烧了 300 千卡」）。 */
export interface BurnCardView {
	/** 标题。 */
	title?: string
	/** 活动键（必须命中内置活动表）。 */
	activity: string
	/** 时长（分钟）。 */
	minutes: number
	/** 体重（kg）。 */
	weightKg: number
	/** 脚注备注。 */
	note?: string
}

/** 配速卡（```pace 围栏；距离与用时来自用户原话，**配速 / 速度 / 预测完赛时间不进
 *  围栏**——UI 算，模型不写「配速 5 分 30 秒」）。 */
export interface PaceCardView {
	/** 标题。 */
	title?: string
	/** 距离（km）。 */
	distanceKm: number
	/** 用时（秒）。 */
	durationSec: number
	/** 脚注备注。 */
	note?: string
}

/** 日期间隔卡（```datediff 围栏；两个日期来自用户原话，**天数 / 工作日数不进围栏**
 *  ——UI 算，模型不写「还有 45 天」）。 */
export interface DatediffCardView {
	/** 标题。 */
	title?: string
	/** 起始日 `YYYY-MM-DD`。 */
	from: string
	/** 结束日 `YYYY-MM-DD`。 */
	to: string
	/** 脚注备注。 */
	note?: string
}

/** 油费卡（```fuel 围栏；距离 / 油耗 / 油价来自用户原话，**油量与费用不进围栏**
 *  ——UI 算，模型不写「大约 300 块」）。 */
export interface FuelCardView {
	/** 标题。 */
	title?: string
	/** 距离（km）。 */
	distanceKm: number
	/** 油耗（L/100km）。 */
	consumption: number
	/** 油价（元/L）。 */
	price: number
	/** 币种符号（缺省 ¥）。 */
	currency?: string
	/** 脚注备注。 */
	note?: string
}

/** 百分比卡（```percent 围栏；两个数来自用户原话，**百分比与剩余不进围栏**
 *  ——UI 算，模型不写「占 40%」）。 */
export interface PercentCardView {
	/** 标题。 */
	title?: string
	/** 占比数（分子，≥ 0）。 */
	part: number
	/** 总数（分母，> 0）。 */
	whole: number
	/** 脚注备注。 */
	note?: string
}

/** 进制卡（```radix 围栏；数值与原进制来自用户原话，**各进制表示与位宽不进围栏**
 *  ——UI 算，模型不写「0xFF」）。 */
export interface RadixCardView {
	/** 数值（安全整数）。 */
	value: number
	/** 原进制（2–36，缺省 10）。 */
	base?: number
	/** 脚注备注。 */
	note?: string
}

/** 咖啡因卡（```caffeine 围栏；饮品 / 剂量 / 时间来自用户原话，**残留量与分档不进
 *  围栏**——UI 按 5 小时半衰期推算，模型不写「还剩 80mg」）。 */
export interface CaffeineCardView {
	/** 标题。 */
	title?: string
	/** 摄入（1–6 次）。 */
	items: { name: string; mg: number; at: string }[]
	/** 就寝时间（HH:MM，缺省 23:00）。 */
	bedtime?: string
	/** 脚注备注。 */
	note?: string
}

/** 年龄卡（```age 围栏；出生日来自用户原话且必须是已过去的真实日历日，
 *  **周岁 / 生肖 / 星座不进围栏**——UI 按本地日历算，模型不写「30 岁」）。 */
export interface AgeCardView {
	/** 出生日期 `YYYY-MM-DD`（不晚于今天）。 */
	date: string
	/** 标题。 */
	title?: string
	/** 脚注备注。 */
	note?: string
}

/** 税后工资卡（```salary 围栏；税前 / 五险一金 / 专项附加来自用户原话，
 *  **税额与到手不进围栏**——UI 按内置月度税率表算，模型不写「到手 2 万」）。 */
export interface SalaryCardView {
	/** 标题。 */
	title?: string
	/** 税前月薪（元）。 */
	gross: number
	/** 五险一金个人合计（元，缺省 0）。 */
	social?: number
	/** 专项附加扣除合计（元，缺省 0）。 */
	special?: number
	/** 币种符号（缺省 ¥）。 */
	currency?: string
	/** 脚注备注。 */
	note?: string
}

/** 饮水卡（```water 围栏；体重与杯量来自用户原话，**推荐量 / 合计 / 剩余不进
 *  围栏**——UI 按 30ml/kg 口径算，模型不写「还差 500ml」）。 */
export interface WaterCardView {
	/** 标题。 */
	title?: string
	/** 体重（kg）。 */
	weightKg: number
	/** 今天喝的（1–10 杯）。 */
	cups: { name: string; ml: number; at?: string }[]
	/** 脚注备注。 */
	note?: string
}

/** 下载时长卡（```download 围栏；大小与带宽来自用户原话，**耗时与换算不进
 *  围栏**——UI 按十进制口径统一换算，模型不写「大概一小时」。）。 */
export interface DownloadCardView {
	/** 标题。 */
	title?: string
	/** 文件大小。 */
	size: number
	/** 大小单位（KB / MB / GB / TB，缺省 MB）。 */
	sizeUnit?: "KB" | "MB" | "GB" | "TB"
	/** 带宽数值。 */
	speed: number
	/** 带宽单位（Kbps / Mbps / Gbps / KB/s / MB/s，缺省 Mbps）。 */
	speedUnit?: "Kbps" | "Mbps" | "Gbps" | "KB/s" | "MB/s"
	/** 脚注备注。 */
	note?: string
}

/** 加权成绩卡（```grade 围栏；分数与学分来自用户原话，**加权平均与学分合计
 *  不进围栏**——UI 算，模型不写「平均 89 分」。）。 */
export interface GradeCardView {
	/** 标题。 */
	title?: string
	/** 课程（1–20 门）。 */
	items: { name: string; score: number; credit: number }[]
	/** 脚注备注。 */
	note?: string
}

/** 配比缩放卡（```ratio 围栏；主料量与配比来自用户原话，**配料用量与总量
 *  不进围栏**——UI 按主料缩放，模型不写「水 360 克」）。 */
export interface RatioCardView {
	/** 标题。 */
	title?: string
	/** 主料名。 */
	baseName: string
	/** 主料量（基准份）。 */
	baseAmount: number
	/** 配料（1–6 味，per 相对主料）。 */
	items: { name: string; per: number }[]
	/** 单位符号（「g」「ml」，缺省不带单位）。 */
	unit?: string
	/** 脚注备注。 */
	note?: string
}

/** 算式求值卡（```calc 围栏；表达式来自用户原话，**结果不进围栏**——UI 本机
 *  按内置求值器算，模型不写「等于 42」）。 */
export interface CalcCardView {
	/** 标题。 */
	title?: string
	/** 算式（只认数字与 + - * / ^ ( ) %）。 */
	expr: string
	/** 单位符号（「元」「km」，缺省不带单位）。 */
	unit?: string
	/** 脚注备注。 */
	note?: string
}

/** 折扣满减卡（```discount 围栏；原价与折扣 / 满减参数来自用户原话，**实付与
 *  省了多少不进围栏**——UI 按「先折扣后满减、每满可叠加」推算）。 */
export interface DiscountCardView {
	/** 标题。 */
	title?: string
	/** 原价（元）。 */
	original: number
	/** 折扣（0.8 = 8 折；可省）。 */
	discount?: number
	/** 满减（每满 threshold 减 off，最多 3 档；可省）。 */
	tiers?: { threshold: number; off: number }[]
	/** 币种符号（「¥」，缺省 ¥）。 */
	currency?: string
	/** 脚注备注。 */
	note?: string
}

/** 倍速播放卡（```playback 围栏；时长与倍速来自用户原话，**倍速耗时与省下
 *  多少不进围栏**——UI 算，模型不写「1 小时 40 分」）。 */
export interface PlaybackCardView {
	/** 标题。 */
	title?: string
	/** 原时长（秒）。 */
	durationSec: number
	/** 倍速（播放器白名单档 1 / 1.25 / 1.5 / 1.75 / 2 / 2.5 / 3）。 */
	speed: number
	/** 脚注备注。 */
	note?: string
}

/** 到达时刻卡（```eta 围栏；出发时刻与各段耗时来自用户原话，**到达时刻不进
 *  围栏**——UI 按本机日历推算，跨午夜自动标次日，模型不写「18:40 到」）。 */
export interface EtaCardView {
	/** 标题。 */
	title?: string
	/** 出发时刻（HH:MM，今天）。 */
	depart: string
	/** 耗时段（1–4 个，按顺序累加）。 */
	legs: { minutes: number; label?: string }[]
	/** 脚注备注。 */
	note?: string
}

/** 两地直线距离卡（```distance 围栏；地名与经纬度是常识参数或地图工具结果，
 *  **距离不进围栏**——UI 按 haversine 推算，模型不写「约 1200 公里」）。 */
export interface DistanceCardView {
	/** 标题。 */
	title?: string
	/** 起点（地名 + 经纬度）。 */
	from: { name?: string; lat: number; lng: number }
	/** 终点（地名 + 经纬度）。 */
	to: { name?: string; lat: number; lng: number }
	/** 脚注备注。 */
	note?: string
}

/** 中文数字卡（```numcn 围栏；数值来自用户原话，**中文数字与大写金额不进围栏**
 *  ——UI 按万进制转写，模型不写「拾贰万叁仟」）。 */
export interface NumcnCardView {
	/** 数值（整数或 ≤ 2 位小数）。 */
	value: number
	/** 币种符号（给「¥」才出人民币大写行）。 */
	currency?: string
	/** 脚注备注。 */
	note?: string
}

/** 分期年化卡（```installment 围栏；本金 / 期数 / 每期费率来自用户原话，
 *  **每期还款 / 总手续费 / 实际年化不进围栏**——UI 按等本等费与 IRR 推算）。 */
export interface InstallmentCardView {
	/** 标题。 */
	title?: string
	/** 分期本金（元）。 */
	principal: number
	/** 期数（月，1–36）。 */
	months: number
	/** 每期手续费率（0.006 = 每期 0.6%）。 */
	feeRate: number
	/** 币种符号（缺省 ¥）。 */
	currency?: string
	/** 脚注备注。 */
	note?: string
}

/** 孕周卡（```pregnancy 围栏；末次月经来自用户原话，**孕周 / 预产期 / 阶段
 *  不进围栏**——UI 按本地日历推算，模型不写「孕 12 周」）。 */
export interface PregnancyCardView {
	/** 末次月经第一天 `YYYY-MM-DD`（不晚于今天）。 */
	lmp: string
	/** 称呼（「宝宝」）。 */
	title?: string
	/** 脚注备注。 */
	note?: string
}

/** 身份证解析卡（```idcard 围栏；号码来自用户原话，**校验结论 / 出生日期 /
 *  性别 / 省份不进围栏**——UI 按 GB 11643 校验位与内置省码表推算，卡上号码打码）。 */
export interface IdcardCardView {
	/** 18 位身份证号（UI 侧打码展示，完整号码不出卡）。 */
	id: string
	/** 标题。 */
	title?: string
	/** 脚注备注。 */
	note?: string
}

/** 周数卡（```weeknum 围栏；日期来自用户原话，**ISO 周数与年内第几天不进
 *  围栏**——UI 按 ISO 8601 推算，模型不写「第 46 周」）。 */
export interface WeeknumCardView {
	/** 日期 `YYYY-MM-DD`。 */
	date: string
	/** 脚注备注。 */
	note?: string
}

/** 小费分摊卡（```tip 围栏；账单 / 小费率 / 人数来自用户原话，**小费额 / 总额 /
 *  每人金额不进围栏**——UI 按每人向上取整到分推算，模型不写「每人 28 块」）。 */
export interface TipCardView {
	/** 标题。 */
	title?: string
	/** 账单（元）。 */
	bill: number
	/** 小费率（0.15 = 15%；可省 = 不给小费）。 */
	tipRate?: number
	/** 人数（1–30）。 */
	people: number
	/** 币种符号（缺省 ¥）。 */
	currency?: string
	/** 脚注备注。 */
	note?: string
}

/** 价税分离卡（```vat 围栏；金额 / 税率 / 方向来自用户原话，**税额与对方金额
 *  不进围栏**——UI 按含税 ÷ (1+税率) 或不含税 × 税率推算，模型不写「税额 56.6」）。 */
export interface VatCardView {
	/** 标题。 */
	title?: string
	/** 金额（元，按 mode 解释是含税还是不含税）。 */
	amount: number
	/** 税率（0.13 = 13%）。 */
	rate: number
	/** 方向：invent = 金额是含税价（缺省）、ex = 金额是不含税价。 */
	mode?: "invent" | "ex"
	/** 币种符号（缺省 ¥）。 */
	currency?: string
	/** 脚注备注。 */
	note?: string
}

/** 目标分数卡（```target 围栏；目标 / 已得分数与权重 / 剩余权重来自用户原话，
 *  **剩余部分要考多少不进围栏**——UI 按加权口径反推，模型不写「期末得考 92」）。 */
export interface TargetCardView {
	/** 标题。 */
	title?: string
	/** 目标总分（与 score 同口径）。 */
	target: number
	/** 已出分的组成部分（名 / 已得分 / 权重）。 */
	items: { name: string; score: number; weight: number }[]
	/** 剩余部分的权重。 */
	remainingWeight: number
	/** 剩余部分的名称（「期末」）。 */
	remainingName?: string
	/** 满分（缺省 100）。 */
	max?: number
	/** 脚注备注。 */
	note?: string
}

/** 步数换算卡（```steps 围栏；步数与可选身高 / 体重来自用户原话或计步工具结果，
 *  **距离与热量不进围栏**——UI 按步幅 × 0.414 与步行 MET 推算，模型不写「约 3.5 公里」）。 */
export interface StepsCardView {
	/** 标题。 */
	title?: string
	/** 步数。 */
	steps: number
	/** 身高（cm，可省 = 按 170 估步幅并明示）。 */
	heightCm?: number
	/** 体重（kg，可省 = 按 60 估热量并明示）。 */
	weightKg?: number
	/** 脚注备注。 */
	note?: string
}

/** 购买力换算卡（```inflate 围栏；金额 / 年通胀率 / 年限来自用户原话，**等价金额
 *  不进围栏**——UI 按年复利折算，模型不写「相当于 134 块」）。 */
export interface InflateCardView {
	/** 标题。 */
	title?: string
	/** 金额（元）。 */
	amount: number
	/** 年通胀率（0.03 = 3%）。 */
	rate: number
	/** 年限（1–80）。 */
	years: number
	/** 方向：later = 今天的钱放到 N 年后（缺省）、earlier = N 年前的钱折回今天。 */
	mode?: "later" | "earlier"
	/** 币种符号（缺省 ¥）。 */
	currency?: string
	/** 脚注备注。 */
	note?: string
}

/** 时薪换算卡（```hourly 围栏；月薪与可选工时 / 计薪天来自用户原话，**时薪与
 *  日薪不进围栏**——UI 按 21.75 计薪天 ÷ 8 小时折算，模型不写「时薪 80」）。 */
export interface HourlyCardView {
	/** 标题。 */
	title?: string
	/** 月薪（元）。 */
	monthly: number
	/** 每天工时（小时，4–16，缺省 8）。 */
	hoursPerDay?: number
	/** 每月计薪天数（1–31，缺省 21.75）。 */
	daysPerMonth?: number
	/** 币种符号（缺省 ¥）。 */
	currency?: string
	/** 脚注备注。 */
	note?: string
}

/** 加班费卡（```overtime 围栏；月薪或时薪 / 加班小时 / 类型来自用户原话，
 *  **加班费金额不进围栏**——UI 按《劳动法》44 条 1.5/2/3 倍算，模型不写「应得 360」）。 */
export interface OvertimeCardView {
	/** 标题。 */
	title?: string
	/** 月薪（元；没给时薪时用它折基数）。 */
	monthly?: number
	/** 时薪（元；给了直接当基数，优先于 monthly）。 */
	hourly?: number
	/** 加班小时数（0.5 步进以内的小数可，上限 1000）。 */
	hours: number
	/** 加班类型：workday 平时 / restday 休息日 / holiday 法定节假日（缺省 workday）。 */
	kind?: "workday" | "restday" | "holiday"
	/** 币种符号（缺省 ¥）。 */
	currency?: string
	/** 脚注备注。 */
	note?: string
}

/** 涂料用量卡（```paint 围栏；房间尺寸 / 门窗面积 / 涂布面积 / 遍数来自用户原话
 *  或工具结果，**用量与桶数不进围栏**——UI 按墙面 × 遍数 ÷ 涂布面积算，模型不写「要 2 桶」）。 */
export interface PaintCardView {
	/** 标题。 */
	title?: string
	/** 房间长（米）。 */
	lengthM: number
	/** 房间宽（米）。 */
	widthM: number
	/** 房间高（米，缺省 2.8）。 */
	heightM?: number
	/** 门窗等不刷面积（m²，缺省 0）。 */
	openingsM2?: number
	/** 每升涂布面积（m²/L，2–40，缺省 12）。 */
	coveragePerL?: number
	/** 遍数（1–4，缺省 2）。 */
	coats?: number
	/** 脚注备注。 */
	note?: string
}

/** 热量缺口卡（```deficit 围栏；体重 / 目标 / 日均缺口来自用户原话，**所需天数
 *  不进围栏**——UI 按 1 kg 脂肪 ≈ 7700 千卡折算，模型不写「大概 10 周」）。 */
export interface DeficitCardView {
	/** 标题。 */
	title?: string
	/** 当前体重（kg）。 */
	nowKg: number
	/** 目标体重（kg；与 loseKg 二选一，都给时按 goal 算）。 */
	goalKg?: number
	/** 想减的重量（kg；goalKg 没给时用这个）。 */
	loseKg?: number
	/** 日均热量缺口（kcal，200–2000，缺省 500）。 */
	dailyDeficit?: number
	/** 脚注备注。 */
	note?: string
}

/** 电费估算卡（```power 围栏；功率 / 每天小时 / 电价 / 台数来自用户原话，
 *  **耗电量与电费不进围栏**——UI 按 功率 × 台数 × 小时 ÷ 1000 算）。 */
export interface PowerCardView {
	/** 标题。 */
	title?: string
	/** 单台功率（瓦，1–20000）。 */
	watts: number
	/** 每天使用小时（0.1–24，缺省 8）。 */
	hoursPerDay?: number
	/** 电价（元/度，0.05–5，缺省 0.6）。 */
	pricePerKwh?: number
	/** 台数（1–100 整数，缺省 1）。 */
	count?: number
	/** 脚注备注。 */
	note?: string
}

/** 停车费卡（```parking 围栏；时刻 / 费率 / 免费分钟 / 封顶来自用户原话，
 *  **计费时长与金额不进围栏**——UI 按半小时向上取整算）。 */
export interface ParkingCardView {
	/** 标题。 */
	title?: string
	/** 入场时刻（HH:MM）。 */
	enter: string
	/** 出场时刻（HH:MM；早于入场按次日）。 */
	exit: string
	/** 每小时费率（元，0.5–200）。 */
	ratePerHour: number
	/** 免费时长（分钟，0–240 整数，缺省 0）。 */
	freeMinutes?: number
	/** 单次封顶（元，可省）。 */
	cap?: number
	/** 脚注备注。 */
	note?: string
}

/** 瓷砖用量卡（```tile 围栏；面积 / 规格 / 损耗 / 每箱片数来自用户原话，
 *  **片数与箱数不进围栏**——UI 按面积 ÷ 单片面积 × (1+损耗) 向上取整算）。 */
export interface TileCardView {
	/** 标题。 */
	title?: string
	/** 铺贴面积（m²，0.5–1000）。 */
	areaM2: number
	/** 砖长（厘米，5–200，缺省 60）。 */
	tileLengthCm?: number
	/** 砖宽（厘米，5–200，缺省 60）。 */
	tileWidthCm?: number
	/** 损耗率（%，0–30 整数，缺省 8）。 */
	wastePct?: number
	/** 每箱片数（1–50 整数，可省）。 */
	perBox?: number
	/** 脚注备注。 */
	note?: string
}

/** 体脂率卡（```bodyfat 围栏；围度来自用户原话，**体脂率与脂肪量不进围栏**——
 *  UI 按美国海军围度公式算，分级按 ACE 参考区间）。 */
export interface BodyFatCardView {
	/** 标题。 */
	title?: string
	/** 性别。 */
	sex: "male" | "female"
	/** 身高（厘米，100–250）。 */
	heightCm: number
	/** 腰围（厘米，50–200）。 */
	waistCm: number
	/** 颈围（厘米，20–80）。 */
	neckCm: number
	/** 臀围（厘米，女性必填、男性忽略）。 */
	hipCm?: number
	/** 体重（公斤，可省；给了才出脂肪量 / 去脂体重）。 */
	weightKg?: number
	/** 脚注备注。 */
	note?: string
}

/** 订阅账单卡（```subscription 围栏；名称 / 金额 / 周期来自用户原话，
 *  **年支出与月均不进围栏**——UI 按周期折算到年）。 */
export interface SubscriptionCardView {
	/** 标题。 */
	title?: string
	/** 订阅条目（1–8 项）。 */
	items: {
		/** 订阅名（≤ 30 字）。 */
		name: string
		/** 每次扣费金额（元）。 */
		amount: number
		/** 扣费周期。 */
		cycle: "week" | "month" | "quarter" | "year"
	}[]
	/** 币种符号（缺省 ¥）。 */
	currency?: string
	/** 脚注备注。 */
	note?: string
}

/** 颜色对比度卡（```contrast 围栏；两个色值来自用户原话，**对比度与各档
 *  通过与否不进围栏**——UI 按 WCAG 2.x 相对亮度算）。 */
export interface ContrastCardView {
	/** 标题。 */
	title?: string
	/** 前景色（#RGB 或 #RRGGBB）。 */
	fg: string
	/** 背景色（#RGB 或 #RRGGBB）。 */
	bg: string
	/** 脚注备注。 */
	note?: string
}

/** 1RM 估算卡（```onerepmax 围栏；重量与次数来自用户原话，**1RM 与训练表
 *  不进围栏**——UI 按 Brzycki 公式算）。 */
export interface OneRepMaxCardView {
	/** 标题。 */
	title?: string
	/** 举起的重量（kg，1–500）。 */
	weightKg: number
	/** 完成的次数（1–15 整数）。 */
	reps: number
	/** 脚注备注。 */
	note?: string
}

/** 宏量营养素卡（```macros 围栏；热量 / 体重 / 目标来自用户原话，**克数与
 *  占比不进围栏**——UI 按蛋白 g/kg + 脂肪 25% 算）。 */
export interface MacrosCardView {
	/** 标题。 */
	title?: string
	/** 每日总热量（kcal，500–10000）。 */
	kcal: number
	/** 体重（kg，20–300）。 */
	weightKg: number
	/** 目标（缺省 maintain）。 */
	goal?: "cut" | "maintain" | "bulk"
	/** 脚注备注。 */
	note?: string
}

/** IPv4 子网卡（```subnet 围栏；IP 与掩码位数来自用户原话，**网络地址 /
 *  广播地址 / 主机数不进围栏**——UI 按位运算算）。 */
export interface SubnetCardView {
	/** 标题。 */
	title?: string
	/** IPv4 地址（点分十进制）。 */
	ip: string
	/** 掩码位数（0–32 整数）。 */
	prefix: number
	/** 脚注备注。 */
	note?: string
}

/** 回本与回报卡（```roi 围栏；投入与月净收益来自用户原话，**回本月份与
 *  回报率不进围栏**——UI 按线性口径算）。 */
export interface RoiCardView {
	/** 标题。 */
	title?: string
	/** 一次性投入（元，1–1e9）。 */
	invest: number
	/** 每月净收益（元，> 0）。 */
	monthlyProfit: number
	/** 币种符号（缺省 ¥）。 */
	currency?: string
	/** 脚注备注。 */
	note?: string
}

/** Notion / 知识库文档卡片（```notion 或 ```doc 围栏；标题 / 空间 / 链接来自真实连接器结果或用户原话）。 */
export interface DocCardView {
	/** 文档标题（如 System Design Guidelines）。 */
	title: string
	/** 所属空间 / 文件夹（如 Teamspaces）。 */
	workspace?: string
	/** 顶部 Emoji 图标（如 🎨）。 */
	emoji?: string
	/** 外部文档链接（真实 http(s) URL）。 */
	url?: string
	/** 来源徽标（缺省 notion）。 */
	source?: "notion" | "docs" | "obsidian" | "doc"
	/** 文档摘录。 */
	excerpt?: string
	/** 最近更新时间。 */
	updated?: string
	/** 脚注备注。 */
	note?: string
}

/** 任务结果里的富卡片（每种卡的数据都已校验，直接交给首方组件渲染）。 */
export interface MermaidCardView {
	/** Mermaid 源码（flowchart / sequenceDiagram / …）。 */
	code: string
}

/** 合并卡：同一个意思的多种读数共用一个卡片类型（旧围栏名保留为别名）。
 *  解析层把 `compare` / `decision` / `scorecard` 都落到 `rank`，卡面按 variant 选读数。 */
export type RankCardView =
  | { variant: "compare"; data: CompareCardView }
  | { variant: "decision"; data: DecisionCardView }
  | { variant: "scorecard"; data: ScorecardCardView }

/** 合并卡：借钱怎么还（`loan` 房贷 / `installment` 分期年化）。 */
export type DebtCardView =
  | { variant: "loan"; data: LoanCardView }
  | { variant: "installment"; data: InstallmentCardView }

/** 合并卡：饭钱怎么分（`split` 分账 / `tip` 小费分摊）。 */
export type BillCardView =
  | { variant: "split"; data: SplitCardView }
  | { variant: "tip"; data: TipCardView }

/** 合并卡：日期类读数（`countdown` / `datediff` / `weeknum`）。 */
export type DateCardView =
  | { variant: "countdown"; data: CountdownCardView }
  | { variant: "datediff"; data: DatediffCardView }
  | { variant: "weeknum"; data: WeeknumCardView }

/** 合并卡：一个值 → 多种表示（`convert` / `base64` / `radix` / `numcn` / `epoch`）。 */
export type RepCardView =
  | { variant: "convert"; data: ConvertCardView }
  | { variant: "base64"; data: Base64CardView }
  | { variant: "radix"; data: RadixCardView }
  | { variant: "numcn"; data: NumcnCardView }
  | { variant: "epoch"; data: EpochCardView }

/** 合并卡：工资口径（`salary` 税后 / `hourly` 时薪 / `overtime` 加班费）。 */
export type PayCardView =
  | { variant: "salary"; data: SalaryCardView }
  | { variant: "hourly"; data: HourlyCardView }
  | { variant: "overtime"; data: OvertimeCardView }

/** 合并卡：面积 → 买多少材料（`paint` 涂料 / `tile` 瓷砖）。 */
export type MaterialCardView =
  | { variant: "paint"; data: PaintCardView }
  | { variant: "tile"; data: TileCardView }

/** 合并卡的源围栏名：`type + variant` 还原模型当初写的围栏名（`debt`+`loan` →
 * `loan`）；非合并卡返回 undefined。快捷追问与索引搜索靠它保持旧围栏名可用——
 * 合并后 `card.type` 已是 `debt` 这类统称，按它查就是查不到。 */
export function mergedCardFence(card: CardView): string | undefined {
  return "variant" in card.data ? card.data.variant : undefined
}

/** 任务结果里的富卡片（每种卡的数据都已校验，直接交给首方组件渲染）。 */
export type CardView =
  | { type: "map"; data: MapCardView }
  | { type: "stock"; data: StockCardView }
  | { type: "event"; data: EventCardView }
  | { type: "calendar"; data: CalendarCardView }
  | { type: "boarding"; data: BoardingCardView }
  | { type: "receipt"; data: ReceiptCardView }
  | { type: "mail"; data: MailCardView }
  | { type: "heart"; data: HeartCardView }
  | { type: "focus"; data: FocusCardView }
  | { type: "parcel"; data: ParcelCardView }
  | { type: "cart"; data: CartCardView }
  | { type: "todo"; data: TodoCardView }
  | { type: "countdown"; data: CountdownCardView }
  | { type: "translate"; data: TranslateCardView }
  | { type: "recipe"; data: RecipeCardView }
  | { type: "music"; data: MusicCardView }
  | { type: "fx"; data: FxCardView }
  | { type: "word"; data: WordCardView }
  | { type: "compare"; data: CompareCardView }
  | { type: "trip"; data: TripCardView }
  | { type: "palette"; data: PaletteCardView }
  | { type: "timeline"; data: TimelineCardView }
  | { type: "habit"; data: HabitCardView }
  | { type: "snippet"; data: SnippetCardView }
  | { type: "meeting"; data: MeetingCardView }
  | { type: "split"; data: SplitCardView }
  | { type: "chart"; data: ChartCardView }
  | { type: "expense"; data: ExpenseCardView }
  | { type: "goal"; data: GoalCardView }
  | { type: "convert"; data: ConvertCardView }
  | { type: "links"; data: LinksCardView }
  | { type: "loan"; data: LoanCardView }
  | { type: "bmi"; data: BmiCardView }
  | { type: "shortcut"; data: ShortcutCardView }
  | { type: "gitdiff"; data: GitDiffCardView }
  | { type: "decision"; data: DecisionCardView }
  | { type: "worldclock"; data: WorldClockCardView }
  | { type: "password"; data: PasswordCardView }
  | { type: "cron"; data: CronCardView }
  | { type: "quote"; data: QuoteCardView }
  | { type: "month"; data: MonthCardView }
  | { type: "budget"; data: BudgetCardView }
  | { type: "pick"; data: PickCardView }
  | { type: "quiz"; data: QuizCardView }
  | { type: "workout"; data: WorkoutCardView }
  | { type: "scorecard"; data: ScorecardCardView }
  | { type: "qrcode"; data: QrcodeCardView }
  | { type: "savings"; data: SavingsCardView }
  | { type: "regex"; data: RegexCardView }
  | { type: "textstats"; data: TextstatsCardView }
  | { type: "sleep"; data: SleepCardView }
  | { type: "sun"; data: SunCardView }
  | { type: "tdee"; data: TdeeCardView }
  | { type: "element"; data: ElementCardView }
  | { type: "epoch"; data: EpochCardView }
  | { type: "aqi"; data: AqiCardView }
  | { type: "base64"; data: Base64CardView }
  | { type: "unitprice"; data: UnitpriceCardView }
  | { type: "burn"; data: BurnCardView }
  | { type: "pace"; data: PaceCardView }
  | { type: "datediff"; data: DatediffCardView }
  | { type: "fuel"; data: FuelCardView }
  | { type: "percent"; data: PercentCardView }
  | { type: "radix"; data: RadixCardView }
  | { type: "caffeine"; data: CaffeineCardView }
  | { type: "age"; data: AgeCardView }
  | { type: "salary"; data: SalaryCardView }
  | { type: "water"; data: WaterCardView }
  | { type: "download"; data: DownloadCardView }
  | { type: "grade"; data: GradeCardView }
  | { type: "ratio"; data: RatioCardView }
  | { type: "calc"; data: CalcCardView }
  | { type: "discount"; data: DiscountCardView }
  | { type: "playback"; data: PlaybackCardView }
  | { type: "eta"; data: EtaCardView }
  | { type: "distance"; data: DistanceCardView }
  | { type: "numcn"; data: NumcnCardView }
  | { type: "installment"; data: InstallmentCardView }
  | { type: "pregnancy"; data: PregnancyCardView }
  | { type: "idcard"; data: IdcardCardView }
  | { type: "weeknum"; data: WeeknumCardView }
  | { type: "tip"; data: TipCardView }
  | { type: "vat"; data: VatCardView }
  | { type: "target"; data: TargetCardView }
  | { type: "steps"; data: StepsCardView }
  | { type: "inflate"; data: InflateCardView }
  | { type: "hourly"; data: HourlyCardView }
  | { type: "overtime"; data: OvertimeCardView }
  | { type: "paint"; data: PaintCardView }
  | { type: "deficit"; data: DeficitCardView }
  | { type: "power"; data: PowerCardView }
  | { type: "parking"; data: ParkingCardView }
  | { type: "tile"; data: TileCardView }
  | { type: "bodyfat"; data: BodyFatCardView }
  | { type: "subscription"; data: SubscriptionCardView }
  | { type: "contrast"; data: ContrastCardView }
  | { type: "onerepmax"; data: OneRepMaxCardView }
  | { type: "macros"; data: MacrosCardView }
  | { type: "subnet"; data: SubnetCardView }
  | { type: "roi"; data: RoiCardView }
  | { type: "rank"; data: RankCardView }
  | { type: "debt"; data: DebtCardView }
  | { type: "bill"; data: BillCardView }
  | { type: "date"; data: DateCardView }
  | { type: "rep"; data: RepCardView }
  | { type: "pay"; data: PayCardView }
  | { type: "material"; data: MaterialCardView }
  | { type: "doc"; data: DocCardView }
  | { type: "mermaid"; data: MermaidCardView }

type MessageBody = {
  id: string
  kind: "user"
  text: string
  /** 编辑重发的锚：该消息在 CLI 对话 feed 里的 user 行 seq（随流启动回执
   *  回填）。没有它（升级前的旧消息）编辑退回普通发送。 */
  feedSeq?: number
  /** 原地编辑的时点：非空 = 气泡播一次换文脉冲并视为已编辑。 */
  editedAt?: number
  /** 引用的消息快照（发送时正文带同一份 blockquote，渲染时据此出引用 chip
   *  并把正文里的引用头折叠掉）。id 是被引消息，点 chip 跳回原处。 */
  quote?: { id: string; who: string; at?: number; text: string }
} | {
  id: string
  kind: "bot"
  text: string
  /** Server-resolved task/thread binding for streaming A2UI replies. */
  taskId?: string
  streamId?: string
  streamComplete?: boolean
} | {
  id: string
  kind: "system"
  text: string
  /** 失败任务可重试：携带原始 prompt，点击「重试」据此重发一次任务。 */
  retry?: { text: string }
} | {
  /** 富卡片：任务结果里的结构化围栏，数据已通过严格校验。 */
  id: string
  kind: "card"
  card: CardView
} | {
  /** 审批卡：任务停在审批闸门时由 App 推入，内容实时读宿主快照。 */
  id: string
  kind: "approval"
  approvalId: string
  taskId: string
} | {
  /** 提问卡：ask_user（Pally Kit，ADR-0047）弹出的问题，内容实时读宿主快照。 */
  id: string
  kind: "ask"
  requestId: string
  taskId?: string
} | {
  /** 天气卡：模型经搜索产出的结构化天气数据（```weather 围栏）。 */
  id: string
  kind: "weather"
  /** 请求的城市（模型原话里的名字）。 */
  city: string
  /** 预报天数（1..7；指令省略时按 1）。 */
  days: number
  /** loading = 等宿主回数据；ready = 有真数据；error = 失败（如实显示原因）。 */
  state: "loading" | "ready" | "error"
  data?: WeatherView
  error?: string
}

/** 一条消息上的贴纸：每条消息最多一张；`by` = 谁贴的（me = 当前用户，bot = 助理）。 */
export interface Sticker {
  e: string
  by: "me" | "bot"
}

/** 消息的公共字段：每种消息都带发送时间戳（毫秒，缺失则不显示时间）与一张贴纸。 */
export type Message = MessageBody & { sentAt?: number; sticker?: Sticker }

export interface Bot extends Look {
  id: string
  name: string
  desc?: string
  time: string
  unread?: boolean
  pinned?: boolean
  messages: Message[]
  /** 该助理绑定的模型（模型 id；缺省 = 跟随全局默认模型）。 */
  model?: string
  /** Soul 人格底稿镜像（真源在 CLI souls 表；模型的 soul_note 追加会使
   *  本镜像过期，编辑时必须经 requestSoul 现取）。 */
  soul?: string
}

export const APPS: Record<AppId, {
  name: string
  bg: string
  fg: string
  glyph: string
  icon?: "heart" | "note" | "reminders" | "weather" | "calendar" | "notes" | "mail" | "maps" | "map-pin" | "photos" | "gmail" | "outlook"
}> = {
  reminders: {
    name: "Apple 提醒事项",
    bg: "#FFFFFF",
    fg: "#007AFF",
    glyph: "",
    icon: "reminders",
  },
  calendar: {
    name: "Apple 日历",
    bg: "#FFFFFF",
    fg: "#FF3B30",
    glyph: "",
    icon: "calendar",
  },
  health: {
    name: "Apple 健康",
    bg: "#FFFFFF",
    fg: "#FF2D55",
    glyph: "",
    icon: "heart",
  },
  // ADR-0043：定位不是 Apple App 的连接器，而是「取一次位置」的本机能力
  // （两端宿主都读系统定位）。开关在设置里，授权框文案由宿主 plist 给。
  location: {
    name: "位置",
    bg: "#FFFFFF",
    fg: "#0A84FF",
    glyph: "",
    icon: "map-pin",
  },
  photos: {
    name: "Apple 照片",
    bg: "#FFFFFF",
    fg: "#FF9500",
    glyph: "",
    icon: "photos",
  },
  home: {
    name: "Apple 家庭",
    bg: "#FFFFFF",
    fg: "#FF9500",
    glyph: "",
  },
  music: {
    name: "Apple 音乐",
    bg: "linear-gradient(180deg,#FC5C7D,#FA233B)",
    fg: "#fff",
    glyph: "",
    icon: "note",
  },
  weather: {
    name: "Apple 天气",
    bg: "linear-gradient(180deg,#368BEE,#5DB6F7)",
    fg: "#fff",
    glyph: "",
    icon: "weather",
  },
  notes: {
    name: "Apple 备忘录",
    bg: "#FFFFFF",
    fg: "#F5C518",
    glyph: "",
    icon: "notes",
  },
  mail: {
    name: "Apple 邮件",
    bg: "linear-gradient(180deg,#1976D2,#0D47A1)",
    fg: "#fff",
    glyph: "",
    icon: "mail",
  },
  maps: {
    name: "Apple 地图",
    bg: "#FFFFFF",
    fg: "#34C759",
    glyph: "",
    icon: "maps",
  },
  gmail: { name: "Gmail", bg: "#FFFFFF", fg: "#EA4335", glyph: "M", icon: "gmail" },
  outlook: { name: "Outlook", bg: "#0078D4", fg: "#FFFFFF", glyph: "O", icon: "outlook" },
  gcal: { name: "Google 日历", bg: "#FFFFFF", fg: "#4285F4", glyph: "31" },
  "outlook-calendar": { name: "Outlook 日历", bg: "#0078D4", fg: "#FFFFFF", glyph: "31" },
  // 国内生活与出行 MCP
  didi: { name: "滴滴出行", bg: "#FF7D00", fg: "#FFFFFF", glyph: "滴" },
  amap: { name: "高德地图", bg: "#0091FF", fg: "#FFFFFF", glyph: "高" },
  baidumap: { name: "百度地图", bg: "#2E5BFF", fg: "#FFFFFF", glyph: "度" },
  luckin: { name: "瑞幸咖啡", bg: "#0B1A42", fg: "#FFFFFF", glyph: "鹿" },
  mcdonalds: { name: "麦当劳", bg: "#DA291C", fg: "#FFC72C", glyph: "M" },
  meituan: { name: "美团", bg: "#FFD100", fg: "#111111", glyph: "美" },
  eleme: { name: "饿了么", bg: "#0096FF", fg: "#FFFFFF", glyph: "饿" },
  dianping: { name: "大众点评", bg: "#FF6633", fg: "#FFFFFF", glyph: "评" },
  starbucks: { name: "星巴克", bg: "#00704A", fg: "#FFFFFF", glyph: "星" },
  "12306": { name: "铁路 12306", bg: "#2B6CB0", fg: "#FFFFFF", glyph: "铁" },
  ctrip: { name: "携程旅行", bg: "#2577E3", fg: "#FFFFFF", glyph: "携" },
  fliggy: { name: "飞猪旅行", bg: "#FFCC00", fg: "#111111", glyph: "猪" },
  variflight: { name: "飞常准", bg: "#1E62D0", fg: "#FFFFFF", glyph: "飞" },
  kuaidi100: { name: "快递 100", bg: "#3278F6", fg: "#FFFFFF", glyph: "递" },
  xiaohongshu: { name: "小红书", bg: "#FF2442", fg: "#FFFFFF", glyph: "红" },
  bilibili: { name: "哔哩哔哩", bg: "#FB7299", fg: "#FFFFFF", glyph: "B" },
  douban: { name: "豆瓣", bg: "#007722", fg: "#FFFFFF", glyph: "豆" },
  alipay: { name: "支付宝", bg: "#1677FF", fg: "#FFFFFF", glyph: "支" },
  // 文档与协作办公 MCP
  notion: { name: "Notion", bg: "#191919", fg: "#FFFFFF", glyph: "N" },
  feishu: { name: "飞书文档", bg: "#3370FF", fg: "#FFFFFF", glyph: "飞" },
  dingtalk: { name: "钉钉", bg: "#0089FF", fg: "#FFFFFF", glyph: "钉" },
  wecom: { name: "企业微信", bg: "#2E7CF6", fg: "#FFFFFF", glyph: "企" },
  yuque: { name: "语雀", bg: "#00B96B", fg: "#FFFFFF", glyph: "雀" },
  flomo: { name: "flomo 浮墨", bg: "#30CF79", fg: "#FFFFFF", glyph: "f" },
  obsidian: { name: "Obsidian", bg: "#7C3AED", fg: "#FFFFFF", glyph: "Ob" },
  gdrive: { name: "Google Drive", bg: "#0F9D58", fg: "#FFFFFF", glyph: "GD" },
  gdocs: { name: "Google Docs", bg: "#4285F4", fg: "#FFFFFF", glyph: "Do" },
  gsheets: { name: "Google Sheets", bg: "#0F9D58", fg: "#FFFFFF", glyph: "Sh" },
  slack: { name: "Slack", bg: "#4A154B", fg: "#FFFFFF", glyph: "#" },
  discord: { name: "Discord", bg: "#5865F2", fg: "#FFFFFF", glyph: "Dc" },
  zoom: { name: "Zoom", bg: "#0B5CFF", fg: "#FFFFFF", glyph: "Zm" },
  airtable: { name: "Airtable", bg: "#18BFFF", fg: "#FFFFFF", glyph: "At" },
  // 研发与代码工具 MCP
  github: { name: "GitHub", bg: "#1F2328", fg: "#FFFFFF", glyph: "gh" },
  gitlab: { name: "GitLab", bg: "#FC6D26", fg: "#FFFFFF", glyph: "GL" },
  linear: { name: "Linear", bg: "#5E6AD2", fg: "#FFFFFF", glyph: "Ln" },
  jira: { name: "Jira", bg: "#0052CC", fg: "#FFFFFF", glyph: "Jr" },
  figma: { name: "Figma", bg: "#F24E1E", fg: "#FFFFFF", glyph: "Fg" },
  vercel: { name: "Vercel", bg: "#000000", fg: "#FFFFFF", glyph: "▲" },
  cloudflare: { name: "Cloudflare", bg: "#F38020", fg: "#FFFFFF", glyph: "cf" },
  supabase: { name: "Supabase", bg: "#3ECF8E", fg: "#111111", glyph: "Sb" },
  postgres: { name: "PostgreSQL", bg: "#336791", fg: "#FFFFFF", glyph: "PG" },
  docker: { name: "Docker", bg: "#2496ED", fg: "#FFFFFF", glyph: "Dk" },
  sentry: { name: "Sentry", bg: "#362D59", fg: "#FFFFFF", glyph: "Sn" },
  playwright: { name: "Playwright", bg: "#2EAD33", fg: "#FFFFFF", glyph: "Pw" },
  context7: { name: "Context7", bg: "#18181B", fg: "#FFFFFF", glyph: "C7" },
  exa: { name: "Exa Search", bg: "#1D4ED8", fg: "#FFFFFF", glyph: "Ex" },
  // 商业、金融、媒体与全球出行 MCP
  stripe: { name: "Stripe", bg: "#635BFF", fg: "#FFFFFF", glyph: "St" },
  salesforce: { name: "Salesforce", bg: "#00A1E0", fg: "#FFFFFF", glyph: "sf" },
  hubspot: { name: "HubSpot", bg: "#FF7A59", fg: "#FFFFFF", glyph: "Hs" },
  linkedin: { name: "LinkedIn", bg: "#0A66C2", fg: "#FFFFFF", glyph: "in" },
  hex: { name: "Hex", bg: "#2B2633", fg: "#F5B3E1", glyph: "H" },
  ramp: { name: "Ramp", bg: "#E4F222", fg: "#111111", glyph: "R" },
  spotify: { name: "Spotify", bg: "#1DB954", fg: "#FFFFFF", glyph: "Sp" },
  youtube: { name: "YouTube", bg: "#FF0000", fg: "#FFFFFF", glyph: "YT" },
  booking: { name: "Booking.com", bg: "#003B95", fg: "#FFFFFF", glyph: "B." },
  uber: { name: "Uber", bg: "#000000", fg: "#FFFFFF", glyph: "U" },
  todoist: { name: "Todoist", bg: "#E44332", fg: "#FFFFFF", glyph: "Td" },
}

export const APP_CATEGORY: Record<AppId, AppCategory> = {
  mail: "system",
  gmail: "system",
  outlook: "system",
  calendar: "system",
  gcal: "system",
  "outlook-calendar": "system",
  reminders: "system",
  notes: "system",
  location: "system",
  health: "system",
  photos: "system",
  weather: "system",
  maps: "system",
  music: "system",
  home: "system",
  didi: "cn_life",
  amap: "cn_life",
  baidumap: "cn_life",
  luckin: "cn_life",
  mcdonalds: "cn_life",
  meituan: "cn_life",
  eleme: "cn_life",
  dianping: "cn_life",
  starbucks: "cn_life",
  "12306": "cn_life",
  ctrip: "cn_life",
  fliggy: "cn_life",
  variflight: "cn_life",
  kuaidi100: "cn_life",
  xiaohongshu: "cn_life",
  bilibili: "cn_life",
  douban: "cn_life",
  alipay: "cn_life",
  notion: "docs",
  feishu: "docs",
  dingtalk: "docs",
  wecom: "docs",
  yuque: "docs",
  flomo: "docs",
  obsidian: "docs",
  gdrive: "docs",
  gdocs: "docs",
  gsheets: "docs",
  slack: "docs",
  discord: "docs",
  zoom: "docs",
  airtable: "docs",
  github: "dev",
  gitlab: "dev",
  linear: "dev",
  jira: "dev",
  figma: "dev",
  vercel: "dev",
  cloudflare: "dev",
  supabase: "dev",
  postgres: "dev",
  docker: "dev",
  sentry: "dev",
  playwright: "dev",
  context7: "dev",
  exa: "dev",
  stripe: "biz",
  salesforce: "biz",
  hubspot: "biz",
  linkedin: "biz",
  hex: "biz",
  ramp: "biz",
  spotify: "biz",
  youtube: "biz",
  booking: "biz",
  uber: "biz",
  todoist: "biz",
}

/** 连接器设置中对外展示的应用：macOS 三项原生 + 两个第三方邮箱。 */
export const CONNECTOR_APPS: AppId[] = ["mail", "gmail", "outlook", "calendar", "reminders"]

/** 设置 → 连接器使用的系统连接器名单（iOS 额外包含 Apple 健康）。 */
export function connectorApps(os: string): AppId[] {
  const base: AppId[] = [...CONNECTOR_APPS, "location"]
  return os === "ios" ? [...base, "health"] : base
}

/** 右侧工作面板「应用」页展示的完整目录（本机连接器 + 常用国内/全球 MCP 与技能）。 */
export function panelApps(os: string): AppId[] {
  const all = Object.keys(APP_CATEGORY) as AppId[]
  return os === "ios" ? all : all.filter((id) => id !== "health")
}

/** 本机身份占位：真实账户身份由 P1 控制面提供（ROADMAP P1.1），UI 不编造。 */
export const USER = {
  name: "你",
  initials: "你",
  email: "local",
}

/** 应用版本：与 `shared/ui/nsh.json` 的 `version` 同一来源（nsh 没有运行时读包版本的 API，
 *  改版本时两处一起改；不再写死在侧边栏 / 设置页里）。 */
export const APP_VERSION = "1.0.0"

/** 名字 → 头像字（1–2 字；拉丁名取首字母）。 */
export function initialsOf(name: string): string {
  const t = name.trim()
  if (!t) return USER.initials
  const chars = [...t]
  if (/^[a-zA-Z\s]+$/.test(t)) {
    const parts = t.split(/\s+/).filter(Boolean)
    return parts
      .slice(0, 2)
      .map((p) => p[0]?.toUpperCase() ?? "")
      .join("")
  }
  return chars.length <= 2 ? t : chars.slice(-2).join("")
}

export const MAX_PINS = 9

export interface Prefs {
  enterToSend: boolean
  sounds: boolean
  notifyNeeds: boolean
  notifyDone: boolean
  digest: "off" | "8am" | "12pm" | "6pm"
  quietHours: boolean
  /** 免打扰起止（HH:MM，24 小时制）。 */
  quietStart: string
  quietEnd: string
  approvalEmail: "always" | "new" | "never"
  spendLimit: "0" | "100" | "500"
  autoSignIn: boolean
  undoWindow: "off" | "30s" | "10m"
  /** 外观：自动 / 浅色 / 深色（走 `nsh` 的 `setColorScheme`；「自动」即跟随系统）。 */
  appearance: "system" | "light" | "dark"
  /** 侧栏背景档位（`theme.ts` 的 `SidebarBgId`）：花瓣 / 薄雾 / 草地 / 黄昏 / 纯色。 */
  sidebarBg: SidebarBgId
  /** 账户显示名（设置 → 账户可改；头像取它的 1–2 个字）。 */
  userName: string
  /** 绑定的邮箱提供商：apple / gmail / outlook / other。 */
  mailProvider?: "apple" | "gmail" | "outlook" | "other"
  /** 界面语言：zh-CN / zh-TW / en / ja。 */
  language?: string
  /** 时区：system / Asia/Shanghai / America/New_York 等。 */
  timeZone?: string
  /** 消息字号档：小 / 标准 / 大（乘在气泡与输入框的基准字号上）。 */
  fontScale: "sm" | "md" | "lg"
}

export const DEFAULT_PREFS: Prefs = {
  enterToSend: true,
  sounds: true,
  notifyNeeds: true,
  notifyDone: true,
  digest: "8am",
  quietHours: false,
  quietStart: "22:00",
  quietEnd: "07:00",
  approvalEmail: "always",
  spendLimit: "0",
  autoSignIn: false,
  undoWindow: "10m",
  appearance: "system",
  sidebarBg: "solid",
  fontScale: "md",
  userName: USER.name,
  mailProvider: "apple",
  language: "zh-CN",
  timeZone: "system",
}

export const INITIAL_CONNECTIONS: Record<AppId, boolean> = {
  reminders: false,
  calendar: false,
  health: false,
  location: false,
  photos: false,
  home: false,
  music: false,
  weather: false,
  notes: false,
  mail: false,
  maps: false,
  gmail: false,
  outlook: false,
  gcal: false,
  "outlook-calendar": false,
  didi: false,
  amap: false,
  baidumap: false,
  luckin: false,
  mcdonalds: false,
  meituan: false,
  eleme: false,
  dianping: false,
  starbucks: false,
  "12306": false,
  ctrip: false,
  fliggy: false,
  variflight: false,
  kuaidi100: false,
  xiaohongshu: false,
  bilibili: false,
  douban: false,
  alipay: false,
  notion: false,
  feishu: false,
  dingtalk: false,
  wecom: false,
  yuque: false,
  flomo: false,
  obsidian: false,
  gdrive: false,
  gdocs: false,
  gsheets: false,
  slack: false,
  discord: false,
  zoom: false,
  airtable: false,
  github: false,
  gitlab: false,
  linear: false,
  jira: false,
  figma: false,
  vercel: false,
  cloudflare: false,
  supabase: false,
  postgres: false,
  docker: false,
  sentry: false,
  playwright: false,
  context7: false,
  exa: false,
  stripe: false,
  salesforce: false,
  hubspot: false,
  linkedin: false,
  hex: false,
  ramp: false,
  spotify: false,
  youtube: false,
  booking: false,
  uber: false,
  todoist: false,
}

export const APP_SCOPES: Record<AppId, string> = {
  reminders: "待办事项、定时与位置提醒",
  calendar: "日程安排与空闲时段",
  health: "心率变异性、静息心率与睡眠时长",
  location: "当前位置的一次性读取（助理问了才取，不跟踪）",
  photos: "照片与视频读取、回忆相册访问",
  home: "智能配件控制与家庭场景联动",
  music: "音乐播放与资料库访问",
  weather: "实时气温、逐小时预报与预警",
  notes: "记录灵感、草稿与速记备忘",
  mail: "重要邮件读取与草稿拟写",
  maps: "地点查找与通勤路线规划",
  gmail: "读写草稿、重要邮件读取",
  outlook: "读写邮件与日历行程",
  gcal: "读取日程、创建会议与空闲时段 (MCP)",
  "outlook-calendar": "Microsoft 365 日程与会议安排 (MCP)",
  didi: "呼叫网约车、接送机预约与电子行程单 (MCP)",
  amap: "高德路线规划、实时路况、周边检索与通勤预测 (MCP)",
  baidumap: "百度地图地点检索、驾车公交规划与商户信息 (MCP)",
  luckin: "自动下单取餐、咖啡提货码与优惠卡券 (MCP)",
  mcdonalds: "到店取餐、随心配选单与早餐定时 (MCP)",
  meituan: "外卖点餐、到店团购与附近美食检索 (MCP)",
  eleme: "附近外卖比价、下单与配送进度查询 (MCP)",
  dianping: "餐厅榜单、真实评价检索与排号预约 (MCP)",
  starbucks: "啡快点单、饮品定制与星享卡积分 (MCP)",
  "12306": "高铁车次余票查询、中转方案与正晚点 (MCP)",
  ctrip: "机票酒店比价、行程查询与退改政策 (MCP)",
  fliggy: "机酒套餐、景点门票与出行攻略 (MCP)",
  variflight: "实时航班动态、登机口变更与延误预警 (MCP)",
  kuaidi100: "全网快递单号识别与实时物流轨迹 (MCP)",
  xiaohongshu: "种草笔记检索、旅行美食攻略与热词趋势 (MCP)",
  bilibili: "视频搜索、字幕摘要提取与热门榜单 (MCP)",
  douban: "电影图书评分查询、影评摘要与书影音清单 (MCP)",
  alipay: "账单分类查询、缴费提醒与卡包票券 (MCP)",
  notion: "读写页面、数据库查询与知识库检索 (MCP)",
  feishu: "飞书云文档读写、多维表格与日程审批 (MCP)",
  dingtalk: "群消息摘要、钉钉文档与考勤审批 (MCP)",
  wecom: "企业日程、微盘文档与工作群通知 (MCP)",
  yuque: "知识库文档检索、笔记归档与团队协作 (MCP)",
  flomo: "快速记录卡片笔记、标签检索与回顾 (MCP)",
  obsidian: "本地 Markdown 笔记库读写与双向链接检索 (MCP)",
  gdrive: "云端文件检索、文档读取与权限共享 (MCP)",
  gdocs: "在线文档起草、批注整理与内容同步 (MCP)",
  gsheets: "电子表格读写、公式汇总与数据导出 (MCP)",
  slack: "频道消息检索、发送动态与线程总结 (MCP)",
  discord: "服务器频道读取、社区动态与机器人通知 (MCP)",
  zoom: "会议预约、参会链接生成与纪要归档 (MCP)",
  airtable: "多维数据表查询、视图筛选与记录更新 (MCP)",
  github: "仓库代码检索、Issue 管理与 PR 评审 (MCP)",
  gitlab: "项目仓库、Merge Request 与 CI 流水线 (MCP)",
  linear: "研发任务追踪、周期排期与缺陷流转 (MCP)",
  jira: "工单创建、冲刺看板与状态流转 (MCP)",
  figma: "读取设计稿节点、标注令牌与导出切图 (MCP)",
  vercel: "部署状态查看、预览链接与构建日志 (MCP)",
  cloudflare: "部署 Workers、KV/D1 存储与实时日志 (MCP)",
  supabase: "数据库查询、表结构检查与边缘函数 (MCP)",
  postgres: "只读 SQL 查询、表结构分析与慢查询排查 (MCP)",
  docker: "本机容器状态查看、日志排查与镜像管理 (MCP)",
  sentry: "线上报错堆栈追踪、崩溃趋势与告警定位 (MCP)",
  playwright: "浏览器自动化操作、页面截图与端到端验证 (MCP)",
  context7: "实时拉取开源框架最新版官方文档与示例 (MCP)",
  exa: "语义化联网深度检索与高质量网页摘要 (MCP)",
  stripe: "订单账单查询、退款处理与订阅状态 (MCP)",
  salesforce: "客户档案、联系人与商机阶段管理 (MCP)",
  hubspot: "销售线索、客户跟进与营销活动数据 (MCP)",
  linkedin: "职场人脉检索、公司背景与动态跟进 (MCP)",
  hex: "数据看板读取、SQL 笔记本与用量分析 (MCP)",
  ramp: "企业票据识别、费用审批与报销汇总 (MCP)",
  spotify: "歌单管理、曲库检索与播放控制 (MCP)",
  youtube: "视频检索、字幕提取与内容要点总结 (MCP)",
  booking: "全球酒店检索、比价与预订行程管理 (MCP)",
  uber: "全球叫车、接机预约与行程费用明细 (MCP)",
  todoist: "跨平台待办任务、项目分组与提醒同步 (MCP)",
}
