// 跨端 UI 逻辑层（headless，`nsh test`）：在独立引擎上打开 App，
// 不依赖宿主壳与显示器。验证**界面逻辑与可达性**；像素观感仍靠真机/窗口人工验收。
import { expect, open, test } from "nsh/test"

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
