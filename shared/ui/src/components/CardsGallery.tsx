// CardsGallery —— 工作面板「卡片一览」页：全部卡片围栏的实样 + 「问一问」。
//
// 这里的数据是**页面自己的展示样例**（与 `card-directive` 校验过的形状一致），
// 不代表任何真实任务；点「问一问」把示例问题回填给当前助理（走 onAsk，App
// 负责关闭面板并发送），页面本身零业务逻辑。真卡的渲染在 Messages.tsx。
// 顶部的分类筛选条与搜索框只过滤本页展示，不影响任何数据。

import { signal, Text, View, type JSX, type ViewStyle } from "nsh"
import { Input } from "nsh/base"
import { ScrollShadow } from "../../../components/src/kit/kit-controls"
import { Tabs } from "../../../components/src/kit/kit-navigation"
import { WeatherCard, type WeatherDay } from "../../../components/src/kit/kit-weather"
import { FxCard } from "../../../components/src/kit/kit-fx"
import { WordCard } from "../../../components/src/kit/kit-word"
import { CompareCard } from "../../../components/src/kit/kit-compare"
import { TripCard } from "../../../components/src/kit/kit-trip"
import { PaletteCard } from "../../../components/src/kit/kit-palette"
import { TimelineCard } from "../../../components/src/kit/kit-timeline"
import { HabitCard } from "../../../components/src/kit/kit-habit"
import { SnippetCard } from "../../../components/src/kit/kit-snippet"
import { MeetingCard } from "../../../components/src/kit/kit-meeting"
import { SplitCard } from "../../../components/src/kit/kit-split"
import { ChartCard } from "../../../components/src/kit/kit-chart"
import { ExpenseCard } from "../../../components/src/kit/kit-expense"
import { GoalCard } from "../../../components/src/kit/kit-goal"
import { ConvertCard } from "../../../components/src/kit/kit-convert"
import { LinksCard } from "../../../components/src/kit/kit-links"
import { LoanCard } from "../../../components/src/kit/kit-loan"
import { BmiCard } from "../../../components/src/kit/kit-bmi"
import { ShortcutCard } from "../../../components/src/kit/kit-shortcut"
import { GitDiffCard } from "../../../components/src/kit/kit-gitdiff"
import { DecisionCard } from "../../../components/src/kit/kit-decision"
import { WorldClockCard } from "../../../components/src/kit/kit-worldclock"
import { PasswordCard } from "../../../components/src/kit/kit-password"
import { CronCard } from "../../../components/src/kit/kit-cron"
import { QuoteCard } from "../../../components/src/kit/kit-quote"
import { MonthCard } from "../../../components/src/kit/kit-month"
import { BudgetCard } from "../../../components/src/kit/kit-budget"
import { PickCard } from "../../../components/src/kit/kit-pick"
import { QuizCard } from "../../../components/src/kit/kit-quiz"
import { WorkoutCard } from "../../../components/src/kit/kit-workout"
import { ScorecardCard } from "../../../components/src/kit/kit-scorecard"
import { QrCard } from "../../../components/src/kit/kit-qrcode"
import { SavingsCard } from "../../../components/src/kit/kit-savings"
import { RegexCard } from "../../../components/src/kit/kit-regex"
import { TextStatsCard } from "../../../components/src/kit/kit-textstats"
import { SleepCard } from "../../../components/src/kit/kit-sleep"
import { SunCard } from "../../../components/src/kit/kit-sun"
import { TdeeCard } from "../../../components/src/kit/kit-tdee"
import { ElementCard } from "../../../components/src/kit/kit-element"
import { EpochCard } from "../../../components/src/kit/kit-epoch"
import { AqiCard } from "../../../components/src/kit/kit-aqi"
import { Base64Card } from "../../../components/src/kit/kit-base64"
import { UnitPriceCard } from "../../../components/src/kit/kit-unitprice"
import { BurnCard } from "../../../components/src/kit/kit-burn"
import { PaceCard } from "../../../components/src/kit/kit-pace"
import { DateDiffCard } from "../../../components/src/kit/kit-datediff"
import { FuelCard } from "../../../components/src/kit/kit-fuel"
import { PercentCard } from "../../../components/src/kit/kit-percent"
import { RadixCard } from "../../../components/src/kit/kit-radix"
import { CaffeineCard } from "../../../components/src/kit/kit-caffeine"
import { AgeCard } from "../../../components/src/kit/kit-age"
import { SalaryCard } from "../../../components/src/kit/kit-salary"
import { WaterCard } from "../../../components/src/kit/kit-water"
import { DownloadCard } from "../../../components/src/kit/kit-download"
import { GradeCard } from "../../../components/src/kit/kit-grade"
import { RatioCard } from "../../../components/src/kit/kit-ratio"
import { CalcCard } from "../../../components/src/kit/kit-calc"
import { DiscountCard } from "../../../components/src/kit/kit-discount"
import { PlaybackCard } from "../../../components/src/kit/kit-playback"
import { EtaCard } from "../../../components/src/kit/kit-eta"
import { DistanceCard } from "../../../components/src/kit/kit-distance"
import { NumCnCard } from "../../../components/src/kit/kit-numcn"
import { InstallmentCard } from "../../../components/src/kit/kit-installment"
import { PregnancyCard } from "../../../components/src/kit/kit-pregnancy"
import { IdCardCard } from "../../../components/src/kit/kit-idcard"
import { WeekNumCard } from "../../../components/src/kit/kit-weeknum"
import { TipCard } from "../../../components/src/kit/kit-tip"
import { VatCard } from "../../../components/src/kit/kit-vat"
import { TargetCard } from "../../../components/src/kit/kit-target"
import { StepsCard } from "../../../components/src/kit/kit-steps"
import { InflateCard } from "../../../components/src/kit/kit-inflate"
import { HourlyCard } from "../../../components/src/kit/kit-hourly"
import { OvertimeCard } from "../../../components/src/kit/kit-overtime"
import { PaintCard } from "../../../components/src/kit/kit-paint"
import { DeficitCard } from "../../../components/src/kit/kit-deficit"
import { PowerCard } from "../../../components/src/kit/kit-power"
import { ParkingCard } from "../../../components/src/kit/kit-parking"
import { TileCard } from "../../../components/src/kit/kit-tile"
import { BodyFatCard } from "../../../components/src/kit/kit-bodyfat"
import { SubscriptionCard } from "../../../components/src/kit/kit-subscription"
import { ContrastCard } from "../../../components/src/kit/kit-contrast"
import { OneRepMaxCard } from "../../../components/src/kit/kit-onerepmax"
import { MacrosCard } from "../../../components/src/kit/kit-macros"
import { SubnetCard } from "../../../components/src/kit/kit-subnet"
import { RoiCard } from "../../../components/src/kit/kit-roi"
import { MapView } from "../../../components/src/kit/kit-map"
import { MermaidDiagram } from "../../../components/src/kit/kit-diagram"
import { StockCard, type StockPeriod } from "../../../components/src/kit/kit-stock"
import { EventCard } from "../../../components/src/kit/kit-event"
import { CalendarDayCard, type CalendarDay } from "../../../components/src/kit/kit-calendar-day"
import { BoardingPass } from "../../../components/src/kit/kit-boarding"
import { JapaneseReceipt } from "../../../components/src/kit/kit-receipt"
import { MailCard, type MailItem } from "../../../components/src/kit/kit-mail"
import { HeartRateCard } from "../../../components/src/kit/kit-heart"
import { FocusTimeCard } from "../../../components/src/kit/kit-focus"
import { ParcelCard } from "../../../components/src/kit/kit-parcel"
import { CartCard } from "../../../components/src/kit/kit-cart"
import { TodoCard } from "../../../components/src/kit/kit-todo"
import { CountdownCard } from "../../../components/src/kit/kit-countdown"
import { TranslateCard } from "../../../components/src/kit/kit-translate"
import { RecipeCard } from "../../../components/src/kit/kit-recipe"
import { MusicCard } from "../../../components/src/kit/kit-music"
import { Icons, type IconsName } from "../../../components/src/Icons"
import { PANEL } from "./SidePanelTabs"
import { getItem, setItem } from "../store"

const SECTION_HEAD: ViewStyle = {
  flexDirection: "row",
  alignItems: "center",
  gap: 6,
  paddingVertical: 6,
  paddingHorizontal: 8,
  borderRadius: 8,
}

/** 卡样搜索：模块级 signal，CardSample 自己按它显隐（只过滤本页展示）。
 *  读取必须发生在 JSX 表达式里（`when={queryHit(…)}`）——NSH 是细粒度响应：
 *  组件函数体只跑一次，函数体里读 signal 不会被追踪、后续不重算。 */
const QUERY = signal("")

/** 搜索词是否命中该卡样（空词 = 全显；名称、说明与「问一问」文案都算——
 *  搜「东京」能直达行程卡，不用记住卡样叫什么）。只在 JSX 表达式里调用。 */
function queryHit(label: string, note: string, asks?: string[]): boolean {
  const q = QUERY().trim().toLowerCase()
  if (q === "") return true
  return [label, note, ...(asks ?? [])].join(" ").toLowerCase().includes(q)
}

export interface CardsGalleryProps {
  /** 「问一问」：把示例问题交给当前助理（App 负责关面板并发送）。缺省时只看不问。 */
  onAsk?: (text: string) => void
}

/** 场景分组：按用途归拢卡样（一个意思一张卡），避免「助理生成」单段过长。 */
type CardGroupId = "schedule" | "finance" | "life" | "health" | "dev" | "decision"

/** 一条卡样：实样卡 + 名称 / 说明 / 「问一问」文案。抽成对象是为了
 *  按来源与场景分组、计数与整段显隐（搜索无命中时给空态，而不是留孤零零的段标题）。 */
interface CardSampleSpec {
  label: string
  note: string
  asks: string[]
  node: JSX.Element
}

/** 合并卡的多档读数：同一个意思的几种形态收在一张卡样里，切档看。 */
function SampleSwitcher(props: { tabs: string[]; nodes: JSX.Element[] }) {
  const picked = signal(0)
  return (
    <View style={{ gap: 10, alignSelf: "flex-start" }}>
      <Tabs size="sm" tabs={props.tabs} active={() => picked()} onChange={(i) => picked.set(i)} width={280} />
      {props.nodes[picked()]}
    </View>
  )
}

function CardSample(props: CardSampleSpec & {
  onAsk?: (text: string) => void
  /** 是否已收藏（signal 读取，必须在 JSX 表达式里）。 */
  fav?: () => boolean
  onToggleFav?: (label: string) => void
}) {
  return (
    <If when={queryHit(props.label, props.note, props.asks)}>
      <View style={{ gap: 8 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
        <Text style={{ fontSize: 12.5, fontWeight: "600", color: "rgba(0,0,0,0.7)" }}>
          {props.label}
        </Text>
        <Text style={{ fontSize: 11.5, lineHeight: 16, color: "rgba(0,0,0,0.45)", flexShrink: 1, minWidth: 0 }}>
          {props.note}
        </Text>
        <If when={!!props.onToggleFav}>
          <View
            role="button"
            accessibilityLabel={props.fav?.() ? `取消收藏：${props.label}` : `收藏：${props.label}`}
            onPress={() => props.onToggleFav?.(props.label)}
            style={{
              width: 24,
              height: 24,
              alignItems: "center",
              justifyContent: "center",
              borderRadius: 12,
              backgroundColor: props.fav?.() ? "rgba(232,162,58,0.14)" : "rgba(0,0,0,0.04)",
              flexShrink: 0,
            }}
            hoverStyle={{ backgroundColor: props.fav?.() ? "rgba(232,162,58,0.22)" : "rgba(0,0,0,0.08)" }}
            activeStyle={{ transform: [{ scale: 0.92 }] }}
          >
            <Icons name="star" size={13} color={props.fav?.() ? "#E8A23A" : "rgba(0,0,0,0.3)"} />
          </View>
        </If>
      </View>
      {props.node}
      <View role="group" accessibilityLabel="问一问" style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, paddingTop: 2 }}>
        <Each of={props.asks} key={(q) => q}>
          {(q) => (
            <View
              role="button"
              accessibilityLabel={`问一问：${q()}`}
              onPress={() => props.onAsk?.(q())}
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 5,
                paddingHorizontal: 10,
                paddingVertical: 5,
                borderRadius: 999,
                backgroundColor: "rgba(0,0,0,0.045)",
              }}
              hoverStyle={{ backgroundColor: "rgba(0,0,0,0.08)" }}
              activeStyle={{ backgroundColor: "rgba(0,0,0,0.12)", transform: [{ scale: 0.97 }] }}
            >
              <Icons name="message-circle" size={11} color="rgba(0,0,0,0.45)" />
              <Text style={{ fontSize: 12, lineHeight: 17, color: "rgba(0,0,0,0.55)" }}>{q()}</Text>
            </View>
          )}
        </Each>
      </View>
    </View>
    </If>
  )
}

function Section(props: {
  title: string
  note: string
  icon?: IconsName
  count?: number
  open?: () => boolean
  onToggle?: () => void
  children: JSX.Element[]
}) {
  return (
    <View style={{ gap: 12 }}>
      <View
        role={props.onToggle ? "button" : undefined}
        accessibilityLabel={props.onToggle ? `${props.title}${props.open?.() === false ? "（已收起）" : ""}` : undefined}
        onPress={props.onToggle}
        style={SECTION_HEAD}
        hoverStyle={props.onToggle ? { backgroundColor: "rgba(0,0,0,0.035)" } : undefined}
        activeStyle={props.onToggle ? { backgroundColor: "rgba(0,0,0,0.06)" } : undefined}
      >
        <If when={!!props.onToggle}>
          <Icons name={props.open?.() === false ? "chevron-right" : "chevron-down"} size={13} color="rgba(0,0,0,0.45)" />
        </If>
        <Icons name={props.icon ?? (props.title.includes("生成") ? "sparkles" : "circle-dollar-sign")} size={13} color="rgba(0,0,0,0.5)" />
        <Text style={{ fontSize: 12.5, fontWeight: "600", color: "rgba(0,0,0,0.68)" }}>{props.title}</Text>
        <If when={props.count !== undefined}>
          <Text
            style={{
              fontSize: 10.5,
              lineHeight: 14,
              fontVariant: ["tabular-nums"],
              color: "rgba(0,0,0,0.45)",
              paddingHorizontal: 6,
              paddingVertical: 1,
              borderRadius: 999,
              backgroundColor: "rgba(0,0,0,0.05)",
            }}
          >
            {`${props.count ?? 0}`}
          </Text>
        </If>
        <Text style={{ fontSize: 11.5, lineHeight: 16, color: "rgba(0,0,0,0.4)", flexShrink: 1, minWidth: 0 }}>
          {props.note}
        </Text>
      </View>
      <If when={!props.open || props.open()}>
        <View style={{ gap: 14 }}>{props.children}</View>
      </If>
    </View>
  )
}

/* ------------------------------------------------------------ 样例数据 */

const DEMO_DAYS: WeatherDay[] = [
  { day: "星期一", tab: "周一", icon: "cloud", sky: "cloudy", cond: "多云", t: 14, hi: 16, lo: 11 },
  { day: "星期二", tab: "周二", icon: "sun", sky: "clear", cond: "晴", t: 17, hi: 19, lo: 12 },
  { day: "星期三", tab: "周三", icon: "rain", sky: "rain", cond: "小雨", t: 13, hi: 15, lo: 10 },
]

const DEMO_MAP_MARKERS = [
  { id: "m1", title: "外滩", lat: 31.2402, lon: 121.4903, category: "sight", color: "#1C5FFB", note: "江景步道" },
  { id: "m2", title: "豫园", lat: 31.2272, lon: 121.4921, category: "sight", color: "#E8833A", note: "城隍庙旁" },
]

const DEMO_CANDLES = Array.from({ length: 10 }, (_, i) => {
  const o = 100 + i * 0.4
  return { o, c: o + 0.6, h: o + 1.1, l: o - 0.5 }
})
const DEMO_PERIODS: StockPeriod[] = [
  { key: "1D", label: "1日", caption: "过去一天", change: 0.012, candles: DEMO_CANDLES, labels: ["09:30", "11:00", "14:00", "15:00"] },
]

const DEMO_CALENDAR: CalendarDay[] = [
  {
    dow: "周一",
    num: 10,
    label: "星期一",
    dateLabel: "11 月 10 日",
    meetings: [{ title: "周会", time: "10:00 - 10:30", place: "会议室 A", color: "#1C5FFB" }],
  },
]

/* ------------------------------------------------------------ 页面 */

/** 分类筛选档：只过滤本页展示，不碰任何数据。fav = 收藏的卡样（星标置顶）。 */
type GalleryFilter = "all" | "fav" | "local" | "tools" | "gen"
/** 分组方式：按来源（本机/工具/生成）或按场景（6 个语义分组）。 */
type GalleryGroupBy = "source" | "topic"

const FILTERS: { id: GalleryFilter; label: string }[] = [
  { id: "all", label: "全部" },
  { id: "fav", label: "收藏" },
  { id: "local", label: "本机取数" },
  { id: "tools", label: "工具与连接器" },
  { id: "gen", label: "助理生成" },
]

const GROUP_BYS: { id: GalleryGroupBy; label: string }[] = [
  { id: "source", label: "按来源" },
  { id: "topic", label: "按场景" },
]

const TOPIC_GROUPS: { id: CardGroupId; title: string; note: string; icon: IconsName }[] = [
  { id: "schedule", title: "日程与效率", note: "日程、待办、会议与时间安排", icon: "calendar" },
  { id: "finance", title: "财务与消费", note: "汇率、账目、预算与各类费率", icon: "wallet" },
  { id: "life", title: "生活与出行", note: "天气、地图、行程与日常查询", icon: "map-pin" },
  { id: "health", title: "健康与运动", note: "体征、训练、代谢与运动指标", icon: "activity" },
  { id: "dev", title: "学习与开发", note: "语言、代码、换算与数据工具", icon: "code" },
  { id: "decision", title: "决策与通用", note: "对比、决策、测验与实用工具", icon: "sliders-horizontal" },
]

/** 卡样名称 → 场景分组映射（按用途归拢 90 张卡）。 */
const CARD_GROUP: Record<string, CardGroupId> = {
  "邮件": "schedule", "日程": "schedule", "活动邀请": "schedule", "待办": "schedule",
  "倒数日": "schedule", "习惯打卡": "schedule", "时间线": "schedule", "会议纪要": "schedule",
  "时区对照": "schedule", "月历": "schedule", "日期间隔": "schedule", "到达时刻": "schedule",
  "周数": "schedule",
  "汇率": "finance", "股市": "finance", "小票 / 购物车": "finance", "分账": "finance",
  "记账": "finance", "预算": "finance", "房贷计算": "finance", "复利储蓄": "finance",
  "比价": "finance", "油费": "finance", "税后工资": "finance", "折扣满减": "finance",
  "中文数字": "finance", "价税分离": "finance",
  "购买力换算": "finance", "时薪换算": "finance", "加班费": "finance",
  "电费估算": "finance", "停车费": "finance", "订阅账单": "finance", "回本估算": "finance",
  "天气": "life", "地图": "life", "快递": "life", "登机牌": "life",
  "正在播放": "life", "行程": "life", "食谱": "life", "睡眠周期": "life",
  "日出日落": "life", "空气质量": "life", "年龄 / 生肖": "life", "饮水": "life",
  "直线距离": "life", "孕周": "life", "身份证解析": "life", "涂料用量": "life",
  "瓷砖用量": "life",
  "心率 / 专注": "health", "健康指标": "health", "训练计划": "health", "每日代谢": "health",
  "运动消耗": "health", "配速": "health", "咖啡因": "health", "步数换算": "health",
  "热量缺口": "health", "体脂率": "health", "1RM": "health", "宏量分配": "health",
  "翻译": "dev", "单词": "dev", "代码片段": "dev", "代码对比": "dev",
  "快捷键": "dev", "密码": "dev", "Cron 表达式": "dev", "二维码": "dev",
  "正则测试": "dev", "文本统计": "dev", "化学元素": "dev", "时间戳换算": "dev",
  "Base64": "dev", "进制": "dev", "下载时长": "dev", "加权成绩": "dev",
  "目标分数": "dev", "图表": "dev", "IPv4 子网": "dev", "颜色对比度": "dev",
  "目标进度": "decision", "对比": "decision", "配色": "decision",
  "统计图": "decision", "单位换算": "decision", "链接": "decision", "语录": "decision",
  "抽签": "decision", "测验": "decision", "百分比": "decision",
  "配比缩放": "decision", "算式求值": "decision", "倍速播放": "decision",
}

function groupOf(label: string): CardGroupId {
  return CARD_GROUP[label] ?? "decision"
}

const FILTER_KEY = "pally.gallery_filter"
const GROUP_BY_KEY = "pally.gallery_group_by"
const COLLAPSED_KEY = "pally.gallery_collapsed"
/** 收藏的卡样（label 数组，跨启动保留）。 */
const FAV_KEY = "pally.gallery_favs"

/** 卡片一览：全部卡片围栏的实样。数据是页面自己的展示样例；「问一问」经
 *  onAsk 交给当前助理，不在页面里做任何执行。 */
export default function CardsPage(props: CardsGalleryProps) {
  const ask = props.onAsk
  const filter = signal<GalleryFilter>("all")
  const groupBy = signal<GalleryGroupBy>("source")
  const collapsed = signal<Record<string, boolean>>({})
  // 记住上次的筛选档、分组方式与折叠状态：异步读回填。
  void getItem(FILTER_KEY).then((v) => {
    if (v === "fav" || v === "local" || v === "tools" || v === "gen") filter.set(v)
  })
  void getItem(GROUP_BY_KEY).then((v) => {
    if (v === "source" || v === "topic") groupBy.set(v)
  })
  void getItem(COLLAPSED_KEY).then((v) => {
    if (!v) return
    try {
      const parsed = JSON.parse(v)
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        const clean: Record<string, boolean> = {}
        for (const [k, val] of Object.entries(parsed)) {
          if (val === true) clean[k] = true
        }
        collapsed.set(clean)
      }
    } catch {
      // 存量坏了就全展开，不阻塞页面。
    }
  })
  // 收藏的卡样：星标切换，跨启动保留；读回填前按未收藏渲染。
  const favs = signal<string[]>([])
  void getItem(FAV_KEY).then((v) => {
    if (!v) return
    try {
      const parsed = JSON.parse(v)
      if (Array.isArray(parsed)) favs.set(parsed.filter((x) => typeof x === "string"))
    } catch {
      // 存量坏了就当没收藏过，不阻塞页面。
    }
  })
  const toggleFav = (label: string) => {
    const cur = favs()
    const next = cur.includes(label) ? cur.filter((x) => x !== label) : [...cur, label]
    favs.set(next)
    void setItem(FAV_KEY, JSON.stringify(next)).catch(() => {})
  }
  const toggleGroup = (id: string) => {
    const cur = collapsed()
    const next = { ...cur, [id]: !cur[id] }
    if (!next[id]) delete next[id]
    collapsed.set(next)
    void setItem(COLLAPSED_KEY, JSON.stringify(next)).catch(() => {})
  }
  /** 搜索中自动展开命中分组，避免匹配结果被折叠隐藏。只在 JSX 表达式里调用。 */
  const isGroupOpen = (id: string): boolean => QUERY().trim() !== "" || collapsed()[id] !== true
  /** 段内排序：收藏的排前面，其余保持原序。只在 JSX 表达式里调用。 */
  const ordered = (samples: CardSampleSpec[]): CardSampleSpec[] => {
    const favSet = favs()
    if (favSet.length === 0) return samples
    return [...samples].sort((a, b) => Number(favSet.includes(b.label)) - Number(favSet.includes(a.label)))
  }
  /** 各筛选档的计数（chip 上带数，卡样多了以后心里有数）。只在 JSX 表达式里调用。 */
  const countFor = (id: GalleryFilter): number => {
    if (id === "fav") return favs().length
    if (id === "local") return localSamples.length
    if (id === "tools") return toolSamples.length
    if (id === "gen") return genSamples.length
    return localSamples.length + toolSamples.length + genSamples.length
  }
  /** 三段中收藏命中的卡样（fav 档渲染用）。 */
  const favSamples = (): CardSampleSpec[] => {
    const favSet = favs()
    return [...localSamples, ...toolSamples, ...genSamples].filter((s) => favSet.includes(s.label))
  }

  /* 三段卡样。放数组是为了搜索无命中时整段隐藏并给空态；实样节点在这里
   * 一次性创建（组件函数体只跑一次）。 */

  const localSamples: CardSampleSpec[] = [
    {
      label: "天气",
      note: "真实预报",
      asks: ["上海这周天气怎么样？"],
      node: <WeatherCard place="上海" days={DEMO_DAYS} />,
    },
    {
      label: "汇率",
      note: "欧洲央行参考汇率",
      asks: ["100 美元换人民币是多少？"],
      node: <FxCard from="USD" to="CNY" amount={100} converted={723.1} rate={7.231} date="2026-11-13" />,
    },
    {
      label: "地图",
      note: "坐标由本机补全",
      asks: ["帮我排一条上海半日游路线"],
      node: <MapView markers={DEMO_MAP_MARKERS} center={{ lat: 31.2335, lon: 121.49 }} zoom={13} showRoute title="半日路线" />,
    },
    {
      label: "股市",
      note: "行情由本机补全",
      asks: ["看看贵州茅台今天的行情"],
      node: <StockCard name="贵州茅台" pair="600519.SH / CNY" price={1512} periods={DEMO_PERIODS} initial="1D" />,
    },
  ]

  const toolSamples: CardSampleSpec[] = [
    {
      label: "邮件",
      note: "邮箱连接器取真实列表",
      asks: ["看看未读邮件"],
      node: (
        <MailCard
          title="收件箱"
          width="100%"
          items={() =>
            [
              {
                id: "demo-1",
                from: "张三",
                address: "zhang@example.com",
                initials: "张",
                color: "#1C5FFB",
                subject: "周会改到周四",
                preview: "（未读取正文）",
                time: "09:41",
                unread: true,
              },
            ] as MailItem[]
          }
        />
      ),
    },
    {
      label: "日程",
      note: "日历连接器",
      asks: ["下周有几天没会？"],
      node: <CalendarDayCard days={DEMO_CALENDAR} defaultIndex={0} />,
    },
    {
      label: "活动邀请",
      note: "来自日历 / 邮件",
      asks: ["那天还有什么安排？"],
      node: (
        <EventCard
          day="周四"
          date={14}
          title="设计评审"
          time="14:00 - 15:00"
          place="市场街 210 号"
          attendees={[{ initials: "MC", name: "Maya Chen", bg: "#D8E8F3", fg: "#222A54" }]}
        />
      ),
    },
    {
      label: "待办",
      note: "来自提醒事项",
      asks: ["列一下今天的待办"],
      node: (
        <TodoCard
          title="今天的待办"
          items={[
            { text: "回设计评审邮件", note: "周五前", done: false },
            { text: "取快递", done: true },
          ]}
          footer="2 条来自提醒事项"
        />
      ),
    },
    {
      label: "快递",
      note: "物流轨迹来自承运商",
      asks: ["我的快递到哪了？"],
      node: (
        <ParcelCard
          carrier="顺丰速运"
          tracking="SF1234567890"
          status="运输中"
          eta="明天 18:00 前"
          from="杭州"
          to="上海"
          events={[
            { time: "11 月 16 日 09:12", text: "快件已到达上海转运中心", place: "上海" },
            { time: "11 月 15 日 21:40", text: "快件已从杭州发出", place: "杭州" },
          ]}
        />
      ),
    },
    {
      label: "倒数日",
      note: "日期来自用户原话",
      asks: ["考研还剩几天？"],
      node: <CountdownCard title="考研" date="2026-12-20" time="08:30 开考" tag="考试" />,
    },
    {
      label: "登机牌",
      note: "来自机票邮件 / 用户原话",
      asks: ["目的地天气怎么样？"],
      node: (
        <BoardingPass
          testID="gallery-boarding"
          data={{
            flight: "TA 482",
            date: "6月12日 周三",
            from: { code: "SFO", city: "旧金山", time: "08:45" },
            to: { code: "JFK", city: "纽约", time: "17:05" },
            duration: "5h 20m",
            gate: "B12",
            seat: "14A",
            board: "08:05",
            zone: "2",
            passenger: { name: "Maya Chen", initials: "MC" },
            cabin: "经济舱",
          }}
        />
      ),
    },
    {
      label: "心率 / 专注",
      note: "来自健康数据",
      asks: ["再来一个 25 分钟专注"],
      node: (
        <View style={{ flexDirection: "row", gap: 10, flexWrap: "wrap" }}>
          <HeartRateCard initialMode="resting" defaultBpm={72} />
          <FocusTimeCard min={15} max={60} defaultValue={25} />
        </View>
      ),
    },
    {
      label: "小票 / 购物车",
      note: "来自购物小票与清单",
      asks: ["这个月花了多少？"],
      node: (
        <View style={{ gap: 10 }}>
          <JapaneseReceipt
            testID="gallery-receipt"
            data={{
              store: "蓝瓶咖啡",
              tagline: "清澄白河店",
              address: "江东区平野 2-24-8",
              tel: "03-6456-2098",
              datetime: "2026-11-07 12:00",
              regNo: "No.0001",
              items: [
                { name: "冰拿铁", price: 26 },
                { name: "可颂", price: 18 },
              ],
              tax: [{ label: "10%", amount: 44, rate: 0.1, tax: 4.4 }],
              paid: 100,
              message: "谢谢惠顾",
              barcode: "20261107000113",
              font: "mono",
            }}
          />
          <CartCard
            merchant="星巴克"
            currency="¥"
            items={[{ name: "燕麦拿铁", qty: 2, price: 32, note: "大杯 / 少冰" }]}
            subtotal={64}
            shipping={0}
            discount={8}
            total={56}
          />
        </View>
      ),
    },
    {
      label: "正在播放",
      note: "来自本机播放器",
      asks: ["现在放的是什么歌？"],
      node: <MusicCard name="夜曲" artist="周杰伦" album="11月的萧邦" state="playing" durationSec={214} positionSec={58} />,
    },
    {
      label: "习惯打卡",
      note: "打卡记录来自用户原话",
      asks: ["记录一下我这周早起打卡"],
      node: (
        <HabitCard
          name="早起"
          days={[
            { date: "2026-11-11", done: true },
            { date: "2026-11-12", done: true },
            { date: "2026-11-13", done: false },
            { date: "2026-11-14", done: true },
            { date: "2026-11-15", done: true },
            { date: "2026-11-16", done: true },
          ]}
          note="连续天数由界面按记录计算"
        />
      ),
    },
    {
      label: "分账",
      note: "账目或账单来自你的原话 · 分账结算与小费分摊由界面算",
      asks: ["我们仨聚餐我付了 300 小林付了 96，帮我分一下"],
      node: (
        <SampleSwitcher
          tabs={["分账", "小费"]}
          nodes={[
            <SplitCard
              title="周末聚餐"
              currency="¥"
              people={["阿明", "小林", "我"]}
              expenses={[
                { payer: "阿明", amount: 300, note: "晚饭" },
                { payer: "小林", amount: 96, note: "打车" },
              ]}
            />,
            <TipCard title="这顿晚餐" bill={368} tipRate={0.15} people={4} />,
          ]}
        />
      ),
    },
    {
      label: "记账",
      note: "金额来自用户原话 · 合计由界面算",
      asks: ["记一下今天花了 35 吃午饭、12 坐地铁"],
      node: (
        <ExpenseCard
          title="今日支出"
          currency="¥"
          items={[
            { name: "午饭", amount: 35, category: "餐饮" },
            { name: "地铁", amount: 12, category: "通勤" },
          ]}
        />
      ),
    },
    {
      label: "目标进度",
      note: "进度来自用户原话 · 百分比由界面算",
      asks: ["我的存款目标是 5 万，已经存了 1.8 万"],
      node: (
        <GoalCard
          title="存款计划"
          unit="元"
          target={50000}
          done={18000}
          deadline="2026-12-31"
          milestones={[
            { label: "攒出第一个一万", done: true },
            { label: "过半" },
          ]}
        />
      ),
    },
    {
      label: "预算",
      note: "金额来自你的原话 · 合计与剩余由界面算",
      asks: ["这个月餐饮预算 3000 已花 2150，交通预算 800 已花 760"],
      node: (
        <BudgetCard
          title="本月预算"
          currency="¥"
          items={[
            { category: "餐饮", budget: 3000, spent: 2150 },
            { category: "交通", budget: 800, spent: 760 },
            { category: "娱乐", budget: 600, spent: 720 },
          ]}
        />
      ),
    },
  ]

  const genSamples: CardSampleSpec[] = [
    {
      label: "翻译",
      note: "原文 / 译文 / 语言方向",
      asks: ["把这段话翻成英语"],
      node: <TranslateCard source="The quick brown fox jumps over the lazy dog." translated="敏捷的棕色狐狸跳过了懒惰的狗。" from="英语" to="中文" />,
    },
    {
      label: "单词",
      note: "释义 + 例句 + 记忆线索",
      asks: ["serendipity 是什么意思？"],
      node: (
        <WordCard
          word="serendipity"
          phonetic="/ˌserənˈdɪpəti/"
          lang="英语"
          meanings={[{ pos: "n.", def: "意外发现珍宝的运气；机缘巧合" }]}
          examples={[{ text: "Finding this café was pure serendipity.", translated: "找到这家咖啡馆纯属机缘巧合。" }]}
          note="联想：serene（宁静）+ dip（浸入）→ 在宁静中撞见惊喜"
        />
      ),
    },
    {
      label: "对比",
      note: "对比 / 决策 / 评分三档共用一个卡型",
      asks: ["周末爬山还是海边，帮我对比一下"],
      node: (
        <SampleSwitcher
          tabs={["对比", "决策", "评分"]}
          nodes={[
            <CompareCard
              title="周末去哪"
              options={[
                { name: "上山", tagline: "凉快", pros: ["看日出", "人少"], cons: ["要早起"], score: 8.5 },
                { name: "下海", tagline: "玩水", pros: ["晒太阳"], cons: ["晒黑", "堵车"] },
              ]}
              verdict="想睡懒觉就下海，想看日出就上山"
            />,
            <DecisionCard
              title="周末去哪"
              options={[
                { label: "上山", weight: 3 },
                { label: "下海", weight: 1 },
              ]}
              chosen="上山"
              reason="天气预报周日晴，适合看日出"
            />,
            <ScorecardCard
              title="候选人评估"
              items={[
                { label: "沟通表达", score: 4 },
                { label: "技术深度", score: 3 },
                { label: "协作意识", score: 5 },
              ]}
              verdict="整体过硬，技术深度可以再补一个实际案例"
            />,
          ]}
        />
      ),
    },
    {
      label: "行程",
      note: "按天切换的安排 + 贴士",
      asks: ["帮我排一个东京三日行程"],
      node: (
        <TripCard
          title="东京三日"
          meta={{ days: "3 天", budget: "人均 ¥8000" }}
          days={[
            { label: "D1", title: "经典打卡", items: [{ time: "09:00", name: "浅草寺", place: "台东区", note: "早去避开人流" }] },
            { label: "D2", items: [{ name: "筑地市场" }] },
          ]}
          tips={["西瓜卡提前买"]}
        />
      ),
    },
    {
      label: "食谱",
      note: "配料 + 步骤",
      asks: ["番茄炒蛋怎么做？"],
      node: (
        <RecipeCard
          name="番茄炒蛋"
          meta={{ time: "15 分钟", servings: "2 人份", difficulty: "简单" }}
          ingredients={["番茄 2 个", "鸡蛋 3 个"]}
          steps={["番茄切块，鸡蛋打散。", "热锅下油，先炒蛋盛出。", "下番茄炒软，回锅合炒调味。"]}
        />
      ),
    },
    {
      label: "房贷计算",
      note: "房贷月供与分期年化，同一笔借款两种口径",
      asks: ["房贷 120 万 30 年 3.6%，月供多少？"],
      node: (
        <SampleSwitcher
          tabs={["房贷", "分期"]}
          nodes={[
            <LoanCard title="首套房" principal={120} rate={3.6} years={30} />,
            <InstallmentCard title="这台手机分期" principal={12000} months={12} feeRate={0.006} />,
          ]}
        />
      ),
    },
    {
      label: "健康指标",
      note: "BMI 与分级由界面算",
      asks: ["我 170cm 65kg，BMI 是多少？"],
      node: <BmiCard title="体检" height={170} weight={65} age={28} />,
    },
    {
      label: "配色",
      note: "点色块复制 hex",
      asks: ["给一个深色主题配色"],
      node: (
        <PaletteCard
          name="暗夜森林"
          theme="深色"
          colors={[
            { hex: "#0B1E14", name: "深林黑", usage: "背景" },
            { hex: "#7BC96F", name: "萤光", usage: "主色" },
            { hex: "#E8F0E4", name: "晨雾", usage: "文字" },
          ]}
        />
      ),
    },
    {
      label: "时间线",
      note: "里程碑 / 计划节点",
      asks: ["帮我排一个上线前的时间线"],
      node: (
        <TimelineCard
          title="上线冲刺"
          items={[
            { date: "11-18", label: "功能冻结", desc: "只修 bug", done: true },
            { date: "11-22", label: "灰度 20%", done: false },
            { date: "11-25", label: "全量发布" },
          ]}
          note="done 只写已确认完成的节点"
        />
      ),
    },
    {
      label: "代码片段",
      note: "点「复制」拿走整段",
      asks: ["给我一个防抖函数"],
      node: (
        <SnippetCard
          title="防抖函数"
          lang="TypeScript"
          code={"function debounce(fn: () => void, ms: number) {\n  let t: number | undefined\n  return () => {\n    clearTimeout(t)\n    t = setTimeout(fn, ms)\n  }\n}"}
          note="首次调用立即安排，连续触发只执行最后一次"
        />
      ),
    },
    {
      label: "代码对比",
      note: "加行 / 删行 / 上下文",
      asks: ["把这段回调改成 async/await"],
      node: (
        <GitDiffCard
          title="把回调改成 async/await"
          lang="TypeScript"
          lines={[
            { op: "del", text: "fs.readFile(p, (err, d) => {" },
            { op: "del", text: "  if (err) throw err;" },
            { op: "del", text: "});" },
            { op: "add", text: "const d = await fs.promises.readFile(p);" },
            { op: "add", text: "console.log(d);" },
            { op: "ctx", text: "" },
          ]}
          note="改动建议不会自动应用"
        />
      ),
    },
    {
      label: "快捷键",
      note: "键帽 + 说明",
      asks: ["VS Code 有哪些好用的快捷键？"],
      node: (
        <ShortcutCard
          title="VS Code 常用"
          items={[
            { keys: "⌘⇧P", desc: "命令面板" },
            { keys: "⌥⇧F", desc: "格式化文档" },
            { keys: "⌘B", desc: "切换侧栏" },
          ]}
        />
      ),
    },
    {
      label: "会议纪要",
      note: "要点 + 行动项",
      asks: ["把刚才的讨论整理成纪要"],
      node: (
        <MeetingCard
          title="产品周会"
          date="11-17 14:00"
          attendees={["张三", "李四", "我"]}
          points={["灰度比例提到 20%", "iOS 包本周提审"]}
          actions={[
            { text: "更新灰度配置", owner: "李四", due: "周三" },
            { text: "补齐提审截图", owner: "张三", due: "周五" },
          ]}
        />
      ),
    },
    {
      label: "统计图",
      note: "横向条形图 · 条长由界面归一",
      asks: ["用统计图看看我这周各天的专注时长"],
      node: (
        <ChartCard
          title="本周专注时长"
          unit="分钟"
          items={[
            { label: "周一", value: 50 },
            { label: "周二", value: 100 },
            { label: "周三", value: 25 },
            { label: "周四", value: 75 },
          ]}
        />
      ),
    },
    {
      label: "单位换算",
      note: "换算值由助理给出",
      asks: ["180 磅是多少公斤？"],
      node: (
        <ConvertCard
          value={180}
          unit="磅"
          items={[
            { unit: "公斤", value: 81.6 },
            { unit: "英石", value: 12.86 },
          ]}
        />
      ),
    },
    {
      label: "链接",
      note: "点条目打开 · 链接来自真实来源",
      asks: ["找几个 Rust 入门教程的链接"],
      node: (
        <LinksCard
          title="Rust 入门"
          items={[
            { name: "The Rust Book", url: "https://doc.rust-lang.org/book/" },
            { name: "Rust by Example", url: "https://doc.rust-lang.org/rust-by-example/" },
          ]}
        />
      ),
    },
    {
      label: "时区对照",
      note: "各地时刻由界面按渲染时刻算",
      asks: ["开会有没有大家都在的时间？"],
      node: (
        <WorldClockCard
          title="跨国排会"
          me="上海"
          items={[
            { city: "旧金山", offset: -8 },
            { city: "伦敦", offset: 0 },
            { city: "东京", offset: 9 },
          ]}
        />
      ),
    },
    {
      label: "密码",
      note: "密码在你设备上生成，不进对话",
      asks: ["帮我生成一个 16 位密码"],
      node: <PasswordCard title="WiFi 密码" length={16} exclude="ambiguous" />,
    },
    {
      label: "Cron 表达式",
      note: "触发时刻由界面按本机时区推算",
      asks: ["30 9 * * 1-5 是什么意思？"],
      node: <CronCard expr="30 9 * * 1-5" desc="工作日早上 9 点半" />,
    },
    {
      label: "语录",
      note: "一句引用 + 作者 + 译文",
      asks: ["来一句尼采"],
      node: (
        <QuoteCard
          text="凡不能毁灭我的，必使我更强大"
          author="尼采"
          source="《偶像的黄昏》"
          note="内容是助理给的，引用请再核对原文"
        />
      ),
    },
    {
      label: "月历",
      note: "标记来自你的原话 · 星期由界面排",
      asks: ["看看下个月有什么安排"],
      node: (
        <MonthCard
          month="2027-01"
          marks={[
            { date: "2027-01-01", label: "元旦", kind: "holiday" },
            { date: "2027-01-08", label: "答辩", kind: "deadline" },
          ]}
        />
      ),
    },
    {
      label: "抽签",
      note: "结果由界面在你设备上随机抽",
      asks: ["晚饭吃火锅还是烧烤，抽一个"],
      node: <PickCard title="谁去买咖啡" options={["阿明", "小林", "老王"]} />,
    },
    {
      label: "测验",
      note: "题目 + 答案点开看",
      asks: ["出 2 道 HTTP 状态码面试题考考我"],
      node: (
        <QuizCard
          title="前端面试自测"
          items={[
            { q: "HTTP 302 表示什么？", a: "临时重定向：资源暂时换地址，客户端之后还应继续用原地址。" },
            { q: "const 声明的对象能改属性吗？", a: "能。const 只锁定绑定（不能整体重新赋值），对象内部仍可变。" },
          ]}
        />
      ),
    },
    {
      label: "训练计划",
      note: "动作 × 组数次数 · 总组数由界面累加",
      asks: ["给我排个 20 分钟居家练背计划"],
      node: (
        <WorkoutCard
          title="居家练背"
          meta={{ duration: "20 分钟", level: "中级" }}
          items={[
            { name: "俯身划船", sets: 4, reps: "8-12", note: "腰背挺直" },
            { name: "超人式", sets: 3, reps: "12" },
            { name: "平板支撑", sets: 3, reps: "45 秒" },
          ]}
        />
      ),
    },
    {
      label: "二维码",
      note: "码由界面在你设备上渲染 · 编不出整卡拒绝",
      asks: ["帮我把这个链接做成二维码：https://nsh.dev/"],
      node: <QrCard text="https://nsh.dev/" label="会议室签到" />,
    },
    {
      label: "复利储蓄",
      note: "本金 / 月存 / 利率 / 年限来自你的原话 · 未来价值由界面按月复利算",
      asks: ["每月存 2000、本金 1 万，年利率 2.5%，存 10 年能攒多少？"],
      node: <SavingsCard title="买车基金" principal={10000} monthly={2000} rate={2.5} years={10} currency="¥" />,
    },
    {
      label: "正则测试",
      note: "示例匹配结果由界面求值 · 编译失败整卡拒绝",
      asks: ["写个匹配 YYYY-MM 日期的正则并测给我看"],
      node: (
        <RegexCard
          pattern="^\d{4}-(0[1-9]|1[0-2])$"
          samples={["2026-11", "2026-13", "abc"]}
          note="日期格式校验：只收 01-12 月"
        />
      ),
    },
    {
      label: "文本统计",
      note: "字数 / 词数 / 行数 / 阅读时长由界面计数",
      asks: ["统计一下这段话有多少字"],
      node: (
        <TextStatsCard
          title="这段简介"
          text={"Pally 是一个本地优先的 AI 助理。\n业务逻辑都跑在本机 CLI 里，界面只是展示。\n\n一段用来统计的示例文字。"}
        />
      ),
    },
    {
      label: "睡眠周期",
      note: "时刻来自你的原话 · 各档建议由界面按 90 分钟周期推算",
      asks: ["我想明早 7 点醒，几点睡比较合适？"],
      node: <SleepCard mode="wake" time="07:00" />,
    },
    {
      label: "日出日落",
      note: "时刻由界面按 NOAA 算法从经纬度推算 · 极昼极夜明示",
      asks: ["北京的日出日落是几点？"],
      node: <SunCard place="北京" lat={39.9} lon={116.4} tz={8} />,
    },
    {
      label: "每日代谢",
      note: "参数来自你的原话 · BMR / TDEE 由界面按 Mifflin-St Jeor 公式算",
      asks: ["女 28 岁 165cm 50kg，每周运动两次，代谢多少？"],
      node: <TdeeCard sex="female" age={28} height={165} weight={50} activity="light" />,
    },
    {
      label: "化学元素",
      note: "围栏里只有原子序数 · 名称与原子量取自内置元素表",
      asks: ["查一下 26 号元素"],
      node: <ElementCard z={26} />,
    },
    {
      label: "时间戳换算",
      note: "数值来自你的原话 · 本地 / UTC / 相对时间由界面换算",
      asks: ["1779000000 这个时间戳是哪天？"],
      node: <EpochCard ts={1779000000} label="这条日志的时间" />,
    },
    {
      label: "空气质量",
      note: "数值来自你的原话或数据源 · 分级与建议由界面按六档口径映射",
      asks: ["今天上海空气质量怎么样？AQI 72，PM2.5 38"],
      node: <AqiCard place="上海" aqi={72} pm25={38} pm10={62} o3={88} />,
    },
    {
      label: "Base64",
      note: "原文与方向来自你的原话 · 结果由界面本机编解码",
      asks: ["把 server=prod 编成 Base64"],
      node: <Base64Card text="server=prod" mode="encode" />,
    },
    {
      label: "比价",
      note: "价格与规格来自你的原话 · 单位价与最划算由界面折算",
      asks: ["纯牛奶 12.8 元 500g，酸奶 25 元 1kg，哪个划算？"],
      node: (
        <UnitPriceCard
          title="超市比价"
          currency="¥"
          items={[
            { name: "纯牛奶", price: 12.8, qty: 500, unit: "g" },
            { name: "酸奶", price: 25, qty: 1000, unit: "g" },
          ]}
        />
      ),
    },
    {
      label: "运动消耗",
      note: "活动 / 时长 / 体重来自你的原话 · 热量由界面按内置 MET 表算",
      asks: ["跑步 30 分钟消耗多少热量？我 65kg"],
      node: <BurnCard activity="run" minutes={30} weightKg={65} />,
    },
    {
      label: "配速",
      note: "距离与用时来自你的原话 · 配速与完赛预测由界面算",
      asks: ["我 5 公里跑了 25 分钟，配速多少？"],
      node: <PaceCard distanceKm={5} durationSec={1500} />,
    },
    {
      label: "日期间隔",
      note: "两个日期来自你的原话 · 天数与工作日由界面算",
      asks: ["今天到年底还有多少天？"],
      node: <DateDiffCard title="距离年底" from="2026-11-17" to="2026-12-31" />,
    },
    {
      label: "油费",
      note: "距离 / 油耗 / 油价来自你的原话 · 油量与费用由界面折算",
      asks: ["自驾 320 公里，油耗 7.5，油价 8 块 1，油费多少？"],
      node: <FuelCard title="自驾去杭州" distanceKm={320} consumption={7.5} price={8.1} />,
    },
    {
      label: "百分比",
      note: "两个数来自你的原话 · 百分比与剩余由界面算",
      asks: ["这个月花了 3200，预算 8000，占比多少？"],
      node: <PercentCard title="本月支出占比" part={3200} whole={8000} />,
    },
    {
      label: "进制",
      note: "数值来自你的原话 · 各进制表示与位宽由界面算",
      asks: ["255 的二进制和十六进制是多少？"],
      node: <RadixCard value={255} base={10} />,
    },
    {
      label: "咖啡因",
      note: "剂量与时间来自你的原话 · 睡前残留由界面按半衰期估算",
      asks: ["我下午 2 点半喝了杯美式，23 点半睡，睡前还剩多少咖啡因？"],
      node: <CaffeineCard items={[{ name: "美式", mg: 150, at: "14:30" }]} bedtime="23:30" />,
    },
    {
      label: "年龄 / 生肖",
      note: "生日来自你的原话 · 周岁 / 生肖 / 星座由界面按本地日历算",
      asks: ["1995 年 8 月 20 日出生，今年多大了？"],
      node: <AgeCard title="生日" date="1995-08-20" />,
    },
    {
      label: "税后工资",
      note: "税前 / 五险一金 / 专项附加来自你的原话 · 税额与到手由界面按内置税率表算",
      asks: ["月薪 2 万 5，五险一金 3000，专项附加 1500，到手多少？"],
      node: <SalaryCard title="10 月工资" gross={25000} social={3000} special={1500} />,
    },
    {
      label: "饮水",
      note: "体重与杯量来自你的原话 · 推荐量与剩余由界面按 30ml/kg 算",
      asks: ["我 60 公斤，早上喝了两杯 250ml，达标了吗？"],
      node: <WaterCard weightKg={60} cups={[{ name: "水杯", ml: 250, at: "08:10" }, { name: "水杯", ml: 250, at: "10:30" }]} />,
    },
    {
      label: "下载时长",
      note: "大小与带宽来自你的原话 · 耗时由界面按十进制口径换算",
      asks: ["50GB 的游戏，500M 宽带要下多久？"],
      node: <DownloadCard title="下这个游戏" size={50} sizeUnit="GB" speed={500} speedUnit="Mbps" />,
    },
    {
      label: "加权成绩",
      note: "分数与学分来自你的原话 · 加权平均由界面算",
      asks: ["高数 92 学分 5，英语 88 学分 3，加权平均多少？"],
      node: <GradeCard title="这学期" items={[{ name: "高数", score: 92, credit: 5 }, { name: "英语", score: 88, credit: 3 }, { name: "体育", score: 95, credit: 1 }]} />,
    },
    {
      label: "配比缩放",
      note: "主料量与配比来自你的原话 · 配料用量由界面按主料缩放",
      asks: ["300 克米，水米比 1:1.2，水要多少？"],
      node: <RatioCard title="焖饭" baseName="米" baseAmount={300} items={[{ name: "水", per: 1.2 }]} unit="g" />,
    },
    {
      label: "算式求值",
      note: "表达式来自你的原话 · 结果由界面本机求值",
      asks: ["帮我算 3 个人的房费：388 × 3 - 75"],
      node: <CalcCard title="房费" expr="388 * 3 - 75" unit="元" />,
    },
    {
      label: "折扣满减",
      note: "原价与折扣 / 满减来自你的原话 · 实付与省了多少由界面算",
      asks: ["499 的外套打 8 折，再满 300 减 40，到手多少？"],
      node: <DiscountCard title="这件外套" original={499} discount={0.8} tiers={[{ threshold: 300, off: 40 }]} />,
    },
    {
      label: "倍速播放",
      note: "时长与倍速来自你的原话 · 倍速耗时与省下多少由界面算",
      asks: ["2 小时的课开 2 倍速要多久？"],
      node: <PlaybackCard title="这门课" durationSec={7200} speed={2} />,
    },
    {
      label: "到达时刻",
      note: "出发时刻与各段耗时来自你的原话 · 到达时刻由界面按本机日历推算",
      asks: ["18:05 出发，高铁 42 分钟再地铁 25 分钟，几点到？"],
      node: <EtaCard title="回家" depart="18:05" legs={[{ minutes: 42, label: "高铁" }, { minutes: 25, label: "地铁" }]} />,
    },
    {
      label: "直线距离",
      note: "经纬度是常识参数 · 距离由界面按 haversine 推算（不是公路里程）",
      asks: ["北京到上海的直线距离？"],
      node: <DistanceCard title="北京 → 上海" from={{ name: "北京", lat: 39.9042, lng: 116.4074 }} to={{ name: "上海", lat: 31.2304, lng: 121.4737 }} />,
    },
    {
      label: "中文数字",
      note: "数值来自你的原话 · 中文数字与人民币大写由界面按万进制转写",
      asks: ["12300 的大写金额怎么写？"],
      node: <NumCnCard value={12300} currency="¥" />,
    },
    {
      label: "孕周",
      note: "末次月经来自你的原话 · 孕周 / 预产期 / 阶段由界面按本地日历推算",
      asks: ["末次月经 5 月 10 日，现在孕几周了？"],
      node: <PregnancyCard title="宝宝" lmp="2026-05-10" />,
    },
    {
      label: "身份证解析",
      note: "号码来自你的原话 · 校验位 / 出生 / 性别 / 省份由界面按 GB 11643 推算，卡上打码",
      asks: ["帮我看看 33010219950820123X 是不是有效号码"],
      node: <IdCardCard id="33010219950820123X" />,
    },
    {
      label: "周数",
      note: "日期来自你的原话 · ISO 周数与年内第几天由界面算",
      asks: ["今天是一年中的第几周？"],
      node: <WeekNumCard date="2026-11-17" />,
    },
    {
      label: "价税分离",
      note: "金额与税率来自你的原话 · 税额由界面按价税分离口径算",
      asks: ["含税 1130，13% 的税率，税额多少？"],
      node: <VatCard title="这张发票" amount={1130} rate={0.13} />,
    },
    {
      label: "目标分数",
      note: "目标与各项分数 / 权重来自你的原话 · 剩余部分要考多少由界面反推",
      asks: ["期中 88 占 30%，目标 90，期末占 70% 要考多少？"],
      node: <TargetCard title="高数" target={90} items={[{ name: "期中", score: 88, weight: 30 }]} remainingWeight={70} remainingName="期末" />,
    },
    {
      label: "步数换算",
      note: "步数来自你的原话或计步工具 · 距离与热量由界面按步幅推算",
      asks: ["今天走了 8500 步，等于多少公里？"],
      node: <StepsCard title="今天的步数" steps={8500} />,
    },
    {
      label: "购买力换算",
      note: "金额 / 通胀率 / 年限来自你的原话 · 等价金额由界面按年复利算",
      asks: ["30 万按 3% 通胀放 10 年相当于多少？"],
      node: <InflateCard title="婚礼预算" amount={300000} rate={0.03} years={10} />,
    },
    {
      label: "时薪换算",
      note: "月薪与工时来自你的原话 · 时薪由界面按 21.75 计薪天 ÷ 8 小时折算",
      asks: ["月薪两万，时薪是多少？"],
      node: <HourlyCard title="这份 offer" monthly={20000} />,
    },
    {
      label: "加班费",
      note: "月薪 / 时薪与加班时长来自你的原话 · 金额由界面按劳动法 1.5/2/3 倍算",
      asks: ["月薪一万五，这个月平时加班 20 小时该给多少？"],
      node: <OvertimeCard title="这个月的加班" monthly={15000} hours={20} kind="workday" />,
    },
    {
      label: "涂料用量",
      note: "房间尺寸来自你的原话 · 用量与桶数由界面按墙面面积算",
      asks: ["客厅 5×4 米刷两遍漆要买多少？"],
      node: <PaintCard title="客厅刷墙" lengthM={5} widthM={4} />,
    },
    {
      label: "热量缺口",
      note: "体重与目标来自你的原话 · 所需天数由界面按 7700 千卡/kg 折算",
      asks: ["78 公斤减到 70，每天少 500 千卡要多久？"],
      node: <DeficitCard title="减到 70 公斤" nowKg={78} goalKg={70} />,
    },
    {
      label: "电费估算",
      note: "功率与时长来自你的原话 · 耗电与电费由界面按度数折算",
      asks: ["空调 1500 瓦开 8 小时，一个月电费多少？"],
      node: <PowerCard title="空调开一晚" watts={1500} hoursPerDay={8} />,
    },
    {
      label: "停车费",
      note: "时刻与费率来自你的原话 · 时长与金额由界面按半小时向上取整算",
      asks: ["10 点 20 进、14 点 05 出，每小时 8 块，停车费多少？"],
      node: <ParkingCard title="商场停车" enter="10:20" exit="14:05" ratePerHour={8} freeMinutes={15} />,
    },
    {
      label: "瓷砖用量",
      note: "面积与规格来自你的原话 · 片数与箱数由界面按面积折算",
      asks: ["30 平米客厅铺 60×60 的砖要多少片？"],
      node: <TileCard title="客厅铺砖" areaM2={30} />,
    },
    {
      label: "体脂率",
      note: "围度来自你的原话 · 体脂率由界面按海军围度公式估算",
      asks: ["男，身高 178，腰围 85，颈围 38，体脂大概多少？"],
      node: <BodyFatCard title="体脂估算" sex="male" heightCm={178} waistCm={85} neckCm={38} weightKg={75} />,
    },
    {
      label: "订阅账单",
      note: "订阅与金额来自你的原话 · 年支出与月均由界面按周期折算",
      asks: ["Netflix 每月 68，iCloud 每月 21，健身房年卡 2400，一年花多少？"],
      node: (
        <SubscriptionCard
          title="我的订阅"
          items={[
            { name: "Netflix", amount: 68, cycle: "month" },
            { name: "iCloud 200G", amount: 21, cycle: "month" },
            { name: "健身房年卡", amount: 2400, cycle: "year" },
          ]}
        />
      ),
    },
    {
      label: "颜色对比度",
      note: "两个色值来自你的原话 · 对比度与 WCAG 各档由界面按相对亮度算",
      asks: ["#767676 的字放在白底上能过 AA 吗？"],
      node: <ContrastCard title="正文配色" fg="#767676" bg="#FFFFFF" />,
    },
    {
      label: "1RM",
      note: "重量与次数来自你的原话 · 1RM 与训练表由界面按 Brzycki 公式算",
      asks: ["卧推 80 公斤做了 5 次，极限大概多少？"],
      node: <OneRepMaxCard title="卧推" weightKg={80} reps={5} />,
    },
    {
      label: "宏量分配",
      note: "热量与体重来自你的原话 · 克数与占比由界面按蛋白 g/kg 算",
      asks: ["每天 2200 千卡、70 公斤减脂，蛋白脂肪碳水怎么分？"],
      node: <MacrosCard title="减脂期的一天" kcal={2200} weightKg={70} goal="cut" />,
    },
    {
      label: "IPv4 子网",
      note: "IP 与掩码来自你的原话 · 网络 / 广播 / 主机数由界面按位运算算",
      asks: ["192.168.1.10/24 这个网段可用范围是多少？"],
      node: <SubnetCard title="办公室网段" ip="192.168.1.10" prefix={24} />,
    },
    {
      label: "回本估算",
      note: "投入与月净收益来自你的原话 · 回本月份与回报率由界面算",
      asks: ["开店投 12 万，每月净赚 3500，多久回本？"],
      node: <RoiCard title="开个小店" invest={120000} monthlyProfit={3500} />,
    },
    {
      label: "图表",
      note: "Mermaid 源码",
      asks: ["画一个审批流程图"],
      node: <MermaidDiagram code={"flowchart LR\n  A[用户] --> B{要图吗}\n  B -- 要 --> C[输出 mermaid]"} height={200} title="图表" />,
    },
  ]

  /** 整段显隐：按来源分组时，筛选档命中且（空搜索或有卡样命中）。只在 JSX 表达式里调用。 */
  const shown = (samples: CardSampleSpec[], bucket: GalleryFilter): boolean =>
    groupBy() === "source" &&
    (filter() === "all" || filter() === bucket) &&
    (QUERY().trim() === "" || samples.some((s) => queryHit(s.label, s.note, s.asks)))

  /** 当前筛选档下的卡样全集（供按场景分组使用）。 */
  const filteredSamples = (): CardSampleSpec[] => {
    const f = filter()
    if (f === "fav") return favSamples()
    if (f === "local") return localSamples
    if (f === "tools") return toolSamples
    if (f === "gen") return genSamples
    return [...localSamples, ...toolSamples, ...genSamples]
  }

  /** 某个场景分组下命中的卡样（已按收藏置顶）。 */
  const topicSamples = (id: CardGroupId): CardSampleSpec[] =>
    ordered(filteredSamples().filter((s) => groupOf(s.label) === id))

  /** 场景分组是否显示：按场景分组、非收藏空档、且该组有卡样命中。 */
  const topicShown = (id: CardGroupId): boolean => {
    if (groupBy() !== "topic" || filter() === "fav") return false
    const list = topicSamples(id)
    if (list.length === 0) return false
    return QUERY().trim() === "" || list.some((s) => queryHit(s.label, s.note, s.asks))
  }

  /** 当前可见分组的折叠键列表，用于「全部展开 / 全部收起」与空态判定。 */
  const visibleGroupIds = (): string[] => {
    if (filter() === "fav") return favSamples().length > 0 ? ["fav"] : []
    if (groupBy() === "topic") {
      return TOPIC_GROUPS.filter((g) => topicShown(g.id)).map((g) => `topic:${g.id}`)
    }
    const ids: string[] = []
    if (shown(localSamples, "local")) ids.push("source:local")
    if (shown(toolSamples, "tools")) ids.push("source:tools")
    if (shown(genSamples, "gen")) ids.push("source:gen")
    return ids
  }

  const anyGroupOpen = (): boolean => visibleGroupIds().some((id) => collapsed()[id] !== true)

  const toggleAllGroups = () => {
    const ids = visibleGroupIds()
    if (ids.length === 0) return
    const cur = { ...collapsed() }
    const closeAll = anyGroupOpen()
    for (const id of ids) {
      if (closeAll) cur[id] = true
      else delete cur[id]
    }
    collapsed.set(cur)
    void setItem(COLLAPSED_KEY, JSON.stringify(cur)).catch(() => {})
  }

  return (
    <ScrollShadow
      style={{ flex: 1, minHeight: 0 }}
      edge={PANEL}
      scrollbar={false}
      contentStyle={{ paddingHorizontal: 16, paddingBottom: 26, gap: 14 }}
    >
      <View style={{ gap: 4, paddingTop: 2 }}>
        <Text style={{ fontSize: 13.5, lineHeight: 19, fontWeight: "600", color: "#111" }}>
          任务回复里的卡片
        </Text>
        <Text style={{ fontSize: 11.5, lineHeight: 17, color: "rgba(0,0,0,0.5)" }}>
          助理回答会按内容自动带上这些卡。下面是实样，点「问一问」试试真卡。
        </Text>
      </View>

      {/* 搜索：按名称与说明过滤卡样（卡样多了以后直达，不用长滚） */}
      <Input
        placeholder="搜索卡片"
        accessibilityLabel="搜索卡片"
        onChange={({ value }) => QUERY.set(value)}
      />

      {/* 分类筛选：卡样多了以后用类别直达，不用长滚；chip 带计数；选择记到本地 */}
      <View role="group" accessibilityLabel="卡片分类" style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
        <Each of={FILTERS} key={(f) => f.id}>
          {(f) => {
            const active = filter() === f().id
            const count = countFor(f().id)
            return (
              <View
                role="button"
                accessibilityLabel={`筛选：${f().label}`}
                onPress={() => {
                  filter.set(f().id)
                  void setItem(FILTER_KEY, f().id).catch(() => {})
                }}
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 4,
                  paddingHorizontal: 10,
                  paddingVertical: 5,
                  borderRadius: 999,
                  backgroundColor: active ? "rgba(0,0,0,0.78)" : "rgba(0,0,0,0.045)",
                }}
                hoverStyle={{ backgroundColor: active ? "rgba(0,0,0,0.78)" : "rgba(0,0,0,0.08)" }}
                activeStyle={{ transform: [{ scale: 0.97 }] }}
              >
                <Text style={{ fontSize: 12, lineHeight: 17, fontWeight: active ? "600" : "400", color: active ? "#fff" : "rgba(0,0,0,0.55)" }}>
                  {f().label}
                </Text>
                <Text style={{ fontSize: 10.5, lineHeight: 14, fontVariant: ["tabular-nums"], color: active ? "rgba(255,255,255,0.6)" : "rgba(0,0,0,0.35)" }}>
                  {`${count}`}
                </Text>
              </View>
            )
          }}
        </Each>
      </View>

      {/* 分组方式切换与全部展开 / 收起 */}
      <If when={filter() !== "fav"}>
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
          <View role="group" accessibilityLabel="分组方式" style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
            <Icons name="layers" size={12} color="rgba(0,0,0,0.4)" />
            <Text style={{ fontSize: 11.5, color: "rgba(0,0,0,0.45)" }}>分组</Text>
            <Each of={GROUP_BYS} key={(g) => g.id}>
              {(g) => {
                const active = groupBy() === g().id
                return (
                  <View
                    role="button"
                    accessibilityLabel={`分组：${g().label}`}
                    onPress={() => {
                      groupBy.set(g().id)
                      void setItem(GROUP_BY_KEY, g().id).catch(() => {})
                    }}
                    style={{
                      paddingHorizontal: 9,
                      paddingVertical: 4,
                      borderRadius: 999,
                      backgroundColor: active ? "rgba(0,0,0,0.78)" : "rgba(0,0,0,0.045)",
                    }}
                    hoverStyle={{ backgroundColor: active ? "rgba(0,0,0,0.78)" : "rgba(0,0,0,0.08)" }}
                    activeStyle={{ transform: [{ scale: 0.97 }] }}
                  >
                    <Text style={{ fontSize: 11.5, lineHeight: 16, fontWeight: active ? "600" : "400", color: active ? "#fff" : "rgba(0,0,0,0.55)" }}>
                      {g().label}
                    </Text>
                  </View>
                )
              }}
            </Each>
          </View>
          <If when={QUERY().trim() === "" && visibleGroupIds().length > 0}>
            <View
              role="button"
              accessibilityLabel={anyGroupOpen() ? "全部收起" : "全部展开"}
              onPress={toggleAllGroups}
              style={{
                paddingHorizontal: 9,
                paddingVertical: 4,
                borderRadius: 999,
                backgroundColor: "rgba(0,0,0,0.04)",
              }}
              hoverStyle={{ backgroundColor: "rgba(0,0,0,0.08)" }}
              activeStyle={{ transform: [{ scale: 0.97 }] }}
            >
              <Text style={{ fontSize: 11.5, lineHeight: 16, color: "rgba(0,0,0,0.55)" }}>
                {anyGroupOpen() ? "全部收起" : "全部展开"}
              </Text>
            </View>
          </If>
        </View>
      </If>

      {/* 收藏段：fav 档只渲染星标过的卡样（跨段捞齐） */}
      <If when={filter() === "fav" && favSamples().length > 0}>
        <Section title="收藏的卡样" note="星标过的常用卡，跨启动保留" icon="star" count={favSamples().length}>
          {favSamples().map((s) => (
            <CardSample label={s.label} note={s.note} asks={s.asks} node={s.node} onAsk={ask} fav={() => favs().includes(s.label)} onToggleFav={toggleFav} />
          ))}
        </Section>
      </If>

      {/* 按来源分组 */}
      <If when={shown(localSamples, "local")}>
        <Section
          title="本机取数的卡"
          note="数值由本机联网或工具补全，模型不编数"
          count={localSamples.length}
          open={() => isGroupOpen("source:local")}
          onToggle={() => toggleGroup("source:local")}
        >
          {ordered(localSamples).map((s) => (
            <CardSample label={s.label} note={s.note} asks={s.asks} node={s.node} onAsk={ask} fav={() => favs().includes(s.label)} onToggleFav={toggleFav} />
          ))}
        </Section>
      </If>

      <If when={shown(toolSamples, "tools")}>
        <Section
          title="来自工具与连接器"
          note="条目必须来自真实工具结果或用户原话"
          count={toolSamples.length}
          open={() => isGroupOpen("source:tools")}
          onToggle={() => toggleGroup("source:tools")}
        >
          {ordered(toolSamples).map((s) => (
            <CardSample label={s.label} note={s.note} asks={s.asks} node={s.node} onAsk={ask} fav={() => favs().includes(s.label)} onToggleFav={toggleFav} />
          ))}
        </Section>
      </If>

      <If when={shown(genSamples, "gen")}>
        <Section
          title="助理生成的卡"
          note="内容就是助理的回答，同图表先例"
          count={genSamples.length}
          open={() => isGroupOpen("source:gen")}
          onToggle={() => toggleGroup("source:gen")}
        >
          {ordered(genSamples).map((s) => (
            <CardSample label={s.label} note={s.note} asks={s.asks} node={s.node} onAsk={ask} fav={() => favs().includes(s.label)} onToggleFav={toggleFav} />
          ))}
        </Section>
      </If>

      {/* 按场景分组 */}
      <Each of={TOPIC_GROUPS} key={(g) => g.id}>
        {(g) => (
          <If when={topicShown(g().id)}>
            <Section
              title={g().title}
              note={g().note}
              icon={g().icon}
              count={topicSamples(g().id).length}
              open={() => isGroupOpen(`topic:${g().id}`)}
              onToggle={() => toggleGroup(`topic:${g().id}`)}
            >
              {topicSamples(g().id).map((s) => (
                <CardSample label={s.label} note={s.note} asks={s.asks} node={s.node} onAsk={ask} fav={() => favs().includes(s.label)} onToggleFav={toggleFav} />
              ))}
            </Section>
          </If>
        )}
      </Each>

      {/* 收藏档空：告诉用户怎么收藏，别留整页空白 */}
      <If when={filter() === "fav" && favSamples().length === 0}>
        <View
          role="group"
          accessibilityLabel="还没有收藏"
          style={{
            alignItems: "center",
            gap: 5,
            borderRadius: 12,
            borderWidth: 1,
            borderColor: "rgba(0,0,0,0.06)",
            backgroundColor: "#fff",
            paddingVertical: 22,
            paddingHorizontal: 14,
          }}
        >
          <Icons name="star" size={20} color="rgba(0,0,0,0.35)" />
          <Text style={{ fontSize: 12.5, fontWeight: "600" }}>还没有收藏的卡样</Text>
          <Text style={{ textAlign: "center", fontSize: 11.5, lineHeight: 16, color: "rgba(0,0,0,0.45)" }}>
            切回「全部」，点卡样名字旁的星标收藏。
          </Text>
        </View>
      </If>

      {/* 搜索 / 筛选组合后一无所见：给一句空态，别留整页空白 */}
      <If when={(filter() !== "fav" || favSamples().length > 0) && visibleGroupIds().length === 0}>
        <View
          role="group"
          accessibilityLabel="没有匹配的卡片"
          style={{
            alignItems: "center",
            gap: 5,
            borderRadius: 12,
            borderWidth: 1,
            borderColor: "rgba(0,0,0,0.06)",
            backgroundColor: "#fff",
            paddingVertical: 22,
            paddingHorizontal: 14,
          }}
        >
          <Icons name="search" size={20} color="rgba(0,0,0,0.35)" />
          <Text style={{ fontSize: 12.5, fontWeight: "600" }}>没有匹配的卡片</Text>
          <Text style={{ textAlign: "center", fontSize: 11.5, lineHeight: 16, color: "rgba(0,0,0,0.45)" }}>
            换个搜索词，或把筛选切回「全部」看看。
          </Text>
        </View>
      </If>
    </ScrollShadow>
  )
}
