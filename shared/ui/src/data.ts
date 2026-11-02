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
  health: false,
  photos: false,
  home: false,
  music: false,
  weather: false,
  notes: false,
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

/** 引导页的头像装饰素材（只是外观，不是任何真实/演示 Bot）。 */
export const ONBOARDING_LOOKS: (Look & { id: string; name: string })[] = [
  { id: "chief", name: "主管", ...C.chief },
  { id: "sales", name: "销售外呼", ...C.sales },
  { id: "talent", name: "寻才", ...C.talent },
  { id: "inbox", name: "收件箱管家", ...C.inbox },
  { id: "account", name: "客户经理", ...C.account },
  { id: "expense", name: "报销管家", ...C.expense },
]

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
