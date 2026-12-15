// [INPUT]: 依赖 coder/acp-go-sdk 的 ACP 客户端、nsgo-tsx 的 RegisterFunctions 与 os/exec 启动本机 ACP Agent
// [OUTPUT]: 向 TSX 注册 pally/agent 的 askAgent、askAnnotation、generateQuiz、gradeAnswer 四个 ACP 异步能力
// [POS]: bridge 包的 ACP 边界，由两个 main 空导入注册。四个入口共用 runACPPrompt 走 stdio 子进程握手、建会话并解析 JSON 契约，不开放文件/终端权限且无 HTTP 与密钥落盘。
// [PROTOCOL]: 变更时更新此头部，然后检查 CLAUDE.md
package bridge

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"os/exec"
	"strconv"
	"strings"
	"sync"
	"time"

	acp "github.com/coder/acp-go-sdk"
	"github.com/nsgo-dev/nsgo-tsx/pkg/tsx"
)

type agentTurn struct {
	Backend          string
	Mode             string
	ModeDescription  string
	Stack            string
	StackDescription string
	Role             string
	RoleTitle        string
	Prompt           string
	PageTitle        string
	Colors           []string
	Tags             []string
}

type agentReply struct {
	Title   string
	Summary string
	Reply   string
	Colors  []string
	Tags    []string
	Code    string
}

type acpWorkbenchClient struct {
	mu   sync.Mutex
	text strings.Builder
}

var _ acp.Client = (*acpWorkbenchClient)(nil)

type annotationTurn struct {
	Backend       string   `json:"backend"`
	BookTitle     string   `json:"bookTitle"`
	ChapterTitle  string   `json:"chapterTitle"`
	Quote         string   `json:"quote"`
	Context       string   `json:"context"`
	Question      string   `json:"question"`
	History       []string `json:"history"`
	SourceContext string   `json:"sourceContext"`
}

type annotationReply struct {
	Reply            string `json:"reply"`
	SuggestedRewrite string `json:"suggestedRewrite"`
	CardFront        string `json:"cardFront"`
	CardBack         string `json:"cardBack"`
}

type quizRequest struct {
	Backend        string   `json:"backend"`
	BookTitle      string   `json:"bookTitle"`
	ChapterTitle   string   `json:"chapterTitle"`
	ChapterExcerpt string   `json:"chapterExcerpt"`
	Annotations    []string `json:"annotations"`
	WeakVoice      []string `json:"weakVoice"`
	Count          int      `json:"count"`
}

type quizItemDTO struct {
	Kind        string   `json:"kind"`
	Question    string   `json:"question"`
	Options     []string `json:"options"`
	Answer      string   `json:"answer"`
	Explanation string   `json:"explanation"`
	SourceQuote string   `json:"sourceQuote"`
}

type quizResponse struct {
	Items []quizItemDTO `json:"items"`
}

type gradeRequest struct {
	Backend        string `json:"backend"`
	Question       string `json:"question"`
	ExpectedAnswer string `json:"expectedAnswer"`
	UserAnswer     string `json:"userAnswer"`
}

type gradeResponse struct {
	Score          int    `json:"score"`
	Rating         int    `json:"rating"`
	Feedback       string `json:"feedback"`
	ImprovedAnswer string `json:"improvedAnswer"`
}

func runACPPrompt(ctx context.Context, rawBackend, system, prompt string) (string, string, error) {
	backend := strings.ToLower(strings.TrimSpace(rawBackend))
	if backend == "" {
		backend = strings.ToLower(firstEnv("PALLY_AGENT_BACKEND", "pi"))
	}
	command, err := acpCommand(backend)
	if err != nil {
		return "", backend, err
	}
	if _, err := exec.LookPath(command[0]); err != nil {
		return "", backend, fmt.Errorf("%s ACP 命令不可用：%s", backend, command[0])
	}

	runCtx, cancel := context.WithTimeout(ctx, 120*time.Second)
	defer cancel()
	cmd := exec.CommandContext(runCtx, command[0], command[1:]...)
	cmd.Stdin = strings.NewReader("")
	var stderr bytes.Buffer
	cmd.Stderr = &stderr
	stdin, err := cmd.StdinPipe()
	if err != nil {
		return "", backend, err
	}
	stdout, err := cmd.StdoutPipe()
	if err != nil {
		return "", backend, err
	}
	if err := cmd.Start(); err != nil {
		return "", backend, fmt.Errorf("启动 %s ACP 失败：%w", backend, err)
	}
	defer func() {
		_ = cmd.Process.Kill()
		_ = cmd.Wait()
	}()

	client := &acpWorkbenchClient{}
	conn := acp.NewClientSideConnection(client, stdin, stdout)
	if _, err := conn.Initialize(runCtx, acp.InitializeRequest{
		ProtocolVersion:    acp.ProtocolVersionNumber,
		ClientCapabilities: acp.ClientCapabilities{Fs: acp.FileSystemCapabilities{}},
	}); err != nil {
		return "", backend, fmt.Errorf("%s ACP 握手失败：%w", backend, err)
	}
	cwd, err := os.Getwd()
	if err != nil {
		cwd = "."
	}
	session, err := conn.NewSession(runCtx, acp.NewSessionRequest{Cwd: cwd, McpServers: []acp.McpServer{}})
	if err != nil {
		return "", backend, fmt.Errorf("%s ACP 建会话失败：%w", backend, err)
	}
	if _, err := conn.Prompt(runCtx, acp.PromptRequest{
		SessionId: session.SessionId,
		Prompt:    []acp.ContentBlock{acp.TextBlock(joinedInstruction(system, prompt))},
	}); err != nil {
		return "", backend, fmt.Errorf("%s ACP 提示失败：%w", backend, err)
	}
	collected := client.textOf()
	obj := firstJSONObject(collected)
	if obj == "" {
		obj = firstJSONObject(collected + "\n" + stderr.String())
	}
	if obj == "" {
		return "", backend, fmt.Errorf("%s ACP 未返回有效 JSON：%s", backend, compact(collected, 160))
	}
	return obj, backend, nil
}

func askAgent(ctx context.Context, turn agentTurn) (agentReply, error) {
	object, backend, err := runACPPrompt(ctx, turn.Backend, agentSystemPrompt(turn), turn.Prompt)
	if err != nil {
		return agentReply{}, err
	}
	parsed, err := parseAgentReply(object)
	if err != nil {
		return agentReply{}, fmt.Errorf("%s ACP 未返回有效 JSON：%w", backend, err)
	}
	return sanitizeReply(parsed, turn), nil
}

func askAnnotation(ctx context.Context, req annotationTurn) (annotationReply, error) {
	system := fmt.Sprintf(`你是 Pally 书籍页边批注导师，直接针对用户划选的原文片段做精准答疑与改写建议。
书籍：《%s》 · 章节：%s
划选原文：%s
上下文：%s
引用资料：%s
历史批注：%s

只输出一个 JSON 对象，禁止 Markdown 代码块与多余解释：
{"reply":"简洁精准的中文解答，不超过180字","suggestedRewrite":"仅当用户要求改写/润色原文时给出替换文本，否则留空字符串","cardFront":"适合复习的问题正面（可留空）","cardBack":"对应复习答案背面（可留空）"}`,
		req.BookTitle, req.ChapterTitle, req.Quote, compact(req.Context, 420), compact(req.SourceContext, 300), strings.Join(req.History, " | "))
	object, backend, err := runACPPrompt(ctx, req.Backend, system, req.Question)
	if err != nil {
		return annotationReply{}, err
	}
	var out annotationReply
	if err := json.Unmarshal([]byte(object), &out); err != nil {
		return annotationReply{}, fmt.Errorf("%s ACP 批注 JSON 解析失败：%w", backend, err)
	}
	out.Reply = strings.TrimSpace(out.Reply)
	if out.Reply == "" {
		out.Reply = "已结合所选片段整理要点，可继续追问或直接转为复习卡。"
	}
	return out, nil
}

func generateQuiz(ctx context.Context, req quizRequest) (quizResponse, error) {
	count := req.Count
	if count <= 0 || count > 6 {
		count = 3
	}
	system := fmt.Sprintf(`你是 Pally 个人学习出题 Agent。请优先围绕用户的页边批注疑惑与口语薄弱句出 %d 道高信号复习题。
书籍：《%s》 · 章节：%s
章节摘录：%s
批注疑惑：%s
口语薄弱句：%s

只输出一个 JSON 对象，禁止 Markdown 代码块：
{"items":[{"kind":"choice|cloze|qa|voice","question":"题干","options":["A","B","C","D"],"answer":"标准答案","explanation":"精炼解析","sourceQuote":"对应原文原句"}]}
说明：仅 choice 需要 4 个 options，其它题型 options 为空数组。`,
		count, req.BookTitle, req.ChapterTitle, compact(req.ChapterExcerpt, 600),
		strings.Join(req.Annotations, "；"), strings.Join(req.WeakVoice, "；"))
	object, backend, err := runACPPrompt(ctx, req.Backend, system, "请生成本节高信号复习题。")
	if err != nil {
		return quizResponse{}, err
	}
	var out quizResponse
	if err := json.Unmarshal([]byte(object), &out); err != nil {
		return quizResponse{}, fmt.Errorf("%s ACP 出题 JSON 解析失败：%w", backend, err)
	}
	return out, nil
}

func gradeAnswer(ctx context.Context, req gradeRequest) (gradeResponse, error) {
	system := fmt.Sprintf(`你是 Pally 学习评分 Agent。对照标准答案评估用户回答，并给出 FSRS 推荐档位（1=忘了 2=偏难 3=记得 4=秒答）。
题目：%s
参考答案：%s

只输出一个 JSON 对象，禁止 Markdown 代码块：
{"score":85,"rating":3,"feedback":"不超过80字点评","improvedAnswer":"更佳表达"}`,
		req.Question, req.ExpectedAnswer)
	object, backend, err := runACPPrompt(ctx, req.Backend, system, req.UserAnswer)
	if err != nil {
		return gradeResponse{}, err
	}
	var out gradeResponse
	if err := json.Unmarshal([]byte(object), &out); err != nil {
		return gradeResponse{}, fmt.Errorf("%s ACP 判分 JSON 解析失败：%w", backend, err)
	}
	if out.Rating < 1 || out.Rating > 4 {
		out.Rating = 3
	}
	return out, nil
}

func acpCommand(backend string) ([]string, error) {
	var fallback string
	switch backend {
	case "pi":
		fallback = "npx --package=pi-acp -- pi-acp"
		if v := firstEnv("PALLY_PI_ACP_CMD"); v != "" {
			fallback = v
		}
	case "opencode":
		fallback = "opencode acp"
		if v := firstEnv("PALLY_OPENCODE_ACP_CMD"); v != "" {
			fallback = v
		}
	case "claude":
		fallback = "npx -y @agentclientprotocol/claude-agent-acp@latest"
		if v := firstEnv("PALLY_CLAUDE_ACP_CMD"); v != "" {
			fallback = v
		}
	case "codex":
		fallback = "npx -y @agentclientprotocol/codex-acp@latest"
		if v := firstEnv("PALLY_CODEX_ACP_CMD"); v != "" {
			fallback = v
		}
	default:
		return nil, fmt.Errorf("未知 ACP 后端 %q，可选 pi / opencode / claude / codex", backend)
	}
	parts := strings.Fields(fallback)
	if len(parts) == 0 {
		return nil, fmt.Errorf("%s ACP 启动命令为空", backend)
	}
	return parts, nil
}

func joinedInstruction(system, prompt string) string {
	if model := strings.TrimSpace(firstEnv("PALLY_AGENT_MODEL", "")); model != "" {
		system += "\n首选模型：" + model
	}
	return system + "\n\n用户指令：" + prompt
}

func agentSystemPrompt(turn agentTurn) string {
	return fmt.Sprintf(`你是 Pally 工作台里的创作角色。
模式：%s（%s）
目标技术栈：%s（%s）
角色：%s（%s）
当前画板：%s
当前色板：%s
当前标签：%s

设计层固定为 TSX。目标技术栈决定 code 字段：NSGo 输出可直接落地的 NSGo TSX；其它栈只输出该框架的 UI 层实现，不含业务逻辑、接口与后端。
用户会给一句修改指令。你只输出一个 JSON 对象，不要输出解释、标题栏或 Markdown 代码块。
JSON 字段必须是：
{"title":"画板新标题","summary":"本次修改摘要，不超过30字","reply":"以该角色口吻回复用户，不超过60字","colors":["#RRGGBB","#RRGGBB","#RRGGBB"],"tags":["标签1","标签2"],"code":"目标技术栈的 UI 层实现代码"}
颜色必须是三个合法十六进制色，且贴合用户指令与角色职责。`,
		turn.Mode, turn.ModeDescription, turn.Stack, turn.StackDescription,
		turn.Role, turn.RoleTitle,
		turn.PageTitle, strings.Join(turn.Colors, " "), strings.Join(turn.Tags, " "))
}

func (c *acpWorkbenchClient) SessionUpdate(_ context.Context, params acp.SessionNotification) error {
	update := params.Update
	if update.AgentMessageChunk == nil || update.AgentMessageChunk.Content.Text == nil {
		return nil
	}
	c.mu.Lock()
	defer c.mu.Unlock()
	c.text.WriteString(update.AgentMessageChunk.Content.Text.Text)
	return nil
}

func (c *acpWorkbenchClient) textOf() string {
	c.mu.Lock()
	defer c.mu.Unlock()
	return c.text.String()
}

func (c *acpWorkbenchClient) RequestPermission(_ context.Context, _ acp.RequestPermissionRequest) (acp.RequestPermissionResponse, error) {
	return acp.RequestPermissionResponse{Outcome: acp.RequestPermissionOutcome{Cancelled: &acp.RequestPermissionOutcomeCancelled{}}}, nil
}

func (c *acpWorkbenchClient) ReadTextFile(_ context.Context, _ acp.ReadTextFileRequest) (acp.ReadTextFileResponse, error) {
	return acp.ReadTextFileResponse{}, acp.NewMethodNotFound("fs/read_text_file")
}

func (c *acpWorkbenchClient) WriteTextFile(_ context.Context, _ acp.WriteTextFileRequest) (acp.WriteTextFileResponse, error) {
	return acp.WriteTextFileResponse{}, acp.NewMethodNotFound("fs/write_text_file")
}

func (c *acpWorkbenchClient) CreateTerminal(_ context.Context, _ acp.CreateTerminalRequest) (acp.CreateTerminalResponse, error) {
	return acp.CreateTerminalResponse{}, acp.NewMethodNotFound("terminal/create")
}

func (c *acpWorkbenchClient) TerminalOutput(_ context.Context, _ acp.TerminalOutputRequest) (acp.TerminalOutputResponse, error) {
	return acp.TerminalOutputResponse{}, acp.NewMethodNotFound("terminal/output")
}

func (c *acpWorkbenchClient) ReleaseTerminal(_ context.Context, _ acp.ReleaseTerminalRequest) (acp.ReleaseTerminalResponse, error) {
	return acp.ReleaseTerminalResponse{}, nil
}

func (c *acpWorkbenchClient) WaitForTerminalExit(_ context.Context, _ acp.WaitForTerminalExitRequest) (acp.WaitForTerminalExitResponse, error) {
	return acp.WaitForTerminalExitResponse{}, nil
}

func (c *acpWorkbenchClient) KillTerminal(_ context.Context, _ acp.KillTerminalRequest) (acp.KillTerminalResponse, error) {
	return acp.KillTerminalResponse{}, nil
}

func (c *acpWorkbenchClient) CreateElicitation(_ context.Context, _ acp.CreateElicitationRequest) (acp.CreateElicitationResponse, error) {
	return acp.CreateElicitationResponse{}, acp.NewMethodNotFound("elicitation/create")
}

func (c *acpWorkbenchClient) CompleteElicitation(_ context.Context, _ acp.CompleteElicitationNotification) error {
	return nil
}

func parseAgentReply(object string) (agentReply, error) {
	if object == "" {
		return agentReply{}, errors.New("未找到 JSON 对象")
	}
	var reply agentReply
	if err := json.Unmarshal([]byte(object), &reply); err != nil {
		return agentReply{}, err
	}
	return reply, nil
}

func firstJSONObject(s string) string {
	start := strings.Index(s, "{")
	if start < 0 {
		return ""
	}
	depth, inString, escaped := 0, false, false
	for i := start; i < len(s); i++ {
		c := s[i]
		if inString {
			if escaped {
				escaped = false
			} else if c == '\\' {
				escaped = true
			} else if c == '"' {
				inString = false
			}
			continue
		}
		switch c {
		case '"':
			inString = true
		case '{':
			depth++
		case '}':
			depth--
			if depth == 0 {
				return s[start : i+1]
			}
		}
	}
	return ""
}

func sanitizeReply(parsed agentReply, turn agentTurn) agentReply {
	base := agentReply{
		Title:   strings.TrimSpace(turn.PageTitle),
		Summary: "保持当前画板",
		Reply:   "收到，我按这个方向处理。",
		Colors:  append([]string(nil), turn.Colors...),
		Tags:    append([]string(nil), turn.Tags...),
	}
	if v := strings.TrimSpace(parsed.Title); v != "" {
		base.Title = compact(v, 40)
	}
	if v := strings.TrimSpace(parsed.Summary); v != "" {
		base.Summary = compact(v, 60)
	}
	if v := strings.TrimSpace(parsed.Reply); v != "" {
		base.Reply = compact(v, 140)
	}
	base.Code = limitCode(parsed.Code)
	if colors := cleanColors(parsed.Colors); len(colors) > 0 {
		base.Colors = colors
	}
	for len(base.Colors) < 3 {
		base.Colors = append(base.Colors, "#E7E9F5")
	}
	if tags := cleanTags(parsed.Tags); len(tags) > 0 {
		base.Tags = tags
	}
	if len(base.Tags) == 0 {
		base.Tags = []string{"探索"}
	}
	return base
}

func cleanColors(colors []string) []string {
	out := make([]string, 0, 3)
	for _, c := range colors {
		c = strings.TrimSpace(c)
		if !strings.HasPrefix(c, "#") {
			c = "#" + c
		}
		if len(c) != 7 {
			continue
		}
		if _, err := strconv.ParseUint(c[1:], 16, 32); err != nil {
			continue
		}
		out = append(out, strings.ToUpper(c))
		if len(out) == 3 {
			break
		}
	}
	return out
}

func cleanTags(tags []string) []string {
	out := make([]string, 0, 3)
	for _, t := range tags {
		t = strings.TrimSpace(t)
		if t == "" {
			continue
		}
		out = append(out, compact(t, 18))
		if len(out) == 3 {
			break
		}
	}
	return out
}

func firstEnv(names ...string) string {
	for _, name := range names {
		if v := strings.TrimSpace(os.Getenv(name)); v != "" {
			return v
		}
	}
	return ""
}

func compact(s string, limit int) string {
	s = strings.Join(strings.Fields(s), " ")
	runes := []rune(s)
	if len(runes) <= limit {
		return s
	}
	return string(runes[:limit]) + "…"
}

func limitCode(s string) string {
	s = strings.TrimRight(s, " \t\n\r")
	runes := []rune(s)
	if len(runes) <= 12000 {
		return s
	}
	return string(runes[:12000]) + "\n// …代码已截断"
}

func init() {
	tsx.RegisterFunctions("pally/agent", map[string]any{
		"askAgent":      askAgent,
		"askAnnotation": askAnnotation,
		"generateQuiz":  generateQuiz,
		"gradeAnswer":   gradeAnswer,
	})
}
