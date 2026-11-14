// SidePanel —— 右侧停靠工作面板（工作台 + 任务 / 记忆 / 应用 / 通讯）。
//
// 2026-11-12 人工指示：去掉「本机 / 资源」标签页，两页内容合成一条工作台；
// 面板底部放入口，点进去像导航栈一样换页（返回头回工作台）。

import { Text, View, effect, signal } from "nsh"
import { StyledButton } from "../../../components/src/kit/kit"
import { Icons, type IconsName } from "../../../components/src/Icons"
import type { AppId, Bot } from "../data"
import { collaboration, collaborationEvent } from "../bridge"
import type { CollaborationGroup, LiveTask, TaskResumeResult } from "../bridge"
import { uid } from "../lib"
import {
  PANEL,
  Overview,
  TasksPage,
  MemoryPage,
  AppsPage,
  CommsPage,
} from "./SidePanelTabs"
import TaskDetailPage from "./TaskDetailPage"
import AssistantGroupsPage, { cancellationIdempotencyKey, type AssistantGroupsViewData, type GroupView } from "./AssistantGroupsPage"

export type SidePanelPage = "tasks" | "memory" | "apps" | "comms" | "groups"

const PAGES: { id: SidePanelPage; label: string; icon: IconsName }[] = [
  { id: "tasks", label: "任务", icon: "list-checks" },
  { id: "memory", label: "记忆", icon: "book" },
  { id: "apps", label: "应用", icon: "plug" },
  { id: "comms", label: "通讯", icon: "message-circle" },
  { id: "groups", label: "助理群组", icon: "users" },
]

/* ------------------------------------------------------------------ 面板 */

/** 右侧工作面板。`visible` 为访问器（C-28）：桌面 = 停靠列（396），移动 = 占满整行。 */
export default function SidePanel(props: {
  visible: () => boolean
  onClose: () => void
  /** 桌面 = 停靠列；移动 = 占满整行（整页）。 */
  desktop: boolean | (() => boolean)
  /** 当前助理（工作台的屏幕与当前任务作用对象）。 */
  bot?: () => Bot | undefined
  /** 与设置 → 连接器同一份真源。 */
  connections: () => Record<AppId, boolean>
  setConnection: (app: AppId, on: boolean) => void
  navigation?: () => { seq: number; task?: LiveTask } | null
  onContinueTask: (task: LiveTask) => void
  onResumeTask: (id: string) => void
  resumeResult: () => TaskResumeResult | null
}) {
  const isDesk = () => (typeof props.desktop === "function" ? (props.desktop as () => boolean)() : !!props.desktop)
  /** null = 工作台；其余 = 栈里推入的一页。 */
  const page = signal<SidePanelPage | null>(null)
  /** 任务详情：在任意页上再推一层（铺满内容区，自带返回头）。 */
  const detail = signal<LiveTask | null>(null)
  const groupsData = signal<AssistantGroupsViewData>({ groups: [], assistants: [], currentUserId: "", loading: false })
  let groupsRequest = 0
  let groupsPageActive = false
  let groupsRefreshTimer: ReturnType<typeof setTimeout> | null = null
  const refreshGroups = async () => {
    const request = ++groupsRequest
    groupsData.update((current) => ({ ...current, loading: true, error: undefined }))
    try {
      const response = await collaboration.groups.list()
      if (request !== groupsRequest) return
      groupsData.set({
        ...response,
        loading: false,
        groups: response.groups.map((group: CollaborationGroup): GroupView => ({
          id: group.id,
          title: group.title,
          ownerUserId: group.ownerUserId,
          revision: group.revision,
          members: group.members,
          messages: group.messages.map((message) => ({ ...message, createdAt: String(message.createdAt), attachments: message.attachments ?? [] })),
          tasks: group.tasks.map((task) => ({
            id: task.id,
            runId: task.runId ?? undefined,
            title: task.title,
            createdBy: task.createdBy === response.currentUserId ? "你" : task.createdBy,
            assignedTo: task.assignedTo,
            status: task.status,
            canCancel: task.canCancel,
            canResume: task.canResume,
            contextAccess: task.contextAccess,
            contextExpiresAt: task.contextExpiresAt == null ? undefined : String(task.contextExpiresAt),
          })),
        })),
      })
    } catch (error) {
      if (request !== groupsRequest) return
      groupsData.update((current) => ({ ...current, loading: false, error: error instanceof Error ? error.message : "群组加载失败" }))
    }
  }
  const setGroupsError = (error: unknown) => {
    groupsData.update((current) => ({ ...current, error: error instanceof Error ? error.message : "协作请求失败" }))
  }
  const createGroup = (input: { title: string; memberIds: string[] }) => {
    void collaboration.groups.create({ ...input, idempotencyKey: uid() }).then(refreshGroups).catch(setGroupsError)
  }
  const sendGroupMessage = (groupId: string, body: string) => {
    void collaboration.groups.messages.send(groupId, body, uid()).then(refreshGroups).catch(setGroupsError)
  }
  const createGroupAssignment = async (input: { groupId: string; title: string; recipientAgentId: string; previewId: string; idempotencyKey: string }) => {
    try {
      const result = await collaboration.assignments.create(input)
      void refreshGroups()
      return result
    } catch (error) {
      setGroupsError(error)
      throw error
    }
  }
  const cancelGroupAssignment = async (groupId: string, assignmentId: string) => {
    try {
      await collaboration.assignments.cancel({ groupId, assignmentId, idempotencyKey: cancellationIdempotencyKey(assignmentId) })
      await refreshGroups()
    } catch (error) {
      setGroupsError(error)
    }
  }

  effect(() => {
    const active = page() === "groups" && props.visible()
    const event = collaborationEvent()
    if (!active) {
      groupsPageActive = false
      if (groupsRefreshTimer) clearTimeout(groupsRefreshTimer)
      groupsRefreshTimer = null
      return
    }
    if (!groupsPageActive) {
      groupsPageActive = true
      void refreshGroups()
      return
    }
    if (event) {
      if (groupsRefreshTimer) clearTimeout(groupsRefreshTimer)
      groupsRefreshTimer = setTimeout(() => {
        groupsRefreshTimer = null
        void refreshGroups()
      }, 120)
    }
  })
  let handledNavigation = 0
  effect(() => {
    const request = props.navigation?.()
    if (!request || request.seq <= handledNavigation) return
    handledNavigation = request.seq
    page.set("tasks")
    detail.set(request.task ?? null)
  })
  const pageMeta = () => PAGES.find((p) => p.id === page())
  const title = () => (page() === null ? "工作台" : pageMeta()?.label ?? "工作台")

  return (
    <If when={props.visible()}>
      <View
        style={{
          // 停靠 = 桌面 396 / 移动整行。
          flexShrink: 0,
          width: isDesk() ? 396 : "100%",
          flex: isDesk() ? 0 : 1,
          minWidth: isDesk() ? 396 : undefined,
          flexDirection: "column",
          backgroundColor: PANEL,
          borderLeftWidth: isDesk() ? 1 : 0,
          borderLeftColor: "rgba(0,0,0,0.06)",
          overflow: "hidden",
        }}
      >
        {/* 头：返回（子页）+ 标题 + 关闭（条底不画分隔线）。 */}
        <View
          style={{
            flexShrink: 0,
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            paddingHorizontal: 12,
            paddingTop: 12,
            paddingBottom: 10,
            gap: 8,
          }}
        >
          <View style={{ flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: 4 }}>
            <If when={page() !== null}>
              <StyledButton
                label="返回"
                icon="chevron-left"
                iconOnly
                variant={2}
                size="sm"
                onPress={() => {
                  detail.set(null)
                  page.set(null)
                }}
              />
            </If>
            <View style={{ minWidth: 0, flexDirection: "row", alignItems: "center", gap: 6 }}>
              {pageMeta() && <Icons name={pageMeta()!.icon} size={15} color="rgba(0,0,0,0.5)" />}
              <Text style={{ numberOfLines: 1, fontSize: 13.5, fontWeight: "600", color: "#111" }}>
                {title()}
              </Text>
            </View>
          </View>

          <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
            <StyledButton label="关闭" icon="x" iconOnly variant={2} size="sm" onPress={props.onClose} />
          </View>
        </View>

        {/* 页面栈：一次只挂一页（离开即卸载，页面内的临时状态随之清掉）。 */}
        <View style={{ flex: 1, minHeight: 0, position: "relative", overflow: "hidden" }}>
          <If when={page() === null}>
            <Overview bot={props.bot} />
          </If>
          <If when={page() === "tasks"}>
            <TasksPage
              onOpen={(t) => detail.set(t)}
              onContinue={props.onContinueTask}
              onResume={props.onResumeTask}
              resumeResult={props.resumeResult}
            />
          </If>
          <If when={page() === "memory"}>
            <MemoryPage bot={props.bot} />
          </If>
          <If when={page() === "apps"}>
            <AppsPage connections={props.connections} setConnection={props.setConnection} />
          </If>
          <If when={page() === "comms"}>
            <CommsPage />
          </If>
          <If when={page() === "groups"}>
            <AssistantGroupsPage
              data={() => groupsData()}
              onRefresh={() => { void refreshGroups() }}
              onCreateGroup={createGroup}
              onSendMessage={sendGroupMessage}
              onPreview={collaboration.context.preview}
              onCreateAssignment={createGroupAssignment}
              onCancel={cancelGroupAssignment}
            />
          </If>

          {/* 任务详情：铺满内容区的一层页面（返回回到来源页）。 */}
          <TaskDetailPage target={() => detail()} onClose={() => detail.set(null)} scrollbar={false} />
        </View>

        {/* 底部图标：任务 / 记忆 / 应用 / 通讯 / 助理群组。 */}
        <View
          style={{
            flexShrink: 0,
            flexDirection: "row",
            alignItems: "stretch",
            gap: 4,
            paddingHorizontal: 6,
            paddingTop: 6,
            paddingBottom: 8,
            borderTopWidth: 1,
            borderTopColor: "rgba(0,0,0,0.06)",
            backgroundColor: PANEL,
          }}
        >
          {PAGES.map((item) => (
            <View
              onPress={() => {
                detail.set(null)
                page.set(item.id)
              }}
              role="button"
              accessibilityLabel={item.label}
              style={{
                flex: 1,
                minWidth: 0,
                alignItems: "center",
                justifyContent: "center",
                gap: 3,
                paddingVertical: 6,
                borderRadius: 10,
                backgroundColor: page() === item.id ? "rgba(0,0,0,0.05)" : "transparent",
              }}
            >
              <Icons
                name={item.icon}
                size={19}
                color={page() === item.id ? "#111" : "rgba(0,0,0,0.45)"}
              />
              <Text
                style={{
                  numberOfLines: 1,
                  fontSize: 10.5,
                  fontWeight: page() === item.id ? "600" : "500",
                  color: page() === item.id ? "#111" : "rgba(0,0,0,0.5)",
                }}
              >
                {item.label}
              </Text>
            </View>
          ))}
        </View>
      </View>
    </If>
  )
}
