# TESTING — 测试与验收

| 字段 | 值 |
| --- | --- |
| 文档编号 | PALLY-TESTING |
| 状态 | 生效 |
| 负责 | 测试分层、关键用例、静态门禁、人工验收边界 |
| 不负责 | 需求（`PRD.md`）；结构（`ARCHITECTURE.md`） |
| 上游 | `PRD.md`；`AGENT_RUNTIME.md` |
| 下游 | `ACCEPTANCE-RUNBOOK.md` |

## 1. 分层

| 层 | 内容 | 门禁 |
| --- | --- | --- |
| 静态 | `go tool mygo vet .` 信号与元素误用 | 提交前必跑 |
| 无窗口视图 | `ui.NewTester` 渲染与未跟踪信号读 | `CGO_ENABLED=0 go test ./...` |
| 本机 Agent 冒烟 | opencode / pi-acp 握手与一轮对话 | 人工触发（依赖本机安装） |
| 人工验收 | 窗口观感、流式滚动、真机 | `ACCEPTANCE-RUNBOOK.md` |

## 2. 提交前

```bash
cd apps/ui && go tool mygo vet . && CGO_ENABLED=0 go test ./...
```

## 3. 不自动化项

窗口视觉、流式滚动手感、Agent 侧工具执行结果靠人工看；自动化只覆盖逻辑层。
