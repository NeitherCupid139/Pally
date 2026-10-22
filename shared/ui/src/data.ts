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
  name: "You",
  initials: "You",
  email: "local",
}

export const MAX_PINS = 9

export interface Prefs {
  enterToSend: boolean
  sounds: boolean
  notifyNeeds: boolean
  notifyDone: boolean
  digest: "off" | "8am" | "6pm"
  quietHours: boolean
  approvalEmail: "always" | "new" | "never"
  spendLimit: "0" | "100" | "500"
  autoSignIn: boolean
  undoWindow: "off" | "30s" | "10m"
}

export const DEFAULT_PREFS: Prefs = {
  enterToSend: true,
  sounds: true,
  notifyNeeds: true,
  notifyDone: true,
  digest: "8am",
  quietHours: false,
  approvalEmail: "always",
  spendLimit: "0",
  autoSignIn: false,
  undoWindow: "10m",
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
  { id: "chief", name: "Chief", ...C.chief },
  { id: "sales", name: "Sales Outbound", ...C.sales },
  { id: "talent", name: "Talent Scout", ...C.talent },
  { id: "inbox", name: "Inbox Manager", ...C.inbox },
  { id: "account", name: "Account Manager", ...C.account },
  { id: "expense", name: "Expense Manager", ...C.expense },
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
    name: "Recruiting Coordinator",
    desc: "Schedule interviews and send candidates prep notes",
    color: "#8B5CF6",
    shape: "drop",
    face: "dash",
  },
  {
    name: "Metrics Digest",
    desc: "Every Monday, summarize last week’s numbers from Hex",
    color: "#1F6FF2",
    shape: "round",
    face: "dots",
  },
  {
    name: "Customer Follow-ups",
    desc: "Follow up with anyone I met this week",
    color: "#2DB39A",
    shape: "blob",
    face: "dash",
  },
]

export const APP_SCOPES: Record<AppId, string> = {
  gmail: "Read, draft, send with your OK",
  calendar: "Find time, create events",
  slack: "Read channels, post updates",
  linkedin: "Find people, send notes",
  salesforce: "Accounts, contacts, deals",
  hex: "Read dashboards and usage",
  notion: "Read and write docs",
  ramp: "Receipts and expenses",
  github: "Read repos, open PRs",
  cloudflare: "Deploy Workers, read logs",
  booking: "Search and book stays",
  uber: "Request and schedule rides",
  health: "Activity, sleep, and rings",
  music: "Now playing and playback",
}
