import type { RendererToAgentEnvelope } from "./protocol"
import type { A2UISurfaceState } from "./store"

export interface A2UIRendererTransportIdentity {
  botId: string
  taskId: string
  sessionId: string
  sourceMessageId: string
  streamId: string
  eventId: string
}
export interface A2UIRendererTransport extends A2UIRendererTransportIdentity {
  event: RendererToAgentEnvelope
  a2uiRendererDataModel?: { version: "1.0"; surfaces: Record<string, unknown> }
}

/** Build the v1.0 transport sidecar without changing the renderer-to-agent envelope. */
export function makeA2UIRendererTransport(
  identity: A2UIRendererTransportIdentity,
  event: RendererToAgentEnvelope,
  surface: Pick<A2UISurfaceState, "surfaceId" | "dataModel" | "sendDataModel">,
): A2UIRendererTransport {
  return {
    ...identity,
    event,
    ...(surface.sendDataModel
      ? { a2uiRendererDataModel: { version: "1.0", surfaces: { [surface.surfaceId]: surface.dataModel } } }
      : {}),
  }
}
