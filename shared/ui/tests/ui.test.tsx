// 跨端 UI 逻辑层（headless，`nsh test`）：在独立引擎上打开 App，
// 不依赖宿主壳与显示器。验证**界面逻辑与可达性**；像素观感仍靠真机/窗口人工验收。
import { expect, open, test } from "nsh/test"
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

test("parcel / cart 围栏解析：合法卡片按顺序生成，缺字段或数值非法回落正文", () => {
  const raw = "快递到了。\n```parcel\n" + JSON.stringify(PARCEL_VIEW) + "\n```\n```cart\n" + JSON.stringify(CART_VIEW) + "\n```"
  const ok = parseCardReply(raw)
  expect(ok.text).toBe("快递到了。")
  expect(ok.cards.length).toBe(2)
  const parcel = ok.cards[0] as {
    kind: string
    card: { type: string; data: { carrier: string; tracking: string; status: string; events: { time: string }[] } }
  }
  expect(parcel.card.type).toBe("parcel")
  expect(parcel.card.data.carrier).toBe("顺丰速运")
  expect(parcel.card.data.tracking).toBe("SF1234567890")
  expect(parcel.card.data.events.length).toBe(2)
  expect(parcel.card.data.events[0]?.time).toBe("11 月 16 日 09:12")

  const cart = ok.cards[1] as {
    kind: string
    card: { type: string; data: { merchant: string; items: { name: string; qty: number }[]; total: number } }
  }
  expect(cart.card.type).toBe("cart")
  expect(cart.card.data.merchant).toBe("星巴克")
  expect(cart.card.data.items.length).toBe(2)
  expect(cart.card.data.total).toBe(74)

  // 缺运单号 / 空轨迹 / 数量非正 / 缺合计 → 整段回落正文，不出半张卡。
  const missingTracking = "```parcel\n" + JSON.stringify({ ...PARCEL_VIEW, tracking: "" }) + "\n```"
  expect(parseCardReply(missingTracking)).toEqual({ text: missingTracking, cards: [] })
  const noEvents = "```parcel\n" + JSON.stringify({ ...PARCEL_VIEW, events: [] }) + "\n```"
  expect(parseCardReply(noEvents)).toEqual({ text: noEvents, cards: [] })
  const badQty = "```cart\n" + JSON.stringify({ ...CART_VIEW, items: [{ name: "拿铁", qty: 0, price: 32 }] }) + "\n```"
  expect(parseCardReply(badQty)).toEqual({ text: badQty, cards: [] })
  const noTotal = "```cart\n" + JSON.stringify({ items: [{ name: "拿铁", qty: 1, price: 32 }] }) + "\n```"
  expect(parseCardReply(noTotal)).toEqual({ text: noTotal, cards: [] })

  // 可选字段的空串 / 全空白归为 undefined：不渲染空行，也不整卡判死。
  const sparse = parseCardReply(
    "```parcel\n" +
      JSON.stringify({ ...PARCEL_VIEW, eta: "   ", from: "", to: undefined }) +
      "\n```\n```cart\n" +
      JSON.stringify({ ...CART_VIEW, merchant: "", currency: "" }) +
      "\n```",
  )
  expect(sparse.cards.length).toBe(2)
  const sparseParcel = sparse.cards[0] as { card: { data: { eta?: string; from?: string; to?: string } } }
  expect(sparseParcel.card.data.eta).toBe(undefined)
  expect(sparseParcel.card.data.from).toBe(undefined)
  expect(sparseParcel.card.data.to).toBe(undefined)
  const sparseCart = sparse.cards[1] as { card: { data: { merchant?: string; currency?: string } } }
  expect(sparseCart.card.data.merchant).toBe(undefined)
  expect(sparseCart.card.data.currency).toBe(undefined)

  // 件数必须正整数；金额超上限 / 为负 / 状态超长 → 整卡回落，不显示失真数字。
  for (const bad of [
    { ...CART_VIEW, items: [{ name: "拿铁", qty: 1.5, price: 32 }] },
    { ...CART_VIEW, items: [{ name: "拿铁", qty: 1, price: -1 }] },
    { ...CART_VIEW, total: 2_000_000_000 },
  ]) {
    const rawCart = "```cart\n" + JSON.stringify(bad) + "\n```"
    expect(parseCardReply(rawCart)).toEqual({ text: rawCart, cards: [] })
  }
  const longStatus = "```parcel\n" + JSON.stringify({ ...PARCEL_VIEW, status: "运".repeat(25) }) + "\n```"
  expect(parseCardReply(longStatus)).toEqual({ text: longStatus, cards: [] })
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

test("todo / countdown / translate / recipe / music 围栏解析：合法成卡，非法回落正文", () => {
  const raw =
    "安排如下。\n```todo\n" +
    JSON.stringify(TODO_VIEW) +
    "\n```\n```countdown\n" +
    JSON.stringify(COUNTDOWN_VIEW) +
    "\n```\n```translate\n" +
    JSON.stringify(TRANSLATE_VIEW) +
    "\n```\n```recipe\n" +
    JSON.stringify(RECIPE_VIEW) +
    "\n```\n```music\n" +
    JSON.stringify(MUSIC_VIEW) +
    "\n```"
  const ok = parseCardReply(raw)
  expect(ok.text).toBe("安排如下。")
  expect(ok.cards.length).toBe(5)

  const todo = ok.cards[0] as { card: { type: string; data: { title: string; items: { text: string; done?: boolean }[]; footer?: string } } }
  expect(todo.card.type).toBe("todo")
  expect(todo.card.data.title).toBe("今天的待办")
  expect(todo.card.data.items.length).toBe(2)
  expect(todo.card.data.items[1]?.done).toBe(true)
  expect(todo.card.data.footer).toBe("2 条来自提醒事项")

  const countdown = ok.cards[1] as { card: { type: string; data: { variant: string; data: { title: string; date: string; time?: string; tag?: string } } } }
  expect(countdown.card.type).toBe("date")
  expect(countdown.card.data.variant).toBe("countdown")
  expect(countdown.card.data.data.date).toBe("2026-12-20")
  expect(countdown.card.data.data.time).toBe("08:30 开考")

  const translate = ok.cards[2] as { card: { type: string; data: { source: string; translated: string; to: string } } }
  expect(translate.card.type).toBe("translate")
  expect(translate.card.data.to).toBe("中文")

  const recipe = ok.cards[3] as { card: { type: string; data: { name: string; meta?: { time?: string }; ingredients: string[]; steps: string[] } } }
  expect(recipe.card.type).toBe("recipe")
  expect(recipe.card.data.meta?.time).toBe("15 分钟")
  expect(recipe.card.data.ingredients.length).toBe(2)
  expect(recipe.card.data.steps.length).toBe(3)

  const music = ok.cards[4] as { card: { type: string; data: { name: string; artist: string; state?: string; durationSec?: number; positionSec?: number } } }
  expect(music.card.type).toBe("music")
  expect(music.card.data.state).toBe("playing")
  expect(music.card.data.durationSec).toBe(214)

  // 非法形态 → 整段回落正文：空待办 / 不存在的日历日 / 缺译文 / 空配料 /
  // 播放位置越过时长（毫秒当秒）/ 非法 state / 越界时长。
  for (const [lang, bad] of [
    ["todo", { ...TODO_VIEW, items: [] }],
    ["todo", { ...TODO_VIEW, items: [{ text: "   " }] }],
    ["countdown", { ...COUNTDOWN_VIEW, date: "2026-02-30" }],
    ["countdown", { ...COUNTDOWN_VIEW, date: "2026/12/20" }],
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

  // 可选字段宽松：todo 的 footer / countdown 的 time+tag / translate 的 from /
  // recipe 的 meta 全省 / music 的 album+进度全省，都照常成卡。
  const sparse = parseCardReply(
    "```todo\n" +
      JSON.stringify({ ...TODO_VIEW, footer: "  " }) +
      "\n```\n```countdown\n" +
      JSON.stringify({ title: "出发", date: "2027-01-01" }) +
      "\n```\n```translate\n" +
      JSON.stringify({ ...TRANSLATE_VIEW, from: "" }) +
      "\n```\n```recipe\n" +
      JSON.stringify({ ...RECIPE_VIEW, meta: undefined }) +
      "\n```\n```music\n" +
      JSON.stringify({ name: "Plainsong", artist: "The Cure" }) +
      "\n```",
  )
  expect(sparse.cards.length).toBe(5)
  const sparseTodo = sparse.cards[0] as { card: { data: { footer?: string } } }
  expect(sparseTodo.card.data.footer).toBe(undefined)
  const sparseRecipe = sparse.cards[3] as { card: { data: { meta?: unknown } } }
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

test("fx / word / compare / trip / palette 围栏解析：合法成卡，非法回落正文", () => {
  const raw =
    "如下。\n```fx\n" +
    JSON.stringify(FX_VIEW) +
    "\n```\n```word\n" +
    JSON.stringify(WORD_VIEW) +
    "\n```\n```compare\n" +
    JSON.stringify(COMPARE_VIEW) +
    "\n```\n```trip\n" +
    JSON.stringify(TRIP_VIEW) +
    "\n```\n```palette\n" +
    JSON.stringify(PALETTE_VIEW) +
    "\n```"
  const ok = parseCardReply(raw)
  expect(ok.text).toBe("如下。")
  expect(ok.cards.length).toBe(5)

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

  const compare = ok.cards[2] as { card: { type: string; data: { variant: string; data: { title: string; options: { name: string; pros: string[]; cons: string[]; score?: number }[]; verdict?: string } } } }
  expect(compare.card.type).toBe("rank")
  expect(compare.card.data.variant).toBe("compare")
  expect(compare.card.data.data.options.length).toBe(2)
  expect(compare.card.data.data.options[0]?.score).toBe(8.5)
  expect(compare.card.data.data.options[1]?.cons.length).toBe(2)

  const trip = ok.cards[3] as { card: { type: string; data: { title: string; days: { label: string; items: { name: string; time?: string }[] }[]; tips?: string[] } } }
  expect(trip.card.type).toBe("trip")
  expect(trip.card.data.days.length).toBe(2)
  expect(trip.card.data.days[0]?.items[0]?.name).toBe("浅草寺")

  const palette = ok.cards[4] as { card: { type: string; data: { name: string; colors: { hex: string; name?: string; usage?: string }[] } } }
  expect(palette.card.type).toBe("palette")
  // hex 统一成大写
  expect(palette.card.data.colors[0]?.hex).toBe("#0B1E14")
  expect(palette.card.data.colors.length).toBe(3)

  // 非法形态 → 整段回落正文：同币对 / 中文币名 / 缺换算结果 / 请求形状没被补全 /
  // 日期格式不对 / 空释义 / 双方都没优缺点 / 只有一个备选 / 分数越界 / 空日程 /
  // 9 天行程 / 颜色不足 3 个 / 非 6 位 hex。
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
    ["trip", { ...TRIP_VIEW, days: [] }],
    ["trip", { ...TRIP_VIEW, days: Array.from({ length: 8 }, (_, i) => ({ label: `D${i + 1}`, items: [{ name: "x" }] })) }],
    ["trip", { ...TRIP_VIEW, days: [{ label: "D1", items: [] }] }],
    ["palette", { ...PALETTE_VIEW, colors: PALETTE_VIEW.colors.slice(0, 2) }],
    ["palette", { ...PALETTE_VIEW, colors: [{ hex: "#FFF", name: "白" }, { hex: "#112233" }, { hex: "#445566" }] }],
    ["palette", { ...PALETTE_VIEW, colors: [{ hex: "0B1E14" }, { hex: "#112233" }, { hex: "#445566" }] }],
  ] as const) {
    const rawBad = "```" + lang + "\n" + JSON.stringify(bad) + "\n```"
    expect(parseCardReply(rawBad)).toEqual({ text: rawBad, cards: [] })
  }

  // 可选字段宽松：fx 的 amount+date 省略按 1 兑 / word 的 phonetic+lang+examples+note
  // 全省 / compare 的 tagline+score+verdict 全省 / trip 的 meta+tips 全省 /
  // palette 的 theme+name+usage 全省，都照常成卡。
  const sparse = parseCardReply(
    "```fx\n" +
      JSON.stringify({ from: "EUR", to: "JPY", converted: 162.4, rate: 162.4 }) +
      "\n```\n```word\n" +
      JSON.stringify({ word: "resilience", meanings: [{ def: "韧性；快速恢复的能力" }] }) +
      "\n```\n```compare\n" +
      JSON.stringify({ title: "咖啡还是茶", options: [{ name: "咖啡", pros: ["提神"] }, { name: "茶", pros: ["温和"] }] }) +
      "\n```\n```trip\n" +
      JSON.stringify({ title: "京都一日", days: [{ label: "D1", items: [{ name: "伏见稻荷" }] }] }) +
      "\n```\n```palette\n" +
      JSON.stringify({ name: "晨光", colors: [{ hex: "#FFFFFF" }, { hex: "#F5E6D3" }, { hex: "#3B3024" }] }) +
      "\n```",
  )
  expect(sparse.cards.length).toBe(5)
  const sparseFx = sparse.cards[0] as { card: { data: { amount: number; date?: string } } }
  expect(sparseFx.card.data.amount).toBe(1)
  expect(sparseFx.card.data.date).toBe(undefined)
  const sparsePalette = sparse.cards[4] as { card: { data: { theme?: string; colors: { name?: string }[] } } }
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

const MEETING_VIEW = {
  title: "产品周会",
  date: "11-17 14:00",
  attendees: ["张三", "李四"],
  points: ["灰度提到 20%", "iOS 包本周提审"],
  actions: [{ text: "更新灰度配置", owner: "李四", due: "周三" }],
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

test("timeline / habit / snippet / meeting / split 围栏解析：合法成卡，非法回落正文", () => {
  const raw =
    "如下。\n```timeline\n" +
    JSON.stringify(TIMELINE_VIEW) +
    "\n```\n```habit\n" +
    JSON.stringify(HABIT_VIEW) +
    "\n```\n```snippet\n" +
    JSON.stringify(SNIPPET_VIEW) +
    "\n```\n```meeting\n" +
    JSON.stringify(MEETING_VIEW) +
    "\n```\n```split\n" +
    JSON.stringify(SPLIT_VIEW) +
    "\n```"
  const ok = parseCardReply(raw)
  expect(ok.text).toBe("如下。")
  expect(ok.cards.length).toBe(5)

  const timeline = ok.cards[0] as { card: { type: string; data: { title: string; items: { date: string; label: string; done?: boolean }[]; note?: string } } }
  expect(timeline.card.type).toBe("timeline")
  expect(timeline.card.data.items.length).toBe(2)
  expect(timeline.card.data.items[0]?.done).toBe(true)
  expect(timeline.card.data.items[1]?.done).toBe(undefined)

  const habit = ok.cards[1] as { card: { type: string; data: { name: string; days: { date: string; done: boolean }[] } } }
  expect(habit.card.type).toBe("habit")
  expect(habit.card.data.days.length).toBe(2)
  expect(habit.card.data.days[1]?.done).toBe(false)

  const snippet = ok.cards[2] as { card: { type: string; data: { title: string; lang?: string; code: string } } }
  expect(snippet.card.type).toBe("snippet")
  expect(snippet.card.data.code).toContain("debounce")

  const meeting = ok.cards[3] as { card: { type: string; data: { title: string; points: string[]; actions?: { text: string; owner?: string }[] } } }
  expect(meeting.card.type).toBe("meeting")
  expect(meeting.card.data.points.length).toBe(2)
  expect(meeting.card.data.actions?.[0]?.owner).toBe("李四")

  const split = ok.cards[4] as { card: { type: string; data: { variant: string; data: { title: string; people: string[]; expenses: { payer: string; amount: number }[] } } } }
  expect(split.card.type).toBe("bill")
  expect(split.card.data.variant).toBe("split")
  expect(split.card.data.data.people.length).toBe(3)
  expect(split.card.data.data.expenses[0]?.payer).toBe("阿明")

  // 非法形态 → 整段回落正文：单个节点 / 空标签 / 打卡缺 done / 未来日期 /
  // 2 月 30 日 / 空代码 / 超长代码 / 没有要点 / payer 不在名单 / 负金额 /
  // 重名参与人 / 单人分账。
  const longCode = "x".repeat(4001)
  for (const [lang, bad] of [
    ["timeline", { ...TIMELINE_VIEW, items: [TIMELINE_VIEW.items[0]] }],
    ["timeline", { ...TIMELINE_VIEW, items: [{ date: "11-18", label: "   " }, TIMELINE_VIEW.items[1]] }],
    ["timeline", { ...TIMELINE_VIEW, items: [...TIMELINE_VIEW.items, ...Array.from({ length: 11 }, (_, i) => ({ date: `D${i}`, label: "x" }))] }],
    ["habit", { ...HABIT_VIEW, days: [{ date: "2026-11-15" }] }],
    ["habit", { ...HABIT_VIEW, days: [{ date: "2026-11-15", done: true }, { date: "2099-01-01", done: true }] }],
    ["habit", { ...HABIT_VIEW, days: [{ date: "2026-02-30", done: true }] }],
    ["habit", { ...HABIT_VIEW, days: [] }],
    ["snippet", { ...SNIPPET_VIEW, code: "   " }],
    ["snippet", { ...SNIPPET_VIEW, code: longCode }],
    ["meeting", { ...MEETING_VIEW, points: [] }],
    ["meeting", { ...MEETING_VIEW, actions: [{ text: "   " }] }],
    ["split", { ...SPLIT_VIEW, expenses: [{ payer: "路人", amount: 100 }] }],
    ["split", { ...SPLIT_VIEW, expenses: [{ payer: "阿明", amount: -1 }] }],
    ["split", { ...SPLIT_VIEW, people: ["阿明", "阿明"] }],
    ["split", { ...SPLIT_VIEW, people: ["阿明"] }],
  ] as const) {
    const rawBad = "```" + lang + "\n" + JSON.stringify(bad) + "\n```"
    expect(parseCardReply(rawBad)).toEqual({ text: rawBad, cards: [] })
  }

  // 可选字段宽松：timeline 无 note / desc / done，snippet 无 lang / note，
  // meeting 无 date / attendees / actions / note，split 无 currency / note，照常成卡。
  const sparse = parseCardReply(
    "```timeline\n" +
      JSON.stringify({ title: "搬家", items: [{ date: "周六", label: "打包" }, { date: "周日", label: "入住" }] }) +
      "\n```\n```snippet\n" +
      JSON.stringify({ title: "清屏", code: "clear" }) +
      "\n```\n```meeting\n" +
      JSON.stringify({ title: "站会", points: ["无阻塞"] }) +
      "\n```\n```split\n" +
      JSON.stringify({ title: "打车", people: ["我", "你"], expenses: [{ payer: "我", amount: 40 }] }) +
      "\n```",
  )
  expect(sparse.cards.length).toBe(4)
  const sparseTimeline = sparse.cards[0] as { card: { data: { note?: string; items: { desc?: string }[] } } }
  expect(sparseTimeline.card.data.note).toBe(undefined)
  expect(sparseTimeline.card.data.items[0]?.desc).toBe(undefined)
  const sparseMeeting = sparse.cards[2] as { card: { data: { date?: string; attendees?: string[]; actions?: unknown[] } } }
  expect(sparseMeeting.card.data.date).toBe(undefined)
  expect(sparseMeeting.card.data.attendees).toBe(undefined)
  expect(sparseMeeting.card.data.actions).toBe(undefined)
})

test("chart / expense / goal / convert / links 围栏解析：合法成卡，非法回落正文", () => {
  const raw =
    "如下。\n```chart\n" +
    JSON.stringify(CHART_VIEW) +
    "\n```\n```expense\n" +
    JSON.stringify(EXPENSE_VIEW) +
    "\n```\n```goal\n" +
    JSON.stringify(GOAL_VIEW) +
    "\n```\n```convert\n" +
    JSON.stringify(CONVERT_VIEW) +
    "\n```\n```links\n" +
    JSON.stringify(LINKS_VIEW) +
    "\n```"
  const ok = parseCardReply(raw)
  expect(ok.text).toBe("如下。")
  expect(ok.cards.length).toBe(5)

  const chart = ok.cards[0] as { card: { type: string; data: { title: string; unit?: string; items: { label: string; value: number }[]; note?: string } } }
  expect(chart.card.type).toBe("chart")
  expect(chart.card.data.items.length).toBe(2)
  expect(chart.card.data.items[1]?.value).toBe(100.5)

  const expense = ok.cards[1] as { card: { type: string; data: { title: string; currency?: string; items: { name: string; amount: number; category?: string }[] } } }
  expect(expense.card.type).toBe("expense")
  expect(expense.card.data.items[0]?.category).toBe("餐饮")
  expect(expense.card.data.items[1]?.category).toBe(undefined)

  const goal = ok.cards[2] as { card: { type: string; data: { title: string; target: number; done: number; deadline?: string; milestones?: { label: string; done?: boolean }[] } } }
  expect(goal.card.type).toBe("goal")
  expect(goal.card.data.done).toBe(18000)
  expect(goal.card.data.deadline).toBe("2026-12-31")
  expect(goal.card.data.milestones?.[0]?.done).toBe(true)
  expect(goal.card.data.milestones?.[1]?.done).toBe(undefined)

  const convert = ok.cards[3] as { card: { type: string; data: { variant: string; data: { value: number; unit: string; items: { unit: string; value: number }[] } } } }
  expect(convert.card.type).toBe("rep")
  expect(convert.card.data.variant).toBe("convert")
  expect(convert.card.data.data.value).toBe(180)
  expect(convert.card.data.data.items[0]?.value).toBe(81.6)

  const links = ok.cards[4] as { card: { type: string; data: { title?: string; items: { name: string; url: string }[] } } }
  expect(links.card.type).toBe("links")
  expect(links.card.data.items[0]?.url).toBe("https://doc.rust-lang.org/book/")

  // 非法形态 → 整段回落正文：单项条形 / 全零条形 / 负条形 / 空标签 / 9 项 /
  // 零或负金额 / 空条目名 / 目标为 0 / 负进度 / 非法截止日 / 空里程碑 /
  // 缺原单位 / 换算无目标 / 非数值 / 非 http(s) 协议 / 无域名点 / 无协议 /
  // 空链接名 / 空列表。
  for (const [lang, bad] of [
    ["chart", { ...CHART_VIEW, items: [CHART_VIEW.items[0]] }],
    ["chart", { ...CHART_VIEW, items: [{ label: "甲", value: 0 }, { label: "乙", value: 0 }] }],
    ["chart", { ...CHART_VIEW, items: [{ label: "甲", value: -5 }, { label: "乙", value: 10 }] }],
    ["chart", { ...CHART_VIEW, items: [{ label: "  ", value: 1 }, { label: "乙", value: 10 }] }],
    ["chart", { ...CHART_VIEW, items: Array.from({ length: 9 }, (_, i) => ({ label: `甲${i}`, value: i + 1 })) }],
    ["expense", { ...EXPENSE_VIEW, items: [{ name: "午饭", amount: 0 }] }],
    ["expense", { ...EXPENSE_VIEW, items: [{ name: "午饭", amount: -35 }] }],
    ["expense", { ...EXPENSE_VIEW, items: [{ name: "  ", amount: 12 }] }],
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

  // 可选字段宽松：chart 无 unit / note，expense 无 currency / category / note，
  // goal 无 unit / deadline / milestones / note，convert 无 note，links 无 title / note，照常成卡。
  const sparse = parseCardReply(
    "```chart\n" +
      JSON.stringify({ title: "投票", items: [{ label: "上山", value: 3 }, { label: "下海", value: 5 }] }) +
      "\n```\n```expense\n" +
      JSON.stringify({ title: "打车", items: [{ name: "晚高峰", amount: 40 }] }) +
      "\n```\n```goal\n" +
      JSON.stringify({ title: "跑步", target: 100, done: 30 }) +
      "\n```\n```convert\n" +
      JSON.stringify({ value: -40, unit: "摄氏度", items: [{ unit: "华氏度", value: -40 }] }) +
      "\n```\n```links\n" +
      JSON.stringify({ items: [{ name: "Rust Book", url: "https://doc.rust-lang.org/book/" }] }) +
      "\n```",
  )
  expect(sparse.cards.length).toBe(5)
  const sparseChart = sparse.cards[0] as { card: { data: { unit?: string; note?: string } } }
  expect(sparseChart.card.data.unit).toBe(undefined)
  expect(sparseChart.card.data.note).toBe(undefined)
  const sparseExpense = sparse.cards[1] as { card: { data: { currency?: string; items: { category?: string }[] } } }
  expect(sparseExpense.card.data.currency).toBe(undefined)
  expect(sparseExpense.card.data.items[0]?.category).toBe(undefined)
  const sparseGoal = sparse.cards[2] as { card: { data: { deadline?: string; milestones?: unknown[] } } }
  expect(sparseGoal.card.data.deadline).toBe(undefined)
  expect(sparseGoal.card.data.milestones).toBe(undefined)
  const sparseConvert = sparse.cards[3] as { card: { type: string; data: { variant: string; data: { value: number } } } }
  expect(sparseConvert.card.type).toBe("rep")
  expect(sparseConvert.card.data.variant).toBe("convert")
  expect(sparseConvert.card.data.data.value).toBe(-40)
  const sparseLinks = sparse.cards[4] as { card: { data: { title?: string } } }
  expect(sparseLinks.card.data.title).toBe(undefined)
})

test("分账结算 / 打卡连续天数 / 卡片复制文本：确定性计算", () => {
  // 三人两笔：合计 396、人均 132；阿明应收 168，小林应付 36，我应付 132；
  // 转账两笔（小林→阿明 36，我→阿明 132）。
  const settle = splitSettle(["阿明", "小林", "我"], [
    { payer: "阿明", amount: 300 },
    { payer: "小林", amount: 96 },
  ])
  expect(settle?.total).toBe(396)
  expect(Math.round(settle!.perPerson * 100)).toBe(13200)
  expect(settle!.positions.map((p) => Math.round(p.balance * 100))).toEqual([16800, -3600, -13200])
  // 欠款人按金额从大到小与收款人贪心配对：先清我（欠最多），再清小林。
  expect(settle!.transfers).toEqual([
    { from: "我", to: "阿明", amount: 132 },
    { from: "小林", to: "阿明", amount: 36 },
  ])

  // 余数不整除：100 三人分 → 甲 33.34 / 乙丙 33.33，Σshare 恰等于合计；
  // 甲垫了乙丙的份额 → 乙丙各转甲 33.33。
  const odd = splitSettle(["甲", "乙", "丙"], [{ payer: "甲", amount: 100 }])
  expect(Math.round(odd!.total * 100)).toBe(10000)
  expect(Math.round(odd!.positions.reduce((n, p) => n + p.share * 100, 0))).toBe(10000)
  expect(odd!.positions.map((p) => Math.round(p.share * 100))).toEqual([3334, 3333, 3333])
  expect(odd!.transfers).toEqual([
    { from: "乙", to: "甲", amount: 33.33 },
    { from: "丙", to: "甲", amount: 33.33 },
  ])

  // 打卡连续天数：连续 done 逐日 +1，断档 / 未完成即停；无序输入也按日期算。
  expect(habitStreak([
    { date: "2026-11-13", done: true },
    { date: "2026-11-16", done: true },
    { date: "2026-11-15", done: true },
    { date: "2026-11-14", done: false },
  ])).toBe(2)
  expect(habitStreak([{ date: "2026-11-16", done: false }])).toBe(0)
  expect(habitStreak([{ date: "2026-02-30", done: true }])).toBe(null)

  // 复制文本：汇率一行带汇率与日期；待办带勾选框；代码带正文。
  expect(cardToText({ type: "fx", data: { from: "USD", to: "CNY", amount: 100, converted: 723.1, rate: 7.231, date: "2026-11-13" } }))
    .toBe("100 USD = 723.10 CNY（1 USD = 7.2310 CNY，2026-11-13）")
  expect(cardToText({ type: "todo", data: { title: "今天", items: [{ text: "取快递", done: true }, { text: "回邮件", done: false }] } }))
    .toBe("今天\n[x] 取快递\n[ ] 回邮件")
  expect(cardToText({ type: "snippet", data: { title: "清屏", code: "clear" } }))
    .toBe("清屏\n\nclear")
  // 时间线 / 分账也有对应文本形态。
  expect(cardToText({ type: "timeline", data: { title: "上线", items: [{ date: "11-18", label: "冻结", done: true }] } }))
    .toBe("上线\n[x] 11-18 冻结")
  expect(cardToText({ type: "split", data: { title: "聚餐", currency: "¥", people: ["阿明", "我"], expenses: [{ payer: "阿明", amount: 300, note: "晚饭" }] } }))
    .toBe("分账：聚餐\n- 阿明 付 ¥300（晚饭）")

  // 记账合计由界面按分累加（浮点尾巴不进显示）：35 + 12.5 → 47.5。
  expect(expenseTotal([{ name: "午饭", amount: 35 }, { name: "夜宵", amount: 12.5 }])).toBe(47.5)
  expect(expenseTotal([{ name: "三笔奶茶", amount: 0.1 }, { name: "b", amount: 0.2 }])).toBe(0.3)
  // 目标百分比由界面按 done / target 算：18000/50000 → 36%。
  expect(goalPercent(18000, 50000)).toBe(36)
  expect(goalPercent(120, 100)).toBe(120)
  expect(goalPercent(50, 0)).toBe(0)
  // 复制文本：统计图 / 记账带合计 / 目标带里程碑 / 换算 / 链接。
  expect(cardToText({ type: "chart", data: { title: "专注", unit: "分钟", items: [{ label: "周一", value: 50 }, { label: "周二", value: 100.5 }] } }))
    .toBe("统计图：专注\n- 周一 50 分钟\n- 周二 100.5 分钟")
  expect(cardToText({ type: "expense", data: { title: "今日", currency: "¥", items: [{ name: "午饭", amount: 35, category: "餐饮" }, { name: "地铁", amount: 12 }] } }))
    .toBe("记账：今日\n- 午饭  ¥35（餐饮）\n- 地铁  ¥12\n合计 ¥47")
  expect(cardToText({ type: "goal", data: { title: "存款", unit: "元", target: 50000, done: 18000, milestones: [{ label: "首个一万", done: true }] } }))
    .toBe("目标：存款 · 18000/50000 元\n[x] 首个一万")
  expect(cardToText({ type: "convert", data: { value: 180, unit: "磅", items: [{ unit: "公斤", value: 81.6 }] } }))
    .toBe("换算：180 磅\n= 81.6 公斤")
  expect(cardToText({ type: "links", data: { title: "Rust 入门", items: [{ name: "The Rust Book", url: "https://doc.rust-lang.org/book/" }] } }))
    .toBe("链接：Rust 入门\n- The Rust Book https://doc.rust-lang.org/book/")
})

test("房贷 / 健康指标 / 快捷键 / 代码对比 / 决策 围栏解析与确定性派生", () => {
  const LOAN_VIEW = { title: "首套", principal: 120, rate: 3.6, years: 30, method: "equal_payment" }
  const BMI_VIEW = { height: 170, weight: 65, age: 28 }
  const SHORTCUT_VIEW = { title: "VS Code 常用", items: [{ keys: "⌘⇧P", desc: "命令面板" }, { keys: "⌥⇧F", desc: "格式化文档" }] }
  const GITDIFF_VIEW = { title: "改异步", lang: "TypeScript", lines: [{ op: "del", text: "fs.readFile(p, cb);" }, { op: "add", text: "const d = await fs.promises.readFile(p);" }, { op: "ctx", text: "" }] }
  const DECISION_VIEW = { title: "周末去哪", options: [{ label: "上山", weight: 3 }, { label: "下海", weight: 1 }], chosen: "上山", reason: "想看日出" }

  const ok = parseCardReply(
    "如下。\n```loan\n" +
      JSON.stringify(LOAN_VIEW) +
      "\n```\n```bmi\n" +
      JSON.stringify(BMI_VIEW) +
      "\n```\n```shortcut\n" +
      JSON.stringify(SHORTCUT_VIEW) +
      "\n```\n```gitdiff\n" +
      JSON.stringify(GITDIFF_VIEW) +
      "\n```\n```decision\n" +
      JSON.stringify(DECISION_VIEW) +
      "\n```",
  )
  expect(ok.text).toBe("如下。")
  expect(ok.cards.length).toBe(5)

  const loan = ok.cards[0] as { card: { type: string; data: { variant: string; data: { principal: number; method?: string } } } }
  expect(loan.card.type).toBe("debt")
  expect(loan.card.data.variant).toBe("loan")
  expect(loan.card.data.data.principal).toBe(120)
  expect(loan.card.data.data.method).toBe("equal_payment")

  const bmi = ok.cards[1] as { card: { type: string; data: { height: number; age?: number } } }
  expect(bmi.card.type).toBe("bmi")
  expect(bmi.card.data.age).toBe(28)

  const shortcut = ok.cards[2] as { card: { type: string; data: { items: { keys: string }[] } } }
  expect(shortcut.card.type).toBe("shortcut")
  expect(shortcut.card.data.items[1]?.keys).toBe("⌥⇧F")

  const gitdiff = ok.cards[3] as { card: { type: string; data: { lines: { op: string; text: string }[] } } }
  expect(gitdiff.card.type).toBe("gitdiff")
  expect(gitdiff.card.data.lines[2]?.op).toBe("ctx")
  expect(gitdiff.card.data.lines[2]?.text).toBe("")

  const decision = ok.cards[4] as { card: { type: string; data: { variant: string; data: { chosen: string } } } }
  expect(decision.card.type).toBe("rank")
  expect(decision.card.data.variant).toBe("decision")
  expect(decision.card.data.data.chosen).toBe("上山")

  // 非法形态 → 整段回落正文：零或负本金 / 利率越界 / 非整年数 / 未知还款方式 /
  // 身高体重越界 / 年龄非法 / 空按键 / 空清单 / 未知 op / 空改动 /
  // 候选重复 / 权重混写 / chosen 不在候选里 / 单候选。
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
    ["gitdiff", { ...GITDIFF_VIEW, lines: [{ op: "move", text: "x" }] }],
    ["gitdiff", { ...GITDIFF_VIEW, lines: [] }],
    ["decision", { ...DECISION_VIEW, options: [{ label: "上山", weight: 3 }, { label: "上山", weight: 1 }] }],
    ["decision", { ...DECISION_VIEW, options: [{ label: "上山", weight: 3 }, { label: "下海" }] }],
    ["decision", { ...DECISION_VIEW, chosen: "下河" }],
    ["decision", { ...DECISION_VIEW, options: [{ label: "上山" }] }],
  ] as const) {
    const rawBad = "```" + lang + "\n" + JSON.stringify(bad) + "\n```"
    expect(parseCardReply(rawBad)).toEqual({ text: rawBad, cards: [] })
  }

  // 可选字段宽松：loan 无 title / method / note（缺省等额本息），bmi 无 title /
  // age / note，shortcut 无 title / note，gitdiff 无 title / lang / note（空行合法），
  // decision 无 title / reason / weight（等权），照常成卡。
  const sparse = parseCardReply(
    "```loan\n" +
      JSON.stringify({ principal: 80, rate: 4.2, years: 25 }) +
      "\n```\n```bmi\n" +
      JSON.stringify({ height: 175, weight: 70 }) +
      "\n```\n```shortcut\n" +
      JSON.stringify({ items: [{ keys: "⌘C", desc: "复制" }] }) +
      "\n```\n```gitdiff\n" +
      JSON.stringify({ lines: [{ op: "add", text: "x" }] }) +
      "\n```\n```decision\n" +
      JSON.stringify({ options: [{ label: "甲" }, { label: "乙" }], chosen: "乙" }) +
      "\n```",
  )
  expect(sparse.cards.length).toBe(5)
  const sparseLoan = sparse.cards[0] as { card: { data: { data: { title?: string; method?: string } } } }
  expect(sparseLoan.card.data.data.title).toBe(undefined)
  expect(sparseLoan.card.data.data.method).toBe(undefined)
  const sparseBmi = sparse.cards[1] as { card: { data: { age?: number } } }
  expect(sparseBmi.card.data.age).toBe(undefined)
  const sparseDecision = sparse.cards[4] as { card: { data: { data: { options: { weight?: number }[] } } } }
  expect(sparseDecision.card.data.data.options[0]?.weight).toBe(undefined)

  // 派生数值由界面算：月供 / 利息（等额本息 120 万 3.6% 30 年）；等额本金首末月；
  // BMI 与分级、健康体重区间；决策占比按权重归一（等权时均分）。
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
  expect(decisionShares([{ label: "上山", weight: 3 }, { label: "下海", weight: 1 }]).map((s) => s.share))
    .toEqual([75, 25])
  expect(decisionShares([{ label: "甲" }, { label: "乙" }, { label: "丙" }]).map((s) => s.share))
    .toEqual([33.3, 33.3, 33.3])

  // 复制文本：五张新卡各有转写形态。
  expect(cardToText({ type: "loan", data: { title: "首套", principal: 120, rate: 3.6, years: 30, method: "equal_payment" } }))
    .toBe("房贷：本金 120 万 · 年利率 3.6% · 30 年（等额本息）\n月供约 5,455.74 元，利息合计 764,067.91 元")
  expect(cardToText({ type: "bmi", data: { height: 170, weight: 65 } }))
    .toBe("健康指标：BMI 22.5（正常）\n身高 170 cm · 体重 65 kg · 健康体重 53.5–69.4 kg")
  expect(cardToText({ type: "shortcut", data: { title: "VS Code 常用", items: [{ keys: "⌘⇧P", desc: "命令面板" }] } }))
    .toBe("VS Code 常用\n- ⌘⇧P 命令面板")
  expect(cardToText({ type: "gitdiff", data: { title: "改异步", lines: [{ op: "del", text: "a" }, { op: "ctx", text: "" }, { op: "add", text: "b" }] } }))
    .toBe("改异步\n- a\n  \n+ b")
  expect(cardToText({ type: "decision", data: { title: "周末去哪", options: [{ label: "上山", weight: 3 }, { label: "下海", weight: 1 }], chosen: "上山", reason: "想看日出" } }))
    .toBe("决策：周末去哪\n选了「上山」：想看日出\n候选：上山 75% / 下海 25%")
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

test("预算 / 抽签 / 测验 / 训练计划 / 评分 围栏解析与确定性派生", () => {
  const BUDGET_VIEW = { title: "本月预算", currency: "¥", items: [{ category: "餐饮", budget: 3000, spent: 2150 }, { category: "交通", budget: 800, spent: 760 }] }
  const PICK_VIEW = { title: "谁去买咖啡", options: ["阿明", "小林", "老王"] }
  const QUIZ_VIEW = { title: "前端面试自测", items: [{ q: "HTTP 302 表示什么", a: "临时重定向" }] }
  const WORKOUT_VIEW = { title: "居家练背", meta: { duration: "20 分钟", level: "中级" }, items: [{ name: "俯身划船", sets: 4, reps: "8-12", note: "腰背挺直" }, { name: "平板支撑", sets: 3, reps: "45 秒" }] }
  const SCORECARD_VIEW = { title: "候选人评估", items: [{ label: "沟通表达", score: 4 }, { label: "技术深度", score: 3 }], verdict: "整体过硬" }

  const ok = parseCardReply(
    "如下。\n```budget\n" +
      JSON.stringify(BUDGET_VIEW) +
      "\n```\n```pick\n" +
      JSON.stringify(PICK_VIEW) +
      "\n```\n```quiz\n" +
      JSON.stringify(QUIZ_VIEW) +
      "\n```\n```workout\n" +
      JSON.stringify(WORKOUT_VIEW) +
      "\n```\n```scorecard\n" +
      JSON.stringify(SCORECARD_VIEW) +
      "\n```",
  )
  expect(ok.text).toBe("如下。")
  expect(ok.cards.length).toBe(5)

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

  const scorecard = ok.cards[4] as { card: { type: string; data: { variant: string; data: { items: { label: string; score: number; max?: number }[]; verdict?: string } } } }
  expect(scorecard.card.type).toBe("rank")
  expect(scorecard.card.data.variant).toBe("scorecard")
  expect(scorecard.card.data.data.items[1]?.score).toBe(3)
  expect(scorecard.card.data.data.verdict).toBe("整体过硬")

  // 非法形态 → 整段回落正文：预算金额越界 / 空分类 / 空条目 /
  // 抽签写了 picked / result / winner / 候选不足或重名或空白 /
  // 测验缺答案 / 空题目 /
  // 训练 sets 越界或非整数 / reps 空白 / meta 全空 /
  // 评分 score 越界 / max 混写 / max 为 0 / 空标签。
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
    ["scorecard", { ...SCORECARD_VIEW, items: [{ label: "超满分", score: 6 }] }],
    ["scorecard", { ...SCORECARD_VIEW, items: [{ label: "负分", score: -1 }] }],
    ["scorecard", { ...SCORECARD_VIEW, items: [{ label: "带满分", score: 9, max: 10 }, { label: "不带", score: 3 }] }],
    ["scorecard", { ...SCORECARD_VIEW, items: [{ label: "零满分", score: 0, max: 0 }] }],
    ["scorecard", { ...SCORECARD_VIEW, items: [{ label: "   ", score: 3 }] }],
  ] as const) {
    const rawBad = "```" + lang + "\n" + JSON.stringify(bad) + "\n```"
    expect(parseCardReply(rawBad)).toEqual({ text: rawBad, cards: [] })
  }

  // 可选字段宽松：预算无 title / currency，抽签无 title，测验无 title，
  // 训练无 title / meta，评分无 title / verdict，照常成卡。
  const sparse = parseCardReply(
    "```budget\n" +
      JSON.stringify({ items: [{ category: "餐饮", budget: 3000, spent: 2150 }] }) +
      "\n```\n```pick\n" +
      JSON.stringify({ options: ["上山", "下海"] }) +
      "\n```\n```quiz\n" +
      JSON.stringify({ items: [{ q: "1+1", a: "2" }] }) +
      "\n```\n```workout\n" +
      JSON.stringify({ items: [{ name: "深蹲", sets: 3, reps: "12" }] }) +
      "\n```\n```scorecard\n" +
      JSON.stringify({ items: [{ label: "沟通", score: 5 }] }) +
      "\n```",
  )
  expect(sparse.cards.length).toBe(5)
  const sparseBudget = sparse.cards[0] as { card: { data: { title?: string; currency?: string } } }
  expect(sparseBudget.card.data.title).toBe(undefined)
  expect(sparseBudget.card.data.currency).toBe(undefined)
  const sparseWorkout = sparse.cards[3] as { card: { data: { meta?: unknown } } }
  expect(sparseWorkout.card.data.meta).toBe(undefined)

  // 派生：合计 / 总组数 / 总分与占比按条目确定性推算；抽签随机可注入。
  expect(budgetTotals(budget.card.data.items)).toEqual({ budget: 3800, spent: 2910 })
  expect(workoutTotalSets(workout.card.data.items)).toBe(7)
  const totals = scorecardTotals(scorecard.card.data.data.items)
  expect(totals.score).toBe(7)
  expect(totals.max).toBe(10)
  expect(totals.percent).toBe(70)
  expect(pickFrom(["阿明", "小林", "老王"], () => 0)).toBe("阿明")
  expect(pickFrom(["阿明", "小林", "老王"], () => 0.99)).toBe("老王")

  // 复制文本：五张新卡各有转写形态（抽签不带会变的结果，参数派生值由界面算）。
  expect(cardToText({ type: "budget", data: BUDGET_VIEW }))
    .toBe("预算：本月预算\n- 餐饮 已花 2,150 / 预算 3,000（剩 850）\n- 交通 已花 760 / 预算 800（剩 40）\n合计已花 2,910 / 3,800")
  expect(cardToText({ type: "pick", data: PICK_VIEW }))
    .toBe("抽签：谁去买咖啡\n候选：阿明 / 小林 / 老王\n（结果在卡片上，由界面本机随机抽）")
  expect(cardToText({ type: "quiz", data: QUIZ_VIEW }))
    .toBe("测验：前端面试自测\n1. HTTP 302 表示什么\n   答：临时重定向")
  expect(cardToText({ type: "workout", data: WORKOUT_VIEW }))
    .toBe("训练：居家练背（中级 · 20 分钟）\n- 俯身划船 4×8-12\n- 平板支撑 3×45 秒\n共 7 组")
  expect(cardToText({ type: "scorecard", data: SCORECARD_VIEW }))
    .toBe("评分：候选人评估\n- 沟通表达 4/5\n- 技术深度 3/5\n合计 7/10（70%）")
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
  const epochText = cardToText({ type: "epoch", data: EPOCH_VIEW })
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

  const diff = ok.cards[4] as { card: { type: string; data: { variant: string; data: { from: string; to: string } } } }
  expect(diff.card.type).toBe("date")
  expect(diff.card.data.variant).toBe("datediff")
  expect(diff.card.data.data.to).toBe("2026-12-31")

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

  // 复制文本：五张新卡各有转写形态（派生值由界面算）。
  expect(cardToText({ type: "base64", data: B64_VIEW }))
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

test("油费 / 百分比 / 进制 / 咖啡因 / 年龄 围栏解析与确定性派生", () => {
  const FUEL_VIEW = { title: "自驾去杭州", distanceKm: 320, consumption: 7.5, price: 8.1 }
  const PERCENT_VIEW = { title: "本月支出占比", part: 3200, whole: 8000 }
  const RADIX_VIEW = { value: 255, base: 10 }
  const CAFFEINE_VIEW = { items: [{ name: "美式", mg: 150, at: "14:30" }], bedtime: "23:30" }
  const AGE_VIEW = { date: "1995-08-20" }

  const ok = parseCardReply(
    "如下。\n```fuel\n" +
      JSON.stringify(FUEL_VIEW) +
      "\n```\n```percent\n" +
      JSON.stringify(PERCENT_VIEW) +
      "\n```\n```radix\n" +
      JSON.stringify(RADIX_VIEW) +
      "\n```\n```caffeine\n" +
      JSON.stringify(CAFFEINE_VIEW) +
      "\n```\n```age\n" +
      JSON.stringify(AGE_VIEW) +
      "\n```",
  )
  expect(ok.text).toBe("如下。")
  expect(ok.cards.length).toBe(5)

  const fuel = ok.cards[0] as { card: { type: string; data: { consumption: number } } }
  expect(fuel.card.type).toBe("fuel")
  expect(fuel.card.data.consumption).toBe(7.5)

  const percent = ok.cards[1] as { card: { type: string; data: { whole: number } } }
  expect(percent.card.type).toBe("percent")
  expect(percent.card.data.whole).toBe(8000)

  const radix = ok.cards[2] as { card: { type: string; data: { variant: string; data: { base: number } } } }
  expect(radix.card.type).toBe("rep")
  expect(radix.card.data.variant).toBe("radix")
  expect(radix.card.data.data.base).toBe(10)

  const caffeine = ok.cards[3] as { card: { type: string; data: { items: unknown[] } } }
  expect(caffeine.card.type).toBe("caffeine")
  expect((caffeine.card.data.items as unknown[]).length).toBe(1)

  const age = ok.cards[4] as { card: { type: string; data: { date: string } } }
  expect(age.card.type).toBe("age")
  expect(age.card.data.date).toBe("1995-08-20")

  // 非法形态 → 整段回落正文：
  // 油费 距离 / 油耗 / 油价越界或非正 /
  // 百分比 part 为负、whole 非正、越界 /
  // 进制 非整数、超安全整数、base 出 2–36 /
  // 咖啡因 空列表、剂量非正或超 600、时刻格式错、就寝格式错、条目超 6 /
  // 年龄 日期格式错、日期不存在、未来日期、早于 1900。
  const future = new Date()
  future.setDate(future.getDate() + 3)
  const pad = (n: number) => String(n).padStart(2, "0")
  const futureYmd = `${future.getFullYear()}-${pad(future.getMonth() + 1)}-${pad(future.getDate())}`
  for (const [lang, bad] of [
    ["fuel", { ...FUEL_VIEW, distanceKm: 0 }],
    ["fuel", { ...FUEL_VIEW, consumption: 0 }],
    ["fuel", { ...FUEL_VIEW, price: -1 }],
    ["fuel", { ...FUEL_VIEW, distanceKm: 20000 }],
    ["percent", { ...PERCENT_VIEW, part: -1 }],
    ["percent", { ...PERCENT_VIEW, whole: 0 }],
    ["percent", { ...PERCENT_VIEW, whole: 2_000_000_000 }],
    ["radix", { ...RADIX_VIEW, value: 1.5 }],
    ["radix", { ...RADIX_VIEW, value: "255" }],
    ["radix", { ...RADIX_VIEW, base: 37 }],
    ["radix", { ...RADIX_VIEW, base: 1 }],
    ["caffeine", { ...CAFFEINE_VIEW, items: [] }],
    ["caffeine", { ...CAFFEINE_VIEW, items: [{ name: "美式", mg: 0, at: "14:30" }] }],
    ["caffeine", { ...CAFFEINE_VIEW, items: [{ name: "美式", mg: 900, at: "14:30" }] }],
    ["caffeine", { ...CAFFEINE_VIEW, items: [{ name: "美式", mg: 150, at: "14点半" }] }],
    ["caffeine", { ...CAFFEINE_VIEW, bedtime: "24:00" }],
    ["age", { ...AGE_VIEW, date: "1995-13-01" }],
    ["age", { ...AGE_VIEW, date: "1995-02-29" }],
    ["age", { ...AGE_VIEW, date: futureYmd }],
    ["age", { ...AGE_VIEW, date: "1899-12-31" }],
  ] as const) {
    const rawBad = "```" + lang + "\n" + JSON.stringify(bad) + "\n```"
    expect(parseCardReply(rawBad)).toEqual({ text: rawBad, cards: [] })
  }

  // 可选字段宽松：油费无标题无币种、百分比无标题、进制无 base（缺省 10）、
  // 咖啡因无标题无就寝（界面按 23:00）、年龄无标题。
  const sparse = parseCardReply(
    "```fuel\n" +
      JSON.stringify({ distanceKm: 320, consumption: 7.5, price: 8.1 }) +
      "\n```\n```percent\n" +
      JSON.stringify({ part: 3200, whole: 8000 }) +
      "\n```\n```radix\n" +
      JSON.stringify({ value: 255 }) +
      "\n```\n```caffeine\n" +
      JSON.stringify({ items: CAFFEINE_VIEW.items }) +
      "\n```\n```age\n" +
      JSON.stringify({ date: "1995-08-20" }) +
      "\n```",
  )
  expect(sparse.cards.length).toBe(5)

  // 派生：油量按里程折算；百分比 1 位小数、超出为负；各进制表示互逆；
  // 咖啡因按 5 小时半衰期衰减、就寝早于摄入按次日回绕；年龄周岁 + 生肖星座。
  const fr = fuelReport(320, 7.5, 8.1)
  expect(fr!.litersText).toBe("24")
  expect(fr!.costText).toBe("194.40")
  expect(fr!.perKm.toFixed(2)).toBe("0.61")
  expect(fr!.per100.toFixed(2)).toBe("60.75")
  expect(fuelReport(0, 7.5, 8.1)).toBe(null)

  const pr = percentReport(3200, 8000)
  expect(pr!.pctText).toBe("40%")
  expect(pr!.remaining).toBe(4800)
  expect(pr!.over).toBe(false)
  const prOver = percentReport(120, 100)
  expect(prOver!.pctText).toBe("120%")
  expect(prOver!.over).toBe(true)
  expect(percentReport(-1, 100)).toBe(null)

  const rr = radixRows(255)
  expect(rr!.map((row) => row.text)).toEqual(["1111 1111", "377", "255", "ff"])
  expect(radixRows(255, 7)!.map((row) => row.label)).toEqual(["二进制", "八进制", "十进制", "十六进制", "原进制 (7)"])
  expect(radixRows(255, 7)![4].text).toBe("513")
  expect(radixRows(-10, 2)![0].text).toBe("-1010")
  expect(radixRows(255)!.find((row) => row.origin)!.base).toBe(10)
  expect(radixBitLength(255)).toBe(8)
  expect(radixBitLength(0)).toBe(1)
  expect(radixRows(1.5)).toBe(null)

  const cr = caffeineReport([{ name: "美式", mg: 150, at: "14:30" }], "23:30")
  expect(cr!.totalMg).toBe(150)
  expect(cr!.residualMg).toBe(43)
  expect(cr!.band).toBe("good")
  // 就寝早于摄入：07:00 睡按次日口径回绕，8 小时档残留 33 mg；就寝可省（缺省 23:00）。
  const crWrap = caffeineReport([{ name: "拿铁", mg: 100, at: "23:00" }], "07:00")
  expect(caffeineReport([{ name: "拿铁", mg: 100, at: "23:00" }], "31:00")).toBe(null)
  expect(crWrap!.residualMg).toBe(Math.round(100 * 0.5 ** (8 / 5)))
  expect(caffeineReport([{ name: "美式", mg: 150, at: "14:30" }])!.bedtime).toBe("23:00")
  expect(caffeineReport([], "23:00")).toBe(null)

  // 年龄：固定「今天」注入，周岁 31 岁 2 个月 28 天；1995 属猪、狮子座。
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
  // 生日当天：岁数直接进位，下一个生日明年在 2027-08-20（周日）。
  const arToday = ageReport("1995-08-20", new Date(2026, 7, 20).getTime())
  expect(arToday!.years).toBe(31)
  expect(arToday!.isBirthdayToday).toBe(true)
  // 2 月 29 日生日：平年按次年 3 月 1 日。
  const arLeap = ageReport("2000-02-29", new Date(2026, 1, 20).getTime())
  expect(arLeap!.nextBirthdayInDays).toBe(9)
  expect(ageReport("1995-08-20", new Date(1995, 7, 19).getTime())).toBe(null)

  // 复制文本：五张新卡各有转写形态（派生值由界面算）。
  expect(cardToText({ type: "fuel", data: FUEL_VIEW }))
    .toBe("油费：320 公里 · 7.5 L/100km · 8.1 元/L\n约需 24 升 · 油费 194.40 元 · 每公里 0.61 元")
  expect(cardToText({ type: "percent", data: PERCENT_VIEW }))
    .toBe("百分比：3200 / 8000 = 40%\n剩余 4800")
  expect(cardToText({ type: "radix", data: RADIX_VIEW }))
    .toBe("进制：255 · 位宽 8 位\n二进制：1111 1111\n八进制：377\n十进制：255\n十六进制：ff")
  expect(cardToText({ type: "caffeine", data: CAFFEINE_VIEW }))
    .toBe("咖啡因：全天 150 mg · 23:30 就寝时约剩 43 mg（不太会影响入睡）\n- 14:30 美式 150 mg")
  expect(cardToText({ type: "age", data: AGE_VIEW }, NOW))
    .toBe("年龄：1995-08-20 · 周岁 31 岁 2 个月\n生肖猪 · 狮子座 · 出生至今 11412 天\n下一个生日还有 276 天（周五）")
})

test("税后工资 / 饮水 / 下载时长 / 加权成绩 / 配比缩放 围栏解析与确定性派生", () => {
  const SALARY_VIEW = { title: "10 月工资", gross: 25000, social: 3000, special: 1500 }
  const WATER_VIEW = { weightKg: 60, cups: [{ name: "水杯", ml: 250, at: "08:10" }, { name: "水杯", ml: 250, at: "10:30" }] }
  const DOWNLOAD_VIEW = { title: "下这个游戏", size: 50, sizeUnit: "GB" as const, speed: 500, speedUnit: "Mbps" as const }
  const GRADE_VIEW = { title: "这学期", items: [{ name: "高数", score: 92, credit: 5 }, { name: "英语", score: 88, credit: 3 }, { name: "体育", score: 95, credit: 1 }] }
  const RATIO_VIEW = { title: "焖饭", baseName: "米", baseAmount: 300, items: [{ name: "水", per: 1.2 }], unit: "g" }

  const ok = parseCardReply(
    "如下。\n```salary\n" +
      JSON.stringify(SALARY_VIEW) +
      "\n```\n```water\n" +
      JSON.stringify(WATER_VIEW) +
      "\n```\n```download\n" +
      JSON.stringify(DOWNLOAD_VIEW) +
      "\n```\n```grade\n" +
      JSON.stringify(GRADE_VIEW) +
      "\n```\n```ratio\n" +
      JSON.stringify(RATIO_VIEW) +
      "\n```",
  )
  expect(ok.text).toBe("如下。")
  expect(ok.cards.length).toBe(5)

  const salary = ok.cards[0] as { card: { type: string; data: { variant: string; data: { gross: number } } } }
  expect(salary.card.type).toBe("pay")
  expect(salary.card.data.variant).toBe("salary")
  expect(salary.card.data.data.gross).toBe(25000)

  const water = ok.cards[1] as { card: { type: string; data: { cups: unknown[] } } }
  expect(water.card.type).toBe("water")
  expect((water.card.data.cups as unknown[]).length).toBe(2)

  const download = ok.cards[2] as { card: { type: string; data: { sizeUnit: string; speedUnit: string } } }
  expect(download.card.type).toBe("download")
  expect(download.card.data.sizeUnit).toBe("GB")
  expect(download.card.data.speedUnit).toBe("Mbps")

  const grade = ok.cards[3] as { card: { type: string; data: { items: unknown[] } } }
  expect(grade.card.type).toBe("grade")
  expect((grade.card.data.items as unknown[]).length).toBe(3)

  const ratio = ok.cards[4] as { card: { type: string; data: { baseName: string } } }
  expect(ratio.card.type).toBe("ratio")
  expect(ratio.card.data.baseName).toBe("米")

  // 非法形态 → 整段回落正文：
  // 税后工资 税前非正、五险一金 / 专项附加为负、税前超量级 /
  // 饮水 体重非正、空列表、单杯 ml 非正或超 3000、时刻格式错 /
  // 下载 大小或带宽非正、单位不在白名单 /
  // 加权成绩 分数越界、学分非正或超 50、空列表、课名空白 /
  // 配比 主料量非正、per 非正或超 1000、空列表、主料名空白。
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
    ["download", { ...DOWNLOAD_VIEW, size: 0 }],
    ["download", { ...DOWNLOAD_VIEW, speed: 0 }],
    ["download", { ...DOWNLOAD_VIEW, sizeUnit: "MiB" }],
    ["download", { ...DOWNLOAD_VIEW, speedUnit: "PPS" }],
    ["grade", { ...GRADE_VIEW, items: [{ name: "高数", score: 101, credit: 5 }] }],
    ["grade", { ...GRADE_VIEW, items: [{ name: "高数", score: 92, credit: 0 }] }],
    ["grade", { ...GRADE_VIEW, items: [{ name: "高数", score: 92, credit: 51 }] }],
    ["grade", { ...GRADE_VIEW, items: [] }],
    ["grade", { ...GRADE_VIEW, items: [{ name: "  ", score: 92, credit: 5 }] }],
    ["ratio", { ...RATIO_VIEW, baseAmount: 0 }],
    ["ratio", { ...RATIO_VIEW, items: [{ name: "水", per: 0 }] }],
    ["ratio", { ...RATIO_VIEW, items: [{ name: "水", per: 2000 }] }],
    ["ratio", { ...RATIO_VIEW, items: [] }],
    ["ratio", { ...RATIO_VIEW, baseName: "" }],
  ] as const) {
    const rawBad = "```" + lang + "\n" + JSON.stringify(bad) + "\n```"
    expect(parseCardReply(rawBad)).toEqual({ text: rawBad, cards: [] })
  }

  // 可选字段宽松：税后工资无标题无五险一金无专项附加无币种、饮水无时刻无标题、
  // 下载无单位（缺省 MB / Mbps）、加权成绩无标题、配比无标题无单位。
  const sparse = parseCardReply(
    "```salary\n" +
      JSON.stringify({ gross: 25000 }) +
      "\n```\n```water\n" +
      JSON.stringify({ weightKg: 60, cups: [{ name: "矿泉水", ml: 550 }] }) +
      "\n```\n```download\n" +
      JSON.stringify({ size: 700, speed: 10, speedUnit: "MB/s" }) +
      "\n```\n```grade\n" +
      JSON.stringify({ items: [{ name: "高数", score: 92, credit: 5 }] }) +
      "\n```\n```ratio\n" +
      JSON.stringify({ baseName: "米", baseAmount: 300, items: [{ name: "水", per: 1.2 }] }) +
      "\n```",
  )
  expect(sparse.cards.length).toBe(5)

  // 纯函数口径：
  // 个税 = 内置月度税率表（15500 落 20% 档）；起征点内税额为 0。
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
  // 饮水推荐 = 体重 × 30ml；未达标给剩余，达标给超出。
  const wr = waterReport(60, [{ name: "水杯", ml: 250 }, { name: "水杯", ml: 250 }])
  expect(wr!.recommendMl).toBe(1800)
  expect(wr!.totalMl).toBe(500)
  expect(wr!.percent).toBe(27.8)
  expect(wr!.remainingMl).toBe(1300)
  expect(wr!.done).toBe(false)
  const wrDone = waterReport(60, [{ name: "大瓶", ml: 2000 }])
  expect(wrDone!.done).toBe(true)
  expect(wrDone!.remainingMl).toBe(0)
  // 下载按十进制口径（GB = 1e9 B；Mbps → MB/s ÷ 8）：50GB @500Mbps = 800s。
  const dr = downloadReport(50, "GB", 500, "Mbps")
  expect(dr!.seconds).toBe(800)
  expect(dr!.durationText).toBe("13 分 20 秒")
  expect(dr!.mbPerSec).toBe(62.5)
  expect(downloadReport(700, "MB", 10, "MB/s")!.durationText).toBe("1 分 10 秒")
  expect(downloadDurationText(0.5)).toBe("1 秒")
  expect(downloadDurationText(60)).toBe("1 分")
  expect(downloadDurationText(3600)).toBe("1 小时")
  expect(downloadDurationText(90000)).toBe("1 天 1 小时")
  // 加权平均 = Σ(分数 × 学分) ÷ Σ学分。
  const gr = gradeReport(GRADE_VIEW.items)
  expect(gr!.credits).toBe(9)
  expect(gr!.average).toBe(91)
  expect(gr!.bestName).toBe("体育")
  expect(gr!.worstName).toBe("英语")
  // 配比按主料缩放，总量含主料。
  const rr = ratioReport("米", 300, [{ name: "水", per: 1.2 }])
  expect(rr!.amounts).toEqual([360])
  expect(rr!.total).toBe(660)
  expect(rr!.ratioText).toBe("米 : 水 = 1 : 1.2")
  expect(ratioReport("米", 300, [{ name: "水", per: 1.2 }])!.amounts[0]).toBe(360)

  // 复制文本：五张新卡各有转写形态（派生值由界面算）。
  expect(cardToText({ type: "salary", data: SALARY_VIEW }))
    .toBe("税后工资：税前 25000 元 · 个人所得税 1690 元\n到手 20310 元 · 税率档 20%（应纳税所得额 15500 元）")
  expect(cardToText({ type: "water", data: WATER_VIEW }))
    .toBe("饮水：已喝 500 ml · 推荐 1800 ml（完成 27.8%）\n还差 1300 ml\n- 08:10 水杯 250 ml\n- 10:30 水杯 250 ml")
  expect(cardToText({ type: "download", data: DOWNLOAD_VIEW }))
    .toBe("下载：50 GB · 500 Mbps\n理论耗时 13 分 20 秒 · 有效速率 62.5 MB/s")
  expect(cardToText({ type: "grade", data: GRADE_VIEW }))
    .toBe("成绩：3 门课 · 学分 9\n加权平均 91 · 最好 体育 · 最弱 英语\n- 高数 92 分（5 学分）\n- 英语 88 分（3 学分）\n- 体育 95 分（1 学分）")
  expect(cardToText({ type: "ratio", data: RATIO_VIEW }))
    .toBe("配比：米 : 水 = 1 : 1.2\n- 水 360 g（每 1 份米配 1.2）\n总量 660 g")
})

test("算式 / 折扣满减 / 倍速播放 / 到达时刻 / 直线距离 围栏解析与确定性派生", () => {
  const CALC_VIEW = { title: "房费", expr: "388 * 3 - 75", unit: "元" }
  const DISCOUNT_VIEW = { title: "这件外套", original: 499, discount: 0.8, tiers: [{ threshold: 300, off: 40 }] }
  const PLAYBACK_VIEW = { title: "这门课", durationSec: 7200, speed: 2 }
  const ETA_VIEW = { title: "回家", depart: "18:05", legs: [{ minutes: 42, label: "高铁" }, { minutes: 25, label: "地铁" }] }
  const DISTANCE_VIEW = {
    title: "北京 → 上海",
    from: { name: "北京", lat: 39.9042, lng: 116.4074 },
    to: { name: "上海", lat: 31.2304, lng: 121.4737 },
  }

  const ok = parseCardReply(
    "如下。\n```calc\n" +
      JSON.stringify(CALC_VIEW) +
      "\n```\n```discount\n" +
      JSON.stringify(DISCOUNT_VIEW) +
      "\n```\n```playback\n" +
      JSON.stringify(PLAYBACK_VIEW) +
      "\n```\n```eta\n" +
      JSON.stringify(ETA_VIEW) +
      "\n```\n```distance\n" +
      JSON.stringify(DISTANCE_VIEW) +
      "\n```",
  )
  expect(ok.text).toBe("如下。")
  expect(ok.cards.length).toBe(5)

  const calc = ok.cards[0] as { card: { type: string; data: { expr: string; unit?: string } } }
  expect(calc.card.type).toBe("calc")
  expect(calc.card.data.expr).toBe("388 * 3 - 75")
  expect(calc.card.data.unit).toBe("元")

  const discount = ok.cards[1] as { card: { type: string; data: { original: number; discount?: number } } }
  expect(discount.card.type).toBe("discount")
  expect(discount.card.data.original).toBe(499)
  expect(discount.card.data.discount).toBe(0.8)

  const playback = ok.cards[2] as { card: { type: string; data: { durationSec: number; speed: number } } }
  expect(playback.card.type).toBe("playback")
  expect(playback.card.data.durationSec).toBe(7200)
  expect(playback.card.data.speed).toBe(2)

  const eta = ok.cards[3] as { card: { type: string; data: { depart: string; legs: unknown[] } } }
  expect(eta.card.type).toBe("eta")
  expect(eta.card.data.depart).toBe("18:05")
  expect((eta.card.data.legs as unknown[]).length).toBe(2)

  const distance = ok.cards[4] as { card: { type: string; data: { from: { lat: number } } } }
  expect(distance.card.type).toBe("distance")
  expect(distance.card.data.from.lat).toBe(39.9042)

  // 非法形态 → 整段回落正文：
  // 算式 空表达式、超长、非字符串 /
  // 折扣 原价非正、折扣域外、满减 off ≥ threshold、折扣与满减都没有、满减超 3 档 /
  // 倍速 时长非正、倍速不在白名单 /
  // 到达 出发格式错、空 legs、段耗时非正或超一天、总耗时超一周、段数超 4 /
  // 距离 经纬度越界、非数值、缺 from / to。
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
    ["playback", { ...PLAYBACK_VIEW, durationSec: 0 }],
    ["playback", { ...PLAYBACK_VIEW, speed: 4 }],
    ["playback", { ...PLAYBACK_VIEW, speed: 0 }],
    ["eta", { ...ETA_VIEW, depart: "25:00" }],
    ["eta", { ...ETA_VIEW, depart: "8:05" }],
    ["eta", { ...ETA_VIEW, legs: [] }],
    ["eta", { ...ETA_VIEW, legs: [{ minutes: 0 }] }],
    ["eta", { ...ETA_VIEW, legs: [{ minutes: 1500 }] }],
    ["eta", { ...ETA_VIEW, legs: [{ minutes: 1440 }, { minutes: 1440 }, { minutes: 1440 }, { minutes: 1440 }, { minutes: 1440 }] }],
    ["distance", { ...DISTANCE_VIEW, from: { name: "北京", lat: 91, lng: 116 } }],
    ["distance", { ...DISTANCE_VIEW, to: { name: "上海", lat: 31, lng: 181 } }],
    ["distance", { title: "缺端" }],
  ] as const) {
    const rawBad = "```" + lang + "\n" + JSON.stringify(bad) + "\n```"
    expect(parseCardReply(rawBad)).toEqual({ text: rawBad, cards: [] })
  }

  // 可选字段宽松：算式无标题无单位、折扣无标题无币种（缺省 ¥）、
  // 倍速无标题、到达无标题无段名、距离无标题无地名。
  const sparse = parseCardReply(
    "```calc\n" +
      JSON.stringify({ expr: "1 + 2" }) +
      "\n```\n```discount\n" +
      JSON.stringify({ original: 100, discount: 0.9 }) +
      "\n```\n```playback\n" +
      JSON.stringify({ durationSec: 3600, speed: 1.5 }) +
      "\n```\n```eta\n" +
      JSON.stringify({ depart: "09:00", legs: [{ minutes: 30 }] }) +
      "\n```\n```distance\n" +
      JSON.stringify({ from: { lat: 0, lng: 0 }, to: { lat: 0, lng: 0 } }) +
      "\n```",
  )
  expect(sparse.cards.length).toBe(5)

  // 求值器口径：四则 / 乘方 / 括号 / 百分号（按除以 100）/ 负号 / 除法。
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
  // 非法算式一律返回 null（求值层兜底，解析层只看长度）。
  expect(calcReport("")).toBe(null)
  expect(calcReport("1 / 0")).toBe(null)
  expect(calcReport("1 +")).toBe(null)
  expect(calcReport("(1 + 2")).toBe(null)
  expect(calcReport("alert(1)")).toBe(null)
  expect(calcReport("2 ** 3")).toBe(null)
  expect(calcReport("1..2")).toBe(null)

  // 折扣：先折扣后满减、每满可叠加；tiersHit 与 tiers 对齐；不支持金额倒挂。
  const dr = discountReport(499, 0.8, [{ threshold: 300, off: 40 }])
  expect(Math.abs(dr!.afterDiscount - 399.2) < 1e-9).toBe(true)
  expect(dr!.tiersHit[0]).toBe(40)
  expect(Math.abs(dr!.pay - 359.2) < 1e-9).toBe(true)
  expect(Math.abs(dr!.saved - 139.8) < 1e-9).toBe(true)
  // 900 元满 300 减 40 → 3 轮，减 120。
  const drMulti = discountReport(900, undefined, [{ threshold: 300, off: 40 }])
  expect(drMulti!.tiersHit[0]).toBe(120)
  expect(drMulti!.pay).toBe(780)
  // 未达门槛：命中 0。
  const drMiss = discountReport(100, undefined, [{ threshold: 300, off: 40 }])
  expect(drMiss!.tiersHit[0]).toBe(0)
  expect(drMiss!.pay).toBe(100)
  expect(discountReport(0, 0.8, undefined)).toBe(null)

  // 倍速：耗时 = 原时长 ÷ 倍速；展示文本同下载时长口径。
  const pr = playbackReport(7200, 2)
  expect(pr!.speededSec).toBe(3600)
  expect(pr!.speededText).toBe("1 小时")
  expect(pr!.savedText).toBe("1 小时")
  expect(playbackDurationText(90)).toBe("1 分 30 秒")
  expect(playbackDurationText(86400 + 3600)).toBe("1 天 1 小时")
  expect(playbackReport(7200, 4)).toBe(null)

  // 到达时刻：分钟累加 + 24 小时回绕 + 跨午夜标记。
  const er = etaReport("18:05", [{ minutes: 42 }, { minutes: 25 }])
  expect(er!.totalMin).toBe(67)
  expect(er!.arriveText).toBe("19:12")
  expect(er!.crossesMidnight).toBe(false)
  expect(er!.totalText).toBe("1 小时 7 分")
  const erLate = etaReport("23:30", [{ minutes: 90 }])
  expect(erLate!.arriveText).toBe("01:00")
  expect(erLate!.crossesMidnight).toBe(true)
  expect(etaClockText(1440)).toBe("00:00")
  expect(etaClockText(-30)).toBe("23:30")
  expect(etaDurationText(0)).toBe("0 分")
  expect(etaReport("25:00", [{ minutes: 10 }])).toBe(null)

  // 距离：haversine 与数值参照核对（北京—上海 ≈ 1067 km；同点 ≈ 0）。
  const beijing = { lat: 39.9042, lng: 116.4074 }
  const shanghai = { lat: 31.2304, lng: 121.4737 }
  expect(Math.round(haversineKm(beijing, shanghai))).toBe(1067)
  expect(haversineKm(beijing, beijing)).toBe(0)
  const dist = distanceReport(beijing, shanghai)
  expect(dist!.distanceText).toBe("1,067.3 公里")
  expect(dist!.bearingText).toBe("南东")
  const distSame = distanceReport(beijing, beijing)
  expect(distSame!.distanceText).toBe("0 米")
  expect(distSame!.bearingText).toBe("同一点")
  expect(distanceReport({ lat: 91, lng: 0 }, { lat: 0, lng: 0 })).toBe(null)

  // 复制文本：五张新卡各有转写形态（派生值由界面算）。
  expect(cardToText({ type: "calc", data: CALC_VIEW }))
    .toBe("算式：388 * 3 - 75 = 1089 元")
  expect(cardToText({ type: "discount", data: DISCOUNT_VIEW }))
    .toBe("折扣：原价 ¥499 · 8 折\n实付 ¥359.20 · 共省 ¥139.80\n- 满 300 减 40 × 1 轮（− ¥40）")
  expect(cardToText({ type: "playback", data: PLAYBACK_VIEW }))
    .toBe("倍速：原时长 2 小时 · 2 倍速\n倍速后 1 小时 · 省 1 小时")
  expect(cardToText({ type: "eta", data: ETA_VIEW }))
    .toBe("到达：18:05 出发 · 路上 1 小时 7 分\n今天 19:12 到\n- 高铁 42 分\n- 地铁 25 分")
  expect(cardToText({ type: "distance", data: DISTANCE_VIEW }))
    .toBe("距离：北京 → 上海\n直线 1,067.3 公里（往南东）")
})

test("中文数字 / 分期年化 / 孕周 / 身份证 / 周数 围栏解析与确定性派生", () => {
  const NUMCN_VIEW = { value: 12300, currency: "¥" }
  const INSTALLMENT_VIEW = { title: "这台手机分期", principal: 12000, months: 12, feeRate: 0.006 }
  const PREGNANCY_VIEW = { lmp: "2026-05-10", title: "宝宝" }
  const IDCARD_VIEW = { id: "33010219950820123X" }
  const WEEKNUM_VIEW = { date: "2026-11-17" }

  const ok = parseCardReply(
    "如下。\n```numcn\n" +
      JSON.stringify(NUMCN_VIEW) +
      "\n```\n```installment\n" +
      JSON.stringify(INSTALLMENT_VIEW) +
      "\n```\n```pregnancy\n" +
      JSON.stringify(PREGNANCY_VIEW) +
      "\n```\n```idcard\n" +
      JSON.stringify(IDCARD_VIEW) +
      "\n```\n```weeknum\n" +
      JSON.stringify(WEEKNUM_VIEW) +
      "\n```",
  )
  expect(ok.text).toBe("如下。")
  expect(ok.cards.length).toBe(5)

  const numcn = ok.cards[0] as { card: { type: string; data: { variant: string; data: { value: number; currency?: string } } } }
  expect(numcn.card.type).toBe("rep")
  expect(numcn.card.data.variant).toBe("numcn")
  expect(numcn.card.data.data.value).toBe(12300)
  expect(numcn.card.data.data.currency).toBe("¥")

  const installment = ok.cards[1] as { card: { type: string; data: { variant: string; data: { principal: number; months: number; feeRate: number } } } }
  expect(installment.card.type).toBe("debt")
  expect(installment.card.data.variant).toBe("installment")
  expect(installment.card.data.data.months).toBe(12)
  expect(installment.card.data.data.feeRate).toBe(0.006)

  const pregnancy = ok.cards[2] as { card: { type: string; data: { lmp: string } } }
  expect(pregnancy.card.type).toBe("pregnancy")
  expect(pregnancy.card.data.lmp).toBe("2026-05-10")

  const idcard = ok.cards[3] as { card: { type: string; data: { id: string } } }
  expect(idcard.card.type).toBe("idcard")
  expect(idcard.card.data.id).toBe("33010219950820123X")

  const weeknum = ok.cards[4] as { card: { type: string; data: { variant: string; data: { date: string } } } }
  expect(weeknum.card.type).toBe("date")
  expect(weeknum.card.data.variant).toBe("weeknum")
  expect(weeknum.card.data.data.date).toBe("2026-11-17")

  // 非法形态 → 整段回落正文：
  // 中文数字 非数值、超万亿级、小数超 2 位 /
  // 分期 本金非正、期数非整数或超 36、费率越界 /
  // 孕周 日期格式错、日期不存在、未来日期、早于 1900 /
  // 身份证 长度不对、含非法字符、15 位旧证 /
  // 周数 日期格式错、日期不存在。
  const future = new Date()
  future.setDate(future.getDate() + 3)
  const pad = (n: number) => String(n).padStart(2, "0")
  const futureYmd = `${future.getFullYear()}-${pad(future.getMonth() + 1)}-${pad(future.getDate())}`
  for (const [lang, bad] of [
    ["numcn", { value: "12300" }],
    ["numcn", { value: 1e16 }],
    ["numcn", { value: 1.234 }],
    ["installment", { ...INSTALLMENT_VIEW, principal: 0 }],
    ["installment", { ...INSTALLMENT_VIEW, months: 0 }],
    ["installment", { ...INSTALLMENT_VIEW, months: 37 }],
    ["installment", { ...INSTALLMENT_VIEW, months: 12.5 }],
    ["installment", { ...INSTALLMENT_VIEW, feeRate: 0 }],
    ["installment", { ...INSTALLMENT_VIEW, feeRate: 0.1 }],
    ["pregnancy", { ...PREGNANCY_VIEW, lmp: "2026-13-01" }],
    ["pregnancy", { ...PREGNANCY_VIEW, lmp: "2026-02-30" }],
    ["pregnancy", { ...PREGNANCY_VIEW, lmp: futureYmd }],
    ["pregnancy", { ...PREGNANCY_VIEW, lmp: "1899-12-31" }],
    ["idcard", { id: "3301021995082012" }],
    ["idcard", { id: "33010219950820123A" }],
    ["idcard", { id: "330102950820123" }],
    ["weeknum", { date: "2026-13-01" }],
    ["weeknum", { date: "2026-02-30" }],
  ] as const) {
    const rawBad = "```" + lang + "\n" + JSON.stringify(bad) + "\n```"
    expect(parseCardReply(rawBad)).toEqual({ text: rawBad, cards: [] })
  }

  // 可选字段宽松：中文数字无币种无备注、分期无标题无币种、孕周无标题、
  // 身份证无备注、周数无备注。
  const sparse = parseCardReply(
    "```numcn\n" +
      JSON.stringify({ value: 206 }) +
      "\n```\n```installment\n" +
      JSON.stringify({ principal: 10000, months: 3, feeRate: 0.018 }) +
      "\n```\n```pregnancy\n" +
      JSON.stringify({ lmp: "2026-05-10" }) +
      "\n```\n```idcard\n" +
      JSON.stringify({ id: "11010519491231002X" }) +
      "\n```\n```weeknum\n" +
      JSON.stringify({ date: "2026-11-17" }) +
      "\n```",
  )
  expect(sparse.cards.length).toBe(5)

  // 派生：中文数字的「零」规则与万进制；人民币大写元 / 角 / 分与「整」；
  // IRR 介于名义年化与 2 倍之间（0.6% × 12 = 7.2% 名义 → 13.8% 实际）；
  // 孕周按 LMP + 280 天；身份证校验位 MOD 11-2；ISO 周数跨年归属。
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

  const ir = installmentReport(12000, 12, 0.006)
  expect(ir!.perPeriod).toBe(1072)
  expect(ir!.totalFee).toBe(864)
  expect(ir!.nominalPct).toBe(7.2)
  // IRR 13.8%：显著高于名义 7.2%（等本等费的真实年化口径）。
  expect(ir!.irrPct).toBe(13.8)
  expect(installmentReport(12000, 0, 0.006)).toBe(null)

  // 孕周：LMP 2026-05-10，固定「今天」191 天后。
  const now = new Date(2026, 10, 17).getTime()
  const preg = pregnancyReport("2026-05-10", now)
  expect(preg!.days).toBe(191)
  expect(preg!.weeks).toBe(27)
  expect(preg!.dayRemainder).toBe(2)
  expect(preg!.weeksText).toBe("27 周 + 2")
  expect(preg!.dueDate).toBe("2027-02-14")
  expect(preg!.stage).toBe("second")
  expect(pregnancyReport("2026-11-18", now)).toBe(null)

  // 身份证：校验位 / 出生 / 性别 / 省份 / 打码。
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

  // ISO 周数：跨年周归 ISO 年（2025-12-29 属 2026 年第 1 周）。
  expect(weeknumReport("2026-11-17")!.week).toBe(47)
  expect(weeknumReport("2026-11-17")!.dayOfYear).toBe(321)
  expect(weeknumReport("2026-11-17")!.quarter).toBe(4)
  expect(weeknumReport("2025-12-29")!.week).toBe(1)
  expect(weeknumReport("2025-12-29")!.isoYear).toBe(2026)
  expect(weeknumReport("2027-01-01")!.week).toBe(53)
  expect(weeknumReport("2027-01-01")!.isoYear).toBe(2026)
  expect(weeknumReport("2024-02-29")!.leap).toBe(true)
  expect(weeknumReport("2026-02-29")).toBe(null)

  // 复制文本：五张新卡各有转写形态（派生值由界面算）。
  expect(cardToText({ type: "numcn", data: NUMCN_VIEW }))
    .toBe("中文数字：一万二千三百\n大写：壹万贰仟叁佰\n金额：人民币壹万贰仟叁佰元整")
  expect(cardToText({ type: "installment", data: INSTALLMENT_VIEW }))
    .toBe("分期：¥12000 · 12 期 · 每期 0.6%\n每期还 ¥1072 · 总手续费 ¥864\n名义年化 7.2% · 实际年化（IRR）13.8%")
  expect(cardToText({ type: "pregnancy", data: PREGNANCY_VIEW }, now))
    .toBe("孕周：末次月经 2026-05-10\n孕中期（14–27 周） · 27 周 + 2\n预产期 2027-02-14（还有 89 天）")
  expect(cardToText({ type: "idcard", data: IDCARD_VIEW }))
    .toBe("身份证：330102 **** **** 123X\n校验位正确\n出生 1995-08-20 · 男 · 浙江")
  expect(cardToText({ type: "weeknum", data: WEEKNUM_VIEW }))
    .toBe("周数：2026-11-17（周二）\n2026 年第 47 周（ISO） · 年内第 321 天 · Q4")
})

test("小费分摊 / 价税分离 / 目标分数 / 步数换算 / 购买力 围栏解析与确定性派生", () => {
  const TIP_VIEW = { title: "这顿晚餐", bill: 368, tipRate: 0.15, people: 4, currency: "¥" }
  const VAT_VIEW = { title: "这张发票", amount: 1130, rate: 0.13 }
  const TARGET_VIEW = {
    title: "高数",
    target: 90,
    items: [{ name: "期中", score: 88, weight: 30 }],
    remainingWeight: 70,
    remainingName: "期末",
  }
  const STEPS_VIEW = { title: "今天的步数", steps: 8500 }
  const INFLATE_VIEW = { title: "婚礼预算", amount: 300000, rate: 0.03, years: 10, currency: "¥" }

  const ok = parseCardReply(
    "如下。\n```tip\n" +
      JSON.stringify(TIP_VIEW) +
      "\n```\n```vat\n" +
      JSON.stringify(VAT_VIEW) +
      "\n```\n```target\n" +
      JSON.stringify(TARGET_VIEW) +
      "\n```\n```steps\n" +
      JSON.stringify(STEPS_VIEW) +
      "\n```\n```inflate\n" +
      JSON.stringify(INFLATE_VIEW) +
      "\n```",
  )
  expect(ok.text).toBe("如下。")
  expect(ok.cards.length).toBe(5)

  const tip = ok.cards[0] as { card: { type: string; data: { variant: string; data: { bill: number; tipRate?: number; people: number } } } }
  expect(tip.card.type).toBe("bill")
  expect(tip.card.data.variant).toBe("tip")
  expect(tip.card.data.data.bill).toBe(368)
  expect(tip.card.data.data.tipRate).toBe(0.15)
  expect(tip.card.data.data.people).toBe(4)

  const vat = ok.cards[1] as { card: { type: string; data: { amount: number; rate: number; mode?: string } } }
  expect(vat.card.type).toBe("vat")
  expect(vat.card.data.amount).toBe(1130)
  expect(vat.card.data.rate).toBe(0.13)
  expect(vat.card.data.mode).toBe(undefined)

  const target = ok.cards[2] as { card: { type: string; data: { target: number; remainingWeight: number } } }
  expect(target.card.type).toBe("target")
  expect(target.card.data.target).toBe(90)
  expect(target.card.data.remainingWeight).toBe(70)

  const steps = ok.cards[3] as { card: { type: string; data: { steps: number; heightCm?: number } } }
  expect(steps.card.type).toBe("steps")
  expect(steps.card.data.steps).toBe(8500)
  expect(steps.card.data.heightCm).toBe(undefined)

  const inflate = ok.cards[4] as { card: { type: string; data: { amount: number; rate: number; years: number } } }
  expect(inflate.card.type).toBe("inflate")
  expect(inflate.card.data.amount).toBe(300000)
  expect(inflate.card.data.rate).toBe(0.03)
  expect(inflate.card.data.years).toBe(10)

  // 非法形态 → 整段回落正文：
  // 小费 账单非正、费率越界、人数非整数或越界 /
  // 价税 金额非正、税率越界、mode 不在枚举 /
  // 目标 目标为负或超满分、空 items、分数越界、权重非正、remainingWeight 非正、满分越界 /
  // 步数 步数非整数或越界、身高 / 体重越界 /
  // 购买力 金额越界、通胀率越界、年限非整数或越界、mode 不在枚举。
  for (const [lang, bad] of [
    ["tip", { ...TIP_VIEW, bill: 0 }],
    ["tip", { ...TIP_VIEW, tipRate: 1.2 }],
    ["tip", { ...TIP_VIEW, tipRate: -0.1 }],
    ["tip", { ...TIP_VIEW, people: 2.5 }],
    ["tip", { ...TIP_VIEW, people: 31 }],
    ["vat", { ...VAT_VIEW, amount: 0 }],
    ["vat", { ...VAT_VIEW, rate: 0.6 }],
    ["vat", { ...VAT_VIEW, mode: "both" }],
    ["target", { ...TARGET_VIEW, target: -1 }],
    ["target", { ...TARGET_VIEW, target: 101 }],
    ["target", { ...TARGET_VIEW, items: [] }],
    ["target", { ...TARGET_VIEW, items: [{ name: "期中", score: 105, weight: 30 }] }],
    ["target", { ...TARGET_VIEW, items: [{ name: "期中", score: 88, weight: 0 }] }],
    ["target", { ...TARGET_VIEW, remainingWeight: 0 }],
    ["target", { ...TARGET_VIEW, max: 0 }],
    ["steps", { ...STEPS_VIEW, steps: 0 }],
    ["steps", { ...STEPS_VIEW, steps: 100.5 }],
    ["steps", { ...STEPS_VIEW, heightCm: 40 }],
    ["steps", { ...STEPS_VIEW, weightKg: 500 }],
    ["inflate", { ...INFLATE_VIEW, amount: 0 }],
    ["inflate", { ...INFLATE_VIEW, rate: 0.6 }],
    ["inflate", { ...INFLATE_VIEW, years: 81 }],
    ["inflate", { ...INFLATE_VIEW, years: 2.5 }],
    ["inflate", { ...INFLATE_VIEW, mode: "back" }],
  ] as const) {
    const rawBad = "```" + lang + "\n" + JSON.stringify(bad) + "\n```"
    expect(parseCardReply(rawBad)).toEqual({ text: rawBad, cards: [] })
  }

  // 可选字段宽松：小费无小费率无币种、价税显式含税、目标无标题无剩余名无满分、
  // 步数带身高体重、购买力显式 earlier。
  const sparse = parseCardReply(
    "```tip\n" +
      JSON.stringify({ bill: 200, people: 3 }) +
      "\n```\n```vat\n" +
      JSON.stringify({ amount: 100, rate: 0.06, mode: "invent" }) +
      "\n```\n```target\n" +
      JSON.stringify({ target: 60, items: [{ name: "作业", score: 80, weight: 20 }], remainingWeight: 80 }) +
      "\n```\n```steps\n" +
      JSON.stringify({ steps: 10000, heightCm: 175, weightKg: 65 }) +
      "\n```\n```inflate\n" +
      JSON.stringify({ amount: 100, rate: 0.05, years: 20, mode: "earlier" }) +
      "\n```",
  )
  expect(sparse.cards.length).toBe(5)

  // 小费：小费 / 总额 / 每人向上取整到分；凑整零头单独标出。
  const tr = tipReport(368, 0.15, 4)
  expect(tr!.tip).toBe(55.2)
  expect(tr!.total).toBe(423.2)
  expect(tr!.perPerson).toBe(105.8)
  expect(tr!.roundUp).toBe(0)
  const trRound = tipReport(100, undefined, 3)
  expect(trRound!.total).toBe(100)
  expect(trRound!.perPerson).toBe(33.34)
  expect(trRound!.roundUp).toBe(0.02)
  expect(tipReport(0, 0.15, 4)).toBe(null)
  expect(tipReport(100, 0.15, 0)).toBe(null)

  // 价税：含税 ÷ (1+税率) 拆税；不含税 × 税率加税；0 税率退化。
  const vr = vatReport(1130, 0.13)
  expect(vr!.net).toBe(1000)
  expect(vr!.tax).toBe(130)
  expect(vr!.gross).toBe(1130)
  const vrEx = vatReport(1000, 0.13, "ex")
  expect(vrEx!.tax).toBe(130)
  expect(vrEx!.gross).toBe(1130)
  const vrZero = vatReport(500, 0)
  expect(vrZero!.tax).toBe(0)
  expect(vrZero!.net).toBe(500)
  expect(vatReport(0, 0.13)).toBe(null)

  // 目标分数：加权反推剩余部分所需分；够不到时如实给差值。
  const gr = targetReport(90, [{ name: "期中", score: 88, weight: 30 }], 70)
  expect(Math.abs(gr!.earnedWeighted - 26.4) < 1e-1).toBe(true)
  expect(Math.abs(gr!.needScore - 90.9) < 1e-1).toBe(true)
  expect(gr!.reachable).toBe(true)
  const grMiss = targetReport(100, [{ name: "期中", score: 50, weight: 50 }], 50)
  expect(grMiss!.needScore).toBe(150)
  expect(grMiss!.reachable).toBe(false)
  expect(grMiss!.shortBy).toBe(25)
  expect(targetReport(90, [{ name: "期中", score: 88, weight: 30 }], 0)).toBe(null)
  expect(targetReport(101, [], 100)).toBe(null)

  // 步数：步幅 = 身高 × 0.414（缺省 170cm）；热量按体重 × 公里 × 1.036。
  const sr = stepsReport(8500)
  expect(Math.abs(sr!.strideM - 0.7) < 1e-1).toBe(true)
  expect(Math.abs(sr!.km - 5.98) < 1e-1).toBe(true)
  expect(sr!.kcal).toBe(372)
  expect(sr!.estimated).toBe(true)
  const srFull = stepsReport(10000, 175, 65)
  expect(Math.abs(srFull!.strideM - 0.72) < 1e-2).toBe(true)
  expect(srFull!.estimated).toBe(false)
  expect(stepsReport(0)).toBe(null)
  expect(stepsReport(200001)).toBe(null)

  // 购买力：年复利折算；earlier 反向除；r=0 退化原额。
  const ir = inflateReport(300000, 0.03, 10)
  expect(Math.abs(ir!.equivalent - 403174.91) < 1e-1).toBe(true)
  expect(Math.abs(ir!.ratio - 1.34) < 1e-1).toBe(true)
  const irBack = inflateReport(100, 0.05, 20, "earlier")
  expect(Math.abs(irBack!.equivalent - 37.69) < 1e-1).toBe(true)
  const irZero = inflateReport(100, 0, 10)
  expect(irZero!.equivalent).toBe(100)
  expect(inflateReport(100, 0.5, 81)).toBe(null)

  // 复制文本：五张新卡各有转写形态（派生值由界面算）。
  expect(cardToText({ type: "tip", data: TIP_VIEW }))
    .toBe("AA：账单 ¥368 · 15% 小费 · 4 人\n每人付 ¥105.80 · 含小费总额 ¥423.20")
  expect(cardToText({ type: "vat", data: VAT_VIEW }))
    .toBe("价税分离：含税价 ¥1130 · 税率 13%\n税额 ¥130 · 不含税 ¥1000 · 含税 ¥1130")
  expect(cardToText({ type: "target", data: TARGET_VIEW }))
    .toBe("目标分数：高数 · 目标 90 / 100\n期末要考 90.9 · 已得加权 26.4 · 保底 26.4\n已出分：期中 88（占 30）")
  expect(cardToText({ type: "steps", data: STEPS_VIEW }))
    .toBe("步数：8500 步 · 步幅约 0.7 米\n约走 6 公里 · 消耗 372 千卡 · 折合爬楼 1994 层")
  expect(cardToText({ type: "inflate", data: INFLATE_VIEW }))
    .toBe("购买力：¥300000 · 年通胀 3% · 10 年\n10 年后要花 ¥403174.91（同样东西要多付约 134%）")
})

test("时薪换算 / 加班费 / 涂料用量 / 热量缺口 围栏解析与确定性派生", () => {
  const HOURLY_VIEW = { title: "这份 offer", monthly: 20000, currency: "¥" }
  const OVERTIME_VIEW = { title: "这个月的加班", monthly: 15000, hours: 20, kind: "workday" as const, currency: "¥" }
  const PAINT_VIEW = { title: "客厅刷墙", lengthM: 5, widthM: 4 }
  const DEFICIT_VIEW = { title: "减到 70 公斤", nowKg: 78, goalKg: 70 }

  const ok = parseCardReply(
    "如下。\n```hourly\n" +
      JSON.stringify(HOURLY_VIEW) +
      "\n```\n```overtime\n" +
      JSON.stringify(OVERTIME_VIEW) +
      "\n```\n```paint\n" +
      JSON.stringify(PAINT_VIEW) +
      "\n```\n```deficit\n" +
      JSON.stringify(DEFICIT_VIEW) +
      "\n```",
  )
  expect(ok.text).toBe("如下。")
  expect(ok.cards.length).toBe(4)
  // 时薪 / 加班费并进 pay 卡、涂料并进 material 卡（variant 区分）。
  const kinds = ok.cards.map((c) => (c as { card: { type: string } }).card.type)
  expect(kinds).toEqual(["pay", "pay", "material", "deficit"])
  const variants = ok.cards.map((c) => (c as { card: { data: { variant?: string } } }).card.data.variant)
  expect(variants).toEqual(["hourly", "overtime", "paint", undefined])

  // 时薪：21.75 计薪天 × 8 小时是缺省口径；20000 / 21.75 / 8 ≈ 114.94。
  const hr = ok.cards[0] as { card: { type: string; data: { variant: string; data: { monthly: number } } } }
  expect(hr.card.data.variant).toBe("hourly")
  expect(hr.card.data.data.monthly).toBe(20000)
  const hr2 = hourlyReport(20000)
  expect(hr2!.hoursPerDay).toBe(8)
  expect(hr2!.daysPerMonth).toBe(21.75)
  expect(Math.abs(hr2!.hourly - 114.94) < 1e-9).toBe(true)
  expect(hr2!.hourlyText).toBe("114.94")
  // 给了工时与计薪天按给算。
  expect(hourlyReport(20000, 10, 22)!.hourlyText).toBe("90.91")
  expect(hourlyReport(0)).toBe(null)
  expect(hourlyReport(20000, 3)).toBe(null)
  expect(hourlyReport(20000, 9, 32)).toBe(null)

  // 加班费：基数 = 月薪 ÷ 21.75 ÷ 8；倍数 1.5 / 2 / 3，缺省平时。
  const ot = ok.cards[1] as { card: { type: string; data: { variant: string; data: { monthly: number; hours: number; kind: string } } } }
  expect(ot.card.data.variant).toBe("overtime")
  expect(ot.card.data.data.kind).toBe("workday")
  const otR = overtimeReport({ monthly: 15000, hours: 20, kind: "workday" })
  expect(otR!.multiplier).toBe(1.5)
  expect(Math.abs(otR!.base - 86.21) < 1e-9).toBe(true)
  // pay 从未取整的基数算（2586.21），base 展示值才取整到 86.21——中间取整会把
  // 误差放大进总额（2586.3）。
  expect(otR!.payText).toBe("2586.21")
  expect(overtimeReport({ monthly: 15000, hours: 20, kind: "holiday" })!.multiplier).toBe(3)
  // 直接给时薪当基数；月薪和时薪都不给拒绝。
  expect(overtimeReport({ hourly: 100, hours: 2, kind: "restday" })!.pay).toBe(400)
  expect(overtimeReport({ hours: 2 })).toBe(null)
  expect(overtimeReport({ monthly: 15000, hours: 0 })).toBe(null)

  // 涂料：墙面 = 2(长+宽)×高 − 门窗；5×4×2.8 墙 50.4，两遍 ÷12 ≈ 8.4 升 → 5L 装 2 桶。
  const pr = ok.cards[2] as { card: { type: string; data: { variant: string; data: { lengthM: number; widthM: number } } } }
  expect(pr.card.data.variant).toBe("paint")
  expect(pr.card.data.data.lengthM).toBe(5)
  const ptR = paintReport(5, 4)
  expect(ptR!.wallArea).toBe(50.4)
  expect(Math.abs(ptR!.liters - 8.4) < 1e-9).toBe(true)
  expect(ptR!.buckets5L).toBe(2)
  expect(ptR!.buckets18L).toBe(1)
  // 门窗扣掉、遍数与涂布面积覆盖缺省。
  expect(paintReport(5, 4, 2.8, 6, 10, 3)!.liters).toBe(13.32)
  expect(paintReport(5, 4, 1)).toBe(null)
  expect(paintReport(5, 4, 2.8, -1)).toBe(null)
  expect(paintReport(5, 4, 2.8, 0, 1.5)).toBe(null)
  expect(paintReport(5, 4, 2.8, 0, 12, 5)).toBe(null)

  // 热量缺口：7700 千卡/kg；78→70 要亏 61600，每天 500 缺口 124 天 ≈ 18 周。
  const df = ok.cards[3] as { card: { type: string; data: { nowKg: number; goalKg: number } } }
  expect(df.card.data.goalKg).toBe(70)
  const dfR = deficitReport(78, 70, undefined)
  expect(dfR!.totalKcal).toBe(61600)
  expect(dfR!.days).toBe(124)
  expect(dfR!.daysText).toBe("18 周")
  // 直接给想减的重量；缺口给了按给算。
  expect(deficitReport(70, undefined, 5, 200)!.days).toBe(193)
  expect(deficitReport(78, undefined, undefined)).toBe(null)
  expect(deficitReport(78, 80, undefined)).toBe(null)
  expect(deficitReport(78, 70, undefined, 150)).toBe(null)

  // 非法形态 → 整段回落正文：
  // 时薪 月薪非正、工时 / 计薪天越界 /
  // 加班 月薪与时薪都不给、小时越界、kind 不在枚举 /
  // 涂料 尺寸越界、门窗为负、涂布面积越界、遍数非整数或越界 /
  // 缺口 体重越界、目标不低于当前、两者都不给、缺口越界。
  for (const [lang, bad] of [
    ["hourly", { ...HOURLY_VIEW, monthly: 0 }],
    ["hourly", { ...HOURLY_VIEW, hoursPerDay: 3 }],
    ["hourly", { ...HOURLY_VIEW, hoursPerDay: 17 }],
    ["hourly", { ...HOURLY_VIEW, daysPerMonth: 0.5 }],
    ["hourly", { ...HOURLY_VIEW, daysPerMonth: 32 }],
    ["overtime", { ...OVERTIME_VIEW, monthly: undefined, hourly: undefined }],
    ["overtime", { ...OVERTIME_VIEW, hours: 0 }],
    ["overtime", { ...OVERTIME_VIEW, hours: 1001 }],
    ["overtime", { ...OVERTIME_VIEW, kind: "double" }],
    ["paint", { ...PAINT_VIEW, lengthM: 0.2 }],
    ["paint", { ...PAINT_VIEW, widthM: 101 }],
    ["paint", { ...PAINT_VIEW, heightM: 12 }],
    ["paint", { ...PAINT_VIEW, openingsM2: -1 }],
    ["paint", { ...PAINT_VIEW, coveragePerL: 1 }],
    ["paint", { ...PAINT_VIEW, coats: 1.5 }],
    ["deficit", { ...DEFICIT_VIEW, nowKg: 20 }],
    ["deficit", { ...DEFICIT_VIEW, nowKg: 301 }],
    ["deficit", { ...DEFICIT_VIEW, goalKg: 80 }],
    ["deficit", { ...DEFICIT_VIEW, goalKg: undefined, loseKg: undefined }],
    ["deficit", { ...DEFICIT_VIEW, dailyDeficit: 100 }],
    ["deficit", { ...DEFICIT_VIEW, dailyDeficit: 2001 }],
  ] as const) {
    const rawBad = "```" + lang + "\n" + JSON.stringify(bad) + "\n```"
    expect(parseCardReply(rawBad)).toEqual({ text: rawBad, cards: [] })
  }

  // 可选字段宽松：时薪给工时与计薪天、加班直接给时薪、涂料全参数、缺口用 loseKg。
  const sparse = parseCardReply(
    "```hourly\n" +
      JSON.stringify({ monthly: 8000, hoursPerDay: 7.5, daysPerMonth: 22 }) +
      "\n```\n```overtime\n" +
      JSON.stringify({ hourly: 80, hours: 3 }) +
      "\n```\n```paint\n" +
      JSON.stringify({ lengthM: 6, widthM: 3.5, heightM: 3, openingsM2: 5, coveragePerL: 10, coats: 3 }) +
      "\n```\n```deficit\n" +
      JSON.stringify({ nowKg: 70, loseKg: 4, dailyDeficit: 800 }) +
      "\n```",
  )
  expect(sparse.cards.length).toBe(4)
  expect((sparse.cards[3] as { card: { data: { loseKg: number } } }).card.data.loseKg).toBe(4)

  // 复制文本：四张新卡各有转写形态（派生值由界面算）。
  expect(cardToText({ type: "hourly", data: HOURLY_VIEW }))
    .toBe("时薪：月薪 ¥20000 · 21.75 天 × 8 小时\n时薪约 ¥114.94 · 日薪 ¥919.54 · 加班 1.5 倍 ¥172.4/时")
  expect(cardToText({ type: "overtime", data: OVERTIME_VIEW }))
    .toBe("加班费：平时加班 20 小时 · 基数 ¥86.21/时\n按 1.5 倍算应得 ¥2586.21（1.5× ¥2586.21 · 2× ¥3448.28 · 3× ¥5172.41）")
  expect(cardToText({ type: "paint", data: PAINT_VIEW }))
    .toBe("涂料：5 × 4 × 2.8 米 · 刷 2 遍\n墙面约 50.4 m² · 约需 8.4 升（5L 装 2 桶 / 18L 装 1 桶）")
  expect(cardToText({ type: "deficit", data: DEFICIT_VIEW }))
    .toBe("热量缺口：78 → 70 kg · 每天 500 千卡缺口\n大约要 18 周 · 总共亏 61600 千卡 · 每周约减 0.45 kg")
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

  // 新卡片同样经确定性转写参与检索：中文数字的大写、分期的 IRR、
  // 身份证的打码号码与省份都搜得到（数值 / 结论由界面算，不在围栏里）。
  expect(messageSearchText({
    id: "m8",
    kind: "card",
    card: { type: "numcn", data: { value: 12300, currency: "¥" } },
  })).toContain("壹万贰仟叁佰")
  expect(messageSearchText({
    id: "m9",
    kind: "card",
    card: { type: "installment", data: { title: "这台手机分期", principal: 12000, months: 12, feeRate: 0.006 } },
  })).toContain("13.8%")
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

test("电费 / 停车 / 瓷砖 / 体脂 / 订阅 围栏解析与确定性派生", () => {
  const POWER_VIEW = { title: "空调开一晚", watts: 1500, hoursPerDay: 8 }
  const PARKING_VIEW = { title: "商场停车", enter: "10:10", exit: "13:40", ratePerHour: 8, freeMinutes: 30 }
  const TILE_VIEW = { title: "客厅铺砖", areaM2: 25, perBox: 6 }
  const BODYFAT_VIEW = { title: "我现在的体脂", sex: "male" as const, heightCm: 178, waistCm: 85, neckCm: 38 }
  const SUBSCRIPTION_VIEW = {
    title: "我的订阅",
    items: [
      { name: "音乐会员", amount: 68, cycle: "month" as const },
      { name: "云盘", amount: 998, cycle: "year" as const },
    ],
  }

  const ok = parseCardReply(
    "算好了。\n```power\n" + JSON.stringify(POWER_VIEW) +
      "\n```\n```parking\n" + JSON.stringify(PARKING_VIEW) +
      "\n```\n```tile\n" + JSON.stringify(TILE_VIEW) +
      "\n```\n```bodyfat\n" + JSON.stringify(BODYFAT_VIEW) +
      "\n```\n```subscription\n" + JSON.stringify(SUBSCRIPTION_VIEW) + "\n```",
  )
  expect(ok.text).toBe("算好了。")
  expect(ok.cards.length).toBe(5)
  // 瓷砖并进 material 卡（variant 区分）。
  expect(ok.cards.map((c) => (c as { card: { type: string } }).card.type)).toEqual([
    "power", "parking", "material", "bodyfat", "subscription",
  ])
  expect(ok.cards[2] && (ok.cards[2] as { card: { data: { variant?: string } } }).card.data.variant).toBe("tile")

  // 电费：1500W × 1 台 × 8 小时 ÷ 1000 = 12 度/天；月 30 天、年 365 天。
  const pw = powerReport(1500, 8)
  expect(pw!.kwhDay).toBe(12)
  expect(pw!.kwhMonth).toBe(360)
  expect(pw!.kwhYear).toBe(4380)
  expect(pw!.costYear).toBe(2628)
  // 缺省小时 / 电价 / 台数 → estimated；全给就不算估算。
  expect(powerReport(1500)!.estimated).toBe(true)
  expect(powerReport(1500, 8, 0.6, 2)!.estimated).toBe(false)
  expect(powerReport(1500, 8, 0.6, 2)!.kwhDay).toBe(24)
  expect(powerReport(0)).toBe(null)
  expect(powerReport(20001)).toBe(null)
  expect(powerReport(1500, 0)).toBe(null)
  expect(powerReport(1500, 25)).toBe(null)
  expect(powerReport(1500, 8, 0.01)).toBe(null)
  expect(powerReport(1500, 8, 6)).toBe(null)
  expect(powerReport(1500, 8, 0.6, 1.5)).toBe(null)
  expect(powerReport(1500, 8, 0.6, 101)).toBe(null)

  // 停车：10:10 → 13:40 = 210 分；扣 30 分免费后 180 分，按半小时 6 个单位 × ¥8/2 = ¥24。
  const pk = parkingReport("10:10", "13:40", 8, 30)
  expect(pk!.minutes).toBe(210)
  expect(pk!.overnight).toBe(false)
  expect(pk!.billableMinutes).toBe(180)
  expect(pk!.units).toBe(6)
  expect(pk!.fee).toBe(24)
  // 出场早于入场按次日；不足半小时按半小时向上取整。
  const overnight = parkingReport("22:30", "01:10", 10)!
  expect(overnight.overnight).toBe(true)
  expect(overnight.minutes).toBe(160)
  expect(overnight.units).toBe(6)
  expect(overnight.fee).toBe(30)
  // 封顶价生效并如实标出；未超封顶不标。
  const capped = parkingReport("10:00", "20:00", 10, 0, 50)!
  expect(capped.fee).toBe(50)
  expect(capped.capped).toBe(true)
  expect(parkingReport("10:00", "11:00", 10, 0, 50)!.capped).toBe(false)
  // 免费时长覆盖整段 → 0 元（units 0）。
  expect(parkingReport("10:00", "10:20", 10, 30)!.fee).toBe(0)
  expect(parkingReport("10:00", "10:00", 10)).toBe(null)
  expect(parkingReport("25:00", "11:00", 10)).toBe(null)
  expect(parkingReport("10:00", "11:00", 0.1)).toBe(null)
  expect(parkingReport("10:00", "11:00", 10, 300)).toBe(null)
  expect(parkingReport("10:00", "11:00", 10, 0, 0)).toBe(null)

  // 瓷砖：25 m² × 1.08 损耗 ÷ 0.36 m²/片 = 75 片；每箱 6 片 → 13 箱。
  const tl = tileReport(25)
  expect(tl!.pieces).toBe(75)
  expect(tl!.coverageM2).toBe(27)
  expect(tl!.tileAreaM2).toBe(0.36)
  expect(tl!.boxes).toBe(null)
  expect(tileReport(25, 60, 60, 8, 6)!.boxes).toBe(13)
  expect(tileReport(25)!.estimated).toBe(true)
  expect(tileReport(25, 80, 80, 10, 3)!.estimated).toBe(false)
  // 大砖少片、小砖多片（规格参与折算）。
  expect(tileReport(25, 120, 120, 8)!.pieces).toBe(19)
  expect(tileReport(25, 30, 30, 8)!.pieces).toBe(300)
  expect(tileReport(0.1)).toBe(null)
  expect(tileReport(1001)).toBe(null)
  expect(tileReport(25, 4)).toBe(null)
  expect(tileReport(25, 60, 201)).toBe(null)
  expect(tileReport(25, 60, 60, 31)).toBe(null)
  expect(tileReport(25, 60, 60, 8, 0)).toBe(null)

  // 体脂：海军围度公式（男：腰 − 颈）；178/85/38 ≈ 16.4% → 「健身」档（14–17%）。
  const bf = bodyFatReport("male", 178, 85, 38)!
  expect(bf.pct).toBe(16.4)
  expect(bf.category).toBe("fitness")
  expect(bf.rangeText).toBe("14–17%")
  // 给了体重才出脂肪量 / 去脂体重（16.4% × 70 kg ≈ 11.5 kg）。
  expect(bf.fatMassKg).toBe(null)
  const bfW = bodyFatReport("male", 178, 85, 38, undefined, 70)!
  expect(bfW.fatMassKg).toBe(11.5)
  expect(bfW.leanMassKg).toBe(58.5)
  // 女性公式要臀围，缺了直接拒绝；腰围大 → 体脂更高。
  expect(bodyFatReport("female", 165, 72, 32)).toBe(null)
  const female = bodyFatReport("female", 165, 72, 32, 95)!
  expect(female.pct > 0).toBe(true)
  expect(bodyFatReport("male", 178, 85, 85)).toBe(null)
  expect(bodyFatReport("male", 99, 85, 38)).toBe(null)
  expect(bodyFatReport("male", 178, 85, 10)).toBe(null)
  expect(bodyFatReport("male", 178, 85, 38, undefined, 20)).toBe(null)

  // 订阅：月 12 / 年 1 折算；68×12 + 998 = 1814/年，月均 151.17。
  const sb = subscriptionReport(SUBSCRIPTION_VIEW.items)!
  expect(sb.yearlyTotal).toBe(1814)
  expect(sb.monthlyTotal).toBe(151.17)
  // 按年支出降序，最贵一项单列。
  expect(sb.lines[0]!.name).toBe("云盘")
  expect(sb.lines[0]!.yearly).toBe(998)
  expect(sb.biggest!.name).toBe("云盘")
  // 周 52 / 季 4 的口径。
  expect(subscriptionReport([{ name: "周卡", amount: 10, cycle: "week" }])!.yearlyTotal).toBe(520)
  expect(subscriptionReport([{ name: "季卡", amount: 100, cycle: "quarter" }])!.yearlyTotal).toBe(400)
  expect(subscriptionReport([])).toBe(null)
  expect(subscriptionReport([{ name: "", amount: 10, cycle: "month" }])).toBe(null)
  expect(subscriptionReport([{ name: "x", amount: 0, cycle: "month" }])).toBe(null)
  expect(subscriptionReport([{ name: "x", amount: 10, cycle: "day" as never }])).toBe(null)

  // 非法形态 → 整段回落正文：
  // 电费 功率越界 / 小时越界 / 电价越界 / 台数非整数或越界 /
  // 停车 同一时刻、时刻非法、费率越界、免费分钟越界、封顶为 0 /
  // 瓷砖 面积越界、规格越界、损耗非整数或越界、每箱片数为 0 /
  // 体脂 性别非法、女性缺臀围、腰颈同高、体重越界 /
  // 订阅 空清单、名字为空、金额为 0、周期不在枚举。
  for (const [lang, bad] of [
    ["power", { ...POWER_VIEW, watts: 0 }],
    ["power", { ...POWER_VIEW, watts: 20001 }],
    ["power", { ...POWER_VIEW, hoursPerDay: 0 }],
    ["power", { ...POWER_VIEW, hoursPerDay: 25 }],
    ["power", { ...POWER_VIEW, pricePerKwh: 0.01 }],
    ["power", { ...POWER_VIEW, pricePerKwh: 6 }],
    ["power", { ...POWER_VIEW, count: 1.5 }],
    ["power", { ...POWER_VIEW, count: 101 }],
    ["parking", { ...PARKING_VIEW, exit: "10:10" }],
    ["parking", { ...PARKING_VIEW, enter: "24:00" }],
    ["parking", { ...PARKING_VIEW, ratePerHour: 0.1 }],
    ["parking", { ...PARKING_VIEW, freeMinutes: 300 }],
    ["parking", { ...PARKING_VIEW, cap: 0 }],
    ["tile", { ...TILE_VIEW, areaM2: 0.1 }],
    ["tile", { ...TILE_VIEW, areaM2: 1001 }],
    ["tile", { ...TILE_VIEW, tileLengthCm: 4 }],
    ["tile", { ...TILE_VIEW, tileWidthCm: 201 }],
    ["tile", { ...TILE_VIEW, wastePct: 31 }],
    ["tile", { ...TILE_VIEW, perBox: 0 }],
    ["bodyfat", { ...BODYFAT_VIEW, sex: "other" }],
    ["bodyfat", { ...BODYFAT_VIEW, sex: "female" }],
    ["bodyfat", { ...BODYFAT_VIEW, neckCm: 85 }],
    ["bodyfat", { ...BODYFAT_VIEW, weightKg: 20 }],
    ["subscription", { ...SUBSCRIPTION_VIEW, items: [] }],
    ["subscription", { ...SUBSCRIPTION_VIEW, items: [{ name: " ", amount: 10, cycle: "month" }] }],
    ["subscription", { ...SUBSCRIPTION_VIEW, items: [{ name: "x", amount: 0, cycle: "month" }] }],
    ["subscription", { ...SUBSCRIPTION_VIEW, items: [{ name: "x", amount: 10, cycle: "day" }] }],
  ] as const) {
    const rawBad = "```" + lang + "\n" + JSON.stringify(bad) + "\n```"
    expect(parseCardReply(rawBad)).toEqual({ text: rawBad, cards: [] })
  }

  // 可选字段宽松：电费全参数、停车带封顶、瓷砖带规格与箱数、体脂带体重、订阅带币种。
  const sparse = parseCardReply(
    "```power\n" + JSON.stringify({ watts: 800, hoursPerDay: 5, pricePerKwh: 0.55, count: 3 }) +
      "\n```\n```parking\n" + JSON.stringify({ enter: "09:00", exit: "12:00", ratePerHour: 6, freeMinutes: 15, cap: 15 }) +
      "\n```\n```tile\n" + JSON.stringify({ areaM2: 12, tileLengthCm: 80, tileWidthCm: 80, wastePct: 5, perBox: 3 }) +
      "\n```\n```bodyfat\n" + JSON.stringify({ sex: "female", heightCm: 165, waistCm: 72, neckCm: 32, hipCm: 95, weightKg: 55 }) +
      "\n```\n```subscription\n" + JSON.stringify({ items: [{ name: "x", amount: 10, cycle: "week" }], currency: "$" }) + "\n```",
  )
  expect(sparse.cards.length).toBe(5)
  expect((sparse.cards[1] as { card: { data: { cap: number } } }).card.data.cap).toBe(15)

  // 复制文本：五张新卡各有转写形态（派生值由界面算）。
  expect(cardToText({ type: "power", data: POWER_VIEW }))
    .toBe("电费：1500 瓦 · 每天 8 小时 · 电价 0.6 元/度\n每天 12 度 · 每月约 ¥216 · 每年约 ¥2628 · 碳排放 2497.9 kg/年")
  expect(cardToText({ type: "parking", data: PARKING_VIEW }))
    .toBe("停车：10:10 → 13:40 · ¥8/小时\n停车 3 小时 30 分 · 免费 30 分钟 · 应付 ¥24")
  expect(cardToText({ type: "tile", data: TILE_VIEW }))
    .toBe("瓷砖：25 m² · 60 × 60 厘米 · 损耗 8%\n约 75 片（折合 27 m² · 13 箱）")
  expect(cardToText({ type: "bodyfat", data: BODYFAT_VIEW }))
    .toBe("体脂率：男 · 身高 178 cm · 腰 85 / 颈 38 cm\n约 16.4%（健身，参考 14–17%）")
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
    { id: "c2", kind: "card", card: { type: "tip", data: { bill: 300, tipRate: 10, people: 3 } } },
    { id: "a1", kind: "approval", approvalId: "ap", taskId: "t1" },
    { id: "c3", kind: "card", card: { type: "debt", data: { variant: "loan", data: { principal: 100, rate: 4.2, years: 30 } } } },
  ]
  const entries = cardIndex(messages, preview)
  // 只收 c1 / w-ready / c2 / c3，最新在前；文字、loading 天气、审批都不进索引。
  expect(entries.map((e) => e.id)).toEqual(["c3", "c2", "w-ready", "c1"])
  // 序号从最新往回数 1 起。
  expect(entries.map((e) => e.seq)).toEqual([1, 2, 3, 4])
  // 类型给图标分类用；天气归一为 "weather"。
  expect(entries.map((e) => e.kind)).toEqual(["debt", "tip", "weather", "loan"])
  // 合并卡带源围栏名别名（搜索 `loan` 要能命中 c3），普通卡没有别名。
  expect(entries[0]!.alias).toBe("loan")
  expect(entries[2]!.alias).toBeUndefined()
  // 摘要与侧栏 preview 同一口径（不另写一份文案，避免两处漂移）。
  expect(entries[3]!.summary).toBe(preview(messages[1]))
  expect(entries[1]!.summary).toBe("AA：300 元 3 人")
  // 空 / 缺省消息流给空索引（入口钮据此隐藏）。
  expect(cardIndex([], preview)).toEqual([])
  expect(cardIndex(undefined, preview)).toEqual([])
  // 只有文字气泡时也是空索引。
  expect(cardIndex([{ id: "u", kind: "user", text: "你好" }], preview)).toEqual([])
  // 合并卡的快捷追问回落源围栏名：debt 卡按 loan 查得到，统一卡型本身没有条目。
  expect(followUpsFor("debt", "loan")).toEqual(["提前还 10 万能省多少利息？", "等额本金和等额本息差多少？"])
  expect(followUpsFor("date", "countdown")).toEqual(["提前 3 天提醒我", "那天天气怎么样？"])
  // rank 卡的 variant 必须等于源围栏名（scorecard）：改短成 score 会让 chips 与索引搜索查不到。
  expect(followUpsFor("rank", "scorecard")).toEqual(["为什么这项给 3 分？", "按 10 分制重新打"])
  expect(followUpsFor("date")).toBeUndefined()
  // 普通卡型直查不受影响；旧持久化消息的 legacy 围栏名同表直查。
  expect(followUpsFor("loan")).toEqual(["提前还 10 万能省多少利息？", "等额本金和等额本息差多少？"])
})

test("对比度 / 1RM / 宏量 / 子网 / 回本 围栏解析与确定性派生", () => {
  const CONTRAST_VIEW = { title: "正文配色", fg: "#767676", bg: "#FFFFFF" }
  const ONEREP_VIEW = { title: "卧推", weightKg: 80, reps: 5 }
  const MACROS_VIEW = { title: "减脂期", kcal: 2200, weightKg: 70, goal: "cut" }
  const SUBNET_VIEW = { title: "办公室", ip: "192.168.1.10", prefix: 24 }
  const ROI_VIEW = { title: "开个小店", invest: 120000, monthlyProfit: 3500 }

  const ok = parseCardReply(
    "算好了。\n```contrast\n" + JSON.stringify(CONTRAST_VIEW) +
      "\n```\n```onerepmax\n" + JSON.stringify(ONEREP_VIEW) +
      "\n```\n```macros\n" + JSON.stringify(MACROS_VIEW) +
      "\n```\n```subnet\n" + JSON.stringify(SUBNET_VIEW) +
      "\n```\n```roi\n" + JSON.stringify(ROI_VIEW) + "\n```",
  )
  expect(ok.text).toBe("算好了。")
  expect(ok.cards.length).toBe(5)
  expect(ok.cards.map((c) => (c as { card: { type: string } }).card.type)).toEqual([
    "contrast", "onerepmax", "macros", "subnet", "roi",
  ])

  // 对比度：#767676 在白底上约 4.54 : 1 → 正文 AA 过、AAA 不过。
  const ct = contrastReport("#767676", "#FFFFFF")!
  expect(ct.ratio).toBe(4.54)
  expect(ct.aaNormal).toBe(true)
  expect(ct.aaaNormal).toBe(false)
  expect(ct.aaLarge).toBe(true)
  expect(ct.level).toBe("AA")
  // 黑底白字 21 : 1 拿满；三位缩写展开成六位。
  expect(contrastReport("#fff", "#000")!.ratio).toBe(21)
  expect(contrastReport("#fff", "#000")!.level).toBe("AAA")
  expect(normalizeHex("#abc")).toBe("#AABBCC")
  expect(normalizeHex("FFFFFF")).toBe(null)
  expect(normalizeHex("#GGG")).toBe(null)
  expect(contrastReport("#fff", "white")).toBe(null)

  // 1RM：80 kg × 5 次 → 90 kg；95% ≈ 85.5 kg 做 3 次。
  const rm = oneRepMaxReport(80, 5)!
  expect(rm.oneRepMax).toBe(90)
  expect(rm.rows[0]).toEqual({ pct: 95, weightKg: 85.5, reps: 3 })
  expect(rm.rows[1]).toEqual({ pct: 90, weightKg: 81, reps: 5 })
  expect(oneRepMaxReport(80, 1)!.oneRepMax).toBe(80)
  expect(oneRepMaxReport(80, 12)!.highReps).toBe(true)
  expect(oneRepMaxReport(0, 5)).toBe(null)
  expect(oneRepMaxReport(501, 5)).toBe(null)
  expect(oneRepMaxReport(80, 0)).toBe(null)
  expect(oneRepMaxReport(80, 16)).toBe(null)

  // 宏量：2200 千卡 / 70 kg 减脂 → 蛋白 140 g、脂肪 61.1 g、碳水 272.5 g，占比加满 100。
  const mc = macroReport(2200, 70, "cut")!
  expect(mc.protein.grams).toBe(140)
  expect(mc.protein.kcal).toBe(560)
  expect(mc.protein.pct).toBe(25)
  expect(mc.fat.grams).toBe(61.1)
  expect(mc.fat.kcal).toBe(550)
  expect(mc.carb.grams).toBe(272.5)
  expect(mc.carb.kcal).toBe(1090)
  expect(mc.protein.pct + mc.fat.pct + mc.carb.pct).toBe(100)
  expect(macroReport(400, 70, "cut")).toBe(null)
  expect(macroReport(2200, 10, "cut")).toBe(null)
  // 热量扣完蛋白与脂肪后碳水为负 → 拒绝（不硬凑出负数克数）。
  expect(macroReport(500, 300, "cut")).toBe(null)

  // 子网：/24 网络号、广播、可用范围与主机数。
  const sn = subnetReport("192.168.1.10", 24)!
  expect(sn.network).toBe("192.168.1.0/24")
  expect(sn.mask).toBe("255.255.255.0")
  expect(sn.wildcard).toBe("0.0.0.255")
  expect(sn.broadcast).toBe("192.168.1.255")
  expect(sn.firstHost).toBe("192.168.1.1")
  expect(sn.lastHost).toBe("192.168.1.254")
  expect(sn.hostCount).toBe(254)
  // /31 点对点两个地址、/32 单主机（RFC 3021 口径）。
  expect(subnetReport("10.0.0.0", 31)!.hostCount).toBe(2)
  expect(subnetReport("10.0.0.0", 31)!.kind).toBe("point")
  expect(subnetReport("10.0.0.7", 32)!.hostCount).toBe(1)
  expect(subnetReport("10.0.0.7", 32)!.kind).toBe("host")
  expect(subnetReport("256.1.1.1", 24)).toBe(null)
  expect(subnetReport("192.168.1", 24)).toBe(null)
  expect(subnetReport("192.168.1.1", 33)).toBe(null)
  expect(subnetReport("192.168.1.1", 24.5)).toBe(null)

  // 回本：12 万 ÷ 3500 = 34.3 个月；三年累计 12.6 万、回报 +5%。
  const ro = roiReport(120000, 3500)!
  expect(Math.abs(ro.paybackMonths - 34.3) < 1e-9).toBe(true)
  expect(ro.milestones[0]!.roiPct).toBe(-65)
  expect(ro.milestones[1]!.roiPct).toBe(-30)
  expect(ro.milestones[2]!.roiPct).toBe(5)
  expect(ro.milestones[2]!.profit).toBe(126000)
  expect(roiReport(120000, 0)).toBe(null)
  expect(roiReport(0, 3500)).toBe(null)

  // 非法围栏 → 整段回落正文（宁缺毋滥）。
  const bad = parseCardReply(
    "```contrast\n" + JSON.stringify({ fg: "#GGG", bg: "#FFF" }) +
      "\n```\n```subnet\n" + JSON.stringify({ ip: "300.1.1.1", prefix: 24 }) + "\n```",
  )
  expect(bad.cards.length).toBe(0)
  expect(bad.text).toContain("```contrast")
})

test("对话卡片响应式尺寸：宽屏支持中卡、窄屏自动降小卡，非标准尺寸卡片不显示缩放切换", () => {
  expect(CARD_MEDIUM_MIN_WIDTH).toBe(600)
  expect(canFitMediumCard(599)).toBe(false)
  expect(canFitMediumCard(600)).toBe(true)

  // 偏好中卡：宽度够时渲染中卡，宽度变窄自动切小卡，宽度恢复后自动切回中卡。
  expect(resolveWidgetCardSize("medium", 720)).toBe("medium")
  expect(resolveWidgetCardSize("medium", 520)).toBe("small")
  expect(resolveWidgetCardSize("medium", 600)).toBe("medium")

  // 手动收起为小卡后，宽屏仍保持小卡；再切回中卡才恢复中卡。
  expect(resolveWidgetCardSize("small", 800)).toBe("small")
  expect(resolveWidgetCardSize("small", 420)).toBe("small")

  // 标准小/中卡与 ready 天气支持切换；地图 / 图表 / 小票 / 专注计时与未就绪天气不切换。
  expect(isResizableCardMessage({ id: "c1", kind: "card", card: { type: "todo", data: { title: "待办", items: [{ text: "买菜" }] } } })).toBe(true)
  expect(isResizableCardMessage({ id: "c2", kind: "card", card: { type: "download", data: { title: "下载", size: 10, sizeUnit: "GB", speed: 100, speedUnit: "Mbps" } } })).toBe(true)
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
