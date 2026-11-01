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

test("首页仪表盘渲染六行要点（布局契约）", async () => {
  const app = await open(ENTRY, { network: {} })
  await app.waitFor("使用 Google 登录")
  await app.press("跳过")
  await app.waitFor(HOME_MARK)

  const texts = app.texts().join(" ")
  // 待办 / 邮件 / 日程 / 消费 / 运动 / 心情：任一行缺失都说明摘要区被改坏了。
  for (const row of ["等你确认", "未读邮件", "个日程", "笔支出", "消耗", "此刻心情"]) {
    expect(texts.includes(row)).toBe(true)
  }
})
