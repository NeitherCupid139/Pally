export type AppId = "gmail" | "linkedin" | "salesforce" | "hex" | "slack" | "calendar" | "notion" | "ramp" | "github" | "cloudflare" | "booking" | "uber" | "health" | "music"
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

export type Message = {
  id: string
  kind: "user"
  text: string
  attachment?: string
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
}

export interface Bot extends Look {
  id: string
  name: string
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
  icon?: "heart" | "note"
}> = {
  gmail: { name: "Gmail", bg: "#EA4335", fg: "#fff", glyph: "M" },
  linkedin: { name: "LinkedIn", bg: "#0A66C2", fg: "#fff", glyph: "in" },
  salesforce: { name: "Salesforce", bg: "#00A1E0", fg: "#fff", glyph: "sf" },
  hex: { name: "Hex", bg: "#2B2633", fg: "#F5B3E1", glyph: "H" },
  slack: { name: "Slack", bg: "#4A154B", fg: "#fff", glyph: "#" },
  calendar: { name: "Calendar", bg: "#1A73E8", fg: "#fff", glyph: "31" },
  notion: { name: "Notion", bg: "#191919", fg: "#fff", glyph: "N" },
  ramp: { name: "Ramp", bg: "#E4F222", fg: "#111", glyph: "R" },
  github: { name: "GitHub", bg: "#1F2328", fg: "#fff", glyph: "gh" },
  cloudflare: { name: "Cloudflare", bg: "#F38020", fg: "#fff", glyph: "cf" },
  booking: { name: "Booking.com", bg: "#003B95", fg: "#fff", glyph: "B." },
  uber: { name: "Uber", bg: "#000000", fg: "#fff", glyph: "U" },
  health: {
    name: "Apple Health",
    bg: "#FFFFFF",
    fg: "#FF2D55",
    glyph: "",
    icon: "heart",
  },
  music: {
    name: "Apple Music",
    bg: "linear-gradient(180deg,#FC5C7D,#FA233B)",
    fg: "#fff",
    glyph: "",
    icon: "note",
  },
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
  /** 外观：跟随系统 / 浅色 / 深色（走 `nsh` 的 `setColorScheme`）。 */
  appearance: "system" | "light" | "dark"
  /** 账户显示名（设置 → 账户可改；头像取它的 1–2 个字）。 */
  userName: string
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
  userName: USER.name,
}

export const INITIAL_CONNECTIONS: Record<AppId, boolean> = {
  gmail: false,
  linkedin: false,
  salesforce: false,
  hex: false,
  slack: false,
  calendar: false,
  notion: false,
  ramp: false,
  github: false,
  cloudflare: false,
  booking: false,
  uber: false,
  health: false,
  music: false,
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
    name: "招聘协调员",
    desc: "安排面试，给候选人发准备材料",
    color: "#8B5CF6",
    shape: "drop",
    face: "dash",
  },
  {
    name: "指标周报",
    desc: "每周一汇总上周 Hex 的数据",
    color: "#1F6FF2",
    shape: "round",
    face: "dots",
  },
  {
    name: "客户跟进",
    desc: "跟进我这周见过的每个人",
    color: "#2DB39A",
    shape: "blob",
    face: "dash",
  },
]

export const APP_SCOPES: Record<AppId, string> = {
  gmail: "读写草稿、经你确认后发送",
  calendar: "找空闲时段、创建日程",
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
  health: "活动、睡眠与圆环",
  music: "正在播放与播放控制",
}
