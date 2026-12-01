// 助理群组的状态与读写入口。群组是 CLI 的协作实体（`collaboration.*`），
// 这里只做一次列表刷新 + 视图映射；成员、任务状态与权限判定仍由服务端给。
// 左栏把群组当会话展示，主区复用 `AssistantGroupsPage` 的群聊界面。

import { signal } from "nsgo"
import { collaboration, type CollaborationGroup } from "./bridge"
import type { AssistantGroupsViewData, GroupView } from "./components/AssistantGroupsPage"
import { uid } from "./lib"

export type CreateGroupInput = { title: string; memberIds: string[]; idempotencyKey: string }

export const groupState = signal<AssistantGroupsViewData>({
  groups: [],
  assistants: [],
  currentUserId: "",
  loading: false,
})

let groupsRequest = 0

function mapGroup(group: CollaborationGroup, currentUserId: string): GroupView {
  return {
    id: group.id,
    title: group.title,
    ownerUserId: group.ownerUserId,
    revision: group.revision,
    members: group.members,
    messages: group.messages.map((message) => ({
      ...message,
      createdAt: String(message.createdAt),
      attachments: message.attachments ?? [],
    })),
    tasks: group.tasks.map((task) => ({
      id: task.id,
      runId: task.runId ?? undefined,
      title: task.title,
      createdBy: task.createdBy === currentUserId ? "你" : task.createdBy,
      assignedTo: task.assignedTo,
      status: task.status,
      canCancel: task.canCancel,
      canResume: task.canResume,
      contextAccess: task.contextAccess,
      contextExpiresAt: task.contextExpiresAt == null ? undefined : String(task.contextExpiresAt),
    })),
  }
}

/** 拉全量群组（含消息与任务）。并发调用只让最后一次生效。 */
export async function refreshGroups(): Promise<void> {
  const request = ++groupsRequest
  groupState.update((current) => ({ ...current, loading: true, error: undefined }))
  try {
    const response = await collaboration.groups.list()
    if (request !== groupsRequest) return
    groupState.set({
      groups: response.groups.map((group) => mapGroup(group, response.currentUserId)),
      assistants: response.assistants,
      currentUserId: response.currentUserId,
      loading: false,
    })
  } catch (error) {
    if (request !== groupsRequest) return
    groupState.update((current) => ({
      ...current,
      loading: false,
      error: error instanceof Error ? error.message : "群组加载失败",
    }))
  }
}

/** 建群成功后刷新列表并返回新群组 id（列表刷新失败不丢已创建的 id）。 */
export async function createGroup(input: CreateGroupInput): Promise<string> {
  const created = await collaboration.groups.create(input)
  // 先落地服务端回执，再刷全表；列表刷新失败也不让新群在左栏消失。
  groupState.update((current) => ({
    ...current,
    groups: [mapGroup(created, current.currentUserId), ...current.groups.filter((g) => g.id !== created.id)],
  }))
  await refreshGroups()
  return created.id
}

/** 发群消息后刷新，消息列表与左栏摘要一起更新。 */
export async function sendGroupMessage(groupId: string, body: string): Promise<void> {
  await collaboration.groups.messages.send(groupId, body, uid())
  await refreshGroups()
}