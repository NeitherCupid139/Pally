# apps/server —— Pally 中转层（控制面 + 数据面）

**P0.12 只交付骨架**：路由契约与 `apps/cli` 的本地控制面**同形**，`501 not_implemented`，
不部署、不进任何本地路径。P0 的设备注册与连接票据由 `pally` CLI 本地承载：

```bash
pally device register "iPhone 17"   # → device_id + 一次性 device_secret
# 设备凭据 POST <cli>/v1/auth/ticket 换短期票据（约 15 分钟），票据当 x-pally-token 用
pally device list | revoke <id>     # 撤销即时生效
```

**P1.1 起本服务成为真控制面**：D1（设备表、撤销表）、心跳、票据签发迁移到这里；
P1.2 数据面（Durable Objects WebSocket Relay）只转发加密帧。

## 边界（不得违反）

1. **不做业务决策**：审批判定、任务语义、策略求值、任务状态全在 `apps/cli`。
2. **不存**模型 Key、**不默认存**会话正文；票据是短期凭证，不落长期密钥。
3. `Relay / 本服务完全不可用时，CLI 本地闭环不降级`（P0.12 验收）——
   本地路径永远不经过这里。

## 契约（与 CLI 同形）

| 路由 | 说明 | P0 状态 |
| --- | --- | --- |
| `POST /v1/device/register` | 注册设备 → 一次性 secret | CLI 本地承载 |
| `GET /v1/device/list` | 设备列表（含撤销状态） | CLI 本地承载 |
| `POST /v1/device/revoke` | 撤销设备（即时生效） | CLI 本地承载 |
| `POST /v1/auth/ticket` | 设备凭据 → 短期连接票据 | CLI 本地承载 |
| `GET /v1/health` | 存活 + 契约版本 | 骨架可用 |

## 本地跑骨架（P1.1 前仅供查看）

```bash
pnpm install && pnpm check    # tsc --noEmit
pnpm dev                      # wrangler dev（D1 未建，业务路由返回 501）
```

技术选型见 `docs/SPEC-TECH-STACK.md` §6（Hono + Workers + D1/DO）；
分层依据见 `docs/adr/ADR-0004`。
