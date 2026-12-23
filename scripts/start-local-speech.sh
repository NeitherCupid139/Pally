#!/bin/sh
# 启动本地 Qwen3 量化语音服务（OpenAI 兼容 HTTP + /v1/realtime WebSocket）
# 包含：ASR Q6_K + TTS Q8_0 + Silero VAD
set -eu

SPEECH_BIN="${SPEECH_BIN:-$HOME/.local/bin/speech}"
PORT="${PORT:-8080}"
ASR_MODEL="${ASR_MODEL:-qwen3-asr-0.6b:q6_k}"
TTS_MODEL="${TTS_MODEL:-qwen3-tts-0.6b}"
VAD_MODEL="${VAD_MODEL:-silero-vad}"

if [ ! -x "$SPEECH_BIN" ]; then
  echo "未找到 speech 可执行文件：$SPEECH_BIN" >&2
  echo "请先安装：curl -fsSL https://raw.githubusercontent.com/nyosegawa/speech.cpp/main/install.sh | sh -s -- --no-modify-path" >&2
  exit 1
fi

echo "正在启动 speech.cpp 服务（端口 $PORT）"
echo "  ASR: $ASR_MODEL (language=auto)"
echo "  TTS: $TTS_MODEL (Q8_0)"
echo "  VAD: $VAD_MODEL"
exec "$SPEECH_BIN" serve "$ASR_MODEL" "$TTS_MODEL" "$VAD_MODEL" \
  --host 127.0.0.1 \
  --port "$PORT" \
  --asr.language auto
