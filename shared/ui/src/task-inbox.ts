import type { LiveTask, LiveTaskInboxItem } from "./bridge"

/** API v3 的标题由 CLI 固定动作白名单生成；这里只截短，不读取任务原始 title。 */
export function runInboxTitle(item: LiveTaskInboxItem): string {
  const title = Array.from(item.title.trim()).slice(0, 40).join("")
  return title || "待处理任务"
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
  if (item.status === "waiting_user") return "待你处理"
  if (item.status === "failed") return "运行失败"
  return "待处理"
}

export function runInboxSearchText(item: LiveTaskInboxItem): string {
  return `${runInboxTitle(item)} ${runInboxStatus(item)} ${item.task_id} ${item.run_id}`.toLowerCase()
}

/** task/list 仅供旧快照兼容；不读 title/result/error，也不推断可恢复资格。 */
export function taskShortTitle(task: LiveTask): string {
  const label =
    task.state === "waiting_approval" ? "待审批任务" :
    task.state === "interrupted" ? "中断的任务" :
    task.state === "timed_out" ? "超时任务" :
    task.state === "failed" ? "运行失败的任务" : "任务"
  return `${label} · ${task.id.slice(0, 8)}`
}

export function taskStatus(task: LiveTask): string {
  if (task.state === "waiting_approval") return "待审批"
  if (task.state === "interrupted") return "已中断"
  if (task.state === "timed_out") return "超时 · 需核实结果"
  if (task.state === "waiting_user") return "待你处理"
  if (task.state === "failed") return "运行失败"
  if (task.state === "queued") return "排队中"
  if (task.state === "running") return "运行中"
  if (task.state === "succeeded") return "已完成"
  if (task.state === "cancelled") return "已取消"
  if (task.state === "rejected") return "已拒绝"
  return "任务状态"
}

/** 旧快照仅显示需要人工处理的状态；不包含「可恢复」推断。 */
export function isLegacyInboxTask(task: LiveTask): boolean {
  return task.state === "waiting_approval" || task.state === "interrupted" || task.state === "timed_out"
}

export function taskSearchText(task: LiveTask): string {
  return `${taskShortTitle(task)} ${taskStatus(task)} ${task.id.slice(0, 8)}`.toLowerCase()
}
