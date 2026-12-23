// [INPUT]: 依赖标准库 context、fmt、net/url、os、os/exec、path/filepath、strconv、strings、sync、syscall、time 及同包 Config/CheckHealth
// [OUTPUT]: 导出 ServerStatus 及两套托管实例接口：speech.cpp（GetServerStatus/StartServer/StopServer/EnsureLocalServer/LocalSpeechBaseURL）与 llama-server（GetLLMServerStatus/StartLLMServer/StopLLMServer/EnsureLocalLLMServer/LocalLLMBaseURL）
// [POS]: voice 包的通用本地推理子进程托管器。通过单一 managedProcess 实现按需启停、复用外部运行实例、健康探测、指数退避自动重启与优雅回收，零重复驱动 speech.cpp 与 llama-server。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
package voice

import (
	"context"
	"fmt"
	"net/url"
	"os"
	"os/exec"
	"path/filepath"
	"strconv"
	"strings"
	"sync"
	"syscall"
	"time"
)

const (
	StateStopped    = "stopped"
	StateStarting   = "starting"
	StateRunning    = "running"
	StateRestarting = "restarting"
	StateExternal   = "external"
	StateError      = "error"

	maxRestarts       = 5
	stableResetWindow = 60 * time.Second
)

// ServerStatus 描述本地托管推理服务的实时状态。
type ServerStatus struct {
	State    string   `json:"state"`
	Managed  bool     `json:"managed"`
	PID      int      `json:"pid"`
	BaseURL  string   `json:"baseURL"`
	Models   []string `json:"models"`
	Restarts int      `json:"restarts"`
	Message  string   `json:"message"`
}

type managedProcess struct {
	name    string
	mu      sync.Mutex
	status  ServerStatus
	stopCh  chan struct{}
	cmd     *exec.Cmd
	running bool
}

func newManagedProcess(name, defaultURL string) *managedProcess {
	return &managedProcess{
		name:   name,
		status: ServerStatus{State: StateStopped, BaseURL: defaultURL},
	}
}

func (p *managedProcess) getStatus() ServerStatus {
	p.mu.Lock()
	defer p.mu.Unlock()
	return p.status
}

func (p *managedProcess) setStatus(fn func(s *ServerStatus)) ServerStatus {
	p.mu.Lock()
	defer p.mu.Unlock()
	fn(&p.status)
	return p.status
}

func (p *managedProcess) start(ctx context.Context, bin string, args []string, base, loadingMsg string, timeout time.Duration) (ServerStatus, error) {
	p.mu.Lock()
	if p.running && (p.status.State == StateRunning || p.status.State == StateStarting || p.status.State == StateRestarting) {
		st := p.status
		p.mu.Unlock()
		return st, nil
	}
	p.mu.Unlock()

	if h := CheckHealth(ctx, base, ""); h.OK {
		return p.setStatus(func(s *ServerStatus) {
			s.State = StateExternal
			s.Managed = false
			s.PID = 0
			s.BaseURL = base
			s.Models = h.Models
			s.Restarts = 0
			s.Message = fmt.Sprintf("已复用外部 %s 服务", p.name)
		}), nil
	}

	stopCh := make(chan struct{})
	p.mu.Lock()
	p.stopCh = stopCh
	p.running = true
	p.status = ServerStatus{
		State:    StateStarting,
		Managed:  true,
		BaseURL:  base,
		Restarts: 0,
		Message:  fmt.Sprintf("正在启动 %s…", p.name),
	}
	p.mu.Unlock()

	go p.superviseLoop(bin, args, base, loadingMsg, stopCh)
	return p.waitUntilReady(ctx, base, timeout)
}

func (p *managedProcess) waitUntilReady(ctx context.Context, base string, timeout time.Duration) (ServerStatus, error) {
	deadline := time.Now().Add(timeout)
	for {
		st := p.getStatus()
		if st.State == StateRunning || st.State == StateExternal {
			return st, nil
		}
		if st.State == StateError || st.State == StateStopped {
			return st, fmt.Errorf("%s", st.Message)
		}
		if time.Now().After(deadline) {
			return st, fmt.Errorf("voice: 等待 %s 就绪超时（%s）", p.name, base)
		}
		select {
		case <-ctx.Done():
			return p.getStatus(), ctx.Err()
		case <-time.After(350 * time.Millisecond):
		}
	}
}

func terminateCmd(cmd *exec.Cmd) {
	if cmd == nil || cmd.Process == nil {
		return
	}
	_ = cmd.Process.Signal(syscall.SIGTERM)
	done := make(chan struct{})
	go func() {
		_ = cmd.Wait()
		close(done)
	}()
	select {
	case <-done:
	case <-time.After(3 * time.Second):
		_ = cmd.Process.Kill()
	}
}

func (p *managedProcess) superviseLoop(bin string, args []string, base, loadingMsg string, stopCh chan struct{}) {
	restarts := 0
	for {
		select {
		case <-stopCh:
			p.setStatus(func(s *ServerStatus) {
				s.State = StateStopped
				s.Managed = false
				s.PID = 0
				s.Message = "已停止"
			})
			return
		default:
		}

		cmd := exec.Command(bin, args...)
		cmd.Stdout = nil
		cmd.Stderr = nil
		if err := cmd.Start(); err != nil {
			p.mu.Lock()
			p.running = false
			p.status.State = StateError
			p.status.Managed = false
			p.status.PID = 0
			p.status.Message = "启动失败：" + err.Error()
			p.mu.Unlock()
			return
		}

		startedAt := time.Now()
		exitCh := make(chan error, 1)
		go func() {
			exitCh <- cmd.Wait()
		}()

		p.mu.Lock()
		p.cmd = cmd
		p.status.PID = cmd.Process.Pid
		p.status.State = StateStarting
		p.status.Message = loadingMsg
		p.mu.Unlock()

		ready := false
		pollTicker := time.NewTicker(400 * time.Millisecond)
		var exitErr error
		exited := false
		for !exited {
			select {
			case <-stopCh:
				pollTicker.Stop()
				terminateCmd(cmd)
				p.mu.Lock()
				p.cmd = nil
				p.running = false
				p.status.State = StateStopped
				p.status.Managed = false
				p.status.PID = 0
				p.status.Message = "已停止"
				p.mu.Unlock()
				return
			case exitErr = <-exitCh:
				exited = true
			case <-pollTicker.C:
				if !ready {
					h := CheckHealth(context.Background(), base, "")
					if h.OK {
						ready = true
						p.setStatus(func(s *ServerStatus) {
							s.State = StateRunning
							s.Models = h.Models
							s.Message = fmt.Sprintf("运行中（%d 个模型）", len(h.Models))
						})
					}
				}
			}
		}
		pollTicker.Stop()

		p.mu.Lock()
		p.cmd = nil
		p.mu.Unlock()

		if ready && time.Since(startedAt) >= stableResetWindow {
			restarts = 0
		}
		restarts++
		if restarts > maxRestarts {
			msg := fmt.Sprintf("%s 异常退出已达重试上限", p.name)
			if exitErr != nil {
				msg += "：" + exitErr.Error()
			}
			p.mu.Lock()
			p.running = false
			p.status.State = StateError
			p.status.Managed = false
			p.status.PID = 0
			p.status.Restarts = restarts - 1
			p.status.Message = msg
			p.mu.Unlock()
			return
		}

		backoff := time.Duration(1<<uint(min(restarts-1, 4))) * time.Second
		if backoff > 30*time.Second {
			backoff = 30 * time.Second
		}
		p.setStatus(func(s *ServerStatus) {
			s.State = StateRestarting
			s.PID = 0
			s.Restarts = restarts
			s.Message = fmt.Sprintf("进程退出，%s 后第 %d 次重启…", strconv.FormatFloat(backoff.Seconds(), 'f', 0, 64)+"s", restarts)
		})

		select {
		case <-stopCh:
			p.mu.Lock()
			p.running = false
			p.status.State = StateStopped
			p.status.Managed = false
			p.status.PID = 0
			p.status.Message = "已停止"
			p.mu.Unlock()
			return
		case <-time.After(backoff):
		}
	}
}

func (p *managedProcess) stop() {
	p.mu.Lock()
	stopCh := p.stopCh
	p.stopCh = nil
	running := p.running
	p.running = false
	p.mu.Unlock()

	if !running || stopCh == nil {
		return
	}
	close(stopCh)
}

func resolveHostPort(baseURL, defaultPort string) (string, string) {
	u, err := url.Parse(baseURL)
	if err != nil {
		return "127.0.0.1", defaultPort
	}
	host := u.Hostname()
	if host == "" {
		host = "127.0.0.1"
	}
	port := u.Port()
	if port == "" {
		port = defaultPort
	}
	return host, port
}

func expandHome(p string) string {
	p = strings.TrimSpace(p)
	if strings.HasPrefix(p, "~/") {
		if home, err := os.UserHomeDir(); err == nil {
			return filepath.Join(home, p[2:])
		}
	}
	return p
}

// ---------- speech.cpp 语音托管实例 ----------

var speechProc = newManagedProcess("speech.cpp", DefaultLocalBaseURL)

// GetServerStatus 返回本地 speech.cpp 托管状态快照。
func GetServerStatus() ServerStatus {
	return speechProc.getStatus()
}

// LocalSpeechBaseURL 解析本地 speech 服务基础 URL：优先取处于本地模式的 ASR/TTS 地址。
func LocalSpeechBaseURL(cfg Config) string {
	if cfg.AsrMode == ModeLocal {
		if base := NormalizeBaseURL(cfg.AsrBaseURL); base != "" && isLocalURL(base) {
			return base
		}
	}
	if cfg.TtsMode == ModeLocal {
		if base := NormalizeBaseURL(cfg.TtsBaseURL); base != "" && isLocalURL(base) {
			return base
		}
	}
	return DefaultLocalBaseURL
}

func resolveSpeechBinary(cfg Config) (string, error) {
	if explicit := expandHome(cfg.SpeechBinary); explicit != "" {
		if st, err := os.Stat(explicit); err == nil && !st.IsDir() {
			return explicit, nil
		}
		return "", fmt.Errorf("voice: 指定的 speech 可执行文件不存在: %s", explicit)
	}
	if home, err := os.UserHomeDir(); err == nil {
		candidate := filepath.Join(home, ".local", "bin", "speech")
		if st, statErr := os.Stat(candidate); statErr == nil && !st.IsDir() {
			return candidate, nil
		}
	}
	if found, err := exec.LookPath("speech"); err == nil {
		return found, nil
	}
	return "", fmt.Errorf("voice: 未找到 speech 可执行文件（期望 ~/.local/bin/speech）")
}

// StartServer 按需启动托管 speech serve；若端口已有外部实例则直接复用。
func StartServer(ctx context.Context, cfg Config) (ServerStatus, error) {
	base := LocalSpeechBaseURL(cfg)
	bin, err := resolveSpeechBinary(cfg)
	if err != nil {
		speechProc.setStatus(func(s *ServerStatus) {
			s.State = StateError
			s.Managed = false
			s.BaseURL = base
			s.Message = err.Error()
		})
		return speechProc.getStatus(), err
	}

	host, port := resolveHostPort(base, "8080")
	args := []string{"serve"}
	needASR := cfg.AsrMode == ModeLocal
	needTTS := cfg.TtsMode == ModeLocal
	if !needASR && !needTTS {
		needASR = true
		needTTS = true
	}
	if needASR {
		asrModel := strings.TrimSpace(cfg.AsrModel)
		if asrModel == "" {
			asrModel = DefaultASRModel
		}
		args = append(args, asrModel, DefaultVADModel)
	}
	if needTTS {
		ttsModel := strings.TrimSpace(cfg.TtsModel)
		if ttsModel == "" {
			ttsModel = DefaultTTSModel
		}
		args = append(args, ttsModel)
	}
	args = append(args, "--host", host, "--port", port)
	if needASR {
		lang := strings.TrimSpace(cfg.AsrLanguage)
		if lang == "" {
			lang = "auto"
		}
		args = append(args, "--asr.language", lang)
	}
	return speechProc.start(ctx, bin, args, base, "正在加载本地语音模型…", 60*time.Second)
}

// EnsureLocalServer 在本地语音模式时自动拉起 speech serve。
func EnsureLocalServer(ctx context.Context, cfg Config) error {
	if cfg.AsrMode != ModeLocal && cfg.TtsMode != ModeLocal {
		return nil
	}
	base := LocalSpeechBaseURL(cfg)
	if h := CheckHealth(ctx, base, ""); h.OK {
		return nil
	}
	_, err := StartServer(ctx, cfg)
	return err
}

// StopServer 优雅停止托管的 speech serve 子进程。
func StopServer() {
	speechProc.stop()
}

// ---------- llama-server 本地 LLM 托管实例 ----------

var llmProc = newManagedProcess("llama-server", DefaultLocalLLMBaseURL)

// GetLLMServerStatus 返回本地 llama-server 托管状态快照。
func GetLLMServerStatus() ServerStatus {
	return llmProc.getStatus()
}

// LocalLLMBaseURL 解析本地 LLM 服务基础 URL（默认 http://127.0.0.1:8081/v1）。
func LocalLLMBaseURL(cfg Config) string {
	if base := NormalizeBaseURL(cfg.LlmBaseURL); base != "" && isLocalURL(base) {
		return base
	}
	return DefaultLocalLLMBaseURL
}

func resolveLLMBinary(cfg Config) (string, error) {
	if explicit := expandHome(cfg.LlmBinary); explicit != "" {
		if st, err := os.Stat(explicit); err == nil && !st.IsDir() {
			return explicit, nil
		}
		return "", fmt.Errorf("voice: 指定的 llama-server 不存在: %s", explicit)
	}
	for _, candidate := range []string{"/opt/homebrew/bin/llama-server", "/usr/local/bin/llama-server"} {
		if st, err := os.Stat(candidate); err == nil && !st.IsDir() {
			return candidate, nil
		}
	}
	if found, err := exec.LookPath("llama-server"); err == nil {
		return found, nil
	}
	return "", fmt.Errorf("voice: 未找到 llama-server（请先 brew install llama.cpp）")
}

// StartLLMServer 按需启动本地 llama-server；支持本地 .gguf 路径或 Hugging Face 规格（user/repo:quant），已有外部实例直接复用。
func StartLLMServer(ctx context.Context, cfg Config) (ServerStatus, error) {
	base := LocalLLMBaseURL(cfg)

	if h := CheckHealth(ctx, base, ""); h.OK {
		return llmProc.setStatus(func(s *ServerStatus) {
			s.State = StateExternal
			s.Managed = false
			s.PID = 0
			s.BaseURL = base
			s.Models = h.Models
			s.Restarts = 0
			s.Message = "已复用外部 llama-server 服务"
		}), nil
	}

	bin, err := resolveLLMBinary(cfg)
	if err != nil {
		llmProc.setStatus(func(s *ServerStatus) {
			s.State = StateError
			s.Managed = false
			s.BaseURL = base
			s.Message = err.Error()
		})
		return llmProc.getStatus(), err
	}

	spec := strings.TrimSpace(cfg.LlmModelPath)
	if spec == "" {
		err = fmt.Errorf("voice: 请先在 AI 模型设置中填写本地 .gguf 文件路径或 Hugging Face 仓库（如 unsloth/Qwen3.5-0.8B-GGUF:Q8_0）")
		llmProc.setStatus(func(s *ServerStatus) {
			s.State = StateError
			s.Managed = false
			s.BaseURL = base
			s.Message = err.Error()
		})
		return llmProc.getStatus(), err
	}

	host, port := resolveHostPort(base, "8081")
	args := []string{"--host", host, "--port", port, "-c", "8192"}

	expanded := expandHome(spec)
	if strings.HasPrefix(expanded, "/") || strings.HasSuffix(strings.ToLower(expanded), ".gguf") {
		if st, statErr := os.Stat(expanded); statErr != nil || st.IsDir() {
			err = fmt.Errorf("voice: 找不到 GGUF 模型文件: %s", expanded)
			llmProc.setStatus(func(s *ServerStatus) {
				s.State = StateError
				s.Managed = false
				s.BaseURL = base
				s.Message = err.Error()
			})
			return llmProc.getStatus(), err
		}
		args = append(args, "-m", expanded)
	} else if strings.Contains(spec, "/") {
		args = append(args, "-hf", spec)
	} else {
		err = fmt.Errorf("voice: 模型规格无效（需 .gguf 路径或 user/repo:quant）: %s", spec)
		llmProc.setStatus(func(s *ServerStatus) {
			s.State = StateError
			s.Managed = false
			s.BaseURL = base
			s.Message = err.Error()
		})
		return llmProc.getStatus(), err
	}

	if alias := strings.TrimSpace(cfg.LlmModel); alias != "" {
		args = append(args, "--alias", alias)
	}
	return llmProc.start(ctx, bin, args, base, "正在加载本地 LLM 模型…", 180*time.Second)
}

// EnsureLocalLLMServer 在本地 llama-server 模式且已配置模型路径时自动拉起服务。
func EnsureLocalLLMServer(ctx context.Context, cfg Config) error {
	if cfg.LlmMode != ModeLocal || cfg.LlmProviderID != "llama-server" {
		return nil
	}
	if strings.TrimSpace(cfg.LlmModelPath) == "" {
		return nil
	}
	base := LocalLLMBaseURL(cfg)
	if h := CheckHealth(ctx, base, ""); h.OK {
		return nil
	}
	_, err := StartLLMServer(ctx, cfg)
	return err
}

// StopLLMServer 优雅停止托管的 llama-server 子进程。
func StopLLMServer() {
	llmProc.stop()
}
