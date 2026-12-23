// [INPUT]: 依赖 github.com/nsgo-dev/nsgo/microphone 与标准库 fmt、os、sync、time
// [OUTPUT]: 导出 StartRecording、StopRecording 与 CancelRecording
// [POS]: voice 包的原生麦克风录音控制器。以 16kHz 单声道 16-bit PCM WAV 写入应用私有录音目录，保证同时仅存在一路录音会话。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
package voice

import (
	"fmt"
	"os"
	"sync"
	"time"

	"github.com/nsgo-dev/nsgo/microphone"
)

var (
	recMu  sync.Mutex
	active *microphone.Recording
)

// StartRecording 开启 16kHz 单声道 WAV 录音；若已有进行中的录音则先停止旧会话。
func StartRecording() error {
	recMu.Lock()
	old := active
	active = nil
	recMu.Unlock()
	if old != nil {
		old.Stop()
	}

	name := fmt.Sprintf("pally-%d.wav", time.Now().UnixMilli())
	r, err := microphone.RecordWAV(name, microphone.RecordOptions{
		Rate:     16000,
		Channels: 1,
	})
	if err != nil {
		return fmt.Errorf("voice: 无法开始录音: %w", err)
	}
	recMu.Lock()
	active = r
	recMu.Unlock()
	return nil
}

// StopRecording 结束当前录音并返回 WAV 文件路径与时长（毫秒）。
func StopRecording() (string, int64, error) {
	recMu.Lock()
	r := active
	active = nil
	recMu.Unlock()
	if r == nil {
		return "", 0, fmt.Errorf("voice: 当前没有进行中的录音")
	}
	r.Stop()
	if err := r.Err(); err != nil {
		return "", 0, fmt.Errorf("voice: 录音结束异常: %w", err)
	}
	f := r.File()
	if f.Path == "" {
		return "", 0, fmt.Errorf("voice: 录音文件路径为空")
	}
	return f.Path, f.Duration.Milliseconds(), nil
}

// CancelRecording 取消当前录音并清理临时文件。
func CancelRecording() {
	recMu.Lock()
	r := active
	active = nil
	recMu.Unlock()
	if r == nil {
		return
	}
	r.Stop()
	if p := r.File().Path; p != "" {
		_ = os.Remove(p)
	}
}
