import { expect, test } from "nsgo/test"
import type { LiveTask, LiveTaskInboxItem } from "../src/bridge"
import {
  runInboxSearchText,
  runInboxTitle,
  taskCanResume,
  taskResumeRouteCompatible,
  taskSearchText,
} from "../src/task-inbox"

const task = {
  id: "task-abcd1234",
  title: "bot:b1:把这封邮件转发给 alex@example.com",
  state: "failed",
  needs_human: false,
  updated_at: 1,
  result: "完整邮件正文与密钥",
  short_title: "不要显示 alex@example.com",
} as LiveTask & { short_title: string }

test("旧任务列表搜索只包含安全标签，不包含标题、请求或结果正文", () => {
  const text = taskSearchText(task)
  expect(text.includes("转发给 alex@example.com")).toBe(false)
  expect(text.includes("完整邮件正文")).toBe(false)
  expect(text.includes("不要显示 alex@example.com")).toBe(false)
  expect(text.includes("task-abc")).toBe(true)
})

test("Run inbox 的标题和恢复资格直接来自服务端 v3 摘要", () => {
  const item: LiveTaskInboxItem = {
    run_id: "run-12345678",
    task_id: "task-abcd1234",
    title: "邮件发送结果待核对",
    status: "waiting_user",
    can_resume: true,
  }
  expect(runInboxTitle(item)).toBe("邮件发送结果待核对")
  expect(taskCanResume(item)).toBe(true)
  expect(runInboxSearchText(item).includes("alex@example.com")).toBe(false)
  expect(taskCanResume({ ...item, can_resume: false })).toBe(false)
  const interrupted = { ...task, state: "interrupted" }
  const waitingUser = { ...task, state: "waiting_user" }
  expect(taskResumeRouteCompatible(item, interrupted)).toBe(true)
  expect(taskResumeRouteCompatible(item, waitingUser)).toBe(false)
  expect(taskResumeRouteCompatible(item, task)).toBe(false)
  expect(taskResumeRouteCompatible({ ...item, can_resume: false }, interrupted)).toBe(false)
})
