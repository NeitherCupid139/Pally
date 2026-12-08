# apps/ui —— 桌面 UI 壳（MyGo）

> 生产桌面壳由 [MyGo](https://mygo.run/) 的原生 `ui` 包绘制；业务经 `pally/cli/app`
> 在同进程调用（ADR-0051）。TSX 与 NSGo 源码在迁移期保留，不进生产包。

## 是什么

- **单窗口三栏**：会话侧栏、消息与线程、Agent 协作面板。
- **状态与动作分离**：`model.go` 持有信号与后台动作，`workspace.go` 只绘制控件。
- **同进程业务**：只调用 `pally/cli/app` 的公开 DTO 与动作；不导入业务内部包，不判定风险。
- **Slack 双身份**：`xoxp` 用户 token 读写会话，Bot Socket Mode 接实时事件；凭据分存 OS Keychain。
- **无回环 API**：桌面路径不读 `ipc.json`，不经过宿主桥；终端 CLI 仍走 `/api/*`。

## 跑起来

```bash
# 仓库根：编译并启动单二进制
go tool run desktop

# 本目录
go tool mygo dev
go tool mygo build        # 打包应用与 dmg
```

首次打开在侧栏填写用户 token（`xoxp-…`）；实时事件另填 Bot token（`xoxb-…`）与
App token（`xapp-…`）。无 `PALLY_MODEL` 时默认走离线确定性 provider。

| 环境变量 | 含义 | 默认 |
| --- | --- | --- |
| `PALLY_DATA_DIR` | 业务数据目录 | `~/.pally` |
| `PALLY_MODEL` | 模型 ID | 离线 provider |
| `PALLY_OFFLINE` | `1` = 强制离线 provider | 关闭 |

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
| `PallyApp.tsx`、`shared/`、`stubs/`、`shims.d.ts`、`nsgo.yaml` | 迁移期保留的 TSX / NSGo 源码，不进生产包 |
