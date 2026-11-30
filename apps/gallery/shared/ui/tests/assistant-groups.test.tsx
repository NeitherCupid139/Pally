import { expect, test } from "nsgo/test"
import { accessLabel, assignmentStatusLabel, cancellationIdempotencyKey, collaborationKeyAfterReviewChange, isTransientCollaborationError, roleLabel, type GroupTaskView } from "../src/components/AssistantGroupsPage"

const task = (contextAccess: GroupTaskView["contextAccess"], contextExpiresAt?: string): GroupTaskView => ({
  id: "assignment-1",
  runId: "run-1",
  title: "整理所选讨论",
  createdBy: "用户",
  assignedTo: "助理 A",
  status: "failed",
  canCancel: false,
  canResume: false,
  contextAccess,
  contextExpiresAt,
})

test("群组角色区分群主、协调者、成员和只读观察者", () => {
  expect(roleLabel("owner")).toBe("群主")
  expect(roleLabel("coordinator")).toBe("协调者")
  expect(roleLabel("member")).toBe("成员")
  expect(roleLabel("observer")).toBe("观察者")
})

test("取消请求只有服务端确认停止后才显示为已取消", () => {
  const requested = assignmentStatusLabel("cancel_requested")
  expect(requested).toBe("取消请求中")
  expect(requested).not.toBe("已取消")
  expect(assignmentStatusLabel("cancelled")).toBe("已取消")
})

test("同一 assignment 重复取消复用确定性幂等键", () => {
  expect(cancellationIdempotencyKey("assignment-1")).toBe("collab-cancel:assignment-1")
  expect(cancellationIdempotencyKey("assignment-1")).toBe(cancellationIdempotencyKey("assignment-1"))
  expect(cancellationIdempotencyKey("assignment-1")).not.toBe(cancellationIdempotencyKey("assignment-2"))
})

test("仅 typed network_failure + retryable 可复用幂等键重试", () => {
  const error = (code: string, retryable: boolean) => Object.assign(new Error("server message"), { code, retryable })
  expect(isTransientCollaborationError(error("network_failure", true))).toBe(true)
  expect(isTransientCollaborationError(error("network_failure", false))).toBe(false)
  expect(isTransientCollaborationError(error("preview_stale", false))).toBe(false)
  expect(isTransientCollaborationError(error("forbidden", false))).toBe(false)
  expect(isTransientCollaborationError(new Error("Network request failed"))).toBe(false)
})

test("stale preview 刷新使用新 key，而传输失败重试保留原 key", () => {
  expect(collaborationKeyAfterReviewChange("key-1", true, () => "key-2")).toBe("key-2")
  expect(collaborationKeyAfterReviewChange("key-1", false, () => "unused")).toBe("key-1")
})

test("任务上下文访问文案只反映服务端状态，不用本地倒计时推断", () => {
  expect(accessLabel(task("revoked"))).toContain("服务端确认")
  expect(accessLabel(task("limited", "2026-11-14T15:00:00+08:00"))).toContain("2026-11-14T15:00:00+08:00")
  expect(accessLabel(task("active"))).toContain("服务端持续校验")
})
