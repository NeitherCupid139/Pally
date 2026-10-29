/**
 * Pally 控制面骨架（P0.12）—— 与 apps/cli 本地实现**契约同形**。
 *
 * P0：不部署、不进本地路径。设备注册与连接票据由 `pally` CLI 本地承载；
 * 本文件把云端形态的路由与类型定下来，P1.1 启用 D1（设备表 / 票据撤销表）
 * 并接数据面（Durable Objects Relay）。
 *
 * 硬边界：这里只做身份、设备、票据、转发与限额；**不做业务决策**
 * （审批判定、任务语义、策略求值都在 apps/cli）。
 */

import { Hono } from "hono"

type Env = {
  Bindings: {
    /** D1：账户 / 设备 / 业务元数据（P1.1 启用）。 */
    DB: D1Database
  }
}

interface DeviceRow {
  id: string
  name: string
  /** device_secret 的哈希；明文只在注册响应里出现一次。 */
  secret_hash: string
  created_at: number
  revoked_at: number | null
}

const ok = (data: unknown) =>
  Response.json({ status: "ok", data, schema_version: 1 })

const err = (code: string, message: string, status: number) =>
  Response.json(
    {
      status: "err",
      error: { code, message, retryable: false },
      schema_version: 1,
    },
    { status },
  )

const app = new Hono<Env>()

app.get("/v1/health", (c) => ok({ contract_version: 1, control_plane: "skeleton" }))

/** 设备注册。P1.1：写入 D1，secret 明文只在响应里出现一次。 */
app.post("/v1/device/register", async (c) => {
  const body = await c.req.json<{ name?: string }>().catch(() => null)
  if (!body?.name) return err("bad_request", "缺少 name", 400)
  // P1.1：生成 device_id + device_secret，落 D1（哈希），接审批/配额。
  return err("not_implemented", "P1.1 启用（P0 由 pally CLI 本地承载）", 501)
})

/** 设备列表（含撤销状态）。 */
app.get("/v1/device/list", async (_c) =>
  err("not_implemented", "P1.1 启用（P0 由 pally CLI 本地承载）", 501),
)

/** 撤销设备：即时生效，旧票据全部失效。 */
app.post("/v1/device/revoke", async (_c) =>
  err("not_implemented", "P1.1 启用（P0 由 pally CLI 本地承载）", 501),
)

/** 唯一无鉴权端点：设备凭据换短期连接票据（凭据即鉴权）。 */
app.post("/v1/auth/ticket", async (_c) =>
  err("not_implemented", "P1.1 启用（P0 由 pally CLI 本地承载）", 501),
)

export default app
