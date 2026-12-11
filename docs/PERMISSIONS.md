# PERMISSIONS — 权限边界

| 字段 | 值 |
| --- | --- |
| 文档编号 | PALLY-PERMISSIONS |
| 状态 | 生效 |
| 负责 | Pally 与本机 Agent 之间的权限分界、ACP 权限回调口径 |
| 不负责 | Agent 内部策略规则（归各 Agent 自有配置） |
| 上游 | `PRD.md`；ADR-0048 |
| 下游 | `AGENT_RUNTIME.md` §4 |

## 1. 分界

策略判定、准入与审批只在外部 Agent 内完成。Pally 不持有风险等级、不做二次裁决（ADR-0048）。

## 2. ACP 回调口径

| 请求 | Pally 行为 |
| --- | --- |
| 权限请求 | 选项含允许项则选首个 `allow_once`/`allow_always`，否则取消本轮 |
| 文件读/写 | 拒绝并报错，不代执行 |
| 终端创建/输出/释放/等待/终止 | 拒绝并报错，不代执行 |
| 结构化提问 | 拒绝（decline） |

## 3. 密钥与正文

模型 Key 与会话正文只落在 Agent 自有存储；Pally 不读、不存、不转发。
