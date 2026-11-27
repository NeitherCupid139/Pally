// UI 开发预览模式（`nsh run ui`）的桌面端模拟桥。
// 仅由 `DevApp.tsx` 引入；生产 `App.tsx` 不依赖本文件，正式 bundle 不含这些假数据。

import { announce, signal, untracked } from "nsh"
import {
  accountError,
  accountLoginPending,
  accountLoginPrompt,
  accountUsageDaily,
  accountUsageStatus,
  approvalDecision,
  billingResult,
  bridgeReady,
  chatFeed,
  chatSendReceipt,
  connectorError,
  connectorPending,
  fedShareResult,
  ingestTaskTerminal,
  liveApprovals,
  liveAsks,
  liveCalendarEvents,
  liveConnectors,
  liveDeliverables,
  liveDevServers,
  liveFedInbox,
  liveFedPeers,
  liveFedRules,
  liveMails,
  liveMailUnreadCount,
  liveReminders,
  liveResources,
  liveSuggestions,
  liveAccount,
  liveTaskInbox,
  liveTasks,
  markBridgeAlive,
  modelImports,
  modelImportState,
  modelProfiles,
  nativeBridgeActive,
  registerMockBridge,
  sessionClearResult,
  settleCollaborationResult,
  settleSettingsResult,
  soulResult,
  taskDetail,
  taskDetailLoading,
  taskResumeResult,
  teachResult,
  usageDaily,
  type ApprovalMode,
  type BillingResult,
  type CollaborationContextPreview,
  type CollaborationGroup,
  type FedShareResult,
  type LiveApproval,
  type LiveAsk,
  type LiveTask,
  type McpServerInfo,
  type ModelImportCandidate,
  type PermissionDeviceView,
  type PermissionRuleView,
  type ScheduledTaskView,
  type SettingsOp,
  type SkillInfo,
  type TaskDetail,
  type UsageDailyRow,
} from "./bridge"
import type { ImProviderId, ImStatus } from "./im-providers"
import type { Bot } from "./data"
import type { SettingsResult } from "./bridge"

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
  if (mockBridgeActive || nativeBridgeActive()) return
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
    { event_id: "e1", seq: 1, created_at: now - 3 * 3600_000, kind: "task_created", payload: { note: "收到整理 Q4 产品复盘文档的任务，先盘点本周会议纪要、邮件反馈与代码里程碑。" } },
    { event_id: "e1b", seq: 2, created_at: now - 2.95 * 3600_000, kind: "thinking", payload: { title: "拆解复盘结构", text: "需要从 3 个来源汇总信息：本地 Q4 笔记、产品设计组最近一周的走查邮件，以及近期 PR 合并记录；按「核心指标 / 关键问题 / 下月优先级」输出文档。" } },
    { event_id: "e2", seq: 3, created_at: now - 2.85 * 3600_000, kind: "tool_started", payload: { tool: "read", target: "notes/q4.md" } },
    { event_id: "e3", seq: 4, created_at: now - 2.82 * 3600_000, kind: "tool_finished", payload: { tool: "read", ok: true, duration_ms: 420, summary: "读取 148 行笔记，提取出 4 个核心指标与 6 条待跟进问题。" } },
    { event_id: "e3b", seq: 5, created_at: now - 2.7 * 3600_000, kind: "tool_started", payload: { tool: "mail_list", target: "最近 7 天 · 产品设计组" } },
    { event_id: "e3c", seq: 6, created_at: now - 2.68 * 3600_000, kind: "tool_finished", payload: { tool: "mail_list", ok: true, duration_ms: 860, summary: "检索到 3 封走查与评审邮件，补充了导航栏与右侧面板的 3 条修订结论。" } },
    { event_id: "e3d", seq: 7, created_at: now - 2.4 * 3600_000, kind: "thinking", payload: { title: "交叉核对与优先级排序", text: "将邮件里的 3 条交互问题与本地笔记去重合并，把影响高频使用的侧边栏适配与任务追踪排到 P0。" } },
    { event_id: "e3e", seq: 8, created_at: now - 2.2 * 3600_000, kind: "tool_started", payload: { tool: "write", target: "reports/季度产品复盘.md" } },
    { event_id: "e3f", seq: 9, created_at: now - 2.15 * 3600_000, kind: "tool_finished", payload: { tool: "write", ok: true, duration_ms: 510, summary: "写入 18 KB Markdown 报告（含指标表、问题清单与下月排期）。" } },
    { event_id: "e4", seq: 10, created_at: now - 2 * 3600_000, kind: "task_succeeded", payload: { deliverable: "reports/季度产品复盘.md", summary: "复盘报告已生成并同步到交付文件。" } },
  ])
  taskEventMap.set("t_mock_done_2", [
    { event_id: "e5", seq: 1, created_at: now - 6 * 3600_000, kind: "task_created", payload: { note: "汇总本月订阅与云服务开销，并与上月账单做环比对比。" } },
    { event_id: "e5b", seq: 2, created_at: now - 5.9 * 3600_000, kind: "thinking", payload: { title: "确定账单拉取范围", text: "先从邮箱检索「账单 / Invoice」邮件，再核对本地历史支出 CSV，最后计算各项目环比变化。" } },
    { event_id: "e5c", seq: 3, created_at: now - 5.75 * 3600_000, kind: "tool_started", payload: { tool: "mail_list", target: "关键词：账单 OR 对账单" } },
    { event_id: "e5d", seq: 4, created_at: now - 5.72 * 3600_000, kind: "tool_finished", payload: { tool: "mail_list", ok: true, duration_ms: 690, summary: "匹配到 4 封云服务与订阅账单（模型 API、对象存储、域名与团队工具）。" } },
    { event_id: "e5e", seq: 5, created_at: now - 5.5 * 3600_000, kind: "tool_started", payload: { tool: "calc", target: "本月 vs 上月环比统计" } },
    { event_id: "e5f", seq: 6, created_at: now - 5.48 * 3600_000, kind: "tool_finished", payload: { tool: "calc", ok: true, duration_ms: 120, summary: "汇总完成：本月总计较上月下降 8.4%，其中模型调用成本节省最明显。" } },
    { event_id: "e5g", seq: 7, created_at: now - 5.2 * 3600_000, kind: "tool_started", payload: { tool: "write", target: "data/预算对比表.csv" } },
    { event_id: "e5h", seq: 8, created_at: now - 5.15 * 3600_000, kind: "tool_finished", payload: { tool: "write", ok: true, duration_ms: 280, summary: "已导出 12 行结构化明细与汇总行。" } },
    { event_id: "e6", seq: 9, created_at: now - 5 * 3600_000, kind: "task_succeeded", payload: { deliverable: "data/预算对比表.csv", summary: "预算对比表已导出完成。" } },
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
  const agentWorkspaces = new Map<string, string | null>()
  const DEFAULT_MOCK_WORKSPACE = "pally-preview/workspace"
  const workspacePayload = (botId: string) => {
    const custom = agentWorkspaces.get(botId) ?? null
    return {
      bot: botId,
      work_dir: custom,
      effective_work_dir: custom ?? DEFAULT_MOCK_WORKSPACE,
      default_work_dir: DEFAULT_MOCK_WORKSPACE,
      is_custom: custom !== null,
    }
  }
  const collabGroups: CollaborationGroup[] = []
  let collabPreviewSeq = 1
  // 设置页「通知」分节的真实值在 CLI 的 `[proactive]`；预览模式只做内存回写，
  // 行为与真实链路同形（GET 回四项，POST 合并后原样回）。
  let mockNotifySettings: {
    notify_approvals: boolean
    notify_tasks: boolean
    merge_digest: boolean
    quiet_hours: { start: number; end: number } | null
  } = { notify_approvals: true, notify_tasks: true, merge_digest: true, quiet_hours: null }

  let mockSchedules: ScheduledTaskView[] = [
    {
      id: "sch-mock-1",
      title: "每日晨报摘要",
      prompt: "汇总未读重点邮件、今日日历日程和待办提醒",
      bot_id: null,
      cron_expr: "0 9 * * 1-5",
      enabled: true,
      next_run_at: now + 3600_000,
      last_run_at: now - MOCK_DAY_MS,
      last_task_id: null,
      created_at: now - 5 * MOCK_DAY_MS,
      updated_at: now - 2 * MOCK_DAY_MS,
    },
    {
      id: "sch-mock-2",
      title: "每周项目进度周报",
      prompt: "整理本周已完成的任务交付，生成周报草稿供确认",
      bot_id: null,
      cron_expr: "0 18 * * 5",
      enabled: true,
      next_run_at: now + 3 * MOCK_DAY_MS,
      last_run_at: now - 7 * MOCK_DAY_MS,
      last_task_id: null,
      created_at: now - 10 * MOCK_DAY_MS,
      updated_at: now - 3 * MOCK_DAY_MS,
    },
  ]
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
      case "agent.workspace.get": {
        const bot = typeof b.bot === "string" && b.bot.trim() ? b.bot.trim() : "default"
        reply(true, workspacePayload(bot))
        return
      }
      case "agent.workspace.set": {
        const bot = typeof b.bot === "string" && b.bot.trim() ? b.bot.trim() : "default"
        const next = typeof b.work_dir === "string" && b.work_dir.trim() ? b.work_dir.trim() : null
        agentWorkspaces.set(bot, next)
        reply(true, workspacePayload(bot))
        return
      }
      case "agent.workspace.pick": {
        const bot = typeof b.bot === "string" && b.bot.trim() ? b.bot.trim() : "default"
        const next = "/Users/demo/Projects/pally-demo"
        agentWorkspaces.set(bot, next)
        reply(true, workspacePayload(bot))
        return
      }
      case "agent.workspace.files": {
        const bot = typeof b.bot === "string" && b.bot.trim() ? b.bot.trim() : "default"
        const q = String(b.q ?? "").trim().toLowerCase()
        const limit = typeof b.limit === "number" ? Math.min(100, Math.max(1, b.limit)) : 50
        const sample = [
          { path: "src", name: "src", kind: "dir" as const },
          { path: "docs", name: "docs", kind: "dir" as const },
          { path: "src/components", name: "components", kind: "dir" as const },
          { path: "README.md", name: "README.md", kind: "file" as const },
          { path: "package.json", name: "package.json", kind: "file" as const },
          { path: "src/App.tsx", name: "App.tsx", kind: "file" as const },
          { path: "src/components/Chat.tsx", name: "Chat.tsx", kind: "file" as const },
          { path: "docs/ARCHITECTURE.md", name: "ARCHITECTURE.md", kind: "file" as const },
        ]
        const entries = (q
          ? sample.filter((e) => e.name.toLowerCase().includes(q) || e.path.toLowerCase().includes(q))
          : sample
        ).slice(0, limit)
        reply(true, {
          bot,
          work_dir: workspacePayload(bot).effective_work_dir,
          entries,
        })
        return
      }
      case "memory.list": {
        const agentId = String(b.agent_id ?? "")
        reply(true, { memories: [...ensureBotMemories(agentId), ...legacySharedMemories] })
        return
      }
      case "memory.create": {
        const agentId = String(b.agent_id ?? "")
        const content = String(b.content ?? "").trim()
        const list = ensureBotMemories(agentId)
        const existing = list.find((m) => m.content === content)
        if (existing) {
          reply(true, { created: false, id: existing.id, agent_id: agentId })
          return
        }
        const row: MockMemoryItem = {
          id: `mem-${agentId}-${list.length + 1}`,
          agent_id: agentId,
          content,
          source: "user",
          created_at: Date.now(),
          updated_at: Date.now(),
          last_accessed: null,
          expires_at: typeof b.expires_at === "number" ? b.expires_at : null,
        }
        memoryStore.set(agentId, [...list, row])
        reply(true, { created: true, id: row.id, agent_id: agentId })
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
      case "notifications.settings":
        reply(true, { ...mockNotifySettings })
        return
      case "notifications.settings.save": {
        if (typeof b.notify_approvals === "boolean") {
          mockNotifySettings.notify_approvals = b.notify_approvals
        }
        if (typeof b.notify_tasks === "boolean") {
          mockNotifySettings.notify_tasks = b.notify_tasks
        }
        if ("quiet_hours" in b) {
          const q = b.quiet_hours as { start?: number; end?: number } | null
          mockNotifySettings.quiet_hours =
            q && typeof q.start === "number" && typeof q.end === "number"
              ? { start: q.start, end: q.end }
              : null
        }
        reply(true, { ...mockNotifySettings })
        return
      }
      case "billing.status":
      case "billing.status.refresh": {
        const weekMs = 7 * 24 * 60 * 60 * 1000
        const epochToMon = 4 * 24 * 60 * 60 * 1000
        const now = Date.now()
        const elapsed = ((now - epochToMon) % weekMs + weekMs) % weekMs
        reply(true, {
          authenticated: true,
          plan: "free",
          status: "none",
          weekly_remaining_percent: 82,
          weekly_resets_at: now - elapsed + weekMs,
          daily_tasks_used: 3,
          daily_tasks_limit: null,
        })
        return
      }
      case "usage.summary":
        reply(true, {
          days: 30,
          models: [
            {
              provider: "anthropic",
              model: "claude-sonnet-4",
              calls: 12,
              input: 18400,
              output: 6200,
              cache_read: 0,
              cache_write: 0,
              total: 24600,
              cost_usd: 0.148,
            },
          ],
        })
        return
      case "schedules.list":
        reply(true, { schedules: mockSchedules.map((s) => ({ ...s })) })
        return
      case "schedules.save": {
        const title = String(b.title ?? "").trim()
        const prompt = String(b.prompt ?? "").trim()
        const cronExpr = String(b.cron_expr ?? "").trim()
        if (!title || !prompt) {
          reply(false, undefined, "定时任务名称与执行内容不能为空")
          return
        }
        if (cronExpr.split(/\s+/).filter(Boolean).length !== 5) {
          reply(false, undefined, "Cron 表达式必须包含 5 段：分 时 日 月 周")
          return
        }
        const ts = Date.now()
        const id = typeof b.id === "string" && b.id.trim() ? b.id.trim() : `sch-mock-${ts.toString(36)}`
        const enabled = b.enabled !== false
        const botId = typeof b.bot_id === "string" && b.bot_id.trim() ? b.bot_id.trim() : null
        const prev = mockSchedules.find((s) => s.id === id)
        const next: ScheduledTaskView = {
          id,
          title,
          prompt,
          bot_id: botId ?? prev?.bot_id ?? null,
          cron_expr: cronExpr,
          enabled,
          next_run_at: enabled ? ts + 3600_000 : null,
          last_run_at: prev?.last_run_at ?? null,
          last_task_id: prev?.last_task_id ?? null,
          created_at: prev?.created_at ?? ts,
          updated_at: ts,
        }
        mockSchedules = prev
          ? mockSchedules.map((s) => (s.id === id ? next : s))
          : [next, ...mockSchedules]
        reply(true, { schedule: { ...next } })
        return
      }
      case "schedules.delete": {
        const id = String(b.id ?? "").trim()
        const before = mockSchedules.length
        mockSchedules = mockSchedules.filter((s) => s.id !== id)
        reply(true, { deleted: mockSchedules.length !== before })
        return
      }
      case "schedules.toggle": {
        const id = String(b.id ?? "").trim()
        const enabled = b.enabled === true
        const target = mockSchedules.find((s) => s.id === id)
        if (!target) {
          reply(false, undefined, "定时任务不存在")
          return
        }
        const ts = Date.now()
        const next: ScheduledTaskView = {
          ...target,
          enabled,
          next_run_at: enabled ? ts + 3600_000 : null,
          updated_at: ts,
        }
        mockSchedules = mockSchedules.map((s) => (s.id === id ? next : s))
        reply(true, { schedule: { ...next } })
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
      const ts = Date.now()
      patchTask({ state: "running", activity: { kind: "tool_started", tool: replySpec.tool, seq: 1, at: ts } })
      taskEventMap.set(taskId, [
        ...(taskEventMap.get(taskId) ?? []),
        { event_id: `${taskId}:1b`, seq: 2, created_at: ts, kind: "thinking", payload: { title: "理解需求并规划步骤", text: `分析你的请求「${prompt.slice(0, 60)}」，准备调用对应工具拉取实时数据并整理结果。` } },
        { event_id: `${taskId}:2`, seq: 3, created_at: ts + 10, kind: "tool_started", payload: { tool: replySpec.tool, target: prompt.slice(0, 48) } },
      ])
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
      const doneAt = Date.now()
      taskEventMap.set(taskId, [
        ...(taskEventMap.get(taskId) ?? []),
        { event_id: `${taskId}:3`, seq: 4, created_at: doneAt, kind: "tool_finished", payload: { tool: replySpec.tool, ok: true, duration_ms: 720, summary: "已获取结果并完成结构化整理。" } },
        { event_id: `${taskId}:4`, seq: 5, created_at: doneAt + 20, kind: "task_succeeded", payload: { ok: true, summary: "回复已生成并发送到会话。" } },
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
