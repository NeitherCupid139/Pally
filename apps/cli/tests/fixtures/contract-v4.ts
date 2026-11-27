// 契约 v4 —— 由 apps/cli/src/api/ 生成，手写无效
//
// 端点清单（只增不改；不兼容变更升主版本——v4 删除了语音识别族）：
//   GET  /v1/health
//   POST /v1/task/create | /v1/task/run | /v1/task/cancel | /v1/task/steer
//   POST /v1/task/continue | /v1/task/session/clear
//   POST /v1/task/chat
//   POST /v1/chat/send | GET /v1/chat/messages | POST /v1/chat/messages/delete   （聊天入口，ADR-0040）
//   POST /v1/chat/compact   （手动压缩早期对话上下文；v4 内加法）
//   POST /v1/chat/send/stream | GET /v1/chat/streams/{stream_id}
//        （A2UI 流式聊天：start 回执 + 可续读增量帧）
//   POST /v1/a2ui/sessions/{session_id}/events   （renderer 事件回传，原生专用）
//   POST /v1/task/resume | /v1/task/abandon
//   POST /v1/task/dep | /v1/task/schedule
//   GET  /v1/task/list | /v1/task/show | /v1/task/graph | /v1/task/inbox
//   GET  /v1/schedules   POST /v1/schedules/save | /v1/schedules/delete | /v1/schedules/toggle   （Cron 定时任务）
//   GET  /v1/audit/list
//   GET  /v1/sync/events | /v1/sync/latest   POST /v1/sync/ack
//   GET  /v1/sync/terminal/stream   （任务终态 SSE 推流，桌面桥长连接）
//   GET  /v1/suggest/list    POST /v1/suggest/decide
//   GET  /v1/notifications/pending   POST /v1/notifications/ack   （原生专用；pending 附带宿主用的 prefs）
//   GET  /v1/notifications/settings   POST /v1/notifications/settings   （原生专用；写 config.toml [proactive]）
//   GET  /v1/usage
//   GET  /v1/usage/daily   （按本地自然日聚合；bot=<id> 过滤单个助理）
//   GET  /v1/browser/status | /v1/browser/sessions   （agent-browser 观察面，ADR-0027）
//   GET  /v1/desktop/status | /v1/desktop/sessions   （agent-desktop 观察面，ADR-0030）
//   GET  /v1/diagnostics   （原生专用；只返回脱敏状态与安全恢复提示）
//   GET  /v1/plugins
//   GET  /v1/billing/checkout?plan=plus|pro|ultra   （只回 Dodo 托管收银台的 https 跳转地址，不代收）
//   GET  /v1/billing/status?refresh=true|false      （当前订阅档位与周额度剩余状态，底层隐藏 token pool 不对外暴露，只读）
//   POST /v1/teach/start | /v1/teach/stop   （演示录制 → 技能草稿，ADR-0029）
//   GET  /v1/resources
//   GET  /v1/deliverables
//   GET  /v1/craft | /v1/craft/bundle
//   GET  /v1/approval/list   POST /v1/approval/decide
//   GET  /v1/ask/pending   POST /v1/ask/answer   （Pally Kit ask_user，ADR-0047）
//   GET  /v1/secret/status   POST /v1/secret/set | /v1/secret/clear
//   POST /v1/device/register | /v1/device/revoke | /v1/device/heartbeat | /v1/device/pubkey
//   POST /v1/device/pair/start
//   GET  /v1/device/list
//   POST /v1/auth/ticket
//   GET  /v1/account/session
//   POST /v1/account/login/start { provider } | /v1/account/login/cancel | /v1/account/logout   （原生专用）
//   GET  /v1/model/import/scan  POST /v1/model/import/apply
//   GET  /v1/model/profiles   （全局默认 + 各助理可指派的模型 Profile，不含密钥）
//   GET  /v1/soul?bot=<id>   POST /v1/soul/set { bot, content }   （助理 Soul 底稿）
//   GET  /v1/mcp/servers   POST /v1/mcp/server/save | /v1/mcp/server/remove | /v1/mcp/test
//   GET  /v1/skills   POST /v1/skills/save | /v1/skills/remove | /v1/skills/toggle
//   POST /v1/agents/register
//   GET  /v1/agent/workspace?bot=<id>   POST /v1/agent/workspace { bot, work_dir }   （助理工作区，POST 原生专用）
//   GET  /v1/agent/workspace/files?bot=<id>&q=<q>&limit=<n>   （工作区目录与文件检索，供输入框 @ 提及）
//   GET  /v1/memory/list | POST /v1/memory/migrate   （长期记忆视图与显式迁移，右侧面板「记忆」页）
//   POST /v1/memory/create | /v1/memory/update | /v1/memory/delete
//   GET  /v1/import/scan   POST /v1/import/apply   （原生专用；跨 agent skill / MCP 迁移）
//   POST /v1/policy/evaluate
//   GET  /v1/policy/mode   POST /v1/policy/mode { mode: "ask" | "allow_all" }   （原生专用）
//   GET  /v1/connectors   POST /v1/connector/connect | /v1/connector/disconnect
//   POST /v1/connector/health/sync
//   GET  /v1/connector/location/pending   POST /v1/connector/location/fix   （原生专用，按需取一次）
//        connect 请求体：{ id, auth?: "oauth-browser"|"oauth"|"password", email?,
//        password?, imap_host?, imap_port?, device_code? }；oauth 分两步（先拿
//        user_code / device_code，用户批准后带 device_code 再 POST 一次）。
//        oauth-browser 不需要 email：CLI 起 127.0.0.1 回环监听并打开系统浏览器，
//        用户在官方授权页点「允许」即完成，回调落地后连接器列表里就是 connected。
//   GET  /v1/im/status   POST /v1/im/connect | /v1/im/disconnect | /v1/im/bind | /v1/im/chats | /v1/im/messages | /v1/im/send
//   POST /v1/im/scan/start | /v1/im/scan/poll | /v1/im/scan/verify | /v1/im/scan/cancel
//        扫码一键创建（注册轮询在 ImManager 的后台任务里跑，poll 只读会话
//        快照，响应 phase ∈ starting|qr_ready|need_verifycode|connected|failed；
//        verify 把用户回填的数字验证码塞给后台任务，仅微信 need_verifycode
//        阶段用）。IM 已按 provider 泛化（加法）：请求体可选 `provider`
//        （缺省 feishu，钉钉 = dingtalk，微信 = wechat）；status 响应新增
//        `providers` 数组（legacy 飞书字段保留）。飞书 = RFC 8628 设备码注册；
//        钉钉 = oapi.dingtalk.com/app/registration device flow，收消息走
//        Stream Mode 长连接（会话/消息为进程内缓存，重启清空），发送走官方
//        OpenAPI；微信 = ClawBot 官方插件通道（iLink 协议）：扫码登录换
//        bot_token，getupdates 长轮询收、sendmessage 发（仅私信），need_verifycode
//        时回填手机上显示的数字继续；企微 / Slack 未接入。
//   GET  /v1/connector/mail/list | /v1/connector/reminders/list | /v1/connector/calendar/list
//   GET  /v1/federation/inbox | /v1/federation/peers
//   GET  /v1/federation/rules   POST /v1/federation/rule/revoke   （原生专用）
//   POST /v1/federation/send | /v1/federation/deliver | /v1/federation/share
//   POST /v1/federation/mark-read
//   GET  /v1/project/list | /v1/project/show | /v1/project/board   （项目，ADR-0034）
//   POST /v1/project/create | /v1/project/doc/save | /v1/project/doc/remove
//        | /v1/project/archive | /v1/project/assign
//        （task.create / task.run / task.chat / chat.send 均可带 project；
//         省略即按工作目录归属，空串 = 不属于任何项目）
//   GET  /v1/collaboration/assistants | /v1/collaboration/groups
//   POST /v1/collaboration/groups | /v1/collaboration/assignments
//   GET  /v1/collaboration/groups/{group_id}
//   GET  /v1/collaboration/groups/{group_id}/messages | /v1/collaboration/groups/{group_id}/tasks
//   POST /v1/collaboration/groups/{group_id}/messages
//   POST /v1/collaboration/assignments/{assignment_id}/accept | /v1/collaboration/assignments/{assignment_id}/decline
//   POST /v1/collaboration/assignments/{assignment_id}/cancel | /v1/collaboration/assignments/{assignment_id}/delegate
//   POST /v1/collaboration/context/preview   GET /v1/collaboration/events
//        （协作族请求体的 schema_version 固定为 3：那是协作负载版本，随该族
//          单独演进；与整份契约的版本号不是一回事）
//   GET  /v1/ws/echo
export type Risk = "R0" | "R1" | "R2" | "R3"
export type ApprovalMode = "ask" | "allow_all"
export type CollaborationErrorCode = "preview_stale" | "invalid_collaboration_request" | "forbidden" | "not_found" | "conflict" | "internal"
/** API error envelope. Only transport failures are retryable; preview_stale is always a 409 and retryable=false. */
export interface CollaborationApiError {
  status: "err"
  error: { code: CollaborationErrorCode; message: string; retryable: false }
  schema_version: 3
}
/** Host-only result metadata. network_failure means no authoritative API response arrived; retry a write only with its exact original idempotency key. */
export interface CollaborationTransportFailure {
  code: "network_failure"
  retryable: true
  error: string
}
export interface CollaborationAssistant { id: string; name: string }
export interface CollaborationMemberView {
  id: string
  actorType: "user" | "assistant"
  role: "owner" | "coordinator" | "member"
  status: "active"
  name: string
}
export interface CollaborationAttachmentView { id: string; name: string }
export interface CollaborationMessageView {
  id: string
  senderId: string
  senderType: "user" | "assistant"
  body: string
  createdAt: number
  senderName: string
  attachments: CollaborationAttachmentView[]
}
export interface CollaborationMessageSent { messageId: string; sequence: number }
export interface CollaborationAssignmentView {
  id: string
  runId: string
  title: string
  createdBy: string
  assignedTo: string
  assignedToId: string
  status: string
  canCancel: boolean
  canResume: boolean
  contextAccess: "revoked" | "limited"
  contextExpiresAt: number | null
  contextBundleId: string
  runStatus: string
  taskId: string | null
}
export interface CollaborationGroupView {
  id: string
  title: string
  ownerUserId: string
  revision: number
  members: CollaborationMemberView[]
  messages: CollaborationMessageView[]
  tasks: CollaborationAssignmentView[]
}
export interface CollaborationGroupsResult {
  groups: CollaborationGroupView[]
  assistants: CollaborationAssistant[]
  currentUserId: string
}
export interface CollaborationMessagesResult { items: CollaborationMessageView[] }
export interface CollaborationTasksResult { items: CollaborationAssignmentView[] }
export type CollaborationEventsResult = Array<{ sequence: number; group_id: string; type: string; payload: Record<string, unknown>; created_at: number }>
export interface CollaborationContextPreview {
  previewId: string
  recipientAgentId: string
  items: Array<{ kind: "message" | "attachment"; id: string; label: string; safeExcerpt?: string; mimeType?: string; access: "read_only" }>
  requestedActions: string[]
  effectiveActions: string[]
  deniedActions: string[]
  accessMode: "read_only" | "scoped"
  previewExpiresAt: number
  accessTtlMaxSeconds: number
  state: "preview_only"
}
export interface CollaborationAssignmentCreate {
  schema_version: 3
  groupId: string
  title: string
  recipientAgentId: string
  previewId: string
  idempotencyKey: string
}
export interface CollaborationAssignmentCreated {
  assignmentId: string
  contextBundleId: string
  status: "pending"
  bundleExpiresAt: number
  runId: string | null
}
export interface CollaborationGroupCreate {
  schema_version: 3
  title: string
  memberIds: string[]
  idempotencyKey: string
}
export interface CollaborationMessageSend {
  schema_version: 3
  body: string
  attachmentIds?: string[]
  idempotencyKey: string
}
export interface CollaborationContextPreviewRequest {
  schema_version: 3
  groupId: string
  recipientAgentId: string
  messageIds: string[]
  attachmentIds?: string[]
  requestedActions?: string[]
}
export interface CollaborationAssignmentAction {
  schema_version: 3
  idempotencyKey: string
}
export interface CollaborationAssignmentCancel extends CollaborationAssignmentAction { groupId: string }
export interface CollaborationAssignmentDelegate extends CollaborationAssignmentCreate { parentAssignmentId: string }
export interface CollaborationAssignmentMutationResult {
  assignmentId: string
  taskId?: string | null
  groupId?: string
  assigneeAgentId?: string
  title?: string
  status: string
  contextBundleId?: string
  runId?: string | null
  runStatus?: string | null
}
/** preview_stale requires a new context.preview and a new idempotency key; never resubmit the stale previewId. */
export interface CollaborationResultError {
  requestId: string
  method: string
  ok: false
  code: CollaborationErrorCode | "network_failure" | "invalid_method"
  retryable: boolean
  error: string
}
export type TaskState =
  | "queued" | "running" | "waiting_approval"
  | "succeeded" | "failed" | "cancelled" | "timed_out"
  | "rejected" | "interrupted"

/** Privacy-minimized Run summary; never includes prompt, parameters, error, or result.
 * `title` is a fixed allowlisted action label, never task title, prompt, recipient, parameters, model output, or plugin name.
 * can_resume is true only for a uniquely addressable, safe `interrupted` task.
 * `waiting_user` always requires the declared action first and is never directly resumable.
 */
export interface TaskInboxItem {
  run_id: string
  task_id: string
  step_id?: string
  title: string
  status: "interrupted" | "waiting_user"
  can_resume: boolean
  required_action: "resume" | "approval" | "reconcile" | "review"
  resolution_options: Array<"confirmed_applied" | "confirmed_not_applied">
}
export interface TaskInbox {
  items: TaskInboxItem[]
}

export interface RequestMeta {
  schema_version: 3
  idempotency_key?: string
  client?: string
}

export interface TaskView {
  id: string
  title: string
  state: TaskState
  needs_human: boolean
  seq: number
  created_at: number
  updated_at: number
  last_error?: string | null
  /** 归属项目（projects.id；null = 不属于任何项目，ADR-0034） */
  project?: string | null
  /** 最近一步活动（工具调用 / 审批闸门；只在 task/list 对活动态任务回填） */
  activity?: TaskActivityView | null
}
/** 任务最近一步活动：只放结构化事实，文案由展示层映射；不含工具参数与结果正文 */
export interface TaskActivityView {
  kind: string
  tool?: string
  ok?: boolean
  seq: number
  at: number
}
/** task.continue —— 并入已有任务续跑；task.session.clear —— 清除对话 session */
export interface TaskContinue {
  schema_version: 4
  idempotency_key?: string
  client?: string
  task_id: string
  message: string
}
export interface TaskSessionClear {
  schema_version: 4
  idempotency_key?: string
  client?: string
  task_id: string
}
export interface TaskSessionCleared {
  task_id: string
  cleared: boolean
}
export interface TaskChat {
  schema_version: 4
  idempotency_key?: string
  client?: string
  prompt: string
  bot_id?: string
  title?: string
  /** 新建时钉扎的模型 Profile id；并入已有任务时沿用该任务创建时的选择 */
  model_profile?: string
  /** 归属项目（id / 名字）；省略即按工作目录归属，ADR-0034 */
  project?: string
}
export interface TaskChatResult {
  continued: boolean
  task: TaskView
}
/** chat.send —— 双 Agent 聊天入口（ADR-0040）：前台 Chat Agent 直接回答 */
export interface ChatSend {
  schema_version: 4
  idempotency_key?: string
  client?: string
  prompt: string
  bot_id?: string
  title?: string
  /** 新建时钉扎的模型 Profile id；并入已有任务时沿用该任务创建时的选择 */
  model_profile?: string
  /** 归属项目（id / 名字）；省略即按工作目录归属，ADR-0034 */
  project?: string
  /** 编辑重发：非空 = 原地更新该 feed user 行（seq）正文并以它为锚重跑回合；省略 = 新发一条 */
  edit_seq?: number
}
/** 对话 feed 的一行（seq 单调递增，客户端按游标增量拉取并去重） */
export interface ChatMessageView {
  seq: number
  /** 与稳定持久 row 主键 `seq` 同值的字符串别名；供 stream.sourceMessageId 关联。 */
  source_message_id: string
  bot_id: string
  text: string
  task_id?: string | null
  created_at: number
}
export interface ChatSendResult {
  /** 前台当场的回复；可能为空——回合超时或被更新的消息取代，稍后经 chat.messages 到达 */
  reply: ChatMessageView[]
  task: TaskView
  continued: boolean
}
export interface ChatMessagesResult {
  messages: ChatMessageView[]
}
export interface ChatMessagesDelete {
  schema_version: 4
  idempotency_key?: string
  client?: string
  bot_id: string
  seqs: number[]
}
export interface ChatMessagesDeleted {
  bot_id: string
  deleted: number
}

/** project.* —— 项目（个人工作区，ADR-0034）：任务作用域 + 共享上下文 + 看板 */
export interface ProjectView {
  id: string
  name: string
  root_dir: string
  created_at: number
  updated_at: number
  archived: boolean
  task_count: number
  doc_count: number
}
export interface ProjectDocView {
  title: string
  chars: number
  updated_at: number
  /** 仅 project.show 带正文 */
  body?: string
}
export interface ProjectListResult {
  projects: ProjectView[]
}
export interface ProjectShowResult {
  project: ProjectView
  docs: ProjectDocView[]
}
export interface ProjectBoardResult {
  project: ProjectView
  tasks: TaskView[]
}
export interface ProjectCreate {
  schema_version: 4
  idempotency_key?: string
  client?: string
  name: string
  /** 工作目录；省略 = 服务进程的工作目录 */
  root_dir?: string
}
export interface ProjectDocSave {
  schema_version: 4
  idempotency_key?: string
  client?: string
  /** 目标项目（id / 名字）；省略 = 按工作目录归属 */
  project?: string
  title: string
  body: string
}
export interface ProjectDocRemove {
  schema_version: 4
  idempotency_key?: string
  client?: string
  project?: string
  title: string
}
export interface ProjectDocRemoved {
  removed: boolean
  title: string
}
export interface ProjectArchive {
  schema_version: 4
  idempotency_key?: string
  client?: string
  project: string
}
export interface ProjectAssign {
  schema_version: 4
  idempotency_key?: string
  client?: string
  task_id: string
  /** 缺省 = 按工作目录归属；空串 = 移出项目 */
  project?: string
}

export interface ApprovalView {
  id: string
  task_id: string
  action: string
  resource: string
  /** 客户端不得自行计算或改写 */
  normalized_parameters_hash: string
  risk: Risk
  requires_second_factor: boolean
  status: "pending" | "approved" | "denied" | "expired"
  expires_at: number
  created_at: number
}

/** secret.* —— 只能由宿主原生界面发起；永不返回明文 */
export interface SecretStatus {
  configured: boolean
  length?: number | null
  backend: "keychain" | "memory"
}

/** account.* —— 登录身份（Better Auth）。token 只在本机 Keychain，不下发模块。 */
export interface AccountSessionView {
  authenticated: boolean
  email?: string
  name?: string
  image?: string | null
  user_id?: string
  expires_at?: string
  base?: string
}

export interface AccountDeviceStartView {
  device_code: string
  user_code: string
  verification_uri: string
  verification_uri_complete?: string | null
  expires_in: number
  interval: number
}

export type ApiResponse<T> =
  | { status: "ok"; data: T; schema_version: number }
  | { status: "err"; error: { code: string; message: string; retryable: boolean }; schema_version: number }

/** device.* —— P0.12 最小控制面：register/list/revoke 为原生专用 */
export interface DeviceView {
  id: string
  name: string
  created_at: number
  revoked_at?: number | null
  last_seen?: number | null
  device_pubkey?: string | null
}

export type DiagnosticStatus = "ok" | "warning" | "not_configured" | "unknown" | "not_applicable"
export type DiagnosticAction = "connect_connector" | "pair_device"
export interface DiagnosticCheckView {
  id: string
  label: string
  status: DiagnosticStatus
  summary: string
  recovery?: string
  action?: DiagnosticAction
  resource_id?: string
}
export interface DiagnosticsView {
  generated_at: number
  checks: DiagnosticCheckView[]
}
export interface FederationRuleView {
  id: string
  peer: string
  fields: string[]
  mode: string
  expires_at: number
  revoked_at: number | null
}
export interface FederationRulesView { rules: FederationRuleView[] }
export interface FederationRuleRevoke extends RequestMeta { id: string }

/** auth.ticket —— 唯一无鉴权端点：设备凭据换短期票据（约 15 分钟） */
export interface TicketIssued {
  ticket: string
  expires_at: number
}

export interface Deliverable {
  path: string
  name: string
  dir: string
  bytes: number
  task_id: string
  task_title: string
  created_at: number
}

/** sync.* —— P1.3 连接恢复：断线续传游标
 *
 * 游标是**全局位置**（`sync/events` 里每条事件的 `position`，从 1 起），
 * 不是任务内 `seq`。`GET /sync/events` 另回 `after` / `next_position`。 */
export interface SyncAcked {
  client_id: string
  position: number
}

/**
 * 原生专用接口（宿主壳请求时带 `x-pally-native: 1`）：
 *   POST /v1/approval/decide   ApprovalDecide  -> ApprovalView
 *   GET  /v1/ask/pending                       -> AskRow[]   （Pally Kit，ADR-0047）
 *        AskRow = { request_id, task_id, created_at, ui: { kind, question, choices?, allow_multiple? } }
 *   POST /v1/ask/answer       AskAnswerReq     -> { answered: bool }
 *   GET  /v1/secret/status                     -> SecretStatus
 *   POST /v1/secret/set       { value }        -> SecretStatus
 *   POST /v1/secret/clear                      -> { cleared: true }
 *   POST /v1/device/register  { name }         -> { device_id, device_secret }
 *   GET  /v1/device/list                       -> DeviceView[]
 *   POST /v1/device/revoke    { device_id }    -> { revoked }
 *   POST /v1/device/heartbeat { device_id? }   -> { device_id, last_seen }
 *   POST /v1/device/pubkey    { device_id, pubkey } -> { device_id, pubkey }
 *   GET  /v1/federation/rules                  -> FederationRulesView
 *   POST /v1/federation/rule/revoke FederationRuleRevoke -> { id, revoked: true }
 *   GET  /v1/connector/location/pending        -> { request: LocationRequest | null }
 *   POST /v1/connector/location/fix LocationFix -> { accepted: bool }
 *        LocationFix = { request_id, lat?, lon?, accuracy_m?, at, error? }
 *   GET  /v1/diagnostics                       -> DiagnosticsView
 *        心跳：票据持有者省略 device_id 打自己的；公钥为 P2.1 验签地基
 * TSX 模块不授予 loopback 网络，也不得携带该头；缺头请求返回 native_only。
 *
 * 无鉴权端点（凭据即鉴权）：
 *   POST /v1/auth/ticket      { device_id, device_secret } -> TicketIssued
 *
 * 模型配置一键导入（原生专用）：
 *   GET  /v1/model/import/scan                 -> ModelImportCandidate[]
 *   POST /v1/model/import/apply { id, set_default? } -> { provider, id, base_url }
 *        ModelImportCandidate = { id, source, provider, api, base_url, model,
 *                                 model_label: string | null,
 *                                 context_window: number | null, has_key }
 * scan 结果不含密钥（只有 has_key）；apply 时密钥直写 Keychain，且总是建档
 * （model_profiles 行 + 命名 Key 条目）；set_default 缺省 true = 同时切全局默认，
 * false 只建档不动全局（单个助理在卡片里导入自己的模型）。
 * context_window 是来源配置里的真实窗口（pi contextWindow / OpenCode
 * limit.context / Codex model_context_window）；来源没给 = null，不猜。
 *
 * 跨 agent 扩展导入（原生专用；skill 软链迁移 / MCP 配置合并）：
 *   GET  /v1/import/scan                 -> ExtImportCandidate[]
 *        ExtImportCandidate = { id, kind: "skill"|"mcp", name, sources: string[],
 *                               description, installed, has_secret }
 *        id 形如 "skill:<name>" / "mcp:<name>"；sources 是来源 agent
 *        （claude / codex / gemini / opencode / cursor / agents）。
 *        scan 只读对方配置，结果不含密钥值（MCP 只有 has_secret）。
 *   POST /v1/import/apply { id }         -> { id, kind, name, action }
 *        action: "linked"（skill 软链进 <data_dir>/skills/）/ "merged"（MCP 并入
 *        mcp.json）/ "exists"（同名已在，跳过）。只增不覆盖；apply 才重读来源，
 *        MCP 的 env / header 值直写 mcp.json，不经过界面与日志。
 *        skills.list 同时回 skills.json 与 SKILL.md 目录技能（id 形如 "dir:<name>"，
 *        来自 <data_dir>/skills/ 与 ~/.agents/skills，恒启用）；目录技能不能
 *        save / toggle，skills.remove 对 dir: id 只解除 Pally 自有的迁移软链。
 *
 * 模型 Profile（需鉴权，不强制原生专用；均不含密钥）：
 *   GET  /v1/model/profiles                    -> { default: { provider, id, base_url },
 *                                                 profiles: ModelProfile[] }
 *        ModelProfile = { id, provider, model, base_url: string | null,
 *                         label: string | null, context_window: number | null,
 *                         created_at }
 *        task.create / task.run / task.chat 请求体带 model_profile?: string
 *        在任务创建时钉扎；续跑沿用，改助理的模型只影响之后的对话。
 *
 * 助理 Soul（P1.26，需鉴权；人格底稿，模型经任务内 soul_note 工具自我追加）：
 *   GET  /v1/soul?bot=<id>                     -> { bot, content: string | null }
 *   POST /v1/soul/set  { bot, content }        -> { ok, bot }
 *        content 全文覆盖；空串 = 清空（删行）。run 时按任务标题前缀归属注入
 *        提示词（「## 你的 Soul」段），没有底稿 = 与全局 AGENT_RULES 无差别。
 *
 * 同步续传（P1.3，鉴权同普通接口；游标按客户端隔离）：
 *   GET  /v1/sync/events?after=&limit=  -> { after, events: EventView[] }
 *        after 缺省 = 服务端该客户端游标；事件按 event_id 去重消费
 *   POST /v1/sync/ack   { seq }         -> SyncAcked
 *        游标只前进；回退返回 409 cursor_regressed
 *
 * 用量与成本（P1.7，只含数字与模型标识）：
 *   GET  /v1/usage?days=30                 -> { days, models: UsageSummary[] }
 *        UsageSummary = { provider, model, calls, input, output, cache_read,
 *                         cache_write, total, cost_usd }
 *   GET  /v1/billing/status?refresh=       -> { authenticated, plan, status, weekly_remaining_percent, weekly_resets_at, daily_tasks_used, daily_tasks_limit }
 *   GET  /v1/schedules                     -> { schedules: ScheduledTask[] }
 *   POST /v1/schedules/save { id?, title, prompt, bot_id?, cron_expr, enabled? } -> { schedule: ScheduledTask }
 *   POST /v1/schedules/delete { id }       -> { deleted: bool }
 *   POST /v1/schedules/toggle { id, enabled } -> { schedule: ScheduledTask }
 *   GET  /v1/usage/daily?days=105&bot=<id> -> { days, bot, daily: UsageDaily[], context }
 *        按本地自然日聚合（含今天；没有调用的日子不出行）；bot 缺省 = 全部任务，
 *        给定时含 bot:<id>: 任务与 chat:<id> 前台聊天回合
 *        UsageDaily   = { date, calls, tokens, cost_usd }
 *        context（v1 加法）= { tokens, model, window: number | null,
 *                              updated_at, recent: number[] } | null
 *        最近一次调用的上下文占用（input+cache_read+cache_write）与最近 12 次
 *        走势（旧 → 新，末位 = 当前值）；window 是该次模型的真实窗口（未知 = null）；
 *        没有调用记录 = null
 *        context.breakdown（v4 加法）= { sys, tools, files, chat, mem } | null
 *        五分类真实占用估算，五项之和 == context.tokens；老记录缺字段 = null
 *   POST /v1/chat/compact { bot_id? }  -> CompactContextOutcome（v4 内加法）
 *        CompactContextOutcome = { bot_id, compacted, message, compacted_messages,
 *                                   kept_messages, before_tokens, after_tokens,
 *                                   saved_tokens, context: UsageContextData | null }
 *        较早对话归纳为一条 event 摘要后按原 seq 落库；bot_id 缺省 = default
 *
 * 审批模式（原生专用；CLI 决定并落 config.toml，切换免重启）：
 *   GET  /v1/policy/mode                 -> { mode: ApprovalMode }
 *   POST /v1/policy/mode { mode }        -> { mode: ApprovalMode }
 *        ask       = R1 自动，R2/R3 逐次确认（默认）
 *        allow_all = R1/R2 自动，R3（密钥/设备/审批等）仍强制确认；越界路径仍拒绝
 *
 * 浏览器观察面（ADR-0027；agent-browser 未安装 = sessions 空数组）：
 *   GET  /v1/browser/status                -> { installed, version: string | null }
 *   GET  /v1/browser/sessions              -> { sessions: BrowserSession[] }
 *        BrowserSession = { name, url, frame_path, frame_rev, updated_at }
 *        frame_path 是 CLI 落盘的最新帧绝对路径（每帧新文件名，换名即破缓存）；
 *        帧字节不过 API。浏览器操作本身走 agent-browser 的 MCP server（R2 闸门）
 *
 * 桌面观察面（ADR-0030；agent-desktop 未装 / 最近无桌面工具调用 = 空数组）：
 *   GET  /v1/desktop/status                -> { installed, version, permissions }
 *        permissions = { accessibility: bool | null, screen_recording: bool | null }
 *   GET  /v1/desktop/sessions              -> { sessions: BrowserSession[] }（同形）
 *   GET  /v1/diagnostics                   -> DiagnosticsView
 *        checks 不含原始探测错误、密钥、账号详情或消息正文；action 仅指向既有原生入口
 *        目标（app / 窗口）来自 MCP 客户层瞬时通报；宿主把 browser+desktop 两个
 *        来源合并进同一个 browserSessions 事件，模块与画中画零改动
 *
 * 插件与功能开关（ADR-0014；开源发行版两个数组为空）：
 *   GET  /v1/plugins                       -> { plugins: PluginInfo[], features: FeatureFlag[] }
 *        PluginInfo  = { id, version, requires: string[], provides: string[], hooks: string[], disabled }
 *        FeatureFlag = { plugin, id, label, enabled }   // 只影响壳 / UI 展示，不参与判定
 *        插件自己的端点在 /v1/x/<plugin_id>/…，不在本骨架内
 *
 * 本机资源（右侧工作面板「资源」页的只读事实；不含密钥，不碰 Keychain）：
 *   GET  /v1/resources                     -> { model, plugins: PluginInfo[], tools: ToolInfo[], storage, relay }
 *        model    = { provider, model, base_url: string | null, offline }
 *        ToolInfo = { name, declared_risk: Risk, retryable }
 *        storage  = { data_dir, work_dir, db_bytes: number | null, retention_days }
 *                   work_dir 是绝对路径（宿主 previewArtifact 校验「预览文件必须
 *                   落在工作区内」就用它；模块侧不需要读）
 *        relay    = string | null                         // 出站 Relay 基址，无则 null
 *
 * 交付文件（最近任务最终回复里引用、且在工作区里产出的文件；生成脚本等过程文件不列）：
 *   GET  /v1/deliverables?limit=           -> { files: Deliverable[] }
 *        Deliverable = { path, name, dir, bytes, task_id, task_title, created_at }
 *        v1 加法：响应同时带 dev_servers，完整形状是
 *        { files: Deliverable[], dev_servers: DevServer[] }
 *        DevServer = { url, task_id, task_title, created_at }
 *        dev_servers 只收任务最终回复里的回环字面地址（http://127.0.0.1:<port>/ 或
 *        http://[::1]:<port>/，显式端口）；localhost / 0.0.0.0 / 局域网 / https 不列。
 *
 * Craft（模型现写的 NSH 小应用，ADR-0037；编译在 CLI，产物由宿主原地加载）：
 *   GET  /v1/craft                         -> { root, apps: CraftApp[] }
 *        CraftApp   = { id, dir, entry: string | null, built: CraftBuilt | null }
 *        CraftBuilt = { schema_version, id, title, entry, bundle, build, bytes,
 *                       built_at, natives: string[], url_schemes: string[],
 *                       assets: string[], capabilities: unknown }
 *        root = <work_dir>/craft；只读事实，不含正文与密钥。
 *   GET  /v1/craft/bundle?id=              -> { id, app_id, asset_root, code }
 *        原生专用：code 是要交给沙箱执行的 ES module 文本，模块侧永不取得；
 *        授予面与加载都在宿主（granted 为空集，app_id = dev.pally.craft.<id>）。
 *
 * 主动服务建议（P1.4/P1.5，仅 [proactive] enabled 时有内容）：
 *   GET  /v1/suggest/list?limit=             -> SuggestionView[]
 *   POST /v1/suggest/decide { id, decision } -> SuggestDecided
 *        accept 建任务（R2+ 照常停审批闸门）；dismiss 忽略。原生专用。
 *
 * 桌面通知 feed（P1.22；免打扰/频率由 CLI 判定，原生专用）：
 *   GET  /v1/notifications/pending?limit= -> { notifications: NotificationView[] }
 *   POST /v1/notifications/ack { ids }     -> { acked: number }
 *        NotificationView = { id, kind, ref_id, title, body, created_at }
 *        ack 表示宿主已弹通知；重复 ack 幂等。
 *
 * export interface SuggestionView {
 *   id: string; source: string; ext_id: string
 *   title: string; detail: string
 *   risk: "R0" | "R1" | "R2" | "R3"
 *   reason: string; status: string; created_at: number
 * }
 * export interface SuggestDecided {
 *   id: string; status: string; task?: TaskView | null
 * }
 */
