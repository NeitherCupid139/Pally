/**
 * 账户与登录（Better Auth）——只负责身份：OAuth 登录、会话、设备授权码。
 *
 * 边界（ARCHITECTURE.md §5 / ADR-0014）：
 * - 这里只回答「你是谁」。订阅档位、配额、计费判定不在这里，属于私有插件；
 *   开源发行版只带这一层身份能力。
 * - 数据库是控制面 D1（`user` / `session` / `account` / `verification` /
 *   `deviceCode` 五张表，见 `schema.sql`）；不存任务正文、不存模型 Key。
 * - CLI 是 public client（无 client secret），登录走 RFC 8628 设备授权码：
 *   浏览器里完成 OAuth，CLI 只拿到短期会话 token。
 *
 * 配置项（wrangler secret / vars，均可缺省）：
 * - `BETTER_AUTH_SECRET`：会话签名密钥；缺省时仅允许 localhost 的本地开发。
 * - `BETTER_AUTH_URL`：对外基址；缺省取请求 origin（本地 wrangler dev 即
 *   `http://localhost:8787`）。
 * - `BETTER_AUTH_TRUSTED_ORIGINS`：逗号分隔的额外受信来源。
 * - `GITHUB_CLIENT_ID` / `GITHUB_CLIENT_SECRET`、`GOOGLE_CLIENT_ID` /
 *   `GOOGLE_CLIENT_SECRET`、`MICROSOFT_CLIENT_ID` / `MICROSOFT_CLIENT_SECRET`：
 *   未配置的 provider 不出现在登录页。
 * 登录方式只有第三方 OAuth：邮箱口令入口不提供（也不再有本地开发开关）。
 */

import { betterAuth, type Auth, type BetterAuthOptions } from "better-auth"
import { bearer, oneTimeToken } from "better-auth/plugins"

declare global {
  interface RelayEnv {
    BETTER_AUTH_SECRET?: string
    BETTER_AUTH_URL?: string
    BETTER_AUTH_TRUSTED_ORIGINS?: string
    GITHUB_CLIENT_ID?: string
    GITHUB_CLIENT_SECRET?: string
    GOOGLE_CLIENT_ID?: string
    GOOGLE_CLIENT_SECRET?: string
    MICROSOFT_CLIENT_ID?: string
    MICROSOFT_CLIENT_SECRET?: string
    DODO_CHECKOUT_URL?: string
    DODO_CHECKOUT_URL_PLUS?: string
    DODO_CHECKOUT_URL_PRO?: string
    DODO_CHECKOUT_URL_ULTRA?: string
    DODO_WEBHOOK_SECRET?: string
    DODO_PLAN?: string
  }
}

export type { Auth }

/** 环境绑定的可读别名（`RelayEnv` 是全局声明合并）。 */
export type AuthEnv = RelayEnv

function originOf(url: string): string {
  try {
    return new URL(url).origin
  } catch {
    return url
  }
}

type SocialProviders = NonNullable<BetterAuthOptions["socialProviders"]>

/** 同一 isolate 内 D1 绑定稳定：按 DB + 基址复用实例，避免每请求重建适配器。 */
const cache = new WeakMap<D1Database, Map<string, Auth>>()

export function createAuth(env: RelayEnv, requestURL: string): Auth {
  const baseURL = (env.BETTER_AUTH_URL || originOf(requestURL)).replace(/\/+$/, "")
  const byBase = cache.get(env.DB)
  const cached = byBase?.get(baseURL)
  if (cached) return cached

  const secret = env.BETTER_AUTH_SECRET || devSecret(baseURL)

  const socialProviders: SocialProviders = {}
  if (env.GITHUB_CLIENT_ID && env.GITHUB_CLIENT_SECRET) {
    socialProviders.github = {
      clientId: env.GITHUB_CLIENT_ID,
      clientSecret: env.GITHUB_CLIENT_SECRET,
    }
  }
  if (env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET) {
    socialProviders.google = {
      clientId: env.GOOGLE_CLIENT_ID,
      clientSecret: env.GOOGLE_CLIENT_SECRET,
    }
  }
  if (env.MICROSOFT_CLIENT_ID && env.MICROSOFT_CLIENT_SECRET) {
    socialProviders.microsoft = {
      clientId: env.MICROSOFT_CLIENT_ID,
      clientSecret: env.MICROSOFT_CLIENT_SECRET,
      tenantId: "common",
    }
  }

  const trustedOrigins = [
    baseURL,
    ...(env.BETTER_AUTH_TRUSTED_ORIGINS || "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean),
  ]

  const options: BetterAuthOptions = {
    database: env.DB,
    baseURL,
    basePath: "/api/auth",
    secret,
    trustedOrigins,
    socialProviders,
    emailAndPassword: { enabled: false },
    session: {
      expiresIn: 60 * 60 * 24 * 30,
      updateAge: 60 * 60 * 24,
    },
    plugins: [
      // CLI 用 `Authorization: Bearer <session token>` 调 get-session / sign-out。
      bearer(),
      // 浏览器直连 OAuth 后，把一次性令牌交给本机回环回调，CLI 用它换会话。
      // 令牌一次性、短 TTL、哈希存库（verify 后即被消费）。
      oneTimeToken({ expiresIn: 5, storeToken: "hashed" }),
    ],
  }
  const auth = betterAuth(options)

  const m = byBase ?? new Map<string, Auth>()
  m.set(baseURL, auth)
  cache.set(env.DB, m)
  return auth
}

/** 本地开发兜底：只对 loopback 生效；其他地址缺 secret 直接拒绝启动。 */
function devSecret(baseURL: string): string {
  const host = new URL(baseURL).hostname
  if (host === "127.0.0.1" || host === "localhost" || host === "[::1]") {
    return "pally-local-dev-secret-do-not-use-in-production"
  }
  throw new Error("BETTER_AUTH_SECRET 未配置：非本地环境拒绝启动账户服务")
}

/** 已配置的登录方式（登录页只渲染这些）。 */
export function configuredProviders(env: RelayEnv): { id: string; label: string }[] {
  const out: { id: string; label: string }[] = []
  if (env.GITHUB_CLIENT_ID && env.GITHUB_CLIENT_SECRET) {
    out.push({ id: "github", label: "GitHub" })
  }
  if (env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET) {
    out.push({ id: "google", label: "Google" })
  }
  if (env.MICROSOFT_CLIENT_ID && env.MICROSOFT_CLIENT_SECRET) {
    out.push({ id: "microsoft", label: "Microsoft" })
  }
  return out
}

