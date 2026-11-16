// ThoughtTrace —— 任务执行记录的轨迹视图（`ThinkingTrace` 的接线层）。
//
// 事件 → 行的映射在 `trace-rows.ts`（与 `ToolChips` / 任务行共用一份来源）。这里只把
// 它交给思考轨迹组件，并补上「加载中」与状态表头文案。

import { Text, computed, type JSX } from "nsh"
import { ThinkingTrace } from "../../../components/src/kit/kit-thinking"
import { thinkingRows, type TraceEvent } from "./trace-rows"

export default function ThoughtTrace(props: {
	events: () => TraceEvent[]
	/** 任务是否仍在推进（排队 / 运行 / 等你确认）。 */
	working: () => boolean
	/** 收敛后的表头文案（按任务终态给）。 */
	doneLabel: () => string
	/** 详情请求在途且还没拿到任何事件：先给一行说明。 */
	loading?: () => boolean
}): JSX.Element {
	const rows = computed(() => thinkingRows(props.events()))
	return (
		<If
			when={(props.loading?.() ?? false) && rows().length === 0}
			else={
				<ThinkingTrace
					variant="coding"
					rows={rows}
					working={props.working}
					activeLabel="思考中"
					doneLabel={props.doneLabel}
					style={{ maxWidth: undefined }}
				/>
			}
		>
			<Text style={{ fontSize: 12, color: "rgba(0,0,0,0.4)", paddingVertical: 6 }}>加载中…</Text>
		</If>
	)
}
