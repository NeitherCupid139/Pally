// 单个助理群组的会话与委派界面（群组切换在左栏，这里只渲染选中的群）。
// 这里仅呈现由上层 API/bridge 映射好的 UI view model；
// 不创建执行状态机、不推断审批/恢复资格，也不自行判断临时授权是否到期。
import { signal, Text, View, windowSize, type JSX } from "nsgo"
import { StyledButton } from "../../../components/src/kit/kit"
import { MOTION_COLOR, TDuration, bubbleEnterMotion, enterMotion } from "../../../components/src/kit/motion"
import { Modal } from "../../../components/src/kit/kit-overlays"
import { Input as KitInput } from "../../../components/src/kit/kit-forms"
import { ScrollShadow } from "../../../components/src/kit/kit-controls"
import { Icons } from "../../../components/src/Icons"
import { t } from "../i18n"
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

/** 群消息气泡：与主会话同一条入场曲线（用户右 / 助理左）。 */
function GroupMessageBubble(props: { message: () => GroupMessageView }) {
  const userMessage = () => props.message().senderType === "user"
  const enter = bubbleEnterMotion(userMessage() ? "right" : "left")
  return (
    <View
      style={[
        {
          alignSelf: userMessage() ? "flex-end" : "flex-start",
          maxWidth: "88%",
          padding: 10,
          borderRadius: 12,
          backgroundColor: userMessage() ? "#E9F0FF" : "#FFFFFF",
          borderWidth: 1,
          borderColor: userMessage() ? "#DCE7FF" : "rgba(0,0,0,0.06)",
          gap: 4,
        },
        enter.style,
      ]}
    >
      <Text style={{ fontSize: 10.5, fontWeight: "600", color: userMessage() ? "#2457C5" : "#636363" }}>
        {userMessage() ? t("group.user") : t("common.assistant")} · {props.message().senderName} · {props.message().createdAt}
      </Text>
      <Text style={{ fontSize: 12.5, lineHeight: 17, color: "#171717" }}>{props.message().body}</Text>
      <Each of={props.message().attachments} key={(attachment) => attachment.id}>
        {(attachment) => (
          <Text style={{ fontSize: 11, color: "#4A5E84" }}>附件：{attachment().name} · 引用</Text>
        )}
      </Each>
    </View>
  )
}

/** 列表行入场：新任务 / 新成员挂载时轻微上浮。 */
function RevealRow(props: { children: JSX.Element }) {
  const enter = enterMotion(4, TDuration.fast)
  return <View style={enter.style}>{props.children}</View>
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
  return role === "owner" ? t("group.roleOwner") : role === "coordinator" ? t("group.roleCoordinator") : role === "member" ? t("group.roleMember") : t("group.roleObserver")
}

export function assignmentStatusLabel(status: string): string {
  const labels: Record<string, string> = {
    pending: t("inbox.statusPending"),
    queued: t("task.stateQueued"),
    running: t("task.stateRunning"),
    waiting_approval: t("inbox.taskWaitingApproval"),
    waiting_user: t("inbox.taskWaitingUser"),
    interrupted: t("task.stateInterrupted"),
    succeeded: t("task.stateSucceeded"),
    completed: t("task.stateSucceeded"),
    failed: t("task.stateFailed"),
    declined: t("task.stateRejected"),
    cancel_requested: t("task.cancelTask"),
    cancelled: t("task.stateCancelled"),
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
  /** 左栏已选中该群组；组件只负责这一条的群聊。 */
  singleGroup: () => string
  visible: () => boolean
  onBack?: () => void
  onRefresh: () => void
  onSendMessage: (groupId: string, body: string) => void
  onPreview: (input: PreviewInput) => Promise<CollaborationContextPreview>
  onCreateAssignment: (input: CreateAssignmentInput) => Promise<CollaborationAssignmentResult>
  onCancel: (groupId: string, assignmentId: string) => void
}) {
  const composer = signal("")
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
  const selectedGroup = () => groups().find((g) => g.id === props.singleGroup())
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
    <If when={props.visible()}>
    <View style={{ flex: 1, minWidth: 0, minHeight: 0, backgroundColor: "#FAFAF9" }}>
      {/* 群聊页头：群组切换在左栏，这里只显示当前群与返回。 */}
      <View style={{ flexShrink: 0, minHeight: 52, flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 14, borderBottomWidth: 1, borderBottomColor: "rgba(0,0,0,0.06)" }}>
        <If when={!!props.onBack}>
          <StyledButton label={() => t("common.back")} icon="chevron-left" iconOnly variant={2} size="sm" onPress={props.onBack} />
        </If>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={{ numberOfLines: 1, fontSize: 15, fontWeight: "600", color: "#111" }}>{selectedGroup()?.title ?? t("sidebar.groups")}</Text>
          <Text style={{ numberOfLines: 1, fontSize: 11.5, color: "rgba(0,0,0,0.45)" }}>
            {selectedGroup() ? t("group.membersHeader", { count: selectedGroup()!.members.length }) : t("group.loading")}
          </Text>
        </View>
        <StyledButton label={() => (props.data().loading ? t("common.refreshing") : t("common.refresh"))} variant={4} size="sm" disabled={() => props.data().loading} onPress={props.onRefresh} />
      </View>

      <View style={{ flex: 1, minWidth: 0, minHeight: 0 }}>
        <If when={!!selectedGroup()} else={<EmptyGroup loading={() => props.data().loading} />}>
          <View style={{ flex: 1, minHeight: 0 }}>
            <ScrollShadow style={{ flex: 1, minHeight: 0 }} edge="#FAFAF9" scrollbar={false} contentStyle={{ padding: 14, gap: 12 }}>
              <View style={{ gap: 8 }}>
                <Text style={{ fontSize: 11.5, color: "rgba(0,0,0,0.48)" }}>{t("group.membersBar")}</Text>
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
                  <Each of={selectedGroup()?.members ?? []} key={(member) => member.id}>
                    {(member) => (
                      <View style={{ paddingHorizontal: 9, paddingVertical: 6, borderRadius: 9, backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "rgba(0,0,0,0.07)" }}>
                        <Text style={{ fontSize: 11.5, color: "#242424" }}>{member().name} · {member().actorType === "user" ? t("group.humanUser") : t("common.assistant")} · {roleLabel(member().role)} · {member().status}</Text>
                      </View>
                    )}
                  </Each>
                </View>
              </View>

              <View style={{ height: 1, backgroundColor: "rgba(0,0,0,0.07)" }} />
              <View style={{ gap: 8 }}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                  <Text style={{ flex: 1, fontSize: 13, fontWeight: "600", color: "#111" }}>{t("group.chatTitle")}</Text>
                  <Text style={{ fontSize: 10.5, color: "rgba(0,0,0,0.42)" }}>{t("group.chatSub")}</Text>
                </View>
                <If when={!messages().length}>
                  <Text style={{ fontSize: 12, color: "rgba(0,0,0,0.45)" }}>{t("group.chatEmpty")}</Text>
                </If>
                <Each of={messages()} key={(message) => message.id}>
                  {(message) => <GroupMessageBubble message={message} />}
                </Each>
              </View>

              <View style={{ height: 1, backgroundColor: "rgba(0,0,0,0.07)" }} />
              <View style={{ gap: 8 }}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                  <Text style={{ flex: 1, fontSize: 13, fontWeight: "600", color: "#111" }}>{t("group.tasksTitle")}</Text>
                  <StyledButton label={() => t("group.delegateBtn")} variant={0} size="sm" disabled={() => !canCreate()} onPress={openDelegate} />
                </View>
                <If when={assignmentNotice()}>
                  <Text style={{ fontSize: 11, color: "#27734A" }}>{assignmentNotice()}</Text>
                </If>
                <If when={!tasks().length}>
                  <Text style={{ fontSize: 12, color: "rgba(0,0,0,0.45)" }}>{t("group.tasksEmpty")}</Text>
                </If>
                <Each of={tasks()} key={(task) => task.id}>
                  {(task) => (
                    <RevealRow>
                    <View style={{ padding: 11, borderRadius: 11, backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "rgba(0,0,0,0.06)", gap: 6 }}>
                      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                        <Text style={{ flex: 1, fontSize: 12.5, fontWeight: "600", color: "#171717" }}>{task().title}</Text>
                        <Text style={{ fontSize: 10.5, color: task().status === "cancel_requested" ? "#8A5B13" : "rgba(0,0,0,0.5)" }}>{assignmentStatusLabel(task().status)}</Text>
                      </View>
                      <Text style={{ fontSize: 11, color: "rgba(0,0,0,0.55)" }}>发起人：{task().createdBy} · 负责人：{task().assignedTo}</Text>
                      <Text style={{ fontSize: 10.5, color: "rgba(0,0,0,0.45)" }}>{task().runId ? `Run：${task().runId} · ` : "执行尚未开始 · "}{accessLabel(task())}</Text>
                      <If when={!!task().approval?.required}>
                        <Text style={{ fontSize: 11, color: "#8A5B13" }}>此操作需要用户针对具体内容确认：{task().approval?.summary ?? "待服务端提供确认详情"}</Text>
                      </If>
                      <View style={{ flexDirection: "row", justifyContent: "flex-end", gap: 8 }}>
                        <If when={task().canResume}>
                          <Text style={{ alignSelf: "center", fontSize: 10.5, color: "rgba(0,0,0,0.45)" }}>可续跑资格由服务端提供</Text>
                        </If>
                        <If when={task().canCancel && task().status !== "cancel_requested"}>
                          <StyledButton label={() => t("task.cancelTask")} variant={6} size="sm" onPress={() => props.onCancel(selectedGroup()!.id, task().id)} />
                        </If>
                        <If when={task().status === "cancel_requested"}>
                          <Text style={{ alignSelf: "center", fontSize: 11, color: "#8A5B13" }}>{t("task.cancelTask")}…</Text>
                        </If>
                      </View>
                    </View>
                    </RevealRow>
                  )}
                </Each>
              </View>
              <If when={!!selectedGroup() && selectedGroup()!.members.some((m) => m.role === "observer")}>
                <Text style={{ fontSize: 10.5, color: "rgba(0,0,0,0.42)" }}>群组角色和助理消息都不构成用户审批；需要审批时，只接受用户本人对具体动作与内容的确认。</Text>
              </If>
            </ScrollShadow>

            <View style={{ flexShrink: 0, flexDirection: "row", alignItems: "center", gap: 8, padding: 10, borderTopWidth: 1, borderTopColor: "rgba(0,0,0,0.06)" }}>
              <KitInput value={() => composer()} onChange={(v: string) => composer.set(v)} placeholder={t("group.composerPlaceholder")} />
              <StyledButton label={() => t("chat.send")} variant={0} size="sm" disabled={() => !composer().trim()} onPress={sendMessage} />
            </View>
          </View>
        </If>
      </View>

      <Modal open={() => delegateOpen()} onClose={() => delegateOpen.set(false)} width={520} padding={0}>
        <View style={{ padding: 18, gap: 10 }}>
          <Text style={{ fontSize: 16, fontWeight: "600", color: "#111" }}>{t("group.delegateHeading")}</Text>
          <Text style={{ fontSize: 11.5, lineHeight: 17, color: "rgba(0,0,0,0.55)" }}>默认只读，不包含整段群聊。只把下方明确勾选的消息与附件放入 context bundle；附件仅传引用，服务端每次读取都会校验授权。</Text>
          <ScrollShadow
            maxHeight={Math.min(460, Math.max(200, windowSize().height - 210))}
            edge="#FFFFFF"
            scrollbar={false}
            contentStyle={{ gap: 10, paddingBottom: 4 }}
          >
            <KitInput value={() => taskTitle()} onChange={(v: string) => taskTitle.set(v)} placeholder={t("group.taskTitlePlaceholder")} />
            <View style={{ gap: 4 }}>
              <Text style={{ fontSize: 11.5, fontWeight: "600", color: "#333" }}>{t("group.recipientBot")}</Text>
              <Each of={props.data().assistants} key={(agent) => agent.id}>
                {(agent) => (
                  <View onPress={() => { assignee.set(agent().id); invalidatePreview() }} role="radio" accessibilityLabel={`分配给 ${agent().name}`} style={{ flexDirection: "row", alignItems: "center", gap: 7, padding: 7, borderRadius: 8, backgroundColor: assignee() === agent().id ? "#EEF3FF" : "transparent" }}>
                    <Icons name={assignee() === agent().id ? "check" : "circle"} size={13} color={assignee() === agent().id ? "#2457C5" : "rgba(0,0,0,0.35)"} />
                    <Text style={{ fontSize: 12, color: "#222" }}>{agent().name}</Text>
                  </View>
                )}
              </Each>
            </View>
            <ScrollShadow maxHeight={160} edge="#FFFFFF" scrollbar={false} contentStyle={{ gap: 4 }}>
              <Each of={messages()} key={(message) => message.id}>
                {(message) => (
                  <View style={{ padding: 8, borderRadius: 8, backgroundColor: selectedMessages().includes(message().id) ? "#EEF3FF" : "#F7F7F5", gap: 3, ...MOTION_COLOR }}>
                    <View onPress={() => toggleMessage(message())} role="checkbox" accessibilityLabel={`${selectedMessages().includes(message().id) ? "已选择" : "选择"} ${message().senderName} 的消息`} style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
                      <Icons name={selectedMessages().includes(message().id) ? "check" : "circle"} size={12} color={selectedMessages().includes(message().id) ? "#2457C5" : "rgba(0,0,0,0.35)"} />
                      <Text style={{ fontSize: 10.5, fontWeight: "600", color: message().senderType === "user" ? "#2457C5" : "#666" }}>{message().senderType === "user" ? "用户消息" : "助理消息"} · {message().senderName}</Text>
                    </View>
                    <Text style={{ numberOfLines: 2, fontSize: 11.5, color: "#222" }}>{message().body}</Text>
                    <Each of={message().attachments} key={(file) => file.id}>
                      {(file) => (
                        <View onPress={() => { toggle(selectedAttachments, file().id); invalidatePreview() }} role="checkbox" accessibilityLabel={`${selectedAttachments().includes(file().id) ? "已选择" : "选择"} 附件 ${file().name}`} style={{ flexDirection: "row", alignItems: "center", gap: 5, paddingTop: 2 }}>
                          <Icons name={selectedAttachments().includes(file().id) ? "check" : "paperclip"} size={12} color="#4A5E84" />
                          <Text style={{ fontSize: 10.5, color: "#4A5E84" }}>{file().name} · 仅引用</Text>
                        </View>
                      )}
                    </Each>
                  </View>
                )}
              </Each>
            </ScrollShadow>
            <View style={{ padding: 10, borderRadius: 10, backgroundColor: "#F6F6F3", gap: 6 }}>
              <Text style={{ fontSize: 11.5, fontWeight: "600", color: "#333" }}>{t("group.allowedActions")}</Text>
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
                <Each of={preview()?.items ?? []} key={(item, i) => `${i}:${item.kind}:${item.label}`}>
                  {(item) => (
                    <View style={{ gap: 2 }}>
                      <Text style={{ fontSize: 10.5, fontWeight: "600", color: "#333" }}>{item().kind === "message" ? "消息" : "附件"} · {item().label}{item().mimeType ? ` · ${item().mimeType}` : ""} · 只读</Text>
                      <If when={!!item().safeExcerpt}>
                        <Text style={{ fontSize: 10.5, lineHeight: 14, color: "#4A4A4A" }}>{item().safeExcerpt}</Text>
                      </If>
                    </View>
                  )}
                </Each>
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
          </ScrollShadow>
          <View style={{ flexDirection: "row", justifyContent: "flex-end", gap: 8 }}>
            <StyledButton label={() => t("group.backEdit")} variant={4} size="sm" onPress={() => delegateOpen.set(false)} />
            <If when={!preview()}>
              <StyledButton label={() => (previewBusy() ? t("group.previewing") : t("group.previewScope"))} variant={0} size="sm" disabled={() => previewBusy() || !assignee() || !selectedMessages().length || !allowedActions().length} onPress={requestPreview} />
            </If>
            <If when={!!preview() && previewStale()}>
              <StyledButton label={() => (previewBusy() ? "重新预览中…" : "重新预览")} variant={0} size="sm" disabled={() => previewBusy() || !assignee() || !selectedMessages().length} onPress={requestPreview} />
            </If>
            <If when={!!preview() && !previewStale()}>
              <StyledButton label={() => (assignmentBusy() ? "正在创建…" : delegateError() && isTransientCollaborationError(delegateError()) ? "重试确认" : "确认所选内容并分派")} variant={0} size="sm" disabled={() => assignmentBusy() || !taskTitle().trim() || !assignee() || !selectedMessages().length || !allowedActions().length} onPress={submitDelegate} />
            </If>
          </View>
        </View>
      </Modal>
    </View>
    </If>
  )
}

function EmptyGroup(props: { loading: () => boolean }) {
  return (
    <View style={{ flex: 1, alignItems: "center", justifyContent: "center", gap: 8, padding: 24 }}>
      <Icons name="users" size={24} color="rgba(0,0,0,0.32)" />
      <Text style={{ fontSize: 13, fontWeight: "600", color: "#222" }}>{props.loading() ? "正在载入群组…" : "选择一个群组"}</Text>
      <Text style={{ fontSize: 11.5, lineHeight: 16, color: "rgba(0,0,0,0.46)", textAlign: "center" }}>群组、消息与任务状态由服务端提供。</Text>
    </View>
  )
}
