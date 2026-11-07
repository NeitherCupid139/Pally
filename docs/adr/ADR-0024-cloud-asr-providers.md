# ADR-0024：语音识别走云端多 Provider（用户自带 Key），本地 SenseVoice 移除

| 字段 | 值 |
| --- | --- |
| 编号 | ADR-0024 |
| 状态 | 已采纳 |
| 关联 | `apps/cli/src/asr/`（mod / providers / realtime / wav）；`apps/cli/src/api/server.rs`（`/v1/asr/*`）；`apps/desktop/src/asr.rs`（录音采集）与 `bridge.rs`（voiceStart/voiceStop）；`shared/ui/src/components/Settings.tsx`（语音识别段）；`AGENT_RUNTIME.md` §6.6 |

## 背景

语音识别先做过一版**本地** SenseVoice（sherpa-onnx 绑定 + 239MB 模型下载），发布前被推翻：

1. **全仓唯一的 C 依赖例外**。sherpa-onnx 默认 static feature 链接预编译 onnxruntime 静态库，
   构建期从 GitHub 拉库——破坏「全仓无 C 依赖」的构建口径，弱网下构建也不稳定。
2. **239MB 模型下载是一次性大成本**，换取的识别质量未必优于用户已有的云服务订阅。
3. **产品形态早已是云优先**：模型本身走 BYOK（ADR-0001），天气 / 地图 / 行情都是 CLI 直连
   免 Key 上游。语音识别没有理由是唯一的本地推理重依赖。

用户拍板：改为**多家云端 provider、用户在设置里自己配 API Key**，且要**流式**（边说边出字）。

## 决策

### D1 11 家 provider，两类能力位

| provider | 文件转写 | 流式 | 默认模型 | 备注 |
| --- | :-: | :-: | --- | --- |
| OpenAI | ✓ | ✓ | `gpt-4o-mini-transcribe` | Realtime 风格 |
| SenseAudio（商汤） | ✓ | ✓ | `senseaudio-asr-lite-1.5-260319` | Realtime 风格 |
| Deepgram | ✓ | ✓ | `nova-3`（流式 Flux 为 EN 系模型） | |
| 火山引擎（豆包） | ✓ | ✓ | `bigmodel` | 需要额外 App ID |
| 阿里 Qwen ASR | ✓ | – | `qwen3-asr-flash` | DashScope compatible-mode |
| Google Gemini | ✓ | – | `gemini-flash-latest` | generateContent + inline_data |
| Groq / Fireworks / Mistral / ElevenLabs / OpenRouter | ✓ | – | 各家文档模型 | OpenAI 兼容 multipart |

provider 目录是编译期常量表（`asr/providers.rs`）；设置页的 catalog 顺序即表顺序。
当前活跃 provider 写 config.toml `[asr]` 段（provider / model / app_id），运行时覆盖免重启生效。

### D2 Key 与隐私口径（与密钥同款）

- API Key 只进 OS Keychain 具名条目 **`asr-api-key:<provider>`**，不进 config.toml、不进日志；
  界面只写不读（不回显）。
- 音频只在内存转发给**所选** provider：不落盘、不进日志；失败如实报错，不重试、不静默换 provider。
- 火山的 App ID 是公开值，可与配置一起回显。

### D3 文件转写：一个共享适配器吃掉同形家族

7 家是同一 OpenAI 兼容 multipart 形状（`file` + `model` → `{text}`），一段共享函数 +
provider 表覆盖；ElevenLabs（`xi-api-key` 头、`model_id` 字段）、Gemini、Qwen、火山 HTTP
各一个单点适配器。**不引任何一家的 SDK**——每家就一个端点，SDK 的依赖面远超收益
（async-openai / elevenlabs / gemini 类库全部否决）。16kHz 单声道 f32 统一由 CLI 编成
WAV（`asr/wav.rs`，纯内存）再发。

### D4 流式：三个协议家族，零新增依赖

- **OpenAI Realtime 风格**（JSON 文本帧 + base64 PCM）：OpenAI 与 SenseAudio 共用一个
  适配器（首条配置消息两家形状不同，append 与转写完成事件同名同形）。
- **Deepgram Flux**（JSON 控制 + 二进制 s16le 帧，`/v2/listen`）。
- **火山 v3 sauc**（自定义 4 字节头二进制帧 + gzip，`bigmodel_async`）——唯一要手写
  二进制协议的一家，flate2（纯 Rust，已在依赖树）做 gzip。

传输层复用依赖树里已有的 tokio-tungstenite；官方 deepgram crate 也评估过，因 Flux 协议
本身就是 JSON + 二进制帧（与 Realtime 适配器同构）而作罢——少一个依赖。壳侧**不引
WebSocket 客户端**：录音分片经 loopback HTTP（~10 次/秒小请求）送 CLI，CLI 内部经
mpsc 桥到 provider 的 WS。

### D5 会话模型与降级

- `POST /v1/asr/session` 开流式会话 → `/session/append` 喂样本 → `/session/finish` 收
  最终文本；单麦克风一次一路，新会话先清遗留（防壳崩溃留孤儿）。
- 壳在 `voiceStart` 时探 status 的能力位：所选 provider 支持流式就开流式，否则照常录音、
  停止时走整段转写——**同一个按钮无感降级**；流式中途断掉同样降级，不让录音白录。
- 全部端点 NativeOnly（录音采集在宿主壳，模块无音频 API）。

### D6 本地推理彻底移除

sherpa-onnx 依赖、模型下载/取消/删除端点与 `AsrStatus` 四态（not_installed/downloading/
ready/failed）全部删除；`GET /v1/asr/status` 改为配置视图（provider + catalog +
key_configured）。`/v1/asr/transcribe` 契约不变（`{audio_base64, sample_rate}` → `{text}`），
409 语义从 `asr_model_missing` 改为 `asr_not_configured`。旧端点从未随版本发布，直接替换。

## 备选与否决

- **本地 SenseVoice 保留为可选项**：维护两套推理路径 + C 依赖例外，收益只有「离线可用」，
  用户明确不需要。否决。
- **引 deepgram 官方 crate**：能力与 ~120 行手写 Flux 适配器重叠，还拖进自己的依赖组合。
  否决（若日后 Flux 协议漂移再评估）。
- **流式只做 Deepgram / SenseAudio 一家先验证**：用户明确要流式且火山是中文场景主力，
  三个家族一起上；火山二进制协议细节标注「首次联调可能要校正」。

## 后果

- 全仓恢复「无 C 依赖」构建口径，构建不再拉 GitHub 预编译库。
- 语音识别的可用性取决于所选云服务的可用性与额度；CLI 侧无离线兜底（如实报错）。
- 各家模型名会随上游换代（默认模型是常量，设置里可覆盖 `model`）。
- iOS 侧麦克风接线未做（桌面先行），见 ROADMAP。
