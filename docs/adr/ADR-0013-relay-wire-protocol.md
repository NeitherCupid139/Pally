# ADR-0013：数据面线路协议采用反向隧道帧 + 每设备一个 Durable Object

| 字段 | 值 |
| --- | --- |
| 编号 | ADR-0013 |
| 状态 | 已采纳 |
| 关联 | ADR-0004（控制面 / 数据面分层，本文细化数据面）；ADR-0010（迁移判据，帧协议是其硬约束）；`PROTOCOL.md`；`PRD.md` §6.2、§6.4 |

## 背景

数据面（Relay）需要一套确定的线路协议与断线语义。自研一版帧协议时，细节（半开连接、桥接 socket 清理、背压、重放）极易遗漏，因此帧语义的**语义来源**是已在生产验证的同域实现 [alma-relay](https://github.com/yetone/alma-relay)（MIT，桌面 CLI 主动出站 WSS 建隧道、每设备一个 Durable Object + WebSocket Hibernation），命名换成 Pally 契约词汇。

协议的权威描述落在 `docs/PROTOCOL.md`（线级协议）与 `apps/server/src/tunnel.ts`（Relay 侧实现），CLI 侧对端在 `apps/cli/src/relay_agent.rs`。

## 决策

### 1. 反向隧道帧协议

JSON text frames，二进制走 base64（字段 `b`）。

- **HTTP 隧道**：`hreq / hres / hchunk / hend / herr / hcancel`；响应头 120s 超时（超时回 504 并发 `hcancel`）；`hcancel` 支持取消在途请求（长流不占死桌面）。
- **WebSocket 桥接**：`wopen / wopened / wmsg / wclose / werr`；`wopened` 之前 relay 侧排队客户端消息；`werr` 后 relay 以 `1011` 关客户端 socket；`wclose` 的 `code` 限定 `1000..=4999`（缺省 `1000`），`reason` 截到 120 字符。
- **注册**：agent 首帧 `register`（携带连接票据 `tk1.<b64url(payload)>.<hex(hmac)>`，HMAC-SHA256、TTL 15 分钟），relay 回 `registered`；票据无效 close `4401`，设备不匹配 close `4002`。

### 2. 每设备一个 Durable Object

以 `device_id`（`dev_<hex32>`）命名（`idFromName(deviceId)`）；agent socket 与桥接 socket 都走 Hibernation API（`acceptWebSocket` + attachment），空闲不付费、DO 不落存储。

### 3. close 语义全套

- **agent 重连替换旧 socket**：先取消注册再 close 旧连接 `4000`，防止半开连接迟到的 close 事件拆掉新连接的隧道；
- **替换发生时**关闭全部旧桥接 socket `1012`，逼客户端重拨，避免客户端向新 agent 没听过的 socket id 持续发送；
- **agent 断开**：桥接 socket 关 `1012`；在途 HTTP 请求**保留**给重连后的 agent 重放（断线续传：只重放尚未发出响应头的 `hreq`，已发过 `hres` / `hchunk` 的不重放——不丢不重）。重放时重新起算 120s 响应头超时，届时仍未响应即 504；客户端自己断开则触发 `hcancel`；
- **relay 主动 close**：完成 close 握手（运行时不代答对端 close 帧）；
- **客户端断开（桥内）**：relay 向 agent 发 `wclose {code:1000}`。

### 4. 限额与流控

| 项 | 值 |
| --- | --- |
| 单请求体 | 24 MiB（留余量给 base64 膨胀与 JSON 帧，卡在 DO WebSocket 消息 32 MiB 硬上限之下；超限 413） |
| 响应头等待 | 120 s（超时 504 + `hcancel`） |
| 单 DO 在途请求 | 256（超限 503） |
| `wopened` 前排队 | 客户端消息排队待 agent 就绪（无独立字节上限，依赖 32 MiB 帧上限） |

Workers edition **不做主动停读**——平台对 DO WebSocket 消息有硬上限，限流靠 256 在途计数；**不无限缓冲**。

### 5. 寻址不落盘纪律

Relay 只按 `device_id` 路由，不理解帧内业务语义、不存任何帧内容；code、token、流量不落磁盘、不进日志（与 ADR-0004「只允许看到加密帧」同向）。

### 6. 帧体加密

客户端请求带 `x-pally-enc: a256gcm` + `x-pally-device` 时，帧内 `b` 为 `nonce(12) || ciphertext+tag`：AES-256-GCM，AAD = 请求 path，密钥由 `e2e_root = HKDF-SHA256(ikm=instance_key, salt=device_id, info="pally-e2e-v1")` 派生；Relay 只见密文。解密失败回 `herr`，不泄明文细节。

## 备选与否决理由

| 备选 | 不采纳理由 |
| --- | --- |
| 共享注册码或 HS256 JWT（撤销靠轮换 secret） | 撤销粒度必须到设备、即时生效；per-device 注册 + 短期 HMAC 票据（D1 设备表，TTL 15 分钟），数据面只验签与过期、不依赖 D1（故障隔离） |
| 路由 token = 配对码的单向派生 | 控制面已承载设备身份（`device_id` + D1 设备表），寻址直接复用 |
| 重连即全部重来（无续传） | 断线必须「不丢不重」；未完成请求按 `hreq` 帧重放（客户端事件流另有 `sync_cursors` 位置型游标） |
| ECDH → AES-256-GCM 配对码握手 | 身份锚点是我们自己的设备公钥（`PRD.md` §6.1 / D1 设备表 `device_pubkey`），不是一次性配对码；会话密钥沿用 HKDF 派生，帧体 AES-256-GCM |
| 按高/低水位主动停读的背压 | DO WebSocket 消息有平台硬上限，主动停读在本 edition 无收益；用 24 MiB 帧体上限 + 256 在途计数限流 |
| 自研一版帧协议与 close 语义 | 半开连接、桥接清理、重放、限额等细节极易漏；采用已验证的同域语义，把设计风险压到最低 |

## 后果

- **正面**：帧格式、close 语义、限额参数都有可对照的实现与成文协议（`PROTOCOL.md` + `tunnel.ts`）；DO Free plan 的成本可行性有据（Hibernation + 不落存储）。
- **负面**：帧语义以本文与 `PROTOCOL.md` 为准，不追参考实现的后续演进（其 Node/CF 双 edition 与我们单 edition 不完全同步）；两处（Relay 侧 TS、agent 侧 Rust）必须手工保持同语义。
- **约束**：帧协议改动须先改本文与 `PROTOCOL.md`；实现放 `apps/server`（数据面 worker）与 `apps/cli`（agent 出站端，`relay_agent.rs`），控制面（D1 设备表 / 票据 / 心跳）不感知帧语义。改主意走新 ADR 并标注取代关系。
