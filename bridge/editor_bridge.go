// [INPUT]: 依赖 os/exec 调用本机 git 与 CLI Agent、net/http 调用模型端点、runtime/Secrets 协作、nsgo-tsx 的 RegisterFunctions
// [OUTPUT]: 向 TSX 注册 pally/native 模块：workspaceRoot/runtimeInfo/gitStatus/gitLog/gitShow/gitDiff/gitCommit/gitConflicts/readRepoFile/writeRepoFile/detectAgents/runExternalAgent/builtinChat
// [POS]: bridge 包的编辑器数据桥。Git 命令以仓库根为工作目录异步执行并返回 JSON；detectAgents 探测 Claude Code/Codex/OpenCode/Gemini 本机 CLI；runExternalAgent 直接调用第三方 Agent CLI；builtinChat 调用 OpenAI 兼容/Anthropic/Ollama 端点实现自带 Agent。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
package bridge

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"runtime"
	"strings"
	"sync"
	"time"

	"github.com/nsgo-dev/nsgo-tsx/pkg/tsx"
)

type gitChange struct {
	Path     string `json:"path"`
	Code     string `json:"code"`
	Status   string `json:"status"`
	Staged   bool   `json:"staged"`
	Unstaged bool   `json:"unstaged"`
}

type gitStatusPayload struct {
	Branch  string      `json:"branch"`
	Changes []gitChange `json:"changes"`
	Error   string      `json:"error,omitempty"`
}

type gitCommit struct {
	Hash      string `json:"hash"`
	ShortHash string `json:"shortHash"`
	Author    string `json:"author"`
	Date      string `json:"date"`
	Subject   string `json:"subject"`
	Refs      string `json:"refs"`
}

type agentInfo struct {
	ID        string `json:"id"`
	Name      string `json:"name"`
	Desc      string `json:"desc"`
	Command   string `json:"command"`
	Available bool   `json:"available"`
}

type chatMessage struct {
	Role    string `json:"role"`
	Content string `json:"content"`
}

var (
	repoOnce sync.Once
	repoPath string
	hashRe   = regexp.MustCompile(`^[0-9a-fA-F]{4,40}$`)
)

// repoRoot 找到 git 仓库根：先看当前工作目录，再看编译时源码所在目录（bridge/ 的父目录）。
func repoRoot() string {
	repoOnce.Do(func() {
		candidates := make([]string, 0, 2)
		if wd, err := os.Getwd(); err == nil {
			candidates = append(candidates, wd)
		}
		if _, file, _, ok := runtime.Caller(0); ok {
			candidates = append(candidates, filepath.Dir(filepath.Dir(file)))
		}
		for _, dir := range candidates {
			out, err := exec.Command("git", "-C", dir, "rev-parse", "--show-toplevel").Output()
			if err == nil {
				repoPath = strings.TrimSpace(string(out))
				return
			}
		}
		if len(candidates) > 0 {
			repoPath = candidates[0]
		}
	})
	return repoPath
}

func runGit(ctx context.Context, args ...string) (string, error) {
	ctx, cancel := context.WithTimeout(ctx, 20*time.Second)
	defer cancel()
	cmd := exec.CommandContext(ctx, "git", append([]string{"-C", repoRoot(), "-c", "core.quotepath=false"}, args...)...)
	var stdout, stderr strings.Builder
	cmd.Stdout = &stdout
	cmd.Stderr = &stderr
	err := cmd.Run()
	if err != nil {
		msg := strings.TrimSpace(stderr.String())
		if msg == "" {
			msg = err.Error()
		}
		return stdout.String(), fmt.Errorf("%s", msg)
	}
	return stdout.String(), nil
}

func statusText(code string) string {
	if code == "??" {
		return "未跟踪"
	}
	if strings.Contains(code, "A") {
		return "新增"
	}
	if strings.Contains(code, "D") {
		return "删除"
	}
	if strings.Contains(code, "R") {
		return "重命名"
	}
	if strings.Contains(code, "C") {
		return "复制"
	}
	if strings.Contains(code, "M") {
		return "已修改"
	}
	return strings.TrimSpace(code)
}

func isConflict(code string) bool {
	switch code {
	case "DD", "AU", "UD", "UA", "DU", "AA", "UU":
		return true
	}
	return false
}

func parseStatus(out string) gitStatusPayload {
	payload := gitStatusPayload{Branch: "", Changes: []gitChange{}}
	for _, line := range strings.Split(out, "\n") {
		if line == "" {
			continue
		}
		if strings.HasPrefix(line, "## ") {
			head := strings.TrimPrefix(line, "## ")
			if i := strings.Index(head, "..."); i >= 0 {
				payload.Branch = head[:i]
			} else if i := strings.IndexAny(head, " \t"); i >= 0 {
				payload.Branch = head[:i]
			} else {
				payload.Branch = head
			}
			continue
		}
		if len(line) < 4 {
			continue
		}
		x, y := line[0], line[1]
		path := line[3:]
		if i := strings.Index(path, " -> "); i >= 0 {
			path = path[i+4:]
		}
		code := string([]byte{x, y})
		payload.Changes = append(payload.Changes, gitChange{
			Path:     path,
			Code:     code,
			Status:   statusText(code),
			Staged:   x != ' ' && x != '?',
			Unstaged: y != ' ',
		})
	}
	return payload
}

func gitStatusImpl(ctx context.Context) string {
	out, err := runGit(ctx, "status", "--porcelain=v1", "--branch")
	if err != nil {
		payload := gitStatusPayload{Error: err.Error()}
		raw, _ := json.Marshal(payload)
		return string(raw)
	}
	payload := parseStatus(out)
	raw, _ := json.Marshal(payload)
	return string(raw)
}

func gitLogImpl(ctx context.Context, limit int) (string, error) {
	if limit <= 0 {
		limit = 30
	}
	if limit > 200 {
		limit = 200
	}
	out, err := runGit(ctx, "log", fmt.Sprintf("-n%d", limit), "--date=short", "--pretty=format:%H%x1f%h%x1f%an%x1f%ad%x1f%s%x1f%D")
	if err != nil {
		return "[]", err
	}
	commits := make([]gitCommit, 0, limit)
	for _, line := range strings.Split(out, "\n") {
		if line == "" {
			continue
		}
		parts := strings.Split(line, "\x1f")
		if len(parts) < 6 {
			continue
		}
		commits = append(commits, gitCommit{
			Hash:      parts[0],
			ShortHash: parts[1],
			Author:    parts[2],
			Date:      parts[3],
			Subject:   parts[4],
			Refs:      parts[5],
		})
	}
	raw, _ := json.Marshal(commits)
	return string(raw), nil
}

func gitShowImpl(ctx context.Context, hash string) (string, error) {
	if !hashRe.MatchString(hash) {
		return "", fmt.Errorf("无效的提交哈希")
	}
	out, err := runGit(ctx, "show", "--no-color", "--patch", "--stat", "--format=medium", hash)
	if err != nil {
		return "", err
	}
	const maxBytes = 600 * 1024
	if len(out) > maxBytes {
		out = out[:maxBytes] + "\n... diff 已截断 ...\n"
	}
	return out, nil
}

func gitDiffImpl(ctx context.Context, path string) (string, error) {
	clean := filepath.Clean(path)
	if clean == "." || strings.HasPrefix(clean, "..") || filepath.IsAbs(clean) {
		return "", fmt.Errorf("无效的文件路径")
	}
	out, err := runGit(ctx, "diff", "HEAD", "--no-color", "--", clean)
	if err != nil {
		return "", err
	}
	if strings.TrimSpace(out) != "" {
		return out, nil
	}
	// 未跟踪文件：与 /dev/null 比较造一份补丁给 DiffView。
	cmd := exec.CommandContext(ctx, "git", "-C", repoRoot(), "diff", "--no-color", "--no-index", "--", "/dev/null", clean)
	raw, _ := cmd.Output()
	if len(raw) == 0 {
		return fmt.Sprintf("diff --git a/%s b/%s\n--- /dev/null\n+++ b/%s\n(没有可显示的文本差异)\n", clean, clean, clean), nil
	}
	return string(raw), nil
}

func gitCommitImpl(ctx context.Context, message string) (string, error) {
	msg := strings.TrimSpace(message)
	if msg == "" {
		return "", fmt.Errorf("提交信息不能为空")
	}
	if _, err := runGit(ctx, "add", "-A"); err != nil {
		return "", err
	}
	out, err := runGit(ctx, "commit", "-m", msg)
	if err != nil {
		return out, err
	}
	return strings.TrimSpace(out), nil
}

func gitConflictsImpl(ctx context.Context) (string, error) {
	out, err := runGit(ctx, "status", "--porcelain=v1")
	if err != nil {
		return "[]", err
	}
	conflicts := make([]gitChange, 0)
	for _, c := range parseStatus(out).Changes {
		if isConflict(c.Code) {
			c.Status = "合并冲突"
			conflicts = append(conflicts, c)
		}
	}
	raw, _ := json.Marshal(conflicts)
	return string(raw), nil
}

func safeRepoPath(path string) (string, error) {
	clean := filepath.Clean(path)
	if clean == "." || strings.HasPrefix(clean, "..") || filepath.IsAbs(clean) {
		return "", fmt.Errorf("无效的文件路径")
	}
	full := filepath.Join(repoRoot(), clean)
	rootPrefix := repoRoot() + string(filepath.Separator)
	if !strings.HasPrefix(full, rootPrefix) && full != repoRoot() {
		return "", fmt.Errorf("文件不在仓库内")
	}
	return full, nil
}

func readRepoFileImpl(path string) (string, error) {
	full, err := safeRepoPath(path)
	if err != nil {
		return "", err
	}
	raw, err := os.ReadFile(full)
	if err != nil {
		return "", err
	}
	const maxBytes = 200 * 1024
	if len(raw) > maxBytes {
		raw = raw[:maxBytes]
	}
	return string(raw), nil
}

func writeRepoFileImpl(path string, content string) (string, error) {
	full, err := safeRepoPath(path)
	if err != nil {
		return "", err
	}
	if err := os.WriteFile(full, []byte(content), 0o644); err != nil {
		return "", err
	}
	return fmt.Sprintf("已写入 %s（%d 字节）", path, len(content)), nil
}

var agentSpecs = []struct {
	ID      string
	Name    string
	Desc    string
	Command string
	Args    func(prompt string) []string
}{
	{"claude", "Claude Code", "Anthropic 官方 CLI Agent（claude -p）", "claude", func(p string) []string { return []string{"-p", p} }},
	{"codex", "Codex CLI", "OpenAI Codex 非交互模式（codex exec）", "codex", func(p string) []string { return []string{"exec", p} }},
	{"opencode", "OpenCode", "开源终端 Agent（opencode run）", "opencode", func(p string) []string { return []string{"run", p} }},
	{"gemini", "Gemini CLI", "Google Gemini 命令行（gemini -p）", "gemini", func(p string) []string { return []string{"-p", p} }},
}

func detectAgentsImpl() string {
	agents := make([]agentInfo, 0, len(agentSpecs))
	for _, spec := range agentSpecs {
		path, err := exec.LookPath(spec.Command)
		agents = append(agents, agentInfo{
			ID:        spec.ID,
			Name:      spec.Name,
			Desc:      spec.Desc,
			Command:   spec.Command,
			Available: err == nil && path != "",
		})
	}
	raw, _ := json.Marshal(agents)
	return string(raw)
}

func runExternalAgentImpl(ctx context.Context, id string, prompt string) (string, error) {
	var spec *struct {
		ID      string
		Name    string
		Desc    string
		Command string
		Args    func(prompt string) []string
	}
	for i := range agentSpecs {
		if agentSpecs[i].ID == id {
			spec = &agentSpecs[i]
			break
		}
	}
	if spec == nil {
		return "", fmt.Errorf("未知的 Agent：%s", id)
	}
	if _, err := exec.LookPath(spec.Command); err != nil {
		return "", fmt.Errorf("未检测到 %s，请先安装并在 PATH 中可用", spec.Name)
	}
	runCtx, cancel := context.WithTimeout(ctx, 180*time.Second)
	defer cancel()
	cmd := exec.CommandContext(runCtx, spec.Command, spec.Args(prompt)...)
	cmd.Dir = repoRoot()
	var out bytes.Buffer
	cmd.Stdout = &out
	cmd.Stderr = &out
	err := cmd.Run()
	text := strings.TrimSpace(out.String())
	const maxBytes = 200 * 1024
	if len(text) > maxBytes {
		text = text[:maxBytes] + "\n... 输出已截断 ..."
	}
	if err != nil && text == "" {
		return "", fmt.Errorf("%s 执行失败：%v", spec.Name, err)
	}
	if err != nil {
		return "", fmt.Errorf("%s 返回错误：%v\n%s", spec.Name, err, text)
	}
	return text, nil
}

func extractChatResult(raw []byte) string {
	var openai struct {
		Choices []struct {
			Message struct {
				Content string `json:"content"`
			} `json:"message"`
		} `json:"choices"`
	}
	if json.Unmarshal(raw, &openai) == nil && len(openai.Choices) > 0 {
		return strings.TrimSpace(openai.Choices[0].Message.Content)
	}
	var anthropic struct {
		Content []struct {
			Text string `json:"text"`
		} `json:"content"`
	}
	if json.Unmarshal(raw, &anthropic) == nil && len(anthropic.Content) > 0 {
		var b strings.Builder
		for _, c := range anthropic.Content {
			b.WriteString(c.Text)
		}
		return strings.TrimSpace(b.String())
	}
	var ollama struct {
		Message struct {
			Content string `json:"content"`
		} `json:"message"`
	}
	if json.Unmarshal(raw, &ollama) == nil && ollama.Message.Content != "" {
		return strings.TrimSpace(ollama.Message.Content)
	}
	return ""
}

func builtinChatImpl(ctx context.Context, provider, model, apiKey, messagesJSON string) (string, error) {
	var messages []chatMessage
	if err := json.Unmarshal([]byte(messagesJSON), &messages); err != nil {
		return "", fmt.Errorf("消息格式无效：%w", err)
	}
	if len(messages) > 40 {
		messages = messages[len(messages)-40:]
	}
	provider = strings.TrimSpace(provider)
	model = strings.TrimSpace(model)
	if provider == "" || provider == "未配置" {
		out, _ := runGit(ctx, "status", "--porcelain=v1", "--branch")
		st := parseStatus(out)
		summary := fmt.Sprintf("内置 Agent 尚未配置模型提供方。\n当前仓库分支：%s，未提交更改 %d 项。\n\n请到 设置 → AI 里选择 OpenAI / Anthropic / Ollama 并填入密钥，或在右侧面板切换到本机 Claude Code / Codex / OpenCode。", st.Branch, len(st.Changes))
		return summary, nil
	}
	timeoutCtx, cancel := context.WithTimeout(ctx, 90*time.Second)
	defer cancel()
	client := &http.Client{Timeout: 90 * time.Second}
	var req *http.Request
	var err error
	switch provider {
	case "Anthropic":
		if apiKey == "" {
			return "", fmt.Errorf("请先在 设置 → AI 中保存 Anthropic API Key")
		}
		if model == "" {
			model = "claude-sonnet-4-5"
		}
		var sys string
		apiMsgs := make([]map[string]string, 0, len(messages))
		for _, m := range messages {
			if m.Role == "system" {
				sys = m.Content
				continue
			}
			role := m.Role
			if role != "assistant" {
				role = "user"
			}
			apiMsgs = append(apiMsgs, map[string]string{"role": role, "content": m.Content})
		}
		body, _ := json.Marshal(map[string]any{
			"model": model, "max_tokens": 2048, "system": sys, "messages": apiMsgs,
		})
		req, err = http.NewRequestWithContext(timeoutCtx, "POST", "https://api.anthropic.com/v1/messages", bytes.NewReader(body))
		if err != nil {
			return "", err
		}
		req.Header.Set("x-api-key", apiKey)
		req.Header.Set("anthropic-version", "2023-06-01")
		req.Header.Set("content-type", "application/json")
	case "Ollama":
		if model == "" {
			model = "llama3.2"
		}
		body, _ := json.Marshal(map[string]any{"model": model, "stream": false, "messages": messages})
		req, err = http.NewRequestWithContext(timeoutCtx, "POST", "http://127.0.0.1:11434/api/chat", bytes.NewReader(body))
		if err != nil {
			return "", err
		}
		req.Header.Set("content-type", "application/json")
	default:
		if apiKey == "" {
			return "", fmt.Errorf("请先在 设置 → AI 中保存 %s API Key", provider)
		}
		if model == "" {
			model = "gpt-4o-mini"
		}
		body, _ := json.Marshal(map[string]any{"model": model, "messages": messages})
		req, err = http.NewRequestWithContext(timeoutCtx, "POST", "https://api.openai.com/v1/chat/completions", bytes.NewReader(body))
		if err != nil {
			return "", err
		}
		req.Header.Set("Authorization", "Bearer "+apiKey)
		req.Header.Set("content-type", "application/json")
	}
	resp, err := client.Do(req)
	if err != nil {
		return "", fmt.Errorf("请求模型端点失败：%v", err)
	}
	defer resp.Body.Close()
	raw, _ := io.ReadAll(io.LimitReader(resp.Body, 4*1024*1024))
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		msg := strings.TrimSpace(string(raw))
		if len(msg) > 400 {
			msg = msg[:400]
		}
		return "", fmt.Errorf("模型端点返回 HTTP %d：%s", resp.StatusCode, msg)
	}
	text := extractChatResult(raw)
	if text == "" {
		return "", fmt.Errorf("模型返回了空内容")
	}
	return text, nil
}

func init() {
	tsx.RegisterFunctions("pally/native", map[string]any{
		"workspaceRoot": func() string { return repoRoot() },
		"runtimeInfo": func() string {
			return fmt.Sprintf("%s · nsgo-tsx", runtime.Version())
		},
		"gitStatus": func(ctx context.Context) (string, error) {
			return gitStatusImpl(ctx), nil
		},
		"gitLog":        gitLogImpl,
		"gitShow":       gitShowImpl,
		"gitDiff":       gitDiffImpl,
		"gitCommit":     gitCommitImpl,
		"gitConflicts":  gitConflictsImpl,
		"readRepoFile":  readRepoFileImpl,
		"writeRepoFile": writeRepoFileImpl,
		"detectAgents": func(ctx context.Context) (string, error) {
			return detectAgentsImpl(), nil
		},
		"runExternalAgent": runExternalAgentImpl,
		"builtinChat":      builtinChatImpl,
		"lspComplete":      lspCompleteImpl,
		"lspStatus":        func(context.Context) (string, error) { return lspStatusImpl(), nil },
	})
}
