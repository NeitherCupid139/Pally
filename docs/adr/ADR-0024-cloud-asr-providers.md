# ADR-0024：语音识别使用用户自带密钥的云端 Providers

| 字段 | 值 |
| --- | --- |
| 文档编号 | ADR-0024 |
| 状态 | 已采纳 |
| 负责 | 语音识别服务选择、Key 存储、音频传输及流式/整段转写能力 |
| 不负责 | 麦克风录制 UI 与平台采集实现、模型 Provider 的一般配置流程 |
| 上游 | BYOK 原则（ADR-0001）；`AGENT_RUNTIME.md` §6.6 |
| 下游 | `apps/cli/src/asr/`、`apps/desktop/src/asr.rs`、`API_SPEC.md` `/v1/asr/*`、设置页 |

## 背景

本地 SenseVoice 方案需要额外的 239 MB 模型和 sherpa-onnx 静态依赖，成为全仓唯一的 C 依赖，并增加构建下载负担。用户希望在设置中选择多家云端识别服务、自行提供 API Key，并在说话时看到流式转写。

## 决策

### Provider 与能力

Provider 清单由 CLI 的编译期目录维护；配置可运行时更新，当前选择写入 `[asr]`。文件转写与流式能力如下：

| Provider | 文件转写 | 流式 | 默认模型/说明 |
| --- | :-: | :-: | --- |
| OpenAI | 是 | 是 | `gpt-4o-mini-transcribe`，Realtime 风格 |
| SenseAudio（商汤） | 是 | 是 | `senseaudio-asr-lite-1.5-260319`，Realtime 风格 |
| Deepgram | 是 | 是 | `nova-3`；Flux 流式模型以英语为主 |
| 火山引擎（豆包） | 是 | 是 | `bigmodel`，需额外 App ID |
| 阿里 Qwen ASR | 是 | 否 | `qwen3-asr-flash`，DashScope compatible-mode |
| Google Gemini | 是 | 否 | `gemini-flash-latest`，generateContent + inline data |
| Groq、Fireworks、Mistral、ElevenLabs、OpenRouter | 是 | 否 | 使用各家配置的模型，适配相应 API 形状 |

### 密钥与音频隐私

- Provider API Key 只写入 OS Keychain 的 `asr-api-key:<provider>` 条目；不写配置文件或日志。UI 只允许设置和清除，不回读或回显密钥。
- 音频只在内存中发给当前选定的 Provider，不落盘、不写入日志；失败时如实报错，不自动重试，也不悄悄切换服务。
- 火山 App ID 不属于秘密，可随 Provider 配置显示。

### 适配与传输

不引入各家 SDK。文件转写把 16 kHz 单声道 f32 音频在内存中编码成 WAV。OpenAI、SenseAudio、Deepgram、Groq、Fireworks、Mistral 与 OpenRouter 的文件转写共用 OpenAI 兼容 multipart 适配器；Gemini、Qwen、火山与 ElevenLabs 各用小型单点适配器。

流式实现采用三个协议族：OpenAI Realtime 风格（OpenAI 与 SenseAudio 共用适配器）、Deepgram Flux，以及火山 v3 sauc。WebSocket 传输复用现有 `tokio-tungstenite`；壳侧不实现 WS 客户端，而通过 loopback HTTP 分片传送录音，由 CLI 转发到 Provider。

### 会话与降级

- `POST /v1/asr/session` 开始会话，`/append` 接收样本，`/finish` 返回最终文本；单麦克风同时只运行一路，新会话会清理孤儿会话。
- 开始录音时查询所选 Provider 能力。支持流式时边录边转写；不支持则继续录音、结束时进行整段转写。流式中断时也降级到整段转写，避免丢失录音。
- ASR 端点为 NativeOnly；音频采集由宿主完成，NSH 模块没有麦克风 API。

### 移除本地模型

删除 sherpa-onnx、SenseVoice 模型下载/删除流程及原安装状态机。`GET /v1/asr/status` 返回 Provider、目录和密钥是否已配置；`/v1/asr/transcribe` 保留输入输出形状，未配置时返回 `asr_not_configured`，不再返回 `asr_model_missing`。这些旧端点未随正式版本发布，因此直接替换。

## 备选方案

| 方案 | 不采用的原因 |
| --- | --- |
| 保留本地 SenseVoice 作为可选项 | 仍需维护 C 依赖、模型下载和第二套推理路径；离线能力收益不符合当前选择 |
| 为每家 Provider 引入官方 SDK | 依赖与版本面远大于单个 HTTP/WS 适配器的需要 |
| 只实现一家 Provider 的流式识别 | 不满足用户要求的多家选择，也覆盖不了主要中文场景 |

## 后果

- 构建不再下载 sherpa-onnx 预编译库或默认下载大模型；本地 C 依赖例外移除。
- 识别依赖所选云服务可用性和配额；离线或 Provider 故障时如实失败，没有本地模型兜底。
- Provider 的模型名称可能随上游变化，配置中的 model 字段可覆盖默认值。
- 当前桌面录音接线已定义；iOS 麦克风接入需单独完成与验收。
