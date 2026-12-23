// [INPUT]: 依赖标准库 bytes、context、encoding/binary、testing 及同包 player.go、tts_providers.go
// [OUTPUT]: 验证 WAVDurationMs 标准头/含附加 chunk 解析与 PlayAudio 缺失文件错误处理
// [POS]: voice 包播放器与 WAV 时长解析单元测试。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
package voice

import (
	"bytes"
	"context"
	"encoding/binary"
	"testing"
)

func TestWAVDurationMs(t *testing.T) {
	// 24kHz, 16-bit mono => 48000 bytes/sec => 72000 bytes == 1500ms
	pcm := make([]byte, 72000)
	wav := wrapPCM16ToWAV(pcm, 24000)
	if got := WAVDurationMs(wav); got != 1500 {
		t.Fatalf("expected 1500ms, got %d", got)
	}
}

func TestWAVDurationMsWithExtraChunk(t *testing.T) {
	// Construct a WAV with an extra JUNK chunk before data
	var buf bytes.Buffer
	pcm := make([]byte, 96000) // 2000ms at 48000 bytes/sec
	junk := []byte("12345")    // odd size (5) to test 2-byte word alignment padding
	buf.WriteString("RIFF")
	_ = binary.Write(&buf, binary.LittleEndian, uint32(36+8+len(junk)+1+len(pcm)))
	buf.WriteString("WAVE")
	buf.WriteString("fmt ")
	_ = binary.Write(&buf, binary.LittleEndian, uint32(16))
	_ = binary.Write(&buf, binary.LittleEndian, uint16(1))     // PCM
	_ = binary.Write(&buf, binary.LittleEndian, uint16(1))     // mono
	_ = binary.Write(&buf, binary.LittleEndian, uint32(24000)) // sample rate
	_ = binary.Write(&buf, binary.LittleEndian, uint32(48000)) // byte rate
	_ = binary.Write(&buf, binary.LittleEndian, uint16(2))     // block align
	_ = binary.Write(&buf, binary.LittleEndian, uint16(16))    // bits per sample
	buf.WriteString("JUNK")
	_ = binary.Write(&buf, binary.LittleEndian, uint32(len(junk)))
	buf.Write(junk)
	buf.WriteByte(0) // pad byte
	buf.WriteString("data")
	_ = binary.Write(&buf, binary.LittleEndian, uint32(len(pcm)))
	buf.Write(pcm)

	if got := WAVDurationMs(buf.Bytes()); got != 2000 {
		t.Fatalf("expected 2000ms with extra JUNK chunk, got %d", got)
	}
}

func TestPlayAudioMissingFile(t *testing.T) {
	err := PlayAudio(context.Background(), "file:///nonexistent/pally-missing.wav", 1.0)
	if err == nil {
		t.Fatalf("expected error for missing audio file")
	}
}
