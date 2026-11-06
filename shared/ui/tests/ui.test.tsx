// 跨端 UI 逻辑层（headless，`nsh test`）：在独立引擎上打开 App，
// 不依赖宿主壳与显示器。验证**界面逻辑与可达性**；像素观感仍靠真机/窗口人工验收。
import { expect, open, test } from "nsh/test"
import { cliTasks, parseCliTaskTitle } from "../src/components/Tasks"
import type { Bot } from "../src/data"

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

test("时间线仍可从对话页顶部的助理弹层查看", async () => {
  const app = await open(ENTRY, { network: {} })
  await app.waitFor("使用 Google 登录")
  await app.press("跳过")
  await app.waitFor(HOME_MARK)

  await app.press("新建")
  await app.waitFor("招募新助理")
  await app.press("Alex")
  await app.press("确认招募")
  await app.waitFor("Alex")

  await app.press("Alex")
  await app.waitFor("详情")
  const texts = app.texts().join(" ")
  expect(texts.includes("时间线")).toBe(true)
})

test("本机任务按 bot 前缀显示真实助理名，且冒号不截断标题", () => {
  const parsed = parseCliTaskTitle("bot:b1:整理：季度报告")
  expect(parsed.botId).toBe("b1")
  expect(parsed.text).toBe("整理：季度报告")
  expect(parsed.steer).toBe(false)

  const alex: Bot = {
    id: "b1",
    name: "Alex",
    color: "#141414",
    shape: "round",
    face: "dots",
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

test("WeatherCard 程序渲染天气卡，切换预报日后文字与温度跟着变", async () => {
  const entry = new URL("./weather-app.tsx", import.meta.url).pathname
  const app = await open(entry, { network: {}, width: 900, height: 800 })
  await app.waitFor("San Francisco")

  const first = app.texts()
  const firstWords = first.join(" ")
  const firstDigits = first.join("")
  expect(firstWords).toContain("San Francisco")
  expect(firstWords).toContain("Monday")
  expect(firstWords).toContain("Sunny")
  expect(firstDigits).toContain("24")
  expect(firstDigits).toContain("26")
  expect(firstDigits).toContain("17")

  // 点「Wed」：日名、天气描述、温度都换成第三天；旧值不再出现在屏幕上。
  await app.press("label:Wednesday，Light rain")
  await app.wait(400)
  const third = app.texts()
  const thirdWords = third.join(" ")
  const thirdDigits = third.join("")
  expect(thirdWords).toContain("Wednesday")
  expect(thirdWords).toContain("Light rain")
  expect(thirdDigits).toContain("16")
  expect(thirdDigits).toContain("18")
  expect(thirdDigits).toContain("12")
  expect(thirdWords).not.toContain("Sunny")
  expect(thirdWords).not.toContain("Monday")
})
