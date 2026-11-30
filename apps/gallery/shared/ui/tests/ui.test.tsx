// 跨端 UI 逻辑层（headless，`nsh test`）：在独立引擎上打开 App，
// 不依赖宿主壳与显示器。验证**界面逻辑与可达性**；像素观感仍靠真机/窗口人工验收。
import { expect, open, test } from "nsgo/test"
import { cliTasks, parseCliTaskTitle } from "../src/components/Tasks"
import { botActivityFromTasks, botStateFromTasks, cardIndex, draftsToPayload, parseDraftsPayload, replyAfterWork, workingStatusLabel } from "../src/components/Chat"
import { followUpsFor, isResizableCardMessage } from "../src/components/Messages"
import { connectorApps, type Bot } from "../src/data"
import { preview } from "../src/components/Sidebar"
import { fontScaleFactor } from "../src/theme"
import type { LiveTask, LiveTaskInboxItem, TaskActivity } from "../src/bridge"
import type { Message, WeatherView } from "../src/data"
import {
  isLegacyInboxTask,
  runInboxSearchText,
  runInboxTitle,
  taskCanResume,
  taskSearchText,
  taskShortTitle,
} from "../src/task-inbox"
import {
  MAX_WEATHER_DIRECTIVE,
  parseWeatherReply,
  planWeatherReply,
} from "../src/weather-directive"
import { parseCardReply } from "../src/card-directive"
import { layoutMermaid, parseMermaidSource } from "../../components/src/kit/kit-mermaid"
import { resolveActionFanCorner } from "../../components/src/kit/kit-action-node"
import {
  filterMentionItems,
  formatMentionPrompt,
  parseActiveMention,
  stripActiveMention,
  type ComposerMentionItem,
} from "../src/composer-mention"
import { cardToText, messageSearchText } from "../src/card-text"
import { splitSettle } from "../../components/src/kit/kit-split"
import { expenseTotal } from "../../components/src/kit/kit-expense"
import { goalPercent } from "../../components/src/kit/kit-goal"
import { habitStreak } from "../../components/src/kit/kit-habit"
import { loanPayment } from "../../components/src/kit/kit-loan"
import { bmiHealthyRange, bmiLevel, bmiScore } from "../../components/src/kit/kit-bmi"
import { decisionShares } from "../../components/src/kit/kit-decision"
import { cronNextRuns, cronRunLabel, parseCronExpr } from "../../components/src/kit/kit-cron"
import { passwordGenerate } from "../../components/src/kit/kit-password"
import { monthGrid } from "../../components/src/kit/kit-month"
import { worldclockRow } from "../../components/src/kit/kit-worldclock"
import { budgetTotals } from "../../components/src/kit/kit-budget"
import { pickFrom } from "../../components/src/kit/kit-pick"
import { workoutTotalSets } from "../../components/src/kit/kit-workout"
import { scorecardTotals } from "../../components/src/kit/kit-scorecard"
import { savingsTotals } from "../../components/src/kit/kit-savings"
import { powerReport } from "../../components/src/kit/kit-power"
import { parkingReport } from "../../components/src/kit/kit-parking"
import { tileReport } from "../../components/src/kit/kit-tile"
import { bodyFatReport } from "../../components/src/kit/kit-bodyfat"
import { subscriptionReport } from "../../components/src/kit/kit-subscription"
import { contrastReport, normalizeHex } from "../../components/src/kit/kit-contrast"
import { oneRepMaxReport } from "../../components/src/kit/kit-onerepmax"
import { macroReport } from "../../components/src/kit/kit-macros"
import { subnetReport } from "../../components/src/kit/kit-subnet"
import { roiReport } from "../../components/src/kit/kit-roi"
import { parseYmd, parseYmdTime } from "../../components/src/kit/date-ymd"
import { regexMatches } from "../../components/src/kit/kit-regex"
import { textStats } from "../../components/src/kit/kit-textstats"
import { sleepSuggestions } from "../../components/src/kit/kit-sleep"
import { sunReport } from "../../components/src/kit/kit-sun"
import { tdeeReport } from "../../components/src/kit/kit-tdee"
import { elementByZ } from "../../components/src/kit/kit-element"
import { epochReport } from "../../components/src/kit/kit-epoch"
import { aqiBand } from "../../components/src/kit/kit-aqi"
import { decodeBase64, encodeBase64 } from "../../components/src/kit/kit-base64"
import { unitPriceRows } from "../../components/src/kit/kit-unitprice"
import { burnReport } from "../../components/src/kit/kit-burn"
import { paceReport } from "../../components/src/kit/kit-pace"
import { dateDiffReport } from "../../components/src/kit/kit-datediff"
import { fuelReport } from "../../components/src/kit/kit-fuel"
import { percentReport } from "../../components/src/kit/kit-percent"
import { radixBitLength, radixRows } from "../../components/src/kit/kit-radix"
import { caffeineReport } from "../../components/src/kit/kit-caffeine"
import { ageReport } from "../../components/src/kit/kit-age"
import { salaryReport } from "../../components/src/kit/kit-salary"
import { waterReport } from "../../components/src/kit/kit-water"
import { downloadDurationText, downloadReport } from "../../components/src/kit/kit-download"
import { gradeReport } from "../../components/src/kit/kit-grade"
import { ratioReport } from "../../components/src/kit/kit-ratio"
import { calcReport } from "../../components/src/kit/kit-calc"
import { discountReport } from "../../components/src/kit/kit-discount"
import { playbackDurationText, playbackReport } from "../../components/src/kit/kit-playback"
import { etaDurationText, etaClockText, etaReport } from "../../components/src/kit/kit-eta"
import { distanceReport, haversineKm } from "../../components/src/kit/kit-distance"
import { numcnReport, numcnText, numcnRmb } from "../../components/src/kit/kit-numcn"
import { installmentReport } from "../../components/src/kit/kit-installment"
import { pregnancyReport } from "../../components/src/kit/kit-pregnancy"
import { idCardReport } from "../../components/src/kit/kit-idcard"
import { weeknumReport } from "../../components/src/kit/kit-weeknum"
import { tipReport } from "../../components/src/kit/kit-tip"
import { vatReport } from "../../components/src/kit/kit-vat"
import { targetReport } from "../../components/src/kit/kit-target"
import { stepsReport } from "../../components/src/kit/kit-steps"
import { inflateReport } from "../../components/src/kit/kit-inflate"
import { hourlyReport } from "../../components/src/kit/kit-hourly"
import { overtimeReport } from "../../components/src/kit/kit-overtime"
import { paintReport } from "../../components/src/kit/kit-paint"
import { deficitReport } from "../../components/src/kit/kit-deficit"
import { summarizeUsageDaily } from "../src/components/Sidebar"
import { CARD_MEDIUM_MIN_WIDTH, canFitMediumCard, dayDividerLabel, messageRowLayout, resolveWidgetCardSize, sameLocalDay } from "../src/message-layout"
import { previousUserPrompt, quotePrefix, stripQuotePrefix, QUOTE_MAX_LINES, QUOTE_MAX_LINE_CHARS } from "../src/lib"
import {
  SPREAD_BREAKPOINT,
  durationFor,
  easeInOut,
  easeOut,
  isCompactStage,
  poseFor,
  settle,
  spreadDimensions,
} from "../src/components/JournalSpreadCarousel"
import { journalBookSize } from "../src/components/JournalBook"

const ENTRY = new URL("../App.tsx", import.meta.url).pathname
const DEV_ENTRY = new URL("../DevApp.tsx", import.meta.url).pathname
/** 主界面就绪标记 = 左栏那枚加号（两种形态都有）：桌面首屏是助理列表（2026-11-15
 *  起不再自动进负一屏，看板只在按钮 / ⌘K 之后出现），移动端首屏落在负一屏。 */
const HOME_MARK = "新建助理或群组"

/** 跑完六步引导（引导已不再提供「跳过」）走到主界面。
 *  第 5 步的互动教程（Tab 补全查天气 → 气泡操作 → 卡片缩放 → 语音查股票 → 开始使用）也要走完，
 *  否则停在新手教程里，主界面的按钮都不可达。 */
async function passOnboarding(app: { waitFor: (s: string, opts?: { timeout?: number }) => Promise<void>; press: (s: string) => Promise<void>; type: (sel: string, t: string) => Promise<void>; wait: (ms: number) => Promise<void> }, name = "Alex") {
  await app.waitFor("创建助理")
  await app.press("创建助理")
  await app.waitFor("确认招募")
  await app.type("text:例如：Alex", name)
  await app.press("确认招募")
  await app.waitFor("连接你的应用")
  await app.press("跳过，不连应用")
  await app.waitFor("跳过登录，继续")
  await app.press("跳过登录，继续")
  await app.waitFor("继续使用 Free")
  await app.press("继续使用 Free")
  await app.waitFor("使用内置默认模型")
  await app.press("使用内置默认模型")
  await passTutorial(app)
  // 焚烧消散结束后交还控制权进入主界面；再等一拍让会话页拿到焦点。
  await app.waitFor(HOME_MARK, { timeout: 10000 })
  await app.wait(300)
}

/** 第 5 步互动教程：Tab 补全查天气 → 发送 → 气泡操作 → 卡片缩放 → 语音查股票 → 开始使用。
 *  `onShowcase` 在「开始使用」出现后、按下前拿到当时的屏上文案——教程收尾会把
 *  整个引导流卸载，之后就读不到天气 / 股票卡了。 */
async function passTutorial(
  app: { waitFor: (s: string, opts?: { timeout?: number }) => Promise<void>; press: (s: string) => Promise<void>; wait: (ms: number) => Promise<void>; texts?: () => string[] },
  onShowcase?: (texts: string[]) => void,
) {
  await app.waitFor("Tab 补全", { timeout: 20000 })
  await app.press("Tab 补全")
  await app.wait(120)
  await app.press("发送")
  await app.waitFor("跳过气泡体验", { timeout: 20000 })
  await app.press("跳过气泡体验")
  await app.waitFor("跳过卡片缩放体验", { timeout: 20000 })
  await app.press("跳过卡片缩放体验")
  // 卡片缩放体验结束后脚本才切到语音阶段（`voice_prompt`），此时语音按钮才解锁。
  await app.waitFor("点击体验语音输入", { timeout: 20000 })
  await app.press("点击体验语音输入")
  await app.waitFor("开始使用", { timeout: 20000 })
  onShowcase?.(app.texts?.() ?? [])
  await app.press("开始使用")
}

test("消息气泡双向镜像、长正文限宽且窄屏工具区紧凑", () => {
  const user = messageRowLayout("user", 360)
  const bot = messageRowLayout("bot", 360)
  expect(user.rowDirection).toBe("row-reverse")
  expect(user.rowJustify).toBe("flex-start")
  expect(user.toolsAlign).toBe("flex-end")
  expect(bot.rowDirection).toBe("row")
  expect(bot.rowJustify).toBe("flex-start")
  expect(bot.toolsAlign).toBe("flex-start")

  // 长消息按会话可用宽度响应式放宽（用户 780pt / 助理 960pt），同时始终扣出悬浮按钮安全区。
  const longText = "很长的消息正文".repeat(500)
  expect(longText.length).toBeGreaterThan(1000)
  expect(bot.bubbleMaxWidth).toBe(360 - 72) // 窄屏扣出 72pt 悬浮操作安全区
  expect(user.bubbleMaxWidth).toBe(360 - 72)
  expect(bot.bubbleMinWidth).toBe(0)
  expect(user.compact).toBe(true)
  expect(user.buttonSize).toBe(18)
  const mid = messageRowLayout("bot", 640)
  expect(mid.compact).toBe(false)
  expect(mid.bubbleMaxWidth).toBe(640 - 96) // 900pt 窗口含侧栏时扣出 96pt 悬浮按钮空间
  expect(mid.buttonSize).toBe(22)
  const wideBot = messageRowLayout("bot", 1200)
  const wideUser = messageRowLayout("user", 1200)
  expect(wideBot.bubbleMaxWidth).toBe(960)
  expect(wideUser.bubbleMaxWidth).toBe(780)
  expect(messageRowLayout("bot", 480).compact).toBe(false)
})

test("待办箱采纳 API v3 安全摘要与 can_resume，不从旧任务态推断恢复", () => {
  const raw = {
    id: "t_abcd1234",
    title: "bot:b1:把这封邮件转发给 alex@example.com",
    state: "failed",
    needs_human: false,
    updated_at: 1,
    result: "完整邮件正文与密钥不应进入搜索索引",
  } as LiveTask & { short_title?: string; can_resume?: boolean }

  expect(taskShortTitle(raw)).toBe("运行失败的任务 · t_abcd12")
  expect(taskSearchText(raw).includes("转发给 alex@example.com")).toBe(false)
  expect(taskSearchText(raw).includes("完整邮件正文")).toBe(false)
  expect(isLegacyInboxTask(raw)).toBe(false)

  const legacyInterrupted = { ...raw, state: "interrupted" }
  expect(isLegacyInboxTask(legacyInterrupted)).toBe(true)

  const inboxItem: LiveTaskInboxItem = {
    run_id: "run-12345678",
    task_id: "task-abcd1234",
    title: "邮件发送结果待核对",
    status: "waiting_user",
    can_resume: true,
  }
  expect(runInboxTitle(inboxItem)).toBe("邮件发送结果待核对")
  expect(taskCanResume(inboxItem)).toBe(true)
  expect(runInboxSearchText(inboxItem).includes("alex@example.com")).toBe(false)

  const serverDenied = { ...inboxItem, can_resume: false }
  expect(taskCanResume(serverDenied)).toBe(false)
})

test("引导页可渲染，走完六步后进入主界面", async () => {
  // 引导已不再提供「跳过」：必须真的走完创建 → 连接 → 登录 → 订阅 → 模型 → 教程。
  const app = await open(ENTRY, { width: 1440, height: 900, network: {} })
  await app.waitFor("创建助理")
  expect(app.shows("创建助理")).toBe(true)

  await passOnboarding(app)
  expect(app.shows(HOME_MARK)).toBe(true)
}, 90_000)

test("较矮窗口中新建助理弹窗可滚动并完成创建", async () => {
  // 引导六步需要竖向空间，先在常规高度走完，再把窗口压矮验证弹窗本身可滚动。
  const app = await open(ENTRY, { width: 900, height: 900, network: {}, reducedMotion: true })
  await passOnboarding(app)
  await app.setViewport(900, 520)

  await app.press("新建助理或群组")
  await app.press("招募助理")
  await app.waitFor("招募新助理")
  await app.type("text:例如：Alex", "Alex")
  await app.scroll("确认招募", 2000)
  await app.press("确认招募")
  await app.waitFor("Alex")
  expect(app.shows("Alex")).toBe(true)
})

test("首页不再渲染顶部摘要卡（待办 / 邮件 / 日程三行）", async () => {
  const app = await open(ENTRY, { width: 1440, height: 900, network: {}, reducedMotion: true })
  await passOnboarding(app)

  const texts = app.texts().join(" ")
  // 顶部摘要已按人工指示移除：这几句只属于它，回首页不该再出现。
  for (const gone of [
    "今天没有待办，一切妥当",
    "收件箱没有未读邮件",
    "今天没有日程，安排好的会显示在这里",
  ]) {
    expect(texts.includes(gone)).toBe(false)
  }
  // 真实数据收口仍有效：示例数据不得回流。
  for (const gone of ["笔支出", "消耗", "此刻心情", "产品设计周会", "供应商报价复盘", "日程助理"]) {
    expect(texts.includes(gone)).toBe(false)
  }
})

test("右侧工作面板是一页工作台 + 底部入口，子页可进可回", async () => {
  const app = await open(ENTRY, { width: 1440, height: 900, network: {}, reducedMotion: true })
  await passOnboarding(app)

  // passOnboarding 已建好助理并停在它的会话页，直接开面板。
  await app.press("打开右侧面板")
  await app.waitFor("工作台")
  const texts = app.texts().join(" ")
  // 标签页已按人工指示移除；底部入口改为纯图标（文字只在 accessibilityLabel）。
  expect(texts.includes("时间线")).toBe(false)
  for (const gone of ["Northwind Traders", "Globex", "salesforce"]) {
    expect(texts.includes(gone)).toBe(false)
  }

  // 任务：桥离线 → 诚实空态；返回工作台。
  await app.press("任务")
  await app.waitFor("还没有任务")
  expect(app.texts().join(" ").includes("全部任务")).toBe(false)
  // 子页与工作台同层级：回工作台走底部入口（顶部返回钮已删）。
  await app.press("工作台")
  await app.waitFor("工作台")

  // 记忆：桥离线 → 不可用空态（不放假记忆）。
  await app.press("记忆")
  await app.waitFor("记忆不可用")
  await app.press("工作台")
  await app.waitFor("工作台")

  // 应用：连接器名单来自真源；Gmail / Outlook 仍在。
  await app.press("应用")
  await app.waitFor("Gmail")
  const apps = app.texts().join(" ")
  expect(apps.includes("Outlook")).toBe(true)
  expect(apps.includes("Apple 邮件")).toBe(true)

  // 通讯：桥离线时显示可接入的真实范围，不放假连接按钮。
  await app.press("通讯")
  await app.waitFor(
    "连接 pally 后，接入真实的 IM 会话：飞书 / 钉钉 / 微信（扫码或手填）、Telegram / Slack（手填 token）。",
  )
  expect(app.texts().join(" ").includes("微信 ClawBot 官方插件通道")).toBe(true)
  expect(app.texts().join(" ").includes("WhatsApp 暂未接入")).toBe(true)

  // 群组不进右侧面板：建群入口在左栏加号菜单（桌面左栏常驻，不必绕负一屏）。
  await app.press("关闭")
  await app.press("新建助理或群组")
  await app.press("创建群组")
  await app.waitFor("创建助理群组")
})

test("连接器名单只在 iOS 追加 Apple 健康", () => {
  expect(connectorApps("ios").includes("health")).toBe(true)
  expect(connectorApps("macos").includes("health")).toBe(false)
  expect(connectorApps("ios").length).toBe(connectorApps("macos").length + 1)
})

test("对话页灵动岛展开是上下文组件 + 项目文件夹（不再有今日用量 / 模型选择 / 审批模式）", async () => {
  // passOnboarding 已建好助理并停在它的会话页（桌面尺寸）。
  const app = await open(ENTRY, { width: 1440, height: 900, network: {}, reducedMotion: true })
  await passOnboarding(app)

  // 紧凑态灵动岛不再展示「上下文 XX%」和「空闲」文字，也无外圈进度条（空闲只看状态灯）。
  expect(app.texts().some((t) => /^上下文\s+\d+%$/.test(t))).toBe(false)
  expect(app.texts().includes("空闲")).toBe(false)

  // 桌面侧栏也有一个 Alex 条目；顶栏那枚才是助理灵动岛。
  await app.press("Alex >> nth=1")
  await app.waitFor("上下文占用")
  const texts = app.texts().join(" ")
  expect(texts.includes("模型")).toBe(false)
  expect(texts.includes("上下文占用")).toBe(true)
  expect(texts.includes("项目文件夹")).toBe(true)
  expect(texts.includes("今日用量")).toBe(false)
  expect(texts.includes("对话次数")).toBe(false)
  expect(texts.includes("操作前询问")).toBe(false)
  expect(texts.includes("Token")).toBe(false)
  expect(texts.includes("活跃度")).toBe(false)
  expect(texts.includes("时间线")).toBe(false)
  expect(texts.includes("执行记录")).toBe(false)
})

test("会话头像状态优先跟随活动任务，并只看当前 bot", () => {
  const tasks = [
    { title: "bot:b1:旧任务", state: "running", updated_at: 10 },
    { title: "bot:b1:新任务", state: "succeeded", updated_at: 20 },
    { title: "bot:b2:别人的任务", state: "failed", updated_at: 30 },
  ]
  // 活动任务优先于更新的终态任务；其他 bot 的任务不参与。
  expect(botStateFromTasks(tasks, "b1")).toBe("running")
  expect(botStateFromTasks(tasks, "b2")).toBe("failed")
  expect(botStateFromTasks([], "b1")).toBe("idle")
  // 没有活动任务时才回退到最近一次任务。
  expect(botStateFromTasks(tasks.slice(1), "b1")).toBe("succeeded")
})

test("会话灵动岛的活动任务只看当前 bot，报到名字位时用去前缀的标题", () => {
  const tasks = [
    { title: "bot:b1:整理报告", state: "running", updated_at: 10 },
    { title: "bot:b1:旧任务", state: "succeeded", updated_at: 20 },
    { title: "bot:b2:别人的任务", state: "waiting_approval", updated_at: 30 },
  ]
  // 活动态优先于更新的终态；其他 bot 的任务不参与。
  expect(botActivityFromTasks(tasks, "b1")?.state).toBe("running")
  expect(botActivityFromTasks(tasks, "b1")?.title).toBe("整理报告")
  expect(botActivityFromTasks(tasks, "b1")?.step).toBe(null)
  expect(botActivityFromTasks(tasks, "b2")?.state).toBe("waiting_approval")
  // 只有终态任务 = 没有活动，名字位回落助理名。
  expect(botActivityFromTasks(tasks.slice(1, 2), "b1")).toBe(null)
  expect(botActivityFromTasks([], "b1")).toBe(null)
})

test("消息流尾部状态行：执行中的具体操作优先，工具结束后回到思考中", () => {
  const base = { title: "bot:b1:整理报告", state: "running", updated_at: 10 }
  const status = (activity: TaskActivity | null, state = "running") =>
    workingStatusLabel(botActivityFromTasks([{ ...base, state, activity }], "b1"))

  expect(status({ kind: "tool_started", tool: "bash", seq: 3, at: 1 })).toBe("运行命令…")
  expect(status({ kind: "tool_started", tool: "grep", seq: 5, at: 3 })).toBe("搜索内容…")
  // MCP 外部工具带 server · tool（与执行记录同一份映射）。
  expect(status({ kind: "tool_started", tool: "mcp__notion__search", seq: 7, at: 5 })).toBe(
    "MCP 调用 · notion · search…",
  )
  // 工具调用结束 = 模型在想下一步，不再回显「完成」。
  expect(status({ kind: "tool_finished", tool: "read", ok: true, seq: 4, at: 2 })).toBe("思考中…")
  expect(status({ kind: "tool_finished", tool: "read", ok: false, seq: 4, at: 2 })).toBe("思考中…")
  expect(status(null)).toBe("思考中…")
  // 等确认时审批卡已在会话里，状态行不占一行；排队时说明排队。
  expect(status({ kind: "approval_requested", seq: 6, at: 4 }, "waiting_approval")).toBe("")
  expect(status(null, "queued")).toBe("排队中…")
  expect(workingStatusLabel(null)).toBe("")
})

test("Goo 交接只接收本轮真实回复，失败与取消不伪装成回答", () => {
  const previous = { id: "m1", kind: "bot" as const, text: "上一条" }
  const reply = { id: "m2", kind: "bot" as const, text: "真实回复" }
  expect(replyAfterWork("m1", previous, true, "running")).toBe(null)
  expect(replyAfterWork("m1", reply, true, "running")).toBe(reply)
  expect(replyAfterWork("m1", reply, false, "succeeded")).toBe(reply)
  expect(replyAfterWork("m1", reply, false, "failed")).toBe(null)
  expect(replyAfterWork("m1", reply, false, "cancelled")).toBe(null)
  expect(replyAfterWork(null, null, true, "running")).toBe(null)
})

test("本机任务按 bot 前缀显示真实助理名，且冒号不截断标题", () => {
  const parsed = parseCliTaskTitle("bot:b1:整理：季度报告")
  expect(parsed.botId).toBe("b1")
  expect(parsed.text).toBe("整理：季度报告")
  expect(parsed.steer).toBe(false)

  const alex: Bot = {
    id: "b1",
    name: "Alex",
    face: "monalisa",
    expression: 0,
    time: "",
    messages: [],
  }
  const tasks = cliTasks(
    [
      { id: "t1", title: "bot:b1:整理：季度报告", state: "succeeded", needs_human: false },
      { id: "t2", title: "临时任务", state: "running", needs_human: false },
    ],
    (id) => (id === "b1" ? alex : undefined),
  )
  expect(tasks[0].bot.name).toBe("Alex")
  expect(tasks[0].title).toBe("整理：季度报告")
  expect(tasks[1].bot.name).toBe("本机 pally")
  expect(tasks[1].title).toBe("临时任务")
})

test("对话式引导：创建 → 连接 → 登录（未登录只开放 Free）→ 订阅 → 导入 → 场景卡片", async () => {
  // 桌面宽：引导完成后要落在同一个对话页、左栏同时可见（手机上左栏是单列，
  // 引导完成会停在会话页，`HOME_MARK` 本就不在屏上）。
  const app = await open(ENTRY, { width: 1440, height: 900, network: {} })
  // 步骤 0：对话创建助理（点卡片打开与主应用一致的招募弹窗，填名字后创建）
  await app.waitFor("创建助理")
  await app.press("创建助理")
  await app.waitFor("确认招募")
  await app.type("text:例如：Alex", "Nova")
  await app.press("确认招募")

  // 步骤 1：连接应用
  await app.waitFor("连接你的应用")
  await app.press("跳过，不连应用")

  // 步骤 2：登录账户（可选）
  await app.waitFor("使用 Google 登录")
  await app.press("跳过登录，继续")

  // 步骤 3：选择订阅套餐（未登录只开放 Free）
  await app.waitFor("选择订阅套餐")
  expect(app.texts().join(" ")).toContain("只能选择 Free")
  expect(app.shows("继续使用 Free")).toBe(true)

  // 点付费档 → 回到登录卡，档位不被选中
  await app.press("Plus 套餐")
  await app.waitFor("使用 Google 登录")
  expect(app.shows("继续使用 Plus")).toBe(false)

  // 跳过登录继续走完：订阅 Free → 导入模型 → 展示天气/股票/待办场景卡片 → 进入对话
  await app.press("跳过登录，继续")
  await app.waitFor("继续使用 Free")
  await app.press("继续使用 Free")

  // 步骤 4：导入模型
  await app.waitFor("接入你的模型")
  await app.press("使用内置默认模型")

  // 步骤 5：互动教程（Tab 补全查天气 → 气泡操作 → 卡片缩放 → 语音查股票）
  await passTutorial(app, (texts) => {
    const showcase = texts.join(" ")
    expect(showcase).toContain("上海")
    expect(showcase).toContain("Apple")
    expect(showcase).toContain("新手教程全部完成")
  })
  // 完成后停在同一个对话页，且首个助理已经建好（左栏列出它，主区是它的会话）。
  await app.waitFor(HOME_MARK)
  expect(app.shows(HOME_MARK)).toBe(true)
  expect(app.texts().join(" ")).toContain("Nova")
}, 90_000)

const WEATHER_VIEW = {
  place: "上海",
  source: "search",
  current: { temp: 22, feels_like: 21, humidity: 60, wind_kph: 9, code: 0, text: "晴" },
  days: [
    { day: "11 月 7 日", tab: "今天", icon: "sun", sky: "clear", cond: "晴", t: 22, hi: 25, lo: 15 },
  ],
}

test("task.result 里的 ```weather 围栏 → 直接的 ready 天气消息（带 data）", () => {
  const raw = `上海今天晴。\n\n\`\`\`weather\n${JSON.stringify(WEATHER_VIEW)}\n\`\`\``
  const plan = planWeatherReply(raw, () => "w-test")

  // 正文只留围栏外的文字：围栏本身不再出现在气泡里。
  expect(plan.text).toBe("上海今天晴。")
  expect(plan.messages.length).toBe(1)

  // 模型产出的结构化数据直接成为一条 ready 天气消息（不再发宿主命令、不再等回执）。
  const msg = plan.messages[0] as {
    id: string
    kind: string
    city: string
    days: number
    state: string
    data?: { place: string; days: { icon: string }[] }
  }
  expect(msg).toMatchObject({ id: "w-test", kind: "weather", city: "上海", days: 1, state: "ready" })
  expect(msg.data?.place).toBe("上海")
  expect(msg.data?.days[0]?.icon).toBe("sun")
})

test("天气围栏结构非法时整段回落正文", () => {
  const ok = parseWeatherReply("```weather\n" + JSON.stringify(WEATHER_VIEW) + "\n```")
  expect(ok.text).toBe("")
  expect(ok.views.length).toBe(1)
  expect(ok.views[0]?.place).toBe("上海")

  // 坏 JSON / 字段类型不对 / 超过体积上限：都当普通文字，不生成天气视图（不猜）。
  const broken = "上海今天晴。\n```weather\n{\"place\": }\n```"
  expect(parseWeatherReply(broken)).toEqual({ text: broken, views: [] })
  const hugeView = JSON.stringify({ ...WEATHER_VIEW, place: "上".repeat(MAX_WEATHER_DIRECTIVE) })
  const huge = `\`\`\`weather\n${hugeView}\n\`\`\``
  expect(parseWeatherReply(huge)).toEqual({ text: huge, views: [] })
})

const MAIL_VIEW = {
  title: "收件箱",
  items: [
    {
      from: "张三",
      subject: "周会改到周四",
      preview: "时间改到周四下午三点，会议室不变。",
      time: "09:41",
      unread: true,
      group: "今天",
    },
  ],
}

test("mail 围栏解析：合法邮件列表成卡片，缺字段 / 空列表回落正文", () => {
  const ok = parseCardReply("邮件如下。\n```mail\n" + JSON.stringify(MAIL_VIEW) + "\n```")
  expect(ok.text).toBe("邮件如下。")
  expect(ok.cards.length).toBe(1)
  const card = ok.cards[0] as {
    kind: string
    card: { type: string; data: { title?: string; items: { from: string; unread?: boolean }[] } }
  }
  expect(card.card.type).toBe("mail")
  expect(card.card.data.title).toBe("收件箱")
  expect(card.card.data.items.length).toBe(1)
  expect(card.card.data.items[0]?.from).toBe("张三")
  expect(card.card.data.items[0]?.unread).toBe(true)

  // 缺 preview（列表必填的一行摘要）/ 空列表 → 整段回落正文，不出半张卡。
  const missing = "```mail\n" + JSON.stringify({ items: [{ from: "张三", subject: "x", time: "09:41" }] }) + "\n```"
  expect(parseCardReply(missing)).toEqual({ text: missing, cards: [] })
  const empty = "```mail\n" + JSON.stringify({ items: [] }) + "\n```"
  expect(parseCardReply(empty)).toEqual({ text: empty, cards: [] })
})

const PARCEL_VIEW = {
  carrier: "顺丰速运",
  tracking: "SF1234567890",
  status: "运输中",
  eta: "明天 18:00 前",
  from: "杭州",
  to: "上海",
  events: [
    { time: "11 月 16 日 09:12", text: "快件已到达上海转运中心", place: "上海" },
    { time: "11 月 15 日 21:40", text: "快件已从杭州发出", place: "杭州" },
  ],
}

const CART_VIEW = {
  merchant: "星巴克",
  currency: "¥",
  items: [
    { name: "燕麦拿铁", qty: 2, price: 32, note: "大杯 / 少冰" },
    { name: "可颂", qty: 1, price: 18 },
  ],
  subtotal: 82,
  shipping: 0,
  discount: 8,
  total: 74,
}

test("parcel 围栏解析：合法卡片按顺序生成，缺字段或数值非法回落正文", () => {
  const raw = "快递到了。\n```parcel\n" + JSON.stringify(PARCEL_VIEW) + "\n```"
  const ok = parseCardReply(raw)
  expect(ok.text).toBe("快递到了。")
  expect(ok.cards.length).toBe(1)
  const parcel = ok.cards[0] as {
    kind: string
    card: { type: string; data: { carrier: string; tracking: string; status: string; events: { time: string }[] } }
  }
  expect(parcel.card.type).toBe("parcel")
  expect(parcel.card.data.carrier).toBe("顺丰速运")
  expect(parcel.card.data.tracking).toBe("SF1234567890")
  expect(parcel.card.data.events.length).toBe(2)
  expect(parcel.card.data.events[0]?.time).toBe("11 月 16 日 09:12")

  // 缺运单号 / 空轨迹 / 状态超长 → 整段回落正文，不出半张卡。
  const missingTracking = "```parcel\n" + JSON.stringify({ ...PARCEL_VIEW, tracking: "" }) + "\n```"
  expect(parseCardReply(missingTracking)).toEqual({ text: missingTracking, cards: [] })
  const noEvents = "```parcel\n" + JSON.stringify({ ...PARCEL_VIEW, events: [] }) + "\n```"
  expect(parseCardReply(noEvents)).toEqual({ text: noEvents, cards: [] })
  const longStatus = "```parcel\n" + JSON.stringify({ ...PARCEL_VIEW, status: "运".repeat(25) }) + "\n```"
  expect(parseCardReply(longStatus)).toEqual({ text: longStatus, cards: [] })

  // 可选字段的空串 / 全空白归为 undefined：不渲染空行，也不整卡判死。
  const sparse = parseCardReply(
    "```parcel\n" +
      JSON.stringify({ ...PARCEL_VIEW, eta: "   ", from: "", to: undefined }) +
      "\n```",
  )
  expect(sparse.cards.length).toBe(1)
  const sparseParcel = sparse.cards[0] as { card: { data: { eta?: string; from?: string; to?: string } } }
  expect(sparseParcel.card.data.eta).toBe(undefined)
  expect(sparseParcel.card.data.from).toBe(undefined)
  expect(sparseParcel.card.data.to).toBe(undefined)
})

const TODO_VIEW = {
  title: "今天的待办",
  items: [
    { text: "回设计评审邮件", note: "周五前", done: false },
    { text: "取快递", done: true },
  ],
  footer: "2 条来自提醒事项",
}

const COUNTDOWN_VIEW = {
  title: "考研",
  date: "2026-12-20",
  time: "08:30 开考",
  tag: "考试",
}

const TRANSLATE_VIEW = {
  source: "The quick brown fox jumps over the lazy dog.",
  translated: "敏捷的棕色狐狸跳过了懒惰的狗。",
  from: "英语",
  to: "中文",
}

const RECIPE_VIEW = {
  name: "番茄炒蛋",
  meta: { time: "15 分钟", servings: "2 人份", difficulty: "简单" },
  ingredients: ["番茄 2 个", "鸡蛋 3 个"],
  steps: ["番茄切块，鸡蛋打散。", "热锅下油，先炒蛋盛出。", "下番茄炒软，回锅合炒调味。"],
}

const MUSIC_VIEW = {
  name: "夜曲",
  artist: "周杰伦",
  album: "11月的萧邦",
  state: "playing",
  durationSec: 214,
  positionSec: 58,
}

test("todo / translate / recipe / music 围栏解析：合法成卡，非法回落正文", () => {
  const raw =
    "安排如下。\n```todo\n" +
    JSON.stringify(TODO_VIEW) +
    "\n```\n```translate\n" +
    JSON.stringify(TRANSLATE_VIEW) +
    "\n```\n```recipe\n" +
    JSON.stringify(RECIPE_VIEW) +
    "\n```\n```music\n" +
    JSON.stringify(MUSIC_VIEW) +
    "\n```"
  const ok = parseCardReply(raw)
  expect(ok.text).toBe("安排如下。")
  expect(ok.cards.length).toBe(4)

  const todo = ok.cards[0] as { card: { type: string; data: { title: string; items: { text: string; done?: boolean }[]; footer?: string } } }
  expect(todo.card.type).toBe("todo")
  expect(todo.card.data.title).toBe("今天的待办")
  expect(todo.card.data.items.length).toBe(2)
  expect(todo.card.data.items[1]?.done).toBe(true)
  expect(todo.card.data.footer).toBe("2 条来自提醒事项")

  const translate = ok.cards[1] as { card: { type: string; data: { source: string; translated: string; to: string } } }
  expect(translate.card.type).toBe("translate")
  expect(translate.card.data.to).toBe("中文")

  const recipe = ok.cards[2] as { card: { type: string; data: { name: string; meta?: { time?: string }; ingredients: string[]; steps: string[] } } }
  expect(recipe.card.type).toBe("recipe")
  expect(recipe.card.data.meta?.time).toBe("15 分钟")
  expect(recipe.card.data.ingredients.length).toBe(2)
  expect(recipe.card.data.steps.length).toBe(3)

  const music = ok.cards[3] as { card: { type: string; data: { name: string; artist: string; state?: string; durationSec?: number; positionSec?: number } } }
  expect(music.card.type).toBe("music")
  expect(music.card.data.state).toBe("playing")
  expect(music.card.data.durationSec).toBe(214)

  for (const [lang, bad] of [
    ["todo", { ...TODO_VIEW, items: [] }],
    ["todo", { ...TODO_VIEW, items: [{ text: "   " }] }],
    ["translate", { ...TRANSLATE_VIEW, to: "" }],
    ["translate", { ...TRANSLATE_VIEW, translated: undefined }],
    ["recipe", { ...RECIPE_VIEW, ingredients: [] }],
    ["recipe", { ...RECIPE_VIEW, meta: {} }],
    ["music", { ...MUSIC_VIEW, positionSec: 300 }],
    ["music", { ...MUSIC_VIEW, state: "buffering" }],
    ["music", { ...MUSIC_VIEW, durationSec: 86_401 }],
  ] as const) {
    const rawBad = "```" + lang + "\n" + JSON.stringify(bad) + "\n```"
    expect(parseCardReply(rawBad)).toEqual({ text: rawBad, cards: [] })
  }

  const sparse = parseCardReply(
    "```todo\n" +
      JSON.stringify({ ...TODO_VIEW, footer: "  " }) +
      "\n```\n```translate\n" +
      JSON.stringify({ ...TRANSLATE_VIEW, from: "" }) +
      "\n```\n```recipe\n" +
      JSON.stringify({ ...RECIPE_VIEW, meta: undefined }) +
      "\n```\n```music\n" +
      JSON.stringify({ name: "Plainsong", artist: "The Cure" }) +
      "\n```",
  )
  expect(sparse.cards.length).toBe(4)
  const sparseTodo = sparse.cards[0] as { card: { data: { footer?: string } } }
  expect(sparseTodo.card.data.footer).toBe(undefined)
  const sparseRecipe = sparse.cards[2] as { card: { data: { meta?: unknown } } }
  expect(sparseRecipe.card.data.meta).toBe(undefined)
})

test("mermaid 围栏解析：合法源码成卡片，非法回落正文", () => {
  // 合法：flowchart 头 → kind:"card"，正文块被摘除
  const ok = parseCardReply("看这个流程。\n```mermaid\nflowchart LR\n  A --> B\n```")
  expect(ok.text).toBe("看这个流程。")
  expect(ok.cards.length).toBe(1)
  const card = ok.cards[0] as { kind: string; card: { type: string; data: { code: string } } }
  expect(card.card.type).toBe("mermaid")
  expect(card.card.data.code).toContain("flowchart LR")
  expect(card.card.data.code).toContain("A --> B")

  // 时序图 / stateDiagram-v2 也在白名单
  expect(parseCardReply("```mermaid\nsequenceDiagram\n  A->>B: hi\n```").cards.length).toBe(1)
  expect(parseCardReply("```mermaid\nstateDiagram-v2\n  [*] --> s1\n```").cards.length).toBe(1)

  // 首行不是图类型头 → 当普通文字（防 ```mermaid 被当普通代码块乱用）
  const notDiagram = "```mermaid\nconst x = 1\n```"
  expect(parseCardReply(notDiagram)).toEqual({ text: notDiagram, cards: [] })

  // 空体 / 超体积上限 → 回落正文
  expect(parseCardReply("```mermaid\n   \n```").cards.length).toBe(0)
  const huge = "```mermaid\nflowchart LR\n" + "A --> B\n".repeat(9000) + "```"
  expect(parseCardReply(huge)).toEqual({ text: huge, cards: [] })

  // 混合围栏：合法 mermaid 与非法邻居同现 → 整段回落（宁要原文不要错卡）
  const mixed = "a\n```mermaid\nflowchart LR\n A --> B\n```\nb\n```map\n{bad}\n```"
  expect(parseCardReply(mixed)).toEqual({ text: mixed, cards: [] })
})

test("Mermaid 原生绘制：流程图 / 时序图 / 饼图解析成图元，未覆盖类型回源码", () => {
  const measure = (value: string, size: number) => value.length * size * 0.6
  const palette = {
    fg: "#18181b",
    muted: "#71717a",
    border: "#dedee0",
    surface: "#ffffff",
    surfaceAlt: "#f6f6f7",
    accent: "#3b9eff",
    accentSoft: "rgba(59,158,255,0.18)",
    onAccent: "#fcfcfc",
    groupFill: "rgba(24,24,27,0.03)",
    groupBorder: "#dedee0",
    series: ["#e76e50", "#2a9d90"],
  }

  const flow = parseMermaidSource("flowchart LR\n  A[用户] -->|要图| B{要图吗}\n  B --> C[输出]")
  expect(flow?.kind).toBe("flow")
  if (flow?.kind === "flow") {
    expect(flow.nodes.length).toBe(3)
    expect(flow.edges.length).toBe(2)
    expect(flow.edges[0].label).toBe("要图")
    expect(flow.nodes[1].shape).toBe("diamond")
    const layout = layoutMermaid(flow, measure, palette)
    expect(layout.width > 0 && layout.height > 0).toBe(true)
    expect(layout.prims.some((prim) => prim.k === "text" && prim.text === "用户")).toBe(true)
    expect(layout.prims.some((prim) => prim.k === "arrow")).toBe(true)
  }

  // 子图、自环与虚线不炸；节点仍完整
  const grouped = parseMermaidSource('flowchart TD\n  subgraph G["组"]\n    A --> A\n  end\n  A -.-> B')
  expect(grouped?.kind).toBe("flow")
  if (grouped?.kind === "flow") {
    expect(grouped.groups[0].title).toBe("组")
    expect(layoutMermaid(grouped, measure, palette).height > 0).toBe(true)
  }

  const sequence = parseMermaidSource("sequenceDiagram\n  participant A as 用户\n  A->>B: 你好\n  Note over A: 记一下")
  expect(sequence?.kind).toBe("sequence")
  if (sequence?.kind === "sequence") {
    expect(sequence.actors[0].label).toBe("用户")
    expect(layoutMermaid(sequence, measure, palette).prims.length > 0).toBe(true)
  }

  const pie = parseMermaidSource('pie title 占比\n  "甲" : 3\n  "乙" : 1')
  expect(pie?.kind).toBe("pie")
  if (pie?.kind === "pie") expect(layoutMermaid(pie, measure, palette).prims.some((prim) => prim.k === "slice")).toBe(true)

  // gantt / classDiagram 等未覆盖类型：返回 null（渲染侧回落源码，不硬画）
  expect(parseMermaidSource("gantt\n  title x")).toBe(null)
  expect(parseMermaidSource("classDiagram\n  A --> B")).toBe(null)
})

const FX_VIEW = {
  from: "USD",
  to: "CNY",
  amount: 100,
  converted: 723.1,
  rate: 7.231,
  date: "2026-11-13",
}

const WORD_VIEW = {
  word: "serendipity",
  phonetic: "/ˌserənˈdɪpəti/",
  lang: "英语",
  meanings: [{ pos: "n.", def: "意外发现珍宝的运气；机缘巧合" }],
  examples: [{ text: "Finding this café was pure serendipity.", translated: "找到这家咖啡馆纯属机缘巧合。" }],
  note: "联想：serene（宁静）+ dip（浸入）→ 在宁静中撞见惊喜",
}

const COMPARE_VIEW = {
  title: "周末去哪",
  options: [
    { name: "上山", tagline: "凉快", pros: ["看日出", "人少"], cons: ["要早起"], score: 8.5 },
    { name: "下海", tagline: "玩水", pros: ["晒太阳"], cons: ["晒黑", "堵车"] },
  ],
  verdict: "想睡懒觉就下海，想看日出就上山",
}

const TRIP_VIEW = {
  title: "东京三日",
  meta: { days: "3 天", budget: "人均 ¥8000" },
  days: [
    {
      label: "D1",
      title: "经典打卡",
      items: [{ time: "09:00", name: "浅草寺", place: "台东区", note: "早去避开人流" }],
    },
    { label: "D2", items: [{ name: "筑地市场" }] },
  ],
  tips: ["西瓜卡提前买"],
}

const PALETTE_VIEW = {
  name: "暗夜森林",
  theme: "深色",
  colors: [
    { hex: "#0b1e14", name: "深林黑", usage: "背景" },
    { hex: "#7BC96F", name: "萤光", usage: "主色" },
    { hex: "#E8F0E4", name: "晨雾", usage: "文字" },
  ],
}

test("fx / word / compare / palette 围栏解析：合法成卡，非法回落正文", () => {
  const raw =
    "如下。\n```fx\n" +
    JSON.stringify(FX_VIEW) +
    "\n```\n```word\n" +
    JSON.stringify(WORD_VIEW) +
    "\n```\n```compare\n" +
    JSON.stringify(COMPARE_VIEW) +
    "\n```\n```palette\n" +
    JSON.stringify(PALETTE_VIEW) +
    "\n```"
  const ok = parseCardReply(raw)
  expect(ok.text).toBe("如下。")
  expect(ok.cards.length).toBe(4)

  const fx = ok.cards[0] as { card: { type: string; data: { from: string; to: string; amount: number; converted: number; rate: number; date?: string } } }
  expect(fx.card.type).toBe("fx")
  expect(fx.card.data.from).toBe("USD")
  expect(Math.round(fx.card.data.converted * 100)).toBe(72310)
  expect(fx.card.data.rate).toBe(7.231)

  const word = ok.cards[1] as { card: { type: string; data: { word: string; meanings: { pos?: string; def: string }[]; examples?: { text: string }[]; note?: string } } }
  expect(word.card.type).toBe("word")
  expect(word.card.data.word).toBe("serendipity")
  expect(word.card.data.meanings[0]?.def).toContain("机缘巧合")
  expect(word.card.data.examples?.length).toBe(1)

  const compare = ok.cards[2] as { card: { type: string; data: { title: string; options: { name: string; pros: string[]; cons: string[]; score?: number }[]; verdict?: string } } }
  expect(compare.card.type).toBe("compare")
  expect(compare.card.data.options.length).toBe(2)
  expect(compare.card.data.options[0]?.score).toBe(8.5)
  expect(compare.card.data.options[1]?.cons.length).toBe(2)

  const palette = ok.cards[3] as { card: { type: string; data: { name: string; colors: { hex: string; name?: string; usage?: string }[] } } }
  expect(palette.card.type).toBe("palette")
  expect(palette.card.data.colors[0]?.hex).toBe("#0B1E14")
  expect(palette.card.data.colors.length).toBe(3)

  for (const [lang, bad] of [
    ["fx", { ...FX_VIEW, to: "USD" }],
    ["fx", { from: "美元", to: "CNY", amount: 1, converted: 7.2, rate: 7.2 }],
    ["fx", { from: "USD", to: "CNY", amount: 1, rate: 7.2 }],
    ["fx", { from: "USD", to: "CNY", amount: 100 }],
    ["fx", { ...FX_VIEW, date: "11 月 13 日" }],
    ["fx", { ...FX_VIEW, rate: -7.2 }],
    ["word", { ...WORD_VIEW, meanings: [] }],
    ["word", { ...WORD_VIEW, meanings: [{ def: "   " }] }],
    ["compare", { ...COMPARE_VIEW, options: [COMPARE_VIEW.options[0]] }],
    ["compare", { title: "t", options: [{ name: "A", pros: [], cons: [] }, { name: "B", pros: ["x"], cons: [] }] }],
    ["compare", { ...COMPARE_VIEW, options: [...COMPARE_VIEW.options, { name: "C", pros: ["y"], cons: [], score: 11 }] }],
    ["palette", { ...PALETTE_VIEW, colors: PALETTE_VIEW.colors.slice(0, 2) }],
    ["palette", { ...PALETTE_VIEW, colors: [{ hex: "#FFF", name: "白" }, { hex: "#112233" }, { hex: "#445566" }] }],
    ["palette", { ...PALETTE_VIEW, colors: [{ hex: "0B1E14" }, { hex: "#112233" }, { hex: "#445566" }] }],
  ] as const) {
    const rawBad = "```" + lang + "\n" + JSON.stringify(bad) + "\n```"
    expect(parseCardReply(rawBad)).toEqual({ text: rawBad, cards: [] })
  }

  const sparse = parseCardReply(
    "```fx\n" +
      JSON.stringify({ from: "EUR", to: "JPY", converted: 162.4, rate: 162.4 }) +
      "\n```\n```word\n" +
      JSON.stringify({ word: "resilience", meanings: [{ def: "韧性；快速恢复的能力" }] }) +
      "\n```\n```compare\n" +
      JSON.stringify({ title: "咖啡还是茶", options: [{ name: "咖啡", pros: ["提神"] }, { name: "茶", pros: ["温和"] }] }) +
      "\n```\n```palette\n" +
      JSON.stringify({ name: "晨光", colors: [{ hex: "#FFFFFF" }, { hex: "#F5E6D3" }, { hex: "#3B3024" }] }) +
      "\n```",
  )
  expect(sparse.cards.length).toBe(4)
  const sparseFx = sparse.cards[0] as { card: { data: { amount: number; date?: string } } }
  expect(sparseFx.card.data.amount).toBe(1)
  expect(sparseFx.card.data.date).toBe(undefined)
  const sparsePalette = sparse.cards[3] as { card: { data: { theme?: string; colors: { name?: string }[] } } }
  expect(sparsePalette.card.data.theme).toBe(undefined)
  expect(sparsePalette.card.data.colors[0]?.name).toBe(undefined)
})

const TIMELINE_VIEW = {
  title: "上线冲刺",
  items: [
    { date: "11-18", label: "功能冻结", desc: "只修 bug", done: true },
    { date: "11-22", label: "灰度 20%" },
  ],
  note: "口径说明",
}

const HABIT_VIEW = {
  name: "早起",
  days: [
    { date: "2026-11-15", done: true },
    { date: "2026-11-16", done: false },
  ],
  note: "记录来源",
}

const SNIPPET_VIEW = {
  title: "防抖函数",
  lang: "TypeScript",
  code: "function debounce(fn, ms) {\n  clearTimeout(t)\n}",
  note: "用法提醒",
}


const SPLIT_VIEW = {
  title: "周末聚餐",
  currency: "¥",
  people: ["阿明", "小林", "我"],
  expenses: [
    { payer: "阿明", amount: 300, note: "晚饭" },
    { payer: "小林", amount: 96, note: "打车" },
  ],
}

const CHART_VIEW = {
  title: "本周专注时长",
  unit: "分钟",
  items: [
    { label: "周一", value: 50 },
    { label: "周二", value: 100.5 },
  ],
  note: "口径说明",
}

const EXPENSE_VIEW = {
  title: "今日支出",
  currency: "¥",
  items: [
    { name: "午饭", amount: 35, category: "餐饮" },
    { name: "地铁", amount: 12 },
  ],
  note: "来源说明",
}

const GOAL_VIEW = {
  title: "存款计划",
  unit: "元",
  target: 50000,
  done: 18000,
  deadline: "2026-12-31",
  milestones: [
    { label: "攒出第一个一万", done: true },
    { label: "过半" },
  ],
  note: "口径说明",
}

const CONVERT_VIEW = {
  value: 180,
  unit: "磅",
  items: [
    { unit: "公斤", value: 81.6 },
    { unit: "英石", value: 12.86 },
  ],
}

const LINKS_VIEW = {
  title: "Rust 入门",
  items: [
    { name: "The Rust Book", url: "https://doc.rust-lang.org/book/" },
    { name: "Rust by Example", url: "https://doc.rust-lang.org/rust-by-example/" },
  ],
  note: "官方教程",
}

test("timeline / habit / split 围栏解析：合法成卡，非法回落正文", () => {
  const raw =
    "如下。\n```timeline\n" +
    JSON.stringify(TIMELINE_VIEW) +
    "\n```\n```habit\n" +
    JSON.stringify(HABIT_VIEW) +
    "\n```\n```split\n" +
    JSON.stringify(SPLIT_VIEW) +
    "\n```"
  const ok = parseCardReply(raw)
  expect(ok.text).toBe("如下。")
  expect(ok.cards.length).toBe(3)

  const timeline = ok.cards[0] as { card: { type: string; data: { title: string; items: { date: string; label: string; done?: boolean }[]; note?: string } } }
  expect(timeline.card.type).toBe("timeline")
  expect(timeline.card.data.items.length).toBe(2)
  expect(timeline.card.data.items[0]?.done).toBe(true)
  expect(timeline.card.data.items[1]?.done).toBe(undefined)

  const habit = ok.cards[1] as { card: { type: string; data: { name: string; days: { date: string; done: boolean }[] } } }
  expect(habit.card.type).toBe("habit")
  expect(habit.card.data.days.length).toBe(2)
  expect(habit.card.data.days[1]?.done).toBe(false)

  const split = ok.cards[2] as { card: { type: string; data: { title: string; people: string[]; expenses: { payer: string; amount: number }[] } } }
  expect(split.card.type).toBe("split")
  expect(split.card.data.people.length).toBe(3)
  expect(split.card.data.expenses[0]?.payer).toBe("阿明")

  for (const [lang, bad] of [
    ["timeline", { ...TIMELINE_VIEW, items: [TIMELINE_VIEW.items[0]] }],
    ["timeline", { ...TIMELINE_VIEW, items: [{ date: "11-18", label: "   " }, TIMELINE_VIEW.items[1]] }],
    ["timeline", { ...TIMELINE_VIEW, items: [...TIMELINE_VIEW.items, ...Array.from({ length: 11 }, (_, i) => ({ date: `D${i}`, label: "x" }))] }],
    ["habit", { ...HABIT_VIEW, days: [{ date: "2026-11-15" }] }],
    ["habit", { ...HABIT_VIEW, days: [{ date: "2026-11-15", done: true }, { date: "2099-01-01", done: true }] }],
    ["habit", { ...HABIT_VIEW, days: [{ date: "2026-02-30", done: true }] }],
    ["habit", { ...HABIT_VIEW, days: [] }],
    ["split", { ...SPLIT_VIEW, expenses: [{ payer: "路人", amount: 100 }] }],
    ["split", { ...SPLIT_VIEW, expenses: [{ payer: "阿明", amount: -1 }] }],
    ["split", { ...SPLIT_VIEW, people: ["阿明", "阿明"] }],
    ["split", { ...SPLIT_VIEW, people: ["阿明"] }],
  ] as const) {
    const rawBad = "```" + lang + "\n" + JSON.stringify(bad) + "\n```"
    expect(parseCardReply(rawBad)).toEqual({ text: rawBad, cards: [] })
  }

  const sparse = parseCardReply(
    "```timeline\n" +
      JSON.stringify({ title: "搬家", items: [{ date: "周六", label: "打包" }, { date: "周日", label: "入住" }] }) +
      "\n```\n```split\n" +
      JSON.stringify({ title: "打车", people: ["我", "你"], expenses: [{ payer: "我", amount: 40 }] }) +
      "\n```",
  )
  expect(sparse.cards.length).toBe(2)
  const sparseTimeline = sparse.cards[0] as { card: { data: { note?: string; items: { desc?: string }[] } } }
  expect(sparseTimeline.card.data.note).toBe(undefined)
  expect(sparseTimeline.card.data.items[0]?.desc).toBe(undefined)
})

test("chart / goal / convert / links 围栏解析：合法成卡，非法回落正文", () => {
  const raw =
    "如下。\n```chart\n" +
    JSON.stringify(CHART_VIEW) +
    "\n```\n```goal\n" +
    JSON.stringify(GOAL_VIEW) +
    "\n```\n```convert\n" +
    JSON.stringify(CONVERT_VIEW) +
    "\n```\n```links\n" +
    JSON.stringify(LINKS_VIEW) +
    "\n```"
  const ok = parseCardReply(raw)
  expect(ok.text).toBe("如下。")
  expect(ok.cards.length).toBe(4)

  const chart = ok.cards[0] as { card: { type: string; data: { title: string; unit?: string; items: { label: string; value: number }[]; note?: string } } }
  expect(chart.card.type).toBe("chart")
  expect(chart.card.data.items.length).toBe(2)
  expect(chart.card.data.items[1]?.value).toBe(100.5)

  const goal = ok.cards[1] as { card: { type: string; data: { title: string; target: number; done: number; deadline?: string; milestones?: { label: string; done?: boolean }[] } } }
  expect(goal.card.type).toBe("goal")
  expect(goal.card.data.done).toBe(18000)
  expect(goal.card.data.deadline).toBe("2026-12-31")
  expect(goal.card.data.milestones?.[0]?.done).toBe(true)
  expect(goal.card.data.milestones?.[1]?.done).toBe(undefined)

  const convert = ok.cards[2] as { card: { type: string; data: { variant: string; data: { value: number; unit: string; items: { unit: string; value: number }[] } } } }
  expect(convert.card.type).toBe("rep")
  expect(convert.card.data.variant).toBe("convert")
  expect(convert.card.data.data.value).toBe(180)
  expect(convert.card.data.data.items[0]?.value).toBe(81.6)

  const links = ok.cards[3] as { card: { type: string; data: { title?: string; items: { name: string; url: string }[] } } }
  expect(links.card.type).toBe("links")
  expect(links.card.data.items[0]?.url).toBe("https://doc.rust-lang.org/book/")

  for (const [lang, bad] of [
    ["chart", { ...CHART_VIEW, items: [CHART_VIEW.items[0]] }],
    ["chart", { ...CHART_VIEW, items: [{ label: "甲", value: 0 }, { label: "乙", value: 0 }] }],
    ["chart", { ...CHART_VIEW, items: [{ label: "甲", value: -5 }, { label: "乙", value: 10 }] }],
    ["chart", { ...CHART_VIEW, items: [{ label: "  ", value: 1 }, { label: "乙", value: 10 }] }],
    ["chart", { ...CHART_VIEW, items: Array.from({ length: 9 }, (_, i) => ({ label: `甲${i}`, value: i + 1 })) }],
    ["goal", { ...GOAL_VIEW, target: 0 }],
    ["goal", { ...GOAL_VIEW, done: -1 }],
    ["goal", { ...GOAL_VIEW, deadline: "2026/12/31" }],
    ["goal", { ...GOAL_VIEW, deadline: "2026-02-30" }],
    ["goal", { ...GOAL_VIEW, milestones: [{ label: "  ", done: true }] }],
    ["convert", { ...CONVERT_VIEW, unit: "  " }],
    ["convert", { ...CONVERT_VIEW, items: [] }],
    ["convert", { ...CONVERT_VIEW, value: "180" }],
    ["links", { ...LINKS_VIEW, items: [{ name: "Rust Book", url: "ftp://doc.rust-lang.org/book/" }] }],
    ["links", { ...LINKS_VIEW, items: [{ name: "Rust Book", url: "https://localhost" }] }],
    ["links", { ...LINKS_VIEW, items: [{ name: "Rust Book", url: "doc.rust-lang.org/book/" }] }],
    ["links", { ...LINKS_VIEW, items: [{ name: "  ", url: "https://doc.rust-lang.org/book/" }] }],
    ["links", { ...LINKS_VIEW, items: [] }],
  ] as const) {
    const rawBad = "```" + lang + "\n" + JSON.stringify(bad) + "\n```"
    expect(parseCardReply(rawBad)).toEqual({ text: rawBad, cards: [] })
  }

  const sparse = parseCardReply(
    "```chart\n" +
      JSON.stringify({ title: "投票", items: [{ label: "上山", value: 3 }, { label: "下海", value: 5 }] }) +
      "\n```\n```goal\n" +
      JSON.stringify({ title: "跑步", target: 100, done: 30 }) +
      "\n```\n```convert\n" +
      JSON.stringify({ value: -40, unit: "摄氏度", items: [{ unit: "华氏度", value: -40 }] }) +
      "\n```\n```links\n" +
      JSON.stringify({ items: [{ name: "Rust Book", url: "https://doc.rust-lang.org/book/" }] }) +
      "\n```",
  )
  expect(sparse.cards.length).toBe(4)
  const sparseChart = sparse.cards[0] as { card: { data: { unit?: string; note?: string } } }
  expect(sparseChart.card.data.unit).toBe(undefined)
  expect(sparseChart.card.data.note).toBe(undefined)
  const sparseGoal = sparse.cards[1] as { card: { data: { deadline?: string; milestones?: unknown[] } } }
  expect(sparseGoal.card.data.deadline).toBe(undefined)
  expect(sparseGoal.card.data.milestones).toBe(undefined)
  const sparseConvert = sparse.cards[2] as { card: { type: string; data: { variant: string; data: { value: number } } } }
  expect(sparseConvert.card.type).toBe("rep")
  expect(sparseConvert.card.data.variant).toBe("convert")
  expect(sparseConvert.card.data.data.value).toBe(-40)
  const sparseLinks = sparse.cards[3] as { card: { data: { title?: string } } }
  expect(sparseLinks.card.data.title).toBe(undefined)
})

test("分账结算 / 打卡连续天数 / 卡片复制文本：确定性计算", () => {
  const settle = splitSettle(["阿明", "小林", "我"], [
    { payer: "阿明", amount: 300 },
    { payer: "小林", amount: 96 },
  ])
  expect(settle?.total).toBe(396)
  expect(Math.round(settle!.perPerson * 100)).toBe(13200)
  expect(settle!.positions.map((p) => Math.round(p.balance * 100))).toEqual([16800, -3600, -13200])
  expect(settle!.transfers).toEqual([
    { from: "我", to: "阿明", amount: 132 },
    { from: "小林", to: "阿明", amount: 36 },
  ])

  const odd = splitSettle(["甲", "乙", "丙"], [{ payer: "甲", amount: 100 }])
  expect(Math.round(odd!.total * 100)).toBe(10000)
  expect(Math.round(odd!.positions.reduce((n, p) => n + p.share * 100, 0))).toBe(10000)
  expect(odd!.positions.map((p) => Math.round(p.share * 100))).toEqual([3334, 3333, 3333])
  expect(odd!.transfers).toEqual([
    { from: "乙", to: "甲", amount: 33.33 },
    { from: "丙", to: "甲", amount: 33.33 },
  ])

  expect(habitStreak([
    { date: "2026-11-13", done: true },
    { date: "2026-11-16", done: true },
    { date: "2026-11-15", done: true },
    { date: "2026-11-14", done: false },
  ])).toBe(2)
  expect(habitStreak([{ date: "2026-11-16", done: false }])).toBe(0)
  expect(habitStreak([{ date: "2026-02-30", done: true }])).toBe(null)

  expect(cardToText({ type: "fx", data: { from: "USD", to: "CNY", amount: 100, converted: 723.1, rate: 7.231, date: "2026-11-13" } }))
    .toBe("100 USD = 723.10 CNY（1 USD = 7.2310 CNY，2026-11-13）")
  expect(cardToText({ type: "todo", data: { title: "今天", items: [{ text: "取快递", done: true }, { text: "回邮件", done: false }] } }))
    .toBe("今天\n[x] 取快递\n[ ] 回邮件")
  expect(cardToText({ type: "timeline", data: { title: "上线", items: [{ date: "11-18", label: "冻结", done: true }] } }))
    .toBe("上线\n[x] 11-18 冻结")
  expect(cardToText({ type: "split", data: { title: "聚餐", currency: "¥", people: ["阿明", "我"], expenses: [{ payer: "阿明", amount: 300, note: "晚饭" }] } }))
    .toBe("分账：聚餐\n- 阿明 付 ¥300（晚饭）")

  expect(goalPercent(18000, 50000)).toBe(36)
  expect(goalPercent(120, 100)).toBe(120)
  expect(goalPercent(50, 0)).toBe(0)
  expect(cardToText({ type: "chart", data: { title: "专注", unit: "分钟", items: [{ label: "周一", value: 50 }, { label: "周二", value: 100.5 }] } }))
    .toBe("统计图：专注\n- 周一 50 分钟\n- 周二 100.5 分钟")
  expect(cardToText({ type: "goal", data: { title: "存款", unit: "元", target: 50000, done: 18000, milestones: [{ label: "首个一万", done: true }] } }))
    .toBe("目标：存款 · 18000/50000 元\n[x] 首个一万")
  expect(cardToText({ type: "rep", data: { variant: "convert", data: { value: 180, unit: "磅", items: [{ unit: "公斤", value: 81.6 }] } } }))
    .toBe("换算：180 磅\n= 81.6 公斤")
  expect(cardToText({ type: "links", data: { title: "Rust 入门", items: [{ name: "The Rust Book", url: "https://doc.rust-lang.org/book/" }] } }))
    .toBe("链接：Rust 入门\n- The Rust Book https://doc.rust-lang.org/book/")
})

test("房贷 / 健康指标 / 快捷键 围栏解析与确定性派生", () => {
  const LOAN_VIEW = { title: "首套", principal: 120, rate: 3.6, years: 30, method: "equal_payment" }
  const BMI_VIEW = { height: 170, weight: 65, age: 28 }
  const SHORTCUT_VIEW = { title: "VS Code 常用", items: [{ keys: "⌘⇧P", desc: "命令面板" }, { keys: "⌥⇧F", desc: "格式化文档" }] }

  const ok = parseCardReply(
    "如下。\n```loan\n" +
      JSON.stringify(LOAN_VIEW) +
      "\n```\n```bmi\n" +
      JSON.stringify(BMI_VIEW) +
      "\n```\n```shortcut\n" +
      JSON.stringify(SHORTCUT_VIEW) +
      "\n```",
  )
  expect(ok.text).toBe("如下。")
  expect(ok.cards.length).toBe(3)

  const loan = ok.cards[0] as { card: { type: string; data: { principal: number; method?: string } } }
  expect(loan.card.type).toBe("loan")
  expect(loan.card.data.principal).toBe(120)
  expect(loan.card.data.method).toBe("equal_payment")

  const bmi = ok.cards[1] as { card: { type: string; data: { height: number; age?: number } } }
  expect(bmi.card.type).toBe("bmi")
  expect(bmi.card.data.age).toBe(28)

  const shortcut = ok.cards[2] as { card: { type: string; data: { items: { keys: string }[] } } }
  expect(shortcut.card.type).toBe("shortcut")
  expect(shortcut.card.data.items[1]?.keys).toBe("⌥⇧F")

  for (const [lang, bad] of [
    ["loan", { ...LOAN_VIEW, principal: 0 }],
    ["loan", { ...LOAN_VIEW, rate: 0 }],
    ["loan", { ...LOAN_VIEW, years: 30.5 }],
    ["loan", { ...LOAN_VIEW, method: "lump_sum" }],
    ["bmi", { ...BMI_VIEW, height: 300 }],
    ["bmi", { ...BMI_VIEW, weight: 10 }],
    ["bmi", { ...BMI_VIEW, age: 0 }],
    ["shortcut", { ...SHORTCUT_VIEW, items: [{ keys: "  ", desc: "命令面板" }] }],
    ["shortcut", { ...SHORTCUT_VIEW, items: [] }],
  ] as const) {
    const rawBad = "```" + lang + "\n" + JSON.stringify(bad) + "\n```"
    expect(parseCardReply(rawBad)).toEqual({ text: rawBad, cards: [] })
  }

  const sparse = parseCardReply(
    "```loan\n" +
      JSON.stringify({ principal: 80, rate: 4.2, years: 25 }) +
      "\n```\n```bmi\n" +
      JSON.stringify({ height: 175, weight: 70 }) +
      "\n```\n```shortcut\n" +
      JSON.stringify({ items: [{ keys: "⌘C", desc: "复制" }] }) +
      "\n```",
  )
  expect(sparse.cards.length).toBe(3)
  const sparseLoan = sparse.cards[0] as { card: { data: { title?: string; method?: string } } }
  expect(sparseLoan.card.data.title).toBe(undefined)
  expect(sparseLoan.card.data.method).toBe(undefined)
  const sparseBmi = sparse.cards[1] as { card: { data: { age?: number } } }
  expect(sparseBmi.card.data.age).toBe(undefined)

  const eqp = loanPayment(120, 3.6, 30, "equal_payment")
  expect(eqp.monthly).toBe(5455.74)
  expect(eqp.interest).toBe(764067.91)
  expect(eqp.total).toBe(1964067.91)
  const eqd = loanPayment(120, 3.6, 30, "equal_principal")
  expect(eqd.firstMonth).toBe(6933.33)
  expect(eqd.lastMonth).toBe(3343.33)
  expect(eqd.interest).toBe(649800)
  expect(bmiScore(170, 65)).toBe(22.5)
  expect(bmiLevel(22.5)).toBe("正常")
  expect(bmiLevel(17)).toBe("偏瘦")
  expect(bmiLevel(25)).toBe("超重")
  expect(bmiLevel(29)).toBe("肥胖")
  expect(bmiHealthyRange(170)).toEqual([53.5, 69.4])

  expect(cardToText({ type: "loan", data: { title: "首套", principal: 120, rate: 3.6, years: 30, method: "equal_payment" } }))
    .toBe("房贷：本金 120 万 · 年利率 3.6% · 30 年（等额本息）\n月供约 5,455.74 元，利息合计 764,067.91 元")
  expect(cardToText({ type: "bmi", data: { height: 170, weight: 65 } }))
    .toBe("健康指标：BMI 22.5（正常）\n身高 170 cm · 体重 65 kg · 健康体重 53.5–69.4 kg")
  expect(cardToText({ type: "shortcut", data: { title: "VS Code 常用", items: [{ keys: "⌘⇧P", desc: "命令面板" }] } }))
    .toBe("VS Code 常用\n- ⌘⇧P 命令面板")
})

test("时区 / 密码 / Cron / 语录 / 月历 围栏解析与确定性派生", () => {
  const WORLDCLOCK_VIEW = { title: "跨国排会", me: "上海", items: [{ city: "旧金山", offset: -8 }, { city: "东京", offset: 9 }] }
  const PASSWORD_VIEW = { title: "WiFi 密码", length: 16, sets: ["upper", "lower", "digit"], exclude: "ambiguous" }
  const CRON_VIEW = { expr: "30 9 * * 1-5", desc: "工作日早上 9 点半" }
  const QUOTE_VIEW = { text: "凡不能毁灭我的，必使我更强大", author: "尼采", source: "《偶像的黄昏》" }
  const MONTH_VIEW = { month: "2027-01", marks: [{ date: "2027-01-01", label: "元旦", kind: "holiday" }, { date: "2027-01-08", label: "答辩", kind: "deadline" }] }

  const ok = parseCardReply(
    "如下。\n```worldclock\n" +
      JSON.stringify(WORLDCLOCK_VIEW) +
      "\n```\n```password\n" +
      JSON.stringify(PASSWORD_VIEW) +
      "\n```\n```cron\n" +
      JSON.stringify(CRON_VIEW) +
      "\n```\n```quote\n" +
      JSON.stringify(QUOTE_VIEW) +
      "\n```\n```month\n" +
      JSON.stringify(MONTH_VIEW) +
      "\n```",
  )
  expect(ok.text).toBe("如下。")
  expect(ok.cards.length).toBe(5)

  const worldclock = ok.cards[0] as { card: { type: string; data: { items: { city: string; offset: number }[] } } }
  expect(worldclock.card.type).toBe("worldclock")
  expect(worldclock.card.data.items[0]?.offset).toBe(-8)

  const password = ok.cards[1] as { card: { type: string; data: { length: number; sets?: string[] } } }
  expect(password.card.type).toBe("password")
  expect(password.card.data.length).toBe(16)
  expect(password.card.data.sets?.length).toBe(3)

  const cron = ok.cards[2] as { card: { type: string; data: { expr: string } } }
  expect(cron.card.type).toBe("cron")
  expect(cron.card.data.expr).toBe("30 9 * * 1-5")

  const quote = ok.cards[3] as { card: { type: string; data: { author?: string } } }
  expect(quote.card.type).toBe("quote")
  expect(quote.card.data.author).toBe("尼采")

  const month = ok.cards[4] as { card: { type: string; data: { marks: { label: string; kind?: string }[] } } }
  expect(month.card.type).toBe("month")
  expect(month.card.data.marks[1]?.kind).toBe("deadline")

  // 非法形态 → 整段回落正文：偏移越界 / 非 15 分钟步进 / 空城市 /
  // 密码长度越界 / sets 空或重复或未知 / 未知 exclude /
  // cron 字段数不对 / 域越界 / 环步进为 0 / 区间倒挂 /
  // 语录空文本 / 译文超长 / 月历月份格式 / 标记不在月内 / 2 月 30 日 / 未知 kind / 空 marks。
  for (const [lang, bad] of [
    ["worldclock", { ...WORLDCLOCK_VIEW, items: [{ city: "火星", offset: 15 }] }],
    ["worldclock", { ...WORLDCLOCK_VIEW, items: [{ city: "加德满都", offset: 5.7 }] }],
    ["worldclock", { ...WORLDCLOCK_VIEW, items: [{ city: "  ", offset: 0 }] }],
    ["worldclock", { ...WORLDCLOCK_VIEW, items: [] }],
    ["password", { ...PASSWORD_VIEW, length: 7 }],
    ["password", { ...PASSWORD_VIEW, length: 65 }],
    ["password", { ...PASSWORD_VIEW, sets: [] }],
    ["password", { ...PASSWORD_VIEW, sets: ["upper", "upper"] }],
    ["password", { ...PASSWORD_VIEW, sets: ["emoji"] }],
    ["password", { ...PASSWORD_VIEW, exclude: "meme" }],
    ["cron", { ...CRON_VIEW, expr: "30 9 * * " }],
    ["cron", { ...CRON_VIEW, expr: "60 9 * * *" }],
    ["cron", { ...CRON_VIEW, expr: "30 9 * * 8" }],
    ["cron", { ...CRON_VIEW, expr: "*/0 9 * * *" }],
    ["cron", { ...CRON_VIEW, expr: "5-2 9 * * *" }],
    ["cron", { ...CRON_VIEW, expr: "30 9 * 13 *" }],
    ["quote", { ...QUOTE_VIEW, text: "   " }],
    ["quote", { ...QUOTE_VIEW, translated: "译".repeat(201) }],
    ["month", { ...MONTH_VIEW, month: "2027-13" }],
    ["month", { ...MONTH_VIEW, month: "2027-1" }],
    ["month", { ...MONTH_VIEW, marks: [{ date: "2026-12-25", label: "圣诞", kind: "holiday" }] }],
    ["month", { ...MONTH_VIEW, marks: [{ date: "2027-02-30", label: "不存在", kind: "milestone" }] }],
    ["month", { ...MONTH_VIEW, marks: [{ date: "2027-01-08", label: "答辩", kind: "party" }] }],
    ["month", { ...MONTH_VIEW, marks: [] }],
  ] as const) {
    const rawBad = "```" + lang + "\n" + JSON.stringify(bad) + "\n```"
    expect(parseCardReply(rawBad)).toEqual({ text: rawBad, cards: [] })
  }

  // 可选字段宽松：时区无 title / me / note，密码无 title / sets（全四类）/
  // exclude，cron 无 desc，quote 只留引文，月历不带 kind，照常成卡。
  const sparse = parseCardReply(
    "```worldclock\n" +
      JSON.stringify({ items: [{ city: "东京", offset: 9 }] }) +
      "\n```\n```password\n" +
      JSON.stringify({ length: 20 }) +
      "\n```\n```cron\n" +
      JSON.stringify({ expr: "0 12 * * *" }) +
      "\n```\n```quote\n" +
      JSON.stringify({ text: "知行合一" }) +
      "\n```\n```month\n" +
      JSON.stringify({ month: "2027-03", marks: [{ date: "2027-03-15", label: "复诊" }] }) +
      "\n```",
  )
  expect(sparse.cards.length).toBe(5)
  const sparseWorldclock = sparse.cards[0] as { card: { data: { title?: string; me?: string } } }
  expect(sparseWorldclock.card.data.title).toBe(undefined)
  const sparsePassword = sparse.cards[1] as { card: { data: { sets?: string[]; exclude?: string } } }
  expect(sparsePassword.card.data.sets).toBe(undefined)
  expect(sparsePassword.card.data.exclude).toBe(undefined)

  // Cron：触发时刻由界面推算（固定 from 保证确定性；2026-11-17 是周二）。
  const weekday = parseCronExpr("30 9 * * 1-5")!
  expect(cronNextRuns(weekday, new Date(2026, 10, 17, 18, 0), 3).map(cronRunLabel))
    .toEqual(["11-18 09:30", "11-19 09:30", "11-20 09:30"])
  // dow 的 7 视作 0（周日）；快进不会撞上不存在的时刻。
  expect(cronRunLabel(cronNextRuns(parseCronExpr("0 12 * * 7")!, new Date(2026, 10, 17, 18, 0), 1)[0]!))
    .toBe(cronRunLabel(cronNextRuns(parseCronExpr("0 12 * * 0")!, new Date(2026, 10, 17, 18, 0), 1)[0]!))
  // dom 与 dow 同时限定取并集：11-17 是周二，下一个命中是周一 11-23。
  expect(cronRunLabel(cronNextRuns(parseCronExpr("0 12 1 * 1")!, new Date(2026, 10, 17, 18, 0), 1)[0]!))
    .toBe("11-23 12:00")
  // 单边 dom 只认日号；「2 月 30 日」未来 8 年没有触发时刻 → 空数组。
  expect(cronRunLabel(cronNextRuns(parseCronExpr("0 12 1 * *")!, new Date(2026, 10, 17, 18, 0), 1)[0]!))
    .toBe("12-01 12:00")
  expect(cronNextRuns(parseCronExpr("0 0 30 2 *")!, new Date(2026, 10, 17, 18, 0), 5)).toEqual([])

  // 密码：本机生成（注入确定 rand），每类至少一位、exclude 真的剔掉易混字符。
  let seed = 42
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0
    return seed / 4294967296
  }
  const gen = passwordGenerate(16, ["upper", "lower", "digit", "symbol"], undefined, rand)
  expect(gen.length).toBe(16)
  expect(/[A-Z]/.test(gen)).toBe(true)
  expect(/[a-z]/.test(gen)).toBe(true)
  expect(/[0-9]/.test(gen)).toBe(true)
  expect(/[!@#$%^&*\-_=+]/.test(gen)).toBe(true)
  const clean = passwordGenerate(24, ["upper", "lower", "digit"], "ambiguous", rand)
  expect(clean.length).toBe(24)
  expect(/[0O1lI]/.test(clean)).toBe(false)
  const digits = passwordGenerate(8, ["digit"], undefined, rand)
  expect(/^\d{8}$/.test(digits)).toBe(true)

  // 时区：时刻由界面推算（显式传本机偏移保证确定性）。
  const sf = worldclockRow({ city: "旧金山", offset: -8 }, new Date(2026, 10, 17, 18, 0), 8)
  expect(sf.time).toBe("02:00")
  expect(sf.dayShift).toBe(0)
  expect(sf.isDay).toBe(false)
  expect(sf.isWork).toBe(false)
  const tokyo = worldclockRow({ city: "东京", offset: 9 }, new Date(2026, 10, 17, 8, 0), 8)
  expect(tokyo.time).toBe("09:00")
  expect(tokyo.isWork).toBe(true)
  expect(tokyo.isDay).toBe(true)
  const crossDay = worldclockRow({ city: "旧金山", offset: -8 }, new Date(2026, 10, 17, 8, 0), 8)
  expect(crossDay.time).toBe("16:00")
  expect(crossDay.dayShift).toBe(-1)
  // 城市墙钟走纯 UTC 算术（不借设备本地 getter）：平移窗口跨设备夏令时切换也稳。
  const nepal = worldclockRow({ city: "加德满都", offset: 5.75 }, new Date(2026, 10, 17, 8, 0), 8)
  expect(nepal.time).toBe("05:45")
  expect(nepal.dayShift).toBe(0)
  const nextDay = worldclockRow({ city: "惠灵顿", offset: 13 }, new Date(2026, 10, 17, 21, 30), 8)
  expect(nextDay.time).toBe("02:30")
  expect(nextDay.dayShift).toBe(1)
  expect(nextDay.isDay).toBe(false)

  // 月历：星期对齐由界面按真实日历算（2027-01-01 的星期从 Date 读，不心算）。
  const grid = monthGrid("2027-01")!
  expect(grid.days).toBe(31)
  const lead = (new Date(2027, 0, 1).getDay() + 6) % 7
  expect(grid.weeks[0]!.filter((d) => d === null).length).toBe(lead)
  expect(grid.weeks[0]![lead]).toBe(1)
  expect(grid.weeks[grid.weeks.length - 1]!.includes(31)).toBe(true)
  expect(monthGrid("2027-13")).toBe(null)
  expect(monthGrid("not-a-month")).toBe(null)

  // 复制文本：五张新卡各有转写形态（密码只转写参数，本体留在卡片上）。
  expect(cardToText({ type: "worldclock", data: { title: "跨国排会", items: [{ city: "旧金山", offset: -8 }, { city: "东京", offset: 9 }] } }))
    .toBe("时区对照：跨国排会\n- 旧金山 UTC-8\n- 东京 UTC+9")
  expect(cardToText({ type: "password", data: { title: "WiFi 密码", length: 16, sets: ["upper", "lower", "digit"], exclude: "ambiguous" } }))
    .toBe("WiFi 密码\n16 位 · upper+lower+digit · 去易混\n（密码在卡片上生成，点卡上的复制按钮拿走）")
  expect(cardToText({ type: "cron", data: { expr: "30 9 * * 1-5", desc: "工作日早上 9 点半" } }))
    .toBe("Cron：30 9 * * 1-5（工作日早上 9 点半）\n表达式合法，触发时刻见卡片")
  expect(cardToText({ type: "quote", data: { text: "知行合一", author: "王阳明" } }))
    .toBe("「知行合一」—— 王阳明")
  expect(cardToText({ type: "month", data: { month: "2027-01", marks: [{ date: "2027-01-08", label: "答辩", kind: "deadline" }] } }))
    .toBe("月历：2027-01\n- 01-08 答辩（deadline）")
})

test("预算 / 抽签 / 测验 / 训练计划 围栏解析与确定性派生", () => {
  const BUDGET_VIEW = { title: "本月预算", currency: "¥", items: [{ category: "餐饮", budget: 3000, spent: 2150 }, { category: "交通", budget: 800, spent: 760 }] }
  const PICK_VIEW = { title: "谁去买咖啡", options: ["阿明", "小林", "老王"] }
  const QUIZ_VIEW = { title: "前端面试自测", items: [{ q: "HTTP 302 表示什么", a: "临时重定向" }] }
  const WORKOUT_VIEW = { title: "居家练背", meta: { duration: "20 分钟", level: "中级" }, items: [{ name: "俯身划船", sets: 4, reps: "8-12", note: "腰背挺直" }, { name: "平板支撑", sets: 3, reps: "45 秒" }] }

  const ok = parseCardReply(
    "如下。\n```budget\n" +
      JSON.stringify(BUDGET_VIEW) +
      "\n```\n```pick\n" +
      JSON.stringify(PICK_VIEW) +
      "\n```\n```quiz\n" +
      JSON.stringify(QUIZ_VIEW) +
      "\n```\n```workout\n" +
      JSON.stringify(WORKOUT_VIEW) +
      "\n```",
  )
  expect(ok.text).toBe("如下。")
  expect(ok.cards.length).toBe(4)

  const budget = ok.cards[0] as { card: { type: string; data: { currency?: string; items: { category: string; budget: number; spent: number }[] } } }
  expect(budget.card.type).toBe("budget")
  expect(budget.card.data.currency).toBe("¥")
  expect(budget.card.data.items[0]?.spent).toBe(2150)

  const pick = ok.cards[1] as { card: { type: string; data: { options: string[] } } }
  expect(pick.card.type).toBe("pick")
  expect(pick.card.data.options.length).toBe(3)

  const quiz = ok.cards[2] as { card: { type: string; data: { items: { q: string; a: string }[] } } }
  expect(quiz.card.type).toBe("quiz")
  expect(quiz.card.data.items[0]?.a).toBe("临时重定向")

  const workout = ok.cards[3] as { card: { type: string; data: { meta?: { level?: string }; items: { name: string; sets: number; reps: string; note?: string }[] } } }
  expect(workout.card.type).toBe("workout")
  expect(workout.card.data.meta?.level).toBe("中级")
  expect(workout.card.data.items[0]?.sets).toBe(4)

  for (const [lang, bad] of [
    ["budget", { ...BUDGET_VIEW, items: [{ category: "餐饮", budget: 0, spent: 0 }] }],
    ["budget", { ...BUDGET_VIEW, items: [{ category: "餐饮", budget: 3000, spent: -1 }] }],
    ["budget", { ...BUDGET_VIEW, items: [{ category: "  ", budget: 3000, spent: 0 }] }],
    ["budget", { ...BUDGET_VIEW, items: [] }],
    ["pick", { ...PICK_VIEW, picked: "阿明" }],
    ["pick", { ...PICK_VIEW, result: "阿明" }],
    ["pick", { ...PICK_VIEW, winner: "阿明" }],
    ["pick", { ...PICK_VIEW, options: ["只此一个"] }],
    ["pick", { ...PICK_VIEW, options: ["阿明", "阿明"] }],
    ["pick", { ...PICK_VIEW, options: ["阿明", "   "] }],
    ["quiz", { ...QUIZ_VIEW, items: [{ q: "只有题" }] }],
    ["quiz", { ...QUIZ_VIEW, items: [{ q: "   ", a: "答案" }] }],
    ["quiz", { ...QUIZ_VIEW, items: [] }],
    ["workout", { ...WORKOUT_VIEW, items: [{ name: "俯卧撑", sets: 0, reps: "10" }] }],
    ["workout", { ...WORKOUT_VIEW, items: [{ name: "俯卧撑", sets: 21, reps: "10" }] }],
    ["workout", { ...WORKOUT_VIEW, items: [{ name: "平板支撑", sets: 2.5, reps: "45 秒" }] }],
    ["workout", { ...WORKOUT_VIEW, items: [{ name: "俯卧撑", sets: 3, reps: "   " }] }],
    ["workout", { ...WORKOUT_VIEW, meta: {} }],
  ] as const) {
    const rawBad = "```" + lang + "\n" + JSON.stringify(bad) + "\n```"
    expect(parseCardReply(rawBad)).toEqual({ text: rawBad, cards: [] })
  }

  const sparse = parseCardReply(
    "```budget\n" +
      JSON.stringify({ items: [{ category: "餐饮", budget: 3000, spent: 2150 }] }) +
      "\n```\n```pick\n" +
      JSON.stringify({ options: ["上山", "下海"] }) +
      "\n```\n```quiz\n" +
      JSON.stringify({ items: [{ q: "1+1", a: "2" }] }) +
      "\n```\n```workout\n" +
      JSON.stringify({ items: [{ name: "深蹲", sets: 3, reps: "12" }] }) +
      "\n```",
  )
  expect(sparse.cards.length).toBe(4)
  const sparseBudget = sparse.cards[0] as { card: { data: { title?: string; currency?: string } } }
  expect(sparseBudget.card.data.title).toBe(undefined)
  expect(sparseBudget.card.data.currency).toBe(undefined)
  const sparseWorkout = sparse.cards[3] as { card: { data: { meta?: unknown } } }
  expect(sparseWorkout.card.data.meta).toBe(undefined)

  expect(budgetTotals(budget.card.data.items)).toEqual({ budget: 3800, spent: 2910 })
  expect(workoutTotalSets(workout.card.data.items)).toBe(7)
  expect(pickFrom(["阿明", "小林", "老王"], () => 0)).toBe("阿明")
  expect(pickFrom(["阿明", "小林", "老王"], () => 0.99)).toBe("老王")

  expect(cardToText({ type: "budget", data: BUDGET_VIEW }))
    .toBe("预算：本月预算\n- 餐饮 已花 2,150 / 预算 3,000（剩 850）\n- 交通 已花 760 / 预算 800（剩 40）\n合计已花 2,910 / 3,800")
  expect(cardToText({ type: "pick", data: PICK_VIEW }))
    .toBe("抽签：谁去买咖啡\n候选：阿明 / 小林 / 老王\n（结果在卡片上，由界面本机随机抽）")
  expect(cardToText({ type: "quiz", data: QUIZ_VIEW }))
    .toBe("测验：前端面试自测\n1. HTTP 302 表示什么\n   答：临时重定向")
  expect(cardToText({ type: "workout", data: WORKOUT_VIEW }))
    .toBe("训练：居家练背（中级 · 20 分钟）\n- 俯身划船 4×8-12\n- 平板支撑 3×45 秒\n共 7 组")
})

test("二维码 / 复利储蓄 / 正则 / 文本统计 / 睡眠 围栏解析与确定性派生", () => {
  const QRCODE_VIEW = { text: "https://nsh.dev/", label: "会议室签到" }
  const SAVINGS_VIEW = { title: "买车基金", principal: 10000, monthly: 2000, rate: 2.5, years: 10, currency: "¥" }
  const REGEX_VIEW = { pattern: "^(\\d{4})-(0[1-9]|1[0-2])$", flags: "i", samples: ["2026-11", "abc", ""] }
  const TEXTSTATS_VIEW = { title: "这段简介", text: "你好 world\n\n第二段 hi" }
  const SLEEP_VIEW = { mode: "wake" as const, time: "07:00" }

  const ok = parseCardReply(
    "如下。\n```qrcode\n" +
      JSON.stringify(QRCODE_VIEW) +
      "\n```\n```savings\n" +
      JSON.stringify(SAVINGS_VIEW) +
      "\n```\n```regex\n" +
      JSON.stringify(REGEX_VIEW) +
      "\n```\n```textstats\n" +
      JSON.stringify(TEXTSTATS_VIEW) +
      "\n```\n```sleep\n" +
      JSON.stringify(SLEEP_VIEW) +
      "\n```",
  )
  expect(ok.text).toBe("如下。")
  expect(ok.cards.length).toBe(5)

  const qrcode = ok.cards[0] as { card: { type: string; data: { text: string; label?: string } } }
  expect(qrcode.card.type).toBe("qrcode")
  expect(qrcode.card.data.text).toBe("https://nsh.dev/")
  expect(qrcode.card.data.label).toBe("会议室签到")

  const savings = ok.cards[1] as { card: { type: string; data: { principal: number; monthly: number; rate: number; years: number } } }
  expect(savings.card.type).toBe("savings")
  expect(savings.card.data.principal).toBe(10000)
  expect(savings.card.data.monthly).toBe(2000)

  const regex = ok.cards[2] as { card: { type: string; data: { pattern: string; flags?: string; samples: string[] } } }
  expect(regex.card.type).toBe("regex")
  expect(regex.card.data.flags).toBe("i")
  expect(regex.card.data.samples.length).toBe(3)

  const textstats = ok.cards[3] as { card: { type: string; data: { title?: string; text: string } } }
  expect(textstats.card.type).toBe("textstats")
  expect(textstats.card.data.text).toBe("你好 world\n\n第二段 hi")

  const sleep = ok.cards[4] as { card: { type: string; data: { mode: string; time: string } } }
  expect(sleep.card.type).toBe("sleep")
  expect(sleep.card.data.mode).toBe("wake")

  // 非法形态 → 整段回落正文：
  // 二维码内容编不出码 / 空内容 / label 超长 /
  // 储蓄利率越界 / 年限越界或非整数 / 本金月存双零或负数 /
  // 正则编译失败 / flags 带 g 或 y 或重复或不在白名单 / 示例缺失或超长 /
  // 文本统计 text 空白或超长 / title 超长 /
  // 睡眠 mode 不认识 / time 缺前导零、带秒、越界或空白。
  for (const [lang, bad] of [
    ["qrcode", { ...QRCODE_VIEW, text: "啊".repeat(100) }],
    ["qrcode", { ...QRCODE_VIEW, text: "   " }],
    ["qrcode", { ...QRCODE_VIEW, label: "标".repeat(41) }],
    ["savings", { ...SAVINGS_VIEW, rate: 0 }],
    ["savings", { ...SAVINGS_VIEW, rate: 36.5 }],
    ["savings", { ...SAVINGS_VIEW, years: 0 }],
    ["savings", { ...SAVINGS_VIEW, years: 51 }],
    ["savings", { ...SAVINGS_VIEW, years: 2.5 }],
    ["savings", { ...SAVINGS_VIEW, principal: 0, monthly: 0 }],
    ["savings", { ...SAVINGS_VIEW, principal: -1 }],
    ["regex", { ...REGEX_VIEW, pattern: "[" }],
    ["regex", { ...REGEX_VIEW, pattern: "a".repeat(121) }],
    ["regex", { ...REGEX_VIEW, flags: "g" }],
    ["regex", { ...REGEX_VIEW, flags: "y" }],
    ["regex", { ...REGEX_VIEW, flags: "ii" }],
    ["regex", { ...REGEX_VIEW, flags: "a" }],
    ["regex", { ...REGEX_VIEW, samples: [] }],
    ["regex", { ...REGEX_VIEW, samples: ["x".repeat(121)] }],
    ["textstats", { ...TEXTSTATS_VIEW, text: "   " }],
    ["textstats", { ...TEXTSTATS_VIEW, text: "字".repeat(2001) }],
    ["textstats", { ...TEXTSTATS_VIEW, title: "标".repeat(41) }],
    ["sleep", { ...SLEEP_VIEW, mode: "nap" }],
    ["sleep", { mode: undefined, time: "07:00" } as unknown as typeof SLEEP_VIEW],
    ["sleep", { ...SLEEP_VIEW, time: "7:00" }],
    ["sleep", { ...SLEEP_VIEW, time: "07:00:00" }],
    ["sleep", { ...SLEEP_VIEW, time: "25:00" }],
    ["sleep", { ...SLEEP_VIEW, time: "   " }],
  ] as const) {
    const rawBad = "```" + lang + "\n" + JSON.stringify(bad) + "\n```"
    expect(parseCardReply(rawBad)).toEqual({ text: rawBad, cards: [] })
  }

  // 可选字段宽松：二维码无 label，储蓄无 title / currency，正则无 flags，
  // 文本统计无 title，睡眠无 note，照常成卡。
  const sparse = parseCardReply(
    "```qrcode\n" +
      JSON.stringify({ text: "pally://pair/afyw" }) +
      "\n```\n```savings\n" +
      JSON.stringify({ principal: 0, monthly: 500, rate: 3, years: 5 }) +
      "\n```\n```regex\n" +
      JSON.stringify({ pattern: "\\d+", samples: ["42"] }) +
      "\n```\n```textstats\n" +
      JSON.stringify({ text: "只有正文" }) +
      "\n```\n```sleep\n" +
      JSON.stringify({ mode: "bed", time: "23:30" }) +
      "\n```",
  )
  expect(sparse.cards.length).toBe(5)
  const sparseQrcode = sparse.cards[0] as { card: { data: { label?: string } } }
  expect(sparseQrcode.card.data.label).toBe(undefined)
  const sparseSavings = sparse.cards[1] as { card: { data: { title?: string; currency?: string } } }
  expect(sparseSavings.card.data.title).toBe(undefined)
  const sparseRegex = sparse.cards[2] as { card: { data: { flags?: string } } }
  expect(sparseRegex.card.data.flags).toBe(undefined)

  // 派生：复利（i=0 退化线性、12% 一年精确到分）、正则命中段、文本计数、
  // 睡眠周期倒推与正推（跨午夜按 24 小时回绕）。
  expect(savingsTotals(1000, 100, 0, 2)).toEqual({ future: 3400, putIn: 3400, interest: 0, principalShare: 100 })
  expect(savingsTotals(0, 100, 12, 1).future).toBe(1268.25)
  const comp = savingsTotals(10000, 2000, 2.5, 10)
  expect(comp.putIn).toBe(250000)
  expect(comp.future).toBeGreaterThan(comp.putIn)
  expect(comp.interest).toBe(Math.round((comp.future - comp.putIn) * 100) / 100)
  expect(regexMatches("^a", undefined, "aba")).toEqual({ sample: "aba", spans: [{ start: 0, end: 1 }], count: 1 })
  // 零宽命中不进命中段也不死循环（a* 在 bab 只命中中间的 a）。
  expect(regexMatches("a*", undefined, "bab")).toEqual({ sample: "bab", spans: [{ start: 1, end: 2 }], count: 1 })
  expect(textStats("你好 world\n\n第二段 hi")).toEqual({
    chars: 16,
    charsNoSpace: 12,
    words: 7,
    lines: 3,
    paragraphs: 2,
    minutes: 1,
  })
  expect(sleepSuggestions("wake", "07:00").map((s) => s.at)).toEqual(["21:46", "23:16", "00:46", "02:16"])
  expect(sleepSuggestions("wake", "07:00").map((s) => s.hours)).toEqual([9, 7.5, 6, 4.5])
  expect(sleepSuggestions("wake", "07:00").find((s) => s.recommended)?.at).toBe("23:16")
  expect(sleepSuggestions("bed", "23:30").map((s) => s.at)).toEqual(["08:44", "07:14", "05:44", "04:14"])

  // 复制文本：五张新卡各有转写形态（码本体留在卡片上，派生值由界面算）。
  expect(cardToText({ type: "qrcode", data: QRCODE_VIEW }))
    .toBe("二维码：会议室签到\nhttps://nsh.dev/\n（码在卡片上，由界面在你设备上渲染）")
  expect(cardToText({ type: "savings", data: { title: "一年定存", principal: 10000, monthly: 0, rate: 12, years: 1, currency: "¥" } }))
    .toBe("储蓄：一年定存 · 1 年 12%/年\n到期约 ¥11,268.25，其中投入 ¥10,000、利息 ¥1,268.25")
  expect(cardToText({ type: "regex", data: { pattern: "o", samples: ["foo", "bar"] } }))
    .toBe("正则：/o/\n- \"foo\"：2 处命中\n- \"bar\"：0 处命中")
  expect(cardToText({ type: "textstats", data: TEXTSTATS_VIEW }))
    .toBe("文本统计：这段简介\n字符 16（去空白 12）· 词数 7 · 3 行 2 段 · 约读 1 分钟")
  expect(cardToText({ type: "sleep", data: SLEEP_VIEW }))
    .toBe("睡眠：想在 07:00 醒\n- 入睡 21:46（6 个周期 · 9 小时）\n- 入睡 23:16（5 个周期 · 7.5 小时）\n- 入睡 00:46（4 个周期 · 6 小时）\n- 入睡 02:16（3 个周期 · 4.5 小时）")
})

test("日出日落 / 代谢 / 元素 / 时间戳 / 空气质量 围栏解析与确定性派生", () => {
  const SUN_VIEW = { place: "北京", lat: 39.9, lon: 116.4, tz: 8, date: "2026-11-17" }
  const TDEE_VIEW = { sex: "female" as const, age: 28, height: 165, weight: 50, activity: "light" as const }
  const ELEMENT_VIEW = { z: 26 }
  const EPOCH_VIEW = { ts: 1779000000, unit: "s" as const, label: "这条日志的时间" }
  const AQI_VIEW = { place: "上海", aqi: 72, pm25: 38, pm10: 62, o3: 88 }

  const ok = parseCardReply(
    "如下。\n```sun\n" +
      JSON.stringify(SUN_VIEW) +
      "\n```\n```tdee\n" +
      JSON.stringify(TDEE_VIEW) +
      "\n```\n```element\n" +
      JSON.stringify(ELEMENT_VIEW) +
      "\n```\n```epoch\n" +
      JSON.stringify(EPOCH_VIEW) +
      "\n```\n```aqi\n" +
      JSON.stringify(AQI_VIEW) +
      "\n```",
  )
  expect(ok.text).toBe("如下。")
  expect(ok.cards.length).toBe(5)

  const sun = ok.cards[0] as { card: { type: string; data: { place?: string; lat: number; lon: number; tz?: number; date?: string } } }
  expect(sun.card.type).toBe("sun")
  expect(sun.card.data.lat).toBe(39.9)
  expect(sun.card.data.tz).toBe(8)

  const tdee = ok.cards[1] as { card: { type: string; data: { sex: string; age: number; activity?: string } } }
  expect(tdee.card.type).toBe("tdee")
  expect(tdee.card.data.activity).toBe("light")

  const element = ok.cards[2] as { card: { type: string; data: { z: number } } }
  expect(element.card.type).toBe("element")
  expect(element.card.data.z).toBe(26)

  const epoch = ok.cards[3] as { card: { type: string; data: { variant: string; data: { ts: number; unit?: string } } } }
  expect(epoch.card.type).toBe("rep")
  expect(epoch.card.data.variant).toBe("epoch")
  expect(epoch.card.data.data.unit).toBe("s")

  const aqi = ok.cards[4] as { card: { type: string; data: { place: string; aqi: number; pm25?: number } } }
  expect(aqi.card.type).toBe("aqi")
  expect(aqi.card.data.pm25).toBe(38)

  // 非法形态 → 整段回落正文：
  // 日出日落 纬度经度越界 / tz 非 15 分钟步进或越界 / 日期不存在或不是该月内真实日 /
  // 代谢 性别不认识 / 年龄身高体重越界或非整数 / 活动档不在白名单 /
  // 元素 序数出表、非整数或非数值 /
  // 时间戳 负数、超上限、非整数或单位不认识 /
  // 空气质量 AQI 越界或非整数、地点空白、浓度负数。
  for (const [lang, bad] of [
    ["sun", { ...SUN_VIEW, lat: 91 }],
    ["sun", { ...SUN_VIEW, lat: -90.5 }],
    ["sun", { ...SUN_VIEW, lon: 181 }],
    ["sun", { ...SUN_VIEW, tz: 8.1 }],
    ["sun", { ...SUN_VIEW, tz: 15 }],
    ["sun", { ...SUN_VIEW, date: "2026-02-30" }],
    ["sun", { ...SUN_VIEW, date: "2026-13-01" }],
    ["sun", { ...SUN_VIEW, date: "11-17" }],
    ["sun", { ...SUN_VIEW, place: "地".repeat(41) }],
    ["tdee", { ...TDEE_VIEW, sex: "other" }],
    ["tdee", { ...TDEE_VIEW, age: 0 }],
    ["tdee", { ...TDEE_VIEW, age: 121 }],
    ["tdee", { ...TDEE_VIEW, age: 28.5 }],
    ["tdee", { ...TDEE_VIEW, height: 40 }],
    ["tdee", { ...TDEE_VIEW, height: 300 }],
    ["tdee", { ...TDEE_VIEW, weight: 10 }],
    ["tdee", { ...TDEE_VIEW, weight: 600 }],
    ["tdee", { ...TDEE_VIEW, activity: "intense" }],
    ["element", { z: 0 }],
    ["element", { z: 119 }],
    ["element", { z: 26.5 }],
    ["element", { z: "26" }],
    ["epoch", { ...EPOCH_VIEW, ts: -1 }],
    ["epoch", { ...EPOCH_VIEW, ts: 32503680001 }],
    ["epoch", { ...EPOCH_VIEW, ts: 1779000000.5 }],
    ["epoch", { ...EPOCH_VIEW, unit: "min" }],
    ["aqi", { ...AQI_VIEW, aqi: -1 }],
    ["aqi", { ...AQI_VIEW, aqi: 501 }],
    ["aqi", { ...AQI_VIEW, aqi: 72.5 }],
    ["aqi", { ...AQI_VIEW, place: "   " }],
    ["aqi", { ...AQI_VIEW, pm25: -3 }],
  ] as const) {
    const rawBad = "```" + lang + "\n" + JSON.stringify(bad) + "\n```"
    expect(parseCardReply(rawBad)).toEqual({ text: rawBad, cards: [] })
  }

  // 可选字段宽松：日出日落无 place / tz / date（界面按本机时区与今天），
  // 代谢无 activity（缺省 moderate），元素与时间戳只带实质字段，空气质量不带浓度。
  const sparse = parseCardReply(
    "```sun\n" +
      JSON.stringify({ lat: 35.68, lon: 139.69 }) +
      "\n```\n```tdee\n" +
      JSON.stringify({ sex: "male", age: 40, height: 175, weight: 70 }) +
      "\n```\n```element\n" +
      JSON.stringify({ z: 6 }) +
      "\n```\n```epoch\n" +
      JSON.stringify({ ts: 1779000000000, unit: "ms" }) +
      "\n```\n```aqi\n" +
      JSON.stringify({ place: "东京", aqi: 40 }) +
      "\n```",
  )
  expect(sparse.cards.length).toBe(5)
  const sparseSun = sparse.cards[0] as { card: { data: { place?: string; tz?: number; date?: string } } }
  expect(sparseSun.card.data.place).toBe(undefined)
  expect(sparseSun.card.data.tz).toBe(undefined)
  expect(sparseSun.card.data.date).toBe(undefined)
  const sparseTdee = sparse.cards[1] as { card: { data: { activity?: string } } }
  expect(sparseTdee.card.data.activity).toBe(undefined)

  // 派生：日出日落结构不变量（北京 11 月中旬白昼 9–10.5 小时，蒙影包住日照），
  // 同一输入两次推算完全一致；代谢公式精确到整卡；元素查表；时间戳换算
  // （UTC 时刻与 ISO 不依赖本机时区）；AQI 六档分级。
  const report = sunReport(39.9, 116.4, 8, "2026-11-17")
  const reportAgain = sunReport(39.9, 116.4, 8, "2026-11-17")
  expect(report).toEqual(reportAgain)
  expect(report.sunrise).toMatch(/^\d{2}:\d{2}$/)
  expect(report.sunset).toMatch(/^\d{2}:\d{2}$/)
  const [riseMin, setMin] = [report.sunrise!, report.sunset!].map((t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5)))
  expect(riseMin).toBeGreaterThan(6 * 60)
  expect(riseMin).toBeLessThan(8 * 60)
  expect(setMin).toBeGreaterThan(16 * 60)
  expect(setMin).toBeLessThan(18 * 60)
  expect(report.dayMinutes!).toBeGreaterThan(9 * 60)
  expect(report.dayMinutes!).toBeLessThan(10.5 * 60)
  const civilBegin = Number(report.civilBegin!.slice(0, 2)) * 60 + Number(report.civilBegin!.slice(3, 5))
  const civilEnd = Number(report.civilEnd!.slice(0, 2)) * 60 + Number(report.civilEnd!.slice(3, 5))
  expect(civilBegin).toBeLessThan(riseMin)
  expect(civilEnd).toBeGreaterThan(setMin)
  // 极昼 / 极夜：仲夏北纬 89° 太阳不落，仲冬不升。
  expect(sunReport(89, 0, 0, "2026-06-21").polar).toBe("day")
  expect(sunReport(89, 0, 0, "2026-12-21").polar).toBe("night")
  expect(tdeeReport("female", 28, 165, 50, "light")).toEqual({ bmr: 1230, tdee: 1691, carbs: 211, protein: 85, fat: 56 })
  expect(elementByZ(26)).toMatchObject({ sym: "Fe", zh: "铁", mass: 55.845, cat: "tm", group: 8, period: 4 })
  expect(elementByZ(0)).toBe(null)
  expect(elementByZ(119)).toBe(null)
  expect(elementByZ(57)).toMatchObject({ sym: "La", cat: "ln", period: 8 })
  const epochR = epochReport(1779000000, "s")
  expect(epochR.seconds).toBe(1779000000)
  expect(epochR.utc).toBe("2026-05-17 06:40:00")
  expect(epochR.iso).toBe("2026-05-17T06:40:00.000Z")
  expect(epochR.weekday).toBe("星期日")
  expect(epochReport(1779000000000, "ms").seconds).toBe(1779000000)
  expect(aqiBand(0).level).toBe("优")
  expect(aqiBand(72)).toMatchObject({ level: "良", index: 1 })
  expect(aqiBand(151).level).toBe("中度污染")
  expect(aqiBand(500).level).toBe("严重污染")

  // 复制文本：五张新卡各有转写形态（派生值由界面算，元素数据取自内置表）。
  const sunText = cardToText({ type: "sun", data: SUN_VIEW }).split("\n")
  expect(sunText[0]).toBe("日出日落：北京 · 2026-11-17")
  expect(sunText[1]).toBe(`日出 ${report.sunrise} · 日落 ${report.sunset} · 白昼 ${Math.floor(report.dayMinutes! / 60)} 小时 ${report.dayMinutes! % 60} 分`)
  expect(cardToText({ type: "tdee", data: TDEE_VIEW }))
    .toBe("代谢：女 · 28 岁 · 165 cm · 50 kg · 轻度活动\nTDEE 1691 千卡/天 · 基础代谢 1230 千卡 · 碳水 211 克 / 蛋白 85 克 / 脂肪 56 克")
  expect(cardToText({ type: "element", data: ELEMENT_VIEW }))
    .toBe("元素：铁（Fe，26 号）· 原子量 55.845 · 过渡金属")
  const epochText = cardToText({ type: "rep", data: { variant: "epoch", data: EPOCH_VIEW } })
  expect(epochText).toContain("时间戳：1779000000 秒（")
  expect(epochText).toContain("本地 ")
  expect(epochText).toContain("UTC 2026-05-17 06:40:00 · 2026-05-17T06:40:00.000Z")
  expect(cardToText({ type: "aqi", data: AQI_VIEW }))
    .toBe("空气质量：上海 · AQI 72（良）\nPM2.5 38 · PM10 62 · O₃ 88")
  expect(cardToText({ type: "aqi", data: { place: "东京", aqi: 40 } }))
    .toBe("空气质量：东京 · AQI 40（优）\n空气令人满意，各类人群可正常活动")
})

test("Base64 / 比价 / 运动消耗 / 配速 / 日期间隔 围栏解析与确定性派生", () => {
  const B64_VIEW = { text: "server=prod", mode: "encode" as const }
  const PRICE_VIEW = {
    title: "超市比价",
    currency: "¥",
    items: [
      { name: "纯牛奶", price: 12.8, qty: 500, unit: "g" },
      { name: "酸奶", price: 25, qty: 1000, unit: "g" },
    ],
  }
  const BURN_VIEW = { activity: "run", minutes: 30, weightKg: 65 }
  const PACE_VIEW = { distanceKm: 5, durationSec: 1500 }
  const DIFF_VIEW = { title: "距离上线", from: "2026-11-17", to: "2026-12-31" }

  const ok = parseCardReply(
    "如下。\n```base64\n" +
      JSON.stringify(B64_VIEW) +
      "\n```\n```unitprice\n" +
      JSON.stringify(PRICE_VIEW) +
      "\n```\n```burn\n" +
      JSON.stringify(BURN_VIEW) +
      "\n```\n```pace\n" +
      JSON.stringify(PACE_VIEW) +
      "\n```\n```datediff\n" +
      JSON.stringify(DIFF_VIEW) +
      "\n```",
  )
  expect(ok.text).toBe("如下。")
  expect(ok.cards.length).toBe(5)

  const b64 = ok.cards[0] as { card: { type: string; data: { variant: string; data: { mode: string } } } }
  expect(b64.card.type).toBe("rep")
  expect(b64.card.data.variant).toBe("base64")
  expect(b64.card.data.data.mode).toBe("encode")

  const price = ok.cards[1] as { card: { type: string; data: { items: unknown[] } } }
  expect(price.card.type).toBe("unitprice")
  expect((price.card.data.items as unknown[]).length).toBe(2)

  const burn = ok.cards[2] as { card: { type: string; data: { activity: string; minutes: number } } }
  expect(burn.card.type).toBe("burn")
  expect(burn.card.data.activity).toBe("run")

  const pace = ok.cards[3] as { card: { type: string; data: { distanceKm: number } } }
  expect(pace.card.type).toBe("pace")
  expect(pace.card.data.distanceKm).toBe(5)

  const diff = ok.cards[4] as { card: { type: string; data: { from: string; to: string } } }
  expect(diff.card.type).toBe("datediff")
  expect(diff.card.data.to).toBe("2026-12-31")

  // 非法形态 → 整段回落正文：
  // Base64 方向不认识 / 解码解不出来（非法字符、长度不对 4 的倍数）/
  // 比价 商品不足 2 件、缺商品名、价格 ≤ 0、规格 ≤ 0 /
  // 运动消耗 活动不在内置表、时长或体重越界 /
  // 配速 距离或用时越界 /
  // 日期间隔 日期格式错、日期不存在、结束日早于起始日。
  for (const [lang, bad] of [
    ["base64", { ...B64_VIEW, mode: "both" }],
    ["base64", { ...B64_VIEW, mode: "decode", text: "!!!!" }],
    ["base64", { ...B64_VIEW, mode: "decode", text: "abc" }],
    ["base64", { ...B64_VIEW, text: "   " }],
    ["unitprice", { ...PRICE_VIEW, items: [{ name: "牛奶", price: 1, qty: 1, unit: "g" }] }],
    ["unitprice", { ...PRICE_VIEW, items: [{ price: 1, qty: 1, unit: "g" }] }],
    ["unitprice", { ...PRICE_VIEW, items: [{ name: "牛奶", price: 0, qty: 1, unit: "g" }] }],
    ["unitprice", { ...PRICE_VIEW, items: [{ name: "牛奶", price: 1, qty: 0, unit: "g" }] }],
    ["burn", { ...BURN_VIEW, activity: "boxing" }],
    ["burn", { ...BURN_VIEW, minutes: 0 }],
    ["burn", { ...BURN_VIEW, weightKg: 0 }],
    ["burn", { ...BURN_VIEW, minutes: 5000 }],
    ["pace", { ...PACE_VIEW, distanceKm: 0 }],
    ["pace", { ...PACE_VIEW, durationSec: -5 }],
    ["pace", { ...PACE_VIEW, distanceKm: 5000 }],
    ["datediff", { ...DIFF_VIEW, from: "2026-13-01" }],
    ["datediff", { ...DIFF_VIEW, to: "2026-02-30" }],
    ["datediff", { ...DIFF_VIEW, from: "26-11-17" }],
    ["datediff", { ...DIFF_VIEW, from: "2026-12-31", to: "2026-11-17" }],
  ] as const) {
    const rawBad = "```" + lang + "\n" + JSON.stringify(bad) + "\n```"
    expect(parseCardReply(rawBad)).toEqual({ text: rawBad, cards: [] })
  }

  // 可选字段宽松：Base64 无标题、比价无标题无货币、运动消耗无标题、
  // 配速无标题、日期间隔无标题。
  const sparse = parseCardReply(
    "```base64\n" +
      JSON.stringify({ text: "abc", mode: "encode" }) +
      "\n```\n```unitprice\n" +
      JSON.stringify({ items: PRICE_VIEW.items }) +
      "\n```\n```burn\n" +
      JSON.stringify({ activity: "walk", minutes: 30, weightKg: 60 }) +
      "\n```\n```pace\n" +
      JSON.stringify({ distanceKm: 5, durationSec: 1500 }) +
      "\n```\n```datediff\n" +
      JSON.stringify({ from: "2026-11-17", to: "2026-12-31" }) +
      "\n```",
  )
  expect(sparse.cards.length).toBe(5)

  // 派生：编解码互逆；单位价按规格折算且同规格内标最划算；运动消耗按 MET 表算；
  // 配速按距离均摊、完赛预测随距离递增；日期间隔的工作日数与周末数之和 = 总天数。
  expect(encodeBase64("你好")).toBe("5L2g5aW9")
  expect(decodeBase64("5L2g5aW9")).toBe("你好")
  expect(decodeBase64("!!!")).toBe(null)
  const rows = unitPriceRows(PRICE_VIEW.items)
  expect(Math.abs(rows[0].per - 12.8 / 500) < 1e-12).toBe(true)
  expect(rows.find((r) => r.name === "酸奶")!.best).toBe(true)
  expect(rows.find((r) => r.name === "纯牛奶")!.best).toBe(false)
  // 不同规格不混排：跨单位不比高低（这里都是 g，可比）。
  expect(unitPriceRows([{ name: "a", price: 10, qty: 100, unit: "g" }, { name: "b", price: 5, qty: 1, unit: "瓶" }]).filter((r) => r.best).length).toBe(2)
  expect(burnReport("run", 30, 65)).toMatchObject({ label: "跑步", kcal: 270 })
  expect(burnReport("boxing", 30, 65)).toBe(null)
  const paceR = paceReport(5, 1500)
  expect(paceR.paceSecPerKm).toBe(300)
  expect(paceR.paceText).toBe("5'00\"")
  expect(paceR.predictions.length).toBe(2)
  expect(paceR.predictions[0].distanceKm).toBe(10)
  const diffR = dateDiffReport("2026-11-17", "2026-12-31")
  expect(diffR!.days).toBe(44)
  expect(diffR!.workdays + diffR!.weekendDays).toBe(diffR!.days)
  expect(diffR!.toWeekdayText).toBe("周四")
  expect(dateDiffReport("2026-12-31", "2026-11-17")).toBe(null)

  expect(cardToText({ type: "rep", data: { variant: "base64", data: B64_VIEW } }))
    .toBe("Base64 编码：\nc2VydmVyPXByb2Q=")
  expect(cardToText({ type: "unitprice", data: PRICE_VIEW }))
    .toBe(
      "比价：超市比价\n- 纯牛奶：¥ 12.80 / 500g = ¥ 0.0256 每 g\n- 酸奶：¥ 25 / 1000g = ¥ 0.025 每 g（最划算）",
    )
  expect(cardToText({ type: "burn", data: BURN_VIEW }))
    .toBe("运动消耗：跑步 · 30 分钟 · 65 kg\n约 270 千卡（每分钟 9 千卡，MET 8.3）")
  expect(cardToText({ type: "pace", data: PACE_VIEW }))
    .toBe("配速：5 公里 · 用时 25'00\"\n每公里 5'00\" · 平均 12 km/h\n- 预测 10 公里：52'07\"\n- 预测 半程马拉松：1:55:00")
  expect(cardToText({ type: "datediff", data: DIFF_VIEW }))
    .toBe("日期间隔：2026-11-17 → 2026-12-31\n相隔 44 天 · 工作日 32 天 · 周末 12 天 · 约合 6 周\n结束日是周四")
})

test("进制 / 年龄 围栏解析与确定性派生", () => {
  const RADIX_VIEW = { value: 255, base: 10 }
  const AGE_VIEW = { date: "1995-08-20" }

  const ok = parseCardReply(
    "如下。\n```radix\n" +
      JSON.stringify(RADIX_VIEW) +
      "\n```\n```age\n" +
      JSON.stringify(AGE_VIEW) +
      "\n```",
  )
  expect(ok.text).toBe("如下。")
  expect(ok.cards.length).toBe(2)

  const radix = ok.cards[0] as { card: { type: string; data: { variant: string; data: { base: number } } } }
  expect(radix.card.type).toBe("rep")
  expect(radix.card.data.variant).toBe("radix")
  expect(radix.card.data.data.base).toBe(10)

  const age = ok.cards[1] as { card: { type: string; data: { date: string } } }
  expect(age.card.type).toBe("age")
  expect(age.card.data.date).toBe("1995-08-20")

  const future = new Date()
  future.setDate(future.getDate() + 3)
  const pad = (n: number) => String(n).padStart(2, "0")
  const futureYmd = `${future.getFullYear()}-${pad(future.getMonth() + 1)}-${pad(future.getDate())}`
  for (const [lang, bad] of [
    ["radix", { ...RADIX_VIEW, value: 1.5 }],
    ["radix", { ...RADIX_VIEW, value: "255" }],
    ["radix", { ...RADIX_VIEW, base: 37 }],
    ["radix", { ...RADIX_VIEW, base: 1 }],
    ["age", { ...AGE_VIEW, date: "1995-13-01" }],
    ["age", { ...AGE_VIEW, date: "1995-02-29" }],
    ["age", { ...AGE_VIEW, date: futureYmd }],
    ["age", { ...AGE_VIEW, date: "1899-12-31" }],
  ] as const) {
    const rawBad = "```" + lang + "\n" + JSON.stringify(bad) + "\n```"
    expect(parseCardReply(rawBad)).toEqual({ text: rawBad, cards: [] })
  }

  const sparse = parseCardReply(
    "```radix\n" +
      JSON.stringify({ value: 255 }) +
      "\n```\n```age\n" +
      JSON.stringify({ date: "1995-08-20" }) +
      "\n```",
  )
  expect(sparse.cards.length).toBe(2)

  const rr = radixRows(255)
  expect(rr!.map((row) => row.text)).toEqual(["1111 1111", "377", "255", "ff"])
  expect(radixRows(255, 7)!.map((row) => row.label)).toEqual(["二进制", "八进制", "十进制", "十六进制", "原进制 (7)"])
  expect(radixRows(255, 7)![4].text).toBe("513")
  expect(radixRows(-10, 2)![0].text).toBe("-1010")
  expect(radixRows(255)!.find((row) => row.origin)!.base).toBe(10)
  expect(radixBitLength(255)).toBe(8)
  expect(radixBitLength(0)).toBe(1)
  expect(radixRows(1.5)).toBe(null)

  const NOW = new Date(2026, 10, 17).getTime()
  const ar = ageReport("1995-08-20", NOW)
  expect(ar!.years).toBe(31)
  expect(ar!.months).toBe(2)
  expect(ar!.days).toBe(28)
  expect(ar!.totalDays).toBe(11412)
  expect(ar!.zodiac).toBe("猪")
  expect(ar!.starSign).toBe("狮子座")
  expect(ar!.isBirthdayToday).toBe(false)
  expect(ar!.nextBirthdayInDays).toBe(276)
  expect(ar!.nextBirthdayWeekdayText).toBe("周五")
  const arToday = ageReport("1995-08-20", new Date(2026, 7, 20).getTime())
  expect(arToday!.years).toBe(31)
  expect(arToday!.isBirthdayToday).toBe(true)
  const arLeap = ageReport("2000-02-29", new Date(2026, 1, 20).getTime())
  expect(arLeap!.nextBirthdayInDays).toBe(9)
  expect(ageReport("1995-08-20", new Date(1995, 7, 19).getTime())).toBe(null)

  expect(cardToText({ type: "rep", data: { variant: "radix", data: RADIX_VIEW } }))
    .toBe("进制：255 · 位宽 8 位\n二进制：1111 1111\n八进制：377\n十进制：255\n十六进制：ff")
  expect(cardToText({ type: "age", data: AGE_VIEW }, NOW))
    .toBe("年龄：1995-08-20 · 周岁 31 岁 2 个月\n生肖猪 · 狮子座 · 出生至今 11412 天\n下一个生日还有 276 天（周五）")
})

test("税后工资 / 饮水 / 加权成绩 围栏解析与确定性派生", () => {
  const SALARY_VIEW = { title: "10 月工资", gross: 25000, social: 3000, special: 1500 }
  const WATER_VIEW = { weightKg: 60, cups: [{ name: "水杯", ml: 250, at: "08:10" }, { name: "水杯", ml: 250, at: "10:30" }] }
  const GRADE_VIEW = { title: "这学期", items: [{ name: "高数", score: 92, credit: 5 }, { name: "英语", score: 88, credit: 3 }, { name: "体育", score: 95, credit: 1 }] }

  const ok = parseCardReply(
    "如下。\n```salary\n" +
      JSON.stringify(SALARY_VIEW) +
      "\n```\n```water\n" +
      JSON.stringify(WATER_VIEW) +
      "\n```\n```grade\n" +
      JSON.stringify(GRADE_VIEW) +
      "\n```",
  )
  expect(ok.text).toBe("如下。")
  expect(ok.cards.length).toBe(3)

  const salary = ok.cards[0] as { card: { type: string; data: { gross: number } } }
  expect(salary.card.type).toBe("salary")
  expect(salary.card.data.gross).toBe(25000)

  const water = ok.cards[1] as { card: { type: string; data: { cups: unknown[] } } }
  expect(water.card.type).toBe("water")
  expect((water.card.data.cups as unknown[]).length).toBe(2)

  const grade = ok.cards[2] as { card: { type: string; data: { items: unknown[] } } }
  expect(grade.card.type).toBe("grade")
  expect((grade.card.data.items as unknown[]).length).toBe(3)

  for (const [lang, bad] of [
    ["salary", { ...SALARY_VIEW, gross: 0 }],
    ["salary", { ...SALARY_VIEW, social: -1 }],
    ["salary", { ...SALARY_VIEW, special: -5 }],
    ["salary", { ...SALARY_VIEW, gross: 20_000_000 }],
    ["water", { ...WATER_VIEW, weightKg: 0 }],
    ["water", { ...WATER_VIEW, cups: [] }],
    ["water", { ...WATER_VIEW, cups: [{ name: "水杯", ml: 0 }] }],
    ["water", { ...WATER_VIEW, cups: [{ name: "水杯", ml: 5000 }] }],
    ["water", { ...WATER_VIEW, cups: [{ name: "水杯", ml: 250, at: "9点半" }] }],
    ["grade", { ...GRADE_VIEW, items: [{ name: "高数", score: 101, credit: 5 }] }],
    ["grade", { ...GRADE_VIEW, items: [{ name: "高数", score: 92, credit: 0 }] }],
    ["grade", { ...GRADE_VIEW, items: [{ name: "高数", score: 92, credit: 51 }] }],
    ["grade", { ...GRADE_VIEW, items: [] }],
    ["grade", { ...GRADE_VIEW, items: [{ name: "  ", score: 92, credit: 5 }] }],
  ] as const) {
    const rawBad = "```" + lang + "\n" + JSON.stringify(bad) + "\n```"
    expect(parseCardReply(rawBad)).toEqual({ text: rawBad, cards: [] })
  }

  const sparse = parseCardReply(
    "```salary\n" +
      JSON.stringify({ gross: 25000 }) +
      "\n```\n```water\n" +
      JSON.stringify({ weightKg: 60, cups: [{ name: "矿泉水", ml: 550 }] }) +
      "\n```\n```grade\n" +
      JSON.stringify({ items: [{ name: "高数", score: 92, credit: 5 }] }) +
      "\n```",
  )
  expect(sparse.cards.length).toBe(3)

  const sr = salaryReport(25000, 3000, 1500)
  expect(sr!.taxable).toBe(15500)
  expect(sr!.tax).toBe(1690)
  expect(sr!.net).toBe(20310)
  expect(sr!.rate).toBe(0.2)
  expect(sr!.quick).toBe(1410)
  expect(sr!.effectivePct).toBe(6.8)
  const srLow = salaryReport(4500)
  expect(srLow!.taxable).toBe(0)
  expect(srLow!.tax).toBe(0)
  expect(srLow!.net).toBe(4500)
  const wr = waterReport(60, [{ name: "水杯", ml: 250 }, { name: "水杯", ml: 250 }])
  expect(wr!.recommendMl).toBe(1800)
  expect(wr!.totalMl).toBe(500)
  expect(wr!.percent).toBe(27.8)
  expect(wr!.remainingMl).toBe(1300)
  expect(wr!.done).toBe(false)
  const wrDone = waterReport(60, [{ name: "大瓶", ml: 2000 }])
  expect(wrDone!.done).toBe(true)
  expect(wrDone!.remainingMl).toBe(0)
  const gr = gradeReport(GRADE_VIEW.items)
  expect(gr!.credits).toBe(9)
  expect(gr!.average).toBe(91)
  expect(gr!.bestName).toBe("体育")
  expect(gr!.worstName).toBe("英语")

  expect(cardToText({ type: "salary", data: SALARY_VIEW }))
    .toBe("税后工资：税前 25000 元 · 个人所得税 1690 元\n到手 20310 元 · 税率档 20%（应纳税所得额 15500 元）")
  expect(cardToText({ type: "water", data: WATER_VIEW }))
    .toBe("饮水：已喝 500 ml · 推荐 1800 ml（完成 27.8%）\n还差 1300 ml\n- 08:10 水杯 250 ml\n- 10:30 水杯 250 ml")
  expect(cardToText({ type: "grade", data: GRADE_VIEW }))
    .toBe("成绩：3 门课 · 学分 9\n加权平均 91 · 最好 体育 · 最弱 英语\n- 高数 92 分（5 学分）\n- 英语 88 分（3 学分）\n- 体育 95 分（1 学分）")
})

test("算式 / 折扣满减 围栏解析与确定性派生", () => {
  const CALC_VIEW = { title: "房费", expr: "388 * 3 - 75", unit: "元" }
  const DISCOUNT_VIEW = { title: "这件外套", original: 499, discount: 0.8, tiers: [{ threshold: 300, off: 40 }] }

  const ok = parseCardReply(
    "如下。\n```calc\n" +
      JSON.stringify(CALC_VIEW) +
      "\n```\n```discount\n" +
      JSON.stringify(DISCOUNT_VIEW) +
      "\n```",
  )
  expect(ok.text).toBe("如下。")
  expect(ok.cards.length).toBe(2)

  const calc = ok.cards[0] as { card: { type: string; data: { expr: string; unit?: string } } }
  expect(calc.card.type).toBe("calc")
  expect(calc.card.data.expr).toBe("388 * 3 - 75")
  expect(calc.card.data.unit).toBe("元")

  const discount = ok.cards[1] as { card: { type: string; data: { original: number; discount?: number } } }
  expect(discount.card.type).toBe("discount")
  expect(discount.card.data.original).toBe(499)
  expect(discount.card.data.discount).toBe(0.8)

  for (const [lang, bad] of [
    ["calc", { ...CALC_VIEW, expr: "" }],
    ["calc", { ...CALC_VIEW, expr: "x".repeat(121) }],
    ["calc", { ...CALC_VIEW, expr: 42 }],
    ["discount", { ...DISCOUNT_VIEW, original: 0 }],
    ["discount", { ...DISCOUNT_VIEW, original: -1 }],
    ["discount", { ...DISCOUNT_VIEW, discount: 0 }],
    ["discount", { ...DISCOUNT_VIEW, discount: 1.5 }],
    ["discount", { ...DISCOUNT_VIEW, tiers: [{ threshold: 300, off: 300 }] }],
    ["discount", { original: 499 }],
    ["discount", { ...DISCOUNT_VIEW, tiers: [{ threshold: 100, off: 10 }, { threshold: 200, off: 20 }, { threshold: 300, off: 30 }, { threshold: 400, off: 40 }] }],
  ] as const) {
    const rawBad = "```" + lang + "\n" + JSON.stringify(bad) + "\n```"
    expect(parseCardReply(rawBad)).toEqual({ text: rawBad, cards: [] })
  }

  const sparse = parseCardReply(
    "```calc\n" +
      JSON.stringify({ expr: "1 + 2" }) +
      "\n```\n```discount\n" +
      JSON.stringify({ original: 100, discount: 0.9 }) +
      "\n```",
  )
  expect(sparse.cards.length).toBe(2)

  expect(calcReport("388 * 3 - 75")!.value).toBe(1089)
  expect(calcReport("388 * 3 - 75")!.valueText).toBe("1089")
  expect(calcReport("2 + 3 * 4")!.value).toBe(14)
  expect(calcReport("(2 + 3) * 4")!.value).toBe(20)
  expect(calcReport("2 ^ 10")!.value).toBe(1024)
  expect(calcReport("-5 + 3")!.value).toBe(-2)
  expect(calcReport("50%")!.value).toBe(0.5)
  expect(calcReport("200 * 15%")!.value).toBe(30)
  expect(calcReport("1 / 3")!.valueText).toBe("0.33333333")
  expect(calcReport("10 / 4")!.valueText).toBe("2.5")
  expect(calcReport("")).toBe(null)
  expect(calcReport("1 / 0")).toBe(null)
  expect(calcReport("1 +")).toBe(null)
  expect(calcReport("(1 + 2")).toBe(null)
  expect(calcReport("alert(1)")).toBe(null)
  expect(calcReport("2 ** 3")).toBe(null)
  expect(calcReport("1..2")).toBe(null)

  const dr = discountReport(499, 0.8, [{ threshold: 300, off: 40 }])
  expect(Math.abs(dr!.afterDiscount - 399.2) < 1e-9).toBe(true)
  expect(dr!.tiersHit[0]).toBe(40)
  expect(Math.abs(dr!.pay - 359.2) < 1e-9).toBe(true)
  expect(Math.abs(dr!.saved - 139.8) < 1e-9).toBe(true)
  const drMulti = discountReport(900, undefined, [{ threshold: 300, off: 40 }])
  expect(drMulti!.tiersHit[0]).toBe(120)
  expect(drMulti!.pay).toBe(780)
  const drMiss = discountReport(100, undefined, [{ threshold: 300, off: 40 }])
  expect(drMiss!.tiersHit[0]).toBe(0)
  expect(drMiss!.pay).toBe(100)
  expect(discountReport(0, 0.8, undefined)).toBe(null)

  expect(cardToText({ type: "calc", data: CALC_VIEW }))
    .toBe("算式：388 * 3 - 75 = 1089 元")
  expect(cardToText({ type: "discount", data: DISCOUNT_VIEW }))
    .toBe("折扣：原价 ¥499 · 8 折\n实付 ¥359.20 · 共省 ¥139.80\n- 满 300 减 40 × 1 轮（− ¥40）")
})

test("中文数字 / 孕周 / 身份证 围栏解析与确定性派生", () => {
  const NUMCN_VIEW = { value: 12300, currency: "¥" }
  const PREGNANCY_VIEW = { lmp: "2026-05-10", title: "宝宝" }
  const IDCARD_VIEW = { id: "33010219950820123X" }

  const ok = parseCardReply(
    "如下。\n```numcn\n" +
      JSON.stringify(NUMCN_VIEW) +
      "\n```\n```pregnancy\n" +
      JSON.stringify(PREGNANCY_VIEW) +
      "\n```\n```idcard\n" +
      JSON.stringify(IDCARD_VIEW) +
      "\n```",
  )
  expect(ok.text).toBe("如下。")
  expect(ok.cards.length).toBe(3)

  const numcn = ok.cards[0] as { card: { type: string; data: { variant: string; data: { value: number; currency?: string } } } }
  expect(numcn.card.type).toBe("rep")
  expect(numcn.card.data.variant).toBe("numcn")
  expect(numcn.card.data.data.value).toBe(12300)
  expect(numcn.card.data.data.currency).toBe("¥")

  const pregnancy = ok.cards[1] as { card: { type: string; data: { lmp: string } } }
  expect(pregnancy.card.type).toBe("pregnancy")
  expect(pregnancy.card.data.lmp).toBe("2026-05-10")

  const idcard = ok.cards[2] as { card: { type: string; data: { id: string } } }
  expect(idcard.card.type).toBe("idcard")
  expect(idcard.card.data.id).toBe("33010219950820123X")

  const future = new Date()
  future.setDate(future.getDate() + 3)
  const pad = (n: number) => String(n).padStart(2, "0")
  const futureYmd = `${future.getFullYear()}-${pad(future.getMonth() + 1)}-${pad(future.getDate())}`
  for (const [lang, bad] of [
    ["numcn", { value: "12300" }],
    ["numcn", { value: 1e16 }],
    ["numcn", { value: 1.234 }],
    ["pregnancy", { ...PREGNANCY_VIEW, lmp: "2026-13-01" }],
    ["pregnancy", { ...PREGNANCY_VIEW, lmp: "2026-02-30" }],
    ["pregnancy", { ...PREGNANCY_VIEW, lmp: futureYmd }],
    ["pregnancy", { ...PREGNANCY_VIEW, lmp: "1899-12-31" }],
    ["idcard", { id: "3301021995082012" }],
    ["idcard", { id: "33010219950820123A" }],
    ["idcard", { id: "330102950820123" }],
  ] as const) {
    const rawBad = "```" + lang + "\n" + JSON.stringify(bad) + "\n```"
    expect(parseCardReply(rawBad)).toEqual({ text: rawBad, cards: [] })
  }

  const sparse = parseCardReply(
    "```numcn\n" +
      JSON.stringify({ value: 206 }) +
      "\n```\n```pregnancy\n" +
      JSON.stringify({ lmp: "2026-05-10" }) +
      "\n```\n```idcard\n" +
      JSON.stringify({ id: "11010519491231002X" }) +
      "\n```",
  )
  expect(sparse.cards.length).toBe(3)

  expect(numcnText(12300)).toBe("一万二千三百")
  expect(numcnText(206)).toBe("二百零六")
  expect(numcnText(100200000)).toBe("一亿零二十万")
  expect(numcnText(-105)).toBe("负一百零五")
  expect(numcnText(12300, true)).toBe("壹万贰仟叁佰")
  expect(numcnText(12300.45)).toBe(null)
  expect(numcnRmb(320)).toBe("人民币叁佰贰拾元整")
  expect(numcnRmb(1.05)).toBe("人民币壹元零伍分")
  expect(numcnRmb(0.5)).toBe("人民币伍角")
  const nr = numcnReport(12300, "¥")
  expect(nr!.cn).toBe("一万二千三百")
  expect(nr!.rmb).toBe("人民币壹万贰仟叁佰元整")
  expect(numcnReport(206)!.rmb).toBe(null)

  const now = new Date(2026, 10, 17).getTime()
  const preg = pregnancyReport("2026-05-10", now)
  expect(preg!.days).toBe(191)
  expect(preg!.weeks).toBe(27)
  expect(preg!.dayRemainder).toBe(2)
  expect(preg!.weeksText).toBe("27 周 + 2")
  expect(preg!.dueDate).toBe("2027-02-14")
  expect(preg!.stage).toBe("second")
  expect(pregnancyReport("2026-11-18", now)).toBe(null)

  const ic = idCardReport("11010519491231002X")
  expect(ic!.checkOk).toBe(true)
  expect(ic!.birth).toBe("1949-12-31")
  expect(ic!.gender).toBe("女")
  expect(ic!.province).toBe("北京")
  expect(ic!.masked).toBe("110105 **** **** 002X")
  const icBad = idCardReport("330102199508201230")
  expect(icBad!.checkOk).toBe(false)
  expect(icBad!.expectedCheck).toBe("X")
  expect(idCardReport("3301021995082012")).toBe(null)

  expect(cardToText({ type: "rep", data: { variant: "numcn", data: NUMCN_VIEW } }))
    .toBe("中文数字：一万二千三百\n大写：壹万贰仟叁佰\n金额：人民币壹万贰仟叁佰元整")
  expect(cardToText({ type: "pregnancy", data: PREGNANCY_VIEW }, now))
    .toBe("孕周：末次月经 2026-05-10\n孕中期（14–27 周） · 27 周 + 2\n预产期 2027-02-14（还有 89 天）")
  expect(cardToText({ type: "idcard", data: IDCARD_VIEW }))
    .toBe("身份证：330102 **** **** 123X\n校验位正确\n出生 1995-08-20 · 男 · 浙江")
})

test("已下线的冗余围栏整段回落正文", () => {
  for (const [lang, body] of [
    ["notion", { title: "文档" }],
    ["percent", { part: 30, whole: 100 }],
    ["tip", { bill: 368, tipRate: 0.15, people: 4 }],
    ["scorecard", { items: [{ label: "沟通", score: 4 }] }],
    ["roi", { invest: 120000, monthlyProfit: 3500 }],
  ] as const) {
    const raw = "```" + lang + "\n" + JSON.stringify(body) + "\n```"
    expect(parseCardReply(raw)).toEqual({ text: raw, cards: [] })
  }
})

function moneyTextOf(n: number): string {
  const r = Math.round(n * 100) / 100
  return Number.isInteger(r) ? String(r) : String(r).replace(/0$/, "")
}

test("日期分隔线与引用头：按本地日历日分组，引用块折行封顶", () => {
  const NOW = new Date(2026, 10, 17, 15, 30).getTime()
  expect(dayDividerLabel(NOW, NOW)).toBe("今天")
  expect(dayDividerLabel(NOW - 86400000, NOW)).toBe("昨天")
  expect(dayDividerLabel(new Date(2026, 10, 1, 9, 0).getTime(), NOW)).toBe("11月1日 周日")
  expect(dayDividerLabel(new Date(2025, 7, 20).getTime(), NOW)).toBe("2025年8月20日 周三")
  expect(sameLocalDay(NOW, NOW + 3600000)).toBe(true)
  expect(sameLocalDay(NOW, NOW + 86400000)).toBe(false)

  // 引用头：出处一行 + 正文最多 3 行，超出给「还有 N 行」，每行 120 字封顶
  // （出处行本身也是 blockquote 行，计数含它：1 + 3 + 1）。
  const head = quotePrefix("小艾", new Date(2026, 10, 17, 14, 2).getTime(), "第一行\n第二行\n第三行\n第四行\n第五行")
  expect(head.split("\n")[0]).toContain("引用 小艾")
  expect(head).toContain("> 第一行")
  expect(head).toContain("> …（还有 2 行）")
  expect(head.split("\n").filter((l) => l.startsWith("> ")).length).toBe(5)
  const longLine = "字".repeat(QUOTE_MAX_LINE_CHARS + 10)
  expect(quotePrefix("我", undefined, longLine).split("\n")[1]).toBe(`> ${"字".repeat(QUOTE_MAX_LINE_CHARS)}…`)
  expect(quotePrefix("我", undefined, "只有一行")).toBe("> 引用 我：\n> 只有一行")

  // 卡片也能被引用：卡片转写走同一份 quotePrefix，掐头同样咬合。
  const cardQuote = cardToText({ type: "salary", data: { title: "10 月工资", gross: 25000, social: 3000, special: 1500 } })
  const cardSent = `${quotePrefix("小鱼", new Date(2026, 10, 17, 9, 0).getTime(), cardQuote)}\n\n帮我再算一遍`
  expect(stripQuotePrefix(cardSent, { who: "小鱼", at: new Date(2026, 10, 17, 9, 0).getTime(), text: cardQuote })).toBe("帮我再算一遍")

  // 掐头：发送与显示走同一个 quotePrefix，前缀必然咬合；手改过的原样显示。
  const sent = `${quotePrefix("小艾", new Date(2026, 10, 17, 14, 2).getTime(), "第一行\n第二行")}\n\n帮我看看这条`
  expect(stripQuotePrefix(sent, { who: "小艾", at: new Date(2026, 10, 17, 14, 2).getTime(), text: "第一行\n第二行" })).toBe("帮我看看这条")
  expect(stripQuotePrefix("手改过的正文", { who: "小艾", text: "第一行" })).toBe("手改过的正文")
  expect(stripQuotePrefix("普通消息", undefined)).toBe("普通消息")
})


test("侧栏账户菜单按顺序显示当前套餐、升级、设置与退出，额度改为进度条且不再有查看额度", async () => {
  const app = await open(ENTRY, { width: 1440, height: 900, network: {}, reducedMotion: true })
  await passOnboarding(app)

  expect(app.shows("账户菜单")).toBe(true)
  expect(app.shows("连接手机")).toBe(true)
  await app.press("账户菜单")
  await app.waitFor("当前套餐 · Free")
  const menu = app.texts().join(" ")
  for (const label of ["升级", "设置", "退出登录"]) {
    expect(menu.includes(label)).toBe(true)
  }
  expect(menu.includes("查看额度")).toBe(false)
  expect(menu.includes("订阅计划")).toBe(false)
  const order = ["当前套餐 · Free", "升级", "设置", "退出登录"].map((label) => menu.indexOf(label))
  expect(order.every((index) => index >= 0)).toBe(true)
  expect(order[0] < order[1] && order[1] < order[2] && order[2] < order[3]).toBe(true)
})

async function passDevOnboarding(app: { waitFor: (s: string, opts?: { timeout?: number }) => Promise<void>; press: (s: string) => Promise<void>; type: (sel: string, t: string) => Promise<void>; wait: (ms: number) => Promise<void> }, name = "Alex") {
  await app.waitFor("创建助理")
  await app.press("创建助理")
  await app.waitFor("确认招募")
  await app.type("text:例如：Alex", name)
  await app.press("确认招募")
  await app.waitFor("连接你的应用")
  await app.press("跳过，不连应用")
  await app.waitFor("preview@example.com")
  await app.waitFor("继续")
  await app.press("继续")
  await app.waitFor("继续使用 Free")
  await app.press("继续使用 Free")
  await app.waitFor("使用内置默认模型")
  await app.press("使用内置默认模型")
  await passTutorial(app)
  await app.waitFor(HOME_MARK, { timeout: 10000 })
  await app.wait(300)
}

test("账户菜单点击升级先弹出套餐选择弹窗，选定档位与计费周期后才触发付款", async () => {
  const app = await open(DEV_ENTRY, { width: 1440, height: 900, network: {}, reducedMotion: true })
  await passDevOnboarding(app)

  await app.press("账户菜单")
  await app.waitFor("升级")
  await app.press("升级")
  await app.waitFor("升级订阅计划")

  const initial = app.texts().join(" ")
  expect(initial.includes("Free")).toBe(true)
  expect(initial.includes("Plus")).toBe(true)
  expect(initial.includes("Pro")).toBe(true)
  expect(initial.includes("Ultra")).toBe(true)
  expect(initial.includes("US$")).toBe(true)
  expect(initial.includes("前往 DodoPay 付款 · US$15/月")).toBe(true)

  // 切到 Ultra 与年度计费：金额立即切换，且仍未触发 DodoPay 跳转。
  await app.press("Ultra 套餐")
  await app.waitFor("前往 DodoPay 付款 · US$40/月")
  await app.press("年度 · 省 2 个月")
  await app.waitFor("前往 DodoPay 付款 · US$400/年")
  expect(app.texts().join(" ").includes("已在浏览器打开 DodoPay 收银台")).toBe(false)

  // 点击付款后才通过 mock 桥触发收银台回执。
  await app.press("前往 DodoPay 付款 · US$400/年")
  await app.waitFor("已在浏览器打开 DodoPay 收银台，完成支付后点击「查看额度」刷新即可生效", { timeout: 3000 })
})

test("设置账户页的查看额度展示当前套餐、任务配额与模型用量，并可跳转升级", async () => {
  const app = await open(DEV_ENTRY, { width: 1440, height: 900, network: {}, reducedMotion: true })
  await passDevOnboarding(app)

  // 账户菜单不再提供「查看额度」，额度入口收在设置 → 账户 → 套餐。
  await app.press("账户菜单")
  await app.waitFor("设置")
  await app.press("设置")
  // 设置左栏的账户入口是头像 + 名字行（副标题是当前套餐），点它进账户分节。
  await app.press("Free 套餐")
  await app.waitFor("查看额度")
  await app.press("查看额度")
  await app.waitFor("额度与用量")
  await app.waitFor("claude-sonnet-4", { timeout: 3000 })

  const quotaTexts = app.texts().join(" ")
  expect(quotaTexts.includes("当前套餐：Free")).toBe(true)
  expect(quotaTexts.includes("3 / 20 个任务")).toBe(true)
  expect(quotaTexts.includes("24,600 tokens")).toBe(true)

  await app.press("升级套餐")
  await app.waitFor("升级订阅计划")
})

test("任务页通过 Tab 切换普通任务与定时任务，记忆页不显示新建和刷新", async () => {
  const app = await open(DEV_ENTRY, { width: 1440, height: 900, network: {}, reducedMotion: true })
  await passDevOnboarding(app)

  await app.press("打开右侧面板")
  await app.waitFor("工作台")

  // 默认是普通任务页；切到「定时任务」Tab 后才出现定时任务，支持编辑与新建。
  await app.press("任务")
  await app.waitFor("全部任务 · 2")
  expect(app.shows("定时任务 · 2")).toBe(false)
  await app.press("定时任务")
  await app.waitFor("定时任务 · 2")
  await app.waitFor("每日晨报摘要")
  expect(app.shows("全部任务 · 2")).toBe(false)

  await app.press("每日晨报摘要")
  await app.waitFor("编辑定时任务")
  await app.press("工作日 09:00")
  await app.press("保存")
  await app.waitFor("工作日 09:00 · 0 9 * * 1-5")

  await app.press("新建")
  await app.waitFor("新建定时任务")
  await app.type("text:例如：每日晨报摘要", "每日站会纪要")
  await app.type("text:到点后交给助理执行的指令", "整理今日站会待办并同步重点。")
  await app.press("每小时")
  await app.press("保存")
  await app.waitFor("定时任务 · 3")
  await app.waitFor("每日站会纪要")

  // 切回「普通任务」Tab：定时任务列表不再显示。
  await app.press("普通任务")
  await app.waitFor("全部任务 · 2")
  expect(app.shows("每日站会纪要")).toBe(false)

  // 记忆页长期记忆与人格底稿不再显示「新建」与「刷新」。
  await app.press("记忆")
  await app.waitFor("打开长期记忆")
  await app.press("打开长期记忆")
  await app.waitFor("书架")
  expect(app.shows("新建")).toBe(false)
  expect(app.shows("刷新")).toBe(false)
  expect(app.texts().includes("新建")).toBe(false)
  expect(app.texts().includes("刷新")).toBe(false)

  await app.press("书架")
  await app.waitFor("打开人格底稿")
  await app.press("打开人格底稿")
  await app.waitFor("书架")
  expect(app.shows("刷新")).toBe(false)
  expect(app.texts().includes("刷新")).toBe(false)
})

test("权限中心与诊断分节可达，诊断仅在用户点击后运行", async () => {
  const app = await open(ENTRY, { width: 1440, height: 900, network: {}, reducedMotion: true })
  await passOnboarding(app)
  await app.press("账户菜单")
  await app.waitFor("设置")
  await app.press("设置")
  await app.waitFor("权限中心")
  expect(app.shows("诊断与修复")).toBe(true)
  await app.press("权限中心")
  await app.waitFor("已连接应用")
  expect(app.shows("已配对设备")).toBe(true)
  expect(app.shows("Bot 持续共享规则")).toBe(true)
  await app.press("诊断与修复")
  await app.waitFor("一键诊断")
  expect(app.shows("开始检查")).toBe(true)
  expect(app.shows("检查结果")).toBe(false)
})

test("账户用量汇总只累加真实日记录中的调用与 token", () => {
  expect(
    summarizeUsageDaily([
      { date: "2026-11-13", calls: 2, tokens: 120, cost_usd: 0.1 },
      { date: "2026-11-14", calls: 3, tokens: 280, cost_usd: 0.2 },
    ]),
  ).toEqual({ calls: 5, tokens: 400 })
})

test("隐藏侧栏原生滚动条后左右仍可滚动，连接页不显示旧授权说明", async () => {
  const app = await open(ENTRY, { width: 1440, height: 900, network: {}, reducedMotion: true })
  await passOnboarding(app)
  // 左栏与招募弹窗都要真的溢出才谈得上「可滚动」：把窗口压矮（引导已在
  // 常规高度走完，这里只验证滚动行为本身）。
  await app.setViewport(1440, 560)

  for (let i = 1; i <= 8; i++) {
    await app.press("新建助理或群组")
    await app.press("招募助理")
    await app.waitFor("招募新助理")
    await app.type("text:例如：Alex", `滚动检查${i}`)
    await app.scroll("确认招募", 2000)
    await app.press("确认招募")
    await app.waitFor(`滚动检查${i}`)
  }
  await app.scroll("滚动检查8", 2000)
  expect(app.shows("滚动检查8")).toBe(true)

  await app.press("打开右侧面板")
  await app.waitFor("工作台")
  await app.press("应用")
  await app.waitFor("Gmail")
  // 先点分类触发按钮展开胶囊云，再按分类收窄到 14 款，验证隐藏原生滚动条的应用列表仍可滚。
  await app.press("分类 · 全部")
  await app.press("本机与邮件")
  await app.scroll("Apple 提醒事项", 2000)
  expect(app.shows("Apple 提醒事项")).toBe(true)
  const apps = app.texts().join(" ")
  expect(apps.includes("Gmail / Outlook 在浏览器里点「允许」即完成授权")).toBe(false)
  expect(apps.includes("系统邮件、日历与提醒事项首次连接会请求系统权限")).toBe(false)
})

test("消息字号档：设置项可达，乘数只作用于正文", () => {
  // 乘数：小 < 标准 < 大；未知档落标准（存量偏好被手改时不崩）。
  expect(fontScaleFactor("sm")).toBeLessThan(fontScaleFactor("md"))
  expect(fontScaleFactor("lg")).toBeGreaterThan(fontScaleFactor("md"))
  expect(fontScaleFactor("md")).toBe(1)
  expect(fontScaleFactor(undefined)).toBe(1)
  expect(fontScaleFactor("gigantic")).toBe(1)
})

test("⌘K 消息检索覆盖卡片与天气：卡片内容可回找，其余消息给空串", () => {
  // 文字气泡：原文即检索文本。
  expect(messageSearchText({ id: "m1", kind: "user", text: "帮我算下税后工资" })).toBe("帮我算下税后工资")

  // 卡片：走确定性转写（与悬停复制、导出对话同一口径），内容可被搜到。
  const salaryText = messageSearchText({
    id: "m2",
    kind: "card",
    card: { type: "salary", data: { title: "10 月工资", gross: 25000, social: 3000, special: 1500 } },
  })
  expect(salaryText).toContain("到手 20310 元")
  expect(salaryText.toLowerCase()).toContain("20310")

  // ready 天气：实况与预报都可搜。
  const weatherText = messageSearchText({
    id: "m3",
    kind: "weather",
    city: "上海",
    days: 1,
    state: "ready",
    data: WEATHER_VIEW as unknown as WeatherView,
  })
  expect(weatherText).toContain("上海")
  expect(weatherText).toContain("晴")

  // loading / error 天气与审批、提问、系统行：不是可回找的内容，给空串。
  expect(messageSearchText({ id: "m4", kind: "weather", city: "上海", days: 1, state: "loading" })).toBe("")
  expect(messageSearchText({ id: "m5", kind: "weather", city: "上海", days: 1, state: "error", error: "取不到" })).toBe("")
  expect(messageSearchText({ id: "m6", kind: "approval", approvalId: "a1", taskId: "t1" })).toBe("")
  expect(messageSearchText({ id: "m7", kind: "ask", requestId: "k1", taskId: "t1" })).toBe("")

  expect(messageSearchText({
    id: "m8",
    kind: "card",
    card: { type: "rep", data: { variant: "numcn", data: { value: 12300, currency: "¥" } } },
  })).toContain("壹万贰仟叁佰")
  expect(messageSearchText({
    id: "m9",
    kind: "card",
    card: { type: "loan", data: { title: "首套", principal: 120, rate: 3.6, years: 30 } },
  })).toContain("5,455.74")
  expect(messageSearchText({
    id: "m10",
    kind: "card",
    card: { type: "idcard", data: { id: "33010219950820123X" } },
  })).toContain("浙江")

  // 转写缓存按消息对象键控：同一条消息重复取是同一个字符串（⌘K 每敲一字都扫全量，
  // 不重跑 IRR / NOAA 这类推算）；状态换了就是新对象，缓存不串味。
  const loadingWeather = { id: "w-cache", kind: "weather", city: "上海", days: 1, state: "loading" } as const
  expect(messageSearchText(loadingWeather)).toBe("")
  const readyWeather = { ...loadingWeather, state: "ready", data: WEATHER_VIEW as unknown as WeatherView } as Message
  expect(messageSearchText(readyWeather)).toContain("晴")
  expect(messageSearchText(readyWeather)).toBe(messageSearchText(readyWeather))
})

test("会话草稿落盘：空草稿不落、坏数据静默丢弃、读回以现场输入为准", () => {
  // 空 Map 落成空串（不写一条 "{}" 的无用记录）。
  expect(draftsToPayload(new Map())).toBe("")
  // 只落非空草稿，按助理分键。
  expect(draftsToPayload(new Map([["b1", "帮我排个"], ["b2", ""], ["b3", "周三的会"]]))).toBe(
    JSON.stringify({ b1: "帮我排个", b3: "周三的会" }),
  )
  // 读回：合法条目原样给出，顺序与写入一致。
  expect(parseDraftsPayload(JSON.stringify({ b1: "帮我排个" }))).toEqual([["b1", "帮我排个"]])
  // 坏数据一律当没有，不抛：空串 / 非 JSON / 数组 / 非字符串值 / 空值。
  expect(parseDraftsPayload(null)).toEqual([])
  expect(parseDraftsPayload("")).toEqual([])
  expect(parseDraftsPayload("{oops")).toEqual([])
  expect(parseDraftsPayload("[1,2]")).toEqual([])
  expect(parseDraftsPayload(JSON.stringify({ b1: 42, b2: null, b3: "", b4: "留下" }))).toEqual([
    ["b4", "留下"],
  ])
  // 往返一致：落盘再读回不丢内容（多助理各自保留）。
  const drafts = new Map([["b1", "第一句"], ["b2", "第二句"]])
  expect(parseDraftsPayload(draftsToPayload(drafts)).sort()).toEqual([
    ["b1", "第一句"],
    ["b2", "第二句"],
  ])
})

test("订阅 围栏解析与确定性派生", () => {
  const SUBSCRIPTION_VIEW = {
    title: "我的订阅",
    items: [
      { name: "音乐会员", amount: 68, cycle: "month" as const },
      { name: "云盘", amount: 998, cycle: "year" as const },
    ],
  }

  const ok = parseCardReply("算好了。\n```subscription\n" + JSON.stringify(SUBSCRIPTION_VIEW) + "\n```")
  expect(ok.text).toBe("算好了。")
  expect(ok.cards.length).toBe(1)
  expect((ok.cards[0] as { card: { type: string } }).card.type).toBe("subscription")

  const sb = subscriptionReport(SUBSCRIPTION_VIEW.items)!
  expect(sb.yearlyTotal).toBe(1814)
  expect(sb.monthlyTotal).toBe(151.17)
  expect(sb.lines[0]!.name).toBe("云盘")
  expect(sb.lines[0]!.yearly).toBe(998)
  expect(sb.biggest!.name).toBe("云盘")
  expect(subscriptionReport([{ name: "周卡", amount: 10, cycle: "week" }])!.yearlyTotal).toBe(520)
  expect(subscriptionReport([{ name: "季卡", amount: 100, cycle: "quarter" }])!.yearlyTotal).toBe(400)
  expect(subscriptionReport([])).toBe(null)
  expect(subscriptionReport([{ name: "", amount: 10, cycle: "month" }])).toBe(null)
  expect(subscriptionReport([{ name: "x", amount: 0, cycle: "month" }])).toBe(null)
  expect(subscriptionReport([{ name: "x", amount: 10, cycle: "day" as never }])).toBe(null)

  for (const [lang, bad] of [
    ["subscription", { ...SUBSCRIPTION_VIEW, items: [] }],
    ["subscription", { ...SUBSCRIPTION_VIEW, items: [{ name: " ", amount: 10, cycle: "month" }] }],
    ["subscription", { ...SUBSCRIPTION_VIEW, items: [{ name: "x", amount: 0, cycle: "month" }] }],
    ["subscription", { ...SUBSCRIPTION_VIEW, items: [{ name: "x", amount: 10, cycle: "day" }] }],
  ] as const) {
    const rawBad = "```" + lang + "\n" + JSON.stringify(bad) + "\n```"
    expect(parseCardReply(rawBad)).toEqual({ text: rawBad, cards: [] })
  }

  const sparse = parseCardReply(
    "```subscription\n" + JSON.stringify({ items: [{ name: "x", amount: 10, cycle: "week" }], currency: "$" }) + "\n```",
  )
  expect(sparse.cards.length).toBe(1)

  expect(cardToText({ type: "subscription", data: SUBSCRIPTION_VIEW }))
    .toBe("订阅：2 项\n每年 ¥1814 · 每月约 ¥151.17\n- 云盘 每年 ¥998 → 每年 ¥998\n- 音乐会员 每月 ¥68 → 每年 ¥816")
})

test("YYYY-MM-DD 解析收敛为一份实现：溢出日期判回非法，日期与时间戳两形态同源", () => {
  // 合法日期：本地零点，日期 / 时间戳两形态互相对得上。
  const d = parseYmd("2026-11-17")!
  expect(d.getFullYear()).toBe(2026)
  expect(d.getMonth()).toBe(10)
  expect(d.getDate()).toBe(17)
  expect(parseYmdTime("2026-11-17")).toBe(d.getTime())
  // 闰日照常合法；平年 2 月 29 判回非法（溢出反查）。
  expect(parseYmd("2024-02-29")).not.toBe(null)
  expect(parseYmd("2026-02-29")).toBe(null)
  // 2026-02-30 会被 Date 溢出成 3 月 2 日，反查判回非法。
  expect(parseYmd("2026-02-30")).toBe(null)
  expect(parseYmdTime("2026-02-30")).toBe(null)
  // 格式不符 / 越界月日 / 空串。
  expect(parseYmd("2026-1-1")).toBe(null)
  expect(parseYmd("2026/11/17")).toBe(null)
  expect(parseYmd("2026-13-01")).toBe(null)
  expect(parseYmd("2026-00-10")).toBe(null)
  expect(parseYmd("")).toBe(null)
  expect(parseYmdTime("")).toBe(null)
  // 四张日期卡共用同一实现：同样的非法输入在各自报告函数里都拿 null。
  expect(dateDiffReport("2026-02-30", "2026-03-01")).toBe(null)
  expect(ageReport("2026-02-30")).toBe(null)
  expect(pregnancyReport("2026-02-30")).toBe(null)
  expect(weeknumReport("2026-02-30")).toBe(null)
})

test("卡片索引：只收卡片与 ready 天气、最新在前、摘要与侧栏 preview 同源", () => {
  const messages: Message[] = [
    { id: "u1", kind: "user", text: "帮我算房贷" },
    { id: "c1", kind: "card", card: { type: "loan", data: { principal: 100, rate: 4.2, years: 30 } } },
    { id: "b1", kind: "bot", text: "算好了" },
    { id: "w-loading", kind: "weather", city: "上海", days: 1, state: "loading" },
    { id: "w-ready", kind: "weather", city: "上海", days: 1, state: "ready", data: WEATHER_VIEW as unknown as WeatherView },
    { id: "c2", kind: "card", card: { type: "budget", data: { title: "本月预算", items: [{ category: "餐饮", budget: 3000, spent: 2150 }] } } },
    { id: "a1", kind: "approval", approvalId: "ap", taskId: "t1" },
    { id: "c3", kind: "card", card: { type: "rep", data: { variant: "convert", data: { value: 180, unit: "磅", items: [{ unit: "公斤", value: 81.6 }] } } } },
  ]
  const entries = cardIndex(messages, preview)
  expect(entries.map((e) => e.id)).toEqual(["c3", "c2", "w-ready", "c1"])
  expect(entries.map((e) => e.seq)).toEqual([1, 2, 3, 4])
  expect(entries.map((e) => e.kind)).toEqual(["rep", "budget", "weather", "loan"])
  expect(entries[0]!.alias).toBe("convert")
  expect(entries[2]!.alias).toBeUndefined()
  expect(entries[3]!.summary).toBe(preview(messages[1]))
  expect(entries[1]!.summary).toBe("预算：本月预算")
  expect(cardIndex([], preview)).toEqual([])
  expect(cardIndex(undefined, preview)).toEqual([])
  expect(cardIndex([{ id: "u", kind: "user", text: "你好" }], preview)).toEqual([])
  expect(followUpsFor("rep", "convert")).toEqual(["再换算成英制单位", "反向换算一下"])
  expect(followUpsFor("rep")).toBeUndefined()
  expect(followUpsFor("loan")).toEqual(["提前还 10 万能省多少利息？", "等额本金和等额本息差多少？"])
})

test("子网 围栏解析与确定性派生", () => {
  const SUBNET_VIEW = { title: "办公室", ip: "192.168.1.10", prefix: 24 }

  const ok = parseCardReply("算好了。\n```subnet\n" + JSON.stringify(SUBNET_VIEW) + "\n```")
  expect(ok.text).toBe("算好了。")
  expect(ok.cards.length).toBe(1)
  expect((ok.cards[0] as { card: { type: string } }).card.type).toBe("subnet")

  const sn = subnetReport("192.168.1.10", 24)!
  expect(sn.network).toBe("192.168.1.0/24")
  expect(sn.mask).toBe("255.255.255.0")
  expect(sn.wildcard).toBe("0.0.0.255")
  expect(sn.broadcast).toBe("192.168.1.255")
  expect(sn.firstHost).toBe("192.168.1.1")
  expect(sn.lastHost).toBe("192.168.1.254")
  expect(sn.hostCount).toBe(254)
  expect(subnetReport("10.0.0.0", 31)!.hostCount).toBe(2)
  expect(subnetReport("10.0.0.0", 31)!.kind).toBe("point")
  expect(subnetReport("10.0.0.7", 32)!.hostCount).toBe(1)
  expect(subnetReport("10.0.0.7", 32)!.kind).toBe("host")
  expect(subnetReport("256.1.1.1", 24)).toBe(null)
  expect(subnetReport("192.168.1", 24)).toBe(null)
  expect(subnetReport("192.168.1.1", 33)).toBe(null)
  expect(subnetReport("192.168.1.1", 24.5)).toBe(null)

  const bad = parseCardReply("```subnet\n" + JSON.stringify({ ip: "300.1.1.1", prefix: 24 }) + "\n```")
  expect(bad.cards.length).toBe(0)
  expect(bad.text).toContain("```subnet")
})

test("对话卡片响应式尺寸：宽屏支持中卡、窄屏自动降小卡，非标准尺寸卡片不显示缩放切换", () => {
  expect(CARD_MEDIUM_MIN_WIDTH).toBe(600)
  expect(canFitMediumCard(599)).toBe(false)
  expect(canFitMediumCard(600)).toBe(true)

  expect(resolveWidgetCardSize("medium", 720)).toBe("medium")
  expect(resolveWidgetCardSize("medium", 520)).toBe("small")
  expect(resolveWidgetCardSize("medium", 600)).toBe("medium")

  expect(resolveWidgetCardSize("small", 800)).toBe("small")
  expect(resolveWidgetCardSize("small", 420)).toBe("small")

  expect(isResizableCardMessage({ id: "c1", kind: "card", card: { type: "todo", data: { title: "待办", items: [{ text: "买菜" }] } } })).toBe(true)
  expect(isResizableCardMessage({ id: "c2", kind: "card", card: { type: "loan", data: { title: "房贷", principal: 100, rate: 3.6, years: 30 } } })).toBe(true)
  expect(isResizableCardMessage({ id: "c3", kind: "card", card: { type: "map", data: { markers: [{ id: "m1", title: "A", lat: 0, lon: 0 }] } } })).toBe(false)
  expect(isResizableCardMessage({ id: "c4", kind: "card", card: { type: "mermaid", data: { code: "flowchart LR\nA-->B" } } })).toBe(false)
  expect(isResizableCardMessage({ id: "w1", kind: "weather", city: "上海", days: 1, state: "ready", data: WEATHER_VIEW as unknown as WeatherView })).toBe(true)
  expect(isResizableCardMessage({ id: "w2", kind: "weather", city: "上海", days: 1, state: "loading" })).toBe(false)
})

const REUSE_FIXTURE = new URL("./MessageReuseFixture.tsx", import.meta.url).pathname

test("MessageView 在 List 复用同一 cell 且消息 kind 改变时切换气泡归属，不把用户消息留在助理气泡", async () => {
  const app = await open(REUSE_FIXTURE, {
    width: 900,
    height: 700,
    platform: "macos",
    reducedMotion: true,
  })

  await app.waitFor("这是助理回复")
  expect(app.shows("贴贴纸")).toBe(true)
  expect(app.shows("编辑")).toBe(false)
  expect(app.spanStyle("text:这是助理回复").color).not.toBe("#fcfcfcff")

  // 同一 cell 复用成用户消息：旧 BotView 卸载、UserView 挂载（用户文字用 onAccent #fcfcfc 且带编辑扇钮、无贴纸钮）。
  await app.press("切换成用户消息")
  await app.waitFor("这是用户发送的内容")
  expect(app.shows("贴贴纸")).toBe(false)
  expect(app.shows("编辑")).toBe(true)
  expect(app.spanStyle("text:这是用户发送的内容").color).toBe("#fcfcfcff")

  // 再复用成卡片消息与另一条助理消息，各自视图正确切换。
  await app.press("切换成卡片消息")
  await app.waitFor("「知行合一」")
  expect(app.shows("编辑")).toBe(false)

  await app.press("切换回助理消息")
  await app.waitFor("这是第二条助理回复")
  expect(app.shows("贴贴纸")).toBe(true)
})

test("对话 + 菜单与灵动岛支持选择并重置项目文件夹", async () => {
  const app = await open(DEV_ENTRY, { width: 1440, height: 900, network: {}, reducedMotion: true })
  await passDevOnboarding(app)

  // 从输入框左侧 + 菜单选择项目文件夹：输入框文字上方出现彩色项目芯片
  //（只显示目录名，不带「项目：」前缀），点 × 可恢复默认工作区。
  await app.press("添加")
  await app.waitFor("选择项目文件夹")
  await app.press("选择项目文件夹")
  await app.waitFor("pally-demo", { timeout: 3000 })

  await app.press("恢复默认工作区")
  await app.waitUntil(() => !app.shows("pally-demo"))

  // 灵动岛展开态展示项目文件夹并支持选择与恢复默认。
  await app.press("Alex >> nth=1")
  await app.waitFor("项目文件夹")
  await app.waitFor("默认工作区")
  await app.press("选择文件夹")
  await app.waitFor("pally-demo", { timeout: 3000 })
  await app.press("恢复默认")
  await app.waitUntil(() => app.texts().includes("默认工作区"))
})

test("JournalSpreadCarousel 几何与物理辅助函数：宽屏双页展开与窄屏单页自适应", () => {
  expect(SPREAD_BREAKPOINT).toBe(520)
  expect(isCompactStage(680)).toBe(false)
  expect(isCompactStage(396)).toBe(true)
  expect(isCompactStage(300)).toBe(true)

  const wide = spreadDimensions(680, 560)
  expect(wide.compact).toBe(false)
  expect(wide.width).toBeGreaterThan(0)
  expect(wide.height).toBeGreaterThan(0)

  const narrow396 = spreadDimensions(396, 560)
  expect(narrow396.compact).toBe(true)
  expect(narrow396.width).toBeGreaterThanOrEqual(210)
  expect(narrow396.width).toBeLessThanOrEqual(396 - 40)
  expect(narrow396.height).toBeGreaterThanOrEqual(220)

  const narrow300 = spreadDimensions(300, 500)
  expect(narrow300.compact).toBe(true)
  expect(narrow300.width).toBeGreaterThanOrEqual(210)
  expect(narrow300.width).toBeLessThanOrEqual(300 - 40)
  expect(narrow300.height).toBeGreaterThanOrEqual(220)

  const centerWide = poseFor(0, 480, false)
  expect(centerWide.x).toBe(0)
  expect(centerWide.zIndex).toBe(100)
  expect(centerWide.hidden).toBe(false)
  expect(centerWide.scale).toBe(1)

  const sideWide = poseFor(1, 480, false)
  expect(sideWide.x).toBeGreaterThan(0)
  expect(sideWide.scale).toBeLessThan(1)
  expect(poseFor(8, 480, false).hidden).toBe(true)

  const sideCompact = poseFor(-1, 320, true)
  expect(sideCompact.x).toBeLessThan(0)
  expect(sideCompact.scale).toBeLessThan(1)
  expect(sideCompact.singleAngle).toBeGreaterThan(0)

  expect(settle(1.2, 0, 5)).toBe(1)
  expect(settle(1.2, 5, 5)).toBe(2)
  expect(settle(0.1, -5, 5)).toBe(0)
  expect(durationFor(0)).toBe(0)
  expect(durationFor(1)).toBe(560)
  expect(easeInOut(0)).toBe(0)
  expect(easeInOut(1)).toBe(1)
  expect(easeOut(0)).toBe(0)
  expect(easeOut(1)).toBe(1)

  const narrowBook = journalBookSize(300)
  expect(narrowBook.height).toBe(Math.round((narrowBook.width * 60) / 49))
  expect(narrowBook.width * 2 + narrowBook.gap).toBeLessThanOrEqual(280)

  const wideBook = journalBookSize(420)
  expect(wideBook.height).toBe(Math.round((wideBook.width * 60) / 49))
  expect(wideBook.width).toBeGreaterThan(narrowBook.width)
})

test("记忆翻页手帐：打开长期记忆与人格底稿可切换翻页与瀑布流视图并支持搜索和返回书架", async () => {
  const app = await open(DEV_ENTRY, { width: 1440, height: 900, network: {}, reducedMotion: true })
  await passDevOnboarding(app)

  await app.press("打开右侧面板")
  await app.waitFor("工作台")
  await app.press("记忆")

  await app.waitFor("打开长期记忆")
  await app.press("打开长期记忆")
  await app.waitFor("书架")
  await app.waitFor("翻页视图")
  await app.waitFor("瀑布流视图")
  expect(app.texts().includes("新建")).toBe(false)
  expect(app.texts().includes("刷新")).toBe(false)

  await app.press("搜索")
  await app.waitFor("text:搜索记忆…")

  await app.press("瀑布流视图")
  await app.press("翻页视图")

  await app.press("书架")
  await app.waitFor("打开人格底稿")
  await app.press("打开人格底稿")
  await app.waitFor("书架")
  await app.waitFor("翻页视图")
  await app.waitFor("瀑布流视图")
  expect(app.texts().includes("刷新")).toBe(false)

  await app.press("瀑布流视图")
  await app.press("翻页视图")
})

test("ActionFan 视角落角：上边可见落上角，仅下边可见落下角，上下均被遮住时不出现", () => {
  const vp = { top: 52, bottom: 728 }

  // 上下都完整在可视区内 → 默认上角
  expect(resolveActionFanCorner("tr", { top: 120, bottom: 260 }, vp)).toBe("tr")
  expect(resolveActionFanCorner("tl", { top: 120, bottom: 260 }, vp)).toBe("tl")

  // 长气泡上边可见、下边超出底栏 → 仍落上角
  expect(resolveActionFanCorner("tr", { top: 80, bottom: 1200 }, vp)).toBe("tr")
  expect(resolveActionFanCorner("tl", { top: 80, bottom: 1200 }, vp)).toBe("tl")

  // 长气泡上边被顶栏遮住、下边仍在可视区内 → 切到下角
  expect(resolveActionFanCorner("tr", { top: -240, bottom: 640 }, vp)).toBe("br")
  expect(resolveActionFanCorner("tl", { top: -240, bottom: 640 }, vp)).toBe("bl")

  // 长气泡上下两边都被遮住（正看中段）→ 不出现
  expect(resolveActionFanCorner("tr", { top: -300, bottom: 1100 }, vp)).toBe(null)
  expect(resolveActionFanCorner("tl", { top: -300, bottom: 1100 }, vp)).toBe(null)

  // 未量到有效视口时回落基准角
  expect(resolveActionFanCorner("tr", { top: -300, bottom: 1100 }, { top: 0, bottom: 0 })).toBe("tr")
})

test("Composer @ 提及：识别目录/文件/技能/应用触发词、排除邮箱、过滤排序与提示词序列化", () => {
  expect(parseActiveMention("@")).toEqual({ start: 0, end: 1, query: "" })
  expect(parseActiveMention("帮我看看 @src/App")).toEqual({ start: 5, end: 13, query: "src/App" })
  expect(parseActiveMention("请用@邮件")).toEqual({ start: 2, end: 5, query: "邮件" })
  // 邮箱与已结束的 @ 片段不误触发
  expect(parseActiveMention("发给 alice@example.com")).toBe(null)
  expect(parseActiveMention("@src 看看这个")).toBe(null)

  const match = parseActiveMention("帮我读 @Chat")!
  expect(stripActiveMention("帮我读 @Chat", match)).toBe("帮我读 ")

  const items: ComposerMentionItem[] = [
    { key: "dir:src", kind: "dir", id: "src", label: "src" },
    { key: "file:src/Chat.tsx", kind: "file", id: "src/Chat.tsx", label: "Chat.tsx", detail: "src/Chat.tsx" },
    { key: "skill:s1", kind: "skill", id: "s1", label: "代码审查", detail: "检查安全与边界" },
    { key: "app:mail", kind: "app", id: "mail", label: "Apple 邮件", detail: "本机与邮件", appId: "mail" },
  ]
  expect(filterMentionItems(items, "all", "").length).toBe(4)
  expect(filterMentionItems(items, "files", "").map((x) => x.kind)).toEqual(["dir", "file"])
  expect(filterMentionItems(items, "skills", "").map((x) => x.label)).toEqual(["代码审查"])
  expect(filterMentionItems(items, "apps", "邮件").map((x) => x.id)).toEqual(["mail"])
  expect(filterMentionItems(items, "all", "chat").map((x) => x.id)).toEqual(["src/Chat.tsx"])

  expect(formatMentionPrompt(items[0])).toBe("[引用目录: src]")
  expect(formatMentionPrompt(items[1])).toBe("[引用文件: src/Chat.tsx]")
  expect(formatMentionPrompt(items[2])).toBe("[使用技能: 代码审查]")
  expect(formatMentionPrompt(items[3])).toBe("[使用应用: Apple 邮件]")
})
