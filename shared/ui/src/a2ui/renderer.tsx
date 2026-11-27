import { Text, View, effect, signal, type JSX } from "nsh"
import { Button } from "nsh/base"
import { uid } from "../lib"
import type { A2UIRecord, RendererToAgentEnvelope } from "./protocol"
import { A2UIProtocolError, isRecord, validateRendererEvent } from "./protocol"
import { makeA2UIRendererTransport } from "./transport"
import { A2UI_SURFACE_MAX_WIDTH, catalogAccessibilityOptions, renderBasicComponent, type CatalogRuntime } from "./catalog"
import {
  a2uiProtocolNotices,
  a2uiRevision,
  a2uiSessions,
  a2uiStore,
  a2uiStreamForMessage,
  noticesForMessage,
    reportA2UIProtocolError,
  surfacesForMessage,
  type A2UISurfaceState,
} from "./store"

export interface A2UIRendererEventPayload {
  botId: string
  taskId: string
  sessionId: string
  sourceMessageId: string
  streamId: string
  eventId: string
  event: RendererToAgentEnvelope
  a2uiRendererDataModel?: { version: "1.0"; surfaces: Record<string, unknown> }
}

function resolveStr(v: string | (() => string)): string {
  return typeof v === "function" ? v() : v
}

function resolveOptStr(v?: string | (() => string | undefined)): string | undefined {
  return typeof v === "function" ? v() : v
}

export function A2UISurfacesForMessage(props: {
  botId: string | (() => string)
  sourceMessageId: string | (() => string)
  taskId?: string | (() => string | undefined)
  onRendererEvent: (payload: A2UIRendererEventPayload) => void
  onOpenExternal: (url: string) => void
}): JSX.Element {
  const botId = () => resolveStr(props.botId)
  const sourceMessageId = () => resolveStr(props.sourceMessageId)
  const taskId = () => resolveOptStr(props.taskId)
  const hasAny = () => {
    if (a2uiSessions().length === 0 && a2uiProtocolNotices().length === 0) return false
    a2uiRevision()
    const b = botId()
    const m = sourceMessageId()
    const t = taskId()
    if (surfacesForMessage(b, m, t).length > 0) return true
    if (noticesForMessage(b, m, t).length > 0) return true
    const st = a2uiStreamForMessage(b, m, t)
    return st?.status === "error" && !!st.error
  }
  const sessions = () => {
    a2uiRevision()
    return surfacesForMessage(botId(), sourceMessageId(), taskId())
  }
  return (
    <If when={hasAny()}>
      <View style={{ width: "100%", maxWidth: A2UI_SURFACE_MAX_WIDTH, minWidth: 0, alignSelf: "flex-start", gap: 10, marginTop: 4 }}>
        <Each of={sessions()} key={(surface) => `${botId()}:${surface.streamId}:${surface.surfaceId}`}>
          {(surface) => <A2UISurface
            botId={botId()}
            surface={surface()}
            onRendererEvent={props.onRendererEvent}
            onOpenExternal={props.onOpenExternal}
          />}
        </Each>
        <Each of={noticesForMessage(botId(), sourceMessageId(), taskId())} key={(notice) => `${notice.streamId}:${notice.message}`}>
          {(notice) => <View role="alert" style={{ width: "100%", padding: 12, borderRadius: 10, borderWidth: 1, borderColor: "#DCA6A2", backgroundColor: "#FFF5F4", gap: 4 }}>
            <Text android={{ accessibilityLiveRegion: "polite" }} style={{ color: "#8F1D18", fontWeight: "600", fontSize: 13 }}>A2UI 协议错误</Text>
            <Text style={{ color: "#7D2925", fontSize: 13, lineHeight: 18 }}>{notice().message}</Text>
            {notice().path ? <Text style={{ color: "#80524E", fontSize: 11 }}>{notice().path}</Text> : null}
          </View>}
        </Each>
        <StreamStatus botId={botId} sourceMessageId={sourceMessageId} taskId={taskId} />
      </View>
    </If>
  )
}

function A2UISurface(props: {
  botId: string
  surface: A2UISurfaceState
  onRendererEvent: (payload: A2UIRendererEventPayload) => void
  onOpenExternal: (url: string) => void
}) {
  const localValues = signal<Record<string, unknown>>({})
  const tabs = signal<Record<string, number>>({})
  const dialogs = signal<Record<string, boolean>>({})
  const error = signal("")
  const surface = () => {
    a2uiRevision()
    return getCurrentSurface(props.botId, props.surface.taskId, props.surface.sessionId, props.surface.surfaceId, props.surface.sourceMessageId)
  }
  const model = () => surface()?.dataModel ?? {}
  const runtime = (): CatalogRuntime => ({
    surfaceId: props.surface.surfaceId,
    taskId: getSessionIdentity(props.botId, props.surface).taskId,
    sessionId: getSessionIdentity(props.botId, props.surface).sessionId,
    sourceMessageId: props.surface.sourceMessageId,
    streamId: props.surface.streamId,
    dataModel: model,
    onValueChange: (path: string, value: unknown) => {
      void a2uiStore.setBoundValue(props.botId, getSessionIdentity(props.botId, props.surface).taskId, getSessionIdentity(props.botId, props.surface).sessionId, props.surface.surfaceId, path, value)
    },
    onAction: (component: A2UIRecord, context: Record<string, unknown>) => {
      try {
        const event = createActionEnvelope(surface()!, component, context)
        sendRendererEvent(props, surface()!, event)
        error.set("")
      } catch (e) { error.set(e instanceof Error ? e.message : "交互无法发送") }
    },
    onOpenExternal: props.onOpenExternal,
    localValues: () => localValues(),
    setLocalValue: (id: string, value: unknown) => localValues.update((next) => ({ ...next, [id]: value })),
    tabs: () => tabs(),
    setTab: (id: string, value: number) => tabs.update((next) => ({ ...next, [id]: value })),
    dialogs: () => dialogs(),
    setDialog: (id: string, value: boolean) => dialogs.update((next) => ({ ...next, [id]: value })),
  } as unknown as CatalogRuntime)
  const currentComponents = () => surface()?.components ?? {}
  const renderChild = (id: string, scopePath?: string, listIndex?: number, ancestors: string[] = []): JSX.Element => {
    const activeSurface = surface()
    const component = currentComponents()[id]
    if (!activeSurface || !component) return <Text role="alert" style={{ color: "#9A3029", fontSize: 13 }}>协议错误：找不到子组件“{id}”</Text>
    if (ancestors.includes(id)) return <Text role="alert" style={{ color: "#9A3029", fontSize: 13 }}>协议错误：组件层级出现循环</Text>
    const nextRuntime: CatalogRuntime = { ...runtime(), scopePath, listIndex } as CatalogRuntime
    try {
      const rendered = renderBasicComponent(component, nextRuntime, (childId, childScope = scopePath, childIndex = listIndex) => renderChild(childId, childScope, childIndex, [...ancestors, id]))
      const accessibility = catalogAccessibilityOptions(component, nextRuntime)
      const weight = typeof component.weight === "number" && component.weight > 0 ? component.weight : undefined
      if (!accessibility.hidden && !accessibility.live && weight === undefined) return rendered
      return <View accessibilityElementsHidden={accessibility.hidden} importantForAccessibility={accessibility.hidden ? "no-hide-descendants" : "auto"} android={accessibility.live ? { accessibilityLiveRegion: accessibility.live } : undefined} style={{ minWidth: 0, maxWidth: "100%", flexShrink: 1, ...(weight === undefined ? {} : { flexGrow: weight, flexBasis: 0 }) }}>{rendered}</View>
    } catch (e) {
      const message = e instanceof Error ? e.message : "组件协议错误"
      error.set(message)
      return <View role="alert" style={{ padding: 10, borderRadius: 8, backgroundColor: "#FFF5F4" }}><Text style={{ color: "#8F1D18", fontSize: 13 }}>协议错误：{message}</Text></View>
    }
  }
  const root = () => currentComponents().root

  return <View accessibilityLabel={`A2UI surface ${props.surface.surfaceId}`} style={{ width: "100%", maxWidth: A2UI_SURFACE_MAX_WIDTH, minWidth: 0, gap: 10 }}>
    {root() ? renderChild("root") : <View android={{ accessibilityLiveRegion: "polite" }} style={{ padding: 12, borderRadius: 10, backgroundColor: "#F6F7F8" }}><Text style={{ fontSize: 13, color: "#666" }}>正在准备交互内容…</Text></View>}
    <If when={!!error()}><View role="alert" style={{ padding: 10, borderRadius: 8, backgroundColor: "#FFF5F4" }}><Text android={{ accessibilityLiveRegion: "polite" }} style={{ color: "#8F1D18", fontSize: 13 }}>协议错误：{error()}</Text></View></If>
  </View>
}

function StreamStatus(props: { botId: string | (() => string); sourceMessageId: string | (() => string); taskId?: string | (() => string | undefined) }) {
  const state = () => a2uiStreamForMessage(resolveStr(props.botId), resolveStr(props.sourceMessageId), resolveOptStr(props.taskId))
  return <If when={state()?.status === "error" && !!state()?.error}>
    <View role="alert" style={{ padding: 10, borderRadius: 9, backgroundColor: "#FFF6E5", borderWidth: 1, borderColor: "#E7D4A5" }}>
      <Text android={{ accessibilityLiveRegion: "polite" }} style={{ color: "#684D10", fontSize: 13 }}>{state()?.error?.message ?? "连接中断"}</Text>
    </View>
  </If>
}

function createActionEnvelope(surface: A2UISurfaceState, component: A2UIRecord, context: Record<string, unknown>): RendererToAgentEnvelope {
  const action = component.action
  if (!isRecord(action) || !isRecord(action.event)) throw new A2UIProtocolError("按钮没有可发送的 action.event")
  const event = action.event
  const body = {
    name: String(event.name),
    surfaceId: surface.surfaceId,
    sourceComponentId: String(component.id),
    timestamp: new Date().toISOString(),
    context,
    ...(event.userMessage === undefined ? {} : { userMessage: String(event.userMessage) }),
  }
  return validateRendererEvent({ version: "1.0", action: body })
}

function sendRendererEvent(props: { botId: string; onRendererEvent: (payload: A2UIRendererEventPayload) => void }, surface: A2UISurfaceState, event: RendererToAgentEnvelope) {
  const identity = getSessionIdentity(props.botId, surface)
  const payload = makeA2UIRendererTransport({
    botId: props.botId,
    taskId: identity.taskId,
    sessionId: identity.sessionId,
    sourceMessageId: surface.sourceMessageId,
    streamId: surface.streamId,
    eventId: uid("a2ui"),
  }, event, surface)
  props.onRendererEvent(payload)
}

function getCurrentSurface(botId: string, taskId: string, sessionId: string, surfaceId: string, sourceMessageId: string): A2UISurfaceState | undefined {
  a2uiRevision()
  for (const session of a2uiSessionsForBot(botId)) {
    if (session.taskId !== taskId || session.sessionId !== sessionId) continue
    const surface = session.surfaces[surfaceId]
    if (surface?.sourceMessageId === sourceMessageId) return surface
  }
  return undefined
}
function getSessionIdentity(_botId: string, surface: A2UISurfaceState): { taskId: string; sessionId: string } {
  return { taskId: surface.taskId, sessionId: surface.sessionId }
}
function getSession(botId: string, taskId: string, sessionId: string) {
  return a2uiSessionsForBot(botId).find((session) => session.taskId === taskId && session.sessionId === sessionId)
}
function a2uiSessionsForBot(botId: string) {
  a2uiRevision()
  return a2uiSessions().filter((session) => session.botId === botId)
}
