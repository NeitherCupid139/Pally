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

export const USER = {
  name: "Armand Segall",
  initials: "AS",
  email: "armand@northbeam.io",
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
  gmail: true,
  linkedin: true,
  salesforce: false,
  hex: true,
  slack: true,
  calendar: true,
  notion: false,
  ramp: true,
  github: true,
  cloudflare: true,
  booking: true,
  uber: true,
  health: true,
  music: true,
}

export const APP_USAGE: Record<AppId, string> = {
  gmail: "Sales Outbound, Inbox Manager, Expense Manager",
  linkedin: "Sales Outbound, Talent Scout",
  salesforce: "Sales Outbound",
  hex: "Sales Outbound, Account Manager",
  slack: "Chief",
  calendar: "Chief, Account Manager, Trip Planner",
  notion: "Chief",
  ramp: "Expense Manager, Chief",
  github: "Engineer",
  cloudflare: "Engineer",
  booking: "Trip Planner",
  uber: "Trip Planner",
  health: "Home, Chief",
  music: "Home, Chief",
}

export const SALES_STEPS: Omit<Step, "state">[] = [
  { label: "Pull accounts you own in Salesforce", detail: "38 accounts" },
  { label: "Check product usage in Hex", detail: "11 expanding" },
  { label: "Find champions on LinkedIn", detail: "24 contacts" },
  { label: "Learn your voice from sent mail", detail: "212 emails" },
  { label: "Draft email + LinkedIn sequences", detail: "11 sequences" },
]

export const SALES_DRAFTS: Draft[] = [
  {
    to: "Priya Raman",
    company: "Northwind Traders",
    channel: "email",
    subject: "Northwind's Hex seats doubled",
    body: "Hi Priya, noticed your analytics team went from 14 to 31 seats since August. When teams grow that fast the workspace limits usually start pinching. Open to 20 minutes next week to look at what the next tier unlocks?\n\nArmand",
  },
  {
    to: "Marcus Lee",
    company: "Globex",
    channel: "linkedin",
    body: "Marcus, saw Globex just opened the Austin office. Congrats. Happy to share how other ops teams handled the rollout once you are settled in.",
  },
  {
    to: "Dana Whitfield",
    company: "Initech",
    channel: "email",
    subject: "Quick idea for Initech's Q4 planning",
    body: "Hi Dana, your team ran 40% more dashboards this quarter than last. A few customers at your stage moved planning into shared notebooks and cut the Monday fire drill. Worth a look before Q4 kicks off?\n\nArmand",
  },
]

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

const IMG = (id: string) =>
  `https://images.unsplash.com/${id}?auto=format&fit=crop&w=720&q=80`

export const HOTELS: Hotel[] = [
  {
    id: "h1",
    name: "Kinmora Ryokan",
    area: "Gion",
    note: "3 min walk to Hanamikoji",
    rating: 4.9,
    reviews: "812",
    price: 368,
    image: IMG("photo-1785648887227-c6dc2117ce22"),
    tags: ["Private onsen", "Breakfast", "Garden view"],
    address: "570-2 Gionmachi Minamigawa, Higashiyama, Kyoto",
    room: "Garden suite · tatami + king",
    pin: [276, 76],
    pick: true,
  },
  {
    id: "h2",
    name: "The Kamo House",
    area: "Pontocho",
    note: "On the Kamo river",
    rating: 4.7,
    reviews: "1.2k",
    price: 312,
    image: IMG("photo-1739076184852-3efa0996e71a"),
    tags: ["River view", "Gym", "Late checkout"],
    address: "137 Pontocho, Nakagyo, Kyoto",
    room: "River king · floor 4",
    pin: [214, 116],
  },
  {
    id: "h3",
    name: "Higashiyama Forest",
    area: "Higashiyama",
    note: "Quiet, next to Kodai-ji",
    rating: 4.6,
    reviews: "530",
    price: 286,
    image: IMG("photo-1759604186357-ebe020f2f1bc"),
    tags: ["Spa", "Free bikes", "Quiet"],
    address: "526 Shimokawaracho, Higashiyama, Kyoto",
    room: "Forest double",
    pin: [326, 150],
  },
]

export const RIDE_OPTIONS: RideOption[] = [
  {
    id: "taxi",
    name: "Uber Taxi",
    desc: "JPN Taxi · fits 2 bags",
    price: "¥16,800",
    seats: 4,
  },
  {
    id: "van",
    name: "Premium Van",
    desc: "Alphard · meet & greet",
    price: "¥24,500",
    seats: 6,
  },
  {
    id: "black",
    name: "Uber Black",
    desc: "Lexus ES · quietest ride",
    price: "¥27,200",
    seats: 3,
  },
]

export const MUSIC_ART = IMG("photo-1565502233254-3d22afd146eb")

export const DEV_STEPS: Omit<Step, "state">[] = [
  { label: "Reproduce timeout on /api/checkout", detail: "p95 9.8s" },
  { label: "Trace the slow path in Workers logs", detail: "14 KV reads" },
  { label: "Batch reads and add an edge cache", detail: "3 files" },
  { label: "Run tests and a load test", detail: "148 passed" },
]

export const DEV_PR: Omit<Extract<Message, { kind: "pr" }>, "id"> = {
  kind: "pr",
  repo: "northbeam/storefront",
  number: 482,
  title: "Batch KV reads in checkout handler",
  branch: "bot/checkout-kv-batch",
  base: "main",
  status: "open",
  files: [
    {
      path: "src/checkout.ts",
      add: 38,
      del: 29,
      lines: [
        {
          t: "hunk",
          s: "@@ -41,9 +41,8 @@ export async function checkout(req, env)",
        },
        { t: "ctx", n: 41, s: "  const cart = await getCart(req, env)" },
        { t: "del", n: 42, s: "  const items = []" },
        { t: "del", n: 43, s: "  for (const id of cart.ids) {" },
        {
          t: "del",
          n: 44,
          s: "    items.push(await env.CATALOG.get(id, 'json'))",
        },
        { t: "del", n: 45, s: "  }" },
        { t: "add", n: 42, s: "  const items = await Promise.all(" },
        {
          t: "add",
          n: 43,
          s: "    cart.ids.map((id) => env.CATALOG.get(id, { type: 'json', cacheTtl: 60 })),",
        },
        { t: "add", n: 44, s: "  )" },
        { t: "ctx", n: 45, s: "  const total = priceCart(items, cart.coupon)" },
        { t: "ctx", n: 46, s: "  return json({ items, total })" },
      ],
    },
    {
      path: "src/lib/kv.ts",
      add: 31,
      del: 12,
      lines: [
        { t: "hunk", s: '@@ -8,6 +8,14 @@ import type { Env } from "../env"' },
        { t: "ctx", n: 8, s: "export const TTL = 60" },
        { t: "add", n: 9, s: "" },
        {
          t: "add",
          n: 10,
          s: "export async function getMany<T>(kv: KVNamespace, ids: string[]) {",
        },
        {
          t: "add",
          n: 11,
          s: "  const out = await Promise.all(ids.map((id) => kv.get<T>(id, 'json')))",
        },
        { t: "add", n: 12, s: "  return out.filter(Boolean) as T[]" },
        { t: "add", n: 13, s: "}" },
      ],
    },
    {
      path: "test/checkout.test.ts",
      add: 17,
      del: 0,
      lines: [
        { t: "hunk", s: "@@ -0,0 +1,17 @@" },
        {
          t: "add",
          n: 1,
          s: "it('reads the catalog once per cart', async () => {",
        },
        { t: "add", n: 2, s: "  const env = mockEnv({ items: 14 })" },
        { t: "add", n: 3, s: "  await checkout(req(cart14), env)" },
        { t: "add", n: 4, s: "  expect(env.CATALOG.calls).toBe(14)" },
        { t: "add", n: 5, s: "  expect(env.timeMs).toBeLessThan(500)" },
        { t: "add", n: 6, s: "})" },
      ],
    },
  ],
  checks: [
    { name: "Typecheck", detail: "tsc · 12s" },
    { name: "Unit tests", detail: "148 passed" },
    { name: "Load test", detail: "p95 9.8s → 412ms" },
    { name: "Preview deploy", detail: "storefront-pr-482.workers.dev" },
  ],
}

/** Wrangler-style output, one array per deploy stage (build, upload, rollout, live). */
export const DEPLOY_LOGS: string[][] = [
  [
    "$ wrangler deploy --env production",
    "Bundling src/index.ts",
    "Total Upload: 412.36 KiB / gzip: 88.14 KiB",
  ],
  ["Uploaded storefront-api (2.14 sec)", "Worker Startup Time: 9 ms"],
  ["Gradual deployment: 10% → 50% → 100%"],
  [
    "Deployed storefront-api triggers (0.41 sec)",
    "  https://api.northbeam.io/*",
    "Current Version ID: 7f3c9a1e-28d4-4c1b",
  ],
]

export const INITIAL_BOTS: Bot[] = [
  {
    id: "chief",
    name: "Chief",
    ...C.chief,
    pinned: true,
    status: "done",
    time: "Yesterday",
    messages: [
      {
        id: "c1",
        kind: "user",
        text: "Plan the Q4 team offsite. 14 people, first week of November, within two hours of SF. Budget around $10k.",
      },
      {
        id: "c2",
        kind: "bot",
        text: "Found 6 venues with availability and shortlisted 3. The Madrona in Healdsburg fits the budget and has a private dining room.",
      },
      {
        id: "c3",
        kind: "approval",
        title: "Book The Madrona?",
        body: "I will put the deposit on your Ramp card and hold 7 rooms.",
        details: [
          { label: "Dates", value: "Nov 4 – 6" },
          { label: "Rooms", value: "7 doubles" },
          { label: "Total", value: "$8,420" },
        ],
        footnote: "Charges Ramp card ending 4417",
        primary: "Book it",
        status: "approved",
      },
      {
        id: "c4",
        kind: "report",
        title: "Offsite booked",
        stats: [
          { label: "Invited", value: "14" },
          { label: "Nights", value: "2" },
          { label: "Under budget", value: "$1.6k" },
        ],
        rows: [
          { title: "The Madrona, Healdsburg", meta: "Confirmed" },
          { title: "Calendar invites", meta: "Sent to 14" },
          { title: "Dietary form", meta: "9 of 14 back" },
        ],
      },
      {
        id: "c5",
        kind: "bot",
        text: "booked the venue and sent the calendar invites. i'll chase the last 5 dietary forms on friday.",
      },
    ],
  },
  {
    id: "dev",
    name: "Engineer",
    ...C.dev,
    pinned: true,
    status: "working",
    time: "8:02",
    messages: [
      {
        id: "d1",
        kind: "user",
        text: "Checkout's been timing out for some customers since this morning. Find it, fix it, and ship it to Cloudflare once it's green.",
      },
      {
        id: "d2",
        kind: "bot",
        text: "On it. I'll open a PR when the fix is ready and wait for your OK before anything merges.",
        chips: [
          { app: "github", ok: true },
          { app: "cloudflare", ok: true },
          { app: "slack", ok: true },
        ],
      },
      {
        id: "d3",
        kind: "progress",
        title: "Fixing checkout timeouts",
        done: false,
        steps: DEV_STEPS.map((s, i) => ({
          ...s,
          state: i === 0 ? "done" : i === 1 ? "running" : "pending",
        })),
      },
    ],
  },
  {
    id: "trip",
    name: "Trip Planner",
    ...C.trip,
    pinned: true,
    status: "needs-you",
    time: "7:31",
    messages: [
      {
        id: "p1",
        kind: "user",
        text: "I'm in Kyoto Nov 14 – 17 for the design summit. Find me a hotel near Gion under $400 a night, and sort out getting there from the airport.",
      },
      {
        id: "p2",
        kind: "bot",
        text: "Compared 42 places near Gion against your past stays. These three fit: quiet, walkable, under budget. Kinmora is my pick, it has the private onsen you liked in Hakone.",
        chips: [
          { app: "booking", ok: true },
          { app: "calendar", ok: true },
          { app: "uber", ok: true },
        ],
      },
      {
        id: "p3",
        kind: "hotels",
        city: "Kyoto",
        dates: "Nov 14 – 17",
        nights: 3,
        guests: "1 guest",
        options: HOTELS,
        status: "choosing",
      },
    ],
  },
  {
    id: "sales",
    name: "Sales Outbound",
    ...C.sales,
    pinned: true,
    status: "needs-you",
    time: "7:48",
    messages: [
      {
        id: "s1",
        kind: "user",
        text: "Find the accounts I own that are showing expansion signals. Use Hex, Gmail, LinkedIn, and Salesforce. Draft email and LinkedIn sequences in my voice.",
      },
      { id: "s2", kind: "system", text: "Renamed to Sales Outbound" },
      {
        id: "s3",
        kind: "bot",
        text: "Checking what's connected. Hex, Gmail, and LinkedIn are already signed in. Salesforce isn't.",
        chips: [
          { app: "hex", ok: true },
          { app: "gmail", ok: true },
          { app: "linkedin", ok: true },
          { app: "salesforce", ok: false },
        ],
      },
      {
        id: "s4",
        kind: "computer",
        task: "Sign in to Salesforce so I can see the accounts you own.",
        status: "control",
      },
    ],
  },
  {
    id: "inbox",
    name: "Inbox Manager",
    ...C.inbox,
    pinned: true,
    status: "done",
    time: "4:48",
    unread: true,
    messages: [
      {
        id: "i1",
        kind: "bot",
        text: "morning. 47 new since last night. archived 31 newsletters and receipts, and drafted replies to the scheduling threads.",
      },
      {
        id: "i2",
        kind: "approval",
        title: "Send 4 replies?",
        body: "All four are scheduling confirmations. Nothing commits you to pricing or dates you have not already agreed to.",
        details: [
          { label: "Hooli", value: "Confirm Thu 2pm" },
          { label: "Soylent", value: "Move to next week" },
          { label: "+2 more", value: "Intro follow-ups" },
        ],
        footnote: "Sends from armand@northbeam.io",
        primary: "Send all",
        status: "approved",
      },
      {
        id: "i3",
        kind: "bot",
        text: "sent. inbox at zero, 5 drafts parked for you. they need your call on pricing.",
      },
    ],
  },
  {
    id: "account",
    name: "Account Manager",
    ...C.account,
    status: "done",
    time: "2:48",
    messages: [
      {
        id: "a1",
        kind: "user",
        text: "Get Vicky from Globex onto a QBR next week and prep notes for me.",
      },
      {
        id: "a2",
        kind: "progress",
        title: "Prepping the Globex QBR",
        done: true,
        duration: "41s",
        steps: [
          {
            label: "Find a slot on both calendars",
            detail: "Thu 2:00 PM",
            state: "done",
          },
          { label: "Pull usage from Hex", detail: "Seats −12%", state: "done" },
          { label: "Draft the QBR note", detail: "In drafts", state: "done" },
        ],
      },
      {
        id: "a3",
        kind: "bot",
        text: "invite's out to vicky. globex note is in your drafts. flagged that their seat count dropped 12% this quarter.",
      },
    ],
  },
  {
    id: "talent",
    name: "Talent Scout",
    ...C.talent,
    status: "done",
    time: "Yesterday",
    messages: [
      {
        id: "t1",
        kind: "user",
        text: "Find 3 staff design engineers in NYC who've shipped a design system.",
      },
      {
        id: "t2",
        kind: "report",
        title: "3 candidates shortlisted",
        stats: [
          { label: "Reviewed", value: "186" },
          { label: "Shortlisted", value: "3" },
          { label: "Intros", value: "3" },
        ],
        rows: [
          { title: "Helena Ortiz", meta: "Led Polaris rebuild" },
          { title: "Sam Achebe", meta: "Ex-Linear, DS lead" },
          { title: "June Park", meta: "Radix contributor" },
        ],
      },
      {
        id: "t3",
        kind: "bot",
        text: "3 intros drafted in your voice, held for review. helena's the strongest fit.",
      },
    ],
  },
  {
    id: "expense",
    name: "Expense Manager",
    ...C.expense,
    status: "done",
    time: "3:48",
    messages: [
      {
        id: "e1",
        kind: "bot",
        text: "pulled 9 receipts from gmail and ramp for the boston trip.",
      },
      {
        id: "e2",
        kind: "report",
        title: "Expense report filed",
        stats: [
          { label: "Total", value: "$1,284" },
          { label: "Receipts", value: "9" },
          { label: "Flags", value: "0" },
        ],
        rows: [
          { title: "Flights · Delta", meta: "$486.20" },
          { title: "Hotel · The Newbury", meta: "$612.00" },
          { title: "Meals + rides", meta: "$186.30" },
        ],
      },
      {
        id: "e3",
        kind: "bot",
        text: "report filed. 9 receipts, nothing out of policy. should hit your account by the 28th.",
      },
    ],
  },
  {
    id: "offsite",
    name: "Offsite crew",
    color: "#2DB39A",
    shape: "group",
    face: "dash",
    members: [
      { name: "Chief", ...C.chief },
      { name: "Account Manager", ...C.account },
      { name: "Sales Outbound", ...C.sales },
    ],
    status: "idle",
    time: "1:48",
    messages: [
      {
        id: "o1",
        kind: "system",
        text: "Chief, Account Manager, and Sales Outbound joined",
      },
      {
        id: "o2",
        kind: "bot",
        from: "chief",
        text: "venue's locked. agenda draft is in notion.",
      },
      {
        id: "o3",
        kind: "bot",
        from: "account",
        text: "heads up, the globex renewal call lands on nov 5. moving it to the 7th.",
      },
      {
        id: "o4",
        kind: "bot",
        from: "sales",
        text: "that leaves the pipeline. i'd spin up a review block on the 4th so nobody's chasing deals from the vineyard.",
      },
    ],
  },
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

export const TRANSCRIPTS: Record<string, string> = {
  sales: "Also add anyone who opened last month's webinar email.",
  chief: "Can you book a dinner spot for the first night too?",
}
