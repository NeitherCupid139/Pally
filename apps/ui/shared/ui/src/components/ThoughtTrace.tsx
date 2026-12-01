// ThoughtTrace —— 任务执行过程的轨迹视图（`ThinkingTrace` 的接线层）。
//
// 事件与卡片调用 → 行的映射在 `trace-rows.ts`。这里将步骤列表统一交给
// `ThinkingTrace`（`steps` 档位：干净的逐步勾选与工具调用，无原始编码）。

import { Text, computed, type JSX } from "nsgo"
import { ThinkingTrace, type ThinkingRow } from "../../../components/src/kit/kit-thinking"
import { thinkingRows, type TraceEvent } from "./trace-rows"

export default function ThoughtTrace(props: {
	events: () => TraceEvent[]
	/** 追加在末尾的步骤行（如卡片工具调用占位行）。 */
	extraRows?: () => ThinkingRow[]
	/** 任务是否仍在推进（排队 / 运行 / 等你确认）。 */
	working: () => boolean
	/** 收敛后的表头文案（按任务终态给）。 */
	doneLabel: () => string
	/** 详情请求在途且还没拿到任何事件：先给一行说明。 */
	loading?: () => boolean
}): JSX.Element {
	const rows = computed(() => [...thinkingRows(props.events()), ...(props.extraRows?.() ?? [])])
	return (
		<If
			when={(props.loading?.() ?? false) && rows().length === 0}
			else={
				<ThinkingTrace
					variant="coding"
					rows={rows}
					working={props.working}
					activeLabel="正在思考并执行"
					doneLabel={props.doneLabel}
					style={{ maxWidth: "100%" }}
				/>
			}
		>
			<Text style={{ fontSize: 12, color: "rgba(0,0,0,0.4)", paddingVertical: 6 }}>正在加载步骤…</Text>
		</If>
	)
}
