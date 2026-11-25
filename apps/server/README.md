# apps/server —— Pally 中转层（控制面 + 数据面）

同一个 Cloudflare Worker（`pally-server`）承载两层：控制面（Hono + D1：设备生命周期、
连接票据、账户登录）与数据面（每设备一个 `TunnelDO`，反向隧道）。CLI agent 主动出站连
`/agent` 注册隧道，客户端经 `/c/<device_id>/…` 打进来。帧协议见
[`docs/PROTOCOL.md`]](../../docs/PROTOCOL.md)，分层依据见 ADR-0004，线路协议见 ADR-0013。

**本服务是纯中转**：只做身份、账户登录、设备、票据、加密帧转发与限额。CLI 本地路径
（`pally device …` / `pally account …`）不经过这里，Relay 完全不可用时本地闭环不降级。

## 边界（不得违反）

1. **不做业务决策**：审批判定、任务语义、策略求值、任务状态全在 `apps/cli`
   （[`docs/ARCHITECTURE.md`]](../../docs/ARCHITECTURE.md) §1.2）。业务逻辑不得下沉到本服务。
2. **不存**模型 Key、**不默认存**会话正文；D1 只存设备元数据与 `secret_hash`；
   DO 状态全在内存、不落存储、不存帧内容。
3. **数据面不查 D1**：只验签与过期，撤销语义由控制面（换票入口查表）与 agent 出站端保证——
   控制面不可用时数据面仍能转发（故障隔离，ADR-0004）。
4. **Relay 不可用时 CLI 本地闭环不降级**：本地设备表、本地票据签发与校验、本地 IPC
   全在 `apps/cli`。

## 控制面（Hono + D1，`src/index.ts`）

响应包装统一 `{ status, data | error, schema_version }`，`schema_version = 1`；
错误体为 `error: { code, message, retryable: false }`。

| 路由 | 请求 | 行为 |
| --- | --- | --- |
| `GET /v1/health` | — | `data: { contract_version: 1, control_plane: "d1" }` |
| `POST /v1/device/register` | `{ name, device_id? }` | 要求 Better Auth 会话；生成一次性 `device_secret`，只落 SHA-256，并将设备绑定到会话用户 |
| `GET /v1/device/list` | — | 要求 Better Auth 会话；只列出当前账户的设备 |
| `POST /v1/device/revoke` | `{ device_id }` | 要求 Better Auth 会话；只撤销当前账户设备 |
| `POST /v1/device/heartbeat` | `{ device_ticket? , device_id? }` | 设备票据只可更新绑定设备；账户会话可更新自己的指定设备 |
| `POST /v1/device/pubkey` | `{ device_id, pubkey }` | 账户会话只更新自己的设备；设备票据须匹配目标设备 |
| `POST /v1/device/pairing` | `{ id, device_id, ciphertext }` | 要求账户会话；只存客户端加密密文，邀请 5 分钟有效 |
| `POST /v1/device/pairing/claim` | `{ id }` | 一次性领取邀请；响应 `no-store`，密钥只在配对链接 fragment |
| `POST /v1/auth/ticket` | `{ device_id, device_secret }` | 设备密钥换 15 分钟票据与 `e2e_root`；拒绝无账户归属或已撤销的记录 |
| `ANY /api/auth/*` | Better Auth | 账户登录（OAuth）、会话、`one-time-token`（直连登录的一次性令牌）；见 ADR-0017 |
| `GET /v1/auth/providers` | — | `data: { providers: [{ id, label }] }`：已配置的 OAuth 登录方式（公开端点，供客户端只渲染真实可用的入口） |
| `GET /desktop/login` | `provider` / `port` / `state` | 直连 OAuth 落地页：跳到 provider 授权页，完全授权后回到 `/desktop/complete` |
| `GET /desktop/complete` | `port` / `state` | 生成一次性令牌并 302 回 `127.0.0.1:<port>/callback`（CLI 用它换会话） |

- 注册携带已存在的 `device_id` 不覆盖旧凭据（INSERT 冲突即失败）。
- 设备所有者取自 Better Auth 会话，不能由请求体指定；旧 D1 行在迁移后保持 `owner_id = NULL`，必须重新注册/配对，不会自动认领。
- 换票失败统一 401，不区分「不存在 / 凭据错 / 已撤销」，避免给探测者喂信息。
- 错误码：`bad_request` 400、`unauthorized` 401、`not_found` 404、`internal` 500。
- 环境变量清单与取值见 [`.env.example`](.env.example)（本地 `cp .env.example .env` 后 `wrangler dev` 自动读取）。

### 票据

- 格式 `tk1.<b64url(payload)>.<hex(hmac)>`，HMAC-SHA256，域分隔 `pally-ticket-v1|`，
  payload `{d, e, n}`（`d` = device_id，`e` = 过期秒，`n` = nonce），TTL 15 分钟。
- 控制面签名 key = D1 `kv` 单行的 `instance_key`（64 hex，首次换票时生成并落库一次）。
- 票据无状态：过期靠 TTL；撤销靠换票入口查 `devices.revoked_at`。

### E2E 根

- `e2e_root = HKDF-SHA256(ikm = instance_key, salt = device_id, info = "pally-e2e-v1")`，32 字节 hex。
- 只在换票响应（TLS 内）与客户端加密的短期邀请 payload 中传输；D1 不存明文，Relay 不持有它。
- 客户端 HTTP 头带 `x-pally-enc: a256gcm` + `x-pally-device` 时，帧体以 AES-256-GCM 加密
  （`nonce(12) || ciphertext+tag`，AAD = 请求 path）；设备票据也由同一根密钥加密进
  `x-pally-token-enc`（AAD = `pally-auth-v1:` + 请求 path）。本机 agent 解密后才向 CLI
  传入 `x-pally-token`；Relay 只见密文，不接触票据。

### D1 表（`schema.sql`）

| 表 | 列 | 用途 |
| `devices` | `id`（PK）、`name`、`secret_hash`、`created_at`、`revoked_at`、`last_seen`、`device_pubkey`、`owner_id` | 账户绑定的设备元数据；旧行 owner_id 为空且不能换票 |
| `device_pairings` | `id_hash`（PK）、`owner_id`、`device_id`、`ciphertext`、`created_at`、`expires_at`、`claimed_at` | 五分钟、一次性邀请；只存客户端加密密文 |
| `kv` | `k`（PK）、`v` | 单行 `instance_key` |
| `user` / `session` / `account` / `verification` | Better Auth 核心表 | 账户、会话、第三方账号映射、验证码；日期为 ISO-8601 文本 |
| `deviceCode` | `id`（PK）、`deviceCode`（唯一）、`userCode`、`userId`、`expiresAt`、`status`、`pollingInterval`、`clientId`、`scope` | 设备授权码；CLI 轮询换取会话 |

## 数据面（Durable Objects，`src/tunnel.ts`）

`/healthz`、`/agent`、`/c/<device_id>/…` 不经 Hono（Hono 对 WSS 升级透传无收益），
在 worker `fetch` 里直接分发，其余路径交给 Hono；分发时打 `x-pally-tunnel-role: agent | client`。

| 路径 | 行为 |
| --- | --- |
| `GET /healthz` | `{ ok: true, edition: "cloudflare", data_plane: true }`，不经 DO |
| `GET /agent?device=dev_…`（WSS） | 非 WS → 426；`device` 不匹配 `^dev_[0-9a-f]{32}$` → 400；转发给该设备的 DO |
| `ANY /c/<device_id>/…` | HTTP 与 WSS 升级都转发给该设备的 DO；agent 离线 → 502 + `x-pally-tunnel-offline: 1` |

`TunnelDO`：每设备一个（`idFromName(device_id)`）。

- **WebSocket Hibernation**：agent 与桥接 socket 都交 runtime 托管（`ctx.acceptWebSocket`，
  tag `agent` / `client` + `c:<id>`），空闲零成本；在途请求表与 `wopened` 前队列全在内存，DO 不落存储。
- **register**：首帧 `{t:'register', ticket}`；票据由 `TICKET_SECRETS`（逗号分隔 hex，优先）
  或单个 `TICKET_SECRET` 验签，任一验过即通过。票据 `d` 必须等于 `/agent?device=` 的值：
  验签失败 close `4401`，设备不匹配 close `4002`。
- **替换**：新连接先取消注册旧 agent 再 close `4000`（半开连接的迟到 close 不得拆掉新隧道的桥），
  并把旧桥接 socket 全关 `1012` 逼客户端重拨。
- **断线续传**：agent 断开时桥接 socket 关 `1012`，在途 HTTP 保留；重连后把未发出响应头的
  `hreq` 重放给新 agent，并从重放时刻重算 120 s 头超时（已发过 `hres` / `hchunk` 的不重放）。
- 帧类型、close 语义、HTTP 层错误码的权威表在 [`docs/PROTOCOL.md`]](../../docs/PROTOCOL.md)。

### 限额（`src/tunnel.ts` 常量）

| 项 | 值 | 超限 |
| --- | --- | --- |
| 请求体 | 24 MiB（base64 后留余量于 DO 32 MiB 消息上限） | 413 |
| 响应头等待 | 120 s | 504 |
| 单 DO 在途请求 | 256 | 503 |

Workers edition 不做主动停读，限流靠 256 在途计数。

### 两套票据密钥

| 用途 | 来源 |
| --- | --- |
| 控制面签票 | D1 `kv` 的 `instance_key`（首次换票时自动生成） |
| 数据面验票 | wrangler secret `TICKET_SECRET` / `TICKET_SECRETS`（逗号分隔 = 多个信任根） |

常规形态是 CLI agent 用本机实例密钥自签票据，所以 `TICKET_SECRET` 必须等于该密钥
（`~/.pally/ipc.key`）。两个都没配时数据面一律报 `Relay has no ticket secret`，agent 注册永远失败。

## 部署

### 已有部署配置（`wrangler.toml`，入库）

- Worker `pally-server`，入口 `src/index.ts`，`compatibility_date` 已定。
- DO 绑定 `TUNNEL → TunnelDO`，迁移 `tag = "v1"`、`new_sqlite_classes`。
- D1 绑定 `DB → pally-control`，`database_id` 已回填（换账号部署必须替换）。
- `TICKET_SECRET` / `TICKET_SECRETS` 只走 wrangler secret，不进仓库。
- `BETTER_AUTH_SECRET` 与各家 OAuth `*_CLIENT_ID` / `*_CLIENT_SECRET` 同样只走 wrangler secret；
  `BETTER_AUTH_URL` 缺省取请求 origin。

当前真云：D1 `pally-control` + Worker `https://pally-server.2694674113.workers.dev`。
步骤与远程实测见 [`docs/DEPLOYMENT.md`]](../../docs/DEPLOYMENT.md) §5。

### 本地跑通（不需要 Cloudflare 账号）
```bash
# 方式 1：走仓库 nsh 路由器（server 对应 apps/server 云端中转）
nsh run server                                  # 启动 Hono (wrangler dev，http://localhost:8787)
nsh check server                                # 类型检查 (bun run check)
nsh test server                                 # 本地端到端冒烟

# 方式 2：进入目录手动执行
bun install && bun run check                    # wrangler types + tsc --noEmit
cp .env.example .env                            # 填 BETTER_AUTH_SECRET / provider；wrangler dev 自动读取
./node_modules/.bin/wrangler d1 execute pally-control --local --file=schema.sql
bunx wrangler d1 migrations apply pally-control --local
bun run dev                                     # wrangler dev，http://localhost:8787
curl -s localhost:8787/v1/auth/providers          # 当前可用的登录方式
curl -s localhost:8787/v1/health                # 冒烟入口
# 直连登录：桌面 / 移动端会打开 /desktop/login，不用手工拼参数
./scripts/smoke-local.sh                        # 端到端冒烟：控制面全链 + 数据面路由与帧转发
```

`scripts/smoke-local.sh` 用 wrangler 本地模拟（D1 + DO + 真实路由）跑真实执行路径：
控制面全链、登录方式发现、数据面路由与帧转发。

`.env` 只喂 Worker。CLI / 桌面壳要自己知道账户服务，否则登录报「未配置账户服务」：
`PALLY_ACCOUNT_URL=http://localhost:8787 pally serve`，或在 `~/.pally/config.toml` 写
`[account] base_url = "http://localhost:8787"`（优先级：命令行 / 环境变量 > config.toml）。

### 换账号重部署

```bash
wrangler d1 create pally-control                 # 回填 database_id 到 wrangler.toml
wrangler d1 execute pally-control --remote --file=schema.sql
wrangler secret put BETTER_AUTH_SECRET                  # 非密钥项写 wrangler.toml [vars]
wrangler secret put TICKET_SECRET < ~/.pally/ipc.key    # 多实例改用 TICKET_SECRETS
# 另配 GITHUB_CLIENT_ID/SECRET（或 GOOGLE_* / MICROSOFT_*），回调地址见 .env.example
wrangler deploy
```

## 相关文档

- 帧协议、close 语义、错误码：[`docs/PROTOCOL.md`]](../../docs/PROTOCOL.md)
- 控制面 / 数据面分层：[`docs/adr/ADR-0004-relay-control-data-plane.md`]](../../docs/adr/ADR-0004-relay-control-data-plane.md)
- 线路协议决策：[`docs/adr/ADR-0013-relay-wire-protocol.md`]](../../docs/adr/ADR-0013-relay-wire-protocol.md)
- 部署与运维：[`docs/DEPLOYMENT.md`]](../../docs/DEPLOYMENT.md) §5
- 技术选型：[`docs/TECH_STACK.md`]](../../docs/TECH_STACK.md) §6
