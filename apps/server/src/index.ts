/**
 * Pally 中转层（P1.2）—— 控制面（D1 设备/票据）+ 数据面（TunnelDO 反向隧道）。
 *
 * 控制面与 CLI（apps/cli/src/device/mod.rs）契约同形：
 * - 设备注册：`dev_<uuid>` + 一次性 `device_secret`（服务端只存 SHA-256），
 *   明文只在注册响应里出现一次。
 * - 连接票据：`tk1.<b64url(payload)>.<b64url(hmac)>`，HMAC-SHA256，
 *   key = 实例密钥（D1 `kv` 单行，首次注册时生成，落盘一次），
 *   payload = `{"d":device_id,"e":exp_secs,"n":nonce}`，域分隔 `pally-ticket-v1|`。
 *   撤销在换票时查 `devices.revoked_at` 判定（票据本身无状态）。
 * - `auth/ticket` 是唯一无鉴权端点：凭据即鉴权；失败统一 401
 *   （不区分「不存在 / 凭据错 / 已撤销」，避免给探测者喂信息）。
 * - 撤销即时生效：换票入口查表拒绝已撤销设备。
 *
 * 数据面按 ADR-0013（采纳 alma-relay）：CLI agent 出站 WSS `/agent` 注册隧道，
 * 壳经 `/c/<device_id>/…` 访问；Relay 只转发帧、不做业务决策、不存帧内容。
 * 不理解任务语义，也不承载任务状态：Relay 完全不可用时 CLI 本地闭环不降级。
 */

import { Hono, type Context } from "hono"
import { TunnelDO, authorizeDevice } from "./tunnel"
import { configuredProviders, createAuth } from "./auth"
import { billingEntitlements, dodoCheckout, dodoWebhook } from "./billing"
import { completePage, loginPage } from "./desktop-login"

// 环境绑定类型由 `wrangler types --env-interface RelayEnv` 生成
// （worker-configuration.d.ts）：DB（D1 控制面）+ TUNNEL（DO 数据面）。
// TICKET_SECRET 走 wrangler secret（不入类型，运行时读取）。


/** 票据有效期：与 CLI 侧一致（约 15 分钟）。 */
const TICKET_TTL_SECS = 15 * 60
const TICKET_PREFIX = "tk1."
const HMAC_DOMAIN = "pally-ticket-v1|"

interface DeviceRow {
  id: string
  name: string
  secret_hash: string
  created_at: number
  revoked_at: number | null
  owner_id: string | null
}

// ---------------------------------------------------------------------------
// 响应包装（契约同形：{ status, data | error, schema_version }）
// ---------------------------------------------------------------------------

const SCHEMA_VERSION = 1

const ok = (data: unknown) =>
  Response.json({ status: "ok", data, schema_version: SCHEMA_VERSION })

const err = (code: string, message: string, status: number) =>
  Response.json(
    {
      status: "err",
      error: { code, message, retryable: false },
      schema_version: SCHEMA_VERSION,
    },
    { status },
  )

type AppContext = Context<{ Bindings: RelayEnv }>

async function accountUserId(c: AppContext): Promise<string | null> {
  if (!(c.req.header("authorization") ?? "").startsWith("Bearer ")) return null
  try {
    const session = (await createAuth(c.env, c.req.url).api.getSession({
      headers: c.req.raw.headers,
    })) as { user?: { id?: string } } | null
    return session?.user?.id ?? null
  } catch {
    return null
  }
}

function unauthorized() {
  return err("unauthorized", "需要有效的账户会话", 401)
}

// ---------------------------------------------------------------------------
// 实例密钥（签票据的 HMAC key）：D1 `kv` 单行，首次使用时生成，落盘一次。
// ---------------------------------------------------------------------------

const TEXT_ENCODER = new TextEncoder()
const HKDF_INFO_BYTES = new Uint8Array([...TEXT_ENCODER.encode("pally-e2e-v1"), 1])
let cachedInstanceKey: Uint8Array | null = null

async function loadOrCreateInstanceKey(db: D1Database): Promise<Uint8Array> {
  if (cachedInstanceKey) return cachedInstanceKey
  const row = await db.prepare("SELECT v FROM kv WHERE k = 'instance_key'").first()
  if (row) {
    cachedInstanceKey = hexToBytes(row.v as string)
    return cachedInstanceKey
  }
  const hex = Array.from(crypto.getRandomValues(new Uint8Array(32)))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("")
  // 单行表写入冲突无害（两个 key 等价，票据都验得过）；但只认已写入的值。
  await db
    .prepare("INSERT OR IGNORE INTO kv (k, v) VALUES ('instance_key', ?1)")
    .bind(hex)
    .run()
  const stored = await db.prepare("SELECT v FROM kv WHERE k = 'instance_key'").first()
  if (!stored) throw new Error("instance_key 初始化失败")
  cachedInstanceKey = hexToBytes(stored.v as string)
  return cachedInstanceKey
}

function hexToBytes(hex: string): Uint8Array {
  const out = new Uint8Array(hex.length / 2)
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16)
  }
  return out
}

// ---------------------------------------------------------------------------
// 设备凭据与票据（与 CLI 同形）
// ---------------------------------------------------------------------------

async function hashSecret(secret: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", TEXT_ENCODER.encode(secret))
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("")
}

function newDeviceId(): string {
  return "dev_" + crypto.randomUUID().replaceAll("-", "")
}

function newDeviceSecret(): string {
  // 两个 UUIDv4 拼接（约 244 bit 随机），与 CLI 侧一致。
  return crypto.randomUUID().replaceAll("-", "") + crypto.randomUUID().replaceAll("-", "")
}

async function hmacBytes(key: Uint8Array, data: string): Promise<Uint8Array> {
  const cryptoKey = await crypto.subtle.importKey(
    "raw",
    key as BufferSource,
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  )
  const sig = await crypto.subtle.sign("HMAC", cryptoKey, TEXT_ENCODER.encode(data))
  return new Uint8Array(sig)
}

function b64urlEncode(bytes: Uint8Array): string {
  if (bytes.length === 0) return ""
  const chunks: string[] = []
  const CHUNK = 0x8000
  for (let i = 0; i < bytes.length; i += CHUNK) {
    chunks.push(String.fromCharCode(...bytes.subarray(i, i + CHUNK)))
  }
  return btoa(chunks.join("")).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "")
}

interface TicketPayload {
  d: string
  e: number
  n: string
}

async function issueTicket(
  key: Uint8Array,
  deviceId: string,
  nowSecs: number,
): Promise<{ ticket: string; expiresAt: number }> {
  const payload: TicketPayload = {
    d: deviceId,
    e: nowSecs + TICKET_TTL_SECS,
    n: crypto.randomUUID(),
  }
  const payloadB64 = b64urlEncode(TEXT_ENCODER.encode(JSON.stringify(payload)))
  const sig = await hmacBytes(key, HMAC_DOMAIN + payloadB64)
  // CLI 侧签名按 hex 比对（device/mod.rs::verify_ticket），不是 b64url。
  const sigHex = [...sig].map((b) => b.toString(16).padStart(2, "0")).join("")
  return { ticket: `${TICKET_PREFIX}${payloadB64}.${sigHex}`, expiresAt: payload.e * 1000 }
}

// ---------------------------------------------------------------------------
// 路由
// ---------------------------------------------------------------------------

const app = new Hono<{ Bindings: RelayEnv }>()

// 账户与登录（Better Auth）：身份层，不做订阅 / 配额判定。
// `/api/auth/*` 是 Better Auth 自己的端点族；`/desktop/{login,complete}` 是
// 「浏览器直连 OAuth + 本机回环一次性令牌」的落地页（ADR-0017）。
app.on(["GET", "POST"], "/api/auth/*", (c) =>
  createAuth(c.env, c.req.url).handler(c.req.raw),
)

/** `port` / `state` 只接受固定形状，避免被当成开放重定向或注入点。 */
function desktopCallbackParams(
  portRaw: string | undefined,
  stateRaw: string | undefined,
): { port: number; state: string } | null {
  const port = Number(portRaw)
  const state = stateRaw ?? ""
  const okPort = Number.isInteger(port) && port >= 1024 && port <= 65535
  const okState = /^[A-Za-z0-9_-]{16,128}$/.test(state)
  return okPort && okState ? { port, state } : null
}

app.get("/desktop/login", (c) => {
  const params = desktopCallbackParams(c.req.query("port"), c.req.query("state"))
  const provider = c.req.query("provider") ?? ""
  if (!params || !/^[a-z0-9-]{1,32}$/.test(provider)) {
    return err("bad_request", "登录参数不合法", 400)
  }
  if (!configuredProviders(c.env).some((p) => p.id === provider)) {
    return err("bad_request", "未配置的登录方式", 400)
  }
  return c.html(loginPage(provider, params.port, params.state))
})

app.get("/desktop/complete", (c) => {
  const params = desktopCallbackParams(c.req.query("port"), c.req.query("state"))
  if (!params) return err("bad_request", "登录参数不合法", 400)
  return c.html(completePage(params.port, params.state))
})

/** 登录方式发现（公开端点）：模块 / 自建客户端据此只显示真实可用的登录入口。 */
app.get("/v1/auth/providers", (c) => {
  return ok({ providers: configuredProviders(c.env) })
})

app.get("/v1/health", (c) => ok({ contract_version: SCHEMA_VERSION, control_plane: "d1" }))

// 订阅与充值（Dodo Payments，ADR-0016）：收银台是 Dodo 托管页（本服务只跳转），
// 事实经 webhook 回传并按邮箱对齐 Better Auth 账户；CLI 侧不碰任何动钱端点。
app.get("/api/billing/checkout", (c) => dodoCheckout(c))
app.post("/api/billing/webhook", (c) => dodoWebhook(c))
app.get("/api/billing/entitlements", (c) => billingEntitlements(c))

/** 设备心跳（P1.1）：票据持有者打自己的；owner 打指定设备。 */
app.post("/v1/device/heartbeat", async (c) => {
  const body = await c.req
    .json<{ device_id?: string; device_ticket?: string }>()
    .catch(() => null)
  if (!body?.device_ticket && !body?.device_id) {
    return err("bad_request", "缺少 device_ticket 或 device_id", 400)
  }
  const db = c.env.DB
  let deviceId: string
  if (body.device_ticket) {
    // 票据即鉴权：验签取 device_id（无状态，不查表——数据面同款逻辑）。
    const auth = await authorizeDevice(c.env, body.device_ticket)
    if (!auth.ok) return err("unauthorized", "凭据无效", 401)
    deviceId = auth.deviceId
  } else {
    const ownerId = await accountUserId(c)
    if (!ownerId) return unauthorized()
    deviceId = body.device_id as string
    const res = await db
      .prepare("UPDATE devices SET last_seen = ?1 WHERE id = ?2 AND owner_id = ?3 AND revoked_at IS NULL")
      .bind(Date.now(), deviceId, ownerId)
      .run()
    if (!res.success || (res.meta.changes ?? 0) === 0) {
      return err("not_found", "设备不存在或已撤销", 404)
    }
    return ok({ device_id: deviceId, last_seen: Date.now() })
  }
  const now = Date.now()
  const res = await db
    .prepare("UPDATE devices SET last_seen = ?1 WHERE id = ?2 AND owner_id IS NOT NULL AND revoked_at IS NULL")
    .bind(now, deviceId)
    .run()
  if (!res.success || (res.meta.changes ?? 0) === 0) {
    return err("not_found", "设备不存在或已撤销", 404)
  }
  return ok({ device_id: deviceId, last_seen: now })
})

/** 设置/轮换设备 Ed25519 公钥（P1.1/P2.1 验签地基）。 */
app.post("/v1/device/pubkey", async (c) => {
  const body = await c.req.json<{ device_id?: string; pubkey?: string }>().catch(() => null)
  if (!body?.device_id || !body?.pubkey) return err("bad_request", "缺少 device_id / pubkey", 400)
  if (!/^[0-9a-f]{64}$/.test(body.pubkey)) {
    return err("bad_request", "pubkey 必须是 64 hex（32 字节 Ed25519 公钥）", 400)
  }
  const ownerId = await accountUserId(c)
  const auth = await authorizeDevice(c.env, c.req.header("x-pally-token") ?? "")
  if (!ownerId && (!auth.ok || auth.deviceId !== body.device_id)) return unauthorized()
  const res = ownerId
    ? await c.env.DB
      .prepare("UPDATE devices SET device_pubkey = ?1 WHERE id = ?2 AND owner_id = ?3 AND revoked_at IS NULL")
      .bind(body.pubkey, body.device_id, ownerId)
      .run()
    : await c.env.DB
      .prepare("UPDATE devices SET device_pubkey = ?1 WHERE id = ?2 AND owner_id IS NOT NULL AND revoked_at IS NULL")
      .bind(body.pubkey, body.device_id)
      .run()
  if (!res.success || (res.meta.changes ?? 0) === 0) {
    return err("not_found", "设备不存在或已撤销", 404)
  }
  return ok({ device_id: body.device_id, pubkey: body.pubkey })
})

/** 设备注册：生成 device_id + 一次性 device_secret，落 D1（哈希）。 */
app.post("/v1/device/register", async (c) => {
  const body = await c.req.json<{ name?: string; device_id?: string }>().catch(() => null)
  if (!body?.name || typeof body.name !== "string") {
    return err("bad_request", "缺少 name", 400)
  }
  const ownerId = await accountUserId(c)
  if (!ownerId) return unauthorized()
  const name = body.name.trim()
  if (!name || name.length > 80) return err("bad_request", "设备名长度必须为 1–80 字符", 400)
  if (body.device_id && !/^dev_[0-9a-f]{32}$/.test(body.device_id)) {
    return err("bad_request", "device_id 格式不合法", 400)
  }
  const db = c.env.DB
  const now = Date.now()
  const id = body.device_id && typeof body.device_id === "string" ? body.device_id : newDeviceId()
  const secret = newDeviceSecret()
  const secretHash = await hashSecret(secret)
  const res = await db
    .prepare("INSERT INTO devices (id, name, secret_hash, created_at, revoked_at, owner_id) VALUES (?1, ?2, ?3, ?4, NULL, ?5)")
    .bind(id, name, secretHash, now, ownerId)
    .run()
  if (!res.success) return err("internal", "设备写入失败", 500)
  // 轮换（携带已存在的 device_id 注册）语义由调用方先 revoke 旧设备；
  // 这里 INSERT 冲突即拒绝，避免覆盖已有凭据。
  return ok({
    device_id: id,
    device_secret: secret,
    name,
    created_at: now,
  })
})

/** 设备列表（含撤销状态）。 */
app.get("/v1/device/list", async (c) => {
  const ownerId = await accountUserId(c)
  if (!ownerId) return unauthorized()
  const res = await c.env.DB.prepare(
    "SELECT id, name, created_at, revoked_at, last_seen, device_pubkey FROM devices WHERE owner_id = ?1 ORDER BY created_at DESC",
  ).bind(ownerId).all<{
    id: string
    name: string
    created_at: number
    revoked_at: number | null
    last_seen: number | null
    device_pubkey: string | null
  }>()
  if (!res.success) return err("internal", "设备查询失败", 500)
  return ok(res.results)
})

/** 撤销设备：即时生效，旧票据在下次换票时被拒（票据无状态，过期靠 TTL）。 */
app.post("/v1/device/revoke", async (c) => {
  const body = await c.req.json<{ device_id?: string }>().catch(() => null)
  if (!body?.device_id) return err("bad_request", "缺少 device_id", 400)
  const ownerId = await accountUserId(c)
  if (!ownerId) return unauthorized()
  const res = await c.env.DB.prepare(
    "UPDATE devices SET revoked_at = ?1 WHERE id = ?2 AND owner_id = ?3 AND revoked_at IS NULL",
  )
    .bind(Date.now(), body.device_id, ownerId)
    .run()
  if (!res.success) return err("internal", "撤销失败", 500)
  if ((res.meta.changes ?? 0) === 0) return err("not_found", "设备不存在或已撤销", 404)
  return ok({ revoked: body.device_id })
})

/** 写入短时配对邀请：服务器只保存客户端加密后的 payload。 */
app.post("/v1/device/pairing", async (c) => {
  const ownerId = await accountUserId(c)
  if (!ownerId) return unauthorized()
  const body = await c.req.json<{ id?: string; device_id?: string; ciphertext?: string }>().catch(() => null)
  if (!body?.id || !/^[0-9a-f]{32}$/.test(body.id) || !body.device_id ||
      !/^dev_[0-9a-f]{32}$/.test(body.device_id) || !body.ciphertext ||
      !/^[A-Za-z0-9_-]{40,8192}$/.test(body.ciphertext)) {
    return err("bad_request", "配对邀请字段不合法", 400)
  }
  const device = await c.env.DB.prepare(
    "SELECT id FROM devices WHERE id = ?1 AND owner_id = ?2 AND revoked_at IS NULL",
  ).bind(body.device_id, ownerId).first()
  if (!device) return err("not_found", "设备不存在或已撤销", 404)
  const now = Date.now()
  await c.env.DB.prepare(
    "DELETE FROM device_pairings WHERE expires_at <= ?1 OR claimed_at < ?2",
  ).bind(now, now - 86_400_000).run()
  const idHash = await hashSecret(body.id)
  const expiresAt = now + 5 * 60_000
  const res = await c.env.DB.prepare(
    "INSERT INTO device_pairings (id_hash, owner_id, device_id, ciphertext, created_at, expires_at, claimed_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, NULL)",
  ).bind(idHash, ownerId, body.device_id, body.ciphertext, now, expiresAt).run()
  if (!res.success) return err("internal", "配对邀请写入失败", 500)
  return ok({ expires_at: expiresAt })
})

/** 领取一次性邀请：id 是随机能力码，密钥只在客户端链接 fragment 中。 */
app.post("/v1/device/pairing/claim", async (c) => {
  const body = await c.req.json<{ id?: string }>().catch(() => null)
  if (!body?.id || !/^[0-9a-f]{32}$/.test(body.id)) {
    return err("bad_request", "配对邀请格式不合法", 400)
  }
  const now = Date.now()
  const idHash = await hashSecret(body.id)
  const invite = await c.env.DB.prepare(
    `UPDATE device_pairings SET claimed_at = ?2
     WHERE id_hash = ?1 AND claimed_at IS NULL AND expires_at > ?2
       AND EXISTS (SELECT 1 FROM devices WHERE devices.id = device_pairings.device_id
                   AND devices.owner_id = device_pairings.owner_id AND devices.revoked_at IS NULL)
     RETURNING ciphertext`,
  ).bind(idHash, now).first<{ ciphertext: string }>()
  if (!invite) return err("not_found", "配对邀请无效、已领取或已过期", 404)
  const response = ok({ ciphertext: invite.ciphertext })
  response.headers.set("Cache-Control", "no-store")
  response.headers.set("Pragma", "no-cache")
  return response
})

/** 唯一无鉴权端点：设备凭据换短期连接票据（凭据即鉴权）。 */
app.post("/v1/auth/ticket", async (c) => {
  const body = await c.req
    .json<{ device_id?: string; device_secret?: string }>()
    .catch(() => null)
  if (!body?.device_id || !body?.device_secret) {
    return err("bad_request", "缺少 device_id / device_secret", 400)
  }
  const db = c.env.DB
  const device = await db
    .prepare("SELECT id, name, secret_hash, created_at, revoked_at, owner_id FROM devices WHERE id = ?1")
    .bind(body.device_id)
    .first()
  const key = await loadOrCreateInstanceKey(db)
  const nowSecs = Math.floor(Date.now() / 1000)
  // 失败统一 401：不区分「不存在 / 凭据错 / 已撤销」，避免给探测者喂信息。
  const dev = device as DeviceRow | null
  if (!dev || !dev.owner_id || dev.revoked_at !== null) {
    return err("unauthorized", "凭据无效", 401)
  }
  const hash = await hashSecret(body.device_secret as string)
  if (hash !== dev.secret_hash) {
    return err("unauthorized", "凭据无效", 401)
  }
  const { ticket, expiresAt } = await issueTicket(key, dev.id, nowSecs)
  // E2E 加密根（P1.2）：与 CLI 同形——HKDF-SHA256(ikm=instance_key,
  // salt=device_id, info="pally-e2e-v1")，32 字节 hex。只在换票响应（TLS 内）
  // 出现一次，不落库。客户端与 agent 用它派生帧加密密钥，Relay 只见密文。
  const e2eRoot = await hkdfHex(key, dev.id)
  return ok({ ticket, expires_at: expiresAt, e2e_root: e2eRoot })
})

/** HKDF-SHA256（RFC 5869；WebCrypto 需 HMAC 两步组合）。info 固定 pally-e2e-v1。 */
async function hkdfHex(ikm: Uint8Array, salt: string): Promise<string> {
  // extract：PRK = HMAC-SHA256(salt, IKM)；salt 空 则全零（RFC 5869 §2.2）。
  const saltBytes = salt.length > 0 ? TEXT_ENCODER.encode(salt) : new Uint8Array(32)
  const prkKey = await crypto.subtle.importKey("raw", saltBytes as BufferSource, { name: "HMAC", hash: "SHA-256" }, false, ["sign"])
  const prk = new Uint8Array(await crypto.subtle.sign("HMAC", prkKey, ikm as BufferSource))
  // expand：T1 = HMAC(PRK, info || 0x01)
  const expKey = await crypto.subtle.importKey("raw", prk as BufferSource, { name: "HMAC", hash: "SHA-256" }, false, ["sign"])
  const t1 = new Uint8Array(await crypto.subtle.sign("HMAC", expKey, HKDF_INFO_BYTES as BufferSource))
  return [...t1].map((b) => b.toString(16).padStart(2, "0")).join("")
}

// ---------------------------------------------------------------------------
// 数据面路由（P1.2）：/agent（CLI 出站注册）与 /c/<device_id>/…（客户端隧道）。
// 这两个路径不经 Hono（Hono 对 WSS 升级透传无收益），直接在 worker fetch 里分发。
// ---------------------------------------------------------------------------

const TUNNEL_ROLES = "x-pally-tunnel-role"

function tunnelFor(env: RelayEnv, deviceId: string): DurableObjectStub {
  return env.TUNNEL.get(env.TUNNEL.idFromName(deviceId))
}

/** 数据面主 fetch：Hono（控制面）之外的路径全走隧道分发。 */
async function handleTunnel(request: Request, env: RelayEnv): Promise<Response | null> {
  const url = new URL(request.url)

  if (url.pathname === "/healthz") {
    return Response.json({ ok: true, edition: "cloudflare", data_plane: true })
  }

  if (url.pathname === "/agent") {
    if ((request.headers.get("upgrade") || "").toLowerCase() !== "websocket") {
      return Response.json({ error: "WebSocket upgrade required" }, { status: 426 })
    }
    // device=<id> 让 DO 在 register 帧到达前就能被寻址（ADR-0013 的 th= 等价物）。
    const deviceId = url.searchParams.get("device") || ""
    if (!/^dev_[0-9a-f]{32}$/.test(deviceId)) {
      return Response.json({ error: "Missing or invalid device id" }, { status: 400 })
    }
    const fwd = new Request(`https://tunnel/agent${url.search}`, request)
    fwd.headers.set(TUNNEL_ROLES, "agent")
    return tunnelFor(env, deviceId).fetch(fwd)
  }

  // /c/<device_id>/… → 设备的 DO（HTTP 或 WSS 升级都转发）。
  const m = /^\/c\/(dev_[0-9a-f]{32})(\/.*)$/.exec(url.pathname)
  if (m) {
    const target = new Request(`https://tunnel${m[2]}${url.search}`, request)
    target.headers.set(TUNNEL_ROLES, "client")
    return tunnelFor(env, m[1]).fetch(target)
  }

  return null
}

export default {
  async fetch(request, env, ctx): Promise<Response> {
    const tunneled = await handleTunnel(request, env)
    if (tunneled) return tunneled
    // Hono 的第二个参数**就是** `c.env`，不能再包一层 `{ Bindings: env }`——
    // 那样 `c.env.DB` 会是 undefined，所有 D1 路由都会 500（本地实测）。
    return app.fetch(request, env, ctx)
  },
} satisfies ExportedHandler<RelayEnv>

export { TunnelDO }
