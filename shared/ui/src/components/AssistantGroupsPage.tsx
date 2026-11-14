// 助理群组与委派界面。这里仅呈现由上层 API/bridge 映射好的 UI view model；
// 不创建执行状态机、不推断审批/恢复资格，也不自行判断临时授权是否到期。
import { signal, Text, View } from "nsh"
import { StyledButton } from "../../../components/src/kit/kit"
import { Modal } from "../../../components/src/kit/kit-overlays"
import { Input as KitInput } from "../../../components/src/kit/kit-forms"
import { ScrollShadow } from "../../../components/src/kit/kit-controls"
import { Icons } from "../../../components/src/Icons"
import { uid } from "../lib"
import type { CollaborationAssignmentResult, CollaborationContextPreview, CollaborationRequestError } from "../bridge"

export type GroupMemberView = {
  id: string
  name: string
  actorType: "user" | "assistant"
  role: "owner" | "coordinator" | "member" | "observer"
  status: string
}

export type GroupMessageView = {
  id: string
  senderId: string
  senderName: string
  senderType: "user" | "assistant"
  body: string
  createdAt: string
  attachments: { id: string; name: string }[]
}

export type GroupTaskView = {
  id: string
  runId?: string
  title: string
  createdBy: string
  assignedTo: string
  status: string
  canCancel: boolean
  canResume: boolean
  approval?: { required: boolean; summary?: string }
  contextAccess: "active" | "revoked" | "limited"
  contextExpiresAt?: string
}

export type GroupView = {
  id: string
  title: string
  ownerUserId: string
  revision: number
  members: GroupMemberView[]
  messages: GroupMessageView[]
  tasks: GroupTaskView[]
}

export type AssistantGroupsViewData = {
  groups: GroupView[]
  assistants: { id: string; name: string }[]
  currentUserId: string
  loading: boolean
  error?: string
}

export type CreateGroupInput = { title: string; memberIds: string[] }
export type PreviewInput = {
  groupId: string
  recipientAgentId: string
  messageIds: string[]
  attachmentIds: string[]
  requestedActions: string[]
}
export type CreateAssignmentInput = {
  groupId: string
  title: string
  recipientAgentId: string
  previewId: string
  idempotencyKey: string
}

const ACTIONS = [
  { id: "read_context", label: "阅读所选消息与附件" },
  { id: "summarize", label: "整理摘要" },
  { id: "draft", label: "起草建议供群组讨论" },
]

export function roleLabel(role: GroupMemberView["role"]): string {
  return role === "owner" ? "群主" : role === "coordinator" ? "协调者" : role === "member" ? "成员" : "观察者"
}

export function assignmentStatusLabel(status: string): string {
  const labels: Record<string, string> = {
    pending: "待接受",
    queued: "排队中",
    running: "运行中",
    waiting_approval: "等待用户审批",
    waiting_user: "等待用户输入",
    interrupted: "已中断",
    succeeded: "已完成",
    completed: "已完成",
    failed: "失败",
    declined: "已拒绝",
    cancel_requested: "取消请求中",
    cancelled: "已取消",
  }
  return labels[status] ?? status
}

export function isTransientCollaborationError(error: unknown): boolean {
  if (!(error instanceof Error)) return false
  const typed = error as CollaborationRequestError
  return typed.code === "network_failure" && typed.retryable === true
}

export function collaborationKeyAfterReviewChange(currentKey: string, hadReview: boolean, nextKey: () => string = uid): string {
  return hadReview ? nextKey() : currentKey
}

export function cancellationIdempotencyKey(assignmentId: string): string {
  return `collab-cancel:${assignmentId}`
}

export function accessLabel(task: GroupTaskView): string {
  if (task.contextAccess === "revoked") return "上下文访问已撤销（服务端确认）"
  if (task.contextAccess === "limited") {
    return `上下文访问有限期有效${task.contextExpiresAt ? ` · 至 ${task.contextExpiresAt}` : ""}（服务端策略）`
  }
  return "上下文访问由服务端持续校验；任务结束后撤销"
}

export default function AssistantGroupsPage(props: {
  data: () => AssistantGroupsViewData
  onRefresh: () => void
  onCreateGroup: (input: CreateGroupInput) => void
  onSendMessage: (groupId: string, body: string) => void
  onPreview: (input: PreviewInput) => Promise<CollaborationContextPreview>
  onCreateAssignment: (input: CreateAssignmentInput) => Promise<CollaborationAssignmentResult>
  onCancel: (groupId: string, assignmentId: string) => void
}) {
  const activeId = signal("")
  const composer = signal("")
  const createOpen = signal(false)
  const createTitle = signal("")
  const selectedMembers = signal<string[]>([])
  const delegateOpen = signal(false)
  const taskTitle = signal("")
  const assignee = signal("")
  const selectedMessages = signal<string[]>([])
  const selectedAttachments = signal<string[]>([])
  const allowedActions = signal<string[]>(["read_context"])
  const requestKey = signal("")
  const preview = signal<CollaborationContextPreview | null>(null)
  const previewStale = signal(false)
  const previewBusy = signal(false)
  const assignmentBusy = signal(false)
  const delegateError = signal("")
  const assignmentNotice = signal("")

  const groups = () => props.data().groups
  const selectedGroup = () => groups().find((g) => g.id === activeId()) ?? groups()[0]
  const messages = () => selectedGroup()?.messages ?? []
  const tasks = () => selectedGroup()?.tasks ?? []
  const canCreate = () => !!selectedGroup() && selectedGroup()!.members.some(
    (m) => m.id === props.data().currentUserId && (m.role === "owner" || m.role === "coordinator"),
  )
  const openDelegate = () => {
    selectedMessages.set([])
    selectedAttachments.set([])
    allowedActions.set(["read_context"])
    taskTitle.set("")
    assignee.set("")
    requestKey.set(uid())
    preview.set(null)
    previewStale.set(false)
    delegateError.set("")
    assignmentNotice.set("")
    delegateOpen.set(true)
  }
  const toggle = (state: ReturnType<typeof signal<string[]>>, value: string) => {
    const old = state() ?? []
    state.set(old.includes(value) ? old.filter((x) => x !== value) : [...old, value])
  }
  const invalidatePreview = () => {
    const hadReview = !!preview() || previewStale()
    preview.set(null)
    previewStale.set(false)
    delegateError.set("")
    requestKey.set(collaborationKeyAfterReviewChange(requestKey(), hadReview))
  }
  const toggleMessage = (message: GroupMessageView) => {
    toggle(selectedMessages, message.id)
    invalidatePreview()
  }
  const submitGroup = () => {
    const title = createTitle().trim()
    if (!title) return
    props.onCreateGroup({ title, memberIds: selectedMembers() })
    createOpen.set(false)
    createTitle.set("")
    selectedMembers.set([])
  }
  const sendMessage = () => {
    const body = composer().trim()
    const group = selectedGroup()
    if (!body || !group) return
    props.onSendMessage(group.id, body)
    composer.set("")
  }
  const previewScope = () => JSON.stringify([
    selectedGroup()?.id,
    assignee(),
    selectedMessages(),
    selectedAttachments(),
    allowedActions(),
  ])
  const requestPreview = async () => {
    const group = selectedGroup()
    if (!group || !assignee() || !selectedMessages().length) return
    const scope = previewScope()
    const refreshingStalePreview = previewStale()
    delegateError.set("")
    previewBusy.set(true)
    try {
      const result = await props.onPreview({
        groupId: group.id,
        recipientAgentId: assignee(),
        messageIds: selectedMessages(),
        attachmentIds: selectedAttachments(),
        requestedActions: allowedActions(),
      })
      if (scope !== previewScope()) return
      if (result.state !== "preview_only" || result.recipientAgentId !== assignee()) {
        delegateError.set("服务端预览与当前接收助理不一致，请重新预览。")
        previewStale.set(!!preview())
        return
      }
      if (refreshingStalePreview) requestKey.set(collaborationKeyAfterReviewChange(requestKey(), true))
      preview.set(result)
      previewStale.set(false)
    } catch (error) {
      delegateError.set(error instanceof Error ? error.message : "预览失败，请重试。")
    } finally {
      previewBusy.set(false)
    }
  }
  const submitDelegate = async () => {
    const group = selectedGroup()
    const title = taskTitle().trim()
    const confirmedPreview = preview()
    if (!group || !title || !assignee() || !confirmedPreview || previewStale() || confirmedPreview.recipientAgentId !== assignee()) return
    delegateError.set("")
    assignmentBusy.set(true)
    try {
      const created = await props.onCreateAssignment({
        groupId: group.id,
        title,
        recipientAgentId: assignee(),
        previewId: confirmedPreview.previewId,
        idempotencyKey: requestKey(),
      })
      assignmentNotice.set(`任务已创建：${assignmentStatusLabel(created.status)}（服务端已确认）`)
      delegateOpen.set(false)
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error || "创建任务失败")
      delegateError.set(message)
      if (!isTransientCollaborationError(error)) previewStale.set(true)
    } finally {
      assignmentBusy.set(false)
    }
  }

  return (
    <View style={{ flex: 1, minHeight: 0, flexDirection: "row", backgroundColor: "#FAFAF9" }}>
      <View style={{ width: 180, flexShrink: 0, borderRightWidth: 1, borderRightColor: "rgba(0,0,0,0.06)", padding: 10, gap: 8 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
          <Text style={{ flex: 1, fontSize: 13, fontWeight: "600", color: "#111" }}>助理群组</Text>
          <StyledButton label="新建群组" variant={2} size="sm" onPress={() => createOpen.set(true)} />
        </View>
        <If when={props.data().error}>
          <Text style={{ fontSize: 11.5, color: "#B03030" }}>{props.data().error}</Text>
        </If>
        <ScrollShadow style={{ flex: 1, minHeight: 0 }} edge="#FAFAF9" scrollbar={false} contentStyle={{ gap: 4 }}>
          {groups().map((group) => (
            <View
              onPress={() => { activeId.set(group.id); composer.set("") }}
              role="button"
              accessibilityLabel={`打开群组 ${group.title}`}
              style={{ padding: 10, borderRadius: 10, backgroundColor: selectedGroup()?.id === group.id ? "#ECECE8" : "transparent", gap: 3 }}
            >
              <Text style={{ numberOfLines: 1, fontSize: 12.5, fontWeight: "600", color: "#171717" }}>{group.title}</Text>
              <Text style={{ fontSize: 10.5, color: "rgba(0,0,0,0.45)" }}>{group.members.length} 位成员 · {group.tasks.length} 项任务</Text>
            </View>
          ))}
          <If when={!groups().length && !props.data().loading}>
            <Text style={{ padding: 8, fontSize: 11.5, lineHeight: 16, color: "rgba(0,0,0,0.45)" }}>还没有群组。创建群组后，可邀请已配置的助理协作。</Text>
          </If>
        </ScrollShadow>
        <StyledButton label={props.data().loading ? "刷新中…" : "刷新"} variant={4} size="sm" disabled={() => props.data().loading} onPress={props.onRefresh} />
      </View>

      <View style={{ flex: 1, minWidth: 0, minHeight: 0 }}>
        <If when={!!selectedGroup()} else={<EmptyGroup loading={props.data().loading} />}>
          <View style={{ flex: 1, minHeight: 0 }}>
            <ScrollShadow style={{ flex: 1, minHeight: 0 }} edge="#FAFAF9" scrollbar={false} contentStyle={{ padding: 14, gap: 12 }}>
              <View style={{ gap: 8 }}>
                <Text style={{ fontSize: 16, fontWeight: "600", color: "#111" }}>{selectedGroup()?.title}</Text>
                <Text style={{ fontSize: 11.5, color: "rgba(0,0,0,0.48)" }}>群组成员 · 群主为人类用户</Text>
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
                  {selectedGroup()?.members.map((member) => (
                    <View style={{ paddingHorizontal: 9, paddingVertical: 6, borderRadius: 9, backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "rgba(0,0,0,0.07)" }}>
                      <Text style={{ fontSize: 11.5, color: "#242424" }}>{member.name} · {member.actorType === "user" ? "人类用户" : "助理"} · {roleLabel(member.role)} · {member.status}</Text>
                    </View>
                  ))}
                </View>
              </View>

              <View style={{ height: 1, backgroundColor: "rgba(0,0,0,0.07)" }} />
              <View style={{ gap: 8 }}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                  <Text style={{ flex: 1, fontSize: 13, fontWeight: "600", color: "#111" }}>群组对话</Text>
                  <Text style={{ fontSize: 10.5, color: "rgba(0,0,0,0.42)" }}>人类与助理消息明确区分</Text>
                </View>
                <If when={!messages().length}>
                  <Text style={{ fontSize: 12, color: "rgba(0,0,0,0.45)" }}>还没有消息。可以先讨论，再选择需要交给助理的上下文。</Text>
                </If>
                {messages().map((message) => {
                  const userMessage = message.senderType === "user"
                  return (
                    <View style={{ alignSelf: userMessage ? "flex-end" : "flex-start", maxWidth: "88%", padding: 10, borderRadius: 12, backgroundColor: userMessage ? "#E9F0FF" : "#FFFFFF", borderWidth: 1, borderColor: userMessage ? "#DCE7FF" : "rgba(0,0,0,0.06)", gap: 4 }}>
                      <Text style={{ fontSize: 10.5, fontWeight: "600", color: userMessage ? "#2457C5" : "#636363" }}>{userMessage ? "用户" : "助理"} · {message.senderName} · {message.createdAt}</Text>
                      <Text style={{ fontSize: 12.5, lineHeight: 17, color: "#171717" }}>{message.body}</Text>
                      {message.attachments.map((attachment) => (
                        <Text style={{ fontSize: 11, color: "#4A5E84" }}>附件：{attachment.name} · 引用</Text>
                      ))}
                    </View>
                  )
                })}
              </View>

              <View style={{ height: 1, backgroundColor: "rgba(0,0,0,0.07)" }} />
              <View style={{ gap: 8 }}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                  <Text style={{ flex: 1, fontSize: 13, fontWeight: "600", color: "#111" }}>群组任务 · 复用 Run</Text>
                  <StyledButton label="从所选上下文分派" variant={0} size="sm" disabled={!canCreate()} onPress={openDelegate} />
                </View>
                <If when={assignmentNotice()}>
                  <Text style={{ fontSize: 11, color: "#27734A" }}>{assignmentNotice()}</Text>
                </If>
                <If when={!tasks().length}>
                  <Text style={{ fontSize: 12, color: "rgba(0,0,0,0.45)" }}>暂无任务。分派时只会包含你在预览中选择的消息和附件，不会附带整段群聊。</Text>
                </If>
                {tasks().map((task) => (
                  <View style={{ padding: 11, borderRadius: 11, backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "rgba(0,0,0,0.06)", gap: 6 }}>
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                      <Text style={{ flex: 1, fontSize: 12.5, fontWeight: "600", color: "#171717" }}>{task.title}</Text>
                      <Text style={{ fontSize: 10.5, color: task.status === "cancel_requested" ? "#8A5B13" : "rgba(0,0,0,0.5)" }}>{assignmentStatusLabel(task.status)}</Text>
                    </View>
                    <Text style={{ fontSize: 11, color: "rgba(0,0,0,0.55)" }}>发起人：{task.createdBy} · 负责人：{task.assignedTo}</Text>
                    <Text style={{ fontSize: 10.5, color: "rgba(0,0,0,0.45)" }}>{task.runId ? `Run：${task.runId} · ` : "执行尚未开始 · "}{accessLabel(task)}</Text>
                    <If when={task.approval?.required}>
                      <Text style={{ fontSize: 11, color: "#8A5B13" }}>此操作需要用户针对具体内容确认：{task.approval?.summary ?? "待服务端提供确认详情"}</Text>
                    </If>
                    <View style={{ flexDirection: "row", justifyContent: "flex-end", gap: 8 }}>
                      <If when={task.canResume}>
                        <Text style={{ alignSelf: "center", fontSize: 10.5, color: "rgba(0,0,0,0.45)" }}>可续跑资格由服务端提供</Text>
                      </If>
                      <If when={task.canCancel && task.status !== "cancel_requested"}>
                        <StyledButton label="取消任务" variant={6} size="sm" onPress={() => props.onCancel(selectedGroup()!.id, task.id)} />
                      </If>
                      <If when={task.status === "cancel_requested"}>
                        <Text style={{ alignSelf: "center", fontSize: 11, color: "#8A5B13" }}>取消请求中…</Text>
                      </If>
                    </View>
                  </View>
                ))}
              </View>
              <If when={!!selectedGroup() && selectedGroup()!.members.some((m) => m.role === "observer")}>
                <Text style={{ fontSize: 10.5, color: "rgba(0,0,0,0.42)" }}>群组角色和助理消息都不构成用户审批；需要审批时，只接受用户本人对具体动作与内容的确认。</Text>
              </If>
            </ScrollShadow>

            <View style={{ flexShrink: 0, flexDirection: "row", alignItems: "center", gap: 8, padding: 10, borderTopWidth: 1, borderTopColor: "rgba(0,0,0,0.06)" }}>
              <KitInput value={() => composer()} onChange={(v: string) => composer.set(v)} placeholder="发消息给群组…" />
              <StyledButton label="发送" variant={0} size="sm" disabled={() => !composer().trim()} onPress={sendMessage} />
            </View>
          </View>
        </If>
      </View>

      <Modal open={() => createOpen()} onClose={() => createOpen.set(false)} width={440} padding={0}>
        <View style={{ padding: 18, gap: 12 }}>
          <Text style={{ fontSize: 16, fontWeight: "600", color: "#111" }}>创建助理群组</Text>
          <KitInput value={() => createTitle()} onChange={(v: string) => createTitle.set(v)} placeholder="群组名称" />
          <Text style={{ fontSize: 11.5, color: "rgba(0,0,0,0.5)" }}>群主由当前人类用户担任。选择要加入的助理；创建后仍可按权限规则管理成员。</Text>
          <View style={{ gap: 4 }}>
            {props.data().assistants.map((agent) => (
              <View onPress={() => toggle(selectedMembers, agent.id)} role="checkbox" accessibilityLabel={`${selectedMembers().includes(agent.id) ? "已选择" : "选择"} ${agent.name}`} style={{ flexDirection: "row", alignItems: "center", gap: 8, padding: 8, borderRadius: 8, backgroundColor: selectedMembers().includes(agent.id) ? "#EEF3FF" : "transparent" }}>
                <Icons name={selectedMembers().includes(agent.id) ? "check" : "circle"} size={14} color={selectedMembers().includes(agent.id) ? "#2457C5" : "rgba(0,0,0,0.35)"} />
                <Text style={{ fontSize: 12.5, color: "#222" }}>{agent.name}</Text>
              </View>
            ))}
          </View>
          <View style={{ flexDirection: "row", justifyContent: "flex-end", gap: 8 }}>
            <StyledButton label="返回" variant={4} size="sm" onPress={() => createOpen.set(false)} />
            <StyledButton label="创建群组" variant={0} size="sm" disabled={() => !createTitle().trim()} onPress={submitGroup} />
          </View>
        </View>
      </Modal>

      <Modal open={() => delegateOpen()} onClose={() => delegateOpen.set(false)} width={520} padding={0}>
        <View style={{ padding: 18, gap: 10 }}>
          <Text style={{ fontSize: 16, fontWeight: "600", color: "#111" }}>委派前确认共享范围</Text>
          <Text style={{ fontSize: 11.5, lineHeight: 17, color: "rgba(0,0,0,0.55)" }}>默认只读，不包含整段群聊。只把下方明确勾选的消息与附件放入 context bundle；附件仅传引用，服务端每次读取都会校验授权。</Text>
          <KitInput value={() => taskTitle()} onChange={(v: string) => taskTitle.set(v)} placeholder="任务标题" />
          <View style={{ gap: 4 }}>
            <Text style={{ fontSize: 11.5, fontWeight: "600", color: "#333" }}>接收助理</Text>
            {props.data().assistants.map((agent) => (
              <View onPress={() => { assignee.set(agent.id); invalidatePreview() }} role="radio" accessibilityLabel={`分配给 ${agent.name}`} style={{ flexDirection: "row", alignItems: "center", gap: 7, padding: 7, borderRadius: 8, backgroundColor: assignee() === agent.id ? "#EEF3FF" : "transparent" }}>
                <Icons name={assignee() === agent.id ? "check" : "circle"} size={13} color={assignee() === agent.id ? "#2457C5" : "rgba(0,0,0,0.35)"} />
                <Text style={{ fontSize: 12, color: "#222" }}>{agent.name}</Text>
              </View>
            ))}
          </View>
          <ScrollShadow style={{ maxHeight: 180 }} edge="#FFFFFF" scrollbar={false} contentStyle={{ gap: 4 }}>
            {messages().map((message) => (
              <View style={{ padding: 8, borderRadius: 8, backgroundColor: selectedMessages().includes(message.id) ? "#EEF3FF" : "#F7F7F5", gap: 3 }}>
                <View onPress={() => toggleMessage(message)} role="checkbox" accessibilityLabel={`${selectedMessages().includes(message.id) ? "已选择" : "选择"} ${message.senderName} 的消息`} style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
                  <Icons name={selectedMessages().includes(message.id) ? "check" : "circle"} size={12} color={selectedMessages().includes(message.id) ? "#2457C5" : "rgba(0,0,0,0.35)"} />
                  <Text style={{ fontSize: 10.5, fontWeight: "600", color: message.senderType === "user" ? "#2457C5" : "#666" }}>{message.senderType === "user" ? "用户消息" : "助理消息"} · {message.senderName}</Text>
                </View>
                <Text style={{ numberOfLines: 2, fontSize: 11.5, color: "#222" }}>{message.body}</Text>
                {message.attachments.map((file) => (
                  <View onPress={() => { toggle(selectedAttachments, file.id); invalidatePreview() }} role="checkbox" accessibilityLabel={`${selectedAttachments().includes(file.id) ? "已选择" : "选择"} 附件 ${file.name}`} style={{ flexDirection: "row", alignItems: "center", gap: 5, paddingTop: 2 }}>
                    <Icons name={selectedAttachments().includes(file.id) ? "check" : "paperclip"} size={12} color="#4A5E84" />
                    <Text style={{ fontSize: 10.5, color: "#4A5E84" }}>{file.name} · 仅引用</Text>
                  </View>
                ))}
              </View>
            ))}
          </ScrollShadow>
          <View style={{ padding: 10, borderRadius: 10, backgroundColor: "#F6F6F3", gap: 6 }}>
            <Text style={{ fontSize: 11.5, fontWeight: "600", color: "#333" }}>接收助理可执行的动作</Text>
            {ACTIONS.map((action) => (
              <View onPress={() => { toggle(allowedActions, action.id); invalidatePreview() }} role="checkbox" accessibilityLabel={`${allowedActions().includes(action.id) ? "已允许" : "允许"} ${action.label}`} style={{ flexDirection: "row", alignItems: "center", gap: 7 }}>
                <Icons name={allowedActions().includes(action.id) ? "check" : "circle"} size={13} color={allowedActions().includes(action.id) ? "#2457C5" : "rgba(0,0,0,0.35)"} />
                <Text style={{ fontSize: 11.5, color: "#333" }}>{action.label}</Text>
              </View>
            ))}
            <Text style={{ fontSize: 10.5, lineHeight: 15, color: "rgba(0,0,0,0.48)" }}>默认只读；群组消息和助理回复都不是审批。购买、对外发送或权限变更，仍须由用户本人对具体动作和内容确认。</Text>
          </View>
          <If when={delegateError()}>
            <Text style={{ fontSize: 11, color: "#B03030" }}>{delegateError()}</Text>
          </If>
          <If when={!!delegateError() && isTransientCollaborationError(delegateError()) && !previewStale()}>
            <Text style={{ fontSize: 10.5, color: "#8A5B13" }}>暂时网络失败；可安全使用同一请求键重试。</Text>
          </If>
          <If when={preview()}>
            <View style={{ padding: 10, borderRadius: 10, borderWidth: 1, borderColor: "#D9E2F2", backgroundColor: "#F6F8FC", gap: 6 }}>
              <Text style={{ fontSize: 11.5, fontWeight: "600", color: "#263B5A" }}>服务端预览 · 不授予访问权限</Text>
              <If when={previewStale()}>
                <Text style={{ fontSize: 10.5, color: "#9A3B2E" }}>此预览已失效。以下摘要仅供查看，旧 previewId 不会再次提交；请重新预览后再确认。</Text>
              </If>
              <Text style={{ fontSize: 10.5, color: "#4A5565" }}>接收助理：{preview()?.recipientAgentId} · 范围：{preview()?.accessMode === "read_only" ? "只读" : "限定动作"}</Text>
              {preview()?.items.map((item) => (
                <View style={{ gap: 2 }}>
                  <Text style={{ fontSize: 10.5, fontWeight: "600", color: "#333" }}>{item.kind === "message" ? "消息" : "附件"} · {item.label}{item.mimeType ? ` · ${item.mimeType}` : ""} · 只读</Text>
                  {item.safeExcerpt && <Text style={{ fontSize: 10.5, lineHeight: 14, color: "#4A4A4A" }}>{item.safeExcerpt}</Text>}
                </View>
              ))}
              <Text style={{ fontSize: 10.5, color: "#4A5565" }}>请求动作：{preview()?.requestedActions.join("、") || "无"}</Text>
              <Text style={{ fontSize: 10.5, color: "#4A5565" }}>生效动作：{preview()?.effectiveActions.join("、") || "无"}</Text>
              <If when={!!preview()?.deniedActions.length}>
                <Text style={{ fontSize: 10.5, color: "#9A3B2E" }}>未允许：{preview()?.deniedActions.join("、")}</Text>
              </If>
              <Text style={{ fontSize: 10.5, color: "#4A5565" }}>预览有效至：{preview()?.previewExpiresAt} · 创建后访问上限：{preview()?.accessTtlMaxSeconds} 秒（以服务端回执为准）</Text>
              <Text style={{ fontSize: 10.5, color: "#4A5565" }}>创建时服务端会重新校验所选内容；本预览本身不开放读取。</Text>
            </View>
          </If>
          <Text style={{ fontSize: 10.5, lineHeight: 15, color: "rgba(0,0,0,0.48)" }}>实际访问期限与撤销状态以服务端回执为准；页面不使用本地倒计时推断权限。</Text>
          <View style={{ flexDirection: "row", justifyContent: "flex-end", gap: 8 }}>
            <StyledButton label="返回修改" variant={4} size="sm" onPress={() => delegateOpen.set(false)} />
            <If when={!preview()}>
              <StyledButton label={previewBusy() ? "生成预览…" : "预览共享范围"} variant={0} size="sm" disabled={() => previewBusy() || !assignee() || !selectedMessages().length || !allowedActions().length} onPress={requestPreview} />
            </If>
            <If when={!!preview() && previewStale()}>
              <StyledButton label={previewBusy() ? "重新预览中…" : "重新预览"} variant={0} size="sm" disabled={() => previewBusy() || !assignee() || !selectedMessages().length} onPress={requestPreview} />
            </If>
            <If when={!!preview() && !previewStale()}>
              <StyledButton label={assignmentBusy() ? "正在创建…" : delegateError() && isTransientCollaborationError(delegateError()) ? "重试确认" : "确认所选内容并分派"} variant={0} size="sm" disabled={() => assignmentBusy() || !taskTitle().trim() || !assignee() || !selectedMessages().length || !allowedActions().length} onPress={submitDelegate} />
            </If>
          </View>
        </View>
      </Modal>
    </View>
  )
}

function EmptyGroup(props: { loading: boolean }) {
  return (
    <View style={{ flex: 1, alignItems: "center", justifyContent: "center", gap: 8, padding: 24 }}>
      <Icons name="users" size={24} color="rgba(0,0,0,0.32)" />
      <Text style={{ fontSize: 13, fontWeight: "600", color: "#222" }}>{props.loading ? "正在载入群组…" : "选择一个群组"}</Text>
      <Text style={{ fontSize: 11.5, lineHeight: 16, color: "rgba(0,0,0,0.46)", textAlign: "center" }}>群组、消息与任务状态由服务端提供。</Text>
    </View>
  )
}
