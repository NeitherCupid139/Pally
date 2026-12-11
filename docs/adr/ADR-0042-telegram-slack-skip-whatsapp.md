# ADR-0042：通讯接入 Telegram 与 Slack，WhatsApp 暂不接入

| 字段 | 值 |
| --- | --- |
| 文档编号 | ADR-0042 |
| 状态 | 已采纳 |
| 负责 | 新增 IM 通道的接入取舍（Telegram / Slack 的收发语义与凭据形态）、群聊自动回复的触发口径、WhatsApp 的暂缓判定 |
| 不负责 | 各平台协议实现细节与凭据落盘形态、绑定模型与自动回复管线（ADR-0041 原样适用）、宿主桥传输 |
| 上游 | ADR-0041；`PRD.md` §4 |
| 下游 | `API_SPEC.md` §5（`im.*`）；`ACCEPTANCE-RUNBOOK.md` §6 |

## 背景

ADR-0041 定下了「通道绑定当前助理、来信自动回复」的模型。人工指示（2026-11-15）继续接入 Telegram、WhatsApp、Slack。三者都没有扫码设备码流程，且收消息入口形态各不相同。

## 决策

1. **Telegram 全接入**：Bot API 长轮询收、sendMessage 发；凭据只有一枚 Bot Token，机器人身份由 `getMe` 解析回填（用户只填 token）。群聊触发口径 = 实体 mention 命中 bot username（对齐钉钉的「只在被 @ 时推送」平台语义），单聊必回。发送超 Telegram 单条上限时分条发送。
2. **Slack 全接入**：Socket Mode（WSS）收——不需要公网 webhook，与本地 CLI 的监听形态契合；凭据两枚（bot token + app-level token），打包存单一凭据条目。触发口径 = DM（message.im）必回、频道 `app_mention` 才回。连接需要用户在 Slack 建 App（开 Socket Mode + 订阅两类事件），面板说明如实给步骤。
3. **WhatsApp 暂不接入**：官方 Cloud API 是 webhook 推送、需要公网 HTTPS 入口与 Meta 企业认证，而本地 CLI 只监听 loopback（架构铁律），接不了；面板如实标注原因，不做假按钮。后续路径 = 经中转收 webhook 转发给 CLI，另起 ADR。
4. **触发口径总原则**：群聊 / 频道只在明确指向机器人（@ 提及 / 平台推送语义）时自动回复；单聊（私信 / DM）必回。避免机器人在群里刷屏。

## 备选方案

- **WhatsApp 走非官方协议桥**（whatsapp-web.js / Baileys 类）：需要第三方 Node / 浏览器运行时（违背技术栈约束）且有封号风险——否。
- **Slack 用 Events API 公网 webhook**：同 WhatsApp 的公网入口问题；Socket Mode 专为本地长驻进程设计——否。

## 后果

- 通讯覆盖五个通道（飞书 / 钉钉 / 微信 / Telegram / Slack），绑定 / 自动回复 / 徽标行为一致（ADR-0041）。
- Telegram / Slack 没有扫码一键创建：连接只走手填 token 表单（面板的连接按钮按通道能力分流）。
- WhatsApp 面板标注暂未接入；等中转具备 webhook 转发能力后再评估。
