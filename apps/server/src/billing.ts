/**
 * 订阅与充值（Dodo Payments，2026-11-05，ADR-0016）。
 *
 * 口径（与「Pally 不代收、CLI 不碰钱」的既定决策一致）：
 * - 收银台是 Dodo 托管页（dashboard 创建的静态 Payment Link，`DODO_CHECKOUT_URL`），
 *   本服务只把用户送过去；卡号只进 Dodo（PCI 红线），本地不存任何支付凭据；
 * - 事实回传走 Dodo webhook（Standard Webhooks 规范）：
 *   头 = `webhook-id` / `webhook-signature` / `webhook-timestamp`，
 *   签名 = base64(HMAC-SHA256(key, `{id}.{timestamp}.{rawBody}`))，
 *   key = secret 去掉 `whsec_` 前缀后的 base64 解码；
 *   `webhook-signature` 形如 `v1,<b64> v1,<b64>…`（任一命中即过，恒时比较）；
 *   时间戳偏差 >5 分钟拒绝（防重放），`webhook-id` 做幂等键（重投递只记一条）；
 * - 权益按登录用户 ID 对齐：结账 URL 带 `metadata_pally_user_id` / `metadata_pally_plan`，
 *   webhook 优先读 metadata；无 metadata 的老事件回落 email（兼容旧订单）；
 *   事件白名单：`payment.succeeded` / `subscription.active` → active，
 *   `subscription.cancelled` / `subscription.canceled` / `subscription.expired` → canceled；其余只记订单。
 * - 没配 secret / 链接时 fail closed（503），不吐半截行为。
 */

import type { Context } from "hono"
import { createAuth } from "./auth"

/** webhook 时间戳容差（秒）：Standard Webhooks 规范建议 5 分钟。 */
const WEBHOOK_TOLERANCE_SECS = 5 * 60

interface DodoEvent {
  type?: string
  data?: {
    customer?: { email?: string; id?: string }
    product_id?: string
    subscription_id?: string
    total_amount?: number
    currency?: string
    metadata?: Record<string, string | number | boolean>
  }
}

const PAID_PLANS = ["plus", "pro", "ultra"] as const

function subjectKeyFor(userId: string, email: string): string {
  if (userId) return `u:${userId}`
  return email ? `e:${email.trim().toLowerCase()}` : ""
}

function base64Decode(s: string): Uint8Array {
  const bin = atob(s)
  const out = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out
}

async function hmacBase64(keyBytes: Uint8Array, content: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    keyBytes as BufferSource,
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  )
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(content))
  let bin = ""
  for (const b of new Uint8Array(sig)) bin += String.fromCharCode(b)
  return btoa(bin)
}

/** 恒时字符串比较（长度不同直接 false，不泄露前缀匹配信息）。 */
function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return diff === 0
}

/** GET /api/billing/checkout：把用户送到 Dodo 托管收银台（Pally 不代收）。 */
export async function dodoCheckout(c: Context<{ Bindings: RelayEnv }>): Promise<Response> {
  const header = c.req.header("authorization") ?? ""
  if (!header.startsWith("Bearer ")) {
    return c.json(
      {
        status: "err",
        error: { code: "unauthorized", message: "缺会话凭据", retryable: false },
        schema_version: 1,
      },
      401,
    )
  }
  const auth = createAuth(c.env, c.req.url)
  const session = (await auth.api.getSession({ headers: c.req.raw.headers })) as
    | { user?: { id?: string } }
    | null
  const userId = session?.user?.id?.trim() ?? ""
  if (!userId) {
    return c.json(
      {
        status: "err",
        error: { code: "unauthorized", message: "会话无效", retryable: false },
        schema_version: 1,
      },
      401,
    )
  }

  const requested = c.req.query("plan") ?? ""
  const plan = (PAID_PLANS as readonly string[]).includes(requested) ? requested : ""
  const env = c.env as RelayEnv
  const byPlan: Record<string, string | undefined> = {
    plus: env.DODO_CHECKOUT_URL_PLUS,
    pro: env.DODO_CHECKOUT_URL_PRO,
    ultra: env.DODO_CHECKOUT_URL_ULTRA,
  }
  // 设置页 / 侧栏入口不带 plan：回落 Pro，避免兜底链接为空导致 503。
  const base = (plan ? byPlan[plan] : undefined) || env.DODO_CHECKOUT_URL || env.DODO_CHECKOUT_URL_PRO
  if (!base) {
    return c.json(
      {
        status: "err",
        error: { code: "billing_not_configured", message: "支付通道未配置（缺 DODO_CHECKOUT_URL）", retryable: false },
        schema_version: 1,
      },
      503,
    )
  }

  const url = new URL(base)
  url.searchParams.set("metadata_pally_user_id", userId)
  url.searchParams.set("metadata_pally_plan", plan || env.DODO_PLAN || "pro")
  return Response.redirect(url.toString(), 302)
}

/** POST /api/billing/webhook：Dodo 事实回传（验签 → 幂等落库 → 更新权益）。 */
export async function dodoWebhook(c: Context<{ Bindings: RelayEnv }>): Promise<Response> {
  const secret = (c.env as { DODO_WEBHOOK_SECRET?: string }).DODO_WEBHOOK_SECRET
  if (!secret) {
    return c.json(
      {
        status: "err",
        error: { code: "billing_not_configured", message: "支付通道未配置（缺 DODO_WEBHOOK_SECRET）", retryable: false },
        schema_version: 1,
      },
      503,
    )
  }
  const id = c.req.header("webhook-id")
  const tsHeader = c.req.header("webhook-timestamp")
  const sigHeader = c.req.header("webhook-signature")
  if (!id || !tsHeader || !sigHeader) {
    return c.json(
      { status: "err", error: { code: "bad_request", message: "缺 webhook 头", retryable: false }, schema_version: 1 },
      400,
    )
  }
  const raw = await c.req.text()
  const nowSecs = Math.floor(Date.now() / 1000)
  if (Math.abs(nowSecs - Number(tsHeader)) > WEBHOOK_TOLERANCE_SECS) {
    return c.json(
      { status: "err", error: { code: "bad_request", message: "webhook 时间戳超容差（防重放）", retryable: false }, schema_version: 1 },
      400,
    )
  }
  const keyB64 = secret.startsWith("whsec_") ? secret.slice("whsec_".length) : secret
  let keyBytes: Uint8Array
  try {
    keyBytes = base64Decode(keyB64)
  } catch {
    return c.json(
      { status: "err", error: { code: "billing_not_configured", message: "DODO_WEBHOOK_SECRET 不是合法 base64", retryable: false }, schema_version: 1 },
      503,
    )
  }
  const expected = await hmacBase64(keyBytes, `${id}.${tsHeader}.${raw}`)
  const passed = sigHeader.split(" ").some((part) => {
    const [v, sig] = part.split(",")
    return v === "v1" && sig !== undefined && timingSafeEqual(sig, expected)
  })
  if (!passed) {
    return c.json(
      { status: "err", error: { code: "unauthorized", message: "webhook 签名不符", retryable: false }, schema_version: 1 },
      401,
    )
  }

  let event: DodoEvent
  try {
    event = JSON.parse(raw) as DodoEvent
  } catch {
    return c.json(
      { status: "err", error: { code: "bad_request", message: "载荷不是 JSON", retryable: false }, schema_version: 1 },
      400,
    )
  }
  const type = event.type ?? ""
  const email = event.data?.customer?.email ?? ""
  const meta = event.data?.metadata ?? {}
  const metaUserId = typeof meta.pally_user_id === "string" ? meta.pally_user_id.trim() : ""
  const metaPlan = typeof meta.pally_plan === "string" ? meta.pally_plan.trim() : ""
  const subject = subjectKeyFor(metaUserId, email)
  const plan = metaPlan || (c.env as { DODO_PLAN?: string }).DODO_PLAN || "pro"
  const db = c.env.DB
  // 幂等：webhook-id 主键，重投递只记一条。
  await db
    .prepare(
      "INSERT OR IGNORE INTO billing_orders (webhook_id, event_type, customer_email, subject_key, plan, product_id, amount, currency, status, occurred_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, 'received', ?9)",
    )
    .bind(
      id,
      type,
      email || null,
      subject || null,
      plan,
      event.data?.product_id ?? null,
      event.data?.total_amount ?? null,
      event.data?.currency ?? null,
      nowSecs * 1000,
    )
    .run()

  // 权益白名单：其余事件类型只记订单不改权益。
  const toActive = type === "payment.succeeded" || type === "subscription.active"
  const toCanceled =
    type === "subscription.cancelled" ||
    type === "subscription.canceled" ||
    type === "subscription.expired"
  if (subject && (toActive || toCanceled)) {
    const status = toActive ? "active" : "canceled"
    await db
      .prepare(
        "INSERT INTO billing_entitlements (subject_key, email, plan, status, updated_at) VALUES (?1, ?2, ?3, ?4, ?5) ON CONFLICT(subject_key) DO UPDATE SET plan = excluded.plan, status = excluded.status, updated_at = excluded.updated_at, email = excluded.email",
      )
      .bind(subject, email || null, plan, status, nowSecs * 1000)
      .run()
  }
  return c.json({ status: "ok", data: { received: true }, schema_version: 1 })
}

/** GET /api/billing/entitlements：查当前登录会话的权益（CLI 配额判定用）。
 *  鉴权与账户服务同源：Bearer 会话 token 由 Better Auth 校验，
 *  优先用用户 ID、旧账号回落 email；不接受 query 传入，避免枚举他人权益。 */
export async function billingEntitlements(c: Context<{ Bindings: RelayEnv }>): Promise<Response> {
  if (!(c.req.header("authorization") ?? "").startsWith("Bearer ")) {
    return c.json(
      { status: "err", error: { code: "unauthorized", message: "缺会话凭据", retryable: false }, schema_version: 1 },
      401,
    )
  }
  const auth = createAuth(c.env, c.req.url)
  const session = (await auth.api.getSession({ headers: c.req.raw.headers })) as
    | { user?: { id?: string; email?: string } }
    | null
  const subject = subjectKeyFor(session?.user?.id?.trim() ?? "", session?.user?.email ?? "")
  if (!subject) {
    return c.json(
      { status: "err", error: { code: "unauthorized", message: "会话无效", retryable: false }, schema_version: 1 },
      401,
    )
  }
  const row = await c.env.DB.prepare("SELECT plan, status, updated_at FROM billing_entitlements WHERE subject_key = ?1")
    .bind(subject)
    .first<{ plan: string; status: string; updated_at: number }>()
  return c.json({ status: "ok", data: row ?? { plan: "free", status: "none", updated_at: 0 }, schema_version: 1 })
}
