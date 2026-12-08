# PROTOCOL — 数据面线路协议

| 字段 | 值 |
| --- | --- |
| 文档编号 | PALLY-PROTOCOL |
| 状态 | 生效 |
| 负责 | Relay 数据面的线级协议：拓扑与寻址、鉴权、帧格式、close 语义、限额、HTTP 层错误码 |
| 不负责 | 控制面语义与设备生命周期（`ARCHITECTURE.md` §5、`PRD.md` §6.1）；本地 IPC 契约（`API_SPEC.md`）；E2E 密钥派生的实现细节（`apps/cli/internal/relay/agent.go`） |
| 上游 | `PRD.md` §6.2；ADR-0004、ADR-0013 |
| 下游 | `apps/server`（Relay 侧）、`apps/cli/internal/relay/agent.go`（agent 侧）、`apps/ui` / `apps/ui`（经 Relay 回退的客户端） |

> 本文写「线上是什么」。权威实现是 `apps/server/src/tunnel.ts`（Relay 侧）与 `apps/cli/internal/relay/agent.go`（CLI agent 侧）；帧语义改动必须同步两侧与本文。

## 拓扑

```
CLI agent（桌面）──WSS GET /agent?device=<device_id>──▶ TunnelDO（每设备一个）
                                                            ▲
壳 / 手机 ──ANY /c/<device_id>/…（HTTP 或 WSS 升级）────────┘
```

- agent **主动出站**连 Relay 并保持连接；客户端流量经 Relay 打进隧道。
- 入口：worker 的 `handleTunnel`（`apps/server/src/index.ts`）在 Hono 之外分发 `/healthz`、`/agent`、`/c/<device_id>/…`；其余路径交给控制面。
- `/agent` 只接受 WebSocket 升级，否则 `426`；`device` 查询参数必须匹配 `^dev_[0-9a-f]{32}$`，否则 `400`。
- `/c/<device_id>/…` 用正则 `^/c/(dev_[0-9a-f]{32})(/.*)$` 取设备与剩余路径，改写为 `https://tunnel<剩余路径><query>` 后转给该设备的 DO；HTTP 与 WSS 升级都走这条。
- worker 给转发的请求打 `x-pally-tunnel-role`（`agent` / `client`）；DO 的 `fetch` 只认这个头分发，缺头回 `400`。
- 寻址：`device_id`（控制面设备表主键，`dev_<hex32>`）。Relay 不存会话内容、不理解帧内业务语义、不落任何帧内容。
- 鉴权：register 帧携带连接票据（`tk1.<b64url(payload)>.<hex(hmac)>`，HMAC-SHA256，域分隔 `pally-ticket-v1|`，payload `{d,e,n}`）；票据的 `d` 必须与 `/agent?device=` 一致。撤销语义在控制面；数据面只验签与过期（不查 D1，故障隔离）。
- 票据有效期由 payload 的 `e` 决定：控制面换票签发 15 分钟（`apps/server/src/index.ts` 的 `TICKET_TTL_SECS = 15 * 60`），CLI agent 用本机实例密钥自签 24 小时（`apps/cli/internal/relay/agent.go`，进程重启重签）。
- Relay 接受**一组**信任根：`TICKET_SECRETS`（逗号分隔 hex，优先），退回单个 `TICKET_SECRET`；任一验过即通过——多实例自托管共用一个 Relay。未配置任何密钥时 register 一律被拒（`{t:'error'}` + close `4401`）。
- 帧体加密（可选）：客户端 HTTP 头带 `x-pally-enc: a256gcm` + `x-pally-device` 时，帧内 `b` 字段为 `nonce(12) || ciphertext+tag`（AES-256-GCM，AAD = 请求 path），密钥由换票响应的 `e2e_root` 派生（`e2e::frame_key`）；Relay 只见密文。解密失败回 `herr`，不泄明文细节。
- 分帧加密（流式）：`x-pally-enc: a256gcm-frames` 表示**每块**密文前加 4 字节大端长度——Relay 把 `hchunk` 拼成一条 HTTP body，客户端只有拿到长度边界才能逐块解密（SSE / 大响应多 chunk）。单次响应仍可用 `a256gcm`（一帧一块）。桌面壳的云端回退走 `a256gcm-frames`。

## 帧格式

JSON text frames；二进制走 base64（`b`），文本走 `s`。`id` 由 Relay 生成（HTTP 请求 `h<n>-<rand>`，桥接 socket `w<n>-<rand>`）。

| 方向 | 帧 | 含义 |
| --- | --- | --- |
| agent → relay | `{t:'register', ticket}` | 首帧。票据错误：`{t:'error',message}` + close `4401`；设备不匹配：`{t:'error',message}` + close `4002`。 |
| relay → agent | `{t:'registered'}` | 注册成功；随后 Relay 重放未完成请求。 |
| relay → agent | `{t:'hreq', id, method, path, headers, b?}` | 客户端 HTTP 请求（path 含 query）。 |
| agent → relay | `{t:'hres', id, status, headers}` | 响应头；`status` 非数字按 `200`。120s 内未到 relay 回 504。 |
| agent → relay | `{t:'hchunk', id, b}` | 响应体块（SSE 可用，流式转发）。 |
| agent → relay | `{t:'hend', id}` / `{t:'herr', id, message}` | 完成 / 失败。 |
| relay → agent | `{t:'hcancel', id}` | 客户端走了 / 超时 / 未知 id；agent 停止处理该 id。 |
| relay → agent | `{t:'wopen', id, path, headers?}` | 客户端开了 WebSocket；`headers` 只含客户端自带的鉴权头（agent 只透传）。 |
| agent → relay | `{t:'wopened', id}` / `{t:'werr', id, message}` | 就绪 / 失败；`wopened` 前 relay 排队客户端消息。`werr` 后 relay 以 `1011` 关客户端 socket。 |
| both | `{t:'wmsg', id, s\|b}` | 桥接 socket 消息。 |
| both | `{t:'wclose', id, code?, reason?}` | 关一条桥接 socket（`code` 限定 `1000..=4999`，缺省 `1000`；`reason` 截到 120 字符）。 |

- 逐跳头（`host` / `connection` / `content-length` / `accept-encoding` / `x-pally-tunnel*` / `cf-*`）在 relay 侧剥掉，不进隧道；agent 自组响应头，也不回传 `content-length` / `connection`。
- `hres` 的 `id` 若已不在在途表，relay 回 `hcancel` 让 agent 收手。
- `hchunk` / `hend` / `herr` 的 `id` 不在在途表时静默丢弃（客户端已走或已被取消）。
- agent 侧只处理上表帧；未知 `t`、非 JSON 文本帧、二进制帧一律忽略。
- E2E 加密时 agent 解密后把内层 `content-type` 恢复为 `application/json`，并在响应头回填请求里用的 `x-pally-enc` 模式（`a256gcm` / `a256gcm-frames`）。
- WS 桥接（`wopen`）不带凭据就不能连本地 WS：agent 只透传客户端自带的 `x-pally-token` / `x-pally-token-enc` / `x-pally-device` / `x-pally-native`，**不代为注入** agent 自己的 owner token。

## close 语义

| 场景 | 行为 |
| --- | --- |
| agent 重连替换 | 旧 socket 先取消注册再 close `4000`（半开连接的迟到 close 不得拆新隧道的桥）；替换后全部旧桥接 socket 关 `1012` 逼客户端重拨。 |
| agent 断开 | 桥接 socket 全部关 `1012`；在途 HTTP 请求**保留**（见下「断线续传」），由 120s 响应头超时兜底。 |
| relay 主动 close | 完成握手（runtime 不代答对端 close 帧）。 |
| 客户端断开（桥内） | relay 向 agent 发 `wclose {code:1000}`。 |
| agent 打不开桥接 socket（`werr`）或 WebSocket 错误 | 关客户端 socket `1011`。 |

**断线续传**：agent 重连后 `handleRegister` 调 `replayPending`，把未发出响应头（`headersSent=false`）的 `hreq` 重放给新 agent，并从重放时刻起重算 120s 头超时——已发出 `hres`/`hchunk` 的不重放（不丢不重）。

## 限额

| 项 | 值 |
| --- | --- |
| 请求体 | 24 MiB（原始字节计；base64 编码后的帧仍留余量于 DO 32 MiB 消息上限） |
| 响应头等待 | 120 s |
| 单 DO 并发在途请求 | 256（超限 503） |
| wopened 前排队 | 客户端消息排队待 agent 就绪（无独立字节上限；依赖 32 MiB 帧上限） |

背压：Workers edition 不做主动停读（无高/低水位）——DO WebSocket 消息有平台硬上限，限流靠 256 在途计数。

## 错误码（HTTP 层）

| 码 | 含义 | 标记 |
| --- | --- | --- |
| 400 | 请求体读失败；`/agent` 缺合法 `device` 参数（`^dev_[0-9a-f]{32}$`）；隧道请求缺 `x-pally-tunnel-role` 头 | — |
| 413 | 请求体超 24 MiB | — |
| 426 | `/agent` 不是 WebSocket 升级请求 | — |
| 502 | agent 离线 / 未知设备（响应头带 `x-pally-tunnel-offline: 1`）；`sendToAgent` 时 agent 已断开（无 offline 头）；`herr` 在响应头之前到达 | offline 头仅第一种 |
| 503 | 单 DO 在途超限 | — |
| 504 | 响应头 120s 超时 | — |
| close 4401 | 票据无效（格式、签名、过期、无信任根） | — |
| close 4002 | 设备不匹配 | — |
| close 4000 | 被新连接替换 | — |
| close 1012 | agent 断开/重连，桥接 socket 被清 | — |
| close 1011 | agent 打不开桥接 socket（`werr`）或 WebSocket 错误 | — |

控制面（Hono）另有一组契约错误（`bad_request` / `not_found` / `internal` / `unauthorized`），不属于数据面，见 `apps/server/src/index.ts`。
