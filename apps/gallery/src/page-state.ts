// 画廊「页面」标签自备的 App 层状态。
//
// shared/ui 的会话 / 任务 / 新建助理 / 工作面板本来依赖主应用 App 组件持有的
// 会话管线状态（bots / typing / 草稿 / 侧栏开关…）。画廊是开发壳、不连 CLI，
// 这里用同一套信号与回调把这个缺口补齐，好让四个页面挂的是**真组件**而不是
// 手搭的假版式。状态只活在画廊内，不写回 shared/ui，也不伪造 CLI 回执。

import { signal } from "nsgo"
import {
	DEFAULT_LOOK,
	type AppId,
	type Bot,
	type Look,
	type Message,
} from "../shared/ui/src/data"
import { uid } from "../shared/ui/src/lib"
import type { Actions } from "../shared/ui/src/components/Messages"
import type { Task } from "../shared/ui/src/components/Tasks"

const starter = (id: string, name: string, desc: string, face: Look["face"]): Bot => ({
	id,
	name,
	desc,
	time: "09:41",
	face,
	expression: DEFAULT_LOOK.expression,
	messages: [
		{ id: uid("m"), kind: "user", text: "帮我看一下今天有哪些需要我确认的任务？", sentAt: Date.now() - 6 * 60_000 },
		{ id: uid("m"), kind: "bot", text: "今天有 1 项待确认，2 项正在进行。你可以在右侧工作面板里查看细节。", sentAt: Date.now() - 5 * 60_000 },
	],
})

export const bots = signal<Bot[]>([
	starter("gallery-pally", "Pally", "本机助理（画廊示例状态）", "monalisa"),
	starter("gallery-scholar", "学者", "查证与总结", "einstein"),
])

export const activeBotId = signal("gallery-pally")
export const activeBot = () => bots().find((b) => b.id === activeBotId()) ?? bots()[0]!

/** 画廊只演示状态转移，typing 由示例任务挂上，不走 CLI。 */
export const typing = signal<Record<string, boolean>>({ "gallery-pally": true })

export const tasks = signal<Task[]>([
	{ bot: activeBot(), kind: "needs", title: "确认发送本周汇总邮件", detail: "等待你确认" },
	{ bot: activeBot(), kind: "working", title: "整理会议纪要", detail: "正在处理" },
	{ bot: activeBot(), kind: "done", title: "查询今日天气", detail: "已完成" },
])

export const draft = signal<{ text: string; nonce: number } | null>(null)
export const editing = signal(false)
export const quote = signal<{ who: string; at?: number; text: string } | null>(null)
export const sideOpen = signal(false)
export const enterToSend = signal(true)

export const connections = signal<Record<AppId, boolean>>({} as Record<AppId, boolean>)

export const setConnection = (app: AppId, on: boolean) =>
	connections.update((c) => ({ ...c, [app]: on }))

const patchMessages = (botId: string, fn: (messages: Message[]) => Message[]) =>
	bots.update((list) =>
		list.map((b) => (b.id === botId ? { ...b, messages: fn(b.messages) } : b)),
	)

export const send = (text: string) => {
	const body = text.trim()
	if (!body) return
	const append: Message = { id: uid("m"), kind: "user", text: body, sentAt: Date.now() }
	const prefix = quote() ? `> 引用 ${quote()!.who}：${quote()!.text}\n\n` : ""
	quote.set(null)
	draft.set(null)
	editing.set(false)
	patchMessages(activeBot().id, (messages) => [
		...messages,
		{ ...append, text: `${prefix}${append.text}` },
	])
}

export const createBot = (input: { name: string; desc: string; look: Look }) => {
	const bot: Bot = {
		...input.look,
		id: uid("bot"),
		name: input.name,
		desc: input.desc,
		time: "刚刚",
		messages: [],
	}
	bots.update((list) => [...list, bot])
	activeBotId.set(bot.id)
}

export const actions: Actions = {
	edit: (msgId, text) => {
		draft.set({ text, nonce: Date.now() })
		editing.set(true)
		void msgId
	},
	compose: (text) => draft.set({ text, nonce: Date.now() }),
	quote: (msgId) => {
		const target = activeBot()
			.messages.find((m) => m.id === msgId)
		if (!target || (target.kind !== "user" && target.kind !== "bot")) return
		quote.set({
			who: target.kind === "user" ? "我" : activeBot().name,
			at: target.sentAt,
			text: target.text,
		})
	},
	stick: (msgId, emoji, by = "me") =>
		patchMessages(activeBot().id, (messages) =>
			messages.map((m) => (m.id === msgId ? { ...m, sticker: emoji ? { e: emoji, by } : undefined } : m)),
		),
	remove: (msgId) =>
		patchMessages(activeBot().id, (messages) => messages.filter((m) => m.id !== msgId)),
}
