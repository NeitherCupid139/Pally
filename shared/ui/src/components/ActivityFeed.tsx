// ActivityFeed —— 任务的执行记录（用户视角，不是审计流水）。
//
// 数据来自 `taskDetail` 的 `audit.list` 事件（CLI 契约 `EventView`），只取用户
// 看得懂的事实：助理说过什么、调用了什么工具（含 `mcp__` 外部工具）、哪一步在
// 等你确认。状态流转 / 策略判定 / 幂等键这些审计细节不在这里出现。
//
// 工具记录里没有参数与结果正文：审计载荷只存 `params_hash`（不含正文与密钥，
// NFR-PRIV-1），所以这里只展示「调用了谁、成没成」，不臆造参数。

import { Text, View, computed } from "nsh"
import { Icons, type IconsName } from "../../../components/src/Icons"

/** `audit.list` 的 EventView（与桥 `TaskDetail.events` 同形）。 */
export interface TraceEvent {
  event_id: string
  seq: number
  created_at: number
  kind: string
  payload: unknown
}

type ToolState = "running" | "ok" | "error"

type Row =
  | { id: string; type: "status"; title: string; icon: IconsName }
  | { id: string; type: "say"; role: string; text: string }
  | { id: string; type: "tool"; tool: string; state: ToolState }
  | { id: string; type: "approval"; approved: boolean; reason?: string }
  | { id: string; type: "denied"; reason: string }

type RowMeta = {
  icon: IconsName
  title: string
  sub?: string
  body?: string
  status?: string
  statusFg?: string
  bg: string
  fg: string
}

/** 常见工具 → 用户能看懂的动作名。未列出的原样展示工具名。 */
const TOOL_LABELS: Record<string, { title: string; icon: IconsName }> = {
  bash: { title: "运行命令", icon: "terminal" },
  read: { title: "读取文件", icon: "file" },
  write: { title: "写入文件", icon: "file" },
  edit: { title: "编辑文件", icon: "file" },
  grep: { title: "搜索内容", icon: "search" },
  find: { title: "查找文件", icon: "search" },
  ls: { title: "列出目录", icon: "list-checks" },
  websearch: { title: "联网搜索", icon: "globe" },
  webfetch: { title: "抓取网页", icon: "globe" },
  ask_user: { title: "询问你", icon: "message-circle" },
  goal: { title: "更新目标", icon: "list-checks" },
  mail_list: { title: "查看邮件", icon: "message-circle" },
  mail_read: { title: "读取邮件", icon: "message-circle" },
  mail_send: { title: "发送邮件", icon: "message-circle" },
  notes_list: { title: "查看备忘", icon: "clipboard" },
  reminders_list: { title: "查看提醒", icon: "clipboard" },
  reminder_add: { title: "新建提醒", icon: "clipboard" },
  calendar_today: { title: "查看日程", icon: "clipboard" },
  calendar_add: { title: "新建日程", icon: "clipboard" },
  music_now_playing: { title: "查看正在播放", icon: "sparkles" },
  photos_recent: { title: "查看照片", icon: "file" },
  spend_log: { title: "记一笔账", icon: "clipboard" },
  spend_summary: { title: "查看账目", icon: "clipboard" },
  health_import: { title: "导入健康数据", icon: "file" },
  mood_check: { title: "记录心情", icon: "sparkles" },
  heart_rate_check: { title: "查看心率", icon: "sparkles" },
  sleep_check: { title: "查看睡眠", icon: "sparkles" },
}

function toolMeta(tool: string): { title: string; sub?: string; icon: IconsName; mcp: boolean } {
  if (tool.startsWith("mcp__")) {
    const rest = tool.slice(5)
    const cut = rest.indexOf("__")
    const server = cut >= 0 ? rest.slice(0, cut) : rest
    const wire = cut >= 0 ? rest.slice(cut + 2) : ""
    return { title: "MCP 调用", sub: wire ? `${server} · ${wire}` : server, icon: "plug", mcp: true }
  }
  const known = TOOL_LABELS[tool]
  if (known) return { title: known.title, icon: known.icon, mcp: false }
  return { title: tool, icon: "wrench", mcp: false }
}

/** 事件流 → 用户视角的行；工具开始 / 完成合并成一行。 */
function buildRows(events: TraceEvent[]): Row[] {
  const out: Row[] = []
  const pending: Row[] = []
  for (const e of events) {
    const p = (e.payload ?? {}) as Record<string, unknown>
    switch (e.kind) {
      case "task_created":
        out.push({ id: e.event_id, type: "status", title: "开始处理", icon: "play" })
        break
      case "agent_message": {
        const text = typeof p.preview === "string" ? p.preview.trim() : ""
        if (!text) break
        const role = typeof p.role === "string" ? p.role : "assistant"
        out.push({ id: e.event_id, type: "say", role, text })
        break
      }
      case "tool_started": {
        const row: Row = {
          id: e.event_id,
          type: "tool",
          tool: typeof p.tool === "string" ? p.tool : "工具",
          state: "running",
        }
        out.push(row)
        pending.push(row)
        break
      }
      case "tool_finished": {
        const tool = typeof p.tool === "string" ? p.tool : ""
        for (let i = pending.length - 1; i >= 0; i--) {
          const row = pending[i]
          if (row.type === "tool" && row.tool === tool) {
            row.state = p.ok === true ? "ok" : "error"
            pending.splice(i, 1)
            break
          }
        }
        break
      }
      case "approval_requested":
        out.push({ id: e.event_id, type: "approval", approved: false })
        break
      case "approval_decided":
        out.push({
          id: e.event_id,
          type: "approval",
          approved: p.approved === true,
          reason: typeof p.reason === "string" && p.reason ? p.reason : undefined,
        })
        break
      case "plugin_denied":
        out.push({
          id: e.event_id,
          type: "denied",
          reason: typeof p.reason === "string" ? p.reason : "插件拒绝执行",
        })
        break
      default:
        // task_created / state_changed / policy_evaluated / note / dependency：
        // 审计细节，用户视角的执行记录不展示。
        break
    }
  }
  return out
}

function describe(r: Row): RowMeta {
  switch (r.type) {
    case "status":
      return { icon: r.icon, title: r.title, bg: "#F0F0F0", fg: "rgba(0,0,0,0.45)" }
    case "say": {
      const who = r.role === "user" ? "你" : r.role === "assistant" ? "助理" : r.role
      return {
        icon: "message-circle",
        title: who,
        body: r.text,
        bg: "#F0F0F0",
        fg: "rgba(0,0,0,0.55)",
      }
    }
    case "tool": {
      const t = toolMeta(r.tool)
      const status = r.state === "running" ? "执行中…" : r.state === "ok" ? "完成" : "失败"
      return {
        icon: t.icon,
        title: t.title,
        sub: t.sub,
        status,
        statusFg: r.state === "error" ? "#B42318" : r.state === "ok" ? "#1F8A47" : "#2F6BEA",
        bg: t.mcp ? "#F0EAFC" : "#EAF1FB",
        fg: t.mcp ? "#7A4DD8" : "#2F6BEA",
      }
    }
    case "approval":
      return r.approved
        ? {
            icon: "shield",
            title: "已批准",
            sub: r.reason,
            bg: "#EAF6EE",
            fg: "#1F8A47",
          }
        : {
            icon: "triangle-alert",
            title: "等待你确认",
            sub: r.reason ?? "需要你批准后才能继续",
            status: "待处理",
            statusFg: "#B45309",
            bg: "#FBEBDD",
            fg: "#B45309",
          }
    case "denied":
      return {
        icon: "shield",
        title: "插件拒绝执行",
        sub: r.reason,
        bg: "#FDE8E8",
        fg: "#B42318",
      }
  }
}

function RowView(props: { row: () => Row }) {
  const m = computed(() => describe(props.row()))
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "flex-start",
        gap: 10,
        paddingVertical: 7,
        borderBottomWidth: 1,
        borderBottomColor: "rgba(0,0,0,0.05)",
      }}
    >
      <View
        style={{
          width: 24,
          height: 24,
          marginTop: 1,
          flexShrink: 0,
          borderRadius: 8,
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: m().bg,
        }}
      >
        <Icons name={m().icon} size={13} color={m().fg} />
      </View>
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <View style={{ flexDirection: "row", alignItems: "baseline", gap: 6 }}>
          <Text style={{ fontSize: 12.5, fontWeight: "600", color: "rgba(0,0,0,0.8)" }}>
            {m().title}
          </Text>
          <If when={!!m().sub}>
            <Text
              style={{
                numberOfLines: 1,
                flex: 1,
                fontSize: 11,
                color: "rgba(0,0,0,0.4)",
              }}
            >
              {m().sub ?? ""}
            </Text>
          </If>
          <If when={!m().sub}>
            <View style={{ flex: 1 }} />
          </If>
          <If when={!!m().status}>
            <Text style={{ fontSize: 11, fontWeight: "500", color: m().statusFg ?? "rgba(0,0,0,0.4)" }}>
              {m().status ?? ""}
            </Text>
          </If>
        </View>
        <If when={!!m().body}>
          <Text
            style={{
              numberOfLines: 4,
              fontSize: 12,
              lineHeight: 17,
              color: "rgba(0,0,0,0.6)",
            }}
          >
            {m().body ?? ""}
          </Text>
        </If>
      </View>
    </View>
  )
}

/** 执行记录列表；空 / 加载中给一行说明。 */
export default function ActivityFeed(props: {
  events: () => TraceEvent[]
  loading?: () => boolean
}) {
  const rows = computed(() => buildRows(props.events()))
  const loading = () => (props.loading ? props.loading() : false)
  return (
    <If
      when={loading() && rows().length === 0}
      else={
        <If
          when={rows().length === 0}
          else={
            <View>
              <Each of={rows()} key={(r) => r.id}>
                {(r) => <RowView row={() => r()} />}
              </Each>
            </View>
          }
        >
          <Text style={{ fontSize: 12, color: "rgba(0,0,0,0.4)", paddingVertical: 6 }}>
            暂无执行记录。
          </Text>
        </If>
      }
    >
      <Text style={{ fontSize: 12, color: "rgba(0,0,0,0.4)", paddingVertical: 6 }}>
        加载中…
      </Text>
    </If>
  )
}