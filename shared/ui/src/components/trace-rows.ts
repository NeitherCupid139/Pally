// trace-rows —— CLI 审计事件 → 轨迹行数据与执行汇总（纯数据，无 JSX）。
//
// 唯一视图：`thinkingRows` → `ThinkingTrace`（任务详情页的执行过程）。
// 完整保留思考过程、工具调用目标、执行明细、耗时与时间戳，帮助用户清晰追踪助理干了什么；
// 同时剥离内部 `bot:<id>:` 前缀与原始 JSON 围栏，避免界面出现技术噪音。

import type { IconsName } from "../../../components/src/Icons"
import type { ThinkingRow, ToolChipDetail } from "../../../components/src/kit/kit-thinking"
import type { CardView, Message } from "../data"

/** `audit.list` 的 EventView（与桥 `TaskDetail.events` 同形）。 */
export interface TraceEvent {
	event_id: string
	seq: number
	created_at: number
	kind: string
	payload: unknown
}

/** 常见工具 → 用户能看懂的动作名与图标（兼容下划线与点号命名）。 */
export const TOOL_LABELS: Record<string, { title: string; icon: IconsName }> = {
	bash: { title: "运行命令", icon: "terminal" },
	read: { title: "读取文件", icon: "file" },
	write: { title: "写入文件", icon: "file" },
	edit: { title: "编辑文件", icon: "pencil" },
	grep: { title: "搜索内容", icon: "search" },
	find: { title: "查找文件", icon: "search" },
	ls: { title: "查看目录", icon: "list-checks" },
	search: { title: "搜索信息", icon: "search" },
	web_search: { title: "搜索网页", icon: "search" },
	fetch: { title: "获取网页", icon: "globe" },
	time: { title: "查询时间", icon: "clock" },
	calc: { title: "计算数据", icon: "sparkles" },
	weather: { title: "查询天气", icon: "sparkles" },
	maps_search: { title: "搜索地点", icon: "map-pin" },
	todo: { title: "更新待办", icon: "list-checks" },
	goal: { title: "更新目标", icon: "list-checks" },
	plan_mode_start: { title: "开始规划", icon: "list-checks" },
	plan_mode_complete: { title: "完成规划", icon: "list-checks" },
	ask_user: { title: "等待你补充信息", icon: "message-circle" },
	spawn_agent: { title: "委派子任务", icon: "sparkles" },
	followup_task: { title: "补充子任务", icon: "sparkles" },
	send_message: { title: "同步进展", icon: "message-circle" },
	wait_agent: { title: "等待子任务完成", icon: "list-checks" },
	list_agents: { title: "查看子任务", icon: "list-checks" },
	interrupt_agent: { title: "中止子任务", icon: "x" },
	location_current: { title: "获取当前位置", icon: "map-pin" },
	mail_list: { title: "查看邮件", icon: "mail" },
	mail_read: { title: "读取邮件", icon: "mail" },
	mail_send: { title: "发送邮件", icon: "mail" },
	notes_list: { title: "查看备忘", icon: "clipboard" },
	reminders_list: { title: "查看提醒事项", icon: "clipboard" },
	reminder_add: { title: "新建提醒事项", icon: "clipboard" },
	calendar_today: { title: "查看日程", icon: "calendar" },
	calendar_add: { title: "新建日程", icon: "calendar" },
	music_now_playing: { title: "查看正在播放", icon: "sparkles" },
	photos_recent: { title: "查看照片", icon: "file" },
	spend_log: { title: "记录账目", icon: "clipboard" },
	spend_summary: { title: "查看账目汇总", icon: "clipboard" },
	health_import: { title: "导入健康数据", icon: "file" },
	mood_check: { title: "记录心情", icon: "sparkles" },
	heart_rate_check: { title: "查看心率", icon: "sparkles" },
	sleep_check: { title: "查看睡眠", icon: "sparkles" },
}

/** 归一化工具名（点号 / 横线统一转下划线查表）。 */
function normalizeToolKey(tool: string): string {
	return tool.trim().toLowerCase().replace(/[.-]+/g, "_")
}

/** 工具名 → 用户看得懂的动作名 + 行首图标（不暴露原始编码）。 */
export function toolMeta(tool: string): { title: string; sub?: string; icon: IconsName; mcp: boolean } {
	if (tool.startsWith("mcp__")) {
		const rest = tool.slice(5)
		const cut = rest.indexOf("__")
		const server = cut >= 0 ? rest.slice(0, cut) : rest
		const name = cut >= 0 ? rest.slice(cut + 2) : ""
		const cleanServer = server.replace(/[_-]+/g, " ").trim()
		const cleanName = name.replace(/[_-]+/g, " ").trim()
		const sub = [cleanServer, cleanName].filter(Boolean).join(" · ")
		return {
			title: "MCP 调用",
			sub: sub || undefined,
			icon: "plug",
			mcp: true,
		}
	}
	const key = normalizeToolKey(tool)
	const known = TOOL_LABELS[key]
	if (known) return { title: known.title, icon: known.icon, mcp: false }
	return { title: "调用工具", icon: "wrench", mcp: false }
}

/** 审批卡的用户视角文案：告诉用户助理要做什么，不暴露 action / risk 编码。 */
export function approvalIntent(action: string, resource: string): string {
	const key = action.trim().toLowerCase()
	const labels: Record<string, string> = {
		"fs.write": "写入文件",
		"fs.edit": "编辑文件",
		"shell.exec": "运行命令",
		"web.fetch": "联网获取信息",
		"connector.write": "修改连接应用",
		"mcp.call": "调用外部工具",
		"agent.delegate": "委派子任务",
		"net.share": "对外分享",
		"federation.send": "向其他 Bot 发送消息",
		"calendar.write": "修改日程",
		"mail.send": "发送邮件",
		"memory.write": "更新记忆",
		"soul.write": "更新人格底稿",
		"project.write": "更新项目上下文",
		"key.set": "修改本机密钥",
		"key.clear": "清除本机密钥",
		"device.register": "注册设备",
		"device.revoke": "撤销设备",
		"approval.decide": "处理审批",
		"grant.upsert": "授予权限",
		"payment.checkout": "发起支付",
		"federation.grant": "授权跨 Bot 共享",
	}
	const label = labels[key] ?? toolMeta(action).title
	return `助理要${label}${resource ? `：${resource}` : ""}`
}

/** 清理助理过程消息中的代码/卡片围栏与内部前缀，仅保留可读自然语言。 */
function sanitizePreview(raw: string): string {
	const cleaned = raw
		.replace(/```[\s\S]*?```/g, "")
		.replace(/^bot:[^:\s]+:(?:\[steer\]:)?/i, "")
		.trim()
	if (!cleaned || (cleaned.startsWith("{") && cleaned.endsWith("}"))) return ""
	return cleaned
}

const payload = (e: TraceEvent) => (e.payload ?? {}) as Record<string, unknown>
const str = (v: unknown, fallback = "") => (typeof v === "string" ? v.trim() : fallback)

/** 时间戳（毫秒）→ `HH:MM` 或 `HH:MM:SS`。 */
function shortClock(ms?: number): string | undefined {
	if (!ms || !Number.isFinite(ms) || ms <= 0) return undefined
	const d = new Date(ms)
	const hh = String(d.getHours()).padStart(2, "0")
	const mm = String(d.getMinutes()).padStart(2, "0")
	return `${hh}:${mm}`
}

/** 毫秒耗时 → 可读短文案（`<1s` 报 ms，`<60s` 报秒，`>=60s` 报分秒）。 */
export function formatDurationMs(ms?: number): string | undefined {
	if (typeof ms !== "number" || !Number.isFinite(ms) || ms < 0) return undefined
	if (ms < 1000) return `${Math.round(ms)}ms`
	const sec = ms / 1000
	if (sec < 60) return `${sec >= 10 ? Math.round(sec) : sec.toFixed(1)}s`
	const m = Math.floor(sec / 60)
	const rem = Math.round(sec % 60)
	return rem > 0 ? `${m}分${rem}秒` : `${m}分钟`
}

/** 从工具事件 payload 提取展示在 chip 里的目标对象（文件名 / 查询词 / 命令 / 资源）。 */
function extractToolTarget(p: Record<string, unknown>, fallbackSub?: string): string | undefined {
	const keys = ["target", "path", "file", "query", "command", "url", "resource", "scope", "title"]
	for (const k of keys) {
		const v = str(p[k])
		if (v) return v
	}
	return fallbackSub
}

/** 从 payload 提取多行明细（支持字符串、字符串数组或结构化 detail）。 */
function extractDetailLines(p: Record<string, unknown>, ok?: boolean): ToolChipDetail[] {
	const lines: ToolChipDetail[] = []
	const pushText = (v: unknown, tone?: "add" | "del" | "ctx") => {
		if (typeof v === "string") {
			for (const part of v.split(/\r?\n/)) {
				const t = part.trim()
				if (t) lines.push({ text: t, tone })
			}
		} else if (Array.isArray(v)) {
			for (const item of v) {
				if (typeof item === "string" && item.trim()) {
					lines.push({ text: item.trim(), tone })
				} else if (item && typeof item === "object") {
					const obj = item as Record<string, unknown>
					const text = str(obj.text)
					if (text) {
						const t = obj.tone === "add" || obj.tone === "del" || obj.tone === "ctx" ? obj.tone : tone
						lines.push({ text, tone: t })
					}
				}
			}
		}
	}
	pushText(p.detail)
	pushText(p.summary, ok === true ? "add" : ok === false ? "del" : "ctx")
	pushText(p.output, "ctx")
	pushText(p.result, ok === false ? "del" : "ctx")
	pushText(p.error, "del")
	const deliverable = str(p.deliverable)
	if (deliverable) lines.push({ text: `产出文件：${deliverable}`, tone: "add" })
	return lines
}

/** 事件流 → 轨迹行；保留思考、工具目标、明细、耗时与时间戳，让任务详情可直接追踪助理做了什么。 */
export function thinkingRows(events: TraceEvent[]): ThinkingRow[] {
	const out: ThinkingRow[] = []
	const pendingTool: { index: number; tool: string; startedAt: number }[] = []
	let pendingApproval: number | null = null
	for (const e of events) {
		const p = payload(e)
		const ts = shortClock(e.created_at)
		switch (e.kind) {
			case "task_created": {
				const note = str(p.note) || str(p.summary)
				out.push({
					id: e.event_id,
					icon: "sparkles",
					primary: "开始处理任务",
					meta: ts,
					state: "ok",
					detail: note ? [{ text: note, tone: "ctx" }] : undefined,
					defaultOpen: !!note,
				})
				break
			}
			case "thinking":
			case "reasoning":
			case "thought":
			case "plan": {
				const heading = str(p.title) || (e.kind === "plan" ? "制定执行计划" : "思考与分析")
				const body = sanitizePreview(str(p.text) || str(p.content) || str(p.thought) || str(p.summary))
				const detailLines = extractDetailLines(p)
				if (body) detailLines.unshift({ text: body, tone: "ctx" })
				if (detailLines.length > 0) {
					out.push({
						id: e.event_id,
						icon: e.kind === "plan" ? "list-checks" : "sparkles",
						primary: heading,
						meta: ts,
						state: "ok",
						detail: detailLines,
						defaultOpen: true,
					})
				}
				break
			}
			case "agent_message": {
				const text = sanitizePreview(str(p.preview) || str(p.text) || str(p.content))
				if (text) {
					out.push({
						id: e.event_id,
						icon: "message-circle",
						primary: text,
						meta: ts,
						prose: true,
					})
				}
				break
			}
			case "tool_started": {
				const tool = str(p.tool, "工具")
				const meta = toolMeta(tool)
				const target = extractToolTarget(p, meta.sub)
				const startDetails = extractDetailLines(p)
				out.push({
					id: e.event_id,
					icon: meta.icon,
					primary: meta.title,
					chip: target,
					mono: !!target && /[/.:\-_]/.test(target),
					meta: ts,
					state: "running",
					detail: startDetails.length > 0 ? startDetails : undefined,
					defaultOpen: startDetails.length > 0,
				})
				pendingTool.push({ index: out.length - 1, tool, startedAt: e.created_at })
				break
			}
			case "tool_finished": {
				const tool = str(p.tool)
				const ok = p.ok !== false
				const finishDetails = extractDetailLines(p, ok)
				const explicitDur = typeof p.duration_ms === "number" ? p.duration_ms : undefined
				for (let i = pendingTool.length - 1; i >= 0; i--) {
					if (pendingTool[i]!.tool === tool) {
						const slot = pendingTool[i]!
						const row = out[slot.index]
						if (row) {
							row.state = ok ? "ok" : "error"
							const dur = formatDurationMs(
								explicitDur ?? (e.created_at > slot.startedAt ? e.created_at - slot.startedAt : undefined),
							)
							if (dur) row.meta = ts ? `${dur} · ${ts}` : dur
							if (!row.chip) {
								const target = extractToolTarget(p)
								if (target) {
									row.chip = target
									row.mono = /[/.:\-_]/.test(target)
								}
							}
							if (finishDetails.length > 0) {
								row.detail = [...(row.detail ?? []), ...finishDetails]
								row.defaultOpen = true
							}
						}
						pendingTool.splice(i, 1)
						break
					}
				}
				break
			}
			case "approval_requested": {
				const reason = str(p.resource) || str(p.action)
				out.push({
					id: e.event_id,
					icon: "clipboard",
					primary: "等待你确认",
					chip: reason || undefined,
					meta: ts,
					state: "running",
				})
				pendingApproval = out.length - 1
				break
			}
			case "approval_decided": {
				const approved = p.approved === true
				const label = approved ? "已批准继续" : "已拒绝操作"
				const state = approved ? "ok" : "error"
				if (pendingApproval !== null && out[pendingApproval]) {
					out[pendingApproval] = {
						...out[pendingApproval]!,
						icon: approved ? "check" : "x",
						primary: label,
						meta: ts,
						state,
					}
					pendingApproval = null
				} else {
					out.push({ id: e.event_id, icon: approved ? "check" : "x", primary: label, meta: ts, state })
				}
				break
			}
			case "plugin_denied":
				out.push({
					id: e.event_id,
					icon: "shield",
					primary: "操作已被拦截",
					secondary: str(p.reason) || undefined,
					meta: ts,
					state: "error",
				})
				break
			case "task_succeeded": {
				const deliv = str(p.deliverable)
				const summary = str(p.summary)
				const detail: ToolChipDetail[] = []
				if (summary) detail.push({ text: summary, tone: "ctx" })
				if (deliv) detail.push({ text: `产出文件：${deliv}`, tone: "add" })
				out.push({
					id: e.event_id,
					icon: "check",
					primary: "任务执行完成",
					chip: deliv || undefined,
					mono: !!deliv,
					meta: ts,
					state: "ok",
					detail: detail.length > 0 ? detail : undefined,
					defaultOpen: detail.length > 0,
				})
				break
			}
			case "task_failed": {
				const err = str(p.error) || str(p.reason)
				out.push({
					id: e.event_id,
					icon: "x",
					primary: "任务执行失败",
					meta: ts,
					state: "error",
					detail: err ? [{ text: err, tone: "del" }] : undefined,
					defaultOpen: !!err,
				})
				break
			}
			default:
				break
		}
	}
	return out
}

export interface TraceSummary {
	totalSteps: number
	thinkingCount: number
	toolCount: number
	tools: { name: string; icon: IconsName }[]
	deliverables: string[]
}

/** 汇总单次任务的思考次数、工具调用次数与用到的工具清单，供任务详情顶栏概览展示。 */
export function summarizeTrace(events: TraceEvent[], extraStepsCount = 0): TraceSummary {
	let thinkingCount = 0
	let toolCount = 0
	const seenTools = new Set<string>()
	const tools: { name: string; icon: IconsName }[] = []
	const deliverables: string[] = []
	const seenDeliv = new Set<string>()

	for (const e of events) {
		const p = payload(e)
		if (
			e.kind === "thinking" ||
			e.kind === "reasoning" ||
			e.kind === "thought" ||
			e.kind === "plan" ||
			e.kind === "agent_message"
		) {
			thinkingCount += 1
		} else if (e.kind === "tool_started") {
			toolCount += 1
			const rawTool = str(p.tool, "工具")
			const meta = toolMeta(rawTool)
			const label = meta.sub ? `${meta.title} · ${meta.sub}` : meta.title
			if (!seenTools.has(label)) {
				seenTools.add(label)
				tools.push({ name: label, icon: meta.icon })
			}
		}
		const deliv = str(p.deliverable)
		if (deliv && !seenDeliv.has(deliv)) {
			seenDeliv.add(deliv)
			deliverables.push(deliv)
		}
	}
	return {
		totalSteps: thinkingRows(events).length + extraStepsCount,
		thinkingCount,
		toolCount: toolCount + extraStepsCount,
		tools,
		deliverables,
	}
}

const CARD_TOOL_LABELS: Record<string, { label: string; icon: IconsName }> = {
	weather: { label: "天气卡片", icon: "sparkles" },
	map: { label: "地图卡片", icon: "map-pin" },
	stock: { label: "行情卡片", icon: "sparkles" },
	event: { label: "活动卡片", icon: "clipboard" },
	calendar: { label: "日程卡片", icon: "clipboard" },
	boarding: { label: "登机牌卡片", icon: "sparkles" },
	receipt: { label: "小票卡片", icon: "clipboard" },
	mail: { label: "邮件卡片", icon: "message-circle" },
	heart: { label: "心率卡片", icon: "sparkles" },
	focus: { label: "专注卡片", icon: "sparkles" },
	parcel: { label: "快递卡片", icon: "clipboard" },
	cart: { label: "购物车卡片", icon: "clipboard" },
	todo: { label: "待办卡片", icon: "list-checks" },
	date: { label: "日期卡片", icon: "clipboard" },
	countdown: { label: "倒数日卡片", icon: "clipboard" },
	datediff: { label: "日期间隔卡片", icon: "clipboard" },
	weeknum: { label: "周数卡片", icon: "clipboard" },
	translate: { label: "翻译卡片", icon: "globe" },
	recipe: { label: "菜谱卡片", icon: "clipboard" },
	music: { label: "音乐卡片", icon: "sparkles" },
	fx: { label: "汇率卡片", icon: "sparkles" },
	word: { label: "词典卡片", icon: "file" },
	compare: { label: "对比卡片", icon: "list-checks" },
	decision: { label: "决策卡片", icon: "list-checks" },
	scorecard: { label: "评分卡片", icon: "list-checks" },
	rank: { label: "评估卡片", icon: "list-checks" },
	trip: { label: "行程卡片", icon: "map-pin" },
	palette: { label: "配色卡片", icon: "sparkles" },
	timeline: { label: "时间线卡片", icon: "list-checks" },
	habit: { label: "打卡卡片", icon: "list-checks" },
	snippet: { label: "代码片段卡片", icon: "code" },
	meeting: { label: "会议纪要卡片", icon: "clipboard" },
	split: { label: "分账卡片", icon: "clipboard" },
	tip: { label: "AA 分摊卡片", icon: "clipboard" },
	bill: { label: "账单分摊卡片", icon: "clipboard" },
	chart: { label: "统计图卡片", icon: "sparkles" },
	expense: { label: "记账卡片", icon: "clipboard" },
	goal: { label: "目标卡片", icon: "list-checks" },
	convert: { label: "单位换算卡片", icon: "sparkles" },
	rep: { label: "换算卡片", icon: "sparkles" },
	links: { label: "链接卡片", icon: "globe" },
	loan: { label: "房贷计算卡片", icon: "clipboard" },
	installment: { label: "分期计算卡片", icon: "clipboard" },
	debt: { label: "还款计算卡片", icon: "clipboard" },
	worldclock: { label: "世界时钟卡片", icon: "globe" },
	doc: { label: "文档卡片", icon: "file" },
	mermaid: { label: "流程图卡片", icon: "sparkles" },
	qrcode: { label: "二维码卡片", icon: "sparkles" },
	budget: { label: "预算卡片", icon: "clipboard" },
	workout: { label: "训练卡片", icon: "list-checks" },
	quiz: { label: "测验卡片", icon: "list-checks" },
	pick: { label: "抽签卡片", icon: "sparkles" },
	quote: { label: "摘录卡片", icon: "file" },
	month: { label: "月历卡片", icon: "clipboard" },
	pay: { label: "薪资计算卡片", icon: "clipboard" },
	material: { label: "建材计算卡片", icon: "clipboard" },
}

function cardBriefTarget(card: CardView): string | undefined {
	const data = card.data as Record<string, unknown> | undefined
	if (!data) return undefined
	if (typeof data.title === "string" && data.title.trim()) return data.title.trim()
	if (typeof data.name === "string" && data.name.trim()) return data.name.trim()
	if (typeof data.place === "string" && data.place.trim()) return data.place.trim()
	if (typeof data.carrier === "string" && data.carrier.trim()) return data.carrier.trim()
	if (typeof data.word === "string" && data.word.trim()) return data.word.trim()
	if (typeof data.store === "string" && data.store.trim()) return data.store.trim()
	if ("data" in data && data.data && typeof data.data === "object") {
		const inner = data.data as Record<string, unknown>
		if (typeof inner.title === "string" && inner.title.trim()) return inner.title.trim()
	}
	return undefined
}

/** 将结果中的富卡片转为紧凑的工具调用步骤行（任务详情里不再展开完整卡片）。 */
export function cardToolRows(
	messages: Extract<Message, { kind: "card" | "weather" }>[],
): ThinkingRow[] {
	return messages.map((m, idx) => {
		if (m.kind === "weather") {
			const place = m.data?.place || m.city
			return {
				id: `card-tool-${m.id}-${idx}`,
				icon: "sparkles",
				primary: "生成天气卡片",
				chip: place || undefined,
				state: m.state === "error" ? "error" : m.state === "loading" ? "running" : "ok",
			}
		}
		const variant =
			"variant" in m.card.data && typeof m.card.data.variant === "string"
				? m.card.data.variant
				: undefined
		const spec =
			(variant ? CARD_TOOL_LABELS[variant] : undefined) ??
			CARD_TOOL_LABELS[m.card.type] ?? { label: "工具卡片", icon: "sparkles" as IconsName }
		return {
			id: `card-tool-${m.id}-${idx}`,
			icon: spec.icon,
			primary: `生成${spec.label}`,
			chip: cardBriefTarget(m.card),
			state: "ok",
		}
	})
}
