// 跨端 UI 逻辑层（headless，`nsh test`）：在独立引擎上打开 App，
// 不依赖宿主壳与显示器。验证**界面逻辑与可达性**；像素观感仍靠真机/窗口人工验收。
import { expect, open, test } from "nsh/test"
import { cliTasks, parseCliTaskTitle } from "../src/components/Tasks"
import { botStateFromTasks } from "../src/components/Chat"
import type { Bot } from "../src/data"
import {
  MAX_WEATHER_DIRECTIVE,
  parseWeatherReply,
  planWeatherReply,
} from "../src/weather-directive"

const ENTRY = new URL("../App.tsx", import.meta.url).pathname
const HOME_MARK = "等待处理"

test("引导页可渲染，跳过即进入主界面", async () => {
  const app = await open(ENTRY, { network: {} })
  await app.waitFor("使用 Google 登录")
  expect(app.shows("使用 Google 登录")).toBe(true)

  await app.press("跳过")
  await app.waitFor(HOME_MARK)
  expect(app.shows(HOME_MARK)).toBe(true)
})

test("首页摘要渲染三行要点（布局契约：待办 / 邮件 / 日程）", async () => {
  const app = await open(ENTRY, { network: {} })
  await app.waitFor("使用 Google 登录")
  await app.press("跳过")
  await app.waitFor(HOME_MARK)

  const texts = app.texts().join(" ")
  // 待办 / 邮件 / 日程：任一行缺失都说明摘要区被改坏了。
  // 消费 / 运动 / 心情没有数据源，2026-11-02 已随示例数据收口删除——出现反而说明示例数据回流了。
  for (const row of ["待办", "收件箱", "今天没有日程"]) {
    expect(texts.includes(row)).toBe(true)
  }
  for (const gone of ["笔支出", "消耗", "此刻心情", "产品设计周会", "供应商报价复盘", "日程助理"]) {
    expect(texts.includes(gone)).toBe(false)
  }
})

test("右侧工作面板不出现时间线，只保留本机 / 资源", async () => {
  const app = await open(ENTRY, { network: {} })
  await app.waitFor("使用 Google 登录")
  await app.press("跳过")
  await app.waitFor(HOME_MARK)

  await app.press("打开右侧面板")
  await app.waitFor("本机")
  const texts = app.texts().join(" ")
  expect(texts.includes("本机")).toBe(true)
  expect(texts.includes("资源")).toBe(true)
  expect(texts.includes("时间线")).toBe(false)
  for (const gone of ["Northwind Traders", "Globex", "salesforce"]) {
    expect(texts.includes(gone)).toBe(false)
  }
  // 「资源」页只列交付文件：没有模型 / 插件 / 受控工具清单（那是「本机」页的事）。
  await app.press("资源")
  await app.waitFor("交付文件不可用")
  const resources = app.texts().join(" ")
  expect(resources.includes("交付文件不可用")).toBe(true)
  expect(resources.includes("还没有交付文件")).toBe(false)
  for (const gone of ["受控工具", "未装插件", "本机数据目录"]) {
    expect(resources.includes(gone)).toBe(false)
  }
})

test("对话页灵动岛展开是用量热力图（任务行在本机页、执行记录在任务详情页）", async () => {
  // 首页已移除「任务 / 新建 / 设置」快捷钮；助理改从侧栏「招募助理」进，
  // 侧栏只在桌面视口常驻，所以这一例显式开桌面尺寸。
  const app = await open(ENTRY, { width: 1440, height: 900, network: {} })
  await app.waitFor("使用 Google 登录")
  await app.press("跳过")
  await app.waitFor(HOME_MARK)

  await app.press("招募助理")
  await app.waitFor("招募新助理")
  await app.type("text:例如：Alex", "Alex")
  await app.press("确认招募")
  await app.waitFor("Alex")

  // 桌面侧栏也有一个 Alex 条目；顶栏那枚才是助理灵动岛（C-51：展开 = 用量
  // 热力图三档 + 摘要；任务行在右侧面板「本机」页，执行记录在任务详情页里）。
  await app.press("Alex >> nth=1")
  // 三档顺序：上下文在前且默认选中；没有用量数据时上下文档是空态文案。
  await app.waitFor("暂无上下文数据")
  const texts = app.texts().join(" ")
  expect(texts.includes("Token")).toBe(true)
  expect(texts.includes("活跃度")).toBe(true)
  expect(texts.includes("上下文")).toBe(true)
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

test("未登录可以跳过登录继续，但套餐页只开放 Free", async () => {
  const app = await open(ENTRY, { network: {} })
  await app.waitFor("使用 Google 登录")

  // 第 1 步：不登录也能继续（登录只是可选）
  await app.press("跳过登录，继续")
  await app.waitFor("连接你的应用")
  await app.press("跳过，不连应用")
  await app.waitFor("选择订阅套餐")

  // 未登录：提示只有 Free，且默认档位不是付费档
  expect(app.texts().join(" ")).toContain("只能选择 Free")
  expect(app.shows("继续使用 Free")).toBe(true)

  // 点付费档 → 回第 1 步登录，档位不被选中
  await app.press("Plus 套餐")
  await app.waitFor("使用 Google 登录")
  expect(app.shows("继续使用 Plus")).toBe(false)
})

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
