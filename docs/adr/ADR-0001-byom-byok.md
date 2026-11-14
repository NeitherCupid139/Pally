# ADR-0001：分别定义 BYOM 与 BYOK，不引入 BYOS

| 字段 | 值 |
| --- | --- |
| 文档编号 | ADR-0001 |
| 状态 | 已采纳 |
| 负责 | BYOM、BYOK 与 Self-hosted 的术语边界及对外表述 |
| 不负责 | 套餐定价、部署细节与模型配置导入流程 |
| 上游 | `PRD.md` §0、§2.1 |
| 下游 | `COST-MODEL.md`、产品文案、设置项与方案说明 |

## 背景

“自带”可能指用户自己的机器，也可能指用户自己的模型 API Key。两者涉及不同的成本归属、隐私承诺和责任边界；将它们都称为 BYOM，会让产品文案无法说明用户究竟自备了什么。

## 决策

BYOM 与 BYOK 是两个独立维度，可以分别组合使用：

| 术语 | 全称 | 含义 | 成本归属 |
| --- | --- | --- | --- |
| BYOM | Bring Your Own Machine | `pally` CLI 运行在用户自己的机器上，包括本地设备或自托管服务器 | 用户 |
| BYOK | Bring Your Own Key | 模型调用使用用户自己的 API Key | 用户 |

- 不新增 BYOS（Bring Your Own Server）。自托管部署仍是独立运行模式，但从术语上属于 BYOM；不再为主机位置重复造一个缩写。
- 对外不得用 BYOM 泛指 BYOK。描述方案时分别说清运行模式（Local / Self-hosted / Managed）和 Key 来源。
- 从 pi、OpenCode、Codex 等本机配置导入模型，不属于 BYOM；应称为“模型配置导入”，其内容属于 BYOK 维度（Key、端点和模型 ID）。
- Local、自托管与托管模式如何组合 Key 来源，以 `PRD.md` §2.1 的运行模式表为准。

### 当前落点

| 概念 | 实现位置 |
| --- | --- |
| BYOK | `SecretKind::ModelApiKey` 存入 OS Keychain；模型扫描、选择与查看由 `pally model` 和 `/v1/model/import/*` 提供 |
| 配置导入 | `apps/cli/src/model/import.rs` 只读扫描 `~/.pi/agent/`、`~/.config/opencode/`、`~/.codex/`；扫描结果不含密钥，应用时才重读并写入 Keychain |
| BYOM | 由 `pally` CLI 实际运行在哪台主机决定；仓库没有单独的 BYOM 开关 |

## 备选方案

| 方案 | 不采用的原因 |
| --- | --- |
| 另设 BYOS | 自托管服务器只是用户机器的一种运行方式，另设缩写会重复已有维度 |
| 用 BYOM 同时表示机器与 Key | 两者的成本与隐私边界不同，无法清楚描述用户承担的责任 |

## 后果

- 定价、隐私说明与配置界面可分别表达机器位置和 Key 来源。
- 文案需要解释 Local 与 Self-hosted 都属于 BYOM，但主机位置和在线时长不同。
- 套餐与运行模式说明必须列出这两个维度，不得用单一缩写掩盖差异。
