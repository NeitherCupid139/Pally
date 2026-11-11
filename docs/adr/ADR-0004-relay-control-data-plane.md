# ADR-0004：中继控制面与数据面分层，数据面可替换

| 字段 | 值 |
| --- | --- |
| 编号 | ADR-0004 |
| 状态 | 已采纳 |
| 关联 | `PRD.md` §0-4、§6；`ARCHITECTURE.md` §5；ADR-0010（迁 Rust 判据）、ADR-0013（线路协议） |

## 背景

跨端访问需要中继，但中继承接的是**全量流量**：成本与延迟敏感，且不能成为数据泄露点。
如果把身份、授权、转发、存储揉在一个服务里，未来换实现等于重写。

## 决策

拆成两层，接口稳定、实现可替换：

| 层 | 职责 | 明确不做 |
| --- | --- | --- |
| 控制面 | 账户/设备注册、设备公钥、心跳、临时连接票据、发现协商、配额风控 | 不存模型 Key、不默认存会话内容 |
| 数据面 | 出站长连接、加密帧转发、限额与背压、短期凭证与撤销 | 不解析业务语义、不做任务状态存储 |

### 当前落地

| 项 | 落点 |
| --- | --- |
| 控制面 | `apps/server/src/index.ts`（HonoJS + D1）：`/v1/health`、`/v1/device/{register,list,revoke,heartbeat,pubkey}`、`/v1/auth/ticket`；D1 表 `devices`、`kv`（`apps/server/schema.sql`），只存 `secret_hash` |
| 本地最小控制面 | `apps/cli/src/device/`（`pally device …` + `POST /v1/auth/ticket`），与 server 契约同形；Relay / server 全不可用时 CLI 本地闭环不降级 |
| 数据面 | `apps/server/src/tunnel.ts`：每设备一个 Durable Object，WebSocket Hibernation，帧 `hreq`/`hres`/`hchunk`/`hend`/`herr`/`hcancel` 与 `wopen`/`wopened`/`wmsg`/`wclose`/`werr`；不落盘、不理解帧内业务语义 |
| 出站端 | `apps/cli/src/relay_agent.rs`：`pally serve --relay <url>` 主动出站 WSS 注册，把远端请求转进本进程的 loopback IPC；退避重连走 `reconnect.rs` |
| 限额 | 响应头超时 120s、请求体上限 24 MiB、单 DO 在途请求 256（超限 503）；Workers edition 不做主动停读 |
| 客户端回退 | `apps/desktop/src/ipc.rs` 与 `apps/mobile/Pally/IPCClient.swift`：本机 loopback 不可达时按 `relay` 配置走 `/c/<agent_device_id>/…` |

- Agent **主动出站**建连。当前只有 Relay 这一条隧道路径；直连/打洞尚未实现，
  仅有 `pally relay nat`（STUN Binding）给出的 NAT 映射分类，两端真实互连成功率未实测（`ROADMAP.md` P3.3）。
- 本地 API 只监听 **loopback**（`127.0.0.1`，由 `config.validate()` 强制）；以 `/` 开头的 UDS 路径额外起 0600 socket 并转发到 loopback TCP（`API_SPEC.md` §2）。
- 连接恢复按 `last_acked_seq` 续传（`sync_cursors` 表，游标只前进）；**任务状态不以 Relay 为唯一存储**，本地 SQLite 才是权威。
- 数据面实现为 Cloudflare Durable Objects；是否迁往 Rust 由 ADR-0010 的判据（成本与运维负担，延迟不是判据）决定。

## 备选与否决理由

| 方案 | 否决原因 |
| --- | --- |
| 身份、授权、转发、存储放在同一个服务里 | 换任一实现等于整体重写；且转发服务一旦持有身份与存储，就成为集中式数据泄露点 |
| 数据面与业务语义耦合（转发时解析任务/会话内容） | 中继会看到业务内容，破坏「Relay 只允许看到加密帧」的约束 |
| 依赖 Relay 作为任务状态的唯一存储 | Relay 失效即任务不可恢复，与本地优先冲突 |

## 后果

- **正面**：Relay 可被替换而不影响控制面语义；Relay 失效时本地仍可恢复。
- **负面**：两层之间需要票据与协议版本协商，实现复杂度高于单服务。
- **约束**：Relay 只允许看到加密帧（帧体端到端加密在 `apps/cli/src/e2e.rs`）。
