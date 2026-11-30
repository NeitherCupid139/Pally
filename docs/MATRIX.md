# MATRIX — 跨端验收矩阵

| 字段 | 值 |
| --- | --- |
| 文档编号 | PALLY-MATRIX |
| 状态 | 生效 |
| 负责 | 各端对当前交付面的支持结论 |
| 不负责 | 逐端选型（`TECH_STACK.md`）、人工执行步骤（`ACCEPTANCE-RUNBOOK.md`） |
| 上游 | `PRD.md`、`ARCHITECTURE.md` |
| 下游 | `docs/ACCEPTANCE-RUNBOOK.md` |

---

## 1. 当前结论

| 交付面 | 桌面（macOS / Windows / Linux） | 移动（iOS / Android） | Web |
| --- | --- | --- | --- |
| Go 后端 / 终端 CLI | 支持 | 支持（同进程后端不依赖 UI） | 不支持 |
| 生产 UI 宿主 | macOS 可构建运行；Windows / Linux 目标待真机验收 | 目标模板存在，真机待验收 | 目标模板存在，未接入生产 |
| 策略 / 审批 / 审计 | 支持（后端统一） | 支持（桥转发） | 不支持 |
| 设备配对 / 原生安全 | 宿主原生界面 | 宿主原生界面 | 不支持 |
| Relay 回退 | 支持 | 支持 | 不支持 |

NSGo 宿主 `apps/host` 的构建目标含 `macos_arm64` / `windows_x64` / `ios_simulator` / `android_arm64` / `web`；除 macOS 外均需按验收手册在目标设备实测，不把“能编译”写成“已通过”。

---

## 2. 验证入口

```bash
cd apps/backend && go test ./...
cd ../host && go build ./... && go tool nsgo check .
```

真机、签名、通知与权限弹窗按 `docs/ACCEPTANCE-RUNBOOK.md` 人工执行。
