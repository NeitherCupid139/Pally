import type { LiveTask, LiveTaskInboxItem } from "./bridge"
import { t } from "./i18n"

/** API v3 的标题由 CLI 固定动作白名单生成；这里只截短，不读取任务原始 title。 */
export function runInboxTitle(item: LiveTaskInboxItem): string {
  const title = Array.from(item.title.trim()).slice(0, 40).join("")
  return title || t("inbox.pendingTask")
}

/** 恢复资格只由 API v3 返回；客户端不从状态或旧 task/list 推断。 */
export function taskCanResume(item: LiveTaskInboxItem): boolean {
  return item.can_resume === true
}

/** 旧 `task.resume` endpoint 只恢复 interrupted Task；API 标记与接口状态必须同时匹配。 */
export function taskResumeRouteCompatible(item: LiveTaskInboxItem, task: LiveTask | null | undefined): boolean {
  return taskCanResume(item) && task?.state === "interrupted"
}

export function runInboxStatus(item: LiveTaskInboxItem): string {
  if (item.status === "waiting_user") return t("inbox.statusWaitingUser")
  if (item.status === "failed") return t("inbox.statusFailed")
  return t("inbox.statusPending")
}

export function runInboxSearchText(item: LiveTaskInboxItem): string {
  return `${runInboxTitle(item)} ${runInboxStatus(item)} ${item.task_id} ${item.run_id}`.toLowerCase()
}

/** task/list 仅供旧快照兼容；不读 title/result/error，也不推断可恢复资格。 */
export function taskShortTitle(task: LiveTask): string {
  const label =
    task.state === "waiting_approval" ? t("inbox.shortWaitingApproval") :
    task.state === "interrupted" ? t("inbox.shortInterrupted") :
    task.state === "timed_out" ? t("inbox.shortTimedOut") :
    task.state === "failed" ? t("inbox.shortFailed") : t("inbox.shortTask")
  return `${label} · ${task.id.slice(0, 8)}`
}

export function taskStatus(task: LiveTask): string {
  if (task.state === "waiting_approval") return t("inbox.taskWaitingApproval")
  if (task.state === "interrupted") return t("inbox.taskInterrupted")
  if (task.state === "timed_out") return t("inbox.taskTimedOut")
  if (task.state === "waiting_user") return t("inbox.taskWaitingUser")
  if (task.state === "failed") return t("inbox.taskFailed")
  if (task.state === "queued") return t("inbox.taskQueued")
  if (task.state === "running") return t("inbox.taskRunning")
  if (task.state === "succeeded") return t("inbox.taskSucceeded")
  if (task.state === "cancelled") return t("inbox.taskCancelled")
  if (task.state === "rejected") return t("inbox.taskRejected")
  return t("inbox.taskStatus")
}

/** 旧快照仅显示需要人工处理的状态；不包含「可恢复」推断。 */
export function isLegacyInboxTask(task: LiveTask): boolean {
  return task.state === "waiting_approval" || task.state === "interrupted" || task.state === "timed_out"
}

export function taskSearchText(task: LiveTask): string {
  return `${taskShortTitle(task)} ${taskStatus(task)} ${task.id.slice(0, 8)}`.toLowerCase()
}
