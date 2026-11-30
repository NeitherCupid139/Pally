// TaskList —— 右侧面板「任务」页的任务行视图（`TaskRows` 的接线层）。
//
// 状态映射：排队 → pending、运行 → running、等你确认 / 需人工处理 → waiting（黄色待处理）、
// 已完成 → done、失败 / 超时 / 被拒绝 → failed、取消 / 中断 → stopped。整行点击交给调用方
// （面板里 = 推入任务详情页），明细留在详情页里看，所以这里不给行内明细。

import { computed, type JSX } from "nsgo"
import { TaskRows, type TaskRowItem, type TaskRowStatus } from "../../../components/src/kit/kit-taskrows"
import type { LiveTask } from "../bridge"

const STATUS: Record<string, TaskRowStatus> = {
	queued: "pending",
	running: "running",
	waiting_approval: "waiting",
	waiting_user: "waiting",
	succeeded: "done",
	failed: "failed",
	timed_out: "failed",
	rejected: "failed",
	cancelled: "stopped",
	interrupted: "stopped",
}

export default function TaskList(props: {
	tasks: () => LiveTask[]
	/** 任务标题（已去掉 `bot:<id>:` 前缀）。 */
	title: (t: LiveTask) => string
	onOpen: (t: LiveTask) => void
}): JSX.Element {
	const rows = computed<TaskRowItem[]>(() =>
		props.tasks().map((t) => ({
			id: t.id,
			label: props.title(t),
			status: t.needs_human ? "waiting" : (STATUS[t.state] ?? "pending"),
			details: [],
		})),
	)
	const byId = (id: string) => props.tasks().find((t) => t.id === id)
	return (
		<TaskRows
			rows={rows}
			style={{ maxWidth: "100%" }}
			onRowPress={(id) => {
				const t = byId(id)
				if (t) props.onOpen(t)
			}}
		/>
	)
}
