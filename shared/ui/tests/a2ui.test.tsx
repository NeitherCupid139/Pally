import { expect, test } from "nsh/test"
import {
  A2UI_BASIC_CATALOG_ID,
  A2UI_PALLY_CATALOG_ID,
  validateA2UIEnvelope,
  validateChatStreamFrame,
  validateChatStreamReceipt,
  validateChatStreamStartFailed,
  validateRendererEvent,
} from "../src/a2ui/protocol"
import { streamFrameMatchesReceipt, upsertStableAssistantMessage } from "../src/a2ui/chat-row"
import { selectChatRowsToApply } from "../src/chat-feed"
import { makeA2UIRendererTransport } from "../src/a2ui/transport"
import { A2UI_MODAL_ANIMATION, A2UI_SURFACE_MAX_WIDTH, catalogAccessibilityLabel, catalogAccessibilityOptions, dispatchAction, executeRendererFunction, resolveCatalogValue, type CatalogRuntime } from "../src/a2ui/catalog"
import { A2UIStore, a2uiSessions, surfacesForMessage } from "../src/a2ui/store"

function makeFrame(taskId: string, sourceMessageId: string, streamId: string, seq: number, type: "text_delta" | "a2ui" | "complete", payload: Record<string, unknown> = {}) {
  return { botId: "bot-test", taskId, sessionId: taskId, sourceMessageId, streamId, seq, type, ...payload }
}
function createSurface(surfaceId: string, sendDataModel = true) {
  return {
    version: "1.0",
    createSurface: {
      surfaceId,
      catalogId: A2UI_BASIC_CATALOG_ID,
      sendDataModel,
      components: [{ id: "root", component: "Column", children: [] }],
      dataModel: { value: "start" },
    },
  }
}
function throws(fn: () => unknown): boolean {
  try { fn(); return false } catch { return true }
}


test("v1.0 envelope 校验通过 Basic Catalog 与 Pally Card Catalog 并拒绝未知 component/function/catalog", () => {
  expect(validateA2UIEnvelope(createSurface("schema-good"))).toBeTruthy()
  expect(validateA2UIEnvelope({
    version: "1.0",
    createSurface: {
      surfaceId: "pally-card-good",
      catalogId: A2UI_PALLY_CATALOG_ID,
      components: [{
        id: "root",
        component: "GaugeCard",
        title: "性能评分",
        valueText: { "@path": "/score" },
        position: 0.9,
        activeSegment: 1,
        segments: [
          { weight: 50, color: "#F59E0B", label: "一般" },
          { weight: 50, color: "#10B981", label: "优秀" },
        ],
      }],
      dataModel: { score: "92" },
    },
  })).toBeTruthy()
  expect(throws(() => validateA2UIEnvelope({ version: "1.0", createSurface: { surfaceId: "bad-component", components: [{ id: "root", component: "ArbitraryHTML", html: "<script>" }] } }))).toBe(true)
  expect(throws(() => validateA2UIEnvelope({ version: "1.0", createSurface: { surfaceId: "bad-function", components: [{ id: "root", component: "Text", text: { "@call": "eval", args: { code: "alert(1)" } } }] } }))).toBe(true)
  expect(throws(() => validateA2UIEnvelope({ version: "1.0", createSurface: { surfaceId: "bad-catalog", catalogId: "https://untrusted.example/catalog.json" } }))).toBe(true)
  expect(throws(() => validateA2UIEnvelope({ version: "2.0", createSurface: { surfaceId: "bad-version" } }))).toBe(true)
})

test("stream DTO 强制 taskId=sessionId，重复帧去重、缺序帧被拒、按序帧更新", async () => {
  const taskId = `task-order-${Date.now()}`
  const sourceId = "41001"
  const streamId = `stream-order-${Date.now()}`
  expect(throws(() => validateChatStreamFrame({ ...makeFrame(taskId, sourceId, streamId, 1, "text_delta", { text: "x" }), sessionId: "different-task" }))).toBe(true)
  expect(validateChatStreamStartFailed({ requestId: "req-1", safeError: { code: "unavailable", message: "连接失败", retryable: true } }).requestId).toBe("req-1")
  expect(throws(() => validateChatStreamReceipt({ botId: "bot", taskId, sessionId: "wrong", sourceMessageId: sourceId, streamId, afterSeq: 0 }))).toBe(true)
  const store = new A2UIStore()
  const frame1 = makeFrame(taskId, sourceId, streamId, 1, "a2ui", { envelope: createSurface(`surface-order-${Date.now()}`) })
  const first = await store.ingest(frame1)
  expect(first.accepted).toBe(true)
  const duplicate = await store.ingest(frame1)
  expect(duplicate.accepted && duplicate.duplicate === true).toBe(true)
  const gap = await store.ingest(makeFrame(taskId, sourceId, streamId, 3, "text_delta", { text: "late" }))
  expect(!gap.accepted && gap.gap?.expected === 2).toBe(true)
  const applied = await store.ingest(makeFrame(taskId, sourceId, streamId, 2, "text_delta", { text: "ok" }))
  expect(applied.accepted).toBe(true)
})

test("surface 仅在来源 task/message 显示，delete 后即使新 stream 重放也不复活", async () => {
  const suffix = `${Date.now()}-${Math.random()}`
  const taskA = `task-A-${suffix}`
  const taskB = `task-B-${suffix}`
  const sourceA = `41002-${suffix}`
  const sourceB = `41003-${suffix}`
  const surfaceId = `surface-delete-${suffix}`
  const store = new A2UIStore()
  expect((await store.ingest(makeFrame(taskA, sourceA, `stream-A-${suffix}`, 1, "a2ui", { envelope: createSurface(surfaceId) }))).accepted).toBe(true)
  expect((await store.ingest(makeFrame(taskB, sourceB, `stream-B-${suffix}`, 1, "a2ui", { envelope: createSurface(surfaceId) }))).accepted).toBe(true)
  expect(surfacesForMessage("bot-test", sourceA, taskA).length).toBe(1)
  const restored = new A2UIStore()
  await restored.load("bot-test", taskA, taskA)
  expect(surfacesForMessage("bot-test", sourceA, taskA).length).toBe(1)
  expect(surfacesForMessage("bot-test", sourceA, taskB).length).toBe(0)
  expect(surfacesForMessage("bot-test", sourceB, taskB).length).toBe(1)
  expect((await store.ingest(makeFrame(taskA, sourceA, `stream-A-${suffix}`, 2, "a2ui", { envelope: { version: "1.0", updateDataModel: { surfaceId, path: "/value", value: "updated" } } }))).accepted).toBe(true)
  const sessionA = a2uiSessions().find((session) => session.taskId === taskA)
  expect(JSON.stringify(sessionA?.surfaces[surfaceId]?.dataModel)).toBe(JSON.stringify({ value: "updated" }))
  expect((await store.ingest(makeFrame(taskA, sourceA, `stream-A-${suffix}`, 3, "a2ui", { envelope: { version: "1.0", deleteSurface: { surfaceId } } }))).accepted).toBe(true)
  expect(surfacesForMessage("bot-test", sourceA, taskA).length).toBe(0)
  const replay = await store.ingest(makeFrame(taskA, sourceA, `stream-replay-${suffix}`, 1, "a2ui", { envelope: createSurface(surfaceId) }))
  expect(replay.accepted).toBe(false)
  expect(surfacesForMessage("bot-test", sourceA, taskA).length).toBe(0)
  await store.clearTask(taskB)
  expect(surfacesForMessage("bot-test", sourceB, taskB).length).toBe(0)
  const clearedReplay = await store.ingest(makeFrame(taskB, sourceB, `stream-replay-B-${suffix}`, 1, "a2ui", { envelope: createSurface(`surface-again-${suffix}`) }))
  expect(clearedReplay.accepted).toBe(false)
  expect(a2uiSessions().some((session) => session.taskId === taskA && session.sessionId !== taskA)).toBe(false)
})

test("Basic Catalog functions 使用数据绑定并回传 v1.0 function response，副作用函数受用户激活保护", () => {
  const runtime: CatalogRuntime = { surfaceId: "surface-fn", taskId: "task-fn", sessionId: "task-fn", sourceMessageId: "41006", streamId: "stream-fn", dataModel: () => ({ name: "Ada" }), onValueChange: () => {}, onAction: () => {}, onOpenExternal: () => {}, localValues: () => ({}), setLocalValue: () => {}, tabs: () => ({}), setTab: () => {}, dialogs: () => ({}), setDialog: () => {} }
  const formatted = resolveCatalogValue({ "@call": "formatString", args: { value: "Hello ${/name}" } }, runtime)
  expect(formatted).toBe("Hello Ada")
  expect(resolveCatalogValue({ "@call": "formatString", args: { value: "${'Hi'} ${2} ${true} ${/name}" } }, runtime)).toBe("Hi 2 true Ada")
  expect(resolveCatalogValue({ "@call": "formatString", args: { value: "${formatNumber(value: ${/count}, decimals: 0)}" } }, { ...runtime, dataModel: () => ({ count: 1200 }) })).toBe("1,200")
  expect(resolveCatalogValue({ "@call": "formatString", args: { value: "${formatDate(value: ${/date}, format: 'yyyy-MM-dd')}" } }, { ...runtime, dataModel: () => ({ date: "2026-05-04T00:00:00Z" }) })).toBe("2026-05-04")
  expect(resolveCatalogValue({ "@call": "formatString", args: { value: "${now()}" } }, runtime)).toMatch(/^\d{4}-\d{2}-\d{2}T/)
  const response = executeRendererFunction({ functionCallId: "call-1", callFunction: { "@call": "and", catalogId: A2UI_BASIC_CATALOG_ID, args: { values: [true, true] } } }, runtime)
  expect("rendererFunctionResponse" in response && response.rendererFunctionResponse.value).toBe(true)
  const denied = executeRendererFunction({ functionCallId: "call-2", callFunction: { "@call": "openUrl", catalogId: A2UI_BASIC_CATALOG_ID, args: { url: "https://example.com" } } }, runtime)
  expect("rendererFunctionResponse" in denied && denied.rendererFunctionResponse.functionCallId).toBe("call-2")
  expect("rendererFunctionResponse" in denied && denied.rendererFunctionResponse.error.code).toBe("INVALID_FUNCTION_CALL")
  expect("rendererFunctionResponse" in denied && denied.rendererFunctionResponse.error.message).toBe("Function 'openUrl' requires user activation context to execute.")
  let opened = false
  const actionRuntime = { ...runtime, onOpenExternal: () => { opened = true } }
  expect(throws(() => resolveCatalogValue({ "@call": "openUrl", catalogId: A2UI_BASIC_CATALOG_ID, args: { url: "https://example.com" } }, runtime))).toBe(true)
  expect(throws(() => dispatchAction({ action: { functionCall: { "@call": "openUrl", args: { url: "https://example.com" } } } }, actionRuntime))).toBe(true)
  expect(opened).toBe(false)
})

test("start receipt 建稳定 assistant placeholder，delta/final 同行覆盖且 frame 身份强校验", () => {
  const receipt = validateChatStreamReceipt({ botId: "bot-test", taskId: "task-row", sessionId: "task-row", sourceMessageId: "41004", streamId: "stream-row", afterSeq: 0 })
  const identity = { botId: receipt.botId, taskId: receipt.taskId, sourceMessageId: receipt.sourceMessageId }
  const matching = { botId: receipt.botId, taskId: receipt.taskId, sessionId: receipt.sessionId, sourceMessageId: receipt.sourceMessageId, streamId: receipt.streamId }
  expect(streamFrameMatchesReceipt(matching, receipt)).toBe(true)
  expect(streamFrameMatchesReceipt({ ...matching, taskId: "wrong-task" }, receipt)).toBe(false)
  const placeholder = upsertStableAssistantMessage([], identity, "", receipt.streamId, false)
  const delta = upsertStableAssistantMessage(placeholder, identity, "Hello world", "stream-row", false)
  const final = upsertStableAssistantMessage(delta, identity, "Hello world!", "stream-row", true)
  expect(final.length).toBe(1)
  expect(final[0].id).toBe("41004")
  expect(final[0].kind === "bot" && final[0].text).toBe("Hello world!")
  expect(final[0].kind === "bot" && final[0].taskId).toBe("task-row")
  expect(final[0].kind === "bot" && final[0].streamComplete).toBe(true)
})

test("sendDataModel metadata 独立携带 full model，不改 renderer_to_agent event", () => {
  const event = validateRendererEvent({ version: "1.0", action: { name: "submit", surfaceId: "surface-meta", sourceComponentId: "submit", timestamp: new Date().toISOString(), context: { selected: true } } })
  const model = { form: { name: "Ada" } }
  const base = { botId: "bot-test", taskId: "task-meta", sessionId: "task-meta", sourceMessageId: "41005", streamId: "stream-meta", eventId: "evt-meta" }
  const enabled = makeA2UIRendererTransport(base, event, { surfaceId: "surface-meta", dataModel: model, sendDataModel: true })
  expect(enabled.event).toBe(event)
  expect(enabled.a2uiRendererDataModel?.version).toBe("1.0")
  expect(enabled.a2uiRendererDataModel?.surfaces["surface-meta"]).toBe(model)
  expect("action" in enabled.event && !!enabled.event.action.context).toBe(true)
  const disabled = makeA2UIRendererTransport(base, event, { surfaceId: "surface-meta", dataModel: model, sendDataModel: false })
  expect(disabled.a2uiRendererDataModel).toBe(undefined)
})

test("A2UI surface maxWidth 620、Basic control 暴露读屏 label、弹层静态无动画", () => {
  const runtime: CatalogRuntime = { surfaceId: "test", taskId: "task", sessionId: "task", sourceMessageId: "m", streamId: "s", dataModel: () => ({}), onValueChange: () => {}, onAction: () => {}, onOpenExternal: () => {}, localValues: () => ({}), setLocalValue: () => {}, tabs: () => ({}), setTab: () => {}, dialogs: () => ({}), setDialog: () => {} }
  expect(A2UI_SURFACE_MAX_WIDTH).toBe(620)
  expect(catalogAccessibilityLabel({ component: "Button", "@accessibility": { label: "提交订单" } }, runtime)).toBe("提交订单")
  expect(A2UI_MODAL_ANIMATION).toBe("none")
})

test("feed 行应用判定：新行应用、正文有变化的旧行重放、未变的旧行跳过", () => {
  // 新行（seq > 游标）照常应用。
  expect(selectChatRowsToApply([{ seq: 64, text: "x" }], 63, new Map())).toHaveLength(1)
  // A2UI 流回合「开始即插空行、正文原地 UPDATE」：在逧行的空正文被游标越过后，
  // 完成正文到达时必须重放——否则回复永远不进会话（2026-11-17 人工报）。
  const seen = new Map<number, string>([[61, ""]])
  expect(selectChatRowsToApply([{ seq: 61, text: "done" }], 69, seen)).toHaveLength(1)
  // 正文没变的行不重放（快照每秒都带最近 50 条，去重靠它）。
  expect(selectChatRowsToApply([{ seq: 61, text: "done" }], 69, new Map([[61, "done"]]))).toHaveLength(0)
  // 从未记录过正文的旧行补放一次：修复旧版本游标越过造成的缺口；
  // 应用层按稳定 id 幂等（已在会话里的行原位更新，不会重复）。
  expect(selectChatRowsToApply([{ seq: 61, text: "done" }], 69, new Map())).toHaveLength(1)
})

test("补放旧行按 sentAt 插到会话正确位置；已有行原位更新不挪位", () => {
  const base = [
    { id: "u1", kind: "user" as const, text: "q1", sentAt: 1_000 },
    { id: "59", kind: "bot" as const, text: "old", sentAt: 2_000 },
    { id: "u2", kind: "user" as const, text: "q2", sentAt: 3_000 },
  ]
  // 补放一条时间上落在 bot 59 与 u2 之间的回复：插进中间，不是尾部追加。
  const out = upsertStableAssistantMessage(base, { botId: "b", taskId: "chat:b", sourceMessageId: "61" }, "done", undefined, true, 2_500)
  expect(out.map((m) => m.id)).toEqual(["u1", "59", "61", "u2"])
  // 已有行（id 59）原位更新：文本换新、位置不动、时间戳保留。
  const updated = upsertStableAssistantMessage(out, { botId: "b", taskId: "chat:b", sourceMessageId: "59" }, "newer", undefined, true, 9_999)
  expect(updated.map((m) => m.id)).toEqual(["u1", "59", "61", "u2"])
  expect(updated[1].kind === "bot" && updated[1].text).toBe("newer")
  expect(updated[1].kind === "bot" && updated[1].sentAt).toBe(2_000)
  // 不带 insertSentAt（流式路径）仍是尾部追加。
  const appended = upsertStableAssistantMessage(base, { botId: "b", sourceMessageId: "62" }, "live")
  expect(appended.map((m) => m.id)).toEqual(["u1", "59", "u2", "62"])
})
