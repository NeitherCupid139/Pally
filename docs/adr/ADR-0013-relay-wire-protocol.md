# ADR-0013：数据面线路协议采用反向隧道帧 + 每设备一个 Durable Object

| 字段 | 值 |
| --- | --- |
| 文档编号 | ADR-0013 |
| 版本 | v0.1.0-draft |
| 状态 | 草案（已采纳） |
| 日期 | 2026-11-01 |
| 关联 | `ADR-0004`（分层结论，本文细化其数据面）；`PRD.md` §6.2、§6.4；`ROADMAP.md` P1.2、P1.3 |

## 背景

P1.2 数据面（Relay）动工前需要先定线路协议。自研一版帧协议与断线语义，细节（半开连接、桥接 socket 清理、背压）极易遗漏。经调研，[alma-relay](https://github.com/yetone/alma-relay)（MIT）与 Pally 数据面是同一问题域、同一架构：桌面 CLI 主动出站 WSS 建隧道，手机经 Relay 转发访问；其 [PROTOCOL.md](https://github.com/yetone/alma-relay/blob/main/docs/PROTOCOL.md) 与 [Cloudflare Durable Objects 实现](https://github.com/yetone/alma-relay/blob/main/cloudflare/worker.mjs) 已在生产验证，且其 Cloudflare edition 用 SQLite-backed DO + WebSocket Hibernation 跑在 Free plan 上，空闲配对近乎零成本——正面回应了 ROADMAP 对 P1「单用户成本未验证」的风险标记。

## 决策

### 采纳（来自 alma-relay，语义照抄，命名换成 Pally 契约词汇）

1. **反向隧道帧协议**（JSON text frames，二进制走 base64）：
   - HTTP 隧道：`hreq / hres / hchunk / hend / herr / hcancel`；响应头 120s 超时；`hcancel` 支持取消在途请求（长流不占死桌面）。
   - WebSocket 桥接：`wopen / wopened / wmsg / wclose / werr`；`wopened` 之前 relay 侧排队（4 MiB 上限，超限关 `1009`）。
2. **每设备一个 Durable Object**，以设备标识哈希命名；agent socket 与桥接 socket 都走 Hibernation API，空闲不付费、不落存储。
3. **close 语义全套**（自研最易漏的部分）：
   - agent 重连替换旧 socket：先取消注册再 close `4000`，防止半开连接迟到的 close 事件拆掉新连接的隧道；
   - 替换发生时关闭全部旧桥接 socket `1012`，逼手机重拨，避免手机向新 agent 没听过的 socket id 持续发送；
   - agent 断开：在途 HTTP 请求全部 502，桥接 socket 关 `1012`；
   - relay 主动完成 close 握手（运行时不代答对端 close 帧）。
4. **背压（流控）**：消费方积压到高水位（alma 用 8 MiB）停读发方 socket，靠 TCP 反压；降到低水位（1 MiB）恢复；停滞超时掐断。**不无限缓冲**。
5. **寻址不落盘纪律**：Relay 只存设备标识的单向哈希；code、token、流量不落磁盘、不进日志。吸收进本文作为 Relay 实现约束（与 ADR-0004「只允许看到加密帧」同向）。

### 不采纳（沿用 Pally 已有设计）

| alma-relay 方案 | Pally 方案 | 理由 |
| --- | --- | --- |
| 共享注册码或 HS256 JWT（撤销靠轮换 secret） | per-device 注册 + 短期 HMAC 票据（ADR-0004 / P1.1，已实现并冒烟） | 撤销粒度到设备、即时生效，不需要轮换全局 secret |
| 路由 token = 配对码的单向派生 | 设备 `device_id` + D1 设备表寻址 | P1.1 控制面已承载设备身份，寻址复用 |
| 重连即全部重来（无续传） | `last_acked_seq` 按序续传（P1.3 / NFR-REL-1） | Pally 要求断线「不丢不重」；alma 的重连替换语义仅作续传失败的兜底 |
| ECDH → AES-256-GCM 配对码握手 | 设备公钥体系（PRD §6.1 / P1.1 余项） | 身份锚点是我们自己的设备公钥，不是一次性配对码；会话密钥协商沿用其前向保密思路，实现后续 ADR/文档补充 |

## 后果

- **正面**：P1.2 的协议设计风险消掉大半——帧格式、close 语义、背压参数均有生产验证的参考实现；DO Free plan 成本可行性有实据；P1.2 剩余工作集中在 E2E 密钥协商与 CLI 侧 agent 实现。
- **负面**：引入一个外部参考实现作为协议上游，其演进（Node/CF 双 edition）与我们单 edition 不完全同步；帧语义以本文为准，不追其后续变更。
- **约束**：帧协议改动须更新本文；实现放 `apps/server`（数据面 worker）与 `apps/cli`（agent 出站端），控制面（P1.1 D1）不感知帧语义。

## 变更记录

| 版本 | 日期 | 变更 |
| --- | --- | --- |
| v0.1.0-draft | 2026-11-01 | 初稿：调研 alma-relay 后定数据面线路协议——采纳反向隧道帧、DO-per-device、close 语义、背压、不落盘纪律；认证与续传沿用自有设计 |
