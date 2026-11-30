import { expect, open, test } from "nsgo/test"

const ENTRY = new URL("../InboxCorrectnessBench.tsx", import.meta.url).pathname

function inboxSection(texts: string[]) {
  const start = texts.indexOf("待办收件箱 · 120")
  const end = texts.indexOf("全部任务 · 120", start + 1)
  if (start < 0 || end < 0) return []
  return texts.slice(start + 1, end)
}

function inboxTitles(texts: string[]) {
  return inboxSection(texts).filter((text) =>
    text.startsWith("运行待办-") || text.startsWith("correctness-"),
  )
}

function legacyInboxTitles(texts: string[]) {
  return inboxSection(texts).filter((text) => text.startsWith("correctness-"))
}

test("task inbox keeps filtering, sorting and resume state fresh", async () => {
  const app = await open(ENTRY, {
    width: 1440,
    height: 900,
    platform: "macos",
    reducedMotion: true,
  })

  const initial = app.texts()
  expect(initial).toContain("待办收件箱 · 120")
  expect(inboxTitles(initial)).toHaveLength(120)
  expect(legacyInboxTitles(initial)[0]).toBe("correctness-119")
  expect(initial.filter((text) => text === "继续")).toHaveLength(1)

  await app.press("调整任务排序")
  await app.waitUntil(() => legacyInboxTitles(app.texts())[0] === "correctness-40")
  expect(legacyInboxTitles(app.texts())[0]).toBe("correctness-40")
  expect(app.texts()).toContain("待办收件箱 · 120")

  await app.press("改变恢复任务状态")
  await app.waitUntil(() => app.texts().filter((text) => text === "继续").length === 0)
  const updated = app.texts()
  expect(updated.filter((text) => text === "继续")).toHaveLength(0)
  expect(updated).toContain("当前恢复接口仅支持已中断任务。")
  expect(updated).toContain("待办收件箱 · 120")

  app.dispose()
}, 120000)
