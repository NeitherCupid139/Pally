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

export interface UsageContextData {
  tokens: number
  model: string
  /** 该次调用的模型真实上下文窗口（token）；老记录 / 未知 = null。 */
  window?: number | null
  updated_at: number
  recent: number[]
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
  | "memory.list"
  | "memory.update"
  | "memory.delete"
  | "memory.migrate"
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

/** 设置类请求的 Promise 版：回执到达即 resolve；桥没接通时 12s 后如实报错。 */
export function settingsCall(op: SettingsOp, body?: unknown): Promise<SettingsResult> {
  const id = settingsApi(op, body)
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      if (settingsWaiters.delete(id)) {
        resolve({ ok: false, requestId: id, error: "本机 pally 未连接或没有响应" })
      }
    }, 12000)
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
    "task.terminal": string
    "task.terminal.resync": string
    collaborationResult: string
    collaborationEvent: string
  }
>("PallyBridge", {
  props: [],
  events: ["snapshot", "heartbeat", "modelImports", "modelProfiles", "usageDaily", "soulResult", "browserSessions", "browserPipClosed", "modelImportDone", "taskDetail", "connectorResult", "accountResult", "sessionCleared", "taskResumeResult", "approvalDecision", "fedShareResult", "settingsResult", "billingResult", "teachResult", "chatMessages", "task.terminal", "task.terminal.resync", "collaborationResult", "collaborationEvent"],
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
export function PallyBridgeView() {
  // 缓存慢变四段上次序列化结果，避免每次快照对旧值重复 JSON.stringify。
  let lastRemindersJson = ""
  let lastCalendarJson = ""
  let lastAccountJson = ""
  let lastResourcesJson = ""
  return PallyBridge({
    ref: (node: BridgeRef) => {
      ref = node
      bridgeReady.set(Boolean(node))
    },
    onSnapshot: (data: string) => {
      try {
        const s = JSON.parse(data) as {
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
          chat?: ChatFeedRow[] | null
        }
        const rawTasks = s.tasks
        const newTasks: LiveTask[] = Array.isArray(rawTasks)
          ? rawTasks
          : Array.isArray((rawTasks as { tasks?: LiveTask[] })?.tasks)
            ? (rawTasks as { tasks?: LiveTask[] }).tasks!
            : []
        const newApprovals = Array.isArray(s.approvals) ? s.approvals : []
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
        const newAsks = Array.isArray(s.asks) ? s.asks : []
        const curAsks = liveAsks()
        if (
          !Array.isArray(curAsks) ||
          curAsks.length !== newAsks.length ||
          curAsks.some((a, i) => a.request_id !== newAsks[i]?.request_id)
        ) {
          liveAsks.set(newAsks)
        }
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
        // P2.4/P2.5：联邦收件箱与对端/规则。快照里有这两段，但此前**从未解析**
        // ——「共享给其他 Bot」「来自其他 Bot」两段永远显示 0。
        const newInbox = Array.isArray(s.federation_inbox) ? s.federation_inbox : []
        const curInbox = liveFedInbox()
        if (
          !Array.isArray(curInbox) ||
          curInbox.length !== newInbox.length ||
          curInbox.some((e, i) => e.message_id !== newInbox[i]?.message_id)
        ) {
          liveFedInbox.set(newInbox)
        }
        if (s.federation_peers) {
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
        if (s.mail) {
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
        // 慢变四段与 tasks 段同纪律：内容没变不 set（快照里任意一段变化都会
        // 重发整包，这几段若是新数组身份就会白白带动首页磁贴重算）。
        // 缓存上次序列化串，每次快照只序列化新值一次。
        if (s.reminders && Array.isArray(s.reminders.items)) {
          const next = s.reminders.items
          const nextJson = JSON.stringify(next)
          if (nextJson !== lastRemindersJson) {
            lastRemindersJson = nextJson
            liveReminders.set(next)
          }
        }
        if (s.calendar && Array.isArray(s.calendar.events)) {
          const next = s.calendar.events
          const nextJson = JSON.stringify(next)
          if (nextJson !== lastCalendarJson) {
            lastCalendarJson = nextJson
            liveCalendarEvents.set(next)
          }
        }
        if (s.account) {
          const nextJson = JSON.stringify(s.account)
          if (nextJson !== lastAccountJson) {
            lastAccountJson = nextJson
            liveAccount.set(s.account)
          }
          if (s.account.authenticated) {
            accountLoginPending.set(false)
            accountError.set(null)
          }
        }
        if (s.resources) {
          const nextJson = JSON.stringify(s.resources)
          if (nextJson !== lastResourcesJson) {
            lastResourcesJson = nextJson
            liveResources.set(s.resources)
          }
        }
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
        // 对话 feed（ADR-0033）：即时事件先到的行这里会再次出现，消费方按 seq 去重。
        // 直接按字段结构比对，避免对最多 50 条完整消息正文反复双倍 JSON.stringify。
        if (Array.isArray(s.chat)) {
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
      } catch {
        // 坏帧丢弃；宿主会在下个周期重推。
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
        const r = JSON.parse(data) as { messages?: ChatFeedRow[]; userSeq?: number }
        if (Array.isArray(r.messages)) {
          chatFeed.set(r.messages)
          // chat.send 响应附带的 user 行 seq：壳据此回填本地用户消息的 feedSeq
          // （编辑重发的 CLI 锚点）。bot 取自回复行（同一响应只有一个 bot）。
          if (Number.isFinite(r.userSeq) && r.messages.length > 0) {
            const botId = r.messages[0]?.bot_id
            if (botId) chatSendReceipt.set({ botId, userSeq: r.userSeq! })
          }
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

// ---------- UI 开发预览模式（`nsh run ui`）桌面端模拟桥 ----------
// 仅在开发宿主（`desktopShell && currentWindow().set(...)` 成功）中由 App.tsx 激活。
// 绝不在 `apps/desktop`、`apps/mobile` 或 `nsh test` 中运行；
// 若真实宿主桥发出快照或心跳，会立即自动让位。

interface MockMemoryItem {
  id: string
  agent_id: string
  content: string
  source?: string
  source_task_id?: string | null
  source_task_title?: string | null
  created_at: number
  updated_at: number
  last_accessed?: number | null
  expires_at?: number | null
}

interface MockImChat {
  chat_id: string
  name: string
  description: string
  chat_mode: string
  chat_type: string
  external: boolean
  cached?: boolean
}

interface MockImMessage {
  message_id: string
  chat_id: string
  sender: string
  sender_type: string
  outgoing: boolean
  msg_type: string
  text: string
  created_at: number
}

const MOCK_DAY_MS = 86_400_000

function mockIsoDateOffset(daysAgo: number): string {
  const d = new Date(Date.now() - daysAgo * MOCK_DAY_MS)
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, "0")
  const day = String(d.getDate()).padStart(2, "0")
  return `${y}-${m}-${day}`
}

function mockTodayAt(hour: number, minute: number): string {
  const d = new Date()
  d.setHours(hour, minute, 0, 0)
  return d.toISOString()
}

function buildMockDailyUsage(days: number, seedOffset = 0): UsageDailyRow[] {
  const rows: UsageDailyRow[] = []
  const count = Math.min(days, 30)
  for (let i = count - 1; i >= 0; i--) {
    const wave = ((i * 7 + seedOffset) % 11) + 1
    if (wave % 4 === 0 && i > 3) continue
    const calls = 2 + (wave % 9)
    const tokens = calls * (1800 + ((i * 313 + seedOffset * 97) % 2600))
    const cost_usd = Math.round(tokens * 0.0000045 * 1000) / 1000
    rows.push({ date: mockIsoDateOffset(i), calls, tokens, cost_usd })
  }
  return rows
}

function makeMockReply(prompt: string): {
  tool: string
  text: string
  needsApproval?: boolean
  needsAsk?: boolean
} {
  const p = prompt.trim()
  const lower = p.toLowerCase()

  if (p.includes("审批") || p.includes("删除") || p.includes("发送邮件")) {
    return { tool: "mail.send", needsApproval: true, text: "已按你的指令完成操作。" }
  }
  if (p.includes("选择") || p.includes("提问") || p.includes("问卷")) {
    return { tool: "ask_user", needsAsk: true, text: "收到你的选择，我已按这个方案继续安排。" }
  }
  if (p.includes("天气") || lower.includes("weather")) {
    const city = p.includes("北京") ? "北京" : p.includes("深圳") ? "深圳" : p.includes("东京") ? "东京" : "上海"
    const weather = {
      place: city,
      source: "mock",
      current: { temp: 18, feels_like: 17, humidity: 54, wind_kph: 11, code: 1, text: "多云转晴" },
      days: [
        { day: "今天", tab: "今天", icon: "sun", sky: "clear", cond: "多云转晴", t: 18, hi: 21, lo: 12 },
        { day: "明天", tab: "明天", icon: "cloud", sky: "cloudy", cond: "晴间多云", t: 19, hi: 22, lo: 13 },
        { day: "后天", tab: "后天", icon: "rain", sky: "rain", cond: "阵雨", t: 15, hi: 17, lo: 11 },
      ],
    }
    return { tool: "search", text: `${city}今天体感舒适，午后偏暖，傍晚降温记得带件薄外套。\n\n\`\`\`weather\n${JSON.stringify(weather)}\n\`\`\`` }
  }
  if (p.includes("快递") || p.includes("物流") || lower.includes("parcel")) {
    const parcel = {
      carrier: "顺丰速运",
      tracking: "SF1482903156",
      status: "派送中",
      eta: "今天 17:30 前",
      from: "深圳",
      to: "上海",
      events: [
        { time: "今天 10:24", text: "快件正在派送中，派件员已出发", place: "上海静安" },
        { time: "今天 06:18", text: "快件已到达上海虹桥中转场", place: "上海" },
        { time: "昨天 20:45", text: "快件已从深圳宝安集散中心发出", place: "深圳" },
      ],
    }
    return { tool: "search", text: `帮你查到了最新物流进度，预计今天下午送达：\n\n\`\`\`parcel\n${JSON.stringify(parcel)}\n\`\`\`` }
  }
  if (p.includes("邮件") || lower.includes("mail")) {
    const mail = {
      title: "收件箱摘要",
      items: [
        { from: "产品设计组", subject: "Pally 桌面端导航与右侧面板走查纪要", preview: "附上最新标注与 3 条细节修改建议，下午三点前确认即可。", time: "10:15", unread: true, group: "今天" },
        { from: "研发通知", subject: "[Pally] PR #218: feat(ui) 侧栏负一屏切换", preview: "构建与检查已全部通过，等待合并。", time: "09:32", unread: true, group: "今天" },
        { from: "云服务账单", subject: "11 月用量对账单已出", preview: "本月模型与存储费用均在预算内，可点击查看明细。", time: "昨天", unread: false, group: "更早" },
      ],
    }
    return { tool: "mail.list", text: `帮你整理了最近的重点邮件：\n\n\`\`\`mail\n${JSON.stringify(mail)}\n\`\`\`` }
  }
  if (p.includes("待办") || p.includes("清单") || lower.includes("todo")) {
    const todo = {
      title: "今天的待办",
      items: [
        { text: "核对桌面端与 UI 模式交互一致性", note: "下午 3 点前", done: false },
        { text: "确认 Q4 路线图里程碑", note: "已同步给设计组", done: false },
        { text: "回复产品评审邮件", done: true },
      ],
      footer: "3 条来自提醒事项（UI 预览）",
    }
    return { tool: "reminders.list", text: `今天的待办已经按优先级列好了：\n\n\`\`\`todo\n${JSON.stringify(todo)}\n\`\`\`` }
  }
  if (p.includes("时区") || p.includes("世界时钟") || p.includes("几点")) {
    const clock = {
      title: "常用城市时间",
      me: "上海",
      items: [
        { city: "Seattle", offset: -8 },
        { city: "New York", offset: -5 },
        { city: "London", offset: 0 },
        { city: "Tokyo", offset: 9 },
      ],
    }
    return { tool: "time", text: `几个常用城市的实时对照：\n\n\`\`\`worldclock\n${JSON.stringify(clock)}\n\`\`\`` }
  }
  if (p.includes("地图") || p.includes("路线") || p.includes("导航") || lower.includes("map")) {
    const map = {
      title: "上海静安寺周边",
      markers: [
        { id: "m1", title: "静安寺", lat: 31.2232, lon: 121.4457, note: "地铁 2/7/14 号线" },
        { id: "m2", title: "静安嘉里中心", lat: 31.2248, lon: 121.4502, note: "步行约 5 分钟" },
      ],
    }
    return { tool: "maps.search", text: `已标出附近位置：\n\n\`\`\`map\n${JSON.stringify(map)}\n\`\`\`` }
  }
  if (p.includes("汇率") || lower.includes("usd") || lower.includes("fx")) {
    const fx = { from: "USD", to: "CNY", amount: 100, converted: 723.5, rate: 7.235, date: mockIsoDateOffset(0) }
    return { tool: "search", text: `按参考汇率换算如下：\n\n\`\`\`fx\n${JSON.stringify(fx)}\n\`\`\`` }
  }
  if (p.includes("房贷") || lower.includes("loan")) {
    const loan = { title: "等额本息试算", principal: 150, rate: 3.45, years: 30, method: "equal_payment" }
    return { tool: "calc", text: `按 150 万、3.45%、30 年试算结果如下：\n\n\`\`\`loan\n${JSON.stringify(loan)}\n\`\`\`` }
  }
  return {
    tool: "read",
    text: `收到：「${p}」。当前处于 UI 预览模式，已模拟桌面端对话与任务流。你也可以试试问我「上海天气」「查快递」「今天的待办」「看看邮件」「世界时钟」「静安寺地图」或「帮我发送邮件（触发审批）」。`,
  }
}

let mockBridgeActive = false
let mockHeartbeatTimer: ReturnType<typeof setInterval> | null = null

export function activateUiMockBridge(options: { getBots: () => Bot[] }): void {
  if (mockBridgeActive || nativeBridgeSeen) return
  mockBridgeActive = true

  let chatSeq = 100
  let taskSeq = 10
  let approvalMode: ApprovalMode = "ask"
  const pendingTimers = new Set<ReturnType<typeof setTimeout>>()
  const activeTaskTimers = new Map<string, ReturnType<typeof setTimeout>[]>()
  const taskEventMap = new Map<string, TaskDetail["events"]>()
  const soulStore = new Map<string, string>()

  const schedule = (fn: () => void, ms: number, taskId?: string) => {
    const timer = setTimeout(() => {
      pendingTimers.delete(timer)
      if (taskId) {
        const list = activeTaskTimers.get(taskId)
        if (list) activeTaskTimers.set(taskId, list.filter((t) => t !== timer))
      }
      if (!mockBridgeActive) return
      fn()
    }, ms)
    pendingTimers.add(timer)
    if (taskId) {
      activeTaskTimers.set(taskId, [...(activeTaskTimers.get(taskId) ?? []), timer])
    }
    return timer
  }

  const cancelTaskTimers = (taskId: string) => {
    const list = activeTaskTimers.get(taskId)
    if (!list) return
    for (const t of list) {
      clearTimeout(t)
      pendingTimers.delete(t)
    }
    activeTaskTimers.delete(taskId)
  }

  const now = Date.now()

  liveAccount.set({
    authenticated: true,
    name: "林深",
    email: "preview@example.com",
    user_id: "u_preview_01",
    expires_at: new Date(now + 30 * MOCK_DAY_MS).toISOString(),
  })

  liveConnectors.set({
    mail: true,
    calendar: true,
    reminders: true,
    gmail: false,
    outlook: false,
    location: true,
  })

  liveMailUnreadCount.set(3)
  liveMails.set([
    { id: "mail-1", sender: "产品设计组", subject: "Pally 桌面端导航走查纪要", date: "10:15", unread: true },
    { id: "mail-2", sender: "研发通知", subject: "[Pally] PR #218 构建通过", date: "09:32", unread: true },
    { id: "mail-3", sender: "李明", subject: "周四下午 3 点评审会议室变更", date: "08:50", unread: true },
    { id: "mail-4", sender: "云服务账单", subject: "11 月用量对账单已出", date: "昨天", unread: false },
  ])

  liveReminders.set([
    { id: "rem-1", title: "核对桌面端与 UI 模式交互一致性", due: mockTodayAt(15, 0), priority: 1, list: "工作", completed: false },
    { id: "rem-2", title: "回复设计组走查邮件", due: mockTodayAt(17, 30), priority: 5, list: "工作", completed: false },
    { id: "rem-3", title: "晚上取顺丰快递", due: mockTodayAt(19, 0), priority: 9, list: "生活", completed: false },
  ])

  liveCalendarEvents.set([
    { id: "cal-1", title: "产品与前端日会", start: mockTodayAt(10, 30), end: mockTodayAt(11, 0), location: "线上会议", calendar: "工作" },
    { id: "cal-2", title: "Pally 桌面端交互走查", start: mockTodayAt(15, 0), end: mockTodayAt(16, 0), location: "3F 玻璃会议室", calendar: "工作" },
    { id: "cal-3", title: "周度复盘与下周排期", start: mockTodayAt(17, 30), end: mockTodayAt(18, 15), location: "线上会议", calendar: "工作" },
  ])

  liveResources.set({
    model: { provider: "anthropic", model: "claude-3-7-sonnet", base_url: null, offline: false },
    plugins: [{ id: "pally-kit", version: "0.6.0", requires: [], provides: ["cards", "ask_user"], hooks: ["pre_tool"], disabled: false }],
    tools: [
      { name: "read", declared_risk: "R1", retryable: true },
      { name: "search", declared_risk: "R1", retryable: true },
      { name: "mail.list", declared_risk: "R1", retryable: true },
      { name: "mail.send", declared_risk: "R2", retryable: false },
    ],
    storage: { data_dir: "pally-preview/data", work_dir: "pally-preview/workspace", db_bytes: 2_480_128, retention_days: 90 },
    relay: "wss://relay.example.com",
  })

  liveDeliverables.set([
    { path: "reports/季度产品复盘.md", name: "季度产品复盘.md", dir: "reports", bytes: 18_420, task_id: "t_mock_done_1", task_title: "整理 Q4 产品复盘文档", created_at: now - 2 * 3600_000 },
    { path: "data/预算对比表.csv", name: "预算对比表.csv", dir: "data", bytes: 6_144, task_id: "t_mock_done_2", task_title: "汇总本月订阅与云服务开销", created_at: now - 5 * 3600_000 },
  ])
  liveDevServers.set([])

  liveTasks.set([
    { id: "t_mock_done_1", title: "整理 Q4 产品复盘文档", state: "succeeded", needs_human: false, created_at: now - 3 * 3600_000, updated_at: now - 2 * 3600_000, result: "已生成《季度产品复盘.md》，包含核心指标、问题列表与下月优先级。", activity: null },
    { id: "t_mock_done_2", title: "汇总本月订阅与云服务开销", state: "succeeded", needs_human: false, created_at: now - 6 * 3600_000, updated_at: now - 5 * 3600_000, result: "已导出预算对比表，总支出较上月下降 8.4%。", activity: null },
  ])
  taskEventMap.set("t_mock_done_1", [
    { event_id: "e1", seq: 1, created_at: now - 3 * 3600_000, kind: "task_created", payload: { source: "ui" } },
    { event_id: "e2", seq: 2, created_at: now - 2.6 * 3600_000, kind: "tool_started", payload: { tool: "read", target: "notes/q4.md" } },
    { event_id: "e3", seq: 3, created_at: now - 2.4 * 3600_000, kind: "tool_finished", payload: { tool: "read", ok: true } },
    { event_id: "e4", seq: 4, created_at: now - 2 * 3600_000, kind: "task_succeeded", payload: { deliverable: "reports/季度产品复盘.md" } },
  ])
  taskEventMap.set("t_mock_done_2", [
    { event_id: "e5", seq: 1, created_at: now - 6 * 3600_000, kind: "task_created", payload: { source: "ui" } },
    { event_id: "e6", seq: 2, created_at: now - 5 * 3600_000, kind: "task_succeeded", payload: { deliverable: "data/预算对比表.csv" } },
  ])

  liveTaskInbox.set([])
  liveSuggestions.set([
    { id: "sug-1", source: "calendar", title: "下午 3 点桌面端走查前准备会议议程", detail: "检测到你今天 15:00 有「Pally 桌面端交互走查」，可提前汇总最近 5 条 UI 改动清单。", risk: "R1", reason: "日程提醒 · 距开会还有约 3 小时", status: "pending", created_at: now - 20 * 60_000 },
  ])
  liveFedInbox.set([])
  liveFedPeers.set([])
  liveFedRules.set([])

  const mockImports: ModelImportCandidate[] = [
    { id: "imp-anthropic", source: "Claude Code", provider: "anthropic", api: "anthropic", base_url: "https://example.com/anthropic", model: "claude-3-7-sonnet", model_label: "Claude 3.7 Sonnet", context_window: 200_000, has_key: true },
    { id: "imp-openai", source: "Cursor", provider: "openai", api: "openai", base_url: "https://example.com/openai", model: "gpt-4o", model_label: "GPT-4o", context_window: 128_000, has_key: true },
    { id: "imp-gemini", source: "Gemini CLI", provider: "google", api: "google", base_url: "https://example.com/google", model: "gemini-2.5-pro", model_label: "Gemini 2.5 Pro", context_window: 1_000_000, has_key: true },
  ]
  modelImports.set(mockImports)

  modelProfiles.set({
    default: { provider: "anthropic", id: "claude-3-7-sonnet", base_url: null },
    profiles: [
      { id: "prof-claude", provider: "anthropic", model: "claude-3-7-sonnet", base_url: null, label: "Claude 3.7 Sonnet", context_window: 200_000, created_at: now - 7 * MOCK_DAY_MS },
      { id: "prof-gpt4o", provider: "openai", model: "gpt-4o", base_url: null, label: "GPT-4o", context_window: 128_000, created_at: now - 5 * MOCK_DAY_MS },
      { id: "prof-gemini", provider: "google", model: "gemini-2.5-pro", base_url: null, label: "Gemini 2.5 Pro", context_window: 1_000_000, created_at: now - 2 * MOCK_DAY_MS },
    ],
  })

  const mockContextTokens = new Map<string, number>()
  let mcpServers: McpServerInfo[] = [
    { name: "workspace-docs", transport: "http", url: "https://example.com/mcp", header_keys: [] },
  ]
  let skills: SkillInfo[] = [
    { id: "skill-summary", name: "会议纪要规范", instructions: "整理会议纪要时按「结论 / 待办 / 风险」三段输出，待办标注负责人与截止时间。", enabled: true },
    { id: "skill-concise", name: "简洁中文回复", instructions: "优先给直接结论，再用项目符号补充关键依据，避免冗余寒暄。", enabled: true },
  ]
  let permissionDevices: PermissionDeviceView[] = [
    { id: "dev-iphone-1", name: "林深的 iPhone 16 Pro", created_at: now - 14 * MOCK_DAY_MS, revoked_at: null, last_seen: now - 18 * 60_000 },
  ]
  let permissionRules: PermissionRuleView[] = [
    { id: "rule-1", peer: "设计组协作 Bot", fields: ["日程忙闲", "项目里程碑"], mode: "read_only", expires_at: now + 15 * MOCK_DAY_MS, revoked_at: null },
  ]

  const memoryStore = new Map<string, MockMemoryItem[]>()
  let legacySharedMemories: MockMemoryItem[] = [
    { id: "mem-legacy-1", agent_id: "legacy_shared", content: "周报固定在每周五 17:00 前提交，格式采用「本周完成 / 下周计划 / 阻塞项」。", source: "assistant", created_at: now - 20 * MOCK_DAY_MS, updated_at: now - 20 * MOCK_DAY_MS, last_accessed: now - 3 * MOCK_DAY_MS, expires_at: null },
  ]
  const ensureBotMemories = (agentId: string): MockMemoryItem[] => {
    if (!memoryStore.has(agentId)) {
      memoryStore.set(agentId, [
        { id: `mem-${agentId}-1`, agent_id: agentId, content: "用户偏好简体中文交流，UI 卡片优先参考 Apple Widget 风格，留白舒展。", source: "user", source_task_title: "界面设计规范讨论", created_at: now - 6 * MOCK_DAY_MS, updated_at: now - 2 * MOCK_DAY_MS, last_accessed: now - 3600_000, expires_at: null },
        { id: `mem-${agentId}-2`, agent_id: agentId, content: "默认工作时区为上海（UTC+8），会议尽量安排在工作日上午 10:00–12:00 或下午 14:30–17:30。", source: "assistant", source_task_title: "日程习惯同步", created_at: now - 4 * MOCK_DAY_MS, updated_at: now - 4 * MOCK_DAY_MS, last_accessed: now - 12 * 3600_000, expires_at: now + 26 * MOCK_DAY_MS },
      ])
    }
    return memoryStore.get(agentId)!
  }

  let imState: ImStatus = {
    provider: "feishu",
    connected: true,
    account: { app_id: "cli_preview_001", domain: "feishu", added_at: now - 9 * MOCK_DAY_MS },
    providers: [
      { provider: "feishu", connected: true, account: { app_id: "cli_preview_001", domain: "feishu", added_at: now - 9 * MOCK_DAY_MS }, bot_id: null },
      { provider: "lark", connected: false, account: null, bot_id: null },
      { provider: "dingtalk", connected: false, account: null, bot_id: null },
      { provider: "wechat", connected: false, account: null, bot_id: null },
      { provider: "telegram", connected: false, account: null, bot_id: null },
      { provider: "slack", connected: false, account: null, bot_id: null },
    ],
  }
  const imChatsMap: Record<ImProviderId, MockImChat[]> = {
    feishu: [
      { chat_id: "oc_prod_01", name: "Pally 产品研发群", description: "桌面端与移动端同步", chat_mode: "group", chat_type: "group", external: false },
      { chat_id: "oc_dm_01", name: "产品设计 · 陈晨", description: "私聊", chat_mode: "p2p", chat_type: "p2p", external: false },
    ],
    lark: [
      { chat_id: "oc_lark_01", name: "Global Product Sync", description: "Lark Group", chat_mode: "group", chat_type: "group", external: false },
    ],
    dingtalk: [{ chat_id: "dt_01", name: "项目交付群", description: "钉钉群聊", chat_mode: "group", chat_type: "group", external: false, cached: true }],
    wechat: [{ chat_id: "wx_01", name: "微信 ClawBot", description: "个人微信单聊", chat_mode: "p2p", chat_type: "p2p", external: false, cached: true }],
    telegram: [{ chat_id: "tg_01", name: "@pally_preview_bot", description: "Telegram 私聊", chat_mode: "p2p", chat_type: "p2p", external: false, cached: true }],
    slack: [{ chat_id: "sl_01", name: "#pally-dev", description: "Slack 频道", chat_mode: "group", chat_type: "group", external: false, cached: true }],
  }
  const imMessagesMap = new Map<string, MockImMessage[]>([
    [
      "feishu:oc_prod_01",
      [
        { message_id: "im-1", chat_id: "oc_prod_01", sender: "陈晨", sender_type: "user", outgoing: false, msg_type: "text", text: "今天下午 3 点走查桌面端侧栏和历史浮层，大家记得拉最新代码～", created_at: now - 45 * 60_000 },
        { message_id: "im-2", chat_id: "oc_prod_01", sender: "Pally 机器人", sender_type: "bot", outgoing: true, msg_type: "text", text: "收到，已把今天的 3 项走查清单整理进待办并同步到桌面端。", created_at: now - 42 * 60_000 },
      ],
    ],
    [
      "feishu:oc_dm_01",
      [{ message_id: "im-3", chat_id: "oc_dm_01", sender: "陈晨", sender_type: "user", outgoing: false, msg_type: "text", text: "WorldClock 卡片的新圆角和昼夜配色效果很赞！", created_at: now - 90 * 60_000 }],
    ],
  ])
  const imScanTick = new Map<string, number>()
  const collabGroups: CollaborationGroup[] = []
  let collabPreviewSeq = 1
  const currentAssistants = () => untracked(options.getBots).map((b) => ({ id: b.id, name: b.name }))

  const handleSettingsApi = (requestId: string, op: SettingsOp, body: unknown) => {
    const b = (body && typeof body === "object" ? body : {}) as Record<string, unknown>
    const reply = (ok: boolean, data?: unknown, error?: string) => {
      schedule(() => settleSettingsResult({ ok, requestId, data, error }), 40)
    }

    switch (op) {
      case "policy.status":
        reply(true, { mode: approvalMode })
        return
      case "policy.mode":
        approvalMode = b.mode === "allow_all" ? "allow_all" : "ask"
        reply(true, { mode: approvalMode })
        return
      case "mcp.list":
        reply(true, [...mcpServers])
        return
      case "mcp.save": {
        const name = String(b.name ?? "").trim()
        if (!name) {
          reply(false, undefined, "名称不能为空")
          return
        }
        const isHttp = typeof b.url === "string" && b.url.trim().length > 0
        const entry: McpServerInfo = {
          name,
          transport: isHttp ? "http" : "stdio",
          command: typeof b.command === "string" ? b.command : undefined,
          args: Array.isArray(b.args) ? (b.args as string[]) : [],
          env_keys: b.env && typeof b.env === "object" ? Object.keys(b.env as Record<string, unknown>) : [],
          url: isHttp ? String(b.url) : undefined,
          header_keys: b.headers && typeof b.headers === "object" ? Object.keys(b.headers as Record<string, unknown>) : [],
        }
        mcpServers = [...mcpServers.filter((s) => s.name !== name), entry]
        reply(true, [...mcpServers])
        return
      }
      case "mcp.remove": {
        const name = String(b.name ?? "")
        mcpServers = mcpServers.filter((s) => s.name !== name)
        reply(true, [...mcpServers])
        return
      }
      case "mcp.test":
        reply(true, { tools: [["search", "检索资料"], ["read_file", "读取文档"], ["list_dir", "列出目录"]] })
        return
      case "browser.status":
        reply(true, { installed: true, version: "0.4.2" })
        return
      case "desktop.status":
        reply(true, { installed: true, version: "0.3.1", permissions: { accessibility: true, screen_recording: true } })
        return
      case "skills.list":
        reply(true, [...skills])
        return
      case "skills.save": {
        const id = typeof b.id === "string" && b.id ? b.id : `skill-${Date.now().toString(36)}`
        const next: SkillInfo = { id, name: String(b.name ?? "未命名技能"), instructions: String(b.instructions ?? ""), enabled: b.enabled !== false }
        skills = skills.some((s) => s.id === id) ? skills.map((s) => (s.id === id ? next : s)) : [next, ...skills]
        reply(true, [...skills])
        return
      }
      case "skills.toggle": {
        const id = String(b.id ?? "")
        skills = skills.map((s) => (s.id === id ? { ...s, enabled: b.enabled === true } : s))
        reply(true, [...skills])
        return
      }
      case "skills.remove": {
        const id = String(b.id ?? "")
        skills = skills.filter((s) => s.id !== id)
        reply(true, [...skills])
        return
      }
      case "agent.register":
        reply(true, { ok: true })
        return
      case "memory.list": {
        const agentId = String(b.agent_id ?? "")
        reply(true, { memories: [...ensureBotMemories(agentId), ...legacySharedMemories] })
        return
      }
      case "memory.update": {
        const id = String(b.id ?? "")
        const agentId = String(b.agent_id ?? "")
        const updated = ensureBotMemories(agentId).map((m) =>
          m.id === id
            ? { ...m, content: String(b.content ?? m.content), source: "user", updated_at: Date.now(), expires_at: b.expires_at === null ? null : typeof b.expires_at === "number" ? b.expires_at : m.expires_at }
            : m,
        )
        memoryStore.set(agentId, updated)
        reply(true, { ok: true })
        return
      }
      case "memory.delete": {
        const id = String(b.id ?? "")
        const agentId = String(b.agent_id ?? "")
        const list = ensureBotMemories(agentId)
        const next = list.filter((m) => m.id !== id)
        memoryStore.set(agentId, next)
        reply(true, { deleted: next.length !== list.length })
        return
      }
      case "memory.migrate": {
        const id = String(b.id ?? "")
        const agentId = String(b.agent_id ?? "")
        const target = legacySharedMemories.find((m) => m.id === id)
        if (!target) {
          reply(true, { migrated: false })
          return
        }
        legacySharedMemories = legacySharedMemories.filter((m) => m.id !== id)
        memoryStore.set(agentId, [{ ...target, agent_id: agentId, updated_at: Date.now() }, ...ensureBotMemories(agentId)])
        reply(true, { migrated: true })
        return
      }
      case "permissions.devices":
        reply(true, [...permissionDevices])
        return
      case "permissions.device.revoke": {
        const id = String(b.device_id ?? "")
        permissionDevices = permissionDevices.map((d) => (d.id === id ? { ...d, revoked_at: Date.now() } : d))
        reply(true, { ok: true })
        return
      }
      case "permissions.rules":
        reply(true, { rules: [...permissionRules] })
        return
      case "permissions.rule.revoke": {
        const id = String(b.id ?? "")
        permissionRules = permissionRules.map((r) => (r.id === id ? { ...r, revoked_at: Date.now() } : r))
        reply(true, { ok: true })
        return
      }
      case "device.pair.start":
        reply(true, { pairing_url: `pally-preview://pair/${Math.random().toString(36).slice(2, 10)}`, expires_at: Date.now() + 10 * 60_000 })
        return
      case "diagnostics.run": {
        const conns = liveConnectors()
        reply(true, {
          generated_at: Date.now(),
          checks: [
            { id: "local_service", label: "本机服务", status: "ok", summary: "UI 预览模拟桥运行正常（桌面端一致模式）" },
            { id: "relay", label: "云端中转 Relay", status: "ok", summary: "已连接中转服务（模拟延迟 24ms）" },
            {
              id: "devices",
              label: "已配对设备",
              status: permissionDevices.some((d) => d.revoked_at === null) ? "ok" : "not_configured",
              summary: permissionDevices.some((d) => d.revoked_at === null) ? "已配对 1 台移动设备" : "尚未配对手机",
              action: permissionDevices.some((d) => d.revoked_at === null) ? undefined : "pair_device",
            },
            { id: "connector:mail", label: "Apple 邮件", status: conns.mail ? "ok" : "not_configured", summary: conns.mail ? "已授权并可读取收件箱摘要" : "尚未连接", action: conns.mail ? undefined : "connect_connector", resource_id: "mail" },
            { id: "connector:calendar", label: "Apple 日历", status: conns.calendar ? "ok" : "not_configured", summary: conns.calendar ? "已授权并可读取今日日程" : "尚未连接", action: conns.calendar ? undefined : "connect_connector", resource_id: "calendar" },
            { id: "desktop_perms", label: "macOS 桌面权限", status: "ok", summary: "辅助功能与屏幕录制已就绪（模拟）" },
          ],
        })
        return
      }
      case "im.status":
        reply(true, { ...imState, providers: imState.providers?.map((p) => ({ ...p })) })
        return
      case "im.connect": {
        const provider = (b.provider as ImProviderId) || "feishu"
        const appId = String(b.app_id || `${provider}_bot_${Math.random().toString(36).slice(2, 6)}`)
        const account = { app_id: appId, domain: (b.domain as "feishu" | "lark" | undefined) ?? null, added_at: Date.now() }
        imState = {
          ...imState,
          connected: provider === "feishu" ? true : imState.connected,
          account: provider === "feishu" ? account : imState.account,
          providers: imState.providers?.map((p) => (p.provider === provider ? { ...p, connected: true, account } : p)),
        }
        reply(true, { ...imState, providers: imState.providers?.map((p) => ({ ...p })) })
        return
      }
      case "im.disconnect": {
        const provider = (b.provider as ImProviderId) || "feishu"
        imState = {
          ...imState,
          connected: provider === "feishu" ? false : imState.connected,
          account: provider === "feishu" ? null : imState.account,
          providers: imState.providers?.map((p) => (p.provider === provider ? { ...p, connected: false, account: null, bot_id: null } : p)),
        }
        reply(true, { ok: true })
        return
      }
      case "im.bind": {
        const provider = (b.provider as ImProviderId) || "feishu"
        const botId = typeof b.bot_id === "string" ? b.bot_id : null
        imState = { ...imState, providers: imState.providers?.map((p) => (p.provider === provider ? { ...p, bot_id: botId } : p)) }
        reply(true, { ok: true })
        return
      }
      case "im.chats":
        reply(true, { chats: imChatsMap[(b.provider as ImProviderId) || "feishu"] ?? [] })
        return
      case "im.messages":
        reply(true, { messages: imMessagesMap.get(`${(b.provider as ImProviderId) || "feishu"}:${String(b.chat_id ?? "")}`) ?? [] })
        return
      case "im.send": {
        const provider = (b.provider as ImProviderId) || "feishu"
        const chatId = String(b.chat_id ?? "")
        const key = `${provider}:${chatId}`
        imMessagesMap.set(key, [...(imMessagesMap.get(key) ?? []), { message_id: `im-${Date.now().toString(36)}`, chat_id: chatId, sender: "我", sender_type: "user", outgoing: true, msg_type: "text", text: String(b.text ?? ""), created_at: Date.now() }])
        reply(true, { ok: true })
        return
      }
      case "im.scan.start":
        imScanTick.set(String(b.provider ?? "feishu"), 0)
        reply(true, { ok: true })
        return
      case "im.scan.cancel":
        imScanTick.delete(String(b.provider ?? "feishu"))
        reply(true, { ok: true })
        return
      case "im.scan.verify":
        reply(true, { ok: true })
        return
      case "im.scan.poll": {
        const provider = (b.provider as ImProviderId) || "feishu"
        const count = (imScanTick.get(provider) ?? 0) + 1
        imScanTick.set(provider, count)
        if (count >= 3) {
          imScanTick.delete(provider)
          const domain = provider === "feishu" ? ("feishu" as const) : provider === "lark" ? ("lark" as const) : null
          const account = { app_id: `${provider}_scan_${Date.now().toString(36).slice(-4)}`, domain, added_at: Date.now() }
          imState = {
            ...imState,
            connected: provider === "feishu" ? true : imState.connected,
            account: provider === "feishu" ? account : imState.account,
            providers: imState.providers?.map((p) => (p.provider === provider ? { ...p, connected: true, account } : p)),
          }
          reply(true, { phase: "connected", message: "扫码授权成功（UI 预览）" })
        } else {
          reply(true, { phase: "qr_ready", qr_url: `pally-preview://scan/${provider}/${Date.now()}`, expire_in_secs: 180, message: "UI 预览模式：约 4 秒后自动模拟扫码完成" })
        }
        return
      }
      default:
        reply(true, { ok: true })
    }
  }

  const handleCollaboration = (method: string, args: Record<string, unknown>) => {
    const requestId = String(args.requestId ?? "")
    const respond = (ok: boolean, data?: unknown, error?: string) => {
      schedule(() => settleCollaborationResult({ requestId, ok, data, error }), 30)
    }

    if (method === "collaboration.groups.list") {
      respond(true, { groups: [...collabGroups], assistants: currentAssistants(), currentUserId: "u_preview_01" })
      return
    }
    if (method === "collaboration.groups.get") {
      const g = collabGroups.find((item) => item.id === args.groupId)
      if (!g) respond(false, undefined, "群组不存在")
      else respond(true, { ...g })
      return
    }
    if (method === "collaboration.groups.create") {
      const memberIds = Array.isArray(args.memberIds) ? (args.memberIds as string[]) : []
      const assistants = currentAssistants()
      const group: CollaborationGroup = {
        id: `grp-${Date.now().toString(36)}`,
        title: String(args.title || "新建协作群组"),
        ownerUserId: "u_preview_01",
        revision: 1,
        members: [
          { id: "u_preview_01", name: "我", actorType: "user", role: "owner", status: "active" },
          ...memberIds.map((id) => ({ id, name: assistants.find((a) => a.id === id)?.name ?? id, actorType: "assistant" as const, role: "member" as const, status: "active" })),
        ],
        messages: [{ id: `gm-${Date.now().toString(36)}`, senderId: "system", senderName: "系统", senderType: "assistant", body: "群组已创建，可以开始协作派发任务。", createdAt: Date.now(), attachments: [] }],
        tasks: [],
      }
      collabGroups.unshift(group)
      respond(true, group)
      return
    }
    if (method === "collaboration.groups.messages.send") {
      const g = collabGroups.find((item) => item.id === args.groupId)
      if (!g) {
        respond(false, undefined, "群组不存在")
        return
      }
      const body = String(args.body ?? "")
      const msg = { id: `gm-${Date.now().toString(36)}`, senderId: "u_preview_01", senderName: "我", senderType: "user" as const, body, createdAt: Date.now(), attachments: [] }
      g.messages = [...g.messages, msg]
      g.revision += 1
      const firstAssistant = g.members.find((m) => m.actorType === "assistant")
      if (firstAssistant) {
        schedule(() => {
          g.messages = [...g.messages, { id: `gm-${Date.now().toString(36)}r`, senderId: firstAssistant.id, senderName: firstAssistant.name, senderType: "assistant", body: `收到：「${body}」，我来协同跟进这项安排。`, createdAt: Date.now(), attachments: [] }]
          g.revision += 1
        }, 650)
      }
      respond(true, msg)
      return
    }
    if (method === "collaboration.context.preview") {
      const g = collabGroups.find((item) => item.id === args.groupId)
      const msgIds = Array.isArray(args.messageIds) ? (args.messageIds as string[]) : []
      const preview: CollaborationContextPreview = {
        previewId: `prev-${collabPreviewSeq++}`,
        recipientAgentId: String(args.recipientAgentId ?? ""),
        items: (g?.messages ?? []).filter((m) => msgIds.includes(m.id)).map((m) => ({ kind: "message", id: m.id, label: `${m.senderName} 的消息`, safeExcerpt: m.body.slice(0, 80), access: "read_only" })),
        requestedActions: ["read_context"],
        effectiveActions: ["read_context"],
        deniedActions: [],
        accessMode: "read_only",
        previewExpiresAt: Date.now() + 10 * 60_000,
        accessTtlMaxSeconds: 3600,
        state: "preview_only",
      }
      respond(true, preview)
      return
    }
    if (method === "collaboration.assignments.create") {
      const g = collabGroups.find((item) => item.id === args.groupId)
      if (!g) {
        respond(false, undefined, "群组不存在")
        return
      }
      const assignmentId = `asgn-${Date.now().toString(36)}`
      const recipientId = String(args.recipientAgentId ?? "")
      const recipient = g.members.find((m) => m.id === recipientId)
      g.tasks = [{ id: assignmentId, runId: `run-${assignmentId}`, title: String(args.title || "协作任务"), createdBy: "我", assignedTo: recipient?.name ?? recipientId, assignedToId: recipientId, status: "running", canCancel: true, canResume: false, contextAccess: "active", contextExpiresAt: Date.now() + 3600_000 }, ...g.tasks]
      g.revision += 1
      respond(true, { assignmentId, status: "running", runId: `run-${assignmentId}`, runStatus: "running" })
      return
    }
    if (method === "collaboration.assignments.cancel") {
      const g = collabGroups.find((item) => item.id === args.groupId)
      if (g) {
        g.tasks = g.tasks.map((t) => (t.id === args.assignmentId ? { ...t, status: "cancelled", canCancel: false, contextAccess: "revoked" } : t))
        g.revision += 1
      }
      respond(true, { assignmentId: String(args.assignmentId ?? ""), status: "cancelled" })
      return
    }
    respond(true, [])
  }

  const handleChatSend = (args: Record<string, unknown>) => {
    const prompt = String(args.prompt ?? "").trim()
    const botId = String(args.botId ?? "")
    if (!botId || !prompt) return

    const userSeq = ++chatSeq
    chatSendReceipt.set({ botId, userSeq })

    const taskId = `t_mock_${++taskSeq}_${Date.now().toString(36)}`
    const createdAt = Date.now()
    const replySpec = makeMockReply(prompt)
    const taskTitle = `bot:${botId}:${prompt}`

    liveTasks.update((list) => [{ id: taskId, title: taskTitle, state: "queued", needs_human: false, created_at: createdAt, updated_at: createdAt, activity: null }, ...list])
    taskEventMap.set(taskId, [{ event_id: `${taskId}:1`, seq: 1, created_at: createdAt, kind: "task_created", payload: { botId, prompt } }])

    const patchTask = (patch: Partial<LiveTask>) => {
      liveTasks.update((list) => list.map((t) => (t.id === taskId ? { ...t, ...patch, updated_at: Date.now() } : t)))
    }

    const pushReplyRow = (text: string) => {
      const seq = ++chatSeq
      chatFeed.update((rows) => [...rows.slice(-49), { seq, bot_id: botId, text, task_id: taskId, source_message_id: `msg_${taskId}`, created_at: Date.now() }])
      const prevTokens = mockContextTokens.get(botId) ?? 18_400
      mockContextTokens.set(botId, Math.min(180_000, prevTokens + 1200 + prompt.length * 18))
    }

    schedule(() => {
      patchTask({ state: "running", activity: { kind: "tool_started", tool: replySpec.tool, seq: 1, at: Date.now() } })
      taskEventMap.set(taskId, [...(taskEventMap.get(taskId) ?? []), { event_id: `${taskId}:2`, seq: 2, created_at: Date.now(), kind: "tool_started", payload: { tool: replySpec.tool } }])
    }, 180, taskId)

    if (replySpec.needsApproval && approvalMode === "ask") {
      schedule(() => {
        const approval: LiveApproval = {
          id: `apr_${taskId}`,
          task_id: taskId,
          action: "发送外部消息 / 高风险变更",
          resource: prompt.slice(0, 60),
          risk: "R2",
          requires_second_factor: false,
          expires_at: Date.now() + 5 * 60_000,
          normalized_parameters_hash: `mock-${taskId.slice(-8)}`,
        }
        liveApprovals.update((list) => [approval, ...list])
        patchTask({ state: "waiting_approval", needs_human: true, activity: { kind: "approval_requested", seq: 2, at: Date.now() } })
      }, 650, taskId)
      return
    }

    if (replySpec.needsAsk) {
      schedule(() => {
        const ask: LiveAsk = {
          request_id: `ask_${taskId}`,
          task_id: taskId,
          created_at: Date.now(),
          ui: { kind: "selector", question: "希望我按哪种节奏推进？", choices: ["直接给我结论版", "附带详细步骤与卡片", "先做一版草稿再确认"], allow_multiple: false },
        }
        liveAsks.update((list) => [ask, ...list])
      }, 550, taskId)
      return
    }

    schedule(() => {
      taskEventMap.set(taskId, [
        ...(taskEventMap.get(taskId) ?? []),
        { event_id: `${taskId}:3`, seq: 3, created_at: Date.now(), kind: "tool_finished", payload: { tool: replySpec.tool, ok: true } },
        { event_id: `${taskId}:4`, seq: 4, created_at: Date.now(), kind: "task_succeeded", payload: { ok: true } },
      ])
      patchTask({ state: "succeeded", result: replySpec.text.slice(0, 120), activity: null })
      ingestTaskTerminal(JSON.stringify({ task_id: taskId, state: "succeeded" }))
      pushReplyRow(replySpec.text)
    }, 900, taskId)
  }

  const handleCommand = (name: string, rawArgs?: unknown): boolean => {
    const args = (rawArgs && typeof rawArgs === "object" ? rawArgs : {}) as Record<string, unknown>

    if (name.startsWith("collaboration.")) {
      handleCollaboration(name, args)
      return true
    }

    switch (name) {
      case "chatSend":
        handleChatSend(args)
        return true
      case "cancelTask": {
        const taskId = String(args.taskId ?? "")
        if (taskId) {
          cancelTaskTimers(taskId)
          liveTasks.update((list) => list.map((t) => (t.id === taskId ? { ...t, state: "cancelled", activity: null, updated_at: Date.now() } : t)))
          ingestTaskTerminal(JSON.stringify({ task_id: taskId, state: "cancelled" }))
        }
        return true
      }
      case "decideApproval": {
        const id = String(args.id ?? "")
        const approved = args.approved === true
        const target = liveApprovals().find((a) => a.id === id)
        liveApprovals.update((list) => list.filter((a) => a.id !== id))
        schedule(() => {
          approvalDecision.set({ id, approved, ok: true })
          if (target) {
            const nextState = approved ? "succeeded" : "rejected"
            liveTasks.update((list) => list.map((t) => (t.id === target.task_id ? { ...t, state: nextState, needs_human: false, activity: null, result: approved ? "已获批准并完成执行。" : "你已拒绝该操作。", updated_at: Date.now() } : t)))
            ingestTaskTerminal(JSON.stringify({ task_id: target.task_id, state: nextState }))
            const task = liveTasks().find((t) => t.id === target.task_id)
            const match = task?.title.match(/^bot:([^:]+):/)
            if (match?.[1]) {
              const seq = ++chatSeq
              chatFeed.update((rows) => [...rows.slice(-49), { seq, bot_id: match[1]!, text: approved ? "审批已通过，操作已完成（UI 预览模式）。" : "已按你的决定取消该操作。", task_id: target.task_id, source_message_id: `msg_${target.task_id}_apr`, created_at: Date.now() }])
            }
          }
        }, 120)
        return true
      }
      case "askAnswer": {
        const requestId = String(args.requestId ?? "")
        const target = liveAsks().find((a) => a.request_id === requestId)
        liveAsks.update((list) => list.filter((a) => a.request_id !== requestId))
        if (target?.task_id) {
          const picked = Array.isArray(args.values) ? (args.values as string[]).join("、") : String(args.text ?? "已确认")
          const task = liveTasks().find((t) => t.id === target.task_id)
          const match = task?.title.match(/^bot:([^:]+):/)
          schedule(() => {
            liveTasks.update((list) => list.map((t) => (t.id === target.task_id ? { ...t, state: "succeeded", activity: null, updated_at: Date.now() } : t)))
            ingestTaskTerminal(JSON.stringify({ task_id: target.task_id!, state: "succeeded" }))
            if (match?.[1]) {
              const seq = ++chatSeq
              chatFeed.update((rows) => [...rows.slice(-49), { seq, bot_id: match[1]!, text: `好的，已按「${picked}」继续为你处理。`, task_id: target.task_id, source_message_id: `msg_${target.task_id}_ask`, created_at: Date.now() }])
            }
          }, 260)
        }
        return true
      }
      case "taskDetail": {
        const taskId = String(args.taskId ?? "")
        schedule(() => {
          const task = liveTasks().find((t) => t.id === taskId)
          taskDetail.set(
            task
              ? { task: { ...task, created_at: task.created_at ?? task.updated_at }, events: taskEventMap.get(taskId) ?? [{ event_id: `${taskId}:e0`, seq: 1, created_at: task.updated_at, kind: "task_created", payload: { title: task.title } }] }
              : null,
          )
          taskDetailLoading.set(false)
        }, 80)
        return true
      }
      case "clearSession": {
        const taskId = String(args.taskId ?? "")
        schedule(() => sessionClearResult.set({ taskId, ok: true, error: null }), 80)
        return true
      }
      case "resumeTask": {
        const taskId = String(args.taskId ?? "")
        schedule(() => {
          taskResumeResult.set({ id: taskId, ok: true })
          liveTaskInbox.update((items) => items.filter((i) => i.task_id !== taskId))
        }, 120)
        return true
      }
      case "suggestDecide": {
        const id = String(args.id ?? "")
        liveSuggestions.update((list) => list.filter((s) => s.id !== id))
        return true
      }
      case "fedMarkRead": {
        const id = String(args.id ?? "")
        liveFedInbox.update((list) => list.map((m) => (m.message_id === id ? { ...m, read: true } : m)))
        return true
      }
      case "fedShare": {
        const peers = Array.isArray(args.peers) ? (args.peers as string[]) : []
        const fields = args.fields && typeof args.fields === "object" ? Object.keys(args.fields as Record<string, unknown>) : []
        schedule(() => fedShareResult.set({ ok: true, error: null, delivered: peers, results: peers.map((peer) => ({ peer, sent_fields: fields, skipped_fields: [] })) }), 120)
        return true
      }
      case "modelProfiles":
        modelProfiles.update((cur) => (cur ? { ...cur } : cur))
        return true
      case "modelImportScan":
        schedule(() => modelImports.set([...mockImports]), 150)
        return true
      case "modelImportApply": {
        const id = String(args.id ?? "")
        const setDefault = args.setDefault !== false
        const found = mockImports.find((c) => c.id === id)
        schedule(() => {
          if (!found) {
            modelImportState.set({ busy: false, appliedId: null, error: "未找到对应模型候选项" })
            return
          }
          modelProfiles.update((cur) => {
            const profiles = cur?.profiles ?? []
            const exists = profiles.some((p) => p.model === found.model && p.provider === found.provider)
            const nextProfiles = exists
              ? profiles
              : [...profiles, { id: `prof-${found.id}`, provider: found.provider, model: found.model, base_url: null, label: found.model_label ?? found.model, context_window: found.context_window ?? 128_000, created_at: Date.now() }]
            return {
              default: setDefault ? { provider: found.provider, id: found.model, base_url: null } : (cur?.default ?? { provider: found.provider, id: found.model, base_url: null }),
              profiles: nextProfiles,
            }
          })
          modelImportState.set({ busy: false, appliedId: id, error: null })
        }, 200)
        return true
      }
      case "usageDaily": {
        const botId = String(args.botId ?? "")
        const days = typeof args.days === "number" ? args.days : 30
        schedule(() => {
          if (botId === "") {
            accountUsageDaily.set({ days, bot: null, daily: buildMockDailyUsage(days, 3), context: null })
            accountUsageStatus.set("ready")
          } else {
            const tokens = mockContextTokens.get(botId) ?? 24_600
            usageDaily.set({
              botId,
              days,
              bot: botId,
              daily: buildMockDailyUsage(days, botId.length),
              context: { tokens, model: "claude-3-7-sonnet", window: 200_000, updated_at: Date.now(), recent: [6200, 9400, 11800, 14100, 15900, 18200, 19400, 21100, 22400, 23100, 24000, tokens] },
            })
          }
        }, 60)
        return true
      }
      case "soulGet": {
        const botId = String(args.botId ?? "")
        schedule(() => {
          const content = soulStore.get(botId) ?? untracked(options.getBots).find((b) => b.id === botId)?.soul ?? "回答直接、有条理，优先给出可执行方案。"
          soulResult.set({ ok: true, botId, content })
        }, 60)
        return true
      }
      case "soulSet": {
        const botId = String(args.botId ?? "")
        const content = String(args.content ?? "")
        soulStore.set(botId, content)
        schedule(() => soulResult.set({ ok: true, botId, content }), 80)
        return true
      }
      case "connectorConnect": {
        const id = String(args.id ?? "")
        schedule(() => {
          liveConnectors.update((m) => ({ ...m, [id]: true }))
          connectorPending.set(null)
          connectorError.set(null)
        }, 180)
        return true
      }
      case "connectorDisconnect": {
        const id = String(args.id ?? "")
        schedule(() => {
          liveConnectors.update((m) => ({ ...m, [id]: false }))
          connectorPending.set(null)
          connectorError.set(null)
        }, 120)
        return true
      }
      case "accountLogin":
        schedule(() => {
          accountLoginPending.set(false)
          accountLoginPrompt.set(null)
          accountError.set(null)
          liveAccount.set({ authenticated: true, name: "林深", email: "preview@example.com", user_id: "u_preview_01", expires_at: new Date(Date.now() + 30 * MOCK_DAY_MS).toISOString() })
        }, 280)
        return true
      case "accountLoginCancel":
        accountLoginPending.set(false)
        accountLoginPrompt.set(null)
        accountError.set(null)
        return true
      case "accountReopenLogin":
        return true
      case "accountLogout":
        schedule(() => liveAccount.set({ authenticated: false }), 80)
        return true
      case "settingsApi":
        handleSettingsApi(String(args.requestId ?? ""), args.op as SettingsOp, args.body)
        return true
      case "teachStart":
        return true
      case "teachStop":
        schedule(() => teachResult.set({ ok: true, steps: 3, draft: "1. 打开目标工作区目录\n2. 汇总最新改动并生成摘要\n3. 输出结构化清单供确认" }), 120)
        return true
      case "billingCheckout":
        schedule(() => {
          billingResult.set({ ok: true })
          announce("UI 预览模式：已模拟打开订阅收银台")
        }, 100)
        return true
      case "previewArtifact":
        announce(`UI 预览模式：模拟预览 ${String(args.path ?? args.url ?? "文件")}`)
        return true
      case "openExternal":
        announce(`UI 预览模式：模拟打开链接 ${String(args.url ?? "")}`)
        return true
      case "openDevicePairing":
        announce("UI 预览模式：请点击左下角「连接手机」查看模拟配对二维码")
        return true
      case "browserPip":
      case "a2ui.renderer.event":
      case "createTask":
      case "steerTask":
        return true
      default:
        return false
    }
  }

  const deactivate = () => {
    mockBridgeActive = false
    if (mockHeartbeatTimer) {
      clearInterval(mockHeartbeatTimer)
      mockHeartbeatTimer = null
    }
    for (const timer of pendingTimers) clearTimeout(timer)
    pendingTimers.clear()
    activeTaskTimers.clear()
  }

  registerMockBridge(handleCommand, deactivate)
  bridgeReady.set(true)
  markBridgeAlive()
  mockHeartbeatTimer = setInterval(() => {
    if (mockBridgeActive) markBridgeAlive()
  }, 3000)
}
