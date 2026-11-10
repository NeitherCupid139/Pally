// ToolRun —— 灵动岛执行记录的工具调用视图（`ToolChips` 的接线层）。
//
// 事件 → 行的映射在 `trace-rows.ts`。工具行的 chip 是工具名（含 MCP 的 server·wire）；
// 明细行拿不到内容（CLI 审计只存 `params_hash`，不落参数与正文，NFR-PRIV-1），所以这里
// 的行不可展开；文件差异 chips 也只有画廊演示有数据，主 app 不给。

import { Text, computed, type JSX } from "nsh"
import { ToolChips } from "../../../components/src/kit/kit-toolchips"
import { toolRunHeader, toolRunRows, type TraceEvent } from "./trace-rows"

export default function ToolRun(props: {
	events: () => TraceEvent[]
	/** 详情请求在途且还没拿到任何事件：先给一行说明。 */
	loading?: () => boolean
}): JSX.Element {
	const rows = computed(() => toolRunRows(props.events()))
	const header = computed(() => toolRunHeader(props.events()))
	return (
		<If
			when={(props.loading?.() ?? false) && rows().length === 0}
			else={<ToolChips header={header} rows={rows} style={{ maxWidth: undefined }} />}
		>
			<Text style={{ fontSize: 12, color: "rgba(0,0,0,0.4)", paddingVertical: 6 }}>加载中…</Text>
		</If>
	)
}
