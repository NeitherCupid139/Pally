// [INPUT]: 依赖标准库 bytes、context、encoding/binary、fmt、os、os/exec、strconv、strings、sync
// [OUTPUT]: 导出 PlayAudio、StopAudio、WAVDurationMs 与 AudioDurationMs
// [POS]: voice 包的 macOS 原生单路音频播放控制器。基于系统内置 /usr/bin/afplay 直接播放本地 WAV/MP3 等任意时长语音文件，绕过 nsgo/audio 不支持 file:// 与 5 秒时长上限的限制。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
package voice

import (
	"bytes"
	"context"
	"encoding/binary"
	"fmt"
	"os"
	"os/exec"
	"strconv"
	"strings"
	"sync"
)

var (
	playMu  sync.Mutex
	playSeq uint64
	playCmd *exec.Cmd
)

// StopAudio 立即停止当前正在播放的语音（若有）。
func StopAudio() {
	playMu.Lock()
	playSeq++
	cmd := playCmd
	playCmd = nil
	playMu.Unlock()
	if cmd != nil && cmd.Process != nil {
		_ = cmd.Process.Kill()
	}
}

// PlayAudio 通过 macOS 原生 afplay 播放本地音频文件（支持 file:// URI 或绝对路径，支持 0.5–2.0 倍速）。
// 若播放期间被 StopAudio 或新的 PlayAudio 打断，返回 nil。
func PlayAudio(ctx context.Context, pathOrURI string, rate float64) error {
	p := strings.TrimSpace(pathOrURI)
	p = strings.TrimPrefix(p, "file://")
	if p == "" {
		return fmt.Errorf("voice: 音频文件路径为空")
	}
	fi, err := os.Stat(p)
	if err != nil || fi.IsDir() || fi.Size() == 0 {
		return fmt.Errorf("voice: 找不到可播放的音频文件: %s", p)
	}

	args := make([]string, 0, 3)
	if rate > 0 && rate != 1.0 {
		if rate < 0.5 {
			rate = 0.5
		} else if rate > 2.0 {
			rate = 2.0
		}
		args = append(args, "-r", strconv.FormatFloat(rate, 'f', 2, 64))
	}
	args = append(args, p)

	var stderr bytes.Buffer
	cmd := exec.CommandContext(ctx, "/usr/bin/afplay", args...)
	cmd.Stderr = &stderr

	playMu.Lock()
	playSeq++
	mySeq := playSeq
	old := playCmd
	playCmd = cmd
	playMu.Unlock()

	if old != nil && old.Process != nil {
		_ = old.Process.Kill()
	}

	if err := cmd.Start(); err != nil {
		playMu.Lock()
		if playSeq == mySeq && playCmd == cmd {
			playCmd = nil
		}
		playMu.Unlock()
		return fmt.Errorf("voice: 启动音频播放失败: %w", err)
	}

	waitErr := cmd.Wait()

	playMu.Lock()
	superseded := playSeq != mySeq
	if playCmd == cmd {
		playCmd = nil
	}
	playMu.Unlock()

	if superseded || ctx.Err() != nil {
		return nil
	}
	if waitErr != nil {
		msg := strings.TrimSpace(stderr.String())
		if msg != "" {
			return fmt.Errorf("voice: 音频播放失败: %s", msg)
		}
		return fmt.Errorf("voice: 音频播放失败: %w", waitErr)
	}
	return nil
}

// WAVDurationMs 从 RIFF/WAVE 字节流解析真实时长（毫秒）；无法解析时返回 0。
func WAVDurationMs(data []byte) int64 {
	if len(data) < 44 || string(data[0:4]) != "RIFF" || string(data[8:12]) != "WAVE" {
		return 0
	}
	var byteRate uint32
	var dataSize uint32
	offset := 12
	for offset+8 <= len(data) {
		chunkID := string(data[offset : offset+4])
		chunkSize := binary.LittleEndian.Uint32(data[offset+4 : offset+8])
		payloadStart := offset + 8
		if chunkID == "fmt " && payloadStart+16 <= len(data) {
			byteRate = binary.LittleEndian.Uint32(data[payloadStart+8 : payloadStart+12])
		} else if chunkID == "data" {
			dataSize = chunkSize
			// 若 chunkSize 为流式占位值（0 或超过剩余字节），按实际剩余长度兜底
			avail := uint32(len(data) - payloadStart)
			if dataSize == 0 || dataSize > avail {
				dataSize = avail
			}
			break
		}
		step := int(chunkSize)
		if step%2 == 1 {
			step++
		}
		if payloadStart+step <= offset {
			break
		}
		offset = payloadStart + step
	}
	if byteRate == 0 || dataSize == 0 {
		return 0
	}
	return int64(dataSize) * 1000 / int64(byteRate)
}

// AudioDurationMs 读取本地 WAV 文件头并计算时长（毫秒）。
func AudioDurationMs(path string) int64 {
	data, err := os.ReadFile(path)
	if err != nil {
		return 0
	}
	return WAVDurationMs(data)
}
