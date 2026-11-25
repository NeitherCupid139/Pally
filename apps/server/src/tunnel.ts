/**
 * TunnelDO（P1.2 数据面）—— 每设备一个 Durable Object，反向隧道。
 *
 * 协议与语义按 ADR-0013（采纳自 alma-relay，MIT）：JSON text frames，
 * 二进制走 base64。本文件是协议的权威实现；帧参考见 ADR-0013。
 *
 *   CLI agent ──WSS /agent?device=<id>──▶ TunnelDO ◀── /c/<device_id>/… ── 壳/手机
 *
 * 关键语义（ADR-0013 采纳清单）：
 * - WebSocket Hibernation：agent socket 与桥接 socket 都由 runtime 托管，
 *   空闲零成本；全部状态在内存（在途请求映射），DO 不落存储。
 * - register：先取消注册再 close 旧连接 `4000`（半开连接的迟到 close
 *   事件不得拆掉新连接的隧道）；替换发生时关全部旧桥接 socket `1012`
 *   逼客户端重拨。
 * - agent 断开：在途 HTTP 全部 502、桥接 socket 关 `1012`。
 * - HTTP 隧道：hreq/hres/hchunk/hend/herr/hcancel；响应头 120s 超时。
 * - WebSocket 桥接：wopen/wopened/wmsg/wclose/werr；wopened 前 relay 排队。
 * - 背压：本 edition（Workers）不做主动停读——DO WebSocket 消息有
 *   32 MiB 硬上限（帧体 24 MiB），单 DO 在途请求量用计数器限流（256）。
 * - 不落盘纪律：路由按 device_id（P1.1 D1 设备表的公开标识）；
 *   DO 不理解帧内业务语义、不存任何帧内容。
 */

import { DurableObject } from "cloudflare:workers"

/** 等响应头的超时（ADR-0013：120s）。 */
const HEAD_TIMEOUT_MS = 120_000
/** agent 断开后未回头的在途请求的重放宽限：期内重连重放（P1.3），过期 502
 *  释放客户端连接。此前这里是空 timer——请求挂到客户端自己的 120s 头超时，
 *  DO 内存里的 entry 也一直不释放。 */
const DISCONNECT_GRACE_MS = 15_000
/** 请求体上限：留余量给 base64 膨胀（×4/3）与 JSON 帧，卡在 32 MiB 消息上限之下。 */
const MAX_BODY = 24 * 1024 * 1024
/** 单 DO 并发在途请求上限（超限 503，ADR-0013 采纳 alma 的 256）。 */
const MAX_INFLIGHT = 256

/** 隧道帧（agent ↔ relay）。t 为帧类型；b 为 base64 二进制体。 */
interface Frame {
  t: string
  id?: string
  [k: string]: unknown
}


interface AgentAttachment {
  role: "agent"
  registered: boolean
  replaced?: boolean
  /** 期望的 device_id（/agent?device= 带入；register 帧的票据必须与之匹配）。 */
  expectedDevice?: string
}

interface ClientAttachment {
  role: "client"
  id: string
}

type Attachment = AgentAttachment | ClientAttachment

function json(status: number, obj: unknown): Response {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { "content-type": "application/json" },
  })
}

const TEXT_ENCODER = new TextEncoder()
const TEXT_DECODER = new TextDecoder()

function b64encode(bytes: Uint8Array): string {
  if (bytes.length === 0) return ""
  const chunks: string[] = []
  const CHUNK = 0x8000
  for (let i = 0; i < bytes.length; i += CHUNK) {
    chunks.push(String.fromCharCode(...bytes.subarray(i, i + CHUNK)))
  }
  return btoa(chunks.join(""))
}

function b64decode(s: string): Uint8Array {
  const bin = atob(s)
  const out = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out
}

const OFFLINE_HEADER = "x-pally-tunnel-offline"

function offline(): Response {
  const res = json(502, { error: "Agent offline or unknown device" })
  res.headers.set(OFFLINE_HEADER, "1")
  return res
}

interface PendingEntry {
  /** 头部就绪的 resolve（withResolvers 取出，存 entry 供帧回调触发）。 */
  headResolve: ((head: { status: number; headers: Record<string, string> }) => void) | null
  timer: ReturnType<typeof setTimeout>
  enqueue: ((chunk: Uint8Array) => void) | null
  close: (() => void) | null
  fail: ((message: string) => void) | null
  headersSent: boolean
  /** 原始 hreq 帧（P1.3 续传：agent 重连后重放）。 */
  hreq?: Frame
}

export class TunnelDO extends DurableObject<RelayEnv> {
  /** id -> 在途 HTTP 请求（内存；DO 活着才有效）。 */
  /** id -> 在途 HTTP 请求（内存；DO 活着才有效）。 */
  private pending = new Map<string, PendingEntry>()
  /** 桥接 socket id -> wopened 前排队的帧。 */
  private preOpenQueues = new Map<string, Frame[]>()
  private counter = 0

  private nextId(prefix: string): string {
    return `${prefix}${++this.counter}-${Math.floor(Math.random() * 1e6)}`
  }

  private agentSocket(): WebSocket | null {
    for (const ws of this.ctx.getWebSockets("agent")) {
      const att = ws.deserializeAttachment() as AgentAttachment | null
      if (att?.registered) return ws
    }
    return null
  }

  private sendToAgent(frame: Frame): boolean {
    const agent = this.agentSocket()
    if (!agent) return false
    try {
      agent.send(JSON.stringify(frame))
      return true
    } catch {
      return false
    }
  }

  override async fetch(request: Request): Promise<Response> {
    const role = request.headers.get("x-pally-tunnel-role")
    if (role === "agent") return this.acceptAgent(request)
    if (role === "client") {
      if ((request.headers.get("upgrade") || "").toLowerCase() === "websocket") {
        return this.acceptClientSocket(request)
      }
      return this.tunnelHttp(request)
    }
    return json(400, { error: "Bad tunnel request" })
  }

  private acceptAgent(request: Request): Response {
    // 期望的 device_id 从 /agent?device=<id> 带入（worker 分发时校验过格式）。
    // 不用 ctx.id.name：wrangler 3.x 本地模拟不保留 idFromName 的 name，
    // 生产与本地行为对齐从请求参数取。
    const expected = new URL(request.url).searchParams.get("device") || ""
    const pair = new WebSocketPair()
    const [client, server] = Object.values(pair)
    this.ctx.acceptWebSocket(server, ["agent"])
    server.serializeAttachment({
      role: "agent",
      registered: false,
      expectedDevice: expected,
    } satisfies AgentAttachment)
    return new Response(null, { status: 101, webSocket: client })
  }

  private acceptClientSocket(request: Request): Response {
    const agent = this.agentSocket()
    if (!agent) return offline()
    const url = new URL(request.url)
    const id = this.nextId("w")
    const pair = new WebSocketPair()
    const [client, server] = Object.values(pair)
    this.ctx.acceptWebSocket(server, ["client", `c:${id}`])
    server.serializeAttachment({ role: "client", id } satisfies ClientAttachment)
    this.preOpenQueues.set(id, [])
    // 鉴权头随 wopen 一并转给 agent：agent 侧与 HTTP 隧道同口径，只透传客户端
    // 自带的凭据，不代为注入自己的 owner token。
    const headers: Record<string, string> = {}
    for (const [key, value] of request.headers) {
      const k = key.toLowerCase()
      if (k === "x-pally-token" || k === "x-pally-token-enc" || k === "x-pally-device" || k === "x-pally-native") {
        headers[k] = value
      }
    }
    this.sendToAgent({ t: "wopen", id, path: url.pathname + url.search, headers })
    return new Response(null, { status: 101, webSocket: client })
  }

  private async tunnelHttp(request: Request): Promise<Response> {
    const agent = this.agentSocket()
    if (!agent) return offline()
    if (this.pending.size >= MAX_INFLIGHT) {
      return json(503, { error: "Too many in-flight requests" })
    }

    const url = new URL(request.url)
    const id = this.nextId("h")

    let body: Uint8Array | null = null
    try {
      const buf = await request.arrayBuffer()
      if (buf.byteLength > MAX_BODY) return json(413, { error: "Request body too large" })
      body = buf.byteLength > 0 ? new Uint8Array(buf) : null
    } catch {
      return json(400, { error: "Failed to read request body" })
    }

    // 逐跳头不进隧道（agent 自组响应头）。
    const headers: Record<string, string> = {}
    for (const [key, value] of request.headers) {
      const k = key.toLowerCase()
      if (
        k === "host" ||
        k === "connection" ||
        k === "content-length" ||
        k === "accept-encoding" ||
        k.startsWith("x-pally-tunnel") ||
        k.startsWith("cf-")
      ) {
        continue
      }
      headers[k] = value
    }

    const entry: PendingEntry = {
      headResolve: null,
      timer: setTimeout(() => {}),
      enqueue: null,
      close: null,
      fail: null,
      headersSent: false,
    }
    this.pending.set(id, entry)

    const head = Promise.withResolvers<{ status: number; headers: Record<string, string> }>()
    entry.headResolve = head.resolve
    entry.timer = setTimeout(() => {
      if (this.pending.get(id) === entry && !entry.headersSent) {
        this.pending.delete(id)
        this.sendToAgent({ t: "hcancel", id })
        head.resolve({ status: 504, headers: {} })
      }
    }, HEAD_TIMEOUT_MS)

    const stream = new ReadableStream<Uint8Array>({
      start: (controller) => {
        entry.enqueue = (chunk) => {
          try {
            controller.enqueue(chunk)
          } catch {
            /* client gone */
          }
        }
        entry.close = () => {
          try {
            controller.close()
          } catch {
            /* already closed */
          }
        }
        entry.fail = (message) => {
          try {
            controller.error(new Error(message))
          } catch {
            /* already errored */
          }
        }
      },
      cancel: () => {
        // 客户端先挂：通知 agent 停止，长流不占死桌面（ADR-0013）。
        if (this.pending.get(id) === entry) {
          this.pending.delete(id)
          clearTimeout(entry.timer)
          this.sendToAgent({ t: "hcancel", id })
          entry.close?.()
        }
      },
    })

    const hreq: Frame = {
      t: "hreq",
      id,
      method: request.method,
      path: url.pathname + url.search,
      headers,
      b: body ? b64encode(body) : undefined,
    }
    const sent = this.sendToAgent(hreq)
    if (!sent) {
      this.pending.delete(id)
      clearTimeout(entry.timer)
      return json(502, { error: "Agent disconnected from relay" })
    }
    entry.hreq = hreq

    const res = await head.promise
    // 502 只来自 dropTunnels（agent 断开/替换）——走 json() 立即关闭；
    // 返回 stream 会让 chunked body 永不结束（pending 已删，无人写流）。
    if (res.status === 502) {
      this.pending.delete(id)
      clearTimeout(entry.timer)
      return json(502, { error: "Agent disconnected from relay" })
    }
    if (res.status === 504 && !entry.headersSent) {
      this.pending.delete(id)
      return json(res.status, { error: "Agent did not respond in time" })
    }
    entry.headersSent = true

    const resHeaders = new Headers()
    for (const [key, value] of Object.entries(res.headers || {})) {
      resHeaders.append(key, String(value))
    }

    if (res.status === 204 || res.status === 304) {
      this.pending.delete(id)
      clearTimeout(entry.timer)
      return new Response(null, { status: res.status, headers: resHeaders })
    }
    return new Response(stream, { status: res.status, headers: resHeaders })
  }

  override async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): Promise<void> {
    const att = ws.deserializeAttachment() as Attachment | null
    if (!att) return

    if (att.role === "client") {
      const frame: Frame =
        typeof message === "string"
          ? { t: "wmsg", id: att.id, s: message }
          : { t: "wmsg", id: att.id, b: b64encode(new Uint8Array(message)) }
      const queue = this.preOpenQueues.get(att.id)
      if (queue) queue.push(frame)
      else this.sendToAgent(frame)
      return
    }
    if (att.role !== "agent") return

    let frame: Frame
    try {
      frame = JSON.parse(typeof message === "string" ? message : TEXT_DECODER.decode(message))
    } catch {
      return
    }

    if (frame.t === "register") {
      await this.handleRegister(ws, att, frame)
      return
    }
    if (!att.registered) return

    switch (frame.t) {
      case "hres": {
        const entry = this.pending.get(String(frame.id))
        if (!entry) {
          this.sendToAgent({ t: "hcancel", id: frame.id })
          return
        }
        clearTimeout(entry.timer)
        entry.headResolve?.({
          status: typeof frame.status === "number" ? frame.status : 200,
          headers: (frame.headers as Record<string, string>) || {},
        })
        break
      }
      case "hchunk": {
        const entry = this.pending.get(String(frame.id))
        if (!entry) return
        entry.enqueue?.(b64decode(String(frame.b || "")))
        break
      }
      case "hend": {
        const entry = this.pending.get(String(frame.id))
        if (!entry) return
        this.pending.delete(String(frame.id))
        entry.close?.()
        break
      }
      case "herr": {
        const id = String(frame.id)
        const entry = this.pending.get(id)
        if (!entry) return
        this.pending.delete(id)
        clearTimeout(entry.timer)
        if (!entry.headersSent) {
          entry.headResolve?.({ status: 502, headers: {} })
        } else {
          entry.fail?.(String(frame.message || "Upstream error"))
        }
        break
      }
      case "wopened": {
        const id = String(frame.id)
        const queue = this.preOpenQueues.get(id)
        this.preOpenQueues.delete(id)
        for (const queued of queue || []) this.sendToAgent(queued)
        break
      }
      case "werr": {
        const id = String(frame.id)
        this.preOpenQueues.delete(id)
        this.closeClientSocket(id, 1011, "Agent could not open the socket")
        break
      }
      case "wmsg": {
        const client = this.clientSocket(String(frame.id))
        if (!client) return
        try {
          if (typeof frame.s === "string") client.send(frame.s)
          else if (typeof frame.b === "string") client.send(b64decode(String(frame.b)))
        } catch {
          /* client gone */
        }
        break
      }
      case "wclose": {
        const id = String(frame.id)
        this.preOpenQueues.delete(id)
        const code = typeof frame.code === "number" && frame.code >= 1000 && frame.code <= 4999 ? frame.code : 1000
        this.closeClientSocket(id, code, String(frame.reason || ""))
        break
      }
    }
  }

  private async handleRegister(ws: WebSocket, att: AgentAttachment, frame: Frame): Promise<void> {
    // 鉴权：P1.1 的连接票据（短期 HMAC）。票据携带 device_id；DO 名即设备 id。
    const auth = await authorizeDevice(this.env, String(frame.ticket || ""))
    if (!auth.ok) {
      ws.send(JSON.stringify({ t: "error", message: auth.message }))
      ws.close(4401, "Bad ticket")
      return
    }
    if (auth.deviceId !== att.expectedDevice) {
      ws.send(JSON.stringify({
        t: "error",
        message: `Device mismatch: ticket=${auth.deviceId} expected=${att.expectedDevice || "<none>"}`,
      }))
      ws.close(4002, "Device mismatch")
      return
    }
    let replaced = false
    for (const other of this.ctx.getWebSockets("agent")) {
      if (other !== ws) {
        replaced = true
        // 先取消注册再 close：半开连接的迟到 close 事件不得拆掉新连接的
        // 隧道（ADR-0013 采纳的 alma 语义）。
        try {
          other.serializeAttachment({ role: "agent", registered: false, replaced: true } satisfies AgentAttachment)
        } catch {
          /* ignore */
        }
        try {
          other.close(4000, "Replaced by a newer connection")
        } catch {
          /* ignore */
        }
      }
    }
    if (replaced) {
      // 替换：关旧桥接 socket（客户端重拨），pending 保留给新 agent 重放。
      this.preOpenQueues.clear()
      for (const client of this.ctx.getWebSockets("client")) {
        try {
          client.close(1012, "Agent reconnected")
        } catch {
          /* ignore */
        }
      }
    }
    ws.serializeAttachment({ role: "agent", registered: true } satisfies AgentAttachment)
    ws.send(JSON.stringify({ t: "registered" }))
    // P1.3 续传：把断线期间未完成的请求重放给新 agent（不丢不重——
    // 已发过 hres/hchunk 的不重放，只重放未响应头的）。
    this.replayPending(ws)
  }

  /** 重放未完成（headersSent=false）的 hreq 给新注册的 agent。 */
  private replayPending(ws: WebSocket): void {
    for (const [id, entry] of this.pending) {
      if (entry.headersSent || !entry.hreq) continue
      // 重设头超时（从重放时刻起算新一轮 120s）。
      clearTimeout(entry.timer)
      entry.timer = setTimeout(() => {
        if (this.pending.get(id) === entry && !entry.headersSent) {
          this.pending.delete(id)
          this.sendToAgent({ t: "hcancel", id })
          entry.headResolve?.({ status: 504, headers: {} })
        }
      }, HEAD_TIMEOUT_MS)
      try {
        ws.send(JSON.stringify(entry.hreq))
      } catch {
        /* 新 agent 立即又断了：下一次 register 再重放 */
      }
    }
  }

  private clientSocket(id: string): WebSocket | null {
    return this.ctx.getWebSockets(`c:${id}`)[0] || null
  }

  private closeClientSocket(id: string, code: number, reason: string): void {
    const client = this.clientSocket(id)
    if (!client) return
    try {
      client.close(code, reason.slice(0, 120))
    } catch {
      /* ignore */
    }
  }

  override async webSocketClose(ws: WebSocket, code: number, reason: string): Promise<void> {
    // 完成 close 握手：runtime 不代答对端 close 帧（ADR-0013）。
    try {
      ws.close(code, String(reason || "").slice(0, 120))
    } catch {
      /* already closed */
    }
    const att = ws.deserializeAttachment() as Attachment | null
    if (!att) return
    if (att.role === "agent" && att.registered) {
      this.dropTunnels("Agent disconnected")
    } else if (att.role === "client") {
      this.preOpenQueues.delete(att.id)
      this.sendToAgent({ t: "wclose", id: att.id, code: 1000 })
    }
  }

  override async webSocketError(ws: WebSocket): Promise<void> {
    return this.webSocketClose(ws, 1011, "WebSocket error")
  }

  /**
   * agent 断开：桥接 socket 全关 1012（客户端重拨）；未回头的在途请求保留给
   * 重连的 agent 重放（P1.3），但只等 `DISCONNECT_GRACE_MS`——期到 502 释放
   * 客户端与 DO 内存；已回头的流直接断流（半截响应无法重放，客户端整笔重试）。
   */
  private dropTunnels(reason: string): void {
    for (const [id, entry] of this.pending) {
      clearTimeout(entry.timer)
      if (entry.headersSent) {
        // 头已回、正文流中：半截响应无法重放（P1.3 只重放未回头的），断流让
        // 客户端整笔重试，流不在 DO 内存里挂到天荒地老。
        this.pending.delete(id)
        entry.fail?.("Agent disconnected from relay")
        continue
      }
      entry.timer = setTimeout(() => {
        if (this.pending.get(id) === entry && !entry.headersSent) {
          this.pending.delete(id)
          entry.headResolve?.({ status: 502, headers: {} })
        }
      }, DISCONNECT_GRACE_MS)
    }
    this.preOpenQueues.clear()
    for (const client of this.ctx.getWebSockets("client")) {
      try {
        client.close(1012, reason)
      } catch {
        /* ignore */
      }
    }
  }
}

// ---------------------------------------------------------------------------
// 鉴权：复用 P1.1 的票据格式（tk1.<b64url(payload)>.<hex(hmac)>，HMAC-SHA256，
// 域分隔 pally-ticket-v1|，payload {d,e,n}）。本地 CLI 的票据签发见
// apps/cli/src/device/mod.rs；云端控制面（index.ts）签发同一格式。
// ---------------------------------------------------------------------------

const HMAC_DOMAIN = "pally-ticket-v1|"
const TICKET_TTL_SECS = 15 * 60

function hexToBytes(hex: string): Uint8Array {
  const out = new Uint8Array(hex.length / 2)
  for (let i = 0; i < out.length; i++) out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16)
  return out
}

const hmacKeyCache = new Map<string, Promise<CryptoKey>>()

function getHmacKey(secretHex: string): Promise<CryptoKey> {
  let cached = hmacKeyCache.get(secretHex)
  if (!cached) {
    cached = crypto.subtle.importKey(
      "raw",
      hexToBytes(secretHex) as BufferSource,
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["verify"],
    )
    if (hmacKeyCache.size >= 16) hmacKeyCache.clear()
    hmacKeyCache.set(secretHex, cached)
  }
  return cached
}

/**
 * 校验一张连接票据，返回 device_id。撤销判定不在数据面：票据 15 分钟过期，
 * 撤销语义由控制面（P1.1）与 agent 出站端各自保证——Relay 不查 D1 设备表
 * （数据面不依赖控制面可用性，ADR-0004 的故障隔离）。
 */
export async function authorizeDevice(
  env: { TICKET_SECRET?: string; TICKET_SECRETS?: string } | RelayEnv,
  ticket: string,
): Promise<{ ok: true; deviceId: string } | { ok: false; message: string }> {
  // 多个 CLI 实例各自签票 → Relay 接受**一组**信任根：
  // `TICKET_SECRETS`（逗号分隔的 hex）优先，退回单个 `TICKET_SECRET`。
  const raw = (env as { TICKET_SECRET?: string; TICKET_SECRETS?: string }).TICKET_SECRETS
    ?? (env as { TICKET_SECRET?: string }).TICKET_SECRET
  const secrets = (raw ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter((s) => s.length > 0)
  if (secrets.length === 0) {
    return { ok: false, message: "Relay has no ticket secret" }
  }
  if (!ticket.startsWith("tk1.")) return { ok: false, message: "Bad ticket format" }
  const rest = ticket.slice(4)
  const dot = rest.indexOf(".")
  if (dot < 0) return { ok: false, message: "Bad ticket format" }
  const body = rest.slice(0, dot)
  const macHex = rest.slice(dot + 1)

  // 逐个信任根试：任一验过即通过（多实例自托管共用一个 Relay）。验签走
  // crypto.subtle.verify 的常量时间比较——票据在公网中转上验，手写 === 比较
  // hex MAC 有时序侧信道。
  let verified = false
  for (const secret of secrets) {
    try {
      const cryptoKey = await getHmacKey(secret)
      const ok = await crypto.subtle.verify(
        "HMAC",
        cryptoKey,
        hexToBytes(macHex) as BufferSource,
        TEXT_ENCODER.encode(HMAC_DOMAIN + body),
      )
      if (ok) {
        verified = true
        break
      }
    } catch {
      // 畸形密钥 / 畸形 macHex：跳过（配置错误不该让整张票都不可用）。
    }
  }
  if (!verified) return { ok: false, message: "Ticket signature mismatch" }

  let payload: { d?: unknown; e?: unknown; n?: unknown }
  try {
    const b64 = body.replaceAll("-", "+").replaceAll("_", "/")
    const json = atob(b64 + "=".repeat((4 - (b64.length % 4)) % 4))
    payload = JSON.parse(json)
  } catch {
    return { ok: false, message: "Ticket payload invalid" }
  }
  if (typeof payload.d !== "string" || typeof payload.e !== "number") {
    return { ok: false, message: "Ticket payload invalid" }
  }
  if (Date.now() / 1000 >= payload.e) {
    return { ok: false, message: "Ticket expired" }
  }
  return { ok: true, deviceId: payload.d }
}

export { TICKET_TTL_SECS }
