// card-directive.ts —— 任务结果里的富卡片围栏。
//
// 天气（```weather）沿用 ADR-0021 的契约；地图 / 股市由 CLI 在结果落库前
// 确定性补全（`apps/cli/src/map.rs` / `stock.rs`），其余卡片的数据必须来自
// 工具 / 连接器或用户原话；翻译 / 食谱是生成型内容（同 Mermaid 先例）。
// UI 只做**严格解析**，不补数、不猜字段：
//
//   地图    ```map       {"title":"半日路线","places":[...]} → CLI 补全坐标
//   股市    ```stock     {"symbol":"AAPL"} → CLI 补全周期蜡烛
//   活动    ```event     {"title":"...","time":"...","place":"...",...}
//   日程    ```calendar  {"days":[...]}
//   登机牌  ```boarding  {...}
//   小票    ```receipt   {...}
//   邮件    ```mail      {"title":"收件箱","items":[{"from","subject","preview","time",...}]}
//   心率    ```heart     {"bpm":72,"mode":"resting"}
//   专注    ```focus     {"minutes":25}
//   快递    ```parcel    {"carrier","tracking","status","events":[{time,text,place}]}
//   购物车  ```cart      {"merchant","items":[{name,qty,price,note}],"total"}
//   待办    ```todo      {"title":"今天","items":[{"text","note","done"}]}
//   倒数日  ```countdown {"title":"考研","date":"2026-12-20","time":"08:30 开考","tag":"考试"}
//   翻译    ```translate {"source":"...","translated":"...","from":"英语","to":"中文"}
//   食谱    ```recipe    {"name":"番茄炒蛋","meta":{"time","servings","difficulty"},"ingredients":[...],"steps":[...]}
//   音乐    ```music     {"name","artist","album","state","durationSec","positionSec"}
//   汇率    ```fx        {"from":"USD","to":"CNY","amount":100} → CLI 补全汇率
//   单词    ```word      {"word","phonetic","meanings":[{pos,def}],"examples":[{text,translated}],"note"}
//   对比    ```compare   {"title","options":[{name,tagline,pros,cons,score}],"verdict"}
//   行程    ```trip      {"title","meta":{"days","budget","season"},"days":[{label,title,items:[{time,name,place,note}]}],"tips"}
//   配色    ```palette   {"name","theme","colors":[{hex,name,usage}]}
//   时间线  ```timeline  {"title","items":[{date,label,desc,done}],"note"}
//   打卡    ```habit     {"name","days":[{date,done}],"note"}
//   代码    ```snippet   {"title","lang","code","note"}
//   纪要    ```meeting   {"title","date","attendees","points","actions":[{text,owner,due}],"note"}
//   分账    ```split     {"title","currency","people","expenses":[{payer,amount,note}]}
//   统计图  ```chart     {"title","unit","items":[{label,value}],"note"}（条长界面按最大值归一）
//   记账    ```expense   {"title","currency","items":[{name,amount,category}],"note"}（合计界面算）
//   目标    ```goal      {"title","unit","target","done","deadline","milestones":[{label,done}],"note"}（百分比界面算）
//   换算    ```convert   {"value":180,"unit":"磅","items":[{unit,value}],"note"}
//   链接    ```links     {"title","items":[{name,url}],"note"}（url 须是真实 http(s) 链接）
//   房贷    ```loan      {"title","principal","rate","years","method"}（月供与利息界面按公式算）
//   健康指标 ```bmi      {"title","height","weight","age"}（BMI 与分级界面算）
//   快捷键  ```shortcut  {"title","items":[{keys,desc}],"note"}
//   代码对比 ```gitdiff  {"title","lang","lines":[{op,text}],"note"}（op 只有 add / del / ctx）
//   决策    ```decision  {"title","options":[{label,weight}],"chosen","reason"}（占比界面按权重归一）
//   时区    ```worldclock {"title","me","items":[{city,offset}],"note"}（各地时刻界面按渲染时刻算）
//   密码    ```password  {"title","length","sets","exclude"}（密码本体由界面本机生成，模型不写）
//   Cron    ```cron      {"expr","desc"}（触发时刻界面按本机时区推算，表达式解析失败整卡拒绝）
//   语录    ```quote     {"text","author","source","translated","note"}
//   月历    ```month     {"month","title","marks":[{date,label,kind}],"note"}（date 须落在月内）
//   预算    ```budget    {"title","currency","items":[{category,budget,spent}],"note"}（金额来自用户原话，合计界面算）
//   抽签    ```pick      {"title","options":[...],"note"}（抽中结果由界面本机随机抽，围栏出现 picked 整卡拒绝）
//   测验    ```quiz      {"title","items":[{q,a}],"note"}（答案在卡上点开）
//   健身    ```workout   {"title","meta":{duration,level},"items":[{name,sets,reps,note}],"note"}（总组数界面累加）
//   评分    ```scorecard {"title","items":[{label,score,max}],"verdict","note"}（总分与占比界面算，max 全有或全无）
//   二维码  ```qrcode    {"text","label","note"}（码由界面本机编码渲染，编不出整卡拒绝）
//   储蓄    ```savings   {"title","principal","monthly","rate","years","currency","note"}（未来价值与利息界面按公式算）
//   正则    ```regex     {"pattern","flags","samples":[...],"note"}（匹配结果界面在同一正则上求值，编译失败整卡拒绝）
//   文本统计 ```textstats {"title","text","note"}（字数 / 词数 / 行数 / 阅读时长界面算）
//   睡眠    ```sleep     {"mode":"wake"|"bed","time":"HH:MM","note"}（各档建议时刻界面按 90 分钟周期推算）
//   Base64 ```base64   {"text":"...","mode":"encode"|"decode","note"}（编码结果界面本机算，解不出来整卡拒绝）
//   比价    ```unitprice {"title","currency","items":[{"name","price","qty","unit"}],"note"}（单位价与排名界面折算）
//   运动消耗 ```burn   {"activity","minutes","weightKg","note"}（消耗热量界面按内置 MET 表算）
//   配速    ```pace     {"distanceKm","durationSec","note"}（配速与完赛预测界面算）
//   日期间隔 ```datediff {"from","to","note"}（天数与工作日数界面算）
//   油费    ```fuel     {"distanceKm","consumption","price","currency","note"}（油量与费用界面算）
//   百分比  ```percent  {"part","whole","note"}（百分比与剩余界面算）
//   进制    ```radix    {"value","base","note"}（各进制表示与位宽界面算）
//   咖啡因  ```caffeine {"items":[{name,mg,at}],"bedtime","note"}（残留与分档界面按半衰期算）
//   年龄    ```age      {"date","note"}（周岁 / 生肖 / 星座界面按本地日历算）
//   税后工资 ```salary  {"gross","social","special","currency","note"}（税额与到手界面按内置税率表算）
//   饮水    ```water    {"weightKg","cups":[{name,ml,at}],"note"}（推荐量与剩余界面按 30ml/kg 算）
//   下载时长 ```download {"size","sizeUnit","speed","speedUnit","note"}（耗时与单位换算界面算）
//   加权成绩 ```grade   {"items":[{name,score,credit}],"note"}（加权平均与学分合计界面算）
//   配比缩放 ```ratio   {"baseName","baseAmount","items":[{name,per}],"unit","note"}（配料用量界面按主料缩放）
//   算式    ```calc     {"expr","unit","note"}（结果界面按内置求值器算，只认 + - * / ^ ( ) %）
//   折扣满减 ```discount {"original","discount","tiers":[{threshold,off}],"currency","note"}（实付与省了多少界面算）
//   倍速播放 ```playback {"durationSec","speed","note"}（倍速耗时与省下多少界面算）
//   到达时刻 ```eta      {"depart","legs":[{minutes,label}],"note"}（到达时刻界面按本机日历推算）
//   直线距离 ```distance {"from":{name,lat,lng},"to":{name,lat,lng},"title","note"}（距离界面按 haversine 算）
//   中文数字 ```numcn    {"value","currency","note"}（中文数字与人民币大写界面按万进制转写）
//   分期年化 ```installment {"principal","months","feeRate","currency","note"}（每期还款与 IRR 年化界面算）
//   孕周    ```pregnancy {"lmp","title","note"}（孕周 / 预产期 / 阶段界面按本地日历算）
//   身份证  ```idcard    {"id","title","note"}（校验位 / 出生 / 性别 / 省份界面推算，卡上号码打码）
//   周数    ```weeknum   {"date","note"}（ISO 周数 / 年内第几天界面算）
//   小费分摊 ```tip      {"bill","tipRate","people","currency","note"}（小费 / 总额 / 每人界面算）
//   价税分离 ```vat      {"amount","rate","mode","currency","note"}（税额与不含税 / 含税界面算）
//   目标分数 ```target   {"target","items":[{name,score,weight}],"remainingWeight","remainingName","max","note"}（所需分数界面反推）
//   步数换算 ```steps    {"steps","heightCm","weightKg","note"}（距离 / 热量 / 楼层界面算）
//   购买力   ```inflate  {"amount","rate","years","mode","currency","note"}（等价金额界面按年复利算）
//   时薪换算 ```hourly   {"monthly","hoursPerDay","daysPerMonth","currency","note"}（时薪 / 日薪按 21.75 天 ÷ 8 小时界面算）
//   加班费   ```overtime  {"monthly","hourly","hours","kind","currency","note"}（按劳动法 1.5/2/3 倍界面算）
//   涂料用量 ```paint     {"lengthM","widthM","heightM","openingsM2","coveragePerL","coats","note"}（用量与桶数界面算）
//   热量缺口 ```deficit   {"nowKg","goalKg","loseKg","dailyDeficit","note"}（所需天数按 7700 千卡/kg 界面算）
//   电费    ```power     {"watts","hoursPerDay","pricePerKwh","count","title","note"}（耗电与电费界面算）
//   停车费  ```parking   {"enter":"HH:MM","exit":"HH:MM","ratePerHour","freeMinutes","cap","title","note"}（时长与金额界面算）
//   瓷砖    ```tile      {"areaM2","tileLengthCm","tileWidthCm","wastePct","perBox","title","note"}（片数与箱数界面算）
//   体脂率  ```bodyfat   {"sex","heightCm","waistCm","neckCm","hipCm","weightKg","title","note"}（体脂率与分级按海军公式界面算）
//   订阅    ```subscription {"title","items":[{name,amount,cycle}],"currency","note"}（年支出与月均界面按周期折算）
//   对比度  ```contrast   {"title","fg","bg","note"}（对比度与 WCAG 各档界面按相对亮度算）
//   1RM    ```onerepmax {"title","weightKg","reps","note"}（1RM 与训练表界面按 Brzycki 算）
//   宏量    ```macros   {"title","kcal","weightKg","goal","note"}（蛋白 / 脂肪 / 碳水克数界面算）
//   子网    ```subnet   {"title","ip","prefix","note"}（网络 / 广播 / 主机数界面按位运算算）
//   回本    ```roi      {"title","invest","monthlyProfit","currency","note"}（回本月份与回报率界面算）
//
// 任一围栏不合法 → **整段回落正文**（宁可显示原文，也不显示一张错卡）。

import type {
  CardView,
  Message,
  WeatherView,
  MapCardView,
  StockCardView,
  EventCardView,
  CalendarCardView,
  BoardingCardView,
  ReceiptCardView,
  MailCardView,
  HeartCardView,
  FocusCardView,
  ParcelCardView,
  CartCardView,
  TodoCardView,
  CountdownCardView,
  TranslateCardView,
  RecipeCardView,
  MusicCardView,
  FxCardView,
  WordCardView,
  CompareCardView,
  TripCardView,
  PaletteCardView,
  TimelineCardView,
  HabitCardView,
  SnippetCardView,
  MeetingCardView,
  SplitCardView,
  ChartCardView,
  ExpenseCardView,
  GoalCardView,
  ConvertCardView,
  LinksCardView,
  LoanCardView,
  BmiCardView,
  ShortcutCardView,
  GitDiffCardView,
  DecisionCardView,
  WorldClockCardView,
  PasswordCardView,
  CronCardView,
  QuoteCardView,
  MonthCardView,
  BudgetCardView,
  PickCardView,
  QuizCardView,
  WorkoutCardView,
  ScorecardCardView,
  QrcodeCardView,
  SavingsCardView,
  RegexCardView,
  TextstatsCardView,
  SleepCardView,
  SunCardView,
  TdeeCardView,
  ElementCardView,
  EpochCardView,
  AqiCardView,
  Base64CardView,
  UnitpriceCardView,
  BurnCardView,
  PaceCardView,
  DatediffCardView,
  FuelCardView,
  PercentCardView,
  RadixCardView,
  CaffeineCardView,
  AgeCardView,
  SalaryCardView,
  WaterCardView,
  DownloadCardView,
  GradeCardView,
  RatioCardView,
  CalcCardView,
  DiscountCardView,
  PlaybackCardView,
  EtaCardView,
  DistanceCardView,
  NumcnCardView,
  InstallmentCardView,
  PregnancyCardView,
  IdcardCardView,
  WeeknumCardView,
  TipCardView,
  VatCardView,
  TargetCardView,
  StepsCardView,
  InflateCardView,
  HourlyCardView,
  OvertimeCardView,
  PaintCardView,
  DeficitCardView,
  PowerCardView,
  ParkingCardView,
  TileCardView,
  BodyFatCardView,
  SubscriptionCardView,
  ContrastCardView,
  OneRepMaxCardView,
  MacrosCardView,
  SubnetCardView,
  RoiCardView,
  DocCardView,
  MermaidCardView,
} from "./data"
import type { MapMarkerData } from "../../components/src/kit/kit-map"
import type { StockCandle, StockPeriod } from "../../components/src/kit/kit-stock"
import type { EventAttendee } from "../../components/src/kit/kit-event"
import type { CalendarAttendee, CalendarDay, CalendarMeeting } from "../../components/src/kit/kit-calendar-day"
import type { RcData, RcItem, RcLabels, RcTax } from "../../components/src/kit/kit-receipt"
import type { MailAttachment, MailItem } from "../../components/src/kit/kit-mail"
import type { HeartRange } from "../../components/src/kit/kit-heart"
import type { ParcelEvent } from "../../components/src/kit/kit-parcel"
import type { CartItem } from "../../components/src/kit/kit-cart"
import type { TodoItem } from "../../components/src/kit/kit-todo"
import { parseCronExpr } from "../../components/src/kit/kit-cron"
import { encodeQr } from "../../components/src/kit/qr-encode"
import { elementByZ } from "../../components/src/kit/kit-element"
import { decodeBase64 } from "../../components/src/kit/kit-base64"
import { BURN_ACTIVITIES } from "../../components/src/kit/kit-burn"
import { powerReport } from "../../components/src/kit/kit-power"
import { parkingReport } from "../../components/src/kit/kit-parking"
import { tileReport } from "../../components/src/kit/kit-tile"
import { bodyFatReport } from "../../components/src/kit/kit-bodyfat"
import { subscriptionReport } from "../../components/src/kit/kit-subscription"
import { contrastReport } from "../../components/src/kit/kit-contrast"
import { oneRepMaxReport } from "../../components/src/kit/kit-onerepmax"
import { macroReport } from "../../components/src/kit/kit-macros"
import { subnetReport } from "../../components/src/kit/kit-subnet"
import { roiReport } from "../../components/src/kit/kit-roi"
import { parseWeatherView } from "./weather-directive"

/** 单块体积上限：异常输出不拖垮解析与消息流。 */
export const MAX_CARD_DIRECTIVE = 32 * 1024

const LANGS = [
  "weather",
  "map",
  "stock",
  "event",
  "calendar",
  "boarding",
  "receipt",
  "mail",
  "heart",
  "focus",
  "parcel",
  "cart",
  "todo",
  "countdown",
  "translate",
  "recipe",
  "music",
  "fx",
  "word",
  "compare",
  "trip",
  "palette",
  "timeline",
  "habit",
  "snippet",
  "meeting",
  "split",
  "chart",
  "expense",
  "goal",
  "convert",
  "links",
  "loan",
  "bmi",
  "shortcut",
  "gitdiff",
  "decision",
  "worldclock",
  "password",
  "cron",
  "quote",
  "month",
  "budget",
  "pick",
  "quiz",
  "workout",
  "scorecard",
  "qrcode",
  "savings",
  "regex",
  "textstats",
  "sleep",
  "sun",
  "tdee",
  "element",
  "epoch",
  "aqi",
  "base64",
  "unitprice",
  "burn",
  "pace",
  "datediff",
  "fuel",
  "percent",
  "radix",
  "caffeine",
  "age",
  "salary",
  "water",
  "download",
  "grade",
  "ratio",
  "calc",
  "discount",
  "playback",
  "eta",
  "distance",
  "numcn",
  "installment",
  "pregnancy",
  "idcard",
  "weeknum",
  "tip",
  "vat",
  "target",
  "steps",
  "inflate",
  "hourly",
  "overtime",
  "paint",
  "deficit",
  "power",
  "parking",
  "tile",
  "bodyfat",
  "subscription",
  "contrast",
  "onerepmax",
  "macros",
  "subnet",
  "roi",
  "doc",
  "notion",
  "mermaid",
] as const
const FENCE = new RegExp(String.raw`\`\`\`(${LANGS.join("|")})[ \t]*\r?\n([\s\S]*?)\`\`\``, "g")

const isObj = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v)
const isStr = (v: unknown): v is string => typeof v === "string"
const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v)
const isBool = (v: unknown): v is boolean => typeof v === "boolean"

const optStr = (v: unknown): v is string | undefined => v === undefined || isStr(v)
const optNum = (v: unknown): v is number | undefined => v === undefined || isNum(v)
const optBool = (v: unknown): v is boolean | undefined => v === undefined || isBool(v)

function parseMap(v: unknown): MapCardView | null {
  if (!isObj(v)) return null
  const rawMarkers = v.markers
  if (!Array.isArray(rawMarkers) || rawMarkers.length === 0) return null
  const markers: MapMarkerData[] = []
  for (const item of rawMarkers) {
    if (!isObj(item)) return null
    if (!isStr(item.id) || !isStr(item.title) || !isNum(item.lat) || !isNum(item.lon)) return null
    if (!optStr(item.category) || !optStr(item.color) || !optStr(item.note) || !optStr(item.rating) || !optStr(item.image)) {
      return null
    }
    markers.push({
      id: item.id,
      title: item.title,
      lat: item.lat,
      lon: item.lon,
      category: item.category,
      color: item.color,
      note: item.note,
      rating: item.rating,
      image: item.image,
    })
  }
  if (!optStr(v.title) || !optNum(v.zoom) || !optBool(v.route)) return null
  let center: { lat: number; lon: number } | undefined
  if (v.center !== undefined) {
    if (!isObj(v.center) || !isNum(v.center.lat) || !isNum(v.center.lon)) return null
    center = { lat: v.center.lat, lon: v.center.lon }
  }
  return {
    title: v.title,
    center,
    zoom: v.zoom,
    route: v.route,
    markers,
  }
}

function parseCandle(v: unknown): StockCandle | null {
  if (!isObj(v)) return null
  if (!isNum(v.o) || !isNum(v.c) || !isNum(v.h) || !isNum(v.l)) return null
  return { o: v.o, c: v.c, h: v.h, l: v.l }
}

function parseStockPeriod(v: unknown): StockPeriod | null {
  if (!isObj(v)) return null
  if (!isStr(v.key) || !isStr(v.label) || !isStr(v.caption) || !isNum(v.change)) return null
  if (!Array.isArray(v.candles) || v.candles.length === 0) return null
  const candles: StockCandle[] = []
  for (const item of v.candles) {
    const candle = parseCandle(item)
    if (!candle) return null
    candles.push(candle)
  }
  let labels: string[] | undefined
  if (v.labels !== undefined) {
    if (!Array.isArray(v.labels) || v.labels.some((x) => !isStr(x))) return null
    labels = v.labels
  }
  return {
    key: v.key,
    label: v.label,
    caption: v.caption,
    change: v.change,
    candles,
    labels,
  }
}

function parseStock(v: unknown): StockCardView | null {
  if (!isObj(v)) return null
  if (!isStr(v.name) || !isStr(v.pair) || !isNum(v.price)) return null
  if (!Array.isArray(v.periods) || v.periods.length === 0) return null
  const periods: StockPeriod[] = []
  for (const item of v.periods) {
    const period = parseStockPeriod(item)
    if (!period) return null
    periods.push(period)
  }
  if (!optStr(v.initial)) return null
  return { name: v.name, pair: v.pair, price: v.price, periods, initial: v.initial }
}

function parseAttendee(v: unknown): EventAttendee | null {
  if (!isObj(v)) return null
  if (!isStr(v.initials) || !isStr(v.name) || !isStr(v.bg) || !isStr(v.fg)) return null
  return { initials: v.initials, name: v.name, bg: v.bg, fg: v.fg }
}

function parseEvent(v: unknown): EventCardView | null {
  if (!isObj(v)) return null
  if (!isStr(v.title) || !isStr(v.time) || !isStr(v.place)) return null
  if (!optStr(v.day) || !optNum(v.date)) return null
  let attendees: EventAttendee[] | undefined
  if (v.attendees !== undefined) {
    if (!Array.isArray(v.attendees)) return null
    attendees = []
    for (const item of v.attendees) {
      const person = parseAttendee(item)
      if (!person) return null
      attendees.push(person)
    }
  }
  return { day: v.day, date: v.date, title: v.title, time: v.time, place: v.place, attendees }
}

function parsePerson(v: unknown): CalendarAttendee | null {
  if (!isObj(v)) return null
  if (!isStr(v.initials) || !isStr(v.name) || !isStr(v.bg) || !isStr(v.fg)) return null
  return { initials: v.initials, name: v.name, bg: v.bg, fg: v.fg }
}

function parseMeeting(v: unknown): CalendarMeeting | null {
  if (!isObj(v)) return null
  if (!isStr(v.title) || !isStr(v.time) || !isStr(v.place) || !isStr(v.color)) return null
  let people: CalendarAttendee[] | undefined
  if (v.people !== undefined) {
    if (!Array.isArray(v.people)) return null
    people = []
    for (const item of v.people) {
      const person = parsePerson(item)
      if (!person) return null
      people.push(person)
    }
  }
  return { title: v.title, time: v.time, place: v.place, color: v.color, people }
}

function parseDay(v: unknown): CalendarDay | null {
  if (!isObj(v)) return null
  if (!isStr(v.dow) || !isNum(v.num) || !isStr(v.label) || !isStr(v.dateLabel)) return null
  if (!Array.isArray(v.meetings)) return null
  const meetings: CalendarMeeting[] = []
  for (const item of v.meetings) {
    const meeting = parseMeeting(item)
    if (!meeting) return null
    meetings.push(meeting)
  }
  return { dow: v.dow, num: v.num, label: v.label, dateLabel: v.dateLabel, meetings }
}

function parseCalendar(v: unknown): CalendarCardView | null {
  if (!isObj(v)) return null
  if (!Array.isArray(v.days) || v.days.length === 0) return null
  const days: CalendarDay[] = []
  for (const item of v.days) {
    const day = parseDay(item)
    if (!day) return null
    days.push(day)
  }
  if (!optNum(v.defaultIndex)) return null
  return { days, defaultIndex: v.defaultIndex }
}

function parseStop(v: unknown): { code: string; city: string; time: string } | null {
  if (!isObj(v)) return null
  if (!isStr(v.code) || !isStr(v.city) || !isStr(v.time)) return null
  return { code: v.code, city: v.city, time: v.time }
}

function parseBoarding(v: unknown): BoardingCardView | null {
  if (!isObj(v)) return null
  if (!isStr(v.flight) || !isStr(v.date) || !isStr(v.duration)) return null
  if (!isStr(v.gate) || !isStr(v.seat) || !isStr(v.board) || !isStr(v.zone)) return null
  if (!isStr(v.cabin)) return null
  const from = parseStop(v.from)
  const to = parseStop(v.to)
  if (!from || !to) return null
  if (v.passenger === undefined || !isObj(v.passenger)) return null
  if (!isStr(v.passenger.name) || !isStr(v.passenger.initials)) return null
  let delayedTimes: BoardingCardView["delayedTimes"]
  if (v.delayedTimes !== undefined) {
    if (!isObj(v.delayedTimes) || !isStr(v.delayedTimes.dep) || !isStr(v.delayedTimes.arr) || !isStr(v.delayedTimes.boards)) {
      return null
    }
    delayedTimes = { dep: v.delayedTimes.dep, arr: v.delayedTimes.arr, boards: v.delayedTimes.boards }
  }
  if (v.status !== undefined && v.status !== "on-time" && v.status !== "delayed") return null
  return {
    flight: v.flight,
    date: v.date,
    from,
    to,
    duration: v.duration,
    gate: v.gate,
    seat: v.seat,
    board: v.board,
    zone: v.zone,
    passenger: { name: v.passenger.name, initials: v.passenger.initials },
    cabin: v.cabin,
    delayedTimes,
    status: v.status,
  }
}

function parseItem(v: unknown): RcItem | null {
  if (!isObj(v) || !isStr(v.name) || !isNum(v.price)) return null
  return { name: v.name, price: v.price }
}

function parseTax(v: unknown): RcTax | null {
  if (!isObj(v)) return null
  if (!isStr(v.label) || !isNum(v.amount) || !isNum(v.rate) || !isNum(v.tax)) return null
  return { label: v.label, amount: v.amount, rate: v.rate, tax: v.tax }
}

function parseReceipt(v: unknown): ReceiptCardView | null {
  if (!isObj(v)) return null
  for (const key of ["store", "tagline", "address", "tel", "datetime", "regNo", "message", "barcode"]) {
    if (!isStr(v[key])) return null
  }
  if (v.font !== undefined && v.font !== "dot" && v.font !== "mono") return null
  if (!Array.isArray(v.items) || v.items.length === 0) return null
  const items: RcItem[] = []
  for (const item of v.items) {
    const row = parseItem(item)
    if (!row) return null
    items.push(row)
  }
  if (!Array.isArray(v.tax)) return null
  const tax: RcTax[] = []
  for (const row of v.tax) {
    const parsed = parseTax(row)
    if (!parsed) return null
    tax.push(parsed)
  }
  if (!optNum(v.paid)) return null
  let labels: RcLabels | undefined
  if (v.labels !== undefined) {
    if (!isObj(v.labels)) return null
    for (const key of ["subtotal", "total", "paid", "change"]) {
      if (!optStr(v.labels[key])) return null
    }
    labels = {
      subtotal: v.labels.subtotal as string | undefined,
      total: v.labels.total as string | undefined,
      paid: v.labels.paid as string | undefined,
      change: v.labels.change as string | undefined,
    }
  }
  const data: RcData = {
    font: v.font as RcData["font"],
    store: v.store as string,
    tagline: v.tagline as string,
    address: v.address as string,
    tel: v.tel as string,
    datetime: v.datetime as string,
    regNo: v.regNo as string,
    items,
    tax,
    paid: v.paid,
    message: v.message as string,
    barcode: v.barcode as string,
    labels,
  }
  return data
}

const MAX_MAIL_ITEMS = 30

function parseMailAttachment(v: unknown): MailAttachment | null {
  if (!isObj(v) || !isStr(v.name) || !optStr(v.size)) return null
  return { name: v.name, size: v.size }
}

function parseMailItem(v: unknown): MailItem | null {
  if (!isObj(v)) return null
  // 必填：发件人、主题、一行摘要、时间。预览不许为空——列表行没有摘要会塌成一条线。
  if (!isStr(v.from) || !isStr(v.subject) || !isStr(v.preview) || !isStr(v.time)) return null
  if (!optStr(v.id) || !optStr(v.address) || !optStr(v.initials) || !optStr(v.color)) return null
  if (!optBool(v.unread) || !optBool(v.markdown) || !optStr(v.group)) return null
  let body: string[] | undefined
  if (v.body !== undefined) {
    if (!Array.isArray(v.body) || v.body.some((p) => !isStr(p))) return null
    body = v.body
  }
  let attachments: MailAttachment[] | undefined
  if (v.attachments !== undefined) {
    if (!Array.isArray(v.attachments)) return null
    attachments = []
    for (const item of v.attachments) {
      const file = parseMailAttachment(item)
      if (!file) return null
      attachments.push(file)
    }
  }
  return {
    id: v.id,
    from: v.from,
    address: v.address,
    initials: v.initials,
    color: v.color,
    subject: v.subject,
    preview: v.preview,
    body,
    markdown: v.markdown,
    time: v.time,
    unread: v.unread,
    attachments,
    group: v.group,
  }
}

/** 邮件卡：items 必须来自 mail_list / mail_read 的真实结果（ADR-0022 D3）。 */
function parseMail(v: unknown): MailCardView | null {
  if (!isObj(v) || !optStr(v.title)) return null
  if (!Array.isArray(v.items) || v.items.length === 0 || v.items.length > MAX_MAIL_ITEMS) return null
  const items: MailItem[] = []
  for (const item of v.items) {
    const mail = parseMailItem(item)
    if (!mail) return null
    items.push(mail)
  }
  return { title: v.title, items }
}

function parseHeart(v: unknown): HeartCardView | null {
  if (!isObj(v) || !isNum(v.bpm)) return null
  if (v.mode !== undefined && v.mode !== "resting" && v.mode !== "active") return null
  return { bpm: v.bpm, mode: v.mode as HeartRange | undefined }
}

function parseFocus(v: unknown): FocusCardView | null {
  if (!isObj(v) || !isNum(v.minutes)) return null
  if (!optNum(v.min) || !optNum(v.max)) return null
  return { minutes: v.minutes, min: v.min, max: v.max }
}

const MAX_PARCEL_EVENTS = 30
const MAX_CART_ITEMS = 30
/** 金额上限：再大的值多半是模型把分 / 厘当成了元，拒绝整张卡而不是显示一串怪数字。 */
const MAX_CART_AMOUNT = 1_000_000_000
const MAX_CART_QTY = 999

/** 必填文本：trim 后非空且不超长；否则视为非法。 */
function reqText(v: unknown, max: number): string | null {
  if (!isStr(v)) return null
  const t = v.trim()
  return t === "" || t.length > max ? null : t
}

/** 可选文本：缺省 / null / 全空白 → undefined；类型不对或超长 → null（非法）。 */
function optText(v: unknown, max: number): string | undefined | null {
  if (v === undefined || v === null) return undefined
  if (!isStr(v)) return null
  const t = v.trim()
  if (t === "") return undefined
  return t.length > max ? null : t
}

/** 金额：缺省 / null → undefined；负数、非有限数或超上限 → null（非法）。 */
function optAmount(v: unknown, max: number): number | undefined | null {
  if (v === undefined || v === null) return undefined
  if (!isNum(v) || v < 0 || v > max) return null
  return v
}

/**
 * 快递卡：承运商 / 运单号 / 状态 / 最新在前的物流更新，全部必填。
 *
 * 字段一律 trim；可选字段的空串归为 undefined（不渲染空行），超长或类型不对
 * 整卡判非法——宁可回落正文，也不出一张排版被挤爆的卡。
 */
function parseParcel(v: unknown): ParcelCardView | null {
  if (!isObj(v)) return null
  const carrier = reqText(v.carrier, 40)
  const tracking = reqText(v.tracking, 64)
  const status = reqText(v.status, 24)
  const eta = optText(v.eta, 40)
  const from = optText(v.from, 40)
  const to = optText(v.to, 40)
  if (!carrier || !tracking || !status || eta === null || from === null || to === null) return null
  if (!Array.isArray(v.events) || v.events.length === 0 || v.events.length > MAX_PARCEL_EVENTS) return null
  const events: ParcelEvent[] = []
  for (const item of v.events) {
    if (!isObj(item)) return null
    const time = reqText(item.time, 40)
    const text = reqText(item.text, 200)
    const place = optText(item.place, 60)
    if (!time || !text || place === null) return null
    events.push({ time, text, place })
  }
  return { carrier, tracking, status, events, eta, from, to }
}

function parseCartItem(v: unknown): CartItem | null {
  if (!isObj(v)) return null
  const name = reqText(v.name, 80)
  const note = optText(v.note, 60)
  if (!name || note === null) return null
  // 件数必须是正整数：0 / 小数 / 负值会让「共 N 件」与行金额失真。
  if (!isNum(v.qty) || !Number.isInteger(v.qty) || v.qty < 1 || v.qty > MAX_CART_QTY) return null
  if (!isNum(v.price) || v.price < 0 || v.price > MAX_CART_AMOUNT) return null
  return { name, qty: v.qty, price: v.price, note }
}

/**
 * 购物车卡：条目与合计必填；小计 / 运费 / 优惠可选。
 *
 * 价格与金额必须是 0..MAX_CART_AMOUNT 的有限数，`total` 不能省；可选金额的空值
 * 归为 undefined，负值 / 非数整卡判非法。合计只显示调用方给的值，不做结算计算。
 */
function parseCart(v: unknown): CartCardView | null {
  if (!isObj(v)) return null
  const merchant = optText(v.merchant, 40)
  const currency = optText(v.currency, 4)
  const subtotal = optAmount(v.subtotal, MAX_CART_AMOUNT)
  const shipping = optAmount(v.shipping, MAX_CART_AMOUNT)
  const discount = optAmount(v.discount, MAX_CART_AMOUNT)
  const total = optAmount(v.total, MAX_CART_AMOUNT)
  if (merchant === null || currency === null) return null
  if (subtotal === null || shipping === null || discount === null) return null
  if (total === undefined || total === null) return null
  if (!Array.isArray(v.items) || v.items.length === 0 || v.items.length > MAX_CART_ITEMS) return null
  const items: CartItem[] = []
  for (const item of v.items) {
    const row = parseCartItem(item)
    if (!row) return null
    items.push(row)
  }
  return { merchant, currency, items, subtotal, shipping, discount, total }
}

const MAX_TODO_ITEMS = 30
const MAX_TRANSLATE_TEXT = 2000
const MAX_RECIPE_ITEMS = 30
const MAX_RECIPE_STEPS = 20
/** 曲目时长上限（秒）：再大的值多半是模型把毫秒当成了秒。 */
const MAX_MUSIC_DURATION_SEC = 86_400

/** 待办清单卡：标题与条目必填，完成态可选；条目来自 reminders_list 或用户原话。 */
function parseTodo(v: unknown): TodoCardView | null {
  if (!isObj(v)) return null
  const title = reqText(v.title, 40)
  const footer = optText(v.footer, 40)
  if (!title || footer === null) return null
  if (!Array.isArray(v.items) || v.items.length === 0 || v.items.length > MAX_TODO_ITEMS) return null
  const items: TodoItem[] = []
  for (const item of v.items) {
    if (!isObj(item)) return null
    const text = reqText(item.text, 80)
    const note = optText(item.note, 60)
    if (!text || note === null || !optBool(item.done)) return null
    items.push({ text, note, done: item.done })
  }
  return { title, items, footer }
}

/**
 * 倒数日卡：日期必须是真实日历日（`YYYY-MM-DD`，2 月 30 日这类整卡拒绝）。
 * 剩余天数不进围栏——由 UI 在渲染时按本地时区确定性计算，模型不写「还有 N 天」。
 */
function parseCountdown(v: unknown): CountdownCardView | null {
  if (!isObj(v)) return null
  const title = reqText(v.title, 40)
  const date = reqText(v.date, 10)
  const time = optText(v.time, 20)
  const tag = optText(v.tag, 12)
  if (!title || !date || time === null || tag === null) return null
  if (!parseCalendarDay(date)) return null
  return { title, date, time, tag }
}

/** 翻译卡：原文与译文必填（生成型内容——译文就是模型自己的回答）。 */
function parseTranslate(v: unknown): TranslateCardView | null {
  if (!isObj(v)) return null
  const source = reqText(v.source, MAX_TRANSLATE_TEXT)
  const translated = reqText(v.translated, MAX_TRANSLATE_TEXT)
  const to = reqText(v.to, 20)
  const from = optText(v.from, 20)
  if (!source || !translated || !to || from === null) return null
  return { source, translated, from, to }
}

/** 食谱卡：配料与步骤必填且非空；meta 三项全空则不收（宁缺毋滥）。 */
function parseRecipe(v: unknown): RecipeCardView | null {
  if (!isObj(v)) return null
  const name = reqText(v.name, 60)
  if (!name) return null
  let meta: RecipeCardView["meta"]
  if (v.meta !== undefined) {
    if (!isObj(v.meta)) return null
    const time = optText(v.meta.time, 20)
    const servings = optText(v.meta.servings, 20)
    const difficulty = optText(v.meta.difficulty, 20)
    if (time === null || servings === null || difficulty === null) return null
    if (time === undefined && servings === undefined && difficulty === undefined) return null
    meta = { time, servings, difficulty }
  }
  if (!Array.isArray(v.ingredients) || v.ingredients.length === 0 || v.ingredients.length > MAX_RECIPE_ITEMS) {
    return null
  }
  const ingredients: string[] = []
  for (const item of v.ingredients) {
    const line = reqText(item, 40)
    if (!line) return null
    ingredients.push(line)
  }
  if (!Array.isArray(v.steps) || v.steps.length === 0 || v.steps.length > MAX_RECIPE_STEPS) return null
  const steps: string[] = []
  for (const item of v.steps) {
    const line = reqText(item, 200)
    if (!line) return null
    steps.push(line)
  }
  return { name, meta, ingredients, steps }
}

/** 正在播放卡：曲目与艺术家必填；位置不能越过时长（毫秒当秒直接拒绝）。 */
function parseMusic(v: unknown): MusicCardView | null {
  if (!isObj(v)) return null
  const name = reqText(v.name, 80)
  const artist = reqText(v.artist, 60)
  const album = optText(v.album, 80)
  if (!name || !artist || album === null) return null
  if (v.state !== undefined && v.state !== "playing" && v.state !== "paused") return null
  if (!optNum(v.durationSec) || !optNum(v.positionSec)) return null
  const durationSec = v.durationSec
  const positionSec = v.positionSec
  if (durationSec !== undefined && (durationSec < 0 || durationSec > MAX_MUSIC_DURATION_SEC)) return null
  if (positionSec !== undefined && (positionSec < 0 || (durationSec !== undefined && positionSec > durationSec))) {
    return null
  }
  return { name, artist, album, state: v.state, durationSec, positionSec }
}

const MAX_WORD_MEANINGS = 12
const MAX_WORD_EXAMPLES = 4
const MAX_COMPARE_OPTIONS = 4
const MAX_COMPARE_POINTS = 4
const MAX_TRIP_DAYS = 7
const MAX_TRIP_ITEMS = 8
const MAX_TRIP_TIPS = 4
const MAX_PALETTE_COLORS = 8
const MAX_TIMELINE_ITEMS = 12
const MAX_HABIT_DAYS = 14
const MAX_SNIPPET_CODE = 4000
const MAX_MEETING_ATTENDEES = 12
const MAX_MEETING_POINTS = 12
const MAX_MEETING_ACTIONS = 10
const MAX_SPLIT_PEOPLE = 12
const MAX_SPLIT_EXPENSES = 20
const MAX_CHART_ITEMS = 8
const MAX_EXPENSE_ITEMS = 20
const MAX_GOAL_MILESTONES = 8
const MAX_CONVERT_UNITS = 8
const MAX_LINK_ITEMS = 10
const MAX_LOAN_PRINCIPAL = 100_000
const MAX_GITDIFF_LINES = 60
const MAX_SHORTCUT_ITEMS = 12
const MAX_DECISION_OPTIONS = 6
const MAX_WORLDCLOCK_CITIES = 8
const MAX_PASSWORD_LENGTH = 64
const MIN_PASSWORD_LENGTH = 8
const MAX_MONTH_MARKS = 12
const MAX_BUDGET_ITEMS = 8
const MAX_PICK_OPTIONS = 10
const MAX_QUIZ_ITEMS = 8
const MAX_WORKOUT_ITEMS = 10
const MAX_WORKOUT_SETS = 20
const MAX_SCORECARD_ITEMS = 10
const DEFAULT_SCORE_MAX = 5
const MAX_SCORE_MAX = 1000
const MAX_QRCODE_TEXT = 200
const MAX_REGEX_PATTERN = 120
const MAX_REGEX_SAMPLES = 6
const MAX_REGEX_SAMPLE = 120
/** 正则标志白名单：g 由 UI 匹配时自加，y（sticky）让匹配语义依赖 lastIndex，都不收。 */
const REGEX_FLAGS = /^[imsud]*$/
const MAX_TEXTSTATS_TEXT = 2000
const HH_MM = /^([01]\d|2[0-3]):[0-5]\d$/
/** 统计图数值上限：再大的值多半是模型把单位写错行。 */
const MAX_CHART_VALUE = 1_000_000_000
/** 换算数值上限（允许负值——温度换算）：挡住模型把数量级写崩的输出。 */
const MAX_CONVERT_VALUE = 1_000_000_000_000
/** http(s) 链接形状：协议 + 域名点；来自真实来源的链接都长这样。 */
const HTTP_URL = /^https?:\/\/[^\s]+\.[^\s]+$/i
/** 金额上限：再大的值多半是模型把分 / 厘当成了元，拒绝整张卡而不是显示一串怪数字。 */
const MAX_FX_AMOUNT = 1_000_000_000
const MAX_SPLIT_AMOUNT = 1_000_000_000
/** AQI 上限（HJ 633 六档口径封顶 500）。 */
const MAX_AQI = 500
/** 代谢卡活动档白名单（与 kit-tdee 的 TDEE_ACTIVITY 同一口径）。 */
const TDEE_ACTIVITIES: readonly string[] = ["sedentary", "light", "moderate", "active", "athlete"]
/** 时间戳上限（3000-01-01 的秒数）：再大的值多半是把毫秒当秒传。 */
const MAX_EPOCH_TS = 32_503_680_000
/** Base64 原文上限：够放一段配置 / 一段密钥说明，再长多半是模型贴了整篇文档。 */
const MAX_BASE64_TEXT = 4000
/** 比价卡的金额与规格上限：挡住模型把分 / 厘当成了元。 */
const MAX_UNITPRICE_AMOUNT = 1_000_000_000
/** 油费卡的参数上限：距离 / 油耗 / 油价超出量级多半是模型写崩了单位。 */
const MAX_FUEL_DISTANCE_KM = 10_000
const MAX_FUEL_CONSUMPTION = 50
const MAX_FUEL_PRICE = 100
/** 百分比卡的数量上限（分母必须为正）。 */
const MAX_PERCENT_AMOUNT = 1_000_000_000
/** 咖啡因卡的上限：单次剂量与次数超出量级直接拒绝。 */
const MAX_CAFFEINE_MG = 600
const MAX_CAFFEINE_INTAKES = 6
/** 年龄卡的出生日下限：再早多半是模型猜的，不是用户原话。 */
const MIN_AGE_YMD = "1900-01-01"
/** 税后工资卡的金额上限（元）：挡住模型把年薪当月薪、把分当元。 */
const MAX_SALARY_AMOUNT = 10_000_000
/** 饮水卡的上限：体重 / 杯量 / 杯数超出量级多半是单位写崩。 */
const MAX_WATER_WEIGHT = 500
const MAX_WATER_CUP_ML = 3000
const MAX_WATER_CUPS = 10
/** 下载时长卡的量级上限与单位白名单（换算收在 kit-download，围栏只收原始数）。 */
const MAX_DOWNLOAD_SIZE = 1_000_000
const MAX_DOWNLOAD_SPEED = 1_000_000
const DOWNLOAD_SIZE_UNITS: readonly string[] = ["KB", "MB", "GB", "TB"]
const DOWNLOAD_SPEED_UNITS: readonly string[] = ["Kbps", "Mbps", "Gbps", "KB/s", "MB/s"]
/** 加权成绩卡的上限：门数、分数域与学分上限。 */
const MAX_GRADE_ITEMS = 20
const MAX_GRADE_CREDIT = 50
/** 配比缩放卡的上限：主料量、配比与味数。 */
const MAX_RATIO_BASE = 1_000_000
const MAX_RATIO_PER = 1000
const MAX_RATIO_ITEMS = 6
/** 算式卡的上限：表达式长度与结果量级（求值器本体在 kit-calc）。 */
const MAX_CALC_EXPR = 120
const MAX_CALC_VALUE = 1e15
/** 折扣满减卡的上限：原价、折扣域、满减档数与参数量级。 */
const MAX_DISCOUNT_ORIGINAL = 10_000_000
const MAX_DISCOUNT_TIERS = 3
const MAX_DISCOUNT_TIER_AMOUNT = 1_000_000
/** 倍速播放卡的量级上限与倍速白名单档（换算收在 kit-playback）。 */
const MAX_PLAYBACK_DURATION_SEC = 86400 * 365
const PLAYBACK_SPEEDS: readonly number[] = [1, 1.25, 1.5, 1.75, 2, 2.5, 3]
/** 到达时刻卡的上限：耗时段数、单段与总耗时时长（分钟）。 */
const MAX_ETA_LEGS = 4
const MAX_ETA_LEG_MINUTES = 1440
const MAX_ETA_TOTAL_MINUTES = 7 * 1440
/** 直线距离卡的经纬度域（纬度 ±90、经度 ±180）。 */
const DISTANCE_LAT_MAX = 90
const DISTANCE_LNG_MAX = 180
/** 中文数字卡的量级上限（万亿级，超出整卡拒绝）。 */
const MAX_NUMCN_VALUE = 1e16
/** 分期年化卡的参数域：本金、期数（月）与每期费率上限。 */
const MAX_INSTALLMENT_PRINCIPAL = 10_000_000
const MAX_INSTALLMENT_MONTHS = 36
const MAX_INSTALLMENT_FEE_RATE = 0.1
/** 孕周卡的日期域（同年龄卡：1900 起、不晚于今天）。 */
const MIN_PREGNANCY_YMD = "1900-01-01"
/** 身份证卡：18 位号码（17 数字 + 校验位）。 */
const IDCARD_PATTERN = /^\d{17}[\dX]$/
/** 小费分摊卡的参数域：账单、人数上限。 */
const MAX_TIP_BILL = 1_000_000
const MAX_TIP_PEOPLE = 30
/** 价税分离卡的参数域：金额与税率（0..0.5）。 */
const MAX_VAT_AMOUNT = 10_000_000
const MAX_VAT_RATE = 0.5
/** 目标分数卡的参数域：组成部分数、满分上限。 */
const MAX_TARGET_ITEMS = 12
const MAX_TARGET_MAX = 1000
/** 步数换算卡的参数域：步数、身高、体重。 */
const MAX_STEPS = 200_000
const MIN_STEPS_HEIGHT_CM = 80
const MAX_STEPS_HEIGHT_CM = 250
const MIN_STEPS_WEIGHT_KG = 25
const MAX_STEPS_WEIGHT_KG = 300
/** 购买力卡的参数域：金额、通胀率（0..0.5）、年限。 */
const MAX_INFLATE_AMOUNT = 1e12
const MAX_INFLATE_RATE = 0.5
const MAX_INFLATE_YEARS = 80
/** 时薪换算卡的参数域：月薪、工时与计薪天。 */
const MAX_HOURLY_MONTHLY = 1e7
const MIN_HOURLY_HOURS = 4
const MAX_HOURLY_HOURS = 16
const MIN_HOURLY_DAYS = 1
const MAX_HOURLY_DAYS = 31
/** 加班费卡的参数域：时薪基数、加班小时。 */
const MAX_OVERTIME_HOURLY = 10000
const MAX_OVERTIME_HOURS = 1000
/** 涂料用量卡的参数域：房间尺寸、涂布面积、遍数。 */
const MIN_PAINT_SIDE_M = 0.5
const MAX_PAINT_SIDE_M = 100
const MIN_PAINT_HEIGHT_M = 1.5
const MAX_PAINT_HEIGHT_M = 10
const MAX_PAINT_OPENINGS = 500
const MIN_PAINT_COVERAGE = 2
const MAX_PAINT_COVERAGE = 40
const MAX_PAINT_COATS = 4
/** 热量缺口卡的参数域：体重、缺口。 */
const MIN_WEIGHT_KG = 25
const MAX_WEIGHT_KG = 300
const MAX_LOSE_KG = 100
const MIN_DEFICIT = 200
const MAX_DEFICIT = 2000
/** 电费卡的参数域：功率、每天小时、电价、台数。 */
const MIN_POWER_WATTS = 1
const MAX_POWER_WATTS = 20_000
const MIN_POWER_HOURS = 0.1
const MAX_POWER_HOURS = 24
const MIN_POWER_PRICE = 0.05
const MAX_POWER_PRICE = 5
const MAX_POWER_COUNT = 100
/** 停车费卡的参数域：费率、免费分钟、封顶。 */
const MIN_PARKING_RATE = 0.5
const MAX_PARKING_RATE = 200
const MAX_PARKING_FREE_MINUTES = 240
const MAX_PARKING_CAP = 20_000
/** 瓷砖卡的参数域：面积、砖规格、损耗、每箱片数。 */
const MIN_TILE_AREA = 0.5
const MAX_TILE_AREA = 1000
const MIN_TILE_SIDE_CM = 5
const MAX_TILE_SIDE_CM = 200
const MAX_TILE_WASTE_PCT = 30
const MAX_TILE_PER_BOX = 50
/** 体脂率卡的参数域：身高 / 围度 / 体重（与 kit-bodyfat 的取值域严格一致）。 */
const MIN_BODYFAT_HEIGHT = 100
const MAX_BODYFAT_HEIGHT = 250
const MIN_BODYFAT_WAIST = 50
const MIN_BODYFAT_NECK = 20
const MAX_BODYFAT_NECK = 80
const MIN_BODYFAT_HIP = 50
const MAX_BODYFAT_GIRTH = 200
/** 订阅账单卡：条目数与金额。 */
const MAX_SUBSCRIPTION_ITEMS = 8
const MAX_SUBSCRIPTION_AMOUNT = 100_000
const SUBSCRIPTION_CYCLES = ["week", "month", "quarter", "year"] as const
/** 1RM 卡：重量与次数（与 kit-onerepmax 的取值域严格一致）。 */
const MIN_ONEREPMAX_WEIGHT = 1
const MAX_ONEREPMAX_WEIGHT = 500
const MIN_ONEREPMAX_REPS = 1
const MAX_ONEREPMAX_REPS = 15
/** 宏量卡：热量、体重与目标（与 kit-macros 的取值域严格一致）。 */
const MIN_MACROS_KCAL = 500
const MAX_MACROS_KCAL = 10_000
const MIN_MACROS_WEIGHT = 20
const MAX_MACROS_WEIGHT = 300
const MACRO_GOALS = ["cut", "maintain", "bulk"] as const
/** 子网卡：掩码位数。 */
const MIN_SUBNET_PREFIX = 0
const MAX_SUBNET_PREFIX = 32
/** 回本卡：金额上限（与 kit-roi 的取值域严格一致）。 */
const MAX_ROI_AMOUNT = 1_000_000_000
const MAX_UNITPRICE_QTY = 1_000_000
/** 运动消耗卡的时长（分钟）与体重（kg）上限。 */
const MAX_BURN_MINUTES = 1440
const MAX_BURN_WEIGHT = 500
/** 配速卡的距离（km）与用时（秒）上限。 */
const MAX_PACE_DISTANCE_KM = 1000
const MAX_PACE_DURATION_SEC = 86400 * 30
/** 日历日 YYYY-MM-DD 且真实存在（月份 1–12、日期落在该月内）。 */
const YMD_DATE = /^\d{4}-\d{2}-\d{2}$/
const isRealDate = (s: string): boolean => {
  const y = Number(s.slice(0, 4))
  const m = Number(s.slice(5, 7))
  const d = Number(s.slice(8, 10))
  if (m < 1 || m > 12 || d < 1) return false
  const days = new Date(Date.UTC(y, m, 0)).getUTCDate()
  return d <= days
}

/**
 * 汇率卡：货币对与换算结果必填（ISO 代码，汇率数值由 CLI 补全）。
 * 模型只写请求形状（from / to / 可选 amount），CLI 替换成完整视图后才合法；
 * 这里不认「只有货币对」的请求——没有真实汇率就不该渲染成卡。
 */
function parseFx(v: unknown): FxCardView | null {
  if (!isObj(v)) return null
  const from = reqText(v.from, 3)
  const to = reqText(v.to, 3)
  if (!from || !to) return null
  // ISO 4217 代码就是 3 个字母；数字混进来多半是编的。
  if (!/^[A-Za-z]{3}$/.test(from) || !/^[A-Za-z]{3}$/.test(to)) return null
  if (from.toUpperCase() === to.toUpperCase()) return null
  const amount = optAmount(v.amount, MAX_FX_AMOUNT)
  const converted = optAmount(v.converted, MAX_FX_AMOUNT)
  if (amount === null || converted === null || converted === undefined) return null
  // 汇率必须为正的有限数（0 / 负汇率都是编造的）。
  if (!isNum(v.rate) || v.rate <= 0 || v.rate > MAX_FX_AMOUNT) return null
  let date: string | undefined
  if (v.date !== undefined) {
    if (!isStr(v.date) || !/^\d{4}-\d{2}-\d{2}$/.test(v.date)) return null
    date = v.date
  }
  return {
    from: from.toUpperCase(),
    to: to.toUpperCase(),
    amount: amount ?? 1,
    converted,
    rate: v.rate,
    date,
  }
}

/** 单词卡：词条与释义必填；例句与记忆线索可选（生成型内容）。 */
function parseWord(v: unknown): WordCardView | null {
  if (!isObj(v)) return null
  const word = reqText(v.word, 60)
  const phonetic = optText(v.phonetic, 60)
  const lang = optText(v.lang, 20)
  const note = optText(v.note, 160)
  if (!word || phonetic === null || lang === null || note === null) return null
  if (!Array.isArray(v.meanings) || v.meanings.length === 0 || v.meanings.length > MAX_WORD_MEANINGS) {
    return null
  }
  const meanings: WordCardView["meanings"] = []
  for (const item of v.meanings) {
    if (!isObj(item)) return null
    const pos = optText(item.pos, 12)
    const def = reqText(item.def, 120)
    if (!def || pos === null) return null
    meanings.push({ pos, def })
  }
  let examples: WordCardView["examples"]
  if (v.examples !== undefined) {
    if (!Array.isArray(v.examples) || v.examples.length > MAX_WORD_EXAMPLES) return null
    examples = []
    for (const item of v.examples) {
      if (!isObj(item)) return null
      const text = reqText(item.text, 160)
      const translated = optText(item.translated, 160)
      if (!text || translated === null) return null
      examples.push({ text, translated })
    }
  }
  return { word, phonetic, lang, meanings, examples, note }
}

/** 对比卡的优缺点列表：缺省 = 空列表；给了就必须是合法的字符串数组。 */
function strList(v: unknown, max: number, limit: number): string[] | null {
  if (v === undefined) return []
  if (!Array.isArray(v) || v.length > limit) return null
  const out: string[] = []
  for (const line of v) {
    const text = reqText(line, max)
    if (!text) return null
    out.push(text)
  }
  return out
}

/** 对比卡：2–4 个备选，每个至少一条优点或缺点（没有依据的空选项不收）。 */
function parseCompare(v: unknown): CompareCardView | null {
  if (!isObj(v)) return null
  const title = reqText(v.title, 40)
  const verdict = optText(v.verdict, 120)
  if (!title || verdict === null) return null
  if (!Array.isArray(v.options) || v.options.length < 2 || v.options.length > MAX_COMPARE_OPTIONS) {
    return null
  }
  const options: CompareCardView["options"] = []
  for (const item of v.options) {
    if (!isObj(item)) return null
    const name = reqText(item.name, 40)
    const tagline = optText(item.tagline, 40)
    if (!name || tagline === null) return null
    const pros = strList(item.pros, 60, MAX_COMPARE_POINTS)
    const cons = strList(item.cons, 60, MAX_COMPARE_POINTS)
    if (!pros || !cons) return null
    if (pros.length === 0 && cons.length === 0) return null
    if (!optNum(item.score)) return null
    if (item.score !== undefined && (item.score < 0 || item.score > 10)) return null
    options.push({ name, tagline, pros, cons, score: item.score })
  }
  return { title, options, verdict }
}

/** 行程卡：1–7 天、每天 1–8 个条目（生成型内容）。 */
function parseTrip(v: unknown): TripCardView | null {
  if (!isObj(v)) return null
  const title = reqText(v.title, 40)
  if (!title) return null
  let meta: TripCardView["meta"]
  if (v.meta !== undefined) {
    if (!isObj(v.meta)) return null
    const days = optText(v.meta.days, 16)
    const budget = optText(v.meta.budget, 16)
    const season = optText(v.meta.season, 16)
    if (days === null || budget === null || season === null) return null
    if (days === undefined && budget === undefined && season === undefined) return null
    meta = { days, budget, season }
  }
  if (!Array.isArray(v.days) || v.days.length === 0 || v.days.length > MAX_TRIP_DAYS) return null
  const days: TripCardView["days"] = []
  for (const day of v.days) {
    if (!isObj(day)) return null
    const label = reqText(day.label, 8)
    const dayTitle = optText(day.title, 30)
    if (!label || dayTitle === null) return null
    if (!Array.isArray(day.items) || day.items.length === 0 || day.items.length > MAX_TRIP_ITEMS) {
      return null
    }
    const items: TripCardView["days"][number]["items"] = []
    for (const item of day.items) {
      if (!isObj(item)) return null
      const time = optText(item.time, 12)
      const name = reqText(item.name, 40)
      const place = optText(item.place, 40)
      const note = optText(item.note, 60)
      if (!name || time === null || place === null || note === null) return null
      items.push({ time, name, place, note })
    }
    days.push({ label, title: dayTitle, items })
  }
  let tips: string[] | undefined
  if (v.tips !== undefined) {
    if (!Array.isArray(v.tips) || v.tips.length > MAX_TRIP_TIPS) return null
    tips = []
    for (const tip of v.tips) {
      const line = reqText(tip, 60)
      if (!line) return null
      tips.push(line)
    }
  }
  return { title, meta, days, tips }
}

const HEX_COLOR = /^#[0-9A-Fa-f]{6}$/

/** 配色卡：3–8 个色板；hex 必须 6 位（3 位 / 8 位 / 带名字的 Web 色都不收）。 */
function parsePalette(v: unknown): PaletteCardView | null {
  if (!isObj(v)) return null
  const name = reqText(v.name, 40)
  const theme = optText(v.theme, 10)
  if (!name || theme === null) return null
  if (!Array.isArray(v.colors) || v.colors.length < 3 || v.colors.length > MAX_PALETTE_COLORS) {
    return null
  }
  const colors: PaletteCardView["colors"] = []
  for (const item of v.colors) {
    if (!isObj(item)) return null
    const colorName = optText(item.name, 16)
    const usage = optText(item.usage, 16)
    if (colorName === null || usage === null) return null
    if (!isStr(item.hex) || !HEX_COLOR.test(item.hex.trim())) return null
    colors.push({ hex: item.hex.trim().toUpperCase(), name: colorName, usage })
  }
  return { name, theme, colors }
}

/** 真实日历日校验（同倒数日）：`YYYY-MM-DD`，2 月 30 日这类整卡拒绝；返回归一化的
 *  Date（本地时区 0 点）或 null。 */
function parseCalendarDay(date: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date)
  if (!m) return null
  const y = Number(m[1])
  const mo = Number(m[2])
  const d = Number(m[3])
  const at = new Date(y, mo - 1, d)
  return at.getFullYear() === y && at.getMonth() === mo - 1 && at.getDate() === d ? at : null
}

/** 时间线卡：标题与 2–12 个节点必填；date 是展示文本（「11-20」「Q1」都行）。
 *  done 只写已确认完成的节点（生成型内容）。 */
function parseTimeline(v: unknown): TimelineCardView | null {
  if (!isObj(v)) return null
  const title = reqText(v.title, 40)
  const note = optText(v.note, 120)
  if (!title || note === null) return null
  if (!Array.isArray(v.items) || v.items.length < 2 || v.items.length > MAX_TIMELINE_ITEMS) {
    return null
  }
  const items: TimelineCardView["items"] = []
  for (const item of v.items) {
    if (!isObj(item)) return null
    const date = reqText(item.date, 16)
    const label = reqText(item.label, 40)
    const desc = optText(item.desc, 80)
    if (!date || !label || desc === null || !optBool(item.done)) return null
    items.push({ date, label, desc, done: item.done })
  }
  return { title, items, note }
}

/**
 * 习惯打卡卡：打卡记录必须来自用户原话或工具结果（同待办的真实来源约束）。
 * date 必须是真实日历日且**不许是未来**（没发生的打卡没有记录可写）；
 * done 必填——「没打」也是一条记录；连续天数不进围栏，由 UI 确定性计算。
 */
function parseHabit(v: unknown): HabitCardView | null {
  if (!isObj(v)) return null
  const name = reqText(v.name, 40)
  const note = optText(v.note, 120)
  if (!name || note === null) return null
  if (!Array.isArray(v.days) || v.days.length === 0 || v.days.length > MAX_HABIT_DAYS) return null
  const today = new Date()
  const days: HabitCardView["days"] = []
  for (const item of v.days) {
    if (!isObj(item)) return null
    const date = reqText(item.date, 10)
    if (!date || !isBool(item.done)) return null
    const at = parseCalendarDay(date)
    if (!at) return null
    const dayEnd = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1)
    if (at.getTime() >= dayEnd.getTime()) return null
    days.push({ date, done: item.done })
  }
  return { name, days, note }
}

/** 代码片段卡：标题与代码必填；代码超长整卡拒绝（生成型内容）。 */
function parseSnippet(v: unknown): SnippetCardView | null {
  if (!isObj(v)) return null
  const title = reqText(v.title, 60)
  const lang = optText(v.lang, 20)
  const note = optText(v.note, 160)
  const code = reqText(v.code, MAX_SNIPPET_CODE)
  if (!title || !code || lang === null || note === null) return null
  return { title, lang, code, note }
}

/** 会议纪要卡：要点必填 1–12 条；出席人 / 行动项 / 时间 / 备注可选（生成型内容）。 */
function parseMeetingCard(v: unknown): MeetingCardView | null {
  if (!isObj(v)) return null
  const title = reqText(v.title, 40)
  const date = optText(v.date, 20)
  const note = optText(v.note, 120)
  if (!title || date === null || note === null) return null
  let attendees: string[] | undefined
  if (v.attendees !== undefined) {
    if (!Array.isArray(v.attendees) || v.attendees.length > MAX_MEETING_ATTENDEES) return null
    attendees = []
    for (const person of v.attendees) {
      const name = reqText(person, 20)
      if (!name) return null
      attendees.push(name)
    }
  }
  if (!Array.isArray(v.points) || v.points.length === 0 || v.points.length > MAX_MEETING_POINTS) {
    return null
  }
  const points: string[] = []
  for (const point of v.points) {
    const line = reqText(point, 120)
    if (!line) return null
    points.push(line)
  }
  let actions: MeetingCardView["actions"]
  if (v.actions !== undefined) {
    if (!Array.isArray(v.actions) || v.actions.length > MAX_MEETING_ACTIONS) return null
    actions = []
    for (const item of v.actions) {
      if (!isObj(item)) return null
      const text = reqText(item.text, 80)
      const owner = optText(item.owner, 20)
      const due = optText(item.due, 20)
      if (!text || owner === null || due === null) return null
      actions.push({ text, owner, due })
    }
  }
  return { title, date, attendees, points, actions, note }
}

/**
 * 分账卡：账目必须来自用户原话（同待办的真实来源约束）。参与人名字不许重复
 * （重名让「谁付的」歧义，整卡拒绝）；payer 必须在 people 里；
 * **分摊与转账不进围栏**——由 UI 按账目确定性计算，模型不写「谁给谁多少」。
 */
function parseSplit(v: unknown): SplitCardView | null {
  if (!isObj(v)) return null
  const title = reqText(v.title, 40)
  const currency = optText(v.currency, 4)
  if (!title || currency === null) return null
  if (!Array.isArray(v.people) || v.people.length < 2 || v.people.length > MAX_SPLIT_PEOPLE) {
    return null
  }
  const people: string[] = []
  for (const person of v.people) {
    const name = reqText(person, 12)
    if (!name || people.includes(name)) return null
    people.push(name)
  }
  if (!Array.isArray(v.expenses) || v.expenses.length === 0 || v.expenses.length > MAX_SPLIT_EXPENSES) {
    return null
  }
  const expenses: SplitCardView["expenses"] = []
  for (const item of v.expenses) {
    if (!isObj(item)) return null
    const payer = reqText(item.payer, 12)
    const note = optText(item.note, 40)
    if (!payer || !people.includes(payer) || note === null) return null
    if (!isNum(item.amount) || item.amount <= 0 || item.amount > MAX_SPLIT_AMOUNT) return null
    expenses.push({ payer, amount: item.amount, note })
  }
  return { title, currency, people, expenses }
}

/**
 * 统计图卡：标题与 2–8 个条目必填；value 是原始数值（生成型内容，同翻译先例），
 * **条长不进围栏**——UI 按最大值确定性归一，模型不写百分比。至少一项 > 0，
 * 全零的图没有可画的条。
 */
function parseChart(v: unknown): ChartCardView | null {
  if (!isObj(v)) return null
  const title = reqText(v.title, 40)
  const unit = optText(v.unit, 10)
  const note = optText(v.note, 120)
  if (!title || unit === null || note === null) return null
  if (!Array.isArray(v.items) || v.items.length < 2 || v.items.length > MAX_CHART_ITEMS) return null
  const items: ChartCardView["items"] = []
  for (const item of v.items) {
    if (!isObj(item)) return null
    const label = reqText(item.label, 20)
    if (!label || !isNum(item.value) || item.value < 0 || item.value > MAX_CHART_VALUE) return null
    items.push({ label, value: item.value })
  }
  if (!items.some((item) => item.value > 0)) return null
  return { title, unit, items, note }
}

/**
 * 记账卡：一笔笔支出，金额必须来自用户原话或工具结果（真实来源，同分账先例）。
 * **合计不进围栏**——UI 按条目确定性累加，模型不写合计。
 */
function parseExpense(v: unknown): ExpenseCardView | null {
  if (!isObj(v)) return null
  const title = reqText(v.title, 40)
  const currency = optText(v.currency, 4)
  const note = optText(v.note, 120)
  if (!title || currency === null || note === null) return null
  if (!Array.isArray(v.items) || v.items.length === 0 || v.items.length > MAX_EXPENSE_ITEMS) {
    return null
  }
  const items: ExpenseCardView["items"] = []
  for (const item of v.items) {
    if (!isObj(item)) return null
    const name = reqText(item.name, 40)
    const category = optText(item.category, 12)
    if (!name || category === null) return null
    if (!isNum(item.amount) || item.amount <= 0 || item.amount > MAX_FX_AMOUNT) return null
    items.push({ name, amount: item.amount, category })
  }
  return { title, currency, items, note }
}

/**
 * 目标进度卡：target > 0、done ≥ 0，都必须来自用户原话或工具结果（同分账先例）。
 * **百分比不进围栏**——UI 按 done / target 确定性计算；deadline 是真实日历日
 * （同倒数日校验，剩余天数界面自己算）。
 */
function parseGoal(v: unknown): GoalCardView | null {
  if (!isObj(v)) return null
  const title = reqText(v.title, 40)
  const unit = optText(v.unit, 10)
  const note = optText(v.note, 120)
  if (!title || unit === null || note === null) return null
  if (!isNum(v.target) || v.target <= 0 || v.target > MAX_FX_AMOUNT) return null
  if (!isNum(v.done) || v.done < 0 || v.done > MAX_FX_AMOUNT) return null
  let deadline: string | undefined
  if (v.deadline !== undefined) {
    const text = reqText(v.deadline, 10)
    if (!text || !parseCalendarDay(text)) return null
    deadline = text
  }
  let milestones: GoalCardView["milestones"]
  if (v.milestones !== undefined) {
    if (!Array.isArray(v.milestones) || v.milestones.length > MAX_GOAL_MILESTONES) return null
    milestones = []
    for (const item of v.milestones) {
      if (!isObj(item)) return null
      const label = reqText(item.label, 40)
      if (!label || !optBool(item.done)) return null
      milestones.push({ label, done: item.done })
    }
  }
  return { title, unit, target: v.target, done: v.done, deadline, milestones, note }
}

/** 单位换算卡：原值与 1–8 个换算目标必填（换算值是生成型内容，同翻译先例）。
 *  允许负值（温度换算），但拒绝天文数字。 */
function parseConvert(v: unknown): ConvertCardView | null {
  if (!isObj(v)) return null
  const note = optText(v.note, 120)
  if (note === null) return null
  if (!isNum(v.value) || Math.abs(v.value) > MAX_CONVERT_VALUE) return null
  const unit = reqText(v.unit, 12)
  if (!unit) return null
  if (!Array.isArray(v.items) || v.items.length === 0 || v.items.length > MAX_CONVERT_UNITS) {
    return null
  }
  const items: ConvertCardView["items"] = []
  for (const item of v.items) {
    if (!isObj(item)) return null
    const target = reqText(item.unit, 12)
    if (!target || !isNum(item.value) || Math.abs(item.value) > MAX_CONVERT_VALUE) return null
    items.push({ unit: target, value: item.value })
  }
  return { value: v.value, unit, items, note }
}

/** 链接收藏卡：1–10 条真实 http(s) 链接（必须带协议与域名点，来自工具 /
 *  搜索结果或用户原话）；界面上点条目交给宿主打开。 */
function parseLinks(v: unknown): LinksCardView | null {
  if (!isObj(v)) return null
  const title = optText(v.title, 40)
  const note = optText(v.note, 120)
  if (title === null || note === null) return null
  if (!Array.isArray(v.items) || v.items.length === 0 || v.items.length > MAX_LINK_ITEMS) {
    return null
  }
  const items: LinksCardView["items"] = []
  for (const item of v.items) {
    if (!isObj(item)) return null
    const name = reqText(item.name, 60)
    if (!name || !isStr(item.url) || item.url.length > 500 || !HTTP_URL.test(item.url.trim())) {
      return null
    }
    items.push({ name, url: item.url.trim() })
  }
  return { title, items, note }
}

/**
 * 房贷计算卡：本金（万元）/ 年利率 / 年限必填，全部来自用户原话（同倒数日先例）。
 * **月供与利息不进围栏**——UI 按等额本息 / 等额本金公式确定性推算，模型不写。
 */
function parseLoan(v: unknown): LoanCardView | null {
  if (!isObj(v)) return null
  const title = optText(v.title, 40)
  const note = optText(v.note, 120)
  if (title === null || note === null) return null
  if (!isNum(v.principal) || v.principal <= 0 || v.principal > MAX_LOAN_PRINCIPAL) return null
  if (!isNum(v.rate) || v.rate <= 0 || v.rate > 36) return null
  if (!isNum(v.years) || !Number.isInteger(v.years) || v.years < 1 || v.years > 50) return null
  let method: "equal_payment" | "equal_principal" | undefined
  if (v.method !== undefined) {
    if (v.method !== "equal_payment" && v.method !== "equal_principal") return null
    method = v.method
  }
  return { title, principal: v.principal, rate: v.rate, years: v.years, method, note }
}

/**
 * 健康指标卡：身高 / 体重必填、来自用户原话；年龄可选。
 * **BMI 数值与分级不进围栏**——UI 按身高体重推算，模型不写。
 */
function parseBmi(v: unknown): BmiCardView | null {
  if (!isObj(v)) return null
  const title = optText(v.title, 40)
  const note = optText(v.note, 120)
  if (title === null || note === null) return null
  if (!isNum(v.height) || v.height < 80 || v.height > 250) return null
  if (!isNum(v.weight) || v.weight < 20 || v.weight > 500) return null
  if (v.age !== undefined && (!isNum(v.age) || !Number.isInteger(v.age) || v.age < 1 || v.age > 120)) {
    return null
  }
  return { title, height: v.height, weight: v.weight, age: v.age, note }
}

/** 快捷键速查卡：1–12 组「按键 + 说明」，生成型内容（同代码片段先例）。 */
function parseShortcut(v: unknown): ShortcutCardView | null {
  if (!isObj(v)) return null
  const title = optText(v.title, 40)
  const note = optText(v.note, 120)
  if (title === null || note === null) return null
  if (!Array.isArray(v.items) || v.items.length === 0 || v.items.length > MAX_SHORTCUT_ITEMS) {
    return null
  }
  const items: ShortcutCardView["items"] = []
  for (const item of v.items) {
    if (!isObj(item)) return null
    const keys = reqText(item.keys, 16)
    const desc = reqText(item.desc, 40)
    if (!keys || !desc) return null
    items.push({ keys, desc })
  }
  return { title, items, note }
}

/**
 * 代码对比卡：1–60 行改动，op 只有 add / del / ctx；生成型内容（同代码片段先例）。
 * 行文本允许空串（代码里的空行），但不允许超长——异常输出不拖垮排版。
 */
function parseGitDiff(v: unknown): GitDiffCardView | null {
  if (!isObj(v)) return null
  const title = optText(v.title, 40)
  const lang = optText(v.lang, 20)
  const note = optText(v.note, 120)
  if (title === null || lang === null || note === null) return null
  if (!Array.isArray(v.lines) || v.lines.length === 0 || v.lines.length > MAX_GITDIFF_LINES) {
    return null
  }
  const lines: GitDiffCardView["lines"] = []
  for (const item of v.lines) {
    if (!isObj(item)) return null
    if (item.op !== "add" && item.op !== "del" && item.op !== "ctx") return null
    if (!isStr(item.text) || item.text.length > 160) return null
    lines.push({ op: item.op, text: item.text })
  }
  return { title, lang, lines, note }
}

/**
 * 决策卡：2–6 个候选 + 必须命中的 chosen；生成型内容（同对比先例）。
 * **占比不进围栏**——UI 按权重确定性归一；weight 要么全有要么全无，
 * 混着写说明模型自己也没想清口径，拒绝。
 */
function parseDecision(v: unknown): DecisionCardView | null {
  if (!isObj(v)) return null
  const title = optText(v.title, 40)
  const reason = optText(v.reason, 120)
  const note = optText(v.note, 120)
  if (title === null || reason === null || note === null) return null
  if (!Array.isArray(v.options) || v.options.length < 2 || v.options.length > MAX_DECISION_OPTIONS) {
    return null
  }
  const options: DecisionCardView["options"] = []
  for (const item of v.options) {
    if (!isObj(item)) return null
    const label = reqText(item.label, 20)
    if (!label) return null
    if (item.weight !== undefined && (!isNum(item.weight) || item.weight <= 0 || item.weight > 1000)) {
      return null
    }
    options.push({ label, weight: item.weight })
  }
  const labels = new Set(options.map((option) => option.label))
  if (labels.size !== options.length) return null
  const weighted = options.filter((option) => option.weight !== undefined).length
  if (weighted > 0 && weighted < options.length) return null
  const chosen = reqText(v.chosen, 20)
  if (!chosen || !labels.has(chosen)) return null
  return { title, options, chosen, reason, note }
}

/**
 * 时区卡：城市与 UTC 偏移是常识性生成内容（同对比先例）。
 * offset 必须 -12..14 且 15 分钟步进（真实时区都在这个格上，编不出这个形状）；
 * **当前时刻不进围栏**——UI 按渲染时刻推算，模型不写「现在几点」。
 */
function parseWorldClock(v: unknown): WorldClockCardView | null {
  if (!isObj(v)) return null
  const title = optText(v.title, 40)
  const me = optText(v.me, 20)
  const note = optText(v.note, 120)
  if (title === null || me === null || note === null) return null
  if (!Array.isArray(v.items) || v.items.length === 0 || v.items.length > MAX_WORLDCLOCK_CITIES) {
    return null
  }
  const items: WorldClockCardView["items"] = []
  for (const item of v.items) {
    if (!isObj(item)) return null
    const city = reqText(item.city, 40)
    if (!city) return null
    if (
      !isNum(item.offset) ||
      item.offset < -12 ||
      item.offset > 14 ||
      Math.round(item.offset * 4) !== item.offset * 4
    ) {
      return null
    }
    items.push({ city, offset: item.offset })
  }
  return { title, me, items, note }
}

/**
 * 密码卡：只有参数进围栏（长度 / 字符集 / 去易混）；**密码本体绝不进围栏**——
 * 模型不编密码，UI 在本机生成（密钥不出本机）。sets 给了就必须非空、不重复、
 * 每项都是已知字符集；exclude 只认 "ambiguous"。
 */
function parsePassword(v: unknown): PasswordCardView | null {
  if (!isObj(v)) return null
  const title = optText(v.title, 40)
  const note = optText(v.note, 120)
  if (title === null || note === null) return null
  if (!isNum(v.length) || !Number.isInteger(v.length)) return null
  if (v.length < MIN_PASSWORD_LENGTH || v.length > MAX_PASSWORD_LENGTH) return null
  let sets: PasswordCardView["sets"]
  if (v.sets !== undefined) {
    if (!Array.isArray(v.sets) || v.sets.length === 0) return null
    const seen = new Set<string>()
    for (const item of v.sets) {
      if (item !== "upper" && item !== "lower" && item !== "digit" && item !== "symbol") return null
      if (seen.has(item)) return null
      seen.add(item)
    }
    sets = v.sets as PasswordCardView["sets"]
  }
  let exclude: PasswordCardView["exclude"]
  if (v.exclude !== undefined) {
    if (v.exclude !== "ambiguous") return null
    exclude = v.exclude
  }
  return { title, length: v.length, sets, exclude, note }
}

/**
 * Cron 卡：5 字段表达式必填，用 kit-cron 同一个解析器校验（不合法整卡拒绝，
 * 同倒数日的真实日历日先例）；**触发时刻不进围栏**——UI 按本机时区推算。
 */
function parseCron(v: unknown): CronCardView | null {
  if (!isObj(v)) return null
  const expr = reqText(v.expr, 100)
  const desc = optText(v.desc, 40)
  const note = optText(v.note, 120)
  if (!expr || desc === null || note === null) return null
  if (!parseCronExpr(expr)) return null
  return { expr, desc, note }
}

/** 语录卡：引文必填 1–200 字；作者 / 出处 / 译文 / 备注可选（生成型内容，同翻译先例）。 */
function parseQuote(v: unknown): QuoteCardView | null {
  if (!isObj(v)) return null
  const text = reqText(v.text, 200)
  const author = optText(v.author, 30)
  const source = optText(v.source, 40)
  const translated = optText(v.translated, 200)
  const note = optText(v.note, 120)
  if (!text || author === null || source === null || translated === null || note === null) return null
  return { text, author, source, translated, note }
}

/**
 * 月历卡：月份与标记来自用户原话（同倒数日的真实日历日先例）。
 * month 是真实月份 `YYYY-MM`；每条 mark 的 date 必须是真实日历日且**落在该月内**；
 * **星期排版不进围栏**——UI 按真实日历算，模型不写「周几」。
 */
function parseMonth(v: unknown): MonthCardView | null {
  if (!isObj(v)) return null
  const month = reqText(v.month, 7)
  const title = optText(v.title, 40)
  const note = optText(v.note, 120)
  if (!month || title === null || note === null) return null
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) return null
  if (!Array.isArray(v.marks) || v.marks.length === 0 || v.marks.length > MAX_MONTH_MARKS) {
    return null
  }
  const marks: MonthCardView["marks"] = []
  for (const item of v.marks) {
    if (!isObj(item)) return null
    const date = reqText(item.date, 10)
    const label = reqText(item.label, 40)
    if (!date || !label) return null
    if (!date.startsWith(`${month}-`)) return null
    if (!parseCalendarDay(date)) return null
    if (
      item.kind !== undefined &&
      item.kind !== "holiday" &&
      item.kind !== "deadline" &&
      item.kind !== "birthday" &&
      item.kind !== "milestone"
    ) {
      return null
    }
    marks.push({ date, label, kind: item.kind })
  }
  return { month, title, marks, note }
}

/**
 * 预算卡：金额必须来自用户原话或工具结果（真实来源，同记账 / 分账先例）。
 * budget > 0、spent ≥ 0；**合计与剩余不进围栏**——UI 按条目确定性累加，
 * 模型不写「还能花多少」。
 */
function parseBudget(v: unknown): BudgetCardView | null {
  if (!isObj(v)) return null
  const title = optText(v.title, 40)
  const currency = optText(v.currency, 4)
  const note = optText(v.note, 120)
  if (title === null || currency === null || note === null) return null
  if (!Array.isArray(v.items) || v.items.length === 0 || v.items.length > MAX_BUDGET_ITEMS) {
    return null
  }
  const items: BudgetCardView["items"] = []
  for (const item of v.items) {
    if (!isObj(item)) return null
    const category = reqText(item.category, 12)
    if (!category) return null
    if (!isNum(item.budget) || item.budget <= 0 || item.budget > MAX_FX_AMOUNT) return null
    if (!isNum(item.spent) || item.spent < 0 || item.spent > MAX_FX_AMOUNT) return null
    items.push({ category, budget: item.budget, spent: item.spent })
  }
  return { title, currency, items, note }
}

/**
 * 抽签卡：候选 2–10 个且不重复（重名让结果歧义，同分账的 people 先例）。
 * **抽中的结果不进围栏**——随机由 UI 在本机做（同密码先例），
 * 围栏里出现 picked / result / winner 字段整卡拒绝。
 */
function parsePick(v: unknown): PickCardView | null {
  if (!isObj(v)) return null
  const title = optText(v.title, 40)
  const note = optText(v.note, 120)
  if (title === null || note === null) return null
  if (v.picked !== undefined || v.result !== undefined || v.winner !== undefined) return null
  if (!Array.isArray(v.options) || v.options.length < 2 || v.options.length > MAX_PICK_OPTIONS) {
    return null
  }
  const options: string[] = []
  for (const option of v.options) {
    const name = reqText(option, 12)
    if (!name || options.includes(name)) return null
    options.push(name)
  }
  return { title, options, note }
}

/** 测验卡：题目与答案必填（生成型内容，同单词先例）；答案在卡上点开，不占围栏外的正文。 */
function parseQuiz(v: unknown): QuizCardView | null {
  if (!isObj(v)) return null
  const title = optText(v.title, 40)
  const note = optText(v.note, 120)
  if (title === null || note === null) return null
  if (!Array.isArray(v.items) || v.items.length === 0 || v.items.length > MAX_QUIZ_ITEMS) {
    return null
  }
  const items: QuizCardView["items"] = []
  for (const item of v.items) {
    if (!isObj(item)) return null
    const q = reqText(item.q, 120)
    const a = reqText(item.a, 200)
    if (!q || !a) return null
    items.push({ q, a })
  }
  return { title, items, note }
}

/**
 * 健身卡：动作、组数、次数必填；meta 全空则不收（同食谱先例）。
 * 计划是生成型内容（同食谱）；**总组数不进围栏**——UI 按条目累加。
 */
function parseWorkout(v: unknown): WorkoutCardView | null {
  if (!isObj(v)) return null
  const title = optText(v.title, 40)
  const note = optText(v.note, 120)
  if (title === null || note === null) return null
  let meta: WorkoutCardView["meta"]
  if (v.meta !== undefined) {
    if (!isObj(v.meta)) return null
    const duration = optText(v.meta.duration, 16)
    const level = optText(v.meta.level, 16)
    if (duration === null || level === null) return null
    if (duration === undefined && level === undefined) return null
    meta = { duration, level }
  }
  if (!Array.isArray(v.items) || v.items.length === 0 || v.items.length > MAX_WORKOUT_ITEMS) {
    return null
  }
  const items: WorkoutCardView["items"] = []
  for (const item of v.items) {
    if (!isObj(item)) return null
    const name = reqText(item.name, 40)
    const reps = reqText(item.reps, 16)
    const note = optText(item.note, 40)
    if (!name || !reps || note === null) return null
    if (!isNum(item.sets) || !Number.isInteger(item.sets) || item.sets < 1 || item.sets > MAX_WORKOUT_SETS) {
      return null
    }
    items.push({ name, sets: item.sets, reps, note })
  }
  return { title, meta, items, note }
}

/**
 * 评分卡：1–10 项，score 0..max（缺省 5 分制）；max 要么全部给、要么全部不给
 * （混着写说明口径没对齐，同决策 weight 先例）。**总分与百分比不进围栏**——
 * UI 按 score/max 推算。
 */
function parseScorecard(v: unknown): ScorecardCardView | null {
  if (!isObj(v)) return null
  const title = optText(v.title, 40)
  const verdict = optText(v.verdict, 120)
  const note = optText(v.note, 120)
  if (title === null || verdict === null || note === null) return null
  if (!Array.isArray(v.items) || v.items.length === 0 || v.items.length > MAX_SCORECARD_ITEMS) {
    return null
  }
  const items: ScorecardCardView["items"] = []
  for (const item of v.items) {
    if (!isObj(item)) return null
    const label = reqText(item.label, 20)
    if (!label) return null
    if (item.max !== undefined && (!isNum(item.max) || item.max <= 0 || item.max > MAX_SCORE_MAX)) {
      return null
    }
    if (!isNum(item.score) || item.score < 0 || item.score > (item.max ?? DEFAULT_SCORE_MAX)) {
      return null
    }
    items.push({ label, score: item.score, max: item.max })
  }
  const withMax = items.filter((item) => item.max !== undefined).length
  if (withMax > 0 && withMax < items.length) return null
  return { title, items, verdict, note }
}

/**
 * 二维码卡：内容只来自用户原话或真实链接（同 links 先例）。
 * **码本体不进围栏**——由 UI 在本机编码渲染（同密码先例）；解析层用同一编码器
 * 校验可编码性（同 Cron 用 kit-cron 校验表达式的先例），编不出整卡拒绝。
 */
function parseQrcode(v: unknown): QrcodeCardView | null {
  if (!isObj(v)) return null
  const text = reqText(v.text, MAX_QRCODE_TEXT)
  const label = optText(v.label, 40)
  const note = optText(v.note, 120)
  if (!text || label === null || note === null) return null
  try {
    encodeQr(text)
  } catch {
    return null
  }
  return { text, label, note }
}

/**
 * 复利储蓄卡：本金 / 月存 / 利率 / 年限来自用户原话（同房贷先例）。
 * **未来价值与利息不进围栏**——UI 按月复利公式推算，模型不写；
 * principal 与 monthly 至少一个 > 0（两个都没有就没有可算的东西）。
 */
function parseSavings(v: unknown): SavingsCardView | null {
  if (!isObj(v)) return null
  const title = optText(v.title, 40)
  const currency = optText(v.currency, 4)
  const note = optText(v.note, 120)
  if (title === null || currency === null || note === null) return null
  if (!isNum(v.rate) || v.rate <= 0 || v.rate > 36) return null
  if (!isNum(v.years) || !Number.isInteger(v.years) || v.years < 1 || v.years > 50) return null
  const principal = optAmount(v.principal, MAX_FX_AMOUNT)
  const monthly = optAmount(v.monthly, MAX_FX_AMOUNT)
  if (principal === null || monthly === null) return null
  const p = principal ?? 0
  const m = monthly ?? 0
  if (p <= 0 && m <= 0) return null
  return { title, principal: p, monthly: m, rate: v.rate, years: v.years, currency, note }
}

/**
 * 正则卡：pattern / 示例是生成型内容（同代码片段先例）；**匹配结果不进围栏**——
 * UI 在示例上确定性求值。pattern 编译失败（语法错或超长）整卡拒绝（同 Cron 先例）；
 * flags 只认白名单子集，重复字符同样拒绝。
 */
function parseRegex(v: unknown): RegexCardView | null {
  if (!isObj(v)) return null
  const pattern = reqText(v.pattern, MAX_REGEX_PATTERN)
  const note = optText(v.note, 120)
  if (!pattern || note === null) return null
  let flags = ""
  if (v.flags !== undefined) {
    if (!isStr(v.flags) || !REGEX_FLAGS.test(v.flags)) return null
    flags = v.flags
    if (new Set(flags).size !== flags.length) return null
  }
  if (!Array.isArray(v.samples) || v.samples.length === 0 || v.samples.length > MAX_REGEX_SAMPLES) {
    return null
  }
  const samples: string[] = []
  for (const sample of v.samples) {
    // 示例允许空串（空输入的匹配行为也是值得演示的），但不允许超长。
    if (!isStr(sample) || sample.length > MAX_REGEX_SAMPLE) return null
    samples.push(sample)
  }
  try {
    new RegExp(pattern, flags)
  } catch {
    return null
  }
  return { pattern, flags: flags || undefined, samples, note }
}

/**
 * 文本统计卡：text 是用户原话或模型草稿（生成型内容，同翻译先例）。
 * **各项统计不进围栏**——UI 按字 / 词 / 行确定性计数，模型不写「共 N 字」。
 */
function parseTextstats(v: unknown): TextstatsCardView | null {
  if (!isObj(v)) return null
  const title = optText(v.title, 40)
  const text = reqText(v.text, MAX_TEXTSTATS_TEXT)
  const note = optText(v.note, 120)
  if (title === null || !text || note === null) return null
  return { title, text, note }
}

/**
 * 睡眠周期卡：mode / time 来自用户原话（同倒数日先例）；**各档建议时刻不进
 * 围栏**——UI 按 90 分钟周期与入睡延迟推算，模型不写「几点睡」。
 * time 是 24 小时制 `HH:MM`，秒 / 「早上 7 点」这类写法整卡拒绝。
 */
function parseSleep(v: unknown): SleepCardView | null {
  if (!isObj(v)) return null
  if (v.mode !== "wake" && v.mode !== "bed") return null
  const time = reqText(v.time, 5)
  const note = optText(v.note, 120)
  if (!time || note === null) return null
  if (!HH_MM.test(time)) return null
  return { mode: v.mode, time, note }
}

/**
 * 日出日落卡：地点 / 经纬度 / 时区 / 日期是常识参数（时区卡先例）；
 * **所有时刻不进围栏**——UI 按 NOAA 太阳算法推算，模型不写「几点日出」。
 * 经纬度必须在有效域内，tz 只收 15 分钟步进（同时区卡 offset 口径），
 * date 缺省（界面按今天），给了必须是真实日历日（同月历 marks 口径）。
 */
function parseSun(v: unknown): SunCardView | null {
  if (!isObj(v)) return null
  const place = optText(v.place, 40)
  const date = optText(v.date, 10)
  const note = optText(v.note, 120)
  if (place === null || date === null || note === null) return null
  if (!isNum(v.lat) || v.lat < -90 || v.lat > 90) return null
  if (!isNum(v.lon) || v.lon < -180 || v.lon > 180) return null
  if (date !== undefined && (!YMD_DATE.test(date) || !isRealDate(date))) return null
  if (v.tz !== undefined) {
    if (!isNum(v.tz) || v.tz < -12 || v.tz > 14 || !Number.isInteger(v.tz * 4)) return null
  }
  return { place, lat: v.lat, lon: v.lon, tz: v.tz, date, note }
}

/**
 * 代谢卡：性别 / 年龄 / 身高 / 体重 / 活动档来自用户原话（健康指标卡先例）；
 * **BMR / TDEE / 营养素不进围栏**——UI 按 Mifflin-St Jeor 公式推算，模型不写。
 * activity 只认五档枚举（同 TDEE_ACTIVITY 表），数值域挡住数量级写崩的输出。
 */
function parseTdee(v: unknown): TdeeCardView | null {
  if (!isObj(v)) return null
  if (v.sex !== "male" && v.sex !== "female") return null
  const note = optText(v.note, 120)
  if (note === null) return null
  if (!isNum(v.age) || !Number.isInteger(v.age) || v.age < 1 || v.age > 120) return null
  if (!isNum(v.height) || v.height < 50 || v.height > 250) return null
  if (!isNum(v.weight) || v.weight < 20 || v.weight > 500) return null
  let activity: TdeeCardView["activity"]
  if (v.activity !== undefined) {
    if (typeof v.activity !== "string" || !TDEE_ACTIVITIES.includes(v.activity)) return null
    activity = v.activity as TdeeCardView["activity"]
  }
  return { sex: v.sex, age: v.age, height: v.height, weight: v.weight, activity, note }
}

/**
 * 元素卡：**围栏里只有原子序数**——符号 / 中文名 / 原子量 / 类别 / 周期族全部
 * 取自内置 118 元素表（同密码先例：生成型内容由本机出）。序数出表整卡拒绝，
 * 模型编不出第二个字段。
 */
function parseElement(v: unknown): ElementCardView | null {
  if (!isObj(v)) return null
  const note = optText(v.note, 120)
  if (note === null) return null
  if (!isNum(v.z) || !Number.isInteger(v.z) || v.z < 1 || v.z > 118 || !elementByZ(v.z)) return null
  return { z: v.z, note }
}

/**
 * 时间戳卡：原始数值与单位来自用户原话（倒数日先例）；**换算结果不进围栏**——
 * UI 按本机时区换算本地 / UTC / 相对时间，模型不写「这是哪天」。秒数域封顶
 * 3000 年（再大的值多半是把毫秒当秒传，让模型改写 unit 而不是放大数）。
 */
function parseEpoch(v: unknown): EpochCardView | null {
  if (!isObj(v)) return null
  const label = optText(v.label, 40)
  const note = optText(v.note, 120)
  if (label === null || note === null) return null
  if (v.unit !== undefined && v.unit !== "s" && v.unit !== "ms") return null
  // 上限按单位感知：ms 的原数比秒多三位，同样的年界放宽一千倍。
  const limit = v.unit === "ms" ? MAX_EPOCH_TS * 1000 : MAX_EPOCH_TS
  if (!isNum(v.ts) || !Number.isInteger(v.ts) || v.ts < 0 || v.ts > limit) return null
  return { ts: v.ts, unit: v.unit, label, note }
}

/**
 * 空气质量卡：地点 / AQI / 污染物浓度来自用户原话或工具结果（天气卡先例的
 * 补充——天气卡不含空气质量）；**分级 / 颜色 / 建议不进围栏**——UI 按 HJ 633
 * 六档口径映射，模型不写「污染等级」。浓度允许 0，负值整卡拒绝。
 */
function parseAqi(v: unknown): AqiCardView | null {
  if (!isObj(v)) return null
  const place = reqText(v.place, 40)
  const note = optText(v.note, 120)
  if (!place || note === null) return null
  if (!isNum(v.aqi) || !Number.isInteger(v.aqi) || v.aqi < 0 || v.aqi > MAX_AQI) return null
  const out: AqiCardView = { place, aqi: v.aqi, note }
  for (const key of ["pm25", "pm10", "o3", "no2", "so2", "co"] as const) {
    if (v[key] === undefined) continue
    if (!isNum(v[key]) || v[key] < 0) return null
    out[key] = v[key]
  }
  return out
}

/**
 * Base64 卡：原文与方向来自用户原话；**编码结果不进围栏**——UI 用内置编码器
 * 本机算出，模型不写「编码后是 xxx」。解码方向用同一个 `decodeBase64` 先校验，
 * 解不出来（非法字符 / 长度不对 / 不是合法 UTF-8）整卡拒绝（同 Cron / 正则先例）。
 */
function parseBase64(v: unknown): Base64CardView | null {
  if (!isObj(v)) return null
  const title = optText(v.title, 40)
  const note = optText(v.note, 120)
  if (title === null || note === null) return null
  if (v.mode !== "encode" && v.mode !== "decode") return null
  const text = reqText(v.text, MAX_BASE64_TEXT)
  if (!text) return null
  if (v.mode === "decode" && decodeBase64(text) === null) return null
  return { title, text, mode: v.mode, note }
}

/**
 * 比价卡：商品 / 总价 / 规格来自用户原话或工具结果；**单位价与排名不进围栏**——
 * UI 按 price / qty 折算。商品名与规格单位必填（没单位没法比），商品 2–8 件。
 */
function parseUnitprice(v: unknown): UnitpriceCardView | null {
  if (!isObj(v)) return null
  const title = optText(v.title, 40)
  const currency = optText(v.currency, 8)
  const note = optText(v.note, 120)
  if (title === null || currency === null || note === null) return null
  const raw = v.items
  if (!Array.isArray(raw) || raw.length < 2 || raw.length > 8) return null
  const items: UnitpriceCardView["items"] = []
  for (const item of raw) {
    if (!isObj(item)) return null
    const name = reqText(item.name, 40)
    const unit = optText(item.unit, 8)
    if (!name || unit === null) return null
    if (!isNum(item.price) || item.price <= 0 || item.price > MAX_UNITPRICE_AMOUNT) return null
    if (!isNum(item.qty) || item.qty <= 0 || item.qty > MAX_UNITPRICE_QTY) return null
    items.push({ name, price: item.price, qty: item.qty, unit })
  }
  return { title, currency, items, note }
}

/**
 * 运动消耗卡：活动 / 时长 / 体重来自用户原话；**消耗热量不进围栏**——UI 按
 * 内置 MET 表算。活动键必须命中内置表（同化学元素先例：数据由本机出，模型无从
 * 编造 MET 值），表里没有的活动整卡拒绝。
 */
function parseBurn(v: unknown): BurnCardView | null {
  if (!isObj(v)) return null
  const title = optText(v.title, 40)
  const note = optText(v.note, 120)
  if (title === null || note === null) return null
  if (!isStr(v.activity) || !BURN_ACTIVITIES[v.activity]) return null
  if (!isNum(v.minutes) || v.minutes <= 0 || v.minutes > MAX_BURN_MINUTES) return null
  if (!isNum(v.weightKg) || v.weightKg <= 0 || v.weightKg > MAX_BURN_WEIGHT) return null
  return { title, activity: v.activity, minutes: v.minutes, weightKg: v.weightKg, note }
}

/**
 * 配速卡：距离（km）与用时（秒）来自用户原话；**配速 / 速度 / 完赛预测不进围栏**
 * ——UI 算。距离与用时上限挡住数量级写崩的输出。
 */
function parsePace(v: unknown): PaceCardView | null {
  if (!isObj(v)) return null
  const title = optText(v.title, 40)
  const note = optText(v.note, 120)
  if (title === null || note === null) return null
  if (!isNum(v.distanceKm) || v.distanceKm <= 0 || v.distanceKm > MAX_PACE_DISTANCE_KM) return null
  if (!isNum(v.durationSec) || v.durationSec <= 0 || v.durationSec > MAX_PACE_DURATION_SEC) return null
  return { title, distanceKm: v.distanceKm, durationSec: v.durationSec, note }
}

/**
 * 日期间隔卡：两个日期来自用户原话（同倒数日先例，date 必须是真实日历日）；
 * **天数 / 工作日数不进围栏**——UI 算。结束日不得早于起始日。
 */
function parseDatediff(v: unknown): DatediffCardView | null {
  if (!isObj(v)) return null
  const title = optText(v.title, 40)
  const note = optText(v.note, 120)
  if (title === null || note === null) return null
  const from = reqText(v.from, 10)
  const to = reqText(v.to, 10)
  if (!from || !to) return null
  if (!YMD_DATE.test(from) || !isRealDate(from)) return null
  if (!YMD_DATE.test(to) || !isRealDate(to)) return null
  if (to < from) return null
  return { title, from, to, note }
}

/** 本地今天的 `YYYY-MM-DD`（年龄卡的「不晚于今天」用它，字符串比较即日历序）。 */
function todayYmd(): string {
  const d = new Date()
  const pad = (n: number) => String(n).padStart(2, "0")
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

/**
 * 油费卡：距离 / 油耗 / 油价来自用户原话；**油量与费用不进围栏**——UI 算。
 * 距离 / 油耗 / 油价必须是正数且在量级上限内（同配速卡口径）。
 */
function parseFuel(v: unknown): FuelCardView | null {
  if (!isObj(v)) return null
  const title = optText(v.title, 40)
  const note = optText(v.note, 120)
  const currency = optText(v.currency, 4)
  if (title === null || note === null || currency === null) return null
  if (!isNum(v.distanceKm) || v.distanceKm <= 0 || v.distanceKm > MAX_FUEL_DISTANCE_KM) return null
  if (!isNum(v.consumption) || v.consumption <= 0 || v.consumption > MAX_FUEL_CONSUMPTION) return null
  if (!isNum(v.price) || v.price <= 0 || v.price > MAX_FUEL_PRICE) return null
  return { title, distanceKm: v.distanceKm, consumption: v.consumption, price: v.price, currency, note }
}

/**
 * 百分比卡：两个数来自用户原话；**百分比与剩余不进围栏**——UI 算。
 * part ≥ 0、whole > 0，两者都不超量级上限（part 可以大于 whole——完成 120% 合法）。
 */
function parsePercent(v: unknown): PercentCardView | null {
  if (!isObj(v)) return null
  const title = optText(v.title, 40)
  const note = optText(v.note, 120)
  if (title === null || note === null) return null
  if (!isNum(v.part) || v.part < 0 || v.part > MAX_PERCENT_AMOUNT) return null
  if (!isNum(v.whole) || v.whole <= 0 || v.whole > MAX_PERCENT_AMOUNT) return null
  return { title, part: v.part, whole: v.whole, note }
}

/**
 * 进制卡：数值与原进制来自用户原话；**各进制表示与位宽不进围栏**——UI 算。
 * 只收安全整数（超出的字符串数字直接拒绝），base 是 2–36 的整数，缺省 10。
 */
function parseRadix(v: unknown): RadixCardView | null {
  if (!isObj(v)) return null
  const note = optText(v.note, 120)
  if (note === null) return null
  if (!isNum(v.value) || !Number.isInteger(v.value) || Math.abs(v.value) > Number.MAX_SAFE_INTEGER) return null
  if (v.base !== undefined) {
    if (!isNum(v.base) || !Number.isInteger(v.base) || v.base < 2 || v.base > 36) return null
  }
  return { value: v.value, base: v.base, note }
}

/**
 * 咖啡因卡：饮品 / 剂量 / 时间与就寝来自用户原话；**残留量与分档不进围栏**
 * ——UI 按 5 小时半衰期推算。剂量必须是正数（≤ 600mg），时间与就寝都是
 * 24 小时制 HH:MM；就寝可省（界面按 23:00）。
 */
function parseCaffeine(v: unknown): CaffeineCardView | null {
  if (!isObj(v)) return null
  const title = optText(v.title, 40)
  const note = optText(v.note, 120)
  const bedtime = optText(v.bedtime, 5)
  if (title === null || note === null || bedtime === null) return null
  if (bedtime !== undefined && !HH_MM.test(bedtime)) return null
  if (!Array.isArray(v.items) || v.items.length === 0 || v.items.length > MAX_CAFFEINE_INTAKES) return null
  const items: { name: string; mg: number; at: string }[] = []
  for (const item of v.items) {
    if (!isObj(item)) return null
    const name = reqText(item.name, 20)
    if (!name) return null
    if (!isNum(item.mg) || item.mg <= 0 || item.mg > MAX_CAFFEINE_MG) return null
    const at = reqText(item.at, 5)
    if (!at || !HH_MM.test(at)) return null
    items.push({ name, mg: item.mg, at })
  }
  return { title, items, bedtime, note }
}

/**
 * 年龄卡：出生日来自用户原话且必须是**已过去的**真实日历日（不晚于本地今天、
 * 不早于 1900 年）；**周岁 / 生肖 / 星座不进围栏**——UI 按本地日历算。
 */
function parseAge(v: unknown): AgeCardView | null {
  if (!isObj(v)) return null
  const title = optText(v.title, 40)
  const note = optText(v.note, 120)
  if (title === null || note === null) return null
  const date = reqText(v.date, 10)
  if (!date) return null
  if (!YMD_DATE.test(date) || !isRealDate(date)) return null
  if (date < MIN_AGE_YMD || date > todayYmd()) return null
  return { date, title, note }
}

/**
 * 税后工资卡：税前 / 五险一金 / 专项附加来自用户原话；**税额与到手不进围栏**
 * ——UI 按内置月度税率表算。三个金额都在量级上限内（social / special 可省）。
 */
function parseSalary(v: unknown): SalaryCardView | null {
  if (!isObj(v)) return null
  const title = optText(v.title, 40)
  const note = optText(v.note, 120)
  const currency = optText(v.currency, 4)
  if (title === null || note === null || currency === null) return null
  if (!isNum(v.gross) || v.gross <= 0 || v.gross > MAX_SALARY_AMOUNT) return null
  if (v.social !== undefined && (!isNum(v.social) || v.social < 0 || v.social > MAX_SALARY_AMOUNT)) return null
  if (v.special !== undefined && (!isNum(v.special) || v.special < 0 || v.special > MAX_SALARY_AMOUNT)) return null
  return { title, gross: v.gross, social: v.social, special: v.special, currency, note }
}

/**
 * 饮水卡：体重与杯量来自用户原话；**推荐量 / 合计 / 剩余不进围栏**——UI 按
 * 30ml/kg 口径算。杯数 1–10，每杯 ml 为正且在量级上限内；时间可省（HH:MM）。
 */
function parseWater(v: unknown): WaterCardView | null {
  if (!isObj(v)) return null
  const title = optText(v.title, 40)
  const note = optText(v.note, 120)
  if (title === null || note === null) return null
  if (!isNum(v.weightKg) || v.weightKg <= 0 || v.weightKg > MAX_WATER_WEIGHT) return null
  if (!Array.isArray(v.cups) || v.cups.length === 0 || v.cups.length > MAX_WATER_CUPS) return null
  const cups: { name: string; ml: number; at?: string }[] = []
  for (const item of v.cups) {
    if (!isObj(item)) return null
    const name = reqText(item.name, 20)
    if (!name) return null
    if (!isNum(item.ml) || item.ml <= 0 || item.ml > MAX_WATER_CUP_ML) return null
    const at = optText(item.at, 5)
    if (at === null) return null
    if (at !== undefined && !HH_MM.test(at)) return null
    cups.push({ name, ml: item.ml, at })
  }
  return { title, weightKg: v.weightKg, cups, note }
}

/**
 * 下载时长卡：大小与带宽来自用户原话；**耗时与换算不进围栏**——UI 统一换算。
 * 单位只收白名单枚举（缺省 MB / Mbps），数值都在量级上限内。
 */
function parseDownload(v: unknown): DownloadCardView | null {
  if (!isObj(v)) return null
  const title = optText(v.title, 40)
  const note = optText(v.note, 120)
  if (title === null || note === null) return null
  if (!isNum(v.size) || v.size <= 0 || v.size > MAX_DOWNLOAD_SIZE) return null
  if (!isNum(v.speed) || v.speed <= 0 || v.speed > MAX_DOWNLOAD_SPEED) return null
  if (v.sizeUnit !== undefined && (typeof v.sizeUnit !== "string" || !DOWNLOAD_SIZE_UNITS.includes(v.sizeUnit))) return null
  if (v.speedUnit !== undefined && (typeof v.speedUnit !== "string" || !DOWNLOAD_SPEED_UNITS.includes(v.speedUnit))) return null
  // 单位枚举已在上面校验过白名单，这里收窄回视图类型。
  return {
    title,
    size: v.size,
    sizeUnit: v.sizeUnit as DownloadCardView["sizeUnit"],
    speed: v.speed,
    speedUnit: v.speedUnit as DownloadCardView["speedUnit"],
    note,
  }
}

/**
 * 加权成绩卡：分数与学分来自用户原话；**加权平均与学分合计不进围栏**——UI 算。
 * 分数 0–100、学分 (0, 50]、门数 1–20。
 */
function parseGrade(v: unknown): GradeCardView | null {
  if (!isObj(v)) return null
  const title = optText(v.title, 40)
  const note = optText(v.note, 120)
  if (title === null || note === null) return null
  if (!Array.isArray(v.items) || v.items.length === 0 || v.items.length > MAX_GRADE_ITEMS) return null
  const items: { name: string; score: number; credit: number }[] = []
  for (const item of v.items) {
    if (!isObj(item)) return null
    const name = reqText(item.name, 20)
    if (!name) return null
    if (!isNum(item.score) || item.score < 0 || item.score > 100) return null
    if (!isNum(item.credit) || item.credit <= 0 || item.credit > MAX_GRADE_CREDIT) return null
    items.push({ name, score: item.score, credit: item.credit })
  }
  return { title, items, note }
}

/**
 * 配比缩放卡：主料量与配比来自用户原话；**配料用量与总量不进围栏**——UI 按主料
 * 缩放。主料量 / per 都为正且在量级上限内，unit 是短展示符号可省。
 */
function parseRatio(v: unknown): RatioCardView | null {
  if (!isObj(v)) return null
  const title = optText(v.title, 40)
  const note = optText(v.note, 120)
  const unit = optText(v.unit, 8)
  if (title === null || note === null || unit === null) return null
  const baseName = reqText(v.baseName, 20)
  if (!baseName) return null
  if (!isNum(v.baseAmount) || v.baseAmount <= 0 || v.baseAmount > MAX_RATIO_BASE) return null
  if (!Array.isArray(v.items) || v.items.length === 0 || v.items.length > MAX_RATIO_ITEMS) return null
  const items: { name: string; per: number }[] = []
  for (const item of v.items) {
    if (!isObj(item)) return null
    const name = reqText(item.name, 20)
    if (!name) return null
    if (!isNum(item.per) || item.per <= 0 || item.per > MAX_RATIO_PER) return null
    items.push({ name, per: item.per })
  }
  return { title, baseName, baseAmount: v.baseAmount, items, unit, note }
}

/**
 * 算式求值卡：表达式来自用户原话；**结果不进围栏**——UI 按内置求值器算。
 * 表达式只认数字与 + - * / ^ ( ) %（求值在 kit-calc，解析层只看长度与
 * 结果可表示性——实际编译失败由 kit 的 calcReport 在渲染时兜底）。
 */
function parseCalc(v: unknown): CalcCardView | null {
  if (!isObj(v)) return null
  const title = optText(v.title, 40)
  const note = optText(v.note, 120)
  const unit = optText(v.unit, 8)
  if (title === null || note === null || unit === null) return null
  const expr = reqText(v.expr, MAX_CALC_EXPR)
  if (!expr) return null
  return { title, expr, unit, note }
}

/**
 * 折扣满减卡：原价与折扣 / 满减参数来自用户原话；**实付与省了多少不进围栏**
 * ——UI 按「先折扣后满减、每满可叠加」推算。折扣是 0..1 的小数（8 折 = 0.8）；
 * discount 与 tiers 至少给一个。
 */
function parseDiscount(v: unknown): DiscountCardView | null {
  if (!isObj(v)) return null
  const title = optText(v.title, 40)
  const note = optText(v.note, 120)
  const currency = optText(v.currency, 4)
  if (title === null || note === null || currency === null) return null
  if (!isNum(v.original) || v.original <= 0 || v.original > MAX_DISCOUNT_ORIGINAL) return null
  if (v.discount !== undefined && (!isNum(v.discount) || v.discount <= 0 || v.discount > 1)) return null
  if (v.tiers !== undefined) {
    if (!Array.isArray(v.tiers) || v.tiers.length === 0 || v.tiers.length > MAX_DISCOUNT_TIERS) return null
    for (const tier of v.tiers) {
      if (!isObj(tier)) return null
      if (!isNum(tier.threshold) || tier.threshold <= 0 || tier.threshold > MAX_DISCOUNT_TIER_AMOUNT) return null
      if (!isNum(tier.off) || tier.off <= 0 || tier.off >= tier.threshold || tier.off > MAX_DISCOUNT_TIER_AMOUNT) return null
    }
  }
  if (v.discount === undefined && v.tiers === undefined) return null
  return { title, original: v.original, discount: v.discount, tiers: v.tiers as DiscountCardView["tiers"], currency, note }
}

/**
 * 倍速播放卡：时长与倍速来自用户原话；**倍速耗时与省下多少不进围栏**——UI 算。
 * 倍速只收播放器白名单档，时长在量级上限内。
 */
function parsePlayback(v: unknown): PlaybackCardView | null {
  if (!isObj(v)) return null
  const title = optText(v.title, 40)
  const note = optText(v.note, 120)
  if (title === null || note === null) return null
  if (!isNum(v.durationSec) || v.durationSec <= 0 || v.durationSec > MAX_PLAYBACK_DURATION_SEC) return null
  if (!isNum(v.speed) || !PLAYBACK_SPEEDS.includes(v.speed)) return null
  return { title, durationSec: v.durationSec, speed: v.speed, note }
}

/**
 * 到达时刻卡：出发时刻与各段耗时来自用户原话；**到达时刻不进围栏**——UI 按
 * 本机日历推算（跨午夜自动标次日）。depart 是 24 小时制 HH:MM，耗时段 1–4 个。
 */
function parseEta(v: unknown): EtaCardView | null {
  if (!isObj(v)) return null
  const title = optText(v.title, 40)
  const note = optText(v.note, 120)
  if (title === null || note === null) return null
  if (!isStr(v.depart) || !HH_MM.test(v.depart)) return null
  if (!Array.isArray(v.legs) || v.legs.length === 0 || v.legs.length > MAX_ETA_LEGS) return null
  let total = 0
  const legs: { minutes: number; label?: string }[] = []
  for (const leg of v.legs) {
    if (!isObj(leg)) return null
    if (!isNum(leg.minutes) || leg.minutes <= 0 || leg.minutes > MAX_ETA_LEG_MINUTES) return null
    const label = optText(leg.label, 20)
    if (label === null) return null
    total += leg.minutes
    legs.push(label !== undefined ? { minutes: leg.minutes, label } : { minutes: leg.minutes })
  }
  if (total > MAX_ETA_TOTAL_MINUTES) return null
  return { title, depart: v.depart, legs, note }
}

/**
 * 两地直线距离卡：地名与经纬度是常识参数或地图工具结果（同 sun 卡口径）；
 * **距离不进围栏**——UI 按 haversine 推算。经纬度必须在合法域内。
 */
function parseDistance(v: unknown): DistanceCardView | null {
  if (!isObj(v)) return null
  const title = optText(v.title, 40)
  const note = optText(v.note, 120)
  if (title === null || note === null) return null
  const parsePlace = (place: unknown): DistanceCardView["from"] | null => {
    if (!isObj(place)) return null
    if (!isNum(place.lat) || place.lat < -DISTANCE_LAT_MAX || place.lat > DISTANCE_LAT_MAX) return null
    if (!isNum(place.lng) || place.lng < -DISTANCE_LNG_MAX || place.lng > DISTANCE_LNG_MAX) return null
    const name = optText(place.name, 30)
    if (name === null) return null
    return { name, lat: place.lat, lng: place.lng }
  }
  const from = parsePlace(v.from)
  const to = parsePlace(v.to)
  if (!from || !to) return null
  return { title, from, to, note }
}

/**
 * 中文数字卡：数值来自用户原话；**中文数字与大写金额不进围栏**——UI 按万进制
 * 转写（转写在 kit-numcn，解析层只看量级与小数位）。currency 给了才出人民币大写。
 */
function parseNumcn(v: unknown): NumcnCardView | null {
  if (!isObj(v)) return null
  const note = optText(v.note, 120)
  const currency = optText(v.currency, 4)
  if (note === null || currency === null) return null
  if (!isNum(v.value) || !Number.isFinite(v.value) || Math.abs(v.value) >= MAX_NUMCN_VALUE) return null
  // 小数最多 2 位（人民币口径）；整数直接过。
  if (!Number.isInteger(v.value) && Math.abs(Math.round(v.value * 100) - v.value * 100) > 1e-6) return null
  return { value: v.value, currency, note }
}

/**
 * 分期年化卡：本金 / 期数 / 每期费率来自用户原话；**每期还款与实际年化不进
 * 围栏**——UI 按等本等费 + IRR 推算。期数 1–36 整数，费率 (0, 0.1)。
 */
function parseInstallment(v: unknown): InstallmentCardView | null {
  if (!isObj(v)) return null
  const title = optText(v.title, 40)
  const note = optText(v.note, 120)
  const currency = optText(v.currency, 4)
  if (title === null || note === null || currency === null) return null
  if (!isNum(v.principal) || v.principal <= 0 || v.principal > MAX_INSTALLMENT_PRINCIPAL) return null
  if (!isNum(v.months) || !Number.isInteger(v.months) || v.months <= 0 || v.months > MAX_INSTALLMENT_MONTHS) return null
  if (!isNum(v.feeRate) || v.feeRate <= 0 || v.feeRate >= MAX_INSTALLMENT_FEE_RATE) return null
  return { title, principal: v.principal, months: v.months, feeRate: v.feeRate, currency, note }
}

/**
 * 孕周卡：末次月经来自用户原话且必须是已过去的真实日历日（同年龄卡口径）；
 * **孕周 / 预产期 / 阶段不进围栏**——UI 按本地日历推算。
 */
function parsePregnancy(v: unknown): PregnancyCardView | null {
  if (!isObj(v)) return null
  const title = optText(v.title, 40)
  const note = optText(v.note, 120)
  if (title === null || note === null) return null
  const lmp = reqText(v.lmp, 10)
  if (!lmp) return null
  if (!YMD_DATE.test(lmp) || !isRealDate(lmp)) return null
  if (lmp < MIN_PREGNANCY_YMD || lmp > todayYmd()) return null
  return { lmp, title, note }
}

/**
 * 身份证解析卡：18 位号码来自用户原话；**校验结论 / 出生日期 / 性别 / 省份
 * 不进围栏**——UI 按 GB 11643 推算，卡上号码打码。15 位旧证不支持。
 */
function parseIdcard(v: unknown): IdcardCardView | null {
  if (!isObj(v)) return null
  const title = optText(v.title, 40)
  const note = optText(v.note, 120)
  if (title === null || note === null) return null
  const id = reqText(v.id, 18)
  if (!id || !IDCARD_PATTERN.test(id.toUpperCase())) return null
  return { id, title, note }
}

/**
 * 周数卡：日期来自用户原话且是真实日历日；**ISO 周数与年内第几天不进围栏**
 * ——UI 按 ISO 8601 推算。
 */
function parseWeeknum(v: unknown): WeeknumCardView | null {
  if (!isObj(v)) return null
  const note = optText(v.note, 120)
  if (note === null) return null
  const date = reqText(v.date, 10)
  if (!date) return null
  if (!YMD_DATE.test(date) || !isRealDate(date)) return null
  return { date, note }
}

/**
 * 小费分摊卡：账单 / 小费率 / 人数来自用户原话；**小费额 / 总额 / 每人金额不进
 * 围栏**——UI 按每人向上取整到分推算。tipRate 0..1 可省（不给小费），人数 1–30。
 */
function parseTip(v: unknown): TipCardView | null {
  if (!isObj(v)) return null
  const title = optText(v.title, 40)
  const note = optText(v.note, 120)
  const currency = optText(v.currency, 4)
  if (title === null || note === null || currency === null) return null
  if (!isNum(v.bill) || v.bill <= 0 || v.bill > MAX_TIP_BILL) return null
  if (v.tipRate !== undefined && (!isNum(v.tipRate) || v.tipRate < 0 || v.tipRate > 1)) return null
  if (!isNum(v.people) || !Number.isInteger(v.people) || v.people <= 0 || v.people > MAX_TIP_PEOPLE) return null
  return { title, bill: v.bill, tipRate: v.tipRate, people: v.people, currency, note }
}

/**
 * 价税分离卡：金额 / 税率 / 方向来自用户原话；**税额与对方金额不进围栏**——UI 算。
 * rate 是 0..0.5 的小数（0.13 = 13%）；mode 是 invent（含税价，缺省）或 ex（不含税价）。
 */
function parseVat(v: unknown): VatCardView | null {
  if (!isObj(v)) return null
  const title = optText(v.title, 40)
  const note = optText(v.note, 120)
  const currency = optText(v.currency, 4)
  if (title === null || note === null || currency === null) return null
  if (!isNum(v.amount) || v.amount <= 0 || v.amount > MAX_VAT_AMOUNT) return null
  if (!isNum(v.rate) || v.rate < 0 || v.rate > MAX_VAT_RATE) return null
  if (v.mode !== undefined && v.mode !== "invent" && v.mode !== "ex") return null
  return { title, amount: v.amount, rate: v.rate, mode: v.mode, currency, note }
}

/**
 * 目标分数卡：目标 / 已得分数与权重 / 剩余权重来自用户原话；**剩余部分要考多少
 * 不进围栏**——UI 按加权口径反推。已出分 1–12 项、每项 score 同目标口径且为
 * 非负数、weight > 0；remainingWeight > 0；max 缺省 100。
 */
function parseTarget(v: unknown): TargetCardView | null {
  if (!isObj(v)) return null
  const title = optText(v.title, 40)
  const note = optText(v.note, 120)
  const remainingName = optText(v.remainingName, 20)
  if (title === null || note === null || remainingName === null) return null
  if (!isNum(v.target) || !Number.isFinite(v.target) || v.target < 0) return null
  if (!Array.isArray(v.items) || v.items.length === 0 || v.items.length > MAX_TARGET_ITEMS) return null
  for (const item of v.items) {
    if (!isObj(item)) return null
    const name = optText(item.name, 20)
    if (name === null) return null
    if (!isNum(item.score) || !Number.isFinite(item.score) || item.score < 0) return null
    if (!isNum(item.weight) || !(item.weight > 0)) return null
  }
  if (!isNum(v.remainingWeight) || !(v.remainingWeight > 0)) return null
  if (v.max !== undefined && (!isNum(v.max) || v.max <= 0 || v.max > MAX_TARGET_MAX)) return null
  const max = v.max ?? 100
  if (v.target > max) return null
  for (const item of v.items) {
    if (item.score > max) return null
  }
  return {
    title,
    target: v.target,
    items: v.items as TargetCardView["items"],
    remainingWeight: v.remainingWeight,
    remainingName: remainingName ?? undefined,
    max: v.max,
    note,
  }
}

/**
 * 步数换算卡：步数与可选的身高 / 体重来自用户原话或计步工具结果；**距离与热量
 * 不进围栏**——UI 按步幅 × 0.414 与步行 MET 推算。未给的身高 / 体重 UI 按
 * 170 cm / 60 kg 估算并在脚注明示。
 */
function parseSteps(v: unknown): StepsCardView | null {
  if (!isObj(v)) return null
  const title = optText(v.title, 40)
  const note = optText(v.note, 120)
  if (title === null || note === null) return null
  if (!isNum(v.steps) || !Number.isInteger(v.steps) || v.steps <= 0 || v.steps > MAX_STEPS) return null
  if (v.heightCm !== undefined && (!isNum(v.heightCm) || v.heightCm < MIN_STEPS_HEIGHT_CM || v.heightCm > MAX_STEPS_HEIGHT_CM)) return null
  if (v.weightKg !== undefined && (!isNum(v.weightKg) || v.weightKg < MIN_STEPS_WEIGHT_KG || v.weightKg > MAX_STEPS_WEIGHT_KG)) return null
  return { title, steps: v.steps, heightCm: v.heightCm, weightKg: v.weightKg, note }
}

/**
 * 购买力换算卡：金额 / 年通胀率 / 年限来自用户原话；**等价金额不进围栏**——
 * UI 按年复利折算。rate 是 0..0.5 的小数（0.03 = 3%）、年限 1–80 整数、
 * mode 是 later（今天的钱放 N 年后，缺省）或 earlier（N 年前的钱折回今天）。
 */
function parseInflate(v: unknown): InflateCardView | null {
  if (!isObj(v)) return null
  const title = optText(v.title, 40)
  const note = optText(v.note, 120)
  const currency = optText(v.currency, 4)
  if (title === null || note === null || currency === null) return null
  if (!isNum(v.amount) || v.amount <= 0 || v.amount > MAX_INFLATE_AMOUNT) return null
  if (!isNum(v.rate) || v.rate < 0 || v.rate > MAX_INFLATE_RATE) return null
  if (!isNum(v.years) || !Number.isInteger(v.years) || v.years <= 0 || v.years > MAX_INFLATE_YEARS) return null
  if (v.mode !== undefined && v.mode !== "later" && v.mode !== "earlier") return null
  return { title, amount: v.amount, rate: v.rate, years: v.years, mode: v.mode, currency, note }
}

/**
 * 时薪换算卡：月薪与可选工时 / 计薪天来自用户原话；**时薪与日薪不进围栏**——
 * UI 按 21.75 计薪天 ÷ 8 小时的法定口径折算。工时 4–16、计薪天 1–31 可省。
 */
function parseHourly(v: unknown): HourlyCardView | null {
  if (!isObj(v)) return null
  const title = optText(v.title, 40)
  const note = optText(v.note, 120)
  const currency = optText(v.currency, 4)
  if (title === null || note === null || currency === null) return null
  if (!isNum(v.monthly) || v.monthly <= 0 || v.monthly > MAX_HOURLY_MONTHLY) return null
  if (v.hoursPerDay !== undefined && (!isNum(v.hoursPerDay) || v.hoursPerDay < MIN_HOURLY_HOURS || v.hoursPerDay > MAX_HOURLY_HOURS)) return null
  if (v.daysPerMonth !== undefined && (!isNum(v.daysPerMonth) || v.daysPerMonth < MIN_HOURLY_DAYS || v.daysPerMonth > MAX_HOURLY_DAYS)) return null
  return { title, monthly: v.monthly, hoursPerDay: v.hoursPerDay, daysPerMonth: v.daysPerMonth, currency, note }
}

/**
 * 加班费卡：月薪或时薪 / 加班小时 / 类型来自用户原话；**加班费金额不进围栏**——
 * UI 按《劳动法》44 条的 1.5 / 2 / 3 倍算。monthly 与 hourly 至少给一个
 * （hourly 优先）；kind 是 workday（缺省）/ restday / holiday。
 */
function parseOvertime(v: unknown): OvertimeCardView | null {
  if (!isObj(v)) return null
  const title = optText(v.title, 40)
  const note = optText(v.note, 120)
  const currency = optText(v.currency, 4)
  if (title === null || note === null || currency === null) return null
  if (v.monthly !== undefined && (!isNum(v.monthly) || v.monthly <= 0 || v.monthly > MAX_HOURLY_MONTHLY)) return null
  if (v.hourly !== undefined && (!isNum(v.hourly) || v.hourly <= 0 || v.hourly > MAX_OVERTIME_HOURLY)) return null
  if (v.monthly === undefined && v.hourly === undefined) return null
  if (!isNum(v.hours) || v.hours <= 0 || v.hours > MAX_OVERTIME_HOURS) return null
  if (v.kind !== undefined && v.kind !== "workday" && v.kind !== "restday" && v.kind !== "holiday") return null
  return { title, monthly: v.monthly, hourly: v.hourly, hours: v.hours, kind: v.kind, currency, note }
}

/**
 * 涂料用量卡：房间尺寸 / 门窗面积 / 涂布面积 / 遍数来自用户原话或工具结果；
 * **用量与桶数不进围栏**——UI 按墙面 = 2(长+宽)×高 − 门窗、用量 = 面积 × 遍数 ÷
 * 每升涂布面积算（缺省 12 m²/L、2 遍），桶数向上取整。
 */
function parsePaint(v: unknown): PaintCardView | null {
  if (!isObj(v)) return null
  const title = optText(v.title, 40)
  const note = optText(v.note, 120)
  if (title === null || note === null) return null
  if (!isNum(v.lengthM) || v.lengthM < MIN_PAINT_SIDE_M || v.lengthM > MAX_PAINT_SIDE_M) return null
  if (!isNum(v.widthM) || v.widthM < MIN_PAINT_SIDE_M || v.widthM > MAX_PAINT_SIDE_M) return null
  if (v.heightM !== undefined && (!isNum(v.heightM) || v.heightM < MIN_PAINT_HEIGHT_M || v.heightM > MAX_PAINT_HEIGHT_M)) return null
  if (v.openingsM2 !== undefined && (!isNum(v.openingsM2) || v.openingsM2 < 0 || v.openingsM2 > MAX_PAINT_OPENINGS)) return null
  if (v.coveragePerL !== undefined && (!isNum(v.coveragePerL) || v.coveragePerL < MIN_PAINT_COVERAGE || v.coveragePerL > MAX_PAINT_COVERAGE)) return null
  if (v.coats !== undefined && (!isNum(v.coats) || !Number.isInteger(v.coats) || v.coats < 1 || v.coats > MAX_PAINT_COATS)) return null
  return {
    title,
    lengthM: v.lengthM,
    widthM: v.widthM,
    heightM: v.heightM,
    openingsM2: v.openingsM2,
    coveragePerL: v.coveragePerL,
    coats: v.coats,
    note,
  }
}

/**
 * 热量缺口卡：当前体重 / 目标体重（或想减的斤数）/ 日均缺口来自用户原话；
 * **所需天数不进围栏**——UI 按 1 kg 脂肪 ≈ 7700 千卡折算。goalKg 与 loseKg
 * 至少给一个（都给按 goalKg）；缺口 200–2000 可省（缺省 500）。
 */
function parseDeficit(v: unknown): DeficitCardView | null {
  if (!isObj(v)) return null
  const title = optText(v.title, 40)
  const note = optText(v.note, 120)
  if (title === null || note === null) return null
  if (!isNum(v.nowKg) || v.nowKg < MIN_WEIGHT_KG || v.nowKg > MAX_WEIGHT_KG) return null
  if (v.goalKg !== undefined && (!isNum(v.goalKg) || v.goalKg < MIN_WEIGHT_KG || v.goalKg > MAX_WEIGHT_KG)) return null
  if (v.loseKg !== undefined && (!isNum(v.loseKg) || v.loseKg <= 0 || v.loseKg > MAX_LOSE_KG)) return null
  if (v.goalKg === undefined && v.loseKg === undefined) return null
  if (v.goalKg !== undefined && v.goalKg >= v.nowKg) return null
  if (v.dailyDeficit !== undefined && (!isNum(v.dailyDeficit) || v.dailyDeficit < MIN_DEFICIT || v.dailyDeficit > MAX_DEFICIT)) return null
  return { title, nowKg: v.nowKg, goalKg: v.goalKg, loseKg: v.loseKg, dailyDeficit: v.dailyDeficit, note }
}

/**
 * 电费估算卡：功率 / 每天小时 / 电价 / 台数来自用户原话；**耗电量与电费不进
 * 围栏**——UI 按 功率 × 台数 × 小时 ÷ 1000 算。用 kit 的同一推算器校验可渲染性。
 */
function parsePower(v: unknown): PowerCardView | null {
  if (!isObj(v)) return null
  const title = optText(v.title, 40)
  const note = optText(v.note, 120)
  if (title === null || note === null) return null
  if (!isNum(v.watts) || v.watts < MIN_POWER_WATTS || v.watts > MAX_POWER_WATTS) return null
  if (v.hoursPerDay !== undefined && (!isNum(v.hoursPerDay) || v.hoursPerDay < MIN_POWER_HOURS || v.hoursPerDay > MAX_POWER_HOURS)) return null
  if (v.pricePerKwh !== undefined && (!isNum(v.pricePerKwh) || v.pricePerKwh < MIN_POWER_PRICE || v.pricePerKwh > MAX_POWER_PRICE)) return null
  if (v.count !== undefined && (!isNum(v.count) || !Number.isInteger(v.count) || v.count < 1 || v.count > MAX_POWER_COUNT)) return null
  if (!powerReport(v.watts, v.hoursPerDay, v.pricePerKwh, v.count)) return null
  return { title, watts: v.watts, hoursPerDay: v.hoursPerDay, pricePerKwh: v.pricePerKwh, count: v.count, note }
}

/**
 * 停车费卡：入场 / 出场时刻 / 费率 / 免费分钟 / 封顶来自用户原话；**计费时长与
 * 金额不进围栏**——UI 按半小时向上取整算。同一时刻拒绝（无法判断停了 24 小时）。
 */
function parseParking(v: unknown): ParkingCardView | null {
  if (!isObj(v)) return null
  const title = optText(v.title, 40)
  const note = optText(v.note, 120)
  if (title === null || note === null) return null
  if (!isStr(v.enter) || !HH_MM.test(v.enter)) return null
  if (!isStr(v.exit) || !HH_MM.test(v.exit) || v.exit === v.enter) return null
  if (!isNum(v.ratePerHour) || v.ratePerHour < MIN_PARKING_RATE || v.ratePerHour > MAX_PARKING_RATE) return null
  if (v.freeMinutes !== undefined && (!isNum(v.freeMinutes) || !Number.isInteger(v.freeMinutes) || v.freeMinutes < 0 || v.freeMinutes > MAX_PARKING_FREE_MINUTES)) return null
  if (v.cap !== undefined && (!isNum(v.cap) || v.cap <= 0 || v.cap > MAX_PARKING_CAP)) return null
  if (!parkingReport(v.enter, v.exit, v.ratePerHour, v.freeMinutes, v.cap)) return null
  return { title, enter: v.enter, exit: v.exit, ratePerHour: v.ratePerHour, freeMinutes: v.freeMinutes, cap: v.cap, note }
}

/**
 * 瓷砖用量卡：面积 / 规格 / 损耗 / 每箱片数来自用户原话；**片数与箱数不进
 * 围栏**——UI 按面积 × (1+损耗) ÷ 单片面积向上取整算。
 */
function parseTile(v: unknown): TileCardView | null {
  if (!isObj(v)) return null
  const title = optText(v.title, 40)
  const note = optText(v.note, 120)
  if (title === null || note === null) return null
  if (!isNum(v.areaM2) || v.areaM2 < MIN_TILE_AREA || v.areaM2 > MAX_TILE_AREA) return null
  if (v.tileLengthCm !== undefined && (!isNum(v.tileLengthCm) || v.tileLengthCm < MIN_TILE_SIDE_CM || v.tileLengthCm > MAX_TILE_SIDE_CM)) return null
  if (v.tileWidthCm !== undefined && (!isNum(v.tileWidthCm) || v.tileWidthCm < MIN_TILE_SIDE_CM || v.tileWidthCm > MAX_TILE_SIDE_CM)) return null
  if (v.wastePct !== undefined && (!isNum(v.wastePct) || !Number.isInteger(v.wastePct) || v.wastePct < 0 || v.wastePct > MAX_TILE_WASTE_PCT)) return null
  if (v.perBox !== undefined && (!isNum(v.perBox) || !Number.isInteger(v.perBox) || v.perBox < 1 || v.perBox > MAX_TILE_PER_BOX)) return null
  if (!tileReport(v.areaM2, v.tileLengthCm, v.tileWidthCm, v.wastePct, v.perBox)) return null
  return { title, areaM2: v.areaM2, tileLengthCm: v.tileLengthCm, tileWidthCm: v.tileWidthCm, wastePct: v.wastePct, perBox: v.perBox, note }
}

/**
 * 体脂率卡：性别 / 身高 / 围度 / 体重来自用户原话；**体脂率与分级不进围栏**——
 * UI 按美国海军围度公式算。女性缺臀围直接拒绝（公式需要）。
 */
function parseBodyfat(v: unknown): BodyFatCardView | null {
  if (!isObj(v)) return null
  const title = optText(v.title, 40)
  const note = optText(v.note, 120)
  if (title === null || note === null) return null
  if (v.sex !== "male" && v.sex !== "female") return null
  if (!isNum(v.heightCm) || v.heightCm < MIN_BODYFAT_HEIGHT || v.heightCm > MAX_BODYFAT_HEIGHT) return null
  if (!isNum(v.waistCm) || v.waistCm < MIN_BODYFAT_WAIST || v.waistCm > MAX_BODYFAT_GIRTH) return null
  if (!isNum(v.neckCm) || v.neckCm < MIN_BODYFAT_NECK || v.neckCm > MAX_BODYFAT_NECK) return null
  if (v.hipCm !== undefined && (!isNum(v.hipCm) || v.hipCm < MIN_BODYFAT_HIP || v.hipCm > MAX_BODYFAT_GIRTH)) return null
  if (v.sex === "female" && v.hipCm === undefined) return null
  if (v.weightKg !== undefined && (!isNum(v.weightKg) || v.weightKg < MIN_WEIGHT_KG || v.weightKg > MAX_WEIGHT_KG)) return null
  if (!bodyFatReport(v.sex, v.heightCm, v.waistCm, v.neckCm, v.hipCm, v.weightKg)) return null
  return { title, sex: v.sex, heightCm: v.heightCm, waistCm: v.waistCm, neckCm: v.neckCm, hipCm: v.hipCm, weightKg: v.weightKg, note }
}

/**
 * 订阅账单卡：名称 / 金额 / 周期来自用户原话；**年支出与月均不进围栏**——
 * UI 按 周 52 / 月 12 / 季 4 / 年 1 折算。
 */
function parseSubscription(v: unknown): SubscriptionCardView | null {
  if (!isObj(v)) return null
  const title = optText(v.title, 40)
  const note = optText(v.note, 120)
  const currency = optText(v.currency, 4)
  if (title === null || note === null || currency === null) return null
  if (!Array.isArray(v.items) || v.items.length === 0 || v.items.length > MAX_SUBSCRIPTION_ITEMS) return null
  const items: SubscriptionCardView["items"] = []
  for (const item of v.items) {
    if (!isObj(item)) return null
    if (!isStr(item.name) || item.name.trim() === "" || item.name.length > 30) return null
    if (!isNum(item.amount) || item.amount <= 0 || item.amount > MAX_SUBSCRIPTION_AMOUNT) return null
    if (!isStr(item.cycle) || !(SUBSCRIPTION_CYCLES as readonly string[]).includes(item.cycle)) return null
    items.push({ name: item.name, amount: item.amount, cycle: item.cycle as SubscriptionCardView["items"][number]["cycle"] })
  }
  if (!subscriptionReport(items)) return null
  return { title, items, currency, note }
}

/**
 * 颜色对比度卡：两个十六进制色值来自用户原话；**对比度与各档通过与否不进
 * 围栏**——UI 按 WCAG 相对亮度算。色值在解析层归一成 #RRGGBB。
 */
function parseContrast(v: unknown): ContrastCardView | null {
  if (!isObj(v)) return null
  const title = optText(v.title, 40)
  const note = optText(v.note, 120)
  if (title === null || note === null) return null
  if (!isStr(v.fg) || !isStr(v.bg)) return null
  const report = contrastReport(v.fg, v.bg)
  if (!report) return null
  return { title, fg: report.fg, bg: report.bg, note }
}

/**
 * 1RM 估算卡：重量与次数来自用户原话；**1RM 与训练表不进围栏**——
 * UI 按 Brzycki 公式算。
 */
function parseOneRepMax(v: unknown): OneRepMaxCardView | null {
  if (!isObj(v)) return null
  const title = optText(v.title, 40)
  const note = optText(v.note, 120)
  if (title === null || note === null) return null
  if (!isNum(v.weightKg) || v.weightKg < MIN_ONEREPMAX_WEIGHT || v.weightKg > MAX_ONEREPMAX_WEIGHT) return null
  if (!isNum(v.reps) || !Number.isInteger(v.reps) || v.reps < MIN_ONEREPMAX_REPS || v.reps > MAX_ONEREPMAX_REPS) return null
  if (!oneRepMaxReport(v.weightKg, v.reps)) return null
  return { title, weightKg: v.weightKg, reps: v.reps, note }
}

/**
 * 宏量营养素卡：热量 / 体重 / 目标来自用户原话；**克数与占比不进围栏**——
 * UI 按蛋白 g/kg + 脂肪 25% 算。
 */
function parseMacros(v: unknown): MacrosCardView | null {
  if (!isObj(v)) return null
  const title = optText(v.title, 40)
  const note = optText(v.note, 120)
  if (title === null || note === null) return null
  if (!isNum(v.kcal) || v.kcal < MIN_MACROS_KCAL || v.kcal > MAX_MACROS_KCAL) return null
  if (!isNum(v.weightKg) || v.weightKg < MIN_MACROS_WEIGHT || v.weightKg > MAX_MACROS_WEIGHT) return null
  let goal: MacrosCardView["goal"]
  if (v.goal !== undefined) {
    if (!isStr(v.goal) || !(MACRO_GOALS as readonly string[]).includes(v.goal)) return null
    goal = v.goal as MacrosCardView["goal"]
  }
  if (!macroReport(v.kcal, v.weightKg, goal ?? "maintain")) return null
  return { title, kcal: v.kcal, weightKg: v.weightKg, goal, note }
}

/**
 * IPv4 子网卡：IP 与掩码位数来自用户原话；**网络 / 广播 / 主机数不进围栏**——
 * UI 按位运算算。IPv4 地址的合法性在解析层用同一 `subnetReport` 校验。
 */
function parseSubnet(v: unknown): SubnetCardView | null {
  if (!isObj(v)) return null
  const title = optText(v.title, 40)
  const note = optText(v.note, 120)
  if (title === null || note === null) return null
  if (!isStr(v.ip)) return null
  if (!isNum(v.prefix) || !Number.isInteger(v.prefix) || v.prefix < MIN_SUBNET_PREFIX || v.prefix > MAX_SUBNET_PREFIX) return null
  if (!subnetReport(v.ip, v.prefix)) return null
  return { title, ip: v.ip.trim(), prefix: v.prefix, note }
}

/**
 * 回本与回报卡：投入与月净收益来自用户原话；**回本月份与回报率不进围栏**——
 * UI 按线性口径算。
 */
function parseRoi(v: unknown): RoiCardView | null {
  if (!isObj(v)) return null
  const title = optText(v.title, 40)
  const note = optText(v.note, 120)
  const currency = optText(v.currency, 4)
  if (title === null || note === null || currency === null) return null
  if (!isNum(v.invest) || v.invest < 1 || v.invest > MAX_ROI_AMOUNT) return null
  if (!isNum(v.monthlyProfit) || v.monthlyProfit <= 0 || v.monthlyProfit > MAX_ROI_AMOUNT) return null
  if (!roiReport(v.invest, v.monthlyProfit)) return null
  return { title, invest: v.invest, monthlyProfit: v.monthlyProfit, currency, note }
}

const DOC_SOURCES = ["notion", "docs", "obsidian", "doc"] as const

/**
 * Notion / 知识库文档卡：标题必填；空间 / Emoji / 链接 / 摘录 / 来源可选。
 * url 给了就必须是合法 http(s) 链接（同 links 卡口径），防止编造不可达协议。
 */
function parseDoc(v: unknown, defaultSource?: DocCardView["source"]): DocCardView | null {
  if (!isObj(v)) return null
  const title = reqText(v.title, 80)
  const workspace = optText(v.workspace, 40)
  const emoji = optText(v.emoji, 12)
  const url = optText(v.url, 500)
  const excerpt = optText(v.excerpt, 160)
  const updated = optText(v.updated, 30)
  const note = optText(v.note, 120)
  if (!title || workspace === null || emoji === null || url === null || excerpt === null || updated === null || note === null) {
    return null
  }
  if (url !== undefined && !HTTP_URL.test(url)) return null
  let source: DocCardView["source"] = defaultSource
  if (v.source !== undefined) {
    if (!isStr(v.source) || !(DOC_SOURCES as readonly string[]).includes(v.source)) return null
    source = v.source as DocCardView["source"]
  }
  return { title, workspace, emoji, url, source, excerpt, updated, note }
}

function parseCardValue(lang: string, value: unknown): CardView | null {
  switch (lang) {
    case "map": {
      const data = parseMap(value)
      return data ? { type: "map", data } : null
    }
    case "stock": {
      const data = parseStock(value)
      return data ? { type: "stock", data } : null
    }
    case "event": {
      const data = parseEvent(value)
      return data ? { type: "event", data } : null
    }
    case "calendar": {
      const data = parseCalendar(value)
      return data ? { type: "calendar", data } : null
    }
    case "boarding": {
      const data = parseBoarding(value)
      return data ? { type: "boarding", data } : null
    }
    case "receipt": {
      const data = parseReceipt(value)
      return data ? { type: "receipt", data } : null
    }
    case "mail": {
      const data = parseMail(value)
      return data ? { type: "mail", data } : null
    }
    case "heart": {
      const data = parseHeart(value)
      return data ? { type: "heart", data } : null
    }
    case "focus": {
      const data = parseFocus(value)
      return data ? { type: "focus", data } : null
    }
    case "parcel": {
      const data = parseParcel(value)
      return data ? { type: "parcel", data } : null
    }
    case "cart": {
      const data = parseCart(value)
      return data ? { type: "cart", data } : null
    }
    case "todo": {
      const data = parseTodo(value)
      return data ? { type: "todo", data } : null
    }
    case "countdown": {
      const data = parseCountdown(value)
      return data ? { type: "date", data: { variant: "countdown", data } } : null
    }
    case "translate": {
      const data = parseTranslate(value)
      return data ? { type: "translate", data } : null
    }
    case "recipe": {
      const data = parseRecipe(value)
      return data ? { type: "recipe", data } : null
    }
    case "music": {
      const data = parseMusic(value)
      return data ? { type: "music", data } : null
    }
    case "fx": {
      const data = parseFx(value)
      return data ? { type: "fx", data } : null
    }
    case "word": {
      const data = parseWord(value)
      return data ? { type: "word", data } : null
    }
    case "compare": {
      const data = parseCompare(value)
      return data ? { type: "rank", data: { variant: "compare", data } } : null
    }
    case "trip": {
      const data = parseTrip(value)
      return data ? { type: "trip", data } : null
    }
    case "palette": {
      const data = parsePalette(value)
      return data ? { type: "palette", data } : null
    }
    case "timeline": {
      const data = parseTimeline(value)
      return data ? { type: "timeline", data } : null
    }
    case "habit": {
      const data = parseHabit(value)
      return data ? { type: "habit", data } : null
    }
    case "snippet": {
      const data = parseSnippet(value)
      return data ? { type: "snippet", data } : null
    }
    case "meeting": {
      const data = parseMeetingCard(value)
      return data ? { type: "meeting", data } : null
    }
    case "split": {
      const data = parseSplit(value)
      return data ? { type: "bill", data: { variant: "split", data } } : null
    }
    case "chart": {
      const data = parseChart(value)
      return data ? { type: "chart", data } : null
    }
    case "expense": {
      const data = parseExpense(value)
      return data ? { type: "expense", data } : null
    }
    case "goal": {
      const data = parseGoal(value)
      return data ? { type: "goal", data } : null
    }
    case "convert": {
      const data = parseConvert(value)
      return data ? { type: "rep", data: { variant: "convert", data } } : null
    }
    case "links": {
      const data = parseLinks(value)
      return data ? { type: "links", data } : null
    }
    case "loan": {
      const data = parseLoan(value)
      return data ? { type: "debt", data: { variant: "loan", data } } : null
    }
    case "bmi": {
      const data = parseBmi(value)
      return data ? { type: "bmi", data } : null
    }
    case "shortcut": {
      const data = parseShortcut(value)
      return data ? { type: "shortcut", data } : null
    }
    case "gitdiff": {
      const data = parseGitDiff(value)
      return data ? { type: "gitdiff", data } : null
    }
    case "decision": {
      const data = parseDecision(value)
      return data ? { type: "rank", data: { variant: "decision", data } } : null
    }
    case "worldclock": {
      const data = parseWorldClock(value)
      return data ? { type: "worldclock", data } : null
    }
    case "password": {
      const data = parsePassword(value)
      return data ? { type: "password", data } : null
    }
    case "cron": {
      const data = parseCron(value)
      return data ? { type: "cron", data } : null
    }
    case "quote": {
      const data = parseQuote(value)
      return data ? { type: "quote", data } : null
    }
    case "month": {
      const data = parseMonth(value)
      return data ? { type: "month", data } : null
    }
    case "budget": {
      const data = parseBudget(value)
      return data ? { type: "budget", data } : null
    }
    case "pick": {
      const data = parsePick(value)
      return data ? { type: "pick", data } : null
    }
    case "quiz": {
      const data = parseQuiz(value)
      return data ? { type: "quiz", data } : null
    }
    case "workout": {
      const data = parseWorkout(value)
      return data ? { type: "workout", data } : null
    }
    case "scorecard": {
      const data = parseScorecard(value)
      return data ? { type: "rank", data: { variant: "scorecard", data } } : null
    }
    case "qrcode": {
      const data = parseQrcode(value)
      return data ? { type: "qrcode", data } : null
    }
    case "savings": {
      const data = parseSavings(value)
      return data ? { type: "savings", data } : null
    }
    case "regex": {
      const data = parseRegex(value)
      return data ? { type: "regex", data } : null
    }
    case "textstats": {
      const data = parseTextstats(value)
      return data ? { type: "textstats", data } : null
    }
    case "sleep": {
      const data = parseSleep(value)
      return data ? { type: "sleep", data } : null
    }
    case "sun": {
      const data = parseSun(value)
      return data ? { type: "sun", data } : null
    }
    case "tdee": {
      const data = parseTdee(value)
      return data ? { type: "tdee", data } : null
    }
    case "element": {
      const data = parseElement(value)
      return data ? { type: "element", data } : null
    }
    case "epoch": {
      const data = parseEpoch(value)
      return data ? { type: "rep", data: { variant: "epoch", data } } : null
    }
    case "aqi": {
      const data = parseAqi(value)
      return data ? { type: "aqi", data } : null
    }
    case "base64": {
      const data = parseBase64(value)
      return data ? { type: "rep", data: { variant: "base64", data } } : null
    }
    case "unitprice": {
      const data = parseUnitprice(value)
      return data ? { type: "unitprice", data } : null
    }
    case "burn": {
      const data = parseBurn(value)
      return data ? { type: "burn", data } : null
    }
    case "pace": {
      const data = parsePace(value)
      return data ? { type: "pace", data } : null
    }
    case "datediff": {
      const data = parseDatediff(value)
      return data ? { type: "date", data: { variant: "datediff", data } } : null
    }
    case "fuel": {
      const data = parseFuel(value)
      return data ? { type: "fuel", data } : null
    }
    case "percent": {
      const data = parsePercent(value)
      return data ? { type: "percent", data } : null
    }
    case "radix": {
      const data = parseRadix(value)
      return data ? { type: "rep", data: { variant: "radix", data } } : null
    }
    case "caffeine": {
      const data = parseCaffeine(value)
      return data ? { type: "caffeine", data } : null
    }
    case "age": {
      const data = parseAge(value)
      return data ? { type: "age", data } : null
    }
    case "salary": {
      const data = parseSalary(value)
      return data ? { type: "pay", data: { variant: "salary", data } } : null
    }
    case "water": {
      const data = parseWater(value)
      return data ? { type: "water", data } : null
    }
    case "download": {
      const data = parseDownload(value)
      return data ? { type: "download", data } : null
    }
    case "grade": {
      const data = parseGrade(value)
      return data ? { type: "grade", data } : null
    }
    case "ratio": {
      const data = parseRatio(value)
      return data ? { type: "ratio", data } : null
    }
    case "calc": {
      const data = parseCalc(value)
      return data ? { type: "calc", data } : null
    }
    case "discount": {
      const data = parseDiscount(value)
      return data ? { type: "discount", data } : null
    }
    case "playback": {
      const data = parsePlayback(value)
      return data ? { type: "playback", data } : null
    }
    case "eta": {
      const data = parseEta(value)
      return data ? { type: "eta", data } : null
    }
    case "distance": {
      const data = parseDistance(value)
      return data ? { type: "distance", data } : null
    }
    case "numcn": {
      const data = parseNumcn(value)
      return data ? { type: "rep", data: { variant: "numcn", data } } : null
    }
    case "installment": {
      const data = parseInstallment(value)
      return data ? { type: "debt", data: { variant: "installment", data } } : null
    }
    case "pregnancy": {
      const data = parsePregnancy(value)
      return data ? { type: "pregnancy", data } : null
    }
    case "idcard": {
      const data = parseIdcard(value)
      return data ? { type: "idcard", data } : null
    }
    case "weeknum": {
      const data = parseWeeknum(value)
      return data ? { type: "date", data: { variant: "weeknum", data } } : null
    }
    case "tip": {
      const data = parseTip(value)
      return data ? { type: "bill", data: { variant: "tip", data } } : null
    }
    case "vat": {
      const data = parseVat(value)
      return data ? { type: "vat", data } : null
    }
    case "target": {
      const data = parseTarget(value)
      return data ? { type: "target", data } : null
    }
    case "steps": {
      const data = parseSteps(value)
      return data ? { type: "steps", data } : null
    }
    case "inflate": {
      const data = parseInflate(value)
      return data ? { type: "inflate", data } : null
    }
    case "hourly": {
      const data = parseHourly(value)
      return data ? { type: "pay", data: { variant: "hourly", data } } : null
    }
    case "overtime": {
      const data = parseOvertime(value)
      return data ? { type: "pay", data: { variant: "overtime", data } } : null
    }
    case "paint": {
      const data = parsePaint(value)
      return data ? { type: "material", data: { variant: "paint", data } } : null
    }
    case "deficit": {
      const data = parseDeficit(value)
      return data ? { type: "deficit", data } : null
    }
    case "power": {
      const data = parsePower(value)
      return data ? { type: "power", data } : null
    }
    case "parking": {
      const data = parseParking(value)
      return data ? { type: "parking", data } : null
    }
    case "tile": {
      const data = parseTile(value)
      return data ? { type: "material", data: { variant: "tile", data } } : null
    }
    case "bodyfat": {
      const data = parseBodyfat(value)
      return data ? { type: "bodyfat", data } : null
    }
    case "subscription": {
      const data = parseSubscription(value)
      return data ? { type: "subscription", data } : null
    }
    case "contrast": {
      const data = parseContrast(value)
      return data ? { type: "contrast", data } : null
    }
    case "onerepmax": {
      const data = parseOneRepMax(value)
      return data ? { type: "onerepmax", data } : null
    }
    case "macros": {
      const data = parseMacros(value)
      return data ? { type: "macros", data } : null
    }
    case "subnet": {
      const data = parseSubnet(value)
      return data ? { type: "subnet", data } : null
    }
    case "roi": {
      const data = parseRoi(value)
      return data ? { type: "roi", data } : null
    }
    case "doc": {
      const data = parseDoc(value)
      return data ? { type: "doc", data } : null
    }
    case "notion": {
      const data = parseDoc(value, "notion")
      return data ? { type: "doc", data } : null
    }
    default:
      return null
  }
}

/** mermaid 围栏：唯一非 JSON 的卡片。体 = Mermaid 源码原样（多行）。
 * 校验：非空、体积不超限、首行是 Pele 认识的图类型头（flowchart / sequence…
 * ——防模型把 ```mermaid 当普通代码块乱用）。 */
function parseMermaid(body: string): MermaidCardView | null {
  const code = body.replace(/\s+$/, "")
  if (code.trim() === "" || code.length > MAX_CARD_DIRECTIVE) return null
  const head = code.trimStart().split(/\r?\n/, 1)[0]?.trim() ?? ""
  const type = /^(flowchart|graph|sequenceDiagram|classDiagram|stateDiagram(-v2)?|erDiagram|journey|gantt|pie|mindmap|timeline|quadrantChart|gitGraph|requirementDiagram|C4\w*)\b/
  if (!type.test(head)) return null
  return { code }
}

export type CardFence =
  | { kind: "weather"; view: WeatherView }
  | { kind: "card"; card: CardView }

function parseFence(lang: string, body: string): CardFence | null {
  if (lang === "weather") {
    const view = parseWeatherView(body)
    return view ? { kind: "weather", view } : null
  }
  if (lang === "mermaid") {
    const view = parseMermaid(body)
    return view ? { kind: "card", card: { type: "mermaid", data: view } } : null
  }
  const raw = body.trim()
  if (raw === "" || raw.length > MAX_CARD_DIRECTIVE) return null
  let value: unknown
  try {
    value = JSON.parse(raw)
  } catch {
    return null
  }
  const card = parseCardValue(lang, value)
  return card ? { kind: "card", card } : null
}

export interface CardReply {
  /** 去掉合法卡片围栏后的正文（trim）；任一围栏非法时是原文。 */
  text: string
  /** 解析出的卡片，按出现顺序。 */
  cards: CardFence[]
}

const PARSE_CACHE_MAX = 256
const parseCache = new Map<string, CardReply>()

function cacheSet(key: string, value: CardReply): CardReply {
  if (parseCache.size >= PARSE_CACHE_MAX) {
    const oldest = parseCache.keys().next().value
    if (oldest !== undefined) parseCache.delete(oldest)
  }
  parseCache.set(key, value)
  return value
}

/**
 * 拆分一条任务结果。
 * - 没有围栏 → `text` 是原文、`cards` 为空。
 * - 全部围栏合法 → `text` 是块外正文（可能为空串）、`cards` 非空。
 * - 任一块不合法（坏 JSON / 体积超限 / 字段不对）→ 整段回落原文。
 */
export function parseCardReply(raw: string): CardReply {
  // 绝大多数普通回复不含代码围栏，O(n) 字面量快路径直接跳过 104 分支正则扫描。
  if (!raw.includes("```")) return { text: raw, cards: [] }

  const cached = parseCache.get(raw)
  if (cached) {
    // LRU 刷新：命中时移至尾部。
    parseCache.delete(raw)
    parseCache.set(raw, cached)
    return cached
  }

  const cards: CardFence[] = []
  const spans: { start: number; end: number }[] = []

  FENCE.lastIndex = 0
  for (let m = FENCE.exec(raw); m !== null; m = FENCE.exec(raw)) {
    const lang = m[1] ?? ""
    const fence = parseFence(lang, m[2] ?? "")
    if (!fence) return cacheSet(raw, { text: raw, cards: [] })
    cards.push(fence)
    spans.push({ start: m.index, end: m.index + m[0].length })
  }

  if (cards.length === 0) return cacheSet(raw, { text: raw, cards: [] })

  let text = ""
  let cursor = 0
  for (const span of spans) {
    text += raw.slice(cursor, span.start)
    cursor = span.end
  }
  text += raw.slice(cursor)

  return cacheSet(raw, { text: text.trim(), cards })
}

export interface CardPlan {
  /** 正文气泡（空串 = 不出气泡）。 */
  text: string
  /** 直接可渲染的消息（weather 卡沿用 `kind:"weather"`，其余为 `kind:"card"`）。 */
  messages: Message[]
}

/** 任务结果 → 正文 + 卡片消息（纯函数；App 负责实际 push）。 */
export function planCardReply(raw: string, newId: () => string): CardPlan {
  const reply = parseCardReply(raw)
  return {
    text: reply.text,
    messages: reply.cards.map((fence) => {
      if (fence.kind === "weather") {
        return {
          id: newId(),
          kind: "weather",
          city: fence.view.place,
          days: fence.view.days.length,
          state: "ready",
          data: fence.view,
        } as Message
      }
      return { id: newId(), kind: "card", card: fence.card } as Message
    }),
  }
}