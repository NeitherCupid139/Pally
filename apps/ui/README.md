# apps/ui —— 桌面 UI 壳（MyGo）

> 生产桌面壳由 [MyGo](https://mygo.run/) 的原生 `ui` 包绘制；业务经 `pally/cli/app`
> 在同进程调用（ADR-0051）。

## 是什么

- **单窗口三栏**：会话侧栏、消息与线程、Agent 协作面板。
- **状态与动作分离**：`model.go` 持有信号与后台动作，`workspace.go` 只绘制控件。
- **同进程业务**：只调用 `pally/cli/app` 的公开 DTO 与动作；不导入业务内部包，不判定风险。
- **Slack 双身份**：PKCE 授权的用户 token（含轮换）读写会话，Bot Socket Mode 接实时事件；凭据分存 OS Keychain。
- **能力入口**：会话、线程回复、消息搜索；选中的消息可作为任务输入。
- **审批闭环**：R1 也需确认；批准或拒绝回写来源 Slack 线程（ADR-0052）。
- **无回环 API**：桌面路径不读 `ipc.json`；终端 CLI 仍走 `/api/*`。

## 跑起来

```bash
# 仓库根：编译并启动单二进制
go tool run desktop

# 本目录
go tool mygo dev
go tool mygo build        # 打包应用与 dmg
```

首次打开在侧栏填写 Slack Client ID，点击「浏览器授权 (PKCE)」；Slack 应用需启用 PKCE
并登记 `http://127.0.0.1:63141/slack/callback`。实时事件另填 Bot token（`xoxb-…`）与
App token（`xapp-…`）。手填 `xoxp-…` 仍可用，但 scope 未知。无 `PALLY_MODEL` 时走离线 provider。

| 环境变量 | 含义 | 默认 |
| --- | --- | --- |
| `PALLY_DATA_DIR` | 业务数据目录 | `~/.pally` |
| `PALLY_MODEL` | 模型 ID | 离线 provider |
| `PALLY_OFFLINE` | `1` = 强制离线 provider | 关闭 |
| `PALLY_SLACK_REDIRECT_URL` | PKCE 回调地址 | `http://127.0.0.1:63141/slack/callback` |

## 验证

```bash
go build ./...
```

视觉验收由人完成；仓库不做自动截图门禁。

## 目录

| 路径 | 内容 |
| --- | --- |
| `main.go` | MyGo 入口：打开业务门面、建窗口 |
| `model.go` | 界面信号与后台动作；只调用门面 |
| `workspace.go` | 三栏视图与样式 |
| `mygo.json` | 应用名、标识与版本 |
