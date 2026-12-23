module: voice/
level: L2
parent: CLAUDE.md
members:
  config.go: 三路独立双模配置持久化层（0600 JSON，ASR/TTS/LLM 各自独立 local/api 模式与 ProviderProfile 密钥隔离），默认本地 ASR Q6_K、本地 TTS Q8_0、在线 LLM API
  openai_client.go: 统一语音与对话客户端，覆盖 HealthCheck、支持 OpenAI/Groq/Deepgram 的 TranscribeFile、支持本地免密钥的 Chat 与接入 LRU 缓存的 Synthesize
  asr_providers.go: Deepgram 原生 ASR（/listen）协议适配与 ASR 服务商密钥解析层
  tts_providers.go: Cartesia、ElevenLabs、Deepgram TTS 原生协议适配与健康检查层
  player.go: 基于 macOS 原生 afplay 的单路本地音频播放控制器与 RIFF/WAVE 时长解析器（支持任意时长与倍速）
  recorder.go: 基于 nsgo/microphone 的 16kHz 单声道 WAV 录音会话控制器，保障单路录音互斥
  supervisor.go: 通用本地推理子进程托管器（单一 managedProcess 驱动 speech.cpp 与 llama-server，支持 .gguf/-hf 自动加载、复用外部实例、崩溃指数退避重启与优雅回收）
  realtime.go: /v1/realtime 流式语音客户端（24kHz PCM + Silero VAD server_vad），产出打断/增量/完成事件队列
  tts_cache.go: TTS WAV 磁盘缓存 LRU 管理器（按 mtime 刷新与淘汰至 80% 水位，提供统计与清理）
[PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
