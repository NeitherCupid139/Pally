# apps/server —— Pally 中转层（控制面 + 数据面）

**P1.2 数据面已实现**（Cloudflare edition）：每设备一个 TunnelDO
（`src/tunnel.ts`，WebSocket Hibernation，SQLite-backed DO、不落存储），
CLI agent 出站 WSS `/agent` 注册隧道，客户端经 `/c/<device_id>/…` 访问。
帧协议见 [`docs/PROTOCOL.md`](../docs/PROTOCOL.md)，决策见 ADR-0013。

**P1.1 已交付 D1 控制面**：设备注册 / 列表 / 撤销 / 票据签发全部落 D1，
与 `apps/cli` 的本地控制面（P0.12，`apps/cli/src/device/mod.rs`）**契约与算法同形**：

- 设备凭据：`dev_<uuid>` + 一次性 `device_secret`，服务端只存 SHA-256。
- 票据：`tk1.<b64url(payload)>.<hex(hmac)>`，HMAC-SHA256，域分隔 `pally-ticket-v1|`，
  payload = `{d, e, n}`，TTL 15 分钟；HMAC key 是实例密钥（D1 `kv` 单行，首次注册时生成）。
- 撤销即时生效：换票入口查 `devices.revoked_at`；票据无状态，过期靠 TTL。
- `POST /v1/auth/ticket` 是唯一无鉴权端点；失败统一 401，不区分失败原因。

CLI 本地路径（`pally device …`）保持不变且不经过本服务——Relay 完全不可用时
CLI 本地闭环不降级。

## 边界（不得违反）

1. **不做业务决策**：审批判定、任务语义、策略求值、任务状态全在 `apps/cli`。
2. **不存**模型 Key、**不默认存**会话正文；票据是短期凭证，不落长期密钥。
3. `Relay / 本服务完全不可用时，CLI 本地闭环不降级`（P0.12 验收）——
   本地路径永远不经过这里。

## 契约（与 CLI 同形）

| 路由 | 说明 | 状态 |
| --- | --- | --- |
| `POST /v1/device/register` | 注册设备 → 一次性 secret | P1.1 D1 落库 |
| `GET /v1/device/list` | 设备列表（含撤销状态） | P1.1 D1 落库 |
| `POST /v1/device/revoke` | 撤销设备（即时生效） | P1.1 D1 落库 |
| `POST /v1/auth/ticket` | 设备凭据 → 短期连接票据 | P1.1 D1 + HMAC 签发 |
| `GET /v1/health` | 存活 + 契约版本 | 可用 |

P1.2 起数据面（Durable Objects WebSocket Relay）只转发加密帧；心跳与限额后续版本。

## 本地跑通（P1.1）

```bash
pnpm install && pnpm check                      # tsc --noEmit
./node_modules/.bin/wrangler d1 execute pally-control --local --file=schema.sql
pnpm dev                                        # wrangler dev，http://localhost:8787
curl -s localhost:8787/v1/health                # 冒烟入口
```

真云已上线（2026-11-02）：D1 `pally-control`（`database_id` 已写进 `wrangler.toml`）+
Worker `https://pally-server.2694674113.workers.dev`；步骤与远程实测见 `docs/DEPLOYMENT.md` §5。
换账号重部署：`wrangler d1 create pally-control` → 回填 `database_id` →
`wrangler d1 execute pally-control --remote --file=schema.sql` → `secret put TICKET_SECRET` → `deploy`。

技术选型见 `docs/TECH_STACK.md` §6（Hono + Workers + D1/DO）；
分层依据见 `docs/adr/ADR-0004`。
