import type { SidebarBgId } from "./theme"

export type AppId =
  | "reminders"
  | "calendar"
  | "health"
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
  | "didi"
  | "amap"
  | "baidumap"
  | "luckin"
  | "mcdonalds"
  | "linkedin"
  | "salesforce"
  | "hex"
  | "slack"
  | "notion"
  | "ramp"
  | "github"
  | "cloudflare"
  | "booking"
  | "uber"
export type Shape = "round" | "blob" | "drop" | "group"
export type Face = "dash" | "dots"
export type BotStatus = "idle" | "working" | "needs-you" | "done"
export type StepState = "pending" | "running" | "done"

export interface Look {
  color: string
  shape: Shape
  face: Face
}
export interface Step {
  label: string
  detail?: string
  state: StepState
}
export interface Draft {
  to: string
  company: string
  channel: "email" | "linkedin"
  subject?: string
  body: string
}

export interface Hotel {
  id: string
  name: string
  area: string
  note: string
  rating: number
  reviews: string
  price: number
  image: string
  tags: string[]
  address: string
  room: string
  /** Position on the 400×200 map */
  pin: [number, number]
  pick?: boolean
}
export interface RideOption {
  id: string
  name: string
  desc: string
  price: string
  seats: number
}
export interface Place {
  name: string
  sub: string
}
export interface DiffLine {
  t: "hunk" | "ctx" | "add" | "del"
  n?: number
  s: string
}
export interface DiffFile {
  path: string
  add: number
  del: number
  lines: DiffLine[]
}
export interface Metric {
  label: string
  before?: string
  value: string
}

type MessageBody = {
  id: string
  kind: "user"
  text: string
  attachment?: string
  mode?: "queue" | "steer"
} | {
  id: string
  kind: "bot"
  text: string
  from?: string
  chips?: { app: AppId; ok: boolean }[]
} | { id: string; kind: "system"; text: string } | {
  id: string
  kind: "computer"
  task: string
  status: "control" | "done"
  doneAt?: string
} | {
  id: string
  kind: "progress"
  title: string
  steps: Step[]
  done: boolean
  duration?: string
} | {
  id: string
  kind: "approval"
  title: string
  body: string
  details?: { label: string; value: string }[]
  drafts?: Draft[]
  total?: number
  footnote?: string
  primary: string
  status: "pending" | "approved" | "declined"
  flow?: "sales"
} | {
  id: string
  kind: "permission"
  apps: { app: AppId; scope: string }[]
  status: "pending" | "allowed" | "declined"
  granted?: AppId[]
} | {
  id: string
  kind: "report"
  title: string
  stats: { label: string; value: string }[]
  rows: { title: string; meta: string }[]
  note?: string
} | {
  id: string
  kind: "hotels"
  city: string
  dates: string
  nights: number
  guests: string
  options: Hotel[]
  status: "choosing" | "booked"
  picked?: string
  confirmation?: string
} | {
  id: string
  kind: "ride"
  from: Place
  to: Place
  when: string
  distance: string
  options: RideOption[]
  status: "choosing" | "scheduled"
  picked?: string
  driver?: {
    name: string
    initials: string
    rating: string
    car: string
    plate: string
    note: string
  }
} | {
  id: string
  kind: "pr"
  repo: string
  number: number
  title: string
  branch: string
  base: string
  files: DiffFile[]
  checks: { name: string; detail: string }[]
  status: "open" | "merged"
  mergedAt?: string
} | {
  id: string
  kind: "deploy"
  worker: string
  env: string
  url: string
  stage: 0 | 1 | 2 | 3
  live: boolean
  rollout: number
  logs: string[]
  version?: string
  metrics?: Metric[]
  at?: string
} | {
  /** Intelligent UI：模型输出的一段 OpenUI 声明式程序，渲染成可交互界面。 */
  id: string
  kind: "intelligent"
  program: string
  title?: string
  note?: string
}

/** 消息的公共字段：每种消息都带发送时间戳（毫秒，缺失则不显示时间）。 */
export type Message = MessageBody & { sentAt?: number }

export interface Bot extends Look {
  id: string
  name: string
  desc?: string
  members?: (Look & { name: string })[]
  status: BotStatus
  time: string
  unread?: boolean
  pinned?: boolean
  messages: Message[]
}

export const APPS: Record<AppId, {
  name: string
  bg: string
  fg: string
  glyph: string
  icon?: "heart" | "note" | "reminders" | "weather" | "calendar" | "notes" | "mail" | "maps" | "photos" | "gmail" | "outlook"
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
  didi: { name: "滴滴出行", bg: "#FF7D00", fg: "#FFFFFF", glyph: "滴" },
  amap: { name: "高德地图", bg: "#0091FF", fg: "#FFFFFF", glyph: "高" },
  baidumap: { name: "百度地图", bg: "#2E5BFF", fg: "#FFFFFF", glyph: "度" },
  luckin: { name: "瑞幸咖啡", bg: "#0B1A42", fg: "#FFFFFF", glyph: "鹿" },
  mcdonalds: { name: "麦当劳", bg: "#DA291C", fg: "#FFC72C", glyph: "M" },
  linkedin: { name: "LinkedIn", bg: "#0A66C2", fg: "#fff", glyph: "in" },
  salesforce: { name: "Salesforce", bg: "#00A1E0", fg: "#fff", glyph: "sf" },
  hex: { name: "Hex", bg: "#2B2633", fg: "#F5B3E1", glyph: "H" },
  slack: { name: "Slack", bg: "#4A154B", fg: "#fff", glyph: "#" },
  notion: { name: "Notion", bg: "#191919", fg: "#fff", glyph: "N" },
  ramp: { name: "Ramp", bg: "#E4F222", fg: "#111", glyph: "R" },
  github: { name: "GitHub", bg: "#1F2328", fg: "#fff", glyph: "gh" },
  cloudflare: { name: "Cloudflare", bg: "#F38020", fg: "#fff", glyph: "cf" },
  booking: { name: "Booking.com", bg: "#003B95", fg: "#fff", glyph: "B." },
  uber: { name: "Uber", bg: "#000000", fg: "#fff", glyph: "U" },
}

/** 连接器设置中对外展示的应用名单（支持 Apple 原生生态应用与第三方常用服务）。 */
export const CONNECTOR_APPS: AppId[] = [
  "mail",
  "gmail",
  "outlook",
  "calendar",
  "gcal",
  "outlook-calendar",
  "reminders",
  "notes",
  "photos",
  "health",
  "music",
  "weather",
  "maps",
  "home",
]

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
  userName: USER.name,
  mailProvider: "apple",
  language: "zh-CN",
  timeZone: "system",
}

export const INITIAL_CONNECTIONS: Record<AppId, boolean> = {
  reminders: true,
  calendar: true,
  health: true,
  photos: true,
  home: true,
  music: true,
  weather: true,
  notes: true,
  mail: true,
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
  linkedin: false,
  salesforce: false,
  hex: false,
  slack: false,
  notion: false,
  ramp: false,
  github: false,
  cloudflare: false,
  booking: false,
  uber: false,
}

const C = {
  chief: { color: "#2DB39A", shape: "round", face: "dash" },
  sales: { color: "#F7953B", shape: "round", face: "dots" },
  inbox: { color: "#5865F2", shape: "blob", face: "dash" },
  account: { color: "#8B5CF6", shape: "drop", face: "dash" },
  talent: { color: "#1F6FF2", shape: "round", face: "dash" },
  expense: { color: "#F4602D", shape: "round", face: "dash" },
  trip: { color: "#0EA5C6", shape: "drop", face: "dots" },
  dev: { color: "#232326", shape: "blob", face: "dots" },
} satisfies Record<string, Look>

/** UI 预览与体验默认展示的初始 Bot 列表（涵盖 needs-you / working / done / idle 状态）。 */
export const INITIAL_BOTS: Bot[] = [
  {
    id: "b-calendar",
    name: "日程助理",
    desc: "日程与会议管家 · 梳理待办、协调冲突并主动同步日历",
    color: "#F7953B",
    shape: "round",
    face: "dash",
    status: "needs-you",
    pinned: true,
    time: "10:30",
    messages: [
      { id: "m-cal-1", kind: "system", text: "你创建了 日程助理" },
      { id: "m-cal-2", kind: "user", text: "下午的会议冲突了，帮我协调一下时间" },
      {
        id: "m-cal-3",
        kind: "approval",
        title: "顺延跨部门沟通会议 30 分钟",
        body: "由于与架构评审冲突，建议将原定 14:00 的跨部门沟通推迟至 14:30。已检查全部参会人员日历，均有空闲时段。",
        details: [
          { label: "会议名称", value: "Q4 跨部门产品对齐" },
          { label: "原时间", value: "14:00 - 15:00" },
          { label: "调整为", value: "14:30 - 15:30 (会议室 402)" },
        ],
        primary: "确认调整",
        status: "pending",
      },
      {
        id: "m-cal-4",
        kind: "report",
        title: "今日晨间日程简报",
        stats: [
          { label: "项日程", value: "4" },
          { label: "项待确认", value: "1" },
        ],
        rows: [
          { title: "10:00 产品设计周会", meta: "会议室 402 · 5 人" },
          { title: "14:30 跨部门沟通", meta: "线上腾讯会议 · 待确认" },
          { title: "16:00 架构评审", meta: "会议室 301 · 重点" },
        ],
      },
    ],
  },
  {
    id: "b-dev",
    name: "代码审查",
    desc: "代码审查与基准测试 · 跑 PR 测试、分析火焰图并准备构建",
    color: "#232326",
    shape: "blob",
    face: "dots",
    status: "working",
    pinned: true,
    time: "10:28",
    messages: [
      { id: "m-dev-1", kind: "system", text: "你创建了 代码审查" },
      { id: "m-dev-2", kind: "user", text: "跑一下 PR #142 的基准测试并准备合并" },
      {
        id: "m-dev-3",
        kind: "progress",
        title: "运行端到端基准测试",
        steps: [
          { label: "拉取最新分支构建", state: "done" },
          { label: "执行单元测试集 (128 passed)", state: "done" },
          { label: "运行 UI 渲染基准压测", state: "running" },
          { label: "生成火焰图与分析报告", state: "pending" },
        ],
        done: false,
        duration: "已运行 1m 45s",
      },
      {
        id: "m-dev-4",
        kind: "pr",
        repo: "pally-desktop",
        number: 142,
        title: "优化看板布局与组件弹性尺寸",
        branch: "feature/home-kanban",
        base: "main",
        files: [
          {
            path: "shared/ui/src/components/Home.tsx",
            add: 36,
            del: 12,
            lines: [
              { t: "hunk", s: "@@ -95,7 +95,11 @@ export function KanbanBoard()" },
              { t: "ctx", n: 95, s: "  const maxH = 290" },
              { t: "del", n: 96, s: "  const cols = ['pending', 'running', 'done']" },
              { t: "add", n: 96, s: "  const cols = ['waiting', 'running', 'done'] as const" },
              { t: "add", n: 97, s: "  const colWidth = Math.max(280, (width() - 48) / 3)" },
              { t: "ctx", n: 98, s: "  return (" },
              { t: "del", n: 99, s: "    <View style={{ height: maxH }}>" },
              { t: "add", n: 99, s: "    <View style={{ maxHeight: maxH, flex: 1 }}>" },
              { t: "ctx", n: 100, s: "      <Scroll horizontal scrollbar={false}>" },
            ],
          },
          {
            path: "apps/desktop/src/main.rs",
            add: 14,
            del: 6,
            lines: [
              { t: "hunk", s: "@@ -40,6 +40,9 @@ fn init_window()" },
              { t: "ctx", n: 40, s: "  let window = WindowBuilder::new()" },
              { t: "del", n: 41, s: "    .with_inner_size(PhysicalSize::new(960, 600))" },
              { t: "add", n: 41, s: "    .with_inner_size(PhysicalSize::new(1080, 720))" },
              { t: "add", n: 42, s: "    .with_min_inner_size(PhysicalSize::new(800, 540))" },
              { t: "ctx", n: 43, s: "    .with_title(\"Pally\")" },
            ],
          },
        ],
        checks: [
          { name: "Rust Clippy", detail: "passed" },
          { name: "NSH Check", detail: "passed" },
        ],
        status: "open",
      },
    ],
  },
  {
    id: "b-mail",
    name: "邮件速递",
    desc: "收件箱晨间速递 · 归类订阅邮件、标注重点并起草回复",
    color: "#5865F2",
    shape: "blob",
    face: "dash",
    status: "done",
    pinned: true,
    time: "09:15",
    messages: [
      { id: "m-mail-1", kind: "system", text: "你创建了 邮件速递" },
      { id: "m-mail-2", kind: "user", text: "整理今早的收件箱，标注重要邮件" },
      {
        id: "m-mail-3",
        kind: "report",
        title: "收件箱晨间速递",
        stats: [
          { label: "封未读", value: "12" },
          { label: "封重点关注", value: "3" },
        ],
        rows: [
          { title: "GitHub Release v0.3.0 发布通知", meta: "来自 GitHub · 08:30" },
          { title: "Apple Developer 协议更新提醒", meta: "来自 Apple · 07:15" },
          { title: "云服务本月预估账单出具通知", meta: "来自 AWS Billing · 06:00" },
        ],
      },
      {
        id: "m-mail-4",
        kind: "bot",
        text: "收件箱已整理完毕，重点邮件已为您标注蓝标，无需回复的订阅邮件已归档。",
      },
    ],
  },
  {
    id: "b-trip",
    name: "旅行管家",
    desc: "差旅规划与预订 · 预订机票酒店、整理行程并收集发票",
    color: "#0EA5C6",
    shape: "drop",
    face: "dots",
    status: "idle",
    pinned: false,
    time: "昨天",
    messages: [
      { id: "m-trip-1", kind: "system", text: "你创建了 旅行管家" },
      { id: "m-trip-2", kind: "user", text: "帮我预订周末去杭州西湖的湖景酒店" },
      {
        id: "m-trip-3",
        kind: "hotels",
        city: "杭州",
        dates: "11月1日 - 11月3日",
        nights: 2,
        guests: "2 人",
        status: "booked",
        picked: "h1",
        options: [
          {
            id: "h1",
            name: "杭州君悦酒店",
            area: "西湖湖滨",
            note: "临湖一线景观 · 近地铁 1 号线",
            rating: 4.8,
            reviews: "2,420 条评价",
            price: 1280,
            image: "https://images.unsplash.com/photo-1566073771259-6a8506099945?auto=format&fit=crop&w=720&q=80",
            tags: ["湖景", "行政酒廊"],
            address: "湖滨路 28 号",
            room: "豪华湖景大床房",
            pin: [180, 120],
          },
        ],
        confirmation: "HY-8839210",
      },
      {
        id: "m-trip-4",
        kind: "user",
        text: "顺便帮我做一份西湖周边的一日漫游行程与预算规划",
      },
      {
        id: "m-trip-5",
        kind: "intelligent",
        title: "西湖一日漫游行程与预算",
        note: "可交互界面 · 路线与预算可实时调整",
        program: `root = Col([head, stats, timeline, map, budget, actions], 6)

head = Col([Title("杭州西湖一日漫游", "2xl"), Text("清晨从断桥残雪出发，沿白堤步行至孤山，午后游览雷峰夕照。全天约 **7.2 公里**，适合漫步湖畔。", "md", "muted")], 2)

stats = Grid([s1, s2, s3], 3, 80, 3)
s1 = Box([Caption("建议步数"), Title("12,000", "xl")], null, 1, 3, "surface", "lg", null, "100%")
s2 = Box([Caption("游船票"), Title("¥55", "xl")], null, 1, 3, "surface", "lg", null, "100%")
s3 = Box([Caption("日落金光"), Title("17:20", "xl")], null, 1, 3, "surface", "lg", null, "100%")

timeline = Card([Title("行程安排", "md"), List([
  ListItem("断桥残雪 · 晨景", "早晨湖面薄雾缭绕，沿白堤散步避开人流高峰。", "08:00"),
  ListItem("孤山平湖秋月 · 龙井茶", "在湖畔茶室品尝明前龙井，眺望湖心亭。", "10:30"),
  ListItem("花港观鱼 · 漫步", "沿苏堤南行，欣赏红鱼池与绿柳相映。", "14:00"),
  ListItem("雷峰夕照 · 日落", "登塔俯瞰西湖全景与湖西群山晚霞。", "17:00")
], "none", true)], "soft", 4)

map = Map([m1, m2, m3, m4], true)
m1 = MapMarker("断桥残雪", 30.2600, 120.1500, "景点")
m2 = MapMarker("平湖秋月", 30.2540, 120.1420, "茶歇")
m3 = MapMarker("花港观鱼", 30.2320, 120.1380, "园林")
m4 = MapMarker("雷峰塔", 30.2310, 120.1480, "全景")

$guests = 2
$mode = "精品"
budget = Card([Title("预算计算器", "md"), Slider($guests, 1, 6, 1, "出行人数", " 人"), SegmentedControl($mode, [{value: "经济", label: "经济"}, {value: "精品", label: "精品"}, {value: "奢华", label: "奢华"}]), Row([Caption("预估总支出"), Title("¥" + @Round(($mode == "经济" ? 180 : $mode == "精品" ? 420 : 980) * $guests, 0), "xl")], 2, "center", "between")], "soft", 4)

actions = Row([Button("保存行程", @ToAssistant("帮我把这份西湖行程加入日历日程"), "solid", null, null, "calendar"), Button("复制路线", @CopyToClipboard("西湖一日漫游：断桥残雪 → 平湖秋月 → 花港观鱼 → 雷峰塔"), "outline", null, null, "copy"), Spacer(), Badge("已生成", "success")], 2, null, null, true)
`,
      },
    ],
  },
  {
    id: "b-health",
    name: "健康顾问",
    desc: "体征与生活关怀 · 监测睡眠心率、提供健康建议与放松指引",
    color: "#2DB39A",
    shape: "round",
    face: "dash",
    status: "idle",
    pinned: false,
    time: "前天",
    messages: [
      { id: "m-health-1", kind: "system", text: "你创建了 健康顾问" },
      { id: "m-health-2", kind: "user", text: "分析一下我昨晚的睡眠和体征" },
      {
        id: "m-health-3",
        kind: "bot",
        text: "昨晚你入睡时间为 23:40，深睡时长 2 小时 10 分钟（占比 28%），总睡眠 7 小时 45 分钟。静息心率维持在 62 次/分，恢复评级为「优质」。今天建议进行 30 分钟中低强度有氧放松。",
      },
    ],
  },
]

/** 引导页的头像装饰素材（只是外观，不是任何真实/演示 Bot）。 */
export const ONBOARDING_LOOKS: (Look & { id: string; name: string })[] = [
  { id: "chief", name: "主管", ...C.chief },
  { id: "sales", name: "销售外呼", ...C.sales },
  { id: "talent", name: "寻才", ...C.talent },
  { id: "inbox", name: "收件箱管家", ...C.inbox },
  { id: "account", name: "客户经理", ...C.account },
  { id: "expense", name: "报销管家", ...C.expense },
]

const IMG = (id: string) =>
  `https://images.unsplash.com/${id}?auto=format&fit=crop&w=720&q=80`

export const MUSIC_ART = IMG("photo-1565502233254-3d22afd146eb")

export const COLORS = [
  "#F7953B",
  "#2DB39A",
  "#5865F2",
  "#8B5CF6",
  "#1F6FF2",
  "#F4602D",
  "#E8467C",
  "#111111",
]

export const TEMPLATES: (Look & { name: string; desc: string })[] = [
  {
    name: "Alex",
    desc: "招聘与团队协调 · 安排面试，准备候选人材料",
    color: "#8B5CF6",
    shape: "drop",
    face: "dash",
  },
  {
    name: "Nova",
    desc: "数据与指标周报 · 每周自动汇总关键业务数据",
    color: "#1F6FF2",
    shape: "round",
    face: "dots",
  },
  {
    name: "Leo",
    desc: "客户与商务跟进 · 整理沟通记录并跟进联系人",
    color: "#2DB39A",
    shape: "blob",
    face: "dash",
  },
]

export const APP_SCOPES: Record<AppId, string> = {
  reminders: "待办事项、定时与位置提醒",
  calendar: "日程安排与空闲时段",
  health: "步数、活动与体征数据",
  photos: "照片与视频读取、回忆相册访问",
  home: "智能配件控制与家庭场景联动",
  music: "音乐播放与资料库访问",
  weather: "实时气温、逐小时预报与预警",
  notes: "记录灵感、草稿与速记备忘",
  mail: "重要邮件读取与草稿拟写",
  maps: "地点查找与通勤路线规划",
  gmail: "读写草稿、重要邮件读取",
  outlook: "读写邮件与日历行程",
  gcal: "读取日程、创建会议与空闲时段",
  "outlook-calendar": "Microsoft 365 日程与会议安排",
  didi: "呼叫网约车、接送机预约与电子行程单 (MCP)",
  amap: "高德地图路线规划、红绿灯路况与通勤预测 (MCP)",
  baidumap: "百度地图地点检索、周边商户与导航规划 (MCP)",
  luckin: "自动下单取餐、咖啡提货码与优惠卡券 (MCP)",
  mcdonalds: "到店取餐、随心配选单与早餐定时 (MCP)",
  slack: "读频道、发动态",
  linkedin: "找人、发消息",
  salesforce: "客户、联系人、商机",
  hex: "读仪表盘和用量",
  notion: "读写文档",
  ramp: "票据与报销",
  github: "读仓库、开 PR",
  cloudflare: "部署 Workers、读日志",
  booking: "搜索和预订住宿",
  uber: "叫车和预约行程",
}

export interface DeliverableFile {
  id: string
  name: string
  ext: "pdf" | "docx" | "xlsx" | "json" | "zip"
  size: string
  botName: string
  botColor: string
  time: string
  desc: string
}

export const SAMPLE_DELIVERABLES: DeliverableFile[] = [
  {
    id: "del-1",
    name: "今日晨间日程与收件箱简报.pdf",
    ext: "pdf",
    size: "420 KB",
    botName: "日程助理",
    botColor: "#F7953B",
    time: "今天 09:15",
    desc: "已梳理今日 4 项会议安排与 3 封高优先级邮件，包含冲突排期与建议",
  },
  {
    id: "del-2",
    name: "Q4 跨部门产品对齐会议纪要.docx",
    ext: "docx",
    size: "1.2 MB",
    botName: "日程助理",
    botColor: "#F7953B",
    time: "今天 10:30",
    desc: "参会人员对齐记录、冲突顺延决议与下一步跟进待办清单",
  },
  {
    id: "del-3",
    name: "pr-142-benchmark-report.json",
    ext: "json",
    size: "86 KB",
    botName: "代码审查",
    botColor: "#232326",
    time: "今天 10:28",
    desc: "128 项单元测试通过，UI 渲染帧耗时分析与火焰图性能数据",
  },
  {
    id: "del-4",
    name: "杭州西湖一日漫游与预算表.xlsx",
    ext: "xlsx",
    size: "310 KB",
    botName: "旅行管家",
    botColor: "#0EA5C6",
    time: "昨天 16:40",
    desc: "西湖路线打卡规划、酒店与交通费用拆解明细表",
  },
  {
    id: "del-5",
    name: "pally-workspace-backup.zip",
    ext: "zip",
    size: "4.8 MB",
    botName: "系统归档",
    botColor: "#8B5CF6",
    time: "昨天 03:00",
    desc: "工作区本地配置快照与离线缓存数据自动归档压缩包",
  },
]

export interface RuntimeResource {
  id: string
  category: "model" | "storage" | "app" | "compute"
  title: string
  sub: string
  status: string
  highlight?: boolean
}

export const SAMPLE_RESOURCES: RuntimeResource[] = [
  {
    id: "res-model",
    category: "model",
    title: "本地智能推理引擎",
    sub: "内置默认模型 · 128K 上下文 · 本地钥匙串加密",
    status: "正常运行",
    highlight: true,
  },
  {
    id: "res-storage",
    category: "storage",
    title: "本地工作区存储",
    sub: "~/Project/Pally/workspace · 142 MB 已用",
    status: "读写正常",
  },
  {
    id: "res-apps",
    category: "app",
    title: "已授权本地应用连接",
    sub: "邮件、日历、提醒事项、备忘录等已授权访问",
    status: "已授权",
    highlight: true,
  },
  {
    id: "res-compute",
    category: "compute",
    title: "任务队列与计算限制",
    sub: "单任务排队执行 (FIFO) · 高危行为前置策略拦截",
    status: "安全受控",
  },
]
