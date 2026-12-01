# apps/ui —— 桌面 UI 壳

> 生产 UI 从 NSGo 迁到 NSGo 的 UI 壳（ADR-0003、ADR-0049、ADR-0050）。
> TSX 源来自 `apps/gallery` 的 NSGo 复刻；真源在 `shared/ui`，切换完成后以这里为准。

## 是什么

- **Go UI 壳**：`main.go` 用 `github.com/nsgo-dev/nsgo` 跑 TSX 应用，并注册 `PallyBridge` 原生组件。
- **真桥**：`PallyBridge` 读 `<data_dir>/ipc.json`（只接受 loopback），每 2 秒轮询一次轻量 cursor，状态变化时重建快照，把 JSON 字符串
  `emit("snapshot", …)` 给 TSX；`ref.command` 转发建任务 / 取消 / 审批决定 / 对话到本地 CLI。
  TSX 模块自己**不读** `ipc.json`、**不直连** loopback——与 ARCHITECTURE §2.3 的宿主桥分工一致。
- **不连 mock**：`PallyApp.tsx` 不激活 `activateUiMockBridge`，数据全部来自真桥。

## 跑起来

```bash
# 从仓库根目录一条命令：自动拉起本地 CLI + UI，退出时一起关闭
nsgo run desktop

# 或者分开跑：先起本地 CLI（离线模式，无需 Key）
cd apps/cli && PALLY_OFFLINE=1 go run .

# 另开终端跑 UI 壳
cd apps/ui && go run .

# 可选：无头截图验证渲染
PALLY_CAPTURE=/tmp/shot.png go run .
```

| 环境变量 | 含义 | 默认 |
| --- | --- | --- |
| `PALLY_DATA_DIR` | CLI 数据目录（读 `ipc.json`） | `~/.pally-go` |
| `PALLY_DEBUG` | `1` = 打印快照推送日志 | 关闭 |
| `PALLY_CAPTURE` | 截图输出路径（2 秒后抓一帧） | 不抓 |

## 验证

```bash
go build ./...          # 宿主编译
go tool nsgo check .    # TSX 类型检查（0 错误）
```

## 当前覆盖与缺口

- 已覆盖（映射到后端现有端点）：任务列表/审批的**读**、任务详情（task + events）、
  建任务 / 取消 / 恢复（run）/ 审批决定 / 对话的**写**、`openExternal`；
  **Soul 读写**（`/api/soul`）、**用量日报**（`/api/usage/daily`，支持 `bot` 过滤）、
  **策略状态与模式**（`/api/settings/policy`，`policy.status` / `policy.mode` /
  `usage.summary` 三个 settings op）。
- 新增映射：**记忆管理**（`memory.list/create/update/delete`、`agent.register`）、
  **定时任务**（`schedules.list/save/delete/toggle`）、**通知偏好**
  （`notifications.settings` / `.save`）、**状态探测**（`browser.status` / `desktop.status`）。
- 新增映射：**对话 feed**（`chatSend` 调 `/api/chat/send`，快照带 `chat` 段）、
  **助理工作区**（`agent.workspace.get` / `.set`）。
- 新增映射：**技能**（`skills.list/save/remove/toggle`）、**MCP 配置**
  （`mcp.list/save/remove`）、**对话删除**、**工作区文件清单**、**本地自检**、
  **模型档案**（`modelProfiles`）、**助理群组与协作事件**（`collaboration.*` 主链路，
  含上下文预览）。
- 新增映射：**模型导入**（`modelImportScan` / `modelImportApply`）。
- 新增映射：**本机连接器**（`connectorConnect` / `connectorDisconnect`，快照带 `connectors` 段）。
- 新增映射：**演示录制**（`teachStart` / `teachStop`）、**账户会话**
  （`accountLogin` / `accountLogout` / `accountLoginCancel`，快照带 `account` 段；
  登录走浏览器交接 + 回环回调）。
- 新增映射：**联邦读面**（`fedMarkRead`；快照带 `federation_peers` / `federation_inbox`）、
  **主动建议**（`suggestDecide`；快照带 `suggestions`）、**工作面板资源**（快照 `resources` 段）、
  **产物清单**（快照 `deliverables` 段）、**Apple 连接器数据**
  （快照 `mail` / `reminders` / `calendar` 段）、**通知 feed**。
- 新增映射：**IM 收发**（`im.status/chats/messages/connect/disconnect/send/bind/scan.*`；
  六个平台全部接通：连接、收发、监听与自动回复）。
- 已如实降级：计费、设备配对弹窗等原生专用命令
  **回契约里的错误事件**（不挂起 UI）；这些能力由平台原生界面承担。
  IM 六平台的连接、扫码、收发与监听已接真 CLI。
- 后端补齐对应端点后，把这些 `emitUnported` 分支换成真实调用即可。
- NSGo 0.4.0 与 NSGo 0.7.0 的 API 差异由 `shims.d.ts`（类型垫片）与少量调用点 `as any` 吸收；
  垫片只补类型，不发明运行时行为。

## 目录

| 路径 | 内容 |
| --- | --- |
| `main.go` | NSGo 宿主 + `PallyBridge` 真桥 |
| `shims.d.ts` | NSGo→NSGo 的类型垫片（`ViewRef`、`WheelEvent`、`currentWindow` 等） |
| `PallyApp.tsx` | 生产入口（挂 `AppView`，不激活 mock） |
| `shared/` | 从 `apps/gallery` 复制的 NSGo 版 TSX 源 |
| `stubs/` | NSGo 缺失 API 的运行时垫片（i18n、Speech、compat） |
