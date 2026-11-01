# PROTOCOL — 数据面线路协议（P1.2）

| 字段 | 值 |
| --- | --- |
| 文档编号 | PALLY-PROTOCOL |
| 版本 | v0.1.0-draft |
| 依据 | `ADR-0013`（采纳自 [alma-relay](https://github.com/yetone/alma-relay) MIT，语义照抄、命名换 Pally 契约词汇） |
| 权威实现 | `apps/server/src/tunnel.ts`（Relay 侧）；CLI agent 侧随 P1.2 CLI 出站端实现 |

> 本文写「线上是什么」。帧语义改动必须同步 `tunnel.ts` 与本文。

## 拓扑

```
CLI agent（桌面）──WSS GET /agent?device=<device_id>──▶ TunnelDO（每设备一个）
                                                            ▲
壳 / 手机 ──ANY /c/<device_id>/…（HTTP 或 WSS 升级）────────┘
```

- agent **主动出站**连 Relay 并保持连接；客户端流量经 Relay 打进隧道。
- 寻址：`device_id`（P1.1 D1 设备表主键，`dev_<hex32>`）。Relay 不存会话内容、不理解帧内业务语义。
- 鉴权：register 帧携带 P1.1 连接票据（`tk1.<b64url(payload)>.<hex(hmac)>`，HMAC-SHA256，域 `pally-ticket-v1|`，payload `{d,e,n}`，TTL 15 分钟）；票据的 `d` 必须与 `/agent?device=` 一致。撤销语义在控制面；数据面只验签与过期（不依赖 D1，故障隔离）。

## 帧格式

JSON text frames；二进制走 base64（`b`），文本走 `s`。

| 方向 | 帧 | 含义 |
| --- | --- | --- |
| agent → relay | `{t:'register', ticket}` | 首帧。票据错误：`{t:'error',message}` + close `4401`；设备不匹配 close `4002`。 |
| relay → agent | `{t:'registered'}` | 注册成功。 |
| relay → agent | `{t:'hreq', id, method, path, headers, b?}` | 客户端 HTTP 请求（path 含 query）。 |
| agent → relay | `{t:'hres', id, status, headers}` | 响应头；120s 内未到 relay 回 504。 |
| agent → relay | `{t:'hchunk', id, b}` | 响应体块（SSE 可用，流式转发）。 |
| agent → relay | `{t:'hend', id}` / `{t:'herr', id, message}` | 完成 / 失败。 |
| relay → agent | `{t:'hcancel', id}` | 客户端走了 / 超时；agent 停止处理该 id。 |
| relay → agent | `{t:'wopen', id, path}` | 客户端开了 WebSocket。 |
| agent → relay | `{t:'wopened', id}` / `{t:'werr', id, message}` | 就绪 / 失败；`wopened` 前 relay 排队客户端消息。 |
| both | `{t:'wmsg', id, s\|b}` | 桥接 socket 消息。 |
| both | `{t:'wclose', id, code?, reason?}` | 关一条桥接 socket。 |

## close 语义（ADR-0013 采纳清单）

| 场景 | 行为 |
| --- | --- |
| agent 重连替换 | 旧 socket 先取消注册再 close `4000`（半开连接的迟到 close 不得拆新隧道的桥）；替换后全部旧桥接 socket 关 `1012` 逼客户端重拨。 |
| agent 断开 | 在途 HTTP 全部 502、桥接 socket 关 `1012`。 |
| relay 主动 close | 完成握手（runtime 不代答对端 close 帧）。 |
| 客户端断开（桥内） | relay 向 agent 发 `wclose {code:1000}`。 |

## 限额

| 项 | 值 |
| --- | --- |
| 请求体 | 24 MiB（base64 后留余量于 DO 32 MiB 消息上限） |
| 响应头等待 | 120 s |
| 单 DO 并发在途请求 | 256（超限 503） |
| wopened 前排队 | 客户端消息排队待 agent 就绪（无独立字节上限；依赖 32 MiB 帧上限） |

背压（Node 版 alma 的高/低水位停读）在 Workers edition 不做主动停读——DO WebSocket 消息有平台硬上限，限流靠 256 在途计数。语义差异记录在 ADR-0013。

## 错误码（HTTP 层）

| 码 | 含义 | 标记 |
| --- | --- | --- |
| 502 | agent 离线 / 未知设备（响应头带 `x-pally-tunnel-offline: 1`）；agent 断开（在途） | offline 头 |
| 503 | 单 DO 在途超限 | — |
| 504 | 响应头 120s 超时 | — |
| 413 | 请求体超 24 MiB | — |
| 426 | `/agent` 非 WSS 升级 | — |
| close 4401 | 票据无效 | — |
| close 4002 | 设备不匹配 | — |
| close 4000 | 被新连接替换 | — |
| close 1012 | agent 断开/重连，桥接 socket 被清 | — |

## 变更记录

| 版本 | 日期 | 变更 |
| --- | --- | --- |
| v0.1.0-draft | 2026-11-01 | 初稿：P1.2 Relay（Cloudflare edition）实现随文；帧参考 ADR-0013 |
