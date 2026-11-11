// trace-rows —— CLI 审计事件 → 各运行视图的行数据（纯数据，无 JSX）。
//
// 三个视图同源（`taskDetail` 的 `audit.list`，CLI 契约 `EventView`）：
// - `thinkingRows` → `ThinkingTrace`（思考轨迹，任务详情）
// - `toolRunRows` / `toolRunHeader` → `ToolChips`（工具调用，灵动岛执行记录）
// - 任务行的明细（灵动岛任务列表）也用它拼
//
// 只取用户看得懂的事实：助理说过什么、调用了什么工具（含 `mcp__` 外部工具）、哪一步
// 在等你确认。状态流转 / 策略判定 / 幂等键这些审计细节不出现；工具记录里也没有参数与
// 结果正文（审计载荷只存 `params_hash`，NFR-PRIV-1），所以只画「调用了谁、成没成」。

import type { IconsName } from "../../../components/src/Icons"
import type { ThinkingRow } from "../../../components/src/kit/kit-thinking"
import type { ToolChipRow } from "../../../components/src/kit/kit-toolchips"

/** `audit.list` 的 EventView（与桥 `TaskDetail.events` 同形）。 */
export interface TraceEvent {
	event_id: string
	seq: number
	created_at: number
	kind: string
	payload: unknown
}

/** 常见工具 → 用户能看懂的动作名。未列出的原样展示工具名。 */
export const TOOL_LABELS: Record<string, { title: string; icon: IconsName }> = {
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
+	todo: { title: "更新待办", icon: "list-checks" },
+	plan_mode_start: { title: "开始规划", icon: "list-checks" },
+	plan_mode_complete: { title: "完成规划", icon: "list-checks" },
+	delegate_task: { title: "委派子任务", icon: "sparkles" },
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

/** 工具名 → 用户看得懂的动作名 + 行首图标（MCP 外部工具单独归一）。 */
export function toolMeta(tool: string): { title: string; sub?: string; icon: IconsName; mcp: boolean } {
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

const payload = (e: TraceEvent) => (e.payload ?? {}) as Record<string, unknown>
const str = (v: unknown, fallback = "") => (typeof v === "string" ? v : fallback)

/** 事件流 → 轨迹行；工具开始 / 完成（与审批请求 / 决定）合并成一行。 */
export function thinkingRows(events: TraceEvent[]): ThinkingRow[] {
	const out: ThinkingRow[] = []
	const pendingTool: { index: number; tool: string }[] = []
	let pendingApproval: number | null = null
	for (const e of events) {
		const p = payload(e)
		switch (e.kind) {
			case "task_created":
				out.push({ id: e.event_id, primary: "开始处理", state: "ok" })
				break
			case "agent_message": {
				const text = str(p.preview).trim()
				if (text) out.push({ id: e.event_id, primary: text, prose: true })
				break
			}
			case "tool_started": {
				const tool = str(p.tool, "工具")
				const meta = toolMeta(tool)
				out.push({
					id: e.event_id,
					primary: meta.title,
					secondary: meta.sub ?? tool,
					mono: true,
					state: "running",
				})
				pendingTool.push({ index: out.length - 1, tool })
				break
			}
			case "tool_finished": {
				const tool = str(p.tool)
				for (let i = pendingTool.length - 1; i >= 0; i--) {
					if (pendingTool[i].tool === tool) {
						const row = out[pendingTool[i].index]
						if (row) row.state = p.ok === true ? "ok" : "error"
						pendingTool.splice(i, 1)
						break
					}
				}
				break
			}
			case "approval_requested":
				out.push({ id: e.event_id, primary: "等待你确认", state: "running" })
				pendingApproval = out.length - 1
				break
			case "approval_decided": {
				const approved = p.approved === true
				const label = approved ? "已批准" : "已拒绝"
				const state = approved ? "ok" : "error"
				if (pendingApproval !== null && out[pendingApproval]) {
					out[pendingApproval] = { id: out[pendingApproval].id, primary: label, state }
					pendingApproval = null
				} else {
					out.push({ id: e.event_id, primary: label, state })
				}
				break
			}
			case "plugin_denied":
				out.push({
					id: e.event_id,
					primary: "插件拒绝执行",
					secondary: str(p.reason) || undefined,
					state: "error",
				})
				break
			default:
				break
		}
	}
	return out
}

/** 事件流 → 工具调用行（每次 `tool_started` 一行；明细拿不到，见文件头）。 */
export function toolRunRows(events: TraceEvent[]): ToolChipRow[] {
	const out: ToolChipRow[] = []
	for (const e of events) {
		if (e.kind !== "tool_started") continue
		const tool = str(payload(e).tool, "工具")
		const meta = toolMeta(tool)
		out.push({
			id: e.event_id,
			icon: meta.icon,
			label: meta.title,
			chip: meta.sub ?? tool,
			mono: true,
			detail: [],
		})
	}
	return out
}

/** 折叠头文案。 */
export function toolRunHeader(events: TraceEvent[]): string {
	const n = toolRunRows(events).length
	return n > 0 ? `${n} 次工具调用` : "暂无工具调用"
}
