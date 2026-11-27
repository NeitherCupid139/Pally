// 宿主桥（P0.9 联调）—— 模块与 `pally` CLI 之间唯一的通道。
//
// 架构分工（ARCHITECTURE §2.3）：模块**不直接**连 CLI 的 IPC（宿主 grant
// 不含 loopback 网络）；数据由宿主原生代码取来，经 NSH 原生组件桥递进来。
//
//   宿主 → 模块：`emit("snapshot", …)`（数据快照）与 `emit("heartbeat", …)`（存活心跳）。
//   模块 → 宿主：`ref.command("createTask" | "decideApproval", args)`。
//
// 审批的**决定**由应用内 Kit 审批弹窗采集（2026-11-11 人工指示），模块只把
// 「批准 / 拒绝 + 二次认证」作为意图转发给宿主；风险分级、放行与状态转移
// 仍由 CLI 独断。未注册组件的宿主（含无宿主的预览环境）里，桥是空视图、
// 命令是 no-op，不影响渲染。

import { announce, computed, nativeComponent, signal, untracked } from "nsh"
import { A2UIProtocolError, isRecord, validateRendererEvent, type RendererToAgentEnvelope } from "./a2ui/protocol"
import { a2uiStore, reportA2UIProtocolError } from "./a2ui/store"
import type { Bot } from "./data"
import type { ImProviderId, ImStatus } from "./im-providers"

/** 任务最近一步活动（CLI `task/list` 对活动态任务回填；终态任务没有）。
 *  只含结构化事实，文案由 `Chat.tsx` 的 `workingStatusLabel` 映射。 */
export interface TaskActivity {
  /** `tool_started` / `tool_finished` / `approval_requested`。 */
  kind: string
  tool?: string | null
  ok?: boolean | null
  seq: number
  at: number
}

/** CLI `task.list` 的行（契约 v2，来自 apps/cli/src/api）。 */
export interface LiveTask {
  id: string
  title: string
  state: string
  needs_human: boolean
  created_at?: number
  updated_at: number
  last_error?: string | null
  result?: string | null
  /** 最近一步活动（工具调用 / 审批闸门）；终态任务没有。 */
  activity?: TaskActivity | null
}

/** `GET /v1/task/inbox`（API v3）：CLI 固定标题、截短 ID 与恢复资格。 */
export interface LiveTaskInboxItem {
  run_id: string
  task_id: string
  step_id?: string | null
  title: string
  status: string
  can_resume: boolean
}

/** 显式续跑的宿主回执；资格始终由 CLI 判定。 */
export interface TaskResumeResult {
  id: string
  ok: boolean
  pending?: boolean
  error?: string
}
export const taskResumeResult = signal<TaskResumeResult | null>(null)
export function resumeTask(taskId: string) {
  taskResumeResult.set({ id: taskId, ok: false, pending: true })
  bridgeCommand("resumeTask", { taskId })
}

/** CLI `approval.list` 的行（契约 v1）。 */
export interface LiveApproval {
  id: string
  task_id: string
  action: string
  resource: string
  risk: string
  requires_second_factor: boolean
  expires_at: number
  /** 参数哈希（CLI 计算；弹窗原样展示，模块不重算）。 */
  normalized_parameters_hash?: string
}

/** 一次审批决定的结果（宿主 `approvalDecision` 事件回填）。 */
export interface ApprovalDecision {
  id: string
  approved: boolean
  ok: boolean
  error?: string
}
export const approvalDecision = signal<ApprovalDecision | null>(null)

/** 提交一次审批决定（应用内 Kit 弹窗的「批准 / 拒绝」）；结果经
 *  `approvalDecision` 回来。风险与放行仍由 CLI 判定。 */
export function decideApproval(id: string, approved: boolean, secondFactor?: string) {
  approvalDecision.set(null)
  bridgeCommand("decideApproval", { id, approved, secondFactor })
}

/** CLI `/v1/ask/pending` 的行：ask_user（Pally Kit，ADR-0047）的一条待答问题。 */
export interface LiveAsk {
  request_id: string
  task_id?: string | null
  created_at?: number
  /** 问题载荷：{kind:"selector"|"input", question, choices?, allow_multiple?}。 */
  ui: {
    kind?: string
    question?: string
    choices?: string[]
    allow_multiple?: boolean
    [k: string]: unknown
  }
}
export const liveAsks = signal<LiveAsk[]>([])

/** 提交一条 ask_user 应答（selector 带 values，input 带 text）。 */
export function answerAsk(requestId: string, values?: string[], text?: string) {
  bridgeCommand("askAnswer", { requestId, values, text })
}

/** CLI `federation/peers` 的对端行（契约 v1，P2.1）。 */
export interface LiveFedPeer {
  device_id: string
  public_key_b64: string
  revoked_at?: number | null
  enc_key_b64?: string | null
}

/** CLI `federation/peers` 的持续规则行（契约 v1，P2.5）。 */
export interface LiveFedRule {
  id: string
  peer: string
  mode: string
  expires_at: number
  revoked_at?: number | null
}

/** CLI `federation/inbox` 的行（契约 v1，P2.4 跨 Bot 共享信封）。 */
export interface LiveFedEnvelope {
  message_id: string
  sender: string
  received_at: number
  expires_at: number
  fields: Record<string, unknown>
  read?: boolean
}

/** CLI `suggest.list` 的行（契约 v1，P1.4 主动服务建议）。 */
export interface LiveSuggestion {
  id: string
  source: string
  title: string
  detail: string
  risk: string
  reason: string
  status: string
  created_at: number
}

/** 宿主推送的最新快照；空数组 = 没有数据（CLI 没跑或没任务）。 */
export const liveTasks = signal<LiveTask[]>([])
/** 只接受 task.inbox 的脱敏内容；端点不可用时保持为空，不回退到 task/list。 */
export const liveTaskInbox = signal<LiveTaskInboxItem[]>([])
export const liveApprovals = signal<LiveApproval[]>([])
export const liveSuggestions = signal<LiveSuggestion[]>([])
/** 联邦收件箱（P2.4）：跨 Bot 共享信封（字段按不可信输入展示）。 */
export const liveFedInbox = signal<LiveFedEnvelope[]>([])
/** 已登记对端（P2.1）。 */
export const liveFedPeers = signal<LiveFedPeer[]>([])
/** 持续共享规则（P2.5）。 */
export const liveFedRules = signal<LiveFedRule[]>([])
/** CLI 的展示策略开关（P1.5）：同 source 的建议是否合并为摘要卡。 */
export const suggestionsMergeDigest = signal(false)
/** 真实连接器状态（Apple Mail / Calendar / Reminders），来自 CLI `GET /v1/connectors`。 */
export const liveConnectors = signal<Record<string, boolean>>({})
/** 最近一次连接/断开失败的原因；成功或再次操作时清空。 */
export const connectorError = signal<string | null>(null)
// 设备码授权（CLI 的 `auth: "oauth"`）在当前界面里已无入口：设置里的第三方
// 邮箱改走浏览器授权（点「允许」即完成）。CLI 侧那条路保留给旧壳，模块不再
// 持有 `user_code` / `device_code` 的中间状态。
/** 正在等浏览器授权的连接器 id（点「授权」后到宿主的连接结果回来之前）。 */
export const connectorPending = signal<string | null>(null)

/** 浏览器授权码流程（点击即授权，不需要邮箱与授权码）。 */
export function connectConnectorViaBrowser(id: string) {
  connectorError.set(null)
  connectorPending.set(id)
  bridgeCommand("connectorConnect", { id, auth: "oauth-browser" })
}

/** 宿主桥是否已连上（收到过快照或心跳）。 */
export const bridgeOnline = signal(false)
/** 最近一次收到快照或心跳的时刻（`Date.now()`）；0 = 从未收到。 */
export const lastSnapshotAt = signal(0)

/** 账户登录态（`GET /v1/account/session`；token 从不下发到模块）。 */
export interface LiveAccount {
  authenticated: boolean
  email?: string
  name?: string
  image?: string | null
  user_id?: string
  expires_at?: string
  base?: string
}

export const liveAccount = signal<LiveAccount | null>(null)
/** 登录流程在途（已打开浏览器，等授权回调）。 */
export const accountLoginPending = signal(false)
/** 登录失败原因（未配置 / 回调超时 / 用户取消）。 */
export const accountError = signal<string | null>(null)
/** 本次登录的授权页地址：浏览器没弹出来 / 被关掉时由用户手动重开。 */
export interface AccountLoginPrompt {
  uri: string
  expiresIn: number
}
export const accountLoginPrompt = signal<AccountLoginPrompt | null>(null)
let loginTimer = 0
const clearLoginTimer = () => {
  clearTimeout(loginTimer)
  loginTimer = 0
}

/** 发起直连 OAuth 登录：宿主打开 provider 授权页，授权完成后 CLI 收到回调。 */
export function accountLogin(provider: string) {
  clearLoginTimer()
  accountLoginPending.set(true)
  accountLoginPrompt.set(null)
  accountError.set(null)
  bridgeCommand("accountLogin", { provider })
}

/** 重新打开浏览器（浏览器被关掉 / 没自动弹出时由宿主再打开一次）。 */
export function accountReopenLogin() {
  if (!accountLoginPrompt()) return
  accountError.set(null)
  bridgeCommand("accountReopenLogin")
}

/** 取消这次登录：中止 CLI 的后台轮询，并清掉本地在途状态。 */
export function accountLoginCancel() {
  clearLoginTimer()
  bridgeCommand("accountLoginCancel")
  accountLoginPending.set(false)
  accountLoginPrompt.set(null)
  accountError.set(null)
}

export function accountLogout() {
  clearLoginTimer()
  accountLoginPrompt.set(null)
  bridgeCommand("accountLogout")
}

/** 「现在」的心跳（每 2s 推进一次）。
 *
 * 为什么需要：`bridgeStatus` 是**基于时间**的判定（8s 没快照或心跳 = 掉线），
 * 而 `Date.now()` 本身不是响应式依赖——只靠它的话，computed 只在别的信号
 * 变化时重算，状态会冻在某一刻（实测：首次快照时 `lastSnapshotAt` 尚未写入，
 * 判定为 offline 后再不更新，横幅永远挂着）。
 * 心跳在**第一次收到快照时**才启动：无宿主环境（画廊/预览/headless 测试）
 * 不会留下定时器。 */
/** 2s 一跳的桥时钟：给需要「随时间自己走」的派生值挂依赖（如日程「现在」线）。 */
export const nowTick = signal(Date.now())
let tickerStarted = false
function ensureClock() {
  if (tickerStarted) return
  tickerStarted = true
  // 心跳正常时 bridgeStatus 的值一直是在线，无条件推进时钟只会每 2s 白推一次
  // 信号、让所有订阅者重算。只在「上次快照已经旧了」时才推进——离线判定窗口
  // 是 8s，4s 之后才开始走依旧能在 8s 整点翻到 offline，不漏判。
  setInterval(() => {
    if (Date.now() - lastSnapshotAt() > 4000) nowTick.set(Date.now())
  }, 2000)
}

/**
 * 桥在线状态（三态，供全局横幅用）：
 * - `"online"`：最近 8s 内收到过快照或宿主心跳（宿主轮询 2s 一拍、退避上限 10s）。
 * - `"offline"`：**曾经在线**但快照/心跳停了——CLI 退出 / 宿主轮询失败。
 * - `"none"`：从未收到过快照（无宿主环境如画廊 / 预览）——不打扰用户。
 */
export const bridgeStatus = computed<"online" | "offline" | "none">(() => {
  if (!bridgeOnline()) return "none"
  // 读 `nowTick()` 与 `lastSnapshotAt()`：两者都是信号，快照/心跳到达或时间
  // 推进都会让状态重算（否则横幅会冻在首次判定的结果上）。
  return nowTick() - lastSnapshotAt() < 8000 ? "online" : "offline"
})

/** 快照或心跳都算「桥还活着」；先记时刻再置在线（见下）。
 *  心跳每 2s 一拍且值必变——距上次记时还新鲜就跳过 set，免得每拍都推一次
 *  bridgeStatus 重算（在线判定窗口 8s，4s 内的新鲜值不动不漏判）。 */
let nativeBridgeSeen = false
let mockBridgeHandler: ((name: string, args?: unknown) => boolean) | null = null
let mockBridgeDeactivate: (() => void) | null = null

/** UI 开发预览模式（`nsh run ui`）注册本地 mock 桥；一旦真实宿主桥发出快照或心跳即自动让位。 */
export function registerMockBridge(
  handler: ((name: string, args?: unknown) => boolean) | null,
  onDeactivate?: (() => void) | null,
) {
  if (nativeBridgeSeen && handler) {
    onDeactivate?.()
    return
  }
  mockBridgeHandler = handler
  mockBridgeDeactivate = onDeactivate ?? null
}

export function nativeBridgeActive(): boolean {
  return nativeBridgeSeen
}

export function markBridgeAlive() {
  const now = Date.now()
  if (now - lastSnapshotAt() > 4000) lastSnapshotAt.set(now)
  ensureClock()
  if (!bridgeOnline()) bridgeOnline.set(true)
}

function markNativeBridgeAlive() {
  if (!nativeBridgeSeen) {
    nativeBridgeSeen = true
    mockBridgeHandler = null
    const deactivate = mockBridgeDeactivate
    mockBridgeDeactivate = null
    deactivate?.()
  }
  markBridgeAlive()
}

// ---------- Apple Mail 真实连接数据 ----------

export interface LiveMailSummary {
  id: string
  sender: string
  subject: string
  date: string
  unread: boolean
}

export const liveMailUnreadCount = signal<number | null>(null)
export const liveMails = signal<LiveMailSummary[]>([])


// ---------- Apple Reminders 真实连接数据 ----------

export interface LiveReminderItem {
  id: string
  title: string
  due?: string | null
  priority: number
  list: string
  completed: boolean
}

export const liveReminders = signal<LiveReminderItem[]>([])

// ---------- Apple Calendar 真实连接数据 ----------

export interface LiveCalendarEvent {
  id: string
  title: string
  start: string
  end: string
  location?: string | null
  calendar: string
}

export const liveCalendarEvents = signal<LiveCalendarEvent[]>([])

// ---------- 本机资源（右侧工作台的「交付文件」区块；取代本地示例） ----------

/** `GET /v1/resources` 的形状（只读事实；不含密钥——有没有 Key 走 `secret/status`）。 */
export interface LiveResources {
  model: { provider: string; model: string; base_url: string | null; offline: boolean }
  plugins: { id: string; version: string; requires: string[]; provides: string[]; hooks: string[]; disabled: boolean }[]
  tools: { name: string; declared_risk: string; retryable: boolean }[]
  storage: {
    data_dir: string
    /** 工作区绝对路径：宿主侧 `previewArtifact` 用它做路径校验（模块不读）。 */
    work_dir: string
    db_bytes: number | null
    retention_days: number
  }
  relay: string | null
}

export const liveResources = signal<LiveResources | null>(null)

/** `GET /v1/deliverables` 的一行（最近任务交付的文件；不含过程脚本）。 */
export interface LiveDeliverable {
  /** 绝对路径（CLI 已 canonicalize）。 */
  path: string
  name: string
  /** 相对工作区的父目录；根下为空串。 */
  dir: string
  bytes: number
  task_id: string
  task_title: string
  created_at: number
}

/** null = 还没有宿主 / 端点失败；[] = 确实没有交付文件。 */
export const liveDeliverables = signal<LiveDeliverable[] | null>(null)
/** CLI `GET /v1/deliverables` 的 `dev_servers` 段：任务起的本机预览服务
 *  （`pally` 在任务里跑起 dev server 时登记；url 是 loopback 地址）。 */
export interface LiveDevServer {
  /** 本机预览地址（是否放行由宿主校验，模块只转发）。 */
  url: string
  task_id: string
  task_title: string
  created_at: number
}

/** null = 还没有宿主 / 端点失败；[] = 确实没有开发预览服务。 */
export const liveDevServers = signal<LiveDevServer[] | null>(null)

// ---------- 模型配置一键导入（P0.13）----------

/** `model.import.scan` 的一行（不含密钥）。 */
export interface ModelImportCandidate {
  id: string
  source: string
  provider: string
  api: string
  base_url: string
  model: string
  model_label?: string | null
  /** 来源配置里迁来的真实上下文窗口；缺省 = 来源没给。 */
  context_window?: number | null
  has_key: boolean
}

export const modelImports = signal<ModelImportCandidate[]>([])
export const modelImportState = signal<{
  busy: boolean
  appliedId: string | null
  error: string | null
}>({ busy: false, appliedId: null, error: null })

/** `GET /v1/model/profiles` 的返回：全局默认 + 各助理可指派的模型。均不含密钥。 */
export interface ModelProfilesData {
  default: { provider: string; id: string; base_url: string | null }
  profiles: {
    id: string
    provider: string
    model: string
    base_url: string | null
    label: string | null
    /** 导入时迁来的真实上下文窗口；null = 未知。 */
    context_window?: number | null
    created_at: number
  }[]
}

/** 全局默认模型 + 已导入的模型清单（宿主桥异步拉取后回填）。 */
export const modelProfiles = signal<ModelProfilesData | null>(null)

export function requestModelProfiles() {
  bridgeCommand("modelProfiles")
}

export function requestModelImportScan() {
  bridgeCommand("modelImportScan")
}

/** 应用一条导入。`setDefault` 缺省 true = 同时切全局默认（引导流程原行为）；
 *  false 只建档不动全局——单个助理在卡片里导入自己的模型用。 */
export function applyModelImport(id: string, setDefault = true) {
  modelImportState.set({ busy: true, appliedId: null, error: null })
  bridgeCommand("modelImportApply", { id, setDefault })
}

/** `GET /v1/usage/daily` 的一行：一个本地自然日的聚合（没有调用的日子缺席）。 */
export interface UsageDailyRow {
  date: string
  calls: number
  tokens: number
  cost_usd: number
}

/** 宿主桥按需拉回的按天用量（灵动岛上下文）。`botId` 供消费方核对归属
 *  ——切了助理之后回来的旧数据要靠它识别并丢弃（纪律同 traceEvents）。 */
export interface UsageDailyData {
  days: number
  bot: string | null
  daily: UsageDailyRow[]
  /** 当前上下文占用（v1 加法）：最近一次调用的 prompt 侧 token 与最近 12 次
   *  走势（旧 → 新）；没有调用记录 = null。 */
  context: UsageContextData | null
}

/** 上下文五分类占用（单位：token，已按真实总 prompt token 归一）。 */
export interface ContextBreakdown {
  sys: number
  tools: number
  files: number
  chat: number
  mem: number
}

export interface UsageContextData {
  tokens: number
  model: string
  /** 该次调用的模型真实上下文窗口（token）；老记录 / 未知 = null。 */
  window?: number | null
  updated_at: number
  recent: number[]
  /** 五分类真实占用（系统 / 工具 / 文件 / 对话 / 记忆）；老记录 = null。 */
  breakdown?: ContextBreakdown | null
}

/** `POST /v1/chat/compact` 返回结果。 */
export interface CompactContextOutcome {
  bot_id: string
  compacted: boolean
  message: string
  compacted_messages: number
  kept_messages: number
  before_tokens: number
  after_tokens: number
  saved_tokens: number
  context: UsageContextData | null
}

export const usageDaily = signal<(UsageDailyData & { botId: string }) | null>(null)

/** 请求某助理最近 N 天的按天用量（宿主桥异步拉取，`usageDaily` 收到即填充）。 */
export function requestUsageDaily(botId: string, days = 105) {
  bridgeCommand("usageDaily", { botId, days })
}

/** 账户菜单用量（全部助理），与当前会话的助理级上下文信号分开存放。 */
export const accountUsageDaily = signal<UsageDailyData | null>(null)
export const accountUsageStatus = signal<"idle" | "loading" | "ready" | "error">("idle")
export function requestAccountUsageDaily(days = 30) {
  accountUsageStatus.set("loading")
  bridgeCommand("usageDaily", { botId: "", days })
}

// ---------- 助理 Soul（P1.26）----------

/** 最近一次 Soul 读写的结果（`soulResult` 事件）。`content` 仅 soulGet 成功时
 *  有值；`botId` 供消费方核对归属（切了助理后回来的旧包要靠它丢弃）。 */
export interface SoulResult {
  ok: boolean
  botId: string
  content?: string | null
  error?: string
}

export const soulResult = signal<SoulResult | null>(null)

/** 拉取某助理的 Soul 全文（编辑器打开时用；模型的 soul_note 追加只落在 CLI，
 *  UI 的本地镜像会过期，必须现取）。 */
export function requestSoul(botId: string) {
  bridgeCommand("soulGet", { botId })
}

/** 保存某助理的 Soul 全文（空串 = 清空，回到无人格底稿）。 */
export function saveSoul(botId: string, content: string) {
  bridgeCommand("soulSet", { botId, content })
}

// ---------- 浏览器观察面（ADR-0027）----------

/** CLI 观察面的一个活跃浏览器会话（`GET /v1/browser/sessions` 的行）。
 *  帧字节不过桥：`frame_path` 是 CLI 落盘的绝对路径，`<Image>` 直接吃路径
 *  （每帧新文件名，换名即破缓存）。 */
export interface BrowserSessionView {
  name: string
  url: string
  frame_path: string
  frame_rev: number
  updated_at: number
}

/** 活跃浏览器会话（宿主 1s 轮询 CLI、变化才推，空转时 3s 一拍）。 */
export const browserSessions = signal<BrowserSessionView[]>([])

/** 画中画浮窗被关掉（用户点 X 或会话消失宿主自动收）：收到即记「手动关」。 */
export const browserPipClosed = signal<string | null>(null)

/** 画中画意图：把「此刻想要哪几个会话」全量发给宿主（宿主 diff 现开浮窗）。
 *  面板开着且停在本机页 = 空数组 = 全收起。 */
export function sendBrowserPip(want: { name: string; label: string }[]) {
  bridgeCommand("browserPip", { sessions: want })
}

export type CollaborationMethod =
  | "collaboration.groups.list" | "collaboration.groups.create" | "collaboration.groups.get"
  | "collaboration.groups.messages.list" | "collaboration.groups.messages.send"
  | "collaboration.assignments.list" | "collaboration.assignments.create"
  | "collaboration.assignments.accept" | "collaboration.assignments.decline"
  | "collaboration.assignments.delegate" | "collaboration.assignments.cancel"
  | "collaboration.context.preview" | "collaboration.events.list"

export interface CollaborationGroup {
  id: string; title: string; ownerUserId: string; revision: number
  members: { id: string; name: string; actorType: "user" | "assistant"; role: "owner" | "coordinator" | "member" | "observer"; status: string }[]
  messages: { id: string; senderId: string; senderName: string; senderType: "user" | "assistant"; body: string; createdAt: number | string; attachments: { id: string; name: string }[] }[]
  tasks: { id: string; runId: string; taskId?: string | null; title: string; createdBy: string; assignedTo: string; assignedToId?: string; status: string; canCancel: boolean; canResume: boolean; contextAccess: "active" | "revoked" | "limited"; contextExpiresAt?: number | string | null; contextBundleId?: string }[]
}

export interface CollaborationEvent {
  sequence: number; group_id: string; type: string; payload: Record<string, unknown>; created_at: number
}

export interface CollaborationGroupsResponse {
  groups: CollaborationGroup[]
  assistants: { id: string; name: string }[]
  currentUserId: string
}

export interface CollaborationContextPreview {
  previewId: string
  recipientAgentId: string
  items: { kind: "message" | "attachment"; id: string; label: string; safeExcerpt?: string; mimeType?: string; access: "read_only" }[]
  requestedActions: string[]
  effectiveActions: string[]
  deniedActions: string[]
  accessMode: "read_only" | "scoped"
  previewExpiresAt: number
  accessTtlMaxSeconds: number
  state: "preview_only"
}

export interface CollaborationCancelResult {
  assignmentId: string
  status: string
  runId?: string
  runStatus?: string
}

export interface CollaborationAssignmentResult {
  assignmentId: string
  status: string
  contextBundleId?: string
  bundleExpiresAt?: number
  runId?: string | null
  runStatus?: string
}

export type CollaborationErrorCode = "preview_stale" | "network_failure" | "invalid_method" | "invalid_collaboration_request" | "forbidden" | "not_found" | "conflict" | "internal"
export interface CollaborationRequestError extends Error {
  code: CollaborationErrorCode | string
  retryable: boolean
}

export const collaborationEvent = signal<CollaborationEvent | null>(null)
export const collaborationEventSequence = signal(0)
const pendingCollaboration = new Map<string, { resolve: (data: unknown) => void; reject: (error: CollaborationRequestError) => void; timer: ReturnType<typeof setTimeout> }>()

function collaborationError(message: string, code: string, retryable: boolean): CollaborationRequestError {
  return Object.assign(new Error(message), { code, retryable })
}

function requestId() {
  return globalThis.crypto?.randomUUID?.() ?? `collab-${Date.now()}-${Math.random().toString(36).slice(2)}`
}
export const createBridgeRequestId = requestId

/** 供 mock 桥（`nsh run ui`）回填协作请求结果。 */
export function settleCollaborationResult(result: {
  requestId?: string
  ok?: boolean
  data?: unknown
  code?: string
  retryable?: boolean
  error?: string
}) {
  if (!result.requestId) return
  const pending = pendingCollaboration.get(result.requestId)
  if (!pending) return
  clearTimeout(pending.timer)
  pendingCollaboration.delete(result.requestId)
  if (result.ok) pending.resolve(result.data)
  else pending.reject(collaborationError(result.error || "协作请求失败", result.code || "network_failure", result.retryable === true))
}

/** 桥接到宿主的 typed collaboration method；webview 不直连 loopback HTTP。 */
function callCollaboration<T = unknown>(method: CollaborationMethod, args: Record<string, unknown> = {}): Promise<T> {
  const id = requestId()
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      pendingCollaboration.delete(id)
      reject(collaborationError("协作请求超时；若要重试写操作，请沿用原幂等键。", "network_failure", true))
    }, 20_000)
    pendingCollaboration.set(id, { resolve: (value) => resolve(value as T), reject, timer })
    bridgeCommand(method, { ...args, requestId: id })
  })
}

let collaborationCatchup: Promise<void> | null = null
let collaborationCatchupTarget = 0

function applyCollaborationEvent(event: CollaborationEvent, fromBackfill = false) {
  const current = collaborationEventSequence()
  if (!Number.isSafeInteger(event.sequence) || event.sequence <= current) return
  if (!fromBackfill && event.sequence > current + 1) {
    collaborationCatchupTarget = Math.max(collaborationCatchupTarget, event.sequence)
    if (!collaborationCatchup) {
      collaborationCatchup = (async () => {
        while (collaborationEventSequence() + 1 < collaborationCatchupTarget) {
          const before = collaborationEventSequence()
          const events = await callCollaboration<CollaborationEvent[]>("collaboration.events.list", { after: before, limit: 200 })
          if (!Array.isArray(events) || !events.length) return
          for (const item of events) applyCollaborationEvent(item, true)
          if (collaborationEventSequence() === before) return
        }
      })().catch(() => undefined).finally(() => {
        collaborationCatchup = null
        collaborationCatchupTarget = 0
      })
    }
    void collaborationCatchup.finally(() => applyCollaborationEvent(event, true))
    return
  }
  collaborationEventSequence.set(event.sequence)
  collaborationEvent.set(event)
}

export const collaboration = {
  groups: {
    list: () => callCollaboration<CollaborationGroupsResponse>("collaboration.groups.list"),
    get: (groupId: string) => callCollaboration<CollaborationGroup>("collaboration.groups.get", { groupId }),
    create: (input: { title: string; memberIds: string[]; idempotencyKey: string }) => callCollaboration<CollaborationGroup>("collaboration.groups.create", input),
    messages: {
      list: (groupId: string) => callCollaboration("collaboration.groups.messages.list", { groupId }),
      send: (groupId: string, body: string, idempotencyKey: string) => callCollaboration("collaboration.groups.messages.send", { groupId, body, attachmentIds: [], idempotencyKey }),
    },
  },
  assignments: {
    list: (groupId: string) => callCollaboration("collaboration.assignments.list", { groupId }),
    create: (input: { groupId: string; title: string; recipientAgentId: string; previewId: string; idempotencyKey: string }) => callCollaboration<CollaborationAssignmentResult>("collaboration.assignments.create", input),
    accept: (assignmentId: string, idempotencyKey: string) => callCollaboration("collaboration.assignments.accept", { assignmentId, idempotencyKey }),
    decline: (assignmentId: string, idempotencyKey: string) => callCollaboration("collaboration.assignments.decline", { assignmentId, idempotencyKey }),
    cancel: (input: { groupId: string; assignmentId: string; idempotencyKey: string }) => callCollaboration<CollaborationCancelResult>("collaboration.assignments.cancel", input),
    delegate: (input: { assignmentId: string; groupId: string; title: string; recipientAgentId: string; previewId: string; idempotencyKey: string }) => callCollaboration<CollaborationAssignmentResult>("collaboration.assignments.delegate", input),
  },
  context: {
    preview: (input: { groupId: string; recipientAgentId: string; messageIds: string[]; attachmentIds: string[]; requestedActions?: string[] }) => callCollaboration<CollaborationContextPreview>("collaboration.context.preview", input),
  },
  events: {
    list: (after: number, groupId?: string) => callCollaboration<CollaborationEvent[]>("collaboration.events.list", { after, groupId, limit: 200 }),
  },
}

/** 宿主桥拉回的任务详情（`task.show` 全量 + `audit.list` 事件）。 */
export interface TaskDetail {  task: LiveTask & { seq?: number; created_at?: number }
  events: {
    event_id: string
    seq: number
    created_at: number
    kind: string
    payload: unknown
  }[]
}

/** 当前查看的任务详情；null = 未打开 / 拉取中。 */
export const taskDetail = signal<TaskDetail | null>(null)
/** 详情请求在途标记（防重复点击；失败时置 null 并结束 in-flight）。 */
export const taskDetailLoading = signal(false)

/** 请求某个任务的详情（宿主桥异步拉取，`taskDetail` 收到即填充）。 */
export function requestTaskDetail(taskId: string) {
  taskDetailLoading.set(true)
  bridgeCommand("taskDetail", { taskId })
}

/** 取消一个本机任务。 */
export function cancelTask(taskId: string) {
  bridgeCommand("cancelTask", { taskId })
}

/** 清除会话的最近一次结果（详情页展示失败原因；成功静默）。 */
export const sessionClearResult = signal<{ taskId: string; ok: boolean; error: string | null } | null>(
  null,
)

/** 清除某个任务的对话 session（终态任务才可清；running 由 CLI 拒绝）。 */
export function clearTaskSession(taskId: string) {
  sessionClearResult.set(null)
  bridgeCommand("clearSession", { taskId })
}

/** 「共享给其他 Bot」最近一次结果（预览卡确认后由宿主桥回填；null = 无在途）。
 *  `skipped_fields` 是对端未授权而被跳过的字段——预览里写了但实际没发出去，
 *  必须如实展示（默认不分享，`ADR-0005`）。 */
export interface FedShareResult {
  ok: boolean
  error?: string | null
  results?: {
    peer: string
    sent_fields: string[]
    skipped_fields: { field: string; reason: string }[]
  }[]
  delivered?: string[]
}
export const fedShareResult = signal<FedShareResult | null>(null)

/** 发起共享（预览卡确认后调用）。结果经 `fedShareResult` 异步回填。 */
export function requestFedShare(
  peers: string[],
  fields: Record<string, unknown>,
  ttl: number,
) {
  fedShareResult.set(null)
  bridgeCommand("fedShare", { peers, fields, ttl })
}

// ---------- 设置页：MCP / 技能配置（宿主转 IPC，结果经 settingsResult 回）----------

/** `settingsResult` 事件载荷。`data` 随 op 不同（list → 数组；save/remove/toggle → 数组或 {ok}；test → {tools}）。 */
export interface SettingsResult {
  ok: boolean
  requestId: string
  data?: unknown
  error?: string
}

/** 设置页配置结果（按 requestId 索引；Settings 组件按自身发起的 id 消费）。 */
export const settingsResults = signal<Record<string, SettingsResult>>({})

export type SettingsOp =
  | "policy.status"
  | "policy.mode"
  | "billing.status"
  | "billing.status.refresh"
  | "usage.summary"
  | "notifications.settings"
  | "notifications.settings.save"
  | "schedules.list"
  | "schedules.save"
  | "schedules.delete"
  | "schedules.toggle"
  | "mcp.list"
  | "mcp.save"
  | "mcp.remove"
  | "mcp.test"
  | "browser.status"
  | "desktop.status"
  | "skills.list"
  | "skills.save"
  | "skills.remove"
  | "skills.toggle"
  | "agent.register"
  | "agent.workspace.get"
  | "agent.workspace.set"
  | "agent.workspace.pick"
  | "agent.workspace.files"
  | "memory.list"
  | "memory.create"
  | "memory.update"
  | "memory.delete"
  | "memory.migrate"
  | "chat.messages.delete"
  | "chat.context.compact"
  | "permissions.devices"
  | "permissions.device.revoke"
  | "permissions.rules"
  | "permissions.rule.revoke"
  | "device.pair.start"
  | "diagnostics.run"
  | "im.status"
  | "im.connect"
  | "im.disconnect"
  | "im.chats"
  | "im.messages"
  | "im.send"
  | "im.bind"
  | "im.scan.start"
  | "im.scan.poll"
  | "im.scan.verify"
  | "im.scan.cancel"

/** 当前全局审批模式（真源在 CLI `GET /v1/policy/mode`，默认 `allow_all`）。 */
export const liveApprovalMode = signal<ApprovalMode>("allow_all")

/** 从本机 CLI 同步当前审批模式。 */
export async function refreshApprovalMode(): Promise<ApprovalMode> {
  const res = await settingsCall("policy.status")
  const mode = (res.data as { mode?: unknown } | undefined)?.mode
  if (res.ok && (mode === "ask" || mode === "allow_all")) {
    liveApprovalMode.set(mode)
    return mode
  }
  return liveApprovalMode()
}

/** 切换审批模式并持久化到本机 CLI（`POST /v1/policy/mode`）。 */
export async function setApprovalMode(mode: ApprovalMode): Promise<boolean> {
  const res = await settingsCall("policy.mode", { mode })
  if (!res.ok) return false
  const next = (res.data as { mode?: unknown } | undefined)?.mode
  liveApprovalMode.set(next === "ask" || next === "allow_all" ? next : mode)
  return true
}

/** `GET /v1/billing/status`：当前订阅档位与周额度剩余状态（底层隐藏 token pool 不对外暴露）。 */
export interface BillingStatusView {
  authenticated: boolean
  plan: "free" | "plus" | "pro" | "ultra" | string
  status: string
  /** 本周剩余额度百分比（0–100）；未登录本机离线模式为 null（不设限）。 */
  weekly_remaining_percent?: number | null
  /** 下一次周额度重置时间戳（epoch ms）。 */
  weekly_resets_at?: number | null
  daily_tasks_used: number
  daily_tasks_limit: number | null
}

/** `GET /v1/usage` 的一行：按 provider + model 聚合的用量与成本。 */
export interface UsageModelSummary {
  provider: string
  model: string
  calls: number
  input: number
  output: number
  cache_read: number
  cache_write: number
  total: number
  cost_usd: number
}

/** `GET /v1/usage?days=N` 响应体。 */
export interface UsageSummaryView {
  days: number
  models: UsageModelSummary[]
}

/** `GET /v1/schedules` 的单条定时任务。 */
export interface ScheduledTaskView {
  id: string
  title: string
  prompt: string
  bot_id: string | null
  cron_expr: string
  enabled: boolean
  next_run_at: number | null
  last_run_at: number | null
  last_task_id: string | null
  created_at: number
  updated_at: number
}

/** 与 CLI `DeviceView`/`FederationRuleView` 对齐的最小权限中心视图。 */
export interface PermissionDeviceView {
  id: string
  name: string
  created_at: number
  revoked_at: number | null
  last_seen: number | null
}
export interface PermissionRuleView {
  id: string
  peer: string
  fields: string[]
  mode: string
  expires_at: number
  revoked_at: number | null
}
export interface PermissionRulesView {
  rules: PermissionRuleView[]
}

export type DiagnosticStatus = "ok" | "warning" | "not_configured" | "unknown" | "not_applicable"
export type DiagnosticAction = "connect_connector" | "pair_device"
export interface DiagnosticCheckView {
  id: string
  label: string
  status: DiagnosticStatus
  summary: string
  recovery?: string
  action?: DiagnosticAction
  resource_id?: string
}
export interface DiagnosticsView {
  generated_at: number
  checks: DiagnosticCheckView[]
}

/** 审批模式：`ask` = 操作前询问（R2/R3）；`allow_all` = R1/R2 自动（R3 仍确认）。
 *  切换是 CLI 决定并落 config.toml；模块只转发意图。 */
export type ApprovalMode = "ask" | "allow_all"

/** 设置页展示用的 MCP server（env / header 只给键名，值不外泄）。 */
export interface McpServerInfo {
  name: string
  transport: string
  command?: string
  args?: string[]
  env_keys?: string[]
  url?: string
  header_keys?: string[]
}

/** Skill 指令包。 */
export interface SkillInfo {
  id: string
  name: string
  instructions: string
  enabled: boolean
}

let settingsSeq = 0
/** 发一条设置类请求；返回 requestId，调用方据此在 `settingsResults` 里取回执。 */
export function settingsApi(op: SettingsOp, body?: unknown): string {
  settingsSeq += 1
  const requestId = `s${settingsSeq}`
  bridgeCommand("settingsApi", { requestId, op, body: body ?? null })
  return requestId
}

const settingsWaiters = new Map<string, (r: SettingsResult) => void>()

/** 设置类请求的 Promise 版：回执到达即 resolve；交互式文件夹选择与上下文压缩给足等待窗，其余 12s 超时。 */
export function settingsCall(op: SettingsOp, body?: unknown): Promise<SettingsResult> {
  const id = settingsApi(op, body)
  const timeoutMs = op === "agent.workspace.pick" ? 300_000 : op === "chat.context.compact" ? 50_000 : 12_000
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      if (settingsWaiters.delete(id)) {
        resolve({ ok: false, requestId: id, error: "本机 pally 未连接或没有响应" })
      }
    }, timeoutMs)
    settingsWaiters.set(id, (r) => {
      clearTimeout(timer)
      resolve(r)
    })
  })
}

/** 供 `PallyBridgeView` 在 `settingsResult` 事件里调用；被 Promise 消费时返回 true。 */
export function settleSettingsResult(r: SettingsResult): boolean {
  const cb = settingsWaiters.get(r.requestId)
  if (cb) {
    settingsWaiters.delete(r.requestId)
    cb(r)
    return true
  }
  return false
}

/** 删除指定助理在 CLI 对话 feed 中的一条或多条消息（按 seq）。 */
export function deleteChatMessages(botId: string, seqs: number[]): Promise<SettingsResult> {
  return settingsCall("chat.messages.delete", { bot_id: botId, seqs })
}

/** 手动压缩指定助理的对话上下文，并在成功时就地刷新 `usageDaily` 里的 `context` 快照。 */
export async function compactChatContext(botId: string): Promise<{ ok: boolean; outcome?: CompactContextOutcome; error?: string }> {
  const res = await settingsCall("chat.context.compact", { bot_id: botId })
  if (!res.ok) {
    return { ok: false, error: res.error || "压缩上下文失败" }
  }
  const outcome = res.data as CompactContextOutcome | undefined
  if (outcome?.context) {
    const cur = usageDaily()
    if (cur && cur.botId === botId) {
      usageDaily.set({ ...cur, context: outcome.context })
    } else {
      usageDaily.set({
        botId,
        days: 105,
        bot: botId,
        daily: [],
        context: outcome.context,
      })
    }
  }
  return { ok: true, outcome }
}

// ---------- 对话 feed（双 Agent 主 Bot，ADR-0033）----------

/** 对话 feed 的一行（只含 assistant 角色；`seq` 单调递增）。 */
export interface ChatFeedRow {
  seq: number
  bot_id: string
  text: string
  task_id?: string | null
  source_message_id?: string | null
  created_at: number
}

/** Chat Agent 的回复行。即时事件（`chatMessages`）与快照 `chat` 段同源；
 * 消费方按 `seq` 去重（游标持久化），两路到达不产生重复。 */
export const chatFeed = signal<ChatFeedRow[]>([])

/** `chat.send` 响应的 user 行 seq 回执（随 `chatMessages` 事件到达）：壳据此把
 *  本地刚发出的用户消息回填 feedSeq——编辑重发从此有 CLI feed 锚。 */
export const chatSendReceipt = signal<{ botId: string; userSeq: number } | null>(null)

/** `chatSend` 失败通知（CLI 未运行 / IPC 超时 / 服务端报错）：用于及时收起
 *  「正在回复」气泡并给出可重试的失败提示。 */
export const chatSendError = signal<{ botId: string; prompt: string; error: string; nonce: number } | null>(null)
let chatSendErrorNonce = 0
export function sendA2UIRendererEvent(args: {
  botId: string
  taskId: string
  sessionId: string
  sourceMessageId: string
  streamId: string
  eventId: string
  event: RendererToAgentEnvelope
  a2uiRendererDataModel?: { version: "1.0"; surfaces: Record<string, unknown> }
}) {
  if (!args.taskId || args.taskId !== args.sessionId) throw new A2UIProtocolError("taskId and sessionId must be the same server-resolved task ID", "/sessionId")
  for (const key of ["botId", "sourceMessageId", "streamId", "eventId"]) if (!args[key as keyof typeof args]) throw new A2UIProtocolError(`Missing renderer event identity ${key}`)
  const event = validateRendererEvent(args.event)
  if (args.a2uiRendererDataModel !== undefined) {
    const metadata = args.a2uiRendererDataModel
    if (!isRecord(metadata) || metadata.version !== "1.0" || !isRecord(metadata.surfaces)) throw new A2UIProtocolError("Invalid a2uiRendererDataModel transport metadata")
  }
  bridgeCommand("a2ui.renderer.event", { ...args, event })
}

export const taskTerminal = signal<{ taskId: string; state: string; nonce: number } | null>(null)
/** 广播队列落后时 CLI 发的重同步信号：桥据此把在跑的回合全扫一遍。 */
export const taskTerminalResync = signal(0)
let taskTerminalNonce = 0

export function ingestTaskTerminal(data: string) {
  let r: unknown
  try { r = JSON.parse(data) } catch { return }
  if (!isRecord(r) || typeof r.task_id !== "string" || typeof r.state !== "string") return
  // CLI 已在同事务里落终态：本地先把快照里那行改掉，typing / 活动状态 / 气泡
  // 同帧收敛，不等下一轮快照。下一帧真快照带来同一终态时 diff 相等，不回退。
  liveTasks.update((tasks) =>
    tasks.map((t) => (t.id === r.task_id ? { ...t, state: r.state as string, activity: null } : t)),
  )
  taskTerminal.set({ taskId: r.task_id, state: r.state, nonce: ++taskTerminalNonce })
}

export function ingestTaskTerminalResync() {
  taskTerminalResync.update((n) => n + 1)
}

const PallyBridge = nativeComponent<
  { ref?: unknown },
  {
    snapshot: string
    snapshotDelta: string
    heartbeat: string
    modelImports: string
    modelProfiles: string
    usageDaily: string
    soulResult: string
    browserSessions: string
    browserPipClosed: string
    modelImportDone: string
    taskDetail: string
    connectorResult: string
    accountResult: string
    sessionCleared: string
    taskResumeResult: string
    approvalDecision: string
    fedShareResult: string
    settingsResult: string
    billingResult: string
    teachResult: string
    chatMessages: string
    chatSendError: string
    "task.terminal": string
    "task.terminal.resync": string
    collaborationResult: string
    collaborationEvent: string
  }
>("PallyBridge", {
  props: [],
  events: ["snapshot", "snapshotDelta", "heartbeat", "modelImports", "modelProfiles", "usageDaily", "soulResult", "browserSessions", "browserPipClosed", "modelImportDone", "taskDetail", "connectorResult", "accountResult", "sessionCleared", "taskResumeResult", "approvalDecision", "fedShareResult", "settingsResult", "billingResult", "teachResult", "chatMessages", "chatSendError", "task.terminal", "task.terminal.resync", "collaborationResult", "collaborationEvent"],
})

type BridgeRef = { command?: (name: string, args?: unknown) => void }
let ref: BridgeRef | null = null
/** 桥的 `ref` 是否已就绪。
 *
 * 为什么要它：`ref` 由宿主的 ref 回调在**挂载后**赋值，而 Onboarding 的
 * 自动扫描 effect 依赖 `bridgeOnline()`（首次快照才为真）。两者谁先到不保证——
 * 实测扫描那次落在 ref 为空时，被 `ref?.command?.()` 静默吞掉，之后再无重试，
 * 导入卡永远拿不到候选。把 ref 也做成信号，effect 就能在两者都就绪时重跑。 */
export const bridgeReady = signal(false)

/** 挂在根部的隐形桥元素：宿主注册了 `PallyBridge` 组件才会活。 */
type SnapshotPayload = {
tasks?: LiveTask[] | { tasks?: LiveTask[] }
task_inbox?: { items?: LiveTaskInboxItem[] } | null
approvals?: LiveApproval[]
asks?: LiveAsk[]
suggestions?: LiveSuggestion[] | { merge_digest?: boolean; suggestions?: LiveSuggestion[] }
federation_inbox?: LiveFedEnvelope[]
federation_peers?: {
  peers?: LiveFedPeer[]
  rules?: LiveFedRule[]
}
mail?: {
  unread_count?: number
  messages?: LiveMailSummary[]
}
reminders?: {
  total_pending?: number
  items?: LiveReminderItem[]
}
calendar?: {
  count?: number
  events?: LiveCalendarEvent[]
}
resources?: LiveResources
account?: LiveAccount
deliverables?:
  | { files?: LiveDeliverable[]; dev_servers?: LiveDevServer[] }
  | LiveDeliverable[]
  | null
connectors?: { connectors?: { id?: string; connected?: boolean }[] }
chat?: ChatFeedRow[] | null}

let mergedSnapshot: SnapshotPayload = {}

function applySnapshot(s: SnapshotPayload, partial = false) {
      const has = (k: keyof SnapshotPayload) => !partial || k in s
      if (has("tasks")) {
        const rawTasks = s.tasks
        const newTasks: LiveTask[] = Array.isArray(rawTasks)
          ? rawTasks
          : Array.isArray((rawTasks as { tasks?: LiveTask[] })?.tasks)
            ? (rawTasks as { tasks?: LiveTask[] }).tasks!
            : []
        const curTasks = liveTasks()
        if (
          !Array.isArray(curTasks) ||
          curTasks.length !== newTasks.length ||
          curTasks.some(
            (t, i) =>
              t.id !== newTasks[i]?.id ||
              t.state !== newTasks[i]?.state ||
              t.updated_at !== newTasks[i]?.updated_at ||
              t.result !== newTasks[i]?.result ||
              // 最近一步活动要参与 diff：工具步骤变化时状态 / 时间戳可以不变，
              // 漏比这一项会让灵动岛停在上一步。
              t.activity?.seq !== newTasks[i]?.activity?.seq ||
              t.activity?.kind !== newTasks[i]?.activity?.kind,
          )
        ) {
          liveTasks.set(newTasks)
        }
      }
      if (has("task_inbox")) {
        const newTaskInbox = Array.isArray(s.task_inbox?.items) ? s.task_inbox.items : []
        const curTaskInbox = liveTaskInbox()
        if (
          curTaskInbox.length !== newTaskInbox.length ||
          curTaskInbox.some((item, i) =>
            item.run_id !== newTaskInbox[i]?.run_id ||
            item.task_id !== newTaskInbox[i]?.task_id ||
            item.step_id !== newTaskInbox[i]?.step_id ||
            item.title !== newTaskInbox[i]?.title ||
            item.status !== newTaskInbox[i]?.status ||
            item.can_resume !== newTaskInbox[i]?.can_resume,
          )
        ) {
          liveTaskInbox.set(newTaskInbox)
        }
      }
      if (has("approvals")) {
        const newApprovals = Array.isArray(s.approvals) ? s.approvals : []
        const curApprovals = liveApprovals()
        if (
          !Array.isArray(curApprovals) ||
          curApprovals.length !== newApprovals.length ||
          curApprovals.some(
            (a, i) =>
              a.id !== newApprovals[i]?.id ||
              a.expires_at !== newApprovals[i]?.expires_at,
          )
        ) {
          liveApprovals.set(newApprovals)
        }
      }
      if (has("asks")) {
        const newAsks = Array.isArray(s.asks) ? s.asks : []
        const curAsks = liveAsks()
        if (
          !Array.isArray(curAsks) ||
          curAsks.length !== newAsks.length ||
          curAsks.some((a, i) => a.request_id !== newAsks[i]?.request_id)
        ) {
          liveAsks.set(newAsks)
        }
      }
      if (has("suggestions")) {
        const suggestionsPayload = s.suggestions as
          | { merge_digest?: boolean; suggestions?: LiveSuggestion[] }
          | LiveSuggestion[]
          | undefined
        const newSuggestions = Array.isArray(suggestionsPayload)
          ? suggestionsPayload
          : Array.isArray(suggestionsPayload?.suggestions)
            ? suggestionsPayload.suggestions
            : []
        if (suggestionsPayload && !Array.isArray(suggestionsPayload)) {
          suggestionsMergeDigest.set(Boolean(suggestionsPayload.merge_digest))
        }
        const curSuggestions = liveSuggestions()
        if (
          !Array.isArray(curSuggestions) ||
          curSuggestions.length !== newSuggestions.length ||
          curSuggestions.some((g, i) => g.id !== newSuggestions[i]?.id)
        ) {
          liveSuggestions.set(newSuggestions)
        }
      }
      // P2.4/P2.5：联邦收件箱与对端/规则。快照里有这两段，但此前**从未解析**
      // ——「共享给其他 Bot」「来自其他 Bot」两段永远显示 0。
      if (has("federation_inbox")) {
        const newInbox = Array.isArray(s.federation_inbox) ? s.federation_inbox : []
        const curInbox = liveFedInbox()
        if (
          !Array.isArray(curInbox) ||
          curInbox.length !== newInbox.length ||
          curInbox.some((e, i) => e.message_id !== newInbox[i]?.message_id)
        ) {
          liveFedInbox.set(newInbox)
        }
      }
      if (has("federation_peers") && s.federation_peers) {
        const newPeers = Array.isArray(s.federation_peers.peers)
          ? s.federation_peers.peers
          : []
        const newRules = Array.isArray(s.federation_peers.rules)
          ? s.federation_peers.rules
          : []
        const curPeers = liveFedPeers()
        if (
          !Array.isArray(curPeers) ||
          curPeers.length !== newPeers.length ||
          curPeers.some((pPeer, i) => pPeer.device_id !== newPeers[i]?.device_id)
        ) {
          liveFedPeers.set(newPeers)
        }
        const curRules = liveFedRules()
        if (
          !Array.isArray(curRules) ||
          curRules.length !== newRules.length ||
          curRules.some((r, i) => r.id !== newRules[i]?.id)
        ) {
          liveFedRules.set(newRules)
        }
      }
      if (has("mail") && s.mail) {
        if (typeof s.mail.unread_count === "number") {
          if (liveMailUnreadCount() !== s.mail.unread_count) {
            liveMailUnreadCount.set(s.mail.unread_count)
          }
        }
        if (Array.isArray(s.mail.messages)) {
          const curMails = liveMails()
          const newMails = s.mail.messages
          if (
            !Array.isArray(curMails) ||
            curMails.length !== newMails.length ||
            curMails.some(
              (m, i) =>
                m.id !== newMails[i]?.id ||
                m.unread !== newMails[i]?.unread ||
                m.date !== newMails[i]?.date,
            )
          ) {
            liveMails.set(newMails)
          }
        }
      }
      // 慢变四段与 tasks 段同纪律：**按字段比对**，内容没变不 set。
      if (has("reminders") && s.reminders && Array.isArray(s.reminders.items)) {
        const next = s.reminders.items
        const cur = liveReminders()
        if (
          !Array.isArray(cur) ||
          cur.length !== next.length ||
          cur.some(
            (r, i) =>
              r.id !== next[i]?.id ||
              r.title !== next[i]?.title ||
              r.due !== next[i]?.due ||
              r.priority !== next[i]?.priority ||
              r.list !== next[i]?.list ||
              r.completed !== next[i]?.completed,
          )
        ) {
          liveReminders.set(next)
        }
      }
      if (has("calendar") && s.calendar && Array.isArray(s.calendar.events)) {
        const next = s.calendar.events
        const cur = liveCalendarEvents()
        if (
          !Array.isArray(cur) ||
          cur.length !== next.length ||
          cur.some(
            (e, i) =>
              e.id !== next[i]?.id ||
              e.title !== next[i]?.title ||
              e.start !== next[i]?.start ||
              e.end !== next[i]?.end ||
              e.location !== next[i]?.location ||
              e.calendar !== next[i]?.calendar,
          )
        ) {
          liveCalendarEvents.set(next)
        }
      }
      if (has("account") && s.account) {
        const next = s.account
        const cur = liveAccount()
        if (
          !cur ||
          cur.authenticated !== next.authenticated ||
          cur.email !== next.email ||
          cur.name !== next.name ||
          cur.image !== next.image ||
          cur.user_id !== next.user_id ||
          cur.expires_at !== next.expires_at ||
          cur.base !== next.base
        ) {
          liveAccount.set(next)
        }
        if (s.account.authenticated) {
          accountLoginPending.set(false)
          accountError.set(null)
        }
      }
      if (has("resources") && s.resources) {
        const next = s.resources
        const cur = liveResources()
        const pluginsChanged =
          !cur ||
          (cur.plugins?.length ?? 0) !== (next.plugins?.length ?? 0) ||
          (cur.plugins ?? []).some(
            (p, i) =>
              p.id !== next.plugins?.[i]?.id ||
              p.version !== next.plugins?.[i]?.version ||
              p.disabled !== next.plugins?.[i]?.disabled,
          )
        const toolsChanged =
          !cur ||
          (cur.tools?.length ?? 0) !== (next.tools?.length ?? 0) ||
          (cur.tools ?? []).some((t, i) => t.name !== next.tools?.[i]?.name)
        if (
          !cur ||
          cur.model?.provider !== next.model?.provider ||
          cur.model?.model !== next.model?.model ||
          cur.model?.base_url !== next.model?.base_url ||
          cur.model?.offline !== next.model?.offline ||
          cur.storage?.data_dir !== next.storage?.data_dir ||
          cur.storage?.work_dir !== next.storage?.work_dir ||
          cur.storage?.db_bytes !== next.storage?.db_bytes ||
          cur.storage?.retention_days !== next.storage?.retention_days ||
          cur.relay !== next.relay ||
          pluginsChanged ||
          toolsChanged
        ) {
          liveResources.set(next)
        }
      }
      if (has("deliverables")) {
        if (s.deliverables === null) {
          if (liveDeliverables() !== null) liveDeliverables.set(null)
          if (liveDevServers() !== null) liveDevServers.set(null)
        } else if (s.deliverables) {
          // 旧快照的 `deliverables` 是裸数组（只有文件）；新形状带 `dev_servers`。
          const rawDeliverables = s.deliverables
          const files: LiveDeliverable[] | undefined = Array.isArray(rawDeliverables)
            ? rawDeliverables
            : rawDeliverables.files
          if (
            Array.isArray(files) &&
            (!Array.isArray(liveDeliverables()) ||
              liveDeliverables()!.length !== files.length ||
              liveDeliverables()!.some(
                (f, i) => f.path !== files[i]?.path || f.created_at !== files[i]?.created_at,
              ))
          ) {
            liveDeliverables.set(files)
          }
          const servers: LiveDevServer[] | undefined = Array.isArray(rawDeliverables)
            ? []
            : rawDeliverables.dev_servers
          if (
            Array.isArray(servers) &&
            (!Array.isArray(liveDevServers()) ||
              liveDevServers()!.length !== servers.length ||
              liveDevServers()!.some(
                (d, i) => d.url !== servers[i]?.url || d.created_at !== servers[i]?.created_at,
              ))
          ) {
            liveDevServers.set(servers)
          }
        }
      }
      if (has("connectors")) {
        const connectorList = Array.isArray(s.connectors?.connectors)
          ? s.connectors.connectors
          : []
        const nextConnectors: Record<string, boolean> = {
          mail: false,
          calendar: false,
          reminders: false,
          gmail: false,
          outlook: false,
        }
        for (const c of connectorList) {
          if (typeof c.id === "string") nextConnectors[c.id] = c.connected === true
        }
        const curConnectors = liveConnectors()
        if (
          Object.keys(nextConnectors).some(
            (id) => (curConnectors[id] === true) !== (nextConnectors[id] === true),
          )
        ) {
          liveConnectors.set({ ...curConnectors, ...nextConnectors })
        }
      }
      // 对话 feed（ADR-0033）：即时事件先到的行这里会再次出现，消费方按 seq 去重。
      if (has("chat") && Array.isArray(s.chat)) {
        const curChat = chatFeed()
        const nextChat = s.chat
        if (
          curChat.length !== nextChat.length ||
          curChat.some(
            (m, i) =>
              m.seq !== nextChat[i]?.seq ||
              m.bot_id !== nextChat[i]?.bot_id ||
              m.task_id !== nextChat[i]?.task_id ||
              m.text !== nextChat[i]?.text,
          )
        ) {
          chatFeed.set(nextChat)
        }
      }
      markNativeBridgeAlive()
}

// 快照各段一律按字段比对判重（见 applySnapshot），不再缓存序列化串。

export function PallyBridgeView() {
  return PallyBridge({
    ref: (node: BridgeRef) => {
      ref = node
      bridgeReady.set(Boolean(node))
    },
    onSnapshot: (data: string) => {
      try {
        const s = JSON.parse(data) as SnapshotPayload
        mergedSnapshot = s
        applySnapshot(s, false)
      } catch {
        // 坏帧丢弃；宿主会在下个周期重推。
      }
    },
    onSnapshotDelta: (data: string) => {
      try {
        const d = JSON.parse(data) as Partial<SnapshotPayload>
        mergedSnapshot = { ...mergedSnapshot, ...d }
        applySnapshot(d, true)
      } catch {
        // 坏帧丢弃；下一段变化会带着缺失段再次下发。
      }
    },
    onHeartbeat: () => {
      markNativeBridgeAlive()
    },
    onConnectorResult: (data: string) => {
      try {
        const r = JSON.parse(data) as {
          ok?: boolean
          id?: string
          action?: "connect" | "disconnect"
          error?: string | null
          data?: {
            connected?: boolean
            pending?: boolean
            user_code?: string
            verification_uri?: string
            verification_uri_complete?: string | null
            device_code?: string
            interval?: number
          }
        }
        const d0 = r.data ?? {}
        // 浏览器授权在途：中间帧（ok + pending）不动「等待授权」状态。
        if (!(d0.pending && r.ok)) connectorPending.set(null)
        if (!r.ok) {
          connectorError.set(r.error || "连接失败")
          return
        }
        const d = r.data ?? {}
        if (d.connected !== undefined && r.id) {
          liveConnectors.update((m) => ({ ...m, [r.id!]: d.connected === true }))
        }
        connectorError.set(null)
      } catch {
        /* 坏帧丢弃 */
      }
    },
    onAccountResult: (data: string) => {
      try {
        const r = JSON.parse(data) as {
          ok?: boolean
          pending?: boolean
          cancelled?: boolean
          verification_uri?: string
          expires_in?: number
          browser_opened?: boolean
          error?: string | null
        }
        if (r.cancelled) {
          clearLoginTimer()
          accountLoginPending.set(false)
          accountLoginPrompt.set(null)
          accountError.set(null)
          return
        }
        if (r.pending && !r.verification_uri) {
          // 重新打开失败：保持在途，只刷新错误提示。
          accountLoginPending.set(true)
          accountError.set(r.error || "无法打开浏览器，请点「重新打开浏览器」")
          return
        }
        if (r.pending && r.verification_uri) {
          const prompt = {
            uri: r.verification_uri,
            expiresIn: r.expires_in ?? 600,
          }
          accountLoginPrompt.set(prompt)
          accountLoginPending.set(true)
          // 宿主负责打开浏览器；打不开时如实说，并留「重新打开浏览器」按钮。
          accountError.set(
            r.browser_opened === false ? "无法自动打开浏览器，请点「重新打开浏览器」" : null,
          )
          clearLoginTimer()
          loginTimer = setTimeout(
            () => {
              if (!accountLoginPending()) return
              accountLoginPending.set(false)
              accountError.set("登录超时（授权页没有完成），请重试")
            },
            prompt.expiresIn * 1000,
          )
          return
        }
        clearLoginTimer()
        accountLoginPending.set(false)
        if (r.ok) accountLoginPrompt.set(null)
        accountError.set(r.ok ? null : r.error || "登录失败")
      } catch {
        clearLoginTimer()
        accountLoginPending.set(false)
        accountError.set("登录失败")
      }
    },
    onSessionCleared: (data: string) => {
      try {
        const r = JSON.parse(data) as { ok?: boolean; id?: string; error?: string | null }
        sessionClearResult.set({
          taskId: typeof r.id === "string" ? r.id : "",
          ok: r.ok === true,
          error: r.ok === true ? null : r.error || "清除会话失败",
        })
        if (r.ok === true && typeof r.id === "string" && r.id.length > 0) void a2uiStore.clearTask(r.id)
      } catch {
        /* 坏帧丢弃 */
      }
    },
    onTaskResumeResult: (data: string) => {
      try {
        const r = JSON.parse(data) as { id?: string; ok?: boolean; error?: string | null }
        if (typeof r.id !== "string") return
        taskResumeResult.set({
          id: r.id,
          ok: r.ok === true,
          error: r.ok === true ? undefined : r.error || "继续任务失败",
        })
      } catch {
        /* 坏帧丢弃 */
      }
    },
    onApprovalDecision: (data: string) => {
      try {
        const r = JSON.parse(data) as {
          ok?: boolean
          id?: string
          approved?: boolean
          error?: string | null
        }
        if (typeof r.id !== "string") return
        approvalDecision.set({
          id: r.id,
          approved: r.approved === true,
          ok: r.ok === true,
          error: r.ok === true ? undefined : (r.error ?? "审批失败"),
        })
      } catch {
        /* 坏帧丢弃 */
      }
    },
    onFedShareResult: (data: string) => {
      try {
        const r = JSON.parse(data) as FedShareResult
        fedShareResult.set({
          ok: r.ok === true,
          error: r.error ?? null,
          results: Array.isArray(r.results) ? r.results : [],
          delivered: Array.isArray(r.delivered) ? r.delivered : [],
        })
      } catch {
        /* 坏帧丢弃 */
      }
    },
    onModelImports: (data: string) => {
      try {
        const items = JSON.parse(data) as ModelImportCandidate[]
        modelImports.set(items ?? [])
      } catch {
        /* 坏帧丢弃 */
      }
    },
    onModelProfiles: (data: string) => {
      try {
        const items = JSON.parse(data) as ModelProfilesData
        modelProfiles.set(
          items && Array.isArray(items.profiles) ? items : null,
        )
      } catch {
        /* 坏帧丢弃 */
      }
    },
    onUsageDaily: (data: string) => {
      try {
        const r = JSON.parse(data) as {
          ok: boolean
          botId?: string
          data?: UsageDailyData | null
        }
        if (!r.ok || !r.data || !Array.isArray(r.data.daily)) {
          if (r.botId === "") {
            accountUsageDaily.set(null)
            accountUsageStatus.set("error")
          } else {
            usageDaily.set(null)
          }
          return
        }
        if (r.botId === "") {
          accountUsageDaily.set(r.data)
          accountUsageStatus.set("ready")
          return
        }
        if (!r.botId) {
          usageDaily.set(null)
          return
        }
        usageDaily.set({ ...r.data, botId: r.botId })
      } catch {
        /* 坏帧丢弃 */
      }
    },
    onBrowserSessions: (data: string) => {
      try {
        const r = JSON.parse(data) as { sessions?: BrowserSessionView[] | null }
        browserSessions.set(Array.isArray(r.sessions) ? r.sessions : [])
      } catch {
        /* 坏帧丢弃 */
      }
    },
    onBrowserPipClosed: (data: string) => {
      try {
        const r = JSON.parse(data) as { name?: string | null }
        browserPipClosed.set(typeof r.name === "string" ? r.name : null)
      } catch {
        /* 坏帧丢弃 */
      }
    },
    onSoulResult: (data: string) => {
      try {
        const r = JSON.parse(data) as SoulResult
        soulResult.set(r && typeof r === "object" ? r : null)
      } catch {
        /* 坏帧丢弃 */
      }
    },
    onModelImportDone: (data: string) => {
      try {
        const r = JSON.parse(data) as {
          ok: boolean
          id: string
          provider?: string
          model?: string
          error?: string
        }
        if (r.ok) {
          modelImportState.set({ busy: false, appliedId: r.id, error: null })
          // 导入后保留待选条目：引导页的卡片要继续留在原位（以「已导入」标注），
          // 重新扫描也仍会从源头配置里读到它。
        } else {
          modelImportState.set({
            busy: false,
            appliedId: null,
            error: r.error || "导入失败",
          })
        }
      } catch {
        /* 坏帧丢弃 */
      }
    },
    onTaskDetail: (data: string) => {
      try {
        const r = JSON.parse(data) as { ok: boolean; detail: TaskDetail | null; error?: string }
        taskDetail.set(r.ok ? r.detail : null)
      } catch {
        /* 坏帧丢弃 */
      } finally {
        taskDetailLoading.set(false)
      }
    },
    onSettingsResult: (data: string) => {
      try {
        const r = JSON.parse(data) as SettingsResult
        if (!r || typeof r.requestId !== "string" || r.requestId === "") return
        // Promise 调用方（settingsCall）直接消费结果，不污染 settingsResults 避免无限增长。
        if (!settleSettingsResult(r)) {
          settingsResults.update((m) => {
            const next = { ...m, [r.requestId]: { ...r, ok: r.ok === true } }
            const keys = Object.keys(next)
            if (keys.length > 32) {
              for (let i = 0; i < keys.length - 32; i++) delete next[keys[i]]
            }
            return next
          })
        }
      } catch {
        /* 坏帧丢弃 */
      }
    },
    onTeachResult: (data: string) => {
      try {
        const r = JSON.parse(data) as TeachResult
        teachResult.set(r && typeof r === "object" ? r : null)
      } catch {
        /* 坏帧丢弃 */
      }
    },
    onBillingResult: (data: string) => {
      try {
        const r = JSON.parse(data) as BillingResult
        billingResult.set(r && typeof r === "object" ? r : null)
      } catch {
        /* 坏帧丢弃 */
      }
    },
    onChatMessages: (data: string) => {
      try {
        const r = JSON.parse(data) as { botId?: string; messages?: ChatFeedRow[]; userSeq?: number }
        if (Array.isArray(r.messages)) {
          // 与快照同纪律：内容没变不 set（等价于整包新数组会让下游整条 feed 重算）。
          const next = r.messages
          const cur = chatFeed()
          if (
            cur.length !== next.length ||
            cur.some(
              (m, i) =>
                m.seq !== next[i]?.seq ||
                m.bot_id !== next[i]?.bot_id ||
                m.task_id !== next[i]?.task_id ||
                m.text !== next[i]?.text,
            )
          ) {
            chatFeed.set(next)
          }
        }
        // chat.send 响应附带的 user 行 seq：壳据此回填本地用户消息的 feedSeq
        // （编辑重发的 CLI 锚点）。即使超时返回空 reply，只要带了 botId 仍照常落回执。
        if (Number.isFinite(r.userSeq)) {
          const botId = r.botId || (Array.isArray(r.messages) ? r.messages[0]?.bot_id : undefined)
          if (botId) chatSendReceipt.set({ botId, userSeq: r.userSeq! })
        }
      } catch {
        /* 坏帧丢弃 */
      }
    },
    onChatSendError: (data: string) => {
      try {
        const r = JSON.parse(data) as { botId?: string; prompt?: string; error?: string }
        if (typeof r.botId === "string" && r.botId.length > 0) {
          chatSendError.set({
            botId: r.botId,
            prompt: typeof r.prompt === "string" ? r.prompt : "",
            error: typeof r.error === "string" && r.error.trim() ? r.error : "发送失败",
            nonce: ++chatSendErrorNonce,
          })
        }
      } catch {
        /* 坏帧丢弃 */
      }
    },
    "onTask.terminal": (data: string) => {
      ingestTaskTerminal(data)
    },
    "onTask.terminal.resync": () => {
      ingestTaskTerminalResync()
    },
    onCollaborationResult: (data: string) => {
      try {
        const result = JSON.parse(data) as { requestId?: string; ok?: boolean; data?: unknown; code?: string; retryable?: boolean; error?: string }
        if (!result.requestId) return
        const pending = pendingCollaboration.get(result.requestId)
        if (!pending) return
        clearTimeout(pending.timer)
        pendingCollaboration.delete(result.requestId)
        if (result.ok) pending.resolve(result.data)
        else pending.reject(collaborationError(result.error || "协作请求失败", result.code || "network_failure", result.retryable === true))
      } catch {
        /* 坏帧丢弃 */
      }
    },
    onCollaborationEvent: (data: string) => {
      try {
        const event = JSON.parse(data) as CollaborationEvent
        applyCollaborationEvent(event)
      } catch {
        /* 坏帧丢弃 */
      }
    },
    style: { position: "absolute", width: 0, height: 0, opacity: 0 },
  })
}
/** 「教它一个任务」：录制演示期间的工具调用，结束后回一份技能草稿。 */
export interface TeachResult {
  ok: boolean
  draft?: string
  steps?: number
  error?: string
}
export const teachResult = signal<TeachResult | null>(null)
export function startTeaching() {
  teachResult.set(null)
  bridgeCommand("teachStart")
}
export function stopTeaching() {
  bridgeCommand("teachStop")
}

/** 订阅收银台：宿主取 CLI 的 https 跳转地址并打开外链；结果经 billingResult 回。 */
export interface BillingResult {
  ok: boolean
  error?: string
}
export const billingResult = signal<BillingResult | null>(null)
export function openBillingCheckout(plan?: string) {
  billingResult.set(null)
  bridgeCommand("billingCheckout", plan ? { plan } : undefined)
}

/** 打开外链：校验与打开都在宿主侧（模块没有 openUrl 能力）。 */
export function openExternal(url: string) {
  bridgeCommand("openExternal", { url })
}

export function bridgeCommand(
  name:
    | "chatSend"
    | "createTask"
    | "decideApproval"
    | "askAnswer"
    | "modelImportScan"
    | "modelImportApply"
    | "modelProfiles"
    | "usageDaily"
    | "soulGet"
    | "soulSet"
    | "browserPip"
    | "cancelTask"
    | "steerTask"
    | "clearSession"
    | "resumeTask"
    | "taskDetail"
    | "suggestDecide"
    | "fedMarkRead"
    | "fedShare"
    | "connectorConnect"
    | "connectorDisconnect"
    | "accountLogin"
    | "accountReopenLogin"
    | "accountLoginCancel"
    | "accountLogout"
    | "previewArtifact"
    | "openExternal"
    | "openDevicePairing"
    | "settingsApi"
    | "billingCheckout"
    | "teachStart"
    | "teachStop"
    | "a2ui.renderer.event"
    | CollaborationMethod,
  args?: unknown,
) {
  if (!nativeBridgeSeen && mockBridgeHandler && mockBridgeHandler(name, args)) {
    return
  }
  ref?.command?.(name, args)
}
