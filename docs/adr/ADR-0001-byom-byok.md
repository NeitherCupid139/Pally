# ADR-0001：BYOM / BYOK 两个概念分别定义，不设 BYOS

| 字段 | 值 |
| --- | --- |
| 编号 | ADR-0001 |
| 状态 | 已采纳 |
| 关联 | `PRD.md` §0-1、§2.1；`COST-MODEL.md` |

## 背景

「自带」在本项目里指两件不同的事：自己的机器、自己的模型 Key。
把两者混称为 BYOM，会让定价、责任边界和隐私承诺无法对齐：
成本归属不同、隐私承诺的维度不同，却只有一句话可以描述。

## 决策

两者**分别定义，独立表述，可任意组合**：

| 缩写 | 全称 | 含义 | 成本归属 |
| --- | --- | --- | --- |
| BYOM | Bring Your Own Machine | 用户自己的机器跑 `pally` CLI（本地设备或自托管服务器） | 用户 |
| BYOK | Bring Your Own Key | 用户自己的模型 API Key | 用户 |

- **不设 BYOS**：自托管部署（云主机/家用服务器）在运行模式上仍单列为 Self-hosted
  （`PRD.md` §2.1），但术语上属于 BYOM，不引入第三个缩写。
- 对外文案禁止用 BYOM 泛指 BYOK。
- **易混点**：BYOM 是「机器」维度，BYOK 是「Key」维度。
  「从 pi / OpenCode / Codex 导入本机已配置的模型」这类功能，**不是 BYOM**，
  叫「模型配置一键导入」，属 BYOK 口径的落地（导入的是 Key + 端点 + 模型 id）。
- 组合示例：BYOM + BYOK（全本地全自带）、Self-hosted BYOM + 平台 Key（自托管但用托管模型）。
- 跨组合的可用范围（Local / Self-hosted / Managed 与两种 Key 来源的组合）以 `PRD.md` §2.1 的运行模式表为准。

### 当前实现落点

| 概念 | 落在哪 |
| --- | --- |
| BYOK | `SecretKind::ModelApiKey`（`apps/cli/src/secret/mod.rs`，OS Keychain 服务名 `dev.pally.runtime`）；`pally model scan\|use\|show` 与 `GET /v1/model/import/scan`、`POST /v1/model/import/apply` |
| 模型配置一键导入 | `apps/cli/src/model/import.rs`：只读扫描 `~/.pi/agent/`、`~/.config/opencode/`、`~/.codex/`；`scan` 结果不含密钥（只有 `has_key`），`apply` 时才重读并直写 Keychain |
| BYOM | 由「`pally` CLI 跑在哪台主机」决定，仓库内没有对应开关；主机位置与在线时长的差异只体现在 `PRD.md` §2.1 的运行模式 |

## 备选与否决理由

| 备选 | 否决理由 |
| --- | --- |
| 设第三个缩写 BYOS（Bring Your Own Server）承载自托管部署 | 用户自己的服务器只是「自己的机器」换一台主机；单独设词会让运行模式、文案与设置项多出一个维度，而自托管在运行模式上已经单列，术语上再分一次是重复维度 |
| 用 BYOM 泛指 BYOK（一个词覆盖机器与 Key） | 两个维度的成本归属与隐私承诺无法拆开陈述，定价与责任边界对不齐 |

## 后果

- **正面**：定价与成本口径清晰；隐私承诺可按维度拆开陈述；模式维度少一个，文案与 UI 更简单。
- **负面**：「Local 与 Self-hosted 同属 BYOM」需要文案解释——两者差异在主机位置与在线时长，不在术语。
- **约束**：任何套餐描述必须同时标注这两个维度的取值与运行模式（Local / Self-hosted / Managed）。
