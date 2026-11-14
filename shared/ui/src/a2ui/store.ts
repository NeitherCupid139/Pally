import { signal } from "nsh"
import { getItem, setItem, removeItem } from "../store"
import {
  A2UIProtocolError,
  type A2UIEnvelope,
  type A2UIRecord,
  type ChatStreamFrame,
  isRecord,
  validateA2UIEnvelope,
  validateChatStreamFrame,
} from "./protocol"

export interface A2UISurfaceState {
  taskId: string
  sessionId: string
  surfaceId: string
  sourceMessageId: string
  streamId: string
  catalogId: string
  components: Record<string, A2UIRecord>
  dataModel: unknown
  sendDataModel: boolean
  createdAtSeq: number
}
export interface A2UIStreamState {
  streamId: string
  botId: string
  sourceMessageId: string
  lastSeq: number
  error?: { code: string; message: string; retryable?: boolean } | null
  status: "streaming" | "complete" | "error"
}
export interface A2UISessionState {
  botId: string
  taskId: string
  sessionId: string
  surfaces: Record<string, A2UISurfaceState>
  deletedSurfaceIds: string[]
  streams: Record<string, A2UIStreamState>
}

export const a2uiSessions = signal<A2UISessionState[]>([])
export const a2uiRevision = signal(0)
export interface A2UIProtocolNotice {
  botId: string
  taskId: string
  sessionId: string
  sourceMessageId: string
  streamId: string
  message: string
  path?: string
}
export const a2uiProtocolNotices = signal<A2UIProtocolNotice[]>([])

type IngestResult = { accepted: true; duplicate?: boolean } | { accepted: false; gap?: { expected: number; received: number }; error: string }
type PersistedSession = A2UISessionState & { schemaVersion: 1 }
interface PersistedIndex { schemaVersion: 1; sessions: { botId: string; taskId: string; sessionId: string }[]; clearedTaskIds: string[] }
const INDEX_KEY = "pally.a2ui.index.v1"

function keyHash(value: string): string {
  let h = 2166136261
  for (let i = 0; i < value.length; i++) h = Math.imul(h ^ value.charCodeAt(i), 16777619)
  return (h >>> 0).toString(36)
}
function storageKey(botId: string, taskId: string, sessionId: string): string {
  return `pally.a2ui.v1.${keyHash(botId)}.${keyHash(taskId)}.${keyHash(sessionId)}`
}
function emptySession(botId: string, taskId: string, sessionId: string): A2UISessionState {
  return { botId, taskId, sessionId, surfaces: {}, deletedSurfaceIds: [], streams: {} }
}
function envelopeKey(envelope: A2UIEnvelope): string {
  for (const key of ["createSurface", "updateComponents", "updateDataModel", "deleteSurface", "callRendererFunction", "agentFunctionResponse"]) {
    if (key in envelope) return key
  }
  return ""
}
function envelopeBody(envelope: A2UIEnvelope): A2UIRecord {
  return (envelope as unknown as Record<string, unknown>)[envelopeKey(envelope)] as A2UIRecord
}
function toComponentMap(components: unknown): Record<string, A2UIRecord> {
  if (!Array.isArray(components)) return {}
  const out = Object.create(null) as Record<string, A2UIRecord>
  for (const component of components) if (isRecord(component) && typeof component.id === "string") out[component.id] = component
  return out
}
function pointerParts(path: string): string[] {
  if (path === "" || path === "/") return []
  if (!path.startsWith("/")) throw new A2UIProtocolError("JSON Pointer must start with '/'", "/updateDataModel/path")
  return path.slice(1).split("/").map((part) => {
    if (/~(?![01])/.test(part)) throw new A2UIProtocolError("Invalid JSON Pointer escape", "/updateDataModel/path")
    const decoded = part.replace(/~1/g, "/").replace(/~0/g, "~")
    if (decoded === "__proto__" || decoded === "prototype" || decoded === "constructor") throw new A2UIProtocolError("Unsafe JSON Pointer path", "/updateDataModel/path")
    return decoded
  })
}
export function readDataPath(root: unknown, path: string): unknown {
  let cursor = root
  for (const part of pointerParts(path)) {
    if (Array.isArray(cursor)) cursor = cursor[Number(part)]
    else if (isRecord(cursor)) cursor = cursor[part]
    else return undefined
  }
  return cursor
}
export function writeDataPath(root: unknown, path: string, value: unknown): unknown {
  const parts = pointerParts(path)
  if (parts.length === 0) return value
  const clone = Array.isArray(root) ? [...root] : isRecord(root) ? { ...root } : {}
  let cursor: unknown = clone
  for (let i = 0; i < parts.length - 1; i++) {
    const part = parts[i]!
    const next = Array.isArray(cursor) ? cursor[Number(part)] : isRecord(cursor) ? cursor[part] : undefined
    const child = Array.isArray(next) ? [...next] : isRecord(next) ? { ...next } : {}
    if (Array.isArray(cursor)) cursor[Number(part)] = child
    else if (isRecord(cursor)) cursor[part] = child
    cursor = child
  }
  const last = parts[parts.length - 1]!
  if (Array.isArray(cursor)) {
    if (value === null) cursor.splice(Number(last), 1)
    else cursor[Number(last)] = value
  } else if (isRecord(cursor)) {
    if (value === null) delete cursor[last]
    else cursor[last] = value
  }
  return clone
}

export class A2UIStore {
  private loaded = new Map<string, Promise<void>>()
  private writeQueue = new Map<string, Promise<void>>()
  private ingestQueue = new Map<string, Promise<IngestResult>>()
  private clearedTaskIds = new Set<string>()
  private indexLoaded: Promise<void> | null = null
  private indexWriteQueue: Promise<void> = Promise.resolve()
  private getSession(botId: string, taskId: string, sessionId: string): A2UISessionState {
    const current = a2uiSessions().find((s) => s.botId === botId && s.taskId === taskId && s.sessionId === sessionId)
    return current ?? emptySession(botId, taskId, sessionId)
  }
  private publish(next: A2UISessionState) {
    const all = a2uiSessions()
    const index = all.findIndex((s) => s.botId === next.botId && s.taskId === next.taskId && s.sessionId === next.sessionId)
    const copy = [...all]
    if (index < 0) copy.push(next)
    else copy[index] = next
    a2uiSessions.set(copy)
    a2uiRevision.update((n) => n + 1)
  }
  private async ensureLoaded(botId: string, taskId: string, sessionId: string): Promise<void> {
    await this.ensureIndexLoaded()
    if (this.clearedTaskIds.has(taskId)) return
    const key = storageKey(botId, taskId, sessionId)
    const pending = this.loaded.get(key)
    if (pending) return pending
    const task = getItem(key).then((raw) => {
      if (!raw) return
      try {
        const parsed = JSON.parse(raw) as PersistedSession
        if (parsed.schemaVersion !== 1 || parsed.botId !== botId || parsed.taskId !== taskId || parsed.sessionId !== sessionId || !isRecord(parsed.surfaces) || !isRecord(parsed.streams) || !Array.isArray(parsed.deletedSurfaceIds)) return
        this.publish({ botId, taskId, sessionId, surfaces: parsed.surfaces, streams: parsed.streams, deletedSurfaceIds: parsed.deletedSurfaceIds })
      } catch { /* corrupted/old persisted state is ignored; never execute it */ }
    }).catch(() => {})
    this.loaded.set(key, task)
    return task
  }
  private persist(session: A2UISessionState): Promise<void> {
    const key = storageKey(session.botId, session.taskId, session.sessionId)
    const previous = this.writeQueue.get(key) ?? Promise.resolve()
    const next = previous.catch(() => {}).then(() => {
      const payload: PersistedSession = { ...session, schemaVersion: 1 }
      return setItem(key, JSON.stringify(payload))
    }).catch(() => {})
    this.writeQueue.set(key, next)
    return next
  }
  private async ensureIndexLoaded(): Promise<void> {
    if (!this.indexLoaded) this.indexLoaded = getItem(INDEX_KEY).then((raw) => {
      if (!raw) return
      try {
        const parsed = JSON.parse(raw) as PersistedIndex
        if (parsed.schemaVersion !== 1 || !Array.isArray(parsed.clearedTaskIds) || !Array.isArray(parsed.sessions)) return
        this.clearedTaskIds = new Set(parsed.clearedTaskIds.filter((id) => typeof id === "string"))
      } catch { /* broken index is ignored */ }
    }).catch(() => {})
    return this.indexLoaded
  }
  private persistIndex(session?: Pick<A2UISessionState, "botId" | "taskId" | "sessionId">): Promise<void> {
    const next = this.indexWriteQueue.catch(() => {}).then(() => this.writeIndex(session))
    this.indexWriteQueue = next.catch(() => {})
    return next
  }
  private async writeIndex(session?: Pick<A2UISessionState, "botId" | "taskId" | "sessionId">): Promise<void> {
    await this.ensureIndexLoaded()
    if (session && !this.clearedTaskIds.has(session.taskId)) {
      const all = a2uiSessions()
      const entries = new Map<string, { botId: string; taskId: string; sessionId: string }>()
      for (const item of all) entries.set(`${item.botId}:${item.taskId}:${item.sessionId}`, { botId: item.botId, taskId: item.taskId, sessionId: item.sessionId })
      entries.set(`${session.botId}:${session.taskId}:${session.sessionId}`, { botId: session.botId, taskId: session.taskId, sessionId: session.sessionId })
      const existing = await getItem(INDEX_KEY).catch(() => null)
      if (existing) try { const parsed = JSON.parse(existing) as PersistedIndex; if (Array.isArray(parsed.sessions)) for (const item of parsed.sessions) if (item && !this.clearedTaskIds.has(item.taskId)) entries.set(`${item.botId}:${item.taskId}:${item.sessionId}`, item) } catch {}
      await setItem(INDEX_KEY, JSON.stringify({ schemaVersion: 1, sessions: [...entries.values()], clearedTaskIds: [...this.clearedTaskIds] } satisfies PersistedIndex)).catch(() => {})
    } else {
      const raw = await getItem(INDEX_KEY).catch(() => null)
      let sessions: PersistedIndex["sessions"] = []
      if (raw) try { const parsed = JSON.parse(raw) as PersistedIndex; if (Array.isArray(parsed.sessions)) sessions = parsed.sessions.filter((item) => !this.clearedTaskIds.has(item.taskId)) } catch {}
      await setItem(INDEX_KEY, JSON.stringify({ schemaVersion: 1, sessions, clearedTaskIds: [...this.clearedTaskIds] } satisfies PersistedIndex)).catch(() => {})
    }
  }
  async load(botId: string, taskId: string, sessionId: string): Promise<void> {
    await this.ensureLoaded(botId, taskId, sessionId)
  }
  async loadKnown(botIds: string[]): Promise<void> {
    await this.ensureIndexLoaded()
    const raw = await getItem(INDEX_KEY).catch(() => null)
    if (!raw) return
    try {
      const parsed = JSON.parse(raw) as PersistedIndex
      if (parsed.schemaVersion !== 1 || !Array.isArray(parsed.sessions)) return
      await Promise.all(parsed.sessions.filter((item) => botIds.includes(item.botId) && !this.clearedTaskIds.has(item.taskId)).map((item) => this.ensureLoaded(item.botId, item.taskId, item.sessionId)))
    } catch { /* corrupt indexes do not crash app boot */ }
  }
  async ingest(rawFrame: unknown): Promise<IngestResult> {
    let frame: ChatStreamFrame
    try { frame = validateChatStreamFrame(rawFrame) }
    catch (error) { return { accepted: false, error: error instanceof Error ? error.message : "无效的聊天帧" } }
    await this.ensureIndexLoaded()
    if (this.clearedTaskIds.has(frame.taskId)) return { accepted: false, error: "会话已删除，拒绝恢复旧的 A2UI surface" }
    const queueKey = `${frame.botId}:${frame.taskId}:${frame.sessionId}:${frame.streamId}`
    const previous = this.ingestQueue.get(queueKey) ?? Promise.resolve({ accepted: true as const })
    const current = previous.catch(() => ({ accepted: false as const, error: "前序帧处理失败" })).then(() => this.ingestValidated(frame))
    this.ingestQueue.set(queueKey, current)
    try { return await current }
    finally { if (this.ingestQueue.get(queueKey) === current) this.ingestQueue.delete(queueKey) }
  }
  private async ingestValidated(frame: ChatStreamFrame): Promise<IngestResult> {
    await this.ensureLoaded(frame.botId, frame.taskId, frame.sessionId)
    let session = this.getSession(frame.botId, frame.taskId, frame.sessionId)
    if (session.botId !== frame.botId) return { accepted: false, error: "帧的 botId 与会话状态不一致" }
    const stream = session.streams[frame.streamId] ?? { streamId: frame.streamId, botId: frame.botId, sourceMessageId: frame.sourceMessageId, lastSeq: 0, status: "streaming" as const }
    if (stream.botId !== frame.botId || stream.sourceMessageId !== frame.sourceMessageId) return { accepted: false, error: "同一 streamId 绑定了不同的 botId 或消息 ID" }
    if (frame.seq <= stream.lastSeq) return { accepted: true, duplicate: true }
    if (stream.status !== "streaming") return { accepted: false, error: "终态 stream 不接受后续帧" }
    if (frame.seq !== stream.lastSeq + 1) return { accepted: false, gap: { expected: stream.lastSeq + 1, received: frame.seq }, error: "聊天帧顺序有缺口" }
    let nextStream: A2UIStreamState = { ...stream, lastSeq: frame.seq }
    if (frame.type === "error") nextStream = { ...nextStream, status: "error", error: frame.error ?? { code: "STREAM_ERROR", message: "聊天流中断" } }
    else if (frame.type === "complete") nextStream = { ...nextStream, status: "complete", error: null }
    else if (frame.type === "a2ui") {
      try { session = applyEnvelope(session, frame, validateA2UIEnvelope(frame.envelope)) }
      catch (error) {
        const message = error instanceof Error ? error.message : "A2UI 协议错误"
        const next: A2UISessionState = { ...session, streams: { ...session.streams, [frame.streamId]: { ...stream, lastSeq: frame.seq, status: "error", error: { code: "A2UI_PROTOCOL_ERROR", message } } } }
        this.publish(next)
        await this.persist(next)
        return { accepted: false, error: message }
      }
    }
    const next: A2UISessionState = { ...session, streams: { ...session.streams, [frame.streamId]: nextStream } }
    this.publish(next)
    await this.persist(next)
    await this.persistIndex(next)
    return { accepted: true }
  }
  async setBoundValue(botId: string, taskId: string, sessionId: string, surfaceId: string, path: string, value: unknown): Promise<void> {
    await this.ensureLoaded(botId, taskId, sessionId)
    const session = this.getSession(botId, taskId, sessionId)
    const surface = session.surfaces[surfaceId]
    if (!surface || session.deletedSurfaceIds.includes(surfaceId)) return
    const updated: A2UISurfaceState = { ...surface, dataModel: writeDataPath(surface.dataModel, path, value) }
    const next = { ...session, surfaces: { ...session.surfaces, [surfaceId]: updated } }
    this.publish(next)
    await this.persist(next)
    await this.persistIndex(next)
  }
  async clearTask(taskId: string): Promise<void> {
    await this.ensureIndexLoaded()
    this.clearedTaskIds.add(taskId)
    const indexRaw = await getItem(INDEX_KEY).catch(() => null)
    if (indexRaw) try {
      const parsed = JSON.parse(indexRaw) as PersistedIndex
      if (Array.isArray(parsed.sessions)) for (const item of parsed.sessions) if (item?.taskId === taskId) await removeItem(storageKey(item.botId, item.taskId, item.sessionId)).catch(() => {})
    } catch { /* corrupted index is ignored; active sessions below are still removed */ }
    const matching = a2uiSessions().filter((s) => s.taskId === taskId)
    a2uiSessions.set(a2uiSessions().filter((s) => s.taskId !== taskId))
    a2uiRevision.update((n) => n + 1)
    a2uiProtocolNotices.set(a2uiProtocolNotices().filter((notice) => notice.taskId !== taskId))
    for (const session of matching) {
      const key = storageKey(session.botId, session.taskId, session.sessionId)
      this.loaded.delete(key)
      this.writeQueue.delete(key)
      await removeItem(key).catch(() => {})
    }
    await this.persistIndex()
  }
}

function applyEnvelope(session: A2UISessionState, frame: ChatStreamFrame, envelope: A2UIEnvelope): A2UISessionState {
  const key = envelopeKey(envelope)
  const body = envelopeBody(envelope)
  const surfaceId = body.surfaceId as string | undefined
  if (key === "agentFunctionResponse") throw new A2UIProtocolError("No matching renderer function call is pending", "/agentFunctionResponse/functionCallId")
  if (key === "callRendererFunction") return session
  if (!surfaceId) throw new A2UIProtocolError("Missing surfaceId")
  if (key === "createSurface") {
    if (session.surfaces[surfaceId] || session.deletedSurfaceIds.includes(surfaceId)) throw new A2UIProtocolError(`Surface '${surfaceId}' already exists or was deleted`, "/createSurface/surfaceId")
    const surface: A2UISurfaceState = {
      taskId: frame.taskId,
      sessionId: frame.sessionId,
      surfaceId,
      sourceMessageId: frame.sourceMessageId,
      streamId: frame.streamId,
      catalogId: typeof body.catalogId === "string" ? body.catalogId : "https://a2ui.org/specification/v1_0/catalogs/basic/catalog.json",
      components: toComponentMap(body.components),
      dataModel: body.dataModel ?? {},
      sendDataModel: body.sendDataModel === true,
      createdAtSeq: frame.seq,
    }
    return { ...session, surfaces: { ...session.surfaces, [surfaceId]: surface } }
  }
  const surface = session.surfaces[surfaceId]
  if (!surface || session.deletedSurfaceIds.includes(surfaceId)) throw new A2UIProtocolError(`Surface '${surfaceId}' does not exist`, `/${key}/surfaceId`)
  if (key === "deleteSurface") {
    const surfaces = { ...session.surfaces }
    delete surfaces[surfaceId]
    return { ...session, surfaces, deletedSurfaceIds: [...session.deletedSurfaceIds, surfaceId] }
  }
  if (key === "updateComponents") {
    return { ...session, surfaces: { ...session.surfaces, [surfaceId]: { ...surface, components: toComponentMap(body.components) } } }
  }
  if (key === "updateDataModel") {
    const path = typeof body.path === "string" ? body.path : ""
    const updated = { ...surface, dataModel: writeDataPath(surface.dataModel, path, body.value) }
    return { ...session, surfaces: { ...session.surfaces, [surfaceId]: updated } }
  }
  throw new A2UIProtocolError("Unsupported A2UI message", `/${key}`)
}

export const a2uiStore = new A2UIStore()

export function surfacesForMessage(botId: string, sourceMessageId: string, taskId?: string): A2UISurfaceState[] {
  a2uiRevision()
  return a2uiSessions()
    .filter((session) => session.botId === botId && (taskId === undefined || session.taskId === taskId))
    .flatMap((session) => Object.values(session.surfaces).filter((surface) => surface.sourceMessageId === sourceMessageId))
}
export function a2uiStreamForMessage(botId: string, sourceMessageId: string, taskId?: string): A2UIStreamState | undefined {
  a2uiRevision()
  for (const session of a2uiSessions()) if (session.botId === botId && (taskId === undefined || session.taskId === taskId)) for (const stream of Object.values(session.streams)) if (stream.sourceMessageId === sourceMessageId) return stream
  return undefined
}
export function reportA2UIProtocolError(frame: Partial<ChatStreamFrame>, message: string, path?: string): void {
  if (typeof frame.botId !== "string" || typeof frame.taskId !== "string" || typeof frame.sessionId !== "string" || typeof frame.sourceMessageId !== "string" || typeof frame.streamId !== "string") return
  const notice: A2UIProtocolNotice = { botId: frame.botId, taskId: frame.taskId, sessionId: frame.sessionId, sourceMessageId: frame.sourceMessageId, streamId: frame.streamId, message, ...(path ? { path } : {}) }
  const notices = a2uiProtocolNotices()
  if (notices.some((item) => item.streamId === notice.streamId && item.message === message)) return
  a2uiProtocolNotices.set([...notices.slice(-63), notice])
}
export function noticesForMessage(botId: string, sourceMessageId: string, taskId?: string): A2UIProtocolNotice[] {
  a2uiRevision()
  return a2uiProtocolNotices().filter((notice) => notice.botId === botId && notice.sourceMessageId === sourceMessageId && (taskId === undefined || notice.taskId === taskId))
}
export function readSurfacePath(surface: A2UISurfaceState, path: string): unknown {
  return readDataPath(surface.dataModel, path)
}
